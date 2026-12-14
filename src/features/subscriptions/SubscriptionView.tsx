import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import {
  tSubscriptions,
  type SubscriptionMessageKey,
} from '../../i18n/subscriptions';
import {
  resolveBillingFeatureDisplayState,
  type BillingOfferingPackage,
  type BillingProvider,
  type BillingPurchaseResult,
  type BillingPurchaseStatus,
  type BillingRestoreResult,
  type BillingRestoreStatus,
} from '../../providers/billing';
import {
  getMinimumTierForFeature,
  type ActiveSubscriptionView,
  type FeatureFlagEvaluation,
  type FeatureFlagEvaluationReason,
} from '../../services/subscriptions';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  FEATURE_FLAG_KEYS,
  type BillingProvider as BillingProviderKind,
  type FeatureFlagKey,
  type SubscriptionStatus,
  type SubscriptionTier,
} from '../../types/ecosystemPlatform';

export interface SubscriptionViewProps {
  locale: 'fr' | 'en';
  subscription: ActiveSubscriptionView;
  featureFlags: Record<FeatureFlagKey, FeatureFlagEvaluation>;
  billingProvider: BillingProvider;
  offerings?: readonly BillingOfferingPackage[];
  isBusy?: boolean;
  onPurchaseResult?: (result: BillingPurchaseResult, packageId: string) => void;
  onRestoreResult?: (result: BillingRestoreResult) => void;
  onRefresh?: () => Promise<void> | void;
}

const TIER_KEYS: Record<SubscriptionTier, SubscriptionMessageKey> = {
  FREE: 'subscriptions.tier.FREE',
  PRO: 'subscriptions.tier.PRO',
  PRO_PLUS: 'subscriptions.tier.PRO_PLUS',
};

const STATUS_KEYS: Record<SubscriptionStatus, SubscriptionMessageKey> = {
  ACTIVE: 'subscriptions.status.ACTIVE',
  TRIALING: 'subscriptions.status.TRIALING',
  GRACE_PERIOD: 'subscriptions.status.GRACE_PERIOD',
  EXPIRED: 'subscriptions.status.EXPIRED',
  CANCELLED: 'subscriptions.status.CANCELLED',
};

const PROVIDER_KEYS: Record<BillingProviderKind, SubscriptionMessageKey> = {
  NONE: 'subscriptions.provider.NONE',
  APP_STORE: 'subscriptions.provider.APP_STORE',
  PLAY_STORE: 'subscriptions.provider.PLAY_STORE',
  STRIPE: 'subscriptions.provider.STRIPE',
  SERVER_GRANT: 'subscriptions.provider.SERVER_GRANT',
};

const FLAG_META_KEYS: Record<
  FeatureFlagKey,
  { name: SubscriptionMessageKey; desc: SubscriptionMessageKey }
> = {
  MEAL_SCAN: {
    name: 'subscriptions.flag.MEAL_SCAN.name',
    desc: 'subscriptions.flag.MEAL_SCAN.desc',
  },
  VOICE_LOGGING: {
    name: 'subscriptions.flag.VOICE_LOGGING.name',
    desc: 'subscriptions.flag.VOICE_LOGGING.desc',
  },
  MEAL_PLANNER: {
    name: 'subscriptions.flag.MEAL_PLANNER.name',
    desc: 'subscriptions.flag.MEAL_PLANNER.desc',
  },
  ADVANCED_ANALYTICS: {
    name: 'subscriptions.flag.ADVANCED_ANALYTICS.name',
    desc: 'subscriptions.flag.ADVANCED_ANALYTICS.desc',
  },
  UNLIMITED_ROUTINES: {
    name: 'subscriptions.flag.UNLIMITED_ROUTINES.name',
    desc: 'subscriptions.flag.UNLIMITED_ROUTINES.desc',
  },
  DATA_EXPORT: {
    name: 'subscriptions.flag.DATA_EXPORT.name',
    desc: 'subscriptions.flag.DATA_EXPORT.desc',
  },
  SOCIAL_LEADERBOARDS: {
    name: 'subscriptions.flag.SOCIAL_LEADERBOARDS.name',
    desc: 'subscriptions.flag.SOCIAL_LEADERBOARDS.desc',
  },
  HEALTH_INTEGRATIONS: {
    name: 'subscriptions.flag.HEALTH_INTEGRATIONS.name',
    desc: 'subscriptions.flag.HEALTH_INTEGRATIONS.desc',
  },
  GLP1_TRACKING: {
    name: 'subscriptions.flag.GLP1_TRACKING.name',
    desc: 'subscriptions.flag.GLP1_TRACKING.desc',
  },
  WEB_COMPANION: {
    name: 'subscriptions.flag.WEB_COMPANION.name',
    desc: 'subscriptions.flag.WEB_COMPANION.desc',
  },
};

