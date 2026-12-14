import type { Database, SqlConnection } from '../database/connection';
import type {
  BidirectionalSyncSummary,
  RemoteEntityRow,
} from '../types/authSync';
import type { EntityType } from '../types/entities';
import { DomainError } from '../utils/errors';
import { isSyncableEntityType, upsertSyncConflict } from './conflicts';
import {
  SyncEngine,
  type RemoteRepository,
  type SyncEngineOptions,
} from './engine';
import {
  pullRemoteChanges,
  type BidirectionalSyncTransport,
  type PullRemoteChangesOptions,
} from './pull';

export type SyncDisplayStatus =
  'LOCAL_ONLY' | 'UNCONFIGURED' | 'OFFLINE' | 'SYNCED' | 'PENDING' | 'CONFLICT';

export interface SyncStatusSummary {
  pending: number;
  syncing: number;
  conflict: number;
  permanentError: number;
  /** Number of outbox operations halted by `MAX_RETRIES_EXCEEDED` and eligible for manual retry. */
  failedCount?: number;
  synced: number;
  openConflicts: number;
  lastSyncedAt: string | null;
}

export interface CompactSyncedOptions {
  retainLatest?: number;
}

export const DEFAULT_AUTO_COMPACT_SYNCED_THRESHOLD = 200;
export const DEFAULT_AUTO_COMPACT_RETAIN_LATEST = 50;

export interface SyncBidirectionalOptions {
  now?: () => string;
  entityTypes?: readonly EntityType[];
  pageSize?: number;
  compact?: boolean;
  retainLatestSynced?: number;
  autoCompactThreshold?: number;
  onApplied?: PullRemoteChangesOptions['onApplied'];
  engineOptions?: SyncEngineOptions;
}

interface QueueCountRow {
  status: string;
  error_code: string | null;
  count: number;
}

interface UnrecordedConflictOpRow {
  operation_id: string;
  owner_id: string;
  entity_type: string;
  entity_id: string;
  payload: string;
  base_revision: number;
}

interface SharedAccountSyncState {
  engine: SyncEngine;
  activeRemote: RemoteRepository | null;
  activeNow: () => string;
  inFlight: Promise<BidirectionalSyncSummary> | null;
  profileInFlight: Promise<void> | null;
}

const LAST_SYNCED_KEY_PREFIX = 'sync-last-at:';

/**
 * Shared singleton SyncEngine + mutex per (Database, ownerId).
 * WeakMap keyed by Database ensures closed databases are garbage-collected automatically.
 */
const sharedAccountEngines = new WeakMap<
  Database,
  Map<string, SharedAccountSyncState>
>();

function getOrCreateSharedSyncState(
  db: Database,
  ownerId: string,
  engineOptions?: SyncEngineOptions,
): SharedAccountSyncState {
  let byOwner = sharedAccountEngines.get(db);
  if (!byOwner) {
    byOwner = new Map<string, SharedAccountSyncState>();
    sharedAccountEngines.set(db, byOwner);
  }
  let state = byOwner.get(ownerId);
  if (!state) {
    const holder: SharedAccountSyncState = {
      engine: null as unknown as SyncEngine,
      activeRemote: null,
      activeNow: () => new Date().toISOString(),
      inFlight: null,
      profileInFlight: null,
    };
    const delegatingRemote: RemoteRepository = {
      push: (operation) => {
        if (!holder.activeRemote) {
          throw new DomainError('SYNC_TRANSPORT');
        }
        return holder.activeRemote.push(operation);
      },
    };
    holder.engine = new SyncEngine(
      db,
      delegatingRemote,
      ownerId,
      () => holder.activeNow(),
      engineOptions,
    );
    byOwner.set(ownerId, holder);
    state = holder;
  }
  return state;
}

/** Exposes the shared SyncEngine instance for an account database (for diagnostics/tests). */
export function getSharedSyncEngine(
  db: Database,
  ownerId: string,
): SyncEngine | null {
  return sharedAccountEngines.get(db)?.get(ownerId)?.engine ?? null;
}

