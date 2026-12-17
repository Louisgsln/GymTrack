import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = resolve(process.cwd());
const read = (relPath: string) =>
  readFileSync(resolve(REPO_ROOT, relPath), 'utf8');

describe('Expo SDK 58 dependency readiness', () => {
  it('pins all 5 Expo SDK 58 patch versions aligned with expo-doctor 20/20', () => {
    const pkg = JSON.parse(read('package.json')) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies.expo).toBe('~58.1.4');
    expect(pkg.dependencies['expo-notifications']).toBe('~58.1.12');
    expect(pkg.dependencies['expo-router']).toBe('~58.1.1');
    expect(pkg.dependencies['expo-task-manager']).toBe('~58.0.16');
    expect(pkg.dependencies['react-native-worklets']).toBe('0.13.3');
  });
});

describe('Android 9-13 (API 28-33) & Android 14+ Health Connect native contracts', () => {
  it('declares stable androidx.health.connect:connect-client:1.1.0 in orbit-steps Gradle config', () => {
    const gradle = read('modules/orbit-steps/android/build.gradle');
    expect(gradle).toContain(
      "implementation 'androidx.health.connect:connect-client:1.1.0'",
    );
  });

  it('configures AndroidManifest.xml for both Android 9-13 Health Connect APK and Android 14+ platform permissions', () => {
    const manifest = read(
      'modules/orbit-steps/android/src/main/AndroidManifest.xml',
    );
    expect(manifest).toContain(
      'tools:overrideLibrary="androidx.health.connect.client"',
    );
    expect(manifest).toContain(
      '<uses-permission android:name="android.permission.health.READ_STEPS" />',
    );
    expect(manifest).toContain(
      '<package android:name="com.google.android.apps.healthdata" />',
    );
    expect(manifest).toContain(
      '<action android:name="androidx.health.ACTION_HEALTH_CONNECT_SETTINGS" />',
    );
    expect(manifest).toContain(
      '<action android:name="android.health.connect.action.HEALTH_HOME_SETTINGS" />',
    );
    // Android 9-13 rationale activity must be exported with ACTION_SHOW_PERMISSIONS_RATIONALE
    expect(manifest).toMatch(
      /<activity[\s\S]*android:name="app\.orbit\.steps\.StepsPrivacyActivity"[\s\S]*android:exported="true"[\s\S]*<action android:name="androidx\.health\.ACTION_SHOW_PERMISSIONS_RATIONALE" \/>[\s\S]*<\/activity>/,
    );
    // Android 14+ permission usage alias stays intact
    expect(manifest).toContain(
      'android:permission="android.permission.START_VIEW_PERMISSION_USAGE"',
    );
    expect(manifest).toContain(
      '<action android:name="android.intent.action.VIEW_PERMISSION_USAGE" />',
    );
  });

  it('implements LegacyHealthConnectSteps.kt for API 28-33 with status, permissions, 7-day aggregation, timeout, and settings intents', () => {
    const legacyPath =
      'modules/orbit-steps/android/src/main/java/app/orbit/steps/LegacyHealthConnectSteps.kt';
    expect(existsSync(resolve(REPO_ROOT, legacyPath))).toBe(true);
    const kt = read(legacyPath);

    expect(kt).toContain('@RequiresApi(28)');
    expect(kt).toContain('HealthConnectClient.getSdkStatus(context)');
    expect(kt).toContain('HealthConnectClient.SDK_AVAILABLE -> "available"');
    expect(kt).toContain(
      'HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update"',
    );
    expect(kt).toContain(
      'HealthPermission.getReadPermission(StepsRecord::class)',
    );
    expect(kt).toContain('permissionController.getGrantedPermissions()');
    expect(kt).toContain(
      'PermissionController.createRequestPermissionResultContract()',
    );
    expect(kt).toContain('ChronoUnit.DAYS.between(start, end) in 0L..6L');
    expect(kt).toContain('AggregateGroupByPeriodRequest(');
    expect(kt).toContain('metrics = setOf(StepsRecord.COUNT_TOTAL)');
    expect(kt).toContain('TimeRangeFilter.between(');
    expect(kt).toContain('timeRangeSlicer = Period.ofDays(1)');
    expect(kt).toContain('withTimeoutOrNull(12_000L)');
    expect(kt).toContain('catch (_: SecurityException)');
    expect(kt).toContain('throw stepsPermissionError()');
    expect(kt).toContain('catch (cancelled: CancellationException)');
    expect(kt).toContain(
      'mapOf("diaryDate" to date.toString(), "steps" to steps)',
    );
    expect(kt).toContain('HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS');
    expect(kt).toContain('market://details?id=');
    expect(kt).toContain('https://play.google.com/store/apps/details?id=');
  });

  it('dispatches OrbitStepsModule.kt cleanly across API < 28, API 28-33, and API 34+ (ext 7+) with shared chunked reads', () => {
    const kt = read(
      'modules/orbit-steps/android/src/main/java/app/orbit/steps/OrbitStepsModule.kt',
    );
    expect(kt).toContain('Build.VERSION.SDK_INT < 28 -> "unavailable"');
    expect(kt).toContain(
      'Build.VERSION.SDK_INT <= 33 -> LegacyHealthConnectSteps.sdkStatus(context)',
    );
    expect(kt).toContain(
      'SdkExtensions.getExtensionVersion(34) < 7 -> "update"',
    );
    expect(kt).toContain(
      'HealthConnectSteps.available(context) -> "available"',
    );
    expect(kt).toContain('requestLegacyReadPermission(activity)');
    expect(kt).toContain('LegacyHealthConnectSteps.hasPermission(context)');
    expect(kt).toContain('LegacyHealthConnectSteps.createPermissionContract()');
    expect(kt).toContain(
      'LegacyHealthConnectSteps.settingsIntent(context, currentAvailability)',
    );
    expect(kt).toContain('LegacyHealthConnectSteps.playStoreFallbackIntent()');
    expect(kt).toContain(
      'HealthConnectSteps.read(context, cursor.toString(), chunkEnd.toString())',
    );
    expect(kt).toContain(
      'LegacyHealthConnectSteps.read(context, cursor.toString(), chunkEnd.toString())',
    );
    expect(kt).toContain('cursor.plusDays(6)');
  });
});

