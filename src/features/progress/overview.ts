import { localDay } from '../history/dates';
import { selectedStepEntries } from '../health/activity';
import {
  aggregateEntryTotals,
  assertValidDiaryDate,
  shiftDiaryDate,
} from '../nutrition/diaryOperations';
import { summarizeSets } from '../training/calculations';
import { EntityRepository } from '../../repositories/entities';
import type { DiaryEntry, Workout, WorkoutSet } from '../../types/entities';
import {
  waterPrefsSchema,
  type FoodGroupInsight,
  type ProgressOverviewSummary,
  type StreakMetric,
  type StreakSummary,
  type WeeklyDigestSummary,
} from '../../types/healthProgress';
import { DomainError } from '../../utils/errors';
import {
  computeMeasurementDeltas,
  computeWeightTrend,
  type MeasurementLatestDelta,
  type WeightTrendPeriod,
  type WeightTrendSummary,
} from './body';

export const DEFAULT_WATER_GOAL_ML = 2000;

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * Convert a validated `YYYY-MM-DD` civil calendar date into a monotonic integer day count.
 * Uses pure civil Gregorian math (`Date.UTC`) so streaks never suffer from UTC/DST drift.
 */
function toCivilDayNumber(date: string): number {
  assertValidDiaryDate(date);
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7));
  const day = Number(date.slice(8, 10));
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

export interface DateStreakResult {
  current: number;
  longest: number;
  lastActiveDate: string | null;
}

/**
 * Pure local `YYYY-MM-DD` streak calculation with zero UTC or DST drift (§111).
 * Dates after `referenceDate` are ignored. A streak remains active if the latest active date
 * is `referenceDate` or the immediately preceding civil day (`referenceDate - 1`).
 */
export function computeStreakFromDates(
  sortedUniqueDates: readonly string[],
  referenceDate: string,
): DateStreakResult {
  const refDayNumber = toCivilDayNumber(referenceDate);

  const uniqueValid = new Map<number, string>();
  for (const rawDate of sortedUniqueDates) {
    const dayNum = toCivilDayNumber(rawDate);
    if (dayNum <= refDayNumber) {
      uniqueValid.set(dayNum, rawDate);
    }
  }

  if (uniqueValid.size === 0) {
    return {
      current: 0,
      longest: 0,
      lastActiveDate: null,
    };
  }

  const orderedDays = [...uniqueValid.keys()].sort((a, b) => a - b);
  const lastDayNumber = orderedDays[orderedDays.length - 1]!;
  const lastActiveDate = uniqueValid.get(lastDayNumber)!;

  let longest = 1;
  let running = 1;
  for (let i = 1; i < orderedDays.length; i += 1) {
    if (orderedDays[i]! - orderedDays[i - 1]! === 1) {
      running += 1;
      if (running > longest) longest = running;
    } else {
      running = 1;
    }
  }

  let current = 0;
  if (refDayNumber - lastDayNumber <= 1) {
    current = 1;
    for (let i = orderedDays.length - 1; i > 0; i -= 1) {
      if (orderedDays[i]! - orderedDays[i - 1]! === 1) {
        current += 1;
      } else {
        break;
      }
    }
  }

  return {
    current,
    longest,
    lastActiveDate,
  };
}

function toStreakMetric(result: DateStreakResult): StreakMetric {
  return {
    currentDays: result.current,
    longestDays: result.longest,
    lastActiveDate: result.lastActiveDate,
  };
}

async function resolveWaterGoalMl(
  repo: EntityRepository,
  ownerId: string,
  overrideGoalMl?: number,
): Promise<number> {
  if (overrideGoalMl !== undefined) {
    if (!Number.isFinite(overrideGoalMl) || overrideGoalMl <= 0) {
      throw new DomainError('INVALID_WATER_AMOUNT');
    }
    return overrideGoalMl;
  }

  const row = await repo.db.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [`water-prefs:${ownerId}`],
  );
  if (row) {
    try {
      const parsed = waterPrefsSchema.safeParse(JSON.parse(row.value));
      if (parsed.success) {
        return parsed.data.dailyGoalMl;
      }
    } catch {
      // Ignore corrupt local setting and fall back to default.
    }
  }
  return DEFAULT_WATER_GOAL_ML;
}

