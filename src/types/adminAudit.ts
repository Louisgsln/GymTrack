import { z } from 'zod';
import { foodProviderIdSchema } from './nutrition';

// ---------------------------------------------------------------------------
// Admin RBAC, Immutable Audit Log & Web Companion Contracts (§184–§188)
// Note: Admin tables are local-only / server-admin-only and NEVER added to
// user `SYNCABLE_ENTITY_ORDER` (stays at 68).
// ---------------------------------------------------------------------------

export const ADMIN_ROLES = [
  'SUPPORT',
  'MODERATOR',
  'CONTENT_ADMIN',
  'SUPER_ADMIN',
] as const;
export const adminRoleSchema = z.enum(ADMIN_ROLES);
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_CAPABILITY_KEYS = [
  'FOOD_INSPECT',
  'FOOD_RESOLVE_REPORT',
  'FOOD_VERIFY',
  'FOOD_MERGE',
  'FOOD_DISABLE',
  'CONTENT_MANAGE_PROGRAMS',
  'CONTENT_MANAGE_RECIPES',
  'CONTENT_MANAGE_EXERCISES',
  'MODERATION_REVIEW_REPORTS',
  'MODERATION_MANAGE_USERS',
  'AUDIT_LOG_READ',
  'ROLE_MANAGE',
] as const;
export const adminCapabilitySchema = z.enum(ADMIN_CAPABILITY_KEYS);
export type AdminCapability = (typeof ADMIN_CAPABILITY_KEYS)[number];

/** Role-to-capability RBAC matrix (§185–§188). */
export const ADMIN_CAPABILITIES: Readonly<
  Record<AdminRole, readonly AdminCapability[]>
> = {
  SUPPORT: ['FOOD_INSPECT', 'AUDIT_LOG_READ'],
  MODERATOR: [
    'FOOD_INSPECT',
    'FOOD_RESOLVE_REPORT',
    'MODERATION_REVIEW_REPORTS',
    'MODERATION_MANAGE_USERS',
    'AUDIT_LOG_READ',
  ],
  CONTENT_ADMIN: [
    'FOOD_INSPECT',
    'FOOD_RESOLVE_REPORT',
    'FOOD_VERIFY',
    'FOOD_MERGE',
    'FOOD_DISABLE',
    'CONTENT_MANAGE_PROGRAMS',
    'CONTENT_MANAGE_RECIPES',
    'CONTENT_MANAGE_EXERCISES',
    'AUDIT_LOG_READ',
  ],
  SUPER_ADMIN: [...ADMIN_CAPABILITY_KEYS],
} as const;

export function roleHasAdminCapability(
  role: AdminRole,
  capability: AdminCapability,
): boolean {
  return ADMIN_CAPABILITIES[role].includes(capability);
}

export const ADMIN_ACTION_TYPES = [
  'RESOLVE_FOOD_REPORT',
  'MERGE_DUPLICATE_FOODS',
  'VERIFY_FOOD',
  'DISABLE_FOOD',
  'MANAGE_RESTAURANT_DATASET',
  'MANAGE_PROGRAM_TEMPLATE',
  'MANAGE_RECIPE_LIBRARY',
  'MANAGE_EXERCISE_CATALOG',
  'MODERATE_REPORT',
  'SUSPEND_USER',
  'ASSIGN_ADMIN_ROLE',
] as const;
export const adminActionTypeSchema = z.enum(ADMIN_ACTION_TYPES);
export type AdminActionType = (typeof ADMIN_ACTION_TYPES)[number];

export const adminFoodOverrideStatuses = [
  'ACTIVE',
  'VERIFIED',
  'DISABLED',
  'MERGED',
] as const;
export const adminFoodOverrideStatusSchema = z.enum(adminFoodOverrideStatuses);
export type AdminFoodOverrideStatus =
  (typeof adminFoodOverrideStatuses)[number];

/** Admin role assignment record (`admin_roles`, §185). */
export const adminRoleAssignmentSchema = z.object({
  userId: z.uuid(),
  role: adminRoleSchema,
  grantedBy: z.uuid().nullable().optional(),
  grantedAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable().optional(),
});
export type AdminRoleAssignment = z.infer<typeof adminRoleAssignmentSchema>;

/** Immutable append-only admin audit log entry (`admin_audit_logs`, §188). */
export const adminAuditLogSchema = z.object({
  id: z.uuid(),
  actorId: z.uuid(),
  actorRole: adminRoleSchema,
  action: adminActionTypeSchema,
  targetType: z.string().trim().min(1).max(80),
  targetId: z.string().trim().min(1).max(160),
  reason: z.string().trim().min(1).max(1000),
  details: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
});
export type AdminAuditLogRecord = z.infer<typeof adminAuditLogSchema>;

/** Admin food verification / merge / disable override (`admin_food_overrides`, §186). */
export const adminFoodOverrideSchema = z.object({
  foodId: z.string().trim().min(1).max(160),
  provider: foodProviderIdSchema,
  status: adminFoodOverrideStatusSchema,
  mergedIntoFoodId: z.string().trim().min(1).max(160).nullable().optional(),
  verifiedBy: z.uuid().nullable().optional(),
  updatedAt: z.iso.datetime(),
});
export type AdminFoodOverride = z.infer<typeof adminFoodOverrideSchema>;

/** All 8 contractual Web Companion routes (§184). */
export const WEB_COMPANION_ROUTES = [
  'login',
  'diary',
  'history',
  'progress',
  'reports',
  'recipes',
  'routines',
  'profile',
] as const;
export const webCompanionRouteSchema = z.enum(WEB_COMPANION_ROUTES);
export type WebCompanionRoute = (typeof WEB_COMPANION_ROUTES)[number];
