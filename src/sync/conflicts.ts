import type { Database, SqlConnection } from '../database/connection';
import { localDay } from '../features/history/dates';
import { invalidateDailyAggregateTx } from '../services/dailyAggregates';
import {
  syncConflictResolutionSchema,
  type SyncConflictRecord,
  type SyncConflictResolution,
} from '../types/authSync';
import { schemas, type EntityType } from '../types/entities';
import { DomainError } from '../utils/errors';

const DIRECT_DAILY_AGGREGATE_TABLES = new Set<EntityType>([
  'food_diary_entries',
  'water_logs',
  'weight_entries',
  'activity_entries',
  'step_entries',
  'daily_completions',
]);

const WORKOUT_DAILY_AGGREGATE_TABLES = new Set<EntityType>([
  'workouts',
  'workout_exercises',
  'workout_sets',
]);

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDailyAggregateSourceEntity(entityType: EntityType): boolean {
  return (
    DIRECT_DAILY_AGGREGATE_TABLES.has(entityType) ||
    WORKOUT_DAILY_AGGREGATE_TABLES.has(entityType)
  );
}

function collectWorkoutInstantDates(
  startedAt: unknown,
  finishedAt: unknown,
  dates: Set<string>,
): void {
  for (const raw of [startedAt, finishedAt]) {
    if (typeof raw !== 'string' || raw.length < 10) continue;
    const utcDate = raw.slice(0, 10);
    if (ISO_DATE_RE.test(utcDate)) {
      dates.add(utcDate);
    }
    if (Number.isFinite(Date.parse(raw))) {
      const local = localDay(raw);
      if (ISO_DATE_RE.test(local)) {
        dates.add(local);
      }
    }
  }
}

/**
 * Invalidate affected `daily_aggregates` cache rows inside the active write
 * transaction whenever synced/conflict-resolved rows touch aggregated tables.
 */
export async function invalidateDailyAggregatesForSyncedEntitiesTx(
  tx: SqlConnection,
  ownerId: string,
  entityType: EntityType,
  payloads: readonly (Record<string, unknown> | null | undefined)[],
): Promise<void> {
  if (!isDailyAggregateSourceEntity(entityType) || payloads.length === 0) {
    return;
  }

  const dates = new Set<string>();
  let fallbackClearAll = false;

  if (DIRECT_DAILY_AGGREGATE_TABLES.has(entityType)) {
    for (const payload of payloads) {
      if (!payload) continue;
      const diaryDate = payload.diaryDate;
      if (typeof diaryDate === 'string' && ISO_DATE_RE.test(diaryDate)) {
        dates.add(diaryDate);
      } else {
        fallbackClearAll = true;
      }
    }
  } else if (entityType === 'workouts') {
    for (const payload of payloads) {
      if (!payload) continue;
      const before = dates.size;
      collectWorkoutInstantDates(payload.startedAt, payload.finishedAt, dates);
      if (dates.size === before && !payload.startedAt && !payload.finishedAt) {
        fallbackClearAll = true;
      }
    }
  } else if (entityType === 'workout_exercises') {
    const workoutIds = new Set<string>();
    for (const payload of payloads) {
      if (!payload) continue;
      if (typeof payload.workoutId === 'string' && payload.workoutId) {
        workoutIds.add(payload.workoutId);
      } else {
        fallbackClearAll = true;
      }
    }
    if (!fallbackClearAll && workoutIds.size > 0) {
      for (const workoutId of workoutIds) {
        const row = await tx.first<{
          started_at: string | null;
          finished_at: string | null;
        }>(
          `SELECT json_extract(payload, '$.startedAt') AS started_at,
                  json_extract(payload, '$.finishedAt') AS finished_at
           FROM workouts
           WHERE id = ? AND owner_id = ?`,
          [workoutId, ownerId],
        );
        if (!row) {
          fallbackClearAll = true;
          break;
        }
        collectWorkoutInstantDates(row.started_at, row.finished_at, dates);
      }
    }
  } else if (entityType === 'workout_sets') {
    const workoutExerciseIds = new Set<string>();
    for (const payload of payloads) {
      if (!payload) continue;
      if (
        typeof payload.workoutExerciseId === 'string' &&
        payload.workoutExerciseId
      ) {
        workoutExerciseIds.add(payload.workoutExerciseId);
      } else {
        fallbackClearAll = true;
      }
    }
    if (!fallbackClearAll && workoutExerciseIds.size > 0) {
      for (const workoutExerciseId of workoutExerciseIds) {
        const row = await tx.first<{
          started_at: string | null;
          finished_at: string | null;
        }>(
          `SELECT json_extract(w.payload, '$.startedAt') AS started_at,
                  json_extract(w.payload, '$.finishedAt') AS finished_at
           FROM workout_exercises we
           JOIN workouts w ON w.id = we.workout_id AND w.owner_id = we.owner_id
           WHERE we.id = ? AND we.owner_id = ?`,
          [workoutExerciseId, ownerId],
        );
        if (!row) {
          fallbackClearAll = true;
          break;
        }
        collectWorkoutInstantDates(row.started_at, row.finished_at, dates);
      }
    }
  }

  if (fallbackClearAll) {
    await tx.run('DELETE FROM daily_aggregates WHERE owner_id = ?', [ownerId]);
    return;
  }

  if (dates.size > 0) {
    await invalidateDailyAggregateTx(tx, ownerId, [...dates]);
  }
}

