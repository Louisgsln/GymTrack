import { WeightChart } from './WeightChart';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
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

export type OverviewPeriodOption = '7D' | '30D' | '90D';
const OVERVIEW_PERIODS: readonly OverviewPeriodOption[] = ['7D', '30D', '90D'];

export interface ProgressOverviewProps {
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
}

function formatNum(value: number, decimals = 1): string {
  const factor = 10 ** decimals;
  return String(Math.round(value * factor) / factor);
}

function formatSigned(value: number, unit: string): string {
  const text = formatNum(value, 1);
  return value > 0 ? `+${text} ${unit}` : `${text} ${unit}`;
}

export function ProgressOverview({
  locale,
  weightUnit = 'kg',
  period: controlledPeriod,
  onPeriodChange,
  overview,
  weeklyDigest,
  foodGroupInsights,
  reminderPrefs,
  reminderStatus = reminderPrefs.enabled ? 'unavailable' : 'off',
  onSaveReminders,
}: ProgressOverviewProps) {
  const theme = useTheme();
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
    } catch {
      setReminderError(tProgress(locale, 'progress.reminders.invalidTime'));
    }
  };

  const streakItems = [
    {
      key: 'logging',
      label: tProgress(locale, 'progress.streaks.logging'),
      metric: overview.streaks.logging,
    },
    {
      key: 'training',
      label: tProgress(locale, 'progress.streaks.training'),
      metric: overview.streaks.training,
    },
    {
      key: 'water',
      label: tProgress(locale, 'progress.streaks.water'),
      metric: overview.streaks.water,
    },
    {
      key: 'completion',
      label: tProgress(locale, 'progress.streaks.completion'),
      metric: overview.streaks.completion,
    },
  ];

  return (
    <View style={styles.container}>
      <Label large>{tProgress(locale, 'progress.overview.title')}</Label>

      {/* Period switcher (§107) */}
      <Row>
        {OVERVIEW_PERIODS.map((option) => (
          <Button
            key={option}
            title={tProgress(
              locale,
              `progress.common.period.${option}` as ProgressKey,
            )}
            onPress={() => handlePeriodSelect(option)}
            secondary={activePeriod !== option}
            selected={activePeriod === option}
          />
        ))}
      </Row>

      {/* Weight Trend Card (§103 + §107) */}
      <Card>
        <Label large>
          {tProgress(locale, 'progress.overview.weightCardTitle')}
        </Label>
        <WeightChart
          points={overview.weightTrend.points}
          unit={weightUnit}
          locale={locale}
        />
        {overview.weightTrend.latestKg !== null ? (
          <View style={styles.stack}>
            <Text style={[styles.valueLine, { color: theme.text }]}>
              {tProgress(locale, 'progress.body.latestWeight')}:{' '}
              {formatNum(
                weightForDisplay(overview.weightTrend.latestKg, weightUnit),
              )}{' '}
              {weightUnit}
            </Text>
            {overview.weightTrend.latestMovingAverage7dKg !== null ? (
              <Text style={[styles.valueLine, { color: theme.text }]}>
                {tProgress(locale, 'progress.body.movingAvg7d')}:{' '}
                {formatNum(
                  weightForDisplay(
                    overview.weightTrend.latestMovingAverage7dKg,
                    weightUnit,
                  ),
                )}{' '}
                {weightUnit}
              </Text>
            ) : null}
            {overview.weightTrend.deltaKg !== null ? (
              <Text style={[styles.subLine, { color: theme.muted }]}>
                {tProgress(locale, 'progress.body.periodDelta')}:{' '}
                {formatSigned(
                  weightForDisplay(overview.weightTrend.deltaKg, weightUnit),
                  weightUnit,
                )}
              </Text>
            ) : null}
          </View>
        ) : (
          <Label muted>{tProgress(locale, 'progress.body.weightEmpty')}</Label>
        )}

        <View style={[styles.divider, { borderColor: theme.border }]} />
        <Label>
          {tProgress(locale, 'progress.overview.trainingCardTitle')}
        </Label>
        <Text style={[styles.valueLine, { color: theme.text }]}>
          {tProgress(locale, 'progress.overview.workoutsCount', {
            count: overview.periodWorkoutsCompleted,
          })}{' '}
          ·{' '}
          {tProgress(locale, 'progress.overview.volumeTotal', {
            volume: formatNum(overview.periodTrainingVolumeKg, 0),
          })}
        </Text>
        {overview.averageCaloriesPeriod !== undefined ? (
          <Text style={[styles.subLine, { color: theme.muted }]}>
            {tProgress(locale, 'progress.overview.nutritionAvg', {
              kcal: formatNum(overview.averageCaloriesPeriod, 0),
            })}
            {overview.calorieAdherencePercent !== undefined
              ? ` (${tProgress(locale, 'progress.overview.adherence', {
                  percent: formatNum(overview.calorieAdherencePercent, 0),
                })})`
              : ''}
          </Text>
        ) : null}
        {overview.averageProteinGPeriod !== undefined ? (
          <Text style={[styles.subLine, { color: theme.muted }]}>
            {tProgress(locale, 'progress.overview.proteinAvg', {
              protein: formatNum(overview.averageProteinGPeriod, 1),
            })}
            {overview.proteinAdherencePercent !== undefined
              ? ` (${tProgress(locale, 'progress.overview.adherence', {
                  percent: formatNum(overview.proteinAdherencePercent, 0),
                })})`
              : ''}
          </Text>
        ) : null}
        {overview.averageWaterMlPeriod !== undefined ? (
          <Text style={[styles.subLine, { color: theme.muted }]}>
            {tProgress(locale, 'progress.overview.waterAvg', {
              ml: formatNum(overview.averageWaterMlPeriod, 0),
            })}
          </Text>
        ) : null}
      </Card>

      {/* Streaks Card (§111) */}
      <Card>
        <Label large>{tProgress(locale, 'progress.streaks.title')}</Label>
        <View style={styles.badgeGrid}>
          {streakItems.map((item) => (
            <View
              key={item.key}
              style={[
                styles.streakBadge,
                { backgroundColor: theme.raised, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.badgeTitle, { color: theme.text }]}>
                {item.label}
              </Text>
              <Text style={[styles.badgeCurrent, { color: theme.accent }]}>
                {tProgress(locale, 'progress.streaks.current', {
                  count: item.metric.currentDays,
                })}
              </Text>
              <Text style={[styles.badgeLongest, { color: theme.muted }]}>
                {tProgress(locale, 'progress.streaks.longest', {
                  count: item.metric.longestDays,
                })}
              </Text>
            </View>
          ))}
        </View>
      </Card>

      {/* Weekly Digest Card (§108) */}
      <Card>
        <Label large>{tProgress(locale, 'progress.digest.title')}</Label>
        <Label muted>
          {tProgress(locale, 'progress.digest.range', {
            start: weeklyDigest.startDate,
            end: weeklyDigest.endDate,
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
      <Card>
        <Label large>{tProgress(locale, 'progress.foodGroups.title')}</Label>
        <Label muted>{tProgress(locale, 'progress.foodGroups.subtitle')}</Label>
        {foodGroupInsights.length === 0 ? (
          <Label muted>{tProgress(locale, 'progress.foodGroups.empty')}</Label>
        ) : (
          foodGroupInsights.map((insight) => {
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
          })
        )}
      </Card>

      {/* Logging Reminders Settings Panel (§112) */}
      <Card>
        <Label large>{tProgress(locale, 'progress.reminders.title')}</Label>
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
        <Field
          label={tProgress(locale, 'progress.reminders.breakfast')}
          value={breakfastTime}
          onChangeText={setBreakfastTime}
          placeholder="08:00"
        />
        <Field
          label={tProgress(locale, 'progress.reminders.lunch')}
          value={lunchTime}
          onChangeText={setLunchTime}
          placeholder="12:30"
        />
        <Field
          label={tProgress(locale, 'progress.reminders.dinner')}
          value={dinnerTime}
          onChangeText={setDinnerTime}
          placeholder="19:30"
        />
        <Field
          label={tProgress(locale, 'progress.reminders.weighIn')}
          value={weighInTime}
          onChangeText={setWeighInTime}
          placeholder="07:30"
        />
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
        {reminderError ? (
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {reminderError}
          </Text>
        ) : null}
        <Button
          title={tProgress(locale, 'progress.reminders.save')}
          onPress={handleSaveReminders}
        />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing.lg,
  },
  stack: {
    gap: spacing.xs,
  },
  valueLine: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  subLine: {
    fontSize: typography.caption,
  },
  divider: {
    borderTopWidth: 1,
    marginVertical: spacing.xs,
  },
  badgeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  streakBadge: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    minWidth: 130,
    flexGrow: 1,
    gap: spacing.xs,
  },
  badgeTitle: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  badgeCurrent: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  badgeLongest: {
    fontSize: typography.caption,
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
});
