import type { Database } from '../database/connection';
import {
  assertServerVerifiedGrant,
  type ServerVerificationContext,
} from '../providers/billing';
import type { EntityRepository } from '../repositories/entities';
import {
  entitlementSchema,
  FEATURE_FLAG_KEYS,
  featureFlagCacheRecordSchema,
  subscriptionSchema,
  type BillingProvider as BillingProviderKind,
  type Entitlement,
  type FeatureFlagCacheRecord,
  type FeatureFlagKey,
  type Subscription,
  type SubscriptionStatus,
  type SubscriptionTier,
} from '../types/ecosystemPlatform';
import { DomainError } from '../utils/errors';

/**
 * Sentinel RFC-4122 v4 UUID used in `feature_flags_cache` for global kill-switches
 * that disable a feature for every owner immediately (§159).
 */
export const GLOBAL_FLAG_OWNER_ID = '00000000-0000-4000-8000-000000000000';

export const TIER_RANK: Readonly<Record<SubscriptionTier, number>> = {
  FREE: 0,
  PRO: 1,
  PRO_PLUS: 2,
};

/**
 * Subscription statuses that actively confer tier entitlements (§158).
 * `GRACE_PERIOD` remains entitled while store billing retries payment.
 */
export const ENTITLED_SUBSCRIPTION_STATUSES: readonly SubscriptionStatus[] = [
  'ACTIVE',
  'TRIALING',
  'GRACE_PERIOD',
] as const;

const ENTITLED_STATUS_SET = new Set<SubscriptionStatus>(
  ENTITLED_SUBSCRIPTION_STATUSES,
);

/**
 * Contractual tier-to-feature matrix across all 10 `FEATURE_FLAG_KEYS` (§158–§159).
 * GDPR `DATA_EXPORT`, `SOCIAL_LEADERBOARDS`, and `HEALTH_INTEGRATIONS` stay included in `FREE`.
 * `PRO` unlocks planning/analytics/routines/GLP-1/web companion; `PRO_PLUS` unlocks Smart Logging AI features.
 */
export const TIER_DEFAULT_FEATURES: Readonly<
  Record<SubscriptionTier, Readonly<Record<FeatureFlagKey, boolean>>>
> = {
  FREE: {
    MEAL_SCAN: false,
    VOICE_LOGGING: false,
    MEAL_PLANNER: false,
    ADVANCED_ANALYTICS: false,
    UNLIMITED_ROUTINES: false,
    DATA_EXPORT: true,
    SOCIAL_LEADERBOARDS: true,
    HEALTH_INTEGRATIONS: true,
    GLP1_TRACKING: false,
    WEB_COMPANION: false,
  },
  PRO: {
    MEAL_SCAN: false,
    VOICE_LOGGING: false,
    MEAL_PLANNER: true,
    ADVANCED_ANALYTICS: true,
    UNLIMITED_ROUTINES: true,
    DATA_EXPORT: true,
    SOCIAL_LEADERBOARDS: true,
    HEALTH_INTEGRATIONS: true,
    GLP1_TRACKING: true,
    WEB_COMPANION: true,
  },
  PRO_PLUS: {
    MEAL_SCAN: true,
    VOICE_LOGGING: true,
    MEAL_PLANNER: true,
    ADVANCED_ANALYTICS: true,
    UNLIMITED_ROUTINES: true,
    DATA_EXPORT: true,
    SOCIAL_LEADERBOARDS: true,
    HEALTH_INTEGRATIONS: true,
    GLP1_TRACKING: true,
    WEB_COMPANION: true,
  },
};

export function getMinimumTierForFeature(
  flagKey: FeatureFlagKey,
): SubscriptionTier {
  if (TIER_DEFAULT_FEATURES.FREE[flagKey]) return 'FREE';
  if (TIER_DEFAULT_FEATURES.PRO[flagKey]) return 'PRO';
  return 'PRO_PLUS';
}

export interface ActiveSubscriptionView {
  id: string | null;
  ownerId: string;
  tier: SubscriptionTier;
  effectiveTier: SubscriptionTier;
  status: SubscriptionStatus;
  billingProvider: BillingProviderKind;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  verifiedAt: string | null;
  isSyntheticDefault: boolean;
  isEntitledStatus: boolean;
  record: Subscription | null;
}

