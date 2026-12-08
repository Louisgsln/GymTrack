import { WeightChart } from './WeightChart';
import React, { useState } from 'react';
import { Group, MenuRow, SectionTitle, Sheet } from '../../components/mobile';
import { Icon } from '../../components/Icon';
import { Pressable, StyleSheet, View } from 'react-native';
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
  onOpenBody?: () => void;
  onOpenWater?: () => void;
  onOpenActivity?: () => void;
  onOpenFasting?: () => void;
  onOpenPhotos?: () => void;
  onOpenMedication?: () => void;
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
  onOpenBody,
  onOpenWater,
  onOpenActivity,
  onOpenFasting,
  onOpenPhotos,
  onOpenMedication,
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
  const theme = useTheme(),
    fr = locale === 'fr';
  const [detail, setDetail] = useState<'week' | 'reminders' | null>(null);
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
  ].filter(
    (item) => item.metric.longestDays > 0 || item.metric.currentDays > 0,
  );

  return (
    <View style={styles.container}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          alignSelf: 'flex-start',
          padding: 3,
          borderRadius: 14,
          backgroundColor: theme.raised,
        }}
      >
        {OVERVIEW_PERIODS.map((option) => (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityLabel={tProgress(
              locale,
              `progress.common.period.${option}` as ProgressKey,
            )}
            accessibilityState={{ selected: activePeriod === option }}
            onPress={() => handlePeriodSelect(option)}
            style={{
              minWidth: 58,
              minHeight: 44,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 11,
              backgroundColor:
                option === activePeriod ? theme.surface : 'transparent',
            }}
          >
            <Text
              style={{
                fontWeight: '600',
                color: option === activePeriod ? theme.accent : theme.muted,
              }}
            >
              {tProgress(
                locale,
                `progress.common.period.${option}` as ProgressKey,
              )}
            </Text>
          </Pressable>
        ))}
      </View>
      <View
        style={{
          backgroundColor: theme.soft,
          borderRadius: 22,
          padding: 20,
          gap: 12,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
          <Icon name="scale" color={theme.accent} size={23} />
          <Text
            accessibilityRole="header"
            style={{ color: theme.accent, fontSize: 17, fontWeight: '600' }}
          >
            {tProgress(locale, 'progress.overview.weightCardTitle')}
          </Text>
        </View>
        {overview.weightTrend.points.length > 1 && (
          <WeightChart
            points={overview.weightTrend.points}
            unit={weightUnit}
            locale={locale}
          />
        )}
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
          <Text
            style={{
              color: theme.text,
              fontWeight: '600',
              fontSize: 24,
              lineHeight: 30,
              letterSpacing: -0.6,
            }}
          >
            {overview.latestWeightKg !== undefined
              ? fr
                ? 'Aucune pesée sur la période'
                : 'No weigh-ins this period'
              : fr
                ? 'Votre première pesée'
                : 'Your first weigh-in'}
          </Text>
        )}
        {onOpenBody && (
          <Button
            title={fr ? 'Ajouter une pesée' : 'Log weight'}
            onPress={onOpenBody}
          />
        )}
      </View>
      {(overview.periodWorkoutsCompleted > 0 ||
        overview.averageCaloriesPeriod !== undefined ||
        overview.averageProteinGPeriod !== undefined ||
        overview.averageWaterMlPeriod !== undefined) && (
        <Card>
          <SectionTitle>
            {fr ? 'Sur la période' : 'Period summary'}
          </SectionTitle>
          {overview.periodWorkoutsCompleted > 0 && (
            <Text style={[styles.valueLine, { color: theme.text }]}>
              {tProgress(locale, 'progress.overview.workoutsCount', {
                count: overview.periodWorkoutsCompleted,
              })}{' '}
              ·{' '}
              {tProgress(locale, 'progress.overview.volumeTotal', {
                volume: formatNum(overview.periodTrainingVolumeKg, 0),
              })}
            </Text>
          )}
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
      )}

      {/* Streaks Card (§111) */}
      {streakItems.length > 0 && (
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
      )}

      {/* Weekly Digest Card (§108) */}
      <SectionTitle>{fr ? 'Suivi' : 'Tracking'}</SectionTitle>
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
      <Group>
        {onOpenBody && (
          <MenuRow
            icon="scale"
            label={fr ? 'Poids et mesures' : 'Body measurements'}
            onPress={onOpenBody}
          />
        )}
        {onOpenWater && (
          <MenuRow
            icon="droplets"
            label={fr ? 'Hydratation' : 'Hydration'}
            onPress={onOpenWater}
          />
        )}
        {onOpenActivity && (
          <MenuRow
            icon="footprints"
            label={tProgress(locale, 'progress.overview.menu.activity')}
            onPress={onOpenActivity}
          />
        )}
        {onOpenFasting && (
          <MenuRow
            icon="timer"
            label={tProgress(locale, 'progress.overview.menu.fasting')}
            onPress={onOpenFasting}
          />
        )}
        {onOpenPhotos && (
          <MenuRow
            icon="eye"
            label={tProgress(locale, 'progress.overview.menu.photos')}
            onPress={onOpenPhotos}
          />
        )}
        {onOpenMedication && (
          <MenuRow
            icon="lock"
            label={tProgress(locale, 'progress.overview.menu.medication')}
            onPress={onOpenMedication}
          />
        )}
        <MenuRow
          icon="calendar-days"
          label={tProgress(locale, 'progress.digest.title')}
          onPress={() => setDetail('week')}
        />
        <MenuRow
          icon="bell"
          label={tProgress(locale, 'progress.reminders.title')}
          onPress={() => {
            setReminderSavedNotice(null);
            setReminderError(null);
            setDetail('reminders');
          }}
        />
      </Group>
      <Sheet
        title={tProgress(locale, 'progress.digest.title')}
        visible={detail === 'week'}
        onClose={() => setDetail(null)}
      >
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
      </Sheet>

      {/* Logging Reminders Settings Panel (§112) */}
      <Sheet
        title={tProgress(locale, 'progress.reminders.title')}
        visible={detail === 'reminders'}
        onClose={() => setDetail(null)}
      >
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
                        backgroundColor: selected ? theme.accent : theme.raised,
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
                        backgroundColor: selected ? theme.accent : theme.raised,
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
                        backgroundColor: selected ? theme.accent : theme.raised,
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
                        backgroundColor: selected ? theme.accent : theme.raised,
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
                        backgroundColor: selected ? theme.accent : theme.raised,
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
      </Sheet>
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
});
