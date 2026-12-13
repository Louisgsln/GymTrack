import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import {
  tIntegrations,
  type IntegrationsMessageKey,
} from '../../i18n/integrations';
import { type NativeHealthPlatformProviderId } from '../../providers/healthIntegration';
import type { GarminSync } from '../../services/garminSync';
import { GarminRow } from './GarminRow';
import { PhoneStepsRow } from './PhoneStepsRow';
import type { PhoneStepSync } from '../../services/phoneStepSync';
import {
  partnerIntegrationProviders,
  type PartnerIntegrationProviderId,
} from '../../providers/partnerIntegration';
import type {
  WatchSyncSnapshot,
  WidgetSnapshotsBundle,
} from '../../services/wearablesWidgets';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type {
  HealthConnection,
  HealthIntegrationProviderId,
} from '../../types/ecosystemPlatform';

export type ProviderActionOutcome =
  'OK' | 'UNAVAILABLE' | 'CONFIG_REQUIRED' | 'ERROR';

export interface ProviderAvailabilityMap {
  APPLE_HEALTH?: boolean;
  HEALTH_CONNECT?: boolean;
  STRAVA?: boolean;
  GARMIN?: boolean;
  FITBIT?: boolean;
  SAMSUNG_HEALTH?: boolean;
  APPLE_WATCH?: boolean;
  WEAR_OS?: boolean;
}

export interface IntegrationsViewProps {
  connections: readonly HealthConnection[];
  garmin?: GarminSync;
  phoneSteps?: PhoneStepSync;
  locale?: 'fr' | 'en';
  availability?: ProviderAvailabilityMap;
  watchSnapshot?: WatchSyncSnapshot | null;
  widgetSnapshots?: WidgetSnapshotsBundle | null;
  onConnect?: (
    provider: HealthIntegrationProviderId,
  ) => Promise<ProviderActionOutcome | void> | ProviderActionOutcome | void;
  onDisconnect?: (
    provider: HealthIntegrationProviderId,
  ) => Promise<void> | void;
  onSync?: (
    provider: HealthIntegrationProviderId,
  ) => Promise<ProviderActionOutcome | void> | ProviderActionOutcome | void;
}

const NATIVE_HEALTH_PROVIDERS: readonly NativeHealthPlatformProviderId[] = [
  'APPLE_HEALTH',
  'HEALTH_CONNECT',
];

const WEARABLE_PROVIDERS: readonly ('APPLE_WATCH' | 'WEAR_OS')[] = [
  'APPLE_WATCH',
  'WEAR_OS',
];

type EffectiveBadge =
  'CONNECTED' | 'DISCONNECTED' | 'ERROR' | 'UNAVAILABLE' | 'CONFIG_REQUIRED';

function isPartnerProvider(
  provider: HealthIntegrationProviderId,
): provider is PartnerIntegrationProviderId {
  return (partnerIntegrationProviders as readonly string[]).includes(provider);
}

function resolveEffectiveBadge(
  provider: HealthIntegrationProviderId,
  connection: HealthConnection | undefined,
  availability: ProviderAvailabilityMap,
): EffectiveBadge {
  if (connection && connection.status === 'CONNECTED') {
    return 'CONNECTED';
  }
  if (connection && connection.status === 'ERROR') {
    return 'ERROR';
  }
  const available = availability[provider] === true;
  if (!available) {
    return isPartnerProvider(provider) ? 'CONFIG_REQUIRED' : 'UNAVAILABLE';
  }
  return connection?.status ?? 'DISCONNECTED';
}