/**
 * Compute multi-dimension user consistency streaks across nutrition logging, training,
 * hydration goal adherence, and daily completion (§111).
 */
export async function computeUserStreaks(
  repo: EntityRepository,
  ownerId: string,
  referenceDate: string,
  waterGoalMl?: number,
): Promise<StreakSummary> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(referenceDate);

  const [diaryEntries, workouts, waterLogs, completions, effectiveWaterGoalMl] =
    await Promise.all([
      repo.list('food_diary_entries'),
      repo.list('workouts'),
      repo.list('water_logs'),
      repo.list('daily_completions'),
      resolveWaterGoalMl(repo, ownerId, waterGoalMl),
    ]);

  const loggingDates = [
    ...new Set(
      diaryEntries
        .filter((entry) => !entry.deletedAt)
        .map((entry) => entry.diaryDate),
    ),
  ].sort();

  const trainingDates = [
    ...new Set(
      workouts
        .filter((workout) => workout.status === 'FINISHED')
        .map((workout) => localDay(workout.startedAt)),
    ),
  ].sort();

  const waterByDate = new Map<string, number>();
  for (const log of waterLogs) {
    if (log.deletedAt) continue;
    waterByDate.set(
      log.diaryDate,
      (waterByDate.get(log.diaryDate) ?? 0) + log.amountMl,
    );
  }
  const waterGoalDates = [...waterByDate.entries()]
    .filter(([, totalMl]) => totalMl >= effectiveWaterGoalMl)
    .map(([date]) => date)
    .sort();

  const completionDates = [
    ...new Set(
      completions
        .filter((row) => !row.deletedAt && row.status === 'COMPLETED')
        .map((row) => row.diaryDate),
    ),
  ].sort();

  return {
    asOfDate: referenceDate,
    logging: toStreakMetric(
      computeStreakFromDates(loggingDates, referenceDate),
    ),
    training: toStreakMetric(
      computeStreakFromDates(trainingDates, referenceDate),
    ),
    water: toStreakMetric(
      computeStreakFromDates(waterGoalDates, referenceDate),
    ),
    completion: toStreakMetric(
      computeStreakFromDates(completionDates, referenceDate),
    ),
  };
}

function periodDaysToWeightPeriod(periodDays: number): WeightTrendPeriod {
  if (periodDays <= 7) return '7D';
  if (periodDays <= 30) return '30D';
  if (periodDays <= 90) return '90D';
  if (periodDays <= 365) return '1Y';
  return 'ALL';
}

function computeTrainingMetricsForRange(
  workouts: readonly Workout[],
  workoutExercises: readonly { id: string; workoutId: string }[],
  workoutSets: readonly WorkoutSet[],
  startDate: string,
  endDate: string,
): { workoutsCompleted: number; totalVolumeKg: number } {
  const finishedInRange = workouts.filter((workout) => {
    if (workout.status !== 'FINISHED') return false;
    const day = localDay(workout.startedAt);
    return day >= startDate && day <= endDate;
  });

  if (finishedInRange.length === 0) {
    return { workoutsCompleted: 0, totalVolumeKg: 0 };
  }

  const workoutIds = new Set(finishedInRange.map((w) => w.id));
  const exerciseIds = new Set(
    workoutExercises
      .filter((we) => workoutIds.has(we.workoutId))
      .map((we) => we.id),
  );
  const relevantSets = workoutSets.filter((set) =>
    exerciseIds.has(set.workoutExerciseId),
  );
  const summary = summarizeSets(relevantSets);

  return {
    workoutsCompleted: finishedInRange.length,
    totalVolumeKg: round1(summary.volumeKg),
  };
}