function lastSyncedKey(ownerId: string): string {
  return `${LAST_SYNCED_KEY_PREFIX}${ownerId}`;
}

export async function getSyncStatusSummary(
  db: SqlConnection,
  ownerId: string,
): Promise<SyncStatusSummary> {
  const queueRows = await db.all<QueueCountRow>(
    `SELECT status, error_code, COUNT(*) AS count
     FROM sync_queue
     WHERE owner_id = ?
     GROUP BY status, error_code`,
    [ownerId],
  );

  let pending = 0;
  let syncing = 0;
  let conflict = 0;
  let permanentError = 0;
  let failedCount = 0;
  let synced = 0;

  for (const row of queueRows) {
    const count = Number(row.count);
    if (row.status === 'PENDING') {
      pending += count;
    } else if (row.status === 'SYNCING') {
      syncing += count;
    } else if (row.status === 'SYNCED') {
      synced += count;
    } else if (row.status === 'ERROR') {
      if (row.error_code === 'CONFLICT') {
        conflict += count;
      } else {
        permanentError += count;
        if (row.error_code === 'MAX_RETRIES_EXCEEDED') {
          failedCount += count;
        }
      }
    }
  }

  const openConflictRow = await db.first<{ count: number }>(
    `SELECT COUNT(*) AS count
     FROM sync_conflicts
     WHERE owner_id = ? AND resolved_at IS NULL`,
    [ownerId],
  );

  const settingRow = await db.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [lastSyncedKey(ownerId)],
  );

  let lastSyncedAt = settingRow?.value ?? null;
  if (!lastSyncedAt) {
    const cursorRow = await db.first<{ latest: string | null }>(
      'SELECT MAX(updated_at) AS latest FROM sync_cursors WHERE owner_id = ?',
      [ownerId],
    );
    lastSyncedAt = cursorRow?.latest ?? null;
  }

  return {
    pending,
    syncing,
    conflict,
    permanentError,
    failedCount,
    synced,
    openConflicts: Number(openConflictRow?.count ?? 0),
    lastSyncedAt,
  };
}

/**
 * Resets all `MAX_RETRIES_EXCEEDED` outbox operations for `ownerId` back to `PENDING`
 * so the user can retry failed cloud syncs cleanly.
 */
