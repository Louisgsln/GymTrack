import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tPlatform, type PlatformMessageKey } from '../../i18n/platform';
import type { RunBackgroundJobsResult } from '../../services/backgroundJobs';
import {
  parseDeepLink,
  type ParsedDeepLink,
} from '../../services/personalization';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type {
  BackgroundJobRecord,
  FeatureFlagKey,
} from '../../types/ecosystemPlatform';

export interface DevFlagSnapshot {
  key: FeatureFlagKey;
  enabled: boolean;
  source?: string;
}

export interface DevCommandPaletteProps {
  locale: 'fr' | 'en';
  visible: boolean;
  /** Strict dev-mode gate (§242): palette never renders when `isDev === false`. */
  isDev: boolean;
  pendingSyncCount?: number;
  featureFlags?: readonly DevFlagSnapshot[];
  backgroundJobs?: readonly BackgroundJobRecord[];
  onRunBackgroundJobs?(): Promise<RunBackgroundJobsResult> | void;
  onJumpDeepLink?(parsed: ParsedDeepLink): void;
  onClose(): void;
}

export function DevCommandPalette({
  locale,
  visible,
  isDev,
  pendingSyncCount = 0,
  featureFlags = [],
  backgroundJobs = [],
  onRunBackgroundJobs,
  onJumpDeepLink,
  onClose,
}: DevCommandPaletteProps) {
  const theme = useTheme();
  const t = (
    key: PlatformMessageKey,
    params?: Record<string, string | number>,
  ) => tPlatform(locale, key, params);

  const [deepLinkUrl, setDeepLinkUrl] = useState('gymtrack://today');
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const [jobsSummary, setJobsSummary] = useState<string | null>(null);
  const [runningJobs, setRunningJobs] = useState(false);

  if (!isDev || !visible) {
    return null;
  }

  const pendingJobsCount = backgroundJobs.filter(
    (job) => job.status === 'PENDING',
  ).length;

  const handleRunJobs = async () => {
    if (!onRunBackgroundJobs || runningJobs) return;
    setRunningJobs(true);
    try {
      const result = await onRunBackgroundJobs();
      if (result) {
        setJobsSummary(
          t('platform.devPalette.jobsResult', {
            processed: result.processed,
            succeeded: result.succeeded,
            failed: result.failed,
          }),
        );
      }
    } finally {
      setRunningJobs(false);
    }
  };

  const handleJump = () => {
    setDeepLinkError(null);
    try {
      const parsed = parseDeepLink(deepLinkUrl);
      onJumpDeepLink?.(parsed);
    } catch {
      setDeepLinkError(t('platform.devPalette.invalidDeepLink'));
    }
  };

  return (
    <Card>
      <Row>
        <Label large>{t('platform.devPalette.title')}</Label>
        <Text style={[styles.badge, { color: theme.accent }]}>
          {t('platform.devPalette.badge')}
        </Text>
        <Button
          title={t('platform.devPalette.close')}
          secondary
          onPress={onClose}
        />
      </Row>

      <Label muted>
        {t('platform.devPalette.syncQueueLabel', { count: pendingSyncCount })}
      </Label>

      <View
        style={[
          styles.section,
          { backgroundColor: theme.raised, borderColor: theme.border },
        ]}
      >
        <Label>{t('platform.devPalette.jobsSection')}</Label>
        <Label muted>
          {t('platform.devPalette.jobsPending', { count: pendingJobsCount })}
        </Label>
        {jobsSummary ? <Label muted>{jobsSummary}</Label> : null}
        {onRunBackgroundJobs ? (
          <Button
            title={t('platform.devPalette.runJobsAction')}
            disabled={runningJobs}
            onPress={() => {
              void handleRunJobs();
            }}
          />
        ) : null}
      </View>

      <View
        style={[
          styles.section,
          { backgroundColor: theme.raised, borderColor: theme.border },
        ]}
      >
        <Label>{t('platform.devPalette.flagsSection')}</Label>
        {featureFlags.length === 0 ? (
          <Label muted>{t('platform.devPalette.flagsEmpty')}</Label>
        ) : (
          featureFlags.map((flag) => (
            <Text
              key={flag.key}
              style={{ color: theme.text, fontSize: typography.caption }}
            >
              {flag.key}:{' '}
              {flag.enabled
                ? t('platform.devPalette.flagOn')
                : t('platform.devPalette.flagOff')}
              {flag.source ? ` (${flag.source})` : ''}
            </Text>
          ))
        )}
      </View>

      <View
        style={[
          styles.section,
          { backgroundColor: theme.raised, borderColor: theme.border },
        ]}
      >
        <Label>{t('platform.devPalette.deepLinkSection')}</Label>
        <Field
          label={t('platform.devPalette.deepLinkLabel')}
          placeholder={t('platform.devPalette.deepLinkPlaceholder')}
          value={deepLinkUrl}
          onChangeText={(value) => {
            setDeepLinkUrl(value);
            setDeepLinkError(null);
          }}
        />
        {deepLinkError ? (
          <Text style={{ color: theme.danger, fontSize: typography.caption }}>
            {deepLinkError}
          </Text>
        ) : null}
        <Button
          title={t('platform.devPalette.jumpAction')}
          onPress={handleJump}
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  badge: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  section: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
});