function groupDiaryByDate(
  entries: readonly DiaryEntry[],
  startDate: string,
  endDate: string,
): Map<string, DiaryEntry[]> {
  const grouped = new Map<string, DiaryEntry[]>();
  for (const entry of entries) {
    if (entry.deletedAt) continue;
    if (entry.diaryDate < startDate || entry.diaryDate > endDate) continue;
    const list = grouped.get(entry.diaryDate);
    if (list) {
      list.push(entry);
    } else {
      grouped.set(entry.diaryDate, [entry]);
    }
  }
  return grouped;
}

export interface ProgressOverviewReport extends ProgressOverviewSummary {
  periodDays: number;
  periodStartDate: string;
  weightTrend: WeightTrendSummary;
  measurements: MeasurementLatestDelta[];
  periodWorkoutsCompleted: number;
  periodTrainingVolumeKg: number;
  averageCaloriesPeriod?: number;
  averageProteinGPeriod?: number;
  calorieGoal?: number;
  proteinGoalG?: number;
  calorieAdherencePercent?: number;
  proteinAdherencePercent?: number;
  averageWaterMlPeriod?: number;
  averageStepsPeriod?: number;
  waterGoalMl: number;
  loggedNutritionDaysPeriod: number;
}

/**
 * Build a unified progress overview across weight trend, body measurements, training volume,
 * nutrition averages & goal adherence, hydration, steps, completions, and streaks (§107).
 */
