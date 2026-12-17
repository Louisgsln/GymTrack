import type { Database, SqlConnection } from '../database/connection';
import {
  SYNCABLE_ENTITY_ORDER,
  type RemoteEntityRow,
  type SyncCursor,
  type SyncPullSummary,
} from '../types/authSync';
import { schemas, type EntityType } from '../types/entities';
import { DomainError } from '../utils/errors';
import {
  invalidateDailyAggregatesForSyncedEntitiesTx,
  isDailyAggregateSourceEntity,
  isSyncableEntityType,
  upsertSyncConflict,
} from './conflicts';
import type { SyncOperation } from './engine';

export type PushOperationResult =
  'APPLIED' | 'DUPLICATE' | 'CONFLICT' | 'PERMANENT_ERROR';

export interface PullOwnerChangesParams {
  ownerId: string;
  entityType: EntityType;
  sinceUpdatedAt: string | null;
  sinceId: string | null;
  limit: number;
}

export interface PullOwnerChangesResult {
  rows: RemoteEntityRow[];
  hasMore: boolean;
}

export interface GetRemoteEntityParams {
  ownerId: string;
  entityType: EntityType;
  entityId: string;
}

export interface BidirectionalSyncTransport {
  applyOperation(operation: SyncOperation): Promise<PushOperationResult>;
  pullOwnerChanges(
    params: PullOwnerChangesParams,
  ): Promise<PullOwnerChangesResult>;
  getRemoteEntity(
    params: GetRemoteEntityParams,
  ): Promise<RemoteEntityRow | null>;
}

export interface PullAppliedBatch {
  entityType: EntityType;
  entityIds: string[];
}

export interface PullRemoteChangesOptions {
  entityTypes?: readonly EntityType[];
  pageSize?: number;
  concurrency?: number;
  now?: () => string;
  onApplied?: (batch: PullAppliedBatch) => void | Promise<void>;
}

const DEFAULT_PULL_CONCURRENCY = 6;

interface SyncCursorRow {
  owner_id: string;
  entity_type: string;
  last_updated_at: string;
  last_id: string;
}

interface UnresolvedQueueRow {
  operation_id: string;
  payload: string;
  base_revision: number;
  status: string;
  error_code: string | null;
}

export async function getSyncCursor(
  db: SqlConnection,
  ownerId: string,
  entityType: EntityType,
): Promise<SyncCursor | null> {
  if (!isSyncableEntityType(entityType)) {
    throw new DomainError('NOT_FOUND');
  }
  const row = await db.first<SyncCursorRow>(
    `SELECT owner_id, entity_type, last_updated_at, last_id
     FROM sync_cursors
     WHERE owner_id = ? AND entity_type = ?`,
    [ownerId, entityType],
  );
  if (!row || !isSyncableEntityType(row.entity_type)) return null;
  return {
    ownerId: row.owner_id,
    entityType: row.entity_type,
    lastUpdatedAt: row.last_updated_at,
    lastId: row.last_id,
  };
}

export async function saveSyncCursor(
  db: SqlConnection,
  cursor: SyncCursor,
  updatedAt = new Date().toISOString(),
): Promise<void> {
  if (!isSyncableEntityType(cursor.entityType)) {
    throw new DomainError('NOT_FOUND');
  }
  await db.run(
    `INSERT INTO sync_cursors(owner_id, entity_type, last_updated_at, last_id, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(owner_id, entity_type) DO UPDATE SET
       last_updated_at = excluded.last_updated_at,
       last_id = excluded.last_id,
       updated_at = excluded.updated_at`,
    [
      cursor.ownerId,
      cursor.entityType,
      cursor.lastUpdatedAt,
      cursor.lastId,
      updatedAt,
    ],
  );
}

export async function listSyncCursors(
  db: SqlConnection,
  ownerId: string,
): Promise<SyncCursor[]> {
  const rows = await db.all<SyncCursorRow>(
    `SELECT owner_id, entity_type, last_updated_at, last_id
     FROM sync_cursors
     WHERE owner_id = ?
     ORDER BY entity_type ASC`,
    [ownerId],
  );
  const cursors: SyncCursor[] = [];
  for (const row of rows) {
    if (isSyncableEntityType(row.entity_type)) {
      cursors.push({
        ownerId: row.owner_id,
        entityType: row.entity_type,
        lastUpdatedAt: row.last_updated_at,
        lastId: row.last_id,
      });
    }
  }
  return cursors;
}

export async function resetSyncCursors(
  db: SqlConnection,
  ownerId: string,
  entityTypes?: readonly EntityType[],
): Promise<void> {
  if (!entityTypes) {
    await db.run('DELETE FROM sync_cursors WHERE owner_id = ?', [ownerId]);
    return;
  }
  for (const entityType of entityTypes) {
    if (!isSyncableEntityType(entityType)) {
      throw new DomainError('NOT_FOUND');
    }
    await db.run(
      'DELETE FROM sync_cursors WHERE owner_id = ? AND entity_type = ?',
      [ownerId, entityType],
    );
  }
}

