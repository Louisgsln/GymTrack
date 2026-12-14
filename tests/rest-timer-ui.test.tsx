import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { router } from 'expo-router';
import Train from '../app/(tabs)/train';
import PreferencesScreen from '../app/preferences';
import { palettes } from '../src/theme/colors';
import { setup, startWithSet } from './helpers/database';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr } from '../src/i18n/messages';
import { triggerRestFinishedCue } from '../src/utils/haptics';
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
vi.mock('expo-router', () => ({
  router: { navigate: vi.fn(), canGoBack: () => false, replace: vi.fn() },
  useLocalSearchParams: () => ({ section: 'settings' }),
}));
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
  useWindowDimensions: () => ({
    width: 393,
    height: 852,
    scale: 3,
    fontScale: 1,
  }),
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
async function mount() {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <Train />
      </QueryClientProvider>,
    );
  });
  for (let attempt = 0; attempt < 30; attempt++) {
    await settle();
    if (
      button(fr.startRest)?.props.disabled === false ||
      button(fr.retryRestSettings)
    )
      return;
  }
  throw new Error('Rest controls did not finish loading');
}
const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);
const button = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label)!;
const field = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label)!;
const countdown = () => root!.root.findByProps({ testID: 'rest-countdown' });
const expectTime = (time: string) =>
  expect(renderedText(countdown())).toContain(time);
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