export function IntegrationsView({
  connections,
  garmin,
  phoneSteps,
  locale = 'fr',
  availability = {},
  watchSnapshot = null,
  widgetSnapshots = null,
  onConnect,
  onDisconnect,
  onSync,
}: IntegrationsViewProps) {
  const c = useTheme();
  const t = (
    key: IntegrationsMessageKey,
    params?: Record<string, string | number>,
  ) => tIntegrations(locale, key, params);

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: 'info' | 'error';
    message: string;
  } | null>(null);
  const lockRef = useRef(false);

  const connectionByProvider = useMemo(() => {
    const map = new Map<HealthIntegrationProviderId, HealthConnection>();
    for (const conn of connections) {
      if (!conn.deletedAt) {
        map.set(conn.provider, conn);
      }
    }
    return map;
  }, [connections]);

  const runAction = (
    provider: HealthIntegrationProviderId,
    action: 'connect' | 'disconnect' | 'sync',
    work: () => Promise<ProviderActionOutcome | void>,
  ) => {
    if (lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setFeedback(null);

    const providerName = t(`integrations.provider.${provider}`);
    void (async () => {
      try {
        const outcome = await work();
        if (outcome === 'UNAVAILABLE') {
          setFeedback({
            kind: 'info',
            message: t('integrations.feedback.unavailable', {
              name: providerName,
            }),
          });
        } else if (outcome === 'CONFIG_REQUIRED') {
          setFeedback({
            kind: 'info',
            message: t('integrations.feedback.configRequired', {
              name: providerName,
            }),
          });
        } else if (outcome === 'ERROR') {
          setFeedback({
            kind: 'error',
            message: t('integrations.feedback.error', { name: providerName }),
          });
        } else {
          const okKey: IntegrationsMessageKey =
            action === 'connect'
              ? 'integrations.feedback.connected'
              : action === 'disconnect'
                ? 'integrations.feedback.disconnected'
                : 'integrations.feedback.synced';
          setFeedback({
            kind: 'info',
            message: t(okKey, { name: providerName }),
          });
        }
      } catch {
        setFeedback({
          kind: 'error',
          message: t('integrations.feedback.error', { name: providerName }),
        });
      } finally {
        lockRef.current = false;
        setBusy(false);
      }
    })();
  };

  const renderProviderRow = (provider: HealthIntegrationProviderId) => {
    const connection = connectionByProvider.get(provider);
    const badge = resolveEffectiveBadge(provider, connection, availability);
    const providerName = t(`integrations.provider.${provider}`);
    const isConnected = badge === 'CONNECTED';
    const isPartner = isPartnerProvider(provider);
    const isWearable = provider === 'APPLE_WATCH' || provider === 'WEAR_OS';

    const badgeColor =
      badge === 'CONNECTED' ? c.accent : badge === 'ERROR' ? c.danger : c.muted;

    return (
      <View
        key={provider}
        style={[
          styles.providerRow,
          { backgroundColor: c.background, borderColor: c.border },
        ]}
      >
        <View style={styles.providerHeader}>
          <Text style={[styles.providerTitle, { color: c.text }]}>
            {providerName}
          </Text>
          <Text style={[styles.badge, { color: badgeColor }]}>
            {t(`integrations.status.${badge}`)}
          </Text>
        </View>

        <Text style={[styles.metaText, { color: c.muted }]}>
          {t(`integrations.desc.${provider}`)}
        </Text>

        {badge === 'UNAVAILABLE' ? (
          <Text style={[styles.metaText, { color: c.muted }]}>
            {isWearable
              ? t('integrations.notice.wearableUnavailable')
              : t('integrations.notice.nativeUnavailable')}
          </Text>
        ) : null}

        {badge === 'CONFIG_REQUIRED' ? (
          <Text style={[styles.metaText, { color: c.muted }]}>
            {t('integrations.notice.partnerConfigRequired')}
          </Text>
        ) : null}

        {isPartner ? (
          <Text style={[styles.privacyChip, { color: c.accent }]}>
            {t('integrations.nutritionNeverSharedBadge')}
          </Text>
        ) : null}

        {connection?.externalAccountLabel ? (
          <Text style={[styles.metaText, { color: c.muted }]}>
            {t('integrations.notice.accountLabel', {
              label: connection.externalAccountLabel,
            })}
          </Text>
        ) : null}

        {connection && connection.scopes.length > 0 ? (
          <Text style={[styles.metaText, { color: c.muted }]}>
            {t('integrations.notice.scopes', {
              scopes: connection.scopes.join(', '),
            })}
          </Text>
        ) : null}

        {isConnected ? (
          <Text style={[styles.metaText, { color: c.muted }]}>
            {connection?.lastSyncedAt
              ? t('integrations.notice.lastSynced', {
                  date: connection.lastSyncedAt,
                })
              : t('integrations.notice.neverSynced')}
          </Text>
        ) : null}

        <Row>
          {!isConnected && onConnect ? (
            <Button
              title={t('integrations.action.connect', { name: providerName })}
              secondary={badge === 'UNAVAILABLE' || badge === 'CONFIG_REQUIRED'}
              disabled={busy}
              onPress={() =>
                runAction(provider, 'connect', async () => onConnect(provider))
              }
            />
          ) : null}
          {isConnected && onSync ? (
            <Button
              title={t('integrations.action.sync', { name: providerName })}
              disabled={busy}
              onPress={() =>
                runAction(provider, 'sync', async () => onSync(provider))
              }
            />
          ) : null}
          {isConnected && onDisconnect ? (
            <Button
              title={t('integrations.action.disconnect', {
                name: providerName,
              })}
              secondary
              disabled={busy}
              onPress={() =>
                runAction(provider, 'disconnect', async () => {
                  await onDisconnect(provider);
                })
              }
            />
          ) : null}
        </Row>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header & explicit non-sharing privacy notice (§153–§154) */}
      <Card>
        <Label large>{t('integrations.title')}</Label>
        <Label muted>{t('integrations.subtitle')}</Label>
        <View
          style={[
            styles.privacyBanner,
            { backgroundColor: c.background, borderColor: c.border },
          ]}
        >
          <Text style={[styles.privacyTitle, { color: c.text }]}>
            {t('integrations.privacyBannerTitle')}
          </Text>
          <Text style={[styles.metaText, { color: c.muted }]}>
            {t('integrations.privacyBannerBody')}
          </Text>
        </View>
        {feedback ? (
          <Text
            style={[
              styles.feedbackText,
              { color: feedback.kind === 'error' ? c.danger : c.accent },
            ]}
          >
            {feedback.message}
          </Text>
        ) : null}
      </Card>

      {/* Native Health Platforms (§151–§152) */}
      <Card>
        <Label large>{t('integrations.section.nativeHealth')}</Label>
        {phoneSteps ? (
          <PhoneStepsRow service={phoneSteps} locale={locale} />
        ) : (
          NATIVE_HEALTH_PROVIDERS.map(renderProviderRow)
        )}
      </Card>

      {/* Partner Integrations (§153–§154) */}
      <Card>
        <Label large>{t('integrations.section.partners')}</Label>
        {partnerIntegrationProviders.map((provider) =>
          provider === 'GARMIN' && garmin ? (
            <GarminRow service={garmin} locale={locale} key={provider} />
          ) : (
            renderProviderRow(provider)
          ),
        )}
      </Card>

      {/* Wearables: Apple Watch & Wear OS (§155–§156) */}
      <Card>
        <Label large>{t('integrations.section.wearables')}</Label>
        {WEARABLE_PROVIDERS.map(renderProviderRow)}

        {watchSnapshot ? (
          <View
            style={[
              styles.previewBox,
              { backgroundColor: c.background, borderColor: c.border },
            ]}
          >
            <Text style={[styles.providerTitle, { color: c.text }]}>
              {t('integrations.watch.previewTitle')}
            </Text>
            <Text style={[styles.metaText, { color: c.text }]}>
              {watchSnapshot.activeWorkout
                ? t('integrations.watch.activeWorkout', {
                    title: watchSnapshot.activeWorkout.title,
                    done: watchSnapshot.activeWorkout.completedSets,
                    total: watchSnapshot.activeWorkout.totalSets,
                  })
                : t('integrations.watch.noActiveWorkout')}
            </Text>
            <Text style={[styles.metaText, { color: c.muted }]}>
              {watchSnapshot.activeWorkout?.restTimer.active
                ? t('integrations.watch.restActive', {
                    seconds:
                      watchSnapshot.activeWorkout.restTimer.remainingSeconds,
                  })
                : t('integrations.watch.restIdle')}
            </Text>
            <Text style={[styles.metaText, { color: c.text }]}>
              {watchSnapshot.nutrition.remainingCalories !== null &&
              watchSnapshot.nutrition.remainingProteinG !== null
                ? t('integrations.watch.nutritionRemaining', {
                    calories: watchSnapshot.nutrition.remainingCalories,
                    protein: watchSnapshot.nutrition.remainingProteinG,
                  })
                : t('integrations.watch.nutritionConsumed', {
                    calories: watchSnapshot.nutrition.consumedCalories,
                    protein: watchSnapshot.nutrition.consumedProteinG,
                  })}
            </Text>
            <Text style={[styles.metaText, { color: c.muted }]}>
              {t('integrations.watch.hydrationSteps', {
                waterMl: watchSnapshot.hydration.consumedMl,
                steps: watchSnapshot.activity.steps,
              })}
            </Text>
          </View>
        ) : null}
      </Card>

      {/* Home & Lock Screen Widgets Preview (§157) */}
      <Card>
        <Label large>{t('integrations.section.widgets')}</Label>
        {!widgetSnapshots ? (
          <Label muted>{t('integrations.widgets.empty')}</Label>
        ) : (
          <View style={styles.widgetGrid}>
            {/* 1. CALORIES_MACROS */}
            <View
              style={[
                styles.previewBox,
                { backgroundColor: c.background, borderColor: c.border },
              ]}
            >
              <Text style={[styles.providerTitle, { color: c.text }]}>
                {t('integrations.widget.CALORIES_MACROS')}
              </Text>
              <Text style={[styles.metaText, { color: c.text }]}>
                {widgetSnapshots.widgets.CALORIES_MACROS.targetCalories !== null
                  ? t('integrations.widget.caloriesSummary', {
                      consumed:
                        widgetSnapshots.widgets.CALORIES_MACROS
                          .consumedCalories,
                      target:
                        widgetSnapshots.widgets.CALORIES_MACROS.targetCalories,
                    })
                  : t('integrations.widget.caloriesOnly', {
                      consumed:
                        widgetSnapshots.widgets.CALORIES_MACROS
                          .consumedCalories,
                    })}
              </Text>
              <Text style={[styles.metaText, { color: c.muted }]}>
                {t('integrations.widget.macrosSummary', {
                  protein: widgetSnapshots.widgets.CALORIES_MACROS.proteinG,
                  carbs: widgetSnapshots.widgets.CALORIES_MACROS.carbsG,
                  fat: widgetSnapshots.widgets.CALORIES_MACROS.fatG,
                })}
              </Text>
            </View>

            {/* 2. HYDRATION */}
            <View
              style={[
                styles.previewBox,
                { backgroundColor: c.background, borderColor: c.border },
              ]}
            >
              <Text style={[styles.providerTitle, { color: c.text }]}>
                {t('integrations.widget.HYDRATION')}
              </Text>
              <Text style={[styles.metaText, { color: c.text }]}>
                {t('integrations.widget.hydrationSummary', {
                  consumed: widgetSnapshots.widgets.HYDRATION.consumedMl,
                  goal: widgetSnapshots.widgets.HYDRATION.goalMl,
                  remaining: widgetSnapshots.widgets.HYDRATION.remainingMl,
                })}
              </Text>
            </View>

            {/* 3. WORKOUT_STREAK */}
            <View
              style={[
                styles.previewBox,
                { backgroundColor: c.background, borderColor: c.border },
              ]}
            >
              <Text style={[styles.providerTitle, { color: c.text }]}>
                {t('integrations.widget.WORKOUT_STREAK')}
              </Text>
              <Text style={[styles.metaText, { color: c.text }]}>
                {t('integrations.widget.streakSummary', {
                  training:
                    widgetSnapshots.widgets.WORKOUT_STREAK
                      .currentTrainingStreakDays,
                  logging:
                    widgetSnapshots.widgets.WORKOUT_STREAK
                      .currentLoggingStreakDays,
                  week: widgetSnapshots.widgets.WORKOUT_STREAK.workoutsThisWeek,
                })}
              </Text>
            </View>

            {/* 4. QUICK_LOG_ACTIONS */}
            <View
              style={[
                styles.previewBox,
                { backgroundColor: c.background, borderColor: c.border },
              ]}
            >
              <Text style={[styles.providerTitle, { color: c.text }]}>
                {t('integrations.widget.QUICK_LOG_ACTIONS')}
              </Text>
              <Text style={[styles.metaText, { color: c.muted }]}>
                {widgetSnapshots.widgets.QUICK_LOG_ACTIONS.actions
                  .map((item) =>
                    t(`integrations.widget.quickAction.${item.id}`),
                  )
                  .join(' · ')}
              </Text>
            </View>
          </View>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  privacyBanner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  privacyTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  privacyChip: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  providerRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  providerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  providerTitle: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  badge: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  metaText: {
    fontSize: typography.caption,
  },
  feedbackText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  previewBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  widgetGrid: {
    gap: spacing.sm,
  },
});
