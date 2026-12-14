import * as RN from 'react-native';
import { usePreferences } from '../store/preferences';
import { reportError } from './errors';

export type HapticKind = 'light' | 'medium' | 'success' | 'warning';

const ANDROID_PATTERNS: Record<HapticKind, number | number[]> = {
  light: 10,
  medium: 20,
  success: [0, 15, 45, 25],
  warning: [0, 25, 40, 25],
};

const IOS_PATTERNS: Record<HapticKind, number> = {
  light: 10,
  medium: 20,
  success: 30,
  warning: 40,
};

const REST_FINISHED_DOUBLE_PULSE_ANDROID = [0, 15, 45, 25];
const REST_FINISHED_DOUBLE_PULSE_IOS = [0, 30, 80, 30];

type WebAudioGainParam = {
  setValueAtTime(value: number, startTime: number): void;
  exponentialRampToValueAtTime(value: number, endTime: number): void;
};

type WebAudioOscillator = {
  type: string;
  frequency: { setValueAtTime(value: number, startTime: number): void };
  connect(destination: unknown): void;
  start(when?: number): void;
  stop(when?: number): void;
};

type WebAudioGainNode = {
  gain: WebAudioGainParam;
  connect(destination: unknown): void;
};

type WebAudioContextLike = {
  currentTime: number;
  destination: unknown;
  createOscillator(): WebAudioOscillator;
  createGain(): WebAudioGainNode;
  close?: () => Promise<void> | void;
};

type WebAudioContextCtor = new () => WebAudioContextLike;

function resolveAudioContextCtor(): WebAudioContextCtor | null {
  const root = globalThis as {
    AudioContext?: WebAudioContextCtor;
    webkitAudioContext?: WebAudioContextCtor;
  };
  return root.AudioContext ?? root.webkitAudioContext ?? null;
}

function getPlatformVibration() {
  const os =
    'Platform' in RN && RN.Platform && typeof RN.Platform.OS === 'string'
      ? RN.Platform.OS
      : undefined;
  const vibration =
    'Vibration' in RN &&
    RN.Vibration &&
    typeof RN.Vibration.vibrate === 'function'
      ? RN.Vibration
      : undefined;
  return { os, vibration };
}

/**
 * Triggers a light, safe haptic feedback on native iOS/Android devices.
 * Respects `usePreferences.getState().hapticsEnabled !== false` and safely no-ops
 * on Web, Node, or mocked test runtimes.
 */
export function triggerHaptic(kind: HapticKind = 'light'): void {
  const prefs = usePreferences.getState() as { hapticsEnabled?: boolean };
  if (prefs.hapticsEnabled === false) return;

  const { os, vibration } = getPlatformVibration();
  if (os !== 'ios' && os !== 'android') return;
  if (!vibration) return;

  const pattern =
    os === 'android' ? ANDROID_PATTERNS[kind] : IOS_PATTERNS[kind];
  try {
    vibration.vibrate(pattern);
  } catch (error) {
    reportError('haptics', error);
  }
}

/**
 * Plays a lightweight two-tone foreground chime when Web Audio is available.
 * Safely no-ops without crashing when no audio runtime is present.
 */
export function playRestFinishedChime(): boolean {
  const AudioCtx = resolveAudioContextCtor();
  if (!AudioCtx) return false;
  let ctx: WebAudioContextLike | null = null;
  try {
    ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes: [number, number, number][] = [
      [1046.5, now, 0.12],
      [1318.5, now + 0.13, 0.18],
    ];
    for (const [freq, start, duration] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.18, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.01);
    }
    if (typeof ctx.close === 'function') {
      const closingCtx = ctx;
      setTimeout(() => {
        try {
          void Promise.resolve(closingCtx.close?.()).catch(() => {});
        } catch {
          // ignore close errors
        }
      }, 450);
    }
    return true;
  } catch (error) {
    reportError('rest-chime', error);
    try {
      void Promise.resolve(ctx?.close?.()).catch(() => {});
    } catch {
      // ignore
    }
    return false;
  }
}

/**
 * Foreground rest-finished alert cue: distinct double-pulse vibration on native
 * devices plus an optional gentle audio chime when supported.
 */
export function triggerRestFinishedCue(options?: { soundEnabled?: boolean }): {
  vibrated: boolean;
  chimed: boolean;
} {
  const prefs = usePreferences.getState() as {
    hapticsEnabled?: boolean;
    restSoundEnabled?: boolean;
  };
  let vibrated = false;
  let chimed = false;

  if (prefs.hapticsEnabled !== false) {
    const { os, vibration } = getPlatformVibration();
    if ((os === 'ios' || os === 'android') && vibration) {
      const pattern =
        os === 'android'
          ? REST_FINISHED_DOUBLE_PULSE_ANDROID
          : REST_FINISHED_DOUBLE_PULSE_IOS;
      try {
        vibration.vibrate(pattern);
        vibrated = true;
      } catch (error) {
        reportError('haptics', error);
      }
    }
    if (options?.soundEnabled !== false && prefs.restSoundEnabled !== false) {
      chimed = playRestFinishedChime();
    }
  }

  return { vibrated, chimed };
}
