import type {
  CanonicalNutrientKey,
  DiaryEntry,
  MealSlot,
  Nutrients,
  NutrientUnit,
} from '../../types/nutrition';
import type {
  CarbDisplayMode,
  ComputedDailyGoal,
  FoodAnalysisContributor,
  FoodAnalysisReport,
  MealGoalTarget,
  MealMacroBreakdown,
  MealMacroBreakdownItem,
  NetCarbsRegion,
  NutrientDashboardMetric,
  NutrientDashboardSummary,
  NutritionDashboardMode,
  NutritionGoal,
} from '../../types/nutritionAdvanced';
import {
  CANONICAL_NUTRIENT_UNITS,
  convertNutrientAmount,
  getNutrientsByCategory,
  kcalToKj,
  kjToKcal,
  NUTRIENT_REGISTRY,
  saltGToSodiumMg,
  sodiumMgToSaltG,
  type NutrientCategory,
} from './nutrients';

export type AnalyticsNutrientKey = CanonicalNutrientKey | 'net_carbs';

export const DASHBOARD_MODE_PRESETS: Readonly<
  Record<
    Exclude<NutritionDashboardMode, 'CUSTOM'>,
    readonly CanonicalNutrientKey[]
  >
> = {
  MACROS: ['energy_kcal', 'protein', 'carbohydrates', 'fat'],
  BALANCED: [
    'energy_kcal',
    'protein',
    'carbohydrates',
    'fat',
    'fiber',
    'sodium',
    'sugars',
  ],
  HEART: [
    'energy_kcal',
    'saturated_fat',
    'trans_fat',
    'cholesterol',
    'sodium',
    'potassium',
    'fiber',
  ],
  LOW_CARB: [
    'energy_kcal',
    'carbohydrates',
    'fiber',
    'sugar_alcohols',
    'protein',
    'fat',
  ],
};

export const NUTRIENT_CATEGORY_ORDER: readonly NutrientCategory[] = [
  'energy',
  'macro',
  'fat_breakdown',
  'mineral',
  'vitamin',
];

export const FOOD_ANALYSIS_NUTRIENTS: readonly CanonicalNutrientKey[] = [
  'energy_kcal',
  'protein',
  'carbohydrates',
  'fat',
  'fiber',
  'sugars',
  'sodium',
  'saturated_fat',
];

export interface DashboardMetricDetail extends NutrientDashboardMetric {
  target?: number;
  percent?: number;
  knownEntryCount: number;
  totalEntryCount: number;
  isUnknown: boolean;
  isPartial: boolean;
}

export interface DashboardSummaryDetail extends NutrientDashboardSummary {
  metrics: DashboardMetricDetail[];
}

export interface BuildNutrientDashboardOptions {
  goal?: NutritionGoal | null;
  computedGoal?: ComputedDailyGoal | null;
  mode?: NutritionDashboardMode;
  customNutrients?: readonly AnalyticsNutrientKey[];
  nutrientTargets?: Partial<Record<AnalyticsNutrientKey, number>>;
  carbDisplayMode?: CarbDisplayMode;
  netCarbsRegion?: NetCarbsRegion;
  diaryDate?: string;
}

export interface DailyNutrientRow extends DashboardMetricDetail {
  key: CanonicalNutrientKey;
  category: NutrientCategory;
  isCoreMacro: boolean;
}

export interface DailyNutrientCategoryGroup {
  category: NutrientCategory;
  nutrients: DailyNutrientRow[];
  hasPartialData: boolean;
  knownNutrientCount: number;
  totalNutrientCount: number;
}

export interface DailyNutrientViewSummary {
  diaryDate: string;
  entryCount: number;
  hasPartialData: boolean;
  categories: DailyNutrientCategoryGroup[];
  allNutrients: DailyNutrientRow[];
}

export interface BuildDailyNutrientViewOptions {
  goal?: NutritionGoal | null;
  computedGoal?: ComputedDailyGoal | null;
  nutrientTargets?: Partial<Record<CanonicalNutrientKey, number>>;
  diaryDate?: string;
}

