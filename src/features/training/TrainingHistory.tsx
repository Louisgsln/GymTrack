import { router, useIsFocused } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Group, MenuRow, SectionTitle } from '../../components/mobile';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { usePreferences } from '../../store/preferences';
import { iconTile } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import { displayDay, localDay } from '../history/dates';
import { HistoryWorkout, type HistoryData } from '../history/HistoryWorkout';
import { RunHistoryDetail } from '../running/RunHistory';
import {
  formatDistance,
  formatDuration,
  recordedRuns,
} from '../running/runStats';
import { useRunHistory } from '../running/useRuns';

const limit = 2;

export function TrainingHistory({
  data,
  mixed,
  today,
}: {
  data: HistoryData;
  mixed: boolean;
  today: string;
}) {
  const isFocused = useIsFocused();
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const { healthProgress } = useServices();
  const { runs, unit } = useRunHistory(healthProgress, mixed);
  const distanceUnit = unit.data ?? 'km';
  const [selected, setSelected] = useState<string | null>(null);
  const recent = useMemo(() => {
    // Training history is already ordered by start time. Runs use their logged
    // diary date, which can differ from the date the user entered them.
    const workouts = data.history.slice(0, limit).map((workout) => ({
      key: 'workout-' + workout.id,
      day: localDay(workout.startedAt),
      time: workout.startedAt,
      workout,
    }));
    const logged = mixed && runs.data ? recordedRuns(runs.data, today) : [];
    const outings = logged.slice(0, limit).map((run) => ({
      key: 'run-' + run.id,
      day: run.diaryDate,
      time: run.startedAt ?? run.createdAt,
      run,
    }));
    return [...workouts, ...outings]
      .sort(
        (a, b) => b.day.localeCompare(a.day) || b.time.localeCompare(a.time),
      )
      .slice(0, limit);
  }, [data.history, mixed, runs.data, today]);
  const active = recent.find((item) => item.key === selected);

  return (
    <View testID="training-history" style={s.section}>
      <View style={s.header}>
        <View style={s.heading}>
          <SectionTitle>
            {tMineral(locale, 'mineral.train.history')}
          </SectionTitle>
        </View>
        <Pressable
          testID="training-history-all"
          accessibilityRole="button"
          accessibilityLabel={t('historyAll')}
          onPress={() => router.navigate('/history')}
          style={({ pressed }) => [s.link, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={[s.linkText, { color: c.accent }]}>
            {tMineral(locale, 'mineral.train.viewAll')}
          </Text>
          <Icon name="chevron-right" color={c.accent} size={15} />
        </Pressable>
      </View>
      <Group>
        {recent.map((item) => {
          const date = displayDay(item.day, locale, {
            day: 'numeric',
            month: 'short',
            year:
              item.day.slice(0, 4) !== today.slice(0, 4)
                ? 'numeric'
                : undefined,
          });
          const workout = 'workout' in item ? item.workout : undefined;
          const run = 'run' in item ? item.run : undefined;
          if (workout && item.key === selected)
            return (
              <HistoryWorkout
                key={item.key}
                data={data}
                workout={workout}
                isFocused={isFocused}
                expanded
                embedded
                onToggle={() => setSelected(null)}
              />
            );
          const seconds = run
            ? run.durationMinutes * 60
            : workout?.finishedAt
              ? (Date.parse(workout.finishedAt) -
                  Date.parse(workout.startedAt)) /
                1000
              : 0;
          const distance = run?.distanceMeters
            ? formatDistance(run.distanceMeters, distanceUnit, locale) +
              ' ' +
              distanceUnit
            : null;
          const detail = [
            date,
            distance,
            seconds > 0 && formatDuration(seconds),
          ]
            .filter(Boolean)
            .join(' · ');
          const title = 'workout' in item ? item.workout.title : item.run.label;
          return (
            <MenuRow
              key={item.key}
              testID={'training-history-' + item.key}
              icon={run ? 'runner' : 'dumbbell'}
              label={title}
              detail={detail}
              accessibilityLabel={[title, detail].join(', ')}
              onPress={() => setSelected(item.key)}
            />
          );
        })}
        {mixed && runs.isError && !runs.data ? (
          <MenuRow
            icon="refresh-cw"
            label={t('retry')}
            detail={tMineral(locale, 'mineral.train.runHistoryError')}
            onPress={() => void runs.refetch()}
          />
        ) : (
          !recent.length && (
            <View style={s.empty}>
              <View style={iconTile(c)}>
                <Icon name="history" size={20} color={c.accent} />
              </View>
              <Text style={[s.emptyText, { color: c.muted }]}>
                {t(mixed && runs.isPending ? 'loading' : 'emptyHistory')}
              </Text>
            </View>
          )
        )}
      </Group>
      {active && 'run' in active && (
        <RunHistoryDetail
          locale={locale}
          entry={active.run}
          entries={runs.data}
          unit={distanceUnit}
          onClose={() => setSelected(null)}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  section: { gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { flex: 1 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minHeight: 44,
    marginVertical: -6,
    paddingTop: 5,
  },
  linkText: { fontWeight: '700', fontSize: 13 },
  empty: { flexDirection: 'row', alignItems: 'center', padding: 16, gap: 12 },
  emptyText: { flex: 1, fontSize: 14, lineHeight: 20 },
});
