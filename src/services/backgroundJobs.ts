import { z } from 'zod';
import type { Database } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  BACKGROUND_JOB_TYPES,
  backgroundJobRecordSchema,
  backgroundJobStatusSchema,
  backgroundJobTypeSchema,
  type BackgroundJobRecord,
  type BackgroundJobStatus,
  type BackgroundJobType,
} from '../types/ecosystemPlatform';
import { DomainError } from '../utils/errors';
import { rebuildAllDailyAggregates } from './dailyAggregates';
import { purgeExpiredCache } from './foodCache';
import {
  getLoggingReminderPrefs,
  planLoggingReminders,
  type LoggingReminderService,
} from './loggingReminders';
import { purgeExpiredTempAiImages } from './mealScan';
import {
  getMedicationPrefs,
  planMedicationReminders,
} from './medicationTracking';
import type { RestNotifications } from './restNotifications';
import { readRestSettings } from './restTimer';
import { recomputeTrainingAggregates } from './trainingAggregates';

// ---------------------------------------------------------------------------
// Background Maintenance Jobs (§232 — Local-Only `background_jobs` Table)
// ---------------------------------------------------------------------------

export interface EnqueueBackgroundJobInput {
  jobType: BackgroundJobType;
  scheduledAt?: string;
  payload?: Record<string, unknown>;
  id?: string;
}

export interface ListBackgroundJobsOptions {
  status?: BackgroundJobStatus;
  jobType?: BackgroundJobType;
  limit?: number;
}

export interface BackgroundJobExecutionContext {
  db: Database;
  repo: EntityRepository;
  ownerId: string;
  job: BackgroundJobRecord;
  nowIso: string;
}

export type BackgroundJobHandler = (
  ctx: BackgroundJobExecutionContext,
) => Promise<Record<string, unknown> | void>;

export type BackgroundJobHandlers = Partial<
  Record<BackgroundJobType, BackgroundJobHandler>
>;

export interface BackgroundJobExecutionItem {
  jobId: string;
  jobType: BackgroundJobType;
  outcome: 'SUCCEEDED' | 'FAILED';
  status: 'COMPLETED' | 'FAILED';
  attempts: number;
  lastError: string | null;
  details: Record<string, unknown>;
}

export interface RunBackgroundJobsOptions {
  nowIso?: string;
  limit?: number;
  includeFailedRetry?: boolean;
  maxAttempts?: number;
}

export interface RunBackgroundJobsResult {
  processed: number;
  succeeded: number;
  failed: number;
  results: BackgroundJobExecutionItem[];
}

interface RawBackgroundJobRow {
  id: string;
  owner_id: string;
  job_type: string;
  status: string;
  scheduled_at: string;
  started_at: string | null;
  finished_at: string | null;
  attempts: number;
  last_error: string | null;
  payload: string;
}

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.iso.datetime();

function generateUuid(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function parseJobRow(row: RawBackgroundJobRow): BackgroundJobRecord {
  let parsedPayload: Record<string, unknown> = {};
  try {
    const raw = JSON.parse(row.payload);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      parsedPayload = raw as Record<string, unknown>;
    }
  } catch {
    parsedPayload = {};
  }

  return backgroundJobRecordSchema.parse({
    id: row.id,
    owner_id: row.owner_id,
    job_type: row.job_type,
    status: row.status,
    scheduled_at: row.scheduled_at,
    started_at: row.started_at,
    finished_at: row.finished_at,
    attempts: row.attempts,
    last_error: row.last_error,
    payload: parsedPayload,
  });
}

function sanitizeJobError(error: unknown): string {
  if (error instanceof DomainError) {
    return error.code;
  }
  const raw =
    error instanceof Error
      ? error.message || error.name
      : typeof error === 'string'
        ? error
        : 'BACKGROUND_JOB_FAILED';
  return raw.slice(0, 1000);
}

/**
 * Enqueue a local-only maintenance job into `background_jobs` (§232).
 * NEVER writes to `sync_queue`.
 */
export async function enqueueBackgroundJob(
  db: Database,
  ownerId: string,
  input: EnqueueBackgroundJobInput,
): Promise<BackgroundJobRecord> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const jobType = backgroundJobTypeSchema.parse(input.jobType);
  const scheduledAt = input.scheduledAt
    ? isoDatetimeSchema.parse(input.scheduledAt)
    : new Date().toISOString();
  const payload = input.payload ?? {};
  const id = input.id ? uuidSchema.parse(input.id) : generateUuid();

  const record = backgroundJobRecordSchema.parse({
    id,
    owner_id: validOwnerId,
    job_type: jobType,
    status: 'PENDING',
    scheduled_at: scheduledAt,
    started_at: null,
    finished_at: null,
    attempts: 0,
    last_error: null,
    payload,
  });

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO background_jobs(
        id, owner_id, job_type, status, scheduled_at,
        started_at, finished_at, attempts, last_error, payload
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        record.id,
        record.owner_id,
        record.job_type,
        record.status,
        record.scheduled_at,
        record.started_at,
        record.finished_at,
        record.attempts,
        record.last_error,
        JSON.stringify(record.payload),
      ],
    );
  });

  return record;
}

