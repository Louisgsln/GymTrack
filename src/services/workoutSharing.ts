import { z } from 'zod';
import type { EntityRepository } from '../repositories/entities';
import { TrainingService } from './training';
import { DomainError } from '../utils/errors';
import { APP_NAME } from '../constants/brand';
import { fr, en } from '../i18n/messages';
import { formatWorkoutTime, fromKg } from '../features/training/calculations';
import { exerciseDisplayName } from '../features/training/exerciseSearch';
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
    const state = await new TrainingService(this.repo).state();
    const workout = state.history.find((w) => w.id === id);
    if (!workout) throw new DomainError('NOT_FOUND');
    const t = options.locale === 'fr' ? fr : en;
    const number = (value: number) =>
      new Intl.NumberFormat(options.locale, {
        maximumFractionDigits: 2,
      }).format(value);
    const items = state.workoutExercises
      .filter((e) => e.workoutId === id)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    const labels = groupLabels(items);
    const definitions = new Map(state.exercises.map((e) => [e.id, e]));
    const ids = new Set(items.map((e) => e.id));
    const sets = state.sets.filter(
      (s) => ids.has(s.workoutExerciseId) && s.completedAt && !s.deletedAt,
    );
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
    const records = (state.performance.recordsByWorkoutId[id] ?? []).filter(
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
