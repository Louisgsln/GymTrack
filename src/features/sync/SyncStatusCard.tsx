import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import { tSync, type SyncMessageKey } from '../../i18n/sync';
import { usePreferences } from '../../store/preferences';
import type {
  SyncDisplayStatus,
  SyncStatusSummary,
} from '../../sync/coordinator';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export interface SyncStatusCardProps {
  status: SyncDisplayStatus;
  summary: SyncStatusSummary;
  syncing?: boolean;
  locale?: 'fr' | 'en';
  onSyncNow?: () => void | Promise<void>;
  onResolveConflicts?: () => void;
  errorMessage?: string | null;
}

const STATUS_LABEL_KEY: Record<SyncDisplayStatus, SyncMessageKey> = {
  LOCAL_ONLY: 'sync.status.LOCAL_ONLY',
  UNCONFIGURED: 'sync.status.UNCONFIGURED',
  OFFLINE: 'sync.status.OFFLINE',
  SYNCED: 'sync.status.SYNCED',
  PENDING: 'sync.status.PENDING',
  CONFLICT: 'sync.status.CONFLICT',
};

const STATUS_HELP_KEY: Record<SyncDisplayStatus, SyncMessageKey> = {
  LOCAL_ONLY: 'sync.statusHelp.LOCAL_ONLY',
  UNCONFIGURED: 'sync.statusHelp.UNCONFIGURED',
  OFFLINE: 'sync.statusHelp.OFFLINE',
  SYNCED: 'sync.statusHelp.SYNCED',
  PENDING: 'sync.statusHelp.PENDING',
  CONFLICT: 'sync.statusHelp.CONFLICT',
};

export function SyncStatusCard({
  status,
  summary,
  syncing = false,
  locale: localeProp,
  onSyncNow,
  onResolveConflicts,
  errorMessage = null,
}: SyncStatusCardProps) {
  const storeLocale = usePreferences((s) => s.locale);
  const locale = localeProp ?? storeLocale;
  const c = useTheme();

  const syncDisabled =
    syncing ||
    !onSyncNow ||
    status === 'LOCAL_ONLY' ||
    status === 'UNCONFIGURED' ||
    status === 'OFFLINE';

  const isAlertStatus = status === 'CONFLICT' || summary.permanentError > 0;
  const badgeBg =
    status === 'SYNCED' ? c.accent : isAlertStatus ? c.danger : c.raised;
  const badgeTextColor =
    status === 'SYNCED' ? c.accentText : isAlertStatus ? c.background : c.text;

  const pendingTotal = summary.pending + summary.syncing;
  const conflictTotal = Math.max(summary.openConflicts, summary.conflict);

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Label large>{tSync(locale, 'sync.card.title')}</Label>
          <Label muted>{tSync(locale, 'sync.card.subtitle')}</Label>
        </View>
        <View style={[styles.badge, { backgroundColor: badgeBg }]}>
          <Text style={[styles.badgeText, { color: badgeTextColor }]}>
            {tSync(locale, STATUS_LABEL_KEY[status])}
          </Text>
        </View>
      </View>

      <Label muted>{tSync(locale, STATUS_HELP_KEY[status])}</Label>

      <View style={[styles.metricsBox, { borderColor: c.border }]}>
        <Row>
          <Text style={[styles.metric, { color: c.text }]}>
            {tSync(locale, 'sync.counts.pending', { count: pendingTotal })}
          </Text>
          <Text
            style={[
              styles.metric,
              { color: conflictTotal > 0 ? c.danger : c.text },
            ]}
          >
            {tSync(locale, 'sync.counts.conflicts', { count: conflictTotal })}
          </Text>
          <Text
            style={[
              styles.metric,
              { color: summary.permanentError > 0 ? c.danger : c.muted },
            ]}
          >
            {tSync(locale, 'sync.counts.errors', {
              count: summary.permanentError,
            })}
          </Text>
        </Row>
        <Label muted>
          {summary.lastSyncedAt
            ? tSync(locale, 'sync.lastSynced', {
                timestamp: summary.lastSyncedAt,
              })
            : tSync(locale, 'sync.lastSyncedNever')}
        </Label>
      </View>

      {errorMessage ? (
        <Text style={[styles.errorText, { color: c.danger }]}>
          {errorMessage}
        </Text>
      ) : null}

      <Row>
        <Button
          title={
            syncing
              ? tSync(locale, 'sync.actions.syncing')
              : tSync(locale, 'sync.actions.syncNow')
          }
          disabled={syncDisabled}
          onPress={() => {
            if (!syncDisabled && onSyncNow) {
              void onSyncNow();
            }
          }}
        />
        {summary.openConflicts > 0 && onResolveConflicts ? (
          <Button
            secondary
            title={tSync(locale, 'sync.actions.resolveConflicts', {
              count: summary.openConflicts,
            })}
            onPress={onResolveConflicts}
          />
        ) : null}
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
  },
  badgeText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  metricsBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  metric: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
