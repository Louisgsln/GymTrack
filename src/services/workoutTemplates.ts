import { z } from 'zod';
import { EntityRepository } from '../repositories/entities';
import { RoutineRepository } from '../repositories/routines';
import type { SqlConnection } from '../database/connection';
import {
  exerciseSchema,
  setTargetsSchema,
  supersetGroupSchema,
  workoutExerciseSchema,
  workoutSetSchema,
  type Exercise,
  type SetTargets,
  type SupersetGroup,
  type WorkoutExercise,
  type WorkoutSet,
} from '../types/entities';
import { copyGroups, copiedGroupId } from './supersets';
import { DomainError } from '../utils/errors';

interface WorkoutTemplate {
  name: string;
  notes: string;
  routineId: string | null;
  groups: SupersetGroup[];
  exercises: {
    exerciseId: string;
    notes: string;
    restSeconds: number;
    supersetGroupId: string | null;
    sets: SetTargets[];
  }[];
}
export class WorkoutTemplateService {
  private readonly routines: RoutineRepository;
  constructor(private readonly repo: EntityRepository) {
    this.routines = new RoutineRepository(repo);
  }
  private async listWorkoutItems(
    workoutId: string,
    tx: SqlConnection,
  ): Promise<WorkoutExercise[]> {
    const rows = await tx.all<{ payload: string }>(
      `SELECT payload FROM workout_exercises
       WHERE owner_id = ? AND workout_id = ? AND json_extract(payload, '$.deletedAt') IS NULL
       ORDER BY json_extract(payload, '$.position'), id`,
      [this.repo.ownerId, workoutId],
    );
    return rows.map((row) =>
      workoutExerciseSchema.parse(JSON.parse(row.payload)),
    );
  }
  private async listSetsByWorkoutExercises(
    workoutExerciseIds: readonly string[],
    tx: SqlConnection,
  ): Promise<Map<string, WorkoutSet[]>> {
    const byItem = new Map<string, WorkoutSet[]>();
    const unique = [...new Set(workoutExerciseIds)];
    for (let i = 0; i < unique.length; i += 200) {
      const chunk = unique.slice(i, i + 200);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await tx.all<{ payload: string }>(
        `SELECT payload FROM workout_sets
         WHERE owner_id = ?
           AND workout_exercise_id IN (${placeholders})
           AND json_extract(payload, '$.deletedAt') IS NULL
         ORDER BY json_extract(payload, '$.position'), id`,
        [this.repo.ownerId, ...chunk],
      );
      for (const row of rows) {
        const set = workoutSetSchema.parse(JSON.parse(row.payload));
        const bucket = byItem.get(set.workoutExerciseId);
        if (bucket) bucket.push(set);
        else byItem.set(set.workoutExerciseId, [set]);
      }
    }
    return byItem;
  }
  private async loadExercisesByIds(
    exerciseIds: readonly string[],
    tx: SqlConnection,
  ): Promise<Map<string, Exercise>> {
    const map = new Map<string, Exercise>();
    const unique = [...new Set(exerciseIds)];
    for (let i = 0; i < unique.length; i += 200) {
      const chunk = unique.slice(i, i + 200);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await tx.all<{ payload: string }>(
        `SELECT payload FROM exercises WHERE owner_id = ? AND id IN (${placeholders})`,
        [this.repo.ownerId, ...chunk],
      );
      for (const row of rows) {
        const exercise = exerciseSchema.parse(JSON.parse(row.payload));
        map.set(exercise.id, exercise);
      }
    }
    return map;
  }
  private async listWorkoutGroups(
    workoutId: string,
    tx: SqlConnection,
  ): Promise<SupersetGroup[]> {
    const rows = await tx.all<{ payload: string }>(
      `SELECT payload FROM superset_groups
       WHERE owner_id = ? AND workout_id = ? AND json_extract(payload, '$.deletedAt') IS NULL
       ORDER BY rowid`,
      [this.repo.ownerId, workoutId],
    );
    return rows.map((row) =>
      supersetGroupSchema.parse(JSON.parse(row.payload)),
    );
  }
  private async start(template: WorkoutTemplate, tx: SqlConnection) {
    const active = await tx.first(
      `SELECT 1 FROM workouts WHERE owner_id = ? AND status = 'ACTIVE' LIMIT 1`,
      [this.repo.ownerId],
    );
    if (active) throw new DomainError('WORKOUT_ACTIVE');
    if (
      !template.exercises.length ||
      template.exercises.some((e) => !e.sets.length)
    )
      throw new DomainError('EMPTY_ROUTINE');
    const base = this.repo.base();
    const workout = await this.repo.save(
      'workouts',
      {
        ...base,
        title: template.name,
        notes: template.notes,
        routineId: template.routineId,
        status: 'ACTIVE',
        privacy: 'PRIVATE',
        startedAt: base.createdAt,
        finishedAt: null,
        restEndsAt: null,
      },
      tx,
    );
    const groups = await copyGroups(
      this.repo,
      template.groups,
      { workoutId: workout.id },
      tx,
    );
    for (const [position, source] of template.exercises.entries()) {
      const item = await this.repo.save(
        'workout_exercises',
        {
          ...this.repo.base(),
          workoutId: workout.id,
          exerciseId: source.exerciseId,
          notes: source.notes,
          restSeconds: source.restSeconds,
          position,
          supersetGroupId: copiedGroupId(source.supersetGroupId, groups),
          deletedAt: null,
        },
        tx,
      );
      for (const [index, targets] of source.sets.entries())
        await this.repo.save(
          'workout_sets',
          {
            ...this.repo.base(),
            ...targets,
            workoutExerciseId: item.id,
            position: index,
            completedAt: null,
            deletedAt: null,
          },
          tx,
        );
    }
    return workout;
  }
  startRoutine(id: string) {
    return this.repo.db.transaction((tx) =>
      this.startRoutineInTransaction(id, tx),
    );
  }
  async startRoutineInTransaction(id: string, tx: SqlConnection) {
    const source = await this.routines.detail(id, tx);
    return this.start(
      {
        name: source.routine.name,
        notes: source.routine.notes,
        routineId: source.routine.id,
        groups: source.groups,
        exercises: source.exercises.map(({ item, sets }) => ({
          exerciseId: item.exerciseId,
          notes: item.notes,
          restSeconds: item.restSeconds,
          supersetGroupId: item.supersetGroupId,
          sets: sets.map((set) => setTargetsSchema.parse(set)),
        })),
      },
      tx,
    );
  }
  private async fromWorkout(
    id: string,
    tx: SqlConnection,
  ): Promise<WorkoutTemplate> {
    const workout = await this.repo.get('workouts', id, tx);
    if (workout.status !== 'FINISHED') throw new DomainError('WORKOUT_CLOSED');
    const items = await this.listWorkoutItems(id, tx);
    const [setsByItem, exercisesById, workoutGroups] = await Promise.all([
      this.listSetsByWorkoutExercises(
        items.map((item) => item.id),
        tx,
      ),
      this.loadExercisesByIds(
        items.map((item) => item.exerciseId),
        tx,
      ),
      this.listWorkoutGroups(id, tx),
    ]);
    const exercises: WorkoutTemplate['exercises'] = [];
    for (const item of items) {
      const exercise = exercisesById.get(item.exerciseId);
      if (!exercise) throw new DomainError('NOT_FOUND');
      const sets = (setsByItem.get(item.id) ?? []).map((s) =>
        setTargetsSchema.parse(s),
      );
      if (sets.length === 0) continue;
      exercises.push({
        exerciseId: item.exerciseId,
        notes: item.notes,
        restSeconds: item.restSeconds ?? exercise.defaultRestSeconds,
        supersetGroupId: item.supersetGroupId,
        sets,
      });
    }
    if (!exercises.length) throw new DomainError('EMPTY_ROUTINE');
    const survivingCounts = new Map<string, number>();
    for (const entry of exercises) {
      if (entry.supersetGroupId) {
        survivingCounts.set(
          entry.supersetGroupId,
          (survivingCounts.get(entry.supersetGroupId) ?? 0) + 1,
        );
      }
    }
    const validGroupIds = new Set<string>();
    for (const [groupId, count] of survivingCounts) {
      if (count >= 2) validGroupIds.add(groupId);
    }
    const groups = workoutGroups.filter((g) => validGroupIds.has(g.id));
    for (const entry of exercises) {
      if (entry.supersetGroupId && !validGroupIds.has(entry.supersetGroupId)) {
        entry.supersetGroupId = null;
      }
    }
    let routineId: string | null = null;
    if (workout.routineId) {
      try {
        await this.routines.live(workout.routineId, tx);
        routineId = workout.routineId;
      } catch {
        routineId = null;
      }
    }
    return {
      name: workout.title,
      notes: workout.notes,
      routineId,
      groups,
      exercises,
    };
  }
  repeatWorkout(id: string, title?: string) {
    if (title !== undefined) z.string().trim().min(1).max(160).parse(title);
    return this.repo.db.transaction(async (tx) => {
      const source = await this.fromWorkout(id, tx);
      return this.start({ ...source, name: title ?? source.name }, tx);
    });
  }
  saveAsRoutine(id: string, name: string) {
    z.string().trim().min(1).max(160).parse(name);
    return this.repo.db.transaction(async (tx) => {
      const source = await this.fromWorkout(id, tx);
      const siblings = (await this.routines.list(tx)).filter(
        (r) => r.folderId === null,
      );
      const routine = await this.repo.save(
        'routines',
        {
          ...this.repo.base(),
          name,
          folderId: null,
          notes: source.notes,
          position: Math.max(-1, ...siblings.map((r) => r.position)) + 1,
          deletedAt: null,
        },
        tx,
      );
      const groups = await copyGroups(
        this.repo,
        source.groups,
        { routineId: routine.id },
        tx,
      );
      for (const [position, entry] of source.exercises.entries()) {
        const item = await this.repo.save(
          'routine_exercises',
          {
            ...this.repo.base(),
            routineId: routine.id,
            exerciseId: entry.exerciseId,
            notes: entry.notes,
            restSeconds: entry.restSeconds,
            supersetGroupId: copiedGroupId(entry.supersetGroupId, groups),
            position,
            deletedAt: null,
          },
          tx,
        );
        for (const [index, targets] of entry.sets.entries())
          await this.repo.save(
            'routine_sets',
            {
              ...this.repo.base(),
              ...targets,
              routineExerciseId: item.id,
              position: index,
              deletedAt: null,
            },
            tx,
          );
      }
      return routine;
    });
  }
  updateRoutineFromWorkout(workoutId: string) {
    z.uuid().parse(workoutId);
    return this.repo.db.transaction(async (tx) => {
      const workout = await this.repo.get('workouts', workoutId, tx);
      if (!workout.routineId) throw new DomainError('NOT_FOUND');
      const routine = await this.routines.live(workout.routineId, tx);
      const existing = await this.routines.detail(routine.id, tx);
      const workoutItems = await this.listWorkoutItems(workoutId, tx);
      const [setsByItem, exercisesById, rawWorkoutGroups] = await Promise.all([
        this.listSetsByWorkoutExercises(
          workoutItems.map((item) => item.id),
          tx,
        ),
        this.loadExercisesByIds(
          workoutItems.map((item) => item.exerciseId),
          tx,
        ),
        this.listWorkoutGroups(workoutId, tx),
      ]);
      const exercises: WorkoutTemplate['exercises'] = [];
      for (const item of workoutItems) {
        const exercise = exercisesById.get(item.exerciseId);
        if (!exercise) throw new DomainError('NOT_FOUND');
        const itemSets = setsByItem.get(item.id) ?? [];
        const completedSets = itemSets.filter((s) => Boolean(s.completedAt));
        const chosenSets = completedSets.length > 0 ? completedSets : itemSets;
        if (chosenSets.length === 0) continue;
        exercises.push({
          exerciseId: item.exerciseId,
          notes: item.notes,
          restSeconds: item.restSeconds ?? exercise.defaultRestSeconds,
          supersetGroupId: item.supersetGroupId,
          sets: chosenSets.map((s) => setTargetsSchema.parse(s)),
        });
      }
      if (!exercises.length) throw new DomainError('EMPTY_ROUTINE');
      const survivingCounts = new Map<string, number>();
      for (const entry of exercises) {
        if (entry.supersetGroupId) {
          survivingCounts.set(
            entry.supersetGroupId,
            (survivingCounts.get(entry.supersetGroupId) ?? 0) + 1,
          );
        }
      }
      const validGroupIds = new Set<string>();
      for (const [groupId, count] of survivingCounts) {
        if (count >= 2) validGroupIds.add(groupId);
      }
      for (const entry of exercises) {
        if (
          entry.supersetGroupId &&
          !validGroupIds.has(entry.supersetGroupId)
        ) {
          entry.supersetGroupId = null;
        }
      }
      const deletedAt = this.repo.runtime.now();
      for (const group of existing.groups) {
        await this.repo.save('superset_groups', { ...group, deletedAt }, tx);
      }
      for (const { item, sets } of existing.exercises) {
        for (const set of sets) {
          await this.repo.save('routine_sets', { ...set, deletedAt }, tx);
        }
        await this.repo.save('routine_exercises', { ...item, deletedAt }, tx);
      }
      const workoutGroups = rawWorkoutGroups.filter((g) =>
        validGroupIds.has(g.id),
      );
      const groups = await copyGroups(
        this.repo,
        workoutGroups,
        { routineId: routine.id },
        tx,
      );
      for (const [position, entry] of exercises.entries()) {
        const item = await this.repo.save(
          'routine_exercises',
          {
            ...this.repo.base(),
            routineId: routine.id,
            exerciseId: entry.exerciseId,
            notes: entry.notes,
            restSeconds: entry.restSeconds,
            supersetGroupId: copiedGroupId(entry.supersetGroupId, groups),
            position,
            deletedAt: null,
          },
          tx,
        );
        for (const [index, targets] of entry.sets.entries()) {
          await this.repo.save(
            'routine_sets',
            {
              ...this.repo.base(),
              ...targets,
              routineExerciseId: item.id,
              position: index,
              deletedAt: null,
            },
            tx,
          );
        }
      }
      return routine;
    });
  }
}
