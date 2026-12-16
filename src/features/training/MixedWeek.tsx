import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AppText as Text } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import type { ProgramService } from '../../services/programs';
import { useRunPlanning } from '../running/useRuns';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { Workout } from '../../types/entities';
import type { ActivityEntry } from '../../types/healthProgress';
import { displayDay, localDay, sessionCount } from '../history/dates';
import { getWeekDates, shiftDiaryDate } from '../nutrition/diaryOperations';
import { shortWeekdays, weekdayForDate } from '../programs/week';
import {
  linkedRuns,
  planSummary,
  plansForDates,
  type RunSchedule,
} from '../running/runPlan';
import {
  formatDistance,
  formatDuration,
  type RunUnit,
} from '../running/runStats';

type Props = {
  today: string;
  history: readonly Workout[];
  week: Awaited<ReturnType<ProgramService['week']>>;
  busy: boolean;
  onStartScheduled(): void;
};

type Session = {
  kind: 'routine' | 'workout' | 'plan' | 'run';
  id: string;
  title: string;
  detail: string;
  done: boolean;
};

function isStrength({ kind }: Session) {
  return kind === 'routine' || kind === 'workout';
}

function agenda(
  dates: string[],
  { week, history, today }: Pick<Props, 'week' | 'history' | 'today'>,
  schedule: RunSchedule | undefined,
  runs: readonly ActivityEntry[],
  unit: RunUnit,
  locale: 'fr' | 'en',
) {
  const days = new Map<string, Session[]>();
  dates.forEach((date, index) => {
    const entry = week.find((item) => item.weekdays.includes(index + 1));
    days.set(
      date,
      entry
        ? [
            {
              kind: 'routine',
              id: entry.routine.id,
              title: entry.routine.name,
              detail: entry.program.name,
              done: false,
            },
          ]
        : [],
    );
  });
  for (const workout of history) {
    if (workout.status !== 'FINISHED') continue;
    const items = days.get(localDay(workout.startedAt));
    if (!items) continue;
    const planned = items.find(
      (item) =>
        item.kind === 'routine' && item.id === workout.routineId && !item.done,
    );
    if (planned) planned.done = true;
    else
      items.push({
        kind: 'workout',
        id: workout.id,
        title: workout.title,
        done: true,
        detail: locale === 'fr' ? 'Musculation' : 'Strength',
      });
  }
  const logged = runs.filter((run) => run.diaryDate <= today);
  const completed = linkedRuns(logged);
  const matched = new Set<string>();
  const actual = (run: ActivityEntry) =>
    [
      run.distanceMeters
        ? `${formatDistance(run.distanceMeters, unit, locale)} ${unit}`
        : null,
      formatDuration(run.durationMinutes * 60),
    ]
      .filter(Boolean)
      .join(' · ');
  const plans = schedule ? plansForDates(schedule, dates) : [];
  for (const plan of plans) {
    const run = completed.get(plan.id);
    if (run) matched.add(run.id);
    days.get(plan.date)?.push({
      kind: 'plan',
      id: plan.id,
      title: plan.title,
      done: !!run,
      detail: run ? actual(run) : planSummary(plan, unit, locale),
    });
  }
  for (const run of logged) {
    if (!matched.has(run.id))
      days.get(run.diaryDate)?.push({
        kind: 'run',
        id: run.id,
        title: run.label,
        done: true,
        detail: actual(run),
      });
  }
  return dates.map((date) => {
    const items = days.get(date)!;
    const strength = items.filter(isStrength).length;
    return { date, items, strength, runs: items.length - strength };
  });
}

