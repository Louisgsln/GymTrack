import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import {
  assertValidStepCount,
  estimateCardioCalories,
  isPhoneStepTotal,
  summarizeDayActivity,
  type DayActivitySummary,
  type DayActivitySummaryOptions,
} from '../features/health/activity';
import { localDiaryDate } from '../features/nutrition/calculations';
import {
  assertValidDiaryDate,
  enumerateDateRange,
  shiftDiaryDate,
} from '../features/nutrition/diaryOperations';
import { EntityRepository } from '../repositories/entities';
import { workoutSchema } from '../types/entities';
import {
  activityEntrySchema,
  stepEntrySchema,
  type ActivityEntry,
  type ActivityType,
  type StepEntry,
} from '../types/healthProgress';
import {
  activitySourceSchema,
  type ActivitySource,
  type ExerciseCalorieEntry,
} from '../types/nutritionAdvanced';
import { DomainError } from '../utils/errors';
import { refreshDailyAggregateTx } from './dailyAggregates';
import { saveRunRecord, type RunRecord } from './runRecord';

const requestIdSchema = z.string().trim().min(1).max(160);
const externalEventIdSchema = z.string().trim().min(1).max(160);

const activityReceiptSchema = z.object({
  kind: z.literal('activity_entry'),
  entryId: z.uuid(),
});

export interface LogActivityInput {
  diaryDate: string;
  activityType: ActivityType;
  label: string;
  durationMinutes: number;
  distanceMeters?: number;
  caloriesEstimated?: number;
  useMetEstimate?: boolean;
  weightKgForEstimate?: number;
  source?: ActivitySource;
  externalEventId?: string;
  startedAt?: string;
  endedAt?: string;
  note?: string;
  requestId?: string;
  /** Opt-in, local-only GPS data. Never copy into the activity payload. */
  localRun?: RunRecord;
}

export interface UpdateActivityPatch {
  activityType?: ActivityType;
  label?: string;
  durationMinutes?: number;
  distanceMeters?: number | null;
  caloriesEstimated?: number;
  startedAt?: string | null;
  endedAt?: string | null;
  note?: string | null;
}

export interface LogStepsInput {
  diaryDate: string;
  steps: number;
  source?: ActivitySource;
  externalEventId?: string;
  caloriesEstimated?: number;
}

export interface GetDayActivitySummaryOptions extends DayActivitySummaryOptions {
  includeWorkoutLogs?: boolean;
  extraExerciseEntries?: readonly ExerciseCalorieEntry[];
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function activityOpReceiptKey(ownerId: string, requestId: string): string {
  const parsed = requestIdSchema.safeParse(requestId);
  if (!parsed.success) {
    throw new DomainError('INVALID_ACTIVITY');
  }
  return `health-op:${ownerId}:${parsed.data}`;
}

async function readSetting(
  tx: SqlConnection,
  key: string,
): Promise<string | null> {
  const row = await tx.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [key],
  );
  return row ? row.value : null;
}

async function upsertSetting(
  tx: SqlConnection,
  key: string,
  value: string,
): Promise<void> {
  await tx.run(
    'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

function assertValidTimeInterval(
  startedAt: string | undefined,
  endedAt: string | undefined,
): void {
  if (startedAt !== undefined && endedAt !== undefined) {
    const startMs = Date.parse(startedAt);
    const endMs = Date.parse(endedAt);
    if (
      !Number.isFinite(startMs) ||
      !Number.isFinite(endMs) ||
      endMs < startMs
    ) {
      throw new DomainError('INVALID_ACTIVITY');
    }
  }
}

async function queryActivitiesForDate(
  repo: EntityRepository,
  diaryDate: string,
  tx: SqlConnection,
): Promise<ActivityEntry[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM activity_entries WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [repo.ownerId, diaryDate],
  );
  return rows
    .map((row) => activityEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        (a.startedAt ?? a.createdAt).localeCompare(
          b.startedAt ?? b.createdAt,
        ) || a.id.localeCompare(b.id),
    );
}

async function queryActivitiesInRange(
  repo: EntityRepository,
  startDate: string,
  endDate: string,
  tx: SqlConnection,
): Promise<ActivityEntry[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM activity_entries WHERE owner_id = ? AND diary_date >= ? AND diary_date <= ? ORDER BY diary_date, rowid',
    [repo.ownerId, startDate, endDate],
  );
  return rows
    .map((row) => activityEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        a.diaryDate.localeCompare(b.diaryDate) ||
        (a.startedAt ?? a.createdAt).localeCompare(
          b.startedAt ?? b.createdAt,
        ) ||
        a.id.localeCompare(b.id),
    );
}

