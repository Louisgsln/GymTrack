import {
  Children,
  Fragment,
  isValidElement,
  memo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, AppState, Pressable, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { RestTimer } from './RestTimer';
import { Heading, CircleAction, Sheet } from '../../components/mobile';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import { useTranslation } from '../../i18n/useTranslation';
import { useAction, type ActionQueryKeys } from '../../hooks/useAction';
import { usePreferences } from '../../store/preferences';
import type { TrainingService } from '../../services/training';
import type { Exercise, Workout, WorkoutSet } from '../../types/entities';
import { summarizeSets, fromKg } from './calculations';
import { SetRow } from './SetRow';
import { SetGridHeader } from './SetTargetFields';
import { ExercisePicker } from './ExercisePicker';
import { WorkoutRecords } from './PerformanceView';
import { GroupEditor } from './GroupEditor';
import { circuitSequence, groupLabels } from './supersets';
import { ReorderButtons } from '../../components/ReorderButtons';
import { WorkoutSummary } from './WorkoutSummary';
import { ExerciseDetails, ExerciseDetailsButton } from './ExerciseDetails';
import { triggerHaptic } from '../../utils/haptics';

type TrainingState = Awaited<ReturnType<TrainingService['state']>>;

type ActiveModal =
  | null
  | { kind: 'picker' }
  | { kind: 'options' }
  | { kind: 'review' }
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

/** Isolated 1 Hz leaf clock so ticking never re-renders ActiveWorkout or its SetRows. */
const ElapsedClock = memo(function ElapsedClock({
  startedAt,
}: {
  startedAt: string;
}) {
  const [now, setNow] = useState(() => new Date().toISOString());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date().toISOString()), 1000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(new Date().toISOString());
    });
    return () => {
      clearInterval(id);
      subscription.remove();
    };
  }, []);
  const elapsed = Math.max(
    0,
    Math.floor((Date.parse(now) - Date.parse(startedAt)) / 1000),
  );
  const clock = [
    ...(elapsed >= 3600 ? [Math.floor(elapsed / 3600)] : []),
    Math.floor(elapsed / 60) % 60,
    elapsed % 60,
  ]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
  return <Label metric>{clock}</Label>;
});