export interface FoodAnalysisContributorItem extends FoodAnalysisContributor {
  entryCount: number;
}

export interface FoodAnalysisReportDetail extends FoodAnalysisReport {
  contributors: FoodAnalysisContributorItem[];
  knownEntryCount: number;
  totalEntryCount: number;
  isUnknown: boolean;
  isPartial: boolean;
}

export interface BuildFoodAnalysisOptions {
  limit?: number;
  groupBy?: 'food' | 'entry';
  diaryDate?: string;
  netCarbsRegion?: NetCarbsRegion;
}

export interface MealGoalRemaining {
  calories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
}

export interface MealMacroBreakdownDetailItem extends MealMacroBreakdownItem {
  slotKey?: string;
  target?: MealGoalTarget;
  remaining?: MealGoalRemaining;
  caloriesPercentOfGoal?: number;
}

export interface MealMacroBreakdownDetail extends MealMacroBreakdown {
  totalFiberG?: number;
  meals: MealMacroBreakdownDetailItem[];
}

export interface BuildMacrosByMealOptions {
  mealGoals?: Record<string, MealGoalTarget>;
  goal?: NutritionGoal | null;
  computedGoal?: ComputedDailyGoal | null;
  diaryDate?: string;
  netCarbsRegion?: NetCarbsRegion;
  unassignedLabel?: string;
}

function activeDiaryEntries(entries: readonly DiaryEntry[]): DiaryEntry[] {
  return entries.filter((entry) => entry.deletedAt === null);
}

export function getAnalyticsNutrientUnit(
  key: AnalyticsNutrientKey,
): NutrientUnit {
  if (key === 'net_carbs') return 'g';
  return CANONICAL_NUTRIENT_UNITS[key];
}

function readCanonicalFromNutrients(
  nutrients: Nutrients,
  key: CanonicalNutrientKey,
): number | undefined {
  const direct = nutrients[key];
  if (direct !== undefined) {
    const targetUnit = CANONICAL_NUTRIENT_UNITS[key];
    if (direct.unit === targetUnit) return direct.value;
    try {
      return convertNutrientAmount(direct, targetUnit).value;
    } catch {
      return undefined;
    }
  }

  if (key === 'energy_kcal' && nutrients.energy_kj !== undefined) {
    try {
      const kj = convertNutrientAmount(nutrients.energy_kj, 'kJ').value;
      return kjToKcal(kj);
    } catch {
      return undefined;
    }
  }

  if (key === 'energy_kj' && nutrients.energy_kcal !== undefined) {
    try {
      const kcal = convertNutrientAmount(nutrients.energy_kcal, 'kcal').value;
      return kcalToKj(kcal);
    } catch {
      return undefined;
    }
  }

  if (key === 'sodium' && nutrients.salt !== undefined) {
    try {
      const saltG = convertNutrientAmount(nutrients.salt, 'g').value;
      return saltGToSodiumMg(saltG);
    } catch {
      return undefined;
    }
  }

  if (key === 'salt' && nutrients.sodium !== undefined) {
    try {
      const sodiumMg = convertNutrientAmount(nutrients.sodium, 'mg').value;
      return sodiumMgToSaltG(sodiumMg);
    } catch {
      return undefined;
    }
  }

  return undefined;
}

/**
 * Extract a single nutrient value from an entry in its canonical unit.
 * Returns `undefined` when absent (never fabricates `0`).
 */
export function readEntryNutrient(
  entry: Pick<DiaryEntry, 'nutrients'>,
  key: AnalyticsNutrientKey,
  netCarbsRegion: NetCarbsRegion = 'EU',
): number | undefined {
  if (key === 'net_carbs') {
    const carbs = readCanonicalFromNutrients(entry.nutrients, 'carbohydrates');
    if (carbs === undefined) return undefined;
    const fiber = readCanonicalFromNutrients(entry.nutrients, 'fiber') ?? 0;
    const sugarAlcohols =
      readCanonicalFromNutrients(entry.nutrients, 'sugar_alcohols') ?? 0;
    const deducted =
      netCarbsRegion === 'US'
        ? carbs - fiber - sugarAlcohols
        : carbs - sugarAlcohols;
    return Math.max(0, deducted);
  }
  return readCanonicalFromNutrients(entry.nutrients, key);
}