interface SyncConflictRow {
  operation_id: string;
  owner_id: string;
  entity_type: string;
  entity_id: string;
  local_revision: number;
  remote_revision: number;
  local_payload: string;
  remote_payload: string | null;
  detected_at: string;
  resolved_at: string | null;
  resolution: string | null;
}

export interface ResolveSyncConflictInput {
  operationId: string;
  resolution: SyncConflictResolution;
  mergedPayload?: Record<string, unknown>;
  now?: string;
}

export interface ResolveSyncConflictResult {
  conflict: SyncConflictRecord;
  appliedPayload: Record<string, unknown>;
  nextRevision: number;
}

export interface ConflictFieldDiff {
  field: string;
  localValue: unknown;
  remoteValue: unknown;
}

const DIFF_METADATA_FIELDS = new Set([
  'id',
  'ownerId',
  'revision',
  'createdAt',
  'updatedAt',
]);

export function isSyncableEntityType(value: string): value is EntityType {
  return Object.prototype.hasOwnProperty.call(schemas, value);
}

function parseJsonObject(raw: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new DomainError('INVALID_CONFLICT_MERGE');
  }
  return parsed as Record<string, unknown>;
}

function mapConflictRow(row: SyncConflictRow): SyncConflictRecord {
  if (!isSyncableEntityType(row.entity_type)) {
    throw new DomainError('SYNC_CONFLICT_NOT_FOUND');
  }
  const resolution =
    row.resolution === null
      ? null
      : syncConflictResolutionSchema.parse(row.resolution);
  return {
    operationId: row.operation_id,
    ownerId: row.owner_id,
    entityType: row.entity_type,
    entityId: row.entity_id,
    localRevision: row.local_revision,
    remoteRevision: row.remote_revision,
    localPayload: parseJsonObject(row.local_payload),
    remotePayload:
      row.remote_payload === null ? null : parseJsonObject(row.remote_payload),
    detectedAt: row.detected_at,
    resolvedAt: row.resolved_at,
    resolution,
  };
}

export async function upsertSyncConflict(
  db: SqlConnection,
  record: SyncConflictRecord,
): Promise<SyncConflictRecord> {
  if (!isSyncableEntityType(record.entityType)) {
    throw new DomainError('INVALID_CONFLICT_MERGE');
  }
  await db.run(
    `INSERT INTO sync_conflicts(
      operation_id, owner_id, entity_type, entity_id,
      local_revision, remote_revision, local_payload, remote_payload,
      detected_at, resolved_at, resolution
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(operation_id) DO UPDATE SET
      local_revision = excluded.local_revision,
      remote_revision = excluded.remote_revision,
      local_payload = excluded.local_payload,
      remote_payload = COALESCE(excluded.remote_payload, sync_conflicts.remote_payload),
      detected_at = excluded.detected_at,
      resolved_at = excluded.resolved_at,
      resolution = excluded.resolution`,
    [
      record.operationId,
      record.ownerId,
      record.entityType,
      record.entityId,
      record.localRevision,
      record.remoteRevision,
      JSON.stringify(record.localPayload),
      record.remotePayload === null
        ? null
        : JSON.stringify(record.remotePayload),
      record.detectedAt,
      record.resolvedAt,
      record.resolution,
    ],
  );
  const stored = await getSyncConflict(db, record.ownerId, record.operationId);
  return stored ?? record;
}

