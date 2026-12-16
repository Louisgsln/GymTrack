import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import {
  tHealthActivity,
  type HealthActivityKey,
} from '../../i18n/healthActivity';
import { useTheme } from '../../theme/useTheme';
import { radius } from '../../theme/radius';
import { panel } from '../../theme/surfaces';
import type { DayActivitySummary } from './activity';
import { healthStyles as h } from './HealthUI';
import type { ActivitySource } from '../../types/nutritionAdvanced';
import { TrainingShoe } from './TrainingShoe';

const ACTIVITY_SOURCE_LABELS: Record<
  'fr' | 'en',
  Record<ActivitySource, string>
> = {
  fr: {
    WORKOUT_LOG: 'Séance enregistrée',
    MANUAL_CARDIO: 'Saisie manuelle',
    APPLE_HEALTH: 'Apple Santé',
    HEALTH_CONNECT: 'Santé Connect',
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

export function formatActivitySource(
  source: ActivitySource,
  locale: 'fr' | 'en',
): string {
  return ACTIVITY_SOURCE_LABELS[locale][source] ?? source;
}

export function ActivitySummary({
  isFocused = true,
  summary,
  locale,
  onAddSteps,
  disabled,
}: {
  isFocused?: boolean;
  summary: DayActivitySummary;
  locale: 'fr' | 'en';
  onAddSteps: () => void;
  disabled: boolean;
}) {
  const c = useTheme();
  const t = (
    key: HealthActivityKey,
    params?: Record<string, string | number>,
  ) => tHealthActivity(locale, key, params);
  const [expanded, setExpanded] = useState(false);
  if (!isFocused && expanded) setExpanded(false);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const mode =
    summary.exerciseCalorieMode === 'PERCENTAGE'
      ? t('healthActivity.activity.mode.PERCENTAGE', {
          percent: summary.appliedExerciseCaloriePercent,
        })
      : t(`healthActivity.activity.mode.${summary.exerciseCalorieMode}`);
  const metrics = [
    {
      label: t('healthActivity.activity.time'),
      value: number.format(summary.activeMinutes),
      unit: 'min',
      icon: 'timer',
      color: c.carbs,
    },
    {
      label: t('healthActivity.activity.energy'),
      value: number.format(summary.deduplicatedExerciseCalories),
      unit: 'kcal',
      icon: 'flame',
      color: c.fat,
    },
  ] as const;
  return (
    <View style={[panel(c), s.hero]}>
      <View style={[h.row, s.overview]}>
        <View style={s.total}>
          <View style={h.row}>
            <Icon name="footprints" color={c.accent} size={19} />
            <Text style={[h.caption, { color: c.accent }]}>
              {t('healthActivity.activity.steps')}
            </Text>
          </View>
          <Text
            style={[h.data, { color: c.text }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {number.format(summary.totalSteps)}
          </Text>
          {summary.garminStepsId || summary.phoneSource ? (
            <View style={[s.add, { backgroundColor: c.soft }]}>
              <Icon name="check" color={c.accent} size={17} />
              <Text style={[s.addText, { color: c.accent }]}>
                {summary.phoneSource
                  ? formatActivitySource(summary.phoneSource, locale)
                  : 'Garmin Connect'}
              </Text>
            </View>
          ) : (
            <Pressable
              accessibilityRole="button"
              hitSlop={{ top: 3, bottom: 3 }}
              accessibilityLabel={t('healthActivity.activity.addSteps')}
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={onAddSteps}
              style={({ pressed }) => [
                s.add,
                {
                  backgroundColor: c.soft,
                  opacity: pressed || disabled ? 0.65 : 1,
                },
              ]}
            >
              <Icon name="plus" color={c.accent} size={17} />
              <Text style={[s.addText, { color: c.accent }]}>
                {t('healthActivity.activity.addSteps')}
              </Text>
            </Pressable>
          )}
        </View>
        <View style={s.shoe}>
          <TrainingShoe />
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('healthActivity.activity.details')}
        accessibilityState={{ expanded }}
        accessibilityValue={{
          text: metrics
            .map((m) => m.label + ' ' + m.value + ' ' + m.unit)
            .join(', '),
        }}
        onPress={() => setExpanded((value) => !value)}
        style={({ pressed }) => [
          s.metrics,
          { borderColor: c.border, opacity: pressed ? 0.7 : 1 },
        ]}
      >
        {metrics.map((metric, i) => (
          <View
            key={metric.icon}
            style={[
              s.metric,
              i === 0
                ? { flex: 0.8 }
                : {
                    borderLeftWidth: StyleSheet.hairlineWidth,
                    borderLeftColor: c.border,
                    paddingLeft: 10,
                  },
            ]}
          >
            <View style={s.metricLabel}>
              <Icon name={metric.icon} size={16} color={metric.color} />
              <Text style={[s.metricTitle, { color: c.muted }]}>
                {metric.label}
              </Text>
            </View>
            <Text
              style={[s.metricValue, { color: c.text }]}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              {metric.value}
              <Text style={[h.unit, { color: c.muted }]}> {metric.unit}</Text>
            </Text>
          </View>
        ))}
        <View
          style={{
            transform: [{ rotate: expanded ? '180deg' : '0deg' }],
            alignSelf: 'center',
          }}
        >
          <Icon name="chevron-down" size={16} color={c.muted} />
        </View>
      </Pressable>
      {expanded && (
        <View style={[s.details, { borderColor: c.border }]}>
          {[
            {
              title: t('healthActivity.activity.summaryRawCalories'),
              value: number.format(summary.totalRawCalories),
            },
            {
              title: t('healthActivity.activity.summaryDeduplicatedCalories'),
              value: number.format(summary.deduplicatedExerciseCalories),
            },
            {
              title: t('healthActivity.activity.summaryAdjustmentBonus'),
              value: '+' + number.format(summary.calorieAdjustmentBonus),
              detail: mode,
            },
          ].map(({ title, value, detail }) => (
            <View key={title} style={h.row}>
              <View style={{ flex: 1 }}>
                <Text style={[s.line, { color: c.muted }]}>{title}</Text>
                {detail && (
                  <Text style={{ fontSize: 12, color: c.muted }}>{detail}</Text>
                )}
              </View>
              <Text style={[h.caption, { color: c.text }]}>{value} kcal</Text>
            </View>
          ))}
          {summary.deduplicatedEntries.length > 0 && (
            <>
              <Text style={[s.line, { color: c.accent }]}>
                {t('healthActivity.activity.deduplicatedNotice', {
                  count: summary.deduplicatedEntries.length,
                })}
              </Text>
              {summary.deduplicatedEntries.map((entry) => (
                <Text
                  key={entry.id + '-' + entry.keptEntryId}
                  style={[s.line, { color: c.muted }]}
                >
                  {entry.label ?? formatActivitySource(entry.source, locale)} ·{' '}
                  {number.format(entry.calories)} kcal ·{' '}
                  {t(`healthActivity.activity.dedupReason.${entry.reason}`)}
                </Text>
              ))}
            </>
          )}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  hero: { paddingHorizontal: 16 },
  overview: { paddingVertical: 16 },
  total: { gap: 4, flex: 1, minWidth: 142 },
  shoe: { width: '46%', height: 116, maxWidth: 176, flexShrink: 1 },
  add: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 10,
    minHeight: 40,
    alignItems: 'center',
    alignSelf: 'flex-start',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  addText: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  metrics: {
    flexDirection: 'row',
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  metric: { flex: 1, gap: 4, justifyContent: 'space-between' },
  metricLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metricTitle: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
  metricValue: { fontSize: 23, fontWeight: '800', letterSpacing: -0.6 },
  details: {
    gap: 6,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  line: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
});