function resolveNutrientTarget(
  key: AnalyticsNutrientKey,
  goal: NutritionGoal | null | undefined,
  computedGoal: ComputedDailyGoal | null | undefined,
  carbDisplayMode: CarbDisplayMode,
  overrides?: Partial<Record<AnalyticsNutrientKey, number>>,
): number | undefined {
  if (overrides && overrides[key] !== undefined) {
    return overrides[key];
  }

  const targetKcal = computedGoal?.effectiveCalories ?? goal?.targetCalories;
  const targetSodium = computedGoal?.sodiumMg ?? goal?.sodiumMg;

  switch (key) {
    case 'energy_kcal':
      return targetKcal;
    case 'energy_kj':
      return targetKcal !== undefined ? kcalToKj(targetKcal) : undefined;
    case 'protein':
      return computedGoal?.proteinG ?? goal?.proteinG;
    case 'carbohydrates':
      return computedGoal?.carbsG ?? goal?.carbsG;
    case 'net_carbs':
      return carbDisplayMode === 'NET_CARBS'
        ? (computedGoal?.carbsG ?? goal?.carbsG)
        : undefined;
    case 'fat':
      return computedGoal?.fatG ?? goal?.fatG;
    case 'fiber':
      return computedGoal?.fiberG ?? goal?.fiberG;
    case 'sodium':
      return targetSodium;
    case 'salt':
      return targetSodium !== undefined
        ? sodiumMgToSaltG(targetSodium)
        : undefined;
    case 'sugars':
      return computedGoal?.sugarG ?? goal?.sugarG;
    case 'saturated_fat':
      return computedGoal?.saturatedFatG ?? goal?.saturatedFatG;
    default:
      return undefined;
  }
}

function aggregateMetric(
  entries: readonly DiaryEntry[],
  key: AnalyticsNutrientKey,
  target: number | undefined,
  netCarbsRegion: NetCarbsRegion,
): DashboardMetricDetail {
  const unit = getAnalyticsNutrientUnit(key);
  const totalEntryCount = entries.length;
  let knownEntryCount = 0;
  let sum = 0;

  for (const entry of entries) {
    const val = readEntryNutrient(entry, key, netCarbsRegion);
    if (val !== undefined) {
      sum += val;
      knownEntryCount += 1;
    }
  }

  const isUnknown = knownEntryCount === 0;
  const isPartial = knownEntryCount > 0 && knownEntryCount < totalEntryCount;
  const consumed = isUnknown ? undefined : sum;
  const remaining =
    consumed !== undefined && target !== undefined
      ? target - consumed
      : undefined;
  const percent =
    consumed !== undefined && target !== undefined && target > 0
      ? (consumed / target) * 100
      : undefined;

  return {
    key,
    unit,
    ...(consumed !== undefined ? { consumed } : {}),
    ...(target !== undefined ? { goal: target, target } : {}),
    ...(remaining !== undefined ? { remaining } : {}),
    ...(percent !== undefined ? { percentOfGoal: percent, percent } : {}),
    partial: isPartial,
    isPartial,
    isUnknown,
    entriesWithData: knownEntryCount,
    knownEntryCount,
    totalEntries: totalEntryCount,
    totalEntryCount,
  };
}