async function queryStepsForDate(
  repo: EntityRepository,
  diaryDate: string,
  tx: SqlConnection,
): Promise<StepEntry[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM step_entries WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [repo.ownerId, diaryDate],
  );
  return rows
    .map((row) => stepEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
}

/** Log a cardio or activity entry (§98–§99). Never fabricates wearable calories. */
export async function logActivity(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogActivityInput,
): Promise<ActivityEntry> {
  assertOwner(repo, ownerId);
  return db.transaction((tx) => logActivityTx(tx, repo, input));
}

/** For imports that check the schedule and existing activities in the same transaction. */
export async function logActivityTx(
  tx: SqlConnection,
  repo: EntityRepository,
  input: LogActivityInput,
): Promise<ActivityEntry> {
  const ownerId = repo.ownerId;
  assertValidDiaryDate(input.diaryDate);

  const sourceResult = activitySourceSchema.safeParse(
    input.source ?? 'MANUAL_CARDIO',
  );
  if (!sourceResult.success) {
    throw new DomainError('INVALID_ACTIVITY');
  }
  const source = sourceResult.data;

  let caloriesEstimated: number;
  if (input.caloriesEstimated !== undefined) {
    caloriesEstimated = input.caloriesEstimated;
  } else if (source === 'MANUAL_CARDIO' && input.useMetEstimate === true) {
    caloriesEstimated = estimateCardioCalories(
      input.activityType,
      input.durationMinutes,
      input.weightKgForEstimate,
    ).caloriesEstimated;
  } else {
    caloriesEstimated = 0;
  }

  assertValidTimeInterval(input.startedAt, input.endedAt);

  const receiptKey =
    input.requestId !== undefined
      ? activityOpReceiptKey(ownerId, input.requestId)
      : null;

  if (receiptKey) {
    const existing = await readSetting(tx, receiptKey);
    if (existing) {
      const parsedReceipt = activityReceiptSchema.parse(JSON.parse(existing));
      return repo.get('activity_entries', parsedReceipt.entryId, tx);
    }
  }

  const base = repo.base();
  const candidate: ActivityEntry = {
    ...base,
    diaryDate: input.diaryDate,
    activityType: input.activityType,
    label: input.label,
    durationMinutes: input.durationMinutes,
    ...(input.distanceMeters !== undefined
      ? { distanceMeters: input.distanceMeters }
      : {}),
    caloriesEstimated,
    source,
    ...(input.externalEventId !== undefined
      ? { externalEventId: input.externalEventId }
      : {}),
    ...(input.startedAt !== undefined ? { startedAt: input.startedAt } : {}),
    ...(input.endedAt !== undefined ? { endedAt: input.endedAt } : {}),
    ...(input.note !== undefined ? { note: input.note } : {}),
    deletedAt: null,
  };

  const parsed = activityEntrySchema.safeParse(candidate);
  if (!parsed.success) {
    throw new DomainError('INVALID_ACTIVITY');
  }

  const saved = await repo.save('activity_entries', parsed.data, tx);
  if (input.localRun) await saveRunRecord(tx, saved, input.localRun);

  if (receiptKey) {
    await upsertSetting(
      tx,
      receiptKey,
      JSON.stringify({ kind: 'activity_entry', entryId: saved.id }),
    );
  }

  return saved;
}