export type FeatureFlagEvaluationReason =
  | 'KILL_SWITCH'
  | 'SERVER_ENTITLEMENT'
  | 'SERVER_ENTITLEMENT_DISABLED'
  | 'ENTITLEMENT_EXPIRED'
  | 'SUBSCRIPTION_PRO'
  | 'SUBSCRIPTION_PRO_PLUS'
  | 'TIER_DEFAULT_FREE'
  | 'SUBSCRIPTION_INACTIVE'
  | 'TIER_REQUIRED'
  | 'ROLLOUT_EXCLUDED';

export interface FeatureFlagEvaluation {
  enabled: boolean;
  reason: FeatureFlagEvaluationReason;
}

export interface FeatureFlagRule {
  killSwitch?: boolean;
  minTier?: SubscriptionTier;
  rolloutPercentage?: number;
}

export type FeatureFlagRulesMap = Partial<
  Record<FeatureFlagKey, FeatureFlagRule>
>;

/**
 * Deterministic owner rollout bucket in `[0, 99]` using FNV-1a 32-bit hashing (§159).
 * Pure JS (no Node-only dependencies) so mobile, web, and tests agree identically.
 */
export function computeOwnerRolloutBucket(
  ownerId: string,
  flagKey: FeatureFlagKey,
): number {
  const input = `${ownerId}:${flagKey}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % 100;
}

/**
 * Returns the owner's active server-verified subscription, or a synthetic `FREE` view
 * when no server-pulled subscription row exists (§158).
 */
export async function getActiveSubscription(
  repo: EntityRepository,
  ownerId: string = repo.ownerId,
): Promise<ActiveSubscriptionView> {
  const row = await repo.db.first<{ payload: string }>(
    `SELECT payload FROM subscriptions
     WHERE owner_id = ? AND deleted_at IS NULL
     ORDER BY updated_at DESC, revision DESC
     LIMIT 1`,
    [ownerId],
  );

  if (!row) {
    return {
      id: null,
      ownerId,
      tier: 'FREE',
      effectiveTier: 'FREE',
      status: 'ACTIVE',
      billingProvider: 'NONE',
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      verifiedAt: null,
      isSyntheticDefault: true,
      isEntitledStatus: true,
      record: null,
    };
  }

  const record = subscriptionSchema.parse(JSON.parse(row.payload));
  const isEntitledStatus = ENTITLED_STATUS_SET.has(record.status);
  const effectiveTier: SubscriptionTier = isEntitledStatus
    ? record.tier
    : 'FREE';

  return {
    id: record.id,
    ownerId: record.ownerId,
    tier: record.tier,
    effectiveTier,
    status: record.status,
    billingProvider: record.billingProvider,
    currentPeriodStart: record.currentPeriodStart ?? null,
    currentPeriodEnd: record.currentPeriodEnd ?? null,
    cancelAtPeriodEnd: record.cancelAtPeriodEnd,
    verifiedAt: record.verifiedAt,
    isSyntheticDefault: false,
    isEntitledStatus,
    record,
  };
}

/**
 * Lists all active (non-deleted) server-verified entitlements for an owner (§158–§159).
 */
export async function listOwnerEntitlements(
  repo: EntityRepository,
  ownerId: string = repo.ownerId,
): Promise<Entitlement[]> {
  const rows = await repo.db.all<{ payload: string }>(
    `SELECT payload FROM entitlements
     WHERE owner_id = ? AND deleted_at IS NULL
     ORDER BY feature_key ASC`,
    [ownerId],
  );
  return rows.map((row) => entitlementSchema.parse(JSON.parse(row.payload)));
}

/**
 * Writes a server-pulled subscription directly into SQLite `subscriptions` WITHOUT
 * enqueueing into `sync_queue` (pull-only invariant, §158–§160, §174).
 */
export async function applyServerPulledSubscription(
  db: Database,
  ownerId: string,
  subscription: Subscription,
  verificationContext?: ServerVerificationContext,
): Promise<Subscription> {
  const parsed = subscriptionSchema.parse(subscription);
  if (parsed.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }

  assertServerVerifiedGrant({
    source: verificationContext?.source ?? 'SERVER_PULL',
    serverVerified: verificationContext?.serverVerified ?? true,
    verifiedAt: verificationContext?.verifiedAt ?? parsed.verifiedAt,
    tier: parsed.tier,
    billingProvider: parsed.billingProvider,
  });

  return db.transaction(async (tx) => {
    // Enforce `one_active_subscription` partial unique index when a newer server
    // subscription ID supersedes an older active row for the same owner.
    if (!parsed.deletedAt) {
      const others = await tx.all<{
        id: string;
        revision: number;
        payload: string;
      }>(
        `SELECT id, revision, payload FROM subscriptions
         WHERE owner_id = ? AND deleted_at IS NULL AND id != ?`,
        [ownerId, parsed.id],
      );
      for (const other of others) {
        const otherParsed = subscriptionSchema.parse(JSON.parse(other.payload));
        const superseded: Subscription = {
          ...otherParsed,
          deletedAt: parsed.updatedAt,
          updatedAt: parsed.updatedAt,
        };
        await tx.run(
          `UPDATE subscriptions SET payload = ?, updated_at = ? WHERE id = ? AND owner_id = ?`,
          [JSON.stringify(superseded), superseded.updatedAt, other.id, ownerId],
        );
      }
    }

    const existing = await tx.first<{ revision: number; owner_id: string }>(
      `SELECT revision, owner_id FROM subscriptions WHERE id = ?`,
      [parsed.id],
    );
    if (existing && existing.owner_id !== ownerId) {
      throw new DomainError('NOT_FOUND');
    }

    const payload = JSON.stringify(parsed);
    await tx.run(
      `INSERT INTO subscriptions(id, owner_id, revision, payload, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         revision = excluded.revision,
         payload = excluded.payload,
         updated_at = excluded.updated_at`,
      [parsed.id, ownerId, parsed.revision, payload, parsed.updatedAt],
    );

    return parsed;
  });
}

/**
 * Writes server-pulled entitlements directly into SQLite `entitlements` WITHOUT
 * enqueueing into `sync_queue` (pull-only invariant, §158–§160, §174).
 */
export async function applyServerPulledEntitlements(
  db: Database,
  ownerId: string,
  entitlements: readonly Entitlement[],
  verificationContext?: ServerVerificationContext,
): Promise<Entitlement[]> {
  const parsedList = entitlements.map((item) => {
    const parsed = entitlementSchema.parse(item);
    if (parsed.ownerId !== ownerId) {
      throw new DomainError('NOT_FOUND');
    }
    assertServerVerifiedGrant({
      source: verificationContext?.source ?? 'SERVER_PULL',
      serverVerified: verificationContext?.serverVerified ?? true,
      verifiedAt: verificationContext?.verifiedAt ?? parsed.verifiedAt,
    });
    return parsed;
  });

  if (parsedList.length === 0) {
    return [];
  }

  return db.transaction(async (tx) => {
    for (const parsed of parsedList) {
      if (!parsed.deletedAt) {
        const others = await tx.all<{ id: string; payload: string }>(
          `SELECT id, payload FROM entitlements
           WHERE owner_id = ? AND feature_key = ? AND deleted_at IS NULL AND id != ?`,
          [ownerId, parsed.featureKey, parsed.id],
        );
        for (const other of others) {
          const otherParsed = entitlementSchema.parse(
            JSON.parse(other.payload),
          );
          const superseded: Entitlement = {
            ...otherParsed,
            deletedAt: parsed.updatedAt,
            updatedAt: parsed.updatedAt,
          };
          await tx.run(
            `UPDATE entitlements SET payload = ?, updated_at = ? WHERE id = ? AND owner_id = ?`,
            [
              JSON.stringify(superseded),
              superseded.updatedAt,
              other.id,
              ownerId,
            ],
          );
        }
      }

      const existing = await tx.first<{ owner_id: string }>(
        `SELECT owner_id FROM entitlements WHERE id = ?`,
        [parsed.id],
      );
      if (existing && existing.owner_id !== ownerId) {
        throw new DomainError('NOT_FOUND');
      }

      const payload = JSON.stringify(parsed);
      await tx.run(
        `INSERT INTO entitlements(id, owner_id, revision, payload, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           revision = excluded.revision,
           payload = excluded.payload,
           updated_at = excluded.updated_at`,
        [parsed.id, ownerId, parsed.revision, payload, parsed.updatedAt],
      );
    }

    return parsedList;
  });
}

/**
 * Upserts a record into the local-only `feature_flags_cache` table (§159).
 * Never enqueues into `sync_queue`.
 */
export async function upsertFeatureFlagCache(
  db: Database,
  flag: FeatureFlagCacheRecord,
): Promise<FeatureFlagCacheRecord> {
  const parsed = featureFlagCacheRecordSchema.parse(flag);
  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO feature_flags_cache(owner_id, flag_key, enabled, source, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(owner_id, flag_key) DO UPDATE SET
         enabled = excluded.enabled,
         source = excluded.source,
         updated_at = excluded.updated_at`,
      [
        parsed.owner_id,
        parsed.flag_key,
        parsed.enabled ? 1 : 0,
        parsed.source,
        parsed.updated_at,
      ],
    );
  });
  return parsed;
}

