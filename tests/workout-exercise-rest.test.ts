import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { remainingSeconds } from '../src/features/training/calculations';
import { exerciseInput, setup, startWithSet } from './helpers/database';

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});
afterEach(() => s.close());

async function complete(id: string) {
  await s.training.updateSet(id, { reps: 8 });
  await s.training.completeSet(id, true);
  return remainingSeconds(
    (await s.training.state()).active!.restEndsAt,
    s.clock.value,
  );
}

it('uses the exercise default until a user default is saved, with an independent override for each exercise', async () => {
  const { workout, item, set } = await startWithSet(s);
  const pull = await s.training.createExercise({
    ...exerciseInput,
    name: 'Pull',
    defaultRestSeconds: 45,
  });
  const second = await s.training.addExercise(workout.id, pull.id);
  const secondSet = (await s.training.state()).sets.find(
    (row) => row.workoutExerciseId === second.id,
  )!;
  expect(await s.restTimer.exerciseDefault()).toBeNull();
  expect(await complete(secondSet.id)).toBe(45);

  await s.training.saveDefaultRestSeconds(120);
  await s.training.setExerciseRest(item.id, 75);
  expect((await s.training.state()).workoutExercises).toMatchObject([
    { id: item.id, restSeconds: 75 },
    { id: second.id, restSeconds: null },
  ]);
  expect(await complete(set.id)).toBe(75);
  expect(await complete((await s.training.addSet(second.id)).id)).toBe(120);
  await s.training.setExerciseRest(second.id, 0);
  expect(await complete((await s.training.addSet(second.id)).id)).toBe(0);
  expect((await s.training.state()).active?.restEndsAt).toBeNull();
  expect(await complete((await s.training.addSet(item.id)).id)).toBe(75);
  expect(await s.restTimer.exerciseDefault()).toBe(120);
});

it('edits only the workout occurrence, preserving its notes, running timer and source routine', async () => {
  const exercise = await s.training.createExercise(exerciseInput);
  const routine = await s.routines.create('Push');
  const source = await s.routines.addExercise(routine.id, exercise.id);
  await s.routines.updateExercise(source.id, {
    notes: 'Slow',
    restSeconds: 60,
  });
  await s.workoutTemplates.startRoutine(routine.id);
  const state = await s.training.state();
  const item = state.workoutExercises[0]!;
  expect(await complete(state.sets[0]!.id)).toBe(60);
  const before = (await s.training.state()).active;
  await s.training.setExerciseRest(item.id, 3600);
  const after = await s.training.state();
  expect(after.active).toEqual(before);
  expect(after.workoutExercises[0]).toMatchObject({
    id: item.id,
    notes: 'Slow',
    restSeconds: 3600,
  });
  expect(await s.repo.get('routine_exercises', source.id)).toMatchObject({
    restSeconds: 60,
  });
  expect(await s.repo.get('exercises', exercise.id)).toEqual(exercise);
  expect(await s.restTimer.exerciseDefault()).toBeNull();
  const queued = await s.db.first<{ payload: string }>(
    "SELECT payload FROM sync_queue WHERE entity_type = 'workout_exercises' AND entity_id = ? ORDER BY base_revision DESC LIMIT 1",
    [item.id],
  );
  expect(JSON.parse(queued!.payload)).toEqual(after.workoutExercises[0]);
});

it('rejects invalid durations and edits to a closed workout', async () => {
  const { workout, item } = await startWithSet(s);
  for (const seconds of [-1, 0.5, 3601, NaN, Infinity]) {
    expect(() => s.training.setExerciseRest(item.id, seconds)).toThrow();
  }
  await s.training.finish(workout.id);
  await s.training.start('Next');
  await expect(s.training.setExerciseRest(item.id, 30)).rejects.toThrow(
    'WORKOUT_CLOSED',
  );
  expect(await s.repo.get('workout_exercises', item.id)).toEqual(item);
});

it('clears local rest when the last completed set is undone, ignoring deleted sets and earlier workouts', async () => {
  const { workout, exercise, set } = await startWithSet(s);
  await complete(set.id);
  await s.training.finish(workout.id);
  const active = await s.training.start('Today');
  const first = await s.training.addExercise(active.id, exercise.id);
  const second = await s.training.addExercise(active.id, exercise.id);
  const sets = (await s.training.state()).sets;
  const a = sets.find((row) => row.workoutExerciseId === first.id)!;
  const b = sets.find((row) => row.workoutExerciseId === second.id)!;
  await complete(a.id);
  await complete(b.id);
  await s.training.completeSet(a.id, false);
  expect((await s.training.state()).active?.restEndsAt).toBeTruthy();
  await s.training.completeSet(a.id, true);
  await s.training.deleteSet(b.id);
  expect((await s.training.state()).active?.restEndsAt).toBeTruthy();
  await s.training.completeSet(a.id, false);
  expect((await s.training.state()).active).toEqual(active);
  await s.training.completeSet(a.id, true);
  await s.training.deleteSet(a.id);
  expect((await s.training.state()).active).toEqual(active);
  expect(
    await s.db.all(
      "SELECT 1 FROM sync_queue WHERE entity_type = 'workouts' AND entity_id = ?",
      [active.id],
    ),
  ).toHaveLength(1);
});

it('starts a one-off rest without creating or replacing the saved user default', async () => {
  const workout = await s.training.start('Manual');
  const request = {
    requestId: randomUUID(),
    workoutId: workout.id,
    action: { type: 'START' as const, seconds: 37, remember: false },
  };
  const first = await s.restTimer.command(request);
  expect(remainingSeconds(first.restEndsAt, s.clock.value)).toBe(37);
  expect(await s.restTimer.exerciseDefault()).toBeNull();
  await s.restTimer.command({
    ...request,
    requestId: randomUUID(),
    action: { type: 'START', seconds: 75 },
  });
  await s.restTimer.command({ ...request, requestId: randomUUID() });
  expect(await s.restTimer.exerciseDefault()).toBe(75);
  await expect(
    s.restTimer.command({
      ...request,
      action: { type: 'START', seconds: 37 },
    }),
  ).rejects.toThrow('CONFLICT');
});

it('preserves the group rule until the whole round has been completed', async () => {
  const { workout, exercise, item, set } = await startWithSet(s);
  const second = await s.training.addExercise(workout.id, exercise.id);
  const secondSet = (await s.training.state()).sets.find(
    (row) => row.workoutExerciseId === second.id,
  )!;
  await s.training.setExerciseRest(item.id, 75);
  await s.training.setExerciseRest(second.id, 0);
  const group = await s.supersets.create(
    { workoutId: workout.id },
    [item.id, second.id],
    25,
  );
  expect(await complete(set.id)).toBe(0);
  expect(await complete(secondSet.id)).toBe(25);
  const deadline = (await s.training.state()).active?.restEndsAt;
  await s.supersets.updateRest(group.id, 45);
  expect((await s.training.state()).active?.restEndsAt).toBe(deadline);
  await s.training.completeSet(secondSet.id, false);
  expect((await s.training.state()).active?.restEndsAt).toBeNull();
});
