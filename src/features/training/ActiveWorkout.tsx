import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as RN from 'react-native';
import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { RestTimer } from './RestTimer';
import { WorkoutHeader } from './WorkoutHeader';
import { Sheet } from '../../components/mobile';
import { AppText } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { fontFace } from '../../theme/typography';
import { WorkoutFields } from './WorkoutFields';
import { WorkoutOptions, DiscardWorkout } from './WorkoutOptions';
import { Button, Card, Label } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import { useTranslation } from '../../i18n/useTranslation';
import { useAction, type ActionQueryKeys } from '../../hooks/useAction';
import { usePreferences } from '../../store/preferences';
import type { TrainingService } from '../../services/training';
import type { Exercise, Workout, WorkoutSet } from '../../types/entities';
import { summarizeSets } from './calculations';
import { ExerciseSets, SetRow } from './SetRow';
import { useSetEdits } from './useSetEdits';
import { SetGridHeader } from './SetTargetFields';
import { ExercisePicker } from './ExercisePicker';
import { exerciseDisplayName } from './exerciseSearch';
import { WorkoutRecords } from './PerformanceView';
import { GroupEditor } from './GroupEditor';
import { circuitSequence, groupLabels } from './supersets';
import { WorkoutSummary } from './WorkoutSummary';
import { ExerciseDetails, ExerciseDetailsButton } from './ExerciseDetails';
import { PlateCalculator } from '../calculators/PlateCalculator';
import { triggerHaptic } from '../../utils/haptics';

type TrainingState = Awaited<ReturnType<TrainingService['state']>>;

const useSafeWindowWidth =
  'useWindowDimensions' in RN && typeof RN.useWindowDimensions === 'function'
    ? () => RN.useWindowDimensions().width
    : () => 393;

type ActiveModal =
  | null
  | { kind: 'picker' }
  | { kind: 'replacePicker'; itemId: string }
  | { kind: 'options' }
  | { kind: 'review' }
  | { kind: 'plateCalculator'; initialWeightKg?: number; targetSetId?: string }
  | { kind: 'exerciseDetails'; exercise: Exercise };

const TRAINING_QUERY_KEYS: ActionQueryKeys = [['training']];
const PICKER_QUERY_KEYS: ActionQueryKeys = [['training'], ['exerciseLibrary']];
const EMPTY_SETS: WorkoutSet[] = [];

const SET_FIELD_KEYS = [
  'weightKg',
  'reps',
  'rpe',
  'rir',
  'durationSeconds',
  'distanceMeters',
  'type',
  'copy-previous',
  'flush',
] as const;

type DebouncedTextProps = {
  debounceMs?: number;
  validate?: (text: string) => boolean;
  onValidityChange?: (valid: boolean) => void;
  onCommit: (text: string) => void;
};

function useDebouncedText({
  debounceMs = 300,
  validate,
  onValidityChange,
  onCommit,
}: DebouncedTextProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  const commitRef = useRef(onCommit);
  useEffect(() => {
    commitRef.current = onCommit;
  }, [onCommit]);

  const flush = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (pending.current !== null) {
      const next = pending.current;
      pending.current = null;
      commitRef.current(next);
    }
  }, []);

  useEffect(() => () => flush(), [flush]);

  const onChangeText = (text: string) => {
    const isValid = validate ? validate(text) : true;
    onValidityChange?.(isValid);
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (!isValid) {
      pending.current = null;
      return;
    }
    pending.current = text;
    if (debounceMs <= 0) {
      flush();
    } else {
      timer.current = setTimeout(flush, debounceMs);
    }
  };
  return { onBlur: flush, onChangeText };
}

function LiveWorkoutFields({
  workout,
  invalidTitle,
  onValidityChange,
  onTitle,
  onNotes,
}: {
  workout: Workout;
  invalidTitle: boolean;
  onValidityChange: (valid: boolean) => void;
  onTitle: (title: string) => void;
  onNotes: (notes: string) => void;
}) {
  const title = useDebouncedText({
    validate: (text) => Boolean(text.trim()),
    onValidityChange,
    onCommit: onTitle,
  });
  const notes = useDebouncedText({ onCommit: onNotes });
  return (
    <WorkoutFields
      inSheet
      invalidTitle={invalidTitle}
      title={{ defaultValue: workout.title, ...title }}
      notes={{ defaultValue: workout.notes, ...notes }}
    />
  );
}