export async function pullRemoteChanges(
  db: Database,
  ownerId: string,
  transport: Pick<BidirectionalSyncTransport, 'pullOwnerChanges'>,
  options?: PullRemoteChangesOptions,
): Promise<SyncPullSummary> {
  const entityTypes = options?.entityTypes ?? SYNCABLE_ENTITY_ORDER;
  const pageSize = Math.max(1, Math.floor(options?.pageSize ?? 100));
  const concurrency = Math.max(
    1,
    Math.floor(options?.concurrency ?? DEFAULT_PULL_CONCURRENCY),
  );
  const now = options?.now ?? (() => new Date().toISOString());

  for (const entityType of entityTypes) {
    if (!isSyncableEntityType(entityType)) {
      throw new DomainError('NOT_FOUND');
    }
  }

  const cursorByType = new Map<EntityType, SyncCursor>();
  for (const cursor of await listSyncCursors(db, ownerId)) {
    cursorByType.set(cursor.entityType, cursor);
  }

  const summary: SyncPullSummary = {
    entityTypesPulled: 0,
    rowsFetched: 0,
    rowsApplied: 0,
    rowsSkippedSameOrOlder: 0,
    conflictsDetected: 0,
    cursorsUpdated: 0,
  };

  type PrefetchOutcome =
    { ok: true; page: PullOwnerChangesResult } | { ok: false; error: unknown };
  const prefetched = new Map<number, Promise<PrefetchOutcome>>();
  const scheduledTypes = new Set<EntityType>();
  let nextPrefetchIndex = 0;

  const fillPrefetchWindow = (currentIndex: number) => {
    const limitIndex = Math.min(entityTypes.length, currentIndex + concurrency);
    while (nextPrefetchIndex < limitIndex) {
      const idx = nextPrefetchIndex;
      const type = entityTypes[idx]!;
      if (scheduledTypes.has(type)) break;
      scheduledTypes.add(type);
      nextPrefetchIndex++;
      const cursor = cursorByType.get(type);
      const promise = Promise.resolve()
        .then(() =>
          transport.pullOwnerChanges({
            ownerId,
            entityType: type,
            sinceUpdatedAt: cursor?.lastUpdatedAt ?? null,
            sinceId: cursor?.lastId ?? null,
            limit: pageSize,
          }),
        )
        .then(
          (page): PrefetchOutcome => ({ ok: true, page }),
          (error: unknown): PrefetchOutcome => ({ ok: false, error }),
        );
      prefetched.set(idx, promise);
    }
  };

  try {
    for (let i = 0; i < entityTypes.length; i++) {
      const entityType = entityTypes[i]!;
      fillPrefetchWindow(i);
      summary.entityTypesPulled++;
      const schema = schemas[entityType];
      const existingCursor = cursorByType.get(entityType) ?? null;
      let sinceUpdatedAt = existingCursor?.lastUpdatedAt ?? null;
      let sinceId = existingCursor?.lastId ?? null;
      let initialOutcome = prefetched.get(i) ?? null;
      prefetched.delete(i);

      while (true) {
        let page: PullOwnerChangesResult;
        if (initialOutcome) {
          const outcome = await initialOutcome;
          initialOutcome = null;
          if (!outcome.ok) throw outcome.error;
          page = outcome.page;
        } else {
          page = await transport.pullOwnerChanges({
            ownerId,
            entityType,
            sinceUpdatedAt,
            sinceId,
            limit: pageSize,
          });
        }

        if (page.rows.length === 0) break;
        summary.rowsFetched += page.rows.length;

        // Validate all rows against owner isolation and entity schema before mutating local DB.
        const validated = page.rows.map((row) => {
          if (row.ownerId !== ownerId) {
            throw new DomainError('NOT_FOUND');
          }
          const parsed = schema.parse(row.payload);
          if (
            parsed.ownerId !== ownerId ||
            parsed.id !== row.id ||
            parsed.revision !== row.revision
          ) {
            throw new DomainError('CONFLICT');
          }
          return {
            row,
            parsed,
            payloadJson: JSON.stringify(parsed),
          };
        });

        const appliedIds: string[] = [];
        let pageApplied = 0;
        let pageSkipped = 0;
        let pageConflicts = 0;
        const lastEntry = validated[validated.length - 1];
        if (!lastEntry) break;
        const lastRow = lastEntry.row;
        const cursorTimestamp = now();

        await db.transaction(async (tx) => {
          const aggregatePayloads: (Record<string, unknown> | null)[] = [];
          const trackAggregates = isDailyAggregateSourceEntity(entityType);

          for (const { row, parsed, payloadJson } of validated) {
            // CRITICAL NO-SILENT-OVERWRITE RULE:
            // Check sync_queue for ANY unresolved local operation targeting this entity.
            // SQLite sync_queue uses status IN ('PENDING','SYNCING','ERROR') where
            // ERROR covers both CONFLICT and PERMANENT_ERROR.
            const unresolvedOps = await tx.all<UnresolvedQueueRow>(
              `SELECT operation_id, payload, base_revision, status, error_code
               FROM sync_queue
               WHERE owner_id = ? AND entity_type = ? AND entity_id = ? AND status != 'SYNCED'
               ORDER BY rowid ASC`,
              [ownerId, entityType, row.id],
            );

            const firstUnresolved = unresolvedOps[0];
            const latestOp = unresolvedOps[unresolvedOps.length - 1];
            if (firstUnresolved && latestOp) {
              const localRow = await tx.first<{
                revision: number;
                payload: string;
              }>(
                `SELECT revision, payload FROM ${entityType} WHERE id = ? AND owner_id = ?`,
                [row.id, ownerId],
              );
              const conflictedOp =
                unresolvedOps.find(
                  (op) => op.status === 'ERROR' && op.error_code === 'CONFLICT',
                ) ?? firstUnresolved;
              const localPayload = (
                localRow
                  ? JSON.parse(localRow.payload)
                  : JSON.parse(latestOp.payload)
              ) as Record<string, unknown>;
              const localRevision =
                localRow?.revision ??
                (typeof localPayload.revision === 'number'
                  ? localPayload.revision
                  : latestOp.base_revision + 1);

              await upsertSyncConflict(tx, {
                operationId: conflictedOp.operation_id,
                ownerId,
                entityType,
                entityId: row.id,
                localRevision,
                remoteRevision: row.revision,
                localPayload,
                remotePayload: parsed as Record<string, unknown>,
                detectedAt: cursorTimestamp,
                resolvedAt: null,
                resolution: null,
              });
              pageConflicts++;
              continue;
            }

            const localRow = await tx.first<{
              revision: number;
              owner_id: string;
              payload: string;
            }>(
              `SELECT revision, owner_id, payload FROM ${entityType} WHERE id = ?`,
              [row.id],
            );

            if (localRow && localRow.owner_id !== ownerId) {
              throw new DomainError('NOT_FOUND');
            }

            if (
              localRow &&
              (row.revision < localRow.revision ||
                (row.revision === localRow.revision &&
                  localRow.payload === payloadJson))
            ) {
              pageSkipped++;
              continue;
            }

            await tx.run(
              `INSERT INTO ${entityType}(id, owner_id, revision, payload, updated_at)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET
                 revision = excluded.revision,
                 payload = excluded.payload,
                 updated_at = excluded.updated_at`,
              [row.id, ownerId, row.revision, payloadJson, parsed.updatedAt],
            );
            if (trackAggregates) {
              if (localRow) {
                try {
                  aggregatePayloads.push(
                    JSON.parse(localRow.payload) as Record<string, unknown>,
                  );
                } catch {
                  // Ignore malformed legacy local payload; new payload still invalidates.
                }
              }
              aggregatePayloads.push(parsed as Record<string, unknown>);
            }
            appliedIds.push(row.id);
            pageApplied++;
          }

          if (aggregatePayloads.length > 0) {
            await invalidateDailyAggregatesForSyncedEntitiesTx(
              tx,
              ownerId,
              entityType,
              aggregatePayloads,
            );
          }

          await saveSyncCursor(
            tx,
            {
              ownerId,
              entityType,
              lastUpdatedAt: lastRow.updatedAt,
              lastId: lastRow.id,
            },
            cursorTimestamp,
          );
        });

        cursorByType.set(entityType, {
          ownerId,
          entityType,
          lastUpdatedAt: lastRow.updatedAt,
          lastId: lastRow.id,
        });

        summary.rowsApplied += pageApplied;
        summary.rowsSkippedSameOrOlder += pageSkipped;
        summary.conflictsDetected += pageConflicts;
        summary.cursorsUpdated++;

        if (appliedIds.length > 0 && options?.onApplied) {
          await options.onApplied({ entityType, entityIds: appliedIds });
        }

        const cursorStalled =
          lastRow.updatedAt === sinceUpdatedAt && lastRow.id === sinceId;
        sinceUpdatedAt = lastRow.updatedAt;
        sinceId = lastRow.id;

        if (!page.hasMore || cursorStalled) break;
      }
    }
  } finally {
    if (prefetched.size > 0) {
      await Promise.allSettled(prefetched.values());
    }
  }

  return summary;
}
