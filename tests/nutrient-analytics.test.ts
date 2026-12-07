import { describe, expect, it } from 'vitest';
import {
  buildDailyNutrientView,
  buildFoodAnalysisReport,
  buildMacrosByMeal,
  buildNutrientDashboard,
  DASHBOARD_MODE_PRESETS,
  NUTRIENT_CATEGORY_ORDER,
} from '../src/features/nutrition/analytics';
import { NUTRIENT_REGISTRY } from '../src/features/nutrition/nutrients';
import type { DiaryEntry, MealSlot } from '../src/types/nutrition';
import type {
  ComputedDailyGoal,
  NutritionGoal,
} from '../src/types/nutritionAdvanced';

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const NOW = '2026-09-15T12:00:00.000Z';

const SLOTS: MealSlot[] = [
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
  {
    id: '00000000-0000-4000-8000-000000000103',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    key: 'DINNER',
    label: 'Dinner',
    position: 2,
    isDefault: true,
  },
];

const BASE_GOAL: NutritionGoal = {
  id: '00000000-0000-4000-8000-000000000501',
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: NOW,
  updatedAt: NOW,
  mode: 'GRAMS',
  targetCalories: 2200,
  proteinG: 160,
  carbsG: 240,
  fatG: 70,
  fiberG: 30,
  sodiumMg: 2300,
  sugarG: 50,
  saturatedFatG: 20,
  carbDisplayMode: 'TOTAL_CARBS',
  netCarbsRegion: 'EU',
  dashboardMode: 'MACROS',
  customDashboardNutrients: ['energy_kcal', 'protein', 'iron', 'vitamin_c'],
  exerciseCalorieMode: 'OFF',
  mealGoals: {
    BREAKFAST: { calories: 500, proteinG: 30 },
    [SLOTS[1]!.id]: { calories: 700, proteinG: 55 },
  },
  active: true,
  deletedAt: null,
};

function makeEntry(
  overrides: Partial<DiaryEntry> & {
    id: string;
    name: string;
    nutrients: DiaryEntry['nutrients'];
  },
): DiaryEntry {
  return {
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    diaryDate: '2026-09-15',
    meal: 'Breakfast',
    mealSlotId: SLOTS[0]!.id,
    grams: 100,
    source: 'PROVIDER',
    foodId: null,
    loggedAt: '2026-09-15T08:00:00.000Z',
    deletedAt: null,
    ...overrides,
  };
}

const SAMPLE_ENTRIES: DiaryEntry[] = [
  makeEntry({
    id: '00000000-0000-4000-8000-000000000201',
    name: 'Rolled Oats',
    foodId: 'food-oats',
    meal: 'Breakfast',
    mealSlotId: SLOTS[0]!.id,
    nutrients: {
      energy_kcal: { value: 380, unit: 'kcal' },
      protein: { value: 14, unit: 'g' },
      carbohydrates: { value: 60, unit: 'g' },
      fat: { value: 7, unit: 'g' },
      fiber: { value: 10, unit: 'g' },
      sugars: { value: 2, unit: 'g' },
      saturated_fat: { value: 1.2, unit: 'g' },
      iron: { value: 4.2, unit: 'mg' },
      potassium: { value: 350, unit: 'mg' },
    },
  }),
  makeEntry({
    id: '00000000-0000-4000-8000-000000000202',
    name: 'Chicken Breast',
    foodId: 'food-chicken',
    meal: 'Lunch',
    mealSlotId: SLOTS[1]!.id,
    nutrients: {
      energy_kcal: { value: 330, unit: 'kcal' },
      protein: { value: 62, unit: 'g' },
      carbohydrates: { value: 0, unit: 'g' },
      fat: { value: 7.2, unit: 'g' },
      saturated_fat: { value: 2, unit: 'g' },
      cholesterol: { value: 140, unit: 'mg' },
      sodium: { value: 150, unit: 'mg' },
      potassium: { value: 520, unit: 'mg' },
    },
  }),
];

