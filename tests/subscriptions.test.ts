import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrate } from '../src/database/migrations';
import {
  assertServerVerifiedGrant,
  resolveBillingFeatureDisplayState,
  UnconfiguredBillingProvider,
  unconfiguredBillingProvider,
} from '../src/providers/billing';
import { EntityRepository } from '../src/repositories/entities';
import {
  applyServerPulledEntitlements,
  applyServerPulledSubscription,
  clearFeatureFlagCache,
  computeOwnerRolloutBucket,
  evaluateAllFeatureFlags,
  getActiveSubscription,
  GLOBAL_FLAG_OWNER_ID,
  isFeatureEnabled,
  listFeatureFlagsCache,
  listOwnerEntitlements,
  TIER_DEFAULT_FEATURES,
  upsertFeatureFlagCache,
} from '../src/services/subscriptions';
import { FEATURE_FLAG_KEYS } from '../src/types/ecosystemPlatform';
import { DomainError } from '../src/utils/errors';
import {
  entitlementInput,
  nodeDatabase,
  setup,
  subscriptionInput,
} from './helpers/database';

async function countSyncQueue(
  db: Awaited<ReturnType<typeof setup>>['db'],
): Promise<number> {
  const row = await db.first<{ count: number }>(
    `SELECT COUNT(*) AS count FROM sync_queue`,
  );
  return row?.count ?? 0;
}