export async function buildProgressOverview(
  repo: EntityRepository,
  ownerId: string,
  options: {
    referenceDate: string;
    periodDays?: number;
    waterGoalMl?: number;
  },
): Promise<ProgressOverviewReport> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(options.referenceDate);

  const periodDays = options.periodDays ?? 30;
  if (!Number.isInteger(periodDays) || periodDays <= 0 || periodDays > 3650) {
    throw new DomainError('INVALID_DATE_RANGE');
  }

  const refDate = options.referenceDate;
  const start7d = shiftDiaryDate(refDate, -6);
  const start30d = shiftDiaryDate(refDate, -29);
  const periodStartDate = shiftDiaryDate(refDate, -(periodDays - 1));

  const [
    weights,
    measurementTypes,
    measurementEntries,
    workouts,
    workoutExercises,
    workoutSets,
    diaryEntries,
    waterLogs,
    stepEntries,
    completions,
    nutritionGoals,
    effectiveWaterGoalMl,
    streaks,
  ] = await Promise.all([
    repo.list('weight_entries'),
    repo.list('measurement_types'),
    repo.list('measurement_entries'),
    repo.list('workouts'),
    repo.list('workout_exercises'),
    repo.list('workout_sets'),
    repo.list('food_diary_entries'),
    repo.list('water_logs'),
    repo.list('step_entries'),
    repo.list('daily_completions'),
    repo.list('nutrition_goals'),
    resolveWaterGoalMl(repo, ownerId, options.waterGoalMl),
    computeUserStreaks(repo, ownerId, refDate, options.waterGoalMl),
  ]);

  const weightTrendPeriod = computeWeightTrend(weights, {
    period: periodDaysToWeightPeriod(periodDays),
    referenceDate: refDate,
  });
  const weightTrendAll = computeWeightTrend(weights, {
    period: 'ALL',
    referenceDate: refDate,
  });
  const weightTrend7d = computeWeightTrend(weights, {
    period: '7D',
    referenceDate: refDate,
  });
  const weightTrend30d = computeWeightTrend(weights, {
    period: '30D',
    referenceDate: refDate,
  });

  const measurements = computeMeasurementDeltas(
    measurementTypes,
    measurementEntries,
    refDate,
  );

  // Training stats
  const training7d = computeTrainingMetricsForRange(
    workouts,
    workoutExercises,
    workoutSets,
    start7d,
    refDate,
  );
  const training30d = computeTrainingMetricsForRange(
    workouts,
    workoutExercises,
    workoutSets,
    start30d,
    refDate,
  );
  const trainingPeriod = computeTrainingMetricsForRange(
    workouts,
    workoutExercises,
    workoutSets,
    periodStartDate,
    refDate,
  );

  // Nutrition averages (averaged over logged days only, never fabricating 0 on unlogged days)
  const diary7d = groupDiaryByDate(diaryEntries, start7d, refDate);
  let calories7dSum = 0;
  for (const dayEntries of diary7d.values()) {
    calories7dSum += aggregateEntryTotals(dayEntries).calories;
  }
  const averageCalories7d =
    diary7d.size > 0 ? round1(calories7dSum / diary7d.size) : undefined;

  const diaryPeriod = groupDiaryByDate(diaryEntries, periodStartDate, refDate);
  let caloriesPeriodSum = 0;
  let proteinPeriodSum = 0;
  for (const dayEntries of diaryPeriod.values()) {
    const totals = aggregateEntryTotals(dayEntries);
    caloriesPeriodSum += totals.calories;
    proteinPeriodSum += totals.protein;
  }
  const averageCaloriesPeriod =
    diaryPeriod.size > 0
      ? round1(caloriesPeriodSum / diaryPeriod.size)
      : undefined;
  const averageProteinGPeriod =
    diaryPeriod.size > 0
      ? round1(proteinPeriodSum / diaryPeriod.size)
      : undefined;

  const activeGoal = nutritionGoals
    .filter((g) => !g.deletedAt && g.active)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

  const calorieGoal = activeGoal?.targetCalories;
  const proteinGoalG = activeGoal?.proteinG;
  const calorieAdherencePercent =
    averageCaloriesPeriod !== undefined && calorieGoal && calorieGoal > 0
      ? round1((averageCaloriesPeriod / calorieGoal) * 100)
      : undefined;
  const proteinAdherencePercent =
    averageProteinGPeriod !== undefined && proteinGoalG && proteinGoalG > 0
      ? round1((averageProteinGPeriod / proteinGoalG) * 100)
      : undefined;

  // Water averages (over days with water logged)
  const water7dByDate = new Map<string, number>();
  const waterPeriodByDate = new Map<string, number>();
  for (const log of waterLogs) {
    if (log.deletedAt) continue;
    if (log.diaryDate >= start7d && log.diaryDate <= refDate) {
      water7dByDate.set(
        log.diaryDate,
        (water7dByDate.get(log.diaryDate) ?? 0) + log.amountMl,
      );
    }
    if (log.diaryDate >= periodStartDate && log.diaryDate <= refDate) {
      waterPeriodByDate.set(
        log.diaryDate,
        (waterPeriodByDate.get(log.diaryDate) ?? 0) + log.amountMl,
      );
    }
  }
  const averageWaterMl7d =
    water7dByDate.size > 0
      ? round1(
          [...water7dByDate.values()].reduce((s, v) => s + v, 0) /
            water7dByDate.size,
        )
      : undefined;
  const averageWaterMlPeriod =
    waterPeriodByDate.size > 0
      ? round1(
          [...waterPeriodByDate.values()].reduce((s, v) => s + v, 0) /
            waterPeriodByDate.size,
        )
      : undefined;

  // Count each recorded day once, including a measured zero. Use the same
  // daily source selection as Activity before summing partial entries.
  const stepsByDate = new Map<string, number>();
  const earliest = periodDays >= 7 ? periodStartDate : start7d;
  for (const entry of selectedStepEntries(stepEntries)) {
    if (entry.diaryDate >= earliest && entry.diaryDate <= refDate) {
      stepsByDate.set(
        entry.diaryDate,
        (stepsByDate.get(entry.diaryDate) ?? 0) + entry.steps,
      );
    }
  }
  const averageStepsSince = (startDate: string) => {
    let total = 0;
    let days = 0;
    for (const [date, steps] of stepsByDate) {
      if (date < startDate) continue;
      total += steps;
      days++;
    }
    return days ? Math.round(total / days) : undefined;
  };
  const averageSteps7d = averageStepsSince(start7d);
  const averageStepsPeriod =
    periodDays === 7 ? averageSteps7d : averageStepsSince(periodStartDate);

  // Completed days in last 7d
  const completedDaysLast7d = new Set(
    completions
      .filter(
        (row) =>
          !row.deletedAt &&
          row.status === 'COMPLETED' &&
          row.diaryDate >= start7d &&
          row.diaryDate <= refDate,
      )
      .map((row) => row.diaryDate),
  ).size;

  return {
    asOfDate: refDate,
    ...(weightTrendAll.latestKg !== null
      ? { latestWeightKg: weightTrendAll.latestKg }
      : {}),
    ...(weightTrend7d.points.length >= 2 && weightTrend7d.deltaKg !== null
      ? { weightDelta7dKg: weightTrend7d.deltaKg }
      : {}),
    ...(weightTrend30d.points.length >= 2 && weightTrend30d.deltaKg !== null
      ? { weightDelta30dKg: weightTrend30d.deltaKg }
      : {}),
    ...(averageCalories7d !== undefined ? { averageCalories7d } : {}),
    ...(averageWaterMl7d !== undefined ? { averageWaterMl7d } : {}),
    ...(averageSteps7d !== undefined ? { averageSteps7d } : {}),
    workoutsLast7d: training7d.workoutsCompleted,
    workoutsLast30d: training30d.workoutsCompleted,
    completedDaysLast7d,
    streaks,
    periodDays,
    periodStartDate,
    weightTrend: weightTrendPeriod,
    measurements,
    periodWorkoutsCompleted: trainingPeriod.workoutsCompleted,
    periodTrainingVolumeKg: trainingPeriod.totalVolumeKg,
    ...(averageCaloriesPeriod !== undefined ? { averageCaloriesPeriod } : {}),
    ...(averageProteinGPeriod !== undefined ? { averageProteinGPeriod } : {}),
    ...(calorieGoal !== undefined ? { calorieGoal } : {}),
    ...(proteinGoalG !== undefined ? { proteinGoalG } : {}),
    ...(calorieAdherencePercent !== undefined
      ? { calorieAdherencePercent }
      : {}),
    ...(proteinAdherencePercent !== undefined
      ? { proteinAdherencePercent }
      : {}),
    ...(averageWaterMlPeriod !== undefined ? { averageWaterMlPeriod } : {}),
    ...(averageStepsPeriod !== undefined ? { averageStepsPeriod } : {}),
    waterGoalMl: effectiveWaterGoalMl,
    loggedNutritionDaysPeriod: diaryPeriod.size,
  };
}

