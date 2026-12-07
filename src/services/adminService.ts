import { z } from 'zod';
import type { Database, SqlConnection, SqlValue } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  adminActionTypeSchema,
  adminAuditLogSchema,
  adminCapabilitySchema,
  adminFoodOverrideSchema,
  adminFoodOverrideStatusSchema,
  adminRoleAssignmentSchema,
  adminRoleSchema,
  roleHasAdminCapability,
  type AdminActionType,
  type AdminAuditLogRecord,
  type AdminCapability,
  type AdminFoodOverride,
  type AdminFoodOverrideStatus,
  type AdminRole,
  type AdminRoleAssignment,
} from '../types/adminAudit';
import {
  foodProviderIdSchema,
  foodReportSchema,
  type FoodProviderId,
  type FoodReport,
} from '../types/nutrition';
import { reportSchema, type Report } from '../types/social';
import { DomainError } from '../utils/errors';

// ---------------------------------------------------------------------------
// Input & Output Contracts (§185–§188)
// ---------------------------------------------------------------------------

export const CONTENT_CATALOG_ACTIONS = [
  'MANAGE_PROGRAM_TEMPLATE',
  'MANAGE_RECIPE_LIBRARY',
  'MANAGE_EXERCISE_CATALOG',
  'MANAGE_RESTAURANT_DATASET',
] as const;

export const contentCatalogActionSchema = z.enum(CONTENT_CATALOG_ACTIONS);
export type ContentCatalogAction = (typeof CONTENT_CATALOG_ACTIONS)[number];

export const CONTENT_ACTION_CAPABILITY_MAP: Readonly<
  Record<ContentCatalogAction, AdminCapability>
> = {
  MANAGE_PROGRAM_TEMPLATE: 'CONTENT_MANAGE_PROGRAMS',
  MANAGE_RECIPE_LIBRARY: 'CONTENT_MANAGE_RECIPES',
  MANAGE_EXERCISE_CATALOG: 'CONTENT_MANAGE_EXERCISES',
  MANAGE_RESTAURANT_DATASET: 'FOOD_VERIFY',
} as const;

export const CONTENT_ACTION_TARGET_TYPE_MAP: Readonly<
  Record<ContentCatalogAction, string>
> = {
  MANAGE_PROGRAM_TEMPLATE: 'PROGRAM_TEMPLATE',
  MANAGE_RECIPE_LIBRARY: 'RECIPE_LIBRARY',
  MANAGE_EXERCISE_CATALOG: 'EXERCISE_CATALOG',
  MANAGE_RESTAURANT_DATASET: 'RESTAURANT_DATASET',
} as const;

export interface BootstrapSuperAdminInput {
  userId: string;
  actorId?: string;
  reason?: string;
  nowIso?: string;
}

export interface AssignAdminRoleInput {
  actorId: string;
  targetUserId: string;
  role: AdminRole;
  reason: string;
  nowIso?: string;
}

export interface RevokeAdminRoleInput {
  actorId: string;
  targetUserId: string;
  reason: string;
  nowIso?: string;
}

export interface AdminRoleMutationResult {
  assignment: AdminRoleAssignment;
  auditLog: AdminAuditLogRecord;
}

export interface ResolveFoodReportInput {
  actorId: string;
  reportId: string;
  resolutionStatus: 'RESOLVED' | 'SUBMITTED';
  reason: string;
  nowIso?: string;
}

export interface ResolveFoodReportResult {
  report: FoodReport;
  auditLog: AdminAuditLogRecord;
}

export interface VerifyFoodInput {
  actorId: string;
  foodId: string;
  provider: FoodProviderId;
  reason: string;
  nowIso?: string;
}

export interface DisableFoodInput {
  actorId: string;
  foodId: string;
  provider: FoodProviderId;
  reason: string;
  nowIso?: string;
}

export interface MergeDuplicateFoodsInput {
  actorId: string;
  duplicateFoodId: string;
  canonicalFoodId: string;
  provider: FoodProviderId;
  reason: string;
  nowIso?: string;
}

export interface AdminFoodOverrideMutationResult {
  override: AdminFoodOverride;
  auditLog: AdminAuditLogRecord;
}

export interface ListAdminFoodOverridesOptions {
  status?: AdminFoodOverrideStatus;
  provider?: FoodProviderId;
}

export interface RecordContentCatalogActionInput {
  actorId: string;
  action: ContentCatalogAction;
  targetId: string;
  reason: string;
  details: Record<string, unknown>;
  nowIso?: string;
}

export interface ModerateAbuseReportInput {
  actorId: string;
  reportId: string;
  decision: 'REVIEWED' | 'ACTIONED' | 'DISMISSED';
  reason: string;
  nowIso?: string;
}

export interface ModerateAbuseReportResult {
  report: Report;
  auditLog: AdminAuditLogRecord;
}

