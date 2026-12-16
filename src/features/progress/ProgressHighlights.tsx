import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tProgress } from '../../i18n/progress';
import { radius } from '../../theme/radius';
import { panel } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import { weightForDisplay } from './body';
import type { ProgressOverviewReport } from './overview';

interface Props {
  overview: ProgressOverviewReport;
  locale: 'fr' | 'en';
  unit: 'kg' | 'lb';
  showStrength?: boolean;
}

const streaks = [
  { key: 'logging', icon: 'book-open' },
  { key: 'training', icon: 'dumbbell' },
  { key: 'water', icon: 'droplets' },
  { key: 'completion', icon: 'calendar-days' },
] as const;

export function ProgressHighlights({
  overview: o,
  locale,
  unit,
  showStrength = true,
}: Props) {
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
  const workouts = showStrength ? o.periodWorkoutsCompleted : 0;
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
  const visibleStreaks = streaks.filter(
    ({ key }) =>
      (key !== 'training' || showStrength) &&
      (o.streaks[key].longestDays > 0 || o.streaks[key].currentDays > 0),
  );
  const hasSummary =
    steps !== undefined ||
    workouts > 0 ||
    metrics.some((m) => m.value !== undefined);
  if (!hasSummary && !visibleStreaks.length) return null;
  return (
    <View style={[s.card, panel(c)]}>
      {hasSummary && (
        <View
          style={[
            s.summary,
            { paddingBottom: visibleStreaks.length ? 16 : 20 },
          ]}
        >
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
              <Icon name="dumbbell" size={20} color={c.accent} />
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
                    <Icon name={icon} size={20} color={color} />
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
            <Icon name="footprints" size={20} color={c.success} />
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
      {visibleStreaks.length > 0 && (
        <View
          style={[
            s.streaks,
            hasSummary && { borderTopWidth: 1, borderTopColor: c.border },
          ]}
        >
          {visibleStreaks.map(({ key, icon }) => {
            const { currentDays, longestDays } = o.streaks[key];
            const label = tProgress(locale, `progress.streaks.${key}`);
            const current =
              currentDays === 0
                ? tProgress(locale, 'progress.streaks.inactive')
                : tProgress(
                    locale,
                    key === 'training'
                      ? 'progress.streaks.activeDays'
                      : 'progress.streaks.current',
                    { count: currentDays },
                  );
            const record = tProgress(locale, 'progress.streaks.record');
            const best = tProgress(locale, 'progress.streaks.best', {
              count: longestDays,
            });
            const atBest = currentDays === longestDays;
            return (
              <View
                key={key}
                style={s.row}
                accessible
                accessibilityLabel={`${label}, ${current}, ${atBest ? record : `${record} ${best}`}`}
              >
                <Icon name={icon} size={20} color={c.accent} />
                <View style={s.streakName}>
                  <Text style={[s.streakTitle, { color: c.text }]}>
                    {label}
                  </Text>
                  <Text
                    testID={`progress-streak-${key}-current`}
                    style={[
                      s.streakValue,
                      { color: currentDays ? c.accent : c.muted },
                    ]}
                  >
                    {current}
                  </Text>
                </View>
                {atBest ? (
                  <View style={[s.recordBadge, { backgroundColor: c.soft }]}>
                    <Icon name="trophy" size={14} color={c.accent} />
                    <Text style={[s.recordText, { color: c.accent }]}>
                      {record}
                    </Text>
                  </View>
                ) : (
                  <View style={s.best}>
                    <Text style={[s.caption, { color: c.muted }]}>
                      {record}
                    </Text>
                    <Text
                      testID={`progress-streak-${key}-best`}
                      style={[s.streakValue, { color: c.text }]}
                    >
                      {best}
                    </Text>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { paddingHorizontal: 16 },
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
  streaks: { gap: 16, paddingVertical: 16 },
  streakName: { flex: 1, gap: 2 },
  streakTitle: { fontSize: 15, fontWeight: '600', letterSpacing: -0.3 },
  streakValue: { fontSize: 14, fontWeight: '600', letterSpacing: -0.2 },
  best: { alignItems: 'flex-end', gap: 2, maxWidth: '36%' },
  recordBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
  },
  recordText: { fontSize: 12, fontWeight: '700' },
});
