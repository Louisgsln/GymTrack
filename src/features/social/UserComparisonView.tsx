import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Card, Label } from '../../components/ui';
import {
  tSocialSharing,
  type SocialSharingMessageKey,
} from '../../i18n/socialSharing';
import type {
  ComparisonMetricKey,
  SafeUserComparisonResult,
} from '../../services/leaderboards';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export type ComparisonErrorCode = 'USER_BLOCKED' | 'SOCIAL_PRIVACY_DENIED';

export interface UserComparisonViewProps {
  locale: 'fr' | 'en';
  comparison: SafeUserComparisonResult | null;
  errorCode?: ComparisonErrorCode | null;
}

const METRIC_LABEL_MAP: Record<ComparisonMetricKey, SocialSharingMessageKey> = {
  workoutsLast30Days: 'socialSharing.comparison.metric.workoutsLast30Days',
  weeklyVolumeKg: 'socialSharing.comparison.metric.weeklyVolumeKg',
  prCount: 'socialSharing.comparison.metric.prCount',
  consistencyStreakDays:
    'socialSharing.comparison.metric.consistencyStreakDays',
};

function formatDelta(delta: number): string {
  if (delta > 0) return `+${delta}`;
  return String(delta);
}

export function UserComparisonView({
  locale,
  comparison,
  errorCode,
}: UserComparisonViewProps) {
  const theme = useTheme();
  const t = (
    key: SocialSharingMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialSharing(locale, key, params);

  if (errorCode) {
    return (
      <Card>
        <Label large>{t('socialSharing.comparison.title')}</Label>
        <Text style={{ color: theme.danger, fontSize: typography.body }}>
          {t(
            errorCode === 'USER_BLOCKED'
              ? 'socialSharing.comparison.error.USER_BLOCKED'
              : 'socialSharing.comparison.error.SOCIAL_PRIVACY_DENIED',
          )}
        </Text>
      </Card>
    );
  }

  if (!comparison) {
    return (
      <Card>
        <Label large>{t('socialSharing.comparison.title')}</Label>
        <Label muted>{t('socialSharing.comparison.empty')}</Label>
      </Card>
    );
  }

  return (
    <Card>
      <Label large>{t('socialSharing.comparison.title')}</Label>
      <Label muted>{t('socialSharing.comparison.subtitle')}</Label>

      <View
        style={[
          styles.privacyBox,
          { backgroundColor: theme.raised, borderColor: theme.border },
        ]}
      >
        <Text
          style={{
            color: theme.accent,
            fontSize: typography.caption,
            fontWeight: '700',
          }}
        >
          {t('socialSharing.comparison.privacyBadge')}
        </Text>
        <Text style={{ color: theme.muted, fontSize: typography.caption }}>
          {t('socialSharing.comparison.privacyNote')}
        </Text>
      </View>

      <View style={styles.headerRow}>
        <Text
          style={[styles.headerCell, { color: theme.text }]}
        >{`${t('socialSharing.comparison.you')} (${comparison.viewer.displayName})`}</Text>
        <Text style={[styles.headerCell, { color: theme.text }]}>
          {t('socialSharing.comparison.peer', {
            name: comparison.peer.displayName,
          })}
        </Text>
      </View>

      {comparison.metrics.map((row) => (
        <View
          key={row.key}
          style={[
            styles.metricRow,
            { backgroundColor: theme.background, borderColor: theme.border },
          ]}
        >
          <Text
            style={{
              color: theme.text,
              fontSize: typography.body,
              fontWeight: '600',
            }}
          >
            {t(METRIC_LABEL_MAP[row.key])}
          </Text>
          <View style={styles.valuesRow}>
            <Text style={{ color: theme.accent, fontSize: typography.body }}>
              {String(row.viewerValue)}
            </Text>
            <Text style={{ color: theme.muted, fontSize: typography.caption }}>
              {t('socialSharing.comparison.deltaLabel', {
                delta: formatDelta(row.delta),
              })}
            </Text>
            <Text style={{ color: theme.text, fontSize: typography.body }}>
              {String(row.peerValue)}
            </Text>
          </View>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  privacyBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  headerCell: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  metricRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  valuesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