it('shows a read-only countdown and only the direct timer controls during a workout', async () => {
  const { set } = await startWithSet(services);
  await mount();
  const expectReadOnly = () => {
    expect(countdown().props.accessibilityRole).toBe('timer');
    expect(countdown().props.onPress).toBeUndefined();
    expect(button('Réglages du repos')).toBeUndefined();
    expect(button(fr.enableRestNotifications)).toBeUndefined();
    expect(button(fr.disableRestNotifications)).toBeUndefined();
  };
  expectReadOnly();
  expectTime('01:30');
  expect(button(fr.plus15)).toBeUndefined();
  expect(button(fr.minus15)).toBeUndefined();
  await tap(fr.startRest);
  expectReadOnly();
  expect(button(fr.startRest)).toBeUndefined();
  await tap(fr.plus15);
  expectTime('01:45');
  await tap(fr.minus15);
  expectTime('01:30');
  await tap(fr.skip);
  expect((await services.training.state()).active!.restEndsAt).toBeNull();
  expect((await services.training.state()).sets[0]).toEqual(set);
});
it('can retry loading the default duration directly from the workout', async () => {
  await startWithSet(services);
  await services.training.saveDefaultRestSeconds(60);
  vi.spyOn(services.restTimer, 'settings').mockRejectedValueOnce(
    new Error('LOAD_FAILED'),
  );
  await mount();
  expect(button(fr.startRest).props.disabled).toBe(true);
  await tap(fr.retryRestSettings);
  expectTime('01:00');
  await tap(fr.startRest);
  expectTime('01:00');
  expect(button(fr.retryRestSettings)).toBeUndefined();
});
it('keeps the blue footer stable and interactive before, during and after rest', async () => {
  await startWithSet(services);
  await mount();
  const bar = () => root!.root.findByProps({ testID: 'rest-timer-bar' });
  const idleHeight = bar().props.style.height;
  const expectStableBar = () => {
    const footer = bar();
    expect(footer.props.style).toMatchObject({
      height: idleHeight,
      backgroundColor: palettes.dark.primary,
    });
    const glass = footer.findByProps({ testID: 'rest-bar-glass' });
    expect(glass.props.pointerEvents).toBe('none');
  };
  expect(idleHeight).toBeGreaterThanOrEqual(44);
  expectStableBar();
  await tap(fr.startRest);
  expectTime('01:30');
  expectStableBar();
  await act(async () => {
    services.clock.value = '2026-09-05T12:02:00.000Z';
    vi.setSystemTime(new Date(services.clock.value));
    foreground!('active');
  });
  expect(text()).toContain(fr.restComplete);
  expectStableBar();
  await tap(fr.skip);
  expect(button(fr.startRest)).toBeDefined();
  expectStableBar();
});
it('drains the ring between ticks, catches up after a pause and stops requesting frames on skip', async () => {
  await startWithSet(services);
  await mount();
  const frames = new Map<number, FrameRequestCallback>();
  let id = 0;
  const start = Date.now();
  const drawAt = async (ms: number) => {
    services.clock.value = new Date(start + ms).toISOString();
    vi.setSystemTime(start + ms);
    const callbacks = Array.from(frames.values());
    frames.clear();
    await act(async () => callbacks.forEach((draw) => draw(ms)));
  };
  const elapsed = () => {
    const arc = root!.root.findByProps({ testID: 'rest-progress-arc' });
    return arc.props.strokeDashoffset / arc.props.strokeDasharray[0];
  };
  vi.stubGlobal('requestAnimationFrame', (draw: FrameRequestCallback) => {
    frames.set(++id, draw);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (key: number) => frames.delete(key));
  try {
    await tap(fr.startRest);
    for (const ms of [16, 32, 500, 875]) {
      await drawAt(ms);
      expectTime('01:30');
      expect(elapsed()).toBeCloseTo(ms / 90000, 7);
    }
    await drawAt(40250);
    expect(elapsed()).toBeCloseTo(40250 / 90000, 7);
    expect(frames.size).toBe(1);
    await tap(fr.plus15);
    await drawAt(41000);
    expect(elapsed()).toBeCloseTo(41000 / 105000, 7);
    await tap(fr.minus15);
    await drawAt(41250);
    expect(elapsed()).toBeCloseTo(41250 / 90000, 7);
    await tap(fr.skip);
    expect(frames.size).toBe(0);
  } finally {
    vi.unstubAllGlobals();
  }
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
  expectTime('00:50');
  const arc = root!.root.findByProps({ testID: 'rest-progress-arc' });
  expect(arc.props.strokeDashoffset / arc.props.strokeDasharray[0]).toBeCloseTo(
    40 / 90,
  );
  await act(async () => {
    services.clock.value = '2026-09-05T12:10:00.000Z';
    vi.setSystemTime(new Date(services.clock.value));
    foreground!('active');
  });
  expect(text()).toContain(fr.restComplete);
  expectTime('00:00');
  expect(
    root!.root.findAllByProps({ testID: 'rest-progress-arc' }),
  ).toHaveLength(0);
  expect((await services.training.state()).active!.restEndsAt).toBe(deadline);
  expect(button(fr.minus15).props.disabled).toBe(true);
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
  expectTime('01:45');
});

it('adjusts rest from the footer without reloading or disabling the focused set grid', async () => {
  await startWithSet(services);
  await mount();
  await tap(fr.startRest);
  const reps = field(fr.reps);
  await act(async () => reps.props.onFocus());
  // Keep the draft distinguishable from the persisted number after autosave.
  await type(fr.reps, '012');
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
  });
  await settle();
  const state = vi.spyOn(services.training, 'state');
  const command = services.restTimer.command.bind(services.restTimer);
  const adjust = vi.spyOn(services.restTimer, 'command');
  const expectStableGrid = () => {
    expect(field(fr.reps)).toBe(reps);
    expect(reps.props.value).toBe('012');
    expect(reps.props.style.borderColor).toBe(palettes.light.accent);
    expect(reps.props.editable).not.toBe(false);
    for (const label of [fr.complete, fr.addSet, fr.addExercise, fr.finish]) {
      expect(button(label).props.disabled, label).toBe(false);
    }
    expect(state).not.toHaveBeenCalled();
  };
  expectStableGrid();
  for (const [label, expected] of [
    [fr.plus15, '01:45'],
    [fr.minus15, '01:30'],
  ] as const) {
    const gate = Promise.withResolvers<void>();
    adjust.mockImplementationOnce(async (request) => {
      await gate.promise;
      return command(request);
    });
    try {
      await tap(label);
      expectStableGrid();
    } finally {
      await act(async () => gate.resolve());
      await settle();
    }
    expectTime(expected);
    expectStableGrid();
  }
});

it('blocks duplicate taps during a delayed timer adjustment', async () => {
  await startWithSet(services);
  await mount();
  await tap(fr.startRest);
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
  for (const label of [fr.plus15, fr.minus15, fr.skip])
    expect(button(label).props.disabled).toBe(true);
  await act(async () => release());
  await settle();
  expectTime('01:45');
});

it('does not deadlock timer controls when a command fails (P0 #3)', async () => {
  await startWithSet(services);
  await mount();
  vi.spyOn(services.restTimer, 'command').mockRejectedValueOnce(
    new Error('CMD_FAIL'),
  );
  await tap(fr.startRest);
  expect(button(fr.startRest).props.disabled).toBe(false);
  await tap(fr.startRest);
  expect(button(fr.plus15).props.disabled).toBe(false);
  expect((await services.training.state()).active!.restEndsAt).not.toBeNull();
});

