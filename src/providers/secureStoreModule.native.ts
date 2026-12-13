import type { ExpoSecureStoreModule } from './supabaseAuth';

export function loadSecureStoreModule(): ExpoSecureStoreModule {
  // Bundle with startup, but allow the caller to catch a missing native module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-secure-store') as ExpoSecureStoreModule;
}
