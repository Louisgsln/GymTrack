import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assignAdminRole,
  bootstrapSuperAdmin,
  CONTENT_CATALOG_ACTIONS,
  disableFood,
  getActiveAdminRole,
  getAdminFoodOverride,
  listAdminAuditLogs,
  listAdminFoodOverrides,
  listAdminRoles,
  mergeDuplicateFoods,
  moderateAbuseReport,
  recordContentCatalogAction,
  recordUserSuspension,
  requireAdminCapability,
  resolveFoodReport,
  revokeAdminRole,
  verifyFood,
} from '../src/services/adminService';
import { submitFoodReport } from '../src/services/foodCatalog';
import { submitReport } from '../src/services/socialFeed';
import {
  ADMIN_CAPABILITIES,
  ADMIN_CAPABILITY_KEYS,
  ADMIN_ROLES,
  roleHasAdminCapability,
  type AdminRole,
} from '../src/types/adminAudit';
import { DomainError } from '../src/utils/errors';
import { setup } from './helpers/database';

async function expectDomainError(
  promise: Promise<unknown>,
  expectedCode: DomainError['code'],
): Promise<void> {
  await expect(promise).rejects.toSatisfy(
    (err: unknown) => err instanceof DomainError && err.code === expectedCode,
  );
}

async function countRows(
  db: Awaited<ReturnType<typeof setup>>['db'],
  table: string,
): Promise<number> {
  const row = await db.first<{ count: number }>(
    `SELECT COUNT(*) AS count FROM ${table}`,
  );
  return Number(row?.count ?? 0);
}

