import type { Database, SqlConnection } from '../database/connection';
import { localDay } from '../features/history/dates';
import { selectedStepEntries } from '../features/health/activity';
import {
  aggregateEntryTotals,
  assertValidDiaryDate,
  shiftDiaryDate,
} from '../features/nutrition/diaryOperations';
import { deduplicateExerciseCalories } from '../features/nutrition/goals';
import { EntityRepository } from '../repositories/entities';
import {
  schemas,
  type ActivityEntry,
  type DailyCompletion,
  type DiaryEntry,
  type Entities,
  type EntityType,
  type Exercise,
  type ExerciseCalorieEntry,
  type StepEntry,
  type WaterLog,
  type WeightEntry,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '../types/entities';
import {
  dailyAggregatePayloadSchema,
  type DailyAggregatePayload,
} from '../types/healthProgress';
import { DomainError } from '../utils/errors';
import { listUnprocessedEvents, markEventsProcessed } from './eventBus';

export interface GetDailyAggregateOptions {
  allowRecompute?: boolean;
}

export interface ProcessPendingDailyEventsOptions {
  limit?: number;
}

export interface ProcessPendingDailyEventsResult {
  processedEventIds: string[];
  updatedDates: string[];
  aggregates: DailyAggregatePayload[];
}

interface DailySourceSlice {
  diaryDate: string;
  diaryEntries: readonly DiaryEntry[];
  waterLogs: readonly WaterLog[];
  activityEntries: readonly ActivityEntry[];
  stepEntries: readonly StepEntry[];
  workouts: readonly Workout[];
  exercisesById: ReadonlyMap<string, Exercise>;
  workoutExercises: readonly WorkoutExercise[];
  workoutSets: readonly WorkoutSet[];
  weightEntries: readonly WeightEntry[];
  dailyCompletions: readonly DailyCompletion[];
}

type DateIndexedTable =
  | 'food_diary_entries'
  | 'water_logs'
  | 'activity_entries'
  | 'step_entries'
  | 'weight_entries'
  | 'daily_completions';

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

async function queryByDiaryDate<K extends DateIndexedTable>(
  tx: SqlConnection,
  kind: K,
  ownerId: string,
  diaryDate: string,
): Promise<Entities[K][]> {
  const rows = await tx.all<{ payload: string }>(
    `SELECT payload FROM ${kind} WHERE owner_id = ? AND diary_date = ? ORDER BY rowid ASC`,
    [ownerId, diaryDate],
  );
  return rows.map(
    (row) => schemas[kind].parse(JSON.parse(row.payload)) as Entities[K],
  );
}

function buildDailyAggregatePayload(
  slice: DailySourceSlice,
): DailyAggregatePayload {
  const activeDiary = slice.diaryEntries.filter((entry) => !entry.deletedAt);
  const nutritionTotals = aggregateEntryTotals(activeDiary);

  const activeWater = slice.waterLogs.filter((log) => !log.deletedAt);
  const waterMl = activeWater.reduce((sum, log) => sum + log.amountMl, 0);

  const activeActivities = slice.activityEntries.filter(
    (entry) => !entry.deletedAt,
  );
  const activityCalories = activeActivities.reduce(
    (sum, entry) => sum + entry.caloriesEstimated,
    0,
  );

  const activeSteps = selectedStepEntries(slice.stepEntries);
  const steps = Math.round(
    activeSteps.reduce((sum, entry) => sum + entry.steps, 0),
  );

  const activeWorkouts = slice.workouts.filter(
    (workout) => workout.status !== 'DISCARDED',
  );
  const workoutIds = new Set(activeWorkouts.map((workout) => workout.id));
  const itemById = new Map<string, WorkoutExercise>();
  for (const item of slice.workoutExercises) {
    if (item.deletedAt) continue;
    if (workoutIds.has(item.workoutId)) {
      itemById.set(item.id, item);
    }
  }

  let workoutVolumeKg = 0;
  for (const set of slice.workoutSets) {
    if (!set.completedAt || set.deletedAt || set.type === 'WARMUP') continue;
    const item = itemById.get(set.workoutExerciseId);
    if (!item) continue;
    const exercise = slice.exercisesById.get(item.exerciseId);
    if (exercise && exercise.trackingType !== 'WEIGHT_REPS') continue;
    workoutVolumeKg += set.weightKg * set.reps;
  }

  const exerciseCalorieEntries: ExerciseCalorieEntry[] = [];
  for (const workout of activeWorkouts) {
    if (
      typeof workout.caloriesKcal === 'number' &&
      Number.isFinite(workout.caloriesKcal) &&
      workout.caloriesKcal > 0
    ) {
      exerciseCalorieEntries.push({
        id: workout.id,
        source: 'WORKOUT_LOG',
        externalEventId: workout.id,
        diaryDate: slice.diaryDate,
        calories: workout.caloriesKcal,
        startedAt: workout.startedAt,
        ...(workout.finishedAt ? { endedAt: workout.finishedAt } : {}),
        label: workout.title,
      });
    }
  }

  for (const activity of activeActivities) {
    exerciseCalorieEntries.push({
      id: activity.id,
      source: activity.source,
      ...(activity.externalEventId
        ? { externalEventId: activity.externalEventId }
        : {}),
      diaryDate: activity.diaryDate,
      calories: activity.caloriesEstimated,
      ...(activity.startedAt ? { startedAt: activity.startedAt } : {}),
      ...(activity.endedAt ? { endedAt: activity.endedAt } : {}),
      label: activity.label,
    });
  }

  for (const stepEntry of activeSteps) {
    if (
      typeof stepEntry.caloriesEstimated === 'number' &&
      Number.isFinite(stepEntry.caloriesEstimated) &&
      stepEntry.caloriesEstimated > 0
    ) {
      exerciseCalorieEntries.push({
        id: stepEntry.id,
        source: stepEntry.source,
        ...(stepEntry.externalEventId
          ? { externalEventId: stepEntry.externalEventId }
          : {}),
        diaryDate: stepEntry.diaryDate,
        calories: stepEntry.caloriesEstimated,
        label: `steps:${stepEntry.source}`,
      });
    }
  }

  const dedup = deduplicateExerciseCalories(exerciseCalorieEntries);

  const activeWeights = slice.weightEntries
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        b.loggedAt.localeCompare(a.loggedAt) ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        b.revision - a.revision ||
        b.id.localeCompare(a.id),
    );
  const latestWeightKg = activeWeights[0]?.weightKg;

  const activeCompletions = slice.dailyCompletions
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) ||
        b.revision - a.revision ||
        b.id.localeCompare(a.id),
    );
  const dayCompleted = activeCompletions[0]?.status === 'COMPLETED';

  return dailyAggregatePayloadSchema.parse({
    diaryDate: slice.diaryDate,
    calories: nutritionTotals.calories,
    proteinG: nutritionTotals.protein,
    carbsG: nutritionTotals.carbs,
    fatG: nutritionTotals.fat,
    ...(nutritionTotals.fiber !== undefined
      ? { fiberG: nutritionTotals.fiber }
      : {}),
    waterMl,
    steps,
    activityCalories,
    deduplicatedExerciseCalories: dedup.totalExerciseCalories,
    workoutCount: activeWorkouts.length,
    workoutVolumeKg,
    dayCompleted,
    ...(latestWeightKg !== undefined ? { latestWeightKg } : {}),
    entryCount: nutritionTotals.entryCount,
  });
}

