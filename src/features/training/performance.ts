import type {
  Exercise,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../../types/entities';
import { epley, type OneRepMaxFormula } from './calculations';

export const recordTypes = [
  'MAX_WEIGHT',
  'MAX_REPS',
  'MAX_SET_VOLUME',
  'MAX_ESTIMATED_1RM',
  'MAX_WORKOUT_VOLUME',
] as const;
export type RecordType = (typeof recordTypes)[number];
export interface PersonalRecord {
  exerciseId: string;
  workoutId: string;
  type: RecordType;
  value: number;
  previousValue: number | null;
  setId: string | null;
}
export interface PreviousPerformance {
  workoutId: string;
  startedAt: string;
  set: WorkoutSet;
}
interface Input {
  workouts: Workout[];
  exercises: Exercise[];
  workoutExercises: WorkoutExercise[];
  sets: WorkoutSet[];
}
const ordered = <T extends { position: number; id: string }>(rows: T[]) =>
  rows.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
const chronological = (a: Workout, b: Workout) =>
  a.startedAt.localeCompare(b.startedAt) ||
  (a.finishedAt ?? '').localeCompare(b.finishedAt ?? '') ||
  a.id.localeCompare(b.id);
const improves = (value: number, previous: number) =>
  value - previous > 1e-9 * Math.max(1, Math.abs(value), Math.abs(previous));

/** A rebuildable local projection: never writes awards or changes source sets. */
export function buildPerformance(
  input: Input,
  formula: OneRepMaxFormula = epley,
) {
  const previousBySetId: Record<string, PreviousPerformance> = {};
  const recordsByWorkoutId: Record<string, PersonalRecord[]> = {};
  const definitions = new Map(input.exercises.map((e) => [e.id, e]));
  const itemsByWorkout = new Map<string, WorkoutExercise[]>();
  const setsByItem = new Map<string, WorkoutSet[]>();
  for (const item of input.workoutExercises) {
    if (item.deletedAt) continue;
    const items = itemsByWorkout.get(item.workoutId) ?? [];
    items.push(item);
    itemsByWorkout.set(item.workoutId, items);
  }
  for (const set of input.sets) {
    if (set.deletedAt) continue;
    const sets = setsByItem.get(set.workoutExerciseId) ?? [];
    sets.push(set);
    setsByItem.set(set.workoutExerciseId, sets);
  }
  for (const items of itemsByWorkout.values()) ordered(items);
  for (const sets of setsByItem.values()) ordered(sets);
  const finished = input.workouts
    .filter((w) => w.status === 'FINISHED')
    .sort(chronological);
  const setFamily = (type: WorkoutSet['type']) =>
    type === 'WARMUP' ? 'WARMUP' : 'WORKING';
  const active = input.workouts.find((w) => w.status === 'ACTIVE');
  if (active) {
    const activeItems = itemsByWorkout.get(active.id) ?? [];
    if (activeItems.length > 0) {
      const activeExerciseIds = new Set(activeItems.map((e) => e.exerciseId));
      const latestPriorByKey = new Map<
        string,
        { workoutId: string; startedAt: string; sets: WorkoutSet[] }
      >();
      for (let i = finished.length - 1; i >= 0; i--) {
        const workout = finished[i]!;
        if ((workout.finishedAt ?? workout.startedAt) > active.startedAt) {
          continue;
        }
        const occByExercise = new Map<string, number>();
        for (const priorItem of itemsByWorkout.get(workout.id) ?? []) {
          if (!activeExerciseIds.has(priorItem.exerciseId)) continue;
          const occ = occByExercise.get(priorItem.exerciseId) ?? 0;
          occByExercise.set(priorItem.exerciseId, occ + 1);
          const priorSets = setsByItem.get(priorItem.id);
          if (!priorSets?.length) continue;
          let warmups: WorkoutSet[] | undefined;
          let working: WorkoutSet[] | undefined;
          for (const s of priorSets) {
            if (!s.completedAt) continue;
            if (setFamily(s.type) === 'WARMUP') {
              (warmups ??= []).push(s);
            } else {
              (working ??= []).push(s);
            }
          }
          if (warmups?.length) {
            const key = `${priorItem.exerciseId}:${occ}:WARMUP`;
            if (!latestPriorByKey.has(key)) {
              latestPriorByKey.set(key, {
                workoutId: workout.id,
                startedAt: workout.startedAt,
                sets: warmups,
              });
            }
          }
          if (working?.length) {
            const key = `${priorItem.exerciseId}:${occ}:WORKING`;
            if (!latestPriorByKey.has(key)) {
              latestPriorByKey.set(key, {
                workoutId: workout.id,
                startedAt: workout.startedAt,
                sets: working,
              });
            }
          }
        }
      }
      const occurrences = new Map<string, number>();
      for (const item of activeItems) {
        const occurrence = occurrences.get(item.exerciseId) ?? 0;
        occurrences.set(item.exerciseId, occurrence + 1);
        const ordinalByFamily = new Map<'WARMUP' | 'WORKING', number>();
        for (const set of setsByItem.get(item.id) ?? []) {
          const family = setFamily(set.type);
          const ordinal = ordinalByFamily.get(family) ?? 0;
          ordinalByFamily.set(family, ordinal + 1);
          const prior = latestPriorByKey.get(
            `${item.exerciseId}:${occurrence}:${family}`,
          );
          const previous = prior?.sets[ordinal];
          if (prior && previous) {
            previousBySetId[set.id] = {
              workoutId: prior.workoutId,
              startedAt: prior.startedAt,
              set: previous,
            };
          }
        }
      }
    }
  }

  function candidates(workout: Workout) {
    const result = new Map<string, PersonalRecord>();
    const volumes = new Map<string, number>();
    const offer = (
      exerciseId: string,
      type: RecordType,
      value: number,
      setId: string | null,
    ) => {
      if (!(value > 0) || !Number.isFinite(value)) return;
      const key = `${exerciseId}:${type}`;
      if (!result.has(key) || improves(value, result.get(key)!.value))
        result.set(key, {
          exerciseId,
          workoutId: workout.id,
          type,
          value,
          previousValue: null,
          setId,
        });
    };
    for (const item of itemsByWorkout.get(workout.id) ?? []) {
      const tracking = definitions.get(item.exerciseId)?.trackingType;
      for (const set of setsByItem.get(item.id) ?? []) {
        if (!set.completedAt || set.type === 'WARMUP' || set.reps <= 0)
          continue;
        if (tracking === 'WEIGHT_REPS' || tracking === 'BODYWEIGHT_REPS')
          offer(item.exerciseId, 'MAX_REPS', set.reps, set.id);
        // Assistance is not lifted weight; body mass is not available as a snapshot.
        if (tracking !== 'WEIGHT_REPS') continue;
        offer(item.exerciseId, 'MAX_WEIGHT', set.weightKg, set.id);
        offer(
          item.exerciseId,
          'MAX_SET_VOLUME',
          set.weightKg * set.reps,
          set.id,
        );
        offer(
          item.exerciseId,
          'MAX_ESTIMATED_1RM',
          formula.estimate(set.weightKg, set.reps),
          set.id,
        );
        volumes.set(
          item.exerciseId,
          (volumes.get(item.exerciseId) ?? 0) + set.weightKg * set.reps,
        );
      }
    }
    for (const [exerciseId, value] of volumes)
      offer(exerciseId, 'MAX_WORKOUT_VOLUME', value, null);
    return result;
  }
  const best = new Map<string, number>();
  const activeBaseline = active ? new Map<string, number>() : null;
  function evaluate(
    workout: Workout,
    baseline: Map<string, number>,
    workoutCandidates: Map<string, PersonalRecord>,
  ) {
    const records: PersonalRecord[] = [];
    for (const [key, candidate] of workoutCandidates) {
      const previous = baseline.get(key);
      if (previous === undefined || improves(candidate.value, previous)) {
        records.push({ ...candidate, previousValue: previous ?? null });
        baseline.set(key, candidate.value);
      }
    }
    recordsByWorkoutId[workout.id] = records;
  }
  for (const workout of finished) {
    const workoutCandidates = candidates(workout);
    evaluate(workout, best, workoutCandidates);
    if (
      active &&
      activeBaseline &&
      (workout.finishedAt ?? workout.startedAt) <= active.startedAt
    ) {
      for (const [key, record] of workoutCandidates) {
        activeBaseline.set(
          key,
          Math.max(activeBaseline.get(key) ?? 0, record.value),
        );
      }
    }
  }
  if (active && activeBaseline) {
    evaluate(active, activeBaseline, candidates(active));
  }
  return { previousBySetId, recordsByWorkoutId };
}
