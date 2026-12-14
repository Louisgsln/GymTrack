import {
  aggregateEntryTotals,
  assertValidDiaryDate,
  shiftDiaryDate,
} from '../nutrition/diaryOperations';
import type { DiaryEntry } from '../../types/entities';
import type { FitnessGoal } from '../../types/authSync';
import type { WeightEntry } from '../../types/healthProgress';
import type {
  BiologicalSex,
  EnergyGoalType,
} from '../../types/nutritionAdvanced';

export const KCAL_PER_KG_BODYWEIGHT = 7700;
export const ADHERENCE_TOLERANCE_RATIO = 0.1;
export const TDEE_ESTIMATION_WINDOW_DAYS = 30;
export const MIN_LOGGED_DAYS_FOR_TDEE = 14;
export const MIN_WEIGH_INS_FOR_TDEE = 4;
export const MIN_WEIGHT_SPAN_DAYS = 7;
export const MAX_WEEKLY_ADJUSTMENT_KCAL = 250;
export const MIN_SAFE_CALORIES_FEMALE = 1200;
export const MIN_SAFE_CALORIES_MALE = 1500;
export const MIN_OBSERVED_TDEE_KCAL = 1000;
export const MAX_OBSERVED_TDEE_KCAL = 6500;
export const ADJUSTMENT_DEADBAND_KCAL = 25;

export interface DailyCalorieSample {
  diaryDate: string;
  calories: number;
}

export interface CalorieAdherenceWindow {
  windowDays: 7 | 30;
  startDate: string;
  endDate: string;
  loggedDays: number;
  averageCalories: number | null;
  targetCalories: number | null;
  daysWithinTarget: number | null;
  adherencePercent: number | null;
  averageDeltaKcal: number | null;
}

export type TdeeInsufficientReason =
  'NEEDS_MORE_FOOD_DAYS' | 'NEEDS_MORE_WEIGH_INS' | 'NEEDS_LONGER_WEIGHT_SPAN';

export type TdeeAdjustmentDirection =
  'INCREASE' | 'DECREASE' | 'KEEP' | 'SET_INITIAL';

export interface TdeeAdjustmentSuggestion {
  goalType: EnergyGoalType;
  currentTargetCalories: number | null;
  suggestedTargetCalories: number;
  adjustmentKcal: number | null;
  direction: TdeeAdjustmentDirection;
  cappedByMaxStep: boolean;
  clampedToSafetyFloor: boolean;
  safetyFloorKcal: number;
}

export interface TdeeAdherenceReport {
  referenceDate: string;
  status: 'READY' | 'INSUFFICIENT_DATA';
  insufficientReasons: TdeeInsufficientReason[];
  targetCalories: number | null;
  goalType: EnergyGoalType;
  safetyFloorKcal: number;
  adherence7d: CalorieAdherenceWindow;
  adherence30d: CalorieAdherenceWindow;
  weighInDays30d: number;
  weightSpanDays30d: number;
  weeklyWeightDeltaKg: number | null;
  latestTrendWeightKg: number | null;
  estimatedTdeeKcal: number | null;
  wasTdeeClamped: boolean;
  suggestion: TdeeAdjustmentSuggestion | null;
  disclaimerKey: 'progress.tdee.disclaimer';
  isMedicalAdvice: false;
}

export interface ComputeTdeeAdherenceInput {
  referenceDate: string;
  diaryEntries?: readonly DiaryEntry[];
  dailyCalories?: readonly DailyCalorieSample[];
  weightEntries: readonly WeightEntry[];
  targetCalories?: number | null;
  goalType?: EnergyGoalType;
  weeklyRateKg?: number;
  biologicalSex?: BiologicalSex;
  fitnessGoal?: FitnessGoal;
}

