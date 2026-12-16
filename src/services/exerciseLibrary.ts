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
  async state() {
    const now = this.repo.runtime.now();
    const [favorites, recentRows] = await Promise.all([
      this.favorites(this.repo.db),
      this.repo.db.all<{ exercise_id: string; last_started_at: string }>(
        `SELECT we.exercise_id, MAX(w.started_at) AS last_started_at
         FROM workout_exercises we
         INNER JOIN workouts w
           ON w.id = we.workout_id AND w.owner_id = we.owner_id
         WHERE we.owner_id = ?
           AND json_extract(we.payload, '$.deletedAt') IS NULL
           AND w.status != 'DISCARDED'
           AND w.started_at <= ?
         GROUP BY we.exercise_id`,
        [this.repo.ownerId, now],
      ),
    ]);
    const recent: Record<string, string> = {};
    for (const row of recentRows) {
      if (row.last_started_at) {
        recent[row.exercise_id] = row.last_started_at;
      }
    }
    return { favorites, recent };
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
  runTx: <T>(work: (tx: SqlConnection) => Promise<T>) => Promise<T> = (work) =>
    repo.db.transaction(work),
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
  return runTx(async (tx) => {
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
