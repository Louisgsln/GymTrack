import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { Button, Field } from '../../components/ui';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { MonthCalendar } from '../history/HistoryCalendar';
import { displayDay } from '../history/dates';
import { decimalInput, parseTime, type Locale, type RunPlan } from './runPlan';
import {
  formatDistance,
  formatPace,
  metersPerUnit,
  type RunUnit,
} from './runStats';
import type { ActivityEntry } from '../../types/healthProgress';
import type { RunTrack } from './runTrack';
import { RunRecap } from './RunRecap';

interface RunLogSheetProps {
  plan?: RunPlan;
  elapsed?: number;
  track?: RunTrack;
  previousRuns?: readonly ActivityEntry[];
  today: string;
  locale: Locale;
  unit: RunUnit;
  onClose(): void;
  onSave(data: {
    date: string;
    title: string;
    meters?: number;
    track?: RunTrack;
    seconds: number;
    note?: string;
  }): Promise<void>;
}

export function RunLogSheet({
  plan,
  elapsed,
  track,
  previousRuns,
  today,
  locale,
  unit,
  onClose,
  onSave,
}: RunLogSheetProps) {
  const c = useTheme();
  const fr = locale === 'fr';
  const [date, setDate] = useState(
    elapsed === undefined && plan && plan.date <= today ? plan.date : today,
  );
  const [month, setMonth] = useState<string | null>(null);
  const [title, setTitle] = useState(
    plan?.title ?? (fr ? 'Course à pied' : 'Run'),
  );
  const initialTime = elapsed === undefined ? null : Math.round(elapsed);
  const [minutes, setMinutes] = useState(
    initialTime === null ? '' : String(Math.floor(initialTime / 60)),
  );
  const [seconds, setSeconds] = useState(
    initialTime === null ? '' : String(initialTime % 60).padStart(2, '0'),
  );
  const measured = track ? formatDistance(track.meters, unit, locale, 3) : '';
  const [editedDistance, setEditedDistance] = useState<string | null>(null);
  const distance = editedDistance ?? measured;
  const [keepRoute, setKeepRoute] = useState(true);
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);

  const duration = parseTime(minutes, seconds);
  const meters =
    track && distance === measured
      ? track.meters
      : distance.trim()
        ? decimalInput(distance) * metersPerUnit(unit)
        : undefined;
  const unchanged =
    !!track && duration === initialTime && meters === track.meters;
  const validTime = duration > 0 && duration <= 86400;
  const validDistance =
    meters === undefined || (meters > 0 && meters <= 500000);
  const pace =
    validTime && validDistance && meters
      ? formatPace((duration * 1000) / meters, unit)
      : null;
  const day = displayDay(date, locale, { dateStyle: 'long' });
  const dayLabel =
    date === today ? (fr ? 'Aujourd’hui' : 'Today') + ' · ' + day : day;

  function validationMessage() {
    if (!title.trim())
      return fr ? 'Donnez un nom à la sortie.' : 'Enter a run name.';
    if (date > today)
      return fr
        ? 'Choisissez une date passée ou aujourd’hui.'
        : 'Choose today or an earlier date.';
    if (!validTime) {
      if (Number(seconds) >= 60)
        return fr
          ? 'Les secondes doivent être comprises entre 0 et 59.'
          : 'Enter seconds from 0 to 59.';
      return fr
        ? 'Indiquez une durée entre 1 seconde et 24 heures.'
        : 'Enter a duration between 1 second and 24 hours.';
    }
    if (!validDistance) {
      const maxDistance = `${formatDistance(500000, unit, locale, unit === 'mi' ? 1 : 0)} ${unit}`;
      return fr
        ? `Saisissez une distance positive de ${maxDistance} maximum ou laissez ce champ vide.`
        : `Enter a positive distance up to ${maxDistance} or leave it blank.`;
    }
  }
  const invalid = validationMessage();
  const error =
    submitted && invalid
      ? invalid
      : failed
        ? fr
          ? 'Enregistrement impossible. Réessayez.'
          : 'Could not save your run. Please try again.'
        : null;
  const save = async () => {
    if (pending.current) return;
    setSubmitted(true);
    setFailed(false);
    if (invalid) return;
    pending.current = true;
    setSaving(true);
    try {
      await onSave({
        date,
        title: title.trim(),
        seconds: duration,
        ...(meters !== undefined && { meters }),
        ...(unchanged && keepRoute && { track }),
        ...(note.trim() && { note: note.trim() }),
      });
    } catch {
      pending.current = false;
      setSaving(false);
      setFailed(true);
      return;
    }
    onClose();
  };

  const saveControls = (
    <>
      {error && (
        <AppText accessibilityRole="alert" style={{ color: c.danger }}>
          {error}
        </AppText>
      )}
      <Button
        testID="run-log-save"
        title={
          saving
            ? fr
              ? 'Enregistrement…'
              : 'Saving…'
            : fr
              ? 'Enregistrer'
              : 'Save run'
        }
        onPress={save}
        disabled={saving}
      />
    </>
  );
  const close = () => {
    if (!track) return onClose();
    if (editing && initialTime) {
      setMinutes(String(Math.floor(initialTime / 60)));
      setSeconds(String(initialTime % 60).padStart(2, '0'));
      setEditedDistance(null);
      setTitle(plan?.title ?? (fr ? 'Course à pied' : 'Run'));
      setDate(today);
      setMonth(null);
      setNote('');
      setSubmitted(false);
      setEditing(false);
      return;
    }
    Alert.alert(
      fr ? 'Quitter sans enregistrer ?' : 'Leave without saving?',
      fr
        ? 'Le temps et le parcours de cette sortie seront perdus.'
        : 'Your run and route will be discarded.',
      [
        { text: fr ? 'Annuler' : 'Cancel', style: 'cancel' },
        {
          text: fr ? 'Abandonner' : 'Discard',
          style: 'destructive',
          onPress: onClose,
        },
      ],
    );
  };
  if (track && initialTime && !editing) {
    const routeLabel = fr
      ? 'Garder le tracé sur ce téléphone'
      : 'Keep route on this phone';
    return (
      <Sheet
        visible
        fixedBody
        title={fr ? 'Bilan de course' : 'Run summary'}
        onClose={close}
        closeDisabled={saving}
      >
        <ScrollView
          contentContainerStyle={s.summary}
          showsVerticalScrollIndicator={false}
        >
          <RunRecap
            track={track}
            elapsedSeconds={initialTime}
            locale={locale}
            unit={unit}
            plan={plan}
            previousRuns={previousRuns}
          />
          <Pressable
            testID="run-log-edit"
            accessibilityRole="button"
            disabled={saving}
            onPress={() => setEditing(true)}
            style={[s.row, s.date, { backgroundColor: c.soft }]}
          >
            <AppText
              style={[s.day, s.grow, { color: c.text }]}
              numberOfLines={1}
            >
              {title}
            </AppText>
            <AppText style={[s.day, { color: c.accent }]}>
              {fr ? 'Modifier' : 'Edit'}
            </AppText>
            <Icon name="chevron-right" color={c.accent} size={16} />
          </Pressable>
        </ScrollView>
        <Pressable
          accessibilityRole="checkbox"
          testID="run-log-route"
          accessibilityLabel={routeLabel}
          accessibilityState={{ checked: keepRoute }}
          disabled={saving}
          onPress={() => setKeepRoute(!keepRoute)}
          style={[s.row, { minHeight: 44 }]}
        >
          <View
            style={[
              s.check,
              {
                borderColor: keepRoute ? c.primary : c.muted,
                backgroundColor: keepRoute ? c.primary : c.surface,
              },
            ]}
          >
            {keepRoute && <Icon name="check" color={c.onPrimary} size={16} />}
          </View>
          <AppText style={[s.grow, s.day, { color: c.text }]}>
            {routeLabel}
          </AppText>
        </Pressable>
        <View style={s.footer}>{saveControls}</View>
      </Sheet>
    );
  }
  return (
    <Sheet
      visible
      keyboardAware
      title={fr ? 'Enregistrer une sortie' : 'Log a run'}
      closeDisabled={saving}
      onClose={close}
    >
      <Pressable
        testID="run-log-date"
        accessibilityRole="button"
        accessibilityLabel={fr ? 'Date de la sortie' : 'Run date'}
        accessibilityValue={{ text: dayLabel }}
        accessibilityState={{ expanded: !!month, disabled: saving }}
        disabled={saving}
        onPress={() => setMonth(month ? null : date)}
        style={({ pressed }) => [
          s.row,
          s.date,
          { backgroundColor: c.soft, opacity: pressed ? 0.7 : 1 },
        ]}
      >
        <Icon name="calendar-days" color={c.accent} size={19} />
        <AppText style={[s.grow, s.day, { color: c.accent }]}>
          {dayLabel}
        </AppText>
        <View style={month && s.flipped}>
          <Icon name="chevron-down" color={c.accent} size={18} />
        </View>
      </Pressable>
      {month ? (
        <MonthCalendar
          locale={locale}
          month={month}
          selectedDay={date}
          range={{ start: '0001-01-01', end: today }}
          onMonth={setMonth}
          onDay={(day) => {
            if (day > today) return;
            setDate(day);
            setMonth(null);
          }}
        />
      ) : (
        <>
          <Field
            testID="run-log-title"
            label={fr ? 'Nom de la sortie' : 'Run name'}
            value={title}
            onChangeText={setTitle}
            editable={!saving}
            maxLength={160}
          />
          <View style={s.row}>
            <View style={s.grow}>
              <Field
                testID="run-log-minutes"
                label="Minutes"
                keyboardType="number-pad"
                placeholder="0"
                value={minutes}
                onChangeText={setMinutes}
                editable={!saving}
                style={s.time}
              />
            </View>
            <View style={s.grow}>
              <Field
                testID="run-log-seconds"
                label={fr ? 'Secondes' : 'Seconds'}
                keyboardType="number-pad"
                placeholder="00"
                value={seconds}
                onChangeText={setSeconds}
                editable={!saving}
                style={s.time}
              />
            </View>
          </View>
          <Field
            testID="run-log-distance"
            label={`Distance (${unit}) · ${fr ? 'facultative' : 'optional'}`}
            keyboardType="decimal-pad"
            value={distance}
            onChangeText={setEditedDistance}
            editable={!saving}
          />
          <View style={[s.row, s.pace, { backgroundColor: c.background }]}>
            <Icon name="timer" color={c.accent} size={20} />
            <AppText style={[s.grow, s.day, { color: c.text }]}>
              {fr ? 'Allure moyenne' : 'Average pace'}
            </AppText>
            <AppText
              testID="run-log-pace"
              style={[s.value, { color: c.accent }]}
            >
              {pace ? `${pace} /${unit}` : '—'}
            </AppText>
          </View>
          <Field
            testID="run-log-note"
            label={fr ? 'Note (facultative)' : 'Note (optional)'}
            value={note}
            onChangeText={setNote}
            maxLength={2000}
            editable={!saving}
            multiline
          />
          {track && !unchanged && (
            <AppText style={{ color: c.warning }}>
              {fr
                ? 'Modifier le temps ou la distance conserve uniquement les totaux.'
                : 'Editing time or distance saves only the totals.'}
            </AppText>
          )}
          {saveControls}
        </>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  summary: { gap: 14, paddingBottom: 8 },
  check: {
    height: 23,
    width: 23,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { paddingBottom: 12, gap: 6 },
  grow: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  date: {
    minHeight: 48,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  day: { fontSize: 15, fontWeight: '600' },
  flipped: { transform: [{ rotate: '180deg' }] },
  time: { fontSize: 23, paddingVertical: 8 },
  pace: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  value: { fontSize: 20, fontWeight: '800', letterSpacing: -0.5 },
});