function round1(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function round2(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function toCivilDayNumber(date: string): number {
  assertValidDiaryDate(date);
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/** Resolve biological sex safety floor (1500 kcal male, 1200 kcal female/unspecified). */
export function resolveSafetyFloorCalories(sex?: BiologicalSex): number {
  return sex === 'MALE' ? MIN_SAFE_CALORIES_MALE : MIN_SAFE_CALORIES_FEMALE;
}

/** Resolve energy goal direction from explicit nutrition energy profile or user fitness goal. */
export function resolveEnergyGoalType(
  goalType?: EnergyGoalType,
  fitnessGoal?: FitnessGoal,
): EnergyGoalType {
  if (goalType) return goalType;
  if (fitnessGoal === 'FAT_LOSS') return 'CUT';
  if (fitnessGoal === 'MUSCLE_GAIN') return 'BULK';
  return 'MAINTAIN';
}

/** Aggregate active food diary entries into per-day positive calorie totals. */
export function summarizeDailyCaloriesFromDiary(
  entries: readonly DiaryEntry[],
  referenceDate?: string,
): DailyCalorieSample[] {
  if (referenceDate !== undefined) {
    assertValidDiaryDate(referenceDate);
  }
  const byDate = new Map<string, DiaryEntry[]>();
  for (const entry of entries) {
    if (entry.deletedAt) continue;
    if (referenceDate !== undefined && entry.diaryDate > referenceDate) {
      continue;
    }
    const list = byDate.get(entry.diaryDate);
    if (list) {
      list.push(entry);
    } else {
      byDate.set(entry.diaryDate, [entry]);
    }
  }

  const samples: DailyCalorieSample[] = [];
  for (const [diaryDate, dayEntries] of byDate.entries()) {
    const calories = aggregateEntryTotals(dayEntries).calories;
    if (Number.isFinite(calories) && calories > 0) {
      samples.push({ diaryDate, calories });
    }
  }
  return samples.sort((a, b) => a.diaryDate.localeCompare(b.diaryDate));
}

function buildDailyCalorieMap(
  input: Pick<
    ComputeTdeeAdherenceInput,
    'referenceDate' | 'diaryEntries' | 'dailyCalories'
  >,
): Map<string, number> {
  const map = new Map<string, number>();
  if (input.dailyCalories !== undefined) {
    for (const sample of input.dailyCalories) {
      assertValidDiaryDate(sample.diaryDate);
      if (sample.diaryDate > input.referenceDate) continue;
      if (!Number.isFinite(sample.calories) || sample.calories <= 0) continue;
      map.set(
        sample.diaryDate,
        (map.get(sample.diaryDate) ?? 0) + sample.calories,
      );
    }
    return map;
  }

  if (input.diaryEntries !== undefined) {
    for (const sample of summarizeDailyCaloriesFromDiary(
      input.diaryEntries,
      input.referenceDate,
    )) {
      map.set(sample.diaryDate, sample.calories);
    }
  }
  return map;
}

/**
 * Compute real caloric adherence over a 7-day or 30-day window ending on `referenceDate`:
 * - Only logged days (> 0 kcal) are included (unlogged days are never fabricated as 0).
 * - A logged day counts as adherent when within ±10% of `targetCalories`.
 */
export function computeCalorieAdherenceWindow(
  dailyCaloriesMap: ReadonlyMap<string, number>,
  options: {
    referenceDate: string;
    windowDays: 7 | 30;
    targetCalories: number | null;
  },
): CalorieAdherenceWindow {
  const { referenceDate, windowDays, targetCalories } = options;
  const startDate = shiftDiaryDate(referenceDate, -(windowDays - 1));
  const validTarget =
    targetCalories !== null &&
    Number.isFinite(targetCalories) &&
    targetCalories > 0
      ? targetCalories
      : null;

  const dayTotals: number[] = [];
  for (const [diaryDate, calories] of dailyCaloriesMap.entries()) {
    if (diaryDate >= startDate && diaryDate <= referenceDate && calories > 0) {
      dayTotals.push(calories);
    }
  }

  const loggedDays = dayTotals.length;
  if (loggedDays === 0) {
    return {
      windowDays,
      startDate,
      endDate: referenceDate,
      loggedDays: 0,
      averageCalories: null,
      targetCalories: validTarget,
      daysWithinTarget: null,
      adherencePercent: null,
      averageDeltaKcal: null,
    };
  }

  const sum = dayTotals.reduce((acc, value) => acc + value, 0);
  const averageCalories = Math.round(sum / loggedDays);

  if (validTarget === null) {
    return {
      windowDays,
      startDate,
      endDate: referenceDate,
      loggedDays,
      averageCalories,
      targetCalories: null,
      daysWithinTarget: null,
      adherencePercent: null,
      averageDeltaKcal: null,
    };
  }

  const maxDeviation = validTarget * ADHERENCE_TOLERANCE_RATIO + 1e-9;
  const daysWithinTarget = dayTotals.filter(
    (kcal) => Math.abs(kcal - validTarget) <= maxDeviation,
  ).length;
  const adherencePercent = round1((daysWithinTarget / loggedDays) * 100);
  const averageDeltaKcal = Math.round(averageCalories - validTarget);

  return {
    windowDays,
    startDate,
    endDate: referenceDate,
    loggedDays,
    averageCalories,
    targetCalories: validTarget,
    daysWithinTarget,
    adherencePercent,
    averageDeltaKcal,
  };
}

interface TrendWeightPoint {
  diaryDate: string;
  dayNum: number;
  effectiveDay: number;
  movingAverage7dKg: number;
}

function computeWeightTrendSlope30d(
  weightEntries: readonly WeightEntry[],
  referenceDate: string,
): {
  weighInDays30d: number;
  weightSpanDays30d: number;
  weeklyWeightDeltaKg: number | null;
  latestTrendWeightKg: number | null;
} {
  // Collapse multiple weigh-ins on the same civil day to their daily mean.
  const perDay = new Map<string, { sum: number; count: number }>();
  for (const entry of weightEntries) {
    if (entry.deletedAt) continue;
    if (entry.diaryDate > referenceDate) continue;
    if (!Number.isFinite(entry.weightKg) || entry.weightKg <= 0) continue;
    const bucket = perDay.get(entry.diaryDate);
    if (bucket) {
      bucket.sum += entry.weightKg;
      bucket.count += 1;
    } else {
      perDay.set(entry.diaryDate, { sum: entry.weightKg, count: 1 });
    }
  }

  const daily = [...perDay.entries()]
    .map(([diaryDate, bucket]) => ({
      diaryDate,
      dayNum: toCivilDayNumber(diaryDate),
      weightKg: bucket.sum / bucket.count,
    }))
    .sort((a, b) => a.dayNum - b.dayNum);

  if (daily.length === 0) {
    return {
      weighInDays30d: 0,
      weightSpanDays30d: 0,
      weeklyWeightDeltaKg: null,
      latestTrendWeightKg: null,
    };
  }

  // Compute trailing 7-day moving average and its effective center-of-mass day across full history
  // so boundary points retain trailing context without introducing phase-lag bias into the slope.
  const allTrendPoints: TrendWeightPoint[] = [];
  for (let i = 0; i < daily.length; i += 1) {
    const current = daily[i]!;
    const minDay = current.dayNum - 6;
    let weightSum = 0;
    let daySum = 0;
    let count = 0;
    for (let j = i; j >= 0; j -= 1) {
      const candidate = daily[j]!;
      if (candidate.dayNum < minDay) break;
      weightSum += candidate.weightKg;
      daySum += candidate.dayNum;
      count += 1;
    }
    allTrendPoints.push({
      diaryDate: current.diaryDate,
      dayNum: current.dayNum,
      effectiveDay: daySum / count,
      movingAverage7dKg: weightSum / count,
    });
  }

  const start30dDayNum = toCivilDayNumber(
    shiftDiaryDate(referenceDate, -(TDEE_ESTIMATION_WINDOW_DAYS - 1)),
  );
  const windowPoints = allTrendPoints.filter((p) => p.dayNum >= start30dDayNum);
  const weighInDays30d = windowPoints.length;

  if (weighInDays30d === 0) {
    return {
      weighInDays30d: 0,
      weightSpanDays30d: 0,
      weeklyWeightDeltaKg: null,
      latestTrendWeightKg: null,
    };
  }

  const first = windowPoints[0]!;
  const last = windowPoints[weighInDays30d - 1]!;
  const weightSpanDays30d = last.dayNum - first.dayNum;
  const latestTrendWeightKg = round2(last.movingAverage7dKg);

  if (
    weighInDays30d < MIN_WEIGH_INS_FOR_TDEE ||
    weightSpanDays30d < MIN_WEIGHT_SPAN_DAYS
  ) {
    return {
      weighInDays30d,
      weightSpanDays30d,
      weeklyWeightDeltaKg: null,
      latestTrendWeightKg,
    };
  }

  // Ordinary least squares regression on (effectiveDay, movingAverage7dKg).
  let sumX = 0;
  let sumY = 0;
  for (const point of windowPoints) {
    sumX += point.effectiveDay;
    sumY += point.movingAverage7dKg;
  }
  const meanX = sumX / weighInDays30d;
  const meanY = sumY / weighInDays30d;

  let covXY = 0;
  let varX = 0;
  for (const point of windowPoints) {
    const dx = point.effectiveDay - meanX;
    covXY += dx * (point.movingAverage7dKg - meanY);
    varX += dx * dx;
  }

  const dailySlopeKg = varX > 0 ? covXY / varX : 0;
  const weeklyWeightDeltaKg = round2(dailySlopeKg * 7);

  return {
    weighInDays30d,
    weightSpanDays30d,
    weeklyWeightDeltaKg,
    latestTrendWeightKg,
  };
}

function goalDailyOffsetKcal(
  goalType: EnergyGoalType,
  weeklyRateKg?: number,
): number {
  if (goalType === 'CUT') {
    const rate = clamp(Math.abs(weeklyRateKg ?? 0.5), 0.1, 1.0);
    return -(rate * KCAL_PER_KG_BODYWEIGHT) / 7;
  }
  if (goalType === 'BULK') {
    const rate = clamp(Math.abs(weeklyRateKg ?? 0.25), 0.1, 0.75);
    return (rate * KCAL_PER_KG_BODYWEIGHT) / 7;
  }
  return 0;
}

/**
 * Compute 7d/30d real caloric adherence and MacroFactor-style observed TDEE + goal adjustment.
 *
 * Guardrails:
 * - Requires at least 14 logged nutrition days + 4 weigh-ins spanning >= 7 days over 30 days.
 * - Observed TDEE = avgCalories - (weeklyWeightDeltaKg * 7700 / 7), clamped to sane bounds.
 * - Suggested step is capped at ±250 kcal/week relative to current target.
 * - Suggested calories never fall below biological safety floors (1200 / 1500 kcal).
 * - Strictly informational & non-medical (`isMedicalAdvice: false`).
 */
export function computeTdeeAdherenceReport(
  input: ComputeTdeeAdherenceInput,
): TdeeAdherenceReport {
  assertValidDiaryDate(input.referenceDate);

  const validTarget =
    input.targetCalories !== undefined &&
    input.targetCalories !== null &&
    Number.isFinite(input.targetCalories) &&
    input.targetCalories > 0
      ? Math.round(input.targetCalories)
      : null;

  const goalType = resolveEnergyGoalType(input.goalType, input.fitnessGoal);
  const safetyFloorKcal = resolveSafetyFloorCalories(input.biologicalSex);
  const dailyCaloriesMap = buildDailyCalorieMap(input);

  const adherence7d = computeCalorieAdherenceWindow(dailyCaloriesMap, {
    referenceDate: input.referenceDate,
    windowDays: 7,
    targetCalories: validTarget,
  });
  const adherence30d = computeCalorieAdherenceWindow(dailyCaloriesMap, {
    referenceDate: input.referenceDate,
    windowDays: 30,
    targetCalories: validTarget,
  });

  const weightStats = computeWeightTrendSlope30d(
    input.weightEntries,
    input.referenceDate,
  );

  const insufficientReasons: TdeeInsufficientReason[] = [];
  if (adherence30d.loggedDays < MIN_LOGGED_DAYS_FOR_TDEE) {
    insufficientReasons.push('NEEDS_MORE_FOOD_DAYS');
  }
  if (weightStats.weighInDays30d < MIN_WEIGH_INS_FOR_TDEE) {
    insufficientReasons.push('NEEDS_MORE_WEIGH_INS');
  } else if (weightStats.weightSpanDays30d < MIN_WEIGHT_SPAN_DAYS) {
    insufficientReasons.push('NEEDS_LONGER_WEIGHT_SPAN');
  }

  if (
    insufficientReasons.length > 0 ||
    adherence30d.averageCalories === null ||
    weightStats.weeklyWeightDeltaKg === null
  ) {
    return {
      referenceDate: input.referenceDate,
      status: 'INSUFFICIENT_DATA',
      insufficientReasons,
      targetCalories: validTarget,
      goalType,
      safetyFloorKcal,
      adherence7d,
      adherence30d,
      weighInDays30d: weightStats.weighInDays30d,
      weightSpanDays30d: weightStats.weightSpanDays30d,
      weeklyWeightDeltaKg: weightStats.weeklyWeightDeltaKg,
      latestTrendWeightKg: weightStats.latestTrendWeightKg,
      estimatedTdeeKcal: null,
      wasTdeeClamped: false,
      suggestion: null,
      disclaimerKey: 'progress.tdee.disclaimer',
      isMedicalAdvice: false,
    };
  }

  const rawObservedTdee =
    adherence30d.averageCalories -
    (weightStats.weeklyWeightDeltaKg * KCAL_PER_KG_BODYWEIGHT) / 7;
  const roundedRawTdee = Math.round(rawObservedTdee);
  const estimatedTdeeKcal = clamp(
    roundedRawTdee,
    MIN_OBSERVED_TDEE_KCAL,
    MAX_OBSERVED_TDEE_KCAL,
  );
  const wasTdeeClamped = roundedRawTdee !== estimatedTdeeKcal;

  const dailyOffset = goalDailyOffsetKcal(goalType, input.weeklyRateKg);
  const idealTargetKcal = Math.round(estimatedTdeeKcal + dailyOffset);

  let suggestion: TdeeAdjustmentSuggestion;
  if (validTarget !== null) {
    const rawDelta = idealTargetKcal - validTarget;
    const cappedByMaxStep = Math.abs(rawDelta) > MAX_WEEKLY_ADJUSTMENT_KCAL;
    const stepDelta = clamp(
      rawDelta,
      -MAX_WEEKLY_ADJUSTMENT_KCAL,
      MAX_WEEKLY_ADJUSTMENT_KCAL,
    );
    const candidateTarget = Math.round(validTarget + stepDelta);
    const clampedToSafetyFloor = candidateTarget < safetyFloorKcal;
    const flooredTarget = Math.max(safetyFloorKcal, candidateTarget);
    const finalDelta = flooredTarget - validTarget;

    if (
      !clampedToSafetyFloor &&
      Math.abs(finalDelta) < ADJUSTMENT_DEADBAND_KCAL
    ) {
      suggestion = {
        goalType,
        currentTargetCalories: validTarget,
        suggestedTargetCalories: validTarget,
        adjustmentKcal: 0,
        direction: 'KEEP',
        cappedByMaxStep: false,
        clampedToSafetyFloor: false,
        safetyFloorKcal,
      };
    } else if (finalDelta === 0) {
      suggestion = {
        goalType,
        currentTargetCalories: validTarget,
        suggestedTargetCalories: flooredTarget,
        adjustmentKcal: 0,
        direction: 'KEEP',
        cappedByMaxStep,
        clampedToSafetyFloor,
        safetyFloorKcal,
      };
    } else {
      suggestion = {
        goalType,
        currentTargetCalories: validTarget,
        suggestedTargetCalories: flooredTarget,
        adjustmentKcal: finalDelta,
        direction: finalDelta > 0 ? 'INCREASE' : 'DECREASE',
        cappedByMaxStep,
        clampedToSafetyFloor,
        safetyFloorKcal,
      };
    }
  } else {
    const clampedToSafetyFloor = idealTargetKcal < safetyFloorKcal;
    const suggestedTargetCalories = Math.max(safetyFloorKcal, idealTargetKcal);
    suggestion = {
      goalType,
      currentTargetCalories: null,
      suggestedTargetCalories,
      adjustmentKcal: null,
      direction: 'SET_INITIAL',
      cappedByMaxStep: false,
      clampedToSafetyFloor,
      safetyFloorKcal,
    };
  }

  return {
    referenceDate: input.referenceDate,
    status: 'READY',
    insufficientReasons: [],
    targetCalories: validTarget,
    goalType,
    safetyFloorKcal,
    adherence7d,
    adherence30d,
    weighInDays30d: weightStats.weighInDays30d,
    weightSpanDays30d: weightStats.weightSpanDays30d,
    weeklyWeightDeltaKg: weightStats.weeklyWeightDeltaKg,
    latestTrendWeightKg: weightStats.latestTrendWeightKg,
    estimatedTdeeKcal,
    wasTdeeClamped,
    suggestion,
    disclaimerKey: 'progress.tdee.disclaimer',
    isMedicalAdvice: false,
  };
}