export type WeeklyDigestHighlightKind =
  | 'WORKOUTS_COMPLETED'
  | 'DAYS_LOGGED'
  | 'DAYS_COMPLETED'
  | 'HYDRATION_AVERAGE'
  | 'WEIGHT_CHANGE';

export interface WeeklyDigestHighlight {
  kind: WeeklyDigestHighlightKind;
  value: number;
}

export interface WeeklyDigestReport extends WeeklyDigestSummary {
  averageWaterMl?: number;
  highlights: WeeklyDigestHighlight[];
}

/**
 * Compute a 7-day weekly digest ending on `weekEndDate` (inclusive, §108).
 * Summarizes average calories/macros across logged days, completed workouts & volume,
 * hydration, steps, activity calories, weight start/end/change, completed days, and factual highlights.
 */
export async function buildWeeklyDigest(
  repo: EntityRepository,
  ownerId: string,
  weekEndDate: string,
): Promise<WeeklyDigestReport> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(weekEndDate);

  const startDate = shiftDiaryDate(weekEndDate, -6);
  const endDate = weekEndDate;

  const [
    diaryEntries,
    completions,
    waterLogs,
    stepEntries,
    activityEntries,
    workouts,
    workoutExercises,
    workoutSets,
    weights,
  ] = await Promise.all([
    repo.list('food_diary_entries'),
    repo.list('daily_completions'),
    repo.list('water_logs'),
    repo.list('step_entries'),
    repo.list('activity_entries'),
    repo.list('workouts'),
    repo.list('workout_exercises'),
    repo.list('workout_sets'),
    repo.list('weight_entries'),
  ]);

  const diaryByDate = groupDiaryByDate(diaryEntries, startDate, endDate);
  const daysLogged = diaryByDate.size;

  let calSum = 0;
  let proSum = 0;
  let carbSum = 0;
  let fatSum = 0;
  for (const entries of diaryByDate.values()) {
    const totals = aggregateEntryTotals(entries);
    calSum += totals.calories;
    proSum += totals.protein;
    carbSum += totals.carbs;
    fatSum += totals.fat;
  }

  const daysCompleted = new Set(
    completions
      .filter(
        (row) =>
          !row.deletedAt &&
          row.status === 'COMPLETED' &&
          row.diaryDate >= startDate &&
          row.diaryDate <= endDate,
      )
      .map((row) => row.diaryDate),
  ).size;

  const waterByDate = new Map<string, number>();
  let totalWaterMl = 0;
  for (const log of waterLogs) {
    if (log.deletedAt) continue;
    if (log.diaryDate < startDate || log.diaryDate > endDate) continue;
    totalWaterMl += log.amountMl;
    waterByDate.set(
      log.diaryDate,
      (waterByDate.get(log.diaryDate) ?? 0) + log.amountMl,
    );
  }
  const averageWaterMl =
    waterByDate.size > 0 ? round1(totalWaterMl / waterByDate.size) : undefined;

  let totalSteps = 0;
  for (const entry of selectedStepEntries(stepEntries)) {
    if (entry.diaryDate < startDate || entry.diaryDate > endDate) continue;
    totalSteps += entry.steps;
  }

  let totalActivityCalories = 0;
  for (const entry of activityEntries) {
    if (entry.deletedAt) continue;
    if (entry.diaryDate < startDate || entry.diaryDate > endDate) continue;
    totalActivityCalories += entry.caloriesEstimated;
  }

  const training = computeTrainingMetricsForRange(
    workouts,
    workoutExercises,
    workoutSets,
    startDate,
    endDate,
  );

  const weekWeights = weights
    .filter(
      (entry) =>
        !entry.deletedAt &&
        entry.diaryDate >= startDate &&
        entry.diaryDate <= endDate,
    )
    .sort(
      (a, b) =>
        a.diaryDate.localeCompare(b.diaryDate) ||
        a.loggedAt.localeCompare(b.loggedAt) ||
        a.id.localeCompare(b.id),
    );

  const weightStartKg =
    weekWeights.length > 0 ? weekWeights[0]!.weightKg : undefined;
  const weightEndKg =
    weekWeights.length > 0
      ? weekWeights[weekWeights.length - 1]!.weightKg
      : undefined;
  const weightChangeKg =
    weightStartKg !== undefined && weightEndKg !== undefined
      ? round4(weightEndKg - weightStartKg)
      : undefined;

  const highlights: WeeklyDigestHighlight[] = [];
  if (training.workoutsCompleted > 0) {
    highlights.push({
      kind: 'WORKOUTS_COMPLETED',
      value: training.workoutsCompleted,
    });
  }
  if (daysLogged > 0) {
    highlights.push({ kind: 'DAYS_LOGGED', value: daysLogged });
  }
  if (daysCompleted > 0) {
    highlights.push({ kind: 'DAYS_COMPLETED', value: daysCompleted });
  }
  if (averageWaterMl !== undefined) {
    highlights.push({ kind: 'HYDRATION_AVERAGE', value: averageWaterMl });
  }
  if (weightChangeKg !== undefined && weekWeights.length >= 2) {
    highlights.push({ kind: 'WEIGHT_CHANGE', value: weightChangeKg });
  }

  return {
    startDate,
    endDate,
    daysLogged,
    daysCompleted,
    ...(daysLogged > 0
      ? {
          averageCalories: round1(calSum / daysLogged),
          averageProteinG: round1(proSum / daysLogged),
          averageCarbsG: round1(carbSum / daysLogged),
          averageFatG: round1(fatSum / daysLogged),
        }
      : {}),
    totalWaterMl: round1(totalWaterMl),
    ...(averageWaterMl !== undefined ? { averageWaterMl } : {}),
    totalSteps,
    totalActivityCalories: round1(totalActivityCalories),
    workoutsCompleted: training.workoutsCompleted,
    totalVolumeKg: training.totalVolumeKg,
    ...(weightStartKg !== undefined ? { weightStartKg } : {}),
    ...(weightEndKg !== undefined ? { weightEndKg } : {}),
    ...(weightChangeKg !== undefined ? { weightChangeKg } : {}),
    highlights,
  };
}