describe('Supabase Edge Functions & migration deployment readiness', () => {
  it('provides a Deno import map so all 5 Edge Functions resolve ../_shared/http in Supabase Edge Runtime', () => {
    const denoConfig = JSON.parse(read('supabase/functions/deno.json')) as {
      imports?: Record<string, string>;
    };
    expect(denoConfig.imports?.['./_shared/http']).toBe('./_shared/http.ts');
    expect(
      existsSync(resolve(REPO_ROOT, 'supabase/functions/_shared/http.ts')),
    ).toBe(true);
  });

  it('disables JWT verification for HMAC-authenticated billing-webhook in supabase/config.toml', () => {
    const toml = read('supabase/config.toml');
    expect(toml).toMatch(
      /\[functions\.billing-webhook\]\s+verify_jwt\s*=\s*false/,
    );
  });

  it('keeps DEPLOYMENT.md synchronized with all SQL migrations and hardens every SECURITY DEFINER function', () => {
    const migrationFiles = readdirSync(
      resolve(REPO_ROOT, 'supabase/migrations'),
    )
      .filter((name) => name.endsWith('.sql'))
      .sort();
    expect(migrationFiles.length).toBeGreaterThanOrEqual(23);

    const deploymentDoc = read('supabase/DEPLOYMENT.md');
    expect(deploymentDoc).toContain(`${migrationFiles.length} migrations`);
    for (const file of migrationFiles) {
      expect(deploymentDoc).toContain(file);
    }

    for (const file of migrationFiles) {
      const sql = read(`supabase/migrations/${file}`);
      const secDefMatches = [...sql.matchAll(/security\s+definer/gi)];
      for (const match of secDefMatches) {
        const snippet = sql.slice(match.index!, match.index! + 120);
        expect(snippet).toMatch(/search_path\s*=\s*''/i);
      }
    }
  });
});
