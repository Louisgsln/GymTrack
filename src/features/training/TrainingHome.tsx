import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { SectionTitle } from '../../components/mobile';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { usePreferences, useTrainingInterest } from '../../store/preferences';
import { panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { Workout } from '../../types/entities';
import { localDiaryDate } from '../nutrition/calculations';
import { getWeekDates } from '../nutrition/diaryOperations';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { weekdayForDate } from '../programs/week';
import { PlanningLink } from '../routines/PlanningLink';
import { useProgramWeek } from '../../hooks/usePrograms';
import { SportShortcuts } from './SportShortcuts';
import { MixedWeek } from './MixedWeek';
import type { HistoryData } from '../history/HistoryWorkout';
import { TrainingHistory } from './TrainingHistory';
import { DomainError, reportError } from '../../utils/errors';

function TrainingWeek({ history }: { history: readonly Workout[] }) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const { resolvedToday } = useDiaryDates();
  const dates = getWeekDates(resolvedToday);
  const t = useTranslation();
  const logged = new Map<string, number>();
  let total = 0;
  for (const workout of history) {
    const day = localDiaryDate(new Date(workout.startedAt));
    if (!dates.includes(day)) continue;
    logged.set(day, (logged.get(day) ?? 0) + 1);
    total++;
  }
  const formatDay = new Intl.DateTimeFormat(locale, {
    weekday: 'narrow',
    timeZone: 'UTC',
  });
  const fullDate = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
  const countLabel = (n: number) =>
    n +
    ' ' +
    tMineral(
      locale,
      n === 1 || (locale === 'fr' && n === 0)
        ? 'mineral.train.single'
        : 'mineral.train.many',
    );
  return (
    <View style={[s.week, panel(c)]} testID="training-week">
      <View style={s.weekHeader}>
        <Text style={[s.weekTitle, { color: c.text }]}>
          {tMineral(locale, 'mineral.train.week')}
        </Text>
        <Text style={[s.count, { color: c.accent }]}>{countLabel(total)}</Text>
      </View>
      <View style={s.days}>
        {dates.map((day) => {
          const today = resolvedToday === day;
          const sessions = logged.get(day) ?? 0;
          const trained = sessions > 0;
          const date = new Date(day + 'T12:00:00Z');
          const label = [
            today ? t('today') : null,
            fullDate.format(date),
            countLabel(sessions),
          ]
            .filter(Boolean)
            .join(', ');
          return (
            <View key={day} accessible accessibilityLabel={label} style={s.day}>
              <Text style={[s.weekday, { color: today ? c.accent : c.muted }]}>
                {formatDay.format(date).toUpperCase()}
              </Text>
              <View
                style={[
                  s.date,
                  {
                    backgroundColor: today
                      ? c.primary
                      : trained
                        ? c.soft
                        : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    s.dayNumber,
                    {
                      color: today ? c.onPrimary : trained ? c.accent : c.text,
                    },
                  ]}
                >
                  {Number(day.slice(-2))}
                </Text>
              </View>
              <View
                style={[
                  s.dot,
                  { backgroundColor: trained ? c.accent : 'transparent' },
                ]}
              />
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function TrainingHome({
  data,
  pending,
  onStart,
}: {
  data: HistoryData;
  pending: boolean;
  onStart: () => void;
}) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const t = useTranslation();
  const queryClient = useQueryClient();
  const { programs } = useServices();
  const { history } = data;
  const { resolvedToday } = useDiaryDates();
  const todayWeekday = weekdayForDate(resolvedToday);
  const [starting, setStarting] = useState(false);

  const mixed = useTrainingInterest() === 'both';
  const { data: week = [] } = useProgramWeek();
  const scheduled = week.find((entry) => entry.weekdays.includes(todayWeekday));
  const scheduledDoneToday = Boolean(
    scheduled &&
    history.some(
      (workout) =>
        workout.routineId === scheduled.routine.id &&
        localDiaryDate(new Date(workout.startedAt)) === resolvedToday,
    ),
  );
  const busy = pending || starting;

  const startScheduledToday = async () => {
    if (!scheduled || busy) return;
    setStarting(true);
    try {
      await programs.startScheduled(todayWeekday, scheduled.item.id);
      await queryClient.invalidateQueries({ queryKey: ['training'] });
      await queryClient.invalidateQueries({ queryKey: ['today'] });
    } catch (cause) {
      if (cause instanceof DomainError && cause.code === 'WORKOUT_ACTIVE') {
        await queryClient.invalidateQueries({ queryKey: ['training'] });
        await queryClient.invalidateQueries({ queryKey: ['today'] });
        return;
      }
      if (cause instanceof DomainError && cause.code === 'EMPTY_ROUTINE') {
        Alert?.alert?.(t('routineEmpty'));
        return;
      }
      reportError('training-home-start-scheduled', cause);
      Alert?.alert?.(t('error'));
    } finally {
      setStarting(false);
    }
  };

  return (
    <>
      {mixed && (
        <MixedWeek
          today={resolvedToday}
          history={history}
          week={week}
          busy={busy}
          onStartScheduled={startScheduledToday}
        />
      )}
      <SportShortcuts
        locale={locale}
        busy={busy}
        onStart={onStart}
        onRunning={mixed ? () => router.navigate('/running') : undefined}
      />
      {!mixed && (
        <>
          {scheduled && (
            <View
              testID="training-today-scheduled"
              style={[s.scheduledCard, panel(c)]}
            >
              <View style={s.scheduledTop}>
                <View style={s.scheduledInfo}>
                  <Text style={[s.scheduledKicker, { color: c.accent }]}>
                    {t('scheduledTodayTitle')} · {scheduled.program.name}
                  </Text>
                  <Text style={[s.scheduledName, { color: c.text }]}>
                    {scheduled.routine.name}
                  </Text>
                </View>
                {scheduledDoneToday ? (
                  <View
                    testID="training-scheduled-done-badge"
                    style={[s.doneBadge, { backgroundColor: c.success + '18' }]}
                  >
                    <Icon name="check" color={c.success} size={16} />
                    <Text style={[s.doneBadgeText, { color: c.success }]}>
                      {t('scheduledDoneBadge')}
                    </Text>
                  </View>
                ) : (
                  <Pressable
                    testID="training-start-scheduled"
                    accessibilityRole="button"
                    accessibilityLabel={`${t('startScheduledWorkout')} · ${scheduled.routine.name}`}
                    accessibilityState={{ disabled: busy }}
                    disabled={busy}
                    onPress={() => void startScheduledToday()}
                    style={({ pressed }) => [
                      s.scheduledStartBtn,
                      {
                        backgroundColor: c.primary,
                        opacity: busy ? 0.55 : pressed ? 0.78 : 1,
                      },
                    ]}
                  >
                    <Icon name="play" color={c.onPrimary} size={15} filled />
                    <Text
                      style={[s.scheduledStartText, { color: c.onPrimary }]}
                    >
                      {tMineral(locale, 'mineral.train.start')}
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          )}
          <TrainingWeek history={history} />
        </>
      )}
      <View testID="training-organization" style={s.links}>
        <SectionTitle>
          {tMineral(locale, 'mineral.train.sectionPreparation')}
        </SectionTitle>
        <PlanningLink onPress={() => router.navigate('/plan')} />
        <PlanningLink
          program
          onPress={() => router.navigate('/plan/programs')}
        />
      </View>
      <TrainingHistory data={data} mixed={mixed} today={resolvedToday} />
    </>
  );
}

const s = StyleSheet.create({
  links: { gap: 10 },
  week: {
    paddingTop: 15,
    paddingHorizontal: 12,
    paddingBottom: 9,
    gap: 11,
  },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 6,
  },
  weekTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.35,
    flexShrink: 1,
  },
  count: { fontSize: 13, fontWeight: '700' },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { flex: 1, alignItems: 'center', gap: 3 },
  weekday: { fontSize: 12, fontWeight: '600' },
  date: {
    width: 32,
    minHeight: 32,
    borderRadius: radius.sm,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayNumber: { fontSize: 15, fontWeight: '700' },
  dot: { width: 4, height: 4, borderRadius: 2 },
  scheduledCard: {
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  scheduledTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  scheduledInfo: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  scheduledKicker: {
    fontSize: 12,
    fontWeight: '700',
  },
  scheduledName: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  scheduledStartBtn: {
    minHeight: 44,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  scheduledStartText: {
    fontSize: 14,
    fontWeight: '700',
  },
  doneBadge: {
    minHeight: 36,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  doneBadgeText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