const ExerciseNoteSection = memo(function ExerciseNoteSection({
  itemId,
  exerciseName,
  initialNotes,
  onCommit,
}: {
  itemId: string;
  exerciseName: string;
  initialNotes: string;
  onCommit: (id: string, notes: string) => void;
}) {
  const t = useTranslation();
  const c = useTheme();
  // Saved notes can be read on arrival without summoning the keyboard.
  const [mode, setMode] = useState<'closed' | 'read' | 'edit'>(() =>
    initialNotes.trim() ? 'read' : 'closed',
  );
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string>();
  const { onChangeText, onBlur } = useDebouncedText({
    onCommit: (notes) => onCommit(itemId, notes),
  });
  const open = mode !== 'closed';
  const notes = draft ?? initialNotes;
  const preview = !open && notes.trim();
  return (
    <View
      style={[
        noteStyles.panel,
        {
          backgroundColor: open ? c.raised : 'transparent',
          borderColor: focused ? c.accent : c.border,
        },
      ]}
    >
      <Pressable
        testID={`exercise-note-toggle-${itemId}`}
        accessibilityRole="button"
        accessibilityLabel={`${t(open ? 'hideExerciseNote' : 'exerciseNoteButton')} · ${exerciseName}`}
        accessibilityState={{ expanded: open }}
        disabled={false}
        onPress={() => {
          if (open) {
            onBlur();
            setFocused(false);
          }
          setMode(open ? 'closed' : 'edit');
        }}
        style={({ pressed }) => [
          noteStyles.header,
          { opacity: pressed ? 0.65 : 1 },
        ]}
      >
        <Icon name="notebook" size={18} color={c.accent} />
        <View style={noteStyles.content}>
          <AppText
            style={[
              noteStyles.title,
              { color: open || preview ? c.text : c.muted },
            ]}
          >
            {t(open || preview ? 'exerciseNotes' : 'addExerciseNote')}
          </AppText>
          {!!preview && (
            <AppText
              numberOfLines={1}
              style={[noteStyles.preview, { color: c.muted }]}
            >
              {preview}
            </AppText>
          )}
        </View>
        <View style={open && noteStyles.up}>
          <Icon name="chevron-down" size={18} color={c.muted} />
        </View>
      </Pressable>
      {open && (
        <TextInput
          accessibilityLabel={t('exerciseNotes')}
          placeholder={t('exerciseNotePlaceholder')}
          placeholderTextColor={c.muted}
          selectionColor={c.accent}
          autoFocus={mode === 'edit'}
          multiline
          maxLength={5000}
          value={notes}
          onChangeText={(text) => {
            setDraft(text);
            onChangeText(text);
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onBlur();
          }}
          style={[
            noteStyles.input,
            { color: c.text, borderTopColor: c.border },
          ]}
        />
      )}
    </View>
  );
});

const noteStyles = StyleSheet.create({
  panel: {
    alignSelf: 'stretch',
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 13,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingVertical: 9,
    gap: 9,
  },
  content: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontWeight: '700', fontSize: 14, lineHeight: 20 },
  preview: { fontWeight: '500', fontSize: 13, lineHeight: 18 },
  up: { transform: [{ rotate: '180deg' }] },
  input: {
    minHeight: 92,
    maxHeight: 164,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 0,
    paddingTop: 10,
    paddingBottom: 14,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: fontFace('500'),
    textAlignVertical: 'top',
  },
});

