import { z } from 'zod';
import type { Database } from '../../database/connection';
import {
  databaseNameForAccount,
  LOCAL_DATABASE_NAME,
} from '../../services/auth';

export interface LocalMigrationSource {
  db: Database;
  ownerId: string;
  databaseName?: string;
  sourceKind?: 'GUEST' | 'DEVICE_ACCOUNT';
}

export async function withNativeLocalDb<T>(
  databaseName: string,
  work: (source: LocalMigrationSource) => Promise<T>,
  expectedOwnerId?: string,
): Promise<T | null> {
  let reader: { closeAsync(): Promise<void> } | null = null;
  let writer: { closeAsync(): Promise<void> } | null = null;
  try {
    const sqliteMod = await import('expo-sqlite');
    if (typeof sqliteMod.openDatabaseAsync !== 'function') {
      return null;
    }
    const { expoDatabase } = await import('../../database/expo');
    const { migrate } = await import('../../database/migrations');
    const r = await sqliteMod.openDatabaseAsync(databaseName, {
      useNewConnection: true,
    });
    reader = r;
    const w = await sqliteMod.openDatabaseAsync(databaseName, {
      useNewConnection: true,
    });
    writer = w;
    const localDb = expoDatabase(r, w);
    await migrate(localDb);

    let ownerId: string | null = null;
    if (expectedOwnerId) {
      const parsedExpected = z.uuid().safeParse(expectedOwnerId);
      if (!parsedExpected.success) return null;
      ownerId = parsedExpected.data;
    } else {
      const stored = await localDb.first<{ value: string }>(
        "SELECT value FROM local_settings WHERE key='local_owner_id'",
      );
      const parsedOwner = stored ? z.uuid().safeParse(stored.value) : null;
      if (!parsedOwner || !parsedOwner.success) {
        return null;
      }
      ownerId = parsedOwner.data;
    }

    return await work({
      db: localDb,
      ownerId,
      databaseName,
      sourceKind: expectedOwnerId ? 'DEVICE_ACCOUNT' : 'GUEST',
    });
  } catch {
    return null;
  } finally {
    await writer?.closeAsync().catch(() => {});
    await reader?.closeAsync().catch(() => {});
  }
}

export async function withNativeLocalGuestDb<T>(
  work: (source: LocalMigrationSource) => Promise<T>,
): Promise<T | null> {
  return withNativeLocalDb(LOCAL_DATABASE_NAME, work);
}

/**
 * Opens an isolated local device-only account database (`gymtrack-<deviceAccountId>.db`)
 * so its workouts, nutrition, body metrics, and profile can be migrated to a Cloud account.
 */
export async function withNativeDeviceAccountDb<T>(
  deviceAccountId: string,
  work: (source: LocalMigrationSource) => Promise<T>,
): Promise<T | null> {
  const parsed = z.uuid().safeParse(deviceAccountId);
  if (!parsed.success) return null;
  const dbName = databaseNameForAccount(parsed.data);
  return withNativeLocalDb(dbName, work, parsed.data);
}

/**
 * Iterates over both the guest database (`gymtrack.db`) and every registered local
 * device-only account database (`gymtrack-<deviceAccountId>.db`), excluding `excludeOwnerId`.
 */
export async function visitNativeLocalMigrationSources<T>(
  deviceAccountIds: readonly string[],
  excludeOwnerId: string,
  visit: (source: LocalMigrationSource) => Promise<T>,
): Promise<T[]> {
  const results: T[] = [];
  const seenOwners = new Set<string>([excludeOwnerId]);

  const guestResult = await withNativeLocalGuestDb(async (source) => {
    if (seenOwners.has(source.ownerId)) return null;
    seenOwners.add(source.ownerId);
    return visit(source);
  });
  if (guestResult !== null) {
    results.push(guestResult);
  }

  for (const rawId of deviceAccountIds) {
    const parsed = z.uuid().safeParse(rawId);
    if (!parsed.success || seenOwners.has(parsed.data)) continue;
    const deviceResult = await withNativeDeviceAccountDb(
      parsed.data,
      async (source) => {
        seenOwners.add(source.ownerId);
        return visit(source);
      },
    );
    if (deviceResult !== null) {
      results.push(deviceResult);
    }
  }

  return results;
}
