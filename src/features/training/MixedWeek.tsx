import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { AppText as Text } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import type { ProgramService } from '../../services/programs';
import { useRunPlanning } from '../running/useRuns';
import { usePreferences } from '../../store/preferences';
import { iconTile, panel } from '../../theme/surfaces';
import { ctaShadow } from '../../theme/shadows';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { Workout } from '../../types/entities';
import type { ActivityEntry } from '../../types/healthProgress';
import { displayDay, localDay, sessionCount } from '../history/dates';
import { getWeekDates, shiftDiaryDate } from '../nutrition/diaryOperations';
import { shortWeekdays, weekdayForDate } from '../programs/week';
import { SessionDots } from '../programs/SessionDots';
import {
  matchStrengthSessions,
  strengthForDay,
} from '../programs/dailySessions';
import {
  linkedRuns,
  planSummary,
  plansForDates,
  targetLabel,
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
  includeRuns?: boolean;
  busy: boolean;
  onStartScheduled(entryId: string): void;
};

type Session = (
  { kind: 'routine'; entryId: string } | { kind: 'workout' | 'plan' | 'run' }
) & {
  id: string;
  title: string;
  detail: string;
  shortDetail?: string;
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
  const finished = new Map(dates.map((date) => [date, [] as Workout[]]));
  for (const workout of history) {
    if (workout.status === 'FINISHED')
      finished.get(localDay(workout.startedAt))?.push(workout);
  }
  const days = new Map<string, Session[]>();
  dates.forEach((date, index) => {
    const { scheduled, extra } = matchStrengthSessions(
      strengthForDay(week, index + 1),
      finished.get(date)!,
    );
    const items: Session[] = scheduled.map((entry) => ({
      kind: 'routine',
      id: entry.routineId,
      entryId: entry.entryId,
      title: entry.routineName,
      detail: entry.programName,
      done: entry.done,
    }));
    for (const workout of extra)
      items.push({
        kind: 'workout',
        id: workout.id,
        title: workout.title,
        done: true,
        detail: locale === 'fr' ? 'Musculation' : 'Strength',
      });
    days.set(date, items);
  });
  const logged = runs.filter((run) => run.diaryDate <= today);
  const completed = linkedRuns(logged);
  const matched = new Set<string>();
  const actual = (run: ActivityEntry) => {
    const parts = [
      run.distanceMeters
        ? `${formatDistance(run.distanceMeters, unit, locale)} ${unit}`
        : null,
      formatDuration(run.durationMinutes * 60),
    ].filter(Boolean);
    return { detail: parts.join(' · '), shortDetail: parts[0]! };
  };
  const plans = schedule ? plansForDates(schedule, dates) : [];
  for (const plan of plans) {
    const run = completed.get(plan.id);
    if (run) matched.add(run.id);
    days.get(plan.date)?.push({
      kind: 'plan',
      id: plan.id,
      title: plan.title,
      done: !!run,
      ...(run
        ? actual(run)
        : {
            detail: planSummary(plan, unit, locale),
            shortDetail: targetLabel(plan, unit, locale),
          }),
    });
  }
  for (const run of logged) {
    if (!matched.has(run.id))
      days.get(run.diaryDate)?.push({
        kind: 'run',
        id: run.id,
        title: run.label,
        done: true,
        ...actual(run),
      });
  }
  return dates.map((date) => {
    const items = days.get(date)!;
    // Keep sessions that can still be started in the two visible slots.
    if (items.length > 2) items.sort((a, b) => Number(a.done) - Number(b.done));
    const strength = items.filter(isStrength).length;
    return { date, items, strength, runs: items.length - strength };
  });
}

