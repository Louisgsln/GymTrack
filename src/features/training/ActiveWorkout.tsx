import {
  type MutableRefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as RN from 'react-native';
import { Alert, Pressable, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RestTimer } from './RestTimer';
import { ExerciseRest } from './ExerciseRest';
import { WorkoutHeader, WorkoutToolbar } from './WorkoutHeader';
import { Sheet } from '../../components/mobile';
import { AppText } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { useServices } from '../../providers/AppProvider';
import { WorkoutFields } from './WorkoutFields';
import { WorkoutOptions, WorkoutEndActions } from './WorkoutOptions';
import { Button, Card, Label } from '../../components/ui';
import { iconTile } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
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
import { exerciseDisplayName } from './exerciseNames';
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
  | { kind: 'plateCalculator'; initialWeightKg?: number; targetSetId: string }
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
  onCommit: (text: string) => unknown | Promise<unknown>;
};

function useDebouncedText({
  debounceMs = 300,
  validate,
  onValidityChange,
  onCommit,
}: DebouncedTextProps) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  const inflight = useRef<Promise<unknown> | null>(null);
  const commitRef = useRef(onCommit);
  useEffect(() => {
    commitRef.current = onCommit;
  }, [onCommit]);

  const flush = useCallback((): boolean | Promise<boolean> => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (pending.current !== null) {
      const next = pending.current;
      pending.current = null;
      const result = commitRef.current(next);
      if (result instanceof Promise) {
        inflight.current = result;
        return result
          .then(
            (value) => value !== false,
            () => false,
          )
          .finally(() => {
            if (inflight.current === result) inflight.current = null;
          });
      }
      return result !== false;
    }
    if (inflight.current !== null) {
      return inflight.current.then(
        (value) => value !== false,
        () => false,
      );
    }
    return true;
  }, []);

  useEffect(
    () => () => {
      void flush();
    },
    [flush],
  );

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
      void flush();
    } else {
      timer.current = setTimeout(() => {
        void flush();
      }, debounceMs);
    }
  };
  return {
    onBlur: () => {
      void flush();
    },
    onChangeText,
    flush,
  };
}