describe('§92 buildNutrientDashboard', () => {
  it('supports all 5 preset and custom modes with exact nutrient key sets', () => {
    const macros = buildNutrientDashboard(SAMPLE_ENTRIES, {
      goal: BASE_GOAL,
      mode: 'MACROS',
    });
    expect(macros.mode).toBe('MACROS');
    expect(macros.metrics.map((m) => m.key)).toEqual([
      ...DASHBOARD_MODE_PRESETS.MACROS,
    ]);
    expect(macros.hasPartialData).toBe(false);

    const balanced = buildNutrientDashboard(SAMPLE_ENTRIES, {
      goal: BASE_GOAL,
      mode: 'BALANCED',
    });
    expect(balanced.metrics.map((m) => m.key)).toEqual([
      ...DASHBOARD_MODE_PRESETS.BALANCED,
    ]);

    const heart = buildNutrientDashboard(SAMPLE_ENTRIES, {
      goal: BASE_GOAL,
      mode: 'HEART',
    });
    expect(heart.metrics.map((m) => m.key)).toEqual([
      ...DASHBOARD_MODE_PRESETS.HEART,
    ]);

    const lowCarb = buildNutrientDashboard(SAMPLE_ENTRIES, {
      goal: BASE_GOAL,
      mode: 'LOW_CARB',
    });
    expect(lowCarb.metrics.map((m) => m.key)).toEqual([
      ...DASHBOARD_MODE_PRESETS.LOW_CARB,
    ]);

    const customFromGoal = buildNutrientDashboard(SAMPLE_ENTRIES, {
      goal: BASE_GOAL,
      mode: 'CUSTOM',
    });
    expect(customFromGoal.metrics.map((m) => m.key)).toEqual([
      'energy_kcal',
      'protein',
      'iron',
      'vitamin_c',
    ]);

    const customExplicit = buildNutrientDashboard(SAMPLE_ENTRIES, {
      goal: BASE_GOAL,
      mode: 'CUSTOM',
      customNutrients: ['calcium', 'vitamin_d', 'calcium'],
    });
    expect(customExplicit.metrics.map((m) => m.key)).toEqual([
      'calcium',
      'vitamin_d',
    ]);
  });

  it('distinguishes unknown vs partial vs complete nutrients and never fabricates 0', () => {
    const custom = buildNutrientDashboard(SAMPLE_ENTRIES, {
      goal: BASE_GOAL,
      mode: 'CUSTOM',
      customNutrients: ['energy_kcal', 'fiber', 'vitamin_c'],
    });

    const kcal = custom.metrics.find((m) => m.key === 'energy_kcal')!;
    expect(kcal.consumed).toBe(710);
    expect(kcal.target).toBe(2200);
    expect(kcal.remaining).toBe(1490);
    expect(kcal.percent).toBeCloseTo((710 / 2200) * 100, 4);
    expect(kcal.knownEntryCount).toBe(2);
    expect(kcal.totalEntryCount).toBe(2);
    expect(kcal.isUnknown).toBe(false);
    expect(kcal.isPartial).toBe(false);

    // Fiber reported by 1 of 2 entries -> partial sum 10g
    const fiber = custom.metrics.find((m) => m.key === 'fiber')!;
    expect(fiber.consumed).toBe(10);
    expect(fiber.target).toBe(30);
    expect(fiber.remaining).toBe(20);
    expect(fiber.knownEntryCount).toBe(1);
    expect(fiber.totalEntryCount).toBe(2);
    expect(fiber.isUnknown).toBe(false);
    expect(fiber.isPartial).toBe(true);
    expect(fiber.partial).toBe(true);

    // Vitamin C reported by 0 of 2 entries -> consumed MUST be undefined, never 0
    const vitC = custom.metrics.find((m) => m.key === 'vitamin_c')!;
    expect(vitC.consumed).toBeUndefined();
    expect(vitC.remaining).toBeUndefined();
    expect(vitC.percent).toBeUndefined();
    expect(vitC.knownEntryCount).toBe(0);
    expect(vitC.totalEntryCount).toBe(2);
    expect(vitC.isUnknown).toBe(true);
    expect(vitC.isPartial).toBe(false);
    expect(custom.hasPartialData).toBe(true);
  });

  it('prefers computedGoal targets, converts kJ/salt units, excludes soft-deleted entries, and computes US/EU net carbs', () => {
    const computedGoal: ComputedDailyGoal = {
      diaryDate: '2026-09-15',
      dayType: 'TRAINING',
      dayTypeSource: 'OVERRIDE',
      baseCalories: 2200,
      exerciseCaloriesAdded: 300,
      effectiveCalories: 2500,
      proteinG: 180,
      carbsG: 300,
      fatG: 65,
      fiberG: 35,
      sodiumMg: 2400,
      carbDisplayMode: 'NET_CARBS',
      netCarbsRegion: 'US',
      mealGoals: {},
    };

    const entries: DiaryEntry[] = [
      makeEntry({
        id: '00000000-0000-4000-8000-000000000210',
        name: 'Energy Bar',
        nutrients: {
          energy_kj: { value: 1046, unit: 'kJ' }, // 250 kcal
          carbohydrates: { value: 30, unit: 'g' },
          fiber: { value: 6, unit: 'g' },
          sugar_alcohols: { value: 4, unit: 'g' },
          salt: { value: 0.5, unit: 'g' }, // 200 mg sodium
        },
      }),
      makeEntry({
        id: '00000000-0000-4000-8000-000000000211',
        name: 'Deleted Snack',
        deletedAt: NOW,
        nutrients: {
          energy_kcal: { value: 999, unit: 'kcal' },
          protein: { value: 99, unit: 'g' },
        },
      }),
    ];

    const usDashboard = buildNutrientDashboard(entries, {
      goal: BASE_GOAL,
      computedGoal,
      mode: 'BALANCED',
    });

    expect(usDashboard.entryCount).toBe(1);
    const kcal = usDashboard.metrics.find((m) => m.key === 'energy_kcal')!;
    expect(kcal.consumed).toBeCloseTo(250, 2);
    expect(kcal.target).toBe(2500);

    const sodium = usDashboard.metrics.find((m) => m.key === 'sodium')!;
    expect(sodium.consumed).toBeCloseTo(200, 2);
    expect(sodium.target).toBe(2400);

    // US net carbs: 30 - 6 (fiber) - 4 (sugar alcohols) = 20g
    const usNetCarbs = usDashboard.metrics.find((m) => m.key === 'net_carbs')!;
    expect(usNetCarbs.consumed).toBe(20);
    expect(usNetCarbs.target).toBe(300);

    // EU net carbs: fiber already excluded on EU labels -> 30 - 4 = 26g
    const euDashboard = buildNutrientDashboard(entries, {
      computedGoal: { ...computedGoal, netCarbsRegion: 'EU' },
      mode: 'MACROS',
    });
    const euNetCarbs = euDashboard.metrics.find((m) => m.key === 'net_carbs')!;
    expect(euNetCarbs.consumed).toBe(26);
  });
});

