import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Sheet } from '../../components/mobile';
import { Button, Field, Label, Row } from '../../components/ui';
import { tProgress } from '../../i18n/progress';
import { LOW_INTAKE_WARNING_THRESHOLD_KCAL } from '../../services/dailyCompletion';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { DailyCompletion } from '../../types/healthProgress';

export interface CompleteDayModalProps {
  visible: boolean;
  locale: 'fr' | 'en';
  diaryDate: string;
  totalCalories: number;
  goalCalories?: number;
  existingCompletion?: DailyCompletion | null;
  onComplete(input: {
    diaryDate: string;
    totalCalories: number;
    goalCalories?: number;
    note?: string;
  }): Promise<void> | void;
  onReopen?(diaryDate: string): Promise<void> | void;
  onClose(): void;
}

export function CompleteDayModal({
  visible,
  locale,
  diaryDate,
  totalCalories,
  goalCalories,
  existingCompletion,
  onComplete,
  onReopen,
  onClose,
}: CompleteDayModalProps) {
  const theme = useTheme();
  const [draftNote, setDraftNote] = useState<{
    date: string;
    value: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!visible) return null;

  const note =
    draftNote && draftNote.date === diaryDate
      ? draftNote.value
      : (existingCompletion?.note ?? '');
  const setNote = (value: string) => setDraftNote({ date: diaryDate, value });

  const isCompleted = existingCompletion?.status === 'COMPLETED';
  const showLowIntakeNotice =
    !isCompleted && totalCalories < LOW_INTAKE_WARNING_THRESHOLD_KCAL;
  const roundedCalories = Math.round(totalCalories);
  const roundedGoal =
    goalCalories !== undefined ? Math.round(goalCalories) : undefined;

  const handleComplete = async () => {
    setSubmitting(true);
    try {
      const trimmedNote = note.trim();
      await onComplete({
        diaryDate,
        totalCalories,
        ...(goalCalories !== undefined ? { goalCalories } : {}),
        ...(trimmedNote.length > 0 ? { note: trimmedNote } : {}),
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReopen = async () => {
    if (!onReopen) return;
    setSubmitting(true);
    try {
      await onReopen(diaryDate);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Sheet
      title={tProgress(locale, 'progress.completeDay.title')}
      visible={visible}
      onClose={onClose}
    >
      <View style={styles.container}>
        <Label muted>
          {tProgress(locale, 'progress.completeDay.dateLabel', {
            date: diaryDate,
          })}
        </Label>

        <Text style={[styles.summaryText, { color: theme.text }]}>
          {roundedGoal !== undefined
            ? tProgress(locale, 'progress.completeDay.caloriesWithGoal', {
                kcal: roundedCalories,
                goal: roundedGoal,
              })
            : tProgress(locale, 'progress.completeDay.caloriesTotal', {
                kcal: roundedCalories,
              })}
        </Text>

        {isCompleted ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: theme.raised, borderColor: theme.accent },
            ]}
          >
            <Text style={[styles.noticeText, { color: theme.text }]}>
              {tProgress(locale, 'progress.completeDay.completedBadge')}
            </Text>
          </View>
        ) : null}

        {showLowIntakeNotice ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: theme.raised, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.noticeText, { color: theme.muted }]}>
              {tProgress(locale, 'progress.completeDay.lowIntakeNotice')}
            </Text>
          </View>
        ) : null}

        {!isCompleted ? (
          <Field
            label={tProgress(locale, 'progress.common.noteOptional')}
            value={note}
            onChangeText={setNote}
            multiline
          />
        ) : null}

        <Row>
          {isCompleted ? (
            <Button
              title={tProgress(locale, 'progress.completeDay.reopenButton')}
              onPress={handleReopen}
              disabled={submitting || !onReopen}
            />
          ) : (
            <Button
              title={tProgress(locale, 'progress.completeDay.confirmButton')}
              onPress={handleComplete}
              disabled={submitting}
            />
          )}
          <Button
            title={tProgress(locale, 'progress.common.close')}
            onPress={onClose}
            secondary
            disabled={submitting}
          />
        </Row>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing.md,
  },
  summaryText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  noticeBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  noticeText: {
    fontSize: typography.caption,
  },
});
