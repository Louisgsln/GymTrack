import { renderedText } from './helpers/renderedText';
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECIPE_LIBRARY_ITEMS } from '../src/data/recipeLibrary';
import { BoundPlanningView } from '../src/features/planning/ConnectedPlanningView';
import { MealPlannerView } from '../src/features/planning/MealPlannerView';
import { PantryView } from '../src/features/planning/PantryView';
import { RecipeLibraryView } from '../src/features/planning/RecipeLibraryView';
import {
  mealPlannerEn,
  mealPlannerFr,
  tMealPlanner,
} from '../src/i18n/mealPlanner';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { createPlanningPhotosServices } from '../src/services/planningPhotos';
import type { MealPlanDetails } from '../src/services/mealPlanner';
import { usePreferences } from '../src/store/preferences';
import { DomainError } from '../src/utils/errors';
import { setup } from './helpers/database';

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  Share: { share: vi.fn() },
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('useServices should not be called by BoundPlanningView');
  },
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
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

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findField = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeText(label: string, value: string) {
  const input = findField(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const NOW = '2026-09-15T10:00:00.000Z';

const SAMPLE_PLAN_DETAILS: MealPlanDetails = {
  plan: {
    id: '00000000-0000-4000-8000-000000000501',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    name: 'Strength Block Week',
    startDate: '2026-09-14',
    daysCount: 2,
    targetCalories: 2200,
    targetProteinG: 150,
    targetCarbsG: 230,
    targetFatG: 70,
    mealsPerDay: 2,
    budgetLevel: 'MEDIUM',
    status: 'ACTIVE',
    deletedAt: null,
  },
  days: [
    {
      day: {
        id: '00000000-0000-4000-8000-000000000511',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        mealPlanId: '00000000-0000-4000-8000-000000000501',
        dayIndex: 0,
        diaryDate: '2026-09-14',
        isTrainingDay: true,
        targetCalories: 2420,
        deletedAt: null,
      },
      meals: [
        {
          id: '00000000-0000-4000-8000-000000000521',
          ownerId: OWNER_ID,
          revision: 1,
          createdAt: NOW,
          updatedAt: NOW,
          mealPlanDayId: '00000000-0000-4000-8000-000000000511',
          mealPlanId: '00000000-0000-4000-8000-000000000501',
          position: 0,
          slotKey: 'LUNCH',
          title: 'Grilled Chicken, Quinoa & Broccoli Bowl',
          sourceType: 'RECIPE_LIBRARY',
          sourceId: 'lib-chicken-quinoa-bowl',
          servings: 1.5,
          prepMinutes: 15,
          nutrients: {
            energy_kcal: { value: 837, unit: 'kcal' },
            protein: { value: 74.6, unit: 'g' },
            carbohydrates: { value: 81.4, unit: 'g' },
            fat: { value: 23.7, unit: 'g' },
          },
          ingredients: [
            {
              name: 'Chicken breast',
              normalizedName: 'chicken breast',
              quantity: 240,
              unit: 'g',
              category: 'PROTEIN',
            },
          ],
          loggedDiaryEntryId: null,
          loggedAt: null,
          deletedAt: null,
        },
      ],
      totals: {
        calories: 837,
        proteinG: 74.6,
        carbsG: 81.4,
        fatG: 23.7,
        nutrients: {
          energy_kcal: { value: 837, unit: 'kcal' },
          protein: { value: 74.6, unit: 'g' },
          carbohydrates: { value: 81.4, unit: 'g' },
          fat: { value: 23.7, unit: 'g' },
        },
      },
    },
    {
      day: {
        id: '00000000-0000-4000-8000-000000000512',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        mealPlanId: '00000000-0000-4000-8000-000000000501',
        dayIndex: 1,
        diaryDate: '2026-09-15',
        isTrainingDay: false,
        targetCalories: 2200,
        deletedAt: null,
      },
      meals: [
        {
          id: '00000000-0000-4000-8000-000000000522',
          ownerId: OWNER_ID,
          revision: 1,
          createdAt: NOW,
          updatedAt: NOW,
          mealPlanDayId: '00000000-0000-4000-8000-000000000512',
          mealPlanId: '00000000-0000-4000-8000-000000000501',
          position: 0,
          slotKey: 'DINNER',
          title: 'Red Lentil, Sweet Potato & Spinach Bowl',
          sourceType: 'RECIPE_LIBRARY',
          sourceId: 'lib-red-lentil-sweet-potato-bowl',
          servings: 1,
          prepMinutes: 15,
          nutrients: {
            energy_kcal: { value: 495, unit: 'kcal' },
            protein: { value: 24, unit: 'g' },
            carbohydrates: { value: 82.4, unit: 'g' },
            fat: { value: 8.2, unit: 'g' },
          },
          ingredients: [
            {
              name: 'Dry red lentils',
              normalizedName: 'dry red lentils',
              quantity: 80,
              unit: 'g',
              category: 'PANTRY_STAPLES',
            },
          ],
          loggedDiaryEntryId: '00000000-0000-4000-8000-000000000999',
          loggedAt: NOW,
          deletedAt: null,
        },
      ],
      totals: {
        calories: 495,
        proteinG: 24,
        carbsG: 82.4,
        fatG: 8.2,
        nutrients: {
          energy_kcal: { value: 495, unit: 'kcal' },
          protein: { value: 24, unit: 'g' },
          carbohydrates: { value: 82.4, unit: 'g' },
          fat: { value: 8.2, unit: 'g' },
        },
      },
    },
  ],
  totals: {
    calories: 1332,
    proteinG: 98.6,
    carbsG: 163.8,
    fatG: 31.9,
    nutrients: {
      energy_kcal: { value: 1332, unit: 'kcal' },
      protein: { value: 98.6, unit: 'g' },
      carbohydrates: { value: 163.8, unit: 'g' },
      fat: { value: 31.9, unit: 'g' },
    },
  },
  averageDailyTotals: {
    calories: 666,
    proteinG: 49.3,
    carbsG: 81.9,
    fatG: 15.95,
    nutrients: {
      energy_kcal: { value: 666, unit: 'kcal' },
      protein: { value: 49.3, unit: 'g' },
      carbohydrates: { value: 81.9, unit: 'g' },
      fat: { value: 15.95, unit: 'g' },
    },
  },
};

describe('mealPlanner i18n parity & messages.ts integration', () => {
  it('maintains 100% FR/EN parity, mealPlanner.* prefix, and exact integration into messages.ts', () => {
    const frKeys = Object.keys(
      mealPlannerFr,
    ).sort() as (keyof typeof mealPlannerFr)[];
    const enKeys = Object.keys(mealPlannerEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(30);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;

    for (const key of frKeys) {
      expect(key.startsWith('mealPlanner.')).toBe(true);
      expect(mealPlannerFr[key].trim().length).toBeGreaterThan(0);
      expect(mealPlannerEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFrMap[key]).toBe(mealPlannerFr[key]);
      expect(baseEnMap[key]).toBe(mealPlannerEn[key]);
    }

    expect(tMealPlanner('fr', 'mealPlanner.plan.dayLabel', { day: 3 })).toBe(
      'Jour 3',
    );
    expect(tMealPlanner('en', 'mealPlanner.plan.dayLabel', { day: 3 })).toBe(
      'Day 3',
    );
  });
});

describe('MealPlannerView UI', () => {
  it('configures planner inputs, submits onGeneratePlan, and surfaces NO_ELIGIBLE_RECIPES cleanly', async () => {
    const onGeneratePlan = vi.fn().mockResolvedValue(undefined);
    await mount(
      <MealPlannerView
        locale="en"
        defaultStartDate="2026-09-14"
        onGeneratePlan={onGeneratePlan}
      />,
    );

    await typeText('Plan name', 'Cut Week');
    await typeText('Days (1–14)', '5');
    await typeText('Target calories (kcal)', '1950');
    await typeText('Target protein (g)', '160');
    await typeText('Max prep time (min, optional)', '20');
    await tap('3');
    await tap('Low');
    await tap('High protein');
    await tap('Dairy');
    await tap('Generate plan');

    expect(onGeneratePlan).toHaveBeenCalledTimes(1);
    expect(onGeneratePlan).toHaveBeenCalledWith({
      name: 'Cut Week',
      startDate: '2026-09-14',
      daysCount: 5,
      targetCalories: 1950,
      targetProteinG: 160,
      targetCarbsG: 230,
      targetFatG: 70,
      mealsPerDay: 3,
      budgetLevel: 'LOW',
      maxPrepMinutes: 20,
      dietaryPreferences: ['high_protein'],
      allergensExcluded: ['dairy'],
      locale: 'en',
    });

    // Reject with NO_ELIGIBLE_RECIPES -> form auto-collapsed after generation, reopen to regenerate
    expect(findButton('Generate plan')).toBeUndefined();
    await tap(tMealPlanner('en', 'mealPlanner.form.toggleShow'));
    onGeneratePlan.mockRejectedValueOnce(
      new DomainError('NO_ELIGIBLE_RECIPES'),
    );
    await tap('Generate plan');
    expect(allText()).toContain(
      tMealPlanner('en', 'mealPlanner.errorNoEligibleRecipes'),
    );
  });

  it('pre-fills initialTargets, pre-checks userAllergens (safety), defaults to today date, and confirms plan deletion', async () => {
    const onGeneratePlan = vi.fn().mockResolvedValue(undefined);
    const onDeletePlan = vi.fn().mockResolvedValue(undefined);

    await mount(
      <MealPlannerView
        locale="fr"
        userAllergens={['lait', 'arachides']}
        initialTargets={{
          targetCalories: 2600,
          targetProteinG: 185,
          targetCarbsG: 310,
          targetFatG: 75,
        }}
        onGeneratePlan={onGeneratePlan}
      />,
    );

    expect(
      findField(tMealPlanner('fr', 'mealPlanner.form.targetCalories'))?.props
        .value,
    ).toBe('2600');
    expect(
      findField(tMealPlanner('fr', 'mealPlanner.form.targetProtein'))?.props
        .value,
    ).toBe('185');
    // Default start date must NOT be hardcoded to 2026-09-15
    const startDateVal = findField(
      tMealPlanner('fr', 'mealPlanner.form.startDate'),
    )?.props.value as string;
    expect(startDateVal).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(startDateVal).not.toBe('2026-09-15');

    // Allergens from profile are pre-checked & forwarded on generate
    expect(
      findButton('Produits laitiers')?.props.accessibilityState?.selected,
    ).toBe(true);
    expect(findButton('Arachides')?.props.accessibilityState?.selected).toBe(
      true,
    );

    await tap(tMealPlanner('fr', 'mealPlanner.form.generate'));
    expect(onGeneratePlan).toHaveBeenCalledWith(
      expect.objectContaining({
        targetCalories: 2600,
        targetProteinG: 185,
        targetCarbsG: 310,
        targetFatG: 75,
        allergensExcluded: expect.arrayContaining(['dairy', 'peanuts']),
      }),
    );

    // Two-step confirmation before deleting an active plan
    await mount(
      <MealPlannerView
        locale="fr"
        plan={SAMPLE_PLAN_DETAILS}
        onDeletePlan={onDeletePlan}
      />,
    );
    // Form starts collapsed when an active plan exists
    expect(
      findButton(tMealPlanner('fr', 'mealPlanner.form.generate')),
    ).toBeUndefined();

    await tap(tMealPlanner('fr', 'mealPlanner.savedPlans.delete'));
    expect(onDeletePlan).not.toHaveBeenCalled();
    expect(allText()).toContain(
      tMealPlanner('fr', 'mealPlanner.savedPlans.deletePrompt'),
    );
    await tap(tMealPlanner('fr', 'mealPlanner.savedPlans.deleteCancel'));
    expect(onDeletePlan).not.toHaveBeenCalled();

    await tap(tMealPlanner('fr', 'mealPlanner.savedPlans.delete'));
    await tap(tMealPlanner('fr', 'mealPlanner.savedPlans.deleteConfirm'));
    expect(onDeletePlan).toHaveBeenCalledWith(SAMPLE_PLAN_DETAILS.plan.id);
  });

  it('renders day-by-day meals with totals, supports day filtering, Swap, and Log to Diary', async () => {
    const onSwapMeal = vi.fn().mockResolvedValue(undefined);
    const onLogMeal = vi.fn().mockResolvedValue(undefined);

    await mount(
      <MealPlannerView
        locale="en"
        plan={SAMPLE_PLAN_DETAILS}
        onSwapMeal={onSwapMeal}
        onLogMeal={onLogMeal}
      />,
    );

    const rendered = allText();
    expect(rendered).toContain('Strength Block Week');
    expect(rendered).toContain('Training day');
    expect(rendered).toContain('Grilled Chicken, Quinoa & Broccoli Bowl');
    expect(rendered).toContain('Red Lentil, Sweet Potato & Spinach Bowl');

    await tap('Swap — Grilled Chicken, Quinoa & Broccoli Bowl');
    expect(onSwapMeal).toHaveBeenCalledWith(
      '00000000-0000-4000-8000-000000000521',
    );

    await tap('Log to Diary — Grilled Chicken, Quinoa & Broccoli Bowl');
    expect(onLogMeal).toHaveBeenCalledTimes(1);
    expect(onLogMeal.mock.calls[0]![0]).toBe(
      '00000000-0000-4000-8000-000000000521',
    );
    expect(typeof onLogMeal.mock.calls[0]![1]).toBe('string');

    // Already logged meal button is disabled
    const loggedBtn = findButton(
      'Logged — Red Lentil, Sweet Potato & Spinach Bowl',
    );
    expect(loggedBtn).toBeDefined();
    expect(loggedBtn!.props.disabled).toBe(true);

    // Filter to Day 1 only
    await tap('Day 1');
    const day1Text = allText();
    expect(day1Text).toContain('Grilled Chicken, Quinoa & Broccoli Bowl');
    expect(day1Text).not.toContain('Red Lentil, Sweet Potato & Spinach Bowl');
  });

  it('renders EmptyArtwork when no plan exists and provides quick start-date shortcuts (>= 44pt)', async () => {
    await mount(
      <MealPlannerView
        locale="fr"
        plan={null}
        defaultStartDate="2026-09-16"
        onGeneratePlan={vi.fn()}
      />,
    );

    expect(allText()).toContain(tMealPlanner('fr', 'mealPlanner.plan.empty'));
    expect(
      root!.root.findAll((n) => typeof n.props.xml === 'string').length,
    ).toBeGreaterThan(0);

    const tomorrowBtn = nodes('Pressable').find(
      (n) => n.props.testID === 'meal-planner-date-tomorrow',
    );
    expect(tomorrowBtn).toBeDefined();
    expect(tomorrowBtn!.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await act(async () => {
      await tomorrowBtn!.props.onPress();
    });
    expect(
      findField(tMealPlanner('fr', 'mealPlanner.form.startDate'))?.props.value,
    ).toBe('2026-09-17');

    const nextMondayBtn = nodes('Pressable').find(
      (n) => n.props.testID === 'meal-planner-date-next-monday',
    );
    await act(async () => {
      await nextMondayBtn!.props.onPress();
    });
    // 2026-09-16 is Wednesday -> next Monday is 2026-09-21
    expect(
      findField(tMealPlanner('fr', 'mealPlanner.form.startDate'))?.props.value,
    ).toBe('2026-09-21');
  });
});

describe('PantryView quick expiry shortcuts', () => {
  it('populates expiresOn with +3d/+7d/+30d/None shortcuts (>= 44pt)', async () => {
    await mount(
      <PantryView
        locale="fr"
        items={[]}
        referenceDate="2026-09-15"
        onUpsertItem={vi.fn()}
      />,
    );

    const plus7 = nodes('Pressable').find(
      (n) => n.props.testID === 'pantry-expiry-7d',
    );
    expect(plus7).toBeDefined();
    expect(plus7!.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await act(async () => {
      await plus7!.props.onPress();
    });
    const expiryInput = nodes('TextInput').find(
      (n) => n.props.placeholder === '2026-09-20',
    );
    expect(expiryInput?.props.value).toBe('2026-09-22');

    const clearBtn = nodes('Pressable').find(
      (n) => n.props.testID === 'pantry-expiry-clear',
    );
    await act(async () => {
      await clearBtn!.props.onPress();
    });
    expect(
      nodes('TextInput').find((n) => n.props.placeholder === '2026-09-20')
        ?.props.value,
    ).toBe('');
  });
});

describe('RecipeLibraryView UI', () => {
  it('filters recipes live including strict allergen exclusion and expands ingredient & instruction details', async () => {
    const onUseInPlan = vi.fn();

    await mount(
      <RecipeLibraryView
        locale="en"
        recipes={RECIPE_LIBRARY_ITEMS}
        onUseInPlan={onUseInPlan}
      />,
    );

    expect(allText()).toContain(`${RECIPE_LIBRARY_ITEMS.length} recipe(s)`);
    expect(allText()).toContain('Berry Protein Oatmeal');

    // Exclude dairy -> Berry Protein Oatmeal (contains dairy) must disappear
    await tap('Dairy');
    expect(allText()).not.toContain('Berry Protein Oatmeal');

    // Search for quinoa
    await typeText('Search recipes or ingredients', 'quinoa');
    expect(allText()).toContain('Grilled Chicken, Quinoa & Broccoli Bowl');

    // Expand details and verify structured ingredients & localized category labels (no raw enums)
    await tap('View ingredients — Grilled Chicken, Quinoa & Broccoli Bowl');
    const expandedText = allText();
    expect(expandedText).toContain('Chicken breast: 320 g (Protein)');
    expect(expandedText).not.toContain('(PROTEIN)');
    expect(expandedText).toContain('Rinse quinoa');

    await tap('Use in plan — Grilled Chicken, Quinoa & Broccoli Bowl');
    expect(onUseInPlan).toHaveBeenCalledTimes(1);
    expect(onUseInPlan.mock.calls[0]![0].id).toBe('lib-chicken-quinoa-bowl');

    // Reset restores all catalog recipes
    await tap('Reset filters');
    expect(allText()).toContain(`${RECIPE_LIBRARY_ITEMS.length} recipe(s)`);
  });

  it('displays French canonical ingredients and opens a real Day + Slot picker that inserts the recipe into the active plan (P1-09, P1-10)', async () => {
    const onInsertRecipeInPlan = vi.fn().mockResolvedValue(undefined);

    await mount(
      <RecipeLibraryView
        locale="fr"
        recipes={RECIPE_LIBRARY_ITEMS}
        activePlan={SAMPLE_PLAN_DETAILS}
        onInsertRecipeInPlan={onInsertRecipeInPlan}
      />,
    );

    await typeText('Rechercher une recette ou un ingrédient', 'poulet');
    await tap('Voir les ingrédients — Bol poulet grillé, quinoa et brocoli');
    const frDetails = allText();
    expect(frDetails).toContain('Blanc de poulet: 320 g (Protéines)');
    expect(frDetails).not.toContain('Chicken breast');

    // Open Day + Slot picker
    await tap('Utiliser dans le plan — Bol poulet grillé, quinoa et brocoli');
    expect(allText()).toContain('Choisir le jour');
    expect(allText()).toContain('Choisir le créneau');

    await tap('Jour 2 · 2026-09-15');
    const dinnerSlotBtn = nodes('Pressable').find(
      (n) => n.props.testID === 'recipe-pick-slot-DINNER',
    );
    expect(dinnerSlotBtn).toBeDefined();
    await act(async () => {
      await dinnerSlotBtn!.props.onPress();
    });
    await tap('Insérer dans le plan');

    expect(onInsertRecipeInPlan).toHaveBeenCalledTimes(1);
    expect(onInsertRecipeInPlan).toHaveBeenCalledWith(
      expect.objectContaining({
        dayId: '00000000-0000-4000-8000-000000000512',
        slotKey: 'DINNER',
        mealId: '00000000-0000-4000-8000-000000000522',
        recipe: expect.objectContaining({ id: 'lib-chicken-quinoa-bowl' }),
      }),
    );
  });

  it('BoundPlanningView handleUseRecipeInPlan persists the chosen recipe into the active SQLite meal plan (P1-09)', async () => {
    const env = await setup();
    const prevLocale = usePreferences.getState().locale;
    usePreferences.setState({ locale: 'fr' });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    try {
      const planningPhotos = createPlanningPhotosServices(env.repo, {
        photoFileStore: {
          inspect: async () => ({
            size: 100,
            header: new Uint8Array([0xff, 0xd8, 0xff]),
            sha256: 'abc',
          }),
          uri: (_ownerId, photoId, ext) => `file:///tmp/${photoId}.${ext}`,
          copy: async (_src, _ownerId, photoId, ext) => ({
            localUri: `file:///tmp/${photoId}.${ext}`,
            mimeType: 'image/jpeg',
            byteSize: 100,
            sha256: 'abc',
          }),
          get: async () => null,
          remove: async () => {},
        },
      });

      const generated = await planningPhotos.mealPlanner.generate({
        name: 'Plan Semaine Réel',
        startDate: '2026-10-19',
        daysCount: 2,
        targetCalories: 2100,
        targetProteinG: 150,
        targetCarbsG: 210,
        targetFatG: 65,
        mealsPerDay: 3,
        locale: 'fr',
      });

      await mount(
        <QueryClientProvider client={queryClient}>
          <BoundPlanningView
            planningPhotos={planningPhotos}
            initialSubTab="RECIPES"
            referenceDate="2026-10-19"
          />
        </QueryClientProvider>,
      );

      // Wait for React Query to load the active plan
      for (let i = 0; i < 6; i += 1) {
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 15));
        });
      }

      await typeText('Rechercher une recette ou un ingrédient', 'saumon fumé');
      await tap(
        'Utiliser dans le plan — Galettes de riz, saumon fumé et concombre',
      );
      await tap('Jour 2 · 2026-10-20');
      const dinnerSlotBtn = nodes('Pressable').find(
        (n) => n.props.testID === 'recipe-pick-slot-DINNER',
      );
      expect(dinnerSlotBtn).toBeDefined();
      await act(async () => {
        await dinnerSlotBtn!.props.onPress();
      });
      await tap('Insérer dans le plan');

      const reloaded = await planningPhotos.mealPlanner.getDetails(
        generated.plan.id,
      );
      const day2Dinner = reloaded.days[1]!.meals.find(
        (m) => m.slotKey === 'DINNER',
      );
      expect(day2Dinner).toBeDefined();
      expect(day2Dinner!.sourceId).toBe('lib-smoked-salmon-rice-cakes');
      expect(day2Dinner!.title).toBe(
        'Galettes de riz, saumon fumé et concombre',
      );
    } finally {
      queryClient.clear();
      usePreferences.setState({ locale: prevLocale });
      env.close();
    }
  });
});
