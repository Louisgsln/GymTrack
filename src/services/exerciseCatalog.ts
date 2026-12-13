import { z } from 'zod';
import { exerciseCatalog } from '../features/training/catalog';
import type { EntityRepository } from '../repositories/entities';
import { exerciseSchema } from '../types/entities';

// Bound the JSON crossing the native SQLite bridge. Each batch is two writes
// regardless of its size, and still emits one sync operation per exercise.
const batchSize = 64;

/** Entire version and receipt commit together; retries never overwrite existing definitions. */
export function installExerciseCatalog(repo: EntityRepository) {
  return repo.db.transaction(async (tx) => {
    const key = `exercise_catalog:${repo.ownerId}:v1`;
    const receipt = await tx.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key=?',
      [key],
    );
    const ids = receipt
      ? z
          .array(z.uuid())
          .min(1)
          .max(exerciseCatalog.length)
          .refine((value) => new Set(value).size === value.length)
          .parse(JSON.parse(receipt.value))
      : [];
    if (ids.length === exerciseCatalog.length) return ids;

    // This is an insert-only subset of EntityRepository.save. UUID collisions
    // must abort the whole transaction, never overwrite someone's own exercise.
    while (ids.length < exerciseCatalog.length) {
      const batch = exerciseCatalog
        .slice(ids.length, ids.length + batchSize)
        .map((definition) => {
          const exercise = exerciseSchema.parse({
            ...repo.base(),
            ...definition,
          });
          ids.push(exercise.id);
          return {
            operationId: repo.runtime.id(),
            id: exercise.id,
            updatedAt: exercise.updatedAt,
            payload: JSON.stringify(exercise),
          };
        });
      const params = [repo.ownerId, JSON.stringify(batch)];
      await tx.run(
        `INSERT INTO exercises(id,owner_id,revision,payload,updated_at)
         SELECT json_extract(value,'$.id'),?,1,json_extract(value,'$.payload'),json_extract(value,'$.updatedAt')
         FROM json_each(?) ORDER BY key`,
        params,
      );
      await tx.run(
        `INSERT INTO sync_queue(operation_id,owner_id,entity_type,entity_id,operation,payload,base_revision,created_at,next_attempt_at)
         SELECT json_extract(value,'$.operationId'),?,'exercises',json_extract(value,'$.id'),'UPSERT',
                json_extract(value,'$.payload'),0,json_extract(value,'$.updatedAt'),json_extract(value,'$.updatedAt')
         FROM json_each(?) ORDER BY key`,
        params,
      );
    }
    await tx.run(
      receipt
        ? 'UPDATE local_settings SET value=? WHERE key=?'
        : 'INSERT INTO local_settings(value,key) VALUES (?,?)',
      [JSON.stringify(ids), key],
    );
    return ids;
  });
}