describe('Admin RBAC, Food/Content/Moderation Operations & Immutable Audit Log (§185–§188)', () => {
  it('enforces bootstrapSuperAdmin guard and full 4-role RBAC capability matrix', async () => {
    const sys = await setup();
    try {
      const superAdminId = randomUUID();
      const secondSuperAdminId = randomUUID();
      const supportId = randomUUID();
      const moderatorId = randomUUID();
      const contentAdminId = randomUUID();
      const regularUserId = randomUUID();

      // Initially no active admin role
      expect(await getActiveAdminRole(sys.db, regularUserId)).toBeNull();
      await expectDomainError(
        requireAdminCapability(sys.db, regularUserId, 'AUDIT_LOG_READ'),
        'ADMIN_ROLE_REQUIRED',
      );

      // 1. First SUPER_ADMIN bootstrap succeeds when 0 active SUPER_ADMIN exist
      const boot = await bootstrapSuperAdmin(sys.db, {
        userId: superAdminId,
        nowIso: '2026-09-21T08:00:00.000Z',
      });
      expect(boot.assignment.role).toBe('SUPER_ADMIN');
      expect(boot.assignment.revokedAt).toBeNull();
      expect(boot.auditLog.action).toBe('ASSIGN_ADMIN_ROLE');
      expect(await getActiveAdminRole(sys.db, superAdminId)).toBe(
        'SUPER_ADMIN',
      );

      // 2. Anonymous second bootstrap is rejected and leaves 0 extra audit rows
      const auditCountBefore = await countRows(sys.db, 'admin_audit_logs');
      await expectDomainError(
        bootstrapSuperAdmin(sys.db, {
          userId: secondSuperAdminId,
          nowIso: '2026-09-21T08:01:00.000Z',
        }),
        'ADMIN_PERMISSION_DENIED',
      );
      expect(await getActiveAdminRole(sys.db, secondSuperAdminId)).toBeNull();
      expect(await countRows(sys.db, 'admin_audit_logs')).toBe(
        auditCountBefore,
      );

      // 3. Assign SUPPORT, MODERATOR, CONTENT_ADMIN as SUPER_ADMIN
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: supportId,
        role: 'SUPPORT',
        reason: 'Onboard support specialist',
        nowIso: '2026-09-21T08:02:00.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: moderatorId,
        role: 'MODERATOR',
        reason: 'Onboard community moderator',
        nowIso: '2026-09-21T08:03:00.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: contentAdminId,
        role: 'CONTENT_ADMIN',
        reason: 'Onboard nutrition/content admin',
        nowIso: '2026-09-21T08:04:00.000Z',
      });

      // Non-SUPER_ADMIN cannot bootstrap a SUPER_ADMIN
      await expectDomainError(
        bootstrapSuperAdmin(sys.db, {
          userId: secondSuperAdminId,
          actorId: contentAdminId,
          nowIso: '2026-09-21T08:05:00.000Z',
        }),
        'ADMIN_PERMISSION_DENIED',
      );

      // Non-admin actor cannot bootstrap a SUPER_ADMIN
      await expectDomainError(
        bootstrapSuperAdmin(sys.db, {
          userId: secondSuperAdminId,
          actorId: regularUserId,
          nowIso: '2026-09-21T08:05:30.000Z',
        }),
        'ADMIN_ROLE_REQUIRED',
      );

      // Existing SUPER_ADMIN CAN bootstrap another SUPER_ADMIN
      const secondBoot = await bootstrapSuperAdmin(sys.db, {
        userId: secondSuperAdminId,
        actorId: superAdminId,
        nowIso: '2026-09-21T08:06:00.000Z',
      });
      expect(secondBoot.assignment.role).toBe('SUPER_ADMIN');
      expect(secondBoot.assignment.grantedBy).toBe(superAdminId);

      // Exhaustively verify all 4 roles x all 12 capabilities against SQLite
      const roleActors: Record<AdminRole, string> = {
        SUPPORT: supportId,
        MODERATOR: moderatorId,
        CONTENT_ADMIN: contentAdminId,
        SUPER_ADMIN: superAdminId,
      };

      for (const role of ADMIN_ROLES) {
        const actorId = roleActors[role];
        for (const capability of ADMIN_CAPABILITY_KEYS) {
          const expectedAllowed = roleHasAdminCapability(role, capability);
          expect(ADMIN_CAPABILITIES[role].includes(capability)).toBe(
            expectedAllowed,
          );
          if (expectedAllowed) {
            expect(
              await requireAdminCapability(sys.db, actorId, capability),
            ).toBe(role);
          } else {
            await expectDomainError(
              requireAdminCapability(sys.db, actorId, capability),
              'ADMIN_PERMISSION_DENIED',
            );
          }
        }
      }

      // Revoke SUPPORT role -> immediately loses all access
      const revoked = await revokeAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: supportId,
        reason: 'Rotation completed',
        nowIso: '2026-09-21T08:10:00.000Z',
      });
      expect(revoked.assignment.revokedAt).toBe('2026-09-21T08:10:00.000Z');
      expect(await getActiveAdminRole(sys.db, supportId)).toBeNull();
      await expectDomainError(
        requireAdminCapability(sys.db, supportId, 'FOOD_INSPECT'),
        'ADMIN_ROLE_REQUIRED',
      );

      // Revoking second SUPER_ADMIN succeeds, then revoking sole remaining SUPER_ADMIN is denied
      await revokeAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: secondSuperAdminId,
        reason: 'Remove backup super admin',
        nowIso: '2026-09-21T08:11:00.000Z',
      });
      await expectDomainError(
        revokeAdminRole(sys.db, {
          actorId: superAdminId,
          targetUserId: superAdminId,
          reason: 'Cannot lock out system',
          nowIso: '2026-09-21T08:12:00.000Z',
        }),
        'ADMIN_PERMISSION_DENIED',
      );

      const activeRoles = await listAdminRoles(sys.db);
      expect(activeRoles.map((r) => r.role).sort()).toEqual([
        'CONTENT_ADMIN',
        'MODERATOR',
        'SUPER_ADMIN',
      ]);
      const allRoles = await listAdminRoles(sys.db, { includeRevoked: true });
      expect(allRoles).toHaveLength(5);
    } finally {
      sys.close();
    }
  });

  it('rejects unauthorized mutations with 0 DB changes and 0 audit rows', async () => {
    const sys = await setup();
    try {
      const superAdminId = randomUUID();
      const supportId = randomUUID();
      const moderatorId = randomUUID();
      const contentAdminId = randomUUID();
      const noRoleUserId = randomUUID();

      await bootstrapSuperAdmin(sys.db, {
        userId: superAdminId,
        nowIso: '2026-09-21T09:00:00.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: supportId,
        role: 'SUPPORT',
        reason: 'Setup support',
        nowIso: '2026-09-21T09:00:01.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: moderatorId,
        role: 'MODERATOR',
        reason: 'Setup moderator',
        nowIso: '2026-09-21T09:00:02.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: contentAdminId,
        role: 'CONTENT_ADMIN',
        reason: 'Setup content admin',
        nowIso: '2026-09-21T09:00:03.000Z',
      });

      const foodReport = await submitFoodReport(sys.repo, sys.repo.ownerId, {
        provider: 'OPEN_FOOD_FACTS',
        externalId: 'off-999',
        foodName: 'Greek Yogurt',
        reason: 'INCORRECT_CALORIES',
        comment: 'Label shows 59 kcal',
      });

      const abuseReport = await submitReport(
        sys.db,
        sys.repo,
        sys.repo.ownerId,
        {
          targetType: 'POST',
          targetId: randomUUID(),
          reason: 'SPAM',
          details: 'Repeated spam links',
        },
      );

      const auditBefore = await countRows(sys.db, 'admin_audit_logs');
      const overridesBefore = await countRows(sys.db, 'admin_food_overrides');
      const rolesBefore = await countRows(sys.db, 'admin_roles');

      // No role -> ADMIN_ROLE_REQUIRED
      await expectDomainError(
        verifyFood(sys.db, {
          actorId: noRoleUserId,
          foodId: 'off-999',
          provider: 'OPEN_FOOD_FACTS',
          reason: 'Unauthorized verify',
        }),
        'ADMIN_ROLE_REQUIRED',
      );
      await expectDomainError(
        listAdminAuditLogs(sys.db, { actorId: noRoleUserId }),
        'ADMIN_ROLE_REQUIRED',
      );

      // SUPPORT cannot resolve food report, verify/disable/merge food, manage content, moderate abuse, suspend user, or assign roles
      await expectDomainError(
        resolveFoodReport(sys.db, sys.repo, {
          actorId: supportId,
          reportId: foodReport.id,
          resolutionStatus: 'RESOLVED',
          reason: 'Support cannot resolve',
        }),
        'ADMIN_PERMISSION_DENIED',
      );
      await expectDomainError(
        verifyFood(sys.db, {
          actorId: supportId,
          foodId: 'off-999',
          provider: 'OPEN_FOOD_FACTS',
          reason: 'Support cannot verify',
        }),
        'ADMIN_PERMISSION_DENIED',
      );
      await expectDomainError(
        disableFood(sys.db, {
          actorId: moderatorId,
          foodId: 'off-999',
          provider: 'OPEN_FOOD_FACTS',
          reason: 'Moderator cannot disable food',
        }),
        'ADMIN_PERMISSION_DENIED',
      );
      await expectDomainError(
        mergeDuplicateFoods(sys.db, {
          actorId: moderatorId,
          duplicateFoodId: 'off-dup',
          canonicalFoodId: 'off-999',
          provider: 'OPEN_FOOD_FACTS',
          reason: 'Moderator cannot merge',
        }),
        'ADMIN_PERMISSION_DENIED',
      );
      await expectDomainError(
        recordContentCatalogAction(sys.db, {
          actorId: moderatorId,
          action: 'MANAGE_PROGRAM_TEMPLATE',
          targetId: 'prog-1',
          reason: 'Moderator cannot manage programs',
          details: { change: 'none' },
        }),
        'ADMIN_PERMISSION_DENIED',
      );
      await expectDomainError(
        moderateAbuseReport(sys.db, sys.repo, {
          actorId: contentAdminId,
          reportId: abuseReport.id,
          decision: 'ACTIONED',
          reason: 'Content admin cannot moderate abuse',
        }),
        'ADMIN_PERMISSION_DENIED',
      );
      await expectDomainError(
        recordUserSuspension(sys.db, {
          actorId: contentAdminId,
          targetUserId: noRoleUserId,
          reason: 'Content admin cannot suspend users',
          durationDays: 7,
        }),
        'ADMIN_PERMISSION_DENIED',
      );
      await expectDomainError(
        assignAdminRole(sys.db, {
          actorId: contentAdminId,
          targetUserId: noRoleUserId,
          role: 'SUPPORT',
          reason: 'Content admin cannot assign roles',
        }),
        'ADMIN_PERMISSION_DENIED',
      );

      // Confirm 0 DB changes and 0 audit log rows appended
      expect(await countRows(sys.db, 'admin_audit_logs')).toBe(auditBefore);
      expect(await countRows(sys.db, 'admin_food_overrides')).toBe(
        overridesBefore,
      );
      expect(await countRows(sys.db, 'admin_roles')).toBe(rolesBefore);

      const unchangedFoodReport = await sys.repo.get(
        'food_reports',
        foodReport.id,
      );
      expect(unchangedFoodReport.status).toBe('PENDING');
      const unchangedAbuseReport = await sys.repo.get(
        'reports',
        abuseReport.id,
      );
      expect(unchangedAbuseReport.status).toBe('OPEN');
    } finally {
      sys.close();
    }
  });

  it('executes food verify, disable, merge (rejecting self-merge), and report resolution with atomic audit logs', async () => {
    const sys = await setup();
    try {
      const superAdminId = randomUUID();
      const contentAdminId = randomUUID();
      const moderatorId = randomUUID();

      await bootstrapSuperAdmin(sys.db, {
        userId: superAdminId,
        nowIso: '2026-09-21T10:00:00.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: contentAdminId,
        role: 'CONTENT_ADMIN',
        reason: 'Content admin role',
        nowIso: '2026-09-21T10:00:01.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: moderatorId,
        role: 'MODERATOR',
        reason: 'Moderator role',
        nowIso: '2026-09-21T10:00:02.000Z',
      });

      const report = await submitFoodReport(sys.repo, sys.repo.ownerId, {
        provider: 'USDA',
        externalId: 'usda-1001',
        foodName: 'Rolled Oats',
        reason: 'INCORRECT_MACROS',
      });

      // Resolve food report as MODERATOR -> SUBMITTED then RESOLVED
      const submitted = await resolveFoodReport(sys.db, sys.repo, {
        actorId: moderatorId,
        reportId: report.id,
        resolutionStatus: 'SUBMITTED',
        reason: 'Forwarded upstream to USDA',
        nowIso: '2026-09-21T10:05:00.000Z',
      });
      expect(submitted.report.status).toBe('SUBMITTED');
      expect(submitted.auditLog.action).toBe('RESOLVE_FOOD_REPORT');
      expect(submitted.auditLog.actorRole).toBe('MODERATOR');

      const resolved = await resolveFoodReport(sys.db, sys.repo, {
        actorId: contentAdminId,
        reportId: report.id,
        resolutionStatus: 'RESOLVED',
        reason: 'Macros updated and verified',
        nowIso: '2026-09-21T10:06:00.000Z',
      });
      expect(resolved.report.status).toBe('RESOLVED');
      expect(resolved.auditLog.details.previousStatus).toBe('SUBMITTED');
      expect(resolved.auditLog.details.resolutionStatus).toBe('RESOLVED');

      // Missing food report throws ADMIN_TARGET_NOT_FOUND
      await expectDomainError(
        resolveFoodReport(sys.db, sys.repo, {
          actorId: contentAdminId,
          reportId: randomUUID(),
          resolutionStatus: 'RESOLVED',
          reason: 'Does not exist',
        }),
        'ADMIN_TARGET_NOT_FOUND',
      );

      // Verify food
      const verified = await verifyFood(sys.db, {
        actorId: contentAdminId,
        foodId: 'usda-1001',
        provider: 'USDA',
        reason: 'Matched official label',
        nowIso: '2026-09-21T10:07:00.000Z',
      });
      expect(verified.override.status).toBe('VERIFIED');
      expect(verified.override.verifiedBy).toBe(contentAdminId);
      expect(verified.auditLog.action).toBe('VERIFY_FOOD');

      // Disable food
      const disabled = await disableFood(sys.db, {
        actorId: contentAdminId,
        foodId: 'off-corrupt-42',
        provider: 'OPEN_FOOD_FACTS',
        reason: 'Impossible macro values (999g protein/100g)',
        nowIso: '2026-09-21T10:08:00.000Z',
      });
      expect(disabled.override.status).toBe('DISABLED');
      expect(disabled.override.verifiedBy).toBeNull();
      expect(disabled.auditLog.action).toBe('DISABLE_FOOD');

      // Self-merge rejected with SELF_ACTION_NOT_ALLOWED and 0 extra audit rows
      const auditCountBeforeSelfMerge = await countRows(
        sys.db,
        'admin_audit_logs',
      );
      await expectDomainError(
        mergeDuplicateFoods(sys.db, {
          actorId: contentAdminId,
          duplicateFoodId: 'usda-1001',
          canonicalFoodId: 'usda-1001',
          provider: 'USDA',
          reason: 'Self merge attempt',
          nowIso: '2026-09-21T10:09:00.000Z',
        }),
        'SELF_ACTION_NOT_ALLOWED',
      );
      expect(await countRows(sys.db, 'admin_audit_logs')).toBe(
        auditCountBeforeSelfMerge,
      );

      // Valid duplicate merge
      const merged = await mergeDuplicateFoods(sys.db, {
        actorId: contentAdminId,
        duplicateFoodId: 'usda-1001-dup',
        canonicalFoodId: 'usda-1001',
        provider: 'USDA',
        reason: 'Duplicate barcode entry',
        nowIso: '2026-09-21T10:10:00.000Z',
      });
      expect(merged.override.status).toBe('MERGED');
      expect(merged.override.mergedIntoFoodId).toBe('usda-1001');
      expect(merged.auditLog.action).toBe('MERGE_DUPLICATE_FOODS');

      const allOverrides = await listAdminFoodOverrides(sys.db);
      expect(allOverrides).toHaveLength(3);
      const mergedOnly = await listAdminFoodOverrides(sys.db, {
        status: 'MERGED',
        provider: 'USDA',
      });
      expect(mergedOnly).toHaveLength(1);
      expect(mergedOnly[0]?.mergedIntoFoodId).toBe('usda-1001');

      const singleOverride = await getAdminFoodOverride(
        sys.db,
        'USDA',
        'usda-1001',
      );
      expect(singleOverride?.status).toBe('VERIFIED');
    } finally {
      sys.close();
    }
  });

  it('audits content catalog actions, abuse moderation, user suspension, and enforces SQLite AUDIT_LOG_IMMUTABLE triggers', async () => {
    const sys = await setup();
    try {
      const superAdminId = randomUUID();
      const contentAdminId = randomUUID();
      const moderatorId = randomUUID();
      const supportId = randomUUID();
      const abusiveUserId = randomUUID();

      await bootstrapSuperAdmin(sys.db, {
        userId: superAdminId,
        nowIso: '2026-09-21T11:00:00.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: contentAdminId,
        role: 'CONTENT_ADMIN',
        reason: 'Content admin setup',
        nowIso: '2026-09-21T11:00:01.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: moderatorId,
        role: 'MODERATOR',
        reason: 'Moderator setup',
        nowIso: '2026-09-21T11:00:02.000Z',
      });
      await assignAdminRole(sys.db, {
        actorId: superAdminId,
        targetUserId: supportId,
        role: 'SUPPORT',
        reason: 'Support setup',
        nowIso: '2026-09-21T11:00:03.000Z',
      });

      // All 4 content catalog actions succeed for CONTENT_ADMIN
      for (let i = 0; i < CONTENT_CATALOG_ACTIONS.length; i += 1) {
        const action = CONTENT_CATALOG_ACTIONS[i]!;
        const log = await recordContentCatalogAction(sys.db, {
          actorId: contentAdminId,
          action,
          targetId: `catalog-item-${i + 1}`,
          reason: `Updated ${action}`,
          details: { version: i + 1, reviewed: true },
          nowIso: `2026-09-21T11:01:0${i}.000Z`,
        });
        expect(log.action).toBe(action);
        expect(log.actorRole).toBe('CONTENT_ADMIN');
      }

      // Abuse report moderation
      const report = await submitReport(sys.db, sys.repo, sys.repo.ownerId, {
        targetType: 'COMMENT',
        targetId: randomUUID(),
        reason: 'HARASSMENT',
        details: 'Abusive comment on workout post',
      });

      const moderated = await moderateAbuseReport(sys.db, sys.repo, {
        actorId: moderatorId,
        reportId: report.id,
        decision: 'ACTIONED',
        reason: 'Removed comment and warned author',
        nowIso: '2026-09-21T11:05:00.000Z',
      });
      expect(moderated.report.status).toBe('ACTIONED');
      expect(moderated.auditLog.action).toBe('MODERATE_REPORT');
      expect(moderated.auditLog.targetType).toBe('ABUSE_REPORT');

      // Missing abuse report -> ADMIN_TARGET_NOT_FOUND
      await expectDomainError(
        moderateAbuseReport(sys.db, sys.repo, {
          actorId: moderatorId,
          reportId: randomUUID(),
          decision: 'DISMISSED',
          reason: 'Missing report',
        }),
        'ADMIN_TARGET_NOT_FOUND',
      );

      // Self-suspension rejected
      await expectDomainError(
        recordUserSuspension(sys.db, {
          actorId: moderatorId,
          targetUserId: moderatorId,
          reason: 'Self suspend blocked',
          durationDays: 3,
        }),
        'SELF_ACTION_NOT_ALLOWED',
      );

      // Valid user suspension with durationDays
      const suspensionLog = await recordUserSuspension(sys.db, {
        actorId: moderatorId,
        targetUserId: abusiveUserId,
        reason: 'Repeated harassment violations',
        durationDays: 7,
        nowIso: '2026-09-21T11:06:00.000Z',
      });
      expect(suspensionLog.action).toBe('SUSPEND_USER');
      expect(suspensionLog.details.durationDays).toBe(7);
      expect(suspensionLog.details.expiresAt).toBe('2026-09-28T11:06:00.000Z');

      // SUPPORT can read audit logs (and filter by action / targetType / limit)
      const allLogs = await listAdminAuditLogs(sys.db, {
        actorId: supportId,
      });
      expect(allLogs.length).toBeGreaterThanOrEqual(10);
      expect(allLogs[0]?.id).toBe(suspensionLog.id);

      const suspendOnly = await listAdminAuditLogs(sys.db, {
        actorId: supportId,
        filterAction: 'SUSPEND_USER',
      });
      expect(suspendOnly).toHaveLength(1);
      expect(suspendOnly[0]?.targetId).toBe(abusiveUserId);

      const recipeLogs = await listAdminAuditLogs(sys.db, {
        actorId: supportId,
        filterTargetType: 'RECIPE_LIBRARY',
        limit: 5,
      });
      expect(recipeLogs).toHaveLength(1);
      expect(recipeLogs[0]?.action).toBe('MANAGE_RECIPE_LIBRARY');

      // Direct SQL UPDATE & DELETE on admin_audit_logs MUST fail with AUDIT_LOG_IMMUTABLE (§188)
      await expect(
        sys.db.run(
          `UPDATE admin_audit_logs SET reason = 'tampered' WHERE id = ?`,
          [suspensionLog.id],
        ),
      ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);

      await expect(
        sys.db.run(`DELETE FROM admin_audit_logs WHERE id = ?`, [
          suspensionLog.id,
        ]),
      ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);

      // Verify audit row is completely unaltered
      const afterTamperLogs = await listAdminAuditLogs(sys.db, {
        actorId: supportId,
        filterAction: 'SUSPEND_USER',
      });
      expect(afterTamperLogs).toHaveLength(1);
      expect(afterTamperLogs[0]?.reason).toBe('Repeated harassment violations');
    } finally {
      sys.close();
    }
  });

  it('persists admin roles, food overrides, moderated reports, and immutable audit logs across disk DB reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-admin-v17-'));
    const dbPath = join(dir, 'admin.sqlite');
    const ownerId = randomUUID();
    const superAdminId = randomUUID();
    const contentAdminId = randomUUID();
    const moderatorId = randomUUID();

    let foodReportId = '';
    let abuseReportId = '';
    let expectedAuditCount = 0;

    try {
      const sys1 = await setup(dbPath, ownerId);
      try {
        await bootstrapSuperAdmin(sys1.db, {
          userId: superAdminId,
          nowIso: '2026-09-21T12:00:00.000Z',
        });
        await assignAdminRole(sys1.db, {
          actorId: superAdminId,
          targetUserId: contentAdminId,
          role: 'CONTENT_ADMIN',
          reason: 'Assign content admin',
          nowIso: '2026-09-21T12:01:00.000Z',
        });
        await assignAdminRole(sys1.db, {
          actorId: superAdminId,
          targetUserId: moderatorId,
          role: 'MODERATOR',
          reason: 'Assign moderator',
          nowIso: '2026-09-21T12:02:00.000Z',
        });

        const foodReport = await submitFoodReport(sys1.repo, ownerId, {
          provider: 'OPEN_FOOD_FACTS',
          externalId: 'off-persist-1',
          foodName: 'Almond Butter',
          reason: 'WRONG_SERVING',
        });
        foodReportId = foodReport.id;

        const abuseReport = await submitReport(sys1.db, sys1.repo, ownerId, {
          targetType: 'POST',
          targetId: randomUUID(),
          reason: 'SPAM',
        });
        abuseReportId = abuseReport.id;

        await verifyFood(sys1.db, {
          actorId: contentAdminId,
          foodId: 'off-persist-1',
          provider: 'OPEN_FOOD_FACTS',
          reason: 'Verified on disk',
          nowIso: '2026-09-21T12:03:00.000Z',
        });
        await resolveFoodReport(sys1.db, sys1.repo, {
          actorId: contentAdminId,
          reportId: foodReportId,
          resolutionStatus: 'RESOLVED',
          reason: 'Fixed serving size',
          nowIso: '2026-09-21T12:04:00.000Z',
        });
        await moderateAbuseReport(sys1.db, sys1.repo, {
          actorId: moderatorId,
          reportId: abuseReportId,
          decision: 'REVIEWED',
          reason: 'Reviewed abuse report',
          nowIso: '2026-09-21T12:05:00.000Z',
        });

        const logs1 = await listAdminAuditLogs(sys1.db, {
          actorId: superAdminId,
        });
        expectedAuditCount = logs1.length;
        expect(expectedAuditCount).toBe(6);
      } finally {
        sys1.close();
      }

      // Reopen SQLite file from disk
      const sys2 = await setup(dbPath, ownerId);
      try {
        expect(await getActiveAdminRole(sys2.db, superAdminId)).toBe(
          'SUPER_ADMIN',
        );
        expect(await getActiveAdminRole(sys2.db, contentAdminId)).toBe(
          'CONTENT_ADMIN',
        );
        expect(await getActiveAdminRole(sys2.db, moderatorId)).toBe(
          'MODERATOR',
        );

        const overrides = await listAdminFoodOverrides(sys2.db);
        expect(overrides).toHaveLength(1);
        expect(overrides[0]?.foodId).toBe('off-persist-1');
        expect(overrides[0]?.status).toBe('VERIFIED');

        const persistedFoodReport = await sys2.repo.get(
          'food_reports',
          foodReportId,
        );
        expect(persistedFoodReport.status).toBe('RESOLVED');

        const persistedAbuseReport = await sys2.repo.get(
          'reports',
          abuseReportId,
        );
        expect(persistedAbuseReport.status).toBe('REVIEWED');

        const logs2 = await listAdminAuditLogs(sys2.db, {
          actorId: superAdminId,
        });
        expect(logs2).toHaveLength(expectedAuditCount);

        // Immutability triggers also persist across reopen
        await expect(
          sys2.db.run(`DELETE FROM admin_audit_logs WHERE id = ?`, [
            logs2[0]!.id,
          ]),
        ).rejects.toThrow(/AUDIT_LOG_IMMUTABLE/);
      } finally {
        sys2.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
