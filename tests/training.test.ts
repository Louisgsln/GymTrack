import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { setup, startWithSet } from './helpers/database';
import { migrate } from '../src/database/migrations';
import { EntityRepository } from '../src/repositories/entities';
import { TrainingService } from '../src/services/training';
import { randomUUID } from 'node:crypto';

describe('durable training on real SQLite', () => {
  it('recovers active workout, set, notes, timer and outbox after closing/reopening the file', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'gymtrack-test-'));
    const path = join(directory, 'training.db');
    let system = await setup(path);
    try {
      const { workout, set } = await startWithSet(system);
      await system.training.updateSet(set.id, {
        weightKg: 100,
        reps: 8,
        rpe: 8,
      });
      await system.training.completeSet(set.id, true);
      await system.training.editWorkout(workout.id, {
        notes: 'Persistent note',
      });
      const ownerId = system.ownerId;
      system.close();
      system = await setup(path, ownerId);
      const state = await system.training.state();
      expect(state.active?.id).toBe(workout.id);
      expect(state.active?.notes).toBe('Persistent note');
      expect(state.active?.restEndsAt).toBe('2026-09-05T12:01:30.000Z');
      expect(state.sets[0]).toMatchObject({
        weightKg: 100,
        reps: 8,
        rpe: 8,
        completedAt: system.clock.value,
      });
      expect(await system.training.summary(workout.id)).toMatchObject({
        volumeKg: 800,
        completedSets: 1,
      });
      const operations = await system.db.all('SELECT * FROM sync_queue');
      expect(operations.length).toBeGreaterThan(5);
      await system.training.finish(workout.id);
      system.close();
      system = await setup(path, ownerId);
      expect((await system.training.state()).active).toBeNull();
      expect((await system.training.state()).history).toHaveLength(1);
    } finally {
      system.close();
      rmSync(directory, { recursive: true });
    }
  });
  it('migrations are repeatable and simultaneous starts preserve one active workout', async () => {
    const s = await setup();
    try {
      await migrate(s.db);
      const workouts = await Promise.all(
        Array.from({ length: 10 }, () => s.training.start('Session')),
      );
      expect(new Set(workouts.map((w) => w.id)).size).toBe(1);
      expect(await s.db.all('SELECT * FROM schema_migrations')).toEqual([
        { version: 1 },
        { version: 2 },
        { version: 3 },
        { version: 4 },
        { version: 5 },
        { version: 6 },
        { version: 7 },
        { version: 8 },
        { version: 9 },
        { version: 10 },
        { version: 11 },
        { version: 12 },
        { version: 13 },
        { version: 14 },
        { version: 15 },
        { version: 16 },
        { version: 17 },
        { version: 18 },
        { version: 19 },
      ]);
    } finally {
      s.close();
    }
  });
  it('rolls back entity changes if enqueue fails', async () => {
    const s = await setup();
    try {
      await s.db.exec(
        "CREATE TRIGGER reject_queue BEFORE INSERT ON sync_queue BEGIN SELECT RAISE(ABORT, 'DISK_FULL'); END;",
      );
      await expect(s.training.start('Lost?')).rejects.toThrow('DISK_FULL');
      expect((await s.training.state()).active).toBeNull();
    } finally {
      s.close();
    }
  });
  it('serializes concurrent patches without losing fields', async () => {
    const s = await setup();
    try {
      const { set } = await startWithSet(s);
      await Promise.all([
        s.training.updateSet(set.id, { weightKg: 102.5 }),
        s.training.updateSet(set.id, { reps: 8 }),
        s.training.updateSet(set.id, { rpe: 8.5 }),
      ]);
      expect((await s.training.state()).sets[0]).toMatchObject({
        weightKg: 102.5,
        reps: 8,
        rpe: 8.5,
      });
    } finally {
      s.close();
    }
  });
  it('validates values, completion, ownership and closed-workout edits', async () => {
    const s = await setup();
    try {
      const { set, workout } = await startWithSet(s);
      await expect(s.training.completeSet(set.id, true)).rejects.toThrow(
        'INVALID_SET',
      );
      expect(() => s.training.updateSet(set.id, { rpe: 11 })).toThrow();
      expect(() => s.training.updateSet(set.id, { reps: 8.5 })).toThrow();
      expect(() => s.training.updateSet(set.id, { weightKg: NaN })).toThrow();
      const other = new TrainingService(
        new EntityRepository(s.db, randomUUID(), s.repo.runtime),
      );
      await expect(other.updateSet(set.id, { reps: 10 })).rejects.toThrow(
        'NOT_FOUND',
      );
      await s.training.finish(workout.id);
      await expect(s.training.updateSet(set.id, { reps: 10 })).rejects.toThrow(
        'WORKOUT_CLOSED',
      );
    } finally {
      s.close();
    }
  });
  it('duplicate/delete/uncomplete preserve independent entities and correct totals', async () => {
    const s = await setup();
    try {
      const { set, workout } = await startWithSet(s);
      await s.training.updateSet(set.id, { weightKg: 100, reps: 8 });
      await s.training.completeSet(set.id, true);
      const duplicate = await s.training.duplicateSet(set.id);
      expect(duplicate).toMatchObject({
        weightKg: 100,
        reps: 8,
        completedAt: null,
      });
      await s.training.completeSet(duplicate.id, true);
      expect((await s.training.summary(workout.id)).volumeKg).toBe(1600);
      await s.training.completeSet(set.id, false);
      await s.training.deleteSet(duplicate.id);
      expect((await s.training.summary(workout.id)).volumeKg).toBe(0);
      expect((await s.training.state()).sets).toHaveLength(1);
    } finally {
      s.close();
    }
  });
  it('rejects stale repository writes instead of overwriting newer content', async () => {
    const s = await setup();
    try {
      const { workout } = await startWithSet(s);
      await s.training.editWorkout(workout.id, { notes: 'New' });
      await expect(
        s.db.transaction((tx) =>
          s.repo.save('workouts', { ...workout, notes: 'Stale' }, tx),
        ),
      ).rejects.toThrow('CONFLICT');
    } finally {
      s.close();
    }
  });
  it('removes an active workout exercise with its sets, reindexes siblings, dissolves orphan supersets and enqueues sync', async () => {
    const s = await setup();
    try {
      const { workout, item: first } = await startWithSet(s);
      const ex2 = await s.training.createExercise({
        name: 'Barbell Squat',
        primaryMuscle: 'quadriceps',
        secondaryMuscles: ['glutes'],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Squat down.',
        defaultRestSeconds: 90,
      });
      const ex3 = await s.training.createExercise({
        name: 'Cable Curl',
        primaryMuscle: 'biceps',
        secondaryMuscles: ['forearms'],
        equipment: 'cable',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Curl up.',
        defaultRestSeconds: 60,
      });
      const second = await s.training.addExercise(workout.id, ex2.id);
      const third = await s.training.addExercise(workout.id, ex3.id);
      await s.supersets.create(
        { workoutId: workout.id },
        [first.id, second.id],
        90,
      );
      await s.training.adjustRest(workout.id, 60);

      await s.training.removeExercise(first.id);

      const state = await s.training.state();
      expect(state.workoutExercises.map((e) => e.id)).toEqual([
        second.id,
        third.id,
      ]);
      expect(state.workoutExercises.map((e) => e.position)).toEqual([0, 1]);
      expect(state.workoutExercises[0]!.supersetGroupId).toBeNull();
      expect(state.groups).toHaveLength(0);
      expect(state.active?.restEndsAt).toBeNull();
      expect(state.sets.some((set) => set.workoutExerciseId === first.id)).toBe(
        false,
      );

      const outbox = await s.db.all<{
        entity_type: string;
        entity_id: string;
        payload: string;
      }>(
        "SELECT entity_type, entity_id, payload FROM sync_queue WHERE entity_type = 'workout_exercises' AND entity_id = ?",
        [first.id],
      );
      expect(outbox.some((row) => JSON.parse(row.payload).deletedAt)).toBe(
        true,
      );

      // Ownership and closed-workout guards
      const other = new TrainingService(
        new EntityRepository(s.db, randomUUID(), s.repo.runtime),
      );
      await expect(other.removeExercise(second.id)).rejects.toThrow(
        'NOT_FOUND',
      );
      await s.training.finish(workout.id);
      await expect(s.training.removeExercise(second.id)).rejects.toThrow(
        'WORKOUT_CLOSED',
      );
    } finally {
      s.close();
    }
  });

  it('reads TrainingService.state() outside BEGIN IMMEDIATE write lock and batches exerciseIdsWithImages', async () => {
    const s = await setup();
    try {
      const { exercise } = await startWithSet(s);
      const other = await s.training.createExercise({
        name: 'Pull Up',
        primaryMuscle: 'back',
        secondaryMuscles: ['biceps'],
        equipment: 'bodyweight',
        trackingType: 'BODYWEIGHT_REPS',
        instructions: '',
        defaultRestSeconds: 90,
      });

      const txSpy = vi.spyOn(s.db, 'transaction');
      const state = await s.training.state();
      expect(txSpy).not.toHaveBeenCalled();
      expect(state.exercises.length).toBeGreaterThanOrEqual(2);

      // Batched thumbnail presence query returns only IDs with active IMAGE rows
      const emptyIds = await s.training.exerciseIdsWithImages([
        exercise.id,
        other.id,
      ]);
      expect(emptyIds).toEqual([]);
      expect(txSpy).not.toHaveBeenCalled();

      // saveDefaultRestSeconds persists immediately while preserving notifications flag
      await s.restTimer.notifications(true);
      await s.training.saveDefaultRestSeconds(75);
      expect(await s.restTimer.settings()).toEqual({
        version: 1,
        seconds: 75,
        notifications: true,
      });
      expect(() => s.training.saveDefaultRestSeconds(0)).toThrow();
      expect(() => s.training.saveDefaultRestSeconds(3601)).toThrow();
    } finally {
      s.close();
    }
  });
});
