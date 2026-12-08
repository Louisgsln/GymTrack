import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  tHealthActivity,
  type HealthActivityKey,
} from '../../i18n/healthActivity';
import type { LogActivityInput } from '../../services/activity';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { activityTypes, type ActivityType } from '../../types/healthProgress';
import type { ActivitySource } from '../../types/nutritionAdvanced';
import {
  estimateCardioCalories,
  MAX_ACTIVITY_CALORIES,
  MAX_ACTIVITY_DISTANCE_METERS,
  MAX_ACTIVITY_DURATION_MINUTES,
  MAX_STEPS_PER_ENTRY,
  type DayActivitySummary,
} from './activity';

export interface ActivityViewProps {
  summary: DayActivitySummary;
  defaultWeightKg?: number;
  locale?: 'fr' | 'en';
  onLogActivity: (
    input: Omit<LogActivityInput, 'diaryDate'>,
  ) => Promise<void> | void;
  onDeleteActivity?: (activityId: string) => Promise<void> | void;
  onLogSteps: (steps: number) => Promise<void> | void;
  onDeleteStepEntry?: (stepEntryId: string) => Promise<void> | void;
}

const ACTIVITY_SOURCE_LABELS: Record<
  'fr' | 'en',
  Record<ActivitySource, string>
> = {
  fr: {
    WORKOUT_LOG: 'Séance enregistrée',
    MANUAL_CARDIO: 'Saisie manuelle',
    APPLE_HEALTH: 'Apple Santé',
    HEALTH_CONNECT: 'Health Connect',
    STRAVA: 'Strava',
    GARMIN: 'Garmin',
    FITBIT: 'Fitbit',
    WATCH: 'Montre connectée',
  },
  en: {
    WORKOUT_LOG: 'Workout log',
    MANUAL_CARDIO: 'Manual entry',
    APPLE_HEALTH: 'Apple Health',
    HEALTH_CONNECT: 'Health Connect',
    STRAVA: 'Strava',
    GARMIN: 'Garmin',
    FITBIT: 'Fitbit',
    WATCH: 'Smartwatch',
  },
};

function formatActivitySource(
  source: ActivitySource,
  locale: 'fr' | 'en',
): string {
  return ACTIVITY_SOURCE_LABELS[locale][source] ?? source;
}

function parseNonNegativeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+([.,]\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  if (!Number.isInteger(value) || value < 0) return null;
  return value;
}