/**
 * Lists cached feature flag rows from the local-only `feature_flags_cache` table (§159).
 */
export async function listFeatureFlagsCache(
  db: Database,
  ownerId?: string,
): Promise<FeatureFlagCacheRecord[]> {
  const rows = ownerId
    ? await db.all<{
        owner_id: string;
        flag_key: string;
        enabled: number;
        source: string;
        updated_at: string;
      }>(
        `SELECT owner_id, flag_key, enabled, source, updated_at
         FROM feature_flags_cache
         WHERE owner_id = ?
         ORDER BY flag_key ASC`,
        [ownerId],
      )
    : await db.all<{
        owner_id: string;
        flag_key: string;
        enabled: number;
        source: string;
        updated_at: string;
      }>(
        `SELECT owner_id, flag_key, enabled, source, updated_at
         FROM feature_flags_cache
         ORDER BY owner_id ASC, flag_key ASC`,
      );

  return rows.map((row) =>
    featureFlagCacheRecordSchema.parse({
      owner_id: row.owner_id,
      flag_key: row.flag_key,
      enabled: Boolean(row.enabled),
      source: row.source,
      updated_at: row.updated_at,
    }),
  );
}

/**
 * Removes one or all local-only `feature_flags_cache` rows for an owner.
 */
export async function clearFeatureFlagCache(
  db: Database,
  ownerId: string,
  flagKey?: FeatureFlagKey,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (flagKey) {
      await tx.run(
        `DELETE FROM feature_flags_cache WHERE owner_id = ? AND flag_key = ?`,
        [ownerId, flagKey],
      );
    } else {
      await tx.run(`DELETE FROM feature_flags_cache WHERE owner_id = ?`, [
        ownerId,
      ]);
    }
  });
}

