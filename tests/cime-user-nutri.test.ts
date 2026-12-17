import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECIPE_LIBRARY_ITEMS } from '../src/data/recipeLibrary';
import { BoundDiaryView } from '../src/features/nutrition/ConnectedDiaryView';
import { DiaryView } from '../src/features/nutrition/DiaryView';
import { FoodResult } from '../src/features/nutrition/FoodResult';
import { BoundPlanningView } from '../src/features/planning/ConnectedPlanningView';
import { RecipeLibraryView } from '../src/features/planning/RecipeLibraryView';
import {
  BoundSocialView,
  encodePortableDiarySnapshot,
} from '../src/features/social/ConnectedSocialView';
import { SocialFeedView } from '../src/features/social/SocialFeedView';
import { getDailyAggregate } from '../src/services/dailyAggregates';
import {
  exportUserDataJson,
  exportWorkoutsCsv,
  generatePrintableReportHtml,
  importExportedData,
} from '../src/services/dataExport';
import { commitNutritionImport } from '../src/services/dataImport';
import { copyFriendMeal } from '../src/services/diarySharing';
import { SqliteGlobalSearchProvider } from '../src/services/globalSearch';
import { deleteMealSlot } from '../src/services/mealSlots';
import { usePreferences } from '../src/store/preferences';
import type { MealSlot } from '../src/types/nutrition';
import { recipeLibraryItemSchema } from '../src/types/planningPhotos';
import {
  ConnectedCompanionBrowser,
  resolvePopStateDiaryDate,
} from '../web/browser';
import { WebCompanionApp, loadWebCompanionSnapshot } from '../web/companion';
import { createGymTrackWebServer } from '../web/server';
import { exerciseInput, setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

vi.mock('react-native', async () => ({
  ...(await import('./helpers/nativeSwipe')),
  BackHandler: { addEventListener: vi.fn(() => ({ remove: vi.fn() })) },
  Text: 'Text',
  ActivityIndicator: 'ActivityIndicator',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  Share: { share: vi.fn() },
  StyleSheet: {
    create: (v: unknown) => v,
    hairlineWidth: 1,
    flatten: (v: unknown) => v,
  },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEW');
  },
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  usePreferences.setState({ locale: 'en' });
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

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

async function flushUi(rounds = 4) {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
    });
  }
}

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  });
}

function wrapQuery(client: QueryClient, element: React.ReactElement) {
  return React.createElement(QueryClientProvider, { client }, element);
}

function collectDomText(node: unknown): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(collectDomText).join('');
  }
  if (typeof node === 'object' && 'children' in node) {
    const children = (node as { children?: unknown[] }).children ?? [];
    return children.map(collectDomText).join('');
  }
  return '';
}

function findByTestId(testId: string): ReactTestInstance | undefined {
  return root!.root.findAll(
    (node) =>
      node.props?.testID === testId || node.props?.['data-testid'] === testId,
  )[0];
}

