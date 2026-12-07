import type { Database, SqlConnection } from './connection';
import { reportError } from '../utils/errors';

/** Only committed writes notify observers. Read-only transactions never notify. */
export function observeDatabase(source: Database) {
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) {
      try {
        listener();
      } catch (error) {
        reportError('database-observer', error);
      }
    }
  };
  const db: Database = {
    ...source,
    run: async (sql, params) => {
      await source.run(sql, params);
      notify();
    },
    exec: async (sql) => {
      await source.exec(sql);
      notify();
    },
    transaction: async (work) => {
      let wrote = false;
      const result = await source.transaction((tx) => {
        const observed: SqlConnection = {
          ...tx,
          run: async (sql, params) => {
            await tx.run(sql, params);
            wrote = true;
          },
          exec: async (sql) => {
            await tx.exec(sql);
            wrote = true;
          },
        };
        return work(observed);
      });
      if (wrote) notify();
      return result;
    },
  };
  return {
    db,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
