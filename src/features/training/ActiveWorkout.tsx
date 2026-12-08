import { type ReactNode, useEffect, useState } from 'react';
import { Alert, AppState, View } from 'react-native';
import { RestTimer } from './RestTimer';
import { Heading, CircleAction, Sheet } from '../../components/mobile';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useAction } from '../../hooks/useAction';
import { usePreferences } from '../../store/preferences';
import type { TrainingService } from '../../services/training';
import type { Workout } from '../../types/entities';
import { summarizeSets, fromKg } from './calculations';
import { SetRow } from './SetRow';
import { ExercisePicker } from './ExercisePicker';
import { PreviousSet, WorkoutRecords } from './PerformanceView';
import { GroupEditor } from './GroupEditor';
import { circuitSequence, groupLabels } from './supersets';
import { ReorderButtons } from '../../components/ReorderButtons';
import { WorkoutSummary } from './WorkoutSummary';
import { ExerciseDetailsButton } from './ExerciseDetails';

type TrainingState = Awaited<ReturnType<TrainingService['state']>>;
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
  const { run, retry, pending, error } = useAction();
  const [details, setDetails] = useState(false);
  const fr = usePreferences((s) => s.locale) === 'fr',
    optionsLabel = fr ? 'Options de la séance' : 'Workout options';
  const [picker, setPicker] = useState(false);
  const [reviewing, setReviewing] = useState(false);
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
  const failure = error && (
    <>
      <Label>{t('error')}</Label>
      <Button
        title={t('retry')}
        disabled={pending}
        onPress={() => void retry()}
      />
    </>
  );
  const review = reviewing && (
    <WorkoutSummary
      workoutId={workout.id}
      onClose={() => setReviewing(false)}
    />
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
            onPress={() => setDetails(true)}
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
      {items.length > 0 && (
        <Button
          title={t('finish')}
          disabled={blocked || error}
          onPress={() => setReviewing(true)}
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
            disabled={blocked || error}
            onPress={() => setGuided((v) => !v)}
          />
        </Card>
      )}
      {items
        .filter((item) => !guided || !nextItem || item.id === nextItem.id)
        .map((item) => (
          <Card key={item.id}>
            <Label large>
              {labels[item.id] ? labels[item.id] + ' · ' : ''}
              {
                data.exercises.find(
                  (exercise) => exercise.id === item.exerciseId,
                )?.name
              }
            </Label>
            {data.sets
              .filter((s) => s.workoutExerciseId === item.id)
              .sort((a, b) => a.position - b.position)
              .map(
                (set, index) =>
                  (!guided || !nextSet || set.id === nextSet.id) && (
                    <View key={set.id} style={{ gap: 6 }}>
                      <PreviousSet
                        previous={data.performance.previousBySetId[set.id]}
                        trackingType={
                          data.exercises.find((e) => e.id === item.exerciseId)
                            ?.trackingType ?? 'WEIGHT_REPS'
                        }
                      />
                      <SetRow
                        options={
                          <ReorderButtons
                            ids={data.sets
                              .filter((s) => s.workoutExerciseId === item.id)
                              .sort((a, b) => a.position - b.position)
                              .map((s) => s.id)}
                            id={set.id}
                            disabled={pending}
                            onReorder={(ids) => {
                              void run(() =>
                                training.reorderSets(item.id, ids),
                              );
                            }}
                          />
                        }
                        trackingType={
                          data.exercises.find((e) => e.id === item.exerciseId)
                            ?.trackingType ?? 'WEIGHT_REPS'
                        }
                        {...{
                          set,
                          index,
                          training,
                          run,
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

            {data.exercises.find((e) => e.id === item.exerciseId) && (
              <ExerciseDetailsButton
                exercise={data.exercises.find((e) => e.id === item.exerciseId)!}
                disabled={pending}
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
        ))}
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
        onPress={() => setPicker((open) => !open)}
      />
      <Sheet
        title={t('addExercise')}
        visible={picker}
        onClose={() => setPicker(false)}
      >
        {failure}
        <ExercisePicker
          exercises={data.exercises}
          onAddMany={(ids, requestId) =>
            training.addExercises(workout.id, ids, requestId)
          }
          {...{ training, run, pending }}
        />
      </Sheet>
      {!picker && !details && failure}
      <Sheet
        title={optionsLabel}
        visible={details}
        onClose={() => {
          onValidity('title', true);
          setDetails(false);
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
        {tools}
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
            disabled={blocked || error}
            onPress={() => setReviewing(true)}
          />
        )}
        {review}
      </Sheet>
      {!details && review}
    </RestTimer>
  );
}