async function computeDailyAggregateTx(
  tx: SqlConnection,
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<DailyAggregatePayload> {
  const minStart = `${shiftDiaryDate(diaryDate, -1)}T00:00:00`;
  const maxStart = `${shiftDiaryDate(diaryDate, 1)}T23:59:59.999Z`;
  const [
    diaryEntries,
    waterLogs,
    activityEntries,
    stepEntries,
    weightEntries,
    dailyCompletions,
    candidateWorkoutRows,
  ] = await Promise.all([
    queryByDiaryDate(tx, 'food_diary_entries', ownerId, diaryDate),
    queryByDiaryDate(tx, 'water_logs', ownerId, diaryDate),
    queryByDiaryDate(tx, 'activity_entries', ownerId, diaryDate),
    queryByDiaryDate(tx, 'step_entries', ownerId, diaryDate),
    queryByDiaryDate(tx, 'weight_entries', ownerId, diaryDate),
    queryByDiaryDate(tx, 'daily_completions', ownerId, diaryDate),
    tx.all<{ payload: string }>(
      `SELECT payload FROM workouts WHERE owner_id = ? AND started_at >= ? AND started_at <= ? ORDER BY rowid`,
      [ownerId, minStart, maxStart],
    ),
  ]);

  const workoutsOnDate = candidateWorkoutRows
    .map((row) => schemas.workouts.parse(JSON.parse(row.payload)))
    .filter(
      (workout) =>
        workout.ownerId === ownerId &&
        workout.status !== 'DISCARDED' &&
        localDay(workout.startedAt) === diaryDate,
    );

  let exercisesById = new Map<string, Exercise>();
  let workoutExercises: WorkoutExercise[] = [];
  let workoutSets: WorkoutSet[] = [];

  if (workoutsOnDate.length > 0) {
    const workoutIds = workoutsOnDate.map((w) => w.id);
    const wePlaceholders = workoutIds.map(() => '?').join(',');
    const weRows = await tx.all<{ payload: string }>(
      `SELECT payload FROM workout_exercises WHERE owner_id = ? AND workout_id IN (${wePlaceholders}) AND json_extract(payload, '$.deletedAt') IS NULL ORDER BY rowid`,
      [ownerId, ...workoutIds],
    );
    workoutExercises = weRows
      .map((row) => schemas.workout_exercises.parse(JSON.parse(row.payload)))
      .filter((item) => !item.deletedAt);

    const weIds = workoutExercises.map((we) => we.id);
    const exIds = [...new Set(workoutExercises.map((we) => we.exerciseId))];
    const [setRows, exRows] = await Promise.all([
      weIds.length > 0
        ? tx.all<{ payload: string }>(
            `SELECT payload FROM workout_sets WHERE owner_id = ? AND workout_exercise_id IN (${weIds.map(() => '?').join(',')}) ORDER BY rowid`,
            [ownerId, ...weIds],
          )
        : Promise.resolve([]),
      exIds.length > 0
        ? tx.all<{ payload: string }>(
            `SELECT payload FROM exercises WHERE owner_id = ? AND id IN (${exIds.map(() => '?').join(',')})`,
            [ownerId, ...exIds],
          )
        : Promise.resolve([]),
    ]);
    workoutSets = setRows.map((row) =>
      schemas.workout_sets.parse(JSON.parse(row.payload)),
    );
    exercisesById = new Map(
      exRows
        .map((row) => schemas.exercises.parse(JSON.parse(row.payload)))
        .map((exercise) => [exercise.id, exercise]),
    );
  }

  return buildDailyAggregatePayload({
    diaryDate,
    diaryEntries,
    waterLogs,
    activityEntries,
    stepEntries,
    workouts: workoutsOnDate,
    exercisesById,
    workoutExercises,
    workoutSets,
    weightEntries,
    dailyCompletions,
  });
}

/**
 * Invalidate cached `daily_aggregates` rows for one or more dates inside the
 * same transaction as a food diary mutation so `getDailyAggregate` recomputes lazily on read.
 */
export async function invalidateDailyAggregateTx(
  tx: SqlConnection,
  ownerId: string,
  diaryDates: string | readonly string[],
): Promise<void> {
  const uniqueDates = Array.isArray(diaryDates)
    ? [...new Set(diaryDates)]
    : [diaryDates];
  if (uniqueDates.length === 0) return;
  if (uniqueDates.length === 1) {
    await tx.run(
      'DELETE FROM daily_aggregates WHERE owner_id = ? AND diary_date = ?',
      [ownerId, uniqueDates[0]!],
    );
    return;
  }
  for (let i = 0; i < uniqueDates.length; i += 200) {
    const chunk = uniqueDates.slice(i, i + 200);
    const placeholders = chunk.map(() => '?').join(',');
    await tx.run(
      `DELETE FROM daily_aggregates WHERE owner_id = ? AND diary_date IN (${placeholders})`,
      [ownerId, ...chunk],
    );
  }
}

async function upsertDailyAggregateTx(
  tx: SqlConnection,
  ownerId: string,
  aggregate: DailyAggregatePayload,
  updatedAt: string,
): Promise<void> {
  await tx.run(
    `INSERT INTO daily_aggregates(owner_id, diary_date, payload, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(owner_id, diary_date) DO UPDATE SET
       payload = excluded.payload,
       updated_at = excluded.updated_at`,
    [ownerId, aggregate.diaryDate, JSON.stringify(aggregate), updatedAt],
  );
}

/**
 * Purely derive a `DailyAggregatePayload` from canonical source tables for `(ownerId, diaryDate)` (§233).
 * Excludes soft-deleted rows and `DISCARDED` workouts, and applies §90 exercise calorie deduplication.
 */
export async function computeDailyAggregateFromSources(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
  tx: SqlConnection = repo.db,
): Promise<DailyAggregatePayload> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);
  return computeDailyAggregateTx(tx, repo, ownerId, diaryDate);
}

