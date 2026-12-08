import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { tMedication, type MedicationMessageKey } from '../../i18n/medication';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';

export type MedicalDisclaimerContext =
  'MEDICATION' | 'FASTING' | 'ENERGY' | 'GENERAL';

export interface MedicalDisclaimerBannerProps {
  locale: 'fr' | 'en';
  context?: MedicalDisclaimerContext;
  title?: string;
  body?: string;
  compact?: boolean;
  testID?: string;
}

/**
 * Prominent non-medical safety banner reusable across optional GLP-1/medication,
 * fasting, and energy engine views (§133, §136, §227).
 */
export function MedicalDisclaimerBanner({
  locale,
  context = 'GENERAL',
  title,
  body,
  compact = false,
  testID = 'medical-disclaimer-banner',
}: MedicalDisclaimerBannerProps) {
  const theme = useTheme();
  const badgeLabel =
    title ?? tMedication(locale, 'medication.disclaimer.badge');
  const primaryText = tMedication(locale, 'medication.disclaimer.primary');
  const contextKey =
    `medication.disclaimer.context.${context}` as MedicationMessageKey;
  const secondaryText = body ?? tMedication(locale, contextKey);

  return (
    <View
      testID={testID}
      accessibilityRole="text"
      accessibilityLabel={`${badgeLabel}: ${primaryText} ${secondaryText}`}
      style={[
        styles.banner,
        compact ? styles.compact : undefined,
        {
          backgroundColor: theme.raised,
          borderColor: theme.danger,
        },
      ]}
    >
      <View style={styles.headerRow}>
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
            {badgeLabel}
          </Text>
        </View>
      </View>
      <Text style={[styles.primaryText, { color: theme.text }]}>
        {primaryText}
      </Text>
      {!compact ? (
        <Text style={[styles.secondaryText, { color: theme.muted }]}>
          {secondaryText}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderWidth: 1,
    borderLeftWidth: 4,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  compact: {
    padding: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  badge: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  badgeText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  primaryText: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  secondaryText: {
    fontSize: typography.caption,
  },
});