const REASON_KEYS: Record<FeatureFlagEvaluationReason, SubscriptionMessageKey> =
  {
    KILL_SWITCH: 'subscriptions.reason.KILL_SWITCH',
    SERVER_ENTITLEMENT: 'subscriptions.reason.SERVER_ENTITLEMENT',
    SERVER_ENTITLEMENT_DISABLED:
      'subscriptions.reason.SERVER_ENTITLEMENT_DISABLED',
    ENTITLEMENT_EXPIRED: 'subscriptions.reason.ENTITLEMENT_EXPIRED',
    SUBSCRIPTION_PRO: 'subscriptions.reason.SUBSCRIPTION_PRO',
    SUBSCRIPTION_PRO_PLUS: 'subscriptions.reason.SUBSCRIPTION_PRO_PLUS',
    TIER_DEFAULT_FREE: 'subscriptions.reason.TIER_DEFAULT_FREE',
    SUBSCRIPTION_INACTIVE: 'subscriptions.reason.SUBSCRIPTION_INACTIVE',
    TIER_REQUIRED: 'subscriptions.reason.TIER_REQUIRED',
    ROLLOUT_EXCLUDED: 'subscriptions.reason.ROLLOUT_EXCLUDED',
  };

const PURCHASE_RESULT_KEYS: Record<
  BillingPurchaseStatus,
  SubscriptionMessageKey
> = {
  PENDING_SERVER_VERIFICATION:
    'subscriptions.purchaseResult.PENDING_SERVER_VERIFICATION',
  CANCELLED: 'subscriptions.purchaseResult.CANCELLED',
  CONFIG_REQUIRED: 'subscriptions.purchaseResult.CONFIG_REQUIRED',
  UNAVAILABLE: 'subscriptions.purchaseResult.UNAVAILABLE',
};

const RESTORE_RESULT_KEYS: Record<
  BillingRestoreStatus,
  SubscriptionMessageKey
> = {
  PENDING_SERVER_VERIFICATION:
    'subscriptions.restoreResult.PENDING_SERVER_VERIFICATION',
  NO_PURCHASES_FOUND: 'subscriptions.restoreResult.NO_PURCHASES_FOUND',
  CONFIG_REQUIRED: 'subscriptions.restoreResult.CONFIG_REQUIRED',
  UNAVAILABLE: 'subscriptions.restoreResult.UNAVAILABLE',
};

