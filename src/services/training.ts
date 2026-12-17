import { z } from 'zod';
import {
  ExerciseLibraryService,
  addExerciseSelection,
} from './exerciseLibrary';
import { EntityRepository } from '../repositories/entities';
import type { SqlConnection } from '../database/connection';
import {
  exerciseSchema,
  schemas,
  supersetGroupSchema,
  workoutExerciseSchema,
  workoutSchema,
  workoutSetSchema,
  type Exercise,
  type SupersetGroup,
  type Workout,
  type WorkoutExercise,
  type WorkoutMedia,
  type WorkoutSet,
} from '../types/entities';
import { DomainError } from '../utils/errors';
import { summarizeSets } from '../features/training/calculations';
import { buildPerformance } from '../features/training/performance';
import { completedRound } from '../features/training/supersets';
import { assertPermutation } from '../features/routines/model';
import { localDay } from '../features/history/dates';
import { SupersetService } from './supersets';
import {
  readExerciseRestDefault,
  readRestSettings,
  restSettingsKey,
} from './restTimer';
import {
  plateConfigurationSchema,
  type PlateConfiguration,
} from '../features/calculators/plates';
import { estimateWorkoutCalories } from './workoutCalories';
import { refreshFinishedAggregatesTx } from './trainingAggregates';

const setPatchSchema = workoutSetSchema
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
  .strict();

const finishedWorkoutPatchSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    notes: z.string().max(10000).optional(),
    startedAt: z.iso.datetime().optional(),
    finishedAt: z.iso.datetime().optional(),
    privacy: workoutSchema.shape.privacy.optional(),
    caloriesKcal: workoutSchema.shape.caloriesKcal,
  })
  .strict();