describe('Subscriptions, Feature Flags & Server-Verified Billing (§158–§160)', () => {
  it('defaults cleanly to synthetic FREE tier with GDPR-free features when no server row exists', async () => {
    const sys = await setup();
    try {
      const sub = await getActiveSubscription(sys.repo, sys.ownerId);
      expect(sub.tier).toBe('FREE');
      expect(sub.effectiveTier).toBe('FREE');
      expect(sub.status).toBe('ACTIVE');
      expect(sub.billingProvider).toBe('NONE');
      expect(sub.isSyntheticDefault).toBe(true);
      expect(sub.isEntitledStatus).toBe(true);
      expect(sub.record).toBeNull();

      const entitlements = await listOwnerEntitlements(sys.repo, sys.ownerId);
      expect(entitlements).toEqual([]);

      const flags = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      expect(Object.keys(flags).sort()).toEqual([...FEATURE_FLAG_KEYS].sort());

      for (const flagKey of FEATURE_FLAG_KEYS) {
        const expected = TIER_DEFAULT_FEATURES.FREE[flagKey];
        expect(flags[flagKey].enabled).toBe(expected);
        expect(
          await isFeatureEnabled(sys.db, sys.repo, sys.ownerId, flagKey),
        ).toBe(expected);
      }
      expect(flags.DATA_EXPORT).toEqual({
        enabled: true,
        reason: 'TIER_DEFAULT_FREE',
      });
      expect(flags.MEAL_SCAN).toEqual({
        enabled: false,
        reason: 'TIER_REQUIRED',
      });
      expect(await countSyncQueue(sys.db)).toBe(0);
    } finally {
      sys.close();
    }
  });

  it('rejects client self-grant attempts with BILLING_SERVER_VERIFICATION_REQUIRED and blocks local override spoofing', async () => {
    const sys = await setup();
    try {
      const expectBillingError = (fn: () => unknown) => {
        try {
          fn();
          expect.unreachable('Expected BILLING_SERVER_VERIFICATION_REQUIRED');
        } catch (error) {
          expect(error).toBeInstanceOf(DomainError);
          expect((error as DomainError).code).toBe(
            'BILLING_SERVER_VERIFICATION_REQUIRED',
          );
        }
      };

      expectBillingError(() => assertServerVerifiedGrant(null));
      expectBillingError(() =>
        assertServerVerifiedGrant({
          source: 'CLIENT',
          serverVerified: false,
          tier: 'PRO',
        }),
      );
      expectBillingError(() =>
        assertServerVerifiedGrant({
          source: 'LOCAL',
          serverVerified: true,
          verifiedAt: sys.clock.value,
          tier: 'PRO_PLUS',
          billingProvider: 'APP_STORE',
        }),
      );
      expectBillingError(() =>
        assertServerVerifiedGrant({
          source: 'SERVER_PULL',
          serverVerified: true,
          verifiedAt: sys.clock.value,
          tier: 'PRO',
          billingProvider: 'NONE',
        }),
      );
      expectBillingError(() =>
        assertServerVerifiedGrant({
          source: 'SERVER_PULL',
          serverVerified: true,
          verifiedAt: 'not-a-timestamp',
          tier: 'PRO',
          billingProvider: 'STRIPE',
        }),
      );

      // Applying subscription with client verification context fails and writes nothing
      const forgedSub = subscriptionInput(sys.repo, {
        tier: 'PRO_PLUS',
        status: 'ACTIVE',
        billingProvider: 'APP_STORE',
      });
      await expect(
        applyServerPulledSubscription(sys.db, sys.ownerId, forgedSub, {
          source: 'CLIENT',
          serverVerified: false,
          verifiedAt: sys.clock.value,
        }),
      ).rejects.toThrowError(
        new DomainError('BILLING_SERVER_VERIFICATION_REQUIRED'),
      );

      // Paid tier with billingProvider NONE is also rejected
      const noneProviderSub = subscriptionInput(sys.repo, {
        tier: 'PRO',
        status: 'ACTIVE',
        billingProvider: 'NONE',
      });
      await expect(
        applyServerPulledSubscription(sys.db, sys.ownerId, noneProviderSub),
      ).rejects.toThrowError(
        new DomainError('BILLING_SERVER_VERIFICATION_REQUIRED'),
      );

      // Local feature_flags_cache override enabled=true MUST NOT unlock paid features
      await upsertFeatureFlagCache(sys.db, {
        owner_id: sys.ownerId,
        flag_key: 'MEAL_SCAN',
        enabled: true,
        source: 'LOCAL_OVERRIDE',
        updated_at: sys.clock.value,
      });
      expect(
        await isFeatureEnabled(sys.db, sys.repo, sys.ownerId, 'MEAL_SCAN'),
      ).toBe(false);
      expect(await countSyncQueue(sys.db)).toBe(0);
    } finally {
      sys.close();
    }
  });

  it('applies server-pulled PRO and PRO_PLUS subscriptions with 0 outbox ops and handles statuses accurately', async () => {
    const sys = await setup();
    try {
      const proSub = subscriptionInput(sys.repo, {
        tier: 'PRO',
        status: 'ACTIVE',
        billingProvider: 'APP_STORE',
        currentPeriodStart: '2026-09-01T00:00:00.000Z',
        currentPeriodEnd: '2026-10-01T00:00:00.000Z',
      });
      await applyServerPulledSubscription(sys.db, sys.ownerId, proSub);

      // Pull-only invariant: zero outbox operations enqueued
      expect(await countSyncQueue(sys.db)).toBe(0);

      const activePro = await getActiveSubscription(sys.repo, sys.ownerId);
      expect(activePro.isSyntheticDefault).toBe(false);
      expect(activePro.tier).toBe('PRO');
      expect(activePro.effectiveTier).toBe('PRO');
      expect(activePro.billingProvider).toBe('APP_STORE');

      const proFlags = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      expect(proFlags.MEAL_PLANNER).toEqual({
        enabled: true,
        reason: 'SUBSCRIPTION_PRO',
      });
      expect(proFlags.ADVANCED_ANALYTICS.enabled).toBe(true);
      expect(proFlags.UNLIMITED_ROUTINES.enabled).toBe(true);
      expect(proFlags.GLP1_TRACKING.enabled).toBe(true);
      expect(proFlags.WEB_COMPANION.enabled).toBe(true);
      expect(proFlags.MEAL_SCAN).toEqual({
        enabled: false,
        reason: 'TIER_REQUIRED',
      });
      expect(proFlags.VOICE_LOGGING.enabled).toBe(false);

      // TRIALING and GRACE_PERIOD remain entitled
      await applyServerPulledSubscription(sys.db, sys.ownerId, {
        ...proSub,
        revision: 2,
        status: 'GRACE_PERIOD',
        updatedAt: '2026-09-06T12:00:00.000Z',
      });
      expect(
        await isFeatureEnabled(sys.db, sys.repo, sys.ownerId, 'MEAL_PLANNER'),
      ).toBe(true);

      // EXPIRED drops effectiveTier back to FREE
      await applyServerPulledSubscription(sys.db, sys.ownerId, {
        ...proSub,
        revision: 3,
        status: 'EXPIRED',
        updatedAt: '2026-09-07T12:00:00.000Z',
      });
      const expiredView = await getActiveSubscription(sys.repo, sys.ownerId);
      expect(expiredView.tier).toBe('PRO');
      expect(expiredView.effectiveTier).toBe('FREE');
      expect(expiredView.isEntitledStatus).toBe(false);
      const expiredFlags = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      expect(expiredFlags.MEAL_PLANNER).toEqual({
        enabled: false,
        reason: 'SUBSCRIPTION_INACTIVE',
      });
      expect(expiredFlags.DATA_EXPORT.enabled).toBe(true);

      // Superseding with a brand-new server subscription ID (PRO_PLUS TRIALING)
      const proPlusSub = subscriptionInput(sys.repo, {
        id: randomUUID(),
        tier: 'PRO_PLUS',
        status: 'TRIALING',
        billingProvider: 'PLAY_STORE',
        updatedAt: '2026-09-08T12:00:00.000Z',
        verifiedAt: '2026-09-08T12:00:00.000Z',
      });
      await applyServerPulledSubscription(sys.db, sys.ownerId, proPlusSub);

      const proPlusFlags = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      for (const flagKey of FEATURE_FLAG_KEYS) {
        expect(proPlusFlags[flagKey]).toEqual({
          enabled: true,
          reason: 'SUBSCRIPTION_PRO_PLUS',
        });
      }
      expect(await countSyncQueue(sys.db)).toBe(0);
    } finally {
      sys.close();
    }
  });

  it('honors unexpired server entitlements, denies expired entitlements, and writes 0 outbox ops', async () => {
    const sys = await setup();
    try {
      const promoGrant = entitlementInput(sys.repo, {
        featureKey: 'MEAL_SCAN',
        enabled: true,
        sourceTier: 'OVERRIDE',
        expiresAt: '2026-09-10T00:00:00.000Z',
        verifiedAt: '2026-09-05T12:00:00.000Z',
      });
      await applyServerPulledEntitlements(sys.db, sys.ownerId, [promoGrant]);

      expect(await countSyncQueue(sys.db)).toBe(0);
      expect((await listOwnerEntitlements(sys.repo, sys.ownerId)).length).toBe(
        1,
      );

      // Before expiry: unlocked by server entitlement even on FREE tier
      const beforeFlags = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
        '2026-09-09T23:59:59.000Z',
      );
      expect(beforeFlags.MEAL_SCAN).toEqual({
        enabled: true,
        reason: 'SERVER_ENTITLEMENT',
      });

      // At/after expiry: denied with ENTITLEMENT_EXPIRED
      const afterFlags = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
        '2026-09-10T00:00:00.000Z',
      );
      expect(afterFlags.MEAL_SCAN).toEqual({
        enabled: false,
        reason: 'ENTITLEMENT_EXPIRED',
      });
      expect(
        await isFeatureEnabled(
          sys.db,
          sys.repo,
          sys.ownerId,
          'MEAL_SCAN',
          '2026-09-10T00:00:01.000Z',
        ),
      ).toBe(false);

      // Explicit server deny overrides even a PRO_PLUS subscription
      await applyServerPulledSubscription(
        sys.db,
        sys.ownerId,
        subscriptionInput(sys.repo, {
          tier: 'PRO_PLUS',
          status: 'ACTIVE',
          billingProvider: 'STRIPE',
        }),
      );
      await applyServerPulledEntitlements(sys.db, sys.ownerId, [
        entitlementInput(sys.repo, {
          id: randomUUID(),
          featureKey: 'VOICE_LOGGING',
          enabled: false,
          sourceTier: 'OVERRIDE',
          expiresAt: null,
          updatedAt: '2026-09-06T00:00:00.000Z',
          verifiedAt: '2026-09-06T00:00:00.000Z',
        }),
      ]);
      const deniedFlags = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      expect(deniedFlags.VOICE_LOGGING).toEqual({
        enabled: false,
        reason: 'SERVER_ENTITLEMENT_DISABLED',
      });
      expect(deniedFlags.MEAL_SCAN.enabled).toBe(true);
      expect(await countSyncQueue(sys.db)).toBe(0);
    } finally {
      sys.close();
    }
  });

  it('disables features immediately via local and global feature_flags_cache kill-switches', async () => {
    const sys = await setup();
    try {
      await applyServerPulledSubscription(
        sys.db,
        sys.ownerId,
        subscriptionInput(sys.repo, {
          tier: 'PRO_PLUS',
          status: 'ACTIVE',
          billingProvider: 'SERVER_GRANT',
        }),
      );
      expect(
        await isFeatureEnabled(sys.db, sys.repo, sys.ownerId, 'VOICE_LOGGING'),
      ).toBe(true);

      // Owner-level kill-switch in feature_flags_cache disables immediately
      await upsertFeatureFlagCache(sys.db, {
        owner_id: sys.ownerId,
        flag_key: 'VOICE_LOGGING',
        enabled: false,
        source: 'LOCAL_OVERRIDE',
        updated_at: sys.clock.value,
      });

      const cached = await listFeatureFlagsCache(sys.db, sys.ownerId);
      expect(cached).toHaveLength(1);
      expect(cached[0]).toMatchObject({
        owner_id: sys.ownerId,
        flag_key: 'VOICE_LOGGING',
        enabled: false,
        source: 'LOCAL_OVERRIDE',
      });

      const killed = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      expect(killed.VOICE_LOGGING).toEqual({
        enabled: false,
        reason: 'KILL_SWITCH',
      });
      expect(killed.MEAL_SCAN.enabled).toBe(true);

      // Global kill-switch disables across all owners
      await upsertFeatureFlagCache(sys.db, {
        owner_id: GLOBAL_FLAG_OWNER_ID,
        flag_key: 'MEAL_SCAN',
        enabled: false,
        source: 'SERVER_ENTITLEMENT',
        updated_at: sys.clock.value,
      });
      const globalKilled = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      expect(globalKilled.MEAL_SCAN).toEqual({
        enabled: false,
        reason: 'KILL_SWITCH',
      });

      // Clearing the kill-switch immediately restores access
      await clearFeatureFlagCache(sys.db, sys.ownerId, 'VOICE_LOGGING');
      expect(
        await isFeatureEnabled(sys.db, sys.repo, sys.ownerId, 'VOICE_LOGGING'),
      ).toBe(true);
      expect(await countSyncQueue(sys.db)).toBe(0);
    } finally {
      sys.close();
    }
  });

  it('computes deterministic owner rollout buckets and enforces rollout & minTier rules', async () => {
    const sys = await setup();
    try {
      const bucket1 = computeOwnerRolloutBucket(sys.ownerId, 'WEB_COMPANION');
      const bucket2 = computeOwnerRolloutBucket(sys.ownerId, 'WEB_COMPANION');
      expect(bucket1).toBe(bucket2);
      expect(bucket1).toBeGreaterThanOrEqual(0);
      expect(bucket1).toBeLessThan(100);

      // Distribution sanity across distinct owners
      const distinctBuckets = new Set<number>();
      for (let i = 0; i < 40; i += 1) {
        distinctBuckets.add(
          computeOwnerRolloutBucket(randomUUID(), 'WEB_COMPANION'),
        );
      }
      expect(distinctBuckets.size).toBeGreaterThan(10);

      // Pull PRO so WEB_COMPANION meets tier requirement, then test exact rollout boundary
      await applyServerPulledSubscription(
        sys.db,
        sys.ownerId,
        subscriptionInput(sys.repo, {
          tier: 'PRO',
          status: 'ACTIVE',
          billingProvider: 'APP_STORE',
        }),
      );

      // At rolloutPercentage === bucket1, owner is excluded (bucket < pct is false)
      const excluded = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
        sys.clock.value,
        { WEB_COMPANION: { rolloutPercentage: bucket1 } },
      );
      expect(excluded.WEB_COMPANION).toEqual({
        enabled: false,
        reason: 'ROLLOUT_EXCLUDED',
      });

      // At rolloutPercentage === bucket1 + 1, owner is included
      const included = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
        sys.clock.value,
        { WEB_COMPANION: { rolloutPercentage: bucket1 + 1 } },
      );
      expect(included.WEB_COMPANION).toEqual({
        enabled: true,
        reason: 'SUBSCRIPTION_PRO',
      });

      // Raising minTier rule to PRO_PLUS gates WEB_COMPANION for PRO users
      const raisedTier = await evaluateAllFeatureFlags(
        sys.db,
        sys.repo,
        sys.ownerId,
        sys.clock.value,
        { WEB_COMPANION: { minTier: 'PRO_PLUS' } },
      );
      expect(raisedTier.WEB_COMPANION).toEqual({
        enabled: false,
        reason: 'TIER_REQUIRED',
      });
    } finally {
      sys.close();
    }
  });

  it('UnconfiguredBillingProvider honestly returns CONFIG_REQUIRED and never grants local entitlements', async () => {
    const provider = new UnconfiguredBillingProvider();
    expect(provider.id).toBe('unconfigured');
    expect(provider.isConfigured()).toBe(false);
    expect(provider.isPaywallEnforced()).toBe(false);
    expect(unconfiguredBillingProvider.isConfigured()).toBe(false);
    expect(
      resolveBillingFeatureDisplayState({
        billingConfigured: false,
        enabled: false,
        reason: 'TIER_REQUIRED',
      }),
    ).toBe('BETA_INCLUDED');
    expect(
      resolveBillingFeatureDisplayState({
        billingConfigured: false,
        enabled: false,
        reason: 'KILL_SWITCH',
      }),
    ).toBe('DISABLED');
    expect(
      resolveBillingFeatureDisplayState({
        billingConfigured: true,
        enabled: false,
        reason: 'TIER_REQUIRED',
      }),
    ).toBe('DISABLED');

    const offerings = await provider.fetchOfferings();
    expect(offerings.status).toBe('CONFIG_REQUIRED');
    expect(offerings.offerings).toEqual([]);

    const purchase = await provider.purchasePackage('gymtrack_pro_monthly');
    expect(purchase.status).toBe('CONFIG_REQUIRED');
    expect(purchase.receiptToken).toBeUndefined();

    const restore = await provider.restorePurchases();
    expect(restore.status).toBe('CONFIG_REQUIRED');
    expect(restore.receiptTokens).toBeUndefined();
  });

  it('persists server-pulled subscriptions, entitlements, and feature_flags_cache across SQLite disk reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-subscriptions-'));
    const dbPath = join(dir, 'subscriptions.sqlite');
    const ownerId = randomUUID();
    const now = '2026-09-05T12:00:00.000Z';

    try {
      // Session 1: write server-pulled rows + kill-switch and close
      const conn1 = nodeDatabase(dbPath);
      try {
        await migrate(conn1.db);
        const repo1 = new EntityRepository(conn1.db, ownerId, {
          id: randomUUID,
          now: () => now,
        });
        await applyServerPulledSubscription(
          conn1.db,
          ownerId,
          subscriptionInput(repo1, {
            tier: 'PRO',
            status: 'ACTIVE',
            billingProvider: 'APP_STORE',
            currentPeriodEnd: '2026-10-05T12:00:00.000Z',
          }),
        );
        await applyServerPulledEntitlements(conn1.db, ownerId, [
          entitlementInput(repo1, {
            featureKey: 'MEAL_SCAN',
            enabled: true,
            sourceTier: 'OVERRIDE',
            expiresAt: '2026-10-01T00:00:00.000Z',
          }),
        ]);
        await upsertFeatureFlagCache(conn1.db, {
          owner_id: ownerId,
          flag_key: 'WEB_COMPANION',
          enabled: false,
          source: 'LOCAL_OVERRIDE',
          updated_at: now,
        });
      } finally {
        conn1.close();
      }

      // Session 2: reopen from disk and assert full persistence + 0 outbox ops
      const conn2 = nodeDatabase(dbPath);
      try {
        await migrate(conn2.db);
        const repo2 = new EntityRepository(conn2.db, ownerId, {
          id: randomUUID,
          now: () => now,
        });

        const sub = await getActiveSubscription(repo2, ownerId);
        expect(sub.isSyntheticDefault).toBe(false);
        expect(sub.tier).toBe('PRO');
        expect(sub.status).toBe('ACTIVE');
        expect(sub.billingProvider).toBe('APP_STORE');

        const entitlements = await listOwnerEntitlements(repo2, ownerId);
        expect(entitlements).toHaveLength(1);
        expect(entitlements[0]?.featureKey).toBe('MEAL_SCAN');

        const flags = await evaluateAllFeatureFlags(
          conn2.db,
          repo2,
          ownerId,
          now,
        );
        expect(flags.MEAL_SCAN).toEqual({
          enabled: true,
          reason: 'SERVER_ENTITLEMENT',
        });
        expect(flags.MEAL_PLANNER).toEqual({
          enabled: true,
          reason: 'SUBSCRIPTION_PRO',
        });
        expect(flags.WEB_COMPANION).toEqual({
          enabled: false,
          reason: 'KILL_SWITCH',
        });
        expect(flags.VOICE_LOGGING).toEqual({
          enabled: false,
          reason: 'TIER_REQUIRED',
        });

        const cacheRows = await listFeatureFlagsCache(conn2.db, ownerId);
        expect(cacheRows).toHaveLength(1);
        expect(cacheRows[0]?.flag_key).toBe('WEB_COMPANION');

        expect(await countSyncQueue(conn2.db)).toBe(0);
      } finally {
        conn2.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