function DebouncedTextField({
  label,
  defaultValue,
  maxLength,
  multiline,
  debounceMs = 300,
  validate,
  onValidityChange,
  onCommit,
}: {
  label: string;
  defaultValue: string;
  maxLength: number;
  multiline?: boolean;
  debounceMs?: number;
  validate?: (text: string) => boolean;
  onValidityChange?: (valid: boolean) => void;
  onCommit: (text: string) => void;
}) {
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

  return (
    <Field
      label={label}
      defaultValue={defaultValue}
      multiline={multiline}
      maxLength={maxLength}
      onBlur={flush}
      onChangeText={(text) => {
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
      }}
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
  onCommit: (notes: string) => void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const [open, setOpen] = useState(() => initialNotes.trim().length > 0);
  if (!open) {
    return (
      <Pressable
        testID={`exercise-note-toggle-${itemId}`}
        accessibilityRole="button"
        accessibilityLabel={`${t('exerciseNoteButton')} · ${exerciseName}`}
        disabled={false}
        onPress={() => setOpen(true)}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          minHeight: 44,
          paddingHorizontal: 10,
          borderRadius: 10,
          alignSelf: 'flex-start',
          backgroundColor: pressed ? c.soft : 'transparent',
        })}
      >
        <Icon name="notebook" size={16} color={c.muted} />
        <AppText style={{ color: c.muted, fontSize: 13, fontWeight: '600' }}>
          {t('exerciseNoteButton')}
        </AppText>
      </Pressable>
    );
  }
  return (
    <View style={{ gap: 4 }}>
      <DebouncedTextField
        label={t('exerciseNotes')}
        defaultValue={initialNotes}
        multiline
        maxLength={5000}
        onCommit={onCommit}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('hideExerciseNote')} · ${exerciseName}`}
        disabled={false}
        onPress={() => setOpen(false)}
        style={({ pressed }) => ({
          alignSelf: 'flex-end',
          minHeight: 44,
          justifyContent: 'center',
          paddingHorizontal: 8,
          borderRadius: 8,
          backgroundColor: pressed ? c.soft : 'transparent',
        })}
      >
        <AppText style={{ color: c.muted, fontSize: 12, fontWeight: '600' }}>
          {t('hideExerciseNote')}
        </AppText>
      </Pressable>
    </View>
  );
});

/**
 * Separates inline tool triggers (e.g. MenuRow) from overlay modal tools (e.g. PlateCalculator)
 * so an overlay modal is never nested inside the Options <Sheet> <Modal> on iOS.
 */
function splitToolElements(node: ReactNode): {
  inline: ReactNode[];
  overlays: ReactNode[];
} {
  const inline: ReactNode[] = [];
  const overlays: ReactNode[] = [];
  const walk = (item: ReactNode) => {
    Children.forEach(item, (child) => {
      if (!child) return;
      if (isValidElement<{ children?: ReactNode; onClose?: unknown }>(child)) {
        if (child.type === Fragment) {
          walk(child.props.children);
          return;
        }
        if (typeof child.props?.onClose === 'function') {
          overlays.push(child);
          return;
        }
      }
      inline.push(child);
    });
  };
  walk(node);
  return { inline, overlays };
}

export function ActiveWorkout({
  workout,
  data,
  training,
  tools,
}: {
  tools?: ReactNode;
  workout: Workout;
  data: TrainingState;
  training: TrainingService;
}) {
  const t = useTranslation();
  const queryClient = useQueryClient();
  const { run, retry, clearError, pending, error } =
    useAction(TRAINING_QUERY_KEYS);
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const fr = usePreferences((s) => s.locale) === 'fr',
    optionsLabel = fr ? 'Options de la séance' : 'Workout options';
  const [guided, setGuided] = useState(false);
  const [invalidRows, setInvalidRows] = useState<Record<string, boolean>>({});
  const unit = usePreferences((s) => s.weightUnit);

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
    () => circuitSequence(items, sessionSets).find((set) => !set.completedAt),
    [items, sessionSets],
  );
  const nextItem = useMemo(
    () => items.find((item) => item.id === nextSet?.workoutExerciseId),
    [items, nextSet],
  );
  const summary = useMemo(() => summarizeSets(sessionSets), [sessionSets]);

  const blocked = pending || Object.values(invalidRows).some(Boolean);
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

  const { inline: inlineTools, overlays: toolOverlays } =
    splitToolElements(tools);
  const hasToolOverlay = toolOverlays.length > 0;
  const pickerOpen = activeModal?.kind === 'picker' && !hasToolOverlay;
  const optionsOpen = activeModal?.kind === 'options' && !hasToolOverlay;
  const reviewOpen = activeModal?.kind === 'review' && !hasToolOverlay;
  const detailsExercise =
    activeModal?.kind === 'exerciseDetails' && !hasToolOverlay
      ? activeModal.exercise
      : null;
  const failure = error && (
    <Card>
      <Label>{t('error')}</Label>
      <Button
        title={t('retry')}
        disabled={pending}
        onPress={() => void retry()}
      />
    </Card>
  );
  return (
    <RestTimer {...{ workout, run, pending }}>
      <Heading
        title={workout.title}
        detail={fr ? 'Séance en cours' : 'Workout in progress'}
        testID="active-workout-title"
        action={
          <CircleAction
            icon="ellipsis"
            label={optionsLabel}
            onPress={() => setActiveModal({ kind: 'options' })}
          />
        }
      />
      <Card>
        <Row>
          <View style={{ flex: 1, minWidth: 100 }}>
            <Label muted>{t('elapsed')}</Label>
            <ElapsedClock startedAt={workout.startedAt} />
          </View>
          {sessionSets.length > 0 && (
            <View style={{ alignItems: 'flex-end' }}>
              <Label muted>{t('completedSets')}</Label>
              <Label large>
                {summary.completedSets + ' / ' + sessionSets.length}
              </Label>
            </View>
          )}
        </Row>
        {summary.volumeKg > 0 && (
          <Label muted>
            {Number(fromKg(summary.volumeKg, unit).toFixed(1)) + ' ' + unit}
          </Label>
        )}
        {blocked && <Label muted>{t(pending ? 'saving' : 'validation')}</Label>}
      </Card>
      {!pickerOpen && !optionsOpen && failure}
      {items.length > 0 && (
        <Button
          title={t('finish')}
          disabled={blocked}
          onPress={() => setActiveModal({ kind: 'review' })}
        />
      )}
      {nextItem && (
        <Card>
          <Label>{`${t('nextExercise')} · ${labels[nextItem.id] ?? ''} ${exercisesById.get(nextItem.exerciseId)?.name} · ${t('set')} ${
            (setsByWeId.get(nextItem.id) ?? EMPTY_SETS).findIndex(
              (s) => s.id === nextSet?.id,
            ) + 1
          }`}</Label>
          <Button
            secondary
            title={t(guided ? 'showAllSets' : 'followCircuit')}
            disabled={blocked}
            onPress={() => setGuided((v) => !v)}
          />
        </Card>
      )}
      {items
        .filter((item) => !guided || !nextItem || item.id === nextItem.id)
        .map((item) => {
          const exercise = exercisesById.get(item.exerciseId);
          const itemSets = setsByWeId.get(item.id) ?? EMPTY_SETS;
          const groupMembers = item.supersetGroupId
            ? items.filter((e) => e.supersetGroupId === item.supersetGroupId)
            : [];
          const trackingType = exercise?.trackingType ?? 'WEIGHT_REPS';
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
                  <Label large>
                    {labels[item.id] ? labels[item.id] + ' · ' : ''}
                    {exercise?.name}
                  </Label>
                </View>
                <CircleAction
                  icon="x"
                  label={
                    exercise
                      ? `${t('removeExercise')} · ${exercise.name}`
                      : t('removeExercise')
                  }
                  disabled={pending}
                  onPress={() =>
                    Alert.alert(
                      t('removeExercise'),
                      groupMembers.length > 0 && groupMembers.length <= 2
                        ? t('removeGroupedExercise')
                        : (exercise?.name ?? t('removeExercise')),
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
              {itemSets.length > 0 && (
                <SetGridHeader trackingType={trackingType} />
              )}
              {itemSets.map(
                (set, index) =>
                  (!guided || !nextSet || set.id === nextSet.id) && (
                    <SetRow
                      key={set.id}
                      previous={data.performance.previousBySetId[set.id]}
                      options={
                        <ReorderButtons
                          ids={itemSets.map((s) => s.id)}
                          id={set.id}
                          disabled={pending}
                          onReorder={(ids) => {
                            void run(() => training.reorderSets(item.id, ids));
                          }}
                        />
                      }
                      trackingType={trackingType}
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
              <Button
                title={t('addSet')}
                secondary
                disabled={pending}
                onPress={() => {
                  void run(() => training.addSet(item.id));
                }}
              />
              <Row>
                {exercise && (
                  <ExerciseDetailsButton
                    exercise={exercise}
                    disabled={pending}
                    onOpen={(ex) =>
                      setActiveModal({ kind: 'exerciseDetails', exercise: ex })
                    }
                  />
                )}
                <ExerciseNoteSection
                  itemId={item.id}
                  exerciseName={exercise?.name ?? ''}
                  initialNotes={item.notes}
                  onCommit={(notes) => {
                    void run(
                      () => training.editExercise(item.id, notes),
                      `${item.id}-notes`,
                    );
                  }}
                />
              </Row>
            </Card>
          );
        })}
      <WorkoutRecords
        records={workoutRecords}
        exercises={data.exercises}
        provisional
      />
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
      <Sheet title={t('addExercise')} visible={pickerOpen} onClose={closeModal}>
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
        title={optionsLabel}
        visible={optionsOpen}
        onClose={() => {
          onValidity('title', true);
          setActiveModal(null);
        }}
      >
        {failure}
        <Card>
          <DebouncedTextField
            label={t('workoutTitle')}
            defaultValue={workout.title}
            maxLength={160}
            validate={(title) => Boolean(title.trim())}
            onValidityChange={(valid) => onValidity('title', valid)}
            onCommit={(title) => {
              void run(
                () => training.editWorkout(workout.id, { title }),
                'title',
              );
            }}
          />
          {invalidRows.title && <Label>{t('validation')}</Label>}
          <DebouncedTextField
            label={t('notes')}
            defaultValue={workout.notes}
            multiline
            maxLength={10000}
            onCommit={(notes) => {
              void run(
                () => training.editWorkout(workout.id, { notes }),
                'notes',
              );
            }}
          />
        </Card>
        {inlineTools}
        {items.length > 1 && (
          <GroupEditor
            parent={{ workoutId: workout.id }}
            items={items.map((item) => ({
              ...item,
              name: exercisesById.get(item.exerciseId)?.name ?? '',
            }))}
            groups={data.groups.filter((g) => g.workoutId === workout.id)}
            {...{ run, pending }}
          />
        )}
        <Button
          title={t('discard')}
          secondary
          disabled={pending}
          onPress={() =>
            Alert.alert(t('discardTitle'), t('discardBody'), [
              { text: t('cancel'), style: 'cancel' },
              {
                text: t('discard'),
                style: 'destructive',
                onPress: () => {
                  void run(() => training.finish(workout.id, true));
                },
              },
            ])
          }
        />
        {!items.length && (
          <Button
            secondary
            title={t('finish')}
            disabled={blocked}
            onPress={() => setActiveModal({ kind: 'review' })}
          />
        )}
      </Sheet>
      {hasToolOverlay && toolOverlays}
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
        <ExerciseDetails exercise={detailsExercise} onClose={closeModal} />
      )}
    </RestTimer>
  );
}
