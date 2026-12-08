import type { ExpoConfig } from 'expo/config';
import BRAND_CONFIG from './brand.json';

export function createAppConfig(
  env: Record<string, string | undefined> = process.env,
): ExpoConfig {
  if (
    env.EAS_BUILD_PROFILE === 'production' &&
    (!env.EXPO_PUBLIC_SUPABASE_URL?.startsWith('https://') ||
      !env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim())
  ) {
    throw new Error(
      'Production accounts require EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY in the EAS production environment.',
    );
  }

  const appleTeamId = env.APPLE_TEAM_ID?.trim() || undefined;

  return {
    ...BRAND_CONFIG,
    version: '1.0.0',
    icon: './assets/images/app-icon.png',
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    platforms: ['ios', 'android'],
    locales: {
      en: {
        ios: {
          NSPhotoLibraryUsageDescription:
            'Select photos and videos for your workouts and progress tracking.',
          NSCameraUsageDescription:
            'Scan food barcodes to add items to your nutrition diary.',
        },
      },
      fr: {
        ios: {
          NSPhotoLibraryUsageDescription:
            'Choisir des photos et vidéos pour vos séances et votre suivi de progression.',
          NSCameraUsageDescription:
            'Scanner les codes-barres des aliments pour les ajouter à votre journal nutritionnel.',
        },
      },
    },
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
          photosPermission:
            'Select photos and videos for your workouts. / Choisir des photos et vidéos pour vos séances.',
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
            'Scan food barcodes to add items to your diary. / Scanner les codes-barres des aliments pour les ajouter à votre journal.',
        },
      ],
    ],
    ios: {
      ...(appleTeamId ? { appleTeamId } : {}),
      infoPlist: {
        UIViewControllerBasedStatusBarAppearance: true,
        ITSAppUsesNonExemptEncryption: false,
      },
      privacyManifests: {
        NSPrivacyAccessedAPITypes: [
          {
            NSPrivacyAccessedAPIType:
              'NSPrivacyAccessedAPICategoryUserDefaults',
            NSPrivacyAccessedAPITypeReasons: ['CA92.1'],
          },
        ],
      },
      associatedDomains: ['applinks:gymtrack.app'],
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
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [
            {
              scheme: 'https',
              host: 'gymtrack.app',
              pathPrefix: '/',
            },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
  };
}

const config: ExpoConfig = createAppConfig();
export default config;
