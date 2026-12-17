export type SystemColorScheme = 'light' | 'dark';

export type SystemColorSchemeResolver = () =>
  SystemColorScheme | null | undefined;

let systemColorSchemeResolver: SystemColorSchemeResolver | null = null;

/**
 * Register a runtime-specific system color-scheme reader (e.g. React Native's
 * `Appearance.getColorScheme`) without coupling Node/web callers to `react-native`
 * or eagerly pulling `webFonts.json` into the mobile startup path.
 */
export function setSystemColorSchemeResolver(
  resolver: SystemColorSchemeResolver | null,
): void {
  systemColorSchemeResolver = resolver;
}

export function getSystemColorScheme(): SystemColorScheme | null {
  try {
    const resolved = systemColorSchemeResolver?.();
    if (resolved === 'dark' || resolved === 'light') {
      return resolved;
    }
  } catch {
    // Ignore runtime errors and fall back to browser/light detection.
  }
  try {
    if (
      typeof globalThis.matchMedia === 'function' &&
      globalThis.matchMedia('(prefers-color-scheme: dark)').matches
    ) {
      return 'dark';
    }
  } catch {
    // Ignore non-browser environments where matchMedia is unavailable.
  }
  return null;
}
