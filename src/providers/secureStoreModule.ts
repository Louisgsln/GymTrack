// The shared auth provider also runs in Node and web environments where the
// native keychain is optional. Metro uses secureStoreModule.native.ts instead.
export function loadSecureStoreModule() {
  return import('expo-secure-store');
}