describe('§93 buildDailyNutrientView', () => {
  it('groups all 35 canonical nutrients across the 5 categories with honest missing-data flags', () => {
    const view = buildDailyNutrientView(SAMPLE_ENTRIES, { goal: BASE_GOAL });

    expect(view.diaryDate).toBe('2026-09-15');
    expect(view.entryCount).toBe(2);
    expect(view.categories.map((c) => c.category)).toEqual([
      ...NUTRIENT_CATEGORY_ORDER,
    ]);
    expect(view.allNutrients.length).toBe(
      Object.keys(NUTRIENT_REGISTRY).length,
    );
    expect(view.hasPartialData).toBe(true);

    const energyCat = view.categories.find((c) => c.category === 'energy')!;
    expect(energyCat.nutrients.map((n) => n.key)).toEqual([
      'energy_kcal',
      'energy_kj',
    ]);
    expect(energyCat.knownNutrientCount).toBe(2); // energy_kj derived from energy_kcal

    const vitaminCat = view.categories.find((c) => c.category === 'vitamin')!;
    expect(vitaminCat.knownNutrientCount).toBe(0);
    for (const row of vitaminCat.nutrients) {
      expect(row.consumed).toBeUndefined();
      expect(row.isUnknown).toBe(true);
    }

    const mineralCat = view.categories.find((c) => c.category === 'mineral')!;
    const potassium = mineralCat.nutrients.find((n) => n.key === 'potassium')!;
    expect(potassium.consumed).toBe(870);
    expect(potassium.isPartial).toBe(false);
    expect(potassium.knownEntryCount).toBe(2);

    const iron = mineralCat.nutrients.find((n) => n.key === 'iron')!;
    expect(iron.consumed).toBe(4.2);
    expect(iron.isPartial).toBe(true);
    expect(iron.knownEntryCount).toBe(1);
  });
});

