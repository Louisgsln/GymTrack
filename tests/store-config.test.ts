import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import appConfig, { createAppConfig } from '../app.config';

const REPO_ROOT = resolve(process.cwd());

describe('App Store & Google Play / Wear OS store compliance configuration', () => {
  it('displays Cime across the app, watches and widgets while keeping the existing installation identity', () => {
    expect(appConfig.name).toBe('Cime');
    expect(appConfig.icon).toBe('./assets/images/cime-icon.png');
    expect(appConfig.ios?.icon).toEqual({
      light: appConfig.icon,
      dark: './assets/images/cime-icon-night.png',
    });
    expect(appConfig.android?.adaptiveIcon).toMatchObject({
      foregroundImage: './assets/images/cime-foreground.png',
      backgroundImage: './assets/images/cime-background.png',
      monochromeImage: './assets/images/cime-monochrome.png',
    });
    expect(appConfig.plugins).toContainEqual([
      'expo-splash-screen',
      {
        backgroundColor: '#061A2A',
        ios: { image: './assets/launch/transparent.png', imageWidth: 1 },
      },
    ]);
    expect(appConfig.ios?.bundleIdentifier).toBe('app.gymtrack.mobile');
    expect(appConfig.android?.package).toBe('app.gymtrack.mobile');
    expect(appConfig.scheme).toBe('gymtrack');
    const read = (file: string) =>
      readFileSync(resolve(REPO_ROOT, file), 'utf8');
    const workflow = read('.github/workflows/native-build.yml');
    expect(workflow).toContain(
      `ios/${appConfig.name}.xcworkspace -scheme ${appConfig.name} `,
    );
    expect(workflow).toContain(`Release-iphonesimulator/${appConfig.name}.app`);
    for (const target of ['GymTrackWatch', 'GymTrackWidgets']) {
      const config = JSON.parse(
        read(`targets/${target}/expo-target.config.json`),
      );
      expect(config.displayName).toBe(appConfig.name);
    }
    expect(read('wear/src/main/AndroidManifest.xml')).toContain(
      `android:label="${appConfig.name}"`,
    );
    for (const values of ['values', 'values-fr']) {
      const strings = read(
        `modules/gymtrack-companions/android/src/main/res/${values}/strings.xml`,
      );
      for (const widget of ['energy', 'water', 'streak', 'actions']) {
        expect(strings).toContain(`name="gym_${widget}">${appConfig.name} · `);
      }
    }
  });

  it('declares iOS Privacy Manifest for UserDefaults App Group (CA92.1) and export compliance', () => {
    expect(appConfig.ios?.infoPlist?.ITSAppUsesNonExemptEncryption).toBe(false);
    expect(
      appConfig.ios?.entitlements?.['com.apple.security.application-groups'],
    ).toContain('group.app.gymtrack.mobile');

    const accessedApis =
      appConfig.ios?.privacyManifests?.NSPrivacyAccessedAPITypes ?? [];
    expect(accessedApis).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          NSPrivacyAccessedAPIType: 'NSPrivacyAccessedAPICategoryUserDefaults',
          NSPrivacyAccessedAPITypeReasons: expect.arrayContaining(['CA92.1']),
        }),
      ]),
    );
  });

  it('removes restricted Android SCHEDULE_EXACT_ALARM permission', () => {
    const permissions = appConfig.android?.permissions ?? [];
    expect(permissions).not.toContain(
      'android.permission.SCHEDULE_EXACT_ALARM',
    );
  });

  it('configures Universal Links (iOS associatedDomains) and Android App Links (intentFilters) for https://gymtrack.app', () => {
    expect(appConfig.ios?.associatedDomains).toContain('applinks:gymtrack.app');

    const intentFilters = appConfig.android?.intentFilters ?? [];
    expect(intentFilters.length).toBeGreaterThan(0);

    const httpsFilter = intentFilters.find((filter) => {
      const dataEntries = Array.isArray(filter.data)
        ? filter.data
        : filter.data
          ? [filter.data]
          : [];
      return (
        filter.action === 'VIEW' &&
        filter.autoVerify === true &&
        dataEntries.some(
          (entry) => entry.scheme === 'https' && entry.host === 'gymtrack.app',
        )
      );
    });
    expect(httpsFilter).toBeDefined();
    expect(httpsFilter?.category).toEqual(
      expect.arrayContaining(['BROWSABLE', 'DEFAULT']),
    );
  });

  it('handles APPLE_TEAM_ID via env cleanly without breaking local config evaluation and exposes FR/EN locales', () => {
    const localConfig = createAppConfig({});
    expect(localConfig.ios?.appleTeamId).toBeUndefined();

    const ciConfig = createAppConfig({ APPLE_TEAM_ID: 'TEAM998877' });
    expect(ciConfig.ios?.appleTeamId).toBe('TEAM998877');

    expect(localConfig.locales?.en).toBeDefined();
    expect(localConfig.locales?.fr).toBeDefined();
    const enLocale = localConfig.locales?.en as {
      ios?: Record<string, string>;
    };
    const frLocale = localConfig.locales?.fr as {
      ios?: Record<string, string>;
    };
    expect(enLocale?.ios?.NSCameraUsageDescription).toBeTruthy();
    expect(enLocale?.ios?.NSPhotoLibraryUsageDescription).toBeTruthy();
    expect(frLocale?.ios?.NSCameraUsageDescription).toBeTruthy();
    expect(frLocale?.ios?.NSPhotoLibraryUsageDescription).toBeTruthy();
  });

  it('removes debug signing from Wear OS release build and syncs version properties with app.config.ts', () => {
    const wearGradlePath = resolve(REPO_ROOT, 'wear', 'build.gradle');
    const wearGradle = readFileSync(wearGradlePath, 'utf8');

    // Release buildType must never sign with debug keystore
    expect(wearGradle).not.toMatch(/signingConfig\s+signingConfigs\.debug/);

    // Release signing must be driven by environment variables
    expect(wearGradle).toContain('WEAR_KEYSTORE_PATH');
    expect(wearGradle).toContain('WEAR_KEYSTORE_PASSWORD');
    expect(wearGradle).toContain('WEAR_KEY_ALIAS');
    expect(wearGradle).toContain('WEAR_KEY_PASSWORD');
    expect(wearGradle).toContain('signingConfig signingConfigs.release');

    // Version code & version name must read from Gradle properties and stay synced with app.config.ts
    expect(wearGradle).toContain('GYMTRACK_VERSION_CODE');
    expect(wearGradle).toContain('GYMTRACK_VERSION_NAME');
    expect(wearGradle).toContain(`'${appConfig.version}'`);
  });

  it('ignores SQLite artifacts and pre-built web/dist in .gitignore', () => {
    const gitignore = readFileSync(resolve(REPO_ROOT, '.gitignore'), 'utf8');
    expect(gitignore).toContain('*.sqlite');
    expect(gitignore).toContain('*.sqlite-wal');
    expect(gitignore).toContain('*.sqlite-shm');
    expect(gitignore).toContain('web/dist/');
  });

  it('sets store release version to 1.0.0 in app.config.ts', () => {
    expect(appConfig.version).toBe('1.0.0');
    expect(createAppConfig({}).version).toBe('1.0.0');
  });

  it('localizes all 4 iOS Widget titles and descriptions in EN and FR', () => {
    const swift = readFileSync(
      resolve(REPO_ROOT, 'targets', 'GymTrackWidgets', 'GymTrackWidgets.swift'),
      'utf8',
    );
    const enPath = resolve(
      REPO_ROOT,
      'targets',
      'GymTrackWidgets',
      'en.lproj',
      'Localizable.strings',
    );
    const frPath = resolve(
      REPO_ROOT,
      'targets',
      'GymTrackWidgets',
      'fr.lproj',
      'Localizable.strings',
    );
    expect(existsSync(enPath)).toBe(true);
    expect(existsSync(frPath)).toBe(true);

    const enStrings = readFileSync(enPath, 'utf8');
    const frStrings = readFileSync(frPath, 'utf8');

    const keys = [
      'widget.calories.title',
      'widget.calories.description',
      'widget.water.title',
      'widget.water.description',
      'widget.streak.title',
      'widget.streak.description',
      'widget.actions.title',
      'widget.actions.description',
    ];

    for (const key of keys) {
      expect(swift).toContain(`String(localized: "${key}"`);
      expect(enStrings).toContain(`"${key}" =`);
      expect(frStrings).toContain(`"${key}" =`);
      if (key.endsWith('.title')) {
        expect(enStrings).toContain(`"${key}" = "${appConfig.name} · `);
        expect(frStrings).toContain(`"${key}" = "${appConfig.name} · `);
      }
    }

    // No hardcoded French display names in GymTrackWidgets.swift
    expect(swift).not.toContain('"Cime · Hydratation"');
    expect(swift).not.toContain('"Cime · Régularité"');
  });

  it('uses the same device registration and resumable setup on the French and English Maestro paths', () => {
    const readFlow = (name: string) =>
      readFileSync(resolve(REPO_ROOT, '.maestro', name), 'utf8');
    for (const name of ['welcome.yaml', 'mobile-en.yaml']) {
      const flow = readFlow(name);
      expect(flow).toContain('welcome-register');
      expect(flow).toContain('welcome-login');
      expect(flow).toContain('auth-login');
      expect(flow).toContain('auth-submit');
      expect(flow).toContain('auth-register');
      expect(flow).toContain('runFlow: setup-profile.yaml');
      expect(flow).not.toMatch(/(?:welcome|auth)-guest/);
    }
    const setup = readFlow('setup-profile.yaml');
    expect(setup).toContain('auth-device-note');
    expect(setup).toContain('auth-email');
    expect(setup).toContain('auth-password');
    expect(setup).toContain('onboarding-display-name');
    expect(setup).toContain('onboarding-goal-STRENGTH');
    expect(setup).toContain('onboarding-activity-ACTIVE');
    expect(setup).toMatch(
      /onboarding-experience-BEGINNER[\s\S]*stopApp[\s\S]*launchApp[\s\S]*onboarding-experience-BEGINNER/,
    );
    expect(setup).toContain('onboarding-weekly-sessions');
    expect(setup).toContain('onboarding-finish');
    expect(setup).toContain('today-screen');
  });

  it('provides an English (en_US) Maestro E2E flow covering welcome, tabs and session restoration', () => {
    const maestroEnPath = resolve(REPO_ROOT, '.maestro', 'mobile-en.yaml');
    expect(existsSync(maestroEnPath)).toBe(true);

    const flow = readFileSync(maestroEnPath, 'utf8');
    expect(flow).toContain('appId: app.gymtrack.mobile');
    expect(flow).toContain('en_US');
    expect(flow).toContain('welcome-screen');
    expect(flow).toContain('tab-index');
    expect(flow).toContain('tab-diary');
    expect(flow).toContain('tab-train');
    expect(flow).toContain('tab-progress');
    expect(flow).toContain('tab-profile');
    expect(flow).toContain('Breakfast');
    expect(flow).toContain('Resume workout');
  });

  it('gates DevCommandPalette behind __DEV__ without a static value import so it is stripped from prod bundles', () => {
    const source = readFileSync(
      resolve(
        REPO_ROOT,
        'src',
        'features',
        'platform',
        'ConnectedEcosystemView.tsx',
      ),
      'utf8',
    );

    // Must NOT have a static runtime import of DevCommandPalette
    expect(source).not.toMatch(
      /import\s+\{[^}]*DevCommandPalette\b[^}]*\}\s+from\s+['"]\.\/DevCommandPalette['"]/,
    );
    // Must load DevCommandPalette dynamically inside a __DEV__ guard
    expect(source).toContain('__DEV__');
    expect(source).toContain("require('./DevCommandPalette')");
  });

  it('configures scripts TypeScript checking and scheduled/tag native builds in CI', () => {
    const tsconfigScriptsPath = resolve(REPO_ROOT, 'tsconfig.scripts.json');
    expect(existsSync(tsconfigScriptsPath)).toBe(true);
    const tsconfigScripts = JSON.parse(
      readFileSync(tsconfigScriptsPath, 'utf8'),
    ) as { include?: string[] };
    expect(tsconfigScripts.include).toContain('scripts/**/*.ts');

    const pkg = JSON.parse(
      readFileSync(resolve(REPO_ROOT, 'package.json'), 'utf8'),
    ) as { scripts?: Record<string, string> };
    expect(pkg.scripts?.['typecheck:scripts']).toBe(
      'tsc -p tsconfig.scripts.json --noEmit',
    );

    const nativeBuild = readFileSync(
      resolve(REPO_ROOT, '.github', 'workflows', 'native-build.yml'),
      'utf8',
    );
    expect(nativeBuild).toContain('schedule:');
    expect(nativeBuild).toContain('cron:');
    expect(nativeBuild).toContain('tags:');
    expect(nativeBuild).toContain("'v*'");
    expect(nativeBuild).toContain('workflow_dispatch:');
    expect(nativeBuild).toContain(
      "github.event_name != 'workflow_dispatch' || inputs.build_android",
    );
  });

  it('keeps legacy dead exercise photo binaries removed from the repo while retaining Cime 3D training assets (P2-26)', () => {
    expect(existsSync(resolve(REPO_ROOT, 'assets', 'exercises'))).toBe(false);
    expect(
      existsSync(resolve(REPO_ROOT, 'src', 'data', 'exercisePhotos.ts')),
    ).toBe(false);
    expect(existsSync(resolve(REPO_ROOT, 'assets', 'orbit-training'))).toBe(
      true,
    );
  });
});