const saveFinishedWorkoutEditsSchema = z
  .object({
    metadata: finishedWorkoutPatchSchema.optional(),
    deleteSetIds: z.array(z.uuid()).optional(),
    updateSets: z
      .array(
        z
          .object({
            setId: z.uuid(),
            patch: setPatchSchema,
          })
          .strict(),
      )
      .optional(),
    addSets: z
      .array(
        z
          .object({
            workoutExerciseId: z.uuid(),
            patch: setPatchSchema.optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

export type SaveFinishedWorkoutEditsInput = z.infer<
  typeof saveFinishedWorkoutEditsSchema
>;

type CachedStateTable =
  | 'workouts'
  | 'exercises'
  | 'workout_exercises'
  | 'workout_sets'
  | 'superset_groups';

function workoutsEquivalentForPerformance(
  a: readonly Workout[],
  b: readonly Workout[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const wa = a[i]!;
    const wb = b[i]!;
    if (
      wa.id !== wb.id ||
      wa.status !== wb.status ||
      wa.startedAt !== wb.startedAt ||
      wa.finishedAt !== wb.finishedAt ||
      wa.revision !== wb.revision
    ) {
      return false;
    }
  }
  return true;
}

export class TrainingService {
  readonly library: ExerciseLibraryService;
  private cache: {
    dbFingerprint?: string;
    dirty: Set<CachedStateTable>;
    workouts?: Workout[];
    exercises?: Exercise[];
    workoutExercises?: WorkoutExercise[];
    sets?: WorkoutSet[];
    groups?: SupersetGroup[];
    performance?: {
      workouts: Workout[];
      exercises: Exercise[];
      workoutExercises: WorkoutExercise[];
      sets: WorkoutSet[];
      value: ReturnType<typeof buildPerformance>;
    };
  } = { dirty: new Set() };

  constructor(private readonly repo: EntityRepository) {
    this.library = new ExerciseLibraryService(repo);
  }
  private bumpEpoch(...tables: CachedStateTable[]) {
    for (const table of tables) {
      this.cache.dirty.add(table);
    }
  }
  private invalidateAllCache() {
    this.cache.dbFingerprint = undefined;
    this.cache.dirty.clear();
    this.cache.workouts = undefined;
    this.cache.exercises = undefined;
    this.cache.workoutExercises = undefined;
    this.cache.sets = undefined;
    this.cache.groups = undefined;
    this.cache.performance = undefined;
  }
  /**
   * Combines SQLite `PRAGMA data_version` (detects commits from OTHER connections,
   * such as `expoDatabase(reader, writer)`'s separate writer handle) with
   * `total_changes()` (detects writes on the SAME connection, e.g. single-handle
   * `nodeDatabase` in tests).
   */
  private async readDbFingerprint(
    conn: SqlConnection = this.repo.db,
  ): Promise<{ dv: number; tc: number; key: string } | null> {
    const [dvRow, tcRow] = await Promise.all([
      conn.first<{ data_version: number }>('PRAGMA data_version'),
      conn.first<{ tc: number }>('SELECT total_changes() AS tc'),
    ]);
    if (
      typeof dvRow?.data_version !== 'number' ||
      typeof tcRow?.tc !== 'number'
    ) {
      return null;
    }
    return {
      dv: dvRow.data_version,
      tc: tcRow.tc,
      key: `${dvRow.data_version}:${tcRow.tc}`,
    };
  }
  private async runTrackedTx<T>(
    work: (tx: SqlConnection) => Promise<T>,
  ): Promise<T> {
    const getWriteEpoch = this.repo.db.getWriteEpoch;
    if (getWriteEpoch) {
      const epochTracked: { start: number | null } = { start: null };
      const result = await this.repo.db.transaction(async (tx) => {
        // Read writeEpoch inside writes.run + BEGIN IMMEDIATE so all prior
        // queued writes have already committed and incremented commitCount.
        epochTracked.start = getWriteEpoch();
        return work(tx);
      });
      const epochAfter = getWriteEpoch();
      if (
        epochTracked.start !== null &&
        this.cache.dbFingerprint === `epoch:${epochTracked.start}` &&
        epochAfter === epochTracked.start + 1
      ) {
        this.cache.dbFingerprint = `epoch:${epochAfter}`;
      } else {
        this.invalidateAllCache();
      }
      return result;
    }

    const tracked: {
      readerFpAtStart: { dv: number; tc: number; key: string } | null;
      writerTcEnd: number | null;
    } = {
      readerFpAtStart: null,
      writerTcEnd: null,
    };
    const result = await this.repo.db.transaction(async (tx) => {
      // Read the reader connection fingerprint AFTER acquiring BEGIN IMMEDIATE so
      // any previously queued writer transaction has already committed.
      tracked.readerFpAtStart = await this.readDbFingerprint(this.repo.db);
      const out = await work(tx);
      const tcRow = await tx.first<{ tc: number }>(
        'SELECT total_changes() AS tc',
      );
      tracked.writerTcEnd = typeof tcRow?.tc === 'number' ? tcRow.tc : null;
      return out;
    });
    const readerFpAfter = await this.readDbFingerprint(this.repo.db);
    const { readerFpAtStart, writerTcEnd } = tracked;
    const singleConnMatch =
      readerFpAtStart !== null &&
      readerFpAfter !== null &&
      readerFpAfter.dv === readerFpAtStart.dv &&
      writerTcEnd !== null &&
      readerFpAfter.tc === writerTcEnd;
    const dualConnMatch =
      readerFpAtStart !== null &&
      readerFpAfter !== null &&
      readerFpAfter.tc === readerFpAtStart.tc &&
      readerFpAfter.dv >= readerFpAtStart.dv &&
      readerFpAfter.dv <= readerFpAtStart.dv + 1;
    if (
      readerFpAtStart !== null &&
      readerFpAfter !== null &&
      this.cache.dbFingerprint === readerFpAtStart.key &&
      (singleConnMatch || dualConnMatch)
    ) {
      this.cache.dbFingerprint = readerFpAfter.key;
    } else {
      this.invalidateAllCache();
    }
    return result;
  }
  private async findActiveWorkout(tx: SqlConnection): Promise<Workout | null> {
    const row = await tx.first<{ payload: string }>(
      `SELECT payload FROM workouts WHERE owner_id = ? AND status = 'ACTIVE' LIMIT 1`,
      [this.repo.ownerId],
    );
    return row ? workoutSchema.parse(JSON.parse(row.payload)) : null;
  }
  activeWorkout(): Promise<Workout | null> {
    return this.findActiveWorkout(this.repo.db);
  }
  private async listWorkoutExercisesForWorkout(
    workoutId: string,
    tx: SqlConnection,
  ): Promise<WorkoutExercise[]> {
    const rows = await tx.all<{ payload: string }>(
      `SELECT payload FROM workout_exercises
       WHERE owner_id = ? AND workout_id = ? AND json_extract(payload, '$.deletedAt') IS NULL
       ORDER BY rowid`,
      [this.repo.ownerId, workoutId],
    );
    return rows.map((row) =>
      workoutExerciseSchema.parse(JSON.parse(row.payload)),
    );
  }
  private async listSetsForExercise(
    workoutExerciseId: string,
    tx: SqlConnection,
  ): Promise<WorkoutSet[]> {
    const rows = await tx.all<{ payload: string }>(
      `SELECT payload FROM workout_sets WHERE owner_id = ? AND workout_exercise_id = ? ORDER BY rowid`,
      [this.repo.ownerId, workoutExerciseId],
    );
    return rows.map((row) => workoutSetSchema.parse(JSON.parse(row.payload)));
  }
  private async listSetsForExercises(
    workoutExerciseIds: readonly string[],
    tx: SqlConnection,
  ): Promise<WorkoutSet[]> {
    const unique = [...new Set(workoutExerciseIds)];
    if (!unique.length) return [];
    const results: WorkoutSet[] = [];
    for (let i = 0; i < unique.length; i += 200) {
      const chunk = unique.slice(i, i + 200);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await tx.all<{ payload: string }>(
        `SELECT payload FROM workout_sets WHERE owner_id = ? AND workout_exercise_id IN (${placeholders}) ORDER BY rowid`,
        [this.repo.ownerId, ...chunk],
      );
      for (const row of rows) {
        results.push(workoutSetSchema.parse(JSON.parse(row.payload)));
      }
    }
    return results;
  }
  private async listMediaForWorkout(
    workoutId: string,
    tx: SqlConnection,
  ): Promise<WorkoutMedia[]> {
    const rows = await tx.all<{ payload: string }>(
      `SELECT payload FROM workout_media WHERE owner_id = ? AND workout_id = ? ORDER BY rowid`,
      [this.repo.ownerId, workoutId],
    );
    return rows.map((row) =>
      schemas.workout_media.parse(JSON.parse(row.payload)),
    );
  }
  private async listGroupsForWorkout(
    workoutId: string,
    tx: SqlConnection,
  ): Promise<SupersetGroup[]> {
    const rows = await tx.all<{ payload: string }>(
      `SELECT payload FROM superset_groups WHERE owner_id = ? AND json_extract(payload, '$.workoutId') = ? ORDER BY rowid`,
      [this.repo.ownerId, workoutId],
    );
    return rows.map((row) =>
      supersetGroupSchema.parse(JSON.parse(row.payload)),
    );
  }
  /**
   * Persist ephemeral `restEndsAt` locally on the active workout without
   * incrementing revision or enqueueing a `sync_queue` operation (P1-23).
   */
  private async saveLocalRestEndsAt(
    workout: Workout,
    restEndsAt: string | null,
    tx: SqlConnection,
  ): Promise<Workout> {
    if (workout.restEndsAt === restEndsAt) return workout;
    const next = workoutSchema.parse({
      ...workout,
      restEndsAt,
    });
    await tx.run(
      'UPDATE workouts SET payload = ? WHERE id = ? AND owner_id = ?',
      [JSON.stringify(next), next.id, this.repo.ownerId],
    );
    this.bumpEpoch('workouts');
    return next;
  }
  private async clearRestAfterUndo(
    workout: Workout,
    item: WorkoutExercise,
    tx: SqlConnection,
  ) {
    if (!workout.restEndsAt) return;
    // Undoing a circuit member invalidates its round. For individual sets,
    // keep the timer while another completed set remains in this workout.
    if (!item.supersetGroupId) {
      const remaining = await tx.first(
        `SELECT 1 FROM workout_exercises we
         JOIN workout_sets s ON s.workout_exercise_id = we.id AND s.owner_id = we.owner_id
         WHERE we.owner_id = ? AND we.workout_id = ?
           AND json_extract(we.payload, '$.deletedAt') IS NULL
           AND json_extract(s.payload, '$.deletedAt') IS NULL
           AND json_extract(s.payload, '$.completedAt') IS NOT NULL
         LIMIT 1`,
        [this.repo.ownerId, workout.id],
      );
      if (remaining) return;
    }
    await this.saveLocalRestEndsAt(workout, null, tx);
  }
  async state() {
    const getWriteEpoch = this.repo.db.getWriteEpoch;
    const fpBefore = getWriteEpoch
      ? `epoch:${getWriteEpoch()}`
      : ((await this.readDbFingerprint(this.repo.db))?.key ?? null);
    const externalWrite =
      fpBefore === null || this.cache.dbFingerprint !== fpBefore;
    if (externalWrite) {
      this.invalidateAllCache();
    }
    const need = (table: CachedStateTable) =>
      externalWrite || this.cache.dirty.has(table);

    const [workouts, exercises, workoutExercises, sets, groups] =
      await Promise.all([
        this.cache.workouts && !need('workouts')
          ? Promise.resolve(this.cache.workouts)
          : this.repo.list('workouts'),
        this.cache.exercises && !need('exercises')
          ? Promise.resolve(this.cache.exercises)
          : this.repo.list('exercises'),
        this.cache.workoutExercises && !need('workout_exercises')
          ? Promise.resolve(this.cache.workoutExercises)
          : this.repo
              .list('workout_exercises')
              .then((rows) => rows.filter((e) => !e.deletedAt)),
        this.cache.sets && !need('workout_sets')
          ? Promise.resolve(this.cache.sets)
          : this.repo
              .list('workout_sets')
              .then((rows) => rows.filter((s) => !s.deletedAt)),
        this.cache.groups && !need('superset_groups')
          ? Promise.resolve(this.cache.groups)
          : this.repo
              .list('superset_groups')
              .then((rows) => rows.filter((g) => g.workoutId && !g.deletedAt)),
      ]);

    const fpAfter = getWriteEpoch
      ? `epoch:${getWriteEpoch()}`
      : ((await this.readDbFingerprint(this.repo.db))?.key ?? null);
    if (fpAfter !== null && fpBefore !== null && fpAfter === fpBefore) {
      this.cache.dbFingerprint = fpAfter;
      this.cache.dirty.clear();
      this.cache.workouts = workouts;
      this.cache.exercises = exercises;
      this.cache.workoutExercises = workoutExercises;
      this.cache.sets = sets;
      this.cache.groups = groups;
    } else {
      this.invalidateAllCache();
    }

    let performance: ReturnType<typeof buildPerformance>;
    const cachedPerf = this.cache.performance;
    if (
      cachedPerf &&
      cachedPerf.exercises === exercises &&
      cachedPerf.workoutExercises === workoutExercises &&
      cachedPerf.sets === sets &&
      workoutsEquivalentForPerformance(cachedPerf.workouts, workouts)
    ) {
      performance = cachedPerf.value;
    } else {
      performance = buildPerformance({
        workouts,
        exercises,
        workoutExercises,
        sets,
      });
      this.cache.performance = {
        workouts,
        exercises,
        workoutExercises,
        sets,
        value: performance,
      };
    }

    return {
      ownerId: this.repo.ownerId,
      active: workouts.find((w) => w.status === 'ACTIVE') ?? null,
      history: workouts
        .filter((w) => w.status === 'FINISHED')
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
      exercises,
      workoutExercises: [...workoutExercises],
      sets: [...sets],
      groups: [...groups],
      performance,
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
    return this.runTrackedTx(async (tx) => {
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
  private async finished(id: string, tx: SqlConnection): Promise<Workout> {
    z.uuid().parse(id);
    const workout = await this.repo.get('workouts', id, tx);
    if (workout.status !== 'FINISHED') {
      throw new DomainError(
        workout.status === 'ACTIVE' ? 'WORKOUT_ACTIVE' : 'WORKOUT_CLOSED',
      );
    }
    return workout;
  }
  private async liveWorkoutExercise(
    id: string,
    tx: SqlConnection,
  ): Promise<WorkoutExercise> {
    const item = await this.repo.get('workout_exercises', id, tx);
    if (item.deletedAt) throw new DomainError('NOT_FOUND');
    return item;
  }
  private async refreshFinishedAggregates(
    tx: SqlConnection,
    diaryDates: Iterable<string>,
    now: string,
  ) {
    await refreshFinishedAggregatesTx(tx, this.repo, diaryDates, now);
  }
  start(title: string) {
    return this.runTrackedTx(async (tx) => {
      const active = await this.findActiveWorkout(tx);
      if (active) return active;
      const base = this.repo.base();
      const saved = await this.repo.save(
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
      this.bumpEpoch('workouts');
      return saved;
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
    return this.runTrackedTx(async (tx) => {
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
      const saved = await this.repo.save(
        'exercises',
        { ...this.repo.base(), ...definition, id },
        tx,
      );
      this.bumpEpoch('exercises');
      return saved;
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
      (work) => this.runTrackedTx(work),
    );
  }
  addExercise(workoutId: string, exerciseId: string) {
    return this.runTrackedTx((tx) =>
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
    const countRow = await tx.first<{ count: number }>(
      `SELECT COUNT(*) AS count FROM workout_exercises
       WHERE owner_id = ? AND workout_id = ? AND json_extract(payload, '$.deletedAt') IS NULL`,
      [this.repo.ownerId, workoutId],
    );
    const position = Number(countRow?.count ?? 0);
    const item = await this.repo.save(
      'workout_exercises',
      {
        ...this.repo.base(),
        workoutId,
        exerciseId,
        position,
        notes: '',
        supersetGroupId: null,
        restSeconds: null,
        deletedAt: null,
      },
      tx,
    );
    this.bumpEpoch('workout_exercises');
    await this.newSet(item.id, tx);
    return item;
  }
  private async newSet(workoutExerciseId: string, tx: SqlConnection) {
    const item = await this.liveWorkoutExercise(workoutExerciseId, tx);
    if (item.supersetGroupId) {
      const workout = await this.active(item.workoutId, tx);
      if (workout.restEndsAt) await this.saveLocalRestEndsAt(workout, null, tx);
    }
    const sets = (await this.listSetsForExercise(workoutExerciseId, tx))
      .filter((s) => !s.deletedAt)
      .sort((a, b) => a.position - b.position);
    const previous = sets.at(-1);
    const lastCompletedInItem = [...sets]
      .reverse()
      .find((s) => s.completedAt && s.weightKg > 0);
    let defaultWeightKg =
      previous && previous.weightKg > 0
        ? previous.weightKg
        : (lastCompletedInItem?.weightKg ?? 0);
    if (defaultWeightKg === 0 && sets.length === 0) {
      defaultWeightKg = await this.lastCompletedWeightKg(
        item.exerciseId,
        item.workoutId,
        tx,
      );
    }
    const saved = await this.repo.save(
      'workout_sets',
      {
        ...this.repo.base(),
        workoutExerciseId,
        position: (previous?.position ?? -1) + 1,
        type: 'NORMAL',
        weightKg: defaultWeightKg,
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
    this.bumpEpoch('workout_sets');
    return saved;
  }
  private async lastCompletedWeightKg(
    exerciseId: string,
    excludeWorkoutId: string,
    tx: SqlConnection,
  ): Promise<number> {
    const rows = await tx.all<{ we_payload: string; w_payload: string }>(
      `SELECT we.payload AS we_payload, w.payload AS w_payload
       FROM workout_exercises we
       INNER JOIN workouts w ON w.id = we.workout_id AND w.owner_id = we.owner_id
       WHERE we.owner_id = ?
         AND we.exercise_id = ?
         AND json_extract(we.payload, '$.deletedAt') IS NULL
         AND w.status = 'FINISHED'
         AND w.id != ?`,
      [this.repo.ownerId, exerciseId, excludeWorkoutId],
    );
    if (!rows.length) return 0;
    const candidates = rows
      .map((row) => ({
        we: workoutExerciseSchema.parse(JSON.parse(row.we_payload)),
        workout: workoutSchema.parse(JSON.parse(row.w_payload)),
      }))
      .sort(
        (a, b) =>
          (b.workout.finishedAt ?? b.workout.startedAt).localeCompare(
            a.workout.finishedAt ?? a.workout.startedAt,
          ) ||
          b.workout.id.localeCompare(a.workout.id) ||
          b.we.position - a.we.position,
      );
    for (const { we } of candidates) {
      const completed = (await this.listSetsForExercise(we.id, tx))
        .filter((s) => !s.deletedAt && Boolean(s.completedAt) && s.weightKg > 0)
        .sort((a, b) => a.position - b.position);
      if (!completed.length) continue;
      const working = [...completed].reverse().find((s) => s.type !== 'WARMUP');
      if (working) return working.weightKg;
      const anyCompleted = completed.at(-1);
      if (anyCompleted) return anyCompleted.weightKg;
    }
    return 0;
  }
  addSet(workoutExerciseId: string) {
    return this.runTrackedTx(async (tx) => {
      const item = await this.liveWorkoutExercise(workoutExerciseId, tx);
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
    return this.runTrackedTx(async (tx) => {
      const set = await this.repo.get('workout_sets', id, tx);
      const item = await this.liveWorkoutExercise(set.workoutExerciseId, tx);
      await this.active(item.workoutId, tx);
      if (set.deletedAt) throw new DomainError('NOT_FOUND');
      const next = { ...set, ...patch };
      if (next.completedAt)
        await this.validateCompleted(next, item.exerciseId, tx);
      // Keep revision strictly increasing for updateSet so useSetEdits.applySavedSet
      // (which guards against stale responses via `old.revision >= saved.revision`)
      // always applies sequential field patches (weight -> reps -> rpe) in the UI.
      const saved = await this.repo.save('workout_sets', next, tx, {
        coalescePending: false,
      });
      this.bumpEpoch('workout_sets');
      return saved;
    });
  }
  editExercise(id: string, notes: string) {
    z.string().max(5000).parse(notes);
    return this.patchWorkoutExercise(id, { notes });
  }
  setExerciseRest(workoutExerciseId: string, seconds: number) {
    z.uuid().parse(workoutExerciseId);
    const restSeconds = z.number().int().min(0).max(3600).parse(seconds);
    return this.patchWorkoutExercise(workoutExerciseId, { restSeconds });
  }
  private patchWorkoutExercise(
    id: string,
    patch: { notes: string } | { restSeconds: number },
  ) {
    return this.runTrackedTx(async (tx) => {
      const item = await this.liveWorkoutExercise(id, tx);
      await this.active(item.workoutId, tx);
      if ('restSeconds' in patch && item.restSeconds === patch.restSeconds)
        return item;
      const saved = await this.repo.save(
        'workout_exercises',
        { ...item, ...patch },
        tx,
      );
      this.bumpEpoch('workout_exercises');
      return saved;
    });
  }
  replaceExercise(workoutExerciseId: string, newExerciseId: string) {
    z.uuid().parse(workoutExerciseId);
    z.uuid().parse(newExerciseId);
    return this.runTrackedTx(async (tx) => {
      const item = await this.liveWorkoutExercise(workoutExerciseId, tx);
      await this.active(item.workoutId, tx);
      await this.repo.get('exercises', newExerciseId, tx);
      if (item.exerciseId === newExerciseId) return item;
      const saved = await this.repo.save(
        'workout_exercises',
        { ...item, exerciseId: newExerciseId },
        tx,
      );
      this.bumpEpoch('workout_exercises');
      const sets = (
        await this.listSetsForExercise(workoutExerciseId, tx)
      ).filter((s) => !s.deletedAt);
      for (const set of sets) {
        if (!set.completedAt) continue;
        try {
          await this.validateCompleted(set, newExerciseId, tx);
        } catch {
          await this.repo.save(
            'workout_sets',
            { ...set, completedAt: null },
            tx,
          );
          this.bumpEpoch('workout_sets');
        }
      }
      return saved;
    });
  }
  removeExercise(workoutExerciseId: string) {
    z.uuid().parse(workoutExerciseId);
    return this.runTrackedTx(async (tx) => {
      const item = await this.liveWorkoutExercise(workoutExerciseId, tx);
      const workout = await this.active(item.workoutId, tx);
      if (item.supersetGroupId) {
        const groupMembers = (
          await this.listWorkoutExercisesForWorkout(item.workoutId, tx)
        ).filter((e) => e.supersetGroupId === item.supersetGroupId);
        if (groupMembers.length <= 2) {
          await new SupersetService(this.repo).dissolveInTransaction(
            item.supersetGroupId,
            tx,
          );
          this.bumpEpoch('superset_groups', 'workouts');
        } else if (workout.restEndsAt) {
          await this.saveLocalRestEndsAt(workout, null, tx);
        }
      }
      const current = await this.liveWorkoutExercise(workoutExerciseId, tx);
      const deletedAt = this.repo.runtime.now();
      const sets = await this.listSetsForExercise(workoutExerciseId, tx);
      for (const set of sets) {
        if (!set.deletedAt) {
          await this.repo.save('workout_sets', { ...set, deletedAt }, tx);
        }
      }
      await this.repo.save(
        'workout_exercises',
        { ...current, supersetGroupId: null, deletedAt },
        tx,
      );
      const remaining = (
        await this.listWorkoutExercisesForWorkout(item.workoutId, tx)
      ).sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      for (const [position, sibling] of remaining.entries()) {
        if (sibling.position !== position) {
          await this.repo.save(
            'workout_exercises',
            { ...sibling, position },
            tx,
          );
        }
      }
      this.bumpEpoch('workout_exercises', 'workout_sets');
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
    return exercise;
  }
  completeSet(id: string, complete: boolean) {
    return this.runTrackedTx(async (tx) => {
      const set = await this.repo.get('workout_sets', id, tx);
      const item = await this.liveWorkoutExercise(set.workoutExerciseId, tx);
      const workout = await this.active(item.workoutId, tx);
      if (set.deletedAt) throw new DomainError('NOT_FOUND');
      const exercise = complete
        ? await this.validateCompleted(set, item.exerciseId, tx)
        : null;
      if (!!set.completedAt === complete) return set;
      const now = this.repo.runtime.now();
      const next = await this.repo.save(
        'workout_sets',
        { ...set, completedAt: complete ? now : null },
        tx,
      );
      this.bumpEpoch('workout_sets');
      if (exercise) {
        let restSeconds: number;
        if (item.supersetGroupId) {
          const group = await this.repo.get(
            'superset_groups',
            item.supersetGroupId,
            tx,
          );
          const members = (
            await this.listWorkoutExercisesForWorkout(workout.id, tx)
          ).filter((e) => e.supersetGroupId === group.id);
          const sets = await this.listSetsForExercises(
            members.map((m) => m.id),
            tx,
          );
          restSeconds = completedRound(next, members, sets)
            ? group.restSeconds
            : 0;
        } else {
          restSeconds =
            item.restSeconds ??
            (await readExerciseRestDefault(this.repo, tx)) ??
            exercise.defaultRestSeconds;
        }
        await this.saveLocalRestEndsAt(
          workout,
          restSeconds > 0
            ? new Date(Date.parse(now) + restSeconds * 1000).toISOString()
            : null,
          tx,
        );
      } else {
        await this.clearRestAfterUndo(workout, item, tx);
      }
      return next;
    });
  }
  duplicateSet(id: string) {
    return this.runTrackedTx(async (tx) => {
      const set = await this.repo.get('workout_sets', id, tx);
      const item = await this.liveWorkoutExercise(set.workoutExerciseId, tx);
      await this.active(item.workoutId, tx);
      if (set.deletedAt) throw new DomainError('NOT_FOUND');
      const created = await this.newSet(item.id, tx);
      const saved = await this.repo.save(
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
      this.bumpEpoch('workout_sets');
      return saved;
    });
  }
  deleteSet(id: string) {
    return this.runTrackedTx(async (tx) => {
      const set = await this.repo.get('workout_sets', id, tx);
      const item = await this.liveWorkoutExercise(set.workoutExerciseId, tx);
      const workout = await this.active(item.workoutId, tx);
      if (set.deletedAt) return;
      await this.repo.save(
        'workout_sets',
        { ...set, deletedAt: this.repo.runtime.now() },
        tx,
      );
      this.bumpEpoch('workout_sets');
      if (item.supersetGroupId || set.completedAt)
        await this.clearRestAfterUndo(workout, item, tx);
    });
  }
  reorderSets(workoutExerciseId: string, ids: string[]) {
    return this.runTrackedTx(async (tx) => {
      const item = await this.liveWorkoutExercise(workoutExerciseId, tx);
      const workout = await this.active(item.workoutId, tx);
      const sets = (await this.listSetsForExercise(item.id, tx)).filter(
        (s) => !s.deletedAt,
      );
      assertPermutation(ids, sets);
      for (const set of sets)
        if (set.position !== ids.indexOf(set.id)) {
          await this.repo.save(
            'workout_sets',
            { ...set, position: ids.indexOf(set.id) },
            tx,
          );
          this.bumpEpoch('workout_sets');
        }
      if (item.supersetGroupId && workout.restEndsAt)
        await this.saveLocalRestEndsAt(workout, null, tx);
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
    return this.runTrackedTx(async (tx) => {
      const saved = await this.repo.save(
        'workouts',
        { ...(await this.active(id, tx)), ...patch },
        tx,
      );
      this.bumpEpoch('workouts');
      return saved;
    });
  }
  adjustRest(id: string, seconds: number | null) {
    if (seconds !== null) z.number().int().min(-3600).max(3600).parse(seconds);
    return this.runTrackedTx(async (tx) => {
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
      return this.saveLocalRestEndsAt(workout, deadline, tx);
    });
  }
  finish(id: string, discard = false) {
    return this.runTrackedTx(async (tx) => {
      const workout = await this.active(id, tx);
      const now = this.repo.runtime.now();
      if (discard) {
        for (const media of await this.listMediaForWorkout(id, tx)) {
          if (!media.deletedAt)
            await this.repo.save(
              'workout_media',
              { ...media, deletedAt: now },
              tx,
            );
        }
      }
      const saved = await this.repo.save(
        'workouts',
        {
          ...workout,
          status: discard ? 'DISCARDED' : 'FINISHED',
          finishedAt: now,
          restEndsAt: null,
        },
        tx,
      );
      this.bumpEpoch('workouts');
      await this.refreshFinishedAggregates(
        tx,
        [localDay(workout.startedAt)],
        now,
      );
      return saved;
    });
  }
  private async applyFinishedWorkoutMetadataTx(
    workoutId: string,
    patch: z.infer<typeof finishedWorkoutPatchSchema>,
    tx: SqlConnection,
  ): Promise<{ saved: Workout; diaryDates: string[] }> {
    const workout = await this.finished(workoutId, tx);
    const nextStartedAt = patch.startedAt ?? workout.startedAt;
    const nextFinishedAt =
      patch.finishedAt ?? workout.finishedAt ?? nextStartedAt;
    if (Date.parse(nextFinishedAt) < Date.parse(nextStartedAt)) {
      throw new DomainError('INVALID_DATE_RANGE');
    }
    const updated = { ...workout, ...patch };
    if (updated.caloriesKcal != null) {
      delete updated.estimatedCaloriesKcal;
    } else if (
      workout.estimatedCaloriesKcal != null &&
      (nextStartedAt !== workout.startedAt ||
        nextFinishedAt !== workout.finishedAt)
    ) {
      const seconds = Math.floor(
        (Date.parse(nextFinishedAt) - Date.parse(nextStartedAt)) / 1000,
      );
      const estimate = await estimateWorkoutCalories(
        this.repo,
        tx,
        nextFinishedAt,
        seconds,
      );
      if (estimate) updated.estimatedCaloriesKcal = estimate.kcal;
      else delete updated.estimatedCaloriesKcal;
    }
    const saved = await this.repo.save(
      'workouts',
      {
        ...updated,
        startedAt: nextStartedAt,
        finishedAt: nextFinishedAt,
      },
      tx,
    );
    this.bumpEpoch('workouts');
    if (patch.startedAt !== undefined || patch.finishedAt !== undefined) {
      const startMs = Date.parse(nextStartedAt);
      const endMs = Date.parse(nextFinishedAt);
      const itemIds = (
        await this.listWorkoutExercisesForWorkout(workout.id, tx)
      ).map((e) => e.id);
      if (itemIds.length > 0) {
        const sets = (await this.listSetsForExercises(itemIds, tx)).filter(
          (s) => !s.deletedAt && s.completedAt,
        );
        for (const set of sets) {
          const completedMs = Date.parse(set.completedAt!);
          if (completedMs > endMs) {
            await this.repo.save(
              'workout_sets',
              { ...set, completedAt: nextFinishedAt },
              tx,
            );
            this.bumpEpoch('workout_sets');
          } else if (completedMs < startMs) {
            await this.repo.save(
              'workout_sets',
              { ...set, completedAt: nextStartedAt },
              tx,
            );
            this.bumpEpoch('workout_sets');
          }
        }
      }
    }
    return {
      saved,
      diaryDates: [localDay(workout.startedAt), localDay(saved.startedAt)],
    };
  }
  private async applyUpdateFinishedSetTx(
    setId: string,
    patch: z.infer<typeof setPatchSchema>,
    tx: SqlConnection,
    expectedWorkoutId?: string,
  ): Promise<{ saved: WorkoutSet; workout: Workout }> {
    const set = await this.repo.get('workout_sets', setId, tx);
    const item = await this.liveWorkoutExercise(set.workoutExerciseId, tx);
    if (expectedWorkoutId && item.workoutId !== expectedWorkoutId) {
      throw new DomainError('NOT_FOUND');
    }
    const workout = await this.finished(item.workoutId, tx);
    if (set.deletedAt) throw new DomainError('NOT_FOUND');
    const next: WorkoutSet = {
      ...set,
      ...patch,
      completedAt: set.completedAt ?? workout.finishedAt ?? workout.startedAt,
    };
    await this.validateCompleted(next, item.exerciseId, tx);
    const saved = await this.repo.save('workout_sets', next, tx);
    this.bumpEpoch('workout_sets');
    return { saved, workout };
  }
  private async applyAddSetToFinishedExerciseTx(
    workoutExerciseId: string,
    patch: z.infer<typeof setPatchSchema>,
    tx: SqlConnection,
    expectedWorkoutId?: string,
  ): Promise<{ saved: WorkoutSet; workout: Workout }> {
    const item = await this.liveWorkoutExercise(workoutExerciseId, tx);
    if (expectedWorkoutId && item.workoutId !== expectedWorkoutId) {
      throw new DomainError('NOT_FOUND');
    }
    const workout = await this.finished(item.workoutId, tx);
    const exercise = await this.repo.get('exercises', item.exerciseId, tx);
    const existing = (await this.listSetsForExercise(workoutExerciseId, tx))
      .filter((s) => !s.deletedAt)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    const previous = existing.at(-1);
    const needsReps = [
      'WEIGHT_REPS',
      'BODYWEIGHT_REPS',
      'ASSISTED_BODYWEIGHT',
    ].includes(exercise.trackingType);
    const needsDuration = [
      'WEIGHT_DURATION',
      'DURATION',
      'DISTANCE_DURATION',
    ].includes(exercise.trackingType);
    const needsDistance = ['DISTANCE', 'DISTANCE_DURATION'].includes(
      exercise.trackingType,
    );
    const candidate: WorkoutSet = {
      ...this.repo.base(),
      workoutExerciseId,
      position: (previous?.position ?? -1) + 1,
      type: patch.type ?? previous?.type ?? 'NORMAL',
      weightKg: patch.weightKg ?? previous?.weightKg ?? 0,
      reps:
        patch.reps ??
        (needsReps ? Math.max(1, previous?.reps ?? 1) : (previous?.reps ?? 0)),
      rpe: patch.rpe !== undefined ? patch.rpe : null,
      rir: patch.rir !== undefined ? patch.rir : null,
      durationSeconds:
        patch.durationSeconds !== undefined
          ? patch.durationSeconds
          : needsDuration
            ? previous?.durationSeconds && previous.durationSeconds > 0
              ? previous.durationSeconds
              : 30
            : (previous?.durationSeconds ?? null),
      distanceMeters:
        patch.distanceMeters !== undefined
          ? patch.distanceMeters
          : needsDistance
            ? previous?.distanceMeters && previous.distanceMeters > 0
              ? previous.distanceMeters
              : 100
            : (previous?.distanceMeters ?? null),
      completedAt: workout.finishedAt ?? workout.startedAt,
      deletedAt: null,
    };
    await this.validateCompleted(candidate, item.exerciseId, tx);
    const saved = await this.repo.save('workout_sets', candidate, tx);
    this.bumpEpoch('workout_sets');
    return { saved, workout };
  }
  private async applyDeleteFinishedSetTx(
    setId: string,
    tx: SqlConnection,
    expectedWorkoutId?: string,
  ): Promise<Workout | null> {
    const set = await this.repo.get('workout_sets', setId, tx);
    const item = await this.liveWorkoutExercise(set.workoutExerciseId, tx);
    if (expectedWorkoutId && item.workoutId !== expectedWorkoutId) {
      throw new DomainError('NOT_FOUND');
    }
    const workout = await this.finished(item.workoutId, tx);
    if (set.deletedAt) return null;
    await this.repo.save(
      'workout_sets',
      { ...set, deletedAt: this.repo.runtime.now() },
      tx,
    );
    this.bumpEpoch('workout_sets');
    return workout;
  }
  saveFinishedWorkoutEdits(workoutId: string, input: unknown) {
    z.uuid().parse(workoutId);
    const edits = saveFinishedWorkoutEditsSchema.parse(input);
    return this.runTrackedTx(async (tx) => {
      let workout = await this.finished(workoutId, tx);
      const diaryDates = new Set<string>([localDay(workout.startedAt)]);
      let changed = false;

      if (edits.metadata && Object.keys(edits.metadata).length > 0) {
        const res = await this.applyFinishedWorkoutMetadataTx(
          workoutId,
          edits.metadata,
          tx,
        );
        workout = res.saved;
        for (const day of res.diaryDates) diaryDates.add(day);
        changed = true;
      }

      for (const setId of edits.deleteSetIds ?? []) {
        const deletedWorkout = await this.applyDeleteFinishedSetTx(
          setId,
          tx,
          workoutId,
        );
        if (deletedWorkout) changed = true;
      }

      for (const item of edits.updateSets ?? []) {
        await this.applyUpdateFinishedSetTx(
          item.setId,
          item.patch,
          tx,
          workoutId,
        );
        changed = true;
      }

      for (const item of edits.addSets ?? []) {
        await this.applyAddSetToFinishedExerciseTx(
          item.workoutExerciseId,
          item.patch ?? {},
          tx,
          workoutId,
        );
        changed = true;
      }

      if (changed) {
        await this.refreshFinishedAggregates(
          tx,
          diaryDates,
          this.repo.runtime.now(),
        );
      }
      return workout;
    });
  }
  editFinishedWorkout(workoutId: string, input: unknown) {
    const patch = finishedWorkoutPatchSchema.parse(input);
    return this.runTrackedTx(async (tx) => {
      const { saved, diaryDates } = await this.applyFinishedWorkoutMetadataTx(
        workoutId,
        patch,
        tx,
      );
      await this.refreshFinishedAggregates(
        tx,
        diaryDates,
        this.repo.runtime.now(),
      );
      return saved;
    });
  }
  updateFinishedSet(setId: string, input: unknown) {
    z.uuid().parse(setId);
    const patch = setPatchSchema.parse(input);
    return this.runTrackedTx(async (tx) => {
      const { saved, workout } = await this.applyUpdateFinishedSetTx(
        setId,
        patch,
        tx,
      );
      await this.refreshFinishedAggregates(
        tx,
        [localDay(workout.startedAt)],
        this.repo.runtime.now(),
      );
      return saved;
    });
  }
  addSetToFinishedExercise(workoutExerciseId: string, input?: unknown) {
    z.uuid().parse(workoutExerciseId);
    const patch = input === undefined ? {} : setPatchSchema.parse(input);
    return this.runTrackedTx(async (tx) => {
      const { saved, workout } = await this.applyAddSetToFinishedExerciseTx(
        workoutExerciseId,
        patch,
        tx,
      );
      await this.refreshFinishedAggregates(
        tx,
        [localDay(workout.startedAt)],
        this.repo.runtime.now(),
      );
      return saved;
    });
  }
  deleteFinishedSet(setId: string) {
    z.uuid().parse(setId);
    return this.runTrackedTx(async (tx) => {
      const workout = await this.applyDeleteFinishedSetTx(setId, tx);
      if (!workout) return;
      await this.refreshFinishedAggregates(
        tx,
        [localDay(workout.startedAt)],
        this.repo.runtime.now(),
      );
    });
  }
  deleteFinishedWorkout(workoutId: string) {
    return this.runTrackedTx(async (tx) => {
      const workout = await this.finished(workoutId, tx);
      const deletedAt = this.repo.runtime.now();
      const itemIds = (
        await this.listWorkoutExercisesForWorkout(workout.id, tx)
      ).map((e) => e.id);
      if (itemIds.length > 0) {
        const sets = (await this.listSetsForExercises(itemIds, tx)).filter(
          (s) => !s.deletedAt,
        );
        for (const set of sets) {
          await this.repo.save('workout_sets', { ...set, deletedAt }, tx);
        }
        this.bumpEpoch('workout_sets');
      }
      const groups = (await this.listGroupsForWorkout(workout.id, tx)).filter(
        (g) => !g.deletedAt,
      );
      for (const group of groups) {
        await this.repo.save('superset_groups', { ...group, deletedAt }, tx);
      }
      if (groups.length > 0) this.bumpEpoch('superset_groups');
      const mediaRows = (await this.listMediaForWorkout(workout.id, tx)).filter(
        (m) => !m.deletedAt,
      );
      for (const media of mediaRows) {
        await this.repo.save('workout_media', { ...media, deletedAt }, tx);
      }
      const saved = await this.repo.save(
        'workouts',
        {
          ...workout,
          status: 'DISCARDED',
          restEndsAt: null,
        },
        tx,
      );
      this.bumpEpoch('workouts');
      await this.refreshFinishedAggregates(
        tx,
        [localDay(workout.startedAt)],
        deletedAt,
      );
      return saved;
    });
  }
  async summary(id: string) {
    const items = await this.listWorkoutExercisesForWorkout(id, this.repo.db);
    if (!items.length) return summarizeSets([]);
    const sets = (
      await this.listSetsForExercises(
        items.map((e) => e.id),
        this.repo.db,
      )
    ).filter((s) => !s.deletedAt);
    return summarizeSets(sets);
  }
  async loadPlateCalculator() {
    const storedSchema = z
      .object({
        version: z.literal(1),
        configuration: plateConfigurationSchema,
      })
      .strict();
    const result: Record<'kg' | 'lb', PlateConfiguration | null> = {
      kg: null,
      lb: null,
    };
    for (const unit of ['kg', 'lb'] as const) {
      const row = await this.repo.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key=?',
        [`plate-calculator:${this.repo.ownerId}:${unit}`],
      );
      if (row) {
        const parsed = storedSchema.safeParse(JSON.parse(row.value));
        if (parsed.success && parsed.data.configuration.unit === unit) {
          result[unit] = parsed.data.configuration;
        }
      }
    }
    return result;
  }
  savePlateCalculator(input: unknown) {
    const configuration = plateConfigurationSchema.parse(input);
    return this.runTrackedTx(async (tx) => {
      await tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [
          `plate-calculator:${this.repo.ownerId}:${configuration.unit}`,
          JSON.stringify({ version: 1, configuration }),
        ],
      );
      return configuration;
    });
  }
}