it('uses the saved duration with accessible touch targets and keeps adjustments local to the current rest', async () => {
  await startWithSet(services);
  await services.training.saveDefaultRestSeconds(75);
  await mount();
  expectTime('01:15');
  expect((await services.training.state()).active!.restEndsAt).toBeNull();
  const expectTouchTarget = (label: string) =>
    expect(
      button(label).props.style({ pressed: false }).minHeight,
    ).toBeGreaterThanOrEqual(44);
  expectTouchTarget(fr.startRest);
  await tap(fr.startRest);
  expectTime('01:15');
  expect(countdown().props.accessibilityValue.text).toBe(`${fr.rest} · 01:15`);
  for (const label of [fr.minus15, fr.plus15, fr.skip])
    expectTouchTarget(label);
  await tap(fr.plus15);
  expectTime('01:30');
  await tap(fr.skip);
  expectTime('01:15');
  expect((await services.restTimer.settings()).seconds).toBe(75);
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

it('respects the active Orbit theme during an active workout and minimizes it without ending the session', async () => {
  usePreferences.setState({ theme: 'light' });
  const { workout } = await startWithSet(services);
  await mount();
  expect(nodes('SafeAreaView')[0]?.props.style.backgroundColor).toBe(
    palettes.light.background,
  );
  expect(usePreferences.getState().theme).toBe('light');
  const progress = nodes('View').find(
    (n) =>
      n.props.accessibilityRole === 'progressbar' &&
      n.props.accessibilityLabel === fr.completedSets,
  );
  expect(progress?.props.accessibilityValue).toEqual({
    min: 0,
    max: 1,
    now: 0,
  });
  await tap('Réduire la séance');
  expect(router.navigate).toHaveBeenCalledWith('/');
  expect((await services.training.state()).active?.id).toBe(workout.id);
});

it('exposes 1-tap rest presets (60s · 90s · 120s · 180s) in RestTimerBar and default rest in Preferences (P1-01)', async () => {
  await startWithSet(services);
  await mount();

  for (const preset of [60, 90, 120, 180]) {
    const chip = root!.root.findByProps({ testID: `rest-preset-${preset}` });
    expect(chip).toBeDefined();
    expect(
      chip.props.style({ pressed: false }).minHeight,
    ).toBeGreaterThanOrEqual(44);
  }

  // 1-tap 180s preset starts a 03:00 timer and persists 180s default
  await tap(`${fr.restPreset} 180s`);
  expectTime('03:00');
  expect((await services.restTimer.settings()).seconds).toBe(180);

  // Change default rest duration from PreferencesScreen
  await act(async () => root!.unmount());
  root = undefined;
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <PreferencesScreen />
      </QueryClientProvider>,
    );
  });
  await settle();
  const restRow = root!.root.findByProps({
    testID: 'preference-default-rest',
  });
  expect(renderedText(restRow)).toContain('03:00');
  await act(async () => restRow.props.onPress());
  await settle();
  const preset120 = root!.root.findByProps({
    testID: 'preference-rest-preset-120',
  });
  await act(async () => preset120.props.onPress());
  await settle();
  expect((await services.restTimer.settings()).seconds).toBe(120);
});

it('plays optional foreground audio chime and double-pulse vibration on rest completion (P3-03)', async () => {
  const oscStart = vi.fn();
  const oscStop = vi.fn();
  const ctxClose = vi.fn();
  class FakeAudioContext {
    currentTime = 1;
    destination = {};
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: oscStart,
        stop: oscStop,
      };
    }
    createGain() {
      return {
        gain: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
      };
    }
    close = ctxClose;
  }
  vi.stubGlobal('AudioContext', FakeAudioContext);
  try {
    await startWithSet(services);
    await mount();
    await tap(fr.startRest);
    vibrateMock.mockClear();
    oscStart.mockClear();

    await act(async () => {
      services.clock.value = '2026-09-05T12:10:00.000Z';
      vi.setSystemTime(new Date(services.clock.value));
      foreground!('active');
    });
    expect(vibrateMock).toHaveBeenCalledWith([0, 15, 45, 25]);
    expect(oscStart).toHaveBeenCalledTimes(2);
    expect(oscStop).toHaveBeenCalledTimes(2);

    // Direct cue option soundEnabled: false skips chime while still vibrating
    vibrateMock.mockClear();
    oscStart.mockClear();
    const mutedResult = triggerRestFinishedCue({ soundEnabled: false });
    expect(mutedResult).toEqual({ vibrated: true, chimed: false });
    expect(vibrateMock).toHaveBeenCalledWith([0, 15, 45, 25]);
    expect(oscStart).not.toHaveBeenCalled();

    // Disabling haptics suppresses both cues cleanly
    vibrateMock.mockClear();
    usePreferences.setState({ hapticsEnabled: false });
    expect(triggerRestFinishedCue()).toEqual({
      vibrated: false,
      chimed: false,
    });
    expect(vibrateMock).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
