import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import { localDay } from '../features/history/dates';
import { epley } from '../features/training/calculations';
import { buildPerformance } from '../features/training/performance';
import { EntityRepository } from '../repositories/entities';
import type {
  DomainEventType,
  Exercise,
  Workout,
  WorkoutExercise,
} from '../types/entities';
import {
  trainingAggregatePayloadSchema,
  type TrainingAggregatePayload,
} from '../types/healthProgress';
import { DomainError } from '../utils/errors';
import { refreshDailyAggregateTx } from './dailyAggregates';
import { listDomainEvents, markEventsProcessed } from './eventBus';

export const USER_SUMMARY_SCOPE_KEY = 'USER_SUMMARY';

export const TRAINING_EVENT_TYPES: readonly DomainEventType[] = [
  'WORKOUT_COMPLETED',
  'WORKOUT_UPDATED',
] as const;

export interface TrainingAggregatesSnapshot {
  userSummary: TrainingAggregatePayload;
  exerciseSummaries: Record<string, TrainingAggregatePayload>;
}

export interface GetTrainingAggregateOptions {
  allowRecompute?: boolean;
}

export interface ProcessPendingTrainingEventsOptions {
  limit?: number;
}

export interface ProcessPendingTrainingEventsResult {
  processedEventIds: string[];
  refreshed: boolean;
  aggregates: TrainingAggregatesSnapshot | null;
}

interface ExerciseAccumulator {
  exerciseId: string;
  workoutIds: Set<string>;
  totalSets: number;
  totalVolumeKg: number;
  lastWorkoutDate?: string;
  bestWeightKg?: number;
  bestE1rmKg?: number;
}

const uuidSchema = z.uuid();

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function maxDate(current: string | undefined, candidate: string): string {
  return current === undefined || candidate > current ? candidate : current;
}

function maxNumber(current: number | undefined, candidate: number): number {
  return current === undefined ? candidate : Math.max(current, candidate);
}