describe('§94 buildFoodAnalysisReport', () => {
  it('ranks top contributing foods, aggregates repeat foods, computes accurate share %, and honors limit', () => {
    const entries: DiaryEntry[] = [
      ...SAMPLE_ENTRIES,
      makeEntry({
        id: '00000000-0000-4000-8000-000000000203',
        name: 'Chicken Breast',
        foodId: 'food-chicken',
        meal: 'Dinner',
        mealSlotId: SLOTS[2]!.id,
        nutrients: {
          energy_kcal: { value: 220, unit: 'kcal' },
          protein: { value: 41, unit: 'g' },
          carbohydrates: { value: 0, unit: 'g' },
          fat: { value: 4.8, unit: 'g' },
        },
      }),
      makeEntry({
        id: '00000000-0000-4000-8000-000000000204',
        name: 'Greek Yogurt',
        foodId: 'food-yogurt',
        meal: 'Dinner',
        mealSlotId: SLOTS[2]!.id,
        nutrients: {
          energy_kcal: { value: 150, unit: 'kcal' },
          protein: { value: 15, unit: 'g' },
          carbohydrates: { value: 8, unit: 'g' },
          fat: { value: 4, unit: 'g' },
        },
      }),
    ];

    const proteinReport = buildFoodAnalysisReport(entries, 'protein');
    // Total protein: Chicken (62 + 41 = 103) + Yogurt (15) + Oats (14) = 132g
    expect(proteinReport.totalAmount).toBe(132);
    expect(proteinReport.unit).toBe('g');
    expect(proteinReport.partial).toBe(false);
    expect(proteinReport.contributors).toHaveLength(3);
    expect(proteinReport.contributors[0]!.name).toBe('Chicken Breast');
    expect(proteinReport.contributors[0]!.amount).toBe(103);
    expect(proteinReport.contributors[0]!.entryCount).toBe(2);
    expect(proteinReport.contributors[0]!.sharePercent).toBeCloseTo(
      (103 / 132) * 100,
      4,
    );
    expect(proteinReport.contributors[1]!.name).toBe('Greek Yogurt');
    expect(proteinReport.contributors[2]!.name).toBe('Rolled Oats');

    const totalShare = proteinReport.contributors.reduce(
      (acc, c) => acc + c.sharePercent,
      0,
    );
    expect(totalShare).toBeCloseTo(100, 6);

    // Limit slices list but keeps sharePercent relative to full totalAmount
    const top2 = buildFoodAnalysisReport(entries, 'protein', { limit: 2 });
    expect(top2.contributors).toHaveLength(2);
    expect(top2.contributors[0]!.sharePercent).toBeCloseTo(
      (103 / 132) * 100,
      4,
    );

    // groupBy: 'entry' keeps each entry separate
    const perEntry = buildFoodAnalysisReport(entries, 'protein', {
      groupBy: 'entry',
    });
    expect(perEntry.contributors).toHaveLength(4);
    expect(perEntry.contributors[0]!.amount).toBe(62);
    expect(perEntry.contributors[1]!.amount).toBe(41);
  });

  it('handles zero-total, unknown-nutrient, and partial-coverage edge cases safely', () => {
    const zeroCarbsEntries = [
      makeEntry({
        id: '00000000-0000-4000-8000-000000000220',
        name: 'Chicken Breast',
        nutrients: { carbohydrates: { value: 0, unit: 'g' } },
      }),
      makeEntry({
        id: '00000000-0000-4000-8000-000000000221',
        name: 'Olive Oil',
        nutrients: { carbohydrates: { value: 0, unit: 'g' } },
      }),
    ];

    const zeroReport = buildFoodAnalysisReport(
      zeroCarbsEntries,
      'carbohydrates',
    );
    expect(zeroReport.totalAmount).toBe(0);
    expect(zeroReport.isUnknown).toBe(false);
    expect(zeroReport.partial).toBe(false);
    expect(zeroReport.contributors).toEqual([]);

    const unknownReport = buildFoodAnalysisReport(
      zeroCarbsEntries,
      'vitamin_d',
    );
    expect(unknownReport.totalAmount).toBeUndefined();
    expect(unknownReport.isUnknown).toBe(true);
    expect(unknownReport.contributors).toEqual([]);

    const partialFiber = buildFoodAnalysisReport(SAMPLE_ENTRIES, 'fiber');
    expect(partialFiber.totalAmount).toBe(10);
    expect(partialFiber.partial).toBe(true);
    expect(partialFiber.knownEntryCount).toBe(1);
    expect(partialFiber.totalEntryCount).toBe(2);
    expect(partialFiber.contributors[0]!.sharePercent).toBe(100);
  });
});

