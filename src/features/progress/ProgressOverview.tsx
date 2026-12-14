import { ProgressHighlights } from './ProgressHighlights';
import { ProgressWeightCard } from './ProgressWeightCard';
import React, { useState } from 'react';
import { CircleAction, Sheet } from '../../components/mobile';
import { TrackingShortcuts, TrackingOptions } from './ProgressTracking';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Button, Card, Field, Label, Page, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useTraining } from '../../hooks/useTraining';
import { WorkoutStatistics } from '../statistics/WorkoutStatistics';
import { MuscleStatistics } from '../statistics/MuscleStatistics';
import { tProgress, type ProgressKey } from '../../i18n/progress';
import {
  validateLoggingReminderPrefs,
  type ReminderSyncStatus,
} from '../../services/loggingReminders';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type {
  FoodGroupInsight,
  LoggingReminderPrefs,
} from '../../types/healthProgress';
import { weightForDisplay } from './body';
import type { ProgressOverviewReport, WeeklyDigestReport } from './overview';
import type { TdeeAdherenceReport } from './tdeeAdherence';

export type OverviewPeriodOption = '7D' | '30D' | '90D';
const OVERVIEW_PERIODS: readonly OverviewPeriodOption[] = ['7D', '30D', '90D'];

export interface ProgressOverviewProps {
  onSaveWeight?: (weightKg: number, diaryDate: string) => Promise<void>;
  updating?: boolean;
  onOpenBody?: () => void;
  onOpenWater?: () => void;
  onOpenActivity?: () => void;
  onOpenPhotos?: () => void;
  onOpenWorkoutStats?: () => void;
  onOpenMuscleStats?: () => void;
  locale: 'fr' | 'en';
  weightUnit?: 'kg' | 'lb';
  period?: OverviewPeriodOption;
  onPeriodChange?(period: OverviewPeriodOption): void;
  overview: ProgressOverviewReport;
  weeklyDigest: WeeklyDigestReport;
  foodGroupInsights: readonly FoodGroupInsight[];
  reminderPrefs: LoggingReminderPrefs;
  reminderStatus?: ReminderSyncStatus;
  onSaveReminders?(prefs: LoggingReminderPrefs): Promise<void> | void;
  tdeeReport?: TdeeAdherenceReport;
  onApplyCalorieTarget?(targetCalories: number): Promise<void> | void;
  onOpenGoalSettings?(): void;
}

function formatNum(value: number, decimals = 1): string {
  const factor = 10 ** decimals;
  return String(Math.round(value * factor) / factor);
}

function formatSigned(value: number, unit: string): string {
  const text = formatNum(value, 1);
  return value > 0 ? `+${text} ${unit}` : `${text} ${unit}`;
}

function formatLocaleSignedKcal(value: number, locale: 'fr' | 'en'): string {
  const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  if (value === 0) return '0';
  return (value > 0 ? '+' : '−') + fmt.format(Math.abs(value));
}

function formatLocaleSignedWeight(
  valueKg: number,
  unit: 'kg' | 'lb',
  locale: 'fr' | 'en',
): string {
  const display = weightForDisplay(valueKg, unit);
  const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  if (Math.abs(display) < 0.01) return `0 ${unit}`;
  return (display > 0 ? '+' : '−') + fmt.format(Math.abs(display)) + ' ' + unit;
}