export async function listOpenSyncConflicts(
  db: SqlConnection,
  ownerId: string,
): Promise<SyncConflictRecord[]> {
  const rows = await db.all<SyncConflictRow>(
    `SELECT operation_id, owner_id, entity_type, entity_id,
            local_revision, remote_revision, local_payload, remote_payload,
            detected_at, resolved_at, resolution
     FROM sync_conflicts
     WHERE owner_id = ? AND resolved_at IS NULL
     ORDER BY detected_at ASC, rowid ASC`,
    [ownerId],
  );
  return rows.map(mapConflictRow);
}

export async function getSyncConflict(
  db: SqlConnection,
  ownerId: string,
  operationId: string,
): Promise<SyncConflictRecord | null> {
  const row = await db.first<SyncConflictRow>(
    `SELECT operation_id, owner_id, entity_type, entity_id,
            local_revision, remote_revision, local_payload, remote_payload,
            detected_at, resolved_at, resolution
     FROM sync_conflicts
     WHERE owner_id = ? AND operation_id = ?`,
    [ownerId, operationId],
  );
  return row ? mapConflictRow(row) : null;
}

async function upsertResolvedOutboxOp(
  tx: SqlConnection,
  params: {
    operationId: string;
    ownerId: string;
    entityType: EntityType;
    entityId: string;
    baseRevision: number;
    payloadJson: string;
    now: string;
  },
): Promise<void> {
  // Remove superseded unresolved ops or any historical row occupying the target
  // UNIQUE(entity_type, entity_id, base_revision) slot before writing the resolved op.
  await tx.run(
    `DELETE FROM sync_queue
     WHERE entity_type = ? AND entity_id = ? AND operation_id != ?
       AND (base_revision = ? OR (owner_id = ? AND status != 'SYNCED'))`,
    [
      params.entityType,
      params.entityId,
      params.operationId,
      params.baseRevision,
      params.ownerId,
    ],
  );

  const existing = await tx.first<{ operation_id: string }>(
    'SELECT operation_id FROM sync_queue WHERE operation_id = ? AND owner_id = ?',
    [params.operationId, params.ownerId],
  );

  if (existing) {
    await tx.run(
      `UPDATE sync_queue
       SET status = 'PENDING',
           base_revision = ?,
           payload = ?,
           retry_count = 0,
           error_code = NULL,
           next_attempt_at = ?
       WHERE operation_id = ? AND owner_id = ?`,
      [
        params.baseRevision,
        params.payloadJson,
        params.now,
        params.operationId,
        params.ownerId,
      ],
    );
  } else {
    await tx.run(
      `INSERT INTO sync_queue(
        operation_id, owner_id, entity_type, entity_id, operation,
        payload, base_revision, created_at, retry_count, status,
        next_attempt_at, error_code
      ) VALUES (?, ?, ?, ?, 'UPSERT', ?, ?, ?, 0, 'PENDING', ?, NULL)`,
      [
        params.operationId,
        params.ownerId,
        params.entityType,
        params.entityId,
        params.payloadJson,
        params.baseRevision,
        params.now,
        params.now,
      ],
    );
  }
}

