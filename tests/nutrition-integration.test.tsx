import { renderedText } from './helpers/renderedText';
import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import {
  BoundDiaryView,
  computeProposalIngredientDraft,
} from '../src/features/nutrition/ConnectedDiaryView';
import { fr } from '../src/i18n/messages';
import { mealsRecipesFr } from '../src/i18n/mealsRecipes';
import { nutritionCoreFr } from '../src/i18n/nutritionCore';
import { usePreferences } from '../src/store/preferences';
import { setup } from './helpers/database';

vi.mock('react-native', () => ({
  BackHandler: {
    addEventListener: () => ({ remove: () => undefined }),
  },
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_DIARY_VIEW');
  },
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  usePreferences.setState({ locale: 'fr' });
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findField = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

async function flush(turns = 6) {
  for (let i = 0; i < turns; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

async function waitFor(predicate: () => boolean, label: string) {
  for (let i = 0; i < 40; i++) {
    if (predicate()) return;
    await flush(1);
  }
  throw new Error(
    `Timed out waiting for: ${label}\nVisible text:\n${allText()}`,
  );
}

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
  await flush(3);
}

async function typeText(label: string, value: string) {
  const input = findField(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
  await flush(2);
}

describe('Nutrition Core end-to-end offline integration', () => {
  it('wires DiaryView to real SQLite v9 services offline across search, log, copy yesterday, custom food, and restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-nutrition-e2e-'));
    const dbPath = join(dir, 'nutrition.db');
    const ownerId = randomUUID();
    let s = await setup(dbPath, ownerId);

    try {
      await s.nutritionCore.ensureDefaultMealSlots('fr');
      const client = createLocalQueryClient();

      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              initialDate="2026-09-05"
              todayDate="2026-09-05"
              searchDebounceMs={0}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () => allText().includes('Petit-déjeuner'),
        'default meal slots rendered',
      );

      // 1. Open Food Search for Petit-déjeuner
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotAddFood']} · Petit-déjeuner`,
      );

      // 2. Search internal catalog for Poulet -> Blanc de poulet cuit
      await typeText(nutritionCoreFr['nutrition.search.placeholder'], 'poulet');
      await waitFor(
        () => allText().toLowerCase().includes('blanc de poulet'),
        'internal chicken breast search result',
      );

      // 3. Select the food -> opens FoodDetails -> log to 2026-09-05
      const chickenBtn = nodes('Pressable').find((n) =>
        String(n.props.accessibilityLabel ?? '')
          .toLowerCase()
          .includes('blanc de poulet'),
      );
      expect(chickenBtn).toBeDefined();
      await act(async () => {
        await chickenBtn!.props.onPress();
      });
      await flush(3);
      await tap(nutritionCoreFr['nutrition.details.log']);

      await waitFor(
        () =>
          Boolean(findButton(nutritionCoreFr['nutrition.diary.nextDay'])) &&
          allText().toLowerCase().includes('blanc de poulet'),
        'logged chicken breast visible in 2026-09-05 diary',
      );

      // 4. Switch to next day (2026-09-06) and copy yesterday's Petit-déjeuner
      await tap(nutritionCoreFr['nutrition.diary.nextDay']);
      await waitFor(
        () =>
          findButton('2026-09-06')?.props.accessibilityState?.selected === true,
        'switched to 2026-09-06',
      );
      expect(allText().toLowerCase()).not.toContain('blanc de poulet');

      await tap('Options · Petit-déjeuner');
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotSameAsYesterday']} · Petit-déjeuner`,
      );

      await waitFor(
        () => allText().toLowerCase().includes('blanc de poulet'),
        'copied entry visible on 2026-09-06',
      );

      // 5. Open Food Search -> Create private custom food -> persists to SQLite user_foods
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotAddFood']} · Petit-déjeuner`,
      );

      await tap(nutritionCoreFr['nutrition.search.createCta']);
      await typeText(
        nutritionCoreFr['nutrition.creator.name'],
        'Yaourt grec maison',
      );
      await typeText(nutritionCoreFr['nutrition.calories'], '120');
      await typeText(nutritionCoreFr['nutrition.protein'], '10');
      await typeText(nutritionCoreFr['nutrition.carbs'], '6');
      await typeText(nutritionCoreFr['nutrition.fat'], '5');
      await tap(nutritionCoreFr['nutrition.creator.submitCreate']);

      await waitFor(
        () => allText().includes('Yaourt grec maison'),
        'created custom food opened in details',
      );
      await tap(nutritionCoreFr['nutrition.details.log']);
      await waitFor(
        () => allText().includes('Yaourt grec maison'),
        'custom food logged on 2026-09-06',
      );

      // Verify durable SQLite state & outbox before closing
      const persistedFoods = await s.nutritionCore.listUserFoods();
      expect(persistedFoods).toHaveLength(1);
      expect(persistedFoods[0]?.name).toBe('Yaourt grec maison');
      expect(persistedFoods[0]?.visibility).toBe('PRIVATE');

      // 6. Unmount, close on-disk SQLite, reopen, remount -> verify full offline persistence
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      s.close();

      s = await setup(dbPath, ownerId);
      const clientAfterRestart = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={clientAfterRestart}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              initialDate="2026-09-06"
              todayDate="2026-09-06"
              searchDebounceMs={0}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () =>
          allText().includes('Yaourt grec maison') &&
          allText().toLowerCase().includes('blanc de poulet'),
        'persisted diary entries visible after full DB restart',
      );
      expect(
        (await s.nutritionCore.listUserFoods()).map((f) => f.name),
      ).toEqual(['Yaourt grec maison']);
      expect(
        (await s.db.all('SELECT * FROM sync_queue')).length,
      ).toBeGreaterThanOrEqual(8);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('integrates saved meals, recipes, training-aware goals, and analytics end-to-end on real SQLite v10', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-nutrition-w2-e2e-'));
    const dbPath = join(dir, 'nutrition-w2.db');
    const ownerId = randomUUID();
    let s = await setup(dbPath, ownerId);

    try {
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const breakfast = slots[0]!;

      // Create a finished workout on 2026-09-05 so training-aware goal detects TRAINING day
      const workout = await s.training.start('Leg Day');
      await s.training.finish(workout.id);

      // Save active goal with +300 kcal training day delta
      await s.nutritionAdvanced.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2200,
        proteinG: 160,
        carbsG: 240,
        fatG: 65,
        carbDisplayMode: 'TOTAL_CARBS',
        netCarbsRegion: 'EU',
        dashboardMode: 'MACROS',
        exerciseCalorieMode: 'OFF',
        trainingDayCaloriesDelta: 300,
        trainingDayCarbsDeltaG: 50,
      });

      // Seed a saved meal and a recipe in SQLite v10
      await s.nutritionAdvanced.createSavedMeal({
        name: 'Bol protéiné',
        defaultMealSlotId: breakfast.id,
        items: [
          {
            foodProvider: 'INTERNAL',
            foodExternalId: 'chicken-breast',
            foodName: 'Blanc de poulet cuit',
            servingDescription: '100 g',
            servings: 1,
            nutrients: {
              energy_kcal: { value: 200, unit: 'kcal' },
              protein: { value: 30, unit: 'g' },
              carbohydrates: { value: 10, unit: 'g' },
              fat: { value: 4, unit: 'g' },
            },
          },
        ],
      });

      await s.nutritionAdvanced.createRecipe({
        name: 'Avoine express',
        totalServings: 2,
        totalYieldGrams: 400,
        ingredients: [
          {
            foodProvider: 'INTERNAL',
            foodExternalId: 'oats',
            foodName: 'Flocons d’avoine',
            servingDescription: '100 g',
            servings: 1,
            gramWeight: 100,
            nutrients: {
              energy_kcal: { value: 400, unit: 'kcal' },
              protein: { value: 20, unit: 'g' },
              carbohydrates: { value: 60, unit: 'g' },
              fat: { value: 8, unit: 'g' },
              fiber: { value: 10, unit: 'g' },
            },
          },
        ],
      });

      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              initialDate="2026-09-05"
              todayDate="2026-09-05"
              searchDebounceMs={0}
            />
          </QueryClientProvider>,
        );
      });

      // 1. Diary displays training-aware goal (2200 + 300 = 2500 kcal, TRAINING)
      await waitFor(
        () => allText().includes('Objectif') && allText().includes('2500 kcal'),
        'training-aware daily goal displayed on Diary',
      );

      // 2. Switch to Meals & Recipes -> log Saved Meal (1× = 200 kcal) and Recipe (0.5× = 100 kcal)
      await tap('Outils du journal');
      await tap(fr.nutritionTabMeals);
      await waitFor(
        () =>
          allText().includes('Bol protéiné') &&
          allText().includes('Avoine express'),
        'saved meal and recipe visible',
      );
      await tap(
        `${mealsRecipesFr['mealsRecipes.savedMeals.log']} — Bol protéiné`,
      );
      await tap(`${fr.log} 0.5×`);

      // 3. Switch to Analytics -> verify Dashboard (300 kcal consumed / 2500 target) & Macros by Meal
      await tap('Outils du journal');
      await tap(fr.nutritionTabAnalytics);
      await waitFor(
        () => allText().includes('300') && allText().includes('2500'),
        'nutrient dashboard shows combined 300 kcal against 2500 kcal goal',
      );

      await tap(fr.nutritionAnalyticsByMeal);
      await waitFor(
        () => allText().includes('Petit-déjeuner') && allText().includes('300'),
        'macros by meal shows Petit-déjeuner breakdown',
      );

      // 4. Close and reopen DB on disk -> verify persistence
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      s.close();

      s = await setup(dbPath, ownerId);
      const dayAfter = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(dayAfter.dayTotals.calories).toBe(300);
      expect(dayAfter.dayTotals.fiber).toBe(2.5);
      const resolvedGoalAfter =
        await s.nutritionAdvanced.resolveDailyNutritionGoal('2026-09-05');
      expect(resolvedGoalAfter?.dayType).toBe('TRAINING');
      expect(resolvedGoalAfter?.effectiveCalories).toBe(2500);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('scales matched nutrients accurately on bulk recipe import (never 0 kcal) and wires Smart Logging photo/voice buttons', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-p0-import-smartlog-'));
    const dbPath = join(dir, 'p0.db');
    const ownerId = randomUUID();
    const s = await setup(dbPath, ownerId);

    try {
      await s.nutritionCore.ensureDefaultMealSlots('fr');

      // 1. Verify computeProposalIngredientDraft scales nutrients from matchedFood & handles UNMATCHED cleanly
      const proposals = await s.nutritionAdvanced.matchBulkIngredients(
        '200 g blanc de poulet\n150 g riz blanc cuit\n50 g poudre mystere inconnue',
      );
      expect(proposals).toHaveLength(3);
      const chickenDraft = computeProposalIngredientDraft(proposals[0]!, 0);
      expect(chickenDraft.unmatched).toBe(false);
      expect(chickenDraft.draft.nutrients.energy_kcal?.value).toBeCloseTo(
        330,
        1,
      );
      expect(chickenDraft.draft.nutrients.protein?.value).toBeCloseTo(62, 1);

      const riceDraft = computeProposalIngredientDraft(proposals[1]!, 1);
      expect(riceDraft.unmatched).toBe(false);
      expect(riceDraft.draft.nutrients.energy_kcal?.value).toBeCloseTo(195, 1);

      const unknownDraft = computeProposalIngredientDraft(proposals[2]!, 2);
      expect(unknownDraft.unmatched).toBe(true);
      expect(unknownDraft.draft.nutrients).toEqual({});

      // 2. End-to-end UI bulk import in BoundDiaryView -> persists real scaled kcal (> 0)
      const pickMealPhoto = vi.fn(async () => ({
        uri: 'file:///cache/meal.jpg',
        mimeType: 'image/jpeg',
        byteSize: 4096,
      }));
      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              initialDate="2026-09-05"
              todayDate="2026-09-05"
              searchDebounceMs={0}
              pickMealPhoto={pickMealPhoto}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(() => allText().includes('Petit-déjeuner'), 'diary loaded');

      // Open Meals & Recipes -> Import
      await tap('Outils du journal');
      await tap(fr.nutritionTabMeals);
      await tap(fr.nutritionImportRecipe);
      await typeText(
        mealsRecipesFr['mealsRecipes.import.bulkInput'],
        '200 g blanc de poulet\n150 g riz blanc cuit',
      );
      await tap(mealsRecipesFr['mealsRecipes.import.parseAction']);
      await waitFor(
        () =>
          Boolean(
            findButton(mealsRecipesFr['mealsRecipes.import.confirmToggle']),
          ),
        'bulk proposals parsed',
      );
      await typeText(
        mealsRecipesFr['mealsRecipes.import.recipeName'],
        'Bol poulet riz importé',
      );
      await tap(mealsRecipesFr['mealsRecipes.import.confirmToggle']);
      await tap(mealsRecipesFr['mealsRecipes.import.confirmAction']);

      await waitFor(
        () => allText().includes('Bol poulet riz importé'),
        'imported recipe rendered in list',
      );
      const savedRecipes = await s.nutritionAdvanced.listRecipes();
      expect(savedRecipes).toHaveLength(1);
      expect(
        savedRecipes[0]!.nutrition.perServingNutrients.energy_kcal?.value,
      ).toBeCloseTo(525, 1);
      expect(
        savedRecipes[0]!.nutrition.perServingNutrients.protein?.value,
      ).toBeCloseTo(66.05, 1);

      // 3. Open Smart Logging -> Scan Photo button is wired & enabled, triggers picker & honest CONFIG_REQUIRED
      await tap('Outils du journal');
      await tap(fr.smartLogScanAction);
      await waitFor(
        () => Boolean(findButton('Scanner une photo de repas')),
        'meal scan button rendered',
      );
      await tap('Scanner une photo de repas');
      expect(pickMealPhoto).toHaveBeenCalledWith('GALLERY');

      // Switch to Voice Log -> Record Voice button is wired & enabled
      await tap(fr.smartLogVoiceAction);
      await waitFor(
        () => Boolean(findButton('Dicter un repas')),
        'voice record button rendered',
      );
      await tap('Dicter un repas');
      await waitFor(
        () => allText().includes('Micro cloud non configuré'),
        'honest voice dictation guidance rendered',
      );
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('supports editing an existing entry, creating/editing saved meals, and logging to chosen non-default meal slots', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-s1-p1-e2e-'));
    const dbPath = join(dir, 's1-p1.db');
    const ownerId = randomUUID();
    const s = await setup(dbPath, ownerId);

    try {
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const breakfast = slots[0]!;
      const lunch = slots[1]!;
      const dinner = slots[2]!;

      // Seed an entry in Petit-déjeuner (100g chicken = 165 kcal)
      await s.nutritionCore.quickAddNutrition({
        diaryDate: '2026-09-05',
        mealSlotId: breakfast.id,
        mealName: breakfast.label,
        label: 'Poulet grillé',
        calories: 165,
        protein: 31,
        carbs: 0,
        fat: 3.6,
      });

      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              initialDate="2026-09-05"
              todayDate="2026-09-05"
              searchDebounceMs={0}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () => allText().includes('Poulet grillé'),
        'seeded entry visible',
      );

      // 1. P1 #6: Edit existing entry (2x quantity + move to Déjeuner)
      await tap('Options · Poulet grillé');
      await tap(nutritionCoreFr['nutrition.diary.entryEdit']);
      await typeText(nutritionCoreFr['nutrition.diary.editQuantity'], '2');
      await tap('Déjeuner');
      await tap(nutritionCoreFr['nutrition.diary.editSave']);

      await waitFor(
        () => allText().includes(nutritionCoreFr['nutrition.diary.editSaved']),
        'entry updated confirmation shown',
      );
      const dayAfterEdit = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(dayAfterEdit.entriesBySlot[lunch.id]?.length).toBe(1);
      expect(
        dayAfterEdit.entriesBySlot[lunch.id]?.[0]?.nutrients.energy_kcal?.value,
      ).toBeCloseTo(330, 1);

      // 2. P1 #7: Save filled Déjeuner slot directly as a Saved Meal
      await tap(`${nutritionCoreFr['nutrition.diary.saveAsMeal']} · Déjeuner`);
      await typeText(
        nutritionCoreFr['nutrition.diary.saveAsMealName'],
        'Déjeuner Poulet',
      );
      await tap(nutritionCoreFr['nutrition.diary.saveAsMealConfirm']);

      await waitFor(
        () => allText().includes('Repas enregistré : Déjeuner Poulet.'),
        'slot saved as meal confirmation shown',
      );
      const savedMealsAfterSlot = await s.nutritionAdvanced.listSavedMeals();
      expect(savedMealsAfterSlot.map((m) => m.meal.name)).toContain(
        'Déjeuner Poulet',
      );

      // 3. P1 #7 & #8: Open Meals & Recipes -> edit saved meal + log to Dîner (not slot 0)
      await tap('Outils du journal');
      await tap(fr.nutritionTabMeals);
      await waitFor(
        () => allText().includes('Déjeuner Poulet'),
        'saved meal listed',
      );
      await tap(
        `${mealsRecipesFr['mealsRecipes.savedMeals.edit']} — Déjeuner Poulet`,
      );
      await typeText(
        nutritionCoreFr['nutrition.savedMealEditor.name'],
        'Assiette Poulet',
      );
      await tap(nutritionCoreFr['nutrition.save']);

      await waitFor(
        () => allText().includes('Assiette Poulet'),
        'edited saved meal listed',
      );

      // Choose Dîner slot and log saved meal
      await tap('Dîner (Assiette Poulet)');
      await tap(
        `${mealsRecipesFr['mealsRecipes.savedMeals.log']} — Assiette Poulet`,
      );
      await waitFor(
        () => allText().includes('Assiette Poulet ajouté à Dîner.'),
        'saved meal logged to Dîner toast shown',
      );

      const dayAfterSavedMeal = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(dayAfterSavedMeal.entriesBySlot[dinner.id]?.length).toBe(1);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('opens FoodSearch directly on the current meal slot when initialAction="search"', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-diary-action-search-'));
    const dbPath = join(dir, 'diary-action-search.db');
    const ownerId = randomUUID();
    const s = await setup(dbPath, ownerId);

    try {
      await s.nutritionCore.ensureDefaultMealSlots('fr');
      const client = createLocalQueryClient();

      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              initialAction="search"
              initialDate="2026-09-05"
              todayDate="2026-09-05"
              searchDebounceMs={0}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () =>
          Boolean(findField(nutritionCoreFr['nutrition.search.placeholder'])),
        'FoodSearch input immediately rendered for initialAction="search"',
      );

      await typeText(nutritionCoreFr['nutrition.search.placeholder'], 'poulet');
      await waitFor(
        () => allText().toLowerCase().includes('blanc de poulet'),
        'search result rendered',
      );
      const quickLogBtn = nodes('Pressable').find((n) =>
        String(n.props.accessibilityLabel ?? '')
          .toLowerCase()
          .includes(
            `${nutritionCoreFr['nutrition.search.quickLogLabel'].toLowerCase()} · blanc de poulet`,
          ),
      );
      expect(quickLogBtn).toBeDefined();
      await act(async () => {
        await quickLogBtn!.props.onPress();
      });
      await flush(3);

      const day = await s.nutritionCore.getDayDiary('2026-09-05');
      const totalLogged = Object.values(day.entriesBySlot).reduce(
        (sum, list) => sum + list.length,
        0,
      );
      expect(totalLogged).toBe(1);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
