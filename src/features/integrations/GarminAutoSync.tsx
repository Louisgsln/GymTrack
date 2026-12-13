import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import type { PhoneStepSync } from '../../services/phoneStepSync';
import {
  GARMIN_SYNC_INTERVAL,
  type GarminSync,
} from '../../services/garminSync';

export function StepAutoSync({
  service,
}: {
  service: GarminSync | PhoneStepSync;
}) {
  const client = useQueryClient();
  useEffect(() => {
    let active = false;
    let revision = service.stepsRevision;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule() {
      if (timer !== undefined) clearTimeout(timer);
      const { busy, connected, error } = service.getSnapshot();
      if (!active || busy || !connected || error === 'AUTH') return;
      timer = setTimeout(() => {
        void service.sync(true);
      }, service.nextSyncDelay() || GARMIN_SYNC_INTERVAL);
    }
    const unsubscribe = service.subscribe(() => {
      schedule();
      if (revision === service.stepsRevision) return;
      revision = service.stepsRevision;
      for (const key of ['today', 'progress']) {
        const queryKey = [key];
        // An initial read may already hold the pre-import total. Invalidation
        // alone reuses that pending request if there is no cached data yet.
        void client
          .cancelQueries({ queryKey, fetchStatus: 'fetching' })
          .then(() => client.invalidateQueries({ queryKey }));
      }
      for (const key of ['ecosystem-platform', 'nutrition']) {
        void client.invalidateQueries({ queryKey: [key] });
      }
    });
    function update(foreground: boolean) {
      active = foreground;
      if (active) void service.sync(true);
      schedule();
    }
    const sub = AppState.addEventListener('change', (state) =>
      update(state === 'active'),
    );
    update((AppState.currentState ?? 'active') === 'active');
    return () => {
      unsubscribe();
      sub.remove();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [client, service]);
  return null;
}

export { StepAutoSync as GarminAutoSync };
