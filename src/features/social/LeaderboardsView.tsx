import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import {
  tSocialSharing,
  type SocialSharingMessageKey,
} from '../../i18n/socialSharing';
import {
  leaderboardScopes,
  leaderboardServiceMetrics,
  type LeaderboardResult,
  type LeaderboardScope,
  type LeaderboardServiceMetric,
} from '../../services/leaderboards';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export interface LeaderboardsViewProps {
  locale: 'fr' | 'en';
  leaderboard: LeaderboardResult;
  viewerOptedIn: boolean;
  isLocalMode?: boolean;
  onChangeScope(scope: LeaderboardScope): void;
  onChangeMetric(metric: LeaderboardServiceMetric): void;
  onToggleOptIn?(next: boolean): Promise<void> | void;
}

const SCOPE_LABEL_MAP: Record<LeaderboardScope, SocialSharingMessageKey> = {
  FRIENDS: 'socialSharing.leaderboards.scope.FRIENDS',
  GLOBAL: 'socialSharing.leaderboards.scope.GLOBAL',
};

const METRIC_LABEL_MAP: Record<
  LeaderboardServiceMetric,
  SocialSharingMessageKey
> = {
  WORKOUT_COUNT: 'socialSharing.leaderboards.metric.WORKOUT_COUNT',
  TOTAL_VOLUME_KG: 'socialSharing.leaderboards.metric.TOTAL_VOLUME_KG',
  LOGGING_STREAK: 'socialSharing.leaderboards.metric.LOGGING_STREAK',
  BEST_E1RM_KG: 'socialSharing.leaderboards.metric.BEST_E1RM_KG',
};

function formatLeaderboardValue(
  locale: 'fr' | 'en',
  unit: string,
  value: number,
): string {
  if (unit === 'workouts') {
    return tSocialSharing(locale, 'socialSharing.leaderboards.unit.workouts', {
      value,
    });
  }
  if (unit === 'days') {
    return tSocialSharing(locale, 'socialSharing.leaderboards.unit.days', {
      value,
    });
  }
  return tSocialSharing(locale, 'socialSharing.leaderboards.unit.kg', {
    value,
  });
}

