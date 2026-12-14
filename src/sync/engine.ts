import type { Database } from '../database/connection';
import type { EntityType } from '../types/entities';
import { DomainError } from '../utils/errors';
import { sha256Hex } from '../utils/sha256';

const EXERCISE_REFERENCING_ENTITIES = new Set<EntityType>([
  'workout_exercises',
  'routine_exercises',
  'exercise_media',
]);

function deterministicStaticExerciseOpId(
  ownerId: string,
  exerciseId: string,
): string {
  const hex = sha256Hex(
    `gymtrack:uuidv5:static_exercise_op:${ownerId.trim().toLowerCase()}:${exerciseId.trim().toLowerCase()}`,
  );
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export const DEFAULT_MAX_SYNC_RETRIES = 10;
export const DEFAULT_BASE_BACKOFF_MS = 1_000;
export const DEFAULT_MAX_BACKOFF_MS = 300_000;
export const DEFAULT_JITTER_RATIO = 0.25;

export interface SyncOperation {
  operation_id: string;
  owner_id: string;
  entity_type: EntityType;
  entity_id: string;
  payload: string;
  base_revision: number;
  retry_count: number;
}

export type RemotePushResult =
  'APPLIED' | 'DUPLICATE' | 'CONFLICT' | 'PERMANENT_ERROR';

export interface RemoteRepository {
  push(operation: SyncOperation): Promise<RemotePushResult>;
}

export interface SyncEngineOptions {
  maxRetries?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  jitterRatio?: number;
  random?: () => number;
}

export interface SyncFlushReport {
  applied: number;
  duplicates: number;
  conflicts: number;
  permanentErrors: number;
  transportErrors: number;
  maxRetriesExceeded: number;
  authExpired: boolean;
}

export function computeBackoffDelayMs(
  retryCount: number,
  options?: Pick<
    SyncEngineOptions,
    'baseBackoffMs' | 'maxBackoffMs' | 'jitterRatio' | 'random'
  >,
): number {
  const baseMs = Math.max(1, options?.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS);
  const maxMs = Math.max(
    baseMs,
    options?.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS,
  );
  const jitterRatio = Math.min(
    1,
    Math.max(0, options?.jitterRatio ?? DEFAULT_JITTER_RATIO),
  );
  const rand = Math.min(1, Math.max(0, (options?.random ?? Math.random)()));

  const exp = Math.min(Math.max(0, retryCount), 10);
  const rawDelay = Math.min(maxMs, baseMs * 2 ** exp);
  const minFactor = Math.max(0, 1 - jitterRatio);
  const jittered = Math.round(rawDelay * (minFactor + rand * jitterRatio));
  return Math.min(maxMs, Math.max(1, jittered));
}

export class SyncEngine {
  private running: Promise<SyncFlushReport> | null = null;
  private readonly syncedStaticExercises = new Set<string>();
  private readonly maxRetries: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private readonly jitterRatio: number;
  private readonly random: () => number;

  constructor(
    private readonly db: Database,
    private readonly remote: RemoteRepository,
    private readonly ownerId: string,
    private readonly now: () => string,
    options?: SyncEngineOptions,
  ) {
    this.maxRetries = Math.max(
      1,
      Math.floor(options?.maxRetries ?? DEFAULT_MAX_SYNC_RETRIES),
    );
    this.baseBackoffMs = Math.max(
      1,
      options?.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS,
    );
    this.maxBackoffMs = Math.max(
      this.baseBackoffMs,
      options?.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS,
    );
    this.jitterRatio = Math.min(
      1,
      Math.max(0, options?.jitterRatio ?? DEFAULT_JITTER_RATIO),
    );
    this.random = options?.random ?? Math.random;
  }

  /** One engine per account/database. Retries reuse operation_id after ambiguous responses. */
  flush(): Promise<void> {
    return this.flushWithReport().then(() => undefined);
  }

  /** Flushes pending outbox operations and returns a structured report. */
  flushWithReport(scope: 'all' | 'profile' = 'all'): Promise<SyncFlushReport> {
    if (!this.running) {
      this.running = this.perform(scope).finally(() => {
        this.running = null;
      });
    }
    return this.running;
  }

  private async perform(scope: 'all' | 'profile'): Promise<SyncFlushReport> {
    const report: SyncFlushReport = {
      applied: 0,
      duplicates: 0,
      conflicts: 0,
      permanentErrors: 0,
      transportErrors: 0,
      maxRetriesExceeded: 0,
      authExpired: false,
    };

    // Profiles have no dependencies on other entities. Preserve FIFO within
    // their own stream and leave unrelated in-flight operations untouched.
    const updateFilter =
      scope === 'profile' ? "AND entity_type = 'user_profiles'" : '';
    const selectFilter =
      scope === 'profile' ? "AND q.entity_type = 'user_profiles'" : '';
    // Recovery after process death while a request was in flight.
    await this.db.transaction((tx) =>
      tx.run(
        `UPDATE sync_queue SET status='PENDING' WHERE owner_id=? AND status='SYNCING' ${updateFilter}`,
        [this.ownerId],
      ),
    );

    while (true) {
      const operation = await this.db.transaction(async (tx) => {
        // Preserve per-entity FIFO ordering so unresolved CONFLICT rows only hold
        // back later operations on the SAME (entity_type, entity_id), never freezing
        // unrelated entities. Permanently failed / dead-lettered rows
        // (PERMANENT_ERROR, MAX_RETRIES_EXCEEDED) do NOT deadlock subsequent ops.
        const row = await tx.first<
          SyncOperation & {
            next_attempt_at: string;
            status: string;
            error_code: string | null;
          }
        >(
          `SELECT q.* FROM sync_queue q
           WHERE q.owner_id = ?
             ${selectFilter}
             AND q.status IN ('PENDING', 'SYNCING')
             AND NOT EXISTS (
               SELECT 1 FROM sync_queue c
               WHERE c.owner_id = q.owner_id
                 AND c.entity_type = q.entity_type
                 AND c.entity_id = q.entity_id
                 AND c.status = 'ERROR'
                 AND c.error_code = 'CONFLICT'
                 AND c.rowid < q.rowid
             )
           ORDER BY q.rowid LIMIT 1`,
          [this.ownerId],
        );
        if (!row || row.next_attempt_at > this.now()) return null;
        await tx.run(
          "UPDATE sync_queue SET status='SYNCING' WHERE operation_id=?",
          [row.operation_id],
        );
        return row;
      });

      if (!operation) return report;

      try {
        await this.ensureReferencedStaticExerciseSynced(operation);
        const result = await this.remote.push(operation);
        if (result === 'CONFLICT') {
          report.conflicts += 1;
          await this.db.transaction((tx) =>
            tx.run(
              "UPDATE sync_queue SET status='ERROR', error_code='CONFLICT' WHERE operation_id=?",
              [operation.operation_id],
            ),
          );
          // Isolate conflicts per (entity_type, entity_id): keep syncing other entities.
          continue;
        }
        if (result === 'PERMANENT_ERROR') {
          report.permanentErrors += 1;
          await this.db.transaction((tx) =>
            tx.run(
              "UPDATE sync_queue SET status='ERROR', error_code='PERMANENT_ERROR' WHERE operation_id=?",
              [operation.operation_id],
            ),
          );
          // Do not block subsequent operations in the outbox.
          continue;
        }
        if (result === 'DUPLICATE') {
          report.duplicates += 1;
        } else {
          report.applied += 1;
        }
        await this.db.transaction((tx) =>
          tx.run(
            "UPDATE sync_queue SET status='SYNCED', error_code=NULL WHERE operation_id=?",
            [operation.operation_id],
          ),
        );
      } catch (err) {
        if (err instanceof DomainError && err.code === 'AUTH_SESSION_EXPIRED') {
          // Stop cleanly without incrementing retry_count or deadlocking the outbox.
          report.authExpired = true;
          await this.db.transaction((tx) =>
            tx.run(
              "UPDATE sync_queue SET status='PENDING', error_code='AUTH_SESSION_EXPIRED' WHERE operation_id=?",
              [operation.operation_id],
            ),
          );
          return report;
        }

        report.transportErrors += 1;
        const retry = operation.retry_count + 1;
        if (retry >= this.maxRetries) {
          report.maxRetriesExceeded += 1;
          await this.db.transaction((tx) =>
            tx.run(
              "UPDATE sync_queue SET status='ERROR', retry_count=?, error_code='MAX_RETRIES_EXCEEDED' WHERE operation_id=?",
              [retry, operation.operation_id],
            ),
          );
          return report;
        }

        const delay = computeBackoffDelayMs(retry, {
          baseBackoffMs: this.baseBackoffMs,
          maxBackoffMs: this.maxBackoffMs,
          jitterRatio: this.jitterRatio,
          random: this.random,
        });
        await this.db.transaction((tx) =>
          tx.run(
            "UPDATE sync_queue SET status='PENDING', retry_count=?, next_attempt_at=?, error_code='TRANSPORT' WHERE operation_id=?",
            [
              retry,
              new Date(Date.parse(this.now()) + delay).toISOString(),
              operation.operation_id,
            ],
          ),
        );
        return report;
      }
    }
  }

  /**
   * Static `GYMTRACK` catalog exercises are not enqueued on day 0 to avoid flooding
   * `sync_queue` with 924 ops. When an operation references one (e.g. `workout_exercises`),
   * push that single static exercise on demand so remote foreign keys stay intact.
   */
  private async ensureReferencedStaticExerciseSynced(
    operation: SyncOperation,
  ): Promise<void> {
    if (!EXERCISE_REFERENCING_ENTITIES.has(operation.entity_type)) return;
    let exerciseId: unknown;
    try {
      const parsed = JSON.parse(operation.payload) as Record<string, unknown>;
      exerciseId = parsed.exerciseId;
    } catch {
      return;
    }
    if (
      typeof exerciseId !== 'string' ||
      exerciseId.length === 0 ||
      this.syncedStaticExercises.has(exerciseId)
    ) {
      return;
    }
    const existingQueueRow = await this.db.first<{ operation_id: string }>(
      `SELECT operation_id FROM sync_queue
       WHERE owner_id = ? AND entity_type = 'exercises' AND entity_id = ?
       LIMIT 1`,
      [this.ownerId, exerciseId],
    );
    if (existingQueueRow) return;

    const exerciseRow = await this.db.first<{
      revision: number;
      payload: string;
    }>(
      'SELECT revision, payload FROM exercises WHERE id = ? AND owner_id = ?',
      [exerciseId, this.ownerId],
    );
    if (!exerciseRow || exerciseRow.revision !== 1) return;
    try {
      const ex = JSON.parse(exerciseRow.payload) as Record<string, unknown>;
      if (ex.source !== 'GYMTRACK') return;
    } catch {
      return;
    }

    const res = await this.remote.push({
      operation_id: deterministicStaticExerciseOpId(this.ownerId, exerciseId),
      owner_id: this.ownerId,
      entity_type: 'exercises',
      entity_id: exerciseId,
      payload: exerciseRow.payload,
      base_revision: 0,
      retry_count: 0,
    });
    if (res === 'APPLIED' || res === 'DUPLICATE' || res === 'CONFLICT') {
      this.syncedStaticExercises.add(exerciseId);
    }
  }
}
