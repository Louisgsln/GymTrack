import { z } from 'zod';
import { exerciseCatalog } from '../features/training/catalog';
import { EntityRepository } from '../repositories/entities';

/** Entire version and receipt commit together; retries never overwrite existing definitions. */
export function installExerciseCatalog(repo: EntityRepository) {
  return repo.db.transaction(async (tx) => {
    const key = `exercise_catalog:${repo.ownerId}:v1`;
    const receipt = await tx.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key=?',
      [key],
    );
    if (receipt)
      return z
        .array(z.uuid())
        .length(exerciseCatalog.length)
        .parse(JSON.parse(receipt.value));
    const ids: string[] = [];
    for (const entry of exerciseCatalog) {
      const exercise = await repo.save(
        'exercises',
        { ...repo.base(), ...entry },
        tx,
      );
      ids.push(exercise.id);
    }
    await tx.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
      key,
      JSON.stringify(ids),
    ]);
    return ids;
  });
}
