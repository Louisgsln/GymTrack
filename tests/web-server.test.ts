import { spawn } from 'node:child_process';
import { randomUUID, type UUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SeedDemoWorkspaceResult } from '../scripts/seed';
import { bootstrapSuperAdmin, verifyFood } from '../src/services/adminService';
import type { UserDataExportJson } from '../src/services/dataExport';
import { renderAdminWebDocument } from '../web/admin/render';
import type { WebCompanionSnapshot } from '../web/companion/model';
import { renderWebCompanionDocument } from '../web/companion/render';
import {
  SECURITY_HEADERS,
  createGymTrackWebServer,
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
  expect(response.headers.get('content-security-policy')).toBe(
    SECURITY_HEADERS['Content-Security-Policy'],
  );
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
        schemaVersion: 18,
      });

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
      expect(diaryHtml).toContain('#222B2B');
      expect(diaryHtml).toContain('#A6CAC6');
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
      expect(historyHtml).toContain('#F5F4F0');
      expect(historyHtml).toContain('#285B5F');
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

      // 1. Unauthorized actor server: Access Denied on GET / and 403 on GET /api/audit-logs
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
      expect(unauthHealthRes.status).toBe(200);
      expectSecurityHeaders(unauthHealthRes);
      expect(await unauthHealthRes.json()).toEqual({
        ok: true,
        mode: 'admin',
        schemaVersion: 18,
      });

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
      expect(adminHtml).toContain('GymTrack Admin Console');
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

      // Direct admin renderer smoke check (escapes custom title cleanly)
      const customDoc = renderAdminWebDocument(
        { actorRole: null },
        { title: 'Admin <Restricted>', theme: 'light' },
      );
      expect(customDoc).toContain('<title>Admin &lt;Restricted&gt;</title>');
      expect(customDoc).toContain('data-theme="light"');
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
      parseWebServerCliArgs(['--mode', 'companion', '--port', '4173']),
    ).toMatchObject({
      mode: 'companion',
      port: 4173,
    });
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
        schemaVersion: 18,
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
      expect(healthRes.status).toBe(200);
      expectSecurityHeaders(healthRes);
      expect(await healthRes.json()).toEqual({
        ok: true,
        mode: 'admin',
        schemaVersion: 18,
      });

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