/**
 * Recompute `(ownerId, diaryDate)` from source tables and atomically upsert into `daily_aggregates` (§233).
 */
export async function recomputeDailyAggregate(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<DailyAggregatePayload> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  return db.transaction((tx) => refreshDailyAggregateTx(tx, repo, diaryDate));
}

/** Refresh the cache in the same transaction as the source write. */
export async function refreshDailyAggregateTx(
  tx: SqlConnection,
  repo: EntityRepository,
  diaryDate: string,
  updatedAt = repo.runtime.now(),
): Promise<DailyAggregatePayload> {
  const aggregate = await computeDailyAggregateFromSources(
    repo,
    repo.ownerId,
    diaryDate,
    tx,
  );
  await upsertDailyAggregateTx(tx, repo.ownerId, aggregate, updatedAt);
  return aggregate;
}

/**
 * Read a cached daily aggregate for `(ownerId, diaryDate)`.
 * Recomputes and caches on miss unless `options.allowRecompute === false`.
 */
export async function getDailyAggregate(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
  options: GetDailyAggregateOptions = {},
): Promise<DailyAggregatePayload | null> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  const row = await db.first<{ payload: string }>(
    `SELECT payload FROM daily_aggregates WHERE owner_id = ? AND diary_date = ?`,
    [ownerId, diaryDate],
  );
  if (row) {
    return dailyAggregatePayloadSchema.parse(JSON.parse(row.payload));
  }
  if (options.allowRecompute === false) {
    return null;
  }
  return recomputeDailyAggregate(db, repo, ownerId, diaryDate);
}