export function MixedWeek({
  today,
  history,
  week,
  busy,
  onStartScheduled,
}: Props) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const fr = locale === 'fr';
  const { healthProgress } = useServices();
  const { schedule, runs, unit: profile } = useRunPlanning(healthProgress);
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const iso = weekdayForDate(day);
  const monday = shiftDiaryDate(day, 1 - iso);
  const days = useMemo(
    () =>
      agenda(
        getWeekDates(monday),
        { week, history, today },
        schedule.data,
        runs.data ?? [],
        profile.data ?? 'km',
        locale,
      ),
    [
      monday,
      week,
      history,
      today,
      schedule.data,
      runs.data,
      profile.data,
      locale,
    ],
  );
  const labels = useMemo(() => shortWeekdays(locale), [locale]);
  const total = days.reduce((sum, d) => sum + d.items.length, 0);
  const items = days[iso - 1]!.items;
  const isToday = day === today;
  const scheduledToday =
    isToday && items.some((item) => item.kind === 'routine');
  const thisWeek = days.some((item) => item.date === today);
  const header = thisWeek
    ? tMineral(locale, 'mineral.train.week')
    : displayDay(monday, locale, {
        day: 'numeric',
        month: 'short',
        year: monday.slice(0, 4) !== today.slice(0, 4) ? 'numeric' : undefined,
      });
  const dateTitle = displayDay(day, locale, {
    weekday: isToday ? undefined : 'long',
    day: 'numeric',
    month: 'short',
  });
  const strength = fr ? 'Musculation' : 'Strength';
  const running = fr ? 'Course' : 'Running';
  const editStrength = () =>
    router.navigate({
      pathname: '/plan/programs',
      params: { weekday: String(iso) },
    });
  const open = (item: Session) => {
    if (busy) return;
    switch (item.kind) {
      case 'routine':
        return isToday && !item.done ? onStartScheduled() : editStrength();
      case 'plan':
        return router.navigate({
          pathname: '/running',
          params: { date: day, planId: item.id },
        });
      case 'run':
        return router.navigate({
          pathname: '/running',
          params: { tab: 'history' },
        });
      case 'workout':
        return router.navigate('/history');
    }
  };
  const failure = schedule.isError || runs.isError;
  return (
    <View
      testID="training-week"
      style={[s.card, { backgroundColor: c.surface }]}
    >
      <View style={s.top}>
        <Text
          style={[s.heading, { color: c.text }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          accessibilityRole="header"
        >
          {header}
        </Text>
        <Text style={[s.count, { color: c.accent, backgroundColor: c.soft }]}>
          {sessionCount(total, locale)}
        </Text>
        <View style={s.space} />
        <IconButton
          name="arrow-left"
          testID="training-week-previous"
          label={fr ? 'Semaine précédente' : 'Previous week'}
          onPress={() => setPicked(shiftDiaryDate(day, -7))}
          size={19}
        />
        <IconButton
          name="arrow-right"
          testID="training-week-next"
          label={fr ? 'Semaine suivante' : 'Next week'}
          onPress={() => setPicked(shiftDiaryDate(day, 7))}
          size={19}
        />
      </View>
      <View style={s.week}>
        {days.map(
          (
            { date, items: sessions, strength: liftCount, runs: runCount },
            i,
          ) => {
            const selected = date === day;
            const now = date === today;
            const color = selected ? c.onPrimary : now ? c.accent : c.text;
            const description = [
              now && t('today'),
              displayDay(date, locale, { dateStyle: 'full' }),
              sessionCount(sessions.length, locale),
              liftCount && `${strength} ${liftCount}`,
              runCount && `${running} ${runCount}`,
            ]
              .filter(Boolean)
              .join(', ');
            return (
              <Pressable
                key={date}
                testID={`training-week-day-${date}`}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={description}
                onPress={() => setPicked(now ? null : date)}
                style={({ pressed }) => [
                  s.day,
                  {
                    backgroundColor: selected
                      ? c.soft
                      : pressed
                        ? c.raised
                        : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    s.weekday,
                    { color: selected || now ? c.accent : c.muted },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {labels[i]}
                </Text>
                <View
                  style={[
                    s.disc,
                    {
                      backgroundColor: selected ? c.primary : 'transparent',
                      borderColor: now && !selected ? c.accent : 'transparent',
                    },
                  ]}
                >
                  <Text style={[s.number, { color }]}>
                    {Number(date.slice(-2))}
                  </Text>
                </View>
                <View style={s.dots}>
                  {liftCount > 0 && (
                    <View style={[s.dot, { backgroundColor: c.fat }]} />
                  )}
                  {runCount > 0 && (
                    <View style={[s.dot, { backgroundColor: c.accent }]} />
                  )}
                </View>
              </Pressable>
            );
          },
        )}
      </View>
      <View
        testID={
          scheduledToday ? 'training-today-scheduled' : 'training-week-agenda'
        }
        style={[s.agenda, { borderTopColor: c.border }]}
      >
        <View style={s.dateRow}>
          <Text style={[s.dateTitle, { color: c.text }]}>
            {scheduledToday && items.length === 1
              ? t('scheduledTodayTitle')
              : isToday
                ? `${t('today')} · ${dateTitle}`
                : dateTitle.charAt(0).toUpperCase() + dateTitle.slice(1)}
          </Text>
          {!isToday && (
            <Pressable
              testID="training-week-today"
              accessibilityRole="button"
              accessibilityLabel={t('today')}
              hitSlop={6}
              onPress={() => setPicked(null)}
            >
              <Text style={[s.meta, { color: c.accent }]}>{t('today')}</Text>
            </Pressable>
          )}
        </View>
        {items.map((item) => {
          const lifted = isStrength(item);
          const color = lifted ? c.fat : c.accent;
          const start = isToday && item.kind === 'routine' && !item.done;
          const label = start
            ? `${t('startScheduledWorkout')} · ${item.title}`
            : [
                lifted ? strength : running,
                item.title,
                item.detail,
                item.done && t('scheduledDoneBadge'),
              ]
                .filter(Boolean)
                .join(', ');
          return (
            <Pressable
              key={item.kind + item.id}
              testID={
                start
                  ? 'training-start-scheduled'
                  : item.kind === 'plan'
                    ? `training-week-run-${item.id}`
                    : `training-week-${item.kind}-${item.id}`
              }
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              accessibilityLabel={label}
              disabled={busy}
              onPress={() => open(item)}
              style={({ pressed }) => [
                s.item,
                { opacity: busy ? 0.55 : pressed ? 0.7 : 1 },
              ]}
            >
              <View style={[s.icon, { backgroundColor: color + '1A' }]}>
                <Icon
                  name={lifted ? 'dumbbell' : 'runner'}
                  color={color}
                  size={20}
                />
              </View>
              <View style={s.info}>
                <Text style={[s.name, { color: c.text }]} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={[s.meta, { color: c.muted }]} numberOfLines={2}>
                  {item.detail}
                </Text>
              </View>
              {start ? (
                <View style={[s.start, { backgroundColor: c.primary }]}>
                  <Icon name="play" filled size={13} color={c.onPrimary} />
                  <Text style={[s.actionText, { color: c.onPrimary }]}>
                    {tMineral(locale, 'mineral.train.start')}
                  </Text>
                </View>
              ) : item.done ? (
                <View
                  testID={
                    isToday && item.kind === 'routine'
                      ? 'training-scheduled-done-badge'
                      : undefined
                  }
                  style={s.done}
                >
                  <Icon name="check" size={16} color={c.success} />
                  <Text style={[s.meta, { color: c.success }]}>
                    {t('scheduledDoneBadge')}
                  </Text>
                </View>
              ) : (
                <Icon name="chevron-right" size={19} color={c.muted} />
              )}
            </Pressable>
          );
        })}
        {failure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('retry')}
            style={s.retry}
            onPress={() => {
              void schedule.refetch();
              void runs.refetch();
            }}
          >
            <Text style={[s.meta, { color: c.danger }]}>
              {fr ? 'Course indisponible' : 'Runs unavailable'} · {t('retry')}
            </Text>
          </Pressable>
        ) : (
          !items.length && (
            <Text style={[s.empty, { color: c.muted }]}>
              {schedule.isPending || runs.isPending
                ? t('loading')
                : fr
                  ? 'Aucune séance prévue'
                  : 'No sessions scheduled'}
            </Text>
          )
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    borderRadius: 24,
    paddingHorizontal: 13,
    paddingTop: 6,
    paddingBottom: 14,
    gap: 8,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 4,
    marginRight: -5,
  },
  heading: {
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.6,
    flexShrink: 1,
  },
  count: {
    fontSize: 12,
    fontWeight: '700',
    borderRadius: 13,
    overflow: 'hidden',
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginLeft: 8,
  },
  space: { flex: 1 },
  week: { flexDirection: 'row', marginHorizontal: -3 },
  day: {
    flex: 1,
    minWidth: 0,
    gap: 4,
    paddingVertical: 7,
    alignItems: 'center',
    borderRadius: 18,
  },
  weekday: { fontSize: 12, fontWeight: '600' },
  disc: {
    width: 31,
    height: 31,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: { fontSize: 15, fontWeight: '800' },
  dots: { flexDirection: 'row', gap: 4, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  agenda: {
    paddingHorizontal: 3,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 3,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    minHeight: 28,
  },
  dateTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.25,
    flexShrink: 1,
  },
  item: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    paddingVertical: 7,
    minHeight: 55,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  info: { flex: 1, minWidth: 0, gap: 3 },
  name: { fontSize: 16, fontWeight: '700', letterSpacing: -0.3 },
  meta: { fontSize: 13, fontWeight: '600' },
  start: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    minHeight: 38,
    borderRadius: 20,
  },
  done: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  retry: { minHeight: 44, justifyContent: 'center' },
  empty: { fontSize: 14, paddingBottom: 6 },
  actionText: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
});
