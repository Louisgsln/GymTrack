import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button, Field, Label } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import { fontFace } from '../../theme/typography';
import { MonthCalendar } from '../history/HistoryCalendar';
import { displayDay } from '../history/dates';
import { shiftDiaryDate } from '../nutrition/diaryOperations';
import { weekdayForDate } from '../programs/week';
import type { ScheduleChange } from '../../services/running';
import {
  decimalInput,
  kinds,
  kindName,
  parseTime,
  preset,
  workoutSchema,
  planSummary,
  plansForDates,
  type Locale,
  type RunKind,
  type RunWorkout,
  type RunSchedule,
} from './runPlan';
import { metersPerUnit, type RunUnit } from './runStats';

export type EditorDraft = {
  template?: boolean;
  assign?: boolean;
  id?: string;
  date: string;
  workout?: RunWorkout;
};
type Time = { minutes: string; seconds: string };
const time = (n: number): Time => ({
  minutes: String(Math.floor(n / 60)),
  seconds: String(Math.round(n) % 60).padStart(2, '0'),
});
const seconds = (value: Time) => parseTime(value.minutes, value.seconds);
function inputValues(w: RunWorkout, unit: RunUnit, locale: Locale) {
  const pace = w.pace
    ? time(Math.round((w.pace * metersPerUnit(unit)) / 1000))
    : { minutes: '', seconds: '' };
  return {
    kind: w.kind,
    title: w.title,
    mode: 'meters' in w.target ? ('distance' as const) : ('duration' as const),
    duration: time('seconds' in w.target ? w.target.seconds : 1800),
    distance:
      'meters' in w.target
        ? (w.target.meters / metersPerUnit(unit)).toLocaleString(locale, {
            maximumFractionDigits: 4,
            useGrouping: false,
          })
        : w.kind === 'interval'
          ? unit === 'km'
            ? locale === 'fr'
              ? '0,4'
              : '0.4'
            : locale === 'fr'
              ? '0,25'
              : '0.25'
          : '5',
    repeats: w.repeats,
    recovery: time(w.recovery),
    warmup: time(w.warmup),
    cooldown: time(w.cooldown),
    pace,
    note: w.note ?? '',
  };
}
function TimeInput({
  value,
  label,
  onChange,
  optional = false,
}: {
  value: Time;
  label: string;
  onChange: (t: Time) => void;
  optional?: boolean;
}) {
  const c = useTheme();
  return (
    <View style={s.row}>
      <Text style={[s.label, { color: c.text }]}>{label}</Text>
      {(['minutes', 'seconds'] as const).map((field) => {
        const suffix = field === 'minutes' ? 'min' : 's';
        return (
          <View style={[s.inputBox, { backgroundColor: c.raised }]} key={field}>
            <TextInput
              testID={'run-' + label + '-' + field}
              accessibilityLabel={label + ' (' + suffix + ')'}
              value={value[field]}
              selectTextOnFocus
              keyboardType="number-pad"
              placeholder={optional ? '–' : '0'}
              placeholderTextColor={c.muted}
              maxLength={field === 'minutes' ? 4 : 2}
              onChangeText={(text) => onChange({ ...value, [field]: text })}
              style={[s.input, { color: c.text }]}
            />
            <Text style={[s.small, { color: c.muted }]}>{suffix}</Text>
          </View>
        );
      })}
    </View>
  );
}
function Counter({
  label,
  n,
  onChange,
  min,
  max,
}: {
  label: string;
  n: number;
  onChange: (n: number) => void;
  min: number;
  max: number;
}) {
  const c = useTheme();
  return (
    <View style={s.row}>
      <Text style={[s.label, { color: c.text }]}>{label}</Text>
      <View style={[s.row, { backgroundColor: c.raised, borderRadius: 14 }]}>
        <IconButton
          name="minus"
          size={17}
          color={c.accent}
          label={label + ' −'}
          disabled={n <= min}
          onPress={() => onChange(n - 1)}
        />
        <Text style={[s.count, { color: c.text }]}>{n}</Text>
        <IconButton
          name="plus"
          size={17}
          color={c.accent}
          label={label + ' +'}
          disabled={n >= max}
          onPress={() => onChange(n + 1)}
        />
      </View>
    </View>
  );
}
export function RunEditor({
  draft,
  schedule,
  today,
  locale,
  unit,
  strength,
  onClose,
  onSave,
}: {
  draft: EditorDraft;
  schedule: RunSchedule;
  today: string;
  locale: Locale;
  unit: RunUnit;
  strength: Map<number, string>;
  onClose: () => void;
  onSave: (change: ScheduleChange) => Promise<void>;
}) {
  const c = useTheme(),
    fr = locale === 'fr',
    template = !!draft.template;
  const [values, set] = useState(() =>
    inputValues(draft.workout ?? preset('easy', locale), unit, locale),
  );
  const [date, setDate] = useState(draft.date);
  const [month, setMonth] = useState<string | null>(null);
  const [weeks, setWeeks] = useState(1);
  const [recurring, setRecurring] = useState(false);
  const [more, setMore] = useState(false);
  const [library, setLibrary] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const locked = useRef(false);
  const [original, setOriginal] = useState(draft.workout);
  const patch = (p: Partial<typeof values>) => {
    set((v) => ({ ...v, ...p }));
    setError(false);
  };
  const pickKind = (kind: RunKind) => {
    if (values.kind === kind) return;
    const customTitle = values.title !== kindName(values.kind, locale);
    const next = inputValues(preset(kind, locale), unit, locale);
    patch({
      ...next,
      title: customTitle ? values.title : next.title,
      note: values.note,
      pace: values.pace,
    });
  };
  const interval = values.kind === 'interval';
  // Avoid changing a saved metric target when only its name or date is edited in miles.
  const baseline = original && inputValues(original, unit, locale);
  const pace =
    baseline && seconds(baseline.pace) === seconds(values.pace)
      ? original?.pace
      : values.pace.minutes.trim() || values.pace.seconds.trim()
        ? (seconds(values.pace) * 1000) / metersPerUnit(unit)
        : undefined;
  const parsed = workoutSchema.safeParse({
    kind: values.kind,
    title: values.title,
    target:
      values.mode === 'duration'
        ? { seconds: seconds(values.duration) }
        : original &&
            'meters' in original.target &&
            values.distance === baseline?.distance
          ? original.target
          : { meters: decimalInput(values.distance) * metersPerUnit(unit) },
    warmup: seconds(values.warmup),
    cooldown: seconds(values.cooldown),
    pace,
    repeats: interval ? values.repeats : 1,
    recovery: interval ? seconds(values.recovery) : 0,
    note: values.note.trim() || undefined,
  });
  const save = async () => {
    if (locked.current || !parsed.success) return;
    locked.current = true;
    setBusy(true);
    setError(false);
    try {
      await onSave(
        draft.assign
          ? { action: 'createAssigned', workout: parsed.data, date }
          : template
            ? { action: 'template', id: draft.id, workout: parsed.data }
            : {
                action: 'plan',
                id: draft.id,
                date,
                weeks,
                workout: parsed.data,
              },
      );
      onClose();
    } catch {
      setError(true);
      setBusy(false);
      locked.current = false;
    }
  };
  const selectedStrength = strength.get(weekdayForDate(date));
  const others = plansForDates(schedule, [date]).filter(
    (p) => p.id !== draft.id,
  );
  const choose = (day: string) => {
    setDate(day);
    setMonth(null);
  };
  const options = fr ? 'Allure, phases et notes' : 'Pace, phases and notes';
  const primary = draft.assign
    ? fr
      ? 'Créer et attribuer'
      : 'Create and assign'
    : template || draft.id
      ? fr
        ? 'Enregistrer'
        : 'Save'
      : weeks > 1
        ? fr
          ? 'Planifier ' + weeks + ' sorties'
          : 'Schedule ' + weeks + ' runs'
        : fr
          ? 'Planifier la sortie'
          : 'Schedule run';
  return (
    <Sheet
      visible
      keyboardAware
      closeDisabled={busy}
      onClose={() => {
        if (month) setMonth(null);
        else if (library) setLibrary(false);
        else onClose();
      }}
      title={
        month
          ? fr
            ? 'Choisir le jour'
            : 'Choose a day'
          : library
            ? fr
              ? 'Mes séances'
              : 'My sessions'
            : draft.id
              ? fr
                ? 'Modifier la séance'
                : 'Edit session'
              : template
                ? fr
                  ? 'Nouvelle séance'
                  : 'New session'
                : fr
                  ? 'Planifier une sortie'
                  : 'Schedule a run'
      }
    >
      {month ? (
        <>
          <MonthCalendar
            locale={locale}
            month={month}
            selectedDay={date}
            range={null}
            onDay={choose}
            onMonth={setMonth}
          />
          <Button
            title={fr ? 'Aujourd’hui' : 'Today'}
            onPress={() => choose(today)}
          />
        </>
      ) : library ? (
        <>
          {schedule.templates.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              onPress={() => {
                setOriginal(item);
                set(inputValues(item, unit, locale));
                setLibrary(false);
              }}
              style={[s.box, { backgroundColor: c.raised }]}
            >
              <Text style={[s.label, { color: c.text }]}>{item.title}</Text>
              <Text style={[s.small, { color: c.muted }]}>
                {planSummary(item, unit, locale)}
              </Text>
            </Pressable>
          ))}
          <Button
            title={fr ? 'Retour' : 'Back'}
            secondary
            onPress={() => setLibrary(false)}
          />
        </>
      ) : (
        <>
          {draft.assign && (
            <View style={[s.row, s.box, { backgroundColor: c.soft }]}>
              <Icon name="calendar-days" color={c.accent} size={19} />
              <Text style={[s.label, { color: c.accent }]}>
                {(fr ? 'Chaque ' : 'Every ') +
                  displayDay(date, locale, { weekday: 'long' })}
              </Text>
            </View>
          )}
          {!template && (
            <>
              <View style={s.row}>
                <Pressable
                  testID="run-pick-date"
                  accessibilityRole="button"
                  accessibilityLabel={fr ? 'Date de la sortie' : 'Run date'}
                  onPress={() => setMonth(date)}
                  style={[s.date, { backgroundColor: c.soft }]}
                >
                  <Icon name="calendar-days" color={c.accent} size={17} />
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    style={[s.dateText, { color: c.accent }]}
                  >
                    {displayDay(date, locale, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      year:
                        date.slice(0, 4) !== today.slice(0, 4)
                          ? 'numeric'
                          : undefined,
                    })}
                  </Text>
                </Pressable>
                {!draft.id && (
                  <Pressable
                    testID="run-repeat"
                    accessibilityRole="button"
                    accessibilityState={{ expanded: recurring }}
                    onPress={() => setRecurring(!recurring)}
                    style={[s.date, { backgroundColor: c.raised }]}
                  >
                    <Icon name="refresh-cw" color={c.accent} size={15} />
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[s.dateText, { color: c.accent }]}
                    >
                      {weeks === 1
                        ? fr
                          ? 'Répéter'
                          : 'Repeat'
                        : weeks + (fr ? ' semaines' : ' weeks')}
                    </Text>
                  </Pressable>
                )}
              </View>
              {recurring && (
                <>
                  <Counter
                    label={fr ? 'Semaines' : 'Weeks'}
                    min={1}
                    max={52}
                    n={weeks}
                    onChange={setWeeks}
                  />
                  {weeks > 1 && (
                    <Text style={[s.small, { color: c.muted }]}>
                      {fr ? 'Chaque semaine jusqu’au ' : 'Weekly through '}
                      {displayDay(
                        shiftDiaryDate(date, (weeks - 1) * 7),
                        locale,
                        { day: 'numeric', month: 'long', year: 'numeric' },
                      )}
                    </Text>
                  )}
                </>
              )}
              {(selectedStrength || others.length > 0) && (
                <Text style={[s.small, { color: c.muted }]}>
                  {fr ? 'Ce jour-là · ' : 'Also scheduled · '}
                  {[selectedStrength, ...others.map((p) => p.title)]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              )}
              {!draft.id && !!schedule.templates.length && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setLibrary(true)}
                  style={s.row}
                >
                  <Icon name="layers" size={18} color={c.accent} />
                  <Text style={[s.label, { color: c.accent }]}>
                    {fr ? 'Choisir dans mes séances' : 'Choose a saved session'}
                  </Text>
                  <Icon name="chevron-right" size={18} color={c.accent} />
                </Pressable>
              )}
            </>
          )}
          <View style={s.wrap}>
            {kinds.map((kind) => (
              <Pressable
                testID={'run-kind-' + kind}
                accessibilityRole="button"
                accessibilityState={{ selected: kind === values.kind }}
                accessibilityLabel={kindName(kind, locale)}
                key={kind}
                style={[
                  s.kind,
                  {
                    backgroundColor:
                      kind === values.kind ? c.primary : c.raised,
                  },
                ]}
                onPress={() => pickKind(kind)}
              >
                <Text
                  style={[
                    s.kindText,
                    { color: kind === values.kind ? c.onPrimary : c.text },
                  ]}
                >
                  {kindName(kind, locale)}
                </Text>
              </Pressable>
            ))}
          </View>
          <Field
            label={fr ? 'Nom de la séance' : 'Session name'}
            maxLength={100}
            value={values.title}
            onChangeText={(title) => patch({ title })}
          />
          <View style={[s.segment, { backgroundColor: c.raised }]}>
            {(['duration', 'distance'] as const).map((mode) => (
              <Pressable
                key={mode}
                testID={'run-mode-' + mode}
                accessibilityRole="button"
                accessibilityState={{ selected: mode === values.mode }}
                onPress={() => patch({ mode })}
                style={[
                  s.choice,
                  mode === values.mode && { backgroundColor: c.surface },
                ]}
              >
                <Text
                  style={[
                    s.kindText,
                    { color: mode === values.mode ? c.accent : c.muted },
                  ]}
                >
                  {mode === 'duration' ? (fr ? 'Durée' : 'Time') : 'Distance'}
                </Text>
              </Pressable>
            ))}
          </View>
          {interval && (
            <Counter
              label={fr ? 'Répétitions' : 'Repeats'}
              min={2}
              max={100}
              n={values.repeats}
              onChange={(repeats) => patch({ repeats })}
            />
          )}
          {values.mode === 'duration' ? (
            <TimeInput
              label={
                interval ? (fr ? 'Effort' : 'Work') : fr ? 'Durée' : 'Time'
              }
              value={values.duration}
              onChange={(duration) => patch({ duration })}
            />
          ) : (
            <View style={s.row}>
              <Text style={[s.label, { color: c.text }]}>
                {interval ? (fr ? 'Par répétition' : 'Per repeat') : 'Distance'}
              </Text>
              <View
                style={[s.inputBox, { backgroundColor: c.raised, width: 125 }]}
              >
                <TextInput
                  testID="run-target-distance"
                  accessibilityLabel={'Distance (' + unit + ')'}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  maxLength={9}
                  style={[s.input, { color: c.text }]}
                  value={values.distance}
                  onChangeText={(distance) => patch({ distance })}
                />
                <Text style={[s.small, { color: c.muted }]}>{unit}</Text>
              </View>
            </View>
          )}
          {interval && (
            <TimeInput
              label={fr ? 'Récupération' : 'Recovery'}
              value={values.recovery}
              onChange={(recovery) => patch({ recovery })}
            />
          )}
          <Pressable
            testID="run-options"
            accessibilityRole="button"
            accessibilityState={{ expanded: more }}
            onPress={() => setMore(!more)}
            style={s.row}
          >
            <Text style={[s.label, { color: c.accent }]}>{options}</Text>
            <View style={{ transform: [{ rotate: more ? '180deg' : '0deg' }] }}>
              <Icon name="chevron-down" color={c.accent} size={17} />
            </View>
          </Pressable>
          {more && (
            <>
              <TimeInput
                label={(fr ? 'Allure /' : 'Pace /') + unit}
                optional
                value={values.pace}
                onChange={(pace) => patch({ pace })}
              />
              <TimeInput
                label={fr ? 'Échauffement' : 'Warm-up'}
                value={values.warmup}
                onChange={(warmup) => patch({ warmup })}
              />
              <TimeInput
                label={fr ? 'Retour au calme' : 'Cool-down'}
                value={values.cooldown}
                onChange={(cooldown) => patch({ cooldown })}
              />
              <Field
                label={
                  fr ? 'Consignes (facultatif)' : 'Instructions (optional)'
                }
                multiline
                value={values.note}
                maxLength={500}
                onChangeText={(note) => patch({ note })}
              />
            </>
          )}
          {parsed.success ? (
            (interval ||
              parsed.data.warmup > 0 ||
              parsed.data.cooldown > 0 ||
              !!pace) && (
              <Text style={[s.summary, { color: c.muted }]}>
                {planSummary(parsed.data, unit, locale)}
              </Text>
            )
          ) : (
            <Label muted>
              {fr
                ? 'Vérifie le nom, l’objectif et les temps. Les secondes vont de 0 à 59.'
                : 'Check the name, target and times. Seconds must be from 0 to 59.'}
            </Label>
          )}
          {error && (
            <Text accessibilityRole="alert" style={{ color: c.danger }}>
              {fr
                ? 'Enregistrement impossible. Réessaie.'
                : 'Could not save. Try again.'}
            </Text>
          )}
          <Button
            title={primary}
            testID="run-editor-save"
            disabled={busy || !parsed.success}
            onPress={save}
          />
        </>
      )}
    </Sheet>
  );
}
const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 },
  label: { fontSize: 14, fontWeight: '700', letterSpacing: -0.3, flex: 1 },
  small: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
  count: { fontSize: 17, fontWeight: '700', minWidth: 28, textAlign: 'center' },
  inputBox: {
    width: 73,
    gap: 2,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 13,
    minHeight: 46,
    paddingRight: 9,
  },
  input: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    fontFamily: fontFace('700'),
    fontSize: 16,
    paddingVertical: 8,
    paddingHorizontal: 1,
  },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  kind: {
    flexGrow: 1,
    flexBasis: '46%',
    minHeight: 42,
    paddingHorizontal: 6,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  kindText: { fontSize: 14, fontWeight: '700', letterSpacing: -0.3 },
  date: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    justifyContent: 'center',
    minHeight: 45,
    paddingHorizontal: 8,
    borderRadius: 15,
  },
  dateText: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  segment: { flexDirection: 'row', padding: 3, borderRadius: 15 },
  choice: {
    flex: 1,
    minHeight: 40,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 12,
  },
  box: { borderRadius: 16, padding: 16, gap: 4 },
  summary: { fontSize: 14, fontWeight: '600', textAlign: 'center' },
});
