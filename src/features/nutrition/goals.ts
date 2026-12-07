import {
  dailyOverrideTypes,
  energyProfileSchema,
  exerciseCalorieEntrySchema,
  type ActivitySource,
  type CarbDisplayMode,
  type ComputedDailyGoal,
  type DailyNutritionOverride,
  type DayMacroTarget,
  type DayOfWeek,
  type EnergyProfile,
  type ExerciseCalorieEntry,
  type ExerciseCalorieMode,
  type MealGoalTarget,
  type NetCarbsRegion,
  type NutritionGoal,
  type NutritionGoalMode,
} from '../../types/nutritionAdvanced';
import type {
  Nutrients,
  NutrientUnit,
  NutrientValues,
} from '../../types/nutrition';
import { DomainError } from '../../utils/errors';

export const PROTEIN_KCAL_PER_GRAM = 4;
export const CARBS_KCAL_PER_GRAM = 4;
export const FAT_KCAL_PER_GRAM = 9;
export const MACRO_PERCENTAGE_TOLERANCE = 0.01;
export const MIN_SAFE_RECOMMENDED_CALORIES = 1200;
export const KCAL_PER_KG_BODYWEIGHT = 7700;
export const DEFAULT_EXERCISE_CALORIE_PERCENT = 50;

export const ACTIVITY_SOURCE_PRIORITY: readonly ActivitySource[] = [
  'WORKOUT_LOG',
  'WATCH',
  'GARMIN',
  'STRAVA',
  'FITBIT',
  'APPLE_HEALTH',
  'HEALTH_CONNECT',
  'MANUAL_CARDIO',
] as const;

export interface MacroPercentages {
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
}