describe('§95 buildMacrosByMeal', () => {
  it('breaks down macros per slot, matches meal goals by id and key, and buckets legacy unassigned entries', () => {
    const legacyEntry = makeEntry({
      id: '00000000-0000-4000-8000-000000000299',
      name: 'Legacy Shake',
      meal: 'Post-workout',
      mealSlotId: null,
      nutrients: {
        energy_kcal: { value: 290, unit: 'kcal' },
        protein: { value: 24, unit: 'g' },
        carbohydrates: { value: 40, unit: 'g' },
        fat: { value: 5.8, unit: 'g' },
      },
    });

    const breakdown = buildMacrosByMeal(
      [...SAMPLE_ENTRIES, legacyEntry],
      SLOTS,
      {
        mealGoals: BASE_GOAL.mealGoals,
        unassignedLabel: 'Unassigned',
      },
    );

    // Total kcal: 380 + 330 + 290 = 1000
    expect(breakdown.totalCalories).toBe(1000);
    expect(breakdown.totalProteinG).toBe(100);
    expect(breakdown.totalCarbsG).toBe(100);
    expect(breakdown.totalFatG).toBe(20);
    expect(breakdown.totalFiberG).toBe(10);
    expect(breakdown.meals).toHaveLength(4); // 3 slots + unassigned

    const breakfast = breakdown.meals[0]!;
    expect(breakfast.mealSlotId).toBe(SLOTS[0]!.id);
    expect(breakfast.calories).toBe(380);
    expect(breakfast.fiberG).toBe(10);
    expect(breakfast.calorieSharePercent).toBeCloseTo(38, 4);
    expect(breakfast.target).toEqual({ calories: 500, proteinG: 30 });
    expect(breakfast.remaining).toEqual({ calories: 120, proteinG: 16 });
    expect(breakfast.caloriesPercentOfGoal).toBeCloseTo(76, 4);

    const lunch = breakdown.meals[1]!;
    expect(lunch.mealSlotId).toBe(SLOTS[1]!.id);
    expect(lunch.calories).toBe(330);
    expect(lunch.fiberG).toBeUndefined(); // Chicken had no fiber -> never fabricated 0
    expect(lunch.calorieSharePercent).toBeCloseTo(33, 4);
    expect(lunch.target).toEqual({ calories: 700, proteinG: 55 });
    expect(lunch.remaining).toEqual({ calories: 370, proteinG: -7 });

    const dinner = breakdown.meals[2]!;
    expect(dinner.entryCount).toBe(0);
    expect(dinner.calories).toBe(0);
    expect(dinner.calorieSharePercent).toBe(0);

    const unassigned = breakdown.meals[3]!;
    expect(unassigned.mealSlotId).toBeNull();
    expect(unassigned.mealLabel).toBe('Unassigned');
    expect(unassigned.entryCount).toBe(1);
    expect(unassigned.calories).toBe(290);
    expect(unassigned.calorieSharePercent).toBeCloseTo(29, 4);
  });

  it('omits the unassigned bucket when all entries belong to slots and handles empty day safely', () => {
    const withEntries = buildMacrosByMeal(SAMPLE_ENTRIES, SLOTS);
    expect(withEntries.meals).toHaveLength(3);
    expect(withEntries.meals.every((m) => m.mealSlotId !== null)).toBe(true);

    const emptyDay = buildMacrosByMeal([], SLOTS);
    expect(emptyDay.totalCalories).toBe(0);
    expect(emptyDay.totalFiberG).toBeUndefined();
    expect(emptyDay.meals.every((m) => m.calorieSharePercent === 0)).toBe(true);
  });
});
