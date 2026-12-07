import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import { DomainError } from '../utils/errors';

// ---------------------------------------------------------------------------
// Rate-Limit Policies & Domain Errors (§225)
// ---------------------------------------------------------------------------

export interface RateLimitPolicy {
  readonly action: RateLimitAction;
  readonly maxHits: number;
  readonly windowSeconds: number;
}

export const DEFAULT_RATE_LIMITS = {
  POST_CREATE: {
    action: 'POST_CREATE',
    maxHits: 10,
    windowSeconds: 3600,
  },
  COMMENT_CREATE: {
    action: 'COMMENT_CREATE',
    maxHits: 30,
    windowSeconds: 3600,
  },
  REPORT_SUBMIT: {
    action: 'REPORT_SUBMIT',
    maxHits: 10,
    windowSeconds: 86400,
  },
  FOOD_REPORT_SUBMIT: {
    action: 'FOOD_REPORT_SUBMIT',
    maxHits: 15,
    windowSeconds: 86400,
  },
  MEAL_SCAN: {
    action: 'MEAL_SCAN',
    maxHits: 15,
    windowSeconds: 86400,
  },
  SHARE_LINK_CREATE: {
    action: 'SHARE_LINK_CREATE',
    maxHits: 10,
    windowSeconds: 86400,
  },
} as const;

export type RateLimitAction = keyof typeof DEFAULT_RATE_LIMITS;

export class RateLimitExceededError extends DomainError {
  readonly action: string;
  readonly maxHits: number;
  readonly retryAfterSeconds: number;
  readonly resetAt: string;

  constructor(details: {
    action: string;
    maxHits: number;
    retryAfterSeconds: number;
    resetAt: string;
  }) {
    super('RATE_LIMIT_EXCEEDED');
    this.action = details.action;
    this.maxHits = details.maxHits;
    this.retryAfterSeconds = details.retryAfterSeconds;
    this.resetAt = details.resetAt;
    this.message = `RATE_LIMIT_EXCEEDED: retry after ${details.retryAfterSeconds}s (resets at ${details.resetAt})`;
  }
}

export class QuotaExceededError extends DomainError {
  readonly quotaKey: string;
  readonly limit: number;
  readonly used: number;
  readonly diaryDate: string;

  constructor(details: {
    quotaKey: string;
    limit: number;
    used: number;
    diaryDate: string;
  }) {
    super('QUOTA_EXCEEDED');
    this.quotaKey = details.quotaKey;
    this.limit = details.limit;
    this.used = details.used;
    this.diaryDate = details.diaryDate;
    this.message = `QUOTA_EXCEEDED: ${details.quotaKey} (${details.used}/${details.limit} on ${details.diaryDate})`;
  }
}

// ---------------------------------------------------------------------------
// Input / Output Contracts
// ---------------------------------------------------------------------------

export interface ConsumeRateLimitInput {
  action: string;
  maxHits: number;
  windowSeconds: number;
  nowIso?: string;
  cost?: number;
}

export interface RateLimitResult {
  allowed: true;
  action: string;
  count: number;
  maxHits: number;
  remaining: number;
  windowStart: string;
  resetAt: string;
}

export interface CheckDailyQuotaInput {
  quotaKey: string;
  limit: number;
  diaryDate: string;
  consume?: boolean;
  cost?: number;
  nowIso?: string;
}

export interface DailyQuotaResult {
  allowed: true;
  quotaKey: string;
  diaryDate: string;
  used: number;
  limit: number;
  remaining: number;
}

interface BucketRow {
  owner_id: string;
  action_key: string;
  window_start: string;
  count: number;
  updated_at: string;
}

const uuidSchema = z.uuid();
const actionKeySchema = z.string().trim().min(1).max(120);
const isoDateSchema = z.iso.date();
const isoDatetimeSchema = z.iso.datetime();
const positiveIntSchema = z.number().int().positive();
const nonNegativeIntSchema = z.number().int().nonnegative();

// ---------------------------------------------------------------------------
// Local-Only Rate Limiting & Daily Quota Guards (§225)
// ---------------------------------------------------------------------------

/**
 * Consume hits against a local-only `rate_limit_buckets` window for `(ownerId, action)`.
 * - Increments hit count inside an active window.
 * - Resets expired windows automatically.
 * - Throws `RateLimitExceededError` (`DomainError` with `code === 'RATE_LIMIT_EXCEEDED'`,
 *   `retryAfterSeconds`, and `resetAt`) when the window limit is exceeded.
 */