/** Update an existing live activity entry (§98–§99). */
export async function updateActivity(
  repo: EntityRepository,
  ownerId: string,
  activityId: string,
  patch: UpdateActivityPatch,
): Promise<ActivityEntry> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const existing = await repo.get('activity_entries', activityId, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }

    const nextDistance =
      patch.distanceMeters === null
        ? undefined
        : (patch.distanceMeters ?? existing.distanceMeters);
    const nextStartedAt =
      patch.startedAt === null
        ? undefined
        : (patch.startedAt ?? existing.startedAt);
    const nextEndedAt =
      patch.endedAt === null ? undefined : (patch.endedAt ?? existing.endedAt);
    const nextNote =
      patch.note === null ? undefined : (patch.note ?? existing.note);

    assertValidTimeInterval(nextStartedAt, nextEndedAt);

    const candidate: ActivityEntry = {
      id: existing.id,
      ownerId: existing.ownerId,
      revision: existing.revision,
      createdAt: existing.createdAt,
      updatedAt: existing.updatedAt,
      diaryDate: existing.diaryDate,
      activityType: patch.activityType ?? existing.activityType,
      label: patch.label ?? existing.label,
      durationMinutes: patch.durationMinutes ?? existing.durationMinutes,
      ...(nextDistance !== undefined ? { distanceMeters: nextDistance } : {}),
      caloriesEstimated: patch.caloriesEstimated ?? existing.caloriesEstimated,
      source: existing.source,
      ...(existing.externalEventId !== undefined
        ? { externalEventId: existing.externalEventId }
        : {}),
      ...(nextStartedAt !== undefined ? { startedAt: nextStartedAt } : {}),
      ...(nextEndedAt !== undefined ? { endedAt: nextEndedAt } : {}),
      ...(nextNote !== undefined ? { note: nextNote } : {}),
      deletedAt: null,
    };

    const parsed = activityEntrySchema.safeParse(candidate);
    if (!parsed.success) {
      throw new DomainError('INVALID_ACTIVITY');
    }

    return repo.save('activity_entries', parsed.data, tx);
  });
}

/** Soft-delete an activity entry (§98–§99). */
export async function deleteActivity(
  repo: EntityRepository,
  ownerId: string,
  activityId: string,
): Promise<ActivityEntry> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const existing = await repo.get('activity_entries', activityId, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    return repo.save(
      'activity_entries',
      {
        ...existing,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

/** List live activity entries for a single calendar date (§98). */
export async function listDayActivities(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<ActivityEntry[]> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);
  return queryActivitiesForDate(repo, diaryDate, repo.db);
}

/** List live activity entries across an inclusive date range (§98). */
export async function listActivitiesInRange(
  repo: EntityRepository,
  ownerId: string,
  startDate: string,
  endDate: string,
  maxDays = 90,
): Promise<ActivityEntry[]> {
  assertOwner(repo, ownerId);
  enumerateDateRange(startDate, endDate, maxDays);
  return queryActivitiesInRange(repo, startDate, endDate, repo.db);
}

/**
 * Log or upsert daily steps (§100).
 * Validates integer `0..250000` (`DomainError('INVALID_STEPS')`) and upserts/deduplicates
 * by `(ownerId, diaryDate, source, externalEventId)`. Never fabricates steps or step calories.
 */
export async function logSteps(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogStepsInput,
): Promise<StepEntry> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);
  const validSteps = assertValidStepCount(input.steps);

  const parsedSource = activitySourceSchema.safeParse(
    input.source ?? 'MANUAL_CARDIO',
  );
  if (!parsedSource.success) {
    throw new DomainError('INVALID_STEPS');
  }
  const source = parsedSource.data;

  let externalEventId: string | undefined;
  if (input.externalEventId !== undefined) {
    const parsedExt = externalEventIdSchema.safeParse(input.externalEventId);
    if (!parsedExt.success) {
      throw new DomainError('INVALID_STEPS');
    }
    externalEventId = parsedExt.data;
  }

  if (
    input.caloriesEstimated !== undefined &&
    (typeof input.caloriesEstimated !== 'number' ||
      !Number.isFinite(input.caloriesEstimated) ||
      input.caloriesEstimated < 0 ||
      input.caloriesEstimated > 25000)
  ) {
    throw new DomainError('INVALID_STEPS');
  }

  return db.transaction(async (tx) => {
    const existingForDate = await queryStepsForDate(repo, input.diaryDate, tx);
    const existing = existingForDate.find(
      (entry) =>
        entry.source === source &&
        (entry.externalEventId ?? undefined) === externalEventId,
    );

    const base = existing
      ? {
          id: existing.id,
          ownerId: existing.ownerId,
          revision: existing.revision,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        }
      : repo.base();

    const candidate: StepEntry = {
      ...base,
      diaryDate: input.diaryDate,
      steps: validSteps,
      source,
      ...(externalEventId !== undefined ? { externalEventId } : {}),
      ...(input.caloriesEstimated !== undefined
        ? { caloriesEstimated: input.caloriesEstimated }
        : {}),
      deletedAt: null,
    };

    const parsed = stepEntrySchema.safeParse(candidate);
    if (!parsed.success) {
      throw new DomainError('INVALID_STEPS');
    }

    return repo.save('step_entries', parsed.data, tx);
  });
}