function isEntitlementExpired(
  entitlement: Entitlement,
  nowMs: number,
): boolean {
  if (!entitlement.expiresAt) return false;
  const expiresMs = Date.parse(entitlement.expiresAt);
  if (Number.isNaN(expiresMs)) return true;
  return expiresMs <= nowMs;
}

function evaluateSingleFlag(params: {
  ownerId: string;
  flagKey: FeatureFlagKey;
  nowMs: number;
  subscription: ActiveSubscriptionView;
  entitlement: Entitlement | undefined;
  ownerCache: FeatureFlagCacheRecord | undefined;
  globalCache: FeatureFlagCacheRecord | undefined;
  rule: FeatureFlagRule | undefined;
}): FeatureFlagEvaluation {
  const {
    ownerId,
    flagKey,
    nowMs,
    subscription,
    entitlement,
    ownerCache,
    globalCache,
    rule,
  } = params;

  // 1. Kill-switches always win immediately (fail-closed safety §159).
  if (rule?.killSwitch === true) {
    return { enabled: false, reason: 'KILL_SWITCH' };
  }
  if (globalCache && !globalCache.enabled) {
    return { enabled: false, reason: 'KILL_SWITCH' };
  }
  if (ownerCache && !ownerCache.enabled && ownerCache.source !== 'DEFAULT') {
    return { enabled: false, reason: 'KILL_SWITCH' };
  }

  // 2. Server-verified entitlements (ignoring expired rows).
  let hadExpiredEntitlement = false;
  if (entitlement) {
    if (isEntitlementExpired(entitlement, nowMs)) {
      hadExpiredEntitlement = true;
    } else {
      if (!entitlement.enabled) {
        return { enabled: false, reason: 'SERVER_ENTITLEMENT_DISABLED' };
      }
      if (
        rule?.rolloutPercentage !== undefined &&
        entitlement.sourceTier !== 'OVERRIDE'
      ) {
        const clamped = Math.max(0, Math.min(100, rule.rolloutPercentage));
        if (computeOwnerRolloutBucket(ownerId, flagKey) >= clamped) {
          return { enabled: false, reason: 'ROLLOUT_EXCLUDED' };
        }
      }
      return { enabled: true, reason: 'SERVER_ENTITLEMENT' };
    }
  }

  // 3. Server-verified subscription tier + minimum tier rule.
  const requiredTier = rule?.minTier ?? getMinimumTierForFeature(flagKey);
  const meetsTier =
    TIER_RANK[subscription.effectiveTier] >= TIER_RANK[requiredTier] &&
    (rule?.minTier !== undefined ||
      TIER_DEFAULT_FEATURES[subscription.effectiveTier][flagKey]);

  if (!meetsTier) {
    if (hadExpiredEntitlement) {
      return { enabled: false, reason: 'ENTITLEMENT_EXPIRED' };
    }
    if (
      !subscription.isEntitledStatus &&
      TIER_RANK[subscription.tier] >= TIER_RANK[requiredTier]
    ) {
      return { enabled: false, reason: 'SUBSCRIPTION_INACTIVE' };
    }
    return { enabled: false, reason: 'TIER_REQUIRED' };
  }

  // 4. Deterministic owner rollout hash gate (when configured).
  if (rule?.rolloutPercentage !== undefined) {
    const clamped = Math.max(0, Math.min(100, rule.rolloutPercentage));
    const bucket = computeOwnerRolloutBucket(ownerId, flagKey);
    if (bucket >= clamped) {
      return { enabled: false, reason: 'ROLLOUT_EXCLUDED' };
    }
  }

  if (subscription.effectiveTier === 'PRO_PLUS') {
    return { enabled: true, reason: 'SUBSCRIPTION_PRO_PLUS' };
  }
  if (subscription.effectiveTier === 'PRO') {
    return { enabled: true, reason: 'SUBSCRIPTION_PRO' };
  }
  return { enabled: true, reason: 'TIER_DEFAULT_FREE' };
}