export interface RecordUserSuspensionInput {
  actorId: string;
  targetUserId: string;
  reason: string;
  durationDays?: number;
  nowIso?: string;
}

export interface ListAdminAuditLogsInput {
  actorId: string;
  filterAction?: AdminActionType;
  filterTargetType?: string;
  limit?: number;
}

// ---------------------------------------------------------------------------
// Internal Raw SQL Row Types & Helpers
// ---------------------------------------------------------------------------

interface RawAdminRoleRow {
  user_id: string;
  role: string;
  granted_by: string | null;
  granted_at: string;
  revoked_at: string | null;
}

interface RawAdminAuditLogRow {
  id: string;
  actor_id: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  reason: string;
  details: string;
  created_at: string;
}

interface RawAdminFoodOverrideRow {
  food_key: string;
  food_id: string;
  provider: string;
  status: string;
  merged_into_food_id: string | null;
  updated_by: string;
  updated_at: string;
}

interface RawEntityRow {
  owner_id: string;
  revision: number;
  payload: string;
}

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.iso.datetime();
const reasonSchema = z.string().trim().min(1).max(1000);
const targetIdSchema = z.string().trim().min(1).max(160);
const foodIdSchema = z.string().trim().min(1).max(160);
const detailsSchema = z.record(z.string(), z.unknown());
const foodReportResolutionStatusSchema = z.enum(['RESOLVED', 'SUBMITTED']);
const abuseReportDecisionSchema = z.enum(['REVIEWED', 'ACTIONED', 'DISMISSED']);
const suspensionDurationDaysSchema = z.number().int().min(1).max(3650);
const auditLimitSchema = z.number().int().min(1).max(1000);

function generateUuid(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function resolveNowIso(nowIso?: string): string {
  return isoDatetimeSchema.parse(nowIso ?? new Date().toISOString());
}

export function buildAdminFoodKey(
  provider: FoodProviderId,
  foodId: string,
): string {
  return `${provider}:${foodId.trim()}`;
}

function parseAdminRoleRow(row: RawAdminRoleRow): AdminRoleAssignment {
  return adminRoleAssignmentSchema.parse({
    userId: row.user_id,
    role: row.role,
    grantedBy: row.granted_by,
    grantedAt: row.granted_at,
    revokedAt: row.revoked_at,
  });
}

function parseAdminFoodOverrideRow(
  row: RawAdminFoodOverrideRow,
): AdminFoodOverride {
  const status = adminFoodOverrideStatusSchema.parse(row.status);
  return adminFoodOverrideSchema.parse({
    foodId: row.food_id,
    provider: row.provider,
    status,
    mergedIntoFoodId: row.merged_into_food_id,
    verifiedBy: status === 'VERIFIED' ? row.updated_by : null,
    updatedAt: row.updated_at,
  });
}

function parseAdminAuditLogRow(row: RawAdminAuditLogRow): AdminAuditLogRecord {
  let parsedDetails: Record<string, unknown> = {};
  try {
    const raw = JSON.parse(row.details);
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      parsedDetails = raw as Record<string, unknown>;
    }
  } catch {
    parsedDetails = {};
  }

  return adminAuditLogSchema.parse({
    id: row.id,
    actorId: row.actor_id,
    actorRole: row.actor_role,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    reason: row.reason,
    details: parsedDetails,
    createdAt: row.created_at,
  });
}

