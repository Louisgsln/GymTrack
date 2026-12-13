// Metro includes the native camera in the main bundle. Resolve it only when
// the scanner opens so a missing native module cannot break the diary.
export function loadCameraRuntime(): typeof import('expo-camera') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-camera') as typeof import('expo-camera');
}
