import { z } from 'zod';
import type { Database } from '../../database/connection';
import { localDay } from '../history/dates';
import { selectedStepEntries } from '../health/activity';
import { DEFAULT_WATER_PREFS } from '../health/water';
import {
  aggregateEntryTotals,
  assertValidDiaryDate,
  shiftDiaryDate,
} from '../nutrition/diaryOperations';
import { summarizeSets } from '../training/calculations';
import { EntityRepository } from '../../repositories/entities';
import {
  schemas,
  type ActivityEntry,
  type DiaryEntry,
  type Entities,
  type WeightEntry,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '../../types/entities';
import {
  waterPrefsSchema,
  type DailyCompletion,
  type FoodGroupInsight,
  type ProgressOverviewSummary,
  type StreakMetric,
  type StreakSummary,
  type StepEntry,
  type WaterLog,
  type WeeklyDigestSummary,
} from '../../types/healthProgress';
import { DomainError } from '../../utils/errors';
import {
  computeMeasurementDeltas,
  type MeasurementLatestDelta,
  type WeightTrendPeriod,
  type WeightTrendPoint,
  type WeightTrendSummary,
} from './body';

export const DEFAULT_WATER_GOAL_ML = DEFAULT_WATER_PREFS.dailyGoalMl;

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

/**
 * Civil ISO week number (Mon–Sun) derived purely from `toCivilDayNumber`.
 * 1970-01-01 was a Thursday (weekday index 3 when Mon=0..Sun=6).
 */
function toCivilWeekNumber(dayNumber: number): number {
  return Math.floor((dayNumber + 3) / 7);
}

const trainingStreakFreezeSchema = z.object({
  frozenDates: z.array(z.iso.date()).max(366).optional(),
  frozenWeekStarts: z.array(z.iso.date()).max(104).optional(),
  vacationStart: z.iso.date().nullable().optional(),
  vacationEnd: z.iso.date().nullable().optional(),
});

export interface TrainingStreakFreezeConfig {
  /** Explicit frozen civil dates (`YYYY-MM-DD`) such as rest or recovery days. */
  frozenDates?: readonly string[];
  /** Explicit frozen ISO week start dates (Monday `YYYY-MM-DD`). */
  frozenWeekStarts?: readonly string[];
  /** Inclusive vacation/pause start date (`YYYY-MM-DD`). */
  vacationStart?: string | null;
  /** Inclusive vacation/pause end date (`YYYY-MM-DD`). */
  vacationEnd?: string | null;
}

export interface WeeklyTrainingStreakOptions {
  /** Target workouts per week (from user profile; defaults to 1). */
  weeklyTarget?: number;
  /** Optional rest-day / vacation freeze configuration (§P1-14, §P3-12). */
  freeze?: TrainingStreakFreezeConfig | null;
}

export interface WeeklyTrainingStreakResult {
  /** Consecutive active training weeks (rest days & frozen vacation weeks never reset it to 0). */
  currentWeeks: number;
  longestWeeks: number;
  /** Distinct workout days inside the active weekly streak (rest days & freezes bridged). */
  currentTrainingDays: number;
  longestTrainingDays: number;
  /** Distinct workout days logged during the reference date's ISO week (Mon–Sun). */
  workoutsThisWeek: number;
  /** Weekly session target (clamped to >= 1). */
  weeklyTarget: number;
  /** True when `referenceDate` has no workout yet while the streak remains protected. */
  isRestOrFrozenDay: boolean;
  /** True when `referenceDate` falls inside an explicit freeze or vacation pause window. */
  isFreezeActive: boolean;
  lastActiveDate: string | null;
}

export interface UserStreakSummary extends StreakSummary {
  trainingWeekly: WeeklyTrainingStreakResult;
}

export function streakFreezeSettingKey(ownerId: string): string {
  return `training-streak-freeze:${ownerId}`;
}

export async function getTrainingStreakFreeze(
  db: Database,
  ownerId: string,
): Promise<TrainingStreakFreezeConfig> {
  const row = await db.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [streakFreezeSettingKey(ownerId)],
  );
  if (!row) return {};
  try {
    const parsed = trainingStreakFreezeSchema.safeParse(JSON.parse(row.value));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Ignore corrupt local setting and fall back to empty freeze config.
  }
  return {};
}

