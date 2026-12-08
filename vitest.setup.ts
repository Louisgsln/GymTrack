import { vi } from 'vitest';
vi.mock('react-native-svg', () => ({
  default: 'Svg',
  SvgXml: 'SvgXml',
  Circle: 'Circle',
  G: 'G',
  Path: 'Path',
}));
