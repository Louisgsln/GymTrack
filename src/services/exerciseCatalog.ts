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
    if (receipt) {
      const existingIds = z
        .array(z.uuid())
        .min(1)
        .max(exerciseCatalog.length)
        .parse(JSON.parse(receipt.value));
      if (existingIds.length === exerciseCatalog.length) return existingIds;
      // Seamless upgrade when newer app releases append exercises to exerciseCatalog:
      // keep every previously installed exercise UUID untouched and install only new entries.
      const upgradedIds = [...existingIds];
      for (const entry of exerciseCatalog.slice(existingIds.length)) {
        const exercise = await repo.save(
          'exercises',
          { ...repo.base(), ...entry },
          tx,
        );
        upgradedIds.push(exercise.id);
      }
      await tx.run('UPDATE local_settings SET value=? WHERE key=?', [
        JSON.stringify(upgradedIds),
        key,
      ]);
      return upgradedIds;
    }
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
