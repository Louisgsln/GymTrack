import type { Database } from './connection';

/**
 * Migration v20: Covering composite index on `sync_queue(owner_id, status, created_at)`
 * so pull/status queries ordering by `created_at` never trigger `USE TEMP B-TREE` (P2-27).
 */
export const v20SyncPerfMigration = {
  version: 20,
  sql: `
    CREATE INDEX IF NOT EXISTS idx_sync_queue_owner_status_created
      ON sync_queue(owner_id, status, created_at);
  `,
} as const;

export const DEFAULT_OP_RECEIPT_RETAIN_LATEST = 100;
export const DEFAULT_OP_RECEIPT_MAX_AGE_DAYS = 30;

function extractReceiptTimestampMs(rawValue: string): number | null {
  try {
    const parsed: unknown = JSON.parse(rawValue);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const record = parsed as Record<string, unknown>;
    for (const field of ['createdAt', 'recordedAt', 'loggedAt', 'timestamp']) {
      const candidate = record[field];
      if (typeof candidate === 'string') {
        const ms = Date.parse(candidate);
        if (Number.isFinite(ms)) return ms;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Purges old idempotency receipts (`nutrition-op:<ownerId>:*` and
 * `health-op:<ownerId>:*`) from `local_settings`, retaining at most the
 * `retainLatest` newest receipts (default 100) and pruning any timestamped
 * receipts older than `maxAgeDays` (default 30 days) (P2-27).
 */
export async function purgeExpiredOpReceipts(
  db: Database,
  ownerId: string,
  options?: {
    retainLatest?: number;
    maxAgeDays?: number;
    nowIso?: string;
  },
): Promise<number> {
  const retainLatest = Math.max(
    0,
    Math.floor(options?.retainLatest ?? DEFAULT_OP_RECEIPT_RETAIN_LATEST),
  );
  const maxAgeDays = Math.max(
    1,
    Math.floor(options?.maxAgeDays ?? DEFAULT_OP_RECEIPT_MAX_AGE_DAYS),
  );
  const nowMs = Date.parse(options?.nowIso ?? new Date().toISOString());
  const cutoffMs = Number.isFinite(nowMs)
    ? nowMs - maxAgeDays * 86_400_000
    : null;

  const nutritionPrefix = `nutrition-op:${ownerId}:`;
  const healthPrefix = `health-op:${ownerId}:`;
  const rows = await db.all<{ key: string; value: string }>(
    `SELECT key, value
     FROM local_settings
     WHERE key LIKE ? OR key LIKE ?
     ORDER BY rowid DESC`,
    [`${nutritionPrefix}%`, `${healthPrefix}%`],
  );

  const keysToDelete: string[] = [];
  let kept = 0;
  for (const row of rows) {
    if (
      !row.key.startsWith(nutritionPrefix) &&
      !row.key.startsWith(healthPrefix)
    ) {
      continue;
    }
    const tsMs = extractReceiptTimestampMs(row.value);
    const expiredByAge = cutoffMs !== null && tsMs !== null && tsMs < cutoffMs;
    if (expiredByAge || kept >= retainLatest) {
      keysToDelete.push(row.key);
    } else {
      kept += 1;
    }
  }

  if (keysToDelete.length === 0) return 0;

  await db.transaction(async (tx) => {
    for (let i = 0; i < keysToDelete.length; i += 200) {
      const chunk = keysToDelete.slice(i, i + 200);
      const placeholders = chunk.map(() => '?').join(',');
      await tx.run(
        `DELETE FROM local_settings WHERE key IN (${placeholders})`,
        chunk,
      );
    }
  });

  return keysToDelete.length;
}