async function appendAuditLog(
  tx: SqlConnection,
  entry: {
    actorId: string;
    actorRole: AdminRole;
    action: AdminActionType;
    targetType: string;
    targetId: string;
    reason: string;
    details: Record<string, unknown>;
    createdAt: string;
  },
): Promise<AdminAuditLogRecord> {
  const record = adminAuditLogSchema.parse({
    id: generateUuid(),
    actorId: entry.actorId,
    actorRole: entry.actorRole,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    reason: entry.reason,
    details: entry.details,
    createdAt: entry.createdAt,
  });

  await tx.run(
    `INSERT INTO admin_audit_logs (
       id, actor_id, actor_role, action, target_type, target_id, reason, details, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      record.id,
      record.actorId,
      record.actorRole,
      record.action,
      record.targetType,
      record.targetId,
      record.reason,
      JSON.stringify(record.details),
      record.createdAt,
    ],
  );

  return record;
}

// ---------------------------------------------------------------------------
// 1. Role Management & Strict RBAC Guards (§185)
// ---------------------------------------------------------------------------

/** Return the active (non-revoked) admin role for `userId`, or `null` if none exists. */
export async function getActiveAdminRole(
  db: SqlConnection,
  userId: string,
): Promise<AdminRole | null> {
  const parsedId = uuidSchema.safeParse(userId);
  if (!parsedId.success) {
    return null;
  }

  const row = await db.first<{ role: string }>(
    `SELECT role
     FROM admin_roles
     WHERE user_id = ? AND revoked_at IS NULL`,
    [parsedId.data],
  );
  if (!row) return null;
  return adminRoleSchema.parse(row.role);
}

/** List admin role assignments (active only by default). */
export async function listAdminRoles(
  db: SqlConnection,
  options?: { includeRevoked?: boolean },
): Promise<AdminRoleAssignment[]> {
  const includeRevoked = options?.includeRevoked === true;
  const rows = await db.all<RawAdminRoleRow>(
    includeRevoked
      ? `SELECT user_id, role, granted_by, granted_at, revoked_at
         FROM admin_roles
         ORDER BY granted_at DESC, user_id ASC`
      : `SELECT user_id, role, granted_by, granted_at, revoked_at
         FROM admin_roles
         WHERE revoked_at IS NULL
         ORDER BY granted_at DESC, user_id ASC`,
  );
  return rows.map(parseAdminRoleRow);
}

/**
 * Enforce that `actorId` has an active admin role and that the role grants `capability`.
 * Throws `DomainError('ADMIN_ROLE_REQUIRED')` if no active role exists, or
 * `DomainError('ADMIN_PERMISSION_DENIED')` if the role lacks the capability.
 */
export async function requireAdminCapability(
  db: SqlConnection,
  actorId: string,
  capability: AdminCapability,
): Promise<AdminRole> {
  const validCapability = adminCapabilitySchema.parse(capability);
  const role = await getActiveAdminRole(db, actorId);
  if (!role) {
    throw new DomainError('ADMIN_ROLE_REQUIRED');
  }
  if (!roleHasAdminCapability(role, validCapability)) {
    throw new DomainError('ADMIN_PERMISSION_DENIED');
  }
  return role;
}

/**
 * Bootstrap a `SUPER_ADMIN` role.
 * Allowed ONLY when:
 *  - zero active `SUPER_ADMIN` rows exist in `admin_roles`, OR
 *  - `actorId` is provided and currently holds an active `SUPER_ADMIN` role.
 * Atomically writes `admin_roles` and appends an immutable `admin_audit_logs` record.
 */
export async function bootstrapSuperAdmin(
  db: Database,
  input: BootstrapSuperAdminInput,
): Promise<AdminRoleMutationResult> {
  const userId = uuidSchema.parse(input.userId);
  const actorId = input.actorId ? uuidSchema.parse(input.actorId) : undefined;
  const reason = reasonSchema.parse(input.reason ?? 'Bootstrap SUPER_ADMIN');
  const nowIso = resolveNowIso(input.nowIso);

  return db.transaction(async (tx) => {
    const activeSuperAdmins = await tx.all<{ user_id: string }>(
      `SELECT user_id
       FROM admin_roles
       WHERE role = 'SUPER_ADMIN' AND revoked_at IS NULL`,
    );

    let auditActorId = userId;
    let grantedBy: string | null = null;

    if (activeSuperAdmins.length > 0) {
      if (!actorId) {
        throw new DomainError('ADMIN_PERMISSION_DENIED');
      }
      const actorRole = await getActiveAdminRole(tx, actorId);
      if (!actorRole) {
        throw new DomainError('ADMIN_ROLE_REQUIRED');
      }
      if (actorRole !== 'SUPER_ADMIN') {
        throw new DomainError('ADMIN_PERMISSION_DENIED');
      }
      auditActorId = actorId;
      grantedBy = actorId;
    } else if (actorId) {
      auditActorId = actorId;
      grantedBy = actorId;
    }

    const previous = await tx.first<RawAdminRoleRow>(
      `SELECT user_id, role, granted_by, granted_at, revoked_at
       FROM admin_roles
       WHERE user_id = ?`,
      [userId],
    );

    await tx.run(
      `INSERT INTO admin_roles (user_id, role, granted_by, granted_at, revoked_at)
       VALUES (?, 'SUPER_ADMIN', ?, ?, NULL)
       ON CONFLICT(user_id) DO UPDATE SET
         role = 'SUPER_ADMIN',
         granted_by = excluded.granted_by,
         granted_at = excluded.granted_at,
         revoked_at = NULL`,
      [userId, grantedBy, nowIso],
    );

    const assignment = adminRoleAssignmentSchema.parse({
      userId,
      role: 'SUPER_ADMIN',
      grantedBy,
      grantedAt: nowIso,
      revokedAt: null,
    });

    const auditLog = await appendAuditLog(tx, {
      actorId: auditActorId,
      actorRole: 'SUPER_ADMIN',
      action: 'ASSIGN_ADMIN_ROLE',
      targetType: 'ADMIN_USER',
      targetId: userId,
      reason,
      details: {
        operation: 'BOOTSTRAP_SUPER_ADMIN',
        role: 'SUPER_ADMIN',
        previousRole:
          previous && previous.revoked_at === null ? previous.role : null,
      },
      createdAt: nowIso,
    });

    return { assignment, auditLog };
  });
}

/**
 * Assign or update an admin role for `targetUserId` (requires `ROLE_MANAGE`).
 * Atomically updates `admin_roles` and appends an `admin_audit_logs` record.
 */
export async function assignAdminRole(
  db: Database,
  input: AssignAdminRoleInput,
): Promise<AdminRoleMutationResult> {
  const actorId = uuidSchema.parse(input.actorId);
  const targetUserId = uuidSchema.parse(input.targetUserId);
  const role = adminRoleSchema.parse(input.role);
  const reason = reasonSchema.parse(input.reason);
  const nowIso = resolveNowIso(input.nowIso);

  return db.transaction(async (tx) => {
    const actorRole = await requireAdminCapability(tx, actorId, 'ROLE_MANAGE');

    const previous = await tx.first<RawAdminRoleRow>(
      `SELECT user_id, role, granted_by, granted_at, revoked_at
       FROM admin_roles
       WHERE user_id = ?`,
      [targetUserId],
    );

    // Prevent demoting the sole remaining active SUPER_ADMIN
    if (
      previous &&
      previous.revoked_at === null &&
      previous.role === 'SUPER_ADMIN' &&
      role !== 'SUPER_ADMIN'
    ) {
      const countRow = await tx.first<{ count: number }>(
        `SELECT COUNT(*) AS count
         FROM admin_roles
         WHERE role = 'SUPER_ADMIN' AND revoked_at IS NULL`,
      );
      if (Number(countRow?.count ?? 0) <= 1) {
        throw new DomainError('ADMIN_PERMISSION_DENIED');
      }
    }

    await tx.run(
      `INSERT INTO admin_roles (user_id, role, granted_by, granted_at, revoked_at)
       VALUES (?, ?, ?, ?, NULL)
       ON CONFLICT(user_id) DO UPDATE SET
         role = excluded.role,
         granted_by = excluded.granted_by,
         granted_at = excluded.granted_at,
         revoked_at = NULL`,
      [targetUserId, role, actorId, nowIso],
    );

    const assignment = adminRoleAssignmentSchema.parse({
      userId: targetUserId,
      role,
      grantedBy: actorId,
      grantedAt: nowIso,
      revokedAt: null,
    });

    const auditLog = await appendAuditLog(tx, {
      actorId,
      actorRole,
      action: 'ASSIGN_ADMIN_ROLE',
      targetType: 'ADMIN_USER',
      targetId: targetUserId,
      reason,
      details: {
        operation: 'ASSIGN',
        role,
        previousRole:
          previous && previous.revoked_at === null ? previous.role : null,
      },
      createdAt: nowIso,
    });

    return { assignment, auditLog };
  });
}

/**
 * Revoke an active admin role for `targetUserId` (requires `ROLE_MANAGE`).
 * Atomically marks `revoked_at` on `admin_roles` and appends an `admin_audit_logs` record.
 */
export async function revokeAdminRole(
  db: Database,
  input: RevokeAdminRoleInput,
): Promise<AdminRoleMutationResult> {
  const actorId = uuidSchema.parse(input.actorId);
  const targetUserId = uuidSchema.parse(input.targetUserId);
  const reason = reasonSchema.parse(input.reason);
  const nowIso = resolveNowIso(input.nowIso);

  return db.transaction(async (tx) => {
    const actorRole = await requireAdminCapability(tx, actorId, 'ROLE_MANAGE');

    const existing = await tx.first<RawAdminRoleRow>(
      `SELECT user_id, role, granted_by, granted_at, revoked_at
       FROM admin_roles
       WHERE user_id = ? AND revoked_at IS NULL`,
      [targetUserId],
    );
    if (!existing) {
      throw new DomainError('ADMIN_TARGET_NOT_FOUND');
    }

    if (existing.role === 'SUPER_ADMIN') {
      const countRow = await tx.first<{ count: number }>(
        `SELECT COUNT(*) AS count
         FROM admin_roles
         WHERE role = 'SUPER_ADMIN' AND revoked_at IS NULL`,
      );
      if (Number(countRow?.count ?? 0) <= 1) {
        throw new DomainError('ADMIN_PERMISSION_DENIED');
      }
    }

    await tx.run(
      `UPDATE admin_roles
       SET revoked_at = ?
       WHERE user_id = ?`,
      [nowIso, targetUserId],
    );

    const assignment = parseAdminRoleRow({
      ...existing,
      revoked_at: nowIso,
    });

    const auditLog = await appendAuditLog(tx, {
      actorId,
      actorRole,
      action: 'ASSIGN_ADMIN_ROLE',
      targetType: 'ADMIN_USER',
      targetId: targetUserId,
      reason,
      details: {
        operation: 'REVOKE',
        previousRole: existing.role,
        revokedAt: nowIso,
      },
      createdAt: nowIso,
    });

    return { assignment, auditLog };
  });
}

// ---------------------------------------------------------------------------
// 2. Admin Food Operations (§186)
// ---------------------------------------------------------------------------

/**
 * Resolve or mark submitted a user food report (requires `FOOD_RESOLVE_REPORT`).
 * Atomically updates `food_reports` (+ `sync_queue`) and appends an `admin_audit_logs` record.
 */
export async function resolveFoodReport(
  db: Database,
  repo: EntityRepository,
  input: ResolveFoodReportInput,
): Promise<ResolveFoodReportResult> {
  const actorId = uuidSchema.parse(input.actorId);
  const reportId = uuidSchema.parse(input.reportId);
  const resolutionStatus = foodReportResolutionStatusSchema.parse(
    input.resolutionStatus,
  );
  const reason = reasonSchema.parse(input.reason);
  const nowIso = resolveNowIso(input.nowIso ?? repo.runtime.now());

  return db.transaction(async (tx) => {
    const actorRole = await requireAdminCapability(
      tx,
      actorId,
      'FOOD_RESOLVE_REPORT',
    );

    const rawRow = await tx.first<RawEntityRow>(
      `SELECT owner_id, revision, payload
       FROM food_reports
       WHERE id = ?`,
      [reportId],
    );
    if (!rawRow) {
      throw new DomainError('ADMIN_TARGET_NOT_FOUND');
    }

    const existing = foodReportSchema.parse(JSON.parse(rawRow.payload));
    const previousStatus = existing.status;
    let savedReport: FoodReport;

    if (rawRow.owner_id === repo.ownerId) {
      savedReport = await repo.save(
        'food_reports',
        {
          ...existing,
          status: resolutionStatus,
        },
        tx,
      );
    } else {
      const nextReport = foodReportSchema.parse({
        ...existing,
        status: resolutionStatus,
        revision: rawRow.revision + 1,
        updatedAt: nowIso,
      });
      const payload = JSON.stringify(nextReport);
      await tx.run(
        `UPDATE food_reports
         SET revision = ?, payload = ?, updated_at = ?
         WHERE id = ?`,
        [nextReport.revision, payload, nextReport.updatedAt, nextReport.id],
      );
      await tx.run(
        `INSERT INTO sync_queue (
           operation_id, owner_id, entity_type, entity_id, operation, payload,
           base_revision, created_at, next_attempt_at
         ) VALUES (?, ?, 'food_reports', ?, 'UPSERT', ?, ?, ?, ?)`,
        [
          generateUuid(),
          nextReport.ownerId,
          nextReport.id,
          payload,
          rawRow.revision,
          nextReport.updatedAt,
          nextReport.updatedAt,
        ],
      );
      savedReport = nextReport;
    }

    const auditLog = await appendAuditLog(tx, {
      actorId,
      actorRole,
      action: 'RESOLVE_FOOD_REPORT',
      targetType: 'FOOD_REPORT',
      targetId: reportId,
      reason,
      details: {
        previousStatus,
        resolutionStatus,
        provider: savedReport.provider,
        externalId: savedReport.externalId,
        foodName: savedReport.foodName,
      },
      createdAt: nowIso,
    });

    return { report: savedReport, auditLog };
  });
}

/**
 * Mark a food item as `VERIFIED` in `admin_food_overrides` (requires `FOOD_VERIFY`).
 * Atomically upserts `admin_food_overrides` and appends an `admin_audit_logs` record.
 */
export async function verifyFood(
  db: Database,
  input: VerifyFoodInput,
): Promise<AdminFoodOverrideMutationResult> {
  const actorId = uuidSchema.parse(input.actorId);
  const foodId = foodIdSchema.parse(input.foodId);
  const provider = foodProviderIdSchema.parse(input.provider);
  const reason = reasonSchema.parse(input.reason);
  const nowIso = resolveNowIso(input.nowIso);
  const foodKey = buildAdminFoodKey(provider, foodId);

  return db.transaction(async (tx) => {
    const actorRole = await requireAdminCapability(tx, actorId, 'FOOD_VERIFY');

    const previous = await tx.first<RawAdminFoodOverrideRow>(
      `SELECT food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at
       FROM admin_food_overrides
       WHERE food_key = ?`,
      [foodKey],
    );

    await tx.run(
      `INSERT INTO admin_food_overrides (
         food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at
       ) VALUES (?, ?, ?, 'VERIFIED', NULL, ?, ?)
       ON CONFLICT(food_key) DO UPDATE SET
         status = 'VERIFIED',
         merged_into_food_id = NULL,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
      [foodKey, foodId, provider, actorId, nowIso],
    );

    const override = adminFoodOverrideSchema.parse({
      foodId,
      provider,
      status: 'VERIFIED',
      mergedIntoFoodId: null,
      verifiedBy: actorId,
      updatedAt: nowIso,
    });

    const auditLog = await appendAuditLog(tx, {
      actorId,
      actorRole,
      action: 'VERIFY_FOOD',
      targetType: 'FOOD',
      targetId: foodId,
      reason,
      details: {
        foodKey,
        foodId,
        provider,
        previousStatus: previous?.status ?? null,
        status: 'VERIFIED',
      },
      createdAt: nowIso,
    });

    return { override, auditLog };
  });
}

