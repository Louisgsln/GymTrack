import { useMemo, useState } from 'react';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import type { MessageKey } from '../../i18n/messages';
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
import { useStatisticsClock } from './useStatisticsClock';
import { equipment, taxonomyLabel } from '../training/taxonomy';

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
}: {
  data: StatisticsSource;
  refresh(): void;
}) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale),
    unit = usePreferences((s) => s.weightUnit);
  const [period, setPeriod] = useState<StatisticsPeriod>('1M');
  const { now, update } = useStatisticsClock();
  const [exerciseId, setExerciseId] = useState<string>();
  const [metric, setMetric] = useState<DashboardMetric>('workouts');
  const [exerciseMetric, setExerciseMetric] =
    useState<ExerciseMetric>('frequency');
  const [search, setSearch] = useState(''),
    [limit, setLimit] = useState(20);
  const stats = useMemo(
    () => buildStatistics(data, period, now, exerciseId),
    [data, period, now, exerciseId],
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
  const filtered = stats.available.filter((e) =>
    e.name
      .toLocaleLowerCase(locale)
      .includes(search.trim().toLocaleLowerCase(locale)),
  );
  return (
    <>
      <Row>
        {statisticsPeriods.map((p) => (
          <Button
            key={p}
            title={p}
            selected={period === p}
            secondary={period !== p}
            onPress={() => setPeriod(p)}
          />
        ))}
      </Row>
      <Label>{`${displayDay(stats.range.start, locale)} – ${displayDay(stats.range.end, locale)}`}</Label>
      <Button
        title={t('statsRefresh')}
        secondary
        onPress={() => {
          update();
          refresh();
        }}
      />
      <Label muted>{t('statsRules')}</Label>
      {stats.totals.workouts === 0 && <Label>{t('statsEmpty')}</Label>}
      <Card>
        <Label large>{t('statsDashboard')}</Label>
        <Label>{`${t('statsWorkoutsPerWeek')} : ${number(stats.workoutsPerWeek)}`}</Label>
        <Label>{`${t('statsSetsPerWeek')} : ${number(stats.setsPerWeek)}`}</Label>
        <Label
          muted
        >{`${stats.weeks.length} ${t('statsWeekDenominator')}`}</Label>
        <Label>{`${t('volume')} : ${format('volumeKg', stats.totals.volumeKg)}`}</Label>
        <Label>{`${t('statsTrainingTime')} : ${format('seconds', stats.totals.seconds)}`}</Label>
        <Label>{`${t('statsCurrentStreak')} : ${stats.currentStreak}`}</Label>
        <Label muted>{t('statsStreakHelp')}</Label>
        <Row>
          {(Object.keys(dashboardLabels) as DashboardMetric[]).map((key) => (
            <Button
              key={key}
              title={t(dashboardLabels[key])}
              secondary={metric !== key}
              selected={metric === key}
              onPress={() => setMetric(key)}
            />
          ))}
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
              {filtered.slice(0, limit).map((e) => (
                <Button
                  key={e.id}
                  title={`${e.name} · ${taxonomyLabel(equipment, e.equipment, locale)}`}
                  selected={e.id === stats.selected?.id}
                  secondary={e.id !== stats.selected?.id}
                  onPress={() => setExerciseId(e.id)}
                />
              ))}
            </Row>
            {filtered.length > limit && (
              <Button
                title={t('statsMoreExercises')}
                secondary
                onPress={() => setLimit(limit + 20)}
              />
            )}
            <Label large>{stats.selected?.name}</Label>
            <Label muted>{t('statsExerciseRules')}</Label>
            {(Object.keys(exerciseLabels) as ExerciseMetric[]).map((key) => (
              <Label
                key={key}
              >{`${t(exerciseLabels[key])} : ${format(key, stats.exercise[key])}`}</Label>
            ))}
            <Row>
              {(Object.keys(exerciseLabels) as ExerciseMetric[]).map((key) => (
                <Button
                  key={key}
                  title={t(exerciseLabels[key])}
                  secondary={exerciseMetric !== key}
                  selected={exerciseMetric === key}
                  onPress={() => setExerciseMetric(key)}
                />
              ))}
            </Row>
            <WeeklyChart
              key={`${period}:${exerciseMetric}:${stats.selected?.id}`}
              title={`${stats.selected?.name} · ${t(exerciseLabels[exerciseMetric])}`}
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
