import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { setup, startWithSet } from './helpers/database';
import { expoDatabase, type ExpoConnection } from '../src/database/expo';
import type { SqlValue } from '../src/database/connection';
import { migrate } from '../src/database/migrations';
import { EntityRepository } from '../src/repositories/entities';
import { TrainingService } from '../src/services/training';
import { RoutineService } from '../src/services/routines';
import { ProgramService } from '../src/services/programs';
import { WorkoutTemplateService } from '../src/services/workoutTemplates';
import { buildStatistics } from '../src/features/statistics/model';
import { localDay } from '../src/features/history/dates';
import {
  getDailyAggregate,
  recomputeDailyAggregate,
} from '../src/services/dailyAggregates';
import {
  getExerciseTrainingAggregate,
  getUserTrainingAggregate,
  recomputeTrainingAggregates,
} from '../src/services/trainingAggregates';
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
        { version: 20 },
        { version: 21 },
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

  it('edits finished workouts and sets transactionally and immediately recalculates PRs, stats and aggregates', async () => {
    const s = await setup();
    try {
      const bench = await s.training.createExercise({
        name: 'Bench Press',
        primaryMuscle: 'chest',
        secondaryMuscles: ['triceps'],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Press cleanly.',
        defaultRestSeconds: 90,
      });

      // Workout 1: baseline 75 kg x 8
      s.clock.value = '2026-09-04T10:00:00.000Z';
      const w1 = await s.training.start('Push Day 1');
      const item1 = await s.training.addExercise(w1.id, bench.id);
      const set1 = (await s.training.state()).sets.find(
        (row) => row.workoutExerciseId === item1.id,
      )!;
      await s.training.updateSet(set1.id, { weightKg: 75, reps: 8 });
      await s.training.completeSet(set1.id, true);
      s.clock.value = '2026-09-04T10:45:00.000Z';
      await s.training.finish(w1.id);

      // Workout 2: 800 kg typo + 4h forgotten timer
      s.clock.value = '2026-09-05T10:00:00.000Z';
      const w2 = await s.training.start('Push Day 2 Typo');
      const item2 = await s.training.addExercise(w2.id, bench.id);
      const typoSet = (await s.training.state()).sets.find(
        (row) => row.workoutExerciseId === item2.id,
      )!;
      await s.training.updateSet(typoSet.id, { weightKg: 800, reps: 8 });
      await s.training.completeSet(typoSet.id, true);
      s.clock.value = '2026-09-05T14:00:00.000Z';
      await s.training.finish(w2.id);

      // Pre-warm aggregates to verify stale cache is overwritten atomically
      const day2 = localDay(w2.startedAt);
      await recomputeDailyAggregate(s.db, s.repo, s.ownerId, day2);
      await recomputeTrainingAggregates(s.db, s.repo, s.ownerId);

      const corruptedState = await s.training.state();
      const corruptedMax = corruptedState.performance.recordsByWorkoutId[
        w2.id
      ]!.find((r) => r.type === 'MAX_WEIGHT');
      expect(corruptedMax?.value).toBe(800);

      // Active-only mutations still enforce WORKOUT_CLOSED on finished workouts
      await expect(
        s.training.updateSet(typoSet.id, { weightKg: 80 }),
      ).rejects.toThrow('WORKOUT_CLOSED');
      await expect(s.training.completeSet(typoSet.id, false)).rejects.toThrow(
        'WORKOUT_CLOSED',
      );
      await expect(s.training.finish(w2.id)).rejects.toThrow('WORKOUT_CLOSED');

      // Fix typo 800 kg -> 80 kg, shorten duration from 4h to 50m, add + delete a set
      s.clock.value = '2026-09-05T15:00:00.000Z';
      await s.training.updateFinishedSet(typoSet.id, { weightKg: 80, reps: 8 });
      await s.training.editFinishedWorkout(w2.id, {
        title: 'Push Day 2 Fixed',
        notes: 'Fixed typo and duration',
        startedAt: '2026-09-05T10:00:00.000Z',
        finishedAt: '2026-09-05T10:50:00.000Z',
      });
      const added = await s.training.addSetToFinishedExercise(item2.id, {
        weightKg: 70,
        reps: 10,
      });
      expect(added.completedAt).toBe('2026-09-05T10:50:00.000Z');
      expect((await s.training.summary(w2.id)).completedSets).toBe(2);
      await s.training.deleteFinishedSet(added.id);

      const fixedState = await s.training.state();
      const fixedW2 = fixedState.history.find((w) => w.id === w2.id)!;
      expect(fixedW2.title).toBe('Push Day 2 Fixed');
      expect(fixedW2.notes).toBe('Fixed typo and duration');
      expect(fixedW2.finishedAt).toBe('2026-09-05T10:50:00.000Z');

      const records = fixedState.performance.recordsByWorkoutId[w2.id]!;
      expect(records.find((r) => r.type === 'MAX_WEIGHT')?.value).toBe(80);
      expect(
        records.find((r) => r.type === 'MAX_ESTIMATED_1RM')?.value,
      ).toBeCloseTo(80 * (1 + 8 / 30), 6);

      const stats = buildStatistics(
        fixedState,
        '1M',
        new Date('2026-09-06T12:00:00.000Z'),
        bench.id,
      );
      expect(stats.exercise.maxWeightKg).toBe(80);
      expect(stats.exercise.estimated1RM).toBeCloseTo(80 * (1 + 8 / 30), 6);
      expect(stats.totals.volumeKg).toBe(75 * 8 + 80 * 8);
      expect(stats.totals.seconds).toBe(45 * 60 + 50 * 60);

      // Cached aggregates reflect the fix immediately without manual recompute
      const daily = await getDailyAggregate(s.db, s.repo, s.ownerId, day2, {
        allowRecompute: false,
      });
      expect(daily?.workoutVolumeKg).toBe(640);
      const userAgg = await getUserTrainingAggregate(s.db, s.repo, s.ownerId, {
        allowRecompute: false,
      });
      expect(userAgg?.bestWeightKg).toBe(80);
      expect(userAgg?.bestE1rmKg).toBeCloseTo(80 * (1 + 8 / 30), 6);
      const exAgg = await getExerciseTrainingAggregate(
        s.db,
        s.repo,
        s.ownerId,
        bench.id,
        { allowRecompute: false },
      );
      expect(exAgg?.bestWeightKg).toBe(80);
      expect(exAgg?.totalVolumeKg).toBe(75 * 8 + 80 * 8);

      // Validation, ownership and active-workout guards
      await expect(
        s.training.editFinishedWorkout(w2.id, {
          startedAt: '2026-09-05T12:00:00.000Z',
          finishedAt: '2026-09-05T11:00:00.000Z',
        }),
      ).rejects.toThrow('INVALID_DATE_RANGE');
      await expect(
        s.training.updateFinishedSet(typoSet.id, { reps: 0 }),
      ).rejects.toThrow('INVALID_SET');

      const other = new TrainingService(
        new EntityRepository(s.db, randomUUID(), s.repo.runtime),
      );
      await expect(
        other.editFinishedWorkout(w2.id, { title: 'Hijack' }),
      ).rejects.toThrow('NOT_FOUND');

      const active = await s.training.start('In Progress');
      await expect(
        s.training.editFinishedWorkout(active.id, { title: 'Wrong API' }),
      ).rejects.toThrow('WORKOUT_ACTIVE');
      await expect(s.training.deleteFinishedWorkout(active.id)).rejects.toThrow(
        'WORKOUT_ACTIVE',
      );
    } finally {
      s.close();
    }
  });

  it('deletes a finished workout transactionally, enqueues sync tombstones and restores true PRs and stats', async () => {
    const s = await setup();
    try {
      const bench = await s.training.createExercise({
        name: 'Bench Press',
        primaryMuscle: 'chest',
        secondaryMuscles: ['triceps'],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Press cleanly.',
        defaultRestSeconds: 90,
      });
      const row = await s.training.createExercise({
        name: 'Barbell Row',
        primaryMuscle: 'back',
        secondaryMuscles: ['biceps'],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Pull cleanly.',
        defaultRestSeconds: 90,
      });

      // Workout 1: real 80 kg x 8
      s.clock.value = '2026-09-04T10:00:00.000Z';
      const w1 = await s.training.start('True Session');
      const item1 = await s.training.addExercise(w1.id, bench.id);
      const set1 = (await s.training.state()).sets.find(
        (entry) => entry.workoutExerciseId === item1.id,
      )!;
      await s.training.updateSet(set1.id, { weightKg: 80, reps: 8 });
      await s.training.completeSet(set1.id, true);
      s.clock.value = '2026-09-04T10:40:00.000Z';
      await s.training.finish(w1.id);

      // Workout 2: corrupted 800 kg x 8 + superset group
      s.clock.value = '2026-09-05T10:00:00.000Z';
      const w2 = await s.training.start('Corrupted Session');
      const item2a = await s.training.addExercise(w2.id, bench.id);
      const item2b = await s.training.addExercise(w2.id, row.id);
      const group = await s.supersets.create(
        { workoutId: w2.id },
        [item2a.id, item2b.id],
        60,
      );
      const w2Sets = (await s.training.state()).sets.filter(
        (entry) =>
          entry.workoutExerciseId === item2a.id ||
          entry.workoutExerciseId === item2b.id,
      );
      const badBenchSet = w2Sets.find(
        (entry) => entry.workoutExerciseId === item2a.id,
      )!;
      await s.training.updateSet(badBenchSet.id, { weightKg: 800, reps: 8 });
      await s.training.completeSet(badBenchSet.id, true);
      s.clock.value = '2026-09-05T11:00:00.000Z';
      await s.training.finish(w2.id);

      const day2 = localDay(w2.startedAt);
      await recomputeDailyAggregate(s.db, s.repo, s.ownerId, day2);
      await recomputeTrainingAggregates(s.db, s.repo, s.ownerId);

      // Delete the corrupted finished workout
      s.clock.value = '2026-09-05T12:00:00.000Z';
      const deleted = await s.training.deleteFinishedWorkout(w2.id);
      expect(deleted.status).toBe('DISCARDED');

      const state = await s.training.state();
      expect(state.history.map((w) => w.id)).toEqual([w1.id]);
      expect(
        state.sets.some((entry) => entry.workoutExerciseId === item2a.id),
      ).toBe(false);
      expect(state.groups.some((g) => g.id === group.id)).toBe(false);
      expect(state.performance.recordsByWorkoutId[w2.id]).toBeUndefined();
      expect(
        state.performance.recordsByWorkoutId[w1.id]!.find(
          (r) => r.type === 'MAX_WEIGHT',
        )?.value,
      ).toBe(80);
      expect(
        state.performance.recordsByWorkoutId[w1.id]!.find(
          (r) => r.type === 'MAX_ESTIMATED_1RM',
        )?.value,
      ).toBeCloseTo(80 * (1 + 8 / 30), 6);

      const stats = buildStatistics(
        state,
        '1M',
        new Date('2026-09-06T12:00:00.000Z'),
        bench.id,
      );
      expect(stats.totals.workouts).toBe(1);
      expect(stats.totals.volumeKg).toBe(640);
      expect(stats.exercise.maxWeightKg).toBe(80);
      expect(stats.exercise.estimated1RM).toBeCloseTo(80 * (1 + 8 / 30), 6);

      const daily2 = await getDailyAggregate(s.db, s.repo, s.ownerId, day2, {
        allowRecompute: false,
      });
      expect(daily2?.workoutCount).toBe(0);
      expect(daily2?.workoutVolumeKg).toBe(0);

      const userAgg = await getUserTrainingAggregate(s.db, s.repo, s.ownerId, {
        allowRecompute: false,
      });
      expect(userAgg?.completedWorkouts).toBe(1);
      expect(userAgg?.bestWeightKg).toBe(80);
      expect(userAgg?.totalVolumeKg).toBe(640);

      // Sync queue contains tombstones for workout, its sets and superset group
      const workoutOutbox = await s.db.all<{ payload: string }>(
        "SELECT payload FROM sync_queue WHERE entity_type = 'workouts' AND entity_id = ?",
        [w2.id],
      );
      expect(
        workoutOutbox.some(
          (entry) => JSON.parse(entry.payload).status === 'DISCARDED',
        ),
      ).toBe(true);
      const setOutbox = await s.db.all<{ payload: string }>(
        "SELECT payload FROM sync_queue WHERE entity_type = 'workout_sets' AND entity_id = ?",
        [badBenchSet.id],
      );
      expect(
        setOutbox.some((entry) => Boolean(JSON.parse(entry.payload).deletedAt)),
      ).toBe(true);
      const groupOutbox = await s.db.all<{ payload: string }>(
        "SELECT payload FROM sync_queue WHERE entity_type = 'superset_groups' AND entity_id = ?",
        [group.id],
      );
      expect(
        groupOutbox.some((entry) =>
          Boolean(JSON.parse(entry.payload).deletedAt),
        ),
      ).toBe(true);

      // Deleting an already-deleted workout fails with WORKOUT_CLOSED
      await expect(s.training.deleteFinishedWorkout(w2.id)).rejects.toThrow(
        'WORKOUT_CLOSED',
      );
    } finally {
      s.close();
    }
  });

  it('reads user default rest in completeSet, pre-fills last completed load, replaces exercise in place, isolates activeProgramId and propagates routineId on repeatWorkout', async () => {
    const s = await setup();
    try {
      // P1-01: saveDefaultRestSeconds is read by completeSet when item.restSeconds is null
      await s.training.saveDefaultRestSeconds(150);
      const {
        workout: firstWorkout,
        exercise: bench,
        set: firstSet,
      } = await startWithSet(s);
      await s.training.updateSet(firstSet.id, { weightKg: 82.5, reps: 8 });
      await s.training.completeSet(firstSet.id, true);
      expect((await s.training.state()).active?.restEndsAt).toBe(
        '2026-09-05T12:02:30.000Z',
      );
      await s.training.finish(firstWorkout.id);

      // P2-03: adding the same exercise to a new free workout pre-fills last completed weight (82.5 kg)
      const secondWorkout = await s.training.start('Free follow-up');
      const item = await s.training.addExercise(secondWorkout.id, bench.id);
      const firstFreeSet = (await s.training.state()).sets.find(
        (row) => row.workoutExerciseId === item.id,
      )!;
      expect(firstFreeSet.weightKg).toBe(82.5);
      await s.training.addSet(item.id);

      // P3-05: replaceExercise preserves position and existing sets
      const incline = await s.training.createExercise({
        name: 'Incline Press',
        primaryMuscle: 'chest',
        secondaryMuscles: ['triceps'],
        equipment: 'dumbbell',
        trackingType: 'WEIGHT_REPS',
        instructions: '',
        defaultRestSeconds: 90,
      });
      await s.training.replaceExercise(item.id, incline.id);
      const afterReplace = await s.training.state();
      expect(
        afterReplace.workoutExercises.find((we) => we.id === item.id),
      ).toMatchObject({ exerciseId: incline.id, position: 0 });
      expect(
        afterReplace.sets.filter((row) => row.workoutExerciseId === item.id),
      ).toHaveLength(2);
      await s.training.finish(secondWorkout.id);

      // P1-07: activeProgramId isolates weekly schedule without mixing programs
      const rUpper = await s.routines.create('Upper');
      await s.routines.addExercise(rUpper.id, bench.id);
      const rPush = await s.routines.create('Push');
      await s.routines.addExercise(rPush.id, incline.id);
      const pUpperLower = await s.programs.create('Upper/Lower');
      const pPpl = await s.programs.create('PPL');
      const eUpper = await s.programs.addRoutine(pUpperLower.id, rUpper.id);
      const ePush = await s.programs.addRoutine(pPpl.id, rPush.id);
      await s.programs.setActiveProgram(pUpperLower.id);
      await s.programs.assignDay(1, eUpper.id);
      await s.programs.setActiveProgram(pPpl.id);
      await s.programs.assignDay(1, ePush.id);
      expect((await s.programs.week()).map((e) => e.program.id)).toEqual([
        pPpl.id,
      ]);
      expect((await s.programs.week())[0]?.weekdays).toEqual([1]);
      await s.programs.setActiveProgram(pUpperLower.id);
      expect((await s.programs.week()).map((e) => e.program.id)).toEqual([
        pUpperLower.id,
      ]);
      expect((await s.programs.week())[0]?.weekdays).toEqual([1]);

      // P1-07: repeatWorkout propagates routineId so repeating marks scheduled routine Done
      const fromRoutine = await s.workoutTemplates.startRoutine(rUpper.id);
      expect(fromRoutine.routineId).toBe(rUpper.id);
      await s.training.finish(fromRoutine.id);
      const repeated = await s.workoutTemplates.repeatWorkout(fromRoutine.id);
      expect(repeated.routineId).toBe(rUpper.id);
    } finally {
      s.close();
    }
  });

  it('coalesces repeated PENDING sync_queue upserts and keeps ephemeral restEndsAt out of sync_queue (P1-23)', async () => {
    const s = await setup();
    try {
      const { workout, set } = await startWithSet(s);
      // Update set then toggle complete multiple times + adjustRest multiple times
      await s.training.updateSet(set.id, { weightKg: 90, reps: 8, rpe: 8.5 });
      await s.training.completeSet(set.id, true);
      await s.training.completeSet(set.id, false);
      await s.training.completeSet(set.id, true);
      await s.training.adjustRest(workout.id, 30);
      await s.training.adjustRest(workout.id, -15);
      await s.training.adjustRest(workout.id, null);

      // workout had ONLY the initial start() op; restEndsAt updates NEVER spammed sync_queue!
      const workoutOps = await s.db.all<{
        base_revision: number;
        payload: string;
      }>(
        "SELECT base_revision, payload FROM sync_queue WHERE entity_type = 'workouts' AND entity_id = ? ORDER BY rowid",
        [workout.id],
      );
      expect(workoutOps).toHaveLength(1);
      expect(workoutOps[0]?.base_revision).toBe(0);

      // workout_sets had 1 create (base_revision=0) + 1 coalesced update/complete (base_revision=1) instead of 5 ops!
      const setOps = await s.db.all<{
        base_revision: number;
        payload: string;
      }>(
        "SELECT base_revision, payload FROM sync_queue WHERE entity_type = 'workout_sets' AND entity_id = ? ORDER BY rowid",
        [set.id],
      );
      expect(setOps).toHaveLength(2);
      expect(setOps.map((r) => r.base_revision)).toEqual([0, 1]);
      const latestPayload = JSON.parse(setOps[1]!.payload) as {
        revision: number;
        weightKg: number;
        reps: number;
        rpe: number;
        completedAt: string | null;
      };
      expect(latestPayload.revision).toBe(2);
      expect(latestPayload.weightKg).toBe(90);
      expect(latestPayload.reps).toBe(8);
      expect(latestPayload.rpe).toBe(8.5);
      expect(latestPayload.completedAt).toBeTruthy();

      // Multiple workout edits + finish() coalesce into 1 single PENDING update row
      await s.training.editWorkout(workout.id, { title: 'Push A' });
      await s.training.editWorkout(workout.id, { notes: 'Draft note' });
      await s.training.editWorkout(workout.id, { notes: 'Final note' });
      await s.training.finish(workout.id);
      const afterFinish = await s.db.all<{
        base_revision: number;
        payload: string;
      }>(
        "SELECT base_revision, payload FROM sync_queue WHERE entity_type = 'workouts' AND entity_id = ? ORDER BY rowid",
        [workout.id],
      );
      expect(afterFinish.map((r) => r.base_revision)).toEqual([0, 1]);
      expect(JSON.parse(afterFinish[1]!.payload)).toMatchObject({
        title: 'Push A',
        notes: 'Final note',
        status: 'FINISHED',
        revision: 2,
      });
    } finally {
      s.close();
    }
  });

  it('uses indexed SQL queries in appendExercise/newSet/completeSet and caches unchanged tables in state() (P1-24, P2-02)', async () => {
    const s = await setup();
    try {
      const { workout, item: first, set } = await startWithSet(s);
      const secondEx = await s.training.createExercise({
        name: 'Incline DB Press',
        primaryMuscle: 'chest',
        secondaryMuscles: ['triceps'],
        equipment: 'dumbbell',
        trackingType: 'WEIGHT_REPS',
        instructions: '',
        defaultRestSeconds: 90,
      });

      const listSpy = vi.spyOn(s.repo, 'list');
      const second = await s.training.addExercise(workout.id, secondEx.id);
      await s.training.addSet(second.id);
      await s.supersets.create(
        { workoutId: workout.id },
        [first.id, second.id],
        90,
      );
      listSpy.mockClear();

      await s.training.updateSet(set.id, { weightKg: 80, reps: 10 });
      await s.training.completeSet(set.id, true);

      // Neither workout_sets nor workout_exercises full repo.list() was called!
      expect(listSpy).not.toHaveBeenCalledWith(
        'workout_sets',
        expect.anything(),
      );
      expect(listSpy).not.toHaveBeenCalledWith(
        'workout_exercises',
        expect.anything(),
      );
      expect(listSpy).not.toHaveBeenCalledWith('workout_sets');
      expect(listSpy).not.toHaveBeenCalledWith('workout_exercises');

      // Warm state() cache, then adjustRest() only -> exercises & sets not re-read, performance reference reused
      const state1 = await s.training.state();
      listSpy.mockClear();
      await s.training.adjustRest(workout.id, 30);
      const state2 = await s.training.state();
      expect(state2.active?.restEndsAt).not.toBe(state1.active?.restEndsAt);
      expect(state2.performance).toBe(state1.performance);
      expect(listSpy).not.toHaveBeenCalledWith('exercises');
      expect(listSpy).not.toHaveBeenCalledWith('workout_sets');
    } finally {
      s.close();
    }
  });

  it('detects workouts started via ProgramService and WorkoutTemplateService across dual expoDatabase(reader, writer) connections', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-dual-conn-'));
    const file = join(dir, 'dual.db');
    const readerRaw = new DatabaseSync(file);
    const writerRaw = new DatabaseSync(file);
    const wrap = (raw: DatabaseSync): ExpoConnection => ({
      execAsync: async (sql: string) => {
        raw.exec(sql);
      },
      runAsync: async (sql: string, ...args: unknown[]) => {
        const params = (args[0] ?? []) as SqlValue[];
        const result = raw.prepare(sql).run(...params);
        return {
          lastInsertRowId: Number(result.lastInsertRowid),
          changes: Number(result.changes),
        };
      },
      getAllAsync: async <T>(sql: string, ...args: unknown[]) =>
        raw.prepare(sql).all(...((args[0] as SqlValue[]) ?? [])) as T[],
      getFirstAsync: async <T>(sql: string, ...args: unknown[]) =>
        (raw.prepare(sql).get(...((args[0] as SqlValue[]) ?? [])) as
          T | undefined) ?? null,
    });
    try {
      const db = expoDatabase(wrap(readerRaw), wrap(writerRaw));
      await migrate(db);
      const ownerId = randomUUID();
      let tick = 0;
      const runtime = {
        id: () => randomUUID(),
        now: () =>
          new Date(
            Date.parse('2026-12-14T10:00:00.000Z') + ++tick * 1000,
          ).toISOString(),
      };
      const repo = new EntityRepository(db, ownerId, runtime);
      const training = new TrainingService(repo);
      const routines = new RoutineService(repo);
      const programs = new ProgramService(repo);
      const templates = new WorkoutTemplateService(repo);

      const bench = await training.createExercise({
        name: 'Barbell Squat',
        primaryMuscle: 'quadriceps',
        secondaryMuscles: ['glutes'],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: '',
        defaultRestSeconds: 90,
      });
      const routine = await routines.create('Legs & Postérieur');
      const item = await routines.addExercise(routine.id, bench.id);
      const routineSet = await routines.addSet(item.id);
      await routines.updateSet(routineSet.id, {
        reps: 8,
        weightKg: 80,
      });
      const program = await programs.create('Push Pull Leg - Hybride');
      const entry = await programs.addRoutine(program.id, routine.id);
      await programs.scheduleRoutine(1, routine.id, { programId: program.id });

      // Prime TrainingService.state() cache on the reader connection (total_changes() stays 0!)
      const before = await training.state();
      expect(before.active).toBeNull();

      // 1. Start scheduled workout via ProgramService on the separate writer connection
      const scheduledWorkout = await programs.startScheduled(1, entry.id);
      const afterScheduled = await training.state();
      expect(afterScheduled.active?.id).toBe(scheduledWorkout.id);
      expect(afterScheduled.workoutExercises).toHaveLength(1);
      expect(afterScheduled.sets).toHaveLength(2);

      // Discard via TrainingService, then start another workout via WorkoutTemplateService
      await training.finish(scheduledWorkout.id, true);
      const afterDiscard = await training.state();
      expect(afterDiscard.active).toBeNull();

      const routineWorkout = await templates.startRoutine(routine.id);
      const afterRoutine = await training.state();
      expect(afterRoutine.active?.id).toBe(routineWorkout.id);

      // Tracked rest adjustment on dual connections also refreshes restEndsAt cleanly
      await training.adjustRest(routineWorkout.id, 60);
      const afterRest = await training.state();
      expect(afterRest.active?.restEndsAt).not.toBeNull();
      expect(afterRest.performance).toBe(afterRoutine.performance);
    } finally {
      readerRaw.close();
      writerRaw.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