/**
 * Mark a food item as `DISABLED` in `admin_food_overrides` (requires `FOOD_DISABLE`).
 * Atomically upserts `admin_food_overrides` and appends an `admin_audit_logs` record.
 */
export async function disableFood(
  db: Database,
  input: DisableFoodInput,
): Promise<AdminFoodOverrideMutationResult> {
  const actorId = uuidSchema.parse(input.actorId);
  const foodId = foodIdSchema.parse(input.foodId);
  const provider = foodProviderIdSchema.parse(input.provider);
  const reason = reasonSchema.parse(input.reason);
  const nowIso = resolveNowIso(input.nowIso);
  const foodKey = buildAdminFoodKey(provider, foodId);

  return db.transaction(async (tx) => {
    const actorRole = await requireAdminCapability(tx, actorId, 'FOOD_DISABLE');

    const previous = await tx.first<RawAdminFoodOverrideRow>(
      `SELECT food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at
       FROM admin_food_overrides
       WHERE food_key = ?`,
      [foodKey],
    );

    await tx.run(
      `INSERT INTO admin_food_overrides (
         food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at
       ) VALUES (?, ?, ?, 'DISABLED', NULL, ?, ?)
       ON CONFLICT(food_key) DO UPDATE SET
         status = 'DISABLED',
         merged_into_food_id = NULL,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
      [foodKey, foodId, provider, actorId, nowIso],
    );

    const override = adminFoodOverrideSchema.parse({
      foodId,
      provider,
      status: 'DISABLED',
      mergedIntoFoodId: null,
      verifiedBy: null,
      updatedAt: nowIso,
    });

    const auditLog = await appendAuditLog(tx, {
      actorId,
      actorRole,
      action: 'DISABLE_FOOD',
      targetType: 'FOOD',
      targetId: foodId,
      reason,
      details: {
        foodKey,
        foodId,
        provider,
        previousStatus: previous?.status ?? null,
        status: 'DISABLED',
      },
      createdAt: nowIso,
    });

    return { override, auditLog };
  });
}

/**
 * Merge a duplicate food item into a canonical food item (requires `FOOD_MERGE`).
 * Rejects self-merge with `SELF_ACTION_NOT_ALLOWED`.
 * Atomically upserts `admin_food_overrides` (`status='MERGED'`, `merged_into_food_id=canonicalFoodId`)
 * and appends an `admin_audit_logs` record.
 */
export async function mergeDuplicateFoods(
  db: Database,
  input: MergeDuplicateFoodsInput,
): Promise<AdminFoodOverrideMutationResult> {
  const actorId = uuidSchema.parse(input.actorId);
  const duplicateFoodId = foodIdSchema.parse(input.duplicateFoodId);
  const canonicalFoodId = foodIdSchema.parse(input.canonicalFoodId);
  const provider = foodProviderIdSchema.parse(input.provider);
  const reason = reasonSchema.parse(input.reason);
  const nowIso = resolveNowIso(input.nowIso);
  const foodKey = buildAdminFoodKey(provider, duplicateFoodId);

  return db.transaction(async (tx) => {
    const actorRole = await requireAdminCapability(tx, actorId, 'FOOD_MERGE');

    if (duplicateFoodId === canonicalFoodId) {
      throw new DomainError('SELF_ACTION_NOT_ALLOWED');
    }

    const previous = await tx.first<RawAdminFoodOverrideRow>(
      `SELECT food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at
       FROM admin_food_overrides
       WHERE food_key = ?`,
      [foodKey],
    );

    await tx.run(
      `INSERT INTO admin_food_overrides (
         food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at
       ) VALUES (?, ?, ?, 'MERGED', ?, ?, ?)
       ON CONFLICT(food_key) DO UPDATE SET
         status = 'MERGED',
         merged_into_food_id = excluded.merged_into_food_id,
         updated_by = excluded.updated_by,
         updated_at = excluded.updated_at`,
      [foodKey, duplicateFoodId, provider, canonicalFoodId, actorId, nowIso],
    );

    const override = adminFoodOverrideSchema.parse({
      foodId: duplicateFoodId,
      provider,
      status: 'MERGED',
      mergedIntoFoodId: canonicalFoodId,
      verifiedBy: null,
      updatedAt: nowIso,
    });

    const auditLog = await appendAuditLog(tx, {
      actorId,
      actorRole,
      action: 'MERGE_DUPLICATE_FOODS',
      targetType: 'FOOD',
      targetId: duplicateFoodId,
      reason,
      details: {
        foodKey,
        duplicateFoodId,
        canonicalFoodId,
        provider,
        previousStatus: previous?.status ?? null,
        status: 'MERGED',
      },
      createdAt: nowIso,
    });

    return { override, auditLog };
  });
}

/** Look up a single food override by `(provider, foodId)`. */
export async function getAdminFoodOverride(
  db: SqlConnection,
  provider: FoodProviderId,
  foodId: string,
): Promise<AdminFoodOverride | null> {
  const validProvider = foodProviderIdSchema.parse(provider);
  const validFoodId = foodIdSchema.parse(foodId);
  const foodKey = buildAdminFoodKey(validProvider, validFoodId);
  const row = await db.first<RawAdminFoodOverrideRow>(
    `SELECT food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at
     FROM admin_food_overrides
     WHERE food_key = ?`,
    [foodKey],
  );
  return row ? parseAdminFoodOverrideRow(row) : null;
}

/** List all admin food overrides, optionally filtered by status and/or provider. */
export async function listAdminFoodOverrides(
  db: SqlConnection,
  options?: ListAdminFoodOverridesOptions,
): Promise<AdminFoodOverride[]> {
  const clauses: string[] = [];
  const params: SqlValue[] = [];

  if (options?.status) {
    clauses.push('status = ?');
    params.push(adminFoodOverrideStatusSchema.parse(options.status));
  }
  if (options?.provider) {
    clauses.push('provider = ?');
    params.push(foodProviderIdSchema.parse(options.provider));
  }

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.all<RawAdminFoodOverrideRow>(
    `SELECT food_key, food_id, provider, status, merged_into_food_id, updated_by, updated_at
     FROM admin_food_overrides
     ${whereSql}
     ORDER BY updated_at DESC, food_key ASC`,
    params,
  );
  return rows.map(parseAdminFoodOverrideRow);
}

// ---------------------------------------------------------------------------
// 3. Admin Content & Moderation Operations (§187)
// ---------------------------------------------------------------------------

/**
 * Record an audited content catalog management action (program templates, recipe library,
 * exercise catalog, or restaurant dataset). Enforces the exact capability for `action`
 * and atomically appends an `admin_audit_logs` record.
 */
export async function recordContentCatalogAction(
  db: Database,
  input: RecordContentCatalogActionInput,
): Promise<AdminAuditLogRecord> {
  const actorId = uuidSchema.parse(input.actorId);
  const action = contentCatalogActionSchema.parse(input.action);
  const targetId = targetIdSchema.parse(input.targetId);
  const reason = reasonSchema.parse(input.reason);
  const details = detailsSchema.parse(input.details);
  const nowIso = resolveNowIso(input.nowIso);

  const requiredCapability = CONTENT_ACTION_CAPABILITY_MAP[action];
  const targetType = CONTENT_ACTION_TARGET_TYPE_MAP[action];

  return db.transaction(async (tx) => {
    const actorRole = await requireAdminCapability(
      tx,
      actorId,
      requiredCapability,
    );

    return appendAuditLog(tx, {
      actorId,
      actorRole,
      action,
      targetType,
      targetId,
      reason,
      details,
      createdAt: nowIso,
    });
  });
}

/**
 * Moderate an abuse/content report in `reports` (requires `MODERATION_REVIEW_REPORTS`).
 * Atomically updates the report status (+ `sync_queue`) and appends an `admin_audit_logs` record.
 */
export async function moderateAbuseReport(
  db: Database,
  repo: EntityRepository,
  input: ModerateAbuseReportInput,
): Promise<ModerateAbuseReportResult> {
  const actorId = uuidSchema.parse(input.actorId);
  const reportId = uuidSchema.parse(input.reportId);
  const decision = abuseReportDecisionSchema.parse(input.decision);
  const reason = reasonSchema.parse(input.reason);
  const nowIso = resolveNowIso(input.nowIso ?? repo.runtime.now());

  return db.transaction(async (tx) => {
    const actorRole = await requireAdminCapability(
      tx,
      actorId,
      'MODERATION_REVIEW_REPORTS',
    );

    const rawRow = await tx.first<RawEntityRow>(
      `SELECT owner_id, revision, payload
       FROM reports
       WHERE id = ?`,
      [reportId],
    );
    if (!rawRow) {
      throw new DomainError('ADMIN_TARGET_NOT_FOUND');
    }

    const existing = reportSchema.parse(JSON.parse(rawRow.payload));
    if (existing.deletedAt) {
      throw new DomainError('ADMIN_TARGET_NOT_FOUND');
    }

    const previousStatus = existing.status;
    let savedReport: Report;

    if (rawRow.owner_id === repo.ownerId) {
      savedReport = await repo.save(
        'reports',
        {
          ...existing,
          status: decision,
        },
        tx,
      );
    } else {
      const nextReport = reportSchema.parse({
        ...existing,
        status: decision,
        revision: rawRow.revision + 1,
        updatedAt: nowIso,
      });
      const payload = JSON.stringify(nextReport);
      await tx.run(
        `UPDATE reports
         SET revision = ?, payload = ?, updated_at = ?
         WHERE id = ?`,
        [nextReport.revision, payload, nextReport.updatedAt, nextReport.id],
      );
      await tx.run(
        `INSERT INTO sync_queue (
           operation_id, owner_id, entity_type, entity_id, operation, payload,
           base_revision, created_at, next_attempt_at
         ) VALUES (?, ?, 'reports', ?, 'UPSERT', ?, ?, ?, ?)`,
        [
          generateUuid(),
          nextReport.ownerId,
          nextReport.id,
          payload,
          rawRow.revision,
          nextReport.updatedAt,
          nextReport.updatedAt,
        ],
      );
      savedReport = nextReport;
    }

    const auditLog = await appendAuditLog(tx, {
      actorId,
      actorRole,
      action: 'MODERATE_REPORT',
      targetType: 'ABUSE_REPORT',
      targetId: reportId,
      reason,
      details: {
        previousStatus,
        decision,
        reportTargetType: savedReport.targetType,
        reportTargetId: savedReport.targetId,
        reportReason: savedReport.reason,
      },
      createdAt: nowIso,
    });

    return { report: savedReport, auditLog };
  });
}

/**
 * Record an audited user suspension (requires `MODERATION_MANAGE_USERS`).
 * Rejects self-suspension with `SELF_ACTION_NOT_ALLOWED`.
 * Atomically appends an immutable `admin_audit_logs` entry (`SUSPEND_USER`).
 */
export async function recordUserSuspension(
  db: Database,
  input: RecordUserSuspensionInput,
): Promise<AdminAuditLogRecord> {
  const actorId = uuidSchema.parse(input.actorId);
  const targetUserId = uuidSchema.parse(input.targetUserId);
  const reason = reasonSchema.parse(input.reason);
  const durationDays =
    input.durationDays === undefined
      ? null
      : suspensionDurationDaysSchema.parse(input.durationDays);
  const nowIso = resolveNowIso(input.nowIso);

  const expiresAt =
    durationDays === null
      ? null
      : new Date(Date.parse(nowIso) + durationDays * 86_400_000).toISOString();

  return db.transaction(async (tx) => {
    const actorRole = await requireAdminCapability(
      tx,
      actorId,
      'MODERATION_MANAGE_USERS',
    );

    if (actorId === targetUserId) {
      throw new DomainError('SELF_ACTION_NOT_ALLOWED');
    }

    return appendAuditLog(tx, {
      actorId,
      actorRole,
      action: 'SUSPEND_USER',
      targetType: 'USER',
      targetId: targetUserId,
      reason,
      details: {
        targetUserId,
        durationDays,
        expiresAt,
      },
      createdAt: nowIso,
    });
  });
}

// ---------------------------------------------------------------------------
// 4. Immutable Audit Log Queries (§188)
// ---------------------------------------------------------------------------

/**
 * Read append-only admin audit logs (requires `AUDIT_LOG_READ`), newest first,
 * with optional action, targetType, and limit filters.
 */
export async function listAdminAuditLogs(
  db: SqlConnection,
  input: ListAdminAuditLogsInput,
): Promise<AdminAuditLogRecord[]> {
  const actorId = uuidSchema.parse(input.actorId);
  await requireAdminCapability(db, actorId, 'AUDIT_LOG_READ');

  const clauses: string[] = [];
  const params: SqlValue[] = [];

  if (input.filterAction !== undefined) {
    clauses.push('action = ?');
    params.push(adminActionTypeSchema.parse(input.filterAction));
  }
  if (input.filterTargetType !== undefined) {
    const targetType = input.filterTargetType.trim();
    if (targetType.length > 0) {
      clauses.push('target_type = ?');
      params.push(targetType);
    }
  }

  const limit = auditLimitSchema.parse(input.limit ?? 100);
  params.push(limit);

  const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.all<RawAdminAuditLogRow>(
    `SELECT id, actor_id, actor_role, action, target_type, target_id, reason, details, created_at
     FROM admin_audit_logs
     ${whereSql}
     ORDER BY created_at DESC, rowid DESC
     LIMIT ?`,
    params,
  );
  return rows.map(parseAdminAuditLogRow);
}
