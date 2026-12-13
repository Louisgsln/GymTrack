import { useCallback, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useAction } from '../../hooks/useAction';
import type { TrainingService } from '../../services/training';
import type { SetTargets, WorkoutSet } from '../../types/entities';
import { buildPerformance } from './performance';

type TrainingState = Awaited<ReturnType<TrainingService['state']>>;
const trainingQuery = { queryKey: ['training'], exact: true } as const;

// Only apply the row returned by SQLite. A late save must not undo a newer
// revision, restore a deleted set, or leak into another workout.
function applySavedSet(
  current: TrainingState | undefined,
  workoutId: string,
  saved: WorkoutSet,
) {
  if (
    !current?.active ||
    current.active.id !== workoutId ||
    current.active.ownerId !== saved.ownerId
  )
    return current;
  const index = current.sets.findIndex((row) => row.id === saved.id);
  const old = current.sets[index];
  if (
    !old ||
    old.workoutExerciseId !== saved.workoutExerciseId ||
    old.revision >= saved.revision
  )
    return current;
  const sets = current.sets.slice();
  sets[index] = saved;
  // An unfinished set's numbers affect neither records nor previous-set matching.
  const performance =
    old.completedAt || saved.completedAt || old.type !== saved.type
      ? buildPerformance({
          workouts: [...current.history, current.active],
          exercises: current.exercises,
          workoutExercises: current.workoutExercises,
          sets,
        })
      : current.performance;
  return { ...current, sets, performance };
}

export function useSetEdits(training: TrainingService, workoutId: string) {
  const client = useQueryClient();
  const { run, retry, clearError, error, pending } = useAction(null);
  // Weight and reps can be written concurrently for the same row.
  const [writes, setWrites] = useState<Record<string, number>>({});
  const save = useCallback(
    (id: string, patch: Partial<SetTargets>, field: keyof SetTargets) =>
      run(async () => {
        setWrites((counts) => ({ ...counts, [id]: (counts[id] ?? 0) + 1 }));
        try {
          const saved = await training.updateSet(id, patch);
          client.setQueryData<TrainingState>(
            trainingQuery.queryKey,
            (current) => applySavedSet(current, workoutId, saved),
          );
          // A structural change (e.g. adding another set) may already be
          // reading a pre-save snapshot. Only restart that overlapping read.
          if (client.isFetching(trainingQuery)) {
            await client.invalidateQueries(trainingQuery);
          }
        } finally {
          setWrites((counts) => {
            const next = { ...counts };
            const remaining = (next[id] ?? 1) - 1;
            if (remaining > 0) next[id] = remaining;
            else delete next[id];
            return next;
          });
        }
      }, `${id}-${field}`),
    [client, run, training, workoutId],
  );
  return { save, writes, pending, error, retry, clearError };
}
