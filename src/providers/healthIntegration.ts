import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import {
  activitiesAndStepsToExerciseEntries,
  assertValidStepCount,
  isPhoneStepTotal,
  phoneStepsEventId,
} from '../features/health/activity';
import { localDiaryDate } from '../features/nutrition/calculations';
import { assertValidDiaryDate } from '../features/nutrition/diaryOperations';
import {
  ACTIVITY_SOURCE_PRIORITY,
  applyExerciseCalorieSetting,
  deduplicateExerciseCalories,
  type DeduplicatedExerciseEntry,
} from '../features/nutrition/goals';
import { EntityRepository } from '../repositories/entities';
import {
  activityAdjustmentSchema,
  healthConnectionSchema,
  type ActivityAdjustment,
  type HealthConnection,
} from '../types/ecosystemPlatform';
import {
  activityEntrySchema,
  activityTypeSchema,
  stepEntrySchema,
  type ActivityEntry,
  type ActivityType,
  type StepEntry,
} from '../types/healthProgress';
import type {
  ActivitySource,
  ExerciseCalorieEntry,
  ExerciseCalorieMode,
} from '../types/nutritionAdvanced';
import { DomainError } from '../utils/errors';

export type NativeHealthPlatformProviderId = 'APPLE_HEALTH' | 'HEALTH_CONNECT';

export const DEFAULT_NATIVE_HEALTH_SCOPES: Record<
  NativeHealthPlatformProviderId,
  readonly string[]
> = {
  APPLE_HEALTH: ['workouts.read', 'steps.read', 'active_energy.read'],
  HEALTH_CONNECT: ['ExerciseSession.READ', 'Steps.READ', 'ActiveCalories.READ'],
};

export interface HealthPlatformAvailability {
  available: boolean;
  status: 'AVAILABLE' | 'UNAVAILABLE';
  reason?: string;
}

export interface HealthPermissionResult {
  status: 'GRANTED' | 'DENIED' | 'UNAVAILABLE';
  grantedScopes: string[];
  deniedScopes: string[];
  reason?: string;
}

export interface ExternalHealthWorkout {
  externalEventId: string;
  diaryDate: string;
  activityType: ActivityType;
  label: string;
  durationMinutes: number;
  distanceMeters?: number;
  caloriesEstimated: number;
  startedAt?: string;
  endedAt?: string;
  note?: string;
}

export interface HealthWorkoutFetchResult {
  status: 'OK' | 'UNAVAILABLE' | 'PERMISSION_DENIED' | 'ERROR';
  workouts: ExternalHealthWorkout[];
  reason?: string;
}

export interface HealthStepsFetchResult {
  status: 'OK' | 'UNAVAILABLE' | 'PERMISSION_DENIED' | 'ERROR';
  steps: number | null;
  externalEventId?: string;
  caloriesEstimated?: number;
  reason?: string;
}

export interface WorkoutWritePayload {
  workoutId: string;
  title: string;
  startedAt: string;
  finishedAt: string;
  durationMinutes: number;
  caloriesKcal?: number;
}

export interface HealthWorkoutWriteResult {
  status: 'OK' | 'UNAVAILABLE' | 'PERMISSION_DENIED' | 'ERROR';
  externalEventId?: string;
  reason?: string;
}

/**
 * Native health platform adapter contract (§151–§152).
 * Implementations must never fabricate sensor data when the native SDK is unavailable.
 */
export interface HealthPlatformAdapter {
  readonly provider: NativeHealthPlatformProviderId;
  isAvailable(): Promise<HealthPlatformAvailability>;
  requestPermissions(
    scopes: readonly string[],
  ): Promise<HealthPermissionResult>;
  fetchExternalWorkouts(sinceIso: string): Promise<HealthWorkoutFetchResult>;
  fetchDailySteps(diaryDate: string): Promise<HealthStepsFetchResult>;
  writeWorkout?(
    workout: WorkoutWritePayload,
  ): Promise<HealthWorkoutWriteResult>;
}