export const FOOD_GROUP_CATEGORIES = [
  'PROTEIN_RICH',
  'FIBER_RICH',
  'CUSTOM_FOOD',
  'WHOLE_STANDARD',
  'QUICK_ENTRY',
  'PACKAGED_MIXED',
] as const;
export type FoodGroupCategory = (typeof FOOD_GROUP_CATEGORIES)[number];

function classifyEntryNeutrally(entry: DiaryEntry): FoodGroupCategory {
  const calories = entry.nutrients.energy_kcal?.value ?? 0;
  const proteinG = entry.nutrients.protein?.value ?? 0;
  const fiberG = entry.nutrients.fiber?.value ?? 0;

  const proteinCalorieShare = calories > 0 ? (proteinG * 4) / calories : 0;
  if (proteinG >= 15 && proteinCalorieShare >= 0.3) {
    return 'PROTEIN_RICH';
  }
  if (fiberG >= 5) {
    return 'FIBER_RICH';
  }
  if (entry.source === 'CUSTOM' || entry.foodProvider === 'CUSTOM') {
    return 'CUSTOM_FOOD';
  }
  if (entry.foodProvider === 'INTERNAL' || entry.foodProvider === 'USDA') {
    return 'WHOLE_STANDARD';
  }
  if (entry.source === 'QUICK_ADD') {
    return 'QUICK_ENTRY';
  }
  return 'PACKAGED_MIXED';
}