async function computeTrainingAggregatesTx(
  tx: SqlConnection,
  repo: EntityRepository,
  ownerId: string,
): Promise<TrainingAggregatesSnapshot> {
  const [allWorkouts, allExercises, allItems, allSets] = await Promise.all([
    repo.list('workouts', tx),
    repo.list('exercises', tx),
    repo.list('workout_exercises', tx),
    repo.list('workout_sets', tx),
  ]);

  const finishedWorkouts = allWorkouts.filter(
    (workout) => workout.ownerId === ownerId && workout.status === 'FINISHED',
  );
  const finishedWorkoutById = new Map<string, Workout>(
    finishedWorkouts.map((workout) => [workout.id, workout]),
  );

  const ownerExercises = allExercises.filter(
    (exercise) => exercise.ownerId === ownerId,
  );
  const exerciseById = new Map<string, Exercise>(
    ownerExercises.map((exercise) => [exercise.id, exercise]),
  );

  const finishedItems = allItems.filter(
    (item) =>
      item.ownerId === ownerId &&
      !item.deletedAt &&
      finishedWorkoutById.has(item.workoutId),
  );
  const finishedItemById = new Map<string, WorkoutExercise>(
    finishedItems.map((item) => [item.id, item]),
  );

  const completedSets = allSets.filter(
    (set) =>
      set.ownerId === ownerId &&
      !set.deletedAt &&
      Boolean(set.completedAt) &&
      finishedItemById.has(set.workoutExerciseId),
  );

  const performance = buildPerformance({
    workouts: finishedWorkouts,
    exercises: ownerExercises,
    workoutExercises: finishedItems,
    sets: completedSets,
  });

  const prCountByExercise = new Map<string, number>();
  let totalPrCount = 0;
  for (const workout of finishedWorkouts) {
    const records = performance.recordsByWorkoutId[workout.id] ?? [];
    for (const record of records) {
      totalPrCount += 1;
      prCountByExercise.set(
        record.exerciseId,
        (prCountByExercise.get(record.exerciseId) ?? 0) + 1,
      );
    }
  }

  const byExercise = new Map<string, ExerciseAccumulator>();
  for (const set of completedSets) {
    const item = finishedItemById.get(set.workoutExerciseId)!;
    const workout = finishedWorkoutById.get(item.workoutId)!;
    const exercise = exerciseById.get(item.exerciseId);
    const trackingType = exercise?.trackingType ?? 'WEIGHT_REPS';
    const workoutDate = localDay(workout.startedAt);

    let acc = byExercise.get(item.exerciseId);
    if (!acc) {
      acc = {
        exerciseId: item.exerciseId,
        workoutIds: new Set<string>(),
        totalSets: 0,
        totalVolumeKg: 0,
      };
      byExercise.set(item.exerciseId, acc);
    }

    acc.workoutIds.add(workout.id);
    acc.totalSets += 1;
    acc.lastWorkoutDate = maxDate(acc.lastWorkoutDate, workoutDate);

    if (set.type === 'WARMUP') continue;

    if (trackingType === 'WEIGHT_REPS' || trackingType === 'WEIGHT_DURATION') {
      acc.bestWeightKg = maxNumber(acc.bestWeightKg, set.weightKg);
    }

    if (trackingType === 'WEIGHT_REPS') {
      acc.totalVolumeKg += set.weightKg * set.reps;
      if (set.reps >= 1) {
        const estimated = epley.estimate(set.weightKg, set.reps);
        acc.bestE1rmKg = maxNumber(acc.bestE1rmKg, estimated);
      }
    }
  }

  const exerciseSummaries: Record<string, TrainingAggregatePayload> = {};
  let totalVolumeKg = 0;
  let userBestWeightKg: number | undefined;
  let userBestE1rmKg: number | undefined;

  const sortedExerciseIds = [...byExercise.keys()].sort();
  for (const exerciseId of sortedExerciseIds) {
    const acc = byExercise.get(exerciseId)!;
    totalVolumeKg += acc.totalVolumeKg;
    if (acc.bestWeightKg !== undefined) {
      userBestWeightKg = maxNumber(userBestWeightKg, acc.bestWeightKg);
    }
    if (acc.bestE1rmKg !== undefined) {
      userBestE1rmKg = maxNumber(userBestE1rmKg, acc.bestE1rmKg);
    }

    exerciseSummaries[exerciseId] = trainingAggregatePayloadSchema.parse({
      scope: 'EXERCISE',
      exerciseId,
      completedWorkouts: acc.workoutIds.size,
      totalSets: acc.totalSets,
      totalVolumeKg: acc.totalVolumeKg,
      prCount: prCountByExercise.get(exerciseId) ?? 0,
      ...(acc.lastWorkoutDate !== undefined
        ? { lastWorkoutDate: acc.lastWorkoutDate }
        : {}),
      ...(acc.bestWeightKg !== undefined
        ? { bestWeightKg: acc.bestWeightKg }
        : {}),
      ...(acc.bestE1rmKg !== undefined ? { bestE1rmKg: acc.bestE1rmKg } : {}),
    });
  }

  let userLastWorkoutDate: string | undefined;
  for (const workout of finishedWorkouts) {
    userLastWorkoutDate = maxDate(
      userLastWorkoutDate,
      localDay(workout.startedAt),
    );
  }

  const userSummary = trainingAggregatePayloadSchema.parse({
    scope: 'USER_SUMMARY',
    completedWorkouts: finishedWorkouts.length,
    totalSets: completedSets.length,
    totalVolumeKg,
    prCount: totalPrCount,
    ...(userLastWorkoutDate !== undefined
      ? { lastWorkoutDate: userLastWorkoutDate }
      : {}),
    ...(userBestWeightKg !== undefined
      ? { bestWeightKg: userBestWeightKg }
      : {}),
    ...(userBestE1rmKg !== undefined ? { bestE1rmKg: userBestE1rmKg } : {}),
  });

  return { userSummary, exerciseSummaries };
}

