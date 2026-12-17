import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import type { Program, Routine } from '../../types/entities';
import { useQueryClient } from '@tanstack/react-query';
import { MenuRow, Sheet } from '../../components/mobile';
import { Button, Label } from '../../components/ui';
import { useAction } from '../../hooks/useAction';
import { useProgramWeek } from '../../hooks/usePrograms';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { getWeekDates } from '../nutrition/diaryOperations';
import { weekdayForDate, type WeeklyEntry } from './week';

function PlanChoice({
  entry,
  routine,
  selected,
  disabled,
  onSelect,
}: {
  entry?: WeeklyEntry;
  routine?: Routine;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const workout = entry?.routine ?? routine;
  const label = workout?.name ?? tMineral(locale, 'mineral.week.clear');
  return (
    <Pressable
      testID={
        entry
          ? 'program-choice-' + entry.item.id
          : routine
            ? 'schedule-routine-' + routine.id
            : 'program-choice-rest'
      }
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={
        entry ? [entry.program.name, label].join(' · ') : label
      }
      onPress={onSelect}
      disabled={disabled}
      style={({ pressed }) => [
        s.choice,
        {
          backgroundColor: selected ? c.soft : 'transparent',
          opacity: pressed ? 0.66 : 1,
        },
      ]}
    >
      <Icon
        name={workout ? 'dumbbell' : 'moon'}
        size={20}
        color={selected ? c.accent : c.muted}
      />
      <Text style={[s.choiceName, { color: selected ? c.accent : c.text }]}>
        {label}
      </Text>
      <View
        style={[
          s.radio,
          {
            backgroundColor: selected ? c.primary : 'transparent',
            borderColor: selected ? c.primary : c.border,
          },
        ]}
      >
        {selected && <Icon name="check" size={15} color={c.onPrimary} />}
      </View>
    </Pressable>
  );
}

export function WeeklyPlan({
  initialDay,
  programId,
  isFocused = true,
  library,
  disabled = false,
}: {
  initialDay?: number;
  programId?: string;
  isFocused?: boolean;
  library?: { programs: Program[]; routines: Routine[] };
  disabled?: boolean;
}) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const t = useTranslation();
  const { resolvedToday } = useDiaryDates();
  const { data, programs, isError, refetch } = useProgramWeek(
    programId ? { programId } : true,
  );
  const [open, setOpen] = useState(!programId);
  if (programId && !isFocused && open) setOpen(false);
  const [day, setDay] = useState<number | null>(initialDay ?? null);
  const [unlinked, setUnlinked] = useState<Routine | null>(null);
  const client = useQueryClient();
  const { run, pending, error, clearError } = useAction([
    ['programs'],
    ['today'],
    ['nutrition', 'goal'],
  ]);
  if (!data)
    return isError ? (
      <Button title={t('retry')} secondary onPress={() => void refetch()} />
    ) : null;
  const options = programId
    ? data.filter((row) => row.program.id === programId)
    : data;
  if (!options.length && !library?.routines.length) return null;
  const linked = new Set(options.map((row) => row.routine.id));
  const available = library?.routines.filter((r) => !linked.has(r.id)) ?? [];
  const groups = library?.programs ?? [];
  const onlyGroup = groups.length === 1 ? groups[0] : undefined;
  const names = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    timeZone: 'UTC',
  });
  const days = getWeekDates(resolvedToday).map((date, index) => {
    const name = names.format(new Date(date + 'T12:00:00Z'));
    return {
      id: index + 1,
      label: name.charAt(0).toUpperCase() + name.slice(1),
      entry: data.find((row) => row.weekdays.includes(index + 1)),
    };
  });
  const today = weekdayForDate(resolvedToday);
  const selected = day === null ? undefined : days[day - 1];
  const close = () => {
    if (!pending) {
      setDay(null);
      setUnlinked(null);
      clearError();
    }
  };
  const locked = disabled || pending;
  async function choose(entryId: string | null) {
    if (day === null || locked) return;
    if ((selected?.entry?.item.id ?? null) === entryId) {
      close();
      return;
    }
    if (
      await run(() => programs.assignDay(day, entryId, programId), 'assign-day')
    )
      setDay(null);
  }
  async function schedule(routine: Routine, group?: Program) {
    if (day === null || locked) return;
    if (!group && groups.length > 1) {
      setUnlinked(routine);
      return;
    }
    const destination = group ?? onlyGroup;
    const saved = await run(
      () =>
        programs.scheduleRoutine(
          day,
          routine.id,
          destination
            ? { programId: destination.id }
            : {
                newProgramName: tMineral(locale, 'mineral.week.title'),
              },
        ),
      'assign-day',
    );
    if (saved) {
      setDay(null);
      setUnlinked(null);
    } else {
      // Another device may have changed the list while the picker was open.
      setUnlinked(null);
      await client.invalidateQueries({ queryKey: ['programs'] });
    }
  }
  const heading = (
    <>
      <Icon name="calendar-days" color={c.accent} size={21} />
      <Text style={[s.title, { color: c.text }]}>
        {tMineral(
          locale,
          programId ? 'mineral.week.plan' : 'mineral.week.title',
        )}
      </Text>
    </>
  );
  return (
    <View style={[panel(c), s.card]}>
      {programId ? (
        <Pressable
          testID="program-week-toggle"
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          style={s.heading}
          onPress={() => setOpen(!open)}
        >
          {heading}
          <Icon
            name={open ? 'chevron-down' : 'chevron-right'}
            color={c.accent}
            size={18}
          />
        </Pressable>
      ) : (
        <View style={s.heading}>{heading}</View>
      )}
      {open && (
        <>
          <Text style={[s.hint, { color: c.muted }]}>
            {tMineral(locale, 'mineral.week.hint')}
          </Text>
          {days.some((d) => d.entry) && (
            <View style={s.shiftRow}>
              <Pressable
                testID="program-shift-plus-one"
                accessibilityRole="button"
                accessibilityLabel={t('shiftSchedulePlusOne')}
                accessibilityState={{ disabled: locked }}
                disabled={locked}
                onPress={() => {
                  void run(
                    () =>
                      programs.shiftWeeklySchedule(
                        1,
                        programId ? { programId } : undefined,
                      ),
                    'shift-week',
                  );
                }}
                style={({ pressed }) => [
                  s.shiftButton,
                  {
                    backgroundColor: c.soft,
                    borderColor: c.border,
                    opacity: locked ? 0.45 : pressed ? 0.72 : 1,
                  },
                ]}
              >
                <Icon name="arrow-right" color={c.accent} size={15} />
                <Text style={[s.shiftText, { color: c.accent }]}>
                  {t('shiftSchedulePlusOne')}
                </Text>
              </Pressable>
            </View>
          )}
          {days.map(({ id, label, entry }) => {
            const active = id === today;
            const title =
              entry?.routine.name ?? tMineral(locale, 'mineral.week.rest');
            return (
              <Pressable
                key={id}
                testID={'program-day-' + id}
                accessibilityLabel={[
                  label,
                  active ? t('today') : null,
                  title,
                  entry?.program.name,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                accessibilityRole="button"
                disabled={locked}
                onPress={() => setDay(id)}
                style={({ pressed }) => [
                  s.day,
                  { borderColor: c.border, opacity: pressed ? 0.6 : 1 },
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
                    {label.slice(0, 3)}
                  </Text>
                </View>
                <View style={s.workout}>
                  <Text
                    style={[
                      s.name,
                      entry
                        ? { color: c.text }
                        : { color: c.muted, fontWeight: '500' },
                    ]}
                    numberOfLines={2}
                  >
                    {title}
                  </Text>
                  {entry && (programId || groups.length > 1) && (
                    <Text
                      numberOfLines={1}
                      style={[s.program, { color: c.muted }]}
                    >
                      {entry.program.name}
                    </Text>
                  )}
                </View>
                <Icon
                  name={entry ? 'chevron-right' : 'plus'}
                  size={19}
                  color={entry ? c.muted : c.accent}
                />
              </Pressable>
            );
          })}
        </>
      )}
      <Sheet visible={!!selected} title={selected?.label ?? ''} onClose={close}>
        {initialDay && (
          <Label muted>
            {locale === 'fr'
              ? 'Ce choix s’applique chaque semaine à la musculation.'
              : 'This strength schedule repeats every week.'}
          </Label>
        )}
        {error && <Label>{tMineral(locale, 'mineral.week.retry')}</Label>}
        {unlinked ? (
          <>
            <Label>
              {tMineral(locale, 'mineral.week.chooseGroup').replace(
                '{name}',
                () => unlinked.name,
              )}
            </Label>
            {groups.map((group) => (
              <MenuRow
                key={group.id}
                label={group.name}
                icon="calendar-days"
                disabled={locked}
                onPress={() => void schedule(unlinked, group)}
              />
            ))}
            <Button
              title={tMineral(locale, 'mineral.week.change')}
              secondary
              disabled={locked}
              onPress={() => setUnlinked(null)}
            />
          </>
        ) : (
          <>
            {selected?.entry &&
              programId &&
              selected.entry.program.id !== programId && (
                <Label muted>
                  {selected.entry.program.name} · {selected.entry.routine.name}
                  {'\n'}
                  {tMineral(locale, 'mineral.week.current')}
                </Label>
              )}
            <PlanChoice
              selected={!selected?.entry}
              disabled={locked}
              onSelect={() => void choose(null)}
            />
            {options.map((entry, i) => (
              <View key={entry.item.id} style={s.option}>
                {options[i - 1]?.program.id !== entry.program.id && (
                  <Text
                    accessibilityRole="header"
                    style={[s.programTitle, { color: c.muted }]}
                  >
                    {entry.program.name}
                  </Text>
                )}
                <PlanChoice
                  entry={entry}
                  selected={selected?.entry?.item.id === entry.item.id}
                  disabled={locked}
                  onSelect={() => void choose(entry.item.id)}
                />
              </View>
            ))}
            {!!available.length && (
              <View style={s.option}>
                <Text
                  accessibilityRole="header"
                  style={[s.programTitle, { color: c.muted }]}
                >
                  {onlyGroup
                    ? tMineral(locale, 'mineral.week.addTo').replace(
                        '{name}',
                        () => onlyGroup.name,
                      )
                    : options.length
                      ? tMineral(locale, 'mineral.week.other')
                      : t('routines')}
                </Text>
                {groups.length === 0 && (
                  <Text style={[s.note, { color: c.muted }]}>
                    {tMineral(locale, 'mineral.week.newGroup')}
                  </Text>
                )}
                {available.map((routine) =>
                  groups.length > 1 ? (
                    <MenuRow
                      key={routine.id}
                      label={routine.name}
                      icon="dumbbell"
                      testID={'schedule-routine-' + routine.id}
                      disabled={locked}
                      onPress={() => void schedule(routine)}
                    />
                  ) : (
                    <PlanChoice
                      key={routine.id}
                      routine={routine}
                      selected={false}
                      disabled={locked}
                      onSelect={() => void schedule(routine)}
                    />
                  ),
                )}
              </View>
            )}
          </>
        )}
      </Sheet>
    </View>
  );
}

const s = StyleSheet.create({
  card: { paddingHorizontal: 16, paddingVertical: 9 },
  heading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    minHeight: 44,
  },
  title: { fontSize: 19, letterSpacing: -0.55, fontWeight: '800', flex: 1 },
  hint: { fontSize: 13, lineHeight: 19, fontWeight: '500', marginBottom: 13 },
  shiftRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    marginBottom: 10,
  },
  shiftButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  shiftText: {
    fontSize: 13,
    fontWeight: '700',
  },
  day: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    minHeight: 53,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  dayBadge: {
    width: 52,
    minHeight: 33,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
  },
  dayName: { fontSize: 14, fontWeight: '700' },
  workout: { flex: 1, gap: 2 },
  name: { fontSize: 15, fontWeight: '700', letterSpacing: -0.24 },
  program: { fontWeight: '500', fontSize: 12 },
  choice: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    gap: 12,
  },
  choiceName: { fontSize: 16, fontWeight: '700', flex: 1 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
  },
  programTitle: {
    fontSize: 14,
    fontWeight: '700',
    paddingHorizontal: 10,
    marginTop: 8,
  },
  note: { fontSize: 13, lineHeight: 18, paddingHorizontal: 10 },
  option: { gap: 6 },
});
