import type { ExpoConfig } from 'expo/config';
import BRAND_CONFIG from './brand.json';
const config: ExpoConfig = {
  ...BRAND_CONFIG,
  version: '0.1.0',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  platforms: ['ios', 'android'],
  plugins: [
    'expo-router',
    'expo-sqlite',
    'expo-secure-store',
    'expo-localization',
    'expo-status-bar',
    'expo-notifications',
    [
      'expo-image-picker',
      {
        photosPermission: 'Choisir des photos et vidéos pour vos séances.',
        cameraPermission: false,
        microphonePermission: false,
      },
    ],
    [
      'expo-video',
      { supportsBackgroundPlayback: false, supportsPictureInPicture: false },
    ],
    [
      'expo-camera',
      {
        cameraPermission:
          'Scanner les codes-barres des aliments pour les ajouter à votre journal.',
      },
    ],
  ],
  ios: { bundleIdentifier: 'app.gymtrack.mobile', supportsTablet: true },
  android: {
    package: 'app.gymtrack.mobile',
    permissions: ['android.permission.SCHEDULE_EXACT_ALARM'],
  },
};
export default config;
