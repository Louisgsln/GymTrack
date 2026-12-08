import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  nutrientAnalyticsEn,
  nutrientAnalyticsFr,
  nutrientLabelKey,
  tNutrientAnalytics,
} from '../src/i18n/nutrientAnalytics';
import { NUTRIENT_REGISTRY } from '../src/features/nutrition/nutrients';
import { NutrientDashboard } from '../src/features/nutrition/NutrientDashboard';
import { DailyNutrientView } from '../src/features/nutrition/DailyNutrientView';
import { FoodAnalysis } from '../src/features/nutrition/FoodAnalysis';
import { MacrosByMeal } from '../src/features/nutrition/MacrosByMeal';
import type { DiaryEntry, MealSlot } from '../src/types/nutrition';
import type { NutritionGoal } from '../src/types/nutritionAdvanced';

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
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

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const NOW = '2026-09-15T12:00:00.000Z';

const MEAL_SLOTS: MealSlot[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    key: 'BREAKFAST',
    label: 'Breakfast',
    position: 0,
    isDefault: true,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    key: 'LUNCH',
    label: 'Lunch',
    position: 1,
    isDefault: true,
  },
];

const SAMPLE_GOAL: NutritionGoal = {
  id: '00000000-0000-4000-8000-000000000501',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: NOW,
  updatedAt: NOW,
  mode: 'GRAMS',
  targetCalories: 2000,
  proteinG: 150,
  carbsG: 200,
  fatG: 65,
  fiberG: 30,
  sodiumMg: 2300,
  sugarG: 50,
  saturatedFatG: 20,
  carbDisplayMode: 'TOTAL_CARBS',
  netCarbsRegion: 'EU',
  dashboardMode: 'MACROS',
  customDashboardNutrients: ['energy_kcal', 'protein', 'iron', 'vitamin_d'],
  exerciseCalorieMode: 'OFF',
  mealGoals: {
    BREAKFAST: { calories: 500 },
    [MEAL_SLOTS[1]!.id]: { calories: 400 },
  },
  active: true,
  deletedAt: null,
};

const SAMPLE_ENTRIES: DiaryEntry[] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    diaryDate: '2026-09-15',
    meal: 'Breakfast',
    mealSlotId: MEAL_SLOTS[0]!.id,
    name: 'Oatmeal',
    grams: 100,
    source: 'PROVIDER',
    foodId: 'food-oats',
    nutrients: {
      energy_kcal: { value: 400, unit: 'kcal' },
      protein: { value: 15, unit: 'g' },
      carbohydrates: { value: 65, unit: 'g' },
      fat: { value: 8, unit: 'g' },
      fiber: { value: 10, unit: 'g' },
      sugars: { value: 3, unit: 'g' },
      saturated_fat: { value: 1.5, unit: 'g' },
      iron: { value: 4.5, unit: 'mg' },
    },
    loggedAt: '2026-09-15T08:00:00.000Z',
    deletedAt: null,
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    diaryDate: '2026-09-15',
    meal: 'Lunch',
    mealSlotId: MEAL_SLOTS[1]!.id,
    name: 'Grilled Salmon',
    grams: 200,
    source: 'PROVIDER',
    foodId: 'food-salmon',
    nutrients: {
      energy_kcal: { value: 600, unit: 'kcal' },
      protein: { value: 45, unit: 'g' },
      carbohydrates: { value: 0, unit: 'g' },
      fat: { value: 40, unit: 'g' },
      saturated_fat: { value: 8.5, unit: 'g' },
      sodium: { value: 420, unit: 'mg' },
    },
    loggedAt: '2026-09-15T12:30:00.000Z',
    deletedAt: null,
  },
];