export async function listBackgroundJobs(
  db: Database,
  ownerId: string,
  options: ListBackgroundJobsOptions = {},
): Promise<BackgroundJobRecord[]> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const limit = Math.max(1, Math.min(200, options.limit ?? 50));

  const clauses = ['owner_id = ?'];
  const params: (string | number)[] = [validOwnerId];

  if (options.status) {
    clauses.push('status = ?');
    params.push(backgroundJobStatusSchema.parse(options.status));
  }
  if (options.jobType) {
    clauses.push('job_type = ?');
    params.push(backgroundJobTypeSchema.parse(options.jobType));
  }
  params.push(limit);

  const rows = await db.all<RawBackgroundJobRow>(
    `SELECT id, owner_id, job_type, status, scheduled_at, started_at, finished_at, attempts, last_error, payload
     FROM background_jobs
     WHERE ${clauses.join(' AND ')}
     ORDER BY scheduled_at ASC, id ASC
     LIMIT ?`,
    params,
  );

  return rows.map(parseJobRow);
}

async function compactSyncQueueForOwner(
  db: Database,
  ownerId: string,
): Promise<{ removedSynced: number; removedSuperseded: number }> {
  return db.transaction(async (tx) => {
    const syncedCountRow = await tx.first<{ cnt: number }>(
      `SELECT COUNT(*) AS cnt FROM sync_queue WHERE owner_id = ? AND status = 'SYNCED'`,
      [ownerId],
    );
    const removedSynced = syncedCountRow?.cnt ?? 0;
    if (removedSynced > 0) {
      await tx.run(
        `DELETE FROM sync_queue WHERE owner_id = ? AND status = 'SYNCED'`,
        [ownerId],
      );
    }

    const pendingRows = await tx.all<{
      operation_id: string;
      entity_type: string;
      entity_id: string;
      base_revision: number;
    }>(
      `SELECT operation_id, entity_type, entity_id, base_revision
       FROM sync_queue
       WHERE owner_id = ? AND status = 'PENDING'
       ORDER BY entity_type ASC, entity_id ASC, base_revision DESC, created_at DESC`,
      [ownerId],
    );

    const keptKeys = new Set<string>();
    let removedSuperseded = 0;
    for (const row of pendingRows) {
      const key = `${row.entity_type}:${row.entity_id}`;
      if (keptKeys.has(key)) {
        await tx.run(
          'DELETE FROM sync_queue WHERE operation_id = ? AND owner_id = ?',
          [row.operation_id, ownerId],
        );
        removedSuperseded += 1;
      } else {
        keptKeys.add(key);
      }
    }

    return { removedSynced, removedSuperseded };
  });
}

async function runDefaultBackgroundJob(
  ctx: BackgroundJobExecutionContext,
): Promise<Record<string, unknown>> {
  switch (ctx.job.job_type) {
    case 'REBUILD_DAILY_AGGREGATES': {
      const rebuilt = await rebuildAllDailyAggregates(
        ctx.db,
        ctx.repo,
        ctx.ownerId,
      );
      return { rebuiltDates: rebuilt.length };
    }
    case 'REBUILD_TRAINING_AGGREGATES': {
      const snapshot = await recomputeTrainingAggregates(
        ctx.db,
        ctx.repo,
        ctx.ownerId,
      );
      return {
        completedWorkouts: snapshot.userSummary.completedWorkouts,
        exerciseCount: Object.keys(snapshot.exerciseSummaries).length,
      };
    }
    case 'PURGE_TEMP_AI_IMAGES': {
      const purged = await purgeExpiredTempAiImages(
        ctx.db,
        ctx.ownerId,
        ctx.nowIso,
      );
      return { purgedCount: purged.purgedCount };
    }
    case 'PURGE_EXPIRED_FOOD_CACHE': {
      const purgedCount = await purgeExpiredCache(ctx.db, ctx.nowIso);
      return { purgedCount };
    }
    case 'COMPACT_SYNC_QUEUE': {
      return compactSyncQueueForOwner(ctx.db, ctx.ownerId);
    }
    case 'SYNC_HEALTH_INTEGRATIONS': {
      const connections = (
        await ctx.repo.list('health_connections', ctx.db)
      ).filter((c) => !c.deletedAt && c.status === 'CONNECTED');
      return {
        connectedProviders: connections.length,
        status: connections.length > 0 ? 'NO_NATIVE_ADAPTER' : 'NO_CONNECTIONS',
      };
    }
  }
}

