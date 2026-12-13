import { vi } from 'vitest';
// Native player is supplied by the device. Playback tests provide their own player.
vi.mock('expo-video', () => ({}));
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
