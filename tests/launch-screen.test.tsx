import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { LaunchOverlay } from '../src/features/launch/LaunchOverlay.native';

let reducedMotion = false;
let windowSize = { width: 390, height: 844 };
const events = new Map<string, (event: { status: string }) => void>();
const player = {
  muted: false,
  loop: true,
  audioMixingMode: 'auto',
  status: 'loading',
  play: vi.fn(),
  addListener(name: string, handler: (event: { status: string }) => void) {
    events.set(name, handler);
    return { remove: () => events.delete(name) };
  },
};

vi.mock('../assets/launch/cime.mp4', () => ({ default: 42 }));
vi.mock('../src/i18n/useTranslation', () => ({
  useTranslation: () => () => 'Passer',
}));
vi.mock('expo-status-bar', () => ({ StatusBar: () => null }));
vi.mock('react-native-reanimated', () => ({
  useReducedMotion: () => reducedMotion,
}));
vi.mock('expo-video', () => ({
  VideoView: 'VideoView',
  useVideoPlayer(_source: number, setup: (value: typeof player) => void) {
    return React.useState(() => {
      setup(player);
      return player;
    })[0];
  },
}));
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: vi.fn() }) },
  Animated: {
    View: 'Layer',
    timing: (_value: number, { duration }: { duration: number }) => {
      let timeout: ReturnType<typeof setTimeout>;
      return {
        start(callback?: (result: { finished: boolean }) => void) {
          timeout = setTimeout(() => callback?.({ finished: true }), duration);
        },
        stop: () => clearTimeout(timeout),
      };
    },
  },
  View: 'View',
  Pressable: 'Pressable',
  StyleSheet: { create: (rules: unknown) => rules, absoluteFill: {} },
  useAnimatedValue: () => 1,
  useWindowDimensions: () => windowSize,
}));

let root: ReactTestRenderer | undefined;
const nodes = (type: string) =>
  root!.root.findAll((n) => n.type.toString() === type);
const firstFrame = () =>
  act(() => nodes('VideoView')[0]!.props.onFirstFrameRender());
const tick = (ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
  });
function render(ready: boolean) {
  act(() => {
    const overlay = <LaunchOverlay ready={ready} onLayout={vi.fn()} />;
    if (root) root.update(overlay);
    else root = create(overlay);
  });
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  player.play.mockClear();
  reducedMotion = false;
  windowSize = { width: 390, height: 844 };
});

afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  vi.useRealTimers();
});

it('plays once while the app loads and waits for navigation before fading away', () => {
  render(false);
  expect(player).toMatchObject({
    muted: true,
    loop: false,
    audioMixingMode: 'mixWithOthers',
  });
  expect(nodes('VideoView')[0]!.props).toMatchObject({
    contentFit: 'cover',
    nativeControls: false,
  });
  expect(nodes('Pressable')).toHaveLength(0);
  tick(1200);
  expect(player.play).not.toHaveBeenCalled();
  expect(nodes('View')).toHaveLength(1);
  firstFrame();
  expect(nodes('View')).toHaveLength(0);
  firstFrame();
  act(() => events.get('playToEnd')!({ status: 'idle' }));
  tick(3000);
  expect(nodes('VideoView')).toHaveLength(1);
  render(true);
  tick(200);
  render(true);
  expect(nodes('VideoView')).toHaveLength(0);
  expect(player.play).toHaveBeenCalledTimes(1);
  expect(events.size).toBe(0);
});

it('plays the full second of ice animation and fades directly into the ready app', () => {
  render(true);
  firstFrame();
  tick(1000);
  expect(nodes('VideoView')).toHaveLength(1);
  act(() => events.get('playToEnd')!({ status: 'idle' }));
  tick(100);
  expect(root!.toJSON()).toBeNull();
});

it('skips the player entirely with reduced motion enabled', () => {
  reducedMotion = true;
  render(false);
  render(true);
  expect(player.play).not.toHaveBeenCalled();
  expect(root!.toJSON()).toBeNull();
});

it('fits wide screens and lets a tap skip the intro once ready', () => {
  windowSize = { width: 1024, height: 1366 };
  render(true);
  firstFrame();
  expect(nodes('VideoView')[0]!.props.style.width).toBe(1024);
  act(() => nodes('Pressable')[0]!.props.onPress());
  tick(200);
  expect(root!.toJSON()).toBeNull();
});

it.each([
  [390, 844],
  [344, 900],
  [375, 667],
  [360, 800],
  [1024, 1366],
])('covers a %i × %i display without stretching the intro', (width, height) => {
  windowSize = { width, height };
  render(true);
  const frame = nodes('VideoView')[0]!.props.style;
  expect(frame.width / frame.height).toBeCloseTo(9 / 20);
  expect(frame.left).toBeLessThanOrEqual(0);
  expect(frame.top).toBeLessThanOrEqual(0);
  expect(frame.left + frame.width).toBeGreaterThanOrEqual(width);
  expect(frame.top + frame.height).toBeGreaterThanOrEqual(height);
  expect(frame.left + frame.width / 2).toBeCloseTo(width / 2);
  expect(frame.top + frame.height / 2).toBeCloseTo(height / 2);
  // The finished ribbon spans the central 82% of the video.
  expect(frame.width * 0.82).toBeLessThanOrEqual(width);
});

it('recenters the video when the native layer resizes', () => {
  render(true);
  const resize = (width: number, height: number) =>
    act(() =>
      nodes('Layer')[0]!.props.onLayout({
        nativeEvent: { layout: { width, height } },
      }),
    );
  resize(0, 0);
  resize(768, 1024);
  expect(nodes('VideoView')[0]!.props.style.width).toBe(768);
  resize(360, 800);
  const frame = nodes('VideoView')[0]!.props.style;
  expect(frame).toMatchObject({ width: 360, height: 800, top: 0, left: 0 });
});

it.each(['error', 'no first frame', 'stalled playback'])(
  'releases the overlay on %s',
  (failure) => {
    render(true);
    if (failure === 'error')
      act(() => events.get('statusChange')!({ status: 'error' }));
    if (failure === 'no first frame') tick(1200);
    if (failure === 'stalled playback') {
      firstFrame();
      tick(1000);
      expect(nodes('VideoView')).toHaveLength(1);
      tick(400);
    }
    tick(200);
    expect(root!.toJSON()).toBeNull();
  },
);
