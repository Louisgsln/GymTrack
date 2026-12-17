const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const TOOLS_NAMESPACE = 'http://schemas.android.com/tools';
const HEALTH_CONNECT_CLIENT = 'androidx.health.connect.client';

// Expo's export:embed writes res/raw/keep.xml for Metro assets, including
// the videos and thumbnails looked up by name. Native widgets and splash
// resources are referenced directly from the manifest, XML or Kotlin.
const withReleaseSize =
  AndroidConfig.BuildProperties.createBuildGradlePropsConfigPlugin(
    [
      {
        propName: 'android.enableMinifyInReleaseBuilds',
        propValueGetter: () => 'true',
      },
      {
        propName: 'android.enableShrinkResourcesInReleaseBuilds',
        propValueGetter: () => 'true',
      },
      // Cime demos use MP4. Keep WebP support for imported photos.
      { propName: 'expo.gif.enabled', propValueGetter: () => 'false' },
    ],
    'withReleaseSize',
  );

module.exports = function withAndroidRelease(config) {
  return withAndroidManifest(withReleaseSize(config), (mod) => {
    const manifest = mod.modResults.manifest;
    // Older prebuilds still contain the picker's explicit removal directive.
    // Expo treats it as an existing permission and won't replace it on its own.
    const camera = 'android.permission.CAMERA';
    const permissions = manifest['uses-permission'] ?? [];
    // The development overlay is already declared by the debug variants.
    manifest['uses-permission'] = permissions.filter(
      ({ $ }) => $['android:name'] !== 'android.permission.SYSTEM_ALERT_WINDOW',
    );
    if (mod.android?.permissions?.includes(camera)) {
      for (const { $ } of permissions) {
        if ($['android:name'] === camera && $['tools:node'] === 'remove') {
          delete $['tools:node'];
        }
      }
    }

    // androidx.health.connect:connect-client:1.1.0 declares minSdk 26 while
    // Expo SDK 58 defaults to minSdk 24. Manifest merger does not propagate
    // tools:overrideLibrary from library modules to the app manifest.
    manifest.$ = {
      ...manifest.$,
      'xmlns:tools': manifest.$?.['xmlns:tools'] || TOOLS_NAMESPACE,
    };
    const usesSdkList = Array.isArray(manifest['uses-sdk'])
      ? manifest['uses-sdk']
      : [];
    const usesSdk = usesSdkList[0] ?? { $: {} };
    usesSdk.$ = usesSdk.$ ?? {};
    const overrides = (usesSdk.$['tools:overrideLibrary'] ?? '')
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    if (!overrides.includes(HEALTH_CONNECT_CLIENT)) {
      overrides.push(HEALTH_CONNECT_CLIENT);
    }
    usesSdk.$['tools:overrideLibrary'] = overrides.join(',');
    manifest['uses-sdk'] =
      usesSdkList.length > 0 ? [usesSdk, ...usesSdkList.slice(1)] : [usesSdk];

    return mod;
  });
};