export async function saveTrainingStreakFreeze(
  db: Database,
  ownerId: string,
  config: TrainingStreakFreezeConfig,
): Promise<TrainingStreakFreezeConfig> {
  const validated = trainingStreakFreezeSchema.parse({
    ...(config.frozenDates
      ? { frozenDates: [...new Set(config.frozenDates)].sort() }
      : {}),
    ...(config.frozenWeekStarts
      ? { frozenWeekStarts: [...new Set(config.frozenWeekStarts)].sort() }
      : {}),
    ...(config.vacationStart !== undefined
      ? { vacationStart: config.vacationStart }
      : {}),
    ...(config.vacationEnd !== undefined
      ? { vacationEnd: config.vacationEnd }
      : {}),
  });
  if (
    validated.vacationStart &&
    validated.vacationEnd &&
    validated.vacationStart > validated.vacationEnd
  ) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  await db.run(
    'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [streakFreezeSettingKey(ownerId), JSON.stringify(validated)],
  );
  return validated;
}

function resolveFrozenWeeksAndDateCheck(
  freeze: TrainingStreakFreezeConfig | null | undefined,
  refDayNumber: number,
): { frozenWeeks: Set<number>; refIsExplicitlyFrozen: boolean } {
  const frozenWeeks = new Set<number>();
  let refIsExplicitlyFrozen = false;
  if (!freeze) {
    return { frozenWeeks, refIsExplicitlyFrozen };
  }

  for (const rawDate of freeze.frozenDates ?? []) {
    try {
      const dayNum = toCivilDayNumber(rawDate);
      frozenWeeks.add(toCivilWeekNumber(dayNum));
      if (dayNum === refDayNumber) {
        refIsExplicitlyFrozen = true;
      }
    } catch {
      // Ignore invalid dates
    }
  }

  for (const rawWeekStart of freeze.frozenWeekStarts ?? []) {
    try {
      const dayNum = toCivilDayNumber(rawWeekStart);
      const weekNum = toCivilWeekNumber(dayNum);
      frozenWeeks.add(weekNum);
      if (toCivilWeekNumber(refDayNumber) === weekNum) {
        refIsExplicitlyFrozen = true;
      }
    } catch {
      // Ignore invalid dates
    }
  }

  if (freeze.vacationStart && freeze.vacationEnd) {
    try {
      const startDay = toCivilDayNumber(freeze.vacationStart);
      const endDay = toCivilDayNumber(freeze.vacationEnd);
      if (startDay <= endDay) {
        const startWeek = toCivilWeekNumber(startDay);
        const endWeek = toCivilWeekNumber(endDay);
        for (let w = startWeek; w <= endWeek; w += 1) {
          frozenWeeks.add(w);
        }
        if (refDayNumber >= startDay && refDayNumber <= endDay) {
          refIsExplicitlyFrozen = true;
        }
      }
    } catch {
      // Ignore invalid vacation dates
    }
  }

  return { frozenWeeks, refIsExplicitlyFrozen };
}

/**
 * Weekly rest-day-aware training consistency streak (§P1-14, §P3-12).
 *
 * - Aligns with `buildStatistics().currentStreak` (ISO Mon–Sun weekly consistency):
 *   a 4×/week program across 13 weeks yields `currentWeeks = 13` and never resets to `0` on a rest day.
 * - Preserves streaks across rest days inside a week, across the start of the current week before the
 *   first session (previous-week grace), and across explicit rest-day / vacation freeze weeks.
 * - Counts distinct training days inside each consecutive active-week run so `currentTrainingDays`
 *   matches both daily expectations (e.g. 2 sessions in 1 week -> 2) and multi-month programs (50 sessions / 13 weeks -> 50).
 */