function LiveWorkoutFields({
  workout,
  invalidTitle,
  flushRef,
  onValidityChange,
  onTitle,
  onNotes,
}: {
  workout: Workout;
  invalidTitle: boolean;
  flushRef?: MutableRefObject<(() => boolean | Promise<boolean>) | null>;
  onValidityChange: (valid: boolean) => void;
  onTitle: (title: string) => unknown | Promise<unknown>;
  onNotes: (notes: string) => unknown | Promise<unknown>;
}) {
  const { flush: flushTitle, ...title } = useDebouncedText({
    validate: (text) => Boolean(text.trim()),
    onValidityChange,
    onCommit: onTitle,
  });
  const { flush: flushNotes, ...notes } = useDebouncedText({
    onCommit: onNotes,
  });
  useEffect(() => {
    if (!flushRef) return;
    flushRef.current = () => {
      const titleResult = flushTitle();
      if (titleResult instanceof Promise) {
        return titleResult.then(async (titleOk) => {
          const notesOk = await flushNotes();
          return titleOk && notesOk;
        });
      }
      const notesResult = flushNotes();
      if (notesResult instanceof Promise) {
        return notesResult.then((notesOk) => titleResult && notesOk);
      }
      return titleResult && notesResult;
    };
    return () => {
      flushRef.current = null;
    };
  }, [flushRef, flushNotes, flushTitle]);
  return (
    <WorkoutFields
      invalidTitle={invalidTitle}
      title={{ defaultValue: workout.title, ...title }}
      notes={{ defaultValue: workout.notes, ...notes }}
    />
  );
}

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
  const { restTimer, supersets } = useServices();
  const restDefault = useQuery({
    queryKey: ['restSettings', workout.ownerId, 'exercise-default'],
    queryFn: () => restTimer.exerciseDefault(),
  });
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
  const liveFieldsFlushRef = useRef<(() => boolean | Promise<boolean>) | null>(
    null,
  );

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
  const items = useMemo(
    () =>
      data.workoutExercises
        .filter((e) => e.workoutId === workout.id)
        .sort((a, b) => a.position - b.position),
    [data.workoutExercises, workout.id],
  );
  const activeItemIds = useMemo(
    () => new Set(items.map((item) => item.id)),
    [items],
  );
  const setsByWeId = useMemo(() => {
    const map = new Map<string, WorkoutSet[]>();
    for (const set of data.sets) {
      if (!activeItemIds.has(set.workoutExerciseId)) continue;
      const list = map.get(set.workoutExerciseId);
      if (list) list.push(set);
      else map.set(set.workoutExerciseId, [set]);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.position - b.position);
    }
    return map;
  }, [activeItemIds, data.sets]);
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
  const summary = useMemo(() => {
    const { completedSets } = summarizeSets(sessionSets);
    const weightedSets: WorkoutSet[] = [];
    for (const item of items) {
      const exercise = exercisesById.get(item.exerciseId);
      if (exercise?.trackingType !== 'WEIGHT_REPS') continue;
      const list = setsByWeId.get(item.id);
      if (list) weightedSets.push(...list);
    }
    const { volumeKg } = summarizeSets(weightedSets);
    return { completedSets, volumeKg };
  }, [exercisesById, items, sessionSets, setsByWeId]);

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
  const startRest = (seconds: number) => {
    const requestId = training.newExerciseId();
    return run(
      () =>
        restTimer.command({
          requestId,
          workoutId: workout.id,
          action: { type: 'START', seconds, remember: false },
        }),
      'manual-rest',
    );
  };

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
    <RestTimer
      workout={workout}
      pending={pending}
      onMinimize={onMinimize}
      toolbar={
        <WorkoutToolbar
          blocked={finishingBlocked}
          savingSet={edits.pending}
          onFinish={
            items.length ? () => setActiveModal({ kind: 'review' }) : undefined
          }
          onMinimize={onMinimize}
        />
      }
      lastCompletedAt={sessionSets.reduce(
        (latest, set) =>
          set.completedAt && set.completedAt > latest
            ? set.completedAt
            : latest,
        '',
      )}
    >
      <WorkoutHeader
        workout={workout}
        completed={summary.completedSets}
        total={sessionSets.length}
        volumeKg={summary.volumeKg}
        optionsLabel={optionsLabel}
        onOptions={() => setActiveModal({ kind: 'options' })}
      />
      {!pickerOpen && !optionsOpen && failure}
      {restDefault.isError && (
        <Button
          title={t('retryRestSettings')}
          secondary
          disabled={restDefault.isFetching}
          onPress={() => void restDefault.refetch()}
        />
      )}
      {items.map((item, itemIndex) => {
        if (guided && nextItem && item.id !== nextItem.id) return null;
        const exercise = exercisesById.get(item.exerciseId);
        const exerciseName = nameFor(item.exerciseId);
        const itemSets = setsByWeId.get(item.id) ?? EMPTY_SETS;
        const group = item.supersetGroupId
          ? data.groups.find((g) => g.id === item.supersetGroupId)
          : undefined;
        const restSeconds =
          group?.restSeconds ??
          item.restSeconds ??
          restDefault.data ??
          exercise?.defaultRestSeconds ??
          90;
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
                            clearError(`${item.id}-rest`);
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
            <ExerciseRest
              itemId={item.id}
              exerciseName={exerciseName}
              seconds={restSeconds}
              disabled={
                pending ||
                (!group && item.restSeconds == null && restDefault.isPending)
              }
              grouped={!!group}
              onSave={(seconds) =>
                run(async () => {
                  if (group) await supersets.updateRest(group.id, seconds);
                  else await training.setExerciseRest(item.id, seconds);
                }, `${item.id}-rest`)
              }
              onStart={startRest}
            />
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
                borderRadius: radius.md,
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
          <View style={iconTile(c, 64)}>
            <Icon name="dumbbell" size={32} color={c.accent} />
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
            allowMultiple={false}
            exercises={data.exercises}
            onAddMany={async (ids) => {
              const target = ids[0];
              if (target) {
                await training.replaceExercise(replacePickerItemId, target);
              }
            }}
            onAddedSingle={closeModal}
            onAddedMultiple={closeModal}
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
          flushRef={liveFieldsFlushRef}
          onValidityChange={(valid) => onValidity('title', valid)}
          onTitle={(title) =>
            run(() => training.editWorkout(workout.id, { title }), 'title')
          }
          onNotes={(notes) =>
            run(() => training.editWorkout(workout.id, { notes }), 'notes')
          }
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
        <WorkoutRecords
          records={workoutRecords}
          exercises={data.exercises}
          provisional
          inSheet
        />
        <WorkoutEndActions
          pending={pending}
          finishingBlocked={finishingBlocked || items.length === 0}
          onFinish={() => {
            const flushResult = liveFieldsFlushRef.current?.();
            if (flushResult instanceof Promise) {
              void flushResult.then((ok) => {
                if (ok) setActiveModal({ kind: 'review' });
              });
            } else if (flushResult !== false) {
              setActiveModal({ kind: 'review' });
            }
          }}
          onDiscard={() =>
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
          onApplyWeightKg={(weightKg) => {
            const { targetSetId } = plateCalcModal;
            void run(
              () => training.updateSet(targetSetId, { weightKg }),
              `${targetSetId}-weightKg`,
            );
          }}
          onClose={closeModal}
        />
      )}
    </RestTimer>
  );
}
