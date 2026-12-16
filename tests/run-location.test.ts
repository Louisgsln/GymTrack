import { beforeEach, expect, it, vi } from 'vitest';
import { watchRun, allowLockedRun } from '../src/features/running/runLocation';

const api = vi.hoisted(() => ({
  permission: vi.fn(),
  background: vi.fn(),
  request: vi.fn(),
  services: vi.fn(),
  watch: vi.fn(),
  task: vi.fn(),
  start: vi.fn(),
  stop: vi.fn(),
  remove: vi.fn(),
  mode: vi.fn(),
  fixes: vi.fn(),
}));
vi.mock('expo', () => ({ isRunningInExpoGo: () => false }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('expo-task-manager', () => ({
  defineTask: api.task,
  isAvailableAsync: async () => true,
}));
vi.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  ActivityType: { Fitness: 3 },
  requestForegroundPermissionsAsync: api.permission,
  requestBackgroundPermissionsAsync: api.request,
  getBackgroundPermissionsAsync: api.background,
  hasServicesEnabledAsync: api.services,
  watchPositionAsync: api.watch,
  startLocationUpdatesAsync: api.start,
  hasStartedLocationUpdatesAsync: async () => true,
  stopLocationUpdatesAsync: api.stop,
}));
const task = api.task.mock.calls[0]?.[1];
const listener = {
  onMode: api.mode,
  onFixes: api.fixes,
  locale: 'fr' as const,
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  for (const [name, fn] of Object.entries(api))
    if (name !== 'task') fn.mockReset();
  api.permission.mockResolvedValue({ granted: true });
  api.services.mockResolvedValue(true);
  api.background.mockResolvedValue({ granted: false });
  api.watch.mockResolvedValue({ remove: api.remove });
});

it('requests only foreground access, stops callbacks immediately and cleans up a late subscription', async () => {
  const ready = Promise.withResolvers<{ remove: () => void }>();
  api.watch.mockReturnValue(ready.promise);
  const close = watchRun(listener);
  await settle();
  expect(api.request).not.toHaveBeenCalled();
  expect(api.start).not.toHaveBeenCalled();
  expect(api.mode).toHaveBeenLastCalledWith('foreground');
  const onPosition = api.watch.mock.calls[0]![1];
  onPosition({ coords: { latitude: 1 }, timestamp: 5 });
  close();
  onPosition({ coords: { latitude: 2 }, timestamp: 6 });
  ready.resolve({ remove: api.remove });
  await settle();
  expect(api.fixes).toHaveBeenCalledExactlyOnceWith([
    { latitude: 1, timestamp: 5 },
  ]);
  expect(api.remove).toHaveBeenCalledOnce();
});

it('falls back to the stopwatch on denied permission or disabled services', async () => {
  api.permission.mockResolvedValueOnce({ granted: false, canAskAgain: false });
  const stop = watchRun(listener);
  await settle();
  expect(api.mode).toHaveBeenLastCalledWith('blocked');
  stop();
  api.services.mockResolvedValueOnce(false);
  const stop2 = watchRun(listener);
  await settle();
  expect(api.mode).toHaveBeenLastCalledWith('disabled');
  expect(api.watch).not.toHaveBeenCalled();
  stop2();
});

it('routes ordered batches only to a currently authorized native timer and stops its task', async () => {
  api.request.mockResolvedValue({ granted: true });
  expect(await allowLockedRun()).toBe(true);
  api.background.mockResolvedValue({ granted: true });
  const close = watchRun(listener);
  await settle();
  expect(api.mode).toHaveBeenLastCalledWith('background');
  expect(api.start).toHaveBeenCalledOnce();
  expect(api.watch).not.toHaveBeenCalled();
  expect(task).toBeTypeOf('function');
  const sample = {
    data: {
      locations: [
        { timestamp: 8, coords: { latitude: 5 } },
        { timestamp: 3, coords: { latitude: 2 } },
      ],
    },
  };
  await task(sample);
  expect(api.fixes).toHaveBeenCalledExactlyOnceWith([
    { latitude: 2, timestamp: 3 },
    { latitude: 5, timestamp: 8 },
  ]);
  close();
  await settle();
  expect(api.stop).toHaveBeenCalledOnce();
  await task(sample);
  expect(api.fixes).toHaveBeenCalledOnce();
});

it('keeps foreground tracking if the background service cannot start', async () => {
  api.background.mockResolvedValue({ granted: true });
  api.start.mockRejectedValue(new Error('Unavailable'));
  const close = watchRun(listener);
  await settle();
  expect(api.watch).toHaveBeenCalledOnce();
  expect(api.mode).toHaveBeenLastCalledWith('foreground');
  close();
});
