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

/**
 * Triggers a light, safe haptic feedback on native iOS/Android devices.
 * Respects `usePreferences.getState().hapticsEnabled !== false` and safely no-ops
 * on Web, Node, or mocked test runtimes.
 */
export function triggerHaptic(kind: HapticKind = 'light'): void {
  const prefs = usePreferences.getState() as { hapticsEnabled?: boolean };
  if (prefs.hapticsEnabled === false) return;

  const os =
    'Platform' in RN && RN.Platform && typeof RN.Platform.OS === 'string'
      ? RN.Platform.OS
      : undefined;
  if (os !== 'ios' && os !== 'android') return;

  const vibration =
    'Vibration' in RN &&
    RN.Vibration &&
    typeof RN.Vibration.vibrate === 'function'
      ? RN.Vibration
      : undefined;
  if (!vibration) return;

  const pattern =
    os === 'android' ? ANDROID_PATTERNS[kind] : IOS_PATTERNS[kind];
  try {
    vibration.vibrate(pattern);
  } catch (error) {
    reportError('haptics', error);
  }
}
