import type { ExpoConfig } from 'expo/config';
import BRAND_CONFIG from './brand.json';

const gpsEn = 'Measure distance, pace and route during a run you start.';
const gpsFr =
  'Mesurer la distance, l’allure et le parcours pendant une sortie que vous démarrez.';
const lockedEn =
  'Continue measuring your run with the screen locked, until you pause or finish.';
const lockedFr =
  'Continuer à mesurer votre course écran verrouillé, jusqu’à la pause ou la fin de la sortie.';

const cameraEn =
  'Scan food barcodes or take photos of your meals and fitness progress.';
const cameraFr =
  'Scanner les codes-barres des aliments ou photographier vos repas et votre progression physique.';
const cameraPermission = `${cameraEn} / ${cameraFr}`;
const saveStoryEn = 'Save your workout graphics to Photos.';
const saveStoryFr = 'Enregistrer les visuels de vos séances dans Photos.';
const photosPermission =
  'Choose media for your profile, workouts and progress log. / Choisir des photos et vidéos pour votre profil, vos séances et votre suivi.';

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
    owner: 'louisgsln',
    version: '1.0.0',
    icon: './assets/images/cime-icon.png',
    orientation: 'portrait',
    userInterfaceStyle: 'automatic',
    platforms: ['ios', 'android'],
    extra: {
      androidRunMap: !!env.GOOGLE_MAPS_ANDROID_KEY?.trim(),
      eas: { projectId: '2e05b7e4-9b8b-4409-bca7-4f448d3be03e' },
    },
    locales: {
      en: {
        ios: {
          NSLocationWhenInUseUsageDescription: gpsEn,
          NSLocationAlwaysAndWhenInUseUsageDescription: lockedEn,
          NSHealthShareUsageDescription:
            'Allow Cime to read your daily steps for your activity log, including steps shared by Garmin Connect.',
          NSPhotoLibraryUsageDescription:
            'Choose a profile photo or add photos and videos to your workouts and progress log.',
          NSPhotoLibraryAddUsageDescription: saveStoryEn,
          NSCameraUsageDescription: cameraEn,
        },
      },
      fr: {
        ios: {
          NSLocationWhenInUseUsageDescription: gpsFr,
          NSLocationAlwaysAndWhenInUseUsageDescription: lockedFr,
          NSHealthShareUsageDescription:
            'Autorise Cime à lire tes pas quotidiens pour ton suivi d’activité, y compris les pas partagés par Garmin Connect.',
          NSPhotoLibraryUsageDescription:
            'Choisir une photo de profil ou ajouter des photos et vidéos à vos séances et à votre suivi de progression.',
          NSPhotoLibraryAddUsageDescription: saveStoryFr,
          NSCameraUsageDescription: cameraFr,
        },
      },
    },
    plugins: [
      'expo-router',
      'expo-font',
      // Match the ribbon's first frame so it only appears as it unfolds.
      [
        'expo-splash-screen',
        {
          backgroundColor: '#061A2A',
          // Keep the iOS storyboard's image constraints attached to a valid view.
          ios: { image: './assets/launch/transparent.png', imageWidth: 1 },
        },
      ],
      '@bacons/apple-targets',
      './plugins/with-companions',
      'expo-sqlite',
      'expo-secure-store',
      'expo-web-browser',
      'expo-localization',
      [
        'expo-location',
        {
          locationWhenInUsePermission: gpsEn + ' / ' + gpsFr,
          locationAlwaysAndWhenInUsePermission: lockedEn + ' / ' + lockedFr,
          locationAlwaysPermission: false,
          motionUsagePermission: false,
          isIosBackgroundLocationEnabled: true,
          isAndroidBackgroundLocationEnabled: true,
          isAndroidForegroundServiceEnabled: true,
        },
      ],
      [
        'react-native-maps',
        { androidGoogleMapsApiKey: env.GOOGLE_MAPS_ANDROID_KEY },
      ],

      'expo-status-bar',
      'expo-notifications',
      [
        'expo-image-picker',
        {
          photosPermission,
          // The picker and the scanner share one OS permission. Setting false
          // here also blocks expo-camera in standalone builds.
          cameraPermission,
          microphonePermission: false,
        },
      ],
      [
        'expo-media-library',
        {
          photosPermission,
          savePhotosPermission: `${saveStoryEn} / ${saveStoryFr}`,
          granularPermissions: [],
        },
      ],
      [
        'expo-video',
        { supportsBackgroundPlayback: false, supportsPictureInPicture: false },
      ],
      [
        'expo-camera',
        {
          cameraPermission,
          microphonePermission: false,
          recordAudioAndroid: false,
        },
      ],
      './plugins/with-android-release',
    ],
    ios: {
      icon: {
        light: './assets/images/cime-icon.png',
        dark: './assets/images/cime-icon-night.png',
      },
      ...(appleTeamId ? { appleTeamId } : {}),
      infoPlist: {
        NSHealthShareUsageDescription:
          'Allow Cime to read daily steps for your activity log. / Autorise Cime à lire tes pas pour ton suivi d’activité.',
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
        'com.apple.developer.healthkit': true,
        'com.apple.security.application-groups': ['group.app.gymtrack.mobile'],
      },
      bundleIdentifier: 'app.gymtrack.mobile',
      supportsTablet: true,
    },
    android: {
      adaptiveIcon: {
        foregroundImage: './assets/images/cime-foreground.png',
        backgroundImage: './assets/images/cime-background.png',
        monochromeImage: './assets/images/cime-monochrome.png',
        backgroundColor: '#061A2A',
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
