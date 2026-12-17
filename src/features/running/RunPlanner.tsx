import { useMemo, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button } from '../../components/ui';
import { iconTile, panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { ActivityEntry } from '../../types/healthProgress';
import { MonthCalendar } from '../history/HistoryCalendar';
import { displayDay } from '../history/dates';
import { getWeekDates, shiftDiaryDate } from '../nutrition/diaryOperations';
import { shortWeekdays, weekdayForDate } from '../programs/week';
import { BrandPhoto } from '../../components/BrandArt';
import {
  kinds,
  preset,
  planSummary,
  plansForDates,
  upcomingPlan,
  type RunSchedule,
  type Locale,
  type RunPlan,
  type RunWorkout,
  type RunTemplate,
  type RunKind,
} from './runPlan';
import type { RunUnit } from './runStats';

export function RunBadge({ kind }: { kind: RunKind }) {
  const c = useTheme();
  return (
    <View style={iconTile(c)}>
      <Icon
        name={
          (
            {
              easy: 'runner',
              interval: 'zap',
              long: 'timer',
              tempo: 'pace',
            } as const
          )[kind]
        }
        color={c.accent}
        size={22}
      />
    </View>
  );
}
type Props = { unit: RunUnit; locale: Locale };
function RunRow({
  workout,
  locale,
  unit,
  onPress,
  date,
  done,
  weekdays,
  action,
  testID,
}: {
  workout: RunWorkout;
  onPress: () => void;
  date?: string;
  done?: boolean;
  weekdays?: string;
  action?: () => void;
  testID?: string;
} & Props) {
  const c = useTheme();
  const text = planSummary(workout, unit, locale);
  const label = date
    ? displayDay(date, locale, {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
      })
    : undefined;
  return (
    <View style={[s.item, { borderTopColor: c.border }]}>
      <Pressable
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={[
          label,
          weekdays,
          workout.title,
          text,
          done ? (locale === 'fr' ? 'Terminée' : 'Completed') : null,
        ]
          .filter(Boolean)
          .join(', ')}
        style={({ pressed }) => [s.link, { opacity: pressed ? 0.68 : 1 }]}
      >
        <RunBadge kind={workout.kind} />
        <View style={s.grow}>
          {weekdays && (
            <Text style={[s.kicker, { color: c.accent }]}>{weekdays}</Text>
          )}
          {label && (
            <Text style={[s.kicker, { color: done ? c.success : c.accent }]}>
              {label}
              {done ? (locale === 'fr' ? ' · Terminée' : ' · Done') : ''}
            </Text>
          )}
          <Text style={[s.name, { color: c.text }]} numberOfLines={2}>
            {workout.title}
          </Text>
          <Text style={[s.detail, { color: c.muted }]}>{text}</Text>
        </View>
        {!action && (
          <Icon
            name={done ? 'check' : 'chevron-right'}
            color={done ? c.success : c.muted}
            size={18}
          />
        )}
      </Pressable>
      {action && (
        <IconButton
          testID={
            'id' in workout
              ? 'run-week-pick-' + workout.id
              : 'run-preset-' + workout.kind
          }
          name={'id' in workout ? 'calendar-days' : 'plus'}
          color={c.accent}
          label={
            ('id' in workout
              ? locale === 'fr'
                ? 'Planifier '
                : 'Schedule '
              : locale === 'fr'
                ? 'Créer une séance · '
                : 'Create session · ') + workout.title
          }
          onPress={action}
        />
      )}
    </View>
  );
}

export function RunPlanner({
  locale,
  unit,
  today,
  anchor,
  changeWeek,
  schedule,
  completed,
  strength,
  onAdd,
  onCreate,
  onOpen,
}: Props & {
  today: string;
  anchor: string;
  changeWeek: (day: string) => void;
  schedule: RunSchedule;
  completed: Map<string, ActivityEntry>;
  strength: Map<number, string>;
  onAdd: (day: string) => void;
  onCreate: () => void;
  onOpen: (plan: RunPlan) => void;
}) {
  const c = useTheme(),
    fr = locale === 'fr';
  const [month, setMonth] = useState<string | null>(null);
  const week = useMemo(() => getWeekDates(anchor), [anchor]);
  const monday = week[0]!,
    sunday = week[6]!;
  const thisWeek = useMemo(
    () => plansForDates(schedule, week),
    [schedule, week],
  );
  const upcoming = useMemo(
    () => upcomingPlan(schedule, today, completed),
    [schedule, today, completed],
  );
  const weekdayNames = useMemo(() => shortWeekdays(locale), [locale]);
  const isToday = upcoming?.date === today;
  const current = week.includes(today);
  const first = displayDay(monday, locale, {
    day: 'numeric',
    month: monday.slice(0, 7) === sunday.slice(0, 7) ? undefined : 'short',
  });
  const last = displayDay(sunday, locale, {
    day: 'numeric',
    month: 'short',
    year: sunday.slice(0, 4) !== today.slice(0, 4) ? 'numeric' : undefined,
  });
  const kicker = isToday
    ? fr
      ? 'Aujourd’hui'
      : 'Today'
    : fr
      ? 'Prochaine sortie'
      : 'Next run';
  const title =
    upcoming?.title ??
    (schedule.plans.length || completed.size
      ? fr
        ? 'Prochaine sortie'
        : 'Next run'
      : fr
        ? 'Ma première sortie'
        : 'My first run');
  const noTemplates = !schedule.templates.length;
  const action = upcoming
    ? isToday
      ? fr
        ? 'Voir la séance'
        : 'View session'
      : fr
        ? 'Voir la sortie'
        : 'View run'
    : noTemplates
      ? fr
        ? 'Créer une séance'
        : 'Create session'
      : fr
        ? 'Planifier'
        : 'Schedule';
  const suggested = current ? today : anchor;
  return (
    <>
      <View style={[s.hero, panel(c)]}>
        <View style={s.illustration} pointerEvents="none">
          <BrandPhoto
            scene="run"
            width="100%"
            style={{
              height: '100%',
              borderRadius: radius.md,
              aspectRatio: undefined,
            }}
          />
        </View>
        <View style={s.intro}>
          {upcoming && (
            <View style={s.kickerRow}>
              <Icon name="calendar-days" color={c.accent} size={16} />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[s.kicker, { color: c.accent, flexShrink: 1 }]}
              >
                {kicker}
              </Text>
            </View>
          )}
          <Text
            numberOfLines={3}
            adjustsFontSizeToFit
            style={[s.title, { color: c.text }]}
          >
            {title}
          </Text>
          {upcoming && (
            <Text style={[s.detail, { color: c.muted }]}>
              {!isToday
                ? displayDay(upcoming.date, locale, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short',
                  }) + ' · '
                : ''}
              {planSummary(upcoming, unit, locale)}
            </Text>
          )}
          <Pressable
            testID="run-hero"
            accessibilityRole="button"
            accessibilityLabel={action}
            onPress={() => {
              if (upcoming) return onOpen(upcoming);
              if (noTemplates) return onCreate();
              onAdd(suggested);
            }}
            style={({ pressed }) => [
              s.cta,
              { backgroundColor: c.primary, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Icon
              name={upcoming ? 'arrow-right' : 'plus'}
              size={18}
              color={c.onPrimary}
            />
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[s.buttonText, { color: c.onPrimary }]}
            >
              {action}
            </Text>
          </Pressable>
        </View>
      </View>
      <View style={[s.card, panel(c)]}>
        <View style={s.headingRow}>
          <Text
            accessibilityRole="header"
            style={[s.heading, { color: c.text }]}
          >
            {fr ? 'Mon planning' : 'My schedule'}
          </Text>
          {!current && (
            <Pressable
              onPress={() => changeWeek(today)}
              style={s.center}
              accessibilityRole="button"
            >
              <Text style={[s.kicker, { color: c.accent }]}>
                {fr ? 'Aujourd’hui' : 'Today'}
              </Text>
            </Pressable>
          )}
        </View>
        <View style={s.calendar}>
          <IconButton
            testID="run-previous-week"
            name="arrow-left"
            color={c.accent}
            label={fr ? 'Semaine précédente' : 'Previous week'}
            onPress={() => changeWeek(shiftDiaryDate(monday, -7))}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => setMonth(anchor)}
            accessibilityLabel={fr ? 'Changer de semaine' : 'Choose week'}
            style={s.range}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[s.name, { color: c.text, flexShrink: 1 }]}
            >
              {first} – {last}
            </Text>
            <Icon name="chevron-down" size={16} color={c.muted} />
          </Pressable>
          <IconButton
            testID="run-next-week"
            name="arrow-right"
            color={c.accent}
            label={fr ? 'Semaine suivante' : 'Next week'}
            onPress={() => changeWeek(shiftDiaryDate(monday, 7))}
          />
        </View>
        <Text style={[s.hint, { color: c.muted }]}>
          {fr
            ? 'Choisis un jour pour y planifier une ou plusieurs séances par semaine.'
            : 'Choose a day to schedule one or more weekly runs.'}
        </Text>
        {week.map((date, index) => {
          const sessions = thisWeek.filter((p) => p.date === date);
          const weekly = sessions.find((p) => p.weeklyId);
          const extra = sessions.filter((p) => p !== weekly);
          const sameDay = strength.get(weekdayForDate(date));
          const active = date === today;
          const dayName = displayDay(date, locale, { dateStyle: 'full' });
          const rest = sameDay
            ? fr
              ? 'Pas de course'
              : 'No run'
            : fr
              ? 'Jour de repos'
              : 'Rest day';
          const title =
            weekly?.title ??
            (extra.length ? (fr ? 'Sortie ponctuelle' : 'One-off run') : rest);
          const see = fr ? 'Voir' : 'View';
          const done = weekly && completed.has(weekly.id);
          return (
            <View key={date} style={[s.dayBlock, { borderTopColor: c.border }]}>
              <View style={s.dayLine}>
                <Pressable
                  testID={'run-day-' + date}
                  accessibilityRole="button"
                  accessibilityLabel={[
                    dayName,
                    active && (fr ? 'Aujourd’hui' : 'Today'),
                    title,
                    sameDay,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  accessibilityHint={
                    fr
                      ? 'Choisir les séances de ce jour'
                      : 'Choose sessions for this weekday'
                  }
                  onPress={() => onAdd(date)}
                  style={({ pressed }) => [
                    s.dayChoice,
                    { opacity: pressed ? 0.65 : 1 },
                  ]}
                >
                  <View
                    style={[
                      s.dayBadge,
                      { backgroundColor: active ? c.primary : c.soft },
                    ]}
                  >
                    <Text
                      style={[
                        s.dayName,
                        { color: active ? c.onPrimary : c.accent },
                      ]}
                    >
                      {weekdayNames[index]} {Number(date.slice(-2))}
                    </Text>
                  </View>
                  <View style={s.grow}>
                    <Text
                      style={[
                        s.dayTitle,
                        {
                          color: weekly ? c.text : c.muted,
                          fontWeight: weekly ? '700' : '500',
                        },
                      ]}
                      numberOfLines={2}
                    >
                      {title}
                    </Text>
                    {weekly && (
                      <Text
                        style={[s.meta, { color: done ? c.success : c.muted }]}
                      >
                        {done
                          ? fr
                            ? 'Terminée'
                            : 'Done'
                          : planSummary(weekly, unit, locale)}
                      </Text>
                    )}
                    {sameDay && (
                      <View style={s.strength}>
                        <Icon name="dumbbell" size={13} color={c.azure} />
                        <Text
                          style={[s.meta, { color: c.muted, flexShrink: 1 }]}
                        >
                          {sameDay}
                        </Text>
                      </View>
                    )}
                  </View>
                  {!weekly && <Icon name="plus" size={18} color={c.accent} />}
                </Pressable>
                {weekly && (
                  <Pressable
                    testID={'run-view-' + date}
                    accessibilityRole="button"
                    accessibilityLabel={see + ' · ' + weekly.title}
                    onPress={() => onOpen(weekly)}
                    style={({ pressed }) => [
                      s.see,
                      { opacity: pressed ? 0.65 : 1 },
                    ]}
                  >
                    <Text
                      style={[
                        s.seeText,
                        { color: c.accent, backgroundColor: c.soft },
                      ]}
                    >
                      {see}
                    </Text>
                  </Pressable>
                )}
              </View>
              {extra.map((p) => (
                <RunRow
                  key={p.id}
                  testID={'run-view-' + date + '-' + p.id}
                  workout={p}
                  locale={locale}
                  unit={unit}
                  done={completed.has(p.id)}
                  onPress={() => onOpen(p)}
                />
              ))}
            </View>
          );
        })}
      </View>
      {!!month && (
        <Sheet
          visible
          title={fr ? 'Mon planning' : 'My schedule'}
          onClose={() => setMonth(null)}
        >
          <MonthCalendar
            month={month}
            locale={locale}
            selectedDay={anchor}
            range={null}
            onMonth={setMonth}
            onDay={(day) => {
              setMonth(null);
              changeWeek(day);
            }}
          />
        </Sheet>
      )}
    </>
  );
}

export function RunLibrary({
  locale,
  unit,
  templates,
  days,
  onPreset,
  onUse,
  onEdit,
  onCreate,
}: Props & {
  templates: RunTemplate[];
  days: { date: string; selected: RunTemplate[] }[];
  onPreset: (workout: RunWorkout) => void;
  onUse: (workout: RunTemplate) => void;
  onEdit: (t: RunTemplate) => void;
  onCreate: () => void;
}) {
  const c = useTheme(),
    fr = locale === 'fr';
  return (
    <>
      <View style={[s.card, panel(c)]}>
        <Text style={[s.heading, { color: c.text, marginBottom: 12 }]}>
          {fr ? 'Mes séances' : 'My sessions'}
        </Text>
        {templates.map((t) => (
          <RunRow
            key={t.id}
            locale={locale}
            unit={unit}
            workout={t}
            weekdays={days
              .filter((day) => day.selected.some((item) => item.id === t.id))
              .map((day) =>
                displayDay(day.date, locale, { weekday: 'short' }).replace(
                  /\.$/,
                  '',
                ),
              )
              .join(' · ')}
            onPress={() => onEdit(t)}
            action={() => onUse(t)}
          />
        ))}
        {!templates.length && (
          <Text style={[s.detail, { color: c.muted, marginBottom: 14 }]}>
            {fr
              ? 'Crée une séance et réutilise-la dans ton planning.'
              : 'Save a session to schedule it again anytime.'}
          </Text>
        )}
        <Button
          testID="run-library-create"
          title={fr ? 'Créer une séance' : 'Create session'}
          onPress={onCreate}
        />
      </View>
      <View style={[s.card, panel(c)]}>
        <Text style={[s.heading, { color: c.text, marginBottom: 12 }]}>
          {fr ? 'Modèles de course' : 'Run templates'}
        </Text>
        {kinds.map((k) => {
          const w = preset(k, locale);
          return (
            <RunRow
              key={k}
              locale={locale}
              unit={unit}
              workout={w}
              onPress={() => onPreset(w)}
              action={() => onPreset(w)}
            />
          );
        })}
      </View>
    </>
  );
}
const s = StyleSheet.create({
  hero: {
    overflow: 'hidden',
    paddingHorizontal: 18,
    paddingVertical: 19,
    minHeight: 175,
    justifyContent: 'center',
  },
  illustration: {
    position: 'absolute',
    right: '3%',
    width: '41%',
    aspectRatio: 1,
    maxWidth: 154,
  },
  intro: { width: '56%', gap: 7, alignItems: 'flex-start' },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kicker: { fontSize: 13, fontWeight: '700', letterSpacing: -0.25 },
  title: {
    fontSize: 25,
    lineHeight: 29,
    fontWeight: '800',
    letterSpacing: -0.85,
  },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.md,
    paddingHorizontal: 15,
    marginTop: 5,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  card: { padding: 16 },
  headingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  heading: {
    flexShrink: 1,
    fontSize: 19,
    letterSpacing: -0.65,
    fontWeight: '800',
  },
  center: { minHeight: 40, justifyContent: 'center' },
  calendar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: -6,
    marginTop: 9,
  },
  range: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dayBlock: { borderTopWidth: StyleSheet.hairlineWidth },
  dayLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dayChoice: {
    minHeight: 55,
    paddingVertical: 9,
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  dayBadge: {
    width: 58,
    minHeight: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  dayName: { fontSize: 13, fontWeight: '700', letterSpacing: -0.3 },
  dayTitle: { fontSize: 15, letterSpacing: -0.25 },
  meta: { fontWeight: '500', fontSize: 12, lineHeight: 17 },
  strength: { flexDirection: 'row', gap: 5, alignItems: 'center' },
  see: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  seeText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: radius.sm,
  },
  hint: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
    paddingTop: 4,
    paddingBottom: 11,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
  },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
    paddingVertical: 15,
  },
  grow: { flex: 1, gap: 3 },
  name: { fontSize: 16, fontWeight: '700', letterSpacing: -0.4 },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});
