import { useCallback, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { reportError } from '../utils/errors';

export type ActionQueryKeys = readonly (readonly unknown[])[];

type FailedAction = {
  action: () => Promise<unknown>;
  queryKeys?: ActionQueryKeys;
};

/** Await durable writes before refreshing. Pass null when the action updates the cache itself. */
export function useAction(queryKeys?: ActionQueryKeys | null) {
  const client = useQueryClient();
  const [pending, setPending] = useState(0);
  const [error, setError] = useState(false);
  const last = useRef(0);
  const failed = useRef(new Map<string, FailedAction>());
  const run = useCallback(
    async (
      action: () => Promise<unknown>,
      key?: string,
      overrideQueryKeys?: ActionQueryKeys,
    ): Promise<boolean> => {
      const operationKey = key ?? `action-${++last.current}`;
      const effectiveKeys = overrideQueryKeys ?? queryKeys;
      setPending((n) => n + 1);
      try {
        await action();
        if (effectiveKeys && effectiveKeys.length > 0) {
          await Promise.all(
            effectiveKeys.map((queryKey) =>
              client.invalidateQueries({ queryKey }),
            ),
          );
        } else if (effectiveKeys !== null) {
          await client.invalidateQueries();
        }
        failed.current.delete(operationKey);
        setError(failed.current.size > 0);
        return true;
      } catch (cause) {
        reportError('mutation', cause);
        failed.current.set(operationKey, {
          action,
          queryKeys: overrideQueryKeys,
        });
        setError(true);
        return false;
      } finally {
        setPending((n) => n - 1);
      }
    },
    [client, queryKeys],
  );
  const retry = useCallback(async () => {
    for (const [key, entry] of [...failed.current])
      await run(entry.action, key, entry.queryKeys);
  }, [run]);
  const clearError = useCallback((key?: string) => {
    if (key === undefined) failed.current.clear();
    else failed.current.delete(key);
    setError(failed.current.size > 0);
  }, []);
  return { run, retry, clearError, pending: pending > 0, error };
}