/**
 * Execute pending (and optionally retryable failed) background jobs for `ownerId`,
 * tracking `attempts`, `started_at`, `finished_at`, `last_error`, and final `COMPLETED | FAILED`
 * state in `background_jobs` (§232).
 */
export async function runPendingBackgroundJobs(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  handlers: BackgroundJobHandlers = {},
  options: RunBackgroundJobsOptions = {},
): Promise<RunBackgroundJobsResult> {
  const validOwnerId = uuidSchema.parse(ownerId);
  if (repo.ownerId !== validOwnerId) {
    throw new DomainError('NOT_FOUND');
  }
  const nowIso = options.nowIso
    ? isoDatetimeSchema.parse(options.nowIso)
    : repo.runtime.now();
  const limit = Math.max(1, Math.min(100, options.limit ?? 25));
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);

  const dueRows = options.includeFailedRetry
    ? await db.all<RawBackgroundJobRow>(
        `SELECT id, owner_id, job_type, status, scheduled_at, started_at, finished_at, attempts, last_error, payload
         FROM background_jobs
         WHERE owner_id = ?
           AND scheduled_at <= ?
           AND (status = 'PENDING' OR (status = 'FAILED' AND attempts < ?))
         ORDER BY scheduled_at ASC, id ASC
         LIMIT ?`,
        [validOwnerId, nowIso, maxAttempts, limit],
      )
    : await db.all<RawBackgroundJobRow>(
        `SELECT id, owner_id, job_type, status, scheduled_at, started_at, finished_at, attempts, last_error, payload
         FROM background_jobs
         WHERE owner_id = ?
           AND status = 'PENDING'
           AND scheduled_at <= ?
         ORDER BY scheduled_at ASC, id ASC
         LIMIT ?`,
        [validOwnerId, nowIso, limit],
      );

  const dueJobs = dueRows.map(parseJobRow);
  const results: BackgroundJobExecutionItem[] = [];
  let succeeded = 0;
  let failed = 0;

  for (const job of dueJobs) {
    const nextAttempts = job.attempts + 1;

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE background_jobs
         SET status = 'RUNNING', attempts = ?, started_at = ?, last_error = NULL
         WHERE id = ? AND owner_id = ?`,
        [nextAttempts, nowIso, job.id, validOwnerId],
      );
    });

    const ctx: BackgroundJobExecutionContext = {
      db,
      repo,
      ownerId: validOwnerId,
      job: { ...job, attempts: nextAttempts, status: 'RUNNING' },
      nowIso,
    };

    try {
      const customHandler = handlers[job.job_type];
      const details =
        (customHandler
          ? await customHandler(ctx)
          : await runDefaultBackgroundJob(ctx)) ?? {};

      await db.transaction(async (tx) => {
        await tx.run(
          `UPDATE background_jobs
           SET status = 'COMPLETED', finished_at = ?, last_error = NULL
           WHERE id = ? AND owner_id = ?`,
          [nowIso, job.id, validOwnerId],
        );
      });

      succeeded += 1;
      results.push({
        jobId: job.id,
        jobType: job.job_type,
        outcome: 'SUCCEEDED',
        status: 'COMPLETED',
        attempts: nextAttempts,
        lastError: null,
        details,
      });
    } catch (error) {
      const message = sanitizeJobError(error);
      await db.transaction(async (tx) => {
        await tx.run(
          `UPDATE background_jobs
           SET status = 'FAILED', finished_at = ?, last_error = ?
           WHERE id = ? AND owner_id = ?`,
          [nowIso, message, job.id, validOwnerId],
        );
      });

      failed += 1;
      results.push({
        jobId: job.id,
        jobType: job.job_type,
        outcome: 'FAILED',
        status: 'FAILED',
        attempts: nextAttempts,
        lastError: message,
        details: {},
      });
    }
  }

  return {
    processed: dueJobs.length,
    succeeded,
    failed,
    results,
  };
}

export { BACKGROUND_JOB_TYPES };

// ---------------------------------------------------------------------------
// Unified Notification Scheduling Facade (§197)
// ---------------------------------------------------------------------------

export type NotificationChannelId =
  'REST_TIMER' | 'LOGGING_REMINDERS' | 'MEDICATION_REMINDERS';

export interface NotificationChannelStatus {
  channel: NotificationChannelId;
  enabled: boolean;
  status: string;
  plannedCount: number;
  isSensitiveHealth: boolean;
}

export interface NotificationScheduleOverview {
  ownerId: string;
  channels: NotificationChannelStatus[];
  totalEnabledChannels: number;
  totalPlannedReminders: number;
  hasAnyActive: boolean;
  generatedAt: string;
}

export interface NotificationSchedulingFacadeOptions {
  db: Database;
  repo: EntityRepository;
  ownerId: string;
  restNotifications?: Pick<RestNotifications, 'getSnapshot' | 'reconcile'>;
  loggingReminders?: Pick<LoggingReminderService, 'getSnapshot' | 'reconcile'>;
  reconcileMedication?: (options?: {
    requestPermission?: boolean;
    locale?: 'fr' | 'en';
  }) => Promise<{ status: string }>;
  now?: () => string;
}

/**
 * Unified local notification scheduler overview across Rest Timer, Logging Reminders,
 * and Optional Medication Reminders (§197). Sensitive medication labels are never exposed here.
 */
export class NotificationSchedulingFacade {
  private readonly db: Database;
  private readonly repo: EntityRepository;
  private readonly ownerId: string;
  private readonly restNotifications?: Pick<
    RestNotifications,
    'getSnapshot' | 'reconcile'
  >;
  private readonly loggingReminders?: Pick<
    LoggingReminderService,
    'getSnapshot' | 'reconcile'
  >;
  private readonly reconcileMedication?: (options?: {
    requestPermission?: boolean;
    locale?: 'fr' | 'en';
  }) => Promise<{ status: string }>;
  private readonly now: () => string;

  constructor(options: NotificationSchedulingFacadeOptions) {
    this.ownerId = uuidSchema.parse(options.ownerId);
    if (options.repo.ownerId !== this.ownerId) {
      throw new DomainError('NOT_FOUND');
    }
    this.db = options.db;
    this.repo = options.repo;
    this.restNotifications = options.restNotifications;
    this.loggingReminders = options.loggingReminders;
    this.reconcileMedication = options.reconcileMedication;
    this.now = options.now ?? (() => options.repo.runtime.now());
  }

  async getOverview(
    locale: 'fr' | 'en' = 'en',
  ): Promise<NotificationScheduleOverview> {
    const [restSettings, loggingPrefs, medicationPrefs] = await Promise.all([
      readRestSettings(this.repo),
      getLoggingReminderPrefs(this.db, this.ownerId),
      getMedicationPrefs(this.db, this.ownerId),
    ]);

    const loggingPlan = planLoggingReminders(
      this.ownerId,
      loggingPrefs,
      locale,
    );
    const medPlan = planMedicationReminders(
      this.ownerId,
      medicationPrefs,
      locale,
    );

    const restStatus =
      this.restNotifications?.getSnapshot() ??
      (restSettings.notifications ? 'ready' : 'off');
    const loggingStatus =
      this.loggingReminders?.getSnapshot() ??
      (loggingPrefs.enabled
        ? loggingPlan.active.length > 0
          ? 'ready'
          : 'off'
        : 'off');
    const medEnabled =
      medicationPrefs.enabled && medicationPrefs.nonMedicalAcknowledged;
    const medStatus = medEnabled
      ? medPlan.planned.length > 0
        ? 'ready'
        : 'off'
      : 'off';

    const channels: NotificationChannelStatus[] = [
      {
        channel: 'REST_TIMER',
        enabled: restSettings.notifications,
        status: restStatus,
        plannedCount: restStatus === 'scheduled' ? 1 : 0,
        isSensitiveHealth: false,
      },
      {
        channel: 'LOGGING_REMINDERS',
        enabled: loggingPrefs.enabled,
        status: loggingStatus,
        plannedCount: loggingPrefs.enabled ? loggingPlan.active.length : 0,
        isSensitiveHealth: false,
      },
      {
        channel: 'MEDICATION_REMINDERS',
        enabled: medEnabled,
        status: medStatus,
        plannedCount: medEnabled ? medPlan.planned.length : 0,
        isSensitiveHealth: true,
      },
    ];

    const totalEnabledChannels = channels.filter((c) => c.enabled).length;
    const totalPlannedReminders = channels.reduce(
      (sum, c) => sum + c.plannedCount,
      0,
    );

    return {
      ownerId: this.ownerId,
      channels,
      totalEnabledChannels,
      totalPlannedReminders,
      hasAnyActive: totalEnabledChannels > 0,
      generatedAt: this.now(),
    };
  }

  async reconcileAll(
    options: { requestPermission?: boolean; locale?: 'fr' | 'en' } = {},
  ): Promise<NotificationScheduleOverview> {
    if (this.restNotifications) {
      await this.restNotifications.reconcile();
    }
    if (this.loggingReminders) {
      await this.loggingReminders.reconcile(options.requestPermission ?? false);
    }
    if (this.reconcileMedication) {
      await this.reconcileMedication(options);
    }
    return this.getOverview(options.locale ?? 'en');
  }
}
