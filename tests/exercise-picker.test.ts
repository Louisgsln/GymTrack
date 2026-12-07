import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, afterEach, expect, it } from 'vitest';
import { setup, exerciseInput } from './helpers/database';
import { EntityRepository } from '../src/repositories/entities';
import { TrainingService } from '../src/services/training';
import {
  emptyExerciseFilters,
  filterExercises,
} from '../src/features/training/exerciseSearch';
let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});
afterEach(() => s.close());
const create = (name: string) =>
  s.training.createExercise({ ...exerciseInput, name });

it('combines normalized search, secondary muscle, equipment, favorite, recent, custom and tracking filters without merging identities', async () => {
  const a = await create('Développé Couché');
  const b = await create('Développé Couché');
  const c = await s.training.createExercise({
    ...exerciseInput,
    name: 'Course',
    trackingType: 'DISTANCE_DURATION',
    equipment: 'Tapis',
  });
  const state = {
    favorites: [a.id, c.id],
    recent: { [a.id]: '2026-09-04', [b.id]: '2026-09-05' },
  };
  const filters = {
    ...emptyExerciseFilters,
    search: '  developpe   couche ',
    muscle: 'TRICEPS',
    equipment: 'BAR',
    favorites: true,
    recent: true,
    custom: true,
    trackingType: a.trackingType,
  };
  expect(filterExercises([a, b, c], filters, state).map((e) => e.id)).toEqual([
    a.id,
  ]);
  expect(
    filterExercises(
      [a, b, c],
      { ...emptyExerciseFilters, recent: true },
      state,
    ).map((e) => e.id),
  ).toEqual([b.id, a.id]);
  expect(filterExercises([a, b, c], emptyExerciseFilters, state)).toHaveLength(
    3,
  );
  expect(
    filterExercises(
      [a, b, c],
      { ...filters, trackingType: c.trackingType },
      state,
    ),
  ).toEqual([]);
});
it('keeps favorites owner-scoped, idempotent, local and transactional with no outbox rewrite', async () => {
  const a = await create('A'),
    b = await create('B');
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await Promise.all([
    s.training.library.setFavorite(a.id, true),
    s.training.library.setFavorite(b.id, true),
    s.training.library.setFavorite(a.id, true),
  ]);
  expect((await s.training.library.state()).favorites).toEqual([a.id, b.id]);
  const other = new TrainingService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  expect((await other.library.state()).favorites).toEqual([]);
  await expect(other.library.setFavorite(a.id, true)).rejects.toThrow(
    'NOT_FOUND',
  );
  await s.db.exec(
    "CREATE TRIGGER fail_favorite BEFORE UPDATE ON local_settings BEGIN SELECT RAISE(ABORT, 'FAIL'); END",
  );
  await expect(s.training.library.setFavorite(a.id, false)).rejects.toThrow(
    'FAIL',
  );
  expect((await s.training.library.state()).favorites).toEqual([a.id, b.id]);
  await s.db.exec('DROP TRIGGER fail_favorite');
  await s.training.library.setFavorite(a.id, false);
  expect((await s.training.library.state()).favorites).toEqual([b.id]);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('preserves corrupt or future favorites instead of silently resetting them', async () => {
  const a = await create('A');
  const key = `exercise-favorites:${s.ownerId}`;
  for (const value of [
    'invalid',
    '{"version":2,"ids":[]}',
    '{"version":1,"ids":["bad"]}',
  ]) {
    await s.db.run(
      'INSERT OR REPLACE INTO local_settings(key,value) VALUES (?,?)',
      [key, value],
    );
    await expect(s.training.library.state()).rejects.toThrow();
    await expect(s.training.library.setFavorite(a.id, true)).rejects.toThrow();
    expect(
      await s.db.first('SELECT value FROM local_settings WHERE key=?', [key]),
    ).toEqual({ value });
  }
});
it('derives recent use from eligible workouts, deduplicates repeated occurrences and excludes discarded, future and other owners', async () => {
  const a = await create('A'),
    b = await create('B'),
    c = await create('C');
  const first = await s.training.start('First');
  await s.training.addExercise(first.id, a.id);
  await s.training.addExercise(first.id, a.id);
  await s.training.finish(first.id);
  s.clock.value = '2026-09-06T12:00:00.000Z';
  const discarded = await s.training.start('Discard');
  await s.training.addExercise(discarded.id, b.id);
  await s.training.finish(discarded.id, true);
  const second = await s.training.start('Second');
  await s.training.addExercise(second.id, a.id);
  await s.training.addExercise(second.id, c.id);
  const queue = await s.db.all('SELECT * FROM sync_queue');
  expect((await s.training.library.state()).recent).toEqual({
    [a.id]: s.clock.value,
    [c.id]: s.clock.value,
  });
  s.clock.value = first.startedAt;
  expect((await s.training.library.state()).recent).toEqual({
    [a.id]: first.startedAt,
  });
  const other = new TrainingService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  expect((await other.library.state()).recent).toEqual({});
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});

it.each(['workout', 'routine'] as const)(
  'adds an ordered %s selection atomically with one empty set each and stable retries',
  async (scope) => {
    const a = await create('A'),
      b = await create('B');
    const parent =
      scope === 'workout'
        ? await s.training.start('Target')
        : await s.routines.create('Target');
    const service = scope === 'workout' ? s.training : s.routines;
    await service.addExercise(parent.id, a.id);
    const requestId = randomUUID();
    await Promise.all([
      service.addExercises(parent.id, [b.id, a.id], requestId),
      service.addExercises(parent.id, [b.id, a.id], requestId),
    ]);
    const rows = await s.repo.list(
      scope === 'workout' ? 'workout_exercises' : 'routine_exercises',
    );
    expect(rows.map((row) => row.exerciseId)).toEqual([a.id, b.id, a.id]);
    expect(rows.map((row) => row.position)).toEqual([0, 1, 2]);
    const sets = await s.repo.list(
      scope === 'workout' ? 'workout_sets' : 'routine_sets',
    );
    expect(sets).toHaveLength(3);
    expect(
      sets.every(
        (set) => set.weightKg === 0 && set.reps === 0 && set.position === 0,
      ),
    ).toBe(true);
    const queue = await s.db.all('SELECT * FROM sync_queue');
    await expect(
      service.addExercises(parent.id, [a.id, b.id], requestId),
    ).rejects.toThrow('CONFLICT');
    await service.addExercises(parent.id, [b.id, a.id], requestId);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  },
);
it.each(['workout', 'routine'] as const)(
  'rolls back every %s child, outbox and receipt on a mid-batch failure or receipt failure',
  async (scope) => {
    const a = await create('A'),
      b = await create('B');
    const parent =
      scope === 'workout'
        ? await s.training.start('Target')
        : await s.routines.create('Target');
    const service = scope === 'workout' ? s.training : s.routines;
    const queue = await s.db.all('SELECT * FROM sync_queue');
    const requestId = randomUUID();
    const table =
      scope === 'workout' ? 'workout_exercises' : 'routine_exercises';
    await s.db.exec(
      `CREATE TRIGGER fail_batch BEFORE INSERT ON sync_queue WHEN json_extract(NEW.payload,'$.exerciseId')='${b.id}' BEGIN SELECT RAISE(ABORT,'FAIL'); END`,
    );
    await expect(
      service.addExercises(parent.id, [a.id, b.id], requestId),
    ).rejects.toThrow('FAIL');
    expect(await s.repo.list(table)).toEqual([]);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    await s.db.exec('DROP TRIGGER fail_batch');
    await s.db.exec(
      "CREATE TRIGGER fail_receipt BEFORE INSERT ON local_settings WHEN NEW.key LIKE 'exercise-selection:%' BEGIN SELECT RAISE(ABORT,'RECEIPT_FAIL'); END",
    );
    await expect(
      service.addExercises(parent.id, [a.id, b.id], requestId),
    ).rejects.toThrow('RECEIPT_FAIL');
    expect(await s.repo.list(table)).toEqual([]);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    await s.db.exec('DROP TRIGGER fail_receipt');
    await service.addExercises(parent.id, [a.id, b.id], requestId);
    expect(await s.repo.list(table)).toHaveLength(2);
  },
);
it('rejects empty, duplicate, oversized, foreign and closed targets without partial writes', async () => {
  const a = await create('A');
  const workout = await s.training.start('Target');
  for (const ids of [
    [],
    [a.id, a.id],
    Array.from({ length: 101 }, () => randomUUID()),
    [a.id, randomUUID()],
  ])
    await expect(
      s.training.addExercises(workout.id, ids, randomUUID()),
    ).rejects.toThrow();
  const other = new TrainingService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  await expect(
    other.addExercises(workout.id, [a.id], randomUUID()),
  ).rejects.toThrow('NOT_FOUND');
  await s.training.finish(workout.id);
  await expect(
    s.training.addExercises(workout.id, [a.id], randomUUID()),
  ).rejects.toThrow('WORKOUT_CLOSED');
  const routine = await s.routines.create('Removed');
  await s.routines.remove(routine.id);
  await expect(
    s.routines.addExercises(routine.id, [a.id], randomUUID()),
  ).rejects.toThrow('NOT_FOUND');
  expect(await s.repo.list('workout_exercises')).toEqual([]);
  expect(await s.repo.list('routine_exercises')).toEqual([]);
});
it('reopens favorites and batch receipts and never resurrects a deleted routine occurrence on retry', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'gymtrack-picker-'));
  let disk: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    const path = join(directory, 'data.db');
    disk = await setup(path, s.ownerId);
    const a = await disk.training.createExercise(exerciseInput);
    const routine = await disk.routines.create('Target');
    const requestId = randomUUID();
    await disk.training.library.setFavorite(a.id, true);
    await disk.routines.addExercises(routine.id, [a.id], requestId);
    const item = (await disk.routines.detail(routine.id)).exercises[0]!.item;
    await disk.routines.removeExercise(item.id);
    const queue = await disk.db.all('SELECT * FROM sync_queue');
    disk.close();
    disk = undefined;
    disk = await setup(path, s.ownerId);
    expect((await disk.training.library.state()).favorites).toEqual([a.id]);
    await disk.routines.addExercises(routine.id, [a.id], requestId);
    expect((await disk.routines.detail(routine.id)).exercises).toHaveLength(0);
    expect(await disk.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  } finally {
    disk?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