export function LeaderboardsView({
  locale,
  leaderboard,
  viewerOptedIn,
  isLocalMode = true,
  onChangeScope,
  onChangeMetric,
  onToggleOptIn,
}: LeaderboardsViewProps) {
  const theme = useTheme();
  const [optInBusy, setOptInBusy] = useState(false);
  const [optInError, setOptInError] = useState<string | null>(null);
  const t = (
    key: SocialSharingMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialSharing(locale, key, params);

  const handleToggleOptIn = async () => {
    if (!onToggleOptIn || optInBusy) return;
    setOptInError(null);
    setOptInBusy(true);
    try {
      await onToggleOptIn(!viewerOptedIn);
    } catch {
      setOptInError(t('socialSharing.leaderboards.optInError'));
    } finally {
      setOptInBusy(false);
    }
  };

  const isSoloViewer =
    leaderboard.entries.length === 1 &&
    Boolean(leaderboard.entries[0]?.isViewer);
  const showLocalBanner = isLocalMode || isSoloViewer;

  return (
    <View style={styles.container}>
      {showLocalBanner ? (
        <View
          testID="leaderboard-local-banner"
          accessibilityRole="alert"
          style={[
            styles.localBanner,
            { backgroundColor: theme.raised, borderColor: theme.accent },
          ]}
        >
          <Text
            style={{
              color: theme.accent,
              fontSize: typography.caption,
              fontWeight: '700',
            }}
          >
            {t('socialSharing.leaderboards.localBannerTitle')}
          </Text>
          <Text style={{ color: theme.muted, fontSize: typography.caption }}>
            {t('socialSharing.leaderboards.localBannerBody')}
          </Text>
        </View>
      ) : null}

      <Card>
        <Label large>{t('socialSharing.leaderboards.title')}</Label>
        <Label muted>{t('socialSharing.leaderboards.optInNotice')}</Label>

        <Row>
          {leaderboardScopes.map((scopeItem) => {
            const selected = leaderboard.scope === scopeItem;
            const label = t(SCOPE_LABEL_MAP[scopeItem]);
            return (
              <Pressable
                key={scopeItem}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                onPress={() => onChangeScope(scopeItem)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: selected ? theme.accent : theme.raised,
                    borderColor: selected ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: selected ? theme.accentText : theme.text,
                    fontSize: typography.caption,
                    fontWeight: '600',
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </Row>

        <Row>
          {leaderboardServiceMetrics.map((metricItem) => {
            const selected = leaderboard.metric === metricItem;
            const label = t(METRIC_LABEL_MAP[metricItem]);
            return (
              <Pressable
                key={metricItem}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                onPress={() => onChangeMetric(metricItem)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: selected ? theme.accent : theme.raised,
                    borderColor: selected ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    color: selected ? theme.accentText : theme.text,
                    fontSize: typography.caption,
                    fontWeight: '600',
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </Row>

        <View
          style={[
            styles.optInBox,
            { backgroundColor: theme.background, borderColor: theme.border },
          ]}
        >
          <Text
            style={{
              color: theme.text,
              fontSize: typography.caption,
              fontWeight: '600',
            }}
          >
            {viewerOptedIn
              ? t('socialSharing.leaderboards.optInEnabled')
              : t('socialSharing.leaderboards.optInDisabled')}
          </Text>
          {onToggleOptIn ? (
            <Button
              secondary={viewerOptedIn}
              disabled={optInBusy}
              title={
                viewerOptedIn
                  ? t('socialSharing.leaderboards.disableOptIn')
                  : t('socialSharing.leaderboards.enableOptIn')
              }
              onPress={() => {
                void handleToggleOptIn();
              }}
            />
          ) : null}
          {optInError ? (
            <Text
              accessibilityRole="alert"
              style={{
                color: theme.danger,
                fontSize: typography.caption,
                fontWeight: '600',
              }}
            >
              {optInError}
            </Text>
          ) : null}
        </View>

        <Label>
          {leaderboard.viewerRank !== null
            ? t('socialSharing.leaderboards.yourRank', {
                rank: leaderboard.viewerRank,
              })
            : t('socialSharing.leaderboards.notRanked')}
        </Label>
      </Card>

      <Card>
        {leaderboard.entries.length === 0 ? (
          <Label muted>{t('socialSharing.leaderboards.empty')}</Label>
        ) : (
          <>
            {leaderboard.entries.map((entry) => (
              <View
                key={entry.userId}
                style={[
                  styles.entryRow,
                  {
                    borderColor: entry.isViewer ? theme.accent : theme.border,
                    backgroundColor: entry.isViewer
                      ? theme.raised
                      : theme.background,
                  },
                ]}
              >
                <Text
                  style={{
                    color: theme.accent,
                    fontSize: typography.body,
                    fontWeight: '700',
                  }}
                >
                  {`#${entry.rank}`}
                </Text>
                <View style={styles.nameColumn}>
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: typography.body,
                      fontWeight: entry.isViewer ? '700' : '500',
                    }}
                  >
                    {entry.isViewer
                      ? `${entry.displayName} (${t('socialSharing.leaderboards.youBadge')})`
                      : entry.displayName}
                  </Text>
                </View>
                <Text
                  style={{
                    color: theme.text,
                    fontSize: typography.body,
                    fontWeight: '600',
                  }}
                >
                  {formatLeaderboardValue(locale, entry.unit, entry.value)}
                </Text>
              </View>
            ))}
            {isSoloViewer ? (
              <Label muted>{t('socialSharing.leaderboards.soloNotice')}</Label>
            ) : null}
          </>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.lg,
  },
  chip: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 44,
    justifyContent: 'center',
  },
  optInBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  localBanner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  entryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  nameColumn: {
    flex: 1,
  },
});
