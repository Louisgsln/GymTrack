import { z } from 'zod';
import type { EntityRepository } from '../repositories/entities';
import {
  exerciseSchema,
  workoutExerciseSchema,
  workoutSchema,
  workoutSetSchema,
  type Exercise,
  type Workout,
  type WorkoutExercise,
  type WorkoutSet,
} from '../types/entities';
import { DomainError } from '../utils/errors';
import { APP_NAME } from '../constants/brand';
import { fr, en } from '../i18n/messages';
import { formatWorkoutTime, fromKg } from '../features/training/calculations';
import { exerciseDisplayName } from '../features/training/exerciseSearch';
import { buildPerformance } from '../features/training/performance';
import { groupLabels } from '../features/training/supersets';
import { formatSetValues, setTypeLabels } from '../features/history/formatSet';

export const workoutShareOptions = z
  .object({
    locale: z.enum(['fr', 'en']),
    weightUnit: z.enum(['kg', 'lb']),
    includeNotes: z.boolean().default(false),
    includeLoads: z.boolean().default(false),
  })
  .strict();
export const MAX_WORKOUT_SHARE_LENGTH = 50_000;
export class WorkoutSharingService {
  constructor(private readonly repo: EntityRepository) {}
  /** A read-only, owner-scoped snapshot. Only the explicitly formatted text leaves this service. */
  async export(id: string, input: unknown) {
    z.uuid().parse(id);
    const options = workoutShareOptions.parse(input);
    const workout = await this.repo.get('workouts', id, this.repo.db);
    if (workout.status !== 'FINISHED') throw new DomainError('NOT_FOUND');
    const t = options.locale === 'fr' ? fr : en;
    const number = (value: number) =>
      new Intl.NumberFormat(options.locale, {
        maximumFractionDigits: 2,
      }).format(value);
    const itemRows = await this.repo.db.all<{ payload: string }>(
      `SELECT payload FROM workout_exercises
       WHERE owner_id = ? AND workout_id = ? AND json_extract(payload, '$.deletedAt') IS NULL
       ORDER BY json_extract(payload, '$.position'), id`,
      [this.repo.ownerId, id],
    );
    const items = itemRows
      .map((row) => workoutExerciseSchema.parse(JSON.parse(row.payload)))
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    const labels = groupLabels(items);
    const exerciseIds = [...new Set(items.map((e) => e.exerciseId))];
    const definitions = new Map<string, Exercise>();
    for (let i = 0; i < exerciseIds.length; i += 200) {
      const chunk = exerciseIds.slice(i, i + 200);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await this.repo.db.all<{ payload: string }>(
        `SELECT payload FROM exercises WHERE owner_id = ? AND id IN (${placeholders})`,
        [this.repo.ownerId, ...chunk],
      );
      for (const row of rows) {
        const exercise = exerciseSchema.parse(JSON.parse(row.payload));
        definitions.set(exercise.id, exercise);
      }
    }
    const relevantWorkoutsById = new Map<string, Workout>([[id, workout]]);
    const relevantItems: WorkoutExercise[] = [];
    for (let i = 0; i < exerciseIds.length; i += 200) {
      const chunk = exerciseIds.slice(i, i + 200);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await this.repo.db.all<{
        we_payload: string;
        w_payload: string;
      }>(
        `SELECT we.payload AS we_payload, w.payload AS w_payload
         FROM workout_exercises we
         INNER JOIN workouts w
           ON w.id = we.workout_id AND w.owner_id = we.owner_id
         WHERE we.owner_id = ?
           AND we.exercise_id IN (${placeholders})
           AND json_extract(we.payload, '$.deletedAt') IS NULL
           AND w.status = 'FINISHED'
           AND w.started_at <= ?
         ORDER BY we.rowid`,
        [this.repo.ownerId, ...chunk, workout.startedAt],
      );
      for (const row of rows) {
        const w = workoutSchema.parse(JSON.parse(row.w_payload));
        if (!relevantWorkoutsById.has(w.id)) relevantWorkoutsById.set(w.id, w);
        relevantItems.push(
          workoutExerciseSchema.parse(JSON.parse(row.we_payload)),
        );
      }
    }
    const relevantItemIds = [
      ...new Set([
        ...items.map((e) => e.id),
        ...relevantItems.map((e) => e.id),
      ]),
    ];
    const relevantSets: WorkoutSet[] = [];
    for (let i = 0; i < relevantItemIds.length; i += 200) {
      const chunk = relevantItemIds.slice(i, i + 200);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await this.repo.db.all<{ payload: string }>(
        `SELECT payload FROM workout_sets
         WHERE owner_id = ?
           AND workout_exercise_id IN (${placeholders})
           AND json_extract(payload, '$.deletedAt') IS NULL
           AND json_extract(payload, '$.completedAt') IS NOT NULL
         ORDER BY rowid`,
        [this.repo.ownerId, ...chunk],
      );
      for (const row of rows) {
        relevantSets.push(workoutSetSchema.parse(JSON.parse(row.payload)));
      }
    }
    const ids = new Set(items.map((e) => e.id));
    const sets = relevantSets.filter((s) => ids.has(s.workoutExerciseId));
    const elapsed = Math.max(
      0,
      Math.floor(
        (Date.parse(workout.finishedAt ?? workout.startedAt) -
          Date.parse(workout.startedAt)) /
          1000,
      ),
    );
    const lines = [
      `${APP_NAME} · ${t.sharedWorkout}`,
      workout.title,
      new Date(workout.startedAt).toLocaleDateString(options.locale, {
        dateStyle: 'long',
      }),
      `${t.elapsed} · ${formatWorkoutTime(elapsed)}`,
      `${t.completedSets} · ${sets.length}`,
    ];
    if (options.includeLoads) {
      const weightedItems = new Set(
        items
          .filter(
            (e) =>
              definitions.get(e.exerciseId)?.trackingType === 'WEIGHT_REPS',
          )
          .map((e) => e.id),
      );
      const volume = sets
        .filter(
          (s) => weightedItems.has(s.workoutExerciseId) && s.type !== 'WARMUP',
        )
        .reduce((sum, s) => sum + s.weightKg * s.reps, 0);
      lines.push(
        `${t.sharedVolume} · ${number(fromKg(volume, options.weightUnit))} ${options.weightUnit} × ${t.reps}`,
      );
    }
    if (options.includeNotes && workout.notes)
      lines.push('', `${t.notes} :`, workout.notes);
    if (!sets.length) lines.push('', t.noSets);
    for (const item of items) {
      const exercise = definitions.get(item.exerciseId);
      if (!exercise) throw new DomainError('NOT_FOUND');
      const completed = sets
        .filter((s) => s.workoutExerciseId === item.id)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      lines.push(
        '',
        `${labels[item.id] ? `${labels[item.id]} · ` : ''}${exerciseDisplayName(exercise, options.locale)}`,
      );
      if (options.includeNotes && item.notes)
        lines.push(`${t.exerciseNotes} :`, item.notes);
      if (!completed.length) lines.push(t.noSets);
      for (const [index, set] of completed.entries())
        lines.push(
          `${t.set} ${index + 1} · ${t[setTypeLabels[set.type]]} · ${formatSetValues(set, exercise.trackingType, options.locale, options.weightUnit, options.includeLoads)}`,
        );
    }
    const performance =
      sets.length > 0
        ? buildPerformance({
            workouts: [...relevantWorkoutsById.values()],
            exercises: [...definitions.values()],
            workoutExercises: relevantItems,
            sets: relevantSets,
          })
        : null;
    const records = (performance?.recordsByWorkoutId[id] ?? []).filter(
      (record) => options.includeLoads || record.type === 'MAX_REPS',
    );
    const recordsByExercise = new Map<string, string[]>();
    for (const record of records) {
      const isReps = record.type === 'MAX_REPS';
      const value = isReps
        ? record.value
        : fromKg(record.value, options.weightUnit);
      const suffix = isReps
        ? t.reps
        : ['MAX_SET_VOLUME', 'MAX_WORKOUT_VOLUME'].includes(record.type)
          ? `${options.weightUnit} × ${t.reps}`
          : options.weightUnit;
      const entries = recordsByExercise.get(record.exerciseId) ?? [];
      entries.push(`${t[record.type]} · ${number(value)} ${suffix}`);
      recordsByExercise.set(record.exerciseId, entries);
    }
    if (recordsByExercise.size) lines.push('', t.personalRecords);
    for (const [exerciseId, entries] of recordsByExercise) {
      const exercise = definitions.get(exerciseId);
      if (!exercise) throw new DomainError('NOT_FOUND');
      const name = exerciseDisplayName(exercise, options.locale);
      if (entries.length === 1) lines.push(name + ' · ' + entries[0]);
      else lines.push(name, ...entries.map((entry) => '• ' + entry));
    }
    const message = lines.join('\n');
    if (message.length > MAX_WORKOUT_SHARE_LENGTH)
      throw new DomainError('SHARE_TOO_LARGE');
    return { title: workout.title, message };
  }
}
