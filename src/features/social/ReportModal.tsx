import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Sheet } from '../../components/mobile';
import { Button, Field, Label, Row } from '../../components/ui';
import { tSocialFeed, type SocialFeedMessageKey } from '../../i18n/socialFeed';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  reportReasons,
  type ReportReason,
  type ReportTargetType,
} from '../../types/social';
import { DomainError } from '../../utils/errors';

export interface ReportModalSubmission {
  targetType: ReportTargetType;
  targetId: string;
  targetOwnerId?: string | null;
  reason: ReportReason;
  details?: string;
}

export interface ReportModalProps {
  locale: 'fr' | 'en';
  visible: boolean;
  targetType: ReportTargetType;
  targetId: string;
  targetOwnerId?: string | null;
  isSubmitting?: boolean;
  onSubmit(input: ReportModalSubmission): Promise<void> | void;
  onClose(): void;
}

/**
 * Primary 6 abuse reasons plus `OTHER` (matches all `reportReasons` in `src/types/social.ts`).
 */
export const REPORT_MODAL_REASONS: readonly ReportReason[] = reportReasons;

const TARGET_LABEL_KEYS: Record<ReportTargetType, SocialFeedMessageKey> = {
  USER: 'socialFeed.report.target.USER',
  POST: 'socialFeed.report.target.POST',
  WORKOUT_POST: 'socialFeed.report.target.WORKOUT_POST',
  COMMENT: 'socialFeed.report.target.COMMENT',
  GROUP_POST: 'socialFeed.report.target.GROUP_POST',
  GROUP_COMMENT: 'socialFeed.report.target.GROUP_COMMENT',
};

const REASON_LABEL_KEYS: Record<ReportReason, SocialFeedMessageKey> = {
  SPAM: 'socialFeed.report.reason.SPAM',
  HARASSMENT: 'socialFeed.report.reason.HARASSMENT',
  HATE: 'socialFeed.report.reason.HATE',
  MISINFORMATION: 'socialFeed.report.reason.MISINFORMATION',
  SELF_HARM: 'socialFeed.report.reason.SELF_HARM',
  INAPPROPRIATE: 'socialFeed.report.reason.INAPPROPRIATE',
  OTHER: 'socialFeed.report.reason.OTHER',
};

export function ReportModal({
  locale,
  visible,
  targetType,
  targetId,
  targetOwnerId = null,
  isSubmitting = false,
  onSubmit,
  onClose,
}: ReportModalProps) {
  const theme = useTheme();
  const t = (
    key: SocialFeedMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialFeed(locale, key, params);

  const [selectedReason, setSelectedReason] = useState<ReportReason>('SPAM');
  const [details, setDetails] = useState('');
  const [busyLocal, setBusyLocal] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  if (!visible) {
    return null;
  }

  const busy = isSubmitting || busyLocal;

  const handleClose = () => {
    setErrorMessage(null);
    setSubmitted(false);
    setDetails('');
    setSelectedReason('SPAM');
    onClose();
  };

  const handleSubmit = async () => {
    if (busy) return;
    setErrorMessage(null);
    setBusyLocal(true);
    try {
      const trimmedDetails = details.trim();
      await onSubmit({
        targetType,
        targetId,
        targetOwnerId,
        reason: selectedReason,
        ...(trimmedDetails.length > 0 ? { details: trimmedDetails } : {}),
      });
      setSubmitted(true);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'DUPLICATE_REPORT') {
        setErrorMessage(t('socialFeed.report.duplicateError'));
      } else {
        setErrorMessage(t('socialFeed.report.genericError'));
      }
    } finally {
      setBusyLocal(false);
    }
  };

  return (
    <Sheet
      title={t('socialFeed.report.title')}
      visible={visible}
      onClose={handleClose}
    >
      <View
        accessibilityRole="none"
        accessibilityLabel={t('socialFeed.report.title')}
        style={styles.container}
      >
        <Label muted>{t('socialFeed.report.subtitle')}</Label>
        <Text style={[styles.metaText, { color: theme.muted }]}>
          {t('socialFeed.report.targetLabel', {
            targetType: t(TARGET_LABEL_KEYS[targetType]),
          })}
        </Text>

        {submitted ? (
          <View
            accessibilityRole="alert"
            style={[
              styles.noticeBox,
              { backgroundColor: theme.raised, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.noticeText, { color: theme.text }]}>
              {t('socialFeed.report.submitted')}
            </Text>
            <Button
              title={t('socialFeed.report.cancel')}
              onPress={handleClose}
            />
          </View>
        ) : (
          <View style={styles.section}>
            <Label muted>{t('socialFeed.report.reasonLabel')}</Label>
            <View style={styles.reasonList}>
              {REPORT_MODAL_REASONS.map((reason) => {
                const selected = selectedReason === reason;
                const label = t(REASON_LABEL_KEYS[reason]);
                return (
                  <Pressable
                    key={reason}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    accessibilityState={{ selected, checked: selected }}
                    disabled={busy}
                    onPress={() => {
                      setSelectedReason(reason);
                      setErrorMessage(null);
                    }}
                    style={[
                      styles.reasonItem,
                      {
                        backgroundColor: selected ? theme.accent : theme.raised,
                        borderColor: selected ? theme.accent : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.reasonText,
                        { color: selected ? theme.accentText : theme.text },
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Field
              label={t('socialFeed.report.detailsLabel')}
              placeholder={t('socialFeed.report.detailsPlaceholder')}
              value={details}
              onChangeText={setDetails}
              multiline
              editable={!busy}
            />

            {errorMessage ? (
              <View
                accessibilityRole="alert"
                style={[
                  styles.errorBanner,
                  { borderColor: theme.danger, backgroundColor: theme.raised },
                ]}
              >
                <Text style={[styles.errorText, { color: theme.danger }]}>
                  {errorMessage}
                </Text>
              </View>
            ) : null}

            <Row>
              <Button
                title={t('socialFeed.report.submit')}
                onPress={() => {
                  void handleSubmit();
                }}
                disabled={busy}
              />
              <Button
                title={t('socialFeed.report.cancel')}
                secondary
                onPress={handleClose}
                disabled={busy}
              />
            </Row>
          </View>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing.md,
  },
  metaText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  section: {
    gap: spacing.md,
  },
  reasonList: {
    gap: spacing.sm,
  },
  reasonItem: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    justifyContent: 'center',
  },
  reasonText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  errorBanner: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  noticeBox: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.md,
  },
  noticeText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
});
