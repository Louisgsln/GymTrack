import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { setup, startWithSet, nodeDatabase } from './helpers/database';
import { photoSource, pngHeader, mp4Header } from './helpers/media';
import { workoutSummary } from '../src/features/training/summary';
import { localDay } from '../src/features/history/dates';
import { logWeight } from '../src/services/bodyMetrics';
import {
  WorkoutSummaryService,
  summaryMetadataSchema,
} from '../src/services/workoutSummary';
import { EntityRepository } from '../src/repositories/entities';
import { migrate, migrations } from '../src/database/migrations';
import { exerciseTypes, type WorkoutSet } from '../src/types/entities';
let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});
afterEach(() => {
  s.close();
  vi.restoreAllMocks();
});
const metadata = {
  title: 'Final session',
  notes: 'A note',
  privacy: 'FRIENDS' as const,
  caloriesKcal: 123.5,
};
async function working() {
  const data = await startWithSet(s);
  await s.training.updateSet(data.set.id, { weightKg: 100, reps: 8 });
  await s.training.completeSet(data.set.id, true);
  s.clock.value = '2026-09-05T12:30:45.000Z';
  return data;
}
it('requires a completed set and elapsed time before estimating energy', async () => {
  const { workout, set } = await startWithSet(s);
  const estimate = async () =>
    (await s.workoutSummary.review(workout.id)).calorieEstimate;
  await s.training.updateSet(set.id, { weightKg: 40, reps: 10 });
  await s.training.completeSet(set.id, true);
  expect(await estimate()).toBeNull();
  s.clock.value = '2026-09-05T12:00:21.000Z';
  expect(await estimate()).toMatchObject({
    kcal: 1,
    weightKg: 70,
    source: 'default',
  });
  await s.training.completeSet(set.id, false);
  expect(await estimate()).toBeNull();
});
it('prefers the latest eligible personal weigh-in over the profile weight', async () => {
  const { workout } = await working();
  const estimate = async () =>
    (await s.workoutSummary.review(workout.id)).calorieEstimate;
  await s.authSync.saveOnboardingStep({ step: 1, patch: { weightKg: 81 } });
  expect(await estimate()).toMatchObject({
    kcal: 145,
    weightKg: 81,
    source: 'profile',
  });
  const diaryDate = localDay(s.clock.value);
  const weight = (weightKg: number, time: string, repo = s.repo) =>
    logWeight(s.db, repo, repo.ownerId, {
      weightKg,
      diaryDate,
      loggedAt: '2026-09-05T' + time + ':00.000Z',
    });
  await weight(76, '12:10');
  await weight(74, '12:05');
  await s.healthProgress.deleteWeight((await weight(77, '12:15')).id);
  const other = new EntityRepository(s.db, randomUUID(), s.repo.runtime);
  await weight(90, '12:20', other);
  await weight(98, '12:40');
  await s.healthProgress.logWeight({ diaryDate: '2026-09-10', weightKg: 95 });
  expect(await estimate()).toMatchObject({
    kcal: 136,
    weightKg: 76,
    source: 'measurement',
  });
});
it('keeps the estimate separate from nutrition and recomputes only automatic kcal after duration edits', async () => {
  const { workout } = await working();
  const { review, calorieEstimate } = await s.workoutSummary.review(workout.id);
  const saved = await s.workoutSummary.finalize({
    review,
    metadata: {
      ...metadata,
      caloriesKcal: null,
      estimatedCaloriesKcal: calorieEstimate?.kcal,
    },
  });
  expect(saved).toMatchObject({
    caloriesKcal: null,
    estimatedCaloriesKcal: 126,
  });
  expect(saved).not.toHaveProperty('weightKg');
  expect(saved).not.toHaveProperty('calorieEstimate');
  const activity = await s.healthProgress.getDayActivitySummary(
    localDay(workout.startedAt),
    { exerciseCalorieMode: 'ADD_TO_GOAL' },
  );
  expect(activity.calorieAdjustmentBonus).toBe(0);
  expect(activity.activities).toHaveLength(0);
  s.clock.value = '2026-09-05T13:00:00.000Z';
  const edited = await s.training.editFinishedWorkout(workout.id, {
    finishedAt: s.clock.value,
  });
  expect(edited.estimatedCaloriesKcal).toBe(245);
  await s.training.editFinishedWorkout(workout.id, { caloriesKcal: 123.5 });
  const manual = await s.training.editFinishedWorkout(workout.id, {
    finishedAt: '2026-09-05T12:45:00.000Z',
  });
  expect(manual.caloriesKcal).toBe(123.5);
  expect(manual.estimatedCaloriesKcal ?? null).toBeNull();
});
it('counts all seven tracking types without invented volume and deduplicates exercised identities and muscle names', async () => {
  const { workout, exercise, item, set } = await working();
  const exercises = exerciseTypes.map((trackingType) => ({
    ...exercise,
    id: randomUUID(),
    trackingType,
    primaryMuscle: ' Chest ',
    secondaryMuscles: ['CHEST', 'Triceps', 'triceps'],
  }));
  const items = exercises.map((e, position) => ({
    ...item,
    id: randomUUID(),
    position,
    exerciseId: e.id,
  }));
  const sets: WorkoutSet[] = items.map((e, position) => ({
    ...set,
    id: randomUUID(),
    workoutExerciseId: e.id,
    position,
    weightKg: 100,
    reps: 8,
    completedAt: s.clock.value,
  }));
  const repeatedItem = { ...items[0]!, id: randomUUID() };
  items.push(repeatedItem);
  sets.push({
    ...sets[0]!,
    id: randomUUID(),
    workoutExerciseId: repeatedItem.id,
  });
  const base = sets[0]!;
  sets.push(
    { ...base, id: randomUUID(), type: 'WARMUP' },
    { ...base, id: randomUUID(), deletedAt: s.clock.value },
    { ...base, id: randomUUID(), ownerId: randomUUID() },
    { ...base, id: randomUUID(), completedAt: null },
  );
  const result = workoutSummary(workout, exercises, items, sets, s.clock.value);
  expect(result).toEqual({
    seconds: 1845,
    completedSets: 9,
    unfinishedSets: 1,
    exercises: 7,
    volumeKg: 1600,
    volumePartial: true,
    muscles: ['chest', 'triceps'],
  });
  expect(
    workoutSummary(workout, [], items, sets, s.clock.value).completedSets,
  ).toBe(0);
  expect(
    workoutSummary(workout, exercises, items, [], s.clock.value),
  ).toMatchObject({
    exercises: 0,
    muscles: [],
    volumeKg: 0,
    volumePartial: false,
  });
});
it('reviews without writes, saves all metadata and frozen duration atomically while preserving uncompleted sets', async () => {
  const { workout, item } = await working();
  await s.training.addSet(item.id);
  const before = await s.training.state(),
    queue = await s.db.all('SELECT * FROM sync_queue');
  const review = await s.workoutSummary.review(workout.id);
  expect(review.summary).toMatchObject({
    seconds: 1845,
    completedSets: 1,
    unfinishedSets: 1,
    volumeKg: 800,
  });
  expect(review.records.length).toBe(5);
  expect(await s.training.state()).toEqual(before);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  s.clock.value = '2026-09-05T12:45:00.000Z';
  const saved = await s.workoutSummary.finalize({
    review: review.review,
    metadata,
  });
  expect(saved).toMatchObject({
    ...metadata,
    status: 'FINISHED',
    finishedAt: '2026-09-05T12:30:45.000Z',
    restEndsAt: null,
  });
  expect((await s.training.state()).sets).toEqual(before.sets);
  expect(await s.db.all('SELECT * FROM sync_queue')).toHaveLength(
    queue.length + 1,
  );
  expect(await s.db.all('SELECT * FROM food_diary_entries')).toHaveLength(0);
});
it('requires a fresh review after source edits, rejects closed/foreign workouts and validates metadata', async () => {
  const { workout, set } = await working();
  const review = await s.workoutSummary.review(workout.id);
  await s.training.updateSet(set.id, { weightKg: 110 });
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await expect(
    s.workoutSummary.finalize({ review: review.review, metadata }),
  ).rejects.toThrow('CONFLICT');
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  const other = new WorkoutSummaryService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  await expect(other.review(workout.id)).rejects.toThrow('NOT_FOUND');
  await expect(
    other.finalize({ review: review.review, metadata }),
  ).rejects.toThrow('NOT_FOUND');
  for (const patch of [
    { title: '' },
    { title: ' ' },
    { privacy: 'ANYONE' },
    { caloriesKcal: -1 },
    { caloriesKcal: Infinity },
    { caloriesKcal: 100001 },
    { caloriesKcal: '123' },
    { caloriesKcal: 0, estimatedCaloriesKcal: 126 },
    { caloriesKcal: null, estimatedCaloriesKcal: -1 },
    { notes: 'x'.repeat(10001) },
    { extra: true },
  ])
    expect(
      summaryMetadataSchema.safeParse({ ...metadata, ...patch }).success,
    ).toBe(false);
  expect(
    summaryMetadataSchema.parse({ ...metadata, caloriesKcal: null })
      .caloriesKcal,
  ).toBeNull();
  expect(
    summaryMetadataSchema.parse({ ...metadata, caloriesKcal: 0 }).caloriesKcal,
  ).toBe(0);
  await s.training.finish(workout.id, true);
  await expect(s.workoutSummary.review(workout.id)).rejects.toThrow(
    'WORKOUT_CLOSED',
  );
});
it('stores only fixed-size fingerprints and still recognizes historical receipts', async () => {
  const { workout } = await working();
  const { review } = await s.workoutSummary.review(workout.id);
  expect(review.snapshot).toMatch(/^[a-f0-9]{64}$/);
  const saved = await s.workoutSummary.finalize({ review, metadata });
  const key = `workout-finalized:${s.repo.ownerId}:${review.id}`;
  const receipt = await s.db.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key=?',
    [key],
  );
  expect(receipt?.value).toMatch(/^sha256:[a-f0-9]{64}$/);
  const legacy = { review: { ...review, snapshot: '[[],[],[],[]]' }, metadata };
  await s.db.run('UPDATE local_settings SET value=? WHERE key=?', [
    JSON.stringify(legacy),
    key,
  ]);
  expect(await s.workoutSummary.finalize(legacy)).toEqual(saved);
  await expect(s.workoutSummary.finalize({ review, metadata })).rejects.toThrow(
    'CONFLICT',
  );
});
it('rolls back both final entity and outbox on receipt failure and retries without duplicated operations', async () => {
  const { workout } = await working();
  const review = await s.workoutSummary.review(workout.id),
    input = { review: review.review, metadata };
  const before = await s.training.state(),
    queue = await s.db.all('SELECT * FROM sync_queue');
  await s.db.exec(
    "CREATE TRIGGER fail_summary BEFORE INSERT ON local_settings WHEN NEW.key LIKE 'workout-finalized:%' BEGIN SELECT RAISE(ABORT,'WRITE_FAILED'); END",
  );
  await expect(s.workoutSummary.finalize(input)).rejects.toThrow(
    'WRITE_FAILED',
  );
  expect(await s.training.state()).toEqual(before);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await s.db.exec('DROP TRIGGER fail_summary');
  const [first, second] = await Promise.all([
    s.workoutSummary.finalize(input),
    s.workoutSummary.finalize(input),
  ]);
  expect(second).toEqual(first);
  expect(await s.db.all('SELECT * FROM sync_queue')).toHaveLength(
    queue.length + 1,
  );
  await expect(
    s.workoutSummary.finalize({
      ...input,
      metadata: { ...metadata, title: 'Different' },
    }),
  ).rejects.toThrow('CONFLICT');
});
it('reopens the finished workout and durable receipt with unchanged metadata and outbox', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-summary-'));
  let disk: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    const path = join(dir, 'summary.db');
    disk = await setup(path);
    const workout = await disk.training.start('Empty');
    const review = await disk.workoutSummary.review(workout.id);
    const input = {
      review: review.review,
      metadata: { ...metadata, caloriesKcal: null },
    };
    const saved = await disk.workoutSummary.finalize(input);
    const owner = disk.ownerId,
      queue = await disk.db.all('SELECT * FROM sync_queue');
    disk.close();
    disk = undefined;
    disk = await setup(path, owner);
    expect(await disk.workoutSummary.finalize(input)).toEqual(saved);
    expect(await disk.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    expect((await disk.training.state()).history[0]?.caloriesKcal).toBeNull();
  } finally {
    disk?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it('accepts photos/videos during the review and keeps them when finalized; discarding tombstones and cleans private copies', async () => {
  const { workout } = await working();
  s.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
  const photo = await s.workoutMedia.add(workout.id, photoSource);
  s.media.objects.set('file:///library/video.mp4', {
    size: 200,
    header: mp4Header,
  });
  const video = await s.workoutMedia.add(workout.id, {
    ...photoSource,
    uri: 'file:///library/video.mp4',
    durationSeconds: 3,
  });
  const review = await s.workoutSummary.review(workout.id);
  await s.workoutSummary.finalize({ review: review.review, metadata });
  expect(
    (await s.workoutMedia.list(workout.id)).items.map((i) => i.media.id),
  ).toEqual([photo.id, video.id]);
  const discarded = await s.training.start('Discard with media');
  const attachment = await s.workoutMedia.add(discarded.id, photoSource);
  const uri = (await s.workoutMedia.list(discarded.id)).items[0]!.uri!;
  await s.training.finish(discarded.id, true);
  expect(
    (await s.repo.get('workout_media', attachment.id)).deletedAt,
  ).not.toBeNull();
  await s.workoutMedia.recover();
  expect(s.media.objects.has(uri)).toBe(false);
  expect(s.media.objects.has(photoSource.uri)).toBe(true);
  await expect(s.workoutMedia.list(discarded.id)).rejects.toThrow(
    'WORKOUT_CLOSED',
  );
});
it('rejects an in-flight media import after discard without leaking a private staged copy', async () => {
  const { workout } = await working();
  s.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
  const originalCopy = s.media.files.copy;
  vi.spyOn(s.media.files, 'copy').mockImplementation(async (...args) => {
    await originalCopy(...args);
    await s.training.finish(workout.id, true);
  });
  await expect(s.workoutMedia.add(workout.id, photoSource)).rejects.toThrow(
    'WORKOUT_CLOSED',
  );
  expect(await s.db.all('SELECT * FROM workout_media_files')).toHaveLength(0);
  expect(await s.repo.list('workout_media')).toHaveLength(0);
  expect([...s.media.objects.keys()]).toEqual([photoSource.uri]);
});
it('upgrades v6 without rewriting legacy entities/outbox and enforces optional calories at the SQLite boundary', async () => {
  const old = nodeDatabase();
  try {
    await old.db.exec(
      'PRAGMA foreign_keys=ON; CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY)',
    );
    for (const migration of migrations.slice(0, 6)) {
      await old.db.exec(migration.sql);
      await old.db.run('INSERT INTO schema_migrations VALUES (?)', [
        migration.version,
      ]);
    }
    const repo = new EntityRepository(old.db, s.ownerId, s.repo.runtime);
    const source = (await working()).workout;
    await old.db.transaction((tx) => repo.save('workouts', source, tx));
    const before = await old.db.all('SELECT * FROM workouts'),
      queue = await old.db.all('SELECT * FROM sync_queue');
    await migrate(old.db);
    await migrate(old.db);
    expect(await old.db.all('SELECT * FROM workouts')).toEqual(before);
    expect(await old.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    for (const invalid of [-1, 100001, '123', true])
      await expect(
        old.db.run('UPDATE workouts SET payload=? WHERE id=?', [
          JSON.stringify({ ...source, caloriesKcal: invalid }),
          source.id,
        ]),
      ).rejects.toThrow('INVALID_CALORIES');
    for (const caloriesKcal of [null, 0, 123.5])
      await old.db.run('UPDATE workouts SET payload=? WHERE id=?', [
        JSON.stringify({ ...source, caloriesKcal }),
        source.id,
      ]);
  } finally {
    old.close();
  }
});
