import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SvgXml } from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { PlateStack } from '../../components/PlateArt';
import { Group, MenuRow, SectionTitle } from '../../components/mobile';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { Workout } from '../../types/entities';
import { localDiaryDate } from '../nutrition/calculations';
import { getWeekDates } from '../nutrition/diaryOperations';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { weekdayForDate } from '../programs/week';
import { PlanningLink } from '../routines/PlanningLink';
import { DomainError, reportError } from '../../utils/errors';

const studio = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 202" preserveAspectRatio="none">
<defs>
<linearGradient id="studio" x1="5%" y1="80%" x2="95%" y2="10%">
  <stop stop-color="#102979"/><stop offset=".46" stop-color="#244deb"/><stop offset="1" stop-color="#9fcaff"/>
</linearGradient>
<radialGradient id="light"><stop stop-color="#eaffff"/><stop offset=".52" stop-color="#72d3ff" stop-opacity=".63"/><stop offset="1" stop-color="#365cf7" stop-opacity="0"/></radialGradient>
</defs>
<rect width="360" height="202" fill="url(#studio)"/>
<ellipse cx="273" cy="111" rx="128" ry="152" fill="url(#light)"/>
<ellipse cx="262" cy="178" rx="142" ry="32" fill="url(#light)" opacity=".55"/>
</svg>`;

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
    <View
      style={[s.week, { backgroundColor: c.surface }]}
      testID="training-week"
    >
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
  history,
  pending,
  onStart,
}: {
  history: readonly Workout[];
  pending: boolean;
  onStart: () => void;
}) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const t = useTranslation();
  const queryClient = useQueryClient();
  const { programs, routines, workoutTemplates } = useServices();
  const { resolvedToday } = useDiaryDates();
  const todayWeekday = weekdayForDate(resolvedToday);
  const [startingId, setStartingId] = useState<string | null>(null);

  const scheduleQuery = useQuery({
    queryKey: ['trainingHomePlan', resolvedToday],
    queryFn: async () => {
      const [week, routineList] = await Promise.all([
        programs.week(),
        routines.list(),
      ]);
      const scheduled =
        week.find((entry) => entry.weekdays.includes(todayWeekday)) ?? null;
      return { scheduled, routines: routineList.slice(0, 4) };
    },
  });

  const scheduled = scheduleQuery.data?.scheduled ?? null;
  const quickRoutines = scheduleQuery.data?.routines ?? [];
  const scheduledDoneToday = Boolean(
    scheduled &&
    history.some(
      (workout) =>
        workout.routineId === scheduled.routine.id &&
        localDiaryDate(new Date(workout.startedAt)) === resolvedToday,
    ),
  );
  const busy = pending || startingId !== null;

  const startScheduledToday = async () => {
    if (!scheduled || busy) return;
    setStartingId(scheduled.item.id);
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
      setStartingId(null);
    }
  };

  const startQuickRoutine = async (routineId: string) => {
    if (busy) return;
    setStartingId(routineId);
    try {
      await workoutTemplates.startRoutine(routineId);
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
      reportError('training-home-start-routine', cause);
      Alert?.alert?.(t('error'));
    } finally {
      setStartingId(null);
    }
  };

  const latest = history[0];
  return (
    <>
      <View style={s.hero}>
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <SvgXml xml={studio} width="100%" height="100%" accessible={false} />
        </View>
        <View style={s.copy}>
          <Text
            accessibilityRole="header"
            style={s.title}
            adjustsFontSizeToFit
            numberOfLines={2}
          >
            {tMineral(locale, 'mineral.train.openWorkout').replace(' ', '\n')}
          </Text>
          <Pressable
            testID="workout-start"
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel={t('start')}
            accessibilityState={{ busy, disabled: busy }}
            onPress={onStart}
            style={({ pressed }) => [
              s.play,
              { opacity: busy ? 0.62 : pressed ? 0.82 : 1 },
            ]}
          >
            <Icon name="play" color="#133296" size={18} />
            <Text adjustsFontSizeToFit numberOfLines={1} style={s.playText}>
              {tMineral(locale, 'mineral.train.start')}
            </Text>
          </Pressable>
        </View>
        <PlateStack pose="plates" width="51%" maxWidth={204} />
      </View>
      {scheduled && (
        <View
          testID="training-today-scheduled"
          style={[s.scheduledCard, { backgroundColor: c.surface }]}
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
                style={[s.doneBadge, { backgroundColor: c.soft }]}
              >
                <Icon name="check" color={c.accent} size={15} />
                <Text style={[s.doneBadgeText, { color: c.accent }]}>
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
                <Text style={[s.scheduledStartText, { color: c.onPrimary }]}>
                  {tMineral(locale, 'mineral.train.start')}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      )}
      <TrainingWeek history={history} />
      {quickRoutines.length > 0 && (
        <View testID="training-quick-routines" style={s.links}>
          <SectionTitle>{t('quickRoutinesTitle')}</SectionTitle>
          <Group>
            {quickRoutines.map((routine) => (
              <MenuRow
                key={routine.id}
                testID={`training-quick-routine-${routine.id}`}
                label={routine.name}
                detail={t('startRoutineQuick')}
                icon="play"
                disabled={busy}
                onPress={() => void startQuickRoutine(routine.id)}
              />
            ))}
          </Group>
        </View>
      )}
      <View style={s.links}>
        <SectionTitle>
          {tMineral(locale, 'mineral.train.sectionPreparation')}
        </SectionTitle>
        <PlanningLink onPress={() => router.navigate('/plan')} />
        <PlanningLink
          program
          onPress={() => router.navigate('/plan/programs')}
        />
      </View>
      {latest && (
        <View style={s.links}>
          <SectionTitle>
            {tMineral(locale, 'mineral.train.sectionLastWorkout')}
          </SectionTitle>
          <Group>
            <MenuRow
              label={latest.title}
              icon="dumbbell"
              detail={new Date(latest.startedAt).toLocaleDateString(locale, {
                day: 'numeric',
                month: 'long',
              })}
              onPress={() => router.navigate('/history')}
            />
          </Group>
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  hero: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 26,
    backgroundColor: '#244deb',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 193,
    paddingVertical: 8,
    paddingRight: 9,
    justifyContent: 'space-between',
  },
  copy: {
    paddingLeft: 19,
    paddingVertical: 10,
    flex: 1,
    gap: 19,
    alignItems: 'flex-start',
  },
  title: {
    fontSize: 34,
    lineHeight: 37,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: -1.45,
    maxWidth: '100%',
  },
  play: {
    minHeight: 46,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderRadius: 24,
    paddingHorizontal: 13,
    minWidth: 122,
  },
  playText: {
    color: '#133296',
    fontSize: 15,
    fontWeight: '800',
    flexShrink: 1,
  },
  links: { gap: 10 },
  week: {
    borderRadius: 23,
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
    fontSize: 16,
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
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayNumber: { fontSize: 15, fontWeight: '700' },
  dot: { width: 4, height: 4, borderRadius: 2 },
  scheduledCard: {
    borderRadius: 23,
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
    borderRadius: 18,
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
    borderRadius: 16,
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
