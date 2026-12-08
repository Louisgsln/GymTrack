import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, Card, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { TrainingService } from '../../services/training';
import type { Workout } from '../../types/entities';
import { fromKg } from '../training/calculations';
import { groupLabels } from '../training/supersets';
import { WorkoutRecords } from '../training/PerformanceView';
import { HistoryRoutineActions } from '../routines/HistoryRoutineActions';
import { formatSetValues } from './formatSet';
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
  const c = useTheme();
  const [sharing, setSharing] = useState(false);
  const [showActions, setShowActions] = useState(false);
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
      <View style={styles.header}>
        <View style={styles.grow}>
          <Label large>{workout.title}</Label>
          <Label muted>
            {new Date(workout.startedAt).toLocaleString(locale)}
          </Label>
        </View>
        <Button
          title={t(expanded ? 'close' : 'details')}
          secondary
          onPress={onToggle}
        />
      </View>
      <View style={[styles.metricStrip, { backgroundColor: c.soft }]}>
        <Label
          muted
        >{`${t('completedSets')} · ${summary.completedSets}`}</Label>
        <Label
          muted
        >{`${t('volume')} · ${number(fromKg(summary.volumeKg, unit))} ${unit}`}</Label>
        <Label
          muted
        >{`${t('elapsed')} · ${Math.max(0, Math.floor((Date.parse(workout.finishedAt ?? workout.startedAt) - Date.parse(workout.startedAt)) / 60000))} ${t('minutes')}`}</Label>
      </View>
      {expanded && (
        <View style={styles.details}>
          {!!workout.notes && <Label>{workout.notes}</Label>}
          <WorkoutSummaryMetrics summary={summary} />
          <View style={[styles.metaRow, { borderColor: c.border }]}>
            <Label
              muted
            >{`${t('summaryPrivacy')} · ${t(workout.privacy)}`}</Label>
            <Label muted>
              {workout.caloriesKcal == null
                ? t('summaryUnknownCalories')
                : `${number(workout.caloriesKcal)} kcal`}
            </Label>
          </View>
          <Row>
            <Button
              title={t('shareWorkout')}
              secondary
              selected={sharing}
              onPress={() => setSharing((v) => !v)}
            />
            <Button
              title={t('workoutActions')}
              secondary
              selected={showActions}
              onPress={() => setShowActions((v) => !v)}
            />
          </Row>
          {showActions && <HistoryRoutineActions workout={workout} />}
          {sharing && (
            <WorkoutShare id={workout.id} onClose={() => setSharing(false)} />
          )}
          <WorkoutMedia workoutId={workout.id} />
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
              <View
                key={item.id}
                style={[
                  styles.exerciseBox,
                  { backgroundColor: c.soft, borderColor: c.border },
                ]}
              >
                <View style={styles.header}>
                  <View style={styles.grow}>
                    <Label>{`${labels[item.id] ? `${labels[item.id]} · ` : ''}${exercise?.name ?? t('error')}`}</Label>
                    {!!item.notes && <Label muted>{item.notes}</Label>}
                  </View>
                  {exercise && (
                    <ExerciseDetailsButton exercise={exercise} compact />
                  )}
                </View>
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
              </View>
            );
          })}
        </View>
      )}
    </Card>
  );
}
const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  metricStrip: {
    borderRadius: 12,
    padding: 10,
    gap: 4,
  },
  details: { gap: 10 },
  metaRow: {
    gap: 4,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  exerciseBox: {
    borderRadius: 14,
    padding: 12,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
