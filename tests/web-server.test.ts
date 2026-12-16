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
import { palettes } from '../src/theme/colors';
import { renderAdminWebDocument } from '../web/admin/render';
import { BROWSER_BUNDLE_PATH, getBrowserScript } from '../web/browser-assets';
import type { WebCompanionSnapshot } from '../web/companion/model';
import { renderWebCompanionDocument } from '../web/companion/render';
import {
  SECURITY_HEADERS,
  SESSION_COOKIE_NAME,
  createGymTrackWebServer,
  formatLocalIsoDate,
  isLoopbackHost,
  openNodeSqlite,
  parseAdminTokensEnv,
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

function expectCimeBrand(html: string): void {
  expect(html).toContain(
    '<link rel="icon" type="image/png" href="/assets/cime-icon.png"',
  );
  expect(html).toContain('url("/assets/cime-horizontal.png")');
  expect(html).toContain('url("/assets/cime-horizontal-light.png")');
  expect(html).toContain('url("/assets/fonts/dm-sans-400.woff2")');
  expect(html).toContain('url("/assets/fonts/manrope-700.woff2")');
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
      expect(defaultRootHtml).toContain('<title>Cime —');
      expectCimeBrand(defaultRootHtml);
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
      expect(diaryHtml).toContain('--bg:#061A2A');
      expect(diaryHtml).toContain('--accent:#70E8FF');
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
      expect(historyHtml).toContain(`--bg:${palettes.light.background}`);
      expect(historyHtml).toContain(`--accent:${palettes.light.accent}`);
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
      expect(reportHtml).toContain('font-family:"DM Sans";font-weight:400');
      expect(reportHtml).toContain('font-family:"Manrope";font-weight:700');
      expect(reportHtml.match(/data:font\/woff2;base64,/g)).toHaveLength(2);
      expect(reportHtml).toContain('Séance Haut du Corps');
      expect(reportHtml).toContain('Camille &lt;Athlete&gt;');
      expect(reportHtml).not.toContain('PRIVATE_DIARY_ENTRY_NOTE_DO_NOT_LEAK');
      expect(reportHtml).not.toContain('PRIVATE_FOOD_NOTE_DO_NOT_LEAK');
      expect(reportHtml).not.toContain('SENSITIVE_GLP1_MED_DO_NOT_LEAK');

      // 5. GET /api/export/json (default-safe GDPR export strictly excluding private notes & optional medication)
      const exportRes = await fetch(`${serverHandle.url}/api/export/json`);
      expect(exportRes.status).toBe(200);
      expect(exportRes.headers.get('content-disposition')).toContain(
        'filename="cime-export.json"',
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
      expect(exportJson.appName).toBe('Cime');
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

      for (const filename of [
        'cime-icon.png',
        'cime-horizontal.png',
        'cime-horizontal-light.png',
        'cime-lake.png',
      ]) {
        const brandUrl = `${serverHandle.url}/assets/${filename}`;
        const mark = await fetch(brandUrl);
        expect(mark.status).toBe(200);
        expectSecurityHeaders(mark);
        expect(mark.headers.get('content-type')).toBe('image/png');
        expect(mark.headers.get('cache-control')).toContain('max-age=');
        const image = readFileSync(resolve('assets/images', filename));
        expect(Buffer.from(await mark.arrayBuffer()).equals(image)).toBe(true);
        const head = await fetch(brandUrl, { method: 'HEAD' });
        expect(head.status).toBe(200);
        expect(head.headers.get('content-length')).toBe(String(image.length));
        expect((await head.arrayBuffer()).byteLength).toBe(0);
        expect((await fetch(brandUrl, { method: 'POST' })).status).toBe(405);
      }
      for (const font of ['manrope-700', 'dm-sans-400']) {
        const face = await fetch(
          `${serverHandle.url}/assets/fonts/${font}.woff2`,
        );
        expect(face.status).toBe(200);
        expect(face.headers.get('content-type')).toBe('font/woff2');
        expect(
          Buffer.from(await face.arrayBuffer()).toString('ascii', 0, 4),
        ).toBe('wOF2');
      }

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

      // P3-16: Clean /health liveness probe on web:admin returns minimal 200 without schemaVersion or sensitive fields
      const unauthCleanHealthRes = await fetch(
        `${unauthorizedServer.url}/health`,
      );
      expect(unauthCleanHealthRes.status).toBe(200);
      expectSecurityHeaders(unauthCleanHealthRes);
      expect(await unauthCleanHealthRes.json()).toEqual({
        ok: true,
        mode: 'admin',
      });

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
      expectCimeBrand(adminHtml);
      expect(adminHtml).toContain('Cime Admin Console');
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
      expect(adminFrHtml).toContain('Console Admin Cime');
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
        '<title>Cime — Authentication Required</title>',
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

  it('runs web:companion and web:admin concurrently on the same disk SQLite DB without SQLITE_BUSY (P1-26) and supports editable Companion POST routes + Supabase env config (P0-09)', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'gymtrack-concurrent-web-'));
    const dbPath = join(tempDir, 'shared.sqlite');
    const ownerId = randomUUID();
    const superAdminId = randomUUID();
    let companionServer:
      Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;
    let adminServer:
      Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;

    try {
      const seeded = await setup(dbPath, ownerId);
      try {
        await bootstrapSuperAdmin(seeded.db, {
          userId: superAdminId,
          reason: 'Concurrent server admin bootstrap',
          nowIso: '2026-09-12T08:00:00.000Z',
        });
      } finally {
        seeded.close();
      }

      // Verify openNodeSqlite sets WAL + busy_timeout=5000 + foreign_keys=ON (P1-26)
      const probeDb = openNodeSqlite(dbPath);
      try {
        const journalRow = await probeDb.db.first<{ journal_mode: string }>(
          'PRAGMA journal_mode;',
        );
        const busyRow = await probeDb.db.first<{ timeout: number }>(
          'PRAGMA busy_timeout;',
        );
        const fkRow = await probeDb.db.first<{ foreign_keys: number }>(
          'PRAGMA foreign_keys;',
        );
        expect(journalRow?.journal_mode.toLowerCase()).toBe('wal');
        expect(busyRow?.timeout).toBe(5000);
        expect(fkRow?.foreign_keys).toBe(1);
      } finally {
        probeDb.close();
      }

      // Start BOTH servers concurrently on the same SQLite file (P1-26: WAL + busy_timeout=5000)
      [companionServer, adminServer] = await Promise.all([
        createGymTrackWebServer({
          mode: 'companion',
          dbPath,
          ownerId,
          supabaseUrl: 'https://demo-project.supabase.co',
          supabaseAnonKey: 'anon-demo-key-12345',
          host: '127.0.0.1',
          port: 0,
          locale: 'fr',
          diaryDate: '2026-09-12',
        }),
        createGymTrackWebServer({
          mode: 'admin',
          dbPath,
          actorId: superAdminId,
          host: '127.0.0.1',
          port: 0,
        }),
      ]);

      // Supabase config injected -> cloudConfigured = true, cloudNoticeCode = null
      const initialSnapRes = await fetch(`${companionServer.url}/api/snapshot`);
      expect(initialSnapRes.status).toBe(200);
      const initialSnap = (await initialSnapRes.json()) as WebCompanionSnapshot;
      expect(initialSnap.login.cloudConfigured).toBe(true);
      expect(initialSnap.login.cloudNoticeCode).toBeNull();

      // CSRF protection enforced on companion POST endpoints
      const missingCsrf = await fetch(
        `${companionServer.url}/api/companion/routines`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Should fail CSRF' }),
        },
      );
      expect(missingCsrf.status).toBe(403);
      expect(await missingCsrf.json()).toEqual({
        error: 'CSRF_TOKEN_REQUIRED',
      });

      const companionPostHeaders = {
        'Content-Type': 'application/json',
        'X-GymTrack-CSRF': '1',
        Origin: companionServer.url,
      };
      const adminPostHeaders = {
        'Content-Type': 'application/json',
        'X-GymTrack-CSRF': '1',
        Origin: adminServer.url,
      };

      // Concurrent writes across web:companion and web:admin on the same SQLite DB
      const [
        createRoutineRes,
        createRecipeRes,
        updateGoalsRes,
        adminVerifyRes,
      ] = await Promise.all([
        fetch(`${companionServer.url}/api/companion/routines`, {
          method: 'POST',
          headers: companionPostHeaders,
          body: JSON.stringify({
            name: 'PPL Push PC',
            notes: 'Prepared on desktop',
          }),
        }),
        fetch(`${companionServer.url}/api/companion/recipes`, {
          method: 'POST',
          headers: companionPostHeaders,
          body: JSON.stringify({
            name: 'Bowl Poulet Riz',
            totalServings: 2,
            ingredients: [
              {
                foodName: 'Blanc de poulet',
                servingDescription: '200 g',
                servings: 1,
                gramWeight: 200,
                calories: 240,
                protein: 46,
                carbohydrates: 0,
                fat: 5,
              },
            ],
          }),
        }),
        fetch(`${companionServer.url}/api/companion/goals`, {
          method: 'POST',
          headers: companionPostHeaders,
          body: JSON.stringify({
            mode: 'GRAMS',
            targetCalories: 1950,
            proteinG: 145,
            carbsG: 205,
            fatG: 62,
          }),
        }),
        fetch(`${adminServer.url}/api/admin/verify-food`, {
          method: 'POST',
          headers: adminPostHeaders,
          body: JSON.stringify({
            foodId: 'off-concurrent-1',
            provider: 'OPEN_FOOD_FACTS',
            reason: 'Concurrent WAL write test',
          }),
        }),
      ]);

      expect(createRoutineRes.status).toBe(201);
      const createdRoutine = (await createRoutineRes.json()) as {
        ok: boolean;
        routine: { id: string; name: string };
      };
      expect(createdRoutine.ok).toBe(true);
      expect(createdRoutine.routine.name).toBe('PPL Push PC');

      expect(createRecipeRes.status).toBe(201);
      expect(updateGoalsRes.status).toBe(200);
      expect(adminVerifyRes.status).toBe(200);

      // Edit existing routine via POST /api/companion/routines
      const editRoutineRes = await fetch(
        `${companionServer.url}/api/companion/routines/`,
        {
          method: 'POST',
          headers: companionPostHeaders,
          body: JSON.stringify({
            id: createdRoutine.routine.id,
            name: 'PPL Push PC v2',
            notes: 'Updated notes',
          }),
        },
      );
      expect(editRoutineRes.status).toBe(200);

      // Snapshot reflects all 3 persisted writes cleanly
      const updatedSnap = (await (
        await fetch(`${companionServer.url}/api/snapshot`)
      ).json()) as WebCompanionSnapshot;
      expect(
        updatedSnap.routines.routines.some(
          (r) => r.routine.name === 'PPL Push PC v2',
        ),
      ).toBe(true);
      expect(
        updatedSnap.recipes.userRecipes.some(
          (r) => r.recipe.name === 'Bowl Poulet Riz',
        ),
      ).toBe(true);
      expect(updatedSnap.diary.dailyGoal?.effectiveCalories).toBe(1950);
    } finally {
      if (companionServer) await companionServer.close();
      if (adminServer) await adminServer.close();
      rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 50,
      });
    }
  });

  it('hardens Admin Web: rejects raw token cookies, rate-limits /api/auth/session, CSRF-protects /api/auth/logout, handles trailing slashes, maps multi-admin tokens, and exposes minimal /health (P1-21 & P3-16)', async () => {
    const aliceId = randomUUID();
    const bobId = randomUUID();
    const aliceToken = 'alice-super-admin-token-2026';
    const bobToken = 'bob-support-token-2026';

    // 1. parseAdminTokensEnv parses both JSON and CSV formats
    expect(
      parseAdminTokensEnv(
        JSON.stringify({ [aliceToken]: aliceId, [bobToken]: bobId }),
      ),
    ).toEqual({
      [aliceToken]: aliceId,
      [bobToken]: bobId,
    });
    expect(
      parseAdminTokensEnv(`${aliceToken}:${aliceId},${bobToken}:${bobId}`),
    ).toEqual({
      [aliceToken]: aliceId,
      [bobToken]: bobId,
    });

    const tempDir = mkdtempSync(join(tmpdir(), 'gymtrack-admin-hardening-'));
    const dbPath = join(tempDir, 'admin-hardening.sqlite');
    let server: Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;

    try {
      const seeded = await setup(dbPath, aliceId);
      try {
        await bootstrapSuperAdmin(seeded.db, {
          userId: aliceId,
          reason: 'Bootstrap Alice SUPER_ADMIN',
          nowIso: '2026-09-12T08:00:00.000Z',
        });
        await assignAdminRole(seeded.db, {
          actorId: aliceId,
          targetUserId: bobId,
          role: 'SUPPORT',
          reason: 'Assign Bob SUPPORT',
          nowIso: '2026-09-12T08:05:00.000Z',
        });
      } finally {
        seeded.close();
      }

      server = await createGymTrackWebServer({
        mode: 'admin',
        dbPath,
        adminTokens: {
          [aliceToken]: aliceId,
          [bobToken]: bobId,
        },
        authSessionRateLimit: {
          maxAttempts: 3,
          windowMs: 60_000,
        },
        host: '127.0.0.1',
        port: 0,
      });

      // P3-16: GET /health works unauthenticated with minimal payload (no schemaVersion)
      const probeRes = await fetch(`${server.url}/health`);
      expect(probeRes.status).toBe(200);
      expect(await probeRes.json()).toEqual({ ok: true, mode: 'admin' });

      // Private routes stay strictly 401 without auth
      expect((await fetch(`${server.url}/`)).status).toBe(401);
      expect((await fetch(`${server.url}/api/audit-logs`)).status).toBe(401);
      expect((await fetch(`${server.url}/api/health`)).status).toBe(401);

      // P1-21: Raw token in cookie MUST be rejected (only HMAC-signed cookie accepted)
      const rawCookieRes = await fetch(`${server.url}/api/audit-logs`, {
        headers: { Cookie: `${SESSION_COOKIE_NAME}=${aliceToken}` },
      });
      expect(rawCookieRes.status).toBe(401);

      // Obtain real HMAC-signed cookie via POST /api/auth/session
      const sessionRes = await fetch(`${server.url}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: aliceToken }),
      });
      expect(sessionRes.status).toBe(200);
      const setCookie = sessionRes.headers.get('set-cookie') ?? '';
      const cookiePair = setCookie.split(';')[0] ?? '';
      expect(cookiePair).not.toContain(aliceToken);

      // HMAC cookie authenticates Alice and supports trailing slash on POST /api/admin/verify-food/ (no 405!)
      const trailingSlashVerify = await fetch(
        `${server.url}/api/admin/verify-food/`,
        {
          method: 'POST',
          headers: {
            Cookie: cookiePair,
            'Content-Type': 'application/json',
            'X-GymTrack-CSRF': '1',
            Origin: server.url,
          },
          body: JSON.stringify({
            foodId: 'off-slash-test',
            provider: 'OPEN_FOOD_FACTS',
            reason: 'Verified via trailing slash endpoint',
          }),
        },
      );
      expect(trailingSlashVerify.status).toBe(200);
      const verifyPayload = (await trailingSlashVerify.json()) as {
        auditLog: { actorId: string; actorRole: string };
      };
      expect(verifyPayload.auditLog.actorId).toBe(aliceId);
      expect(verifyPayload.auditLog.actorRole).toBe('SUPER_ADMIN');

      // Multi-admin accountability: Bob's token resolves Bob's SUPPORT role (denied on verify-food, allowed on audit-logs)
      const bobVerify = await fetch(`${server.url}/api/admin/verify-food`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bobToken}`,
          'Content-Type': 'application/json',
          'X-GymTrack-CSRF': '1',
          Origin: server.url,
        },
        body: JSON.stringify({
          foodId: 'off-bob-test',
          provider: 'OPEN_FOOD_FACTS',
          reason: 'Should fail for SUPPORT',
        }),
      });
      expect(bobVerify.status).toBe(403);
      expect(await bobVerify.json()).toEqual({
        error: 'ADMIN_PERMISSION_DENIED',
      });

      const bobAudit = await fetch(`${server.url}/api/audit-logs`, {
        headers: { Authorization: `Bearer ${bobToken}` },
      });
      expect(bobAudit.status).toBe(200);
      const bobAuditJson = (await bobAudit.json()) as {
        actorId: string;
        actorRole: string;
      };
      expect(bobAuditJson.actorId).toBe(bobId);
      expect(bobAuditJson.actorRole).toBe('SUPPORT');

      // P1-21: CSRF protection on POST /api/auth/logout
      const logoutNoCsrf = await fetch(`${server.url}/api/auth/logout`, {
        method: 'POST',
      });
      expect(logoutNoCsrf.status).toBe(403);
      expect(await logoutNoCsrf.json()).toEqual({
        error: 'CSRF_TOKEN_REQUIRED',
      });

      const logoutOk = await fetch(`${server.url}/api/auth/logout`, {
        method: 'POST',
        headers: {
          'X-GymTrack-CSRF': '1',
          Origin: server.url,
        },
      });
      expect(logoutOk.status).toBe(200);
      expect(logoutOk.headers.get('set-cookie')).toContain('Max-Age=0');

      // P1-21: Rate limiter on POST /api/auth/session -> 429 after maxAttempts (already used 1 above, 2 more -> 4th is 429)
      for (let i = 0; i < 2; i += 1) {
        const badRes = await fetch(`${server.url}/api/auth/session`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: 'wrong-token' }),
        });
        expect(badRes.status).toBe(401);
      }
      const rateLimitedRes = await fetch(`${server.url}/api/auth/session`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: aliceToken }),
      });
      expect(rateLimitedRes.status).toBe(429);
      expect(rateLimitedRes.headers.get('retry-after')).toBeTruthy();
      expect(await rateLimitedRes.json()).toEqual({
        error: 'TOO_MANY_REQUESTS',
      });
    } finally {
      if (server) await server.close();
      rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 50,
      });
    }
  });

  it('supports local calendar dates, ?range=7|30|90, POST /api/companion/programs, Dark Mode print CSS, SSR snapshot hydration, and Admin theme toggle (P2-20 & P3-13)', async () => {
    // 1. Local calendar date helper avoids UTC off-by-one
    const sampleLocal = new Date(2026, 8, 5, 0, 15, 0);
    expect(formatLocalIsoDate(sampleLocal)).toBe('2026-09-05');

    const tempDir = mkdtempSync(join(tmpdir(), 'gymtrack-p2-20-p3-13-'));
    const dbPath = join(tempDir, 'companion-p3.sqlite');
    const ownerId = randomUUID();
    const superAdminId = randomUUID();
    let companionServer:
      Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;
    let adminServer:
      Awaited<ReturnType<typeof createGymTrackWebServer>> | undefined;

    try {
      const { diaryDate } = await seedCompanionDiskDb(dbPath, ownerId);
      const seededAdmin = await setup(dbPath, superAdminId);
      try {
        await bootstrapSuperAdmin(seededAdmin.db, {
          userId: superAdminId,
          reason: 'Bootstrap admin for theme toggle SSR check',
          nowIso: '2026-09-05T10:00:00.000Z',
        });
      } finally {
        seededAdmin.close();
      }

      companionServer = await createGymTrackWebServer({
        mode: 'companion',
        dbPath,
        ownerId,
        host: '127.0.0.1',
        port: 0,
        locale: 'fr',
        diaryDate,
      });

      // Invalid calendar date (?date=2026-02-31) falls back cleanly to configured/local diaryDate
      const invalidDateSnap = (await (
        await fetch(`${companionServer.url}/api/snapshot?date=2026-02-31`)
      ).json()) as WebCompanionSnapshot;
      expect(invalidDateSnap.diary.diaryDate).toBe('2026-09-05');

      // ?range=7, 30, 90 compute exact date windows on /api/snapshot and /reports
      for (const [range, expectedStart] of [
        [7, '2026-08-30'],
        [30, '2026-08-07'],
        [90, '2026-06-08'],
      ] as const) {
        const rangeRes = await fetch(
          `${companionServer.url}/api/snapshot?range=${range}`,
        );
        expect(rangeRes.status).toBe(200);
        const rangeJson = (await rangeRes.json()) as WebCompanionSnapshot & {
          reportRangeDays: number;
          programs: unknown[];
        };
        expect(rangeJson.reportRangeDays).toBe(range);
        expect(rangeJson.reports.endDate).toBe('2026-09-05');
        expect(rangeJson.reports.startDate).toBe(expectedStart);
      }

      // /reports SSR includes 7 j / 30 j / 90 j selector, SVG trend charts, Dark Mode print CSS override, and hydrated snapshot payload
      const reportsDarkHtml = await (
        await fetch(`${companionServer.url}/reports?range=90&theme=dark`)
      ).text();
      expect(reportsDarkHtml).toContain('data-testid="reports-range-7"');
      expect(reportsDarkHtml).toContain('data-testid="reports-range-30"');
      expect(reportsDarkHtml).toContain('data-testid="reports-range-90"');
      expect(reportsDarkHtml).toContain(
        'data-testid="reports-weight-trend-svg"',
      );
      expect(reportsDarkHtml).toContain(
        'data-testid="reports-volume-trend-svg"',
      );
      expect(reportsDarkHtml).toContain(":root[data-theme='dark']");
      expect(reportsDarkHtml).toContain('background: #ffffff !important');
      expect(reportsDarkHtml).toContain('color: #061A2A !important');

      // Hydrated SSR script embeds full snapshot + programs + rangeDays so browser avoids double /api/snapshot fetch on boot
      const bootstrapMatch =
        /<script id="gymtrack-companion-data" type="application\/json">([\s\S]*?)<\/script>/.exec(
          reportsDarkHtml,
        );
      expect(bootstrapMatch?.[1]).toBeTruthy();
      const bootstrapData = JSON.parse(bootstrapMatch![1]!) as {
        rangeDays: number;
        programs: unknown[];
        snapshot: WebCompanionSnapshot;
      };
      expect(bootstrapData.rangeDays).toBe(90);
      expect(bootstrapData.snapshot.ownerId).toBe(ownerId);
      expect(bootstrapData.snapshot.reports.startDate).toBe('2026-06-08');

      // POST /api/companion/programs enforces CSRF
      const noCsrfProg = await fetch(
        `${companionServer.url}/api/companion/programs`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Should fail CSRF' }),
        },
      );
      expect(noCsrfProg.status).toBe(403);
      expect(await noCsrfProg.json()).toEqual({ error: 'CSRF_TOKEN_REQUIRED' });

      // Create & edit program via POST /api/companion/programs
      const routineId = bootstrapData.snapshot.routines.routines[0]!.routine.id;
      const postHeaders = {
        'Content-Type': 'application/json',
        'X-GymTrack-CSRF': '1',
        Origin: companionServer.url,
      };
      const createProgRes = await fetch(
        `${companionServer.url}/api/companion/programs`,
        {
          method: 'POST',
          headers: postHeaders,
          body: JSON.stringify({
            name: 'Force 4 jours',
            notes: 'Cycle 12 semaines',
            routineIds: [routineId],
            setActive: true,
          }),
        },
      );
      expect(createProgRes.status).toBe(201);
      const createdProg = (await createProgRes.json()) as {
        ok: boolean;
        program: { id: string; name: string; notes: string };
        activeProgramId: string | null;
      };
      expect(createdProg.ok).toBe(true);
      expect(createdProg.program.name).toBe('Force 4 jours');
      expect(createdProg.activeProgramId).toBe(createdProg.program.id);

      const editProgRes = await fetch(
        `${companionServer.url}/api/companion/programs`,
        {
          method: 'POST',
          headers: postHeaders,
          body: JSON.stringify({
            id: createdProg.program.id,
            name: 'Force 4 jours (Deload)',
            notes: 'Semaine 4 légère',
            routineIds: [routineId],
            setActive: true,
          }),
        },
      );
      expect(editProgRes.status).toBe(200);

      // Snapshot & /routines SSR reflect updated program
      const updatedSnap = (await (
        await fetch(`${companionServer.url}/api/snapshot`)
      ).json()) as WebCompanionSnapshot & {
        programs: {
          id: string;
          name: string;
          notes: string;
          isActive: boolean;
          routines: { routineId: string; routineName: string }[];
        }[];
      };
      expect(updatedSnap.programs).toHaveLength(1);
      expect(updatedSnap.programs[0]).toMatchObject({
        id: createdProg.program.id,
        name: 'Force 4 jours (Deload)',
        notes: 'Semaine 4 légère',
        isActive: true,
      });
      expect(updatedSnap.programs[0]?.routines[0]?.routineId).toBe(routineId);

      const routinesHtml = await (
        await fetch(`${companionServer.url}/routines`)
      ).text();
      expect(routinesHtml).toContain('Force 4 jours (Deload)');
      expect(routinesHtml).toContain('Programmes d’entraînement');

      // Admin Web SSR includes Light/Dark theme toggle when authenticated
      adminServer = await createGymTrackWebServer({
        mode: 'admin',
        dbPath,
        actorId: superAdminId,
        host: '127.0.0.1',
        port: 0,
      });
      const adminHtml = await (
        await fetch(`${adminServer.url}/?theme=dark&lang=fr`)
      ).text();
      expect(adminHtml).toContain('data-testid="admin-theme-toggle"');
      expect(adminHtml).toContain('Thème clair');
      expect(adminHtml).toContain('background: #ffffff !important');
      expect(adminHtml).toContain('color: #061A2A !important');
    } finally {
      if (companionServer) await companionServer.close();
      if (adminServer) await adminServer.close();
      rmSync(tempDir, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 50,
      });
    }
  });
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
