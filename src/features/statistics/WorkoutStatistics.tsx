import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import type { MessageKey } from '../../i18n/messages';
import { useTheme } from '../../theme/useTheme';
import { fromKg } from '../training/calculations';
import { displayDay } from '../history/dates';
import {
  buildStatistics,
  statisticsPeriods,
  type StatisticsPeriod,
  type StatisticsSource,
  type StatisticsWeek,
} from './model';
import { WeeklyChart } from './WeeklyChart';
import { resolveStatisticsNow, useStatisticsClock } from './useStatisticsClock';
import { equipment, taxonomyLabel } from '../training/taxonomy';
import {
  exerciseDisplayName,
  normalizeExerciseSearch,
} from '../training/exerciseNames';

type DashboardMetric = 'workouts' | 'sets' | 'volumeKg' | 'seconds' | 'streak';
type ExerciseMetric = keyof StatisticsWeek['exercise'];
const dashboardLabels: Record<DashboardMetric, MessageKey> = {
  workouts: 'statsWorkouts',
  sets: 'statsSets',
  volumeKg: 'volume',
  seconds: 'statsTrainingTime',
  streak: 'statsStreak',
};
const exerciseLabels: Record<ExerciseMetric, MessageKey> = {
  maxWeightKg: 'statsMaxWeight',
  estimated1RM: 'statsEstimated1RM',
  volumeKg: 'volume',
  reps: 'statsReps',
  frequency: 'statsFrequency',
};