describe('nutrientAnalytics i18n parity & collision safety', () => {
  it('has 100% FR/EN parity, nutrientAnalytics.* prefix, is integrated into messages.ts, and labels all canonical nutrients', () => {
    const frKeys = Object.keys(
      nutrientAnalyticsFr,
    ).sort() as (keyof typeof nutrientAnalyticsFr)[];
    const enKeys = Object.keys(nutrientAnalyticsEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(60);

    for (const key of frKeys) {
      expect(key.startsWith('nutrientAnalytics.')).toBe(true);
      expect(baseFr[key]).toBe(nutrientAnalyticsFr[key]);
      expect(baseEn[key]).toBe(nutrientAnalyticsEn[key]);
    }

    for (const canonicalKey of Object.keys(NUTRIENT_REGISTRY)) {
      const i18nKey = nutrientLabelKey(canonicalKey);
      expect(i18nKey, `Missing label for ${canonicalKey}`).toBeDefined();
    }
    expect(nutrientLabelKey('net_carbs')).toBe(
      'nutrientAnalytics.nutrient.net_carbs',
    );
    expect(
      tNutrientAnalytics('en', 'nutrientAnalytics.common.partialCoverage', {
        known: 1,
        total: 2,
      }),
    ).toBe('1/2 entries');
  });
});

describe('NutrientDashboard UI (§92)', () => {
  it('switches modes interactively, displays targets & remaining, and keeps missing micros honest', async () => {
    const onModeChange = vi.fn();

    await mount(
      <NutrientDashboard
        entries={SAMPLE_ENTRIES}
        goal={SAMPLE_GOAL}
        locale="en"
        onModeChange={onModeChange}
      />,
    );

    expect(allText()).toContain('1000 kcal');
    expect(allText()).toContain('Target: 2000 kcal');
    expect(allText()).toContain('Remaining: 1000 kcal');
    expect(allText()).toContain('50% of target');

    // Switch to BALANCED -> shows Fiber (partial 1/2 entries) & Sodium (partial 1/2 entries)
    await tap(nutrientAnalyticsEn['nutrientAnalytics.mode.BALANCED']);
    expect(onModeChange).toHaveBeenCalledWith('BALANCED');
    expect(allText()).toContain('Fiber');
    expect(allText()).toContain('10 g');
    expect(allText()).toContain('1/2 entries');
    expect(allText()).toContain(
      nutrientAnalyticsEn['nutrientAnalytics.common.partialNotice'],
    );

    // Switch to HEART -> shows Cholesterol & Trans fat as Not provided (never 0)
    await tap(nutrientAnalyticsEn['nutrientAnalytics.mode.HEART']);
    expect(onModeChange).toHaveBeenCalledWith('HEART');
    expect(allText()).toContain('Cholesterol');
    expect(allText()).toContain('— (Not provided)');

    // Switch to LOW_CARB
    await tap(nutrientAnalyticsEn['nutrientAnalytics.mode.LOW_CARB']);
    expect(onModeChange).toHaveBeenCalledWith('LOW_CARB');
    expect(allText()).toContain('Sugar alcohols');

    // Switch to CUSTOM -> uses goal.customDashboardNutrients (iron & vitamin_d) and lets user toggle tracked nutrients
    const onCustomNutrientsChange = vi.fn();
    await mount(
      <NutrientDashboard
        entries={SAMPLE_ENTRIES}
        goal={SAMPLE_GOAL}
        locale="en"
        initialMode="CUSTOM"
        onModeChange={onModeChange}
        onCustomNutrientsChange={onCustomNutrientsChange}
      />,
    );
    expect(allText()).toContain('Iron');
    expect(allText()).toContain('4.5 mg');
    expect(allText()).toContain('Vitamin D');
    expect(allText()).toContain('— (Not provided)');

    // Toggle Fiber into CUSTOM tracked nutrients -> callback & metric update live
    await tap(nutrientAnalyticsEn['nutrientAnalytics.nutrient.fiber']);
    expect(onCustomNutrientsChange).toHaveBeenCalledWith(
      expect.arrayContaining([
        'energy_kcal',
        'protein',
        'iron',
        'vitamin_d',
        'fiber',
      ]),
    );
    expect(allText()).toContain('10 g');

    // WCAG >= 44pt touch target on mode & custom nutrient chips
    const modeChip = findButton(
      nutrientAnalyticsEn['nutrientAnalytics.mode.MACROS'],
    );
    expect(modeChip?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
  });
});

describe('DailyNutrientView UI (§93)', () => {
  it('renders categorized nutrient tables, filters categories, and shows partial-data indicators', async () => {
    await mount(
      <DailyNutrientView
        entries={SAMPLE_ENTRIES}
        goal={SAMPLE_GOAL}
        locale="en"
      />,
    );

    const fullText = allText();
    expect(fullText).toContain(
      nutrientAnalyticsEn['nutrientAnalytics.category.energy'],
    );
    expect(fullText).toContain(
      nutrientAnalyticsEn['nutrientAnalytics.category.macro'],
    );
    expect(fullText).toContain(
      nutrientAnalyticsEn['nutrientAnalytics.category.fat_breakdown'],
    );
    expect(fullText).toContain(
      nutrientAnalyticsEn['nutrientAnalytics.category.mineral'],
    );
    expect(fullText).toContain(
      nutrientAnalyticsEn['nutrientAnalytics.category.vitamin'],
    );
    expect(fullText).toContain(
      nutrientAnalyticsEn['nutrientAnalytics.common.partialNotice'],
    );
    expect(fullText).toContain('1000 kcal');
    expect(fullText).toContain('1/2 entries');

    // Filter to Vitamins only -> hides Energy section and shows 0/13 provided
    await tap(nutrientAnalyticsEn['nutrientAnalytics.category.vitamin']);
    expect(allText()).toContain('0/13 provided');
    expect(allText()).toContain('Vitamin C');
    expect(allText()).not.toContain('1000 kcal');

    // Switch back to All -> renders 2-line cards (Goal & Remaining metadata, no cramped 5-column header)
    await tap(nutrientAnalyticsEn['nutrientAnalytics.category.ALL']);
    const restoredText = allText();
    expect(restoredText).toContain('1000 kcal');
    expect(restoredText).toContain('Goal: 2000 kcal');
    expect(restoredText).toContain('Remaining: 1000 kcal');
    expect(restoredText).not.toContain(
      nutrientAnalyticsEn['nutrientAnalytics.daily.colNutrient'],
    );

    // WCAG >= 44pt touch target on category filter chips
    const filterChip = findButton(
      nutrientAnalyticsEn['nutrientAnalytics.category.ALL'],
    );
    expect(filterChip?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
  });
});

describe('FoodAnalysis UI (§94)', () => {
  it('switches nutrient chips, ranks contributors neutrally with share %, and renders empty/unknown states', async () => {
    const onSelectNutrient = vi.fn();

    await mount(
      <FoodAnalysis
        entries={SAMPLE_ENTRIES}
        locale="en"
        onSelectNutrient={onSelectNutrient}
      />,
    );

    // Default Calories: Salmon 600 kcal (60%) above Oatmeal 400 kcal (40%)
    expect(allText()).toContain('Total: 1000 kcal');
    expect(allText()).toContain('Grilled Salmon');
    expect(allText()).toContain('60%');
    expect(allText()).toContain('Oatmeal');
    expect(allText()).toContain('40%');

    // Switch to Protein -> Salmon 45g (75%), Oatmeal 15g (25%)
    await tap(nutrientAnalyticsEn['nutrientAnalytics.nutrient.protein']);
    expect(onSelectNutrient).toHaveBeenCalledWith('protein');
    expect(allText()).toContain('Total: 60 g');
    expect(allText()).toContain('75%');
    expect(allText()).toContain('25%');

    // Switch to Sodium -> only Salmon reported 420 mg (100%, 1/2 entries partial)
    await tap(nutrientAnalyticsEn['nutrientAnalytics.nutrient.sodium']);
    expect(onSelectNutrient).toHaveBeenCalledWith('sodium');
    expect(allText()).toContain('Total: 420 mg');
    expect(allText()).toContain('100%');
    expect(allText()).toContain('1/2 entries');

    // Empty entries state & WCAG >= 44pt touch target on nutrient chips
    await mount(<FoodAnalysis entries={[]} locale="en" />);
    expect(allText()).toContain(
      nutrientAnalyticsEn['nutrientAnalytics.analysis.emptyDay'],
    );
    const chip = findButton(
      nutrientAnalyticsEn['nutrientAnalytics.nutrient.energy_kcal'],
    );
    expect(chip?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
  });
});

describe('MacrosByMeal UI (§95)', () => {
  it('displays per-meal breakdown, daily share %, meal goal remaining/over, and unassigned legacy bucket', async () => {
    const legacyEntry: DiaryEntry = {
      ...SAMPLE_ENTRIES[0]!,
      id: '00000000-0000-4000-8000-000000000299',
      meal: 'Legacy Snack',
      mealSlotId: null,
      name: 'Banana',
      nutrients: {
        energy_kcal: { value: 100, unit: 'kcal' },
        protein: { value: 1, unit: 'g' },
        carbohydrates: { value: 27, unit: 'g' },
        fat: { value: 0.3, unit: 'g' },
      },
    };

    await mount(
      <MacrosByMeal
        entries={[...SAMPLE_ENTRIES, legacyEntry]}
        slots={MEAL_SLOTS}
        goal={SAMPLE_GOAL}
        locale="en"
      />,
    );

    const text = allText();
    expect(text).toContain('1100 kcal');
    expect(text).toContain('Breakfast');
    expect(text).toContain('Lunch');
    expect(text).toContain(
      nutrientAnalyticsEn['nutrientAnalytics.meals.unassigned'],
    );
    // Breakfast: 400 / 500 kcal -> Remaining: 100 kcal
    expect(text).toContain('Meal goal: 400 kcal / 500 kcal');
    expect(text).toContain('Remaining: 100 kcal');
    // Lunch: 600 / 400 kcal -> Over: +200 kcal (neutral wording)
    expect(text).toContain('Meal goal: 600 kcal / 400 kcal');
    expect(text).toContain('Over: +200 kcal');
    expect(text).toContain('Fib 10g');
  });
});