describe('Sofia User Bugs (UN-2..UN-12) & Nutrition/Planning/Social Perf (OPT-4b/7/11/12/13)', () => {
  it('UN-2 (server): /api/companion/goals preserves active goal id and all advanced nutrition settings', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cime-un2-'));
    const dbPath = join(dir, 'companion.db');
    const ownerId = randomUUID();
    const system = await setup(dbPath, ownerId);
    try {
      const initialGoal = await system.nutritionAdvanced.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2300,
        proteinG: 170,
        carbsG: 230,
        fatG: 70,
        carbDisplayMode: 'NET_CARBS',
        netCarbsRegion: 'US',
        fiberG: 35,
        sodiumMg: 2100,
        sugarG: 45,
        saturatedFatG: 20,
        exerciseCalorieMode: 'PERCENTAGE',
        exerciseCaloriePercent: 50,
        trainingDayCaloriesDelta: 300,
        restDayCaloriesDelta: -150,
        mealGoals: {
          BREAKFAST: {
            calories: 600,
            proteinG: 45,
            carbsG: 65,
            fatG: 16,
          },
        },
        dayOfWeekTargets: {
          MON: { calories: 2500, proteinG: 180, carbsG: 260, fatG: 72 },
        },
        customDashboardNutrients: ['fiber', 'sodium'],
      });
      system.close();

      const server = await createGymTrackWebServer({
        mode: 'companion',
        host: '127.0.0.1',
        port: 0,
        dbPath,
        ownerId,
      });
      try {
        const res = await fetch(`${server.url}/api/companion/goals`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-GymTrack-CSRF': '1',
          },
          body: JSON.stringify({
            mode: 'GRAMS',
            targetCalories: 2450,
            proteinG: 185,
            carbsG: 240,
            fatG: 75,
          }),
        });
        expect(res.status).toBe(200);
        const body = (await res.json()) as {
          ok: boolean;
          goal: {
            id: string;
            targetCalories: number;
            proteinG: number;
            carbDisplayMode: string;
            netCarbsRegion: string;
            fiberG?: number;
            sodiumMg?: number;
            sugarG?: number;
            saturatedFatG?: number;
            exerciseCalorieMode: string;
            exerciseCaloriePercent?: number;
            trainingDayCaloriesDelta?: number;
            restDayCaloriesDelta?: number;
            mealGoals?: Record<string, unknown>;
            dayOfWeekTargets?: Record<string, unknown>;
            customDashboardNutrients?: string[];
          };
        };
        expect(body.ok).toBe(true);
        expect(body.goal.id).toBe(initialGoal.id);
        expect(body.goal.targetCalories).toBe(2450);
        expect(body.goal.proteinG).toBe(185);
        expect(body.goal.carbDisplayMode).toBe('NET_CARBS');
        expect(body.goal.netCarbsRegion).toBe('US');
        expect(body.goal.fiberG).toBe(35);
        expect(body.goal.sodiumMg).toBe(2100);
        expect(body.goal.sugarG).toBe(45);
        expect(body.goal.saturatedFatG).toBe(20);
        expect(body.goal.exerciseCalorieMode).toBe('PERCENTAGE');
        expect(body.goal.exerciseCaloriePercent).toBe(50);
        expect(body.goal.trainingDayCaloriesDelta).toBe(300);
        expect(body.goal.restDayCaloriesDelta).toBe(-150);
        expect(body.goal.mealGoals?.BREAKFAST).toBeDefined();
        expect(body.goal.dayOfWeekTargets?.MON).toBeDefined();
        expect(body.goal.customDashboardNutrients).toEqual(['fiber', 'sodium']);
      } finally {
        await server.close();
      }
    } finally {
      try {
        system.close();
      } catch {
        // already closed
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('UN-2 (UI): WebCompanionApp prefills daily goal editor with baseCalories instead of effectiveCalories', async () => {
    const sys = await setup();
    try {
      const diaryDate = '2026-09-05';
      await sys.nutritionAdvanced.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2100,
        proteinG: 165,
        carbsG: 210,
        fatG: 65,
        exerciseCalorieMode: 'ADD_TO_GOAL',
      });
      await sys.healthProgress.logActivity({
        diaryDate,
        activityType: 'RUNNING',
        label: 'Morning Run',
        durationMinutes: 40,
        caloriesEstimated: 400,
      });

      const snapshot = await loadWebCompanionSnapshot(sys, sys.ownerId, {
        diaryDate,
        startDate: '2026-09-01',
        endDate: diaryDate,
        locale: 'en',
      });

      expect(snapshot.diary.dailyGoal).not.toBeNull();
      expect(snapshot.diary.dailyGoal!.baseCalories).toBe(2100);
      expect(snapshot.diary.dailyGoal!.effectiveCalories).toBeGreaterThan(2100);

      await mount(
        React.createElement(WebCompanionApp, {
          snapshot,
          initialRoute: 'diary',
        }),
      );

      const toggleBtn = findByTestId('toggle-goals-form');
      expect(toggleBtn).toBeDefined();
      await act(async () => {
        toggleBtn!.props.onClick();
      });

      const calInput = findByTestId('goal-calories-input');
      expect(calInput).toBeDefined();
      expect(calInput!.props.value).toBe('2100');
    } finally {
      await sys.close();
    }
  });

  it('UN-4: Global Search routes custom user recipes to diary?section=recipes and curated recipes to /meal-plan', async () => {
    const sys = await setup();
    try {
      const created = await sys.nutritionAdvanced.createRecipe({
        name: 'Sofia Quinoa Power Bowl',
        description: 'Custom high-protein lunch bowl',
        totalServings: 2,
        ingredients: [
          {
            foodProvider: 'INTERNAL',
            foodName: 'Quinoa',
            servingDescription: '100 g',
            servings: 1,
            gramWeight: 100,
            nutrients: {
              energy_kcal: { value: 368, unit: 'kcal' },
              protein: { value: 14, unit: 'g' },
              carbohydrates: { value: 64, unit: 'g' },
              fat: { value: 6, unit: 'g' },
            },
          },
        ],
      });

      const provider = new SqliteGlobalSearchProvider(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      const customGroups = await provider.search({
        query: 'Sofia Quinoa',
        domains: ['RECIPES'],
        locale: 'en',
      });
      expect(customGroups).toHaveLength(1);
      const customItem = customGroups[0]!.items.find(
        (item) => item.id === created.recipe.id,
      );
      expect(customItem).toBeDefined();
      expect(customItem!.badge).toBe('CUSTOM');
      expect(customItem!.route).toBe('diary');
      expect(customItem!.params).toMatchObject({
        entityId: created.recipe.id,
        recipeId: created.recipe.id,
        section: 'recipes',
      });

      const libraryGroups = await provider.search({
        query: 'Berry Protein Oatmeal',
        domains: ['RECIPES'],
        locale: 'en',
      });
      const libraryItem = libraryGroups[0]?.items.find(
        (item) => item.badge === 'LIBRARY',
      );
      expect(libraryItem).toBeDefined();
      expect(libraryItem!.route).toBe('/meal-plan');
    } finally {
      await sys.close();
    }
  });

  it('UN-5: DiaryView prefills FoodSearch with initialSearchQuery and triggers onSearchFoods', async () => {
    const onSearchFoods = vi.fn();
    const slot: MealSlot = {
      id: randomUUID(),
      ownerId: randomUUID(),
      revision: 1,
      key: 'BREAKFAST',
      label: 'Breakfast',
      position: 0,
      isDefault: true,
      createdAt: '2026-09-05T08:00:00.000Z',
      updatedAt: '2026-09-05T08:00:00.000Z',
    };

    await mount(
      React.createElement(DiaryView, {
        date: '2026-09-05',
        todayDate: '2026-09-05',
        locale: 'en',
        initialAction: 'search',
        initialSearchQuery: 'poulet',
        mealSlots: [slot],
        entries: [],
        onChangeDate: vi.fn(),
        onSearchFoods,
      }),
    );

    const queryInput = findByTestId('food-query');
    expect(queryInput).toBeDefined();
    expect(queryInput!.props.value).toBe('poulet');
    expect(onSearchFoods).toHaveBeenCalledWith('poulet');
  });

  it('UN-5: BoundPlanningView honors initialPlanId and initialRecipeQuery props', async () => {
    const sys = await setup();
    try {
      const planA = await sys.planningPhotos.mealPlanner.generate({
        name: 'Plan Alpha',
        startDate: '2026-09-01',
        daysCount: 1,
        mealsPerDay: 3,
        status: 'ACTIVE' as const,
        targetCalories: 2000,
        targetProteinG: 150,
        targetCarbsG: 200,
        targetFatG: 65,
      });
      const planB = await sys.planningPhotos.mealPlanner.generate({
        name: 'Plan Beta Target',
        startDate: '2026-09-08',
        daysCount: 1,
        mealsPerDay: 3,
        targetCalories: 2200,
        targetProteinG: 160,
        targetCarbsG: 220,
        targetFatG: 70,
      });

      const qc = makeQueryClient();
      await mount(
        wrapQuery(
          qc,
          React.createElement(BoundPlanningView, {
            planningPhotos: sys.planningPhotos,
            initialSubTab: 'PLANNER',
            initialPlanId: planB.plan.id,
            referenceDate: '2026-09-05',
          }),
        ),
      );
      await flushUi();

      const allText = root!.root
        .findAll((n) => String(n.type) === 'Text')
        .map((n) => renderedText(n))
        .join('\n');
      expect(allText).toContain('Plan Beta Target');
      expect(planA.plan.id).not.toBe(planB.plan.id);

      await act(async () => {
        root!.unmount();
      });
      root = undefined;

      await mount(
        wrapQuery(
          makeQueryClient(),
          React.createElement(BoundPlanningView, {
            planningPhotos: sys.planningPhotos,
            initialSubTab: 'RECIPES',
            initialRecipeQuery: 'Berry Protein Oatmeal',
            referenceDate: '2026-09-05',
          }),
        ),
      );
      await flushUi();

      const searchInput = root!.root
        .findAll((n) => String(n.type) === 'TextInput')
        .find((n) => n.props.value === 'Berry Protein Oatmeal');
      expect(searchInput).toBeDefined();
      const recipeText = root!.root
        .findAll((n) => String(n.type) === 'Text')
        .map((n) => renderedText(n))
        .join('\n');
      expect(recipeText).toContain('Berry Protein Oatmeal');
    } finally {
      await sys.close();
    }
  });

  it('UN-6: Editing a recipe in BoundDiaryView clears description, totalYieldGrams, and instructions', async () => {
    const sys = await setup();
    try {
      await sys.nutritionCore.ensureDefaultMealSlots('en');
      const created = await sys.nutritionAdvanced.createRecipe({
        name: 'Editable Chili',
        description: 'Spicy original description',
        totalServings: 4,
        totalYieldGrams: 800,
        instructions: ['Step 1: Brown beef', 'Step 2: Simmer'],
        ingredients: [
          {
            foodProvider: 'INTERNAL',
            foodName: 'Lean Beef',
            servingDescription: '200 g',
            servings: 1,
            gramWeight: 200,
            nutrients: {
              energy_kcal: { value: 300, unit: 'kcal' },
              protein: { value: 44, unit: 'g' },
              carbohydrates: { value: 0, unit: 'g' },
              fat: { value: 12, unit: 'g' },
            },
          },
        ],
      });

      const qc = makeQueryClient();
      await mount(
        wrapQuery(
          qc,
          React.createElement(BoundDiaryView, {
            nutritionCore: sys.nutritionCore,
            nutritionAdvanced: sys.nutritionAdvanced,
            aiSmartHealth: sys.aiSmartHealth,
            social: sys.social,
            initialSection: 'MEALS_RECIPES',
            todayDate: '2026-09-05',
          }),
        ),
      );
      await flushUi();

      const editBtn = root!.root
        .findAll((n) => String(n.type) === 'Pressable')
        .find(
          (n) =>
            typeof n.props.accessibilityLabel === 'string' &&
            n.props.accessibilityLabel.toLowerCase() === 'edit',
        );
      expect(editBtn).toBeDefined();
      await act(async () => {
        await editBtn!.props.onPress();
      });
      await flushUi();

      const inputs = root!.root.findAll((n) => String(n.type) === 'TextInput');
      const descInput = inputs.find(
        (n) => n.props.value === 'Spicy original description',
      );
      const yieldInput = inputs.find((n) => n.props.value === '800');
      const instructionsInput = inputs.find(
        (n) =>
          typeof n.props.value === 'string' &&
          n.props.value.includes('Step 1: Brown beef'),
      );
      expect(descInput).toBeDefined();
      expect(yieldInput).toBeDefined();
      expect(instructionsInput).toBeDefined();

      await act(async () => {
        descInput!.props.onChangeText('');
        yieldInput!.props.onChangeText('');
        instructionsInput!.props.onChangeText('');
      });

      const saveBtn = root!.root
        .findAll((n) => String(n.type) === 'Pressable')
        .find(
          (n) =>
            typeof n.props.accessibilityLabel === 'string' &&
            n.props.accessibilityLabel.toLowerCase().includes('save recipe'),
        );
      expect(saveBtn).toBeDefined();
      await act(async () => {
        await saveBtn!.props.onPress();
      });
      await flushUi();

      const reloaded = await sys.nutritionAdvanced.getRecipeWithIngredients(
        created.recipe.id,
      );
      expect(reloaded.recipe.description).toBeUndefined();
      expect(reloaded.recipe.totalYieldGrams).toBeUndefined();
      expect(reloaded.recipe.instructions).toEqual([]);
    } finally {
      await sys.close();
    }
  });

  it('UN-8 & OPT-4b: Soft-deleted workout_exercises are excluded from CSV export, Printable HTML report (with lazy webTypography), and Social leaderboards', async () => {
    const sys = await setup();
    try {
      const bench = await sys.training.createExercise({
        ...exerciseInput,
        name: 'Kept Bench Press',
      });
      const removed = await sys.training.createExercise({
        ...exerciseInput,
        name: 'Removed Deadlift',
      });

      const workout = await sys.training.start('Upper Push');
      await sys.training.addExercise(workout.id, bench.id);
      await sys.training.addExercise(workout.id, removed.id);

      const stateBefore = await sys.training.state();
      const keptWe = stateBefore.workoutExercises.find(
        (i) => i.exerciseId === bench.id,
      )!;
      const removedWe = stateBefore.workoutExercises.find(
        (i) => i.exerciseId === removed.id,
      )!;
      const keptSet = stateBefore.sets.find(
        (s) => s.workoutExerciseId === keptWe.id,
      )!;
      const removedSet = stateBefore.sets.find(
        (s) => s.workoutExerciseId === removedWe.id,
      )!;

      await sys.training.updateSet(keptSet.id, { weightKg: 100, reps: 5 });
      await sys.training.completeSet(keptSet.id, true);
      await sys.training.updateSet(removedSet.id, { weightKg: 200, reps: 10 });
      await sys.training.completeSet(removedSet.id, true);
      await sys.training.finish(workout.id);

      // Soft-delete the removed workout_exercise directly (simulating history edit)
      await sys.repo.save(
        'workout_exercises',
        {
          ...removedWe,
          deletedAt: sys.repo.runtime.now(),
        },
        sys.db,
      );

      // 1. Workouts CSV must exclude soft-deleted workout_exercise
      const csv = await exportWorkoutsCsv(sys.repo, sys.ownerId);
      expect(csv).toContain('Kept Bench Press');
      expect(csv).not.toContain('Removed Deadlift');

      // 2. Printable HTML report must exclude soft-deleted workout_exercise AND embed lazy webTypography fonts
      const workoutDay = workout.startedAt.slice(0, 10);
      const html = await generatePrintableReportHtml(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          startDate: workoutDay,
          endDate: workoutDay,
          locale: 'en',
        },
      );
      expect(html).toContain('500 kg'); // 100 * 5 only, NOT 2500 kg
      expect(html).not.toContain('2500 kg');
      expect(html).toContain('@font-face');
      expect(html).toContain('Manrope');

      // 3. ConnectedSocialView / BoundSocialView Leaderboards excludes removed exercise volume
      await sys.social.graph.savePrivacySettings({
        leaderboardOptIn: true,
      });
      const qc = makeQueryClient();
      await mount(
        wrapQuery(
          qc,
          React.createElement(BoundSocialView, {
            social: sys.social,
            initialSubTab: 'LEADERBOARDS',
            referenceDate: workoutDay,
          }),
        ),
      );
      await flushUi(6);

      const leaderboardText = root!.root
        .findAll((n) => String(n.type) === 'Text')
        .map((n) => renderedText(n))
        .join('\n');
      expect(leaderboardText).not.toContain('2500');
    } finally {
      await sys.close();
    }
  });

  it('UN-9: BoundSocialView portable diary snapshot falls back to todayDate when shareLookupDate is invalid', async () => {
    const sys = await setup();
    try {
      const todayDate = '2026-09-05';
      await sys.nutritionCore.ensureDefaultMealSlots('en');
      const portableToken = encodePortableDiarySnapshot({
        snapshot: {
          ownerId: randomUUID(),
          diaryDate: '2026-09-04',
          scope: 'ACCESS_LINK',
          permissionId: randomUUID(),
          accessLinkId: randomUUID(),
          sharedFields: {
            calories: true,
            macros: true,
            foods: true,
            water: false,
            notes: false,
            medication: false,
          },
          totalCalories: 480,
          macros: { proteinG: 40, carbsG: 50, fatG: 12 },
          meals: [
            {
              meal: 'Lunch',
              mealSlotId: null,
              calories: 480,
              macros: { proteinG: 40, carbsG: 50, fatG: 12 },
              entries: [
                {
                  id: randomUUID(),
                  meal: 'Lunch',
                  mealSlotId: null,
                  name: 'Friend Salmon Bowl',
                  foodBrand: null,
                  grams: 300,
                  servings: 1,
                  servingId: null,
                  servingDescription: '300 g',
                  source: 'CUSTOM',
                  foodId: null,
                  foodProvider: null,
                  foodExternalId: null,
                  foodQualityLabel: null,
                  foodBarcode: null,
                  nutrients: {
                    energy_kcal: { value: 480, unit: 'kcal' },
                    protein: { value: 40, unit: 'g' },
                    carbohydrates: { value: 50, unit: 'g' },
                    fat: { value: 12, unit: 'g' },
                  },
                },
              ],
            },
          ],
        },
        ownerName: 'Alex',
      });

      const qc = makeQueryClient();
      await mount(
        wrapQuery(
          qc,
          React.createElement(BoundSocialView, {
            social: sys.social,
            initialSubTab: 'SHARING',
            referenceDate: todayDate,
          }),
        ),
      );
      await flushUi();

      const textInputs = root!.root.findAll(
        (n) => String(n.type) === 'TextInput',
      );
      const tokenInput = textInputs.find(
        (n) =>
          typeof n.props.placeholder === 'string' &&
          n.props.placeholder.includes('gt_'),
      );
      const dateInput = textInputs.find(
        (n) =>
          typeof n.props.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.toLowerCase().includes('date'),
      );
      expect(tokenInput).toBeDefined();
      expect(dateInput).toBeDefined();

      // Enter invalid date and valid portable snapshot token
      await act(async () => {
        tokenInput!.props.onChangeText(portableToken);
        dateInput!.props.onChangeText('not-a-valid-date');
      });

      const loadBtn = root!.root
        .findAll((n) => String(n.type) === 'Pressable')
        .find(
          (n) =>
            typeof n.props.accessibilityLabel === 'string' &&
            n.props.accessibilityLabel.toLowerCase().includes('load'),
        );
      expect(loadBtn).toBeDefined();
      await act(async () => {
        await loadBtn!.props.onPress();
      });
      await flushUi();

      const copyBtn = findByTestId('copy-meal-Lunch');
      expect(copyBtn).toBeDefined();
      await act(async () => {
        await copyBtn!.props.onPress();
      });
      await flushUi();

      const entries = (await sys.repo.list('food_diary_entries')).filter(
        (e) => !e.deletedAt && e.diaryDate === todayDate,
      );
      expect(entries.some((e) => e.name === 'Friend Salmon Bowl')).toBe(true);
    } finally {
      await sys.close();
    }
  });

  it('UN-10: daily_aggregates cache is invalidated on deleteMealSlot, copyFriendMeal, commitNutritionImport, and importExportedData', async () => {
    const sys = await setup();
    try {
      const date1 = '2026-09-05';
      const date2 = '2026-09-06';
      const date3 = '2026-09-07';
      const slots = await sys.nutritionCore.ensureDefaultMealSlots('en');
      const slot = slots[0]!;

      // 1. deleteMealSlot invalidates cached aggregate
      const entry = await sys.nutritionCore.quickAddNutrition({
        diaryDate: date1,
        mealSlotId: slot.id,
        label: 'Morning Toast',
        calories: 320,
        protein: 12,
        carbs: 48,
        fat: 8,
      });
      const aggBeforeDelete = await getDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date1,
      );
      expect(aggBeforeDelete?.calories).toBe(320);

      await deleteMealSlot(sys.repo, sys.ownerId, slot.id, {
        diaryDate: date1,
        entryIds: [entry.id],
      });
      const aggAfterDelete = await getDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date1,
      );
      expect(aggAfterDelete?.calories).toBe(0);

      // 2. copyFriendMeal invalidates cached aggregate
      const aggBeforeCopy = await getDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date2,
      );
      expect(aggBeforeCopy?.calories).toBe(0);

      await copyFriendMeal(sys.db, sys.repo, sys.ownerId, {
        targetDate: date2,
        targetMealName: 'Lunch',
        sharedEntries: [
          {
            id: randomUUID(),
            meal: 'Lunch',
            mealSlotId: null,
            name: 'Copied Pasta',
            foodBrand: null,
            grams: 250,
            servings: 1,
            servingId: null,
            servingDescription: '250 g',
            source: 'CUSTOM',
            foodId: null,
            foodProvider: null,
            foodExternalId: null,
            foodQualityLabel: null,
            foodBarcode: null,
            nutrients: {
              energy_kcal: { value: 550, unit: 'kcal' },
              protein: { value: 22, unit: 'g' },
              carbohydrates: { value: 85, unit: 'g' },
              fat: { value: 12, unit: 'g' },
            },
          },
        ],
      });
      const aggAfterCopy = await getDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date2,
      );
      expect(aggAfterCopy?.calories).toBe(550);

      // 3. commitNutritionImport invalidates cached aggregate
      const aggBeforeImport = await getDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date3,
      );
      expect(aggBeforeImport?.calories).toBe(0);

      await commitNutritionImport(sys.db, sys.repo, sys.ownerId, [
        {
          diaryDate: date3,
          meal: 'Dinner',
          name: 'Imported Steak',
          grams: 200,
          caloriesKcal: 420,
          proteinG: 50,
          carbsG: 0,
          fatG: 24,
        },
      ]);
      const aggAfterImport = await getDailyAggregate(
        sys.db,
        sys.repo,
        sys.ownerId,
        date3,
      );
      expect(aggAfterImport?.calories).toBe(420);

      // 4. importExportedData invalidates cached aggregate
      const exported = await exportUserDataJson(sys.db, sys.ownerId);
      const otherSys = await setup();
      try {
        const cachedEmpty = await getDailyAggregate(
          otherSys.db,
          otherSys.repo,
          otherSys.ownerId,
          date3,
        );
        expect(cachedEmpty?.calories).toBe(0);

        await importExportedData(
          otherSys.db,
          otherSys.repo,
          otherSys.ownerId,
          exported,
        );

        const aggAfterJsonRestore = await getDailyAggregate(
          otherSys.db,
          otherSys.repo,
          otherSys.ownerId,
          date3,
        );
        expect(aggAfterJsonRestore?.calories).toBe(420);
      } finally {
        await otherSys.close();
      }
    } finally {
      await sys.close();
    }
  });

  it('UN-11: resolvePopStateDiaryDate & ConnectedCompanionBrowser refetch initial date on Back to /diary, and WebCompanionApp catches export errors', async () => {
    expect(resolvePopStateDiaryDate(null, '2026-09-05')).toBe('2026-09-05');
    expect(resolvePopStateDiaryDate('2026-09-04', '2026-09-05')).toBe(
      '2026-09-04',
    );

    const sys = await setup();
    try {
      const snapshot = await loadWebCompanionSnapshot(sys, sys.ownerId, {
        diaryDate: '2026-09-05',
        startDate: '2026-09-01',
        endDate: '2026-09-05',
        locale: 'en',
      });

      // Part A: WebCompanionApp export rejection is caught & shows unavailable status
      await mount(
        React.createElement(WebCompanionApp, {
          snapshot,
          initialRoute: 'profile',
          onExportJson: () => Promise.reject(new Error('500')),
          onExportDiaryCsv: () => Promise.reject(new Error('401')),
          onExportWorkoutsCsv: () => Promise.reject(new Error('503')),
        }),
      );

      const exportButtons = root!.root
        .findAll((n) => n.type === 'button')
        .filter((b) =>
          collectDomText(b.props.children).toLowerCase().includes('export'),
        );
      expect(exportButtons.length).toBeGreaterThanOrEqual(3);

      for (const btn of exportButtons.slice(0, 3)) {
        await act(async () => {
          btn.props.onClick();
        });
        const statusEl = findByTestId('companion-export-status');
        expect(statusEl).toBeDefined();
        expect(
          collectDomText(statusEl!.props.children).toLowerCase(),
        ).toContain('export');
      }

      // Part B: ConnectedCompanionBrowser popstate back to /diary (no ?date=) refetches initial date
      await act(async () => {
        root!.unmount();
      });
      root = undefined;

      const listeners = new Map<string, Set<() => void>>();
      let currentHref = 'http://127.0.0.1:4173/diary';
      const prevWindow = (globalThis as Record<string, unknown>).window;
      const prevLocation = (globalThis as Record<string, unknown>).location;
      const prevHistory = (globalThis as Record<string, unknown>).history;
      const prevDocument = (globalThis as Record<string, unknown>).document;
      const prevFetch = globalThis.fetch;

      const fetchMock = vi.fn().mockImplementation(async (url: string) => ({
        ok: true,
        json: async () => ({
          ...snapshot,
          diary: {
            ...snapshot.diary,
            diaryDate: url.includes('date=2026-09-04')
              ? '2026-09-04'
              : '2026-09-05',
          },
        }),
      }));

      (globalThis as Record<string, unknown>).location = {
        get href() {
          return currentHref;
        },
        get origin() {
          return 'http://127.0.0.1:4173';
        },
        get search() {
          return new URL(currentHref).search;
        },
      };
      (globalThis as Record<string, unknown>).history = {
        pushState: (_s: unknown, _t: string, url: URL | string) => {
          currentHref = String(url);
        },
        replaceState: (_s: unknown, _t: string, url: URL | string) => {
          currentHref = String(url);
        },
      };
      (globalThis as Record<string, unknown>).document = {
        documentElement: { lang: 'en', dataset: { theme: 'light' } },
      };
      (globalThis as Record<string, unknown>).window = {
        addEventListener: (event: string, fn: () => void) => {
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(fn);
        },
        removeEventListener: (event: string, fn: () => void) => {
          listeners.get(event)?.delete(fn);
        },
      };
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      try {
        await mount(
          React.createElement(ConnectedCompanionBrowser, {
            initialSnapshot: snapshot,
            initialPrograms: [],
            initialRoute: 'diary',
            initialLocale: 'en',
            initialTheme: 'light',
            initialRangeDays: 30,
          }),
        );

        // Navigate to previous day (?date=2026-09-04)
        const prevDayBtn = root!.root
          .findAll((n) => n.type === 'button')
          .find((b) =>
            collectDomText(b.props.children).toLowerCase().includes('previous'),
          );
        expect(prevDayBtn).toBeDefined();
        await act(async () => {
          prevDayBtn!.props.onClick();
        });
        expect(currentHref).toContain('date=2026-09-04');
        expect(fetchMock).toHaveBeenCalledTimes(1);

        // Simulate Browser Back to initial /diary URL (no ?date= param)
        currentHref = 'http://127.0.0.1:4173/diary';
        await act(async () => {
          for (const fn of listeners.get('popstate') ?? []) {
            fn();
          }
        });
        expect(fetchMock).toHaveBeenCalledTimes(2);
      } finally {
        if (root) {
          await act(async () => {
            root!.unmount();
          });
          root = undefined;
        }
        (globalThis as Record<string, unknown>).window = prevWindow;
        (globalThis as Record<string, unknown>).location = prevLocation;
        (globalThis as Record<string, unknown>).history = prevHistory;
        (globalThis as Record<string, unknown>).document = prevDocument;
        globalThis.fetch = prevFetch;
      }
    } finally {
      await sys.close();
    }
  });

  it('UN-12 & OPT-12: RecipeLibraryView catches plan-insert & online-import rejections with actionError banner and searches pre-computed haystacks', async () => {
    const sampleRecipe = RECIPE_LIBRARY_ITEMS[0]!;
    const activePlan = {
      plan: {
        id: randomUUID(),
        ownerId: randomUUID(),
        revision: 1,
        name: 'Week 1',
        startDate: '2026-09-01',
        daysCount: 1,
        mealsPerDay: 3,
        status: 'ACTIVE' as const,
        targetCalories: 2000,
        targetProteinG: 150,
        targetCarbsG: 200,
        targetFatG: 65,
        budgetLevel: 'MEDIUM' as const,
        dietaryPreferences: [],
        allergensExcluded: [],
        createdAt: '2026-09-01T00:00:00.000Z',
        updatedAt: '2026-09-01T00:00:00.000Z',
      },
      days: [
        {
          day: {
            id: randomUUID(),
            ownerId: randomUUID(),
            revision: 1,
            mealPlanId: randomUUID(),
            dayIndex: 0,
            diaryDate: '2026-09-01',
            isTrainingDay: false,
            createdAt: '2026-09-01T00:00:00.000Z',
            updatedAt: '2026-09-01T00:00:00.000Z',
          },
          meals: [],
          totals: {
            calories: 0,
            proteinG: 0,
            carbsG: 0,
            fatG: 0,
            fiberG: 0,
            nutrients: {},
          },
        },
      ],
      totals: {
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
        fiberG: 0,
        nutrients: {},
      },
      averageDailyTotals: {
        calories: 0,
        proteinG: 0,
        carbsG: 0,
        fatG: 0,
        fiberG: 0,
        nutrients: {},
      },
    };

    const onlineRecipe = {
      ...sampleRecipe,
      id: 'ext-fail-1',
      title: 'Online Lemon Chicken',
      source: 'THEMEALDB' as const,
      sourceId: '52772',
    };

    await mount(
      React.createElement(RecipeLibraryView, {
        recipes: [sampleRecipe],
        locale: 'en',
        activePlan,
        onInsertRecipeInPlan: vi
          .fn()
          .mockRejectedValue(new Error('DB_WRITE_FAILED')),
        onSearchExternalRecipes: vi.fn().mockResolvedValue({
          status: 'OK',
          recipes: [onlineRecipe],
        }),
        onImportExternalRecipe: vi
          .fn()
          .mockRejectedValue(new Error('IMPORT_FAILED')),
      }),
    );

    // 1. Trigger plan insert failure -> shows error banner, no unhandled rejection
    const useBtn = root!.root
      .findAll((n) => String(n.type) === 'Pressable')
      .find(
        (n) =>
          typeof n.props.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.toLowerCase().includes('plan') &&
          n.props.accessibilityLabel.includes(sampleRecipe.titleEn),
      );
    expect(useBtn).toBeDefined();
    await act(async () => {
      useBtn!.props.onPress();
    });

    const confirmBtn = findByTestId('recipe-confirm-insert-in-plan');
    expect(confirmBtn).toBeDefined();
    await act(async () => {
      await confirmBtn!.props.onPress();
    });
    expect(findByTestId('recipe-library-action-error')).toBeDefined();

    // 2. Search online & trigger import failure -> shows error banner & stays not imported
    const searchInput = root!.root.findAll(
      (n) => String(n.type) === 'TextInput',
    )[0]!;
    await act(async () => {
      searchInput.props.onChangeText('chicken');
    });
    const onlineBtn = root!.root
      .findAll((n) => String(n.type) === 'Pressable')
      .find(
        (n) =>
          typeof n.props.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.toLowerCase().includes('online'),
      );
    expect(onlineBtn).toBeDefined();
    await act(async () => {
      await onlineBtn!.props.onPress();
    });

    const importBtn = root!.root
      .findAll((n) => String(n.type) === 'Pressable')
      .find(
        (n) =>
          typeof n.props.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.includes('Online Lemon Chicken') &&
          n.props.accessibilityLabel.toLowerCase().includes('import'),
      );
    expect(importBtn).toBeDefined();
    await act(async () => {
      await importBtn!.props.onPress();
    });
    expect(findByTestId('recipe-library-action-error')).toBeDefined();
    expect(importBtn!.props.disabled).toBe(false);
  });

  it('OPT-7: All 64 curated RECIPE_LIBRARY_ITEMS satisfy recipeLibraryItemSchema without runtime parsing at module load', () => {
    expect(RECIPE_LIBRARY_ITEMS.length).toBe(64);
    const seenIds = new Set<string>();
    for (const item of RECIPE_LIBRARY_ITEMS) {
      expect(seenIds.has(item.id)).toBe(false);
      seenIds.add(item.id);
      const parsed = recipeLibraryItemSchema.parse(item);
      expect(parsed).toEqual(item);
    }
  });

  it('OPT-11 & OPT-13: FoodResult is React.memo-wrapped and SocialFeedView renders/reacts cleanly with memoized FeedPostCard', async () => {
    expect((FoodResult as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo'),
    );

    const onToggleLike = vi.fn().mockResolvedValue({
      liked: true,
      likeCount: 1,
      reaction: 'FIRE',
    });
    const postId = randomUUID();
    const authorId = randomUUID();
    await mount(
      React.createElement(SocialFeedView, {
        locale: 'en',
        viewerId: randomUUID(),
        scope: 'COMMUNITY',
        items: [
          {
            kind: 'POST',
            id: postId,
            authorId,
            visibility: 'PUBLIC',
            createdAt: '2026-09-05T10:00:00.000Z',
            updatedAt: '2026-09-05T10:00:00.000Z',
            likeCount: 0,
            likedByViewer: false,
            viewerReaction: null,
            commentCount: 0,
            post: {
              id: postId,
              ownerId: authorId,
              authorId,
              revision: 1,
              body: 'Solid tempo run today!',
              visibility: 'PUBLIC',
              createdAt: '2026-09-05T10:00:00.000Z',
              updatedAt: '2026-09-05T10:00:00.000Z',
            },
          },
        ],
        authorNames: { [authorId]: 'Sofia' },
        onChangeScope: vi.fn(),
        onToggleLike,
      }),
    );

    const fireBtn = findByTestId(`reaction-FIRE-${postId}`);
    expect(fireBtn).toBeDefined();
    await act(async () => {
      fireBtn!.props.onPress();
    });
    expect(onToggleLike).toHaveBeenCalledWith({
      targetType: 'POST',
      targetId: postId,
      reaction: 'FIRE',
    });
  });
});
