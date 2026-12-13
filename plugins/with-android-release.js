const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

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
      // Orbit demos use MP4. Keep WebP support for imported photos.
      { propName: 'expo.gif.enabled', propValueGetter: () => 'false' },
    ],
    'withReleaseSize',
  );

module.exports = function withAndroidRelease(config) {
  return withAndroidManifest(withReleaseSize(config), (mod) => {
    // Older prebuilds still contain the picker's explicit removal directive.
    // Expo treats it as an existing permission and won't replace it on its own.
    const camera = 'android.permission.CAMERA';
    const permissions = mod.modResults.manifest['uses-permission'] ?? [];
    // The development overlay is already declared by the debug variants.
    mod.modResults.manifest['uses-permission'] = permissions.filter(
      ({ $ }) => $['android:name'] !== 'android.permission.SYSTEM_ALERT_WINDOW',
    );
    if (mod.android?.permissions?.includes(camera)) {
      for (const { $ } of permissions) {
        if ($['android:name'] === camera && $['tools:node'] === 'remove') {
          delete $['tools:node'];
        }
      }
    }
    return mod;
  });
};
