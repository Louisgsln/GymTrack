import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, afterEach, expect, it } from 'vitest';
import { setup, startWithSet, exerciseInput } from './helpers/database';
import { WorkoutSharingService } from '../src/services/workoutSharing';
import { EntityRepository } from '../src/repositories/entities';
import { fr, en } from '../src/i18n/messages';
import type { Exercise } from '../src/types/entities';

let s: Awaited<ReturnType<typeof setup>>;
const options = { locale: 'fr', weightUnit: 'kg' };
beforeEach(async () => {
  s = await setup();
});
afterEach(() => s.close());
async function finished() {
  const result = await startWithSet(s);
  await s.training.editWorkout(result.workout.id, {
    title: 'Strength',
    notes: 'Private workout note',
  });
  await s.training.editExercise(result.item.id, 'Private exercise note');
  await s.training.updateSet(result.set.id, {
    weightKg: 100,
    reps: 8,
    rpe: 8.5,
    rir: 2,
  });
  await s.training.completeSet(result.set.id, true);
  await s.training.finish(result.workout.id);
  return result;
}
it('exports a finished owner-scoped preview without notes, loads, weighted records or internal identifiers by default', async () => {
  const { workout, item, set, exercise } = await finished();
  const state = await s.training.state();
  const queue = await s.db.all('SELECT * FROM sync_queue');
  const content = await s.workoutSharing.export(workout.id, options);
  expect(content.title).toBe('Strength');
  expect(content.message).toContain('Strength');
  expect(content.message).toContain(`${fr.completedSets} · 1`);
  expect(content.message).toContain('RPE 8,5 · RIR 2');
  expect(content.message).toContain(fr.MAX_REPS);
  for (const privateValue of [
    s.ownerId,
    workout.id,
    item.id,
    set.id,
    exercise.id,
    'Private workout note',
    'Private exercise note',
    '100 kg',
    fr.MAX_WEIGHT,
    fr.sharedVolume,
    'PRIVATE',
    'revision',
    'completedAt',
  ])
    expect(content.message).not.toContain(privateValue);
  expect(await s.training.state()).toEqual(state);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('matches the duration and localized exercise names shown on the history card, including records', async () => {
  const workout = await s.training.start('Ma séance');
  const exercise = await s.training.createExercise({
    ...exerciseInput,
    name: 'Barbell Bench Press',
    source: 'GYMTRACK',
    aliases: ['Développé couché à la barre'],
  });
  await s.training.addExercise(workout.id, exercise.id);
  const [set] = (await s.training.state()).sets;
  await s.training.updateSet(set!.id, { weightKg: 40, reps: 8 });
  await s.training.completeSet(set!.id, true);
  s.clock.value = new Date(
    Date.parse(workout.startedAt) + 195000,
  ).toISOString();
  await s.training.finish(workout.id);
  const { message } = await s.workoutSharing.export(workout.id, options);
  expect(message).toContain(`${fr.elapsed} · 03:15`);
  expect(message).toContain('Développé couché à la barre · ' + fr.MAX_REPS);
  expect(message).not.toContain('Barbell Bench Press');
  expect(message).not.toContain('40 kg');
  const withLoads = await s.workoutSharing.export(workout.id, {
    ...options,
    includeLoads: true,
  });
  const records = withLoads.message.split(fr.personalRecords)[1]!;
  expect(records.match(/Développé couché à la barre/g)).toHaveLength(1);
  expect(records).toContain(fr.MAX_WEIGHT + ' · 40 kg');
});
it('independently includes notes or loads, formats English and pounds and preserves a previously reviewed snapshot', async () => {
  const { workout } = await finished();
  const notes = await s.workoutSharing.export(workout.id, {
    ...options,
    includeNotes: true,
  });
  expect(notes.message).toContain('Private workout note');
  expect(notes.message).toContain('Private exercise note');
  expect(notes.message).not.toContain('100 kg');
  const loads = await s.workoutSharing.export(workout.id, {
    locale: 'en',
    weightUnit: 'lb',
    includeLoads: true,
  });
  expect(loads.message).toContain('220.46 lb');
  expect(loads.message).toContain(en.MAX_WEIGHT);
  expect(loads.message).toContain(en.sharedVolume);
  expect(loads.message).not.toContain('Private workout note');
  await s.db.transaction(async (tx) => {
    const source = await s.repo.get('workouts', workout.id, tx);
    await s.repo.save('workouts', { ...source, title: 'Changed later' }, tx);
  });
  expect(loads.title).toBe('Strength');
  expect(loads.message).not.toContain('Changed later');
  expect((await s.workoutSharing.export(workout.id, options)).title).toBe(
    'Changed later',
  );
});
it('rejects other owners, missing/unfinished/discarded workouts and invalid options without any write', async () => {
  const { workout } = await startWithSet(s);
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await expect(
    s.workoutSharing.export(workout.id, options),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await expect(
    s.workoutSharing.export(randomUUID(), options),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  await expect(
    s.workoutSharing.export(workout.id, { ...options, includeNotes: 'true' }),
  ).rejects.toThrow();
  await expect(
    s.workoutSharing.export(workout.id, { ...options, includeOwner: true }),
  ).rejects.toThrow();
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await s.training.finish(workout.id, true);
  await expect(
    s.workoutSharing.export(workout.id, options),
  ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  const own = await s.training.start('Own finished workout');
  await s.training.finish(own.id);
  const foreignService = new WorkoutSharingService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  await expect(foreignService.export(own.id, options)).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
});
it('keeps set/group order and types, excludes incomplete/deleted sets and omits other workout content and prior record values', async () => {
  const exercise = await s.training.createExercise(exerciseInput);
  const prior = await s.training.start('Other workout private title');
  const priorItem = await s.training.addExercise(prior.id, exercise.id);
  const priorSet = (await s.training.state()).sets.find(
    (set) => set.workoutExerciseId === priorItem.id,
  )!;
  await s.training.updateSet(priorSet.id, { weightKg: 100, reps: 8 });
  await s.training.completeSet(priorSet.id, true);
  await s.training.finish(prior.id);
  s.clock.value = '2026-09-06T12:00:00.000Z';
  const workout = await s.training.start('Current');
  const first = await s.training.addExercise(workout.id, exercise.id);
  const secondExercise = await s.training.createExercise({
    ...exerciseInput,
    name: 'Fly',
  });
  const second = await s.training.addExercise(workout.id, secondExercise.id);
  await s.supersets.create(
    { workoutId: workout.id },
    [first.id, second.id],
    90,
  );
  const initial = (await s.training.state()).sets.find(
    (set) => set.workoutExerciseId === first.id,
  )!;
  await s.training.updateSet(initial.id, { weightKg: 110, reps: 9 });
  await s.training.completeSet(initial.id, true);
  const warmup = await s.training.addSet(first.id);
  await s.training.updateSet(warmup.id, {
    type: 'WARMUP',
    weightKg: 20,
    reps: 5,
  });
  await s.training.completeSet(warmup.id, true);
  const incomplete = await s.training.addSet(first.id);
  await s.training.updateSet(incomplete.id, { weightKg: 999, reps: 999 });
  const deleted = await s.training.addSet(first.id);
  await s.training.deleteSet(deleted.id);
  await s.training.reorderSets(first.id, [
    warmup.id,
    initial.id,
    incomplete.id,
  ]);
  await s.training.finish(workout.id);
  const { message } = await s.workoutSharing.export(workout.id, {
    ...options,
    includeLoads: true,
  });
  expect(message).toContain(`A1 · ${exercise.name}`);
  expect(message).toContain('A2 · Fly');
  expect(message.indexOf('20 kg')).toBeLessThan(message.indexOf('110 kg'));
  expect(message).toContain(`${fr.set} 1 · ${fr.warmup}`);
  expect(message).toContain('990 kg');
  for (const excluded of [
    '999',
    '100 kg',
    prior.title,
    prior.id,
    fr.previousRecord,
  ])
    expect(message).not.toContain(excluded);
});
it('exports all seven tracking types and excludes assistance/bodyweight/duration from weight-reps volume', async () => {
  const workout = await s.training.start('Tracking');
  for (const type of [
    'WEIGHT_REPS',
    'BODYWEIGHT_REPS',
    'ASSISTED_BODYWEIGHT',
    'DURATION',
    'DISTANCE',
    'DISTANCE_DURATION',
    'WEIGHT_DURATION',
  ] as Exercise['trackingType'][]) {
    const exercise = await s.training.createExercise({
      ...exerciseInput,
      name: type,
      trackingType: type,
    });
    const item = await s.training.addExercise(workout.id, exercise.id);
    const set = (await s.training.state()).sets.find(
      (set) => set.workoutExerciseId === item.id,
    )!;
    await s.training.updateSet(set.id, {
      weightKg: 10,
      reps: 8,
      durationSeconds: 90,
      distanceMeters: 400,
    });
    await s.training.completeSet(set.id, true);
  }
  await s.training.finish(workout.id);
  const { message } = await s.workoutSharing.export(workout.id, {
    ...options,
    includeLoads: true,
  });
  expect(message).toContain(`${fr.sharedVolume} · 80 kg × ${fr.reps}`);
  expect(message).toContain(`${fr.durationSeconds} : 90`);
  expect(message).toContain(`${fr.distanceMeters} : 400`);
  expect(message).toContain(`${fr.assistance} 10 kg`);
  const hidden = await s.workoutSharing.export(workout.id, options);
  expect(hidden.message).not.toContain('kg');
  expect(hidden.message).not.toContain(fr.assistance);
});
it('does not truncate oversized notes and allows retry without notes', async () => {
  const workout = await s.training.start('Large notes');
  const exercise = await s.training.createExercise(exerciseInput);
  for (let i = 0; i < 11; i++) {
    const item = await s.training.addExercise(workout.id, exercise.id);
    await s.training.editExercise(item.id, 'x'.repeat(5000));
  }
  await s.training.finish(workout.id);
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await expect(
    s.workoutSharing.export(workout.id, { ...options, includeNotes: true }),
  ).rejects.toMatchObject({ code: 'SHARE_TOO_LARGE' });
  expect(
    (await s.workoutSharing.export(workout.id, options)).message,
  ).toContain(fr.noSets);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('rebuilds the same share after reopening SQLite without persisting export data', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'gymtrack-share-'));
  let database: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    const file = join(directory, 'test.db');
    database = await setup(file);
    const owner = database.ownerId;
    const workout = await database.training.start('Empty finished session');
    await database.training.finish(workout.id);
    const before = await database.workoutSharing.export(workout.id, options);
    const queue = await database.db.all('SELECT * FROM sync_queue');
    database.close();
    database = undefined;
    database = await setup(file, owner);
    expect(await database.workoutSharing.export(workout.id, options)).toEqual(
      before,
    );
    expect(await database.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  } finally {
    database?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
