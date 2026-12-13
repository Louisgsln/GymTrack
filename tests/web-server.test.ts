import { get as httpGet } from 'node:http';
import { gunzipSync } from 'node:zlib';
import { spawn } from 'node:child_process';
import { randomUUID, type UUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrations } from '../src/database/migrations';
import type { SeedDemoWorkspaceResult } from '../scripts/seed';
import {
  assignAdminRole,
  bootstrapSuperAdmin,
  verifyFood,
} from '../src/services/adminService';
import type { UserDataExportJson } from '../src/services/dataExport';
import { renderAdminWebDocument } from '../web/admin/render';
import { BROWSER_BUNDLE_PATH, getBrowserScript } from '../web/browser-assets';
import type { WebCompanionSnapshot } from '../web/companion/model';
import { renderWebCompanionDocument } from '../web/companion/render';
import {
  SECURITY_HEADERS,
  createGymTrackWebServer,
  isLoopbackHost,
  parseWebServerCliArgs,
} from '../web/server';
import { exerciseInput, setup } from './helpers/database';

function expectSecurityHeaders(response: Response): void {
  expect(response.headers.get('x-content-type-options')).toBe(
    SECURITY_HEADERS['X-Content-Type-Options'],
  );
  expect(response.headers.get('x-frame-options')).toBe(
    SECURITY_HEADERS['X-Frame-Options'],
  );
  expect(response.headers.get('referrer-policy')).toBe(
    SECURITY_HEADERS['Referrer-Policy'],
  );
  expect(response.headers.get('permissions-policy')).toBe(
    SECURITY_HEADERS['Permissions-Policy'],
  );
  expect(response.headers.get('content-security-policy')).toBe(
    SECURITY_HEADERS['Content-Security-Policy'],
  );
}

function expectOrbitBrand(html: string): void {
  expect(html).toContain(
    '<link rel="icon" type="image/png" href="/assets/orbit-accord.png"',
  );
  expect(html).toContain('url("/assets/orbit-accord.png")');
}

async function seedCompanionDiskDb(dbPath: string, ownerId: UUID) {
  const system = await setup(dbPath, ownerId);
  const diaryDate = '2026-09-05';
  const startDate = '2026-09-01';
  const endDate = '2026-09-05';

  try {
    // Profile, meal slots, active nutrition goal, diary entry with private note, and private food note
    await system.authSync.updateUserProfile({
      displayName: 'Camille <Athlete>',
      locale: 'fr',
      fitnessGoal: 'RECOMPOSITION',
    });

    const slots = await system.nutritionCore.ensureDefaultMealSlots('fr');
    const breakfastSlot = slots[0];
    if (!breakfastSlot) throw new Error('BREAKFAST_SLOT_MISSING');

    await system.nutritionAdvanced.saveNutritionGoal({
      mode: 'GRAMS',
      targetCalories: 2350,
      proteinG: 175,
      carbsG: 245,
      fatG: 72,
    });

    await system.nutritionCore.quickAddNutrition({
      diaryDate,
      mealSlotId: breakfastSlot.id,
      label: 'Bol Avoine Protéiné',
      calories: 540,
      protein: 41,
      carbs: 64,
      fat: 11,
      note: 'PRIVATE_DIARY_ENTRY_NOTE_DO_NOT_LEAK',
    });

    await system.nutritionCore.saveFoodNote({
      diaryDate,
      content: 'PRIVATE_FOOD_NOTE_DO_NOT_LEAK',
    });

    // Sensitive optional medication log (must NEVER leak to companion, report, or default export)
    await system.aiSmartHealth.medication.savePrefs({
      enabled: true,
      nonMedicalAcknowledged: true,
      medicationLabel: 'SENSITIVE_MED_PROTOCOL_DO_NOT_LEAK',
    });

    await system.aiSmartHealth.medication.logDose({
      medicationName: 'SENSITIVE_GLP1_MED_DO_NOT_LEAK',
      category: 'GLP1',
      doseValue: 0.5,
      doseUnit: 'mg',
      diaryDate,
      takenAt: '2026-09-05T08:00:00.000Z',
      note: 'SENSITIVE_MED_NOTE_DO_NOT_LEAK',
    });

    // Finished workout with completed set
    const bench = await system.training.createExercise({
      ...exerciseInput,
      name: 'Développé Couché Barre',
    });
    const workout = await system.training.start('Séance Haut du Corps');
    await system.training.addExercise(workout.id, bench.id);
    const firstSet = (await system.training.state()).sets[0];
    if (!firstSet) throw new Error('SET_MISSING');
    await system.training.updateSet(firstSet.id, { weightKg: 95, reps: 8 });
    await system.training.completeSet(firstSet.id, true);
    await system.training.finish(workout.id);

    // Weight & hydration
    await system.healthProgress.logWeight({
      diaryDate,
      weightKg: 74.8,
      loggedAt: '2026-09-05T07:30:00.000Z',
    });
    await system.healthProgress.logWater({
      diaryDate,
      amountMl: 750,
      loggedAt: '2026-09-05T09:00:00.000Z',
    });

    // Routine folder & routine
    const folder = await system.routineFolders.create('Force');
    const routine = await system.routines.create('Haut Push/Pull');
    await system.routineFolders.moveRoutine(routine.id, folder.id);
    await system.routines.addExercises(routine.id, [bench.id], randomUUID());
  } finally {
    system.close();
  }

  return { diaryDate, startDate, endDate };
}