export async function consumeRateLimit(
  db: Database,
  ownerId: string,
  input: ConsumeRateLimitInput,
): Promise<RateLimitResult> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const action = actionKeySchema.parse(input.action);
  const maxHits = positiveIntSchema.parse(input.maxHits);
  const windowSeconds = positiveIntSchema.parse(input.windowSeconds);
  const cost = positiveIntSchema.parse(input.cost ?? 1);
  const nowIso = isoDatetimeSchema.parse(
    input.nowIso ?? new Date().toISOString(),
  );
  const nowMs = Date.parse(nowIso);
  const windowMs = windowSeconds * 1000;

  return db.transaction(async (tx) => {
    const existing = await tx.first<BucketRow>(
      `SELECT owner_id, action_key, window_start, count, updated_at
       FROM rate_limit_buckets
       WHERE owner_id = ? AND action_key = ?
       ORDER BY window_start DESC
       LIMIT 1`,
      [validOwnerId, action],
    );

    if (existing) {
      const windowStartMs = Date.parse(existing.window_start);
      const elapsedMs = nowMs - windowStartMs;

      if (elapsedMs >= 0 && elapsedMs < windowMs) {
        const resetAtMs = windowStartMs + windowMs;
        const resetAt = new Date(resetAtMs).toISOString();
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((resetAtMs - nowMs) / 1000),
        );

        if (existing.count + cost > maxHits) {
          throw new RateLimitExceededError({
            action,
            maxHits,
            retryAfterSeconds,
            resetAt,
          });
        }

        const nextCount = existing.count + cost;
        await tx.run(
          `UPDATE rate_limit_buckets
           SET count = ?, updated_at = ?
           WHERE owner_id = ? AND action_key = ? AND window_start = ?`,
          [nextCount, nowIso, validOwnerId, action, existing.window_start],
        );

        return {
          allowed: true,
          action,
          count: nextCount,
          maxHits,
          remaining: maxHits - nextCount,
          windowStart: existing.window_start,
          resetAt,
        };
      }

      // Previous window expired -> clean up old rows for this (owner, action)
      await tx.run(
        `DELETE FROM rate_limit_buckets
         WHERE owner_id = ? AND action_key = ?`,
        [validOwnerId, action],
      );
    }

    const resetAt = new Date(nowMs + windowMs).toISOString();
    if (cost > maxHits) {
      throw new RateLimitExceededError({
        action,
        maxHits,
        retryAfterSeconds: windowSeconds,
        resetAt,
      });
    }

    await tx.run(
      `INSERT INTO rate_limit_buckets(owner_id, action_key, window_start, count, updated_at)
       VALUES (?, ?, ?, ?, ?)`,
      [validOwnerId, action, nowIso, cost, nowIso],
    );

    return {
      allowed: true,
      action,
      count: cost,
      maxHits,
      remaining: maxHits - cost,
      windowStart: nowIso,
      resetAt,
    };
  });
}

/**
 * Enforce and track a per-day quota for `(ownerId, quotaKey, diaryDate)` backed by
 * local-only `rate_limit_buckets`. Throws `QuotaExceededError` (`DomainError` with
 * `code === 'QUOTA_EXCEEDED'`) when exceeded.
 */
export async function checkDailyQuota(
  db: Database,
  ownerId: string,
  input: CheckDailyQuotaInput,
): Promise<DailyQuotaResult> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const quotaKey = actionKeySchema.parse(input.quotaKey);
  const limit = nonNegativeIntSchema.parse(input.limit);
  const diaryDate = isoDateSchema.parse(input.diaryDate);
  const consume = input.consume !== false;
  const cost = positiveIntSchema.parse(input.cost ?? 1);
  const nowIso = isoDatetimeSchema.parse(
    input.nowIso ?? `${diaryDate}T00:00:00.000Z`,
  );

  const actionKey = `daily_quota:${quotaKey}`;
  const windowStart = `${diaryDate}T00:00:00.000Z`;

  return db.transaction(async (tx) => {
    const existing = await tx.first<BucketRow>(
      `SELECT owner_id, action_key, window_start, count, updated_at
       FROM rate_limit_buckets
       WHERE owner_id = ? AND action_key = ? AND window_start = ?`,
      [validOwnerId, actionKey, windowStart],
    );

    const current = existing?.count ?? 0;

    if (consume ? current + cost > limit : current >= limit) {
      throw new QuotaExceededError({
        quotaKey,
        limit,
        used: current,
        diaryDate,
      });
    }

    if (!consume) {
      return {
        allowed: true,
        quotaKey,
        diaryDate,
        used: current,
        limit,
        remaining: Math.max(0, limit - current),
      };
    }

    const nextUsed = current + cost;
    await tx.run(
      `INSERT INTO rate_limit_buckets(owner_id, action_key, window_start, count, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(owner_id, action_key, window_start)
       DO UPDATE SET count = excluded.count, updated_at = excluded.updated_at`,
      [validOwnerId, actionKey, windowStart, nextUsed, nowIso],
    );

    return {
      allowed: true,
      quotaKey,
      diaryDate,
      used: nextUsed,
      limit,
      remaining: Math.max(0, limit - nextUsed),
    };
  });
}

/**
 * Permanently delete expired `rate_limit_buckets` rows whose `updated_at` is strictly
 * older than `olderThanIso`. Returns the count of deleted buckets.
 */
export async function purgeExpiredRateLimitBuckets(
  db: SqlConnection,
  olderThanIso: string,
): Promise<number> {
  const cutoff = isoDatetimeSchema.parse(olderThanIso);
  const countRow = await db.first<{ count: number }>(
    `SELECT COUNT(*) AS count
     FROM rate_limit_buckets
     WHERE updated_at < ?`,
    [cutoff],
  );
  const deletedCount = Number(countRow?.count ?? 0);
  if (deletedCount === 0) return 0;

  await db.run(
    `DELETE FROM rate_limit_buckets
     WHERE updated_at < ?`,
    [cutoff],
  );
  return deletedCount;
}
