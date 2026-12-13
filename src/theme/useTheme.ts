import {
  createContext,
  createElement,
  useContext,
  type PropsWithChildren,
} from 'react';
import { useColorScheme } from 'react-native';
import { usePreferences } from '../store/preferences';
import { palettes } from './colors';

type Mode = keyof typeof palettes;
const ThemeContext = createContext<Mode | undefined>(undefined);

/** Scope a session's appearance without changing the saved preference or system UI. */
export function ThemeOverride({
  mode,
  children,
}: PropsWithChildren<{ mode: Mode }>) {
  return createElement(ThemeContext.Provider, { value: mode }, children);
}

export function useTheme() {
  const local = useContext(ThemeContext);
  const preference = usePreferences((s) => s.theme);
  const system = useColorScheme();
  const mode =
    preference === 'system'
      ? system === 'dark'
        ? 'dark'
        : 'light'
      : preference;
  return palettes[local ?? mode];
}