/**
 * List cached daily aggregates for `ownerId` over the inclusive range `[startDate, endDate]`.
 */
export async function listDailyAggregates(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  startDate: string,
  endDate: string,
): Promise<DailyAggregatePayload[]> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(startDate);
  assertValidDiaryDate(endDate);
  if (startDate > endDate) {
    throw new DomainError('INVALID_DATE_RANGE');
  }

  const rows = await db.all<{ payload: string }>(
    `SELECT payload FROM daily_aggregates
     WHERE owner_id = ? AND diary_date >= ? AND diary_date <= ?
     ORDER BY diary_date ASC`,
    [ownerId, startDate, endDate],
  );
  return rows.map((row) =>
    dailyAggregatePayloadSchema.parse(JSON.parse(row.payload)),
  );
}

function pushByDate<T>(map: Map<string, T[]>, date: string, item: T): void {
  const list = map.get(date);
  if (list) {
    list.push(item);
  } else {
    map.set(date, [item]);
  }
}

/**
 * Atomically wipe `daily_aggregates` for `ownerId` and rebuild every calendar date
 * referenced across all source tables (`food_diary_entries`, `water_logs`, `activity_entries`,
 * `step_entries`, `workouts`, `weight_entries`, `daily_completions`) (§233).
 */
export async function rebuildAllDailyAggregates(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
): Promise<DailyAggregatePayload[]> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const [
      diaryEntries,
      waterLogs,
      activityEntries,
      stepEntries,
      workouts,
      exercises,
      workoutExercises,
      workoutSets,
      weightEntries,
      dailyCompletions,
    ] = await Promise.all([
      repo.list('food_diary_entries', tx),
      repo.list('water_logs', tx),
      repo.list('activity_entries', tx),
      repo.list('step_entries', tx),
      repo.list('workouts', tx),
      repo.list('exercises', tx),
      repo.list('workout_exercises', tx),
      repo.list('workout_sets', tx),
      repo.list('weight_entries', tx),
      repo.list('daily_completions', tx),
    ]);

    const dates = new Set<string>();
    const diaryByDate = new Map<string, DiaryEntry[]>();
    const waterByDate = new Map<string, WaterLog[]>();
    const activityByDate = new Map<string, ActivityEntry[]>();
    const stepByDate = new Map<string, StepEntry[]>();
    const workoutByDate = new Map<string, Workout[]>();
    const weightByDate = new Map<string, WeightEntry[]>();
    const completionByDate = new Map<string, DailyCompletion[]>();

    for (const entry of diaryEntries) {
      if (entry.deletedAt) continue;
      dates.add(entry.diaryDate);
      pushByDate(diaryByDate, entry.diaryDate, entry);
    }
    for (const log of waterLogs) {
      if (log.deletedAt) continue;
      dates.add(log.diaryDate);
      pushByDate(waterByDate, log.diaryDate, log);
    }
    for (const activity of activityEntries) {
      if (activity.deletedAt) continue;
      dates.add(activity.diaryDate);
      pushByDate(activityByDate, activity.diaryDate, activity);
    }
    for (const step of stepEntries) {
      if (step.deletedAt) continue;
      dates.add(step.diaryDate);
      pushByDate(stepByDate, step.diaryDate, step);
    }
    for (const workout of workouts) {
      if (workout.status === 'DISCARDED') continue;
      const date = localDay(workout.startedAt);
      dates.add(date);
      pushByDate(workoutByDate, date, workout);
    }
    for (const weight of weightEntries) {
      if (weight.deletedAt) continue;
      dates.add(weight.diaryDate);
      pushByDate(weightByDate, weight.diaryDate, weight);
    }
    for (const completion of dailyCompletions) {
      if (completion.deletedAt) continue;
      dates.add(completion.diaryDate);
      pushByDate(completionByDate, completion.diaryDate, completion);
    }

    const exercisesById = new Map(
      exercises.map((exercise) => [exercise.id, exercise]),
    );

    const workoutExercisesByWorkout = new Map<string, WorkoutExercise[]>();
    for (const item of workoutExercises) {
      if (item.deletedAt) continue;
      const list = workoutExercisesByWorkout.get(item.workoutId);
      if (list) list.push(item);
      else workoutExercisesByWorkout.set(item.workoutId, [item]);
    }

    const workoutSetsByExercise = new Map<string, WorkoutSet[]>();
    for (const set of workoutSets) {
      const list = workoutSetsByExercise.get(set.workoutExerciseId);
      if (list) list.push(set);
      else workoutSetsByExercise.set(set.workoutExerciseId, [set]);
    }

    await tx.run('DELETE FROM daily_aggregates WHERE owner_id = ?', [ownerId]);

    const sortedDates = [...dates].sort();
    const updatedAt = repo.runtime.now();
    const rebuilt: DailyAggregatePayload[] = [];

    for (const diaryDate of sortedDates) {
      const dayWorkouts = workoutByDate.get(diaryDate) ?? [];
      const dayWorkoutExercises: WorkoutExercise[] = [];
      const dayWorkoutSets: WorkoutSet[] = [];
      for (const workout of dayWorkouts) {
        const items = workoutExercisesByWorkout.get(workout.id);
        if (!items) continue;
        for (const item of items) {
          dayWorkoutExercises.push(item);
          const sets = workoutSetsByExercise.get(item.id);
          if (sets) {
            for (const set of sets) {
              dayWorkoutSets.push(set);
            }
          }
        }
      }

      const aggregate = buildDailyAggregatePayload({
        diaryDate,
        diaryEntries: diaryByDate.get(diaryDate) ?? [],
        waterLogs: waterByDate.get(diaryDate) ?? [],
        activityEntries: activityByDate.get(diaryDate) ?? [],
        stepEntries: stepByDate.get(diaryDate) ?? [],
        workouts: dayWorkouts,
        exercisesById,
        workoutExercises: dayWorkoutExercises,
        workoutSets: dayWorkoutSets,
        weightEntries: weightByDate.get(diaryDate) ?? [],
        dailyCompletions: completionByDate.get(diaryDate) ?? [],
      });
      await upsertDailyAggregateTx(tx, ownerId, aggregate, updatedAt);
      rebuilt.push(aggregate);
    }

    return rebuilt;
  });
}

