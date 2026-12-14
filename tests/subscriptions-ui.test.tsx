import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SubscriptionView } from '../src/features/subscriptions/SubscriptionView';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  subscriptionsEn,
  subscriptionsFr,
  tSubscriptions,
  type SubscriptionMessageKey,
} from '../src/i18n/subscriptions';
import {
  UnconfiguredBillingProvider,
  type BillingOfferingPackage,
  type BillingProvider,
} from '../src/providers/billing';
import {
  TIER_DEFAULT_FEATURES,
  type ActiveSubscriptionView,
  type FeatureFlagEvaluation,
} from '../src/services/subscriptions';
import {
  FEATURE_FLAG_KEYS,
  type FeatureFlagKey,
} from '../src/types/ecosystemPlatform';

vi.mock('react-native', () => ({
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (value: unknown) => value },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((node) => String(node.type) === type);

const findPressable = (label: string) =>
  nodes('Pressable').find((node) => node.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((node) => renderedText(node))
    .join('\n');

async function tap(label: string) {
  const btn = findPressable(label);
  expect(btn, `Missing pressable "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';

function buildFreeFlags(): Record<FeatureFlagKey, FeatureFlagEvaluation> {
  const flags = {} as Record<FeatureFlagKey, FeatureFlagEvaluation>;
  for (const key of FEATURE_FLAG_KEYS) {
    flags[key] = TIER_DEFAULT_FEATURES.FREE[key]
      ? { enabled: true, reason: 'TIER_DEFAULT_FREE' }
      : { enabled: false, reason: 'TIER_REQUIRED' };
  }
  return flags;
}

function buildProPlusWithKillSwitchFlags(): Record<
  FeatureFlagKey,
  FeatureFlagEvaluation
> {
  const flags = {} as Record<FeatureFlagKey, FeatureFlagEvaluation>;
  for (const key of FEATURE_FLAG_KEYS) {
    flags[key] =
      key === 'MEAL_SCAN'
        ? { enabled: false, reason: 'KILL_SWITCH' }
        : { enabled: true, reason: 'SUBSCRIPTION_PRO_PLUS' };
  }
  return flags;
}

const FREE_SUBSCRIPTION: ActiveSubscriptionView = {
  id: null,
  ownerId: OWNER_ID,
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

const PRO_PLUS_SUBSCRIPTION: ActiveSubscriptionView = {
  id: '22222222-2222-4222-8222-222222222222',
  ownerId: OWNER_ID,
  tier: 'PRO_PLUS',
  effectiveTier: 'PRO_PLUS',
  status: 'ACTIVE',
  billingProvider: 'APP_STORE',
  currentPeriodStart: '2026-09-01T00:00:00.000Z',
  currentPeriodEnd: '2026-10-01T00:00:00.000Z',
  cancelAtPeriodEnd: true,
  verifiedAt: '2026-09-05T12:00:00.000Z',
  isSyntheticDefault: false,
  isEntitledStatus: true,
  record: null,
};

describe('subscriptions i18n parity & zero collisions', () => {
  it('maintains 100% FR/EN parity, subscriptions.* prefix, and zero collisions with messages.ts', () => {
    const frKeys = Object.keys(subscriptionsFr).sort();
    const enKeys = Object.keys(subscriptionsEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(40);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;

    for (const key of frKeys as SubscriptionMessageKey[]) {
      expect(key.startsWith('subscriptions.')).toBe(true);
      expect(baseFrMap[key]).toBe(subscriptionsFr[key]);
      expect(baseEnMap[key]).toBe(subscriptionsEn[key]);
      expect(subscriptionsFr[key].trim().length).toBeGreaterThan(0);
      expect(subscriptionsEn[key].trim().length).toBeGreaterThan(0);
    }

    expect(
      tSubscriptions('en', 'subscriptions.featuresCount', {
        enabled: 3,
        total: 10,
      }),
    ).toBe('3 / 10 active');
    expect(
      tSubscriptions('fr', 'subscriptions.featuresCount', {
        enabled: 3,
        total: 10,
      }),
    ).toBe('3 / 10 actives');
  });
});

describe('SubscriptionView UI (§158–§160)', () => {
  it('renders FREE tier, server verification notice, honest CONFIG_REQUIRED banner, all 10 flags, and handles Restore Purchases', async () => {
    const provider = new UnconfiguredBillingProvider();
    const restoreSpy = vi.spyOn(provider, 'restorePurchases');
    const onRestoreResult = vi.fn();

    await mount(
      <SubscriptionView
        locale="en"
        subscription={FREE_SUBSCRIPTION}
        featureFlags={buildFreeFlags()}
        billingProvider={provider}
        onRestoreResult={onRestoreResult}
      />,
    );

    const text = allText();
    expect(text).toContain('Subscription & Features');
    expect(text).toContain('Plan: Free');
    expect(text).toContain('Status: Active');
    expect(text).toContain('Server Verification Required');
    expect(text).toContain('Not configured');
    expect(text).toContain('Store Billing Not Configured');
    expect(text).toContain('3 / 10 active · 7 included in beta');
    expect(text).toContain('Included in beta');
    expect(text).toContain('Included in beta / Future Pro plan');
    expect(text).toContain('Included in beta / Future Pro+ plan');
    expect(text).not.toContain('Requires higher plan tier');
    expect(text).not.toContain('Locked');
    // Raw technical enums must never leak to end-users
    expect(text).not.toContain('FREE · Free');
    expect(text).not.toContain('(ACTIVE)');
    expect(text).not.toContain('CONFIG_REQUIRED');
    expect(text).not.toContain('TIER_DEFAULT_FREE');
    expect(text).not.toContain('KILL_SWITCH');

    // All 10 contractual feature flags are displayed
    expect(text).toContain('Photo Meal Scan');
    expect(text).toContain('Voice & Free-Text Logging');
    expect(text).toContain('Meal Planner');
    expect(text).toContain('Advanced Analytics');
    expect(text).toContain('Unlimited workout templates');
    expect(text).toContain('Data Export (GDPR)');
    expect(text).toContain('Community Leaderboards');
    expect(text).toContain('Health & Wearable Sync');
    expect(text).toContain('GLP-1 & Side-Effect Tracking');
    expect(text).toContain('Web Companion');

    await tap('Restore Purchases');
    expect(restoreSpy).toHaveBeenCalledTimes(1);
    expect(onRestoreResult).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'CONFIG_REQUIRED' }),
    );
    expect(allText()).toContain(
      'Restore unavailable: server-verified billing is not configured yet.',
    );
  });

  it('renders PRO_PLUS details, kill-switch indicator, and configured billing provider flows in FR and EN', async () => {
    const offerings: BillingOfferingPackage[] = [
      {
        packageId: 'pro_plus_annual',
        tier: 'PRO_PLUS',
        billingPeriod: 'ANNUAL',
        displayPrice: '89.99 EUR',
        currencyCode: 'EUR',
        trialDays: 7,
      },
    ];

    const configuredProvider: BillingProvider = {
      id: 'revenuecat-mock',
      name: 'RevenueCat Mock',
      isConfigured: () => true,
      fetchOfferings: vi.fn(async () => ({
        status: 'OK' as const,
        offerings,
      })),
      purchasePackage: vi.fn(async () => ({
        status: 'PENDING_SERVER_VERIFICATION' as const,
        receiptToken: 'rcpt-server-check-only',
      })),
      restorePurchases: vi.fn(async () => ({
        status: 'PENDING_SERVER_VERIFICATION' as const,
        receiptTokens: ['rcpt-restored'],
      })),
    };

    const onPurchaseResult = vi.fn();
    const onRestoreResult = vi.fn();
    const onRefresh = vi.fn();

    await mount(
      <SubscriptionView
        locale="fr"
        subscription={PRO_PLUS_SUBSCRIPTION}
        featureFlags={buildProPlusWithKillSwitchFlags()}
        billingProvider={configuredProvider}
        offerings={offerings}
        onPurchaseResult={onPurchaseResult}
        onRestoreResult={onRestoreResult}
        onRefresh={onRefresh}
      />,
    );

    const text = allText();
    expect(text).toContain('Abonnement & Fonctionnalités');
    expect(text).toContain('Formule : Pro+');
    expect(text).toContain('Statut : Actif');
    expect(text).toContain('App Store');
    expect(text).toContain('2026-10-01T00:00:00.000Z');
    expect(text).toContain('Renouvellement désactivé');
    expect(text).toContain('9 / 10 actives');
    expect(text).toContain('Temporairement indisponible');
    expect(text).not.toContain('PRO_PLUS · Pro+');
    expect(text).not.toContain('(ACTIVE)');
    expect(text).not.toContain('kill-switch');
    expect(text).not.toContain('CONFIG_REQUIRED');

    await tap('Choisir Pro+ (89.99 EUR)');
    expect(configuredProvider.purchasePackage).toHaveBeenCalledWith(
      'pro_plus_annual',
    );
    expect(onPurchaseResult).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PENDING_SERVER_VERIFICATION' }),
      'pro_plus_annual',
    );
    expect(allText()).toContain(
      'Reçu transmis : en attente de vérification serveur avant activation.',
    );

    await tap('Restaurer les achats');
    expect(configuredProvider.restorePurchases).toHaveBeenCalledTimes(1);
    expect(onRestoreResult).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PENDING_SERVER_VERIFICATION' }),
    );
    expect(onRefresh).toHaveBeenCalledTimes(2);

    // Async purchase rejection catches cleanly and surfaces visible feedback
    vi.mocked(configuredProvider.purchasePackage).mockRejectedValueOnce(
      new Error('STORE_UNAVAILABLE'),
    );
    await tap('Choisir Pro+ (89.99 EUR)');
    expect(allText()).toContain(
      subscriptionsFr['subscriptions.purchaseResult.UNAVAILABLE'],
    );
  });

  it('P1-22: labels unconfigured-billing features honestly in FR as Inclus en bêta while preserving KILL_SWITCH as Verrouillé', async () => {
    const provider = new UnconfiguredBillingProvider();
    const flags = buildFreeFlags();
    flags.MEAL_SCAN = { enabled: false, reason: 'KILL_SWITCH' };

    await mount(
      <SubscriptionView
        locale="fr"
        subscription={FREE_SUBSCRIPTION}
        featureFlags={flags}
        billingProvider={provider}
      />,
    );

    const text = allText();
    expect(text).toContain('Inclus en bêta');
    expect(text).toContain('Inclus en bêta / Offre Pro future');
    expect(text).toContain('Verrouillé');
    expect(text).toContain('Temporairement indisponible');
    expect(text).not.toContain('Requiert une formule supérieure');
  });
});
