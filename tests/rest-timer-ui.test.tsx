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
  PanResponder: {
    create: (config: object) => ({ panHandlers: { panConfig: config } }),
  },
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
    theme: 'light',
    weightUnit: 'kg',
    effort: 'OFF',
    ...({ hapticsEnabled: true, restSoundEnabled: true } as object),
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
      button(fr.retryRestSettings) ||
      (client.isFetching() === 0 &&
        nodes('Pressable').some((node) =>
          node.props.testID?.startsWith('exercise-rest-'),
        ))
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
const exerciseRest = (itemId: string) =>
  root!.root.findByProps({ testID: `exercise-rest-${itemId}` });
const bar = () => root!.root.findByProps({ testID: 'rest-timer-bar' });
const countdown = () => root!.root.findByProps({ testID: 'rest-countdown' });
function expectNoTimer() {
  for (const testID of [
    'rest-timer-footer',
    'rest-timer-bar',
    'rest-countdown',
  ])
    expect(root!.root.findAllByProps({ testID })).toHaveLength(0);
  for (const label of [fr.startRest, fr.minus15, fr.plus15, fr.skip])
    expect(button(label)).toBeUndefined();
}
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
async function prepareSet() {
  const { item, set } = await startWithSet(services);
  await services.training.updateSet(set.id, { weightKg: 20, reps: 8 });
  return { item, set };
}
async function startRest() {
  const { set } = await prepareSet();
  await services.training.completeSet(set.id, true);
}
async function resumeAt(time: string) {
  await act(async () => {
    services.clock.value = time;
    vi.setSystemTime(new Date(time));
    foreground!('active');
  });
}