async function persistTrainingAggregatesTx(
  tx: SqlConnection,
  ownerId: string,
  snapshot: TrainingAggregatesSnapshot,
  updatedAt: string,
): Promise<void> {
  await tx.run(
    `INSERT INTO training_aggregates(owner_id, scope, scope_key, payload, updated_at)
     VALUES (?, 'USER_SUMMARY', ?, ?, ?)
     ON CONFLICT(owner_id, scope, scope_key) DO UPDATE SET
       payload = excluded.payload,
       updated_at = excluded.updated_at`,
    [
      ownerId,
      USER_SUMMARY_SCOPE_KEY,
      JSON.stringify(snapshot.userSummary),
      updatedAt,
    ],
  );

  await tx.run(
    `DELETE FROM training_aggregates WHERE owner_id = ? AND scope = 'EXERCISE'`,
    [ownerId],
  );

  for (const [exerciseId, summary] of Object.entries(
    snapshot.exerciseSummaries,
  )) {
    await tx.run(
      `INSERT INTO training_aggregates(owner_id, scope, scope_key, payload, updated_at)
       VALUES (?, 'EXERCISE', ?, ?, ?)`,
      [ownerId, exerciseId, JSON.stringify(summary), updatedAt],
    );
  }
}

/**
 * Purely derive user-level and per-exercise training aggregates from finished workouts,
 * aligned with `epley` (`calculations.ts`), `buildPerformance` (`performance.ts`), and `statistics/model.ts` (§234).
 */
export async function computeTrainingAggregatesFromSources(
  repo: EntityRepository,
  ownerId: string,
  tx: SqlConnection = repo.db,
): Promise<TrainingAggregatesSnapshot> {
  assertOwner(repo, ownerId);
  return computeTrainingAggregatesTx(tx, repo, ownerId);
}

/**
 * Refresh already-cached `daily_aggregates` for affected diary dates and
 * already-cached `training_aggregates` inside an active write transaction.
 * Uncached dates/scopes are left empty so lazy compute-on-read cache-miss
 * semantics stay intact.
 */
export async function refreshFinishedAggregatesTx(
  tx: SqlConnection,
  repo: EntityRepository,
  diaryDates: Iterable<string>,
  now: string,
): Promise<void> {
  for (const diaryDate of new Set(diaryDates)) {
    const existingDaily = await tx.first<{ diary_date: string }>(
      'SELECT diary_date FROM daily_aggregates WHERE owner_id = ? AND diary_date = ?',
      [repo.ownerId, diaryDate],
    );
    if (existingDaily) {
      await refreshDailyAggregateTx(tx, repo, diaryDate, now);
    }
  }
  const existingTraining = await tx.first<{ scope_key: string }>(
    'SELECT scope_key FROM training_aggregates WHERE owner_id = ? LIMIT 1',
    [repo.ownerId],
  );
  if (existingTraining) {
    const snapshot = await computeTrainingAggregatesTx(tx, repo, repo.ownerId);
    await persistTrainingAggregatesTx(tx, repo.ownerId, snapshot, now);
  }
}

/**
 * Atomically refresh `scope='USER_SUMMARY'` and all `scope='EXERCISE'` rows for `ownerId`,
 * removing any stale exercise scopes that no longer have finished workouts (§234).
 */
export async function recomputeTrainingAggregates(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
): Promise<TrainingAggregatesSnapshot> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const snapshot = await computeTrainingAggregatesTx(tx, repo, ownerId);
    await persistTrainingAggregatesTx(
      tx,
      ownerId,
      snapshot,
      repo.runtime.now(),
    );
    return snapshot;
  });
}

/**
 * Read cached `USER_SUMMARY` training aggregate for `ownerId`.
 * Recomputes and caches on miss unless `options.allowRecompute === false`.
 */