export function ActiveWorkout({
  workout,
  data,
  training,
  onMinimize,
}: {
  onMinimize: () => void;
  workout: Workout;
  data: TrainingState;
  training: TrainingService;
}) {
  const t = useTranslation();
  const queryClient = useQueryClient();
  const {
    run,
    retry,
    clearError: clearActionError,
    pending,
    error,
  } = useAction(TRAINING_QUERY_KEYS);
  const edits = useSetEdits(training, workout.id);
  const { clearError: clearEditError } = edits;
  const clearError = useCallback(
    (key?: string) => {
      clearActionError(key);
      clearEditError(key);
    },
    [clearActionError, clearEditError],
  );
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const locale = usePreferences((s) => s.locale);
  const fr = locale === 'fr',
    optionsLabel = fr ? 'Options de la séance' : 'Workout options';
  const c = useTheme();
  const [guided, setGuided] = useState(false);
  const effort = usePreferences((s) => s.effort);
  const windowWidth = useSafeWindowWidth();
  const [measuredGridWidth, setMeasuredGridWidth] = useState<number | null>(
    null,
  );
  const gridWidth =
    measuredGridWidth ?? Math.max(0, Math.round(windowWidth - 68));
  const [invalidRows, setInvalidRows] = useState<Record<string, boolean>>({});

  const workoutRecords = useMemo(
    () => data.performance.recordsByWorkoutId[workout.id] ?? [],
    [data.performance.recordsByWorkoutId, workout.id],
  );
  const recordKeysRef = useRef<Set<string> | null>(null);
  useEffect(() => {
    const currentKeys = new Set(
      workoutRecords.map((r) => `${r.exerciseId}:${r.type}:${r.value}`),
    );
    if (recordKeysRef.current === null) {
      recordKeysRef.current = currentKeys;
      return;
    }
    let improved = false;
    for (const key of currentKeys) {
      if (!recordKeysRef.current.has(key)) {
        improved = true;
        break;
      }
    }
    recordKeysRef.current = currentKeys;
    if (improved) triggerHaptic('success');
  }, [workoutRecords]);

  const finishedHapticRef = useRef(false);
  const notifyWorkoutFinished = useCallback(() => {
    if (finishedHapticRef.current) return;
    const cached = queryClient.getQueryData<TrainingState>(['training']);
    const finished = cached?.history.some(
      (entry) => entry.id === workout.id && entry.status === 'FINISHED',
    );
    if (finished) {
      finishedHapticRef.current = true;
      triggerHaptic('success');
    }
  }, [queryClient, workout.id]);

  useEffect(() => {
    if (workout.status === 'FINISHED' && !finishedHapticRef.current) {
      finishedHapticRef.current = true;
      triggerHaptic('success');
    }
  }, [workout.status]);

  useEffect(
    () => () => {
      notifyWorkoutFinished();
    },
    [notifyWorkoutFinished],
  );

  const exercisesById = useMemo(
    () => new Map(data.exercises.map((e) => [e.id, e])),
    [data.exercises],
  );
  const nameFor = (id: string) => {
    const exercise = exercisesById.get(id);
    return exercise ? exerciseDisplayName(exercise, locale) : '';
  };
  const setsByWeId = useMemo(() => {
    const map = new Map<string, WorkoutSet[]>();
    for (const set of data.sets) {
      const list = map.get(set.workoutExerciseId);
      if (list) list.push(set);
      else map.set(set.workoutExerciseId, [set]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.position - b.position);
    }
    return map;
  }, [data.sets]);

  const items = useMemo(
    () =>
      data.workoutExercises
        .filter((e) => e.workoutId === workout.id)
        .sort((a, b) => a.position - b.position),
    [data.workoutExercises, workout.id],
  );
  const labels = useMemo(() => groupLabels(items), [items]);
  const sessionSets = useMemo(() => {
    const result: WorkoutSet[] = [];
    for (const item of items) {
      const list = setsByWeId.get(item.id);
      if (list) result.push(...list);
    }
    return result;
  }, [items, setsByWeId]);
  const nextSet = useMemo(
    () =>
      guided
        ? circuitSequence(items, sessionSets).find((set) => !set.completedAt)
        : undefined,
    [guided, items, sessionSets],
  );
  const nextItem = useMemo(
    () => items.find((item) => item.id === nextSet?.workoutExerciseId),
    [items, nextSet],
  );
  const summary = useMemo(() => summarizeSets(sessionSets), [sessionSets]);

  const blocked = pending || Object.values(invalidRows).some(Boolean);
  const finishingBlocked = blocked || edits.pending || edits.error;
  const onValidity = useCallback(
    (id: string, valid: boolean) =>
      setInvalidRows((previous) =>
        previous[id] === !valid ? previous : { ...previous, [id]: !valid },
      ),
    [],
  );
  const pickerRun = useCallback(
    (action: () => Promise<unknown>, key?: string) =>
      run(action, key, PICKER_QUERY_KEYS),
    [run],
  );
  const closeModal = useCallback(() => setActiveModal(null), []);
  const openExercise = useCallback((exercise: Exercise) => {
    setActiveModal({ kind: 'exerciseDetails', exercise });
  }, []);
  const saveExerciseNotes = useCallback(
    (id: string, notes: string) => {
      void run(() => training.editExercise(id, notes), `${id}-notes`);
    },
    [run, training],
  );

  const pickerOpen = activeModal?.kind === 'picker';
  const replacePickerItemId =
    activeModal?.kind === 'replacePicker' ? activeModal.itemId : null;
  const optionsOpen = activeModal?.kind === 'options';
  const reviewOpen = activeModal?.kind === 'review';
  const plateCalcModal =
    activeModal?.kind === 'plateCalculator' ? activeModal : null;
  const detailsExercise =
    activeModal?.kind === 'exerciseDetails' ? activeModal.exercise : null;
  const openPlateForSet = useCallback((weightKg: number, setId: string) => {
    setActiveModal({
      kind: 'plateCalculator',
      initialWeightKg: weightKg > 0 ? weightKg : undefined,
      targetSetId: setId,
    });
  }, []);
  const failure = (error || edits.error) && (
    <Card>
      <Label>{t('error')}</Label>
      <Button
        title={t('retry')}
        disabled={pending || edits.pending}
        onPress={() => void (edits.error ? edits.retry() : retry())}
      />
    </Card>
  );
  return (
    <RestTimer workout={workout} pending={pending}>
      <WorkoutHeader
        workout={workout}
        completed={summary.completedSets}
        total={sessionSets.length}
        volumeKg={summary.volumeKg}
        blocked={finishingBlocked}
        savingSet={edits.pending}
        optionsLabel={optionsLabel}
        onOptions={() => setActiveModal({ kind: 'options' })}
        onFinish={
          items.length ? () => setActiveModal({ kind: 'review' }) : undefined
        }
        onMinimize={onMinimize}
      />
      {!pickerOpen && !optionsOpen && failure}
      {items.map((item, itemIndex) => {
        if (guided && nextItem && item.id !== nextItem.id) return null;
        const exercise = exercisesById.get(item.exerciseId);
        const exerciseName = nameFor(item.exerciseId);
        const itemSets = setsByWeId.get(item.id) ?? EMPTY_SETS;
        const groupMembers = item.supersetGroupId
          ? items.filter((e) => e.supersetGroupId === item.supersetGroupId)
          : [];
        const trackingType = exercise?.trackingType ?? 'WEIGHT_REPS';
        // Keep the full set history below the inputs if an effort column needs the room.
        const showPrevious =
          trackingType === 'WEIGHT_REPS' &&
          gridWidth >= (effort === 'OFF' ? 264 : 295);
        return (
          <Card key={item.id}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
              }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText
                  style={{
                    fontWeight: '700',
                    fontSize: 12,
                    color: c.accent,
                    marginBottom: 5,
                  }}
                >
                  {`${fr ? 'Exercice' : 'Exercise'} ${String(itemIndex + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`}
                </AppText>
                <AppText
                  accessibilityRole="header"
                  style={{
                    fontSize: 22,
                    fontWeight: '800',
                    letterSpacing: -0.8,
                    color: c.text,
                  }}
                >
                  {labels[item.id] ? labels[item.id] + ' · ' : ''}
                  {exerciseName}
                </AppText>
              </View>
              {exercise && (
                <ExerciseDetailsButton
                  compact
                  exercise={exercise}
                  disabled={pending}
                  onOpen={openExercise}
                />
              )}
              <IconButton
                name="refresh-cw"
                color={c.accent}
                size={18}
                label={
                  exercise
                    ? `${t('replaceExercise')} · ${exerciseName}`
                    : t('replaceExercise')
                }
                disabled={pending}
                onPress={() =>
                  setActiveModal({ kind: 'replacePicker', itemId: item.id })
                }
              />
              <IconButton
                name="trash"
                color={c.muted}
                size={18}
                label={
                  exercise
                    ? `${t('removeExercise')} · ${exerciseName}`
                    : t('removeExercise')
                }
                disabled={pending}
                onPress={() =>
                  Alert.alert(
                    t('removeExercise'),
                    groupMembers.length > 0 && groupMembers.length <= 2
                      ? t('removeGroupedExercise')
                      : exerciseName || t('removeExercise'),
                    [
                      { text: t('cancel'), style: 'cancel' },
                      {
                        text: t('remove'),
                        style: 'destructive',
                        onPress: () => {
                          void run(async () => {
                            await training.removeExercise(item.id);
                            clearError(`${item.id}-notes`);
                            for (const s of itemSets) {
                              onValidity(s.id, true);
                              clearError(`complete-${s.id}`);
                              for (const f of SET_FIELD_KEYS)
                                clearError(`${s.id}-${f}`);
                            }
                          });
                        },
                      },
                    ],
                  )
                }
              />
            </View>
            <View
              testID={`set-grid-${item.id}`}
              onLayout={
                itemIndex === 0 || guided
                  ? (e) =>
                      setMeasuredGridWidth(
                        Math.round(e.nativeEvent.layout.width),
                      )
                  : undefined
              }
            >
              {itemSets.length > 0 && (
                <SetGridHeader
                  trackingType={trackingType}
                  showPrevious={showPrevious}
                />
              )}
              <ExerciseSets.Provider value={itemSets}>
                {itemSets.map(
                  (set, index) =>
                    (!guided || !nextSet || set.id === nextSet.id) && (
                      <SetRow
                        key={set.id}
                        saving={!!edits.writes[set.id]}
                        save={edits.save}
                        showPrevious={showPrevious}
                        previous={data.performance.previousBySetId[set.id]}
                        trackingType={trackingType}
                        onOpenPlateCalculator={openPlateForSet}
                        {...{
                          set,
                          index,
                          training,
                          run,
                          clearError,
                          pending,
                          onValidity,
                        }}
                      />
                    ),
                )}
              </ExerciseSets.Provider>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('addSet')}
              accessibilityState={{ disabled: pending }}
              disabled={pending}
              style={({ pressed }) => ({
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 7,
                borderRadius: 28,
                backgroundColor: c.soft,
                minHeight: 48,
                opacity: pending ? 0.45 : pressed ? 0.7 : 1,
              })}
              onPress={() => {
                void run(() => training.addSet(item.id));
              }}
            >
              <Icon name="plus" color={c.accent} size={20} />
              <AppText
                style={{ color: c.accent, fontWeight: '700', fontSize: 15 }}
              >
                {t('addSet')}
              </AppText>
            </Pressable>
            <ExerciseNoteSection
              itemId={item.id}
              exerciseName={exerciseName}
              initialNotes={item.notes}
              onCommit={saveExerciseNotes}
            />
          </Card>
        );
      })}
      {!items.length && (
        <View
          style={{
            alignItems: 'center',
            paddingTop: 20,
            paddingBottom: 8,
            gap: 16,
          }}
        >
          <View
            style={{ padding: 18, borderRadius: 40, backgroundColor: c.soft }}
          >
            <Icon name="dumbbell" size={36} color={c.accent} />
          </View>
          <AppText
            style={{
              textAlign: 'center',
              fontSize: 18,
              fontWeight: '700',
              color: c.text,
            }}
          >
            {fr
              ? 'Choisissez votre premier exercice'
              : 'Choose your first exercise'}
          </AppText>
        </View>
      )}
      <Button
        testID="workout-add-exercise"
        title={t('addExercise')}
        disabled={pending}
        secondary={items.length > 0}
        onPress={() =>
          setActiveModal((current) =>
            current?.kind === 'picker' ? null : { kind: 'picker' },
          )
        }
      />
      <Sheet
        fixedBody
        title={t('addExercise')}
        visible={pickerOpen}
        onClose={closeModal}
      >
        {failure}
        <ExercisePicker
          inModal
          exercises={data.exercises}
          onAddMany={(ids, requestId) =>
            training.addExercises(workout.id, ids, requestId)
          }
          onAddedSingle={closeModal}
          training={training}
          run={pickerRun}
          pending={pending}
        />
      </Sheet>
      <Sheet
        fixedBody
        title={t('replaceExercise')}
        visible={replacePickerItemId !== null}
        onClose={closeModal}
      >
        {failure}
        {replacePickerItemId && (
          <ExercisePicker
            inModal
            exercises={data.exercises}
            onAddMany={async (ids) => {
              const target = ids[0];
              if (target) {
                await training.replaceExercise(replacePickerItemId, target);
              }
            }}
            onAddedSingle={closeModal}
            training={training}
            run={pickerRun}
            pending={pending}
          />
        )}
      </Sheet>
      <Sheet
        title={optionsLabel}
        visible={optionsOpen}
        onClose={() => {
          onValidity('title', true);
          setActiveModal(null);
        }}
      >
        {failure}
        <LiveWorkoutFields
          workout={workout}
          invalidTitle={!!invalidRows.title}
          onValidityChange={(valid) => onValidity('title', valid)}
          onTitle={(title) => {
            void run(
              () => training.editWorkout(workout.id, { title }),
              'title',
            );
          }}
          onNotes={(notes) => {
            void run(
              () => training.editWorkout(workout.id, { notes }),
              'notes',
            );
          }}
        />
        <WorkoutOptions
          guided={guided}
          pending={pending}
          blocked={finishingBlocked}
          onGuide={
            guided || sessionSets.length > 1
              ? () => {
                  setGuided((v) => !v);
                  closeModal();
                }
              : undefined
          }
          organizer={
            items.length > 1 && (
              <GroupEditor
                inModal
                parent={{ workoutId: workout.id }}
                items={items.map((item) => ({
                  ...item,
                  name: nameFor(item.exerciseId),
                }))}
                groups={data.groups.filter((g) => g.workoutId === workout.id)}
                {...{ run, pending }}
              />
            )
          }
        />
        <Button
          testID="workout-options-plate-calculator"
          title={t('plateCalculator')}
          secondary
          disabled={pending}
          onPress={() => setActiveModal({ kind: 'plateCalculator' })}
        />
        <WorkoutRecords
          records={workoutRecords}
          exercises={data.exercises}
          provisional
          inSheet
        />
        {!items.length && (
          <Button
            title={t('finish')}
            disabled={finishingBlocked}
            onPress={() => setActiveModal({ kind: 'review' })}
          />
        )}
        <DiscardWorkout
          disabled={pending}
          onPress={() =>
            Alert.alert(t('discardTitle'), t('discardBody'), [
              { text: t('cancel'), style: 'cancel' },
              {
                text: t('discard'),
                style: 'destructive',
                onPress: () => {
                  void run(
                    () => training.finish(workout.id, true),
                    'discard-workout',
                    [...TRAINING_QUERY_KEYS, ['today']],
                  );
                },
              },
            ])
          }
        />
      </Sheet>
      {reviewOpen && (
        <WorkoutSummary
          workoutId={workout.id}
          onClose={() => {
            notifyWorkoutFinished();
            closeModal();
          }}
        />
      )}
      {detailsExercise && (
        <ExerciseDetails
          exercise={detailsExercise}
          trainingData={data}
          onClose={closeModal}
        />
      )}
      {plateCalcModal && (
        <PlateCalculator
          initialWeightKg={plateCalcModal.initialWeightKg}
          onApplyWeightKg={
            plateCalcModal.targetSetId
              ? (weightKg) => {
                  const targetSetId = plateCalcModal.targetSetId!;
                  void run(
                    () => training.updateSet(targetSetId, { weightKg }),
                    `${targetSetId}-weightKg`,
                  );
                }
              : undefined
          }
          onClose={closeModal}
        />
      )}
    </RestTimer>
  );
}