/** Soft-delete a step entry (§100). */
export async function deleteStepEntry(
  repo: EntityRepository,
  ownerId: string,
  stepEntryId: string,
): Promise<StepEntry> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const existing = await repo.get('step_entries', stepEntryId, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    const deletedAt = repo.runtime.now();
    const deleted = await repo.save(
      'step_entries',
      {
        ...existing,
        deletedAt,
      },
      tx,
    );
    if (existing.source === 'GARMIN' || isPhoneStepTotal(existing)) {
      // Another device may have synced a copy with a different SQLite ID.
      // Removing the daily total must not reveal that duplicate.
      const entries = await queryStepsForDate(repo, existing.diaryDate, tx);
      for (const entry of entries) {
        if (
          entry.source === existing.source &&
          (entry.source === 'GARMIN' || isPhoneStepTotal(entry))
        ) {
          await repo.save('step_entries', { ...entry, deletedAt }, tx);
        }
      }
      await refreshDailyAggregateTx(tx, repo, existing.diaryDate);
    }
    return deleted;
  });
}

/** List live step entries for `diaryDate` (§100). */
export async function listDaySteps(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<StepEntry[]> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);
  return queryStepsForDate(repo, diaryDate, repo.db);
}

/**
 * Compute daily activity summary with §90 anti-double-counting deduplication
 * (including logged `workouts` with `caloriesKcal > 0` by default) and §101 calorie adjustment bonus.
 */
export async function getDayActivitySummary(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
  options: GetDayActivitySummaryOptions = {},
): Promise<DayActivitySummary> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  const minStart = `${shiftDiaryDate(diaryDate, -1)}T00:00:00`;
  const maxStart = `${shiftDiaryDate(diaryDate, 1)}T23:59:59.999Z`;
  const [activities, stepsEntries, workoutRows] = await Promise.all([
    queryActivitiesForDate(repo, diaryDate, repo.db),
    queryStepsForDate(repo, diaryDate, repo.db),
    options.includeWorkoutLogs === false
      ? Promise.resolve([])
      : repo.db.all<{ payload: string }>(
          'SELECT payload FROM workouts WHERE owner_id = ? AND started_at >= ? AND started_at <= ? ORDER BY rowid',
          [ownerId, minStart, maxStart],
        ),
  ]);
  const workouts = workoutRows.map((row) =>
    workoutSchema.parse(JSON.parse(row.payload)),
  );

  const workoutExerciseEntries: ExerciseCalorieEntry[] = workouts
    .filter(
      (workout) =>
        (workout.status === 'ACTIVE' || workout.status === 'FINISHED') &&
        localDiaryDate(new Date(workout.startedAt)) === diaryDate &&
        typeof workout.caloriesKcal === 'number' &&
        Number.isFinite(workout.caloriesKcal) &&
        workout.caloriesKcal > 0,
    )
    .map((workout) => ({
      id: workout.id,
      source: 'WORKOUT_LOG' as const,
      externalEventId: workout.id,
      diaryDate,
      calories: workout.caloriesKcal!,
      startedAt: workout.startedAt,
      ...(workout.finishedAt ? { endedAt: workout.finishedAt } : {}),
      label: workout.title,
    }));

  const extraExerciseEntries = [
    ...workoutExerciseEntries,
    ...(options.extraExerciseEntries ?? []),
  ];

  return summarizeDayActivity(diaryDate, activities, stepsEntries, {
    exerciseCalorieMode: options.exerciseCalorieMode,
    exerciseCaloriePercent: options.exerciseCaloriePercent,
    baseCalories: options.baseCalories,
    activitySourcePriority: options.activitySourcePriority,
    extraExerciseEntries,
  });
}