export async function resolveSyncConflict(
  db: Database,
  ownerId: string,
  input: ResolveSyncConflictInput,
): Promise<ResolveSyncConflictResult> {
  const resolution = syncConflictResolutionSchema.parse(input.resolution);
  const resolvedAt = input.now ?? new Date().toISOString();

  return db.transaction(async (tx) => {
    const conflict = await getSyncConflict(tx, ownerId, input.operationId);
    if (!conflict) {
      throw new DomainError('SYNC_CONFLICT_NOT_FOUND');
    }
    if (conflict.resolvedAt !== null) {
      throw new DomainError('SYNC_CONFLICT_ALREADY_RESOLVED');
    }

    const entityType = conflict.entityType;
    const schema = schemas[entityType];

    if (resolution === 'KEEP_LOCAL') {
      const localRow = await tx.first<{ payload: string }>(
        `SELECT payload FROM ${entityType} WHERE id = ? AND owner_id = ?`,
        [conflict.entityId, ownerId],
      );
      const baseLocal = localRow
        ? parseJsonObject(localRow.payload)
        : conflict.localPayload;
      const nextRevision = conflict.remoteRevision + 1;
      const candidate = {
        ...baseLocal,
        id: conflict.entityId,
        ownerId,
        revision: nextRevision,
        updatedAt: resolvedAt,
      };
      const parsed = schema.safeParse(candidate);
      if (!parsed.success) {
        throw new DomainError('INVALID_CONFLICT_MERGE');
      }
      const appliedPayload = parsed.data as Record<string, unknown>;
      const payloadJson = JSON.stringify(appliedPayload);

      await tx.run(
        `INSERT INTO ${entityType}(id, owner_id, revision, payload, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           revision = excluded.revision,
           payload = excluded.payload,
           updated_at = excluded.updated_at`,
        [conflict.entityId, ownerId, nextRevision, payloadJson, resolvedAt],
      );

      await invalidateDailyAggregatesForSyncedEntitiesTx(
        tx,
        ownerId,
        entityType,
        [conflict.localPayload, conflict.remotePayload, appliedPayload],
      );

      await upsertResolvedOutboxOp(tx, {
        operationId: conflict.operationId,
        ownerId,
        entityType,
        entityId: conflict.entityId,
        baseRevision: conflict.remoteRevision,
        payloadJson,
        now: resolvedAt,
      });

      await tx.run(
        `UPDATE sync_conflicts
         SET resolved_at = ?, resolution = 'KEEP_LOCAL'
         WHERE operation_id = ? AND owner_id = ?`,
        [resolvedAt, conflict.operationId, ownerId],
      );

      return {
        conflict: {
          ...conflict,
          resolvedAt,
          resolution: 'KEEP_LOCAL',
        },
        appliedPayload,
        nextRevision,
      };
    }

    if (resolution === 'KEEP_REMOTE') {
      if (!conflict.remotePayload) {
        throw new DomainError('INVALID_CONFLICT_MERGE');
      }
      const parsed = schema.safeParse(conflict.remotePayload);
      if (!parsed.success) {
        throw new DomainError('INVALID_CONFLICT_MERGE');
      }
      const remoteEntity = parsed.data;
      if (
        remoteEntity.id !== conflict.entityId ||
        remoteEntity.ownerId !== ownerId ||
        remoteEntity.revision !== conflict.remoteRevision
      ) {
        throw new DomainError('INVALID_CONFLICT_MERGE');
      }
      const appliedPayload = remoteEntity as Record<string, unknown>;
      const payloadJson = JSON.stringify(appliedPayload);

      await tx.run(
        `INSERT INTO ${entityType}(id, owner_id, revision, payload, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           revision = excluded.revision,
           payload = excluded.payload,
           updated_at = excluded.updated_at`,
        [
          remoteEntity.id,
          ownerId,
          remoteEntity.revision,
          payloadJson,
          remoteEntity.updatedAt,
        ],
      );

      await invalidateDailyAggregatesForSyncedEntitiesTx(
        tx,
        ownerId,
        entityType,
        [conflict.localPayload, conflict.remotePayload, appliedPayload],
      );

      await tx.run(
        `UPDATE sync_queue
         SET status = 'SYNCED', error_code = NULL
         WHERE owner_id = ?
           AND (
             operation_id = ?
             OR (entity_type = ? AND entity_id = ? AND status != 'SYNCED')
           )`,
        [ownerId, conflict.operationId, entityType, conflict.entityId],
      );

      await tx.run(
        `UPDATE sync_conflicts
         SET resolved_at = ?, resolution = 'KEEP_REMOTE'
         WHERE operation_id = ? AND owner_id = ?`,
        [resolvedAt, conflict.operationId, ownerId],
      );

      return {
        conflict: {
          ...conflict,
          resolvedAt,
          resolution: 'KEEP_REMOTE',
        },
        appliedPayload,
        nextRevision: remoteEntity.revision,
      };
    }

    // MERGED
    if (
      !input.mergedPayload ||
      typeof input.mergedPayload !== 'object' ||
      Array.isArray(input.mergedPayload)
    ) {
      throw new DomainError('INVALID_CONFLICT_MERGE');
    }

    const nextRevision = conflict.remoteRevision + 1;
    if (
      input.mergedPayload.id !== conflict.entityId ||
      input.mergedPayload.ownerId !== ownerId ||
      (input.mergedPayload.revision !== undefined &&
        input.mergedPayload.revision !== nextRevision)
    ) {
      throw new DomainError('INVALID_CONFLICT_MERGE');
    }

    const candidate = {
      ...input.mergedPayload,
      id: conflict.entityId,
      ownerId,
      revision: nextRevision,
      updatedAt:
        input.now ??
        (typeof input.mergedPayload.updatedAt === 'string'
          ? input.mergedPayload.updatedAt
          : resolvedAt),
    };

    const parsed = schema.safeParse(candidate);
    if (!parsed.success) {
      throw new DomainError('INVALID_CONFLICT_MERGE');
    }
    const mergedEntity = parsed.data;
    const appliedPayload = mergedEntity as Record<string, unknown>;
    const payloadJson = JSON.stringify(appliedPayload);

    await tx.run(
      `INSERT INTO ${entityType}(id, owner_id, revision, payload, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         revision = excluded.revision,
         payload = excluded.payload,
         updated_at = excluded.updated_at`,
      [
        mergedEntity.id,
        ownerId,
        nextRevision,
        payloadJson,
        mergedEntity.updatedAt,
      ],
    );

    await invalidateDailyAggregatesForSyncedEntitiesTx(
      tx,
      ownerId,
      entityType,
      [conflict.localPayload, conflict.remotePayload, appliedPayload],
    );

    await upsertResolvedOutboxOp(tx, {
      operationId: conflict.operationId,
      ownerId,
      entityType,
      entityId: conflict.entityId,
      baseRevision: conflict.remoteRevision,
      payloadJson,
      now: resolvedAt,
    });

    await tx.run(
      `UPDATE sync_conflicts
       SET resolved_at = ?, resolution = 'MERGED'
       WHERE operation_id = ? AND owner_id = ?`,
      [resolvedAt, conflict.operationId, ownerId],
    );

    return {
      conflict: {
        ...conflict,
        resolvedAt,
        resolution: 'MERGED',
      },
      appliedPayload,
      nextRevision,
    };
  });
}

function stableSerialize(value: unknown): string {
  if (value === undefined) return 'undefined';
  return JSON.stringify(value);
}

export function diffConflictPayloads(
  localPayload: Record<string, unknown>,
  remotePayload: Record<string, unknown> | null,
  options?: { includeMetadata?: boolean },
): ConflictFieldDiff[] {
  if (!remotePayload) return [];
  const includeMetadata = options?.includeMetadata ?? false;
  const keys = new Set([
    ...Object.keys(localPayload),
    ...Object.keys(remotePayload),
  ]);
  const diffs: ConflictFieldDiff[] = [];
  for (const field of [...keys].sort()) {
    if (!includeMetadata && DIFF_METADATA_FIELDS.has(field)) continue;
    const localValue = localPayload[field];
    const remoteValue = remotePayload[field];
    if (stableSerialize(localValue) !== stableSerialize(remoteValue)) {
      diffs.push({ field, localValue, remoteValue });
    }
  }
  return diffs;
}
