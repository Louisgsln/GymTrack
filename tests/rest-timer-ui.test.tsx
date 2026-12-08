import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import Train from '../app/(tabs)/train';
import { setup, startWithSet } from './helpers/database';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr } from '../src/i18n/messages';
let foreground: ((state: string) => void) | undefined;
let services: Awaited<ReturnType<typeof setup>>;
let root: ReactTestRenderer | undefined;
let client: QueryClient;
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
vi.mock('expo-router', () => ({ router: { navigate: vi.fn() } }));
const vibrateMock = vi.hoisted(() => vi.fn());
vi.mock('react-native', () => ({
  Image: 'Image',
  AppState: {
    addEventListener: (_event: string, listener: (state: string) => void) => {
      foreground = listener;
      return {
        remove: () => {
          foreground = undefined;
        },
      };
    },
  },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: 'android' },
  Vibration: { vibrate: vibrateMock },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
  Alert: { alert: vi.fn() },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  services = await setup();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(services.clock.value));
  client = createLocalQueryClient();
  client.setDefaultOptions({
    queries: { retry: false, networkMode: 'always' },
  });
  usePreferences.setState({
    locale: 'fr',
    weightUnit: 'kg',
    effort: 'OFF',
    ...({ hapticsEnabled: true } as object),
  });
  vibrateMock.mockReset();
  onlineManager.setOnline(false);
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client.clear();
  services.close();
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
});
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
async function mount(element = <Train />) {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>{element}</QueryClientProvider>,
    );
  });
  await settle();
  await tap('Réglages du repos');
}
const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);
const button = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label)!;
const field = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label)!;
const text = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');
async function tap(label: string) {
  for (
    let attempt = 0;
    attempt < 30 && (!button(label) || button(label).props.disabled);
    attempt++
  )
    await settle();
  expect(button(label)?.props.disabled).toBe(false);
  await act(async () => button(label).props.onPress());
  await settle();
}
async function type(label: string, value: string) {
  await act(async () => field(label).props.onChangeText(value));
  await settle();
}

it('uses presets, custom duration, +/-15 and skip without disturbing workout sets', async () => {
  const { set } = await startWithSet(services);
  await mount();
  for (const seconds of [30, 45, 60, 90, 120, 180, 300])
    expect(button(`${seconds} ${fr.restSecondsShort}`)).toBeDefined();
  await tap(`45 ${fr.restSecondsShort}`);
  await tap(fr.startRest);
  expect(text()).toContain(`${fr.rest} · 0:45`);
  await tap(fr.plus15);
  expect(text()).toContain(`${fr.rest} · 1:00`);
  await tap(fr.minus15);
  expect(text()).toContain(`${fr.rest} · 0:45`);
  await type(fr.customRestSeconds, '3601');
  expect(button(fr.startRest).props.disabled).toBe(true);
  await type(fr.customRestSeconds, '0');
  expect(button(fr.startRest).props.disabled).toBe(true);
  await type(fr.customRestSeconds, '37');
  await tap(fr.startRest);
  expect(text()).toContain(`${fr.rest} · 0:37`);
  await tap(fr.skip);
  expect((await services.training.state()).active!.restEndsAt).toBeNull();
  expect((await services.training.state()).sets[0]).toEqual(set);
});
it('recomputes remaining time immediately on foreground without restarting an expired timer', async () => {
  await startWithSet(services);
  await mount();
  await tap(fr.startRest);
  const deadline = (await services.training.state()).active!.restEndsAt;
  await act(async () => {
    services.clock.value = '2026-09-05T12:00:40.000Z';
    vi.setSystemTime(new Date(services.clock.value));
    foreground!('active');
  });
  expect(text()).toContain(`${fr.rest} · 0:50`);
  await act(async () => {
    services.clock.value = '2026-09-05T12:10:00.000Z';
    vi.setSystemTime(new Date(services.clock.value));
    foreground!('active');
  });
  expect(text()).toContain(fr.restComplete);
  expect(text()).toContain(`${fr.rest} · 0:00`);
  expect((await services.training.state()).active!.restEndsAt).toBe(deadline);
  expect(button(fr.minus15).props.disabled).toBe(true);
});
it('handles denied notifications, later permission and disabling while keeping timer usable', async () => {
  await startWithSet(services);
  await mount();
  services.notificationPermission.granted = false;
  await tap(fr.enableRestNotifications);
  expect(text()).toContain(fr.restNotificationsDenied);
  await tap(fr.startRest);
  expect((await services.training.state()).active!.restEndsAt).not.toBeNull();
  services.notificationPermission.granted = true;
  await tap(fr.retryRestNotifications);
  expect(text()).toContain(fr.restNotificationsScheduled);
  expect(services.scheduledRest.size).toBe(1);
  await tap(fr.disableRestNotifications);
  expect(text()).toContain(fr.restNotificationsOff);
  expect(services.scheduledRest.size).toBe(0);
});
it('retries a lost command acknowledgement without adding another 15 seconds', async () => {
  await startWithSet(services);
  await mount();
  await tap(fr.startRest);
  const original = services.restTimer.command.bind(services.restTimer);
  vi.spyOn(services.restTimer, 'command').mockImplementationOnce(
    async (request) => {
      await original(request);
      throw new Error('LOST_ACK');
    },
  );
  await tap(fr.plus15);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  const deadline = (await services.training.state()).active!.restEndsAt;
  await tap(fr.retry);
  expect((await services.training.state()).active!.restEndsAt).toBe(deadline);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  expect(text()).toContain(`${fr.rest} · 1:45`);
});

