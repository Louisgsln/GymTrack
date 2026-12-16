import { vi } from 'vitest';
// Native player is supplied by the device. Playback tests provide their own player.
vi.mock('expo-video', () => ({}));
vi.mock('expo', () => ({ isRunningInExpoGo: () => true }));
vi.mock('expo-constants', () => ({
  default: { executionEnvironment: 'storeClient' },
}));
vi.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: async () => ({
    granted: false,
    canAskAgain: false,
  }),
}));
vi.mock('expo-task-manager', () => ({ defineTask: () => {} }));
vi.mock('expo-keep-awake', () => ({ useKeepAwake: () => {} }));
vi.mock('react-native-maps', () => ({
  default: 'MapView',
  Polyline: 'Polyline',
  Marker: 'Marker',
}));
vi.mock('expo-media-library', () => ({}));
vi.mock('expo-sharing', () => ({}));
vi.mock('react-native-svg', () => ({
  default: 'Svg',
  SvgXml: 'SvgXml',
  Circle: 'Circle',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  Stop: 'Stop',
  G: 'G',
  Path: 'Path',
}));
