import { z } from 'zod';
import {
  ExerciseLibraryService,
  addExerciseSelection,
} from './exerciseLibrary';
import { EntityRepository } from '../repositories/entities';
import type { SqlConnection } from '../database/connection';
import {
  exerciseSchema,
  workoutSetSchema,
  type Workout,
  type WorkoutSet,
} from '../types/entities';
import { DomainError } from '../utils/errors';
import { summarizeSets } from '../features/training/calculations';
import { buildPerformance } from '../features/training/performance';
import { completedRound } from '../features/training/supersets';
import { assertPermutation } from '../features/routines/model';
import { SupersetService } from './supersets';
import { readRestSettings, restSettingsKey } from './restTimer';

export class TrainingService {
  readonly library: ExerciseLibraryService;
  constructor(private readonly repo: EntityRepository) {
    this.library = new ExerciseLibraryService(repo);
  }
  async state() {
    const [workouts, exercises, workoutExercises, allSets, allGroups] =
      await Promise.all([
        this.repo.list('workouts'),
        this.repo.list('exercises'),
        this.repo.list('workout_exercises'),
        this.repo.list('workout_sets'),
        this.repo.list('superset_groups'),
      ]);
    const sets = allSets.filter((s) => !s.deletedAt);
    const groups = allGroups.filter((g) => g.workoutId && !g.deletedAt);
    return {
      ownerId: this.repo.ownerId,
      active: workouts.find((w) => w.status === 'ACTIVE') ?? null,
      history: workouts
        .filter((w) => w.status === 'FINISHED')
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
      exercises,
      workoutExercises,
      sets,
      groups,
      performance: buildPerformance({
        workouts,
        exercises,
        workoutExercises,
        sets,
      }),
    };
  }
  async exerciseIdsWithImages(exerciseIds: string[]): Promise<string[]> {
    const unique = [...new Set(exerciseIds)];
    if (!unique.length) return [];
    const placeholders = unique.map(() => '?').join(',');
    const rows = await this.repo.db.all<{ exercise_id: string }>(
      `SELECT DISTINCT exercise_id FROM exercise_media
       WHERE owner_id = ? AND deleted_at IS NULL
         AND json_extract(payload, '$.kind') = 'IMAGE'
         AND exercise_id IN (${placeholders})`,
      [this.repo.ownerId, ...unique],
    );
    return rows.map((row) => row.exercise_id);
  }
  saveDefaultRestSeconds(seconds: number) {
    const validSeconds = z.number().int().min(1).max(3600).parse(seconds);
    return this.repo.db.transaction(async (tx) => {
      const settings = await readRestSettings(this.repo, tx);
      const next = { ...settings, seconds: validSeconds };
      await tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [restSettingsKey(this.repo.ownerId), JSON.stringify(next)],
      );
      return next;
    });
  }
  private async active(id: string, tx: SqlConnection): Promise<Workout> {
    const workout = await this.repo.get('workouts', id, tx);
    if (workout.status !== 'ACTIVE') throw new DomainError('WORKOUT_CLOSED');
    return workout;
  }
  start(title: string) {
    return this.repo.db.transaction(async (tx) => {
      const active = (await this.repo.list('workouts', tx)).find(
        (w) => w.status === 'ACTIVE',
      );
      if (active) return active;
      const base = this.repo.base();
      return this.repo.save(
        'workouts',
        {
          ...base,
          title,
          startedAt: base.createdAt,
          finishedAt: null,
          status: 'ACTIVE',
          privacy: 'PRIVATE',
          notes: '',
          routineId: null,
          restEndsAt: null,
        },
        tx,
      );
    });
  }
  newExerciseId() {
    return this.repo.runtime.id();
  }
  createExercise(input: unknown, id = this.newExerciseId()) {
    const definitionSchema = exerciseSchema
      .omit({
        id: true,
        ownerId: true,
        revision: true,
        createdAt: true,
        updatedAt: true,
      })
      .strict();
    const definition = definitionSchema.parse(input);
    z.uuid().parse(id);
    return this.repo.db.transaction(async (tx) => {
      const exists = await tx.first('SELECT id FROM exercises WHERE id=?', [
        id,
      ]);
      if (exists) {
        const exercise = await this.repo.get('exercises', id, tx);
        if (
          JSON.stringify(definitionSchema.strip().parse(exercise)) !==
          JSON.stringify(definition)
        )
          throw new DomainError('CONFLICT');
        return exercise;
      }
      return this.repo.save(
        'exercises',
        { ...this.repo.base(), ...definition, id },
        tx,
      );
    });
  }
  addExercises(workoutId: string, exerciseIds: string[], requestId: string) {
    return addExerciseSelection(
      this.repo,
      'workout',
      workoutId,
      exerciseIds,
      requestId,
      (id, tx) => this.appendExercise(workoutId, id, tx),
    );
  }
  addExercise(workoutId: string, exerciseId: string) {
    return this.repo.db.transaction((tx) =>
      this.appendExercise(workoutId, exerciseId, tx),
    );
  }
  private async appendExercise(
    workoutId: string,
    exerciseId: string,
    tx: SqlConnection,
  ) {
    await this.active(workoutId, tx);
    await this.repo.get('exercises', exerciseId, tx);
    const existing = (await this.repo.list('workout_exercises', tx)).filter(
      (e) => e.workoutId === workoutId,
    );
    const item = await this.repo.save(
      'workout_exercises',
      {
        ...this.repo.base(),
        workoutId,
        exerciseId,
        position: existing.length,
        notes: '',
        supersetGroupId: null,
        restSeconds: null,
      },
      tx,
    );
    await this.newSet(item.id, tx);
    return item;
  }
  private async newSet(workoutExerciseId: string, tx: SqlConnection) {
    const item = await this.repo.get(
      'workout_exercises',
      workoutExerciseId,
      tx,
    );
    if (item.supersetGroupId) {
      const workout = await this.active(item.workoutId, tx);
      if (workout.restEndsAt)
        await this.repo.save('workouts', { ...workout, restEndsAt: null }, tx);
    }
    const sets = (await this.repo.list('workout_sets', tx)).filter(
      (s) => s.workoutExerciseId === workoutExerciseId && !s.deletedAt,
    );
    const previous = sets.sort((a, b) => a.position - b.position).at(-1);
    return this.repo.save(
      'workout_sets',
      {
        ...this.repo.base(),
        workoutExerciseId,
        position: (previous?.position ?? -1) + 1,
        type: 'NORMAL',
        weightKg: previous?.weightKg ?? 0,
        reps: previous?.reps ?? 0,
        rpe: null,
        rir: null,
        durationSeconds: previous?.durationSeconds ?? null,
        distanceMeters: previous?.distanceMeters ?? null,
        completedAt: null,
        deletedAt: null,
      },
      tx,
    );
  }
  addSet(workoutExerciseId: string) {
    return this.repo.db.transaction(async (tx) => {
      const item = await this.repo.get(
        'workout_exercises',
        workoutExerciseId,
        tx,
      );
      await this.active(item.workoutId, tx);
      return this.newSet(item.id, tx);
    });
  }
  updateSet(id: string, input: unknown) {
    const patch = workoutSetSchema
      .pick({
        weightKg: true,
        reps: true,
        rpe: true,
        rir: true,
        type: true,
        durationSeconds: true,
        distanceMeters: true,
      })
      .partial()
      .strict()
      .parse(input);
    return this.repo.db.transaction(async (tx) => {
      const set = await this.repo.get('workout_sets', id, tx);
      const item = await this.repo.get(
        'workout_exercises',
        set.workoutExerciseId,
        tx,
      );
      await this.active(item.workoutId, tx);
      if (set.deletedAt) throw new DomainError('NOT_FOUND');
      const next = { ...set, ...patch };
      if (next.completedAt)
        await this.validateCompleted(next, item.exerciseId, tx);
      return this.repo.save('workout_sets', next, tx);
    });
  }
  editExercise(id: string, notes: string) {
    z.string().max(5000).parse(notes);
    return this.repo.db.transaction(async (tx) => {
      const item = await this.repo.get('workout_exercises', id, tx);
      await this.active(item.workoutId, tx);
      return this.repo.save('workout_exercises', { ...item, notes }, tx);
    });
  }
  removeExercise(workoutExerciseId: string) {
    z.uuid().parse(workoutExerciseId);
    return this.repo.db.transaction(async (tx) => {
      const item = await this.repo.get(
        'workout_exercises',
        workoutExerciseId,
        tx,
      );
      const workout = await this.active(item.workoutId, tx);
      if (item.supersetGroupId) {
        const groupMembers = (
          await this.repo.list('workout_exercises', tx)
        ).filter(
          (e) =>
            e.workoutId === item.workoutId &&
            e.supersetGroupId === item.supersetGroupId,
        );
        if (groupMembers.length <= 2) {
          await new SupersetService(this.repo).dissolveInTransaction(
            item.supersetGroupId,
            tx,
          );
        } else if (workout.restEndsAt) {
          await this.repo.save(
            'workouts',
            { ...workout, restEndsAt: null },
            tx,
          );
        }
      }
      const current = await this.repo.get(
        'workout_exercises',
        workoutExerciseId,
        tx,
      );
      const deletedAt = this.repo.runtime.now();
      const sets = (await this.repo.list('workout_sets', tx)).filter(
        (s) => s.workoutExerciseId === workoutExerciseId,
      );
      for (const set of sets) {
        if (!set.deletedAt) {
          await this.repo.save('workout_sets', { ...set, deletedAt }, tx);
        }
      }
      await tx.run(
        'DELETE FROM workout_sets WHERE workout_exercise_id = ? AND owner_id = ?',
        [workoutExerciseId, this.repo.ownerId],
      );
      await tx.run(
        'DELETE FROM workout_exercises WHERE id = ? AND owner_id = ?',
        [workoutExerciseId, this.repo.ownerId],
      );
      const tombstone = {
        ...current,
        revision: current.revision + 1,
        updatedAt: deletedAt,
        deletedAt,
      };
      await tx.run(
        `INSERT INTO sync_queue(operation_id, owner_id, entity_type, entity_id, operation, payload, base_revision, created_at, next_attempt_at)
        VALUES (?,?,?,?, 'UPSERT',?,?,?,?)`,
        [
          this.repo.runtime.id(),
          this.repo.ownerId,
          'workout_exercises',
          current.id,
          JSON.stringify(tombstone),
          current.revision,
          deletedAt,
          deletedAt,
        ],
      );
      const remaining = (await this.repo.list('workout_exercises', tx))
        .filter((e) => e.workoutId === item.workoutId)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      for (const [position, sibling] of remaining.entries()) {
        if (sibling.position !== position) {
          await this.repo.save(
            'workout_exercises',
            { ...sibling, position },
            tx,
          );
        }
      }
    });
  }
  private async validateCompleted(
    set: WorkoutSet,
    exerciseId: string,
    tx: SqlConnection,
  ) {
    const exercise = await this.repo.get('exercises', exerciseId, tx);
    if (
      (['WEIGHT_REPS', 'BODYWEIGHT_REPS', 'ASSISTED_BODYWEIGHT'].includes(
        exercise.trackingType,
      ) &&
        set.reps <= 0) ||
      (['WEIGHT_DURATION', 'DURATION', 'DISTANCE_DURATION'].includes(
        exercise.trackingType,
      ) &&
        !(set.durationSeconds && set.durationSeconds > 0)) ||
      (['DISTANCE', 'DISTANCE_DURATION'].includes(exercise.trackingType) &&
        !(set.distanceMeters && set.distanceMeters > 0))
    ) {
      throw new DomainError('INVALID_SET');
    }
  }
  completeSet(id: string, complete: boolean) {
    return this.repo.db.transaction(async (tx) => {
      const set = await this.repo.get('workout_sets', id, tx);
      const item = await this.repo.get(
        'workout_exercises',
        set.workoutExerciseId,
        tx,
      );
      const workout = await this.active(item.workoutId, tx);
      if (set.deletedAt) throw new DomainError('NOT_FOUND');
      if (complete) await this.validateCompleted(set, item.exerciseId, tx);
      if (!!set.completedAt === complete) return set;
      const now = this.repo.runtime.now();
      const next = await this.repo.save(
        'workout_sets',
        { ...set, completedAt: complete ? now : null },
        tx,
      );
      if (complete) {
        const exercise = await this.repo.get('exercises', item.exerciseId, tx);
        let restSeconds = item.restSeconds ?? exercise.defaultRestSeconds;
        if (item.supersetGroupId) {
          const group = await this.repo.get(
            'superset_groups',
            item.supersetGroupId,
            tx,
          );
          const members = (
            await this.repo.list('workout_exercises', tx)
          ).filter(
            (e) => e.workoutId === workout.id && e.supersetGroupId === group.id,
          );
          const sets = await this.repo.list('workout_sets', tx);
          restSeconds = completedRound(next, members, sets)
            ? group.restSeconds
            : 0;
        }
        await this.repo.save(
          'workouts',
          {
            ...workout,
            restEndsAt:
              restSeconds > 0
                ? new Date(Date.parse(now) + restSeconds * 1000).toISOString()
                : null,
          },
          tx,
        );
      } else if (item.supersetGroupId && workout.restEndsAt) {
        await this.repo.save('workouts', { ...workout, restEndsAt: null }, tx);
      }
      return next;
    });
  }
  duplicateSet(id: string) {
    return this.repo.db.transaction(async (tx) => {
      const set = await this.repo.get('workout_sets', id, tx);
      const item = await this.repo.get(
        'workout_exercises',
        set.workoutExerciseId,
        tx,
      );
      await this.active(item.workoutId, tx);
      if (set.deletedAt) throw new DomainError('NOT_FOUND');
      const created = await this.newSet(item.id, tx);
      return this.repo.save(
        'workout_sets',
        {
          ...set,
          ...created,
          weightKg: set.weightKg,
          reps: set.reps,
          type: set.type,
          rpe: set.rpe,
          rir: set.rir,
          durationSeconds: set.durationSeconds,
          distanceMeters: set.distanceMeters,
        },
        tx,
      );
    });
  }
  deleteSet(id: string) {
    return this.repo.db.transaction(async (tx) => {
      const set = await this.repo.get('workout_sets', id, tx);
      const item = await this.repo.get(
        'workout_exercises',
        set.workoutExerciseId,
        tx,
      );
      await this.active(item.workoutId, tx);
      if (set.deletedAt) return;
      await this.repo.save(
        'workout_sets',
        { ...set, deletedAt: this.repo.runtime.now() },
        tx,
      );
      if (item.supersetGroupId) {
        const workout = await this.active(item.workoutId, tx);
        if (workout.restEndsAt)
          await this.repo.save(
            'workouts',
            { ...workout, restEndsAt: null },
            tx,
          );
      }
    });
  }
  reorderSets(workoutExerciseId: string, ids: string[]) {
    return this.repo.db.transaction(async (tx) => {
      const item = await this.repo.get(
        'workout_exercises',
        workoutExerciseId,
        tx,
      );
      const workout = await this.active(item.workoutId, tx);
      const sets = (await this.repo.list('workout_sets', tx)).filter(
        (s) => s.workoutExerciseId === item.id && !s.deletedAt,
      );
      assertPermutation(ids, sets);
      for (const set of sets)
        if (set.position !== ids.indexOf(set.id))
          await this.repo.save(
            'workout_sets',
            { ...set, position: ids.indexOf(set.id) },
            tx,
          );
      if (item.supersetGroupId && workout.restEndsAt)
        await this.repo.save('workouts', { ...workout, restEndsAt: null }, tx);
    });
  }
  editWorkout(id: string, input: unknown) {
    const patch = z
      .object({
        title: z.string().trim().min(1).max(160).optional(),
        notes: z.string().max(10000).optional(),
      })
      .strict()
      .parse(input);
    return this.repo.db.transaction(async (tx) =>
      this.repo.save(
        'workouts',
        { ...(await this.active(id, tx)), ...patch },
        tx,
      ),
    );
  }
  adjustRest(id: string, seconds: number | null) {
    if (seconds !== null) z.number().int().min(-3600).max(3600).parse(seconds);
    return this.repo.db.transaction(async (tx) => {
      const workout = await this.active(id, tx);
      const now = Date.parse(this.repo.runtime.now());
      const deadline =
        seconds === null
          ? null
          : new Date(
              Math.max(
                now,
                Date.parse(workout.restEndsAt ?? this.repo.runtime.now()),
              ) +
                seconds * 1000,
            ).toISOString();
      return this.repo.save(
        'workouts',
        { ...workout, restEndsAt: deadline },
        tx,
      );
    });
  }
  finish(id: string, discard = false) {
    return this.repo.db.transaction(async (tx) => {
      const workout = await this.active(id, tx);
      if (discard) {
        for (const media of await this.repo.list('workout_media', tx)) {
          if (media.workoutId === id && !media.deletedAt)
            await this.repo.save(
              'workout_media',
              { ...media, deletedAt: this.repo.runtime.now() },
              tx,
            );
        }
      }
      return this.repo.save(
        'workouts',
        {
          ...workout,
          status: discard ? 'DISCARDED' : 'FINISHED',
          finishedAt: this.repo.runtime.now(),
          restEndsAt: null,
        },
        tx,
      );
    });
  }
  async summary(id: string) {
    const state = await this.state();
    const ids = new Set(
      state.workoutExercises.filter((e) => e.workoutId === id).map((e) => e.id),
    );
    return summarizeSets(
      state.sets.filter((set) => ids.has(set.workoutExerciseId)),
    );
  }
}