export function computeWeeklyTrainingStreak(
  sortedUniqueDates: readonly string[],
  referenceDate: string,
  options: WeeklyTrainingStreakOptions = {},
): WeeklyTrainingStreakResult {
  const refDayNumber = toCivilDayNumber(referenceDate);
  const refWeekNumber = toCivilWeekNumber(refDayNumber);
  const weeklyTarget =
    typeof options.weeklyTarget === 'number' &&
    Number.isFinite(options.weeklyTarget) &&
    options.weeklyTarget >= 1
      ? Math.round(options.weeklyTarget)
      : 1;

  const { frozenWeeks, refIsExplicitlyFrozen } = resolveFrozenWeeksAndDateCheck(
    options.freeze,
    refDayNumber,
  );

  const uniqueValid = new Map<number, string>();
  const daysPerWeek = new Map<number, number>();
  for (const rawDate of sortedUniqueDates) {
    const dayNum = toCivilDayNumber(rawDate);
    if (dayNum <= refDayNumber && !uniqueValid.has(dayNum)) {
      uniqueValid.set(dayNum, rawDate);
      const weekNum = toCivilWeekNumber(dayNum);
      daysPerWeek.set(weekNum, (daysPerWeek.get(weekNum) ?? 0) + 1);
    }
  }

  if (uniqueValid.size === 0) {
    return {
      currentWeeks: 0,
      longestWeeks: 0,
      currentTrainingDays: 0,
      longestTrainingDays: 0,
      workoutsThisWeek: 0,
      weeklyTarget,
      isRestOrFrozenDay: refIsExplicitlyFrozen,
      isFreezeActive: refIsExplicitlyFrozen,
      lastActiveDate: null,
    };
  }

  const orderedDays = [...uniqueValid.keys()].sort((a, b) => a - b);
  const lastDayNumber = orderedDays[orderedDays.length - 1]!;
  const lastActiveDate = uniqueValid.get(lastDayNumber)!;
  const activeWeeks = [...daysPerWeek.keys()].sort((a, b) => a - b);

  // Helper: every week strictly between weekA and weekB is frozen
  const gapFullyFrozen = (weekA: number, weekB: number): boolean => {
    for (let w = weekA + 1; w < weekB; w += 1) {
      if (!frozenWeeks.has(w)) return false;
    }
    return true;
  };

  let longestWeeks = 0;
  let longestTrainingDays = 0;
  let runningWeeks = 0;
  let runningDays = 0;
  const streakWeeksAt = new Map<number, number>();
  const streakDaysAt = new Map<number, number>();

  for (let i = 0; i < activeWeeks.length; i += 1) {
    const week = activeWeeks[i]!;
    const daysInWeek = daysPerWeek.get(week) ?? 0;
    if (i > 0 && gapFullyFrozen(activeWeeks[i - 1]!, week)) {
      runningWeeks += 1;
      runningDays += daysInWeek;
    } else {
      runningWeeks = 1;
      runningDays = daysInWeek;
    }
    streakWeeksAt.set(week, runningWeeks);
    streakDaysAt.set(week, runningDays);
    if (runningWeeks > longestWeeks) longestWeeks = runningWeeks;
    if (runningDays > longestTrainingDays) longestTrainingDays = runningDays;
  }

  // Current streak stays alive if the latest active week is:
  // - this week (refWeekNumber), OR
  // - last week (refWeekNumber - 1) while the current week is still in progress, OR
  // - bridged to refWeekNumber by frozen vacation weeks (allowing the current week to be in progress).
  const latestActiveWeek = activeWeeks[activeWeeks.length - 1]!;
  let isCurrentAlive = false;
  if (latestActiveWeek === refWeekNumber) {
    isCurrentAlive = true;
  } else if (latestActiveWeek === refWeekNumber - 1) {
    isCurrentAlive = true;
  } else if (latestActiveWeek < refWeekNumber) {
    // Allow current week (refWeekNumber) to be in progress if every week between
    // latestActiveWeek and refWeekNumber (i.e. latestActiveWeek+1 .. refWeekNumber-1) is frozen,
    // OR if all weeks up to refWeekNumber are frozen.
    isCurrentAlive = gapFullyFrozen(latestActiveWeek, refWeekNumber);
  }

  const currentWeeks = isCurrentAlive
    ? (streakWeeksAt.get(latestActiveWeek) ?? 0)
    : 0;
  const currentTrainingDays = isCurrentAlive
    ? (streakDaysAt.get(latestActiveWeek) ?? 0)
    : 0;
  const workoutsThisWeek = daysPerWeek.get(refWeekNumber) ?? 0;
  const trainedToday = uniqueValid.has(refDayNumber);
  const isRestOrFrozenDay =
    refIsExplicitlyFrozen || (isCurrentAlive && !trainedToday);

  return {
    currentWeeks,
    longestWeeks,
    currentTrainingDays,
    longestTrainingDays,
    workoutsThisWeek,
    weeklyTarget,
    isRestOrFrozenDay,
    isFreezeActive: refIsExplicitlyFrozen,
    lastActiveDate,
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

const WEIGHT_PERIOD_SPAN_DAYS: Record<
  Exclude<WeightTrendPeriod, 'ALL'>,
  number
> = {
  '7D': 7,
  '30D': 30,
  '90D': 90,
  '1Y': 365,
};

/**
 * Compute full chronological weight series + 7-day rolling moving average ONCE in O(N)
 * using a sliding 7-day window (at most 7 calendar buckets in `perDay`), then slice
 * cheaply into any requested period.
 */
function buildWeightTrendSeries(
  entries: readonly WeightEntry[],
): WeightTrendPoint[] {
  const active = entries
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        a.diaryDate.localeCompare(b.diaryDate) ||
        a.loggedAt.localeCompare(b.loggedAt) ||
        a.id.localeCompare(b.id),
    );
  if (active.length === 0) return [];

  const allPoints: WeightTrendPoint[] = [];
  const perDay = new Map<string, { sum: number; count: number }>();
  let left = 0;

  for (let i = 0; i < active.length; i += 1) {
    const current = active[i]!;
    const windowStart = shiftDiaryDate(current.diaryDate, -6);

    const bucket = perDay.get(current.diaryDate);
    if (bucket) {
      bucket.sum += current.weightKg;
      bucket.count += 1;
    } else {
      perDay.set(current.diaryDate, { sum: current.weightKg, count: 1 });
    }

    while (left <= i && active[left]!.diaryDate < windowStart) {
      const evicted = active[left]!;
      const old = perDay.get(evicted.diaryDate);
      if (old) {
        old.sum -= evicted.weightKg;
        old.count -= 1;
        if (old.count <= 0) perDay.delete(evicted.diaryDate);
      }
      left += 1;
    }

    let dayMeanSum = 0;
    for (const dayBucket of perDay.values()) {
      dayMeanSum += dayBucket.sum / dayBucket.count;
    }
    const movingAverage7dKg = round4(dayMeanSum / perDay.size);

    allPoints.push({
      entryId: current.id,
      diaryDate: current.diaryDate,
      loggedAt: current.loggedAt,
      weightKg: current.weightKg,
      ...(current.bodyFatPercent !== undefined
        ? { bodyFatPercent: current.bodyFatPercent }
        : {}),
      movingAverage7dKg,
    });
  }

  return allPoints;
}

function sliceWeightTrend(
  allPoints: readonly WeightTrendPoint[],
  period: WeightTrendPeriod,
  referenceDate: string,
): WeightTrendSummary {
  if (allPoints.length === 0) {
    return {
      period,
      referenceDate,
      points: [],
      latestKg: null,
      minKg: null,
      maxKg: null,
      startKg: null,
      deltaKg: null,
      latestMovingAverage7dKg: null,
    };
  }

  let points: WeightTrendPoint[];
  if (period === 'ALL') {
    points = allPoints.filter((point) => point.diaryDate <= referenceDate);
  } else {
    const startDate = shiftDiaryDate(
      referenceDate,
      -(WEIGHT_PERIOD_SPAN_DAYS[period] - 1),
    );
    points = allPoints.filter(
      (point) =>
        point.diaryDate >= startDate && point.diaryDate <= referenceDate,
    );
  }

  if (points.length === 0) {
    return {
      period,
      referenceDate,
      points: [],
      latestKg: null,
      minKg: null,
      maxKg: null,
      startKg: null,
      deltaKg: null,
      latestMovingAverage7dKg: null,
    };
  }

  let minKg = points[0]!.weightKg;
  let maxKg = points[0]!.weightKg;
  for (const point of points) {
    if (point.weightKg < minKg) minKg = point.weightKg;
    if (point.weightKg > maxKg) maxKg = point.weightKg;
  }

  const first = points[0]!;
  const latest = points[points.length - 1]!;

  return {
    period,
    referenceDate,
    points,
    latestKg: latest.weightKg,
    minKg,
    maxKg,
    startKg: first.weightKg,
    deltaKg: round4(latest.weightKg - first.weightKg),
    latestMovingAverage7dKg: latest.movingAverage7dKg,
  };
}

async function queryDatedTable<
  K extends
    | 'food_diary_entries'
    | 'water_logs'
    | 'step_entries'
    | 'activity_entries'
    | 'daily_completions'
    | 'weight_entries',
>(
  repo: EntityRepository,
  ownerId: string,
  table: K,
  startDate: string,
  endDate: string,
): Promise<Entities[K][]> {
  const rows = await repo.db.all<{ payload: string }>(
    `SELECT payload FROM ${table} WHERE owner_id = ? AND diary_date >= ? AND diary_date <= ? ORDER BY rowid`,
    [ownerId, startDate, endDate],
  );
  return rows.map(
    (row) => schemas[table].parse(JSON.parse(row.payload)) as Entities[K],
  );
}

async function queryWorkoutsAndSetsForRange(
  repo: EntityRepository,
  ownerId: string,
  startDate: string,
  endDate: string,
): Promise<{
  workouts: Workout[];
  workoutExercises: WorkoutExercise[];
  workoutSets: WorkoutSet[];
}> {
  const minStart = `${shiftDiaryDate(startDate, -1)}T00:00:00`;
  const maxStart = `${shiftDiaryDate(endDate, 1)}T23:59:59.999Z`;
  const workoutRows = await repo.db.all<{ payload: string }>(
    `SELECT payload FROM workouts WHERE owner_id = ? AND status = 'FINISHED' AND started_at >= ? AND started_at <= ? ORDER BY rowid`,
    [ownerId, minStart, maxStart],
  );
  const workouts = workoutRows
    .map((row) => schemas.workouts.parse(JSON.parse(row.payload)))
    .filter((workout) => {
      const day = localDay(workout.startedAt);
      return day >= startDate && day <= endDate;
    });

  if (workouts.length === 0) {
    return { workouts: [], workoutExercises: [], workoutSets: [] };
  }

  const workoutIds = workouts.map((w) => w.id);
  const workoutExercises: WorkoutExercise[] = [];
  for (let i = 0; i < workoutIds.length; i += 200) {
    const chunk = workoutIds.slice(i, i + 200);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = await repo.db.all<{ payload: string }>(
      `SELECT payload FROM workout_exercises WHERE owner_id = ? AND workout_id IN (${placeholders}) AND json_extract(payload, '$.deletedAt') IS NULL ORDER BY rowid`,
      [ownerId, ...chunk],
    );
    for (const row of rows) {
      const item = schemas.workout_exercises.parse(JSON.parse(row.payload));
      if (!item.deletedAt) {
        workoutExercises.push(item);
      }
    }
  }

  const weIds = workoutExercises.map((we) => we.id);
  const workoutSets: WorkoutSet[] = [];
  for (let i = 0; i < weIds.length; i += 200) {
    const chunk = weIds.slice(i, i + 200);
    const placeholders = chunk.map(() => '?').join(',');
    const rows = await repo.db.all<{ payload: string }>(
      `SELECT payload FROM workout_sets WHERE owner_id = ? AND workout_exercise_id IN (${placeholders}) ORDER BY rowid`,
      [ownerId, ...chunk],
    );
    for (const row of rows) {
      workoutSets.push(schemas.workout_sets.parse(JSON.parse(row.payload)));
    }
  }

  return { workouts, workoutExercises, workoutSets };
}

async function queryStreaksLightweight(
  repo: EntityRepository,
  ownerId: string,
  referenceDate: string,
  effectiveWaterGoalMl: number,
  weeklyTarget: number | undefined,
  freeze: TrainingStreakFreezeConfig | undefined,
): Promise<UserStreakSummary> {
  const [diaryDateRows, workoutStartRows, waterDayRows, completionDateRows] =
    await Promise.all([
      repo.db.all<{ diary_date: string }>(
        `SELECT DISTINCT diary_date FROM food_diary_entries
         WHERE owner_id = ? AND json_extract(payload, '$.deletedAt') IS NULL`,
        [ownerId],
      ),
      repo.db.all<{ started_at: string }>(
        `SELECT started_at FROM workouts WHERE owner_id = ? AND status = 'FINISHED'`,
        [ownerId],
      ),
      repo.db.all<{ diary_date: string; total_ml: number }>(
        `SELECT diary_date, SUM(amount_ml) AS total_ml FROM water_logs
         WHERE owner_id = ? AND deleted_at IS NULL
         GROUP BY diary_date`,
        [ownerId],
      ),
      repo.db.all<{ diary_date: string }>(
        `SELECT DISTINCT diary_date FROM daily_completions
         WHERE owner_id = ? AND deleted_at IS NULL AND status = 'COMPLETED'`,
        [ownerId],
      ),
    ]);

  const loggingDates = diaryDateRows
    .map((r) => r.diary_date)
    .filter(Boolean)
    .sort();
  const trainingDates = [
    ...new Set(workoutStartRows.map((r) => localDay(r.started_at))),
  ].sort();
  const waterGoalDates = waterDayRows
    .filter((r) => r.total_ml >= effectiveWaterGoalMl)
    .map((r) => r.diary_date)
    .sort();
  const completionDates = completionDateRows
    .map((r) => r.diary_date)
    .filter(Boolean)
    .sort();

  const trainingWeekly = computeWeeklyTrainingStreak(
    trainingDates,
    referenceDate,
    { weeklyTarget, freeze },
  );

  return {
    asOfDate: referenceDate,
    logging: toStreakMetric(
      computeStreakFromDates(loggingDates, referenceDate),
    ),
    training: {
      currentDays: trainingWeekly.currentTrainingDays,
      longestDays: trainingWeekly.longestTrainingDays,
      lastActiveDate: trainingWeekly.lastActiveDate,
    },
    trainingWeekly,
    water: toStreakMetric(
      computeStreakFromDates(waterGoalDates, referenceDate),
    ),
    completion: toStreakMetric(
      computeStreakFromDates(completionDates, referenceDate),
    ),
  };
}

/**
 * Compute multi-dimension user consistency streaks across nutrition logging, training,
 * hydration goal adherence, and daily completion (§111).
 * Training streak respects rest days and vacation freezes via weekly consistency (§P1-14, §P3-12).
 */
export async function computeUserStreaks(
  repo: EntityRepository,
  ownerId: string,
  referenceDate: string,
  waterGoalMl?: number,
): Promise<UserStreakSummary> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(referenceDate);

  const [userProfiles, effectiveWaterGoalMl, freeze] = await Promise.all([
    repo.list('user_profiles'),
    resolveWaterGoalMl(repo, ownerId, waterGoalMl),
    getTrainingStreakFreeze(repo.db, ownerId),
  ]);

  const activeProfile = userProfiles
    .filter((p) => !p.deletedAt)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

  return queryStreaksLightweight(
    repo,
    ownerId,
    referenceDate,
    effectiveWaterGoalMl,
    activeProfile?.weeklySessions ?? undefined,
    freeze,
  );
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

export interface ProgressOverviewBundle {
  overview: ProgressOverviewReport;
  weeklyDigest: WeeklyDigestReport;
  foodGroupInsights: FoodGroupInsight[];
  scopedDiaryEntries: DiaryEntry[];
}

function buildWeeklyDigestFromData(params: {
  startDate: string;
  endDate: string;
  diaryEntries: readonly DiaryEntry[];
  completions: readonly DailyCompletion[];
  waterLogs: readonly WaterLog[];
  stepEntries: readonly StepEntry[];
  activityEntries: readonly ActivityEntry[];
  workouts: readonly Workout[];
  workoutExercises: readonly { id: string; workoutId: string }[];
  workoutSets: readonly WorkoutSet[];
  weights: readonly WeightEntry[];
}): WeeklyDigestReport {
  const {
    startDate,
    endDate,
    diaryEntries,
    completions,
    waterLogs,
    stepEntries,
    activityEntries,
    workouts,
    workoutExercises,
    workoutSets,
    weights,
  } = params;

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

/**
 * Single-pass loader for Progress Overview, Weekly Digest, and Food Group Insights.
 * Reads each table at most once (date-bounded in SQL) and computes the rolling weight
 * trend once in O(N) instead of scanning tables repeatedly across separate queries.
 */
export async function buildProgressOverviewBundle(
  repo: EntityRepository,
  ownerId: string,
  options: {
    referenceDate: string;
    periodDays?: number;
    waterGoalMl?: number;
  },
): Promise<ProgressOverviewBundle> {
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
  const earliestDiaryWindow =
    periodStartDate < start7d ? periodStartDate : start7d;
  const earliestTrainingWindow =
    periodStartDate < start30d ? periodStartDate : start30d;

  const [
    weights,
    measurementTypes,
    measurementEntries,
    trainingRange,
    diaryEntries,
    waterLogs,
    stepEntries,
    activityEntries,
    completions,
    nutritionGoals,
    userProfiles,
    effectiveWaterGoalMl,
    freeze,
  ] = await Promise.all([
    repo.list('weight_entries'),
    repo.list('measurement_types'),
    repo.list('measurement_entries'),
    queryWorkoutsAndSetsForRange(
      repo,
      ownerId,
      earliestTrainingWindow,
      refDate,
    ),
    queryDatedTable(
      repo,
      ownerId,
      'food_diary_entries',
      earliestDiaryWindow,
      refDate,
    ),
    queryDatedTable(repo, ownerId, 'water_logs', earliestDiaryWindow, refDate),
    queryDatedTable(
      repo,
      ownerId,
      'step_entries',
      earliestDiaryWindow,
      refDate,
    ),
    queryDatedTable(repo, ownerId, 'activity_entries', start7d, refDate),
    queryDatedTable(repo, ownerId, 'daily_completions', start7d, refDate),
    repo.list('nutrition_goals'),
    repo.list('user_profiles'),
    resolveWaterGoalMl(repo, ownerId, options.waterGoalMl),
    getTrainingStreakFreeze(repo.db, ownerId),
  ]);

  const { workouts, workoutExercises, workoutSets } = trainingRange;

  const activeProfile = userProfiles
    .filter((p) => !p.deletedAt)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];

  const streaks = await queryStreaksLightweight(
    repo,
    ownerId,
    refDate,
    effectiveWaterGoalMl,
    activeProfile?.weeklySessions ?? undefined,
    freeze,
  );

  const allWeightPoints = buildWeightTrendSeries(weights);
  const weightTrendPeriod = sliceWeightTrend(
    allWeightPoints,
    periodDaysToWeightPeriod(periodDays),
    refDate,
  );
  const weightTrendAll = sliceWeightTrend(allWeightPoints, 'ALL', refDate);
  const weightTrend7d = sliceWeightTrend(allWeightPoints, '7D', refDate);
  const weightTrend30d = sliceWeightTrend(allWeightPoints, '30D', refDate);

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

  const overview: ProgressOverviewReport = {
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

  const weeklyDigest = buildWeeklyDigestFromData({
    startDate: start7d,
    endDate: refDate,
    diaryEntries,
    completions,
    waterLogs,
    stepEntries,
    activityEntries,
    workouts,
    workoutExercises,
    workoutSets,
    weights,
  });

  const scopedDiaryEntries = diaryEntries.filter(
    (entry) =>
      !entry.deletedAt &&
      entry.diaryDate >= periodStartDate &&
      entry.diaryDate <= refDate,
  );
  const foodGroupInsights = buildFoodGroupInsights(scopedDiaryEntries);

  return { overview, weeklyDigest, foodGroupInsights, scopedDiaryEntries };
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
  const bundle = await buildProgressOverviewBundle(repo, ownerId, options);
  return bundle.overview;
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
    trainingRange,
    weights,
  ] = await Promise.all([
    queryDatedTable(repo, ownerId, 'food_diary_entries', startDate, endDate),
    queryDatedTable(repo, ownerId, 'daily_completions', startDate, endDate),
    queryDatedTable(repo, ownerId, 'water_logs', startDate, endDate),
    queryDatedTable(repo, ownerId, 'step_entries', startDate, endDate),
    queryDatedTable(repo, ownerId, 'activity_entries', startDate, endDate),
    queryWorkoutsAndSetsForRange(repo, ownerId, startDate, endDate),
    queryDatedTable(repo, ownerId, 'weight_entries', startDate, endDate),
  ]);

  return buildWeeklyDigestFromData({
    startDate,
    endDate,
    diaryEntries,
    completions,
    waterLogs,
    stepEntries,
    activityEntries,
    workouts: trainingRange.workouts,
    workoutExercises: trainingRange.workoutExercises,
    workoutSets: trainingRange.workoutSets,
    weights,
  });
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
