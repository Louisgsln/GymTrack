import { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { AppText as Text } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import type { ProgramService } from '../../services/programs';
import { useRunPlanning } from '../running/useRuns';
import { usePreferences } from '../../store/preferences';
import { iconTile, panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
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
  const { width, fontScale } = useWindowDimensions();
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
  const multiple = items.length > 1 || (items.length === 1 && failure);
  // Reserve two lines even on rest days, with room for larger system text.
  const rowHeight = Math.max(
    44,
    Math.ceil(s.name.lineHeight * fontScale) +
      Math.ceil(s.detail.lineHeight * fontScale) +
      s.item.paddingBottom,
  );
  const sessionLinks = items.map((item) => {
    const lifted = isStrength(item);
    const start = isToday && item.kind === 'routine' && !item.done;
    const label = [
      start ? t('startScheduledWorkout') : lifted ? strength : running,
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
          multiple && { width: Math.min(width * 0.64, 290) },
          { opacity: busy ? 0.55 : pressed ? 0.7 : 1 },
        ]}
      >
        <View style={iconTile(c, 32)}>
          <Icon
            name={lifted ? 'dumbbell' : 'runner'}
            color={lifted ? c.azure : c.accent}
            size={18}
          />
        </View>
        <View style={s.space}>
          <Text style={[s.name, { color: c.text }]} numberOfLines={1}>
            {item.title}
          </Text>
          {!!item.detail && (
            <Text style={[s.detail, { color: c.muted }]} numberOfLines={1}>
              {item.detail}
            </Text>
          )}
        </View>
        {start ? (
          <View style={[s.start, { backgroundColor: c.primary }]}>
            <Icon name="play" filled size={14} color={c.onPrimary} />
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
            <Text style={[s.meta, { color: c.success }]} numberOfLines={1}>
              {t('scheduledDoneBadge')}
            </Text>
          </View>
        ) : (
          <Icon name="chevron-right" size={17} color={c.muted} />
        )}
      </Pressable>
    );
  });
  const content = (
    <>
      {sessionLinks}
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
          <Text style={[s.meta, { color: c.danger }]} numberOfLines={1}>
            {fr ? 'Course indisponible' : 'Runs unavailable'} · {t('retry')}
          </Text>
        </Pressable>
      ) : (
        !items.length && (
          <Text style={[s.empty, { color: c.muted }]} numberOfLines={1}>
            {schedule.isPending || runs.isPending
              ? t('loading')
              : fr
                ? 'Aucune séance prévue'
                : 'No sessions scheduled'}
          </Text>
        )
      )}
    </>
  );
  return (
    <View testID="training-week" style={[s.card, panel(c)]}>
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
          size={20}
          color={c.accent}
        />
        <IconButton
          name="arrow-right"
          testID="training-week-next"
          label={fr ? 'Semaine suivante' : 'Next week'}
          onPress={() => setPicked(shiftDiaryDate(day, 7))}
          size={20}
          color={c.accent}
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
                      ? c.primary
                      : pressed
                        ? c.raised
                        : 'transparent',
                  },
                ]}
              >
                <Text
                  style={[
                    s.weekday,
                    {
                      color: selected ? c.onPrimary : now ? c.accent : c.muted,
                    },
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
                    <View
                      style={[
                        s.dot,
                        s.strengthMark,
                        { backgroundColor: selected ? c.onPrimary : c.azure },
                      ]}
                    />
                  )}
                  {runCount > 0 && (
                    <View
                      style={[
                        s.dot,
                        { backgroundColor: selected ? c.onPrimary : c.accent },
                      ]}
                    />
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
        <Text
          style={[s.dateTitle, { color: c.muted }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {scheduledToday && items.length === 1
            ? t('scheduledTodayTitle')
            : isToday
              ? `${t('today')} · ${dateTitle}`
              : dateTitle.charAt(0).toUpperCase() + dateTitle.slice(1)}
        </Text>
        <View testID="training-week-sessions" style={{ height: rowHeight }}>
          {multiple ? (
            <ScrollView
              key={day}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.sessionList}
            >
              {content}
            </ScrollView>
          ) : (
            content
          )}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    paddingHorizontal: 13,
    paddingTop: 6,
    paddingBottom: 6,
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
    borderRadius: radius.sm,
    overflow: 'hidden',
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginLeft: 8,
  },
  space: { flex: 1 },
  week: { gap: 2, flexDirection: 'row', marginHorizontal: -3 },
  day: {
    flex: 1,
    minWidth: 0,
    gap: 2,
    paddingVertical: 7,
    alignItems: 'center',
    borderRadius: radius.md,
  },
  weekday: { fontSize: 12, fontWeight: '600' },
  disc: {
    width: 31,
    height: 31,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: { fontSize: 15, fontWeight: '800' },
  dots: { flexDirection: 'row', gap: 4, height: 5 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  strengthMark: { width: 9, borderRadius: 2 },
  agenda: {
    paddingHorizontal: 3,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    gap: 4,
  },
  dateTitle: {
    minHeight: 16,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  sessionList: { gap: 18 },
  item: {
    height: '100%',
    paddingBottom: 6,
    flexDirection: 'row',
    gap: 7,
    alignItems: 'center',
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
    lineHeight: 19,
  },
  detail: { fontSize: 12, fontWeight: '500', lineHeight: 16 },
  meta: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  start: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  done: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  retry: { height: '100%', paddingBottom: 6, justifyContent: 'center' },
  empty: { fontSize: 14, lineHeight: 20, marginTop: 8 },
});
