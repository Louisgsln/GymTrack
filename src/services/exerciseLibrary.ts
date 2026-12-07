import { z } from 'zod';
import type { EntityRepository } from '../repositories/entities';
import type { SqlConnection } from '../database/connection';
import { DomainError } from '../utils/errors';

const favoritesSchema = z
  .object({ version: z.literal(1), ids: z.array(z.uuid()) })
  .strict();

export class ExerciseLibraryService {
  constructor(private readonly repo: EntityRepository) {}
  get ownerId() {
    return this.repo.ownerId;
  }
  private get key() {
    return `exercise-favorites:${this.repo.ownerId}`;
  }
  private async favorites(tx: SqlConnection) {
    const row = await tx.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key=?',
      [this.key],
    );
    return row ? favoritesSchema.parse(JSON.parse(row.value)).ids : [];
  }
  state() {
    return this.repo.db.transaction(async (tx) => {
      const favorites = await this.favorites(tx);
      const workouts = new Map(
        (await this.repo.list('workouts', tx))
          .filter(
            (w) =>
              w.status !== 'DISCARDED' &&
              w.startedAt <= this.repo.runtime.now(),
          )
          .map((w) => [w.id, w]),
      );
      const recent: Record<string, string> = {};
      for (const item of await this.repo.list('workout_exercises', tx)) {
        const workout = workouts.get(item.workoutId);
        if (!workout) continue;
        const date = workout.startedAt;
        if (!recent[item.exerciseId] || recent[item.exerciseId]! < date)
          recent[item.exerciseId] = date;
      }
      return { favorites, recent };
    });
  }
  setFavorite(id: string, enabled: boolean) {
    z.uuid().parse(id);
    z.boolean().parse(enabled);
    return this.repo.db.transaction(async (tx) => {
      await this.repo.get('exercises', id, tx);
      const ids = new Set(await this.favorites(tx));
      if (enabled) ids.add(id);
      else ids.delete(id);
      await tx.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [this.key, JSON.stringify({ version: 1, ids: [...ids] })],
      );
    });
  }
}

/** Receipt and children commit together; a retry never adds another occurrence. */
export async function addExerciseSelection(
  repo: EntityRepository,
  scope: 'workout' | 'routine',
  parentId: string,
  exerciseIds: string[],
  requestId: string,
  append: (id: string, tx: SqlConnection) => Promise<unknown>,
): Promise<void> {
  const input = z
    .object({
      parentId: z.uuid(),
      exerciseIds: z
        .array(z.uuid())
        .min(1)
        .max(100)
        .refine((ids) => new Set(ids).size === ids.length),
      requestId: z.uuid(),
    })
    .parse({ parentId, exerciseIds, requestId });
  const key = `exercise-selection:${repo.ownerId}:${scope}:${input.requestId}`;
  return repo.db.transaction(async (tx) => {
    const stored = await tx.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key=?',
      [key],
    );
    if (stored) {
      const receipt = z
        .object({
          parentId: z.uuid(),
          exerciseIds: z.array(z.uuid()),
          requestId: z.uuid(),
        })
        .strict()
        .parse(JSON.parse(stored.value));
      if (
        receipt.requestId !== input.requestId ||
        receipt.parentId !== input.parentId ||
        JSON.stringify(receipt.exerciseIds) !==
          JSON.stringify(input.exerciseIds)
      )
        throw new DomainError('CONFLICT');
      return;
    }
    // Resolve all definitions before the first child write, including ownership.
    for (const id of input.exerciseIds) await repo.get('exercises', id, tx);
    for (const id of input.exerciseIds) await append(id, tx);
    await tx.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
      key,
      JSON.stringify(input),
    ]);
  });
}