describe('GymTrack local Web Companion & Admin HTTP servers (§184–§188)', () => {
  it('serves live SQLite v18 Web Companion SSR HTML, snapshot, printable report, and privacy-safe GDPR JSON', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'gymtrack-companion-web-'));
    const dbPath = join(tempDir, 'companion.sqlite');
    const ownerId = randomUUID();
    let serverHandle:
      Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;

    try {
      const { diaryDate, startDate, endDate } = await seedCompanionDiskDb(
        dbPath,
        ownerId,
      );

      serverHandle = await createGymTrackWebServer({
        mode: 'companion',
        dbPath,
        ownerId,
        host: '127.0.0.1',
        port: 0,
        locale: 'fr',
        diaryDate,
        startDate,
        endDate,
      });

      // 1. GET /api/health
      const healthRes = await fetch(`${serverHandle.url}/api/health`);
      expect(healthRes.status).toBe(200);
      expectSecurityHeaders(healthRes);
      const healthJson = (await healthRes.json()) as {
        ok: boolean;
        mode: string;
        schemaVersion: number;
      };
      expect(healthJson).toEqual({
        ok: true,
        mode: 'companion',
        schemaVersion: migrations.length,
      });

      // 1b. Clean /health endpoint on companion
      const cleanHealthRes = await fetch(`${serverHandle.url}/health`);
      expect(cleanHealthRes.status).toBe(200);
      expectSecurityHeaders(cleanHealthRes);
      expect(await cleanHealthRes.json()).toEqual({
        ok: true,
        mode: 'companion',
        schemaVersion: migrations.length,
      });

      // 1c. Default GET / opens directly on diary dashboard (not blocking login/CONFIG_REQUIRED)
      const defaultRootRes = await fetch(`${serverHandle.url}/`);
      expect(defaultRootRes.status).toBe(200);
      expectSecurityHeaders(defaultRootRes);
      const defaultRootHtml = await defaultRootRes.text();
      expect(defaultRootHtml).toContain('<title>Orbit —');
      expectOrbitBrand(defaultRootHtml);
      expect(defaultRootHtml).toContain('Journal alimentaire');
      expect(defaultRootHtml).toContain('Bol Avoine Protéiné');
      expect(defaultRootHtml).not.toContain(
        'data-testid="cloud-config-notice"',
      );

      // 1d. Clean paths (/diary, /progress, /profile, /routines, /reports, /export, /login)
      for (const [cleanPath, expectedSnippet] of [
        ['/diary', 'Journal alimentaire'],
        ['/progress', 'Vue globale des progrès'],
        ['/profile', 'Profil, Consentements'],
        ['/routines', 'Routines &amp; Dossiers'],
        ['/reports', 'Rapports imprimables'],
        ['/export', 'Exports de données RGPD'],
        ['/login', 'data-testid="cloud-config-notice"'],
      ] as const) {
        const cleanRes = await fetch(`${serverHandle.url}${cleanPath}`);
        expect(cleanRes.status).toBe(200);
        expectSecurityHeaders(cleanRes);
        const cleanHtml = await cleanRes.text();
        expect(cleanHtml).toContain(expectedSnippet);
      }

      // 1e. Unknown ?route=... returns real 404 NOT_FOUND instead of 200 Login
      const unknownRouteRes = await fetch(
        `${serverHandle.url}/?route=inconnue`,
      );
      expect(unknownRouteRes.status).toBe(404);
      expectSecurityHeaders(unknownRouteRes);
      expect(await unknownRouteRes.json()).toEqual({ error: 'NOT_FOUND' });

      // 2. GET /?route=diary&lang=fr (SSR HTML + security headers + real SQLite data + no private leaks)
      const diaryRes = await fetch(
        `${serverHandle.url}/?route=diary&lang=fr&theme=dark`,
      );
      expect(diaryRes.status).toBe(200);
      expect(diaryRes.headers.get('content-type')).toContain('text/html');
      expectSecurityHeaders(diaryRes);
      const diaryHtml = await diaryRes.text();
      expect(diaryHtml).toContain('<!DOCTYPE html>');
      expect(diaryHtml).toContain('<html lang="fr" data-theme="dark">');
      expect(diaryHtml).toContain('#09132D');
      expect(diaryHtml).toContain('#8FB4FF');
      expect(diaryHtml).toContain('Journal alimentaire');
      expect(diaryHtml).toContain('Bol Avoine Protéiné');
      expect(diaryHtml).toContain('540');
      expect(diaryHtml).not.toContain('PRIVATE_DIARY_ENTRY_NOTE_DO_NOT_LEAK');
      expect(diaryHtml).not.toContain('PRIVATE_FOOD_NOTE_DO_NOT_LEAK');
      expect(diaryHtml).not.toContain('SENSITIVE_GLP1_MED_DO_NOT_LEAK');
      expect(diaryHtml).not.toContain('SENSITIVE_MED_NOTE_DO_NOT_LEAK');

      // Light theme & history route check
      const historyRes = await fetch(
        `${serverHandle.url}/?route=history&lang=en&theme=light`,
      );
      expect(historyRes.status).toBe(200);
      expectSecurityHeaders(historyRes);
      const historyHtml = await historyRes.text();
      expect(historyHtml).toContain('<html lang="en" data-theme="light">');
      expect(historyHtml).toContain('#F0F5FF');
      expect(historyHtml).toContain('#204DF4');
      expect(historyHtml).toContain('Séance Haut du Corps');

      // 3. GET /api/snapshot (real SQLite data, strictly excluding private notes & sensitive medication)
      const snapshotRes = await fetch(`${serverHandle.url}/api/snapshot`);
      expect(snapshotRes.status).toBe(200);
      expect(snapshotRes.headers.get('content-type')).toContain(
        'application/json',
      );
      expectSecurityHeaders(snapshotRes);
      const snapshotRaw = await snapshotRes.text();
      expect(snapshotRaw).not.toContain('PRIVATE_DIARY_ENTRY_NOTE_DO_NOT_LEAK');
      expect(snapshotRaw).not.toContain('PRIVATE_FOOD_NOTE_DO_NOT_LEAK');
      expect(snapshotRaw).not.toContain('SENSITIVE_GLP1_MED_DO_NOT_LEAK');
      expect(snapshotRaw).not.toContain('SENSITIVE_MED_NOTE_DO_NOT_LEAK');
      const snapshot = JSON.parse(snapshotRaw) as WebCompanionSnapshot;
      expect(snapshot.ownerId).toBe(ownerId);
      expect(snapshot.diary.entries).toHaveLength(1);
      expect(snapshot.diary.entries[0]?.name).toBe('Bol Avoine Protéiné');
      expect(snapshot.diary.entries[0]?.note).toBeNull();
      expect(snapshot.history.totalCompletedWorkouts).toBe(1);
      expect(snapshot.routines.routines).toHaveLength(1);

      // Direct renderer check with HTML escaping on profile displayName
      const renderedProfileHtml = renderWebCompanionDocument(snapshot, {
        route: 'profile',
        locale: 'en',
        theme: 'light',
      });
      expect(renderedProfileHtml).toContain('Camille &lt;Athlete&gt;');
      expect(renderedProfileHtml).not.toContain('Camille <Athlete>');

      // 4. GET /api/export/report.html
      const reportRes = await fetch(
        `${serverHandle.url}/api/export/report.html?lang=fr`,
      );
      expect(reportRes.status).toBe(200);
      expect(reportRes.headers.get('content-type')).toContain('text/html');
      expectSecurityHeaders(reportRes);
      const reportHtml = await reportRes.text();
      expect(reportHtml).toContain('<!DOCTYPE html>');
      expect(reportHtml).toContain('Séance Haut du Corps');
      expect(reportHtml).toContain('Camille &lt;Athlete&gt;');
      expect(reportHtml).not.toContain('PRIVATE_DIARY_ENTRY_NOTE_DO_NOT_LEAK');
      expect(reportHtml).not.toContain('PRIVATE_FOOD_NOTE_DO_NOT_LEAK');
      expect(reportHtml).not.toContain('SENSITIVE_GLP1_MED_DO_NOT_LEAK');

      // 5. GET /api/export/json (default-safe GDPR export strictly excluding private notes & optional medication)
      const exportRes = await fetch(`${serverHandle.url}/api/export/json`);
      expect(exportRes.status).toBe(200);
      expect(exportRes.headers.get('content-disposition')).toContain(
        'filename="orbit-export.json"',
      );
      expect(exportRes.headers.get('content-type')).toContain(
        'application/json',
      );
      expectSecurityHeaders(exportRes);
      const exportRaw = await exportRes.text();
      expect(exportRaw).not.toContain('PRIVATE_DIARY_ENTRY_NOTE_DO_NOT_LEAK');
      expect(exportRaw).not.toContain('PRIVATE_FOOD_NOTE_DO_NOT_LEAK');
      expect(exportRaw).not.toContain('SENSITIVE_GLP1_MED_DO_NOT_LEAK');
      expect(exportRaw).not.toContain('SENSITIVE_MED_NOTE_DO_NOT_LEAK');
      const exportJson = JSON.parse(exportRaw) as UserDataExportJson;
      expect(exportJson.appName).toBe('Orbit');
      expect(exportJson.options).toEqual({
        includeSensitiveHealth: false,
        includePrivateNotes: false,
      });
      expect(exportJson.excludedTables).toEqual(
        expect.arrayContaining([
          'optional_medication_logs',
          'optional_side_effect_logs',
          'food_notes',
        ]),
      );
      expect(exportJson.data.optional_medication_logs).toBeUndefined();
      expect(exportJson.data.food_notes).toBeUndefined();
      expect(exportJson.data.food_diary_entries).toHaveLength(1);
      expect(exportJson.data.food_diary_entries?.[0]?.note).toBeUndefined();

      // 6. Unknown route & disallowed method still include security headers
      const notFoundRes = await fetch(`${serverHandle.url}/does-not-exist`);
      expect(notFoundRes.status).toBe(404);
      expectSecurityHeaders(notFoundRes);

      const methodRes = await fetch(`${serverHandle.url}/api/health`, {
        method: 'POST',
      });
      expect(methodRes.status).toBe(405);
      expectSecurityHeaders(methodRes);

      // 7. /favicon.ico and hardened CSP directives
      const faviconRes = await fetch(`${serverHandle.url}/favicon.ico`);
      expect(faviconRes.status).toBe(204);
      expectSecurityHeaders(faviconRes);
      const csp = faviconRes.headers.get('content-security-policy') ?? '';
      expect(csp).toContain("frame-ancestors 'none'");
      expect(csp).toContain("object-src 'none'");
      expect(csp).toContain("base-uri 'self'");
      expect(csp).toContain("form-action 'self'");
      expect(faviconRes.headers.get('permissions-policy')).toBeTruthy();

      const brandUrl = `${serverHandle.url}/assets/orbit-accord.png`;
      const mark = await fetch(brandUrl);
      expect(mark.status).toBe(200);
      expectSecurityHeaders(mark);
      expect(mark.headers.get('content-type')).toBe('image/png');
      expect(mark.headers.get('cache-control')).toContain('max-age=');
      const image = readFileSync(resolve('assets/images/orbit-accord.png'));
      expect(Buffer.from(await mark.arrayBuffer()).equals(image)).toBe(true);
      const head = await fetch(brandUrl, { method: 'HEAD' });
      expect(head.status).toBe(200);
      expect(head.headers.get('content-length')).toBe(String(image.length));
      expect((await head.arrayBuffer()).byteLength).toBe(0);
      expect((await fetch(brandUrl, { method: 'POST' })).status).toBe(405);

      // 8. Pre-built browser asset served cleanly with Cache-Control and gzip compression
      const scriptRes = await fetch(`${serverHandle.url}/assets/gymtrack.js`);
      expect(scriptRes.status).toBe(200);
      expectSecurityHeaders(scriptRes);
      expect(scriptRes.headers.get('cache-control')).toContain('max-age=');
      const scriptBody = await scriptRes.text();
      expect(scriptBody.length).toBeGreaterThan(1000);

      // 9. Raw gzip verification (>= 1 KB text/JSON/JS compressed when Accept-Encoding: gzip)
      const rawGzipScript = await rawHttpGet(
        `${serverHandle.url}/assets/gymtrack.js`,
        { 'Accept-Encoding': 'gzip' },
      );
      expect(rawGzipScript.statusCode).toBe(200);
      expect(rawGzipScript.headers['content-encoding']).toBe('gzip');
      expect(rawGzipScript.headers.vary).toContain('Accept-Encoding');
      expect(rawGzipScript.headers['cache-control']).toContain('max-age=');
      expect(gunzipSync(rawGzipScript.body).toString('utf8')).toBe(scriptBody);

      const rawGzipSnapshot = await rawHttpGet(
        `${serverHandle.url}/api/snapshot`,
        { 'Accept-Encoding': 'gzip' },
      );
      expect(rawGzipSnapshot.statusCode).toBe(200);
      expect(rawGzipSnapshot.headers['content-encoding']).toBe('gzip');
      expect(
        (
          JSON.parse(
            gunzipSync(rawGzipSnapshot.body).toString('utf8'),
          ) as WebCompanionSnapshot
        ).ownerId,
      ).toBe(ownerId);

      // 10. SSR <script type="application/json"> escapes U+2028 and U+2029 in companion renderer
      const specialSnapshot: WebCompanionSnapshot = {
        ...snapshot,
        profile: {
          ...snapshot.profile,
          profile: snapshot.profile.profile
            ? {
                ...snapshot.profile.profile,
                displayName: 'Line\u2028Sep\u2029</script>',
              }
            : null,
        },
      };
      const escapedCompanionHtml = renderWebCompanionDocument(specialSnapshot, {
        route: 'profile',
        locale: 'fr',
      });
      const companionScriptMatch =
        /<script id="gymtrack-companion-data" type="application\/json">([\s\S]*?)<\/script>/.exec(
          escapedCompanionHtml,
        );
      expect(companionScriptMatch?.[1]).toBeTruthy();
      expect(companionScriptMatch![1]).not.toContain('\u2028');
      expect(companionScriptMatch![1]).not.toContain('\u2029');
      expect(companionScriptMatch![1]).toContain('\\u2028');
      expect(companionScriptMatch![1]).toContain('\\u2029');
      expect(companionScriptMatch![1]).not.toContain('</script>');
    } finally {
      if (serverHandle) {
        await serverHandle.close();
      }
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('enforces RBAC on Admin Web Console and /api/audit-logs for unauthorized vs bootstrapped SUPER_ADMIN actors', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'gymtrack-admin-web-'));
    const dbPath = join(tempDir, 'admin.sqlite');
    const unauthorizedActorId = randomUUID();
    const superAdminId = randomUUID();

    let unauthorizedServer:
      Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;
    let authorizedServer:
      Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;

    try {
      // Seed real SQLite v18 DB with a bootstrapped SUPER_ADMIN and a verified food audit entry
      const seeded = await setup(dbPath, superAdminId);
      try {
        await bootstrapSuperAdmin(seeded.db, {
          userId: superAdminId,
          reason: 'Initial platform super admin bootstrap',
          nowIso: '2026-09-05T10:00:00.000Z',
        });
        await verifyFood(seeded.db, {
          actorId: superAdminId,
          foodId: 'off-3017620422003',
          provider: 'OPEN_FOOD_FACTS',
          reason: 'Nutrition label checked against manufacturer spec',
          nowIso: '2026-09-05T10:05:00.000Z',
        });
      } finally {
        seeded.close();
      }

      // 1. Unauthorized actor server: 403 on /, /api/audit-logs, /api/health, /health, and /assets/gymtrack.js
      unauthorizedServer = await createGymTrackWebServer({
        mode: 'admin',
        dbPath,
        actorId: unauthorizedActorId,
        host: '127.0.0.1',
        port: 0,
      });

      const unauthHealthRes = await fetch(
        `${unauthorizedServer.url}/api/health`,
      );
      expect(unauthHealthRes.status).toBe(403);
      expectSecurityHeaders(unauthHealthRes);
      expect(await unauthHealthRes.json()).toEqual({
        error: 'ADMIN_ROLE_REQUIRED',
      });

      const unauthCleanHealthRes = await fetch(
        `${unauthorizedServer.url}/health`,
      );
      expect(unauthCleanHealthRes.status).toBe(403);
      expectSecurityHeaders(unauthCleanHealthRes);

      const unauthScriptRes = await fetch(
        `${unauthorizedServer.url}/assets/gymtrack.js`,
      );
      expect(unauthScriptRes.status).toBe(403);
      expectSecurityHeaders(unauthScriptRes);
      expect(await unauthScriptRes.json()).toEqual({
        error: 'ADMIN_ROLE_REQUIRED',
      });

      // Localized FR 403 access denied page
      const deniedFrRes = await fetch(`${unauthorizedServer.url}/?lang=fr`);
      expect(deniedFrRes.status).toBe(403);
      const deniedFrHtml = await deniedFrRes.text();
      expect(deniedFrHtml).toContain('<html lang="fr"');
      expect(deniedFrHtml).toContain('Accès refusé');

      const deniedPageRes = await fetch(`${unauthorizedServer.url}/`);
      expect(deniedPageRes.status).toBe(403);
      expect(deniedPageRes.headers.get('content-type')).toContain('text/html');
      expectSecurityHeaders(deniedPageRes);
      const deniedHtml = await deniedPageRes.text();
      expect(deniedHtml).toContain('<!DOCTYPE html>');
      expect(deniedHtml).toContain('data-testid="admin-access-denied"');
      expect(deniedHtml).toContain('Access Denied — Admin Role Required');
      expect(deniedHtml).not.toContain('off-3017620422003');
      expect(deniedHtml).not.toContain(
        'Initial platform super admin bootstrap',
      );

      const deniedAuditRes = await fetch(
        `${unauthorizedServer.url}/api/audit-logs`,
      );
      expect(deniedAuditRes.status).toBe(403);
      expectSecurityHeaders(deniedAuditRes);
      expect(await deniedAuditRes.json()).toEqual({
        error: 'ADMIN_ROLE_REQUIRED',
      });

      await unauthorizedServer.close();
      unauthorizedServer = undefined;

      // 2. Authorized SUPER_ADMIN server: renders Admin Console and returns immutable audit logs
      authorizedServer = await createGymTrackWebServer({
        mode: 'admin',
        dbPath,
        actorId: superAdminId,
        host: '127.0.0.1',
        port: 0,
      });

      const adminPageRes = await fetch(
        `${authorizedServer.url}/?tab=AUDIT_LOG`,
      );
      expect(adminPageRes.status).toBe(200);
      expect(adminPageRes.headers.get('content-type')).toContain('text/html');
      expectSecurityHeaders(adminPageRes);
      const adminHtml = await adminPageRes.text();
      expect(adminHtml).toContain('<!DOCTYPE html>');
      expectOrbitBrand(adminHtml);
      expect(adminHtml).toContain('Orbit Admin Console');
      expect(adminHtml).toContain('SUPER_ADMIN');
      expect(adminHtml).toContain('data-testid="audit-log-immutable-badge"');
      expect(adminHtml).toContain('Append-Only');
      expect(adminHtml).toContain('VERIFY_FOOD');
      expect(adminHtml).toContain('off-3017620422003');
      expect(adminHtml).toContain(
        'Nutrition label checked against manufacturer spec',
      );
      expect(adminHtml).toContain('Initial platform super admin bootstrap');

      const auditApiRes = await fetch(`${authorizedServer.url}/api/audit-logs`);
      expect(auditApiRes.status).toBe(200);
      expect(auditApiRes.headers.get('content-type')).toContain(
        'application/json',
      );
      expectSecurityHeaders(auditApiRes);
      const auditPayload = (await auditApiRes.json()) as {
        actorId: string;
        actorRole: string;
        count: number;
        auditLogs: {
          action: string;
          targetId: string;
          actorId: string;
          actorRole: string;
          reason: string;
        }[];
      };
      expect(auditPayload.actorId).toBe(superAdminId);
      expect(auditPayload.actorRole).toBe('SUPER_ADMIN');
      expect(auditPayload.count).toBe(2);
      expect(auditPayload.auditLogs.map((entry) => entry.action)).toEqual([
        'VERIFY_FOOD',
        'ASSIGN_ADMIN_ROLE',
      ]);

      // Filtered query on /api/audit-logs
      const filteredRes = await fetch(
        `${authorizedServer.url}/api/audit-logs?action=VERIFY_FOOD`,
      );
      expect(filteredRes.status).toBe(200);
      expectSecurityHeaders(filteredRes);
      const filteredPayload = (await filteredRes.json()) as {
        count: number;
        auditLogs: { action: string; targetId: string }[];
      };
      expect(filteredPayload.count).toBe(1);
      expect(filteredPayload.auditLogs[0]?.action).toBe('VERIFY_FOOD');
      expect(filteredPayload.auditLogs[0]?.targetId).toBe('off-3017620422003');

      // Authorized SUPER_ADMIN can access /api/health and /assets/gymtrack.js
      const authHealthRes = await fetch(`${authorizedServer.url}/api/health`);
      expect(authHealthRes.status).toBe(200);
      expect(await authHealthRes.json()).toEqual({
        ok: true,
        mode: 'admin',
        schemaVersion: migrations.length,
      });

      const authScriptRes = await fetch(
        `${authorizedServer.url}/assets/gymtrack.js`,
      );
      expect(authScriptRes.status).toBe(200);
      expect(authScriptRes.headers.get('cache-control')).toContain('max-age=');

      // Localized FR admin page via ?lang=fr
      const adminFrRes = await fetch(
        `${authorizedServer.url}/?tab=AUDIT_LOG&lang=fr`,
      );
      expect(adminFrRes.status).toBe(200);
      const adminFrHtml = await adminFrRes.text();
      expect(adminFrHtml).toContain('<html lang="fr"');
      expect(adminFrHtml).toContain('Console Admin Orbit');
      expect(adminFrHtml).toContain('Journal d’audit immuable');

      // Direct admin renderer smoke check (escapes custom title, U+2028, and U+2029 cleanly)
      const customDoc = renderAdminWebDocument(
        { actorRole: null },
        { title: 'Admin <Restricted>', theme: 'light', locale: 'fr' },
      );
      expect(customDoc).toContain('<title>Admin &lt;Restricted&gt;</title>');
      expect(customDoc).toContain('<html lang="fr" data-theme="light">');

      const escapedAdminDoc = renderAdminWebDocument(
        {
          actorId: superAdminId,
          actorLabel: 'Admin\u2028Line\u2029</script>',
          actorRole: 'SUPER_ADMIN',
        },
        { locale: 'fr' },
      );
      const adminScriptMatch =
        /<script id="gymtrack-admin-data" type="application\/json">([\s\S]*?)<\/script>/.exec(
          escapedAdminDoc,
        );
      expect(adminScriptMatch?.[1]).toBeTruthy();
      expect(adminScriptMatch![1]).not.toContain('\u2028');
      expect(adminScriptMatch![1]).not.toContain('\u2029');
      expect(adminScriptMatch![1]).toContain('\\u2028');
      expect(adminScriptMatch![1]).toContain('\\u2029');
      expect(adminScriptMatch![1]).not.toContain('</script>');
    } finally {
      if (unauthorizedServer) {
        await unauthorizedServer.close();
      }
      if (authorizedServer) {
        await authorizedServer.close();
      }
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('parses CLI flags cleanly for companion and admin launch modes', () => {
    expect(
      parseWebServerCliArgs([
        '--mode=admin',
        '--port=4500',
        '--host=127.0.0.1',
        '--db=./custom.sqlite',
        '--lang=fr',
      ]),
    ).toMatchObject({
      mode: 'admin',
      port: 4500,
      host: '127.0.0.1',
      dbPath: './custom.sqlite',
      locale: 'fr',
    });

    expect(
      parseWebServerCliArgs([
        '--mode',
        'companion',
        '--port',
        '4173',
        '--token=secret-cli-token',
      ]),
    ).toMatchObject({
      mode: 'companion',
      port: 4173,
      authToken: 'secret-cli-token',
    });
  });

  it('refuses non-loopback bind without auth token and enforces Bearer / HttpOnly cookie auth when token is configured', async () => {
    expect(isLoopbackHost('127.0.0.1')).toBe(true);
    expect(isLoopbackHost('localhost')).toBe(true);
    expect(isLoopbackHost('::1')).toBe(true);
    expect(isLoopbackHost('0.0.0.0')).toBe(false);
    expect(isLoopbackHost('192.168.1.50')).toBe(false);

    await expect(
      createGymTrackWebServer({
        mode: 'companion',
        host: '0.0.0.0',
        port: 0,
        dbPath: ':memory:',
      }),
    ).rejects.toThrow(/AUTH_REQUIRED_FOR_NON_LOOPBACK/);

    // Production browser-assets guard refuses to import vite if pre-built bundle is missing
    await expect(
      getBrowserScript({
        bundlePath: join(tmpdir(), `missing-gymtrack-${randomUUID()}.js`),
        nodeEnv: 'production',
      }),
    ).rejects.toThrow(/WEB_BUNDLE_MISSING/);
    expect(BROWSER_BUNDLE_PATH).toContain('gymtrack.js');

    const authToken = 'super-secret-web-token-2026';
    const serverHandle = await createGymTrackWebServer({
      mode: 'companion',
      host: '127.0.0.1',
      port: 0,
      dbPath: ':memory:',
      authToken,
    });

    try {
      // Public healthcheck remains accessible
      const healthRes = await fetch(`${serverHandle.url}/api/health`);
      expect(healthRes.status).toBe(200);
      expectSecurityHeaders(healthRes);

      // Private endpoints reject unauthenticated requests with 401
      const unauthRoot = await fetch(`${serverHandle.url}/`);
      expect(unauthRoot.status).toBe(401);
      expect(unauthRoot.headers.get('www-authenticate')).toContain('Bearer');
      expectSecurityHeaders(unauthRoot);
      expect(await unauthRoot.text()).toContain(
        '<title>Orbit — Authentication Required</title>',
      );

      const unauthSnapshot = await fetch(`${serverHandle.url}/api/snapshot`);
      expect(unauthSnapshot.status).toBe(401);
      expectSecurityHeaders(unauthSnapshot);

      const unauthExport = await fetch(`${serverHandle.url}/api/export/json`);
      expect(unauthExport.status).toBe(401);

      const wrongTokenRes = await fetch(`${serverHandle.url}/api/snapshot`, {
        headers: { Authorization: 'Bearer wrong-token' },
      });
      expect(wrongTokenRes.status).toBe(401);

      // Valid Bearer token succeeds and sets HttpOnly SameSite=Strict cookie on /
      const authedRoot = await fetch(`${serverHandle.url}/`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      expect(authedRoot.status).toBe(200);
      expectSecurityHeaders(authedRoot);
      const setCookie = authedRoot.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain('gymtrack_web_session=');
      expect(setCookie).toContain('HttpOnly');
      expect(setCookie).toContain('SameSite=Strict');

      // Extracted session cookie authenticates /api/snapshot and /api/export/json
      const cookiePair = setCookie.split(';')[0] ?? '';
      const cookieSnapshot = await fetch(`${serverHandle.url}/api/snapshot`, {
        headers: { Cookie: cookiePair },
      });
      expect(cookieSnapshot.status).toBe(200);

      const cookieExport = await fetch(`${serverHandle.url}/api/export/json`, {
        headers: { Cookie: cookiePair },
      });
      expect(cookieExport.status).toBe(200);
    } finally {
      await serverHandle.close();
    }
  });

  it('loads SQLite foods into AdminWebApp and executes CSRF + RBAC-protected POST admin mutations with immutable audit logs', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'gymtrack-admin-mutations-'));
    const dbPath = join(tempDir, 'admin-mutations.sqlite');
    const superAdminId = randomUUID();
    const supportAdminId = randomUUID();
    const targetUserId = randomUUID();
    const reporterId = randomUUID();
    const abuseReportId = randomUUID();
    const authToken = 'admin-token-secure-99';

    let superAdminServer:
      Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;
    let supportServer:
      Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;

    try {
      const seeded = await setup(dbPath, reporterId);
      try {
        await bootstrapSuperAdmin(seeded.db, {
          userId: superAdminId,
          reason: 'Bootstrap SUPER_ADMIN for mutation test',
          nowIso: '2026-09-10T08:00:00.000Z',
        });
        await assignAdminRole(seeded.db, {
          actorId: superAdminId,
          targetUserId: supportAdminId,
          role: 'SUPPORT',
          reason: 'Grant SUPPORT role for RBAC test',
          nowIso: '2026-09-10T08:05:00.000Z',
        });

        // Seed a custom food in user_foods so AdminWebApp loads real SQLite foods
        await seeded.nutritionCore.customFoods.createUserFood({
          name: 'Skyr Nature 0%',
          brand: 'Nordic Dairy',
          baseQuantity: 100,
          baseUnit: 'g',
          nutrients: {
            energy_kcal: { value: 63, unit: 'kcal' },
            protein: { value: 11, unit: 'g' },
            carbohydrates: { value: 4, unit: 'g' },
            fat: { value: 0.2, unit: 'g' },
          },
          servings: [
            {
              id: '100g',
              label: '100 g',
              unit: 'g',
              amount: 100,
              gramWeight: 100,
            },
          ],
        });

        // Seed an abuse report in reports table
        const reportPayload = {
          id: abuseReportId,
          ownerId: reporterId,
          revision: 1,
          createdAt: '2026-09-10T08:10:00.000Z',
          updatedAt: '2026-09-10T08:10:00.000Z',
          reporterId,
          targetType: 'POST',
          targetId: randomUUID(),
          reason: 'SPAM',
          details: 'Spam link in workout post',
          status: 'OPEN',
          deletedAt: null,
        };
        await seeded.db.run(
          `INSERT INTO reports (id, owner_id, revision, payload, updated_at)
           VALUES (?, ?, 1, ?, ?)`,
          [
            abuseReportId,
            reporterId,
            JSON.stringify(reportPayload),
            reportPayload.updatedAt,
          ],
        );
      } finally {
        seeded.close();
      }

      // 1. SUPER_ADMIN server
      superAdminServer = await createGymTrackWebServer({
        mode: 'admin',
        dbPath,
        actorId: superAdminId,
        authToken,
        host: '127.0.0.1',
        port: 0,
      });

      const authHeaders = {
        Authorization: `Bearer ${authToken}`,
      };
      const postHeaders = {
        ...authHeaders,
        'Content-Type': 'application/json',
        'X-GymTrack-CSRF': '1',
        Origin: superAdminServer.url,
      };

      // Admin HTML loads real SQLite foods (no "No food items loaded.")
      const pageRes = await fetch(`${superAdminServer.url}/?tab=FOOD`, {
        headers: authHeaders,
      });
      expect(pageRes.status).toBe(200);
      const pageHtml = await pageRes.text();
      expect(pageHtml).toContain('Skyr Nature 0%');
      expect(pageHtml).not.toContain('No food items loaded.');

      // CSRF check: missing X-GymTrack-CSRF header -> 403
      const missingCsrf = await fetch(
        `${superAdminServer.url}/api/admin/verify-food`,
        {
          method: 'POST',
          headers: {
            ...authHeaders,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            foodId: 'off-12345',
            provider: 'OPEN_FOOD_FACTS',
            reason: 'Missing CSRF header',
          }),
        },
      );
      expect(missingCsrf.status).toBe(403);
      expect(await missingCsrf.json()).toEqual({
        error: 'CSRF_TOKEN_REQUIRED',
      });

      // CSRF check: mismatched Origin -> 403
      const badOrigin = await fetch(
        `${superAdminServer.url}/api/admin/verify-food`,
        {
          method: 'POST',
          headers: {
            ...postHeaders,
            Origin: 'https://evil.example',
          },
          body: JSON.stringify({
            foodId: 'off-12345',
            provider: 'OPEN_FOOD_FACTS',
            reason: 'Cross-origin attempt',
          }),
        },
      );
      expect(badOrigin.status).toBe(403);
      expect(await badOrigin.json()).toEqual({ error: 'CSRF_ORIGIN_MISMATCH' });

      // POST /api/admin/verify-food
      const verifyRes = await fetch(
        `${superAdminServer.url}/api/admin/verify-food`,
        {
          method: 'POST',
          headers: postHeaders,
          body: JSON.stringify({
            foodId: 'off-12345',
            provider: 'OPEN_FOOD_FACTS',
            reason: 'Verified against manufacturer label',
          }),
        },
      );
      expect(verifyRes.status).toBe(200);
      const verifyJson = (await verifyRes.json()) as {
        override: { status: string };
        auditLog: { action: string };
      };
      expect(verifyJson.override.status).toBe('VERIFIED');
      expect(verifyJson.auditLog.action).toBe('VERIFY_FOOD');

      // POST /api/admin/disable-food
      const disableRes = await fetch(
        `${superAdminServer.url}/api/admin/disable-food`,
        {
          method: 'POST',
          headers: postHeaders,
          body: JSON.stringify({
            foodId: 'off-12345',
            provider: 'OPEN_FOOD_FACTS',
            reason: 'Product recalled / invalid macros',
          }),
        },
      );
      expect(disableRes.status).toBe(200);
      const disableJson = (await disableRes.json()) as {
        override: { status: string };
        auditLog: { action: string };
      };
      expect(disableJson.override.status).toBe('DISABLED');
      expect(disableJson.auditLog.action).toBe('DISABLE_FOOD');

      // POST /api/admin/moderate-report
      const moderateRes = await fetch(
        `${superAdminServer.url}/api/admin/moderate-report`,
        {
          method: 'POST',
          headers: postHeaders,
          body: JSON.stringify({
            reportId: abuseReportId,
            decision: 'ACTIONED',
            reason: 'Removed spam post per community guidelines',
          }),
        },
      );
      expect(moderateRes.status).toBe(200);
      const moderateJson = (await moderateRes.json()) as {
        report: { status: string };
        auditLog: { action: string };
      };
      expect(moderateJson.report.status).toBe('ACTIONED');
      expect(moderateJson.auditLog.action).toBe('MODERATE_REPORT');

      // POST /api/admin/suspend-user
      const suspendRes = await fetch(
        `${superAdminServer.url}/api/admin/suspend-user`,
        {
          method: 'POST',
          headers: postHeaders,
          body: JSON.stringify({
            targetUserId,
            durationDays: 14,
            reason: 'Repeated spam violations',
          }),
        },
      );
      expect(suspendRes.status).toBe(200);
      const suspendJson = (await suspendRes.json()) as {
        auditLog: { action: string; targetId: string };
      };
      expect(suspendJson.auditLog.action).toBe('SUSPEND_USER');
      expect(suspendJson.auditLog.targetId).toBe(targetUserId);

      // POST /api/admin/assign-role
      const assignRes = await fetch(
        `${superAdminServer.url}/api/admin/assign-role`,
        {
          method: 'POST',
          headers: postHeaders,
          body: JSON.stringify({
            targetUserId,
            role: 'MODERATOR',
            reason: 'Onboarded community moderator',
          }),
        },
      );
      expect(assignRes.status).toBe(200);
      const assignJson = (await assignRes.json()) as {
        assignment: { role: string };
        auditLog: { action: string };
      };
      expect(assignJson.assignment.role).toBe('MODERATOR');
      expect(assignJson.auditLog.action).toBe('ASSIGN_ADMIN_ROLE');

      // Verify all mutations wrote immutable audit log records
      const auditRes = await fetch(`${superAdminServer.url}/api/audit-logs`, {
        headers: authHeaders,
      });
      expect(auditRes.status).toBe(200);
      const auditPayload = (await auditRes.json()) as {
        auditLogs: { action: string }[];
      };
      const actions = auditPayload.auditLogs.map((entry) => entry.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'VERIFY_FOOD',
          'DISABLE_FOOD',
          'MODERATE_REPORT',
          'SUSPEND_USER',
          'ASSIGN_ADMIN_ROLE',
        ]),
      );

      // 2. Server-side RBAC check: SUPPORT actor cannot verify food or assign roles
      supportServer = await createGymTrackWebServer({
        mode: 'admin',
        dbPath,
        actorId: supportAdminId,
        host: '127.0.0.1',
        port: 0,
      });

      const forbiddenVerify = await fetch(
        `${supportServer.url}/api/admin/verify-food`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-GymTrack-CSRF': '1',
            Origin: supportServer.url,
          },
          body: JSON.stringify({
            foodId: 'off-12345',
            provider: 'OPEN_FOOD_FACTS',
            reason: 'Unauthorized verify attempt',
          }),
        },
      );
      expect(forbiddenVerify.status).toBe(403);
      expect(await forbiddenVerify.json()).toEqual({
        error: 'ADMIN_PERMISSION_DENIED',
      });
    } finally {
      if (superAdminServer) {
        await superAdminServer.close();
      }
      if (supportServer) {
        await supportServer.close();
      }
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('executes scripts/seed.ts and web/server.ts (companion) via real Node 24 CLI subprocesses', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'gymtrack-cli-companion-'));
    const dbPath = join(tempDir, 'cli-demo.sqlite');
    const repoRoot = resolve(process.cwd());
    const launcherPath = join(repoRoot, 'scripts', 'run-ts.mjs');

    let serverProcess: Awaited<
      ReturnType<typeof startWebCliSubprocess>
    > | null = null;

    try {
      // 1. Seed a real SQLite DB via `node scripts/run-ts.mjs scripts/seed.ts`
      const firstSeed = await runNodeCliSubprocess(
        [
          '--no-warnings=ExperimentalWarning',
          launcherPath,
          'scripts/seed.ts',
          `--db=${dbPath}`,
        ],
        repoRoot,
      );
      expect(firstSeed.code).toBe(0);
      expect(firstSeed.stderr.trim()).toBe('');
      const firstResult = JSON.parse(
        firstSeed.stdout,
      ) as SeedDemoWorkspaceResult;
      expect(firstResult.seeded).toBe(true);
      expect(firstResult.alreadySeeded).toBe(false);
      expect(firstResult.counts.exercises).toBeGreaterThanOrEqual(3);
      expect(firstResult.counts.workouts).toBeGreaterThanOrEqual(1);
      expect(firstResult.counts.diaryEntries).toBeGreaterThanOrEqual(2);
      expect(firstResult.counts.mealPlans).toBeGreaterThanOrEqual(1);

      // 2. Re-run seed CLI against the same DB to verify idempotency
      const secondSeed = await runNodeCliSubprocess(
        [
          '--no-warnings=ExperimentalWarning',
          launcherPath,
          'scripts/seed.ts',
          `--db=${dbPath}`,
        ],
        repoRoot,
      );
      expect(secondSeed.code).toBe(0);
      expect(secondSeed.stderr.trim()).toBe('');
      const secondResult = JSON.parse(
        secondSeed.stdout,
      ) as SeedDemoWorkspaceResult;
      expect(secondResult.seeded).toBe(false);
      expect(secondResult.alreadySeeded).toBe(true);

      // 3. Launch Web Companion against the seeded DB via real CLI subprocess
      serverProcess = await startWebCliSubprocess(
        [
          '--no-warnings=ExperimentalWarning',
          launcherPath,
          'web/server.ts',
          '--mode=companion',
          `--db=${dbPath}`,
          '--port=0',
        ],
        repoRoot,
        'companion',
      );

      const healthRes = await fetch(`${serverProcess.url}/api/health`);
      expect(healthRes.status).toBe(200);
      expectSecurityHeaders(healthRes);
      expect(await healthRes.json()).toEqual({
        ok: true,
        mode: 'companion',
        schemaVersion: migrations.length,
      });

      const diaryRes = await fetch(
        `${serverProcess.url}/?route=diary&lang=en&date=${firstResult.diaryDate}`,
      );
      expect(diaryRes.status).toBe(200);
      expectSecurityHeaders(diaryRes);
      const diaryHtml = await diaryRes.text();
      expect(diaryHtml).toContain('<!DOCTYPE html>');
      expect(diaryHtml).toContain('Demo Greek Yogurt Bowl');
      expect(serverProcess.getStderr().trim()).toBe('');
    } finally {
      if (serverProcess) {
        await serverProcess.stop();
      }
      rmSync(tempDir, { recursive: true, force: true });
    }
  }, 30_000);

  it('executes web/server.ts (admin) via a real Node 24 CLI subprocess with RBAC deny-by-default', async () => {
    const repoRoot = resolve(process.cwd());
    const launcherPath = join(repoRoot, 'scripts', 'run-ts.mjs');

    const serverProcess = await startWebCliSubprocess(
      [
        '--no-warnings=ExperimentalWarning',
        launcherPath,
        'web/server.ts',
        '--mode=admin',
        '--db=:memory:',
        '--port=0',
      ],
      repoRoot,
      'admin',
    );

    try {
      const healthRes = await fetch(`${serverProcess.url}/api/health`);
      expect(healthRes.status).toBe(403);
      expectSecurityHeaders(healthRes);
      expect(await healthRes.json()).toEqual({
        error: 'ADMIN_ROLE_REQUIRED',
      });

      const scriptRes = await fetch(`${serverProcess.url}/assets/gymtrack.js`);
      expect(scriptRes.status).toBe(403);
      expectSecurityHeaders(scriptRes);

      const rootRes = await fetch(`${serverProcess.url}/`);
      expect(rootRes.status).toBe(403);
      expectSecurityHeaders(rootRes);
      const rootHtml = await rootRes.text();
      expect(rootHtml).toContain('<!DOCTYPE html>');
      expect(rootHtml).toContain('data-testid="admin-access-denied"');
      expect(serverProcess.getStderr().trim()).toBe('');
    } finally {
      await serverProcess.stop();
    }
  }, 20_000);
});

