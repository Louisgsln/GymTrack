import {
  Children,
  Fragment,
  isValidElement,
  type ReactNode,
  useEffect,
  useState,
} from 'react';
import { Alert, AppState, View } from 'react-native';
import { RestTimer } from './RestTimer';
import { Heading, CircleAction, Sheet } from '../../components/mobile';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useAction } from '../../hooks/useAction';
import { usePreferences } from '../../store/preferences';
import type { TrainingService } from '../../services/training';
import type { Exercise, Workout } from '../../types/entities';
import { summarizeSets, fromKg } from './calculations';
import { SetRow } from './SetRow';
import { ExercisePicker } from './ExercisePicker';
import { PreviousSet, WorkoutRecords } from './PerformanceView';
import { GroupEditor } from './GroupEditor';
import { circuitSequence, groupLabels } from './supersets';
import { ReorderButtons } from '../../components/ReorderButtons';
import { WorkoutSummary } from './WorkoutSummary';
import { ExerciseDetails, ExerciseDetailsButton } from './ExerciseDetails';

type TrainingState = Awaited<ReturnType<TrainingService['state']>>;

type ActiveModal =
  | null
  | { kind: 'picker' }
  | { kind: 'options' }
  | { kind: 'review' }
  | { kind: 'exerciseDetails'; exercise: Exercise };

const SET_FIELD_KEYS = [
  'weightKg',
  'reps',
  'rpe',
  'rir',
  'durationSeconds',
  'distanceMeters',
  'type',
] as const;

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
  const { run, retry, clearError, pending, error } = useAction();
  const [activeModal, setActiveModal] = useState<ActiveModal>(null);
  const fr = usePreferences((s) => s.locale) === 'fr',
    optionsLabel = fr ? 'Options de la séance' : 'Workout options';
  const [guided, setGuided] = useState(false);
  const [invalidRows, setInvalidRows] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(new Date().toISOString());
  const unit = usePreferences((s) => s.weightUnit);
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
  const items = data.workoutExercises
    .filter((e) => e.workoutId === workout.id)
    .sort((a, b) => a.position - b.position);
  const itemIds = new Set(items.map((e) => e.id));
  const labels = groupLabels(items);
  const nextSet = circuitSequence(items, data.sets).find(
    (set) => !set.completedAt,
  );
  const nextItem = items.find((item) => item.id === nextSet?.workoutExerciseId);
  const sessionSets = data.sets.filter((set) =>
    itemIds.has(set.workoutExerciseId),
  );
  const summary = summarizeSets(sessionSets);
  const elapsed = Math.max(
    0,
    Math.floor((Date.parse(now) - Date.parse(workout.startedAt)) / 1000),
  );
  const clock = [
    ...(elapsed >= 3600 ? [Math.floor(elapsed / 3600)] : []),
    Math.floor(elapsed / 60) % 60,
    elapsed % 60,
  ]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
  const blocked = pending || Object.values(invalidRows).some(Boolean);
  const onValidity = (id: string, valid: boolean) =>
    setInvalidRows((previous) => ({ ...previous, [id]: !valid }));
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
    <RestTimer {...{ workout, now, run, pending }}>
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
            <Label metric>{clock}</Label>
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
          <Label>{`${t('nextExercise')} · ${labels[nextItem.id] ?? ''} ${data.exercises.find((e) => e.id === nextItem.exerciseId)?.name} · ${t('set')} ${
            data.sets
              .filter((s) => s.workoutExerciseId === nextItem.id)
              .sort((a, b) => a.position - b.position)
              .findIndex((s) => s.id === nextSet?.id) + 1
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
          const exercise = data.exercises.find(
            (entry) => entry.id === item.exerciseId,
          );
          const itemSets = data.sets
            .filter((s) => s.workoutExerciseId === item.id)
            .sort((a, b) => a.position - b.position);
          const groupMembers = item.supersetGroupId
            ? items.filter((e) => e.supersetGroupId === item.supersetGroupId)
            : [];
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
              {itemSets.map(
                (set, index) =>
                  (!guided || !nextSet || set.id === nextSet.id) && (
                    <View key={set.id} style={{ gap: 6 }}>
                      <PreviousSet
                        previous={data.performance.previousBySetId[set.id]}
                        trackingType={exercise?.trackingType ?? 'WEIGHT_REPS'}
                      />
                      <SetRow
                        options={
                          <ReorderButtons
                            ids={itemSets.map((s) => s.id)}
                            id={set.id}
                            disabled={pending}
                            onReorder={(ids) => {
                              void run(() =>
                                training.reorderSets(item.id, ids),
                              );
                            }}
                          />
                        }
                        trackingType={exercise?.trackingType ?? 'WEIGHT_REPS'}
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
                    </View>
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

              {exercise && (
                <ExerciseDetailsButton
                  exercise={exercise}
                  disabled={pending}
                  onOpen={(ex) =>
                    setActiveModal({ kind: 'exerciseDetails', exercise: ex })
                  }
                />
              )}
              <Field
                label={t('exerciseNotes')}
                defaultValue={item.notes}
                multiline
                maxLength={5000}
                onChangeText={(notes) => {
                  void run(
                    () => training.editExercise(item.id, notes),
                    `${item.id}-notes`,
                  );
                }}
              />
            </Card>
          );
        })}
      <WorkoutRecords
        records={data.performance.recordsByWorkoutId[workout.id] ?? []}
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
      <Sheet
        title={t('addExercise')}
        visible={pickerOpen}
        onClose={() => setActiveModal(null)}
      >
        {failure}
        <ExercisePicker
          inModal
          exercises={data.exercises}
          onAddMany={(ids, requestId) =>
            training.addExercises(workout.id, ids, requestId)
          }
          {...{ training, run, pending }}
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
          <Field
            label={t('workoutTitle')}
            defaultValue={workout.title}
            maxLength={160}
            onChangeText={(title) => {
              onValidity('title', !!title.trim());
              if (title.trim())
                void run(
                  () => training.editWorkout(workout.id, { title }),
                  'title',
                );
            }}
          />
          {invalidRows.title && <Label>{t('validation')}</Label>}
          <Field
            label={t('notes')}
            defaultValue={workout.notes}
            multiline
            maxLength={10000}
            onChangeText={(notes) => {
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
              name:
                data.exercises.find((e) => e.id === item.exerciseId)?.name ??
                '',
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
          onClose={() => setActiveModal(null)}
        />
      )}
      {detailsExercise && (
        <ExerciseDetails
          exercise={detailsExercise}
          onClose={() => setActiveModal(null)}
        />
      )}
    </RestTimer>
  );
}