export function WorkoutStatistics({
  data,
  refresh,
  isFocused = true,
}: {
  data: StatisticsSource;
  refresh(): void;
  isFocused?: boolean;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale),
    unit = usePreferences((s) => s.weightUnit);
  const colon = locale === 'fr' ? '\u202f:' : ':';
  const [period, setPeriod] = useState<StatisticsPeriod>('1M');
  const { now, update } = useStatisticsClock(isFocused);
  const effectiveNow = useMemo(
    () => resolveStatisticsNow(now, data.history),
    [now, data.history],
  );
  const [exerciseId, setExerciseId] = useState<string>();
  const [metric, setMetric] = useState<DashboardMetric>('workouts');
  const [exerciseMetric, setExerciseMetric] =
    useState<ExerciseMetric>('frequency');
  const [search, setSearch] = useState(''),
    [limit, setLimit] = useState(20);
  const stats = useMemo(
    () => buildStatistics(data, period, effectiveNow, exerciseId),
    [data, period, effectiveNow, exerciseId],
  );
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const format = (
    key: DashboardMetric | ExerciseMetric,
    value: number | null,
  ) => {
    if (value === null) return '—';
    if (['volumeKg', 'maxWeightKg', 'estimated1RM'].includes(key))
      return `${number(fromKg(value, unit))} ${unit}${key === 'volumeKg' ? '·rep' : ''}`;
    if (key === 'seconds') return `${number(value / 60)} min`;
    return number(value);
  };
  const normalizedSearch = normalizeExerciseSearch(search);
  const filtered = stats.available.filter((e) => {
    if (!normalizedSearch) return true;
    const display = normalizeExerciseSearch(exerciseDisplayName(e, locale));
    const canonical = normalizeExerciseSearch(e.name);
    const aliases = (e.aliases ?? []).some((alias) =>
      normalizeExerciseSearch(alias).includes(normalizedSearch),
    );
    return (
      display.includes(normalizedSearch) ||
      canonical.includes(normalizedSearch) ||
      aliases
    );
  });
  const selectedName = stats.selected
    ? exerciseDisplayName(stats.selected, locale)
    : undefined;
  return (
    <>
      <View style={[styles.segmented, { backgroundColor: c.soft }]}>
        {statisticsPeriods.map((p) => {
          const active = period === p;
          return (
            <Pressable
              key={p}
              accessibilityRole="button"
              accessibilityLabel={p}
              accessibilityState={{ selected: active }}
              onPress={() => setPeriod(p)}
              style={({ pressed }) => [
                styles.segment,
                {
                  backgroundColor: active ? c.accent : 'transparent',
                  opacity: pressed ? 0.75 : 1,
                },
              ]}
            >
              <AppText
                style={{
                  color: active ? c.accentText : c.text,
                  fontSize: 13,
                  fontWeight: '600',
                  textAlign: 'center',
                }}
              >
                {p}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <View style={styles.rangeRow}>
        <View style={styles.grow}>
          <Label>{`${displayDay(stats.range.start, locale)} – ${displayDay(stats.range.end, locale)}`}</Label>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('statsRefresh')}
          onPress={() => {
            update();
            refresh();
          }}
          style={({ pressed }) => [
            styles.pill,
            {
              backgroundColor: c.soft,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          <AppText style={{ color: c.accent, fontSize: 13, fontWeight: '600' }}>
            {t('statsRefresh')}
          </AppText>
        </Pressable>
      </View>
      <Label muted>{t('statsRules')}</Label>
      {stats.totals.workouts === 0 && <Label>{t('statsEmpty')}</Label>}
      <Card>
        <Label large>{t('statsDashboard')}</Label>
        <View style={[styles.metricBox, { backgroundColor: c.soft }]}>
          <Label>{`${t('statsWorkoutsPerWeek')}${colon} ${number(stats.workoutsPerWeek)}`}</Label>
          <Label>{`${t('statsSetsPerWeek')}${colon} ${number(stats.setsPerWeek)}`}</Label>
          <Label
            muted
          >{`${stats.weeks.length} ${t('statsWeekDenominator')}`}</Label>
          <Label>{`${t('volume')}${colon} ${format('volumeKg', stats.totals.volumeKg)}`}</Label>
          <Label>{`${t('statsTrainingTime')}${colon} ${format('seconds', stats.totals.seconds)}`}</Label>
          <Label>{`${t('statsCurrentStreak')}${colon} ${stats.currentStreak}`}</Label>
        </View>
        <Label muted>{t('statsStreakHelp')}</Label>
        <Row>
          {(Object.keys(dashboardLabels) as DashboardMetric[]).map((key) => {
            const active = metric === key;
            const title = t(dashboardLabels[key]);
            return (
              <Pressable
                key={key}
                accessibilityRole="button"
                accessibilityLabel={title}
                accessibilityState={{ selected: active }}
                onPress={() => setMetric(key)}
                style={({ pressed }) => [
                  styles.pill,
                  {
                    backgroundColor: active ? c.accent : c.soft,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <AppText
                  style={{
                    color: active ? c.accentText : c.text,
                    fontSize: 13,
                    fontWeight: '600',
                  }}
                >
                  {title}
                </AppText>
              </Pressable>
            );
          })}
        </Row>
        <WeeklyChart
          key={`${period}:${metric}`}
          title={t(dashboardLabels[metric])}
          points={stats.weeks.map((w) => ({
            start: w.start,
            end: w.end,
            value: metric === 'streak' ? w.streak : w.totals[metric],
          }))}
          format={(v) => format(metric, v)}
        />
      </Card>
      <Card>
        <Label large>{t('statsByExercise')}</Label>
        {stats.available.length === 0 ? (
          <Label>{t('statsNoExercises')}</Label>
        ) : (
          <>
            <Field
              label={t('statsFindExercise')}
              value={search}
              onChangeText={(value) => {
                setSearch(value);
                setLimit(20);
              }}
            />
            {filtered.length === 0 && <Label>{t('statsNoMatch')}</Label>}
            <Row>
              {filtered.slice(0, limit).map((e) => {
                const active = e.id === stats.selected?.id;
                const title = `${exerciseDisplayName(e, locale)} · ${taxonomyLabel(equipment, e.equipment, locale)}`;
                return (
                  <Pressable
                    key={e.id}
                    accessibilityRole="button"
                    accessibilityLabel={title}
                    accessibilityState={{ selected: active }}
                    onPress={() => setExerciseId(e.id)}
                    style={({ pressed }) => [
                      styles.pill,
                      {
                        backgroundColor: active ? c.accent : c.soft,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}
                  >
                    <AppText
                      style={{
                        color: active ? c.accentText : c.text,
                        fontSize: 13,
                        fontWeight: '600',
                      }}
                    >
                      {title}
                    </AppText>
                  </Pressable>
                );
              })}
            </Row>
            {filtered.length > limit && (
              <Button
                title={t('statsMoreExercises')}
                secondary
                onPress={() => setLimit(limit + 20)}
              />
            )}
            <Label large>{selectedName}</Label>
            <Label muted>{t('statsExerciseRules')}</Label>
            <View style={[styles.metricBox, { backgroundColor: c.soft }]}>
              {(Object.keys(exerciseLabels) as ExerciseMetric[]).map((key) => (
                <Label
                  key={key}
                >{`${t(exerciseLabels[key])}${colon} ${format(key, stats.exercise[key])}`}</Label>
              ))}
            </View>
            <Row>
              {(Object.keys(exerciseLabels) as ExerciseMetric[]).map((key) => {
                const active = exerciseMetric === key;
                const title = t(exerciseLabels[key]);
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel={title}
                    accessibilityState={{ selected: active }}
                    onPress={() => setExerciseMetric(key)}
                    style={({ pressed }) => [
                      styles.pill,
                      {
                        backgroundColor: active ? c.accent : c.soft,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}
                  >
                    <AppText
                      style={{
                        color: active ? c.accentText : c.text,
                        fontSize: 13,
                        fontWeight: '600',
                      }}
                    >
                      {title}
                    </AppText>
                  </Pressable>
                );
              })}
            </Row>
            <WeeklyChart
              key={`${period}:${exerciseMetric}:${stats.selected?.id}`}
              title={`${selectedName} · ${t(exerciseLabels[exerciseMetric])}`}
              points={stats.weeks.map((w) => ({
                start: w.start,
                end: w.end,
                value: w.exercise[exerciseMetric],
              }))}
              format={(v) => format(exerciseMetric, v)}
            />
          </>
        )}
      </Card>
    </>
  );
}
const styles = StyleSheet.create({
  segmented: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  grow: { flex: 1, minWidth: 0 },
  pill: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  metricBox: {
    borderRadius: 14,
    padding: 12,
    gap: 6,
  },
});