it('shows the countdown only after completing a set and hides it on skip', async () => {
  const { item } = await prepareSet();
  await mount();
  expectNoTimer();
  expect(renderedText(exerciseRest(item.id))).toContain('01:30');
  await tap(fr.complete);
  const completed = (await services.training.state()).sets[0];
  expect(completed?.completedAt).toBeTruthy();
  expectTime('01:30');
  expect(countdown().props.accessibilityRole).toBe('timer');
  expect(countdown().props.onPress).toBeUndefined();
  expect(button('Réglages du repos')).toBeUndefined();
  expect(button(fr.enableRestNotifications)).toBeUndefined();
  expect(button(fr.disableRestNotifications)).toBeUndefined();
  expect(
    root!.root.findAllByProps({ testID: 'rest-timer-presets' }),
  ).toHaveLength(0);
  for (const seconds of [60, 90, 120, 180]) {
    expect(
      nodes('Pressable').some((n) => renderedText(n) === `${seconds}s`),
    ).toBe(false);
  }
  expect(button(fr.startRest)).toBeUndefined();
  await tap(fr.plus15);
  expectTime('01:45');
  await tap(fr.minus15);
  expectTime('01:30');
  await tap(fr.skip);
  expectNoTimer();
  expect((await services.training.state()).active!.restEndsAt).toBeNull();
  expect((await services.training.state()).sets[0]).toEqual(completed);
});
it('can start a one-off rest from the exercise without changing saved durations', async () => {
  const { item } = await prepareSet();
  await mount();
  await act(async () => exerciseRest(item.id).props.onPress());
  await tap(fr.customRest);
  await type(fr.restSeconds, '105');
  await tap(fr.startRest);
  expectTime('01:45');
  expect(renderedText(exerciseRest(item.id))).toContain('01:30');
  expect(await services.restTimer.exerciseDefault()).toBeNull();
  await tap(fr.skip);
  expectNoTimer();
});
it('can retry loading the default duration directly from the workout', async () => {
  const { item } = await prepareSet();
  await services.training.saveDefaultRestSeconds(60);
  vi.spyOn(services.restTimer, 'exerciseDefault').mockRejectedValueOnce(
    new Error('LOAD_FAILED'),
  );
  await mount();
  expectNoTimer();
  await tap(fr.retryRestSettings);
  expect(button(fr.retryRestSettings)).toBeUndefined();
  expect(renderedText(exerciseRest(item.id))).toContain('01:00');
  await tap(fr.complete);
  expectTime('01:00');
});
it('shows brief completion feedback on the themed bar then hides it', async () => {
  await startRest();
  await mount();
  expect(bar().props.style.minHeight).toBeGreaterThanOrEqual(44);
  expect(bar().props.style.backgroundColor).toBe(palettes.light.surface);
  await resumeAt('2026-09-05T12:01:30.000Z');
  expect(text()).toContain(fr.restComplete);
  expect(countdown().props.accessibilityValue.text).toBe(fr.restComplete);
  await resumeAt('2026-09-05T12:01:32.100Z');
  expectNoTimer();
  expect(text()).not.toContain(fr.restComplete);
});
it('does not show a countdown or play a cue when opening an already expired rest', async () => {
  await startRest();
  services.clock.value = '2026-09-05T12:10:00.000Z';
  vi.setSystemTime(new Date(services.clock.value));
  await mount();
  expectNoTimer();
  await resumeAt('2026-09-05T12:11:00.000Z');
  expectNoTimer();
  expect(text()).not.toContain(fr.restComplete);
  expect(vibrateMock).not.toHaveBeenCalled();
});
it('drains the ring between ticks, catches up after a pause and stops requesting frames on skip', async () => {
  await prepareSet();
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
    await tap(fr.complete);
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
  await startRest();
  await mount();
  const deadline = (await services.training.state()).active!.restEndsAt;
  await resumeAt('2026-09-05T12:00:40.000Z');
  expectTime('00:50');
  const arc = root!.root.findByProps({ testID: 'rest-progress-arc' });
  expect(arc.props.strokeDashoffset / arc.props.strokeDasharray[0]).toBeCloseTo(
    40 / 90,
  );
  await resumeAt('2026-09-05T12:10:00.000Z');
  expect(text()).toContain(fr.restComplete);
  expectTime('00:00');
  expect(
    root!.root.findAllByProps({ testID: 'rest-progress-arc' }),
  ).toHaveLength(0);
  expect((await services.training.state()).active!.restEndsAt).toBe(deadline);
  expect(button(fr.minus15).props.disabled).toBe(true);
});
it('retries a lost command acknowledgement without adding another 15 seconds', async () => {
  await startRest();
  await mount();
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
  const { item } = await startWithSet(services);
  const second = await services.training.addSet(item.id);
  await services.training.updateSet(second.id, { weightKg: 20, reps: 8 });
  await services.training.completeSet(second.id, true);
  await mount();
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
  await startRest();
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
  for (const label of [fr.plus15, fr.minus15, fr.skip])
    expect(button(label).props.disabled).toBe(true);
  await act(async () => release());
  await settle();
  expectTime('01:45');
});

it('does not deadlock timer controls when a command fails (P0 #3)', async () => {
  await startRest();
  await mount();
  vi.spyOn(services.restTimer, 'command').mockRejectedValueOnce(
    new Error('CMD_FAIL'),
  );
  await tap(fr.plus15);
  expectTime('01:30');
  expect(button(fr.plus15).props.disabled).toBe(false);
  await tap(fr.plus15);
  expectTime('01:45');
});

it('uses the saved duration with accessible touch targets and keeps adjustments local to the current rest', async () => {
  const { item } = await prepareSet();
  await services.training.saveDefaultRestSeconds(75);
  await mount();
  expect(renderedText(exerciseRest(item.id))).toContain('01:15');
  expect((await services.training.state()).active!.restEndsAt).toBeNull();
  const expectTouchTarget = (label: string) =>
    expect(
      button(label).props.style({ pressed: false }).minHeight,
    ).toBeGreaterThanOrEqual(44);
  await tap(fr.complete);
  expectTime('01:15');
  expect(countdown().props.accessibilityValue.text).toBe(`${fr.rest} · 01:15`);
  for (const label of [fr.minus15, fr.plus15, fr.skip])
    expectTouchTarget(label);
  await tap(fr.plus15);
  expectTime('01:30');
  await tap(fr.skip);
  expectNoTimer();
  expect(renderedText(exerciseRest(item.id))).toContain('01:15');
  expect(await services.restTimer.exerciseDefault()).toBe(75);
});