export interface MacroGrams {
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface GoalTargetInput {
  mode: NutritionGoalMode;
  targetCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  proteinPct?: number;
  carbsPct?: number;
  fatPct?: number;
  fiberG?: number;
  sodiumMg?: number;
  sugarG?: number;
  saturatedFatG?: number;
  exerciseCalorieMode?: ExerciseCalorieMode;
  exerciseCaloriePercent?: number;
  dayOfWeekTargets?: Partial<Record<DayOfWeek, DayMacroTarget>>;
  mealGoals?: Record<string, MealGoalTarget>;
}

export interface GoalValidationResult {
  valid: true;
  macroCalories: number;
}

export interface EnergyGoalResult {
  bmr: number;
  tdee: number;
  recommendedCalories: number;
  dailyAdjustmentKcal: number;
  clampedToFloor: boolean;
  formula: 'MIFFLIN_ST_JEOR';
  usedCustomOverride: boolean;
  disclaimerKey: 'nutritionGoals.disclaimerNonMedical';
  isMedicalAdvice: false;
}

export type ExerciseDeduplicationReason =
  | 'DUPLICATE_ID'
  | 'DUPLICATE_EXTERNAL_ID'
  | 'OVERLAPPING_WINDOW'
  | 'SAME_DATE_DURATION_MATCH';

export interface DeduplicatedExerciseEntry extends ExerciseCalorieEntry {
  keptEntryId: string;
  reason: ExerciseDeduplicationReason;
}

export interface ExerciseDeduplicationResult {
  accepted: ExerciseCalorieEntry[];
  deduplicated: DeduplicatedExerciseEntry[];
  totalExerciseCalories: number;
}

export interface ExerciseCalorieAdjustmentResult {
  baseCalories: number;
  exerciseCaloriesAdded: number;
  effectiveCalories: number;
  mode: ExerciseCalorieMode;
  appliedPercent: number;
}

export interface ResolveDailyGoalParams {
  goal: NutritionGoal;
  diaryDate: string;
  override?: DailyNutritionOverride | null;
  hasWorkoutOnDate?: boolean;
  hasPlannedProgramWorkout?: boolean;
  exerciseEntries?: readonly ExerciseCalorieEntry[];
  activitySourcePriority?: readonly ActivitySource[];
}

export type NetCarbsMissingComponent =
  'carbohydrates' | 'fiber' | 'sugar_alcohols';

export interface DisplayedCarbsResult {
  value: number | undefined;
  totalCarbsG: number | undefined;
  mode: CarbDisplayMode;
  region: NetCarbsRegion;
  fiberSubtractedG: number;
  sugarAlcoholsSubtractedG: number;
  missingComponents: NetCarbsMissingComponent[];
  formulaDescription:
    | 'total_carbs'
    | 'us_total_minus_fiber_minus_sugar_alcohols'
    | 'eu_available_carbs_minus_sugar_alcohols';
}

const DAY_OF_WEEK_BY_JS_DAY: readonly DayOfWeek[] = [
  'SUN',
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
] as const;

const MASS_TO_GRAMS: Partial<Record<NutrientUnit, number>> = {
  g: 1,
  mg: 0.001,
  µg: 0.000001,
};

function round2(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function isFiniteNonNegative(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function isFinitePositive(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}

function assertValidMacroPercentages(pct: MacroPercentages): void {
  const values = [pct.proteinPct, pct.carbsPct, pct.fatPct];
  for (const v of values) {
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 100) {
      throw new DomainError('INVALID_MACRO_PERCENTAGES');
    }
  }
  const sum = pct.proteinPct + pct.carbsPct + pct.fatPct;
  if (Math.abs(sum - 100) > MACRO_PERCENTAGE_TOLERANCE + 1e-9) {
    throw new DomainError('INVALID_MACRO_PERCENTAGES');
  }
}

/**
 * Convert calorie target + macro percentages (sum = 100 ± 0.01) into grams
 * using 4 kcal/g protein, 4 kcal/g carbs, and 9 kcal/g fat (§83–§84).
 */
export function macrosFromPercentages(
  calories: number,
  percentages: MacroPercentages,
): MacroGrams {
  if (!isFinitePositive(calories) || calories > 25000) {
    throw new DomainError('INVALID_GOAL');
  }
  assertValidMacroPercentages(percentages);

  return {
    proteinG: round2(
      (calories * (percentages.proteinPct / 100)) / PROTEIN_KCAL_PER_GRAM,
    ),
    carbsG: round2(
      (calories * (percentages.carbsPct / 100)) / CARBS_KCAL_PER_GRAM,
    ),
    fatG: round2((calories * (percentages.fatPct / 100)) / FAT_KCAL_PER_GRAM),
  };
}

/**
 * Convert macro grams into exact, non-drifting percentages summing to 100.00%
 * via largest-remainder allocation in basis points (10,000 bps = 100.00%).
 * Returns `{ proteinPct: 0, carbsPct: 0, fatPct: 0 }` when all macros are 0.
 */
export function percentagesFromMacros(macros: MacroGrams): MacroPercentages {
  if (
    !isFiniteNonNegative(macros.proteinG) ||
    !isFiniteNonNegative(macros.carbsG) ||
    !isFiniteNonNegative(macros.fatG)
  ) {
    throw new DomainError('INVALID_GOAL');
  }

  const proteinKcal = macros.proteinG * PROTEIN_KCAL_PER_GRAM;
  const carbsKcal = macros.carbsG * CARBS_KCAL_PER_GRAM;
  const fatKcal = macros.fatG * FAT_KCAL_PER_GRAM;
  const totalKcal = proteinKcal + carbsKcal + fatKcal;

  if (totalKcal === 0) {
    return { proteinPct: 0, carbsPct: 0, fatPct: 0 };
  }

  const exactBps = [
    (proteinKcal / totalKcal) * 10000,
    (carbsKcal / totalKcal) * 10000,
    (fatKcal / totalKcal) * 10000,
  ];
  const floors = exactBps.map((v) => Math.floor(v));
  let remainder = 10000 - (floors[0]! + floors[1]! + floors[2]!);

  const ranked = exactBps
    .map((v, index) => ({ index, frac: v - floors[index]! }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);

  for (let i = 0; i < remainder; i += 1) {
    floors[ranked[i]!.index]! += 1;
  }

  return {
    proteinPct: floors[0]! / 100,
    carbsPct: floors[1]! / 100,
    fatPct: floors[2]! / 100,
  };
}

/**
 * Validate calorie, macro, percentage, exercise, day-of-week, and meal goal constraints.
 */
export function validateGoalTargets(
  goal: GoalTargetInput,
): GoalValidationResult {
  if (!isFinitePositive(goal.targetCalories) || goal.targetCalories > 25000) {
    throw new DomainError('INVALID_GOAL');
  }
  if (
    !isFiniteNonNegative(goal.proteinG) ||
    goal.proteinG > 2000 ||
    !isFiniteNonNegative(goal.carbsG) ||
    goal.carbsG > 4000 ||
    !isFiniteNonNegative(goal.fatG) ||
    goal.fatG > 1000
  ) {
    throw new DomainError('INVALID_GOAL');
  }

  if (goal.mode === 'PERCENTAGE') {
    if (
      goal.proteinPct === undefined ||
      goal.carbsPct === undefined ||
      goal.fatPct === undefined
    ) {
      throw new DomainError('INVALID_MACRO_PERCENTAGES');
    }
    assertValidMacroPercentages({
      proteinPct: goal.proteinPct,
      carbsPct: goal.carbsPct,
      fatPct: goal.fatPct,
    });
  } else {
    for (const pct of [goal.proteinPct, goal.carbsPct, goal.fatPct]) {
      if (
        pct !== undefined &&
        (!Number.isFinite(pct) || pct < 0 || pct > 100)
      ) {
        throw new DomainError('INVALID_MACRO_PERCENTAGES');
      }
    }
  }

  if (
    (goal.fiberG !== undefined &&
      (!isFiniteNonNegative(goal.fiberG) || goal.fiberG > 500)) ||
    (goal.sodiumMg !== undefined &&
      (!isFiniteNonNegative(goal.sodiumMg) || goal.sodiumMg > 50000)) ||
    (goal.sugarG !== undefined &&
      (!isFiniteNonNegative(goal.sugarG) || goal.sugarG > 1000)) ||
    (goal.saturatedFatG !== undefined &&
      (!isFiniteNonNegative(goal.saturatedFatG) || goal.saturatedFatG > 500))
  ) {
    throw new DomainError('INVALID_GOAL');
  }

  if (
    goal.exerciseCalorieMode === 'PERCENTAGE' &&
    goal.exerciseCaloriePercent !== undefined &&
    (!Number.isFinite(goal.exerciseCaloriePercent) ||
      goal.exerciseCaloriePercent < 0 ||
      goal.exerciseCaloriePercent > 100)
  ) {
    throw new DomainError('INVALID_GOAL');
  }

  if (goal.dayOfWeekTargets) {
    for (const target of Object.values(goal.dayOfWeekTargets)) {
      if (!target) continue;
      if (
        !isFinitePositive(target.calories) ||
        target.calories > 25000 ||
        !isFiniteNonNegative(target.proteinG) ||
        !isFiniteNonNegative(target.carbsG) ||
        !isFiniteNonNegative(target.fatG)
      ) {
        throw new DomainError('INVALID_GOAL');
      }
    }
  }

  if (goal.mealGoals) {
    for (const target of Object.values(goal.mealGoals)) {
      if (
        (target.calories !== undefined && !isFinitePositive(target.calories)) ||
        (target.proteinG !== undefined &&
          !isFiniteNonNegative(target.proteinG)) ||
        (target.carbsG !== undefined && !isFiniteNonNegative(target.carbsG)) ||
        (target.fatG !== undefined && !isFiniteNonNegative(target.fatG))
      ) {
        throw new DomainError('INVALID_GOAL');
      }
    }
  }

  const macroCalories = round2(
    goal.proteinG * PROTEIN_KCAL_PER_GRAM +
      goal.carbsG * CARBS_KCAL_PER_GRAM +
      goal.fatG * FAT_KCAL_PER_GRAM,
  );
  return { valid: true, macroCalories };
}

/**
 * Transparent Mifflin-St Jeor energy estimation engine (§88).
 * Strictly informational, non-medical, and honors explicit custom BMR/TDEE overrides.
 */
export function calculateEnergyGoal(profile: EnergyProfile): EnergyGoalResult {
  const parsedResult = energyProfileSchema.safeParse(profile);
  if (!parsedResult.success) {
    throw new DomainError('INVALID_GOAL');
  }
  const parsed = parsedResult.data;

  const hasCustomBmr = parsed.customBmrOverride !== undefined;
  const hasCustomTdee = parsed.customTdeeOverride !== undefined;
  const usedCustomOverride = hasCustomBmr || hasCustomTdee;
  const activityFactor = parsed.activityFactor ?? 1.2;

  const hasAnthropometrics =
    parsed.weightKg !== undefined &&
    parsed.heightCm !== undefined &&
    parsed.ageYears !== undefined;

  let bmr: number;
  if (hasCustomBmr) {
    bmr = parsed.customBmrOverride!;
  } else if (hasAnthropometrics) {
    const sexConstant =
      parsed.sex === 'MALE' ? 5 : parsed.sex === 'FEMALE' ? -161 : -78;
    bmr =
      10 * parsed.weightKg! +
      6.25 * parsed.heightCm! -
      5 * parsed.ageYears! +
      sexConstant;
  } else if (hasCustomTdee) {
    bmr = parsed.customTdeeOverride! / activityFactor;
  } else {
    throw new DomainError('INVALID_GOAL');
  }

  if (!isFinitePositive(bmr)) {
    throw new DomainError('INVALID_GOAL');
  }

  const tdee = hasCustomTdee
    ? parsed.customTdeeOverride!
    : bmr * activityFactor;

  if (!isFinitePositive(tdee)) {
    throw new DomainError('INVALID_GOAL');
  }

  const goalType = parsed.goalType ?? 'MAINTAIN';
  let dailyAdjustmentKcal = 0;
  if (goalType === 'CUT') {
    const rateKg = Math.abs(parsed.weeklyRateKg ?? 0.5);
    dailyAdjustmentKcal = -(rateKg * KCAL_PER_KG_BODYWEIGHT) / 7;
  } else if (goalType === 'BULK') {
    const rateKg = Math.abs(parsed.weeklyRateKg ?? 0.25);
    dailyAdjustmentKcal = (rateKg * KCAL_PER_KG_BODYWEIGHT) / 7;
  }

  const rawRecommended = tdee + dailyAdjustmentKcal;
  let recommendedCalories: number;
  let clampedToFloor = false;

  if (!usedCustomOverride && rawRecommended < MIN_SAFE_RECOMMENDED_CALORIES) {
    recommendedCalories = MIN_SAFE_RECOMMENDED_CALORIES;
    clampedToFloor = true;
  } else {
    if (!isFinitePositive(rawRecommended)) {
      throw new DomainError('INVALID_GOAL');
    }
    recommendedCalories = rawRecommended;
  }

  return {
    bmr: round2(bmr),
    tdee: round2(tdee),
    recommendedCalories: round2(recommendedCalories),
    dailyAdjustmentKcal: round2(dailyAdjustmentKcal),
    clampedToFloor,
    formula: 'MIFFLIN_ST_JEOR',
    usedCustomOverride,
    disclaimerKey: 'nutritionGoals.disclaimerNonMedical',
    isMedicalAdvice: false,
  };
}

function getSourceRank(
  source: ActivitySource,
  priority: readonly ActivitySource[],
): number {
  const index = priority.indexOf(source);
  return index === -1 ? priority.length : index;
}

function parseInterval(
  entry: ExerciseCalorieEntry,
): { startMs: number; endMs: number; durationMs: number } | null {
  if (!entry.startedAt || !entry.endedAt) return null;
  const startMs = Date.parse(entry.startedAt);
  const endMs = Date.parse(entry.endedAt);
  if (
    !Number.isFinite(startMs) ||
    !Number.isFinite(endMs) ||
    endMs <= startMs
  ) {
    return null;
  }
  return { startMs, endMs, durationMs: endMs - startMs };
}

function detectExerciseDuplicateReason(
  candidate: ExerciseCalorieEntry,
  kept: ExerciseCalorieEntry,
): ExerciseDeduplicationReason | null {
  if (candidate.id === kept.id) {
    return 'DUPLICATE_ID';
  }
  if (
    candidate.externalEventId !== undefined &&
    kept.externalEventId !== undefined &&
    candidate.source === kept.source &&
    candidate.externalEventId === kept.externalEventId
  ) {
    return 'DUPLICATE_EXTERNAL_ID';
  }

  const candInterval = parseInterval(candidate);
  const keptInterval = parseInterval(kept);

  if (candInterval && keptInterval) {
    const overlapMs = Math.max(
      0,
      Math.min(candInterval.endMs, keptInterval.endMs) -
        Math.max(candInterval.startMs, keptInterval.startMs),
    );
    const minDuration = Math.min(
      candInterval.durationMs,
      keptInterval.durationMs,
    );
    if (minDuration > 0 && overlapMs / minDuration >= 0.5) {
      return 'OVERLAPPING_WINDOW';
    }

    if (
      candidate.diaryDate === kept.diaryDate &&
      candidate.source !== kept.source
    ) {
      const maxDuration = Math.max(
        candInterval.durationMs,
        keptInterval.durationMs,
      );
      const durationDiff = Math.abs(
        candInterval.durationMs - keptInterval.durationMs,
      );
      const durationTolerance = Math.max(2 * 60_000, maxDuration * 0.05);
      if (durationDiff <= durationTolerance) {
        return 'SAME_DATE_DURATION_MATCH';
      }
    }
    return null;
  }

  if (
    candidate.diaryDate === kept.diaryDate &&
    candidate.source !== kept.source &&
    candidate.calories > 0 &&
    kept.calories > 0
  ) {
    const maxCal = Math.max(candidate.calories, kept.calories);
    const calDiff = Math.abs(candidate.calories - kept.calories);
    if (calDiff <= Math.max(10, maxCal * 0.05)) {
      return 'SAME_DATE_DURATION_MATCH';
    }
  }

  return null;
}

/**
 * Deduplicate exercise/activity calories across wearable, external, and manual sources (§90).
 * Keeps the highest-priority source for exact `(source, externalEventId)` duplicates,
 * overlapping time windows (>= 50% overlap), and same-date duration matches across sources.
 */
export function deduplicateExerciseCalories(
  entries: readonly ExerciseCalorieEntry[],
  priority: readonly ActivitySource[] = ACTIVITY_SOURCE_PRIORITY,
): ExerciseDeduplicationResult {
  const validated = entries.map((entry) => {
    const parsed = exerciseCalorieEntrySchema.safeParse(entry);
    if (!parsed.success) {
      throw new DomainError('INVALID_GOAL');
    }
    return parsed.data;
  });

  const sorted = [...validated].sort((a, b) => {
    const rankDiff =
      getSourceRank(a.source, priority) - getSourceRank(b.source, priority);
    if (rankDiff !== 0) return rankDiff;
    const aHasInterval = parseInterval(a) !== null ? 0 : 1;
    const bHasInterval = parseInterval(b) !== null ? 0 : 1;
    if (aHasInterval !== bHasInterval) return aHasInterval - bHasInterval;
    const aStart = a.startedAt ?? '';
    const bStart = b.startedAt ?? '';
    const startCmp = aStart.localeCompare(bStart);
    if (startCmp !== 0) return startCmp;
    return a.id.localeCompare(b.id);
  });

  const accepted: ExerciseCalorieEntry[] = [];
  const deduplicated: DeduplicatedExerciseEntry[] = [];

  for (const candidate of sorted) {
    let matchedKept: ExerciseCalorieEntry | undefined;
    let matchedReason: ExerciseDeduplicationReason | null = null;

    for (const kept of accepted) {
      const reason = detectExerciseDuplicateReason(candidate, kept);
      if (reason) {
        matchedKept = kept;
        matchedReason = reason;
        break;
      }
    }

    if (matchedKept && matchedReason) {
      deduplicated.push({
        ...candidate,
        keptEntryId: matchedKept.id,
        reason: matchedReason,
      });
    } else {
      accepted.push(candidate);
    }
  }

  const totalExerciseCalories = round2(
    accepted.reduce((sum, entry) => sum + entry.calories, 0),
  );

  return {
    accepted,
    deduplicated,
    totalExerciseCalories,
  };
}

/**
 * Apply the user's exercise calorie setting (`OFF`, `ADD_TO_GOAL`, `PERCENTAGE`) (§89).
 */
export function applyExerciseCalorieSetting(
  baseCalories: number,
  exerciseCalories: number,
  mode: ExerciseCalorieMode,
  percent?: number,
): ExerciseCalorieAdjustmentResult {
  if (
    !isFinitePositive(baseCalories) ||
    !isFiniteNonNegative(exerciseCalories)
  ) {
    throw new DomainError('INVALID_GOAL');
  }

  if (mode === 'OFF') {
    return {
      baseCalories: round2(baseCalories),
      exerciseCaloriesAdded: 0,
      effectiveCalories: round2(baseCalories),
      mode,
      appliedPercent: 0,
    };
  }

  if (mode === 'ADD_TO_GOAL') {
    const added = round2(exerciseCalories);
    return {
      baseCalories: round2(baseCalories),
      exerciseCaloriesAdded: added,
      effectiveCalories: round2(baseCalories + added),
      mode,
      appliedPercent: 100,
    };
  }

  const appliedPercent = percent ?? DEFAULT_EXERCISE_CALORIE_PERCENT;
  if (
    typeof appliedPercent !== 'number' ||
    !Number.isFinite(appliedPercent) ||
    appliedPercent < 0 ||
    appliedPercent > 100
  ) {
    throw new DomainError('INVALID_GOAL');
  }

  const added = round2(exerciseCalories * (appliedPercent / 100));
  return {
    baseCalories: round2(baseCalories),
    exerciseCaloriesAdded: added,
    effectiveCalories: round2(baseCalories + added),
    mode,
    appliedPercent,
  };
}

/**
 * Resolve `DayOfWeek` (`MON`..`SUN`) from a `YYYY-MM-DD` calendar date in local time
 * without UTC shifting. Rejects malformed or nonexistent dates (e.g. `2026-02-30`).
 */
export function getDayOfWeekFromDate(diaryDate: string): DayOfWeek {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(diaryDate);
  if (!match) {
    throw new DomainError('INVALID_GOAL');
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const localDate = new Date(year, month - 1, day);
  if (
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day
  ) {
    throw new DomainError('INVALID_GOAL');
  }
  return DAY_OF_WEEK_BY_JS_DAY[localDate.getDay()]!;
}

function hasTrainingRestDeltas(goal: NutritionGoal): boolean {
  return (
    goal.trainingDayCaloriesDelta !== undefined ||
    goal.trainingDayCarbsDeltaG !== undefined ||
    goal.trainingDayProteinDeltaG !== undefined ||
    goal.restDayCaloriesDelta !== undefined ||
    goal.restDayCarbsDeltaG !== undefined
  );
}

/**
 * Resolve effective nutrition targets for a calendar date (§85–§87, §89–§90).
 * Precedence: manual override (`CUSTOM` > `TRAINING`/`REST`) > automatic workout/program
 * detection (`WORKOUT_HISTORY` > `PROGRAM` > `REST`) > `dayOfWeekTargets[dow]` > base `goal`.
 */
export function resolveDailyGoal({
  goal,
  diaryDate,
  override,
  hasWorkoutOnDate,
  hasPlannedProgramWorkout,
  exerciseEntries = [],
  activitySourcePriority = ACTIVITY_SOURCE_PRIORITY,
}: ResolveDailyGoalParams): ComputedDailyGoal {
  const dow = getDayOfWeekFromDate(diaryDate);
  const dowTarget = goal.dayOfWeekTargets?.[dow];

  let baseCalories: number;
  let proteinG: number;
  let carbsG: number;
  let fatG: number;

  if (dowTarget) {
    baseCalories = dowTarget.calories;
    proteinG = dowTarget.proteinG;
    carbsG = dowTarget.carbsG;
    fatG = dowTarget.fatG;
  } else {
    baseCalories = goal.targetCalories;
    if (
      goal.mode === 'PERCENTAGE' &&
      goal.proteinPct !== undefined &&
      goal.carbsPct !== undefined &&
      goal.fatPct !== undefined
    ) {
      const computed = macrosFromPercentages(goal.targetCalories, {
        proteinPct: goal.proteinPct,
        carbsPct: goal.carbsPct,
        fatPct: goal.fatPct,
      });
      proteinG = computed.proteinG;
      carbsG = computed.carbsG;
      fatG = computed.fatG;
    } else {
      proteinG = goal.proteinG;
      carbsG = goal.carbsG;
      fatG = goal.fatG;
    }
  }

  const activeOverride =
    override &&
    !override.deletedAt &&
    override.diaryDate === diaryDate &&
    dailyOverrideTypes.includes(override.dayType)
      ? override
      : null;

  let dayType: ComputedDailyGoal['dayType'];
  let dayTypeSource: ComputedDailyGoal['dayTypeSource'];

  if (activeOverride && activeOverride.dayType === 'CUSTOM') {
    dayType = 'CUSTOM';
    dayTypeSource = 'OVERRIDE';
    baseCalories = activeOverride.customCalories ?? baseCalories;
    proteinG = activeOverride.customProteinG ?? proteinG;
    carbsG = activeOverride.customCarbsG ?? carbsG;
    fatG = activeOverride.customFatG ?? fatG;
  } else if (
    activeOverride &&
    (activeOverride.dayType === 'TRAINING' || activeOverride.dayType === 'REST')
  ) {
    dayType = activeOverride.dayType;
    dayTypeSource = 'OVERRIDE';
  } else if (hasWorkoutOnDate === true) {
    dayType = 'TRAINING';
    dayTypeSource = 'WORKOUT_HISTORY';
  } else if (hasPlannedProgramWorkout === true) {
    dayType = 'TRAINING';
    dayTypeSource = 'PROGRAM';
  } else if (
    hasWorkoutOnDate === false ||
    hasPlannedProgramWorkout === false ||
    hasTrainingRestDeltas(goal) ||
    activeOverride?.dayType === 'AUTO'
  ) {
    dayType = 'REST';
    dayTypeSource = 'DEFAULT';
  } else {
    dayType = 'STANDARD';
    dayTypeSource = 'DEFAULT';
  }

  if (dayType === 'TRAINING') {
    baseCalories = Math.max(
      1,
      baseCalories + (goal.trainingDayCaloriesDelta ?? 0),
    );
    carbsG = Math.max(0, carbsG + (goal.trainingDayCarbsDeltaG ?? 0));
    proteinG = Math.max(0, proteinG + (goal.trainingDayProteinDeltaG ?? 0));
  } else if (dayType === 'REST') {
    baseCalories = Math.max(1, baseCalories + (goal.restDayCaloriesDelta ?? 0));
    carbsG = Math.max(0, carbsG + (goal.restDayCarbsDeltaG ?? 0));
  }

  const entriesForDate = exerciseEntries.filter(
    (entry) => entry.diaryDate === diaryDate,
  );
  const dedup = deduplicateExerciseCalories(
    entriesForDate,
    activitySourcePriority,
  );
  const exerciseAdjusted = applyExerciseCalorieSetting(
    baseCalories,
    dedup.totalExerciseCalories,
    goal.exerciseCalorieMode,
    goal.exerciseCaloriePercent,
  );

  const mealGoals: Record<string, MealGoalTarget> = {};
  if (goal.mealGoals) {
    for (const [slotKey, target] of Object.entries(goal.mealGoals)) {
      mealGoals[slotKey] = { ...target };
    }
  }

  return {
    diaryDate,
    dayType,
    dayTypeSource,
    baseCalories: exerciseAdjusted.baseCalories,
    exerciseCaloriesAdded: exerciseAdjusted.exerciseCaloriesAdded,
    effectiveCalories: exerciseAdjusted.effectiveCalories,
    proteinG: round2(proteinG),
    carbsG: round2(carbsG),
    fatG: round2(fatG),
    ...(goal.fiberG !== undefined ? { fiberG: goal.fiberG } : {}),
    ...(goal.sodiumMg !== undefined ? { sodiumMg: goal.sodiumMg } : {}),
    ...(goal.sugarG !== undefined ? { sugarG: goal.sugarG } : {}),
    ...(goal.saturatedFatG !== undefined
      ? { saturatedFatG: goal.saturatedFatG }
      : {}),
    carbDisplayMode: goal.carbDisplayMode,
    netCarbsRegion: goal.netCarbsRegion,
    mealGoals,
  };
}

function readNutrientGrams(
  source: Nutrients | NutrientValues,
  canonicalKey: 'carbohydrates' | 'fiber' | 'sugar_alcohols',
  structuredKey: 'carbsG' | 'fiberG' | 'sugarAlcoholsG',
): number | undefined {
  const record = source as Record<string, unknown>;
  const canonicalEntry = record[canonicalKey];
  if (
    canonicalEntry &&
    typeof canonicalEntry === 'object' &&
    'value' in canonicalEntry &&
    'unit' in canonicalEntry
  ) {
    const amount = canonicalEntry as { value: number; unit: NutrientUnit };
    if (!Number.isFinite(amount.value) || amount.value < 0) return undefined;
    const factor = MASS_TO_GRAMS[amount.unit];
    return factor !== undefined ? amount.value * factor : undefined;
  }

  const structuredValue = record[structuredKey];
  if (
    typeof structuredValue === 'number' &&
    Number.isFinite(structuredValue) &&
    structuredValue >= 0
  ) {
    return structuredValue;
  }
  return undefined;
}

/**
 * Compute displayed carbohydrates with documented regional Net Carbs rules (§91):
 * - `TOTAL_CARBS`: returns raw carbohydrates (`undefined` when unknown).
 * - `NET_CARBS` + `US`: `max(0, carbs - (fiber ?? 0) - (sugarAlcohols ?? 0))`.
 * - `NET_CARBS` + `EU`: EU labels already report available carbs net of fiber,
 *   so only `sugarAlcohols` is subtracted (`max(0, carbs - (sugarAlcohols ?? 0))`),
 *   never double-subtracting fiber.
 */
export function computeDisplayedCarbs(
  nutrients: Nutrients | NutrientValues,
  mode: CarbDisplayMode,
  region: NetCarbsRegion,
): DisplayedCarbsResult {
  const carbs = readNutrientGrams(nutrients, 'carbohydrates', 'carbsG');
  const fiber = readNutrientGrams(nutrients, 'fiber', 'fiberG');
  const sugarAlcohols = readNutrientGrams(
    nutrients,
    'sugar_alcohols',
    'sugarAlcoholsG',
  );

  if (mode === 'TOTAL_CARBS') {
    return {
      value: carbs !== undefined ? round2(carbs) : undefined,
      totalCarbsG: carbs !== undefined ? round2(carbs) : undefined,
      mode,
      region,
      fiberSubtractedG: 0,
      sugarAlcoholsSubtractedG: 0,
      missingComponents: carbs === undefined ? ['carbohydrates'] : [],
      formulaDescription: 'total_carbs',
    };
  }

  const missingComponents: NetCarbsMissingComponent[] = [];
  if (carbs === undefined) {
    missingComponents.push('carbohydrates');
  }
  if (region === 'US' && fiber === undefined) {
    missingComponents.push('fiber');
  }
  if (sugarAlcohols === undefined) {
    missingComponents.push('sugar_alcohols');
  }

  if (carbs === undefined) {
    return {
      value: undefined,
      totalCarbsG: undefined,
      mode,
      region,
      fiberSubtractedG: 0,
      sugarAlcoholsSubtractedG: 0,
      missingComponents,
      formulaDescription:
        region === 'US'
          ? 'us_total_minus_fiber_minus_sugar_alcohols'
          : 'eu_available_carbs_minus_sugar_alcohols',
    };
  }

  const fiberSubtractedG = region === 'US' ? round2(fiber ?? 0) : 0;
  const sugarAlcoholsSubtractedG = round2(sugarAlcohols ?? 0);
  const netValue = round2(
    Math.max(0, carbs - fiberSubtractedG - sugarAlcoholsSubtractedG),
  );

  return {
    value: netValue,
    totalCarbsG: round2(carbs),
    mode,
    region,
    fiberSubtractedG,
    sugarAlcoholsSubtractedG,
    missingComponents,
    formulaDescription:
      region === 'US'
        ? 'us_total_minus_fiber_minus_sugar_alcohols'
        : 'eu_available_carbs_minus_sugar_alcohols',
  };
}