const externalHealthWorkoutSchema = z.object({
  externalEventId: z.string().trim().min(1).max(160),
  diaryDate: z.iso.date(),
  activityType: activityTypeSchema,
  label: z.string().trim().min(1).max(160),
  durationMinutes: z.number().finite().positive().max(1440),
  distanceMeters: z.number().finite().nonnegative().max(500_000).optional(),
  caloriesEstimated: z.number().finite().nonnegative().max(25_000),
  startedAt: z.iso.datetime().optional(),
  endedAt: z.iso.datetime().optional(),
  note: z.string().max(1000).optional(),
});

const externalEventIdSchema = z.string().trim().min(1).max(160);

/**
 * Honest default Apple HealthKit adapter for non-iOS / unconfigured runtimes (§151).
 * Always returns `UNAVAILABLE` with zero fake sensor data.
 */
export class UnconfiguredAppleHealthAdapter implements HealthPlatformAdapter {
  readonly provider = 'APPLE_HEALTH' as const;
  private readonly reason: string;

  constructor(
    reason = 'Apple HealthKit native module is unavailable in this runtime.',
  ) {
    this.reason = reason;
  }

  async isAvailable(): Promise<HealthPlatformAvailability> {
    return {
      available: false,
      status: 'UNAVAILABLE',
      reason: this.reason,
    };
  }

  async requestPermissions(
    scopes: readonly string[],
  ): Promise<HealthPermissionResult> {
    return {
      status: 'UNAVAILABLE',
      grantedScopes: [],
      deniedScopes: [...scopes],
      reason: this.reason,
    };
  }

  async fetchExternalWorkouts(
    _sinceIso: string,
  ): Promise<HealthWorkoutFetchResult> {
    return {
      status: 'UNAVAILABLE',
      workouts: [],
      reason: this.reason,
    };
  }

  async fetchDailySteps(_diaryDate: string): Promise<HealthStepsFetchResult> {
    return {
      status: 'UNAVAILABLE',
      steps: null,
      reason: this.reason,
    };
  }

  async writeWorkout(
    _workout: WorkoutWritePayload,
  ): Promise<HealthWorkoutWriteResult> {
    return {
      status: 'UNAVAILABLE',
      reason: this.reason,
    };
  }
}

/**
 * Honest default Android Health Connect adapter for non-Android / unconfigured runtimes (§152).
 * Always returns `UNAVAILABLE` with zero fake sensor data.
 */
export class UnconfiguredHealthConnectAdapter implements HealthPlatformAdapter {
  readonly provider = 'HEALTH_CONNECT' as const;
  private readonly reason: string;

  constructor(
    reason = 'Android Health Connect native module is unavailable in this runtime.',
  ) {
    this.reason = reason;
  }

  async isAvailable(): Promise<HealthPlatformAvailability> {
    return {
      available: false,
      status: 'UNAVAILABLE',
      reason: this.reason,
    };
  }

  async requestPermissions(
    scopes: readonly string[],
  ): Promise<HealthPermissionResult> {
    return {
      status: 'UNAVAILABLE',
      grantedScopes: [],
      deniedScopes: [...scopes],
      reason: this.reason,
    };
  }

  async fetchExternalWorkouts(
    _sinceIso: string,
  ): Promise<HealthWorkoutFetchResult> {
    return {
      status: 'UNAVAILABLE',
      workouts: [],
      reason: this.reason,
    };
  }

  async fetchDailySteps(_diaryDate: string): Promise<HealthStepsFetchResult> {
    return {
      status: 'UNAVAILABLE',
      steps: null,
      reason: this.reason,
    };
  }

  async writeWorkout(
    _workout: WorkoutWritePayload,
  ): Promise<HealthWorkoutWriteResult> {
    return {
      status: 'UNAVAILABLE',
      reason: this.reason,
    };
  }
}

export const unconfiguredAppleHealthAdapter =
  new UnconfiguredAppleHealthAdapter();
