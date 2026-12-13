import { z } from 'zod';
import type { Database } from '../../database/connection';
import { LOCAL_DATABASE_NAME } from '../../services/auth';

export interface LocalMigrationSource {
  db: Database;
  ownerId: string;
}

export async function withNativeLocalGuestDb<T>(
  work: (source: LocalMigrationSource) => Promise<T>,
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
    const r = await sqliteMod.openDatabaseAsync(LOCAL_DATABASE_NAME, {
      useNewConnection: true,
    });
    reader = r;
    const w = await sqliteMod.openDatabaseAsync(LOCAL_DATABASE_NAME, {
      useNewConnection: true,
    });
    writer = w;
    const localDb = expoDatabase(r, w);
    await migrate(localDb);
    const stored = await localDb.first<{ value: string }>(
      "SELECT value FROM local_settings WHERE key='local_owner_id'",
    );
    const parsedOwner = stored ? z.uuid().safeParse(stored.value) : null;
    if (!parsedOwner || !parsedOwner.success) {
      return null;
    }
    return await work({ db: localDb, ownerId: parsedOwner.data });
  } catch {
    return null;
  } finally {
    await writer?.closeAsync().catch(() => {});
    await reader?.closeAsync().catch(() => {});
  }
}
