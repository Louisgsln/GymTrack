import type {
  Exercise,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../../types/entities';
import { normalizeMuscle } from './muscles';

export function workoutSummary(
  workout: Workout,
  exercises: Exercise[],
  items: WorkoutExercise[],
  sets: WorkoutSet[],
  end: string,
) {
  const definitions = new Map(
    exercises
      .filter((e) => e.ownerId === workout.ownerId)
      .map((e) => [e.id, e]),
  );
  const members = new Map(
    items
      .filter(
        (e) =>
          e.ownerId === workout.ownerId &&
          e.workoutId === workout.id &&
          definitions.has(e.exerciseId),
      )
      .map((e) => [e.id, e]),
  );
  const live = sets.filter(
    (s) =>
      s.ownerId === workout.ownerId &&
      members.has(s.workoutExerciseId) &&
      !s.deletedAt,
  );
  const completed = live.filter((s) => s.completedAt && s.completedAt <= end);
  const working = completed.filter((s) => s.type !== 'WARMUP');
  const covered = working.filter(
    (s) =>
      definitions.get(members.get(s.workoutExerciseId)!.exerciseId)!
        .trackingType === 'WEIGHT_REPS',
  );
  const muscles = new Set<string>();
  for (const set of working) {
    const exercise = definitions.get(
      members.get(set.workoutExerciseId)!.exerciseId,
    )!;
    for (const name of [exercise.primaryMuscle, ...exercise.secondaryMuscles]) {
      const normalized = normalizeMuscle(name);
      if (normalized) muscles.add(normalized);
    }
  }
  return {
    seconds: Math.max(
      0,
      Math.floor((Date.parse(end) - Date.parse(workout.startedAt)) / 1000),
    ),
    completedSets: completed.length,
    unfinishedSets: live.length - completed.length,
    exercises: new Set(
      completed.map((s) => members.get(s.workoutExerciseId)!.exerciseId),
    ).size,
    volumeKg: covered.reduce((total, s) => total + s.weightKg * s.reps, 0),
    volumePartial: covered.length < working.length,
    muscles: [...muscles].sort(),
  };
}
