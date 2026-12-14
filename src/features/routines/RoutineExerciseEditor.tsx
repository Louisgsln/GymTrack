import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { CircleAction } from '../../components/mobile';
import { usePreferences } from '../../store/preferences';
import { fontFace } from '../../theme/typography';
import { ExercisePhoto } from '../training/ExercisePhoto';
import { exerciseDisplayName } from '../training/exerciseSearch';
import { muscles, equipment, taxonomyLabel } from '../training/taxonomy';
import { trackingFields, type TargetNumber } from '../training/setInput';
import { RoutineAction } from './RoutineActions';
import { Button, Label, Row } from '../../components/ui';
import { ReorderButtons } from '../../components/ReorderButtons';
import { SetTargetFields } from '../training/SetTargetFields';
import type { RoutineDetail } from './model';
import type { RoutineService } from '../../services/routines';
import { useTranslation } from '../../i18n/useTranslation';
import { useTheme } from '../../theme/useTheme';
import { ExerciseDetails } from '../training/ExerciseDetails';
const setTypeNames = {
  WARMUP: 'warmup',
  DROP_SET: 'drop',
  FAILURE: 'failure',
  AMRAP: 'amrap',
  BACKOFF: 'backoff',
  MYO_REP: 'myoRep',
  CUSTOM: 'customSet',
} as const;
export function RoutineExerciseEditor({
  entry,
  onRemove,
  routines,
  run,
  pending,
  onValidity,
}: {
  entry: RoutineDetail['exercises'][number];
  routines: RoutineService;
  onRemove?(): void;
  pending: boolean;
  run(action: () => Promise<unknown>, key?: string): Promise<boolean>;
  onValidity(id: string, valid: boolean): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const [restValid, setRestValid] = useState(true);
  const [options, setOptions] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const runRef = useRef(run);
  const routinesRef = useRef(routines);
  const itemIdRef = useRef(entry.item.id);
  useLayoutEffect(() => {
    runRef.current = run;
    routinesRef.current = routines;
    itemIdRef.current = entry.item.id;
  }, [entry.item.id, routines, run]);
  const debounceTimers = useRef<
    Partial<Record<'notes' | 'rest', ReturnType<typeof setTimeout>>>
  >({});
  const pendingEdits = useRef<{ notes?: string; rest?: number }>({});
  const cancelDebounced = useCallback((field: 'notes' | 'rest') => {
    const timer = debounceTimers.current[field];
    if (timer !== undefined) {
      clearTimeout(timer);
      delete debounceTimers.current[field];
    }
    delete pendingEdits.current[field];
  }, []);
  const flushField = useCallback((field: 'notes' | 'rest') => {
    const timer = debounceTimers.current[field];
    if (timer !== undefined) {
      clearTimeout(timer);
      delete debounceTimers.current[field];
    }
    if (field === 'notes' && pendingEdits.current.notes !== undefined) {
      const notes = pendingEdits.current.notes;
      delete pendingEdits.current.notes;
      const itemId = itemIdRef.current;
      void runRef.current(
        () => routinesRef.current.updateExercise(itemId, { notes }),
        `${itemId}-notes`,
      );
    } else if (field === 'rest' && pendingEdits.current.rest !== undefined) {
      const restSeconds = pendingEdits.current.rest;
      delete pendingEdits.current.rest;
      const itemId = itemIdRef.current;
      void runRef.current(
        () => routinesRef.current.updateExercise(itemId, { restSeconds }),
        `${itemId}-rest`,
      );
    }
  }, []);
  const scheduleNotes = useCallback((notes: string) => {
    const existing = debounceTimers.current.notes;
    if (existing !== undefined) clearTimeout(existing);
    pendingEdits.current.notes = notes;
    debounceTimers.current.notes = setTimeout(() => {
      delete debounceTimers.current.notes;
      const latest = pendingEdits.current.notes;
      if (latest !== undefined) {
        delete pendingEdits.current.notes;
        const itemId = itemIdRef.current;
        void runRef.current(
          () => routinesRef.current.updateExercise(itemId, { notes: latest }),
          `${itemId}-notes`,
        );
      }
    }, 300);
  }, []);
  const scheduleRest = useCallback((restSeconds: number) => {
    const existing = debounceTimers.current.rest;
    if (existing !== undefined) clearTimeout(existing);
    pendingEdits.current.rest = restSeconds;
    debounceTimers.current.rest = setTimeout(() => {
      delete debounceTimers.current.rest;
      const latest = pendingEdits.current.rest;
      if (latest !== undefined) {
        delete pendingEdits.current.rest;
        const itemId = itemIdRef.current;
        void runRef.current(
          () =>
            routinesRef.current.updateExercise(itemId, {
              restSeconds: latest,
            }),
          `${itemId}-rest`,
        );
      }
    }, 300);
  }, []);
  useEffect(
    () => () => {
      flushField('notes');
      flushField('rest');
    },
    [flushField],
  );
  const locale = usePreferences((s) => s.locale);
  const effort = usePreferences((s) => s.effort);
  const unit = usePreferences((s) => s.weightUnit);
  const exercise = entry.exercise;
  const name = exerciseDisplayName(exercise, locale);
  const fields = trackingFields(exercise.trackingType);
  if (effort !== 'OFF') fields.push(effort === 'RPE' ? 'rpe' : 'rir');
  const fieldLabels: Record<TargetNumber, string> = {
    weightKg:
      exercise.trackingType === 'ASSISTED_BODYWEIGHT'
        ? t('assistance') + ' (' + unit + ')'
        : unit,
    reps: t('setGridReps'),
    rpe: 'RPE',
    rir: 'RIR',
    durationSeconds: t('setGridDuration') + ' (s)',
    distanceMeters: t('setGridDistance') + ' (m)',
  };
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable
          accessibilityLabel={t('exerciseDetails') + ' · ' + name}
          accessibilityRole="button"
          onPress={() => setDetails(true)}
          disabled={pending}
          style={({ pressed }) => [
            styles.exercise,
            { opacity: pressed ? 0.65 : 1 },
          ]}
        >
          <ExercisePhoto exercise={exercise} size={56} />
          <View style={styles.title}>
            <AppText style={[styles.name, { color: c.text }]}>{name}</AppText>
            <AppText style={[styles.muscle, { color: c.muted }]}>
              {taxonomyLabel(muscles, exercise.primaryMuscle, locale)} ·{' '}
              {taxonomyLabel(equipment, exercise.equipment, locale)}
            </AppText>
          </View>
        </Pressable>
        {onRemove && (
          <Pressable
            disabled={pending}
            accessibilityRole="button"
            accessibilityLabel={t('removeExercise')}
            onPress={onRemove}
            style={({ pressed }) => [
              styles.remove,
              { opacity: pending ? 0.4 : pressed ? 0.65 : 1 },
            ]}
          >
            <Icon name="trash" size={18} color={c.muted} />
          </Pressable>
        )}
      </View>
      {details && (
        <ExerciseDetails
          exercise={exercise}
          onClose={() => setDetails(false)}
        />
      )}
      <View style={[styles.context, { borderColor: c.border }]}>
        <View style={styles.note}>
          <Icon name="notebook" color={c.muted} size={16} />
          <TextInput
            accessibilityLabel={t('exerciseNotes')}
            placeholder={locale === 'fr' ? 'Ajouter une note' : 'Add a note'}
            placeholderTextColor={c.muted}
            style={[styles.noteInput, { color: c.text }]}
            defaultValue={entry.item.notes}
            maxLength={5000}
            multiline
            rows={1}
            onChangeText={(notes) => {
              scheduleNotes(notes);
            }}
            onBlur={() => flushField('notes')}
          />
        </View>
        <View style={[styles.rest, { backgroundColor: c.soft }]}>
          <Icon name="timer" size={17} color={c.accent} />
          <TextInput
            accessibilityLabel={t('restSeconds')}
            style={[styles.seconds, { color: restValid ? c.text : c.danger }]}
            selectTextOnFocus
            defaultValue={String(entry.item.restSeconds)}
            keyboardType="number-pad"
            onChangeText={(value) => {
              const valid = /^\d+$/.test(value) && Number(value) <= 3600;
              setRestValid(valid);
              onValidity(`${entry.item.id}-rest`, valid);
              if (valid) scheduleRest(Number(value));
              else cancelDebounced('rest');
            }}
            onBlur={() => flushField('rest')}
          />
          <AppText style={[styles.unit, { color: c.muted }]}>s</AppText>
        </View>
      </View>
      {!restValid && <Label>{t('validation')}</Label>}
      {entry.sets.length > 0 && (
        <View style={styles.fields}>
          <AppText style={[styles.column, styles.index, { color: c.muted }]}>
            {t('set')}
          </AppText>
          {fields.map((field) => (
            <AppText
              key={field}
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[styles.column, styles.grow, { color: c.muted }]}
            >
              {fieldLabels[field]}
            </AppText>
          ))}
          <View style={styles.end} />
        </View>
      )}
      <View style={styles.setList}>
        {entry.sets.map((set, index) => (
          <View key={set.id} style={styles.setRow}>
            {set.type !== 'NORMAL' && (
              <AppText style={[styles.type, { color: c.accent }]}>
                {t(setTypeNames[set.type])}
              </AppText>
            )}
            <SetTargetFields
              compact
              debounceMs={300}
              showOptions={options === set.id}
              leadingControl={
                <AppText
                  style={[styles.index, styles.number, { color: c.text }]}
                >
                  {index + 1}
                </AppText>
              }
              inlineControl={
                <CircleAction
                  icon={options === set.id ? 'chevron-down' : 'ellipsis'}
                  label={t('setOptions') + ' · ' + (index + 1)}
                  selected={options === set.id}
                  disabled={pending}
                  onPress={() =>
                    setOptions((current) =>
                      current === set.id ? null : set.id,
                    )
                  }
                />
              }
              targets={set}
              trackingType={entry.exercise.trackingType}
              disabled={pending}
              onValidity={(valid) => onValidity(set.id, valid)}
              onChange={(patch, field) => {
                void run(
                  () => routines.updateSet(set.id, patch),
                  `${set.id}-${field}`,
                );
              }}
            />
            {options === set.id && (
              <Row>
                {entry.sets.length > 1 && (
                  <ReorderButtons
                    ids={entry.sets.map((s) => s.id)}
                    id={set.id}
                    disabled={pending}
                    onReorder={(ids) => {
                      void run(() => routines.reorderSets(entry.item.id, ids));
                    }}
                  />
                )}
                <Button
                  title={t('duplicate')}
                  secondary
                  disabled={pending}
                  onPress={() => {
                    void run(() => routines.addSet(entry.item.id, set.id));
                  }}
                />
                <Button
                  title={t('remove')}
                  secondary
                  disabled={pending}
                  onPress={() => {
                    void run(async () => {
                      await routines.removeSet(set.id);
                      onValidity(set.id, true);
                    });
                  }}
                />
              </Row>
            )}
          </View>
        ))}
      </View>
      <RoutineAction
        icon="plus"
        stacked
        label={t('addSet')}
        secondary
        disabled={pending}
        onPress={() => {
          void run(() => routines.addSet(entry.item.id));
        }}
      />
    </View>
  );
}
const styles = StyleSheet.create({
  root: { gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  exercise: { flex: 1, flexDirection: 'row', gap: 11, alignItems: 'center' },
  title: { flex: 1, gap: 4 },
  name: { fontSize: 17, fontWeight: '800', letterSpacing: -0.45 },
  muscle: { fontSize: 12, lineHeight: 17, fontWeight: '500' },
  remove: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 44,
    minHeight: 44,
    marginRight: -5,
  },
  context: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: 8,
  },
  note: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  noteInput: {
    fontFamily: fontFace('500'),
    fontSize: 14,
    minHeight: 44,
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 0,
  },
  rest: {
    flexDirection: 'row',
    gap: 3,
    alignItems: 'center',
    borderRadius: 15,
    paddingHorizontal: 10,
  },
  seconds: {
    minHeight: 44,
    width: 44,
    textAlign: 'center',
    fontFamily: fontFace('700', true),
    fontSize: 15,
    padding: 0,
  },
  unit: { fontSize: 13, fontWeight: '600' },
  fields: { flexDirection: 'row', gap: 4, alignItems: 'center' },
  column: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  index: { width: 40 },
  end: { width: 44 },
  grow: { flex: 1, minWidth: 0 },
  type: { fontSize: 12, fontWeight: '700', marginHorizontal: 4 },
  number: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  setList: { gap: 8 },
  setRow: { gap: 8 },
});
