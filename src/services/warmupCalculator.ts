import { z } from 'zod';
import type { SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import { workoutSetSchema } from '../types/entities';
import { DomainError } from '../utils/errors';
import {
  calculateWarmups,
  warmupConfigurationSchema,
} from '../features/calculators/warmups';

const requestSchema = z
  .object({
    id: z.uuid(),
    sourceId: z.uuid(),
    configuration: warmupConfigurationSchema,
    snapshot: z.string().max(1_000_000),
  })
  .strict();
export type WarmupRequest = z.infer<typeof requestSchema>;
export type WarmupPreview = Awaited<
  ReturnType<WarmupCalculatorService['preview']>
>;
const storedSchema = z
  .object({ version: z.literal(1), configuration: warmupConfigurationSchema })
  .strict();
const receiptSchema = z
  .object({ request: requestSchema, ids: z.array(z.uuid()).min(2).max(8) })
  .strict();

export class WarmupCalculatorService {
  constructor(private readonly repo: EntityRepository) {}
  private settingsKey(unit: 'kg' | 'lb') {
    return `warmup-calculator:${this.repo.ownerId}:${unit}`;
  }
  async load(unit: 'kg' | 'lb') {
    z.enum(['kg', 'lb']).parse(unit);
    const row = await this.repo.db.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key=?',
      [this.settingsKey(unit)],
    );
    if (!row) return null;
    const saved = storedSchema.parse(JSON.parse(row.value));
    if (saved.configuration.unit !== unit) throw new DomainError('CONFLICT');
    return saved.configuration;
  }
  private async context(sourceId: string, tx: SqlConnection) {
    const source = await this.repo.get('workout_sets', sourceId, tx);
    const item = await this.repo.get(
      'workout_exercises',
      source.workoutExerciseId,
      tx,
    );
    if (item.deletedAt) throw new DomainError('NOT_FOUND');
    const workout = await this.repo.get('workouts', item.workoutId, tx);
    if (workout.status !== 'ACTIVE') throw new DomainError('WORKOUT_CLOSED');
    const exercise = await this.repo.get('exercises', item.exerciseId, tx);
    if (source.deletedAt) throw new DomainError('NOT_FOUND');
    if (
      exercise.trackingType !== 'WEIGHT_REPS' ||
      source.type === 'WARMUP' ||
      source.completedAt ||
      source.weightKg <= 0 ||
      source.reps <= 0
    )
      throw new DomainError('INVALID_SET');
    const setRows = await tx.all<{ payload: string }>(
      `SELECT payload FROM workout_sets
       WHERE owner_id = ? AND workout_exercise_id = ? AND json_extract(payload, '$.deletedAt') IS NULL
       ORDER BY json_extract(payload, '$.position'), id`,
      [this.repo.ownerId, item.id],
    );
    const sets = setRows
      .map((row) => workoutSetSchema.parse(JSON.parse(row.payload)))
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
    const snapshot = JSON.stringify({
      item: [item.id, item.revision],
      exercise: [exercise.id, exercise.revision],
      sets: sets.map((s) => [s.id, s.revision]),
    });
    return { source, item, sets, snapshot };
  }
  async preview(sourceId: string, input: unknown) {
    const configuration = warmupConfigurationSchema.parse(input);
    const { source, item, snapshot } = await this.context(
      sourceId,
      this.repo.db,
    );
    return {
      request: requestSchema.parse({
        id: this.repo.runtime.id(),
        sourceId,
        configuration,
        snapshot,
      }),
      workingWeightKg: source.weightKg,
      workingReps: source.reps,
      grouped: item.supersetGroupId !== null,
      steps: calculateWarmups(source.weightKg, configuration),
    };
  }
  apply(input: WarmupRequest) {
    const request = requestSchema.parse(input);
    return this.repo.db.transaction(async (tx) => {
      const receiptKey = `warmup-applied:${this.repo.ownerId}:${request.id}`;
      const stored = await tx.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key=?',
        [receiptKey],
      );
      if (stored) {
        const receipt = receiptSchema.parse(JSON.parse(stored.value));
        if (JSON.stringify(receipt.request) !== JSON.stringify(request))
          throw new DomainError('CONFLICT');
        return receipt.ids;
      }
      const { source, item, sets, snapshot } = await this.context(
        request.sourceId,
        tx,
      );
      if (snapshot !== request.snapshot) throw new DomainError('CONFLICT');
      // Inserting into only one member would shift guided superset rounds.
      if (item.supersetGroupId) throw new DomainError('WARMUP_GROUPED');
      const steps = calculateWarmups(source.weightKg, request.configuration);
      const sourceIndex = sets.findIndex((s) => s.id === source.id);
      for (const [index, set] of sets.entries()) {
        const position = index < sourceIndex ? index : index + steps.length;
        if (set.position !== position)
          await this.repo.save('workout_sets', { ...set, position }, tx);
      }
      const ids: string[] = [];
      for (const [index, step] of steps.entries()) {
        const set = await this.repo.save(
          'workout_sets',
          {
            ...this.repo.base(),
            workoutExerciseId: item.id,
            position: sourceIndex + index,
            type: 'WARMUP',
            weightKg: step.weightKg,
            reps: step.reps,
            rpe: null,
            rir: null,
            durationSeconds: null,
            distanceMeters: null,
            completedAt: null,
            deletedAt: null,
          },
          tx,
        );
        ids.push(set.id);
      }
      await tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [
          this.settingsKey(request.configuration.unit),
          JSON.stringify({ version: 1, configuration: request.configuration }),
        ],
      );
      await tx.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
        receiptKey,
        JSON.stringify({ request, ids }),
      ]);
      return ids;
    });
  }
}
