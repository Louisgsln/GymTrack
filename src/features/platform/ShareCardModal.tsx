import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Label, Row } from '../../components/ui';
import { tPlatform, type PlatformMessageKey } from '../../i18n/platform';
import {
  buildShareCard,
  renderShareCardSvg,
  type BuildShareCardInput,
  type ShareCardData,
} from '../../services/personalization';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export interface ShareCardExportPayload {
  card: ShareCardData;
  svg: string;
}

export interface ShareCardModalProps {
  locale: 'fr' | 'en';
  visible: boolean;
  input: Omit<
    BuildShareCardInput,
    'includeWeight' | 'includeCalories' | 'locale'
  >;
  /** When true (rendered inside `<Sheet>`), omits the duplicate inner header and Close button. */
  embeddedInSheet?: boolean;
  onShare?(payload: ShareCardExportPayload): Promise<void> | void;
  onClose(): void;
}

export function ShareCardModal({
  locale,
  visible,
  input,
  embeddedInSheet = false,
  onShare,
  onClose,
}: ShareCardModalProps) {
  const theme = useTheme();
  const t = (
    key: PlatformMessageKey,
    params?: Record<string, string | number>,
  ) => tPlatform(locale, key, params);

  // Privacy-first defaults (§239): strictly OFF unless explicitly opted in by user.
  const [includeWeight, setIncludeWeight] = useState(false);
  const [includeCalories, setIncludeCalories] = useState(false);
  const [exported, setExported] = useState(false);
  const [sharing, setSharing] = useState(false),
    [shareError, setShareError] = useState(false);
  const [prevVisible, setPrevVisible] = useState(visible);

  if (visible !== prevVisible) {
    setPrevVisible(visible);
    if (!visible) {
      setIncludeWeight(false);
      setIncludeCalories(false);
      setExported(false);
      setShareError(false);
    }
  }

  const card = useMemo(
    () =>
      buildShareCard({
        ...input,
        locale,
        includeWeight,
        includeCalories,
      }),
    [input, locale, includeWeight, includeCalories],
  );

  const svg = useMemo(() => renderShareCardSvg(card), [card]);

  if (!visible) {
    return null;
  }

  const handleExport = async () => {
    if (sharing) return;
    setShareError(false);
    setSharing(true);
    try {
      await onShare?.({ card, svg });
      setExported(true);
    } catch {
      setShareError(true);
    } finally {
      setSharing(false);
    }
  };

  const handleClose = () => {
    setIncludeWeight(false);
    setIncludeCalories(false);
    setExported(false);
    setShareError(false);
    onClose();
  };

  const colon = locale === 'fr' ? ' : ' : ': ';

  const content = (
    <>
      {!embeddedInSheet ? (
        <Row>
          <Label large>{t('platform.shareCard.title')}</Label>
          <Button
            title={t('platform.shareCard.close')}
            secondary
            onPress={handleClose}
          />
        </Row>
      ) : null}

      <Label muted>{t('platform.shareCard.subtitle')}</Label>
      <Label muted>{t('platform.shareCard.privacyBadge')}</Label>

      <Row>
        {input.bodyWeightKg !== undefined ? (
          <Button
            title={`${t('platform.shareCard.includeWeight')}${colon}${
              includeWeight
                ? t('platform.shareCard.optInOn')
                : t('platform.shareCard.optInOff')
            }`}
            secondary={!includeWeight}
            selected={includeWeight}
            onPress={() => {
              setExported(false);
              setIncludeWeight((prev) => !prev);
            }}
          />
        ) : null}

        {input.caloriesKcal !== undefined ? (
          <Button
            title={`${t('platform.shareCard.includeCalories')}${colon}${
              includeCalories
                ? t('platform.shareCard.optInOn')
                : t('platform.shareCard.optInOff')
            }`}
            secondary={!includeCalories}
            selected={includeCalories}
            onPress={() => {
              setExported(false);
              setIncludeCalories((prev) => !prev);
            }}
          />
        ) : null}
      </Row>

      <View
        style={[
          styles.preview,
          { backgroundColor: theme.raised, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.badge, { color: theme.accent }]}>
          {card.badge}
        </Text>
        <Text style={[styles.title, { color: theme.text }]}>{card.title}</Text>
        {card.subtitle ? (
          <Text style={{ color: theme.muted, fontSize: typography.caption }}>
            {card.subtitle}
          </Text>
        ) : null}

        <View style={styles.statsGrid}>
          {card.stats.map((stat) => (
            <View
              key={stat.key}
              style={[
                styles.statTile,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text
                style={{ color: theme.muted, fontSize: typography.caption }}
              >
                {stat.label}
              </Text>
              <Text
                style={{
                  color: theme.text,
                  fontSize: typography.body,
                  fontWeight: '700',
                }}
              >
                {stat.value}
              </Text>
            </View>
          ))}
        </View>
      </View>

      {exported ? (
        <Label muted>{t('platform.shareCard.exportedNotice')}</Label>
      ) : null}

      {shareError && (
        <Text
          accessibilityRole="alert"
          style={[styles.errorText, { color: theme.danger }]}
        >
          {t('platform.shareCard.shareError')}
        </Text>
      )}
      <Button
        disabled={sharing}
        title={t('platform.shareCard.exportAction')}
        onPress={() => {
          void handleExport();
        }}
      />
    </>
  );

  if (embeddedInSheet) {
    return <View style={styles.embeddedContainer}>{content}</View>;
  }
  return <Card>{content}</Card>;
}

const styles = StyleSheet.create({
  embeddedContainer: {
    gap: spacing.sm,
  },
  preview: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  badge: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  title: {
    fontSize: typography.title,
    fontWeight: '700',
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  statTile: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    minWidth: 110,
    gap: spacing.xs,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