export async function retryFailedOperations(
  db: Database,
  ownerId: string,
  options?: { now?: () => string },
): Promise<number> {
  const nowIso = (options?.now ?? (() => new Date().toISOString()))();
  return db.transaction(async (tx) => {
    const countRow = await tx.first<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM sync_queue
       WHERE owner_id = ?
         AND status = 'ERROR'
         AND error_code = 'MAX_RETRIES_EXCEEDED'`,
      [ownerId],
    );
    const count = Number(countRow?.count ?? 0);
    if (count === 0) return 0;
    await tx.run(
      `UPDATE sync_queue
       SET status = 'PENDING',
           retry_count = 0,
           error_code = NULL,
           next_attempt_at = ?
       WHERE owner_id = ?
         AND status = 'ERROR'
         AND error_code = 'MAX_RETRIES_EXCEEDED'`,
      [nowIso, ownerId],
    );
    return count;
  });
}

export function deriveSyncDisplayStatus(params: {
  summary: SyncStatusSummary;
  isLocalOnly?: boolean;
  isConfigured?: boolean;
  isOnline?: boolean;
}): SyncDisplayStatus {
  if (params.isLocalOnly) return 'LOCAL_ONLY';
  if (params.isConfigured === false) return 'UNCONFIGURED';
  if (params.isOnline === false) return 'OFFLINE';
  if (params.summary.openConflicts > 0 || params.summary.conflict > 0) {
    return 'CONFLICT';
  }
  if (
    params.summary.pending > 0 ||
    params.summary.syncing > 0 ||
    params.summary.permanentError > 0
  ) {
    return 'PENDING';
  }
  return 'SYNCED';
}

export async function compactSyncedOperations(
  db: Database,
  ownerId: string,
  options?: CompactSyncedOptions,
): Promise<number> {
  const retainLatest = Math.max(0, Math.floor(options?.retainLatest ?? 0));

  return db.transaction(async (tx) => {
    const totalRow = await tx.first<{ count: number }>(
      "SELECT COUNT(*) AS count FROM sync_queue WHERE owner_id = ? AND status = 'SYNCED'",
      [ownerId],
    );
    const totalSynced = Number(totalRow?.count ?? 0);
    if (totalSynced === 0) return 0;

    if (retainLatest === 0) {
      await tx.run(
        "DELETE FROM sync_queue WHERE owner_id = ? AND status = 'SYNCED'",
        [ownerId],
      );
      return totalSynced;
    }

    if (totalSynced <= retainLatest) return 0;

    const kept = await tx.all<{ rowid: number }>(
      `SELECT rowid FROM sync_queue
       WHERE owner_id = ? AND status = 'SYNCED'
       ORDER BY rowid DESC
       LIMIT ?`,
      [ownerId, retainLatest],
    );

    const lastKept = kept[kept.length - 1];
    if (!lastKept) return 0;
    const minKeptRowid = lastKept.rowid;
    await tx.run(
      "DELETE FROM sync_queue WHERE owner_id = ? AND status = 'SYNCED' AND rowid < ?",
      [ownerId, minKeptRowid],
    );
    return totalSynced - kept.length;
  });
}

function isIdempotentDefaultSeedCollision(
  entityType: EntityType,
  baseRevision: number,
  localRevision: number,
  localPayload: Record<string, unknown>,
  remoteRow: RemoteEntityRow,
): boolean {
  if (baseRevision !== 0 || localRevision !== 1) return false;
  const remotePayload = remoteRow.payload;
  if (entityType === 'meal_slots' || entityType === 'measurement_types') {
    return (
      localPayload.isDefault === true &&
      remotePayload.isDefault === true &&
      typeof localPayload.key === 'string' &&
      localPayload.key === remotePayload.key
    );
  }
  if (entityType === 'exercises') {
    return (
      localPayload.source === 'GYMTRACK' &&
      remotePayload.source === 'GYMTRACK' &&
      typeof localPayload.name === 'string' &&
      localPayload.name === remotePayload.name
    );
  }
  return false;
}

async function recordPushConflict(
  db: Database,
  ownerId: string,
  op: {
    operation_id: string;
    entity_type: EntityType;
    entity_id: string;
    payload: string;
    base_revision: number;
  },
  transport: Pick<BidirectionalSyncTransport, 'getRemoteEntity'>,
  detectedAt: string,
): Promise<'ADOPTED' | 'RECORDED'> {
  let remoteRow: RemoteEntityRow | null = null;
  try {
    remoteRow = await transport.getRemoteEntity({
      ownerId,
      entityType: op.entity_type,
      entityId: op.entity_id,
    });
  } catch {
    remoteRow = null;
  }

  return db.transaction(async (tx) => {
    const localRow = await tx.first<{ revision: number; payload: string }>(
      `SELECT revision, payload FROM ${op.entity_type} WHERE id = ? AND owner_id = ?`,
      [op.entity_id, ownerId],
    );
    const localPayload = (
      localRow ? JSON.parse(localRow.payload) : JSON.parse(op.payload)
    ) as Record<string, unknown>;
    const localRevision =
      localRow?.revision ??
      (typeof localPayload.revision === 'number'
        ? localPayload.revision
        : op.base_revision + 1);

    const matchedRemote = remoteRow;
    if (
      matchedRemote &&
      isIdempotentDefaultSeedCollision(
        op.entity_type,
        op.base_revision,
        localRevision,
        localPayload,
        matchedRemote,
      )
    ) {
      const remoteUpdatedAt =
        typeof matchedRemote.payload.updatedAt === 'string'
          ? matchedRemote.payload.updatedAt
          : matchedRemote.updatedAt;
      await tx.run(
        `INSERT INTO ${op.entity_type}(id, owner_id, revision, payload, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           revision = excluded.revision,
           payload = excluded.payload,
           updated_at = excluded.updated_at`,
        [
          matchedRemote.id,
          ownerId,
          matchedRemote.revision,
          JSON.stringify(matchedRemote.payload),
          remoteUpdatedAt,
        ],
      );
      await tx.run(
        `UPDATE sync_queue
         SET status = 'SYNCED', error_code = NULL
         WHERE operation_id = ? AND owner_id = ?`,
        [op.operation_id, ownerId],
      );
      return 'ADOPTED' as const;
    }

    await upsertSyncConflict(tx, {
      operationId: op.operation_id,
      ownerId,
      entityType: op.entity_type,
      entityId: op.entity_id,
      localRevision,
      remoteRevision: remoteRow?.revision ?? op.base_revision,
      localPayload,
      remotePayload: remoteRow ? remoteRow.payload : null,
      detectedAt,
      resolvedAt: null,
      resolution: null,
    });
    return 'RECORDED' as const;
  });
}

async function pushOutbox(
  db: Database,
  ownerId: string,
  transport: BidirectionalSyncTransport,
  sharedState: SharedAccountSyncState,
  now: () => string,
  scope: 'all' | 'profile',
) {
  sharedState.activeRemote = {
    push: (operation) => transport.applyOperation(operation),
  };
  sharedState.activeNow = now;
  const flushReport = await sharedState.engine.flushWithReport(scope);

  if (flushReport.authExpired) {
    throw new DomainError('AUTH_SESSION_EXPIRED');
  }

  // Recover both newly detected and previously unrecorded conflicts.
  const unrecordedConflicts = await db.all<UnrecordedConflictOpRow>(
    `SELECT q.operation_id, q.owner_id, q.entity_type, q.entity_id, q.payload, q.base_revision
     FROM sync_queue q
     LEFT JOIN sync_conflicts c
       ON c.operation_id = q.operation_id AND c.resolved_at IS NULL
     WHERE q.owner_id = ?
       ${scope === 'profile' ? "AND q.entity_type = 'user_profiles'" : ''}
       AND q.status = 'ERROR'
       AND q.error_code = 'CONFLICT'
       AND c.operation_id IS NULL`,
    [ownerId],
  );
  for (const op of unrecordedConflicts) {
    if (!isSyncableEntityType(op.entity_type)) continue;
    const outcome = await recordPushConflict(
      db,
      ownerId,
      {
        operation_id: op.operation_id,
        entity_type: op.entity_type,
        entity_id: op.entity_id,
        payload: op.payload,
        base_revision: op.base_revision,
      },
      transport,
      now(),
    );
    if (outcome === 'ADOPTED' && flushReport.conflicts > 0) {
      flushReport.conflicts -= 1;
    }
  }

  return flushReport;
}

/** Back up the independent profile stream without pulling or marking a full sync. */
export async function pushProfileChanges(
  db: Database,
  ownerId: string,
  transport: BidirectionalSyncTransport,
  now: () => string,
): Promise<void> {
  const state = getOrCreateSharedSyncState(db, ownerId);
  if (state.profileInFlight) return state.profileInFlight;
  const run = async () => {
    // Let a manual cycle finish before changing the shared engine's transport.
    if (state.inFlight) await state.inFlight.catch(() => undefined);
    await pushOutbox(db, ownerId, transport, state, now, 'profile');
  };
  state.profileInFlight = run().finally(() => {
    state.profileInFlight = null;
    state.activeRemote = null;
  });
  return state.profileInFlight;
}

async function runSyncBidirectionalCycle(
  db: Database,
  ownerId: string,
  transport: BidirectionalSyncTransport,
  sharedState: SharedAccountSyncState,
  options?: SyncBidirectionalOptions,
): Promise<BidirectionalSyncSummary> {
  // A manual sync must still run in full when a profile backup is in progress.
  if (sharedState.profileInFlight)
    await sharedState.profileInFlight.catch(() => undefined);
  const now = options?.now ?? (() => new Date().toISOString());
  const flushReport = await pushOutbox(
    db,
    ownerId,
    transport,
    sharedState,
    now,
    'all',
  );

  // 2. Pull remote changes in FK-safe parent-before-child order without silent overwrite.
  const pull = await pullRemoteChanges(db, ownerId, transport, {
    entityTypes: options?.entityTypes,
    pageSize: options?.pageSize,
    now,
    onApplied: options?.onApplied,
  });

  // 3. Compact old SYNCED operations:
  //    - Explicitly requested (`compact: true` or `retainLatestSynced` provided), OR
  //    - Automatically after a clean sync cycle when SYNCED rows exceed the threshold
  //      (anti-excess guard so small batches don't pay unnecessary write amplification).
  let compactedSyncedOps = 0;
  const cleanCycle =
    flushReport.transportErrors === 0 && !flushReport.authExpired;
  if (options?.compact || options?.retainLatestSynced !== undefined) {
    compactedSyncedOps = await compactSyncedOperations(db, ownerId, {
      retainLatest: options?.retainLatestSynced ?? 0,
    });
  } else if (options?.compact !== false && cleanCycle) {
    const threshold = Math.max(
      1,
      Math.floor(
        options?.autoCompactThreshold ?? DEFAULT_AUTO_COMPACT_SYNCED_THRESHOLD,
      ),
    );
    const syncedRow = await db.first<{ count: number }>(
      "SELECT COUNT(*) AS count FROM sync_queue WHERE owner_id = ? AND status = 'SYNCED'",
      [ownerId],
    );
    const syncedCount = Number(syncedRow?.count ?? 0);
    if (syncedCount > threshold) {
      const retainLatest = Math.min(
        DEFAULT_AUTO_COMPACT_RETAIN_LATEST,
        Math.floor(threshold / 2),
      );
      compactedSyncedOps = await compactSyncedOperations(db, ownerId, {
        retainLatest,
      });
    }
  }

  const syncedAt = now();
  // Only advance lastSyncedAt when the push+pull cycle completed with zero transport errors.
  if (cleanCycle) {
    await db.transaction((tx) =>
      tx.run(
        `INSERT INTO local_settings(key, value) VALUES (?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        [lastSyncedKey(ownerId), syncedAt],
      ),
    );
  }

  const statusSummary = await getSyncStatusSummary(db, ownerId);

  return {
    pushedApplied: flushReport.applied,
    pushedDuplicate: flushReport.duplicates,
    pushedConflicts: flushReport.conflicts,
    pushedPermanentErrors: flushReport.permanentErrors,
    pull,
    compactedSyncedOps,
    pendingCount: statusSummary.pending + statusSummary.syncing,
    unresolvedConflictCount: statusSummary.openConflicts,
    syncedAt: statusSummary.lastSyncedAt ?? syncedAt,
  };
}

export async function syncBidirectional(
  db: Database,
  ownerId: string,
  transport: BidirectionalSyncTransport,
  options?: SyncBidirectionalOptions,
): Promise<BidirectionalSyncSummary> {
  const sharedState = getOrCreateSharedSyncState(
    db,
    ownerId,
    options?.engineOptions,
  );
  if (sharedState.inFlight) {
    return sharedState.inFlight;
  }
  const run = runSyncBidirectionalCycle(
    db,
    ownerId,
    transport,
    sharedState,
    options,
  ).finally(() => {
    sharedState.inFlight = null;
    sharedState.activeRemote = null;
  });
  sharedState.inFlight = run;
  return run;
}