export const unconfiguredHealthConnectAdapter =
  new UnconfiguredHealthConnectAdapter();

export interface SyncHealthPlatformOptions {
  adapter: HealthPlatformAdapter;
  diaryDate: string;
  sinceIso?: string;
  baseCalories?: number;
  exerciseCalorieMode?: ExerciseCalorieMode;
  exerciseCaloriePercent?: number;
  activitySourcePriority?: readonly ActivitySource[];
}

export interface SyncHealthPlatformResult {
  status: 'OK' | 'UNAVAILABLE' | 'PERMISSION_DENIED' | 'ERROR';
  provider: NativeHealthPlatformProviderId;
  diaryDate: string;
  importedActivities: ActivityEntry[];
  skippedDuplicateActivities: number;
  stepEntry: StepEntry | null;
  adjustment: ActivityAdjustment | null;
  connection: HealthConnection | null;
  acceptedEntries: ExerciseCalorieEntry[];
  deduplicatedEntries: DeduplicatedExerciseEntry[];
  totalRawCalories: number;
  deduplicatedCalories: number;
  appliedBonusCalories: number;
  reason?: string;
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function round2(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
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

async function queryActivitiesForSource(
  repo: EntityRepository,
  source: ActivitySource,
  tx: SqlConnection,
): Promise<ActivityEntry[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM activity_entries WHERE owner_id = ? AND source = ? ORDER BY rowid',
    [repo.ownerId, source],
  );
  return rows
    .map((row) => activityEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt);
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
    .filter((entry) => !entry.deletedAt);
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
    .filter((entry) => !entry.deletedAt);
}

async function queryAdjustmentsForDate(
  repo: EntityRepository,
  diaryDate: string,
  tx: SqlConnection,
): Promise<ActivityAdjustment[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM activity_adjustments WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [repo.ownerId, diaryDate],
  );
  return rows
    .map((row) => activityAdjustmentSchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt);
}

function emptyFailureResult(
  status: 'UNAVAILABLE' | 'PERMISSION_DENIED' | 'ERROR',
  provider: NativeHealthPlatformProviderId,
  diaryDate: string,
  reason?: string,
): SyncHealthPlatformResult {
  return {
    status,
    provider,
    diaryDate,
    importedActivities: [],
    skippedDuplicateActivities: 0,
    stepEntry: null,
    adjustment: null,
    connection: null,
    acceptedEntries: [],
    deduplicatedEntries: [],
    totalRawCalories: 0,
    deduplicatedCalories: 0,
    appliedBonusCalories: 0,
    ...(reason !== undefined ? { reason } : {}),
  };
}

/**
 * Sync workouts & daily steps from Apple Health / Health Connect (§151–§152, §216).
 * - Returns `UNAVAILABLE` cleanly without fabricating data when the adapter is unavailable.
 * - Imports external workouts & steps idempotently by `(ownerId, source, externalEventId)`.
 * - Runs `deduplicateExerciseCalories` against existing local `workouts` + `activity_entries`
 *   so overlapping calories are NEVER double-counted.
 * - Records an atomic `activity_adjustments` audit row and updates `health_connections.lastSyncedAt`.
 */