it('blocks duplicate taps and editing during a delayed timer command', async () => {
  await startWithSet(services);
  await mount();
  let release!: () => void;
  const delay = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = services.restTimer.command.bind(services.restTimer);
  const spy = vi
    .spyOn(services.restTimer, 'command')
    .mockImplementation(async (request) => {
      await delay;
      return original(request);
    });
  const press = button(fr.plus15).props.onPress;
  await act(async () => {
    press();
    press();
  });
  expect(spy).toHaveBeenCalledTimes(1);
  expect(field(fr.customRestSeconds).props.editable).toBe(false);
  expect(button(fr.startRest).props.disabled).toBe(true);
  await act(async () => release());
  await settle();
  expect(text()).toContain(`${fr.rest} · 0:15`);
});

it('does not deadlock timer controls when a command fails (P0 #3)', async () => {
  await startWithSet(services);
  await mount();
  vi.spyOn(services.restTimer, 'command').mockRejectedValueOnce(
    new Error('CMD_FAIL'),
  );
  await tap(fr.startRest);
  expect(button(fr.startRest).props.disabled).toBe(false);
  expect(button(fr.plus15).props.disabled).toBe(false);
  await tap(fr.startRest);
  expect((await services.training.state()).active!.restEndsAt).not.toBeNull();
});

it('persists default rest duration immediately in settings without clicking Play and renders a 1-line compact footer', async () => {
  await startWithSet(services);
  await mount();

  // Preset tap immediately persists default duration without starting rest
  await tap(`120 ${fr.restSecondsShort}`);
  expect((await services.restTimer.settings()).seconds).toBe(120);
  expect((await services.training.state()).active!.restEndsAt).toBeNull();

  // Custom seconds + blur persists immediately without starting rest
  await type(fr.customRestSeconds, '75');
  await act(async () => field(fr.customRestSeconds).props.onBlur?.());
  await settle();
  expect((await services.restTimer.settings()).seconds).toBe(75);
  expect((await services.training.state()).active!.restEndsAt).toBeNull();

  // Start rest and close settings sheet to verify compact 1-line footer
  await tap(fr.startRest);
  await tap('Fermer');
  expect(text()).toContain(`${fr.rest} · 1:15`);
  const minusBtn = button(fr.minus15);
  const plusBtn = button(fr.plus15);
  const skipBtn = button(fr.skip);
  expect(
    minusBtn.props.style({ pressed: false }).minHeight,
  ).toBeGreaterThanOrEqual(44);
  expect(
    plusBtn.props.style({ pressed: false }).minHeight,
  ).toBeGreaterThanOrEqual(44);
  expect(
    skipBtn.props.style({ pressed: false }).minHeight,
  ).toBeGreaterThanOrEqual(44);
});

it('triggers light haptic on ±15s adjustments and success haptic once when rest finishes', async () => {
  await startWithSet(services);
  await mount();
  await tap(fr.startRest);
  vibrateMock.mockClear();

  await tap(fr.plus15);
  expect(vibrateMock).toHaveBeenCalledWith(10);
  vibrateMock.mockClear();

  await tap(fr.minus15);
  expect(vibrateMock).toHaveBeenCalledWith(10);
  vibrateMock.mockClear();

  // Advancing past deadline fires success haptic once
  await act(async () => {
    services.clock.value = '2026-09-05T12:10:00.000Z';
    vi.setSystemTime(new Date(services.clock.value));
    foreground!('active');
  });
  expect(vibrateMock).toHaveBeenCalledWith([0, 15, 45, 25]);
  expect(vibrateMock).toHaveBeenCalledTimes(1);

  // Subsequent foreground event does not re-trigger for the same deadline
  await act(async () => {
    services.clock.value = '2026-09-05T12:11:00.000Z';
    vi.setSystemTime(new Date(services.clock.value));
    foreground!('active');
  });
  expect(vibrateMock).toHaveBeenCalledTimes(1);
});
