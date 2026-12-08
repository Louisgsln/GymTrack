import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import appConfig, { createAppConfig } from '../app.config';

const REPO_ROOT = resolve(process.cwd());

describe('App Store & Google Play / Wear OS store compliance configuration', () => {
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
});