export async function syncHealthPlatformData(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: SyncHealthPlatformOptions,
): Promise<SyncHealthPlatformResult> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(options.diaryDate);

  const { adapter, diaryDate } = options;
  const exerciseCalorieMode: ExerciseCalorieMode =
    options.exerciseCalorieMode ?? 'OFF';

  const availability = await adapter.isAvailable();
  if (!availability.available || availability.status === 'UNAVAILABLE') {
    return emptyFailureResult(
      'UNAVAILABLE',
      adapter.provider,
      diaryDate,
      availability.reason,
    );
  }

  const sinceIso = options.sinceIso ?? `${diaryDate}T00:00:00.000Z`;
  const [workoutsResult, stepsResult] = await Promise.all([
    adapter.fetchExternalWorkouts(sinceIso),
    adapter.fetchDailySteps(diaryDate),
  ]);

  if (
    workoutsResult.status === 'UNAVAILABLE' &&
    stepsResult.status === 'UNAVAILABLE'
  ) {
    return emptyFailureResult(
      'UNAVAILABLE',
      adapter.provider,
      diaryDate,
      workoutsResult.reason ?? stepsResult.reason,
    );
  }

  if (
    workoutsResult.status === 'PERMISSION_DENIED' &&
    stepsResult.status === 'PERMISSION_DENIED'
  ) {
    return emptyFailureResult(
      'PERMISSION_DENIED',
      adapter.provider,
      diaryDate,
      workoutsResult.reason ?? stepsResult.reason,
    );
  }

  if (workoutsResult.status === 'ERROR' && stepsResult.status === 'ERROR') {
    return emptyFailureResult(
      'ERROR',
      adapter.provider,
      diaryDate,
      workoutsResult.reason ?? stepsResult.reason,
    );
  }

  const validatedWorkouts: ExternalHealthWorkout[] = [];
  if (workoutsResult.status === 'OK') {
    for (const rawWorkout of workoutsResult.workouts) {
      const parsed = externalHealthWorkoutSchema.safeParse(rawWorkout);
      if (!parsed.success) {
        throw new DomainError('INVALID_ACTIVITY');
      }
      assertValidDiaryDate(parsed.data.diaryDate);
      assertValidTimeInterval(parsed.data.startedAt, parsed.data.endedAt);
      validatedWorkouts.push(parsed.data);
    }
  }

  let validatedSteps: {
    steps: number;
    externalEventId: string;
    caloriesEstimated?: number;
  } | null = null;
  if (stepsResult.status === 'OK' && stepsResult.steps !== null) {
    const validSteps = assertValidStepCount(stepsResult.steps);
    const extIdRaw =
      stepsResult.externalEventId ??
      phoneStepsEventId(adapter.provider, diaryDate);
    const parsedExt = externalEventIdSchema.safeParse(extIdRaw);
    if (!parsedExt.success) {
      throw new DomainError('INVALID_STEPS');
    }
    if (
      stepsResult.caloriesEstimated !== undefined &&
      (!Number.isFinite(stepsResult.caloriesEstimated) ||
        stepsResult.caloriesEstimated < 0 ||
        stepsResult.caloriesEstimated > 25_000)
    ) {
      throw new DomainError('INVALID_STEPS');
    }
    validatedSteps = {
      steps: validSteps,
      externalEventId: parsedExt.data,
      ...(stepsResult.caloriesEstimated !== undefined
        ? { caloriesEstimated: stepsResult.caloriesEstimated }
        : {}),
    };
  }

  return db.transaction(async (tx) => {
    // 1. Idempotent workout import keyed by (ownerId, source, externalEventId)
    const existingSourceActivities = await queryActivitiesForSource(
      repo,
      adapter.provider,
      tx,
    );
    const seenExternalIds = new Set<string>(
      existingSourceActivities
        .map((entry) => entry.externalEventId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    );

    const importedActivities: ActivityEntry[] = [];
    let skippedDuplicateActivities = 0;

    for (const extWorkout of validatedWorkouts) {
      if (seenExternalIds.has(extWorkout.externalEventId)) {
        skippedDuplicateActivities += 1;
        continue;
      }

      const candidate: ActivityEntry = {
        ...repo.base(),
        diaryDate: extWorkout.diaryDate,
        activityType: extWorkout.activityType,
        label: extWorkout.label,
        durationMinutes: extWorkout.durationMinutes,
        ...(extWorkout.distanceMeters !== undefined
          ? { distanceMeters: extWorkout.distanceMeters }
          : {}),
        caloriesEstimated: extWorkout.caloriesEstimated,
        source: adapter.provider,
        externalEventId: extWorkout.externalEventId,
        ...(extWorkout.startedAt !== undefined
          ? { startedAt: extWorkout.startedAt }
          : {}),
        ...(extWorkout.endedAt !== undefined
          ? { endedAt: extWorkout.endedAt }
          : {}),
        ...(extWorkout.note !== undefined ? { note: extWorkout.note } : {}),
        deletedAt: null,
      };
      const parsedActivity = activityEntrySchema.safeParse(candidate);
      if (!parsedActivity.success) {
        throw new DomainError('INVALID_ACTIVITY');
      }
      const saved = await repo.save(
        'activity_entries',
        parsedActivity.data,
        tx,
      );
      importedActivities.push(saved);
      seenExternalIds.add(extWorkout.externalEventId);
    }

    // 2. Idempotent daily steps upsert keyed by (ownerId, source, externalEventId)
    let stepEntry: StepEntry | null = null;
    if (validatedSteps) {
      const existingSteps = await queryStepsForDate(repo, diaryDate, tx);
      const matchingStep = existingSteps.find(
        (entry) =>
          entry.source === adapter.provider &&
          (entry.externalEventId === validatedSteps.externalEventId ||
            (validatedSteps.externalEventId ===
              phoneStepsEventId(adapter.provider, diaryDate) &&
              isPhoneStepTotal(entry))),
      );

      if (
        matchingStep &&
        matchingStep.steps === validatedSteps.steps &&
        matchingStep.caloriesEstimated === validatedSteps.caloriesEstimated
      ) {
        stepEntry = matchingStep;
      } else {
        const base = matchingStep
          ? {
              id: matchingStep.id,
              ownerId: matchingStep.ownerId,
              revision: matchingStep.revision,
              createdAt: matchingStep.createdAt,
              updatedAt: matchingStep.updatedAt,
            }
          : repo.base();
        const candidate: StepEntry = {
          ...base,
          diaryDate,
          steps: validatedSteps.steps,
          source: adapter.provider,
          externalEventId: validatedSteps.externalEventId,
          ...(validatedSteps.caloriesEstimated !== undefined
            ? { caloriesEstimated: validatedSteps.caloriesEstimated }
            : {}),
          deletedAt: null,
        };
        const parsedStep = stepEntrySchema.safeParse(candidate);
        if (!parsedStep.success) {
          throw new DomainError('INVALID_STEPS');
        }
        stepEntry = await repo.save('step_entries', parsedStep.data, tx);
      }
    }

    // 3. Anti-double-counting calorie deduplication across local workouts + activity_entries + steps
    const [dayActivities, daySteps, workouts] = await Promise.all([
      queryActivitiesForDate(repo, diaryDate, tx),
      queryStepsForDate(repo, diaryDate, tx),
      repo.list('workouts', tx),
    ]);

    const workoutEntries: ExerciseCalorieEntry[] = workouts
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

    const bridgedActivities = activitiesAndStepsToExerciseEntries(
      dayActivities,
      daySteps,
    );
    const allExerciseEntries: ExerciseCalorieEntry[] = [
      ...workoutEntries,
      ...bridgedActivities,
    ];

    const totalRawCalories = round2(
      allExerciseEntries.reduce((sum, entry) => sum + entry.calories, 0),
    );
    const dedup = deduplicateExerciseCalories(
      allExerciseEntries,
      options.activitySourcePriority ?? ACTIVITY_SOURCE_PRIORITY,
    );
    const resolvedBaseCalories =
      typeof options.baseCalories === 'number' &&
      Number.isFinite(options.baseCalories) &&
      options.baseCalories > 0
        ? options.baseCalories
        : 2000;
    const calorieAdj = applyExerciseCalorieSetting(
      resolvedBaseCalories,
      dedup.totalExerciseCalories,
      exerciseCalorieMode,
      options.exerciseCaloriePercent,
    );

    // 4. Atomic activity_adjustments audit row
    const adjustmentExternalId = `sync:${adapter.provider}:${diaryDate}`;
    const existingAdjustments = await queryAdjustmentsForDate(
      repo,
      diaryDate,
      tx,
    );
    const existingAdjustment = existingAdjustments.find(
      (adj) =>
        adj.source === adapter.provider &&
        adj.externalEventId === adjustmentExternalId,
    );

    const adjBase = existingAdjustment
      ? {
          id: existingAdjustment.id,
          ownerId: existingAdjustment.ownerId,
          revision: existingAdjustment.revision,
          createdAt: existingAdjustment.createdAt,
          updatedAt: existingAdjustment.updatedAt,
        }
      : repo.base();

    const reasonText =
      `provider=${adapter.provider}; imported=${importedActivities.length}; ` +
      `skipped=${skippedDuplicateActivities}; deduplicated=${dedup.deduplicated.length}; ` +
      `mode=${calorieAdj.mode}; percent=${calorieAdj.appliedPercent}`;

    const adjustmentCandidate: ActivityAdjustment = {
      ...adjBase,
      diaryDate,
      source: adapter.provider,
      externalEventId: adjustmentExternalId,
      rawCalories: totalRawCalories,
      deduplicatedCalories: dedup.totalExerciseCalories,
      appliedBonusCalories: calorieAdj.exerciseCaloriesAdded,
      reason: reasonText,
      deletedAt: null,
    };
    const parsedAdjustment =
      activityAdjustmentSchema.parse(adjustmentCandidate);
    const adjustment = await repo.save(
      'activity_adjustments',
      parsedAdjustment,
      tx,
    );

    // 5. Atomic health_connections.lastSyncedAt update (always shareNutritionDefault: false, zero OAuth tokens)
    const now = repo.runtime.now();
    const existingConnections = await repo.list('health_connections', tx);
    const activeConnection = existingConnections.find(
      (conn) => !conn.deletedAt && conn.provider === adapter.provider,
    );

    const connectionCandidate: HealthConnection = activeConnection
      ? {
          id: activeConnection.id,
          ownerId: activeConnection.ownerId,
          revision: activeConnection.revision,
          createdAt: activeConnection.createdAt,
          updatedAt: activeConnection.updatedAt,
          provider: activeConnection.provider,
          status: 'CONNECTED',
          scopes: [...activeConnection.scopes],
          shareNutritionDefault: false,
          lastSyncedAt: now,
          ...(activeConnection.externalAccountLabel !== undefined
            ? { externalAccountLabel: activeConnection.externalAccountLabel }
            : {}),
          deletedAt: null,
        }
      : {
          ...repo.base(),
          provider: adapter.provider,
          status: 'CONNECTED',
          scopes: [...DEFAULT_NATIVE_HEALTH_SCOPES[adapter.provider]],
          shareNutritionDefault: false,
          lastSyncedAt: now,
          deletedAt: null,
        };

    const parsedConnection = healthConnectionSchema.parse(connectionCandidate);
    const connection = await repo.save(
      'health_connections',
      parsedConnection,
      tx,
    );

    return {
      status: 'OK',
      provider: adapter.provider,
      diaryDate,
      importedActivities,
      skippedDuplicateActivities,
      stepEntry,
      adjustment,
      connection,
      acceptedEntries: dedup.accepted,
      deduplicatedEntries: dedup.deduplicated,
      totalRawCalories,
      deduplicatedCalories: dedup.totalExerciseCalories,
      appliedBonusCalories: calorieAdj.exerciseCaloriesAdded,
    };
  });
}

/** List live deduplicated `activity_adjustments` audit rows for `ownerId`, optionally filtered by `diaryDate`. */
export async function listActivityAdjustments(
  repo: EntityRepository,
  ownerId: string,
  diaryDate?: string,
): Promise<ActivityAdjustment[]> {
  assertOwner(repo, ownerId);
  if (diaryDate !== undefined) {
    assertValidDiaryDate(diaryDate);
    return queryAdjustmentsForDate(repo, diaryDate, repo.db);
  }
  const all = await repo.list('activity_adjustments');
  return all
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        b.diaryDate.localeCompare(a.diaryDate) ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        a.id.localeCompare(b.id),
    );
}