export function MixedWeek({
  today,
  history,
  week,
  includeRuns = true,
  busy,
  onStartScheduled,
}: Props) {
  const c = useTheme();
  const { fontScale } = useWindowDimensions();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const fr = locale === 'fr';
  const { healthProgress } = useServices();
  const {
    schedule,
    runs,
    unit: profile,
  } = useRunPlanning(healthProgress, includeRuns);
  const [picked, setPicked] = useState<string | null>(null);
  const [expandedDay, setExpandedDay] = useState<string | null>(null);
  const day = picked ?? today;
  const iso = weekdayForDate(day);
  const monday = shiftDiaryDate(day, 1 - iso);
  const days = useMemo(
    () =>
      agenda(
        getWeekDates(monday),
        { week, history, today },
        includeRuns ? schedule.data : undefined,
        includeRuns ? (runs.data ?? []) : [],
        profile.data ?? 'km',
        locale,
      ),
    [
      monday,
      week,
      history,
      today,
      includeRuns,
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
    setExpandedDay(null);
    switch (item.kind) {
      case 'routine':
        return isToday && !item.done
          ? onStartScheduled(item.entryId)
          : editStrength();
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
  const failure = includeRuns && (schedule.isError || runs.isError);
  const loading = includeRuns && (schedule.isPending || runs.isPending);
  const compact = items.length > 1;
  const hasMore = items.length > 2;
  const multipleRoutines =
    items.filter((item) => item.kind === 'routine').length > 1;
  // A single row always has room for a title and subtitle, even on rest days.
  const rowHeight = Math.max(
    44,
    Math.ceil(s.name.lineHeight * fontScale) +
      Math.ceil(s.detail.lineHeight * fontScale) +
      6,
  );
  const retry = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('retry')}
      hitSlop={6}
      onPress={() => {
        void schedule.refetch();
        void runs.refetch();
      }}
    >
      <Text style={[s.meta, { color: c.danger }]} numberOfLines={1}>
        {fr ? 'Course indisponible' : 'Runs unavailable'} · {t('retry')}
      </Text>
    </Pressable>
  );
  const renderSession = (item: Session, inSheet = false) => {
    const lifted = isStrength(item);
    const small = compact && !inSheet;
    const start = isToday && item.kind === 'routine' && !item.done;
    const key = item.kind === 'routine' ? item.entryId : item.id;
    const label = [
      start ? t('startScheduledWorkout') : lifted ? strength : running,
      item.title,
      item.detail,
      item.done && t('scheduledDoneBadge'),
    ]
      .filter(Boolean)
      .join(', ');
    const icon = (
      <Icon
        name={lifted ? 'dumbbell' : 'runner'}
        color={lifted ? c.azure : c.accent}
        size={small ? 14 : 18}
      />
    );
    const suffix = multipleRoutines ? '-' + key : '';
    const indicator = item.done ? (
      <View
        testID={
          !inSheet && isToday && item.kind === 'routine'
            ? 'training-scheduled-done-badge' + suffix
            : undefined
        }
        style={s.done}
      >
        <Icon name="check" size={16} color={c.success} />
        {!small && (
          <Text style={[s.meta, { color: c.success }]} numberOfLines={1}>
            {t('scheduledDoneBadge')}
          </Text>
        )}
      </View>
    ) : (
      <Icon name="chevron-right" size={small ? 14 : 17} color={c.muted} />
    );
    const testID = start
      ? 'training-start-scheduled' + suffix
      : item.kind === 'plan'
        ? 'training-week-run-' + item.id
        : 'training-week-' +
          item.kind +
          '-' +
          (item.kind === 'routine' && multipleRoutines ? key : item.id);
    return (
      <Pressable
        key={item.kind + key}
        testID={inSheet ? 'sheet-' + testID : testID}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        accessibilityLabel={label}
        disabled={busy}
        onPress={() => open(item)}
        style={({ pressed }) => [
          s.item,
          inSheet ? s.sheetItem : s.slot,
          small && [s.compact, { backgroundColor: c.raised }],
          { opacity: busy ? 0.55 : pressed ? 0.7 : 1 },
        ]}
      >
        {!small && <View style={iconTile(c, 32)}>{icon}</View>}
        <View style={s.space}>
          <Text
            style={[s.name, small && s.compactName, { color: c.text }]}
            adjustsFontSizeToFit={small}
            minimumFontScale={0.86}
            numberOfLines={inSheet ? undefined : 1}
          >
            {item.title}
          </Text>
          <View style={s.subtitle}>
            {small && icon}
            <Text
              style={[s.detail, small && s.space, { color: c.muted }]}
              numberOfLines={inSheet ? undefined : 1}
            >
              {small ? (item.shortDetail ?? strength) : item.detail}
            </Text>
            {small && indicator}
          </View>
        </View>
        {!small && indicator}
      </Pressable>
    );
  };
  const formattedDate = isToday
    ? `${t('today')} · ${dateTitle}`
    : dateTitle.charAt(0).toUpperCase() + dateTitle.slice(1);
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
                    ...(selected ? ctaShadow(c) : null),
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
                <SessionDots
                  strength={liftCount}
                  runs={runCount}
                  selected={selected}
                />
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
        <View style={s.agendaHeading}>
          <Text
            style={[s.dateTitle, { color: c.muted }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {scheduledToday && items.length === 1
              ? t('scheduledTodayTitle')
              : formattedDate}
          </Text>
          {hasMore ? (
            <Pressable
              testID="training-week-all"
              accessibilityRole="button"
              accessibilityLabel={
                tMineral(locale, 'mineral.train.viewAll') +
                ' · ' +
                sessionCount(items.length, locale)
              }
              hitSlop={6}
              onPress={() => setExpandedDay(day)}
              style={s.more}
            >
              <Text style={[s.meta, { color: c.accent }]} numberOfLines={1}>
                {tMineral(locale, 'mineral.train.viewAll')} ({items.length})
              </Text>
              <Icon name="chevron-right" color={c.accent} size={14} />
            </Pressable>
          ) : failure && items.length > 0 ? (
            retry
          ) : null}
        </View>
        <View testID="training-week-sessions" style={{ height: rowHeight }}>
          <View style={s.sessionList}>
            {items.length > 0 ? (
              items.slice(0, 2).map((item) => renderSession(item))
            ) : failure ? (
              retry
            ) : (
              <Text style={[s.empty, { color: c.muted }]} numberOfLines={1}>
                {loading
                  ? t('loading')
                  : fr
                    ? 'Aucune séance prévue'
                    : 'No sessions scheduled'}
              </Text>
            )}
          </View>
        </View>
      </View>
      {expandedDay === day && (
        <Sheet
          title={formattedDate}
          visible
          onClose={() => setExpandedDay(null)}
        >
          {items.map((item) => renderSession(item, true))}
          {failure && retry}
        </Sheet>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    paddingHorizontal: 15,
    paddingTop: 10,
    paddingBottom: 10,
    gap: 10,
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
    fontWeight: '800',
    borderRadius: radius.pill,
    overflow: 'hidden',
    paddingVertical: 4,
    paddingHorizontal: 10,
    marginLeft: 8,
  },
  space: { flex: 1 },
  week: { gap: 3, flexDirection: 'row', marginHorizontal: -2 },
  day: {
    flex: 1,
    minWidth: 0,
    gap: 3,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: radius.lg,
  },
  weekday: { fontSize: 12, fontWeight: '700' },
  disc: {
    width: 31,
    height: 31,
    borderRadius: 16,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: { fontSize: 15, fontWeight: '800' },
  agenda: {
    paddingHorizontal: 3,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 6,
    gap: 4,
  },
  agendaHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  more: { flexDirection: 'row', gap: 2, alignItems: 'center' },
  dateTitle: {
    flex: 1,
    minHeight: 16,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  sessionList: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  slot: { flex: 1, height: '100%', minWidth: 0 },
  sheetItem: { minHeight: 52, paddingVertical: 6 },
  compact: { paddingHorizontal: 8, gap: 4, borderRadius: radius.sm },
  compactName: { fontSize: 14 },
  subtitle: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  item: {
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
  detail: { flexShrink: 1, fontSize: 12, fontWeight: '500', lineHeight: 16 },
  meta: { fontSize: 12, lineHeight: 16, fontWeight: '600' },
  done: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  empty: { fontSize: 14, lineHeight: 20 },
});