function TdeeAdherenceCard({
  report,
  locale,
  weightUnit,
  onApplyCalorieTarget,
  onOpenGoalSettings,
}: {
  report: TdeeAdherenceReport;
  locale: 'fr' | 'en';
  weightUnit: 'kg' | 'lb';
  onApplyCalorieTarget?: (targetCalories: number) => Promise<void> | void;
  onOpenGoalSettings?: () => void;
}) {
  const theme = useTheme();
  const [applying, setApplying] = useState(false);
  const [appliedKcal, setAppliedKcal] = useState<number | null>(null);

  const intFmt = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  }).format;
  const pctFmt = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 0,
  }).format;

  const goalLabel = tProgress(
    locale,
    `progress.tdee.goal.${report.goalType}` as ProgressKey,
  );
  const suggestion = report.suggestion;
  const canApply =
    Boolean(onApplyCalorieTarget) &&
    suggestion !== null &&
    (suggestion.direction === 'INCREASE' ||
      suggestion.direction === 'DECREASE' ||
      suggestion.direction === 'SET_INITIAL');

  const handleApply = async () => {
    if (!onApplyCalorieTarget || !suggestion || applying) return;
    setApplying(true);
    try {
      await onApplyCalorieTarget(suggestion.suggestedTargetCalories);
      setAppliedKcal(suggestion.suggestedTargetCalories);
    } finally {
      setApplying(false);
    }
  };

  return (
    <View
      testID="progress-tdee-card"
      style={[styles.tdeeCard, { backgroundColor: theme.surface }]}
    >
      <View style={styles.tdeeHeader}>
        <View style={styles.tdeeTitleRow}>
          <Icon name="flame" color={theme.accent} size={20} />
          <Text
            accessibilityRole="header"
            style={[styles.tdeeTitle, { color: theme.text }]}
          >
            {tProgress(locale, 'progress.tdee.title')}
          </Text>
        </View>
        <View style={[styles.tdeeGoalBadge, { backgroundColor: theme.soft }]}>
          <Text style={[styles.tdeeGoalText, { color: theme.accent }]}>
            {goalLabel}
          </Text>
        </View>
      </View>

      <View style={styles.tdeeTilesRow}>
        {(
          [
            {
              key: '7d',
              testID: 'tdee-adherence-7d',
              titleKey: 'progress.tdee.adherence7d' as const,
              window: report.adherence7d,
            },
            {
              key: '30d',
              testID: 'tdee-adherence-30d',
              titleKey: 'progress.tdee.adherence30d' as const,
              window: report.adherence30d,
            },
          ] as const
        ).map(({ key, testID, titleKey, window: win }) => (
          <View
            key={key}
            testID={testID}
            style={[styles.tdeeTile, { backgroundColor: theme.raised }]}
          >
            <Text style={[styles.tdeeTileLabel, { color: theme.muted }]}>
              {tProgress(locale, titleKey)}
            </Text>
            {win.loggedDays > 0 && win.averageCalories !== null ? (
              <>
                <Text style={[styles.tdeeTilePrimary, { color: theme.text }]}>
                  {win.adherencePercent !== null
                    ? tProgress(locale, 'progress.tdee.withinTarget', {
                        percent: pctFmt(win.adherencePercent),
                      })
                    : tProgress(locale, 'progress.tdee.avgKcal', {
                        kcal: intFmt(win.averageCalories),
                      })}
                </Text>
                {win.adherencePercent !== null ? (
                  <Text style={[styles.tdeeTileSub, { color: theme.muted }]}>
                    {tProgress(locale, 'progress.tdee.avgKcal', {
                      kcal: intFmt(win.averageCalories),
                    })}
                  </Text>
                ) : null}
                <Text style={[styles.tdeeTileSub, { color: theme.muted }]}>
                  {tProgress(locale, 'progress.tdee.daysLogged', {
                    count: win.loggedDays,
                    total: win.windowDays,
                  })}
                </Text>
              </>
            ) : (
              <Text style={[styles.tdeeTileSub, { color: theme.muted }]}>
                {tProgress(locale, 'progress.tdee.noLogs')}
              </Text>
            )}
          </View>
        ))}
      </View>

      {report.status === 'READY' &&
      report.estimatedTdeeKcal !== null &&
      report.weeklyWeightDeltaKg !== null &&
      suggestion ? (
        <>
          <View style={[styles.tdeeStatsRow, { borderTopColor: theme.border }]}>
            <View style={styles.tdeeStatCell}>
              <Text style={[styles.tdeeTileLabel, { color: theme.muted }]}>
                {tProgress(locale, 'progress.tdee.observedTdee')}
              </Text>
              <Text
                testID="tdee-observed-value"
                style={[styles.tdeeStatValue, { color: theme.text }]}
              >
                {intFmt(report.estimatedTdeeKcal)} kcal
              </Text>
            </View>
            <View
              style={[
                styles.tdeeStatCell,
                {
                  borderLeftWidth: 1,
                  borderLeftColor: theme.border,
                  paddingLeft: 12,
                },
              ]}
            >
              <Text style={[styles.tdeeTileLabel, { color: theme.muted }]}>
                {tProgress(locale, 'progress.tdee.weightTrend')}
              </Text>
              <Text
                testID="tdee-weight-trend-value"
                style={[styles.tdeeStatValue, { color: theme.text }]}
              >
                {tProgress(locale, 'progress.tdee.perWeek', {
                  delta: formatLocaleSignedWeight(
                    report.weeklyWeightDeltaKg,
                    weightUnit,
                    locale,
                  ),
                })}
              </Text>
            </View>
          </View>

          <View
            testID="tdee-suggestion-box"
            style={[styles.tdeeSuggestionBox, { backgroundColor: theme.soft }]}
          >
            <Text style={[styles.tdeeSuggestionLabel, { color: theme.muted }]}>
              {tProgress(locale, 'progress.tdee.suggestionTitle', {
                goal: goalLabel,
              })}
            </Text>
            <Text style={[styles.tdeeSuggestionMain, { color: theme.text }]}>
              {suggestion.direction === 'KEEP'
                ? tProgress(locale, 'progress.tdee.suggestionKeep', {
                    target: intFmt(suggestion.suggestedTargetCalories),
                  })
                : suggestion.direction === 'SET_INITIAL'
                  ? tProgress(locale, 'progress.tdee.suggestionInitial', {
                      target: intFmt(suggestion.suggestedTargetCalories),
                    })
                  : tProgress(locale, 'progress.tdee.suggestionDelta', {
                      target: intFmt(suggestion.suggestedTargetCalories),
                      delta: formatLocaleSignedKcal(
                        suggestion.adjustmentKcal ?? 0,
                        locale,
                      ),
                    })}
            </Text>
            {suggestion.cappedByMaxStep ? (
              <Text style={[styles.tdeeTileSub, { color: theme.muted }]}>
                {tProgress(locale, 'progress.tdee.cappedStep')}
              </Text>
            ) : null}
            {suggestion.clampedToSafetyFloor ? (
              <Text style={[styles.tdeeTileSub, { color: theme.warning }]}>
                {tProgress(locale, 'progress.tdee.clampedFloor', {
                  floor: intFmt(suggestion.safetyFloorKcal),
                })}
              </Text>
            ) : null}
            {appliedKcal !== null ? (
              <Text
                testID="tdee-applied-notice"
                style={[styles.tdeeAppliedText, { color: theme.success }]}
              >
                {tProgress(locale, 'progress.tdee.appliedNotice', {
                  kcal: intFmt(appliedKcal),
                })}
              </Text>
            ) : null}
            {canApply || onOpenGoalSettings ? (
              <Row>
                {canApply ? (
                  <Button
                    testID="tdee-apply-goal-btn"
                    title={tProgress(locale, 'progress.tdee.applyGoal')}
                    disabled={applying}
                    onPress={() => {
                      void handleApply();
                    }}
                  />
                ) : null}
                {onOpenGoalSettings ? (
                  <Button
                    testID="tdee-open-goals-btn"
                    title={tProgress(locale, 'progress.tdee.openGoalSettings')}
                    secondary
                    onPress={onOpenGoalSettings}
                  />
                ) : null}
              </Row>
            ) : null}
          </View>
        </>
      ) : (
        <View
          testID="tdee-insufficient-notice"
          style={[styles.tdeeSuggestionBox, { backgroundColor: theme.soft }]}
        >
          <Text style={[styles.tdeeTileSub, { color: theme.muted }]}>
            {tProgress(locale, 'progress.tdee.insufficientData', {
              days: report.adherence30d.loggedDays,
              weights: report.weighInDays30d,
            })}
          </Text>
          {onOpenGoalSettings ? (
            <Row>
              <Button
                testID="tdee-open-goals-btn"
                title={tProgress(locale, 'progress.tdee.openGoalSettings')}
                secondary
                onPress={onOpenGoalSettings}
              />
            </Row>
          ) : null}
        </View>
      )}

      <View testID="tdee-disclaimer" style={styles.tdeeDisclaimerRow}>
        <Icon name="info" size={14} color={theme.muted} />
        <Text style={[styles.tdeeDisclaimerText, { color: theme.muted }]}>
          {tProgress(locale, report.disclaimerKey)}
        </Text>
      </View>
    </View>
  );
}

