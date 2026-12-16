import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import * as gps from '../src/features/running/runLocation';
import { RunTimer } from '../src/features/running/RunTimer';
import type { RunPlan } from '../src/features/running/runPlan';
import { usePreferences } from '../src/store/preferences';
import { renderedText } from './helpers/renderedText';

const { alert, vibrate } = vi.hoisted(() => ({
  alert: vi.fn(),
  vibrate: vi.fn(),
}));
let back: (() => boolean) | undefined;
let foreground: ((state: string) => void) | undefined;
vi.mock('react-native', () => ({
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  StyleSheet: { create: (styles: object) => styles },
  useColorScheme: () => 'dark',
  Platform: { OS: 'android' },
  Vibration: { vibrate },
  Alert: { alert },
  BackHandler: {
    addEventListener: (_: string, handler: () => boolean) => {
      back = handler;
      return {
        remove: () => {
          back = undefined;
        },
      };
    },
  },
  AppState: {
    addEventListener: (_: string, handler: (state: string) => void) => {
      foreground = handler;
      return {
        remove: () => {
          foreground = undefined;
        },
      };
    },
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

const plan: RunPlan = {
  id: '00000000-0000-4000-8000-000000000001',
  title: 'Piste',
  date: '2026-12-14',
  kind: 'interval',
  warmup: 5,
  repeats: 2,
  target: { seconds: 10 },
  recovery: 3,
  cooldown: 7,
  pace: 300,
};
let root: ReactTestRenderer;
const finish = vi.fn();
const discard = vi.fn();

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  usePreferences.setState({ hapticsEnabled: true });
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

async function mount(overrides: Partial<RunPlan> = {}, imperial = false) {
  await act(async () => {
    root = create(
      <RunTimer
        plan={{ ...plan, ...overrides }}
        unit={imperial ? 'mi' : 'km'}
        locale={imperial ? 'en' : 'fr'}
        onFinish={finish}
        onDiscard={discard}
      />,
    );
  });
}
const text = () => renderedText(root.root);
const elapsed = () =>
  renderedText(root.root.findByProps({ testID: 'run-timer-elapsed' }));
const goal = () =>
  renderedText(root.root.findByProps({ testID: 'run-timer-goal' }));
const tap = (label: string) =>
  act(async () => {
    root.root.findByProps({ accessibilityLabel: label }).props.onPress();
  });
const tick = (ms: number) =>
  act(async () => {
    vi.advanceTimersByTime(ms);
  });

it('keeps a free run open until manual finish, without a fake goal or paused time', async () => {
  await act(async () => {
    root = create(
      <RunTimer locale="fr" unit="km" onFinish={finish} onDiscard={discard} />,
    );
  });
  expect(text()).toContain('Sortie libre');
  expect(root.root.findAllByProps({ testID: 'run-timer-goal' })).toHaveLength(
    0,
  );
  expect(text()).not.toContain('Distance atteinte');
  vi.setSystemTime(3_600_000);
  await tick(2000);
  await tap('Pause');
  await tick(8000);
  expect(elapsed()).toBe('1:00:02');
  expect(finish).not.toHaveBeenCalled();
  await tap('Reprendre');
  await tick(3000);
  await tap('Terminer');
  expect(finish).toHaveBeenCalledExactlyOnceWith(3605);
  expect(vibrate).not.toHaveBeenCalled();
});

it('times each phase, skips the last recovery and waits for explicit finish', async () => {
  await mount();
  expect(text()).toContain('Échauffement');
  expect(text()).toContain('5:00 /km');
  expect(goal()).toBe('0:05');
  expect(vibrate).not.toHaveBeenCalled();
  await tick(5000);
  expect(text()).toContain('Répétition 1/2');
  expect(goal()).toBe('0:10');
  await tick(10000);
  expect(text()).toContain('Récupération');
  expect(goal()).toBe('0:03');
  await tick(3000);
  expect(text()).toContain('Répétition 2/2');
  await tick(10000);
  expect(text()).toContain('Retour au calme');
  expect(goal()).toBe('0:07');
  await tick(12000);
  expect(text()).toContain('Séance terminée');
  expect(vibrate).toHaveBeenCalledTimes(5);
  expect(elapsed()).toBe('0:35');
  expect(finish).not.toHaveBeenCalled();
  await tap('Terminer');
  await tap('Terminer');
  expect(finish).toHaveBeenCalledExactlyOnceWith(35);
});

it('excludes paused time and uses active time for manual advancement and early finish', async () => {
  await mount();
  await tick(1750);
  await tap('Pause');
  await tick(70000);
  expect(elapsed()).toBe('0:01');
  expect(goal()).toBe('0:04');
  await tap('Reprendre');
  await tick(500);
  await tap('Étape suivante');
  expect(goal()).toBe('0:10');
  await tick(3000);
  expect(goal()).toBe('0:07');
  await tap('Terminer');
  expect(finish).toHaveBeenCalledExactlyOnceWith(5);
});

it('catches up from wall time on foreground and respects disabled haptics', async () => {
  usePreferences.setState({ hapticsEnabled: false });
  await mount();
  await act(async () => {
    vi.setSystemTime(22000);
    foreground?.('active');
  });
  expect(elapsed()).toBe('0:22');
  expect(text()).toContain('Répétition 2/2');
  expect(goal()).toBe('0:06');
  expect(vibrate).not.toHaveBeenCalled();
});

it('waits for manual distance confirmation even after a large clock jump and shows imperial pace', async () => {
  await mount({ target: { meters: 1609.344 }, warmup: 0, cooldown: 0 }, true);
  expect(goal()).toBe('1.00 mi');
  expect(text()).toContain('8:03 /mi');
  expect(text()).toContain('No GPS');
  vi.setSystemTime(600000);
  await tick(1000);
  expect(text()).toContain('Rep 1/2');
  await tap('Distance reached');
  expect(goal()).toBe('0:03');
  await tick(3000);
  expect(text()).toContain('Rep 2/2');
  await tick(2000);
  await tap('Distance reached');
  expect(text()).toContain('Run complete');
  await tap('Finish');
  expect(finish).toHaveBeenCalledExactlyOnceWith(606);
});

it('protects back navigation and the close button with a destructive confirmation', async () => {
  await mount({ target: { meters: 400 }, warmup: 0 });
  expect(goal()).toBe('400 m');
  expect(back?.()).toBe(true);
  expect(alert).toHaveBeenCalledTimes(1);
  expect(discard).not.toHaveBeenCalled();
  await tap('Abandonner la sortie');
  expect(alert).toHaveBeenCalledTimes(2);
  expect(discard).not.toHaveBeenCalled();
  const buttons = alert.mock.calls[1]![2];
  expect(buttons[0].style).toBe('cancel');
  expect(buttons[1].style).toBe('destructive');
  buttons[1].onPress();
  expect(discard).toHaveBeenCalledTimes(1);
  expect(finish).not.toHaveBeenCalled();
});
it('excludes the permission prompt and cues one lap before starting recovery automatically', async () => {
  const remove = vi.fn();
  const watch = vi.spyOn(gps, 'watchRun').mockReturnValue(remove);
  await mount({
    warmup: 0,
    cooldown: 0,
    target: { meters: 1050 },
    recovery: 20,
  });
  const control = watch.mock.calls[0]![0];
  await tick(12000);
  expect(elapsed()).toBe('0:00');
  await act(async () => {
    control.onReady?.();
    control.onMode('foreground');
  });
  const sample = (sec: number) => ({
    latitude: (4 * sec * 180) / (Math.PI * 6371000),
    longitude: 0,
    accuracy: 3,
    timestamp: 12000 + sec * 1000,
    altitude: null,
    altitudeAccuracy: null,
  });
  vi.setSystemTime(262000);
  await act(async () =>
    control.onFixes(Array.from({ length: 26 }, (_, i) => sample(i * 10))),
  );
  expect(elapsed()).toBe('4:10');
  expect(goal()).toBe('50 m');
  expect(vibrate).toHaveBeenCalledOnce();
  expect(text()).not.toContain('Distance atteinte');
  vi.setSystemTime(277000);
  await act(async () => control.onFixes([sample(265)]));
  expect(text()).toContain('Récupération');
  expect(goal()).toBe('0:18');
  expect(vibrate).toHaveBeenCalledTimes(2);
  await tap('Pause');
  expect(remove).toHaveBeenCalledOnce();
  await tick(4000);
  expect(goal()).toBe('0:18');
  await tap('Terminer');
  expect(finish.mock.calls[0]![1].meters).toBeCloseTo(1060);
});
