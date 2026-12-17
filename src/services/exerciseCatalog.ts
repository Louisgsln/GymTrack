import { z } from 'zod';
import { exerciseCatalog } from '../features/training/catalog';
import type { EntityRepository } from '../repositories/entities';
import { exerciseSchema } from '../types/entities';
import { sha256Hex } from '../utils/sha256';

// Bound the JSON crossing the native SQLite bridge. Each batch is one write
// (or two when `enqueueSync` is explicitly requested).
const batchSize = 64;

export interface InstallExerciseCatalogOptions {
  /**
   * Static `GYMTRACK` catalog exercises are deterministic per `(ownerId, canonicalKey)`
   * and stay local by default so fresh accounts do not enqueue 924 outbox ops on day 0.
   * Set `true` only when a caller explicitly needs static catalog rows in `sync_queue`.
   */
  enqueueSync?: boolean;
}

export function canonicalExerciseCatalogKey(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/** Deterministic RFC 4122 UUIDv5 formatted from SHA-256 over `(ownerId, canonicalCatalogKey)`. */
export function deterministicExerciseId(ownerId: string, name: string): string {
  const canonicalKey = canonicalExerciseCatalogKey(name);
  const hex = sha256Hex(
    `gymtrack:uuidv5:exercise_catalog:${ownerId.trim().toLowerCase()}:${canonicalKey}`,
  );
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export const EXERCISE_CATALOG_COUNT = exerciseCatalog.length;
export const EXERCISE_CATALOG_VERSION = `v1:${EXERCISE_CATALOG_COUNT}`;

export function exerciseCatalogVersionKey(ownerId: string): string {
  return `exercise_catalog:${ownerId}:version`;
}

/**
 * Installs or upgrades the static exercise catalog atomically using canonical-key diffing
 * and deterministic UUIDv5 identifiers so multiple devices never create duplicates.
 */
export function installExerciseCatalog(
  repo: EntityRepository,
  options?: InstallExerciseCatalogOptions,
) {
  const enqueueSync = options?.enqueueSync === true;
  return repo.db.transaction(async (tx) => {
    const key = `exercise_catalog:${repo.ownerId}:v1`;
    const versionKey = exerciseCatalogVersionKey(repo.ownerId);
    const [receipt, storedVersion] = await Promise.all([
      tx.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key=?',
        [key],
      ),
      tx.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key=?',
        [versionKey],
      ),
    ]);
    const receiptIds = receipt
      ? z
          .array(z.uuid())
          .min(1)
          .max(exerciseCatalog.length)
          .refine((value) => new Set(value).size === value.length)
          .parse(JSON.parse(receipt.value))
      : null;

    const existingRows = await tx.all<{ id: string; name: string | null }>(
      `SELECT id, json_extract(payload, '$.name') AS name
       FROM exercises
       WHERE owner_id = ? AND json_extract(payload, '$.source') = 'GYMTRACK'`,
      [repo.ownerId],
    );
    const existingByKey = new Map<string, string>();
    for (const row of existingRows) {
      if (typeof row.name === 'string' && row.name.trim().length > 0) {
        const canonKey = canonicalExerciseCatalogKey(row.name);
        if (!existingByKey.has(canonKey)) {
          existingByKey.set(canonKey, row.id);
        }
      }
    }

    const resolvedIds: string[] = [];
    const missing: {
      definition: (typeof exerciseCatalog)[number];
      id: string;
    }[] = [];

    for (const definition of exerciseCatalog) {
      const canonKey = canonicalExerciseCatalogKey(definition.name);
      const existingId = existingByKey.get(canonKey);
      if (existingId) {
        resolvedIds.push(existingId);
      } else {
        const id = deterministicExerciseId(repo.ownerId, definition.name);
        resolvedIds.push(id);
        missing.push({ definition, id });
      }
    }

    const receiptMatches =
      receiptIds !== null &&
      receiptIds.length === resolvedIds.length &&
      receiptIds.every((id, index) => id === resolvedIds[index]);

    if (missing.length === 0 && receiptMatches) {
      if (storedVersion?.value !== EXERCISE_CATALOG_VERSION) {
        await tx.run(
          storedVersion
            ? 'UPDATE local_settings SET value=? WHERE key=?'
            : 'INSERT INTO local_settings(value,key) VALUES (?,?)',
          [EXERCISE_CATALOG_VERSION, versionKey],
        );
      }
      return resolvedIds;
    }

    // Insert-only subset of EntityRepository.save. UUID collisions must abort
    // the whole transaction, never overwrite someone's own exercise.
    for (let offset = 0; offset < missing.length; offset += batchSize) {
      const batch = missing.slice(offset, offset + batchSize).map((item) => {
        const exercise = exerciseSchema.parse({
          ...repo.base(),
          ...item.definition,
          id: item.id,
        });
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
      if (enqueueSync) {
        await tx.run(
          `INSERT INTO sync_queue(operation_id,owner_id,entity_type,entity_id,operation,payload,base_revision,created_at,next_attempt_at)
           SELECT json_extract(value,'$.operationId'),?,'exercises',json_extract(value,'$.id'),'UPSERT',
                  json_extract(value,'$.payload'),0,json_extract(value,'$.updatedAt'),json_extract(value,'$.updatedAt')
           FROM json_each(?) ORDER BY key`,
          params,
        );
      }
    }

    await tx.run(
      receipt
        ? 'UPDATE local_settings SET value=? WHERE key=?'
        : 'INSERT INTO local_settings(value,key) VALUES (?,?)',
      [JSON.stringify(resolvedIds), key],
    );
    await tx.run(
      storedVersion
        ? 'UPDATE local_settings SET value=? WHERE key=?'
        : 'INSERT INTO local_settings(value,key) VALUES (?,?)',
      [EXERCISE_CATALOG_VERSION, versionKey],
    );
    return resolvedIds;
  });
}