function TrainingStatsModal({
  mode,
  onClose,
}: {
  mode: 'WORKOUT' | 'MUSCLE';
  onClose(): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const { data, isError, refetch } = useTraining();
  const title = t(
    mode === 'WORKOUT' ? 'progressStrengthVolume' : 'progressMuscleMap',
  );
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Page insetTop>
        <View style={styles.statsModalHeader}>
          <View style={styles.statsModalTitleWrap}>
            <Text
              accessibilityRole="header"
              style={[styles.statsModalTitle, { color: c.text }]}
            >
              {title}
            </Text>
          </View>
          <CircleAction icon="x" label={t('close')} onPress={onClose} />
        </View>
        {isError && (
          <>
            <Label>{t('statsReadFailed')}</Label>
            <Button title={t('retry')} onPress={() => void refetch()} />
          </>
        )}
        {data ? (
          mode === 'WORKOUT' ? (
            <WorkoutStatistics data={data} refresh={() => void refetch()} />
          ) : (
            <MuscleStatistics data={data} refresh={() => void refetch()} />
          )
        ) : (
          !isError && <Label>{t('loading')}</Label>
        )}
      </Page>
    </Modal>
  );
}

export function ProgressOverview({
  locale,
  onOpenBody,
  onSaveWeight,
  updating = false,
  onOpenWater,
  onOpenActivity,
  onOpenPhotos,
  onOpenWorkoutStats,
  onOpenMuscleStats,
  weightUnit = 'kg',
  period: controlledPeriod,
  onPeriodChange,
  overview,
  weeklyDigest,
  foodGroupInsights,
  reminderPrefs,
  reminderStatus = reminderPrefs.enabled ? 'unavailable' : 'off',
  onSaveReminders,
  tdeeReport,
  onApplyCalorieTarget,
  onOpenGoalSettings,
}: ProgressOverviewProps) {
  const theme = useTheme(),
    fr = locale === 'fr';
  const [detail, setDetail] = useState<'more' | 'week' | 'reminders' | null>(
    null,
  );
  const [statsModal, setStatsModal] = useState<'WORKOUT' | 'MUSCLE' | null>(
    null,
  );
  const closeDetail = () => setDetail(null);
  const sheetTitle =
    detail === 'week'
      ? tProgress(locale, 'progress.digest.title')
      : detail === 'reminders'
        ? tProgress(locale, 'progress.reminders.title')
        : fr
          ? 'Plus de suivis'
          : 'More tracking options';
  const localDate = (date: string) =>
    new Date(date + 'T12:00:00').toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
    });
  const [internalPeriod, setInternalPeriod] = useState<OverviewPeriodOption>(
    controlledPeriod ?? '30D',
  );
  const activePeriod = controlledPeriod ?? internalPeriod;

  const [reminderDraft, setReminderDraft] = useState<{
    base: LoggingReminderPrefs;
    enabled: boolean;
    breakfastTime: string;
    lunchTime: string;
    dinnerTime: string;
    weighInTime: string;
    quietStart: string;
    quietEnd: string;
  } | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [reminderSavedNotice, setReminderSavedNotice] = useState<string | null>(
    null,
  );

  const form =
    reminderDraft && reminderDraft.base === reminderPrefs
      ? reminderDraft
      : {
          base: reminderPrefs,
          enabled: reminderPrefs.enabled,
          breakfastTime: reminderPrefs.breakfastTime ?? '',
          lunchTime: reminderPrefs.lunchTime ?? '',
          dinnerTime: reminderPrefs.dinnerTime ?? '',
          weighInTime: reminderPrefs.weighInTime ?? '',
          quietStart: reminderPrefs.quietHoursStart ?? '',
          quietEnd: reminderPrefs.quietHoursEnd ?? '',
        };

  const patchForm = (
    patch: Partial<Omit<NonNullable<typeof reminderDraft>, 'base'>>,
  ) => setReminderDraft({ ...form, ...patch, base: reminderPrefs });

  const {
    enabled,
    breakfastTime,
    lunchTime,
    dinnerTime,
    weighInTime,
    quietStart,
    quietEnd,
  } = form;
  const setBreakfastTime = (value: string) =>
    patchForm({ breakfastTime: value });
  const setLunchTime = (value: string) => patchForm({ lunchTime: value });
  const setDinnerTime = (value: string) => patchForm({ dinnerTime: value });
  const setWeighInTime = (value: string) => patchForm({ weighInTime: value });
  const setQuietStart = (value: string) => patchForm({ quietStart: value });
  const setQuietEnd = (value: string) => patchForm({ quietEnd: value });

  const handlePeriodSelect = (next: OverviewPeriodOption) => {
    if (controlledPeriod === undefined) {
      setInternalPeriod(next);
    }
    onPeriodChange?.(next);
  };

  const handleSaveReminders = async () => {
    const clean = (raw: string) => {
      const trimmed = raw.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    };

    const candidate: LoggingReminderPrefs = {
      enabled,
      ...(clean(breakfastTime) ? { breakfastTime: clean(breakfastTime) } : {}),
      ...(clean(lunchTime) ? { lunchTime: clean(lunchTime) } : {}),
      ...(clean(dinnerTime) ? { dinnerTime: clean(dinnerTime) } : {}),
      ...(clean(weighInTime) ? { weighInTime: clean(weighInTime) } : {}),
      ...(reminderPrefs.waterIntervalMinutes !== undefined
        ? { waterIntervalMinutes: reminderPrefs.waterIntervalMinutes }
        : {}),
      ...(clean(quietStart) ? { quietHoursStart: clean(quietStart) } : {}),
      ...(clean(quietEnd) ? { quietHoursEnd: clean(quietEnd) } : {}),
    };

    try {
      const validated = validateLoggingReminderPrefs(candidate);
      setReminderError(null);
      await onSaveReminders?.(validated);
      setReminderSavedNotice(tProgress(locale, 'progress.reminders.saved'));
      setDetail(null);
    } catch {
      setReminderError(tProgress(locale, 'progress.reminders.invalidTime'));
    }
  };

  return (
    <View style={styles.container}>
      <View
        style={[styles.periods, { backgroundColor: theme.surface }]}
        accessibilityState={{ busy: updating }}
      >
        {OVERVIEW_PERIODS.map((option) => {
          const active = option === activePeriod;
          const days = option.slice(0, -1);
          return (
            <Pressable
              key={option}
              accessibilityRole="button"
              accessibilityLabel={tProgress(
                locale,
                `progress.common.period.${option}` as ProgressKey,
              )}
              accessibilityState={{ selected: active }}
              onPress={() => handlePeriodSelect(option)}
              style={({ pressed }) => [
                styles.period,
                {
                  backgroundColor: active ? theme.primary : 'transparent',
                  opacity: pressed ? 0.68 : 1,
                },
              ]}
            >
              <Text
                style={[
                  styles.periodText,
                  { color: active ? theme.onPrimary : theme.muted },
                ]}
              >
                {days} {fr ? 'jours' : 'days'}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <ProgressWeightCard
        overview={overview}
        locale={locale}
        unit={weightUnit}
        onOpen={onOpenBody}
        onSave={onSaveWeight}
      />
      <ProgressHighlights
        overview={overview}
        locale={locale}
        unit={weightUnit}
      />
      {tdeeReport ? (
        <TdeeAdherenceCard
          report={tdeeReport}
          locale={locale}
          weightUnit={weightUnit}
          onApplyCalorieTarget={onApplyCalorieTarget}
          onOpenGoalSettings={onOpenGoalSettings}
        />
      ) : null}
      <TrackingShortcuts
        locale={locale}
        onOpenBody={onOpenBody}
        onOpenActivity={onOpenActivity}
        onOpenWater={onOpenWater}
        onMore={() => setDetail('more')}
      />
      <View
        testID="progress-training-shortcuts"
        style={[styles.trainingCard, { backgroundColor: theme.surface }]}
      >
        <Text
          accessibilityRole="header"
          style={[styles.trainingCardTitle, { color: theme.text }]}
        >
          {fr ? 'Entraînement & Force' : 'Training & Strength'}
        </Text>
        <View style={styles.trainingTiles}>
          <Pressable
            testID="progress-shortcut-workout-stats"
            accessibilityRole="button"
            accessibilityLabel={fr ? 'Force & Volume' : 'Strength & Volume'}
            onPress={() => {
              if (onOpenWorkoutStats) onOpenWorkoutStats();
              else setStatsModal('WORKOUT');
            }}
            style={({ pressed }) => [
              styles.trainingTile,
              {
                backgroundColor: theme.soft,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <Icon
              name="chart-no-axes-column-increasing"
              color={theme.accent}
              size={24}
            />
            <Text style={[styles.trainingTileText, { color: theme.text }]}>
              {fr ? 'Force & Volume' : 'Strength & Volume'}
            </Text>
          </Pressable>
          <Pressable
            testID="progress-shortcut-muscle-stats"
            accessibilityRole="button"
            accessibilityLabel={fr ? 'Carte musculaire' : 'Muscle map'}
            onPress={() => {
              if (onOpenMuscleStats) onOpenMuscleStats();
              else setStatsModal('MUSCLE');
            }}
            style={({ pressed }) => [
              styles.trainingTile,
              {
                backgroundColor: theme.soft,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
          >
            <Icon name="dumbbell" color={theme.accent} size={24} />
            <Text style={[styles.trainingTileText, { color: theme.text }]}>
              {fr ? 'Carte musculaire' : 'Muscle map'}
            </Text>
          </Pressable>
        </View>
      </View>
      {statsModal && (
        <TrainingStatsModal
          mode={statsModal}
          onClose={() => setStatsModal(null)}
        />
      )}
      {reminderSavedNotice ? (
        <View
          testID="reminders-saved-notice"
          accessibilityRole="alert"
          style={[
            styles.savedNotice,
            { backgroundColor: theme.soft, borderColor: theme.accent },
          ]}
        >
          <Text style={[styles.savedNoticeText, { color: theme.accent }]}>
            {reminderSavedNotice}
          </Text>
        </View>
      ) : null}
      <Sheet title={sheetTitle} visible={detail !== null} onClose={closeDetail}>
        {detail === 'more' && (
          <TrackingOptions
            locale={locale}
            onOpenPhotos={onOpenPhotos}
            onClose={closeDetail}
            onWeek={() => setDetail('week')}
            onReminders={() => {
              setReminderSavedNotice(null);
              setReminderError(null);
              setDetail('reminders');
            }}
          />
        )}
        {detail === 'week' && (
          <>
            <Card>
              <Label muted>
                {tProgress(locale, 'progress.digest.range', {
                  start: localDate(weeklyDigest.startDate),
                  end: localDate(weeklyDigest.endDate),
                })}
              </Label>
              <Text style={[styles.valueLine, { color: theme.text }]}>
                {tProgress(locale, 'progress.digest.daysLogged', {
                  count: weeklyDigest.daysLogged,
                })}{' '}
                ·{' '}
                {tProgress(locale, 'progress.digest.daysCompleted', {
                  count: weeklyDigest.daysCompleted,
                })}
              </Text>
              {weeklyDigest.averageCalories !== undefined ? (
                <Text style={[styles.valueLine, { color: theme.text }]}>
                  {tProgress(locale, 'progress.digest.avgCalories', {
                    kcal: formatNum(weeklyDigest.averageCalories, 0),
                  })}{' '}
                  (
                  {tProgress(locale, 'progress.digest.avgMacros', {
                    protein: formatNum(weeklyDigest.averageProteinG ?? 0, 1),
                    carbs: formatNum(weeklyDigest.averageCarbsG ?? 0, 1),
                    fat: formatNum(weeklyDigest.averageFatG ?? 0, 1),
                  })}
                  )
                </Text>
              ) : null}
              <Text style={[styles.valueLine, { color: theme.text }]}>
                {tProgress(locale, 'progress.digest.workouts', {
                  count: weeklyDigest.workoutsCompleted,
                  volume: formatNum(weeklyDigest.totalVolumeKg, 0),
                })}
              </Text>
              <Text style={[styles.subLine, { color: theme.muted }]}>
                {tProgress(locale, 'progress.digest.waterTotal', {
                  ml: formatNum(weeklyDigest.totalWaterMl, 0),
                })}
                {weeklyDigest.averageWaterMl !== undefined
                  ? ` · ${tProgress(locale, 'progress.digest.waterAvg', {
                      ml: formatNum(weeklyDigest.averageWaterMl, 0),
                    })}`
                  : ''}
              </Text>
              {weeklyDigest.weightStartKg !== undefined &&
              weeklyDigest.weightEndKg !== undefined &&
              weeklyDigest.weightChangeKg !== undefined ? (
                <Text style={[styles.subLine, { color: theme.muted }]}>
                  {tProgress(locale, 'progress.digest.weightChange', {
                    start: `${formatNum(weightForDisplay(weeklyDigest.weightStartKg, weightUnit))} ${weightUnit}`,
                    end: `${formatNum(weightForDisplay(weeklyDigest.weightEndKg, weightUnit))} ${weightUnit}`,
                    delta: formatSigned(
                      weightForDisplay(weeklyDigest.weightChangeKg, weightUnit),
                      weightUnit,
                    ),
                  })}
                </Text>
              ) : null}
              {weeklyDigest.highlights.map((highlight) => (
                <Text
                  key={highlight.kind}
                  style={[styles.subLine, { color: theme.text }]}
                >
                  •{' '}
                  {tProgress(
                    locale,
                    `progress.digest.highlight.${highlight.kind}` as ProgressKey,
                    { value: formatNum(highlight.value, 1) },
                  )}
                </Text>
              ))}
            </Card>

            {/* Neutral Food Group Insights (§109) */}
            {foodGroupInsights.length > 0 && (
              <Card>
                <Label large>
                  {tProgress(locale, 'progress.foodGroups.title')}
                </Label>
                <Label muted>
                  {tProgress(locale, 'progress.foodGroups.subtitle')}
                </Label>
                {foodGroupInsights.map((insight) => {
                  const catKey =
                    `progress.foodGroups.category.${insight.category}` as ProgressKey;
                  const categoryLabel =
                    catKey in
                    ({
                      'progress.foodGroups.category.PROTEIN_RICH': true,
                      'progress.foodGroups.category.FIBER_RICH': true,
                      'progress.foodGroups.category.CUSTOM_FOOD': true,
                      'progress.foodGroups.category.WHOLE_STANDARD': true,
                      'progress.foodGroups.category.QUICK_ENTRY': true,
                      'progress.foodGroups.category.PACKAGED_MIXED': true,
                    } as Record<string, boolean>)
                      ? tProgress(locale, catKey)
                      : insight.category;
                  return (
                    <View
                      key={insight.category}
                      style={[styles.insightRow, { borderColor: theme.border }]}
                    >
                      <Text style={[styles.badgeTitle, { color: theme.text }]}>
                        {categoryLabel}
                      </Text>
                      <Text style={[styles.subLine, { color: theme.muted }]}>
                        {tProgress(locale, 'progress.foodGroups.summary', {
                          count: insight.entryCount,
                          kcal: formatNum(insight.totalCalories, 0),
                          share: formatNum(insight.calorieSharePercent, 1),
                          protein: formatNum(insight.totalProteinG, 1),
                        })}
                      </Text>
                    </View>
                  );
                })}
              </Card>
            )}
          </>
        )}
        {detail === 'reminders' && (
          <>
            <Text style={[styles.subLine, { color: theme.muted }]}>
              {tProgress(
                locale,
                `progress.reminders.status.${reminderStatus}` as ProgressKey,
              )}
            </Text>
            <Row>
              <Button
                title={
                  enabled
                    ? tProgress(locale, 'progress.reminders.disable')
                    : tProgress(locale, 'progress.reminders.enable')
                }
                onPress={() => patchForm({ enabled: !enabled })}
                secondary={enabled}
              />
            </Row>
            {enabled && (
              <>
                <Field
                  label={tProgress(locale, 'progress.reminders.breakfast')}
                  value={breakfastTime}
                  onChangeText={setBreakfastTime}
                  placeholder="08:00"
                />
                <Row>
                  {(['07:30', '08:00', '09:00'] as const).map((preset) => {
                    const selected = breakfastTime === preset;
                    return (
                      <Pressable
                        key={`breakfast-${preset}`}
                        testID={`reminder-breakfast-${preset}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${tProgress(locale, 'progress.reminders.breakfast')} · ${preset}`}
                        accessibilityState={{ selected }}
                        onPress={() => setBreakfastTime(preset)}
                        style={[
                          styles.timeChip,
                          {
                            backgroundColor: selected
                              ? theme.accent
                              : theme.raised,
                            borderColor: selected ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.timeChipText,
                            { color: selected ? theme.accentText : theme.text },
                          ]}
                        >
                          {preset}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Row>
                <Field
                  label={tProgress(locale, 'progress.reminders.lunch')}
                  value={lunchTime}
                  onChangeText={setLunchTime}
                  placeholder="12:30"
                />
                <Row>
                  {(['12:00', '12:30', '13:00'] as const).map((preset) => {
                    const selected = lunchTime === preset;
                    return (
                      <Pressable
                        key={`lunch-${preset}`}
                        testID={`reminder-lunch-${preset}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${tProgress(locale, 'progress.reminders.lunch')} · ${preset}`}
                        accessibilityState={{ selected }}
                        onPress={() => setLunchTime(preset)}
                        style={[
                          styles.timeChip,
                          {
                            backgroundColor: selected
                              ? theme.accent
                              : theme.raised,
                            borderColor: selected ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.timeChipText,
                            { color: selected ? theme.accentText : theme.text },
                          ]}
                        >
                          {preset}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Row>
                <Field
                  label={tProgress(locale, 'progress.reminders.dinner')}
                  value={dinnerTime}
                  onChangeText={setDinnerTime}
                  placeholder="19:30"
                />
                <Row>
                  {(['19:00', '19:30', '20:00'] as const).map((preset) => {
                    const selected = dinnerTime === preset;
                    return (
                      <Pressable
                        key={`dinner-${preset}`}
                        testID={`reminder-dinner-${preset}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${tProgress(locale, 'progress.reminders.dinner')} · ${preset}`}
                        accessibilityState={{ selected }}
                        onPress={() => setDinnerTime(preset)}
                        style={[
                          styles.timeChip,
                          {
                            backgroundColor: selected
                              ? theme.accent
                              : theme.raised,
                            borderColor: selected ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.timeChipText,
                            { color: selected ? theme.accentText : theme.text },
                          ]}
                        >
                          {preset}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Row>
                <Field
                  label={tProgress(locale, 'progress.reminders.weighIn')}
                  value={weighInTime}
                  onChangeText={setWeighInTime}
                  placeholder="07:30"
                />
                <Row>
                  {(['07:00', '07:30', '08:00'] as const).map((preset) => {
                    const selected = weighInTime === preset;
                    return (
                      <Pressable
                        key={`weighin-${preset}`}
                        testID={`reminder-weighin-${preset}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${tProgress(locale, 'progress.reminders.weighIn')} · ${preset}`}
                        accessibilityState={{ selected }}
                        onPress={() => setWeighInTime(preset)}
                        style={[
                          styles.timeChip,
                          {
                            backgroundColor: selected
                              ? theme.accent
                              : theme.raised,
                            borderColor: selected ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.timeChipText,
                            { color: selected ? theme.accentText : theme.text },
                          ]}
                        >
                          {preset}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Row>
                <Field
                  label={tProgress(locale, 'progress.reminders.quietStart')}
                  value={quietStart}
                  onChangeText={setQuietStart}
                  placeholder="22:00"
                />
                <Field
                  label={tProgress(locale, 'progress.reminders.quietEnd')}
                  value={quietEnd}
                  onChangeText={setQuietEnd}
                  placeholder="07:00"
                />
                <Row>
                  {(
                    [
                      { id: '22-07', start: '22:00', end: '07:00' },
                      { id: '23-07', start: '23:00', end: '07:30' },
                      { id: '21-06', start: '21:30', end: '06:30' },
                    ] as const
                  ).map((preset) => {
                    const selected =
                      quietStart === preset.start && quietEnd === preset.end;
                    const rangeLabel = `${preset.start}–${preset.end}`;
                    return (
                      <Pressable
                        key={preset.id}
                        testID={`reminder-quiet-${preset.id}`}
                        accessibilityRole="button"
                        accessibilityLabel={`${tProgress(locale, 'progress.reminders.quietStart')} · ${rangeLabel}`}
                        accessibilityState={{ selected }}
                        onPress={() =>
                          patchForm({
                            quietStart: preset.start,
                            quietEnd: preset.end,
                          })
                        }
                        style={[
                          styles.timeChip,
                          {
                            backgroundColor: selected
                              ? theme.accent
                              : theme.raised,
                            borderColor: selected ? theme.accent : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.timeChipText,
                            { color: selected ? theme.accentText : theme.text },
                          ]}
                        >
                          {rangeLabel}
                        </Text>
                      </Pressable>
                    );
                  })}
                </Row>
              </>
            )}
            {reminderError ? (
              <Text style={[styles.errorText, { color: theme.danger }]}>
                {reminderError}
              </Text>
            ) : null}
            <Button
              title={tProgress(locale, 'progress.reminders.save')}
              onPress={handleSaveReminders}
            />
          </>
        )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { width: '100%', gap: 16 },
  periods: { flexDirection: 'row', borderRadius: 27, padding: 4, gap: 3 },
  period: {
    flex: 1,
    borderRadius: 24,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  periodText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.35,
    textAlign: 'center',
  },
  valueLine: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  subLine: {
    fontSize: typography.caption,
  },
  badgeTitle: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  insightRow: {
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    gap: spacing.xs,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  savedNotice: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  savedNoticeText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  timeChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  timeChipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  trainingCard: {
    borderRadius: 26,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 10,
  },
  trainingCardTitle: {
    fontSize: 19,
    letterSpacing: -0.55,
    fontWeight: '700',
    paddingHorizontal: 3,
  },
  trainingTiles: {
    flexDirection: 'row',
    gap: 10,
  },
  trainingTile: {
    flex: 1,
    minHeight: 74,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  trainingTileText: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.25,
    textAlign: 'center',
  },
  statsModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  statsModalTitleWrap: {
    flex: 1,
    minWidth: 0,
  },
  statsModalTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  tdeeCard: {
    borderRadius: 26,
    paddingHorizontal: 17,
    paddingVertical: 16,
    gap: 12,
  },
  tdeeHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  tdeeTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
  },
  tdeeTitle: {
    fontSize: 19,
    letterSpacing: -0.55,
    fontWeight: '700',
    flexShrink: 1,
  },
  tdeeGoalBadge: {
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tdeeGoalText: {
    fontSize: 12,
    fontWeight: '700',
  },
  tdeeTilesRow: {
    flexDirection: 'row',
    gap: 10,
  },
  tdeeTile: {
    flex: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 3,
  },
  tdeeTileLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  tdeeTilePrimary: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  tdeeTileSub: {
    fontSize: 12,
    fontWeight: '500',
  },
  tdeeStatsRow: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 8,
  },
  tdeeStatCell: {
    flex: 1,
    gap: 3,
  },
  tdeeStatValue: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  tdeeSuggestionBox: {
    borderRadius: 16,
    padding: 12,
    gap: 6,
  },
  tdeeSuggestionLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  tdeeSuggestionMain: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  tdeeAppliedText: {
    fontSize: 12,
    fontWeight: '700',
  },
  tdeeDisclaimerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tdeeDisclaimerText: {
    fontSize: 12,
    fontWeight: '500',
    flexShrink: 1,
  },
});
