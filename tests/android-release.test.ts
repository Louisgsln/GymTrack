import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';

const require = createRequire(import.meta.url);

it('shrinks Android resources and preserves the barcode scanner without microphone access', () => {
  // Inspect the combined plugin output. A later plugin can silently remove a
  // permission declared by another one, even if app.config.ts looks correct.
  const output = execFileSync(
    process.execPath,
    [
      resolve('node_modules/expo/bin/cli'),
      'config',
      '--type',
      'introspect',
      '--json',
    ],
    {
      encoding: 'utf8',
      env: { ...process.env, EXPO_NO_DOTENV: '1', EXPO_NO_TELEMETRY: '1' },
    },
  );
  const { android, ios } = JSON.parse(output)._internal.modResults;
  const { manifest } = android.manifest;
  const permissions: { $: Record<string, string> }[] =
    manifest['uses-permission'];
  const enabled = permissions
    .filter(({ $ }) => $['tools:node'] !== 'remove')
    .map(({ $ }) => $['android:name']);
  expect(enabled).toContain('android.permission.CAMERA');
  expect(enabled).toContain('android.permission.ACCESS_FINE_LOCATION');
  expect(enabled).toContain('android.permission.ACCESS_BACKGROUND_LOCATION');
  expect(enabled).toContain('android.permission.FOREGROUND_SERVICE_LOCATION');
  expect(ios.infoPlist.UIBackgroundModes).toContain('location');
  expect(ios.infoPlist.NSLocationWhenInUseUsageDescription).toContain('allure');
  expect(ios.infoPlist.NSLocationAlwaysAndWhenInUseUsageDescription).toContain(
    'verrouillé',
  );
  expect(enabled).not.toContain('android.permission.RECORD_AUDIO');
  expect(enabled).not.toContain('android.permission.SYSTEM_ALERT_WINDOW');
  expect(ios.infoPlist.NSCameraUsageDescription).toBeTruthy();
  expect(ios.infoPlist.NSMicrophoneUsageDescription).toBeUndefined();
  expect(ios.infoPlist.NSPhotoLibraryUsageDescription).toBeTruthy();
  expect(ios.infoPlist.NSPhotoLibraryAddUsageDescription).toBeTruthy();
  expect(enabled).not.toContain('android.permission.READ_MEDIA_IMAGES');
  expect(enabled).not.toContain('android.permission.READ_MEDIA_VIDEO');
  expect(enabled).not.toContain('android.permission.READ_MEDIA_AUDIO');

  // The resource shrinker follows native references in manifests and styles.
  expect(manifest.$['xmlns:tools']).toBe('http://schemas.android.com/tools');
  expect(manifest['uses-sdk']).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        $: expect.objectContaining({
          'tools:overrideLibrary': expect.stringContaining(
            'androidx.health.connect.client',
          ),
        }),
      }),
    ]),
  );
  expect(manifest.application[0].$['android:icon']).toMatch(/^@mipmap\//);
  expect(android.styles.resources.style).toContainEqual(
    expect.objectContaining({
      item: expect.arrayContaining([
        expect.objectContaining({ _: '@drawable/splashscreen_logo' }),
      ]),
    }),
  );
  const props: { key?: string; value?: string }[] = android.gradleProperties;
  const scanner = 'expo.camera.barcode-scanner-enabled';
  expect(props.find((prop) => prop.key === scanner)?.value).not.toBe('false');
  expect(ios.podfileProperties?.[scanner]).not.toBe('false');
  for (const [key, value] of Object.entries({
    'android.enableMinifyInReleaseBuilds': 'true',
    'android.enableShrinkResourcesInReleaseBuilds': 'true',
    'expo.gif.enabled': 'false',
  })) {
    expect(props.filter((p) => p.key === key).map((p) => p.value)).toEqual([
      value,
    ]);
  }
}, 30_000);

it('merges Health Connect overrideLibrary idempotently while preserving existing uses-sdk attributes', async () => {
  const withAndroidRelease = require('../plugins/with-android-release') as (
    config: Record<string, unknown>,
  ) => {
    mods: {
      android: {
        manifest: (mod: {
          modResults: { manifest: Record<string, unknown> };
        }) => Promise<{ modResults: { manifest: Record<string, unknown> } }>;
      };
    };
  };

  const applyManifest = withAndroidRelease({}).mods.android.manifest;
  const manifest = {
    $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
    'uses-sdk': [
      {
        $: {
          'android:minSdkVersion': '24',
          'tools:overrideLibrary': 'com.example.existing',
        },
      },
    ],
    'uses-permission': [],
  };

  await applyManifest({ modResults: { manifest } });
  await applyManifest({ modResults: { manifest } });

  expect(manifest.$).toEqual({
    'xmlns:android': 'http://schemas.android.com/apk/res/android',
    'xmlns:tools': 'http://schemas.android.com/tools',
  });
  expect(manifest['uses-sdk']).toEqual([
    {
      $: {
        'android:minSdkVersion': '24',
        'tools:overrideLibrary':
          'com.example.existing,androidx.health.connect.client',
      },
    },
  ]);
});