export function SubscriptionView({
  locale,
  subscription,
  featureFlags,
  billingProvider,
  offerings = [],
  isBusy = false,
  onPurchaseResult,
  onRestoreResult,
  onRefresh,
}: SubscriptionViewProps) {
  const theme = useTheme();
  const t = (
    key: SubscriptionMessageKey,
    params?: Record<string, string | number>,
  ) => tSubscriptions(locale, key, params);

  const [pendingAction, setPendingAction] = useState<'restore' | string | null>(
    null,
  );
  const [feedback, setFeedback] = useState<{
    kind: 'info' | 'warning';
    message: string;
  } | null>(null);

  const configured = billingProvider.isConfigured();
  const paywallEnforced = billingProvider.isPaywallEnforced
    ? billingProvider.isPaywallEnforced()
    : configured;
  const busy = isBusy || pendingAction !== null;

  const { enabledCount, betaIncludedCount } = useMemo(() => {
    let enabled = 0;
    let betaIncluded = 0;
    for (const key of FEATURE_FLAG_KEYS) {
      const evaluation = featureFlags[key] ?? {
        enabled: false,
        reason: 'TIER_REQUIRED' as const,
      };
      const displayState = resolveBillingFeatureDisplayState({
        billingConfigured: paywallEnforced,
        enabled: evaluation.enabled,
        reason: evaluation.reason,
      });
      if (displayState === 'ACTIVE') enabled += 1;
      else if (displayState === 'BETA_INCLUDED') betaIncluded += 1;
    }
    return { enabledCount: enabled, betaIncludedCount: betaIncluded };
  }, [featureFlags, paywallEnforced]);

  const handleRestore = async () => {
    if (busy) return;
    setPendingAction('restore');
    try {
      const result = await billingProvider.restorePurchases();
      setFeedback({
        kind:
          result.status === 'CONFIG_REQUIRED' || result.status === 'UNAVAILABLE'
            ? 'warning'
            : 'info',
        message: t(RESTORE_RESULT_KEYS[result.status]),
      });
      onRestoreResult?.(result);
      await onRefresh?.();
    } catch {
      setFeedback({
        kind: 'warning',
        message: t('subscriptions.restoreResult.UNAVAILABLE'),
      });
    } finally {
      setPendingAction(null);
    }
  };

  const handlePurchase = async (pkg: BillingOfferingPackage) => {
    if (busy) return;
    setPendingAction(pkg.packageId);
    try {
      const result = await billingProvider.purchasePackage(pkg.packageId);
      setFeedback({
        kind:
          result.status === 'CONFIG_REQUIRED' || result.status === 'UNAVAILABLE'
            ? 'warning'
            : 'info',
        message: t(PURCHASE_RESULT_KEYS[result.status]),
      });
      onPurchaseResult?.(result, pkg.packageId);
      await onRefresh?.();
    } catch {
      setFeedback({
        kind: 'warning',
        message: t('subscriptions.purchaseResult.UNAVAILABLE'),
      });
    } finally {
      setPendingAction(null);
    }
  };

  const tierLabel = t(TIER_KEYS[subscription.tier]);
  const effectiveTierLabel = t(TIER_KEYS[subscription.effectiveTier]);
  const statusLabel = t(STATUS_KEYS[subscription.status]);
  const providerLabel = t(PROVIDER_KEYS[subscription.billingProvider]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Label large>{t('subscriptions.title')}</Label>
        <Label muted>{t('subscriptions.subtitle')}</Label>
      </View>

      {/* Current Subscription Summary */}
      <Card>
        <Row>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {t('subscriptions.currentPlanTitle')}
          </Text>
          <View
            style={[
              styles.badge,
              { backgroundColor: theme.accent, borderColor: theme.accent },
            ]}
          >
            <Text style={[styles.badgeText, { color: theme.accentText }]}>
              {tierLabel}
            </Text>
          </View>
        </Row>

        <View style={styles.metaStack}>
          <Text style={[styles.metaText, { color: theme.text }]}>
            {t('subscriptions.tierLabel', { tier: tierLabel })}
          </Text>
          {subscription.effectiveTier !== subscription.tier ? (
            <Text style={[styles.metaText, { color: theme.danger }]}>
              {t('subscriptions.effectiveTierLabel', {
                tier: effectiveTierLabel,
              })}
            </Text>
          ) : null}
          <Text style={[styles.metaText, { color: theme.text }]}>
            {t('subscriptions.statusLabel', { status: statusLabel })}
          </Text>
          <Text style={[styles.metaText, { color: theme.muted }]}>
            {t('subscriptions.providerLabel', { provider: providerLabel })}
          </Text>
          {subscription.isSyntheticDefault ? (
            <Text style={[styles.caption, { color: theme.muted }]}>
              {t('subscriptions.syntheticDefaultNote')}
            </Text>
          ) : null}
          {subscription.verifiedAt ? (
            <Text style={[styles.caption, { color: theme.muted }]}>
              {t('subscriptions.verifiedAt', { date: subscription.verifiedAt })}
            </Text>
          ) : null}
          {subscription.currentPeriodEnd ? (
            <Text style={[styles.caption, { color: theme.muted }]}>
              {t('subscriptions.periodEnd', {
                date: subscription.currentPeriodEnd,
              })}
            </Text>
          ) : null}
          {subscription.cancelAtPeriodEnd ? (
            <Text style={[styles.caption, { color: theme.danger }]}>
              {t('subscriptions.cancelAtPeriodEnd')}
            </Text>
          ) : null}
        </View>
      </Card>

      {/* Server Verification Security Notice */}
      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {t('subscriptions.verificationTitle')}
        </Text>
        <Text style={[styles.bodyText, { color: theme.muted }]}>
          {t('subscriptions.verificationNotice')}
        </Text>
      </Card>

      {/* Honest CONFIG_REQUIRED Banner when billing provider is unconfigured */}
      {!configured ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            {
              backgroundColor: theme.raised,
              borderColor: theme.danger,
            },
          ]}
        >
          <Row>
            <Text style={[styles.sectionTitle, { color: theme.danger }]}>
              {t('subscriptions.configRequiredTitle')}
            </Text>
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.danger,
                },
              ]}
            >
              <Text style={[styles.badgeText, { color: theme.danger }]}>
                {t('subscriptions.configRequiredBadge')}
              </Text>
            </View>
          </Row>
          <Text style={[styles.bodyText, { color: theme.text }]}>
            {t('subscriptions.configRequiredBody')}
          </Text>
          <Text style={[styles.caption, { color: theme.muted }]}>
            {locale === 'fr'
              ? 'Pendant la bêta gratuite, les fonctionnalités de la future offre Pro / Pro+ restent accessibles sans abonnement actif.'
              : 'During the free beta, upcoming Pro / Pro+ features remain accessible without an active paid subscription.'}
          </Text>
        </View>
      ) : (
        <Card>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {t('subscriptions.offeringsTitle')}
          </Text>
          {offerings.length === 0 ? (
            <Label muted>{t('subscriptions.offeringsEmpty')}</Label>
          ) : (
            <View style={styles.offeringsList}>
              {offerings.map((pkg) => {
                const pkgTierName = t(TIER_KEYS[pkg.tier]);
                const periodName = t(
                  pkg.billingPeriod === 'ANNUAL'
                    ? 'subscriptions.period.ANNUAL'
                    : 'subscriptions.period.MONTHLY',
                );
                return (
                  <View
                    key={pkg.packageId}
                    style={[
                      styles.offeringRow,
                      {
                        backgroundColor: theme.raised,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <View style={styles.offeringInfo}>
                      <Text style={[styles.flagTitle, { color: theme.text }]}>
                        {pkgTierName} · {periodName}
                      </Text>
                      <Text style={[styles.caption, { color: theme.muted }]}>
                        {pkg.displayPrice}
                        {pkg.trialDays
                          ? ` · ${t('subscriptions.trialDays', { days: pkg.trialDays })}`
                          : ''}
                      </Text>
                    </View>
                    <Button
                      title={
                        pendingAction === pkg.packageId
                          ? t('subscriptions.purchasing')
                          : t('subscriptions.purchaseAction', {
                              tier: pkgTierName,
                              price: pkg.displayPrice,
                            })
                      }
                      disabled={busy}
                      onPress={() => {
                        void handlePurchase(pkg);
                      }}
                    />
                  </View>
                );
              })}
            </View>
          )}
        </Card>
      )}

      {/* Restore Purchases & Inline Status Feedback */}
      <Card>
        <Button
          title={
            pendingAction === 'restore'
              ? t('subscriptions.restoring')
              : t('subscriptions.restoreAction')
          }
          secondary
          disabled={busy}
          onPress={() => {
            void handleRestore();
          }}
        />
        {feedback ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.feedbackBox,
              {
                backgroundColor: theme.raised,
                borderColor:
                  feedback.kind === 'warning' ? theme.danger : theme.accent,
              },
            ]}
          >
            <Text
              style={[
                styles.bodyText,
                {
                  color:
                    feedback.kind === 'warning' ? theme.danger : theme.text,
                },
              ]}
            >
              {feedback.message}
            </Text>
          </View>
        ) : null}
      </Card>

      {/* Feature Flags & Tier Comparison Matrix (all 10 flags) */}
      <Card>
        <Row>
          <Text style={[styles.sectionTitle, { color: theme.text }]}>
            {t('subscriptions.featuresTitle')}
          </Text>
          <Text style={[styles.caption, { color: theme.muted }]}>
            {betaIncludedCount > 0
              ? `${t('subscriptions.featuresCount', {
                  enabled: enabledCount,
                  total: FEATURE_FLAG_KEYS.length,
                })} · ${
                  locale === 'fr'
                    ? `${betaIncludedCount} incluses en bêta`
                    : `${betaIncludedCount} included in beta`
                }`
              : t('subscriptions.featuresCount', {
                  enabled: enabledCount,
                  total: FEATURE_FLAG_KEYS.length,
                })}
          </Text>
        </Row>

        <View style={styles.flagList}>
          {FEATURE_FLAG_KEYS.map((flagKey) => {
            const evaluation = featureFlags[flagKey] ?? {
              enabled: false,
              reason: 'TIER_REQUIRED' as const,
            };
            const minTier = getMinimumTierForFeature(flagKey);
            const meta = FLAG_META_KEYS[flagKey];
            const displayState = resolveBillingFeatureDisplayState({
              billingConfigured: paywallEnforced,
              enabled: evaluation.enabled,
              reason: evaluation.reason,
            });
            const isAvailable =
              displayState === 'ACTIVE' || displayState === 'BETA_INCLUDED';
            const minTierLabel = t(TIER_KEYS[minTier]);
            const stateLabel =
              displayState === 'ACTIVE'
                ? t('subscriptions.featureState.enabled')
                : displayState === 'BETA_INCLUDED'
                  ? locale === 'fr'
                    ? 'Inclus en bêta'
                    : 'Included in beta'
                  : t('subscriptions.featureState.disabled');
            const reasonLabel =
              displayState === 'BETA_INCLUDED'
                ? locale === 'fr'
                  ? `Inclus en bêta / Offre ${minTierLabel} future`
                  : `Included in beta / Future ${minTierLabel} plan`
                : t(REASON_KEYS[evaluation.reason]);

            return (
              <View
                key={flagKey}
                style={[
                  styles.flagRow,
                  {
                    backgroundColor: theme.raised,
                    borderColor:
                      evaluation.reason === 'KILL_SWITCH'
                        ? theme.danger
                        : theme.border,
                  },
                ]}
              >
                <Row>
                  <Text style={[styles.flagTitle, { color: theme.text }]}>
                    {t(meta.name)}
                  </Text>
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor:
                          displayState === 'ACTIVE'
                            ? theme.accent
                            : displayState === 'BETA_INCLUDED'
                              ? theme.soft
                              : theme.surface,
                        borderColor: isAvailable ? theme.accent : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.badgeText,
                        {
                          color:
                            displayState === 'ACTIVE'
                              ? theme.accentText
                              : displayState === 'BETA_INCLUDED'
                                ? theme.accent
                                : theme.muted,
                        },
                      ]}
                    >
                      {stateLabel}
                    </Text>
                  </View>
                </Row>

                <Text style={[styles.caption, { color: theme.muted }]}>
                  {t(meta.desc)}
                </Text>

                <Row>
                  <Text style={[styles.metaChip, { color: theme.muted }]}>
                    {t('subscriptions.minTierBadge', {
                      tier: minTierLabel,
                    })}
                  </Text>
                  <Text
                    style={[
                      styles.metaChip,
                      {
                        color:
                          evaluation.reason === 'KILL_SWITCH'
                            ? theme.danger
                            : theme.muted,
                      },
                    ]}
                  >
                    {reasonLabel}
                  </Text>
                </Row>
              </View>
            );
          })}
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  header: {
    gap: spacing.xs,
  },
  sectionTitle: {
    fontSize: typography.heading,
    fontWeight: '700',
    flexShrink: 1,
  },
  bodyText: {
    fontSize: typography.body,
    lineHeight: 22,
  },
  metaStack: {
    gap: spacing.xs,
  },
  metaText: {
    fontSize: typography.body,
    fontWeight: '500',
  },
  caption: {
    fontSize: typography.caption,
    lineHeight: 18,
  },
  badge: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  badgeText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  banner: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  offeringsList: {
    gap: spacing.sm,
  },
  offeringRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  offeringInfo: {
    gap: spacing.xs,
  },
  feedbackBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  flagList: {
    gap: spacing.sm,
  },
  flagRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  flagTitle: {
    fontSize: typography.body,
    fontWeight: '700',
    flexShrink: 1,
  },
  metaChip: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
