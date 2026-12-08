import type { ExpoConfig } from 'expo/config';
import BRAND_CONFIG from './brand.json';
if (
  process.env.EAS_BUILD_PROFILE === 'production' &&
  (!process.env.EXPO_PUBLIC_SUPABASE_URL?.startsWith('https://') ||
    !process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim())
) {
  throw new Error(
    'Production accounts require EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in the EAS production environment.',
  );
}
const config: ExpoConfig = {
  ...BRAND_CONFIG,
  version: '0.1.0',
  icon: './assets/images/app-icon.png',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  platforms: ['ios', 'android'],
  plugins: [
    'expo-router',
    'expo-font',
    [
      'expo-splash-screen',
      {
        backgroundColor: '#F5F4F0',
        image: './assets/images/brand-mark.png',
        imageWidth: 184,
        dark: {
          backgroundColor: '#222B2B',
          image: './assets/images/brand-mark-dark.png',
        },
      },
    ],
    '@bacons/apple-targets',
    './plugins/with-companions',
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
  ios: {
    appleTeamId: process.env.APPLE_TEAM_ID,
    infoPlist: { UIViewControllerBasedStatusBarAppearance: true },
    entitlements: {
      'com.apple.security.application-groups': ['group.app.gymtrack.mobile'],
    },
    bundleIdentifier: 'app.gymtrack.mobile',
    supportsTablet: true,
  },
  android: {
    adaptiveIcon: {
      foregroundImage: './assets/images/brand-mark.png',
      monochromeImage: './assets/images/brand-mark.png',
      backgroundColor: '#F5F4F0',
    },
    package: 'app.gymtrack.mobile',
    permissions: ['android.permission.SCHEDULE_EXACT_ALARM'],
  },
};
export default config;