/**
 * Group active logged diary entries into strictly neutral, factual food categories by
 * nutrient profile and source with entry counts, calories, share percentages, and protein (§109).
 */
export function buildFoodGroupInsights(
  entries: readonly DiaryEntry[],
): FoodGroupInsight[] {
  const active = entries.filter((entry) => !entry.deletedAt);
  if (active.length === 0) return [];

  const buckets = new Map<
    FoodGroupCategory,
    { entryCount: number; totalCalories: number; totalProteinG: number }
  >();
  let grandTotalCalories = 0;

  for (const entry of active) {
    const category = classifyEntryNeutrally(entry);
    const calories = entry.nutrients.energy_kcal?.value ?? 0;
    const proteinG = entry.nutrients.protein?.value ?? 0;
    grandTotalCalories += calories;

    const bucket = buckets.get(category);
    if (bucket) {
      bucket.entryCount += 1;
      bucket.totalCalories += calories;
      bucket.totalProteinG += proteinG;
    } else {
      buckets.set(category, {
        entryCount: 1,
        totalCalories: calories,
        totalProteinG: proteinG,
      });
    }
  }

  return [...buckets.entries()]
    .map(([category, stats]) => ({
      category,
      entryCount: stats.entryCount,
      totalCalories: round1(stats.totalCalories),
      calorieSharePercent:
        grandTotalCalories > 0
          ? round1((stats.totalCalories / grandTotalCalories) * 100)
          : 0,
      totalProteinG: round1(stats.totalProteinG),
    }))
    .sort(
      (a, b) =>
        b.totalCalories - a.totalCalories ||
        b.entryCount - a.entryCount ||
        a.category.localeCompare(b.category),
    );
}
