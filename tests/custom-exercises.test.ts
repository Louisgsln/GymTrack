import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { beforeEach, afterEach, it, expect } from 'vitest';
import { setup, exerciseInput, nodeDatabase } from './helpers/database';
import { photoSource, pngHeader, mp4Header } from './helpers/media';
import { exerciseTypes } from '../src/types/entities';
import { EntityRepository } from '../src/repositories/entities';
import { TrainingService } from '../src/services/training';
import { ExerciseMediaService } from '../src/services/workoutMedia';
import { migrations, migrate } from '../src/database/migrations';
let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
  s.exerciseFiles.objects.set(photoSource.uri, {
    size: 100,
    header: pngHeader,
  });
});
afterEach(() => s.close());
it.each(exerciseTypes)(
  'uses custom %s definitions in workouts, routines, copies and portable imports',
  async (trackingType) => {
    const exercise = await s.training.createExercise({
      ...exerciseInput,
      trackingType,
      instructions: 'Controlled movement',
      defaultRestSeconds: 37,
    });
    const workout = await s.training.start('Direct');
    const item = await s.training.addExercise(workout.id, exercise.id);
    const set = (await s.training.state()).sets.find(
      (row) => row.workoutExerciseId === item.id,
    )!;
    await expect(s.training.completeSet(set.id, true)).rejects.toThrow(
      'INVALID_SET',
    );
    await s.training.updateSet(set.id, {
      weightKg: 20,
      reps: 8,
      durationSeconds: 30,
      distanceMeters: 100,
    });
    await s.training.completeSet(set.id, true);
    expect((await s.training.state()).active?.restEndsAt).toBe(
      '2026-09-05T12:00:37.000Z',
    );
    await s.training.finish(workout.id);
    const routine = await s.workoutTemplates.saveAsRoutine(
      workout.id,
      'Reusable',
    );
    const exported = await s.routineSharing.export(routine.id);
    const imported = await s.routineSharing.import(exported);
    const detail = await s.routines.detail(imported.id);
    expect(detail.exercises[0]!.exercise).toMatchObject({
      trackingType,
      instructions: 'Controlled movement',
      defaultRestSeconds: 37,
    });
    const started = await s.workoutTemplates.startRoutine(imported.id);
    const state = await s.training.state();
    const copied = state.workoutExercises.find(
      (e) => e.workoutId === started.id,
    )!;
    expect(copied.restSeconds).toBe(37);
    expect(
      state.sets.find((r) => r.workoutExerciseId === copied.id),
    ).toMatchObject({
      weightKg: 20,
      reps: 8,
      durationSeconds: 30,
      distanceMeters: 100,
      completedAt: null,
    });
    expect(exported).not.toContain('file://');
  },
);
it('retries creation with a stable identity without duplication and refuses foreign ids or changed definitions', async () => {
  const id = s.training.newExerciseId();
  const [first, second] = await Promise.all([
    s.training.createExercise(exerciseInput, id),
    s.training.createExercise(exerciseInput, id),
  ]);
  expect(second).toEqual(first);
  expect(await s.repo.list('exercises')).toHaveLength(1);
  expect(await s.db.all('SELECT * FROM sync_queue')).toHaveLength(1);
  await expect(
    s.training.createExercise(
      { ...exerciseInput, instructions: 'Changed' },
      id,
    ),
  ).rejects.toThrow('CONFLICT');
  const other = new TrainingService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  await expect(other.createExercise(exerciseInput, id)).rejects.toThrow(
    'NOT_FOUND',
  );
  expect(() =>
    s.training.createExercise({ ...exerciseInput, defaultRestSeconds: -1 }),
  ).toThrow();
  expect(() =>
    s.training.createExercise({ ...exerciseInput, trackingType: 'INVALID' }),
  ).toThrow();
  expect(() =>
    s.training.createExercise({
      ...exerciseInput,
      instructions: 'x'.repeat(5001),
    }),
  ).toThrow();
});
it('keeps exercise photos/videos independent of workout attachments and removes only the selected private copy', async () => {
  const exercise = await s.training.createExercise(exerciseInput);
  const photo = await s.exerciseMedia.add(exercise.id, photoSource);
  s.exerciseFiles.objects.set('file:///library/video.mp4', {
    size: 200,
    header: mp4Header,
  });
  const video = await s.exerciseMedia.add(exercise.id, {
    ...photoSource,
    uri: 'file:///library/video.mp4',
    durationSeconds: 3,
  });
  expect(photo.exerciseId).toBe(exercise.id);
  expect(video.kind).toBe('VIDEO');
  await s.exerciseMedia.caption(photo.id, 'Position');
  const workout = await s.training.start('Related');
  await s.training.addExercise(workout.id, exercise.id);
  s.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
  const workoutPhoto = await s.workoutMedia.add(workout.id, photoSource);
  await s.training.finish(workout.id, true);
  await s.workoutMedia.recover();
  expect(
    (await s.exerciseMedia.list(exercise.id)).items.map((m) => m.media.id),
  ).toEqual([photo.id, video.id]);
  expect(
    (await s.repo.get('workout_media', workoutPhoto.id)).deletedAt,
  ).not.toBeNull();
  s.exerciseFiles.faults.remove = true;
  await expect(s.exerciseMedia.remove(photo.id)).rejects.toThrow(
    'MEDIA_CLEANUP_PENDING',
  );
  expect(
    (await s.exerciseMedia.list(exercise.id)).items.map((m) => m.media.id),
  ).toEqual([video.id]);
  s.exerciseFiles.faults.remove = false;
  await s.exerciseMedia.recover();
  expect(s.exerciseFiles.objects.has(photoSource.uri)).toBe(true);
  const queue = await s.db.all<{ payload: string }>(
    "SELECT payload FROM sync_queue WHERE entity_type='exercise_media' ORDER BY rowid",
  );
  // 2 inserts (photo + video) + 1 coalesced edit/delete for photo (P1-23)
  expect(queue).toHaveLength(3);
  expect(JSON.parse(queue[2]!.payload)).toMatchObject({
    id: photo.id,
    caption: 'Position',
  });
  expect(JSON.parse(queue[2]!.payload).deletedAt).not.toBeNull();
  expect(JSON.stringify(queue)).not.toContain('file://');
  expect(JSON.stringify(queue)).not.toContain('workoutId');
});
it('rolls back metadata/outbox on import failure and keeps isolation between parent kinds and owners', async () => {
  const exercise = await s.training.createExercise(exerciseInput);
  const other = new ExerciseMediaService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
    s.exerciseFiles.files,
    s.media.picker,
  );
  await expect(other.add(exercise.id, photoSource)).rejects.toThrow(
    'NOT_FOUND',
  );
  const workout = await s.training.start('Wrong parent');
  await expect(s.exerciseMedia.add(workout.id, photoSource)).rejects.toThrow(
    'NOT_FOUND',
  );
  const before = await s.db.all('SELECT * FROM sync_queue');
  await s.db.exec(
    "CREATE TRIGGER fail_exercise_media BEFORE INSERT ON sync_queue WHEN NEW.entity_type='exercise_media' BEGIN SELECT RAISE(ABORT,'WRITE_FAILED'); END",
  );
  await expect(s.exerciseMedia.add(exercise.id, photoSource)).rejects.toThrow(
    'WRITE_FAILED',
  );
  expect(await s.repo.list('exercise_media')).toHaveLength(0);
  expect(await s.db.all('SELECT * FROM exercise_media_files')).toHaveLength(0);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(before);
  expect([...s.exerciseFiles.objects.keys()]).toEqual([photoSource.uri]);
  await s.db.exec('DROP TRIGGER fail_exercise_media');
  s.exerciseFiles.faults.partial = true;
  await expect(s.exerciseMedia.add(exercise.id, photoSource)).rejects.toThrow();
  s.exerciseFiles.faults.partial = false;
  const media = await s.exerciseMedia.add(exercise.id, photoSource);
  await expect(s.workoutMedia.remove(media.id)).rejects.toThrow('NOT_FOUND');
});
it('recovers the exercise picker idempotently and preserves workout journals', async () => {
  const exercise = await s.training.createExercise(exerciseInput);
  const id = randomUUID();
  const key = `exercise-media-picker:${s.ownerId}`;
  s.media.selection.pending = photoSource;
  const marker = JSON.stringify({ exerciseId: exercise.id, id });
  await s.db.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
    key,
    marker,
  ]);
  await s.exerciseMedia.recover();
  expect((await s.exerciseMedia.list(exercise.id)).items[0]?.media.id).toBe(id);
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await s.db.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
    key,
    marker,
  ]);
  await s.exerciseMedia.recover();
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  expect(await s.db.all('SELECT * FROM workout_media_files')).toHaveLength(0);
});
it('reopens definitions, metadata and local files; creation retries remain idempotent across restart', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'gymtrack-exercises-'));
  let disk: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    const path = join(directory, 'data.db');
    disk = await setup(path, s.ownerId);
    const id = disk.training.newExerciseId();
    const exercise = await disk.training.createExercise(exerciseInput, id);
    const mediaService = new ExerciseMediaService(
      disk.repo,
      s.exerciseFiles.files,
      s.media.picker,
    );
    const media = await mediaService.add(exercise.id, photoSource);
    const queue = await disk.db.all('SELECT * FROM sync_queue');
    disk.close();
    disk = undefined;
    disk = await setup(path, s.ownerId);
    expect(await disk.training.createExercise(exerciseInput, id)).toEqual(
      exercise,
    );
    const reopened = new ExerciseMediaService(
      disk.repo,
      s.exerciseFiles.files,
      s.media.picker,
    );
    expect((await reopened.list(id)).items[0]).toMatchObject({
      media: { id: media.id },
      uri: s.exerciseFiles.files.uri(s.ownerId, media.id, 'png'),
    });
    expect(await disk.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  } finally {
    disk?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
it('migrates v7 without touching existing definitions, media, or queued operations', async () => {
  const old = nodeDatabase();
  try {
    await old.db.exec(
      'PRAGMA foreign_keys=ON; CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY)',
    );
    for (const migration of migrations.slice(0, 7)) {
      await old.db.exec(migration.sql);
      await old.db.run('INSERT INTO schema_migrations VALUES (?)', [
        migration.version,
      ]);
    }
    const repo = new EntityRepository(old.db, s.ownerId, s.repo.runtime);
    await new TrainingService(repo).createExercise(exerciseInput);
    const rows = await old.db.all('SELECT * FROM exercises'),
      queue = await old.db.all('SELECT * FROM sync_queue');
    await migrate(old.db);
    await migrate(old.db);
    expect(await old.db.all('SELECT * FROM exercises')).toEqual(rows);
    expect(await old.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    expect(await old.db.all('SELECT * FROM exercise_media')).toHaveLength(0);
  } finally {
    old.close();
  }
});