function rawHttpGet(
  url: string,
  headers: Record<string, string> = {},
): Promise<{
  statusCode: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}> {
  return new Promise((resolvePromise, rejectPromise) => {
    const req = httpGet(url, { headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.once('end', () => {
        resolvePromise({
          statusCode: res.statusCode ?? 0,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
      res.once('error', rejectPromise);
    });
    req.once('error', rejectPromise);
  });
}

function runNodeCliSubprocess(
  args: string[],
  cwd: string,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });
    child.once('error', rejectPromise);
    child.once('close', (code) => {
      resolvePromise({ code, stdout, stderr });
    });
  });
}

function startWebCliSubprocess(
  args: string[],
  cwd: string,
  expectedMode: 'companion' | 'admin',
): Promise<{
  url: string;
  getStderr: () => string;
  stop: () => Promise<void>;
}> {
  return new Promise((resolvePromise, rejectPromise) => {
    const child = spawn(process.execPath, args, {
      cwd,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    let settled = false;
    let exited = false;
    const readyPattern = new RegExp(
      `\\[GymTrack ${expectedMode}\\] listening at (http:\\/\\/127\\.0\\.0\\.1:\\d+)`,
    );

    const stop = (): Promise<void> => {
      if (exited || child.exitCode !== null) {
        return Promise.resolve();
      }
      return new Promise((resolveStop) => {
        const forceTimer = setTimeout(() => {
          if (!exited) {
            child.kill('SIGKILL');
          }
        }, 3_000);
        child.once('close', () => {
          clearTimeout(forceTimer);
          resolveStop();
        });
        child.kill('SIGTERM');
      });
    };

    const startupTimer = setTimeout(() => {
      if (settled) return;
      settled = true;
      void stop().finally(() => {
        rejectPromise(
          new Error(
            `Timed out waiting for web CLI (${expectedMode}). stdout=${stdout} stderr=${stderr}`,
          ),
        );
      });
    }, 15_000);

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
      if (settled) return;
      const match = readyPattern.exec(stdout);
      if (match?.[1]) {
        settled = true;
        clearTimeout(startupTimer);
        resolvePromise({
          url: match[1],
          getStderr: () => stderr,
          stop,
        });
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    child.once('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(startupTimer);
      rejectPromise(error);
    });

    child.once('close', (code) => {
      exited = true;
      if (settled) return;
      settled = true;
      clearTimeout(startupTimer);
      rejectPromise(
        new Error(
          `Web CLI (${expectedMode}) exited before listening (code=${String(code)}). stdout=${stdout} stderr=${stderr}`,
        ),
      );
    });
  });
}