it('triggers light haptic on ±15s adjustments and success haptic once when rest finishes', async () => {
  await startRest();
  await mount();
  vibrateMock.mockClear();

  await tap(fr.plus15);
  expect(vibrateMock).toHaveBeenCalledWith(10);
  vibrateMock.mockClear();

  await tap(fr.minus15);
  expect(vibrateMock).toHaveBeenCalledWith(10);
  vibrateMock.mockClear();

  // Advancing past deadline fires success haptic once
  await resumeAt('2026-09-05T12:10:00.000Z');
  expect(vibrateMock).toHaveBeenCalledWith([0, 15, 45, 25]);
  expect(vibrateMock).toHaveBeenCalledTimes(1);

  // Subsequent foreground event does not re-trigger for the same deadline
  await resumeAt('2026-09-05T12:11:00.000Z');
  expectNoTimer();
  expect(vibrateMock).toHaveBeenCalledTimes(1);
});

it('respects the active Cime theme during an active workout and minimizes it without ending the session', async () => {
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

it('pulls the workout down to Home without ending it or changing its running rest', async () => {
  await startRest();
  await mount();
  const { active, sets } = await services.training.state();
  expect(active?.restEndsAt).toBeTruthy();
  vi.mocked(router.navigate).mockClear();
  const pan = root!.root.findByProps({ testID: 'workout-pull' }).props
    .panConfig;
  const drag = { dx: 4, dy: 110, vy: 0.3, numberActiveTouches: 1 };
  expect(pan.onMoveShouldSetPanResponderCapture({}, drag)).toBe(true);
  expect(pan.onMoveShouldSetPanResponderCapture({}, { ...drag, dy: -45 })).toBe(
    false,
  );
  await act(async () => pan.onPanResponderRelease({}, { ...drag, dy: 30 }));
  expect(router.navigate).not.toHaveBeenCalled();
  await act(async () => pan.onPanResponderRelease({}, drag));
  expect(router.navigate).toHaveBeenCalledExactlyOnceWith('/');
  expect(await services.training.state()).toMatchObject({ active, sets });
});

it('uses the default rest set in Preferences when completing a set', async () => {
  const { item } = await prepareSet();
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
  expect(renderedText(restRow)).toContain('01:30');
  await act(async () => restRow.props.onPress());
  await settle();
  const preset120 = root!.root.findByProps({
    testID: 'preference-rest-preset-120',
  });
  await act(async () => preset120.props.onPress());
  await settle();
  expect(await services.restTimer.exerciseDefault()).toBe(120);
  await act(async () => root!.unmount());
  root = undefined;
  await mount();
  expectNoTimer();
  expect(renderedText(exerciseRest(item.id))).toContain('02:00');
  await tap(fr.complete);
  expectTime('02:00');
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
    await startRest();
    await mount();
    vibrateMock.mockClear();
    oscStart.mockClear();

    await resumeAt('2026-09-05T12:10:00.000Z');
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

    // Disabling haptics suppresses vibration while preserving the independent rest chime
    vibrateMock.mockClear();
    oscStart.mockClear();
    usePreferences.setState({ hapticsEnabled: false });
    expect(triggerRestFinishedCue()).toEqual({
      vibrated: false,
      chimed: true,
    });
    expect(vibrateMock).not.toHaveBeenCalled();
    expect(oscStart).toHaveBeenCalledTimes(2);

    // Disabling both haptics and rest sound suppresses both cues cleanly
    vibrateMock.mockClear();
    oscStart.mockClear();
    usePreferences.setState({
      ...({ hapticsEnabled: false, restSoundEnabled: false } as object),
    });
    expect(triggerRestFinishedCue()).toEqual({
      vibrated: false,
      chimed: false,
    });
    expect(vibrateMock).not.toHaveBeenCalled();
    expect(oscStart).not.toHaveBeenCalled();
  } finally {
    usePreferences.setState({
      ...({ hapticsEnabled: true, restSoundEnabled: true } as object),
    });
    vi.unstubAllGlobals();
  }
});