function resolveDashboardKeys(
  mode: NutritionDashboardMode,
  goal: NutritionGoal | null | undefined,
  customNutrients: readonly AnalyticsNutrientKey[] | undefined,
  carbDisplayMode: CarbDisplayMode,
): AnalyticsNutrientKey[] {
  let rawKeys: readonly AnalyticsNutrientKey[];
  if (mode === 'CUSTOM') {
    if (customNutrients && customNutrients.length > 0) {
      rawKeys = customNutrients;
    } else if (
      goal?.customDashboardNutrients &&
      goal.customDashboardNutrients.length > 0
    ) {
      rawKeys = goal.customDashboardNutrients;
    } else {
      rawKeys = DASHBOARD_MODE_PRESETS.MACROS;
    }
  } else {
    rawKeys = DASHBOARD_MODE_PRESETS[mode];
  }

  const deduped: AnalyticsNutrientKey[] = [];
  const seen = new Set<AnalyticsNutrientKey>();
  for (const key of rawKeys) {
    if (!seen.has(key)) {
      seen.add(key);
      deduped.push(key);
    }
    if (
      key === 'carbohydrates' &&
      carbDisplayMode === 'NET_CARBS' &&
      !seen.has('net_carbs')
    ) {
      seen.add('net_carbs');
      deduped.push('net_carbs');
    }
  }
  return deduped;
}

/**
 * §92 Nutrient Dashboard:
 * Computes metrics for the selected display mode (`MACROS`, `BALANCED`, `HEART`, `LOW_CARB`, `CUSTOM`)
 * while strictly preserving unknown micronutrients as `undefined` (never fabricating 0).
 */
export function buildNutrientDashboard(
  entries: readonly DiaryEntry[],
  options: BuildNutrientDashboardOptions = {},
): DashboardSummaryDetail {
  const active = activeDiaryEntries(entries);
  const mode = options.mode ?? options.goal?.dashboardMode ?? 'MACROS';
  const carbDisplayMode =
    options.carbDisplayMode ??
    options.computedGoal?.carbDisplayMode ??
    options.goal?.carbDisplayMode ??
    'TOTAL_CARBS';
  const netCarbsRegion =
    options.netCarbsRegion ??
    options.computedGoal?.netCarbsRegion ??
    options.goal?.netCarbsRegion ??
    'EU';
  const diaryDate = options.diaryDate ?? active[0]?.diaryDate ?? '';

  const keys = resolveDashboardKeys(
    mode,
    options.goal,
    options.customNutrients,
    carbDisplayMode,
  );

  const metrics = keys.map((key) => {
    const target = resolveNutrientTarget(
      key,
      options.goal,
      options.computedGoal,
      carbDisplayMode,
      options.nutrientTargets,
    );
    return aggregateMetric(active, key, target, netCarbsRegion);
  });

  const hasPartialData =
    active.length > 0 &&
    metrics.some((metric) => metric.isPartial || metric.isUnknown);

  return {
    diaryDate,
    mode,
    carbDisplayMode,
    entryCount: active.length,
    metrics,
    hasPartialData,
  };
}

/**
 * §93 Daily Nutrient View:
 * Returns all canonical nutrients grouped by category (`energy`, `macro`, `fat_breakdown`,
 * `mineral`, `vitamin`) with honest unknown/partial coverage indicators.
 */
export function buildDailyNutrientView(
  entries: readonly DiaryEntry[],
  options: BuildDailyNutrientViewOptions = {},
): DailyNutrientViewSummary {
  const active = activeDiaryEntries(entries);
  const diaryDate = options.diaryDate ?? active[0]?.diaryDate ?? '';
  const carbDisplayMode =
    options.computedGoal?.carbDisplayMode ??
    options.goal?.carbDisplayMode ??
    'TOTAL_CARBS';
  const netCarbsRegion =
    options.computedGoal?.netCarbsRegion ??
    options.goal?.netCarbsRegion ??
    'EU';

  const categories: DailyNutrientCategoryGroup[] = [];
  const allNutrients: DailyNutrientRow[] = [];

  for (const category of NUTRIENT_CATEGORY_ORDER) {
    const defs = getNutrientsByCategory(category);
    const rows: DailyNutrientRow[] = defs.map((def) => {
      const target = resolveNutrientTarget(
        def.key,
        options.goal,
        options.computedGoal,
        carbDisplayMode,
        options.nutrientTargets,
      );
      const metric = aggregateMetric(active, def.key, target, netCarbsRegion);
      return {
        ...metric,
        key: def.key,
        category: def.category,
        isCoreMacro: Boolean(def.isCoreMacro),
      };
    });

    const knownNutrientCount = rows.filter((row) => !row.isUnknown).length;
    const categoryPartial =
      active.length > 0 && rows.some((row) => row.isPartial || row.isUnknown);

    categories.push({
      category,
      nutrients: rows,
      hasPartialData: categoryPartial,
      knownNutrientCount,
      totalNutrientCount: rows.length,
    });
    allNutrients.push(...rows);
  }

  const hasPartialData =
    active.length > 0 && categories.some((group) => group.hasPartialData);

  return {
    diaryDate,
    entryCount: active.length,
    hasPartialData,
    categories,
    allNutrients,
  };
}

