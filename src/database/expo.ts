import type { SQLiteDatabase } from 'expo-sqlite';
import type { Database, SqlConnection, SqlValue } from './connection';
import { WriteQueue } from './connection';
import { reportError } from '../utils/errors';

export type ExpoConnection = Pick<
  SQLiteDatabase,
  'execAsync' | 'runAsync' | 'getAllAsync' | 'getFirstAsync'
>;

const READER_PRAGMAS = 'PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;';
const WRITER_PRAGMAS =
  'PRAGMA foreign_keys = ON; PRAGMA synchronous = FULL; PRAGMA busy_timeout = 5000;';

const connection = (db: ExpoConnection): SqlConnection => ({
  exec: (sql) => db.execAsync(sql),
  run: async (sql, params: SqlValue[] = []) => {
    await db.runAsync(sql, params);
  },
  all: <T>(sql: string, params: SqlValue[] = []) =>
    db.getAllAsync<T>(sql, params),
  first: <T>(sql: string, params: SqlValue[] = []) =>
    db.getFirstAsync<T>(sql, params),
});

export function expoDatabase(
  reader: ExpoConnection,
  writer: ExpoConnection,
): Database {
  const writes = new WriteQueue();
  let readerReady: Promise<void> | null = null;
  const ensureReaderPragmas = () => {
    readerReady ??= reader.execAsync(READER_PRAGMAS).catch((error: unknown) => {
      readerReady = null;
      throw error;
    });
    return readerReady;
  };
  const readerConn = connection(reader);
  return {
    exec: async (sql) => {
      await ensureReaderPragmas();
      return readerConn.exec(sql);
    },
    run: async (sql, params) => {
      await ensureReaderPragmas();
      return readerConn.run(sql, params);
    },
    all: async <T>(sql: string, params?: SqlValue[]) => {
      await ensureReaderPragmas();
      return readerConn.all<T>(sql, params);
    },
    first: async <T>(sql: string, params?: SqlValue[]) => {
      await ensureReaderPragmas();
      return readerConn.first<T>(sql, params);
    },
    transaction: <T>(work: (tx: SqlConnection) => Promise<T>) =>
      writes.run(async () => {
        // Expo's exclusive helper opens a fresh connection, losing per-connection
        // PRAGMAs. Keep our own writer, configure it before BEGIN, and serialize it.
        await writer.execAsync(WRITER_PRAGMAS);
        await writer.execAsync('BEGIN IMMEDIATE');
        try {
          const result = await work(connection(writer));
          await writer.execAsync('COMMIT');
          return result;
        } catch (error) {
          try {
            await writer.execAsync('ROLLBACK');
          } catch (rollbackError) {
            // Preserve the original transaction failure while surfacing rollback anomalies.
            reportError('sqlite-rollback', rollbackError);
          }
          throw error;
        }
      }),
  };
}