export function ActivityView({
  summary,
  defaultWeightKg,
  locale = 'fr',
  onLogActivity,
  onDeleteActivity,
  onLogSteps,
  onDeleteStepEntry,
}: ActivityViewProps) {
  const c = useTheme();
  const t = (
    key: HealthActivityKey,
    params?: Record<string, string | number>,
  ) => tHealthActivity(locale, key, params);

  const [activityType, setActivityType] = useState<ActivityType>('RUNNING');
  const [label, setLabel] = useState('');
  const [durationText, setDurationText] = useState('30');
  const [distanceText, setDistanceText] = useState('');
  const [caloriesText, setCaloriesText] = useState('');
  const [activityError, setActivityError] = useState<string | null>(null);

  const [stepsText, setStepsText] = useState('');
  const [stepsError, setStepsError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const metPreview = useMemo(() => {
    const duration = parseNonNegativeNumber(durationText);
    if (
      duration === null ||
      duration <= 0 ||
      duration > MAX_ACTIVITY_DURATION_MINUTES
    ) {
      return null;
    }
    try {
      return estimateCardioCalories(activityType, duration, defaultWeightKg);
    } catch {
      return null;
    }
  }, [activityType, durationText, defaultWeightKg]);

  const modeLabel =
    summary.exerciseCalorieMode === 'PERCENTAGE'
      ? t('healthActivity.activity.mode.PERCENTAGE', {
          percent: summary.appliedExerciseCaloriePercent,
        })
      : t(`healthActivity.activity.mode.${summary.exerciseCalorieMode}`);

  const handleApplyEstimate = () => {
    if (!metPreview) {
      setActivityError(t('healthActivity.activity.invalidActivity'));
      return;
    }
    setCaloriesText(String(metPreview.caloriesEstimated));
    setActivityError(null);
  };

  const handleSaveActivity = async () => {
    if (busy) return;
    const trimmedLabel = label.trim();
    const duration = parseNonNegativeNumber(durationText);
    const calories =
      caloriesText.trim().length > 0
        ? parseNonNegativeNumber(caloriesText)
        : (metPreview?.caloriesEstimated ?? 0);
    const distance =
      distanceText.trim().length > 0
        ? parseNonNegativeNumber(distanceText)
        : undefined;

    if (
      trimmedLabel.length === 0 ||
      duration === null ||
      duration <= 0 ||
      duration > MAX_ACTIVITY_DURATION_MINUTES ||
      calories === null ||
      calories < 0 ||
      calories > MAX_ACTIVITY_CALORIES ||
      (distance !== undefined &&
        (distance === null || distance > MAX_ACTIVITY_DISTANCE_METERS))
    ) {
      setActivityError(t('healthActivity.activity.invalidActivity'));
      return;
    }

    setActivityError(null);
    setBusy(true);
    try {
      await onLogActivity({
        activityType,
        label: trimmedLabel,
        durationMinutes: duration,
        ...(distance !== undefined ? { distanceMeters: distance } : {}),
        caloriesEstimated: calories,
        source: 'MANUAL_CARDIO',
      });
      setLabel('');
      setDistanceText('');
      setCaloriesText('');
    } catch {
      setActivityError(t('healthActivity.activity.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSteps = async () => {
    if (busy) return;
    const parsedSteps = parseNonNegativeInt(stepsText);
    if (parsedSteps === null || parsedSteps > MAX_STEPS_PER_ENTRY) {
      setStepsError(t('healthActivity.activity.invalidSteps'));
      return;
    }
    setStepsError(null);
    setBusy(true);
    try {
      await onLogSteps(parsedSteps);
      setStepsText('');
    } catch {
      setStepsError(t('healthActivity.activity.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteStepEntry = async (stepEntryId: string) => {
    if (!onDeleteStepEntry || busy) return;
    setStepsError(null);
    setBusy(true);
    try {
      await onDeleteStepEntry(stepEntryId);
    } catch {
      setStepsError(t('healthActivity.activity.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteActivity = async (activityId: string) => {
    if (!onDeleteActivity || busy) return;
    setDeleteError(null);
    setBusy(true);
    try {
      await onDeleteActivity(activityId);
    } catch {
      setDeleteError(t('healthActivity.activity.actionError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <Card>
        <Label large>{t('healthActivity.activity.summaryTitle')}</Label>
        <View style={styles.metricsList}>
          <Label>
            {t('healthActivity.activity.summarySteps', {
              steps: summary.totalSteps,
            })}
          </Label>
          <Label>
            {t('healthActivity.activity.summaryMinutes', {
              minutes: summary.activeMinutes,
            })}
          </Label>
          <Label muted>
            {t('healthActivity.activity.summaryRawCalories', {
              kcal: summary.totalRawCalories,
            })}
          </Label>
          <Label>
            {t('healthActivity.activity.summaryDeduplicatedCalories', {
              kcal: summary.deduplicatedExerciseCalories,
            })}
          </Label>
          <Label>
            {t('healthActivity.activity.summaryAdjustmentBonus', {
              mode: modeLabel,
              bonus: summary.calorieAdjustmentBonus,
            })}
          </Label>
        </View>

        {summary.deduplicatedEntries.length > 0 ? (
          <View
            style={[
              styles.noticeBox,
              { backgroundColor: c.raised, borderColor: c.border },
            ]}
          >
            <Label>
              {t('healthActivity.activity.deduplicatedNotice', {
                count: summary.deduplicatedEntries.length,
              })}
            </Label>
            {summary.deduplicatedEntries.map((entry) => (
              <Label key={`${entry.id}-${entry.keptEntryId}`} muted>
                {`${entry.label ?? formatActivitySource(entry.source, locale)} (${entry.calories} kcal) · ${t(
                  `healthActivity.activity.dedupReason.${entry.reason}`,
                )}`}
              </Label>
            ))}
          </View>
        ) : null}
      </Card>

      <Card>
        <Label large>{t('healthActivity.activity.logSectionTitle')}</Label>

        <View style={styles.section}>
          <Label muted>{t('healthActivity.activity.typeLabel')}</Label>
          <Row>
            {activityTypes.map((type) => (
              <Button
                key={type}
                title={t(`healthActivity.activity.type.${type}`)}
                secondary={activityType !== type}
                selected={activityType === type}
                onPress={() => setActivityType(type)}
              />
            ))}
          </Row>
        </View>

        <Field
          label={t('healthActivity.activity.labelField')}
          placeholder={t('healthActivity.activity.labelPlaceholder')}
          value={label}
          onChangeText={(text) => {
            setLabel(text);
            if (activityError) setActivityError(null);
          }}
        />

        <Row>
          <Field
            label={t('healthActivity.activity.durationField')}
            keyboardType="decimal-pad"
            value={durationText}
            onChangeText={(text) => {
              setDurationText(text);
              if (activityError) setActivityError(null);
            }}
          />
          <Field
            label={t('healthActivity.activity.distanceField')}
            keyboardType="decimal-pad"
            value={distanceText}
            onChangeText={(text) => {
              setDistanceText(text);
              if (activityError) setActivityError(null);
            }}
          />
        </Row>

        <Row>
          <Field
            label={t('healthActivity.activity.caloriesField')}
            keyboardType="decimal-pad"
            value={caloriesText}
            onChangeText={(text) => {
              setCaloriesText(text);
              if (activityError) setActivityError(null);
            }}
          />
          <Button
            title={t('healthActivity.activity.estimateButton')}
            secondary
            disabled={busy || metPreview === null}
            onPress={handleApplyEstimate}
          />
        </Row>

        {metPreview ? (
          <Label muted>
            {t('healthActivity.activity.estimateHint', {
              met: metPreview.met,
              weight: metPreview.weightKg,
              kcal: metPreview.caloriesEstimated,
            })}
          </Label>
        ) : null}

        {activityError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: c.danger }]}
          >
            {activityError}
          </Text>
        ) : null}

        <Button
          title={t('healthActivity.activity.saveActivity')}
          disabled={busy}
          onPress={() => {
            void handleSaveActivity();
          }}
        />
      </Card>

      <Card>
        <Label large>{t('healthActivity.activity.stepsSectionTitle')}</Label>
        <Label muted>{t('healthActivity.activity.stepsManualNotice')}</Label>
        <Row>
          <Field
            label={t('healthActivity.activity.stepsField')}
            placeholder={t('healthActivity.activity.stepsPlaceholder')}
            keyboardType="number-pad"
            value={stepsText}
            onChangeText={(text) => {
              setStepsText(text);
              if (stepsError) setStepsError(null);
            }}
          />
          <Button
            title={t('healthActivity.activity.saveSteps')}
            disabled={busy}
            onPress={() => {
              void handleSaveSteps();
            }}
          />
        </Row>
        {stepsError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: c.danger }]}
          >
            {stepsError}
          </Text>
        ) : null}

        {summary.stepsEntries.map((entry) => (
          <View
            key={entry.id}
            style={[
              styles.entryRow,
              { backgroundColor: c.background, borderColor: c.border },
            ]}
          >
            <View style={styles.entryMeta}>
              <Label>{`${entry.steps} · ${formatActivitySource(entry.source, locale)}`}</Label>
            </View>
            {onDeleteStepEntry ? (
              <Pressable
                testID={`steps-delete-${entry.id}`}
                accessibilityRole="button"
                accessibilityLabel={t('healthActivity.activity.deleteSteps', {
                  steps: entry.steps,
                })}
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() => {
                  void handleDeleteStepEntry(entry.id);
                }}
                style={({ pressed }) => [
                  styles.deleteBtn,
                  {
                    backgroundColor: c.raised,
                    opacity: busy ? 0.45 : pressed ? 0.7 : 1,
                  },
                ]}
              >
                <Text style={[styles.deleteBtnText, { color: c.danger }]}>
                  {t('healthActivity.common.delete')}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </Card>

      <Card>
        <Label large>{t('healthActivity.activity.entriesTitle')}</Label>
        {deleteError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: c.danger }]}
          >
            {deleteError}
          </Text>
        ) : null}
        {summary.activities.length === 0 ? (
          <Label muted>{t('healthActivity.activity.emptyEntries')}</Label>
        ) : (
          summary.activities.map((entry) => (
            <View
              key={entry.id}
              style={[
                styles.entryRow,
                { backgroundColor: c.background, borderColor: c.border },
              ]}
            >
              <View style={styles.entryMeta}>
                <Label>{entry.label}</Label>
                <Label muted>
                  {`${t(`healthActivity.activity.type.${entry.activityType}`)} · ${entry.durationMinutes} min · ${entry.caloriesEstimated} kcal · ${formatActivitySource(entry.source, locale)}`}
                </Label>
              </View>
              {onDeleteActivity ? (
                <Pressable
                  testID={`activity-delete-${entry.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={t(
                    'healthActivity.activity.deleteActivity',
                    {
                      label: entry.label,
                    },
                  )}
                  accessibilityState={{ disabled: busy }}
                  disabled={busy}
                  onPress={() => {
                    void handleDeleteActivity(entry.id);
                  }}
                  style={({ pressed }) => [
                    styles.deleteBtn,
                    {
                      backgroundColor: c.raised,
                      opacity: busy ? 0.45 : pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Text style={[styles.deleteBtnText, { color: c.danger }]}>
                    {t('healthActivity.common.delete')}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  section: {
    gap: spacing.xs,
  },
  metricsList: {
    gap: spacing.xs,
  },
  noticeBox: {
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  entryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.sm,
  },
  entryMeta: {
    flex: 1,
    gap: 2,
  },
  deleteBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 14,
    justifyContent: 'center',
  },
  deleteBtnText: {
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
});
