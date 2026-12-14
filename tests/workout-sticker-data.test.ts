import { beforeAll, expect, it } from 'vitest';
import { workoutStickerData } from '../src/features/history/workoutStickerData';
import { workoutSummary } from '../src/features/training/summary';
import type { Exercise } from '../src/types/entities';
import { setup, startWithSet } from './helpers/database';

type StickerSource = Parameters<typeof workoutStickerData>[0];
let source: StickerSource;

beforeAll(async () => {
  const system = await setup();
  try {
    system.clock.value = new Date(2026, 11, 14, 14, 10).toISOString();
    const { workout, set, item } = await startWithSet(system);
    await system.training.editWorkout(workout.id, { notes: 'Private workout' });
    await system.training.editExercise(item.id, 'Private exercise');
    await system.training.updateSet(set.id, { reps: 8, weightKg: 40, rpe: 9 });
    await system.training.completeSet(set.id, true);
    system.clock.value = new Date(
      Date.parse(workout.startedAt) + 195000,
    ).toISOString();
    await system.training.finish(workout.id);
    const state = await system.training.state();
    const done = state.history[0]!;
    const exercises: Exercise[] = state.exercises.map((e) => ({
      ...e,
      source: 'GYMTRACK',
      name: 'Barbell Bench Press',
      aliases: ['Développé couché à la barre'],
    }));
    source = {
      workout: done,
      exercises,
      items: state.workoutExercises,
      sets: state.sets,
      records: state.performance.recordsByWorkoutId[done.id]!,
      summary: workoutSummary(
        done,
        exercises,
        state.workoutExercises,
        state.sets,
        done.finishedAt!,
      ),
      unit: 'kg',
      locale: 'fr',
      labels: {
        weekday: 'LUN',
        exercises: '1 exercice',
        sets: '1 série',
        volume: '320 kg',
      },
    };
  } finally {
    system.close();
  }
});

it('includes the weight, volume and all records without private notes or identifiers', () => {
  const story = workoutStickerData(source);
  expect(story).toMatchObject({
    title: source.workout.title,
    day: '14',
    weekday: 'LUN',
    longDate: '14 décembre 2026',
    duration: '03:15',
    exerciseCount: 1,
    setCount: 1,
    recordCount: 5,
    volume: '320 kg',
    highlight: { name: 'Développé couché à la barre', value: '8 × 40 kg' },
    muscles: ['chest', 'triceps'],
    bodyLabel: 'Haut du corps',
  });

  for (const hidden of [
    'Private',
    'RPE',
    source.workout.id,
    source.workout.ownerId,
    source.items[0]!.id,
    source.sets[0]!.id,
  ]) {
    expect(JSON.stringify(story)).not.toContain(hidden);
  }
});

it('shows the first working set in the chosen language and unit', () => {
  const set = source.sets[0]!;
  const story = workoutStickerData({
    ...source,
    locale: 'en',
    unit: 'lb',
    labels: {
      weekday: 'MON',
      exercises: '1 exercise',
      sets: '1 set',
      volume: '705.48 lb',
    },
    sets: [
      { ...set, position: 2, reps: 10, weightKg: 200 },
      { ...set, position: 0, type: 'WARMUP', reps: 20 },
      { ...set, position: 1 },
    ],
  });
  expect(story.highlight).toEqual({
    name: 'Barbell Bench Press',
    value: '8 × 88.18 lb',
  });

  expect(story.bodyLabel).toBe('Upper body');
});

it('never selects incomplete, deleted, future or out-of-scope sets', () => {
  const set = source.sets[0]!;
  const story = workoutStickerData({
    ...source,
    sets: [
      { ...set, completedAt: null },
      { ...set, deletedAt: set.completedAt },
      { ...set, completedAt: '2027-01-01T00:00:00.000Z' },
      { ...set, ownerId: 'another user' },
      { ...set, workoutExerciseId: 'another workout' },
    ],
    records: source.records.map((r) => ({
      ...r,
      workoutId: 'another workout',
    })),
    summary: { ...source.summary, muscles: ['unknown muscle'] },
  });
  expect(story.highlight).toBeUndefined();

  expect(story.bodyLabel).toBeUndefined();
  expect(story.muscles).toEqual([]);
  expect(story.recordCount).toBe(0);
});

it.each([
  ['BODYWEIGHT_REPS', '8 reps'],
  ['DISTANCE_DURATION', '500 m · 90 s'],
  ['WEIGHT_DURATION', '40 kg · 90 s'],
  ['ASSISTED_BODYWEIGHT', 'Assistance 40 kg · 8 reps'],
] as const)('uses the tracked measurements for %s', (trackingType, value) => {
  const story = workoutStickerData({
    ...source,
    sets: [{ ...source.sets[0]!, durationSeconds: 90, distanceMeters: 500 }],
    exercises: source.exercises.map((e) => ({ ...e, trackingType })),
    summary: {
      ...source.summary,
      muscles: ['Fessiers', 'glutes', 'quadriceps'],
    },
  });
  expect(story.highlight?.value).toBe(value);

  expect(story.muscles).toEqual(['glutes', 'quadriceps']);
  expect(story.bodyLabel).toBe('Bas du corps');
});