/**
 * Drain unprocessed `domain_events` carrying a `diaryDate`, recompute each affected date,
 * and mark those events processed inside a single atomic SQLite transaction (§231, §233).
 */
export async function processPendingDailyEvents(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: ProcessPendingDailyEventsOptions = {},
): Promise<ProcessPendingDailyEventsResult> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const pending = await listUnprocessedEvents(tx, ownerId, options.limit);
    const datedEvents = pending.filter(
      (event): event is typeof event & { diaryDate: string } =>
        typeof event.diaryDate === 'string' && event.diaryDate.length > 0,
    );

    if (datedEvents.length === 0) {
      return {
        processedEventIds: [],
        updatedDates: [],
        aggregates: [],
      };
    }

    const updatedDates = [
      ...new Set(datedEvents.map((event) => event.diaryDate)),
    ].sort();
    const now = repo.runtime.now();
    const aggregates: DailyAggregatePayload[] = [];

    for (const diaryDate of updatedDates) {
      const aggregate = await refreshDailyAggregateTx(tx, repo, diaryDate, now);
      aggregates.push(aggregate);
    }

    const processedEventIds = datedEvents.map((event) => event.id);
    await markEventsProcessed(tx, ownerId, processedEventIds, now);

    return {
      processedEventIds,
      updatedDates,
      aggregates,
    };
  });
}

// Keep unused EntityType import clean if needed — verify no unused imports.
export type DailyAggregateEntitySource = Extract<
  EntityType,
  | 'food_diary_entries'
  | 'water_logs'
  | 'activity_entries'
  | 'step_entries'
  | 'workouts'
  | 'weight_entries'
  | 'daily_completions'
>;