/**
 * §94 Food Analysis:
 * Neutral, factual, informative ranking of foods contributing to a selected nutrient.
 */
export function buildFoodAnalysisReport(
  entries: readonly DiaryEntry[],
  nutrientKey: AnalyticsNutrientKey,
  options: BuildFoodAnalysisOptions = {},
): FoodAnalysisReportDetail {
  const active = activeDiaryEntries(entries);
  const unit = getAnalyticsNutrientUnit(nutrientKey);
  const diaryDate = options.diaryDate ?? active[0]?.diaryDate ?? '';
  const groupBy = options.groupBy ?? 'food';
  const netCarbsRegion = options.netCarbsRegion ?? 'EU';
  const totalEntryCount = active.length;

  let knownEntryCount = 0;
  let total = 0;

  interface Bucket {
    entryId: string;
    foodId: string | null;
    name: string;
    meal: string;
    mealSlotId: string | null;
    amount: number;
    entryCount: number;
  }

  const buckets = new Map<string, Bucket>();

  for (const entry of active) {
    const amount = readEntryNutrient(entry, nutrientKey, netCarbsRegion);
    if (amount === undefined) continue;

    knownEntryCount += 1;
    total += amount;

    if (amount <= 0) continue;

    const bucketKey =
      groupBy === 'entry'
        ? entry.id
        : entry.foodId
          ? `food:${entry.foodId}`
          : `name:${entry.name.trim().toLowerCase()}`;

    const existing = buckets.get(bucketKey);
    if (existing) {
      existing.amount += amount;
      existing.entryCount += 1;
    } else {
      buckets.set(bucketKey, {
        entryId: entry.id,
        foodId: entry.foodId,
        name: entry.name,
        meal: entry.meal,
        mealSlotId: entry.mealSlotId ?? null,
        amount,
        entryCount: 1,
      });
    }
  }

  const isUnknown = knownEntryCount === 0;
  const isPartial = knownEntryCount > 0 && knownEntryCount < totalEntryCount;
  const totalAmount = isUnknown ? undefined : total;

  const sorted = Array.from(buckets.values()).sort((a, b) => {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return a.name.localeCompare(b.name);
  });

  const limited =
    options.limit !== undefined && options.limit >= 0
      ? sorted.slice(0, Math.floor(options.limit))
      : sorted;

  const contributors: FoodAnalysisContributorItem[] = limited.map((bucket) => ({
    entryId: bucket.entryId,
    foodId: bucket.foodId,
    name: bucket.name,
    meal: bucket.meal,
    mealSlotId: bucket.mealSlotId,
    amount: bucket.amount,
    unit,
    sharePercent: total > 0 ? (bucket.amount / total) * 100 : 0,
    entryCount: bucket.entryCount,
  }));

  return {
    diaryDate,
    nutrientKey,
    ...(totalAmount !== undefined ? { totalAmount } : {}),
    unit,
    partial: isPartial,
    isPartial,
    isUnknown,
    knownEntryCount,
    totalEntryCount,
    contributors,
  };
}

function resolveMealGoal(
  slot: Pick<MealSlot, 'id' | 'key'>,
  mealGoals: Record<string, MealGoalTarget> | undefined,
): MealGoalTarget | undefined {
  if (!mealGoals) return undefined;
  return mealGoals[slot.id] ?? mealGoals[slot.key];
}

