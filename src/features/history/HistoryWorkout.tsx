import { Button, Card, Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import type { TrainingService } from '../../services/training';
import type { Workout } from '../../types/entities';
import { fromKg } from '../training/calculations';
import { groupLabels } from '../training/supersets';
import { WorkoutRecords } from '../training/PerformanceView';
import { HistoryRoutineActions } from '../routines/HistoryRoutineActions';
import { formatSetValues } from './formatSet';
import { useState } from 'react';
import { WorkoutShare } from './WorkoutShare';
import { WorkoutMedia } from '../media/WorkoutMedia';
import { workoutSummary } from '../training/summary';
import { WorkoutSummaryMetrics } from '../training/WorkoutSummaryMetrics';
import { ExerciseDetailsButton } from '../training/ExerciseDetails';

export type HistoryData = Awaited<ReturnType<TrainingService['state']>>;
export function HistoryWorkout({
  workout,
  data,
  expanded,
  onToggle,
}: {
  workout: Workout;
  data: HistoryData;
  expanded: boolean;
  onToggle(): void;
}) {
  const t = useTranslation();
  const [sharing, setSharing] = useState(false);
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const items = data.workoutExercises
    .filter((e) => e.workoutId === workout.id)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const ids = new Set(items.map((e) => e.id));
  const sets = data.sets.filter(
    (s) => ids.has(s.workoutExerciseId) && !s.deletedAt,
  );
  const summary = workoutSummary(
    workout,
    data.exercises,
    items,
    sets,
    workout.finishedAt ?? workout.startedAt,
  );
  const labels = groupLabels(items);
  return (
    <Card>
      <Label large>{workout.title}</Label>
      <Label muted>{new Date(workout.startedAt).toLocaleString(locale)}</Label>
      <Label>{`${t('completedSets')} · ${summary.completedSets}`}</Label>
      <Label>{`${t('volume')} · ${number(fromKg(summary.volumeKg, unit))} ${unit}`}</Label>
      <Label>{`${t('elapsed')} · ${Math.max(0, Math.floor((Date.parse(workout.finishedAt ?? workout.startedAt) - Date.parse(workout.startedAt)) / 60000))} ${t('minutes')}`}</Label>
      <Button
        title={t(expanded ? 'close' : 'details')}
        secondary
        onPress={onToggle}
      />
      {expanded && (
        <>
          <Label>{workout.notes}</Label>
          <WorkoutSummaryMetrics
            summary={workoutSummary(
              workout,
              data.exercises,
              items,
              sets,
              workout.finishedAt ?? workout.startedAt,
            )}
          />
          <Label>{`${t('summaryPrivacy')} · ${t(workout.privacy)}`}</Label>
          <Label>
            {workout.caloriesKcal == null
              ? t('summaryUnknownCalories')
              : `${number(workout.caloriesKcal)} kcal`}
          </Label>
          <HistoryRoutineActions workout={workout} />
          <WorkoutMedia workoutId={workout.id} />
          {sharing ? (
            <WorkoutShare id={workout.id} onClose={() => setSharing(false)} />
          ) : (
            <Button
              title={t('shareWorkout')}
              secondary
              onPress={() => setSharing(true)}
            />
          )}
          <WorkoutRecords
            records={data.performance.recordsByWorkoutId[workout.id] ?? []}
            exercises={data.exercises}
          />
          {items.map((item) => {
            const exercise = data.exercises.find(
              (e) => e.id === item.exerciseId,
            );
            const completed = sets
              .filter((s) => s.workoutExerciseId === item.id && s.completedAt)
              .sort(
                (a, b) => a.position - b.position || a.id.localeCompare(b.id),
              );
            return (
              <Card key={item.id}>
                <Label>{`${labels[item.id] ? `${labels[item.id]} · ` : ''}${exercise?.name ?? t('error')}`}</Label>
                <Label muted>{item.notes}</Label>
                {exercise && <ExerciseDetailsButton exercise={exercise} />}
                {completed.length === 0 && <Label muted>{t('noSets')}</Label>}
                {completed.map((set, index) => {
                  const values = exercise
                    ? formatSetValues(set, exercise.trackingType, locale, unit)
                    : t('error');
                  return (
                    <Label
                      key={set.id}
                    >{`${t('set')} ${index + 1} · ${values}`}</Label>
                  );
                })}
              </Card>
            );
          })}
        </>
      )}
    </Card>
  );
}