export async function getUserTrainingAggregate(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: GetTrainingAggregateOptions = {},
): Promise<TrainingAggregatePayload | null> {
  assertOwner(repo, ownerId);

  const row = await db.first<{ payload: string }>(
    `SELECT payload FROM training_aggregates
     WHERE owner_id = ? AND scope = 'USER_SUMMARY' AND scope_key = ?`,
    [ownerId, USER_SUMMARY_SCOPE_KEY],
  );
  if (row) {
    return trainingAggregatePayloadSchema.parse(JSON.parse(row.payload));
  }
  if (options.allowRecompute === false) {
    return null;
  }
  const snapshot = await recomputeTrainingAggregates(db, repo, ownerId);
  return snapshot.userSummary;
}

/**
 * Read cached per-exercise training aggregate for `(ownerId, exerciseId)`.
 * Recomputes and caches on miss unless `options.allowRecompute === false`.
 */
export async function getExerciseTrainingAggregate(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  exerciseId: string,
  options: GetTrainingAggregateOptions = {},
): Promise<TrainingAggregatePayload | null> {
  assertOwner(repo, ownerId);
  const validExerciseId = uuidSchema.parse(exerciseId);

  const row = await db.first<{ payload: string }>(
    `SELECT payload FROM training_aggregates
     WHERE owner_id = ? AND scope = 'EXERCISE' AND scope_key = ?`,
    [ownerId, validExerciseId],
  );
  if (row) {
    return trainingAggregatePayloadSchema.parse(JSON.parse(row.payload));
  }
  if (options.allowRecompute === false) {
    return null;
  }
  const snapshot = await recomputeTrainingAggregates(db, repo, ownerId);
  return snapshot.exerciseSummaries[validExerciseId] ?? null;
}

/**
 * List cached per-exercise training aggregates for `ownerId`.
 * If `options.allowRecompute === true` and no cached `USER_SUMMARY` exists yet, recomputes first.
 */
export async function listExerciseTrainingAggregates(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: GetTrainingAggregateOptions = {},
): Promise<TrainingAggregatePayload[]> {
  assertOwner(repo, ownerId);

  if (options.allowRecompute === true) {
    const summaryRow = await db.first<{ scope_key: string }>(
      `SELECT scope_key FROM training_aggregates
       WHERE owner_id = ? AND scope = 'USER_SUMMARY' AND scope_key = ?`,
      [ownerId, USER_SUMMARY_SCOPE_KEY],
    );
    if (!summaryRow) {
      const snapshot = await recomputeTrainingAggregates(db, repo, ownerId);
      return Object.keys(snapshot.exerciseSummaries)
        .sort()
        .map((id) => snapshot.exerciseSummaries[id]!);
    }
  }

  const rows = await db.all<{ payload: string }>(
    `SELECT payload FROM training_aggregates
     WHERE owner_id = ? AND scope = 'EXERCISE'
     ORDER BY scope_key ASC`,
    [ownerId],
  );
  return rows.map((row) =>
    trainingAggregatePayloadSchema.parse(JSON.parse(row.payload)),
  );
}

/**
 * Drain unprocessed `WORKOUT_COMPLETED` / `WORKOUT_UPDATED` domain events for `ownerId`,
 * refresh training aggregates, and mark drained events processed atomically (§231, §234).
 */
export async function processPendingTrainingEvents(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: ProcessPendingTrainingEventsOptions = {},
): Promise<ProcessPendingTrainingEventsResult> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const pending = await listDomainEvents(tx, ownerId, {
      eventTypes: TRAINING_EVENT_TYPES,
      processed: 'UNPROCESSED',
      order: 'ASC',
      ...(options.limit !== undefined ? { limit: options.limit } : {}),
    });

    if (pending.length === 0) {
      return {
        processedEventIds: [],
        refreshed: false,
        aggregates: null,
      };
    }

    const now = repo.runtime.now();
    const snapshot = await computeTrainingAggregatesTx(tx, repo, ownerId);
    await persistTrainingAggregatesTx(tx, ownerId, snapshot, now);

    const processedEventIds = pending.map((event) => event.id);
    await markEventsProcessed(tx, ownerId, processedEventIds, now);

    return {
      processedEventIds,
      refreshed: true,
      aggregates: snapshot,
    };
  });
}