function computeMealRemaining(
  consumed: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  },
  target: MealGoalTarget,
): MealGoalRemaining {
  const remaining: MealGoalRemaining = {};
  if (target.calories !== undefined) {
    remaining.calories = target.calories - consumed.calories;
  }
  if (target.proteinG !== undefined) {
    remaining.proteinG = target.proteinG - consumed.proteinG;
  }
  if (target.carbsG !== undefined) {
    remaining.carbsG = target.carbsG - consumed.carbsG;
  }
  if (target.fatG !== undefined) {
    remaining.fatG = target.fatG - consumed.fatG;
  }
  return remaining;
}

/**
 * §95 Macros by Meal:
 * Aggregates calories, macros, optional fiber/net carbs, daily share percentages,
 * optional per-meal goal progress, and an unassigned bucket for legacy entries without a meal slot.
 */
export function buildMacrosByMeal(
  entries: readonly DiaryEntry[],
  slots: readonly MealSlot[],
  options: BuildMacrosByMealOptions = {},
): MealMacroBreakdownDetail {
  const active = activeDiaryEntries(entries);
  const diaryDate = options.diaryDate ?? active[0]?.diaryDate ?? '';
  const netCarbsRegion =
    options.netCarbsRegion ??
    options.computedGoal?.netCarbsRegion ??
    options.goal?.netCarbsRegion ??
    'EU';
  const mergedMealGoals =
    options.mealGoals ??
    options.computedGoal?.mealGoals ??
    options.goal?.mealGoals;

  const slotById = new Map<string, MealSlot>();
  for (const slot of slots) {
    if (slot.deletedAt) continue;
    slotById.set(slot.id, slot);
  }

  const entriesBySlotId = new Map<string, DiaryEntry[]>();
  const unassignedEntries: DiaryEntry[] = [];

  for (const entry of active) {
    if (entry.mealSlotId && slotById.has(entry.mealSlotId)) {
      const list = entriesBySlotId.get(entry.mealSlotId);
      if (list) list.push(entry);
      else entriesBySlotId.set(entry.mealSlotId, [entry]);
    } else {
      unassignedEntries.push(entry);
    }
  }

  const orderedSlots = Array.from(slotById.values())
    .filter((slot) => !slot.archived || entriesBySlotId.has(slot.id))
    .sort((a, b) => a.position - b.position);

  interface RawMealBucket {
    mealSlotId: string | null;
    slotKey?: string;
    mealLabel: string;
    entries: DiaryEntry[];
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
    fiberG?: number;
    netCarbsG?: number;
    goal?: MealGoalTarget;
    partial: boolean;
  }

  const summarizeBucket = (
    mealSlotId: string | null,
    mealLabel: string,
    bucketEntries: DiaryEntry[],
    slotKey?: string,
    mealGoal?: MealGoalTarget,
  ): RawMealBucket => {
    let calories = 0;
    let proteinG = 0;
    let carbsG = 0;
    let fatG = 0;
    let fiberSum = 0;
    let fiberKnown = 0;
    let netCarbsSum = 0;
    let netCarbsKnown = 0;
    let partial = false;

    for (const entry of bucketEntries) {
      const kcal = readEntryNutrient(entry, 'energy_kcal', netCarbsRegion);
      const protein = readEntryNutrient(entry, 'protein', netCarbsRegion);
      const carbs = readEntryNutrient(entry, 'carbohydrates', netCarbsRegion);
      const fat = readEntryNutrient(entry, 'fat', netCarbsRegion);
      const fiber = readEntryNutrient(entry, 'fiber', netCarbsRegion);
      const netCarbs = readEntryNutrient(entry, 'net_carbs', netCarbsRegion);

      if (kcal !== undefined) calories += kcal;
      else partial = true;

      if (protein !== undefined) proteinG += protein;
      else partial = true;

      if (carbs !== undefined) carbsG += carbs;
      else partial = true;

      if (fat !== undefined) fatG += fat;
      else partial = true;

      if (fiber !== undefined) {
        fiberSum += fiber;
        fiberKnown += 1;
      }

      if (netCarbs !== undefined) {
        netCarbsSum += netCarbs;
        netCarbsKnown += 1;
      }
    }

    return {
      mealSlotId,
      slotKey,
      mealLabel,
      entries: bucketEntries,
      calories,
      proteinG,
      carbsG,
      fatG,
      ...(fiberKnown > 0 ? { fiberG: fiberSum } : {}),
      ...(netCarbsKnown > 0 ? { netCarbsG: netCarbsSum } : {}),
      ...(mealGoal ? { goal: mealGoal } : {}),
      partial,
    };
  };

  const buckets: RawMealBucket[] = orderedSlots.map((slot) =>
    summarizeBucket(
      slot.id,
      slot.label,
      entriesBySlotId.get(slot.id) ?? [],
      slot.key,
      resolveMealGoal(slot, mergedMealGoals),
    ),
  );

  if (unassignedEntries.length > 0) {
    buckets.push(
      summarizeBucket(
        null,
        options.unassignedLabel ?? 'Other / Unassigned',
        unassignedEntries,
      ),
    );
  }

  let totalCalories = 0;
  let totalProteinG = 0;
  let totalCarbsG = 0;
  let totalFatG = 0;
  let totalFiberSum = 0;
  let anyFiber = false;

  for (const bucket of buckets) {
    totalCalories += bucket.calories;
    totalProteinG += bucket.proteinG;
    totalCarbsG += bucket.carbsG;
    totalFatG += bucket.fatG;
    if (bucket.fiberG !== undefined) {
      totalFiberSum += bucket.fiberG;
      anyFiber = true;
    }
  }

  const meals: MealMacroBreakdownDetailItem[] = buckets.map((bucket) => {
    const remaining = bucket.goal
      ? computeMealRemaining(bucket, bucket.goal)
      : undefined;
    const caloriesPercentOfGoal =
      bucket.goal?.calories !== undefined && bucket.goal.calories > 0
        ? (bucket.calories / bucket.goal.calories) * 100
        : undefined;

    return {
      mealSlotId: bucket.mealSlotId,
      ...(bucket.slotKey ? { slotKey: bucket.slotKey } : {}),
      mealLabel: bucket.mealLabel,
      entryCount: bucket.entries.length,
      calories: bucket.calories,
      proteinG: bucket.proteinG,
      carbsG: bucket.carbsG,
      fatG: bucket.fatG,
      ...(bucket.fiberG !== undefined ? { fiberG: bucket.fiberG } : {}),
      ...(bucket.netCarbsG !== undefined
        ? { netCarbsG: bucket.netCarbsG }
        : {}),
      calorieSharePercent:
        totalCalories > 0 ? (bucket.calories / totalCalories) * 100 : 0,
      proteinSharePercent:
        totalProteinG > 0 ? (bucket.proteinG / totalProteinG) * 100 : 0,
      carbsSharePercent:
        totalCarbsG > 0 ? (bucket.carbsG / totalCarbsG) * 100 : 0,
      fatSharePercent: totalFatG > 0 ? (bucket.fatG / totalFatG) * 100 : 0,
      ...(bucket.goal ? { goal: bucket.goal, target: bucket.goal } : {}),
      ...(remaining ? { remaining } : {}),
      ...(caloriesPercentOfGoal !== undefined ? { caloriesPercentOfGoal } : {}),
      partial: bucket.partial,
    };
  });

  return {
    diaryDate,
    totalCalories,
    totalProteinG,
    totalCarbsG,
    totalFatG,
    ...(anyFiber ? { totalFiberG: totalFiberSum } : {}),
    meals,
  };
}

/** Format a numeric nutrient value cleanly without trailing `.0`. */
export function formatAnalyticsNumber(value: number, maxDecimals = 1): string {
  const factor = 10 ** maxDecimals;
  const rounded = Math.round(value * factor) / factor;
  return rounded === 0 ? '0' : String(rounded);
}

export function formatAnalyticsAmount(
  value: number,
  unit: NutrientUnit,
): string {
  return `${formatAnalyticsNumber(value, 1)} ${unit}`;
}

export function isKnownCanonicalNutrient(
  key: string,
): key is CanonicalNutrientKey {
  return key in NUTRIENT_REGISTRY;
}
