import { isRunningInExpoGo } from 'expo';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import type { RunFix } from './runTrack';

const task = 'orbit-active-run-v1';
export type GpsMode =
  | 'starting'
  | 'foreground'
  | 'background'
  | 'denied'
  | 'blocked'
  | 'unavailable'
  | 'disabled';
type Watch = {
  onMode(mode: GpsMode): void;
  onReady?(): void;
  onFixes(fixes: RunFix[]): void;
  locale: 'fr' | 'en';
};

export const canRunLocked =
  !isRunningInExpoGo() && (Platform.OS === 'ios' || Platform.OS === 'android');

function fixes(locations: Location.LocationObject[]) {
  return locations
    .map(({ coords, timestamp }) => ({ ...coords, timestamp }))
    .sort((a, b) => a.timestamp - b.timestamp);
}

// A single native task belongs only to the active timer. Serialize native
// start/stop so a late resolution cannot shut down the next resumed session.
let receiver: Watch | undefined;
let queue = Promise.resolve();
function enqueue(action: () => Promise<void>) {
  const operation = queue.then(action);
  queue = operation.catch(() => {});
  return operation;
}
async function stopTask() {
  if (await Location.hasStartedLocationUpdatesAsync(task))
    await Location.stopLocationUpdatesAsync(task);
}

if (canRunLocked) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
    task,
    async ({ data, error }) => {
      if (!receiver) {
        // A killed run has no UI to finish it. Never keep tracking on restart.
        await enqueue(async () => {
          if (!receiver) await stopTask();
        });
        return;
      }
      if (error) receiver.onMode('unavailable');
      else if (data?.locations?.length) {
        receiver.onMode('background');
        receiver.onFixes(fixes(data.locations));
      }
    },
  );
}

export async function allowLockedRun() {
  if (!canRunLocked) return false;
  try {
    return (await Location.requestBackgroundPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

// The first permission prompt is limited to a user-initiated run. Background
// permission is an independent opt-in, never requested by the watcher.
export function watchRun(watch: Watch): () => void {
  let stopped = false;
  let subscription: Location.LocationSubscription | undefined;
  const mode = (value: GpsMode) => {
    if (!stopped) watch.onMode(value);
  };
  const failed = () => mode('unavailable');

  const start = async () => {
    const permission =
      await Location.requestForegroundPermissionsAsync().finally(() => {
        if (!stopped) watch.onReady?.();
      });
    if (stopped) return;
    if (!permission.granted) {
      mode(permission.canAskAgain ? 'denied' : 'blocked');
      return;
    }
    if (!(await Location.hasServicesEnabledAsync())) {
      mode('disabled');
      return;
    }
    const options: Location.LocationOptions = {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 1000,
      distanceInterval: 0,
    };
    if (canRunLocked && !stopped) {
      try {
        if (
          (await Location.getBackgroundPermissionsAsync()).granted &&
          (await TaskManager.isAvailableAsync())
        ) {
          await enqueue(async () => {
            if (stopped) return;
            receiver = watch;
            await Location.startLocationUpdatesAsync(task, {
              ...options,
              activityType: Location.ActivityType.Fitness,
              pausesUpdatesAutomatically: false,
              showsBackgroundLocationIndicator: true,
              foregroundService: {
                notificationTitle:
                  watch.locale === 'fr'
                    ? 'Cime · Course en cours'
                    : 'Cime · Run in progress',
                notificationBody:
                  watch.locale === 'fr'
                    ? 'Suivi GPS de votre sortie'
                    : 'Tracking your run with GPS',
                killServiceOnDestroy: true,
              },
            });
          });
          mode('background');
          return;
        }
      } catch {
        if (receiver === watch) {
          receiver = undefined;
          void enqueue(stopTask).catch(() => {});
        }
        // Some builds only provide foreground updates.
      }
    }
    if (stopped) return;
    mode('foreground');
    const active = await Location.watchPositionAsync(
      options,
      (position) => {
        if (!stopped) {
          mode('foreground');
          watch.onFixes(fixes([position]));
        }
      },
      failed,
    );
    if (stopped) active.remove();
    else subscription = active;
  };
  void start().catch(failed);
  return () => {
    stopped = true;
    subscription?.remove();
    if (receiver === watch) {
      receiver = undefined;
      void enqueue(stopTask).catch(() => {});
    }
  };
}
