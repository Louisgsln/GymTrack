import {
  expoRestNotifications,
  installRestNotificationHandler,
  resetRestNotificationsModuleCache,
} from '../src/features/training/restNotificationsNative';
import { beforeEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({
  platform: { OS: 'android' },
  constants: {
    executionEnvironment: 'standalone' as string | undefined,
    appOwnership: null as string | null,
  },
  permission: {
    granted: false,
    canAskAgain: true,
    ios: undefined as undefined | { status: number },
  },
  channel: vi.fn(),
  get: vi.fn(),
  request: vi.fn(),
  schedule: vi.fn(),
  cancel: vi.fn(),
  list: vi.fn(),
  handler: vi.fn(),
}));
vi.mock('react-native', () => ({ Platform: mocks.platform }));
vi.mock('expo-constants', () => ({ default: mocks.constants }));
vi.mock('expo-notifications', () => ({
  setNotificationChannelAsync: mocks.channel,
  getPermissionsAsync: mocks.get,
  requestPermissionsAsync: mocks.request,
  scheduleNotificationAsync: mocks.schedule,
  cancelScheduledNotificationAsync: mocks.cancel,
  getAllScheduledNotificationsAsync: mocks.list,
  setNotificationHandler: mocks.handler,
  AndroidImportance: { HIGH: 4 },
  AndroidNotificationVisibility: { PRIVATE: 0 },
  IosAuthorizationStatus: { AUTHORIZED: 2, PROVISIONAL: 3, EPHEMERAL: 4 },
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

beforeEach(() => {
  vi.clearAllMocks();
  resetRestNotificationsModuleCache();
  mocks.platform.OS = 'android';
  mocks.constants.executionEnvironment = 'standalone';
  mocks.constants.appOwnership = null;
  mocks.permission = { granted: false, canAskAgain: true, ios: undefined };
  mocks.get.mockImplementation(async () => mocks.permission);
  mocks.request.mockResolvedValue({ granted: true });
});
it('creates a private Android channel and only requests permission after explicit activation', async () => {
  expect(await expoRestNotifications.permission(false)).toBe(false);
  expect(mocks.request).not.toHaveBeenCalled();
  expect(mocks.channel).toHaveBeenCalledWith(
    'workout-rest',
    expect.objectContaining({ importance: 4, lockscreenVisibility: 0 }),
  );
  expect(await expoRestNotifications.permission(true)).toBe(true);
  expect(mocks.channel.mock.invocationCallOrder[0]!).toBeLessThan(
    mocks.request.mock.invocationCallOrder[0]!,
  );
  expect(mocks.request).toHaveBeenCalledWith({
    ios: { allowAlert: true, allowSound: true, allowBadge: false },
  });
});
it('honors non-requestable denial and granular iOS authorization', async () => {
  mocks.permission.canAskAgain = false;
  expect(await expoRestNotifications.permission(true)).toBe(false);
  expect(mocks.request).not.toHaveBeenCalled();
  mocks.platform.OS = 'ios';
  for (const status of [0, 1, 2, 3, 4]) {
    mocks.permission.ios = { status };
    expect(await expoRestNotifications.permission(false)).toBe(status >= 2);
  }
});
it('schedules an absolute date with stable identity and generic content; cancellation is scoped', async () => {
  const value = {
    id: 'gymtrack-rest:test',
    deadline: '2026-09-12T12:01:00.000Z',
    title: 'Rest complete',
    body: 'Time for your next set.',
  };
  await expoRestNotifications.schedule(value);
  expect(mocks.schedule).toHaveBeenCalledWith({
    identifier: value.id,
    content: { title: value.title, body: value.body, sound: 'default' },
    trigger: {
      type: 'date',
      date: new Date(value.deadline),
      channelId: 'workout-rest',
    },
  });
  mocks.list.mockResolvedValue([
    { identifier: value.id },
    { identifier: 'other' },
  ]);
  expect(await expoRestNotifications.scheduled()).toEqual([value.id, 'other']);
  await expoRestNotifications.cancel(value.id);
  expect(mocks.cancel).toHaveBeenCalledExactlyOnceWith(value.id);
});
it('checks the durable timer before presenting in foreground and never changes the badge', async () => {
  const accepts = vi
    .fn()
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  await installRestNotificationHandler(accepts);
  const handler = mocks.handler.mock.calls[0]![0].handleNotification;
  expect(await handler({ request: { identifier: 'current' } })).toEqual({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  });
  expect(await handler({ request: { identifier: 'obsolete' } })).toEqual({
    shouldShowBanner: false,
    shouldShowList: false,
    shouldPlaySound: false,
    shouldSetBadge: false,
  });
  expect(accepts.mock.calls).toEqual([['current'], ['obsolete']]);
});

it('skips loading expo-notifications on Expo Go Android to avoid SDK 53+ runtime errors', async () => {
  mocks.platform.OS = 'android';
  mocks.constants.executionEnvironment = 'storeClient';
  const accepts = vi.fn().mockResolvedValue(true);

  await installRestNotificationHandler(accepts);
  expect(await expoRestNotifications.permission(true)).toBe(false);
  expect(await expoRestNotifications.scheduled()).toEqual([]);
  await expoRestNotifications.schedule({
    id: 'gymtrack-rest:expo-go',
    deadline: '2026-09-12T12:01:00.000Z',
    title: 'Rest complete',
    body: 'Time for your next set.',
  });
  await expoRestNotifications.cancel('gymtrack-rest:expo-go');

  expect(mocks.handler).not.toHaveBeenCalled();
  expect(mocks.channel).not.toHaveBeenCalled();
  expect(mocks.get).not.toHaveBeenCalled();
  expect(mocks.request).not.toHaveBeenCalled();
  expect(mocks.schedule).not.toHaveBeenCalled();
  expect(mocks.list).not.toHaveBeenCalled();
  expect(mocks.cancel).not.toHaveBeenCalled();
});