/**
 * Evaluates all 10 contractual feature flags for an owner (§158–§159).
 */
export async function evaluateAllFeatureFlags(
  db: Database,
  repo: EntityRepository,
  ownerId: string = repo.ownerId,
  nowIso?: string,
  rules?: FeatureFlagRulesMap,
): Promise<Record<FeatureFlagKey, FeatureFlagEvaluation>> {
  const effectiveNow = nowIso ?? repo.runtime.now();
  const nowMs = Date.parse(effectiveNow);

  const [subscription, entitlements, ownerCacheRows, globalCacheRows] =
    await Promise.all([
      getActiveSubscription(repo, ownerId),
      listOwnerEntitlements(repo, ownerId),
      listFeatureFlagsCache(db, ownerId),
      ownerId === GLOBAL_FLAG_OWNER_ID
        ? Promise.resolve<FeatureFlagCacheRecord[]>([])
        : listFeatureFlagsCache(db, GLOBAL_FLAG_OWNER_ID),
    ]);

  const entitlementByFlag = new Map<FeatureFlagKey, Entitlement>();
  for (const item of entitlements) {
    entitlementByFlag.set(item.featureKey, item);
  }
  const ownerCacheByFlag = new Map<FeatureFlagKey, FeatureFlagCacheRecord>();
  for (const item of ownerCacheRows) {
    ownerCacheByFlag.set(item.flag_key, item);
  }
  const globalCacheByFlag = new Map<FeatureFlagKey, FeatureFlagCacheRecord>();
  for (const item of globalCacheRows) {
    globalCacheByFlag.set(item.flag_key, item);
  }

  const result = {} as Record<FeatureFlagKey, FeatureFlagEvaluation>;
  for (const flagKey of FEATURE_FLAG_KEYS) {
    result[flagKey] = evaluateSingleFlag({
      ownerId,
      flagKey,
      nowMs,
      subscription,
      entitlement: entitlementByFlag.get(flagKey),
      ownerCache: ownerCacheByFlag.get(flagKey),
      globalCache: globalCacheByFlag.get(flagKey),
      rule: rules?.[flagKey],
    });
  }
  return result;
}

/**
 * Evaluates a single feature flag for an owner (§158–§159).
 */
export async function isFeatureEnabled(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  flagKey: FeatureFlagKey,
  nowIso?: string,
  rules?: FeatureFlagRulesMap,
): Promise<boolean> {
  const all = await evaluateAllFeatureFlags(db, repo, ownerId, nowIso, rules);
  return all[flagKey].enabled;
}
