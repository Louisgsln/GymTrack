import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tProgress } from '../../i18n/progress';
import { useTheme } from '../../theme/useTheme';
import { weightForDisplay } from './body';
import type { ProgressOverviewReport } from './overview';

interface Props {
  overview: ProgressOverviewReport;
  locale: 'fr' | 'en';
  unit: 'kg' | 'lb';
}

const streakKeys = ['logging', 'training', 'water', 'completion'] as const;

export function ProgressHighlights({ overview: o, locale, unit }: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const date = (day: string) =>
    new Date(day + 'T12:00:00').toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
    });
  const number = (value: number, decimals = 0) =>
    value.toLocaleString(locale, { maximumFractionDigits: decimals });
  const daily = fr ? '/j' : '/day';
  const workouts = o.periodWorkoutsCompleted;
  const steps = o.averageStepsPeriod;
  const metrics = [
    {
      label: 'Calories',
      icon: 'flame',
      value: o.averageCaloriesPeriod,
      unit: 'kcal',
      percent: o.calorieAdherencePercent,
      color: c.accent,
    },
    {
      label: fr ? 'Protéines' : 'Protein',
      icon: 'layers',
      value: o.averageProteinGPeriod,
      unit: 'g',
      percent: o.proteinAdherencePercent,
      color: c.fat,
    },
    {
      label: fr ? 'Hydratation' : 'Hydration',
      icon: 'droplets',
      value: o.averageWaterMlPeriod,
      unit: 'ml',
      percent:
        o.averageWaterMlPeriod !== undefined && o.waterGoalMl > 0
          ? (100 * o.averageWaterMlPeriod) / o.waterGoalMl
          : undefined,
      color: c.carbs,
    },
  ] as const;
  const streaks = streakKeys.filter(
    (key) => o.streaks[key].longestDays > 0 || o.streaks[key].currentDays > 0,
  );
  const [expanded, setExpanded] = useState(false);
  const hasSummary =
    steps !== undefined ||
    workouts > 0 ||
    metrics.some((m) => m.value !== undefined);
  const title = fr ? 'Régularité' : 'Streaks';
  if (!hasSummary && !streaks.length) return null;
  return (
    <View style={[s.card, { backgroundColor: c.surface }]}>
      {hasSummary && (
        <View style={[s.summary, { paddingBottom: streaks.length ? 16 : 20 }]}>
          <View
            style={[
              s.row,
              { flexWrap: 'wrap', justifyContent: 'space-between' },
            ]}
          >
            <Text
              accessibilityRole="header"
              style={[s.title, { color: c.text }]}
            >
              {fr ? 'Bilan' : 'Summary'}
            </Text>
            <Text style={[s.caption, { color: c.muted }]}>
              {date(o.periodStartDate)} – {date(o.asOfDate)}
            </Text>
          </View>
          {workouts > 0 && (
            <View style={s.row}>
              <Icon name="dumbbell" size={18} color={c.accent} />
              <Text style={[s.label, { color: c.text }]}>
                {workouts} {fr ? 'séance' : 'workout'}
                {workouts > 1 ? 's' : ''}
              </Text>
              <Text style={[s.value, { color: c.text }]}>
                {number(weightForDisplay(o.periodTrainingVolumeKg, unit))}{' '}
                <Text style={[s.caption, { color: c.muted }]}>{unit}</Text>
              </Text>
            </View>
          )}
          {metrics.map(
            ({ label, icon, value, unit: metricUnit, percent, color }) =>
              value !== undefined && (
                <View key={icon} style={{ gap: 8 }}>
                  <View style={s.row}>
                    <Icon name={icon} size={18} color={color} />
                    <Text style={[s.label, { color: c.text }]}>{label}</Text>
                    <Text style={[s.value, { color: c.text }]}>
                      {number(value, metricUnit === 'g' ? 1 : 0)}{' '}
                      <Text style={[s.caption, { color: c.muted }]}>
                        {metricUnit}
                        {daily}
                      </Text>
                    </Text>
                    {percent !== undefined && (
                      <Text
                        accessibilityLabel={tProgress(
                          locale,
                          'progress.overview.adherence',
                          { percent: number(percent) },
                        )}
                        style={[s.percent, { color }]}
                      >
                        {number(percent)}
                        {fr ? ' %' : '%'}
                      </Text>
                    )}
                  </View>
                  {percent !== undefined && (
                    <View style={[s.track, { backgroundColor: c.border }]}>
                      <View
                        style={[
                          s.fill,
                          {
                            backgroundColor: color,
                            width: `${Math.max(0, Math.min(100, percent))}%`,
                          },
                        ]}
                      />
                    </View>
                  )}
                </View>
              ),
          )}
          <View style={s.row} accessible>
            <Icon name="footprints" size={18} color={c.success} />
            <Text style={[s.label, { color: c.text }]}>
              {fr ? 'Pas' : 'Steps'}
            </Text>
            <Text
              testID="progress-steps-value"
              style={[
                s.value,
                { color: steps === undefined ? c.muted : c.text },
              ]}
            >
              {steps === undefined ? (
                '—'
              ) : (
                <>
                  {number(steps)}{' '}
                  <Text style={[s.caption, { color: c.muted }]}>
                    {fr ? 'pas/j' : 'steps/day'}
                  </Text>
                </>
              )}
            </Text>
          </View>
        </View>
      )}
      {streaks.length > 0 && (
        <>
          <Pressable
            testID="progress-streaks-toggle"
            accessibilityRole="button"
            accessibilityLabel={title}
            accessibilityState={{ expanded }}
            onPress={() => setExpanded((open) => !open)}
            style={({ pressed }) => [
              s.row,
              s.toggle,
              { opacity: pressed ? 0.65 : 1 },
              hasSummary && { borderTopWidth: 1, borderTopColor: c.border },
            ]}
          >
            <Icon name="calendar-days" size={18} color={c.accent} />
            <Text style={[s.label, { color: c.text }]}>{title}</Text>
            <View
              style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}
            >
              <Icon name="chevron-down" size={18} color={c.muted} />
            </View>
          </Pressable>
          {expanded && (
            <View style={s.streaks}>
              {streaks.map((key) => {
                const { currentDays, longestDays } = o.streaks[key];
                const label = tProgress(locale, `progress.streaks.${key}`);
                const duration = fr ? ' j' : 'd';
                const record = currentDays === longestDays;
                return (
                  <View
                    key={key}
                    style={[s.row, s.streak]}
                    accessible
                    accessibilityLabel={[
                      label,
                      tProgress(locale, 'progress.streaks.current', {
                        count: currentDays,
                      }),
                      tProgress(locale, 'progress.streaks.longest', {
                        count: longestDays,
                      }),
                    ].join(', ')}
                  >
                    <View style={s.streakName}>
                      <Text style={[s.label, { color: c.text, flex: 0 }]}>
                        {label}
                      </Text>
                      {!record && (
                        <Text style={[s.caption, { color: c.muted }]}>
                          {fr ? 'Record' : 'Best'}{' '}
                          <Text testID={`progress-streak-${key}-best`}>
                            {longestDays}
                            {duration}
                          </Text>
                        </Text>
                      )}
                    </View>
                    {record && (
                      <Icon name="trophy" size={15} color={c.accent} />
                    )}
                    <Text
                      testID={`progress-streak-${key}-current`}
                      style={[s.value, { color: c.accent }]}
                    >
                      {currentDays}
                      {duration}
                    </Text>
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 26, paddingHorizontal: 17 },
  summary: { paddingTop: 17, gap: 17 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 19, letterSpacing: -0.55, fontWeight: '700' },
  caption: { fontSize: 13, fontWeight: '500', letterSpacing: -0.2 },
  label: { fontSize: 15, fontWeight: '500', letterSpacing: -0.25, flex: 1 },
  value: { fontSize: 16, fontWeight: '700', letterSpacing: -0.3 },
  percent: {
    minWidth: 46,
    textAlign: 'right',
    fontWeight: '700',
    fontSize: 13,
  },
  track: { height: 5, borderRadius: 4 },
  fill: { height: '100%', borderRadius: 4 },
  toggle: { minHeight: 54, paddingVertical: 10 },
  streaks: { gap: 10, paddingLeft: 26, paddingBottom: 18 },
  streak: { minHeight: 30 },
  streakName: { flex: 1, gap: 2 },
});
