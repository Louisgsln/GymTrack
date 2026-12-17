import { z } from 'zod';
import type { EntityType } from './entities';

const authBase = {
  id: z.uuid(),
  ownerId: z.uuid(),
  revision: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

export const profileBiologicalSexValues = [
  'MALE',
  'FEMALE',
  'UNSPECIFIED',
] as const;
export const profileBiologicalSexSchema = z.enum(profileBiologicalSexValues);
export type ProfileBiologicalSex = (typeof profileBiologicalSexValues)[number];

export const activityLevelValues = [
  'SEDENTARY',
  'LIGHT',
  'MODERATE',
  'ACTIVE',
  'VERY_ACTIVE',
] as const;
export const activityLevelSchema = z.enum(activityLevelValues);
export type ActivityLevel = (typeof activityLevelValues)[number];

export const fitnessGoalValues = [
  'FAT_LOSS',
  'MUSCLE_GAIN',
  'STRENGTH',
  'RECOMPOSITION',
  'MAINTENANCE',
  'ENDURANCE',
] as const;
export const fitnessGoalSchema = z.enum(fitnessGoalValues);
export type FitnessGoal = (typeof fitnessGoalValues)[number];

export const trainingInterestSchema = z.enum(['strength', 'running', 'both']);
export type TrainingInterest = z.infer<typeof trainingInterestSchema>;

export const accountVisibilityValues = ['PRIVATE', 'PUBLIC'] as const;
export const accountVisibilitySchema = z.enum(accountVisibilityValues);
export type AccountVisibility = (typeof accountVisibilityValues)[number];

export const liftingExperienceValues = [
  'BEGINNER',
  'INTERMEDIATE',
  'ADVANCED',
] as const;
export const liftingExperienceSchema = z.enum(liftingExperienceValues);
export type LiftingExperience = (typeof liftingExperienceValues)[number];

export const weightUnitValues = ['kg', 'lb'] as const;
export const distanceUnitValues = ['km', 'mi'] as const;
export const bodyMeasurementUnitValues = ['cm', 'in'] as const;
export const profileLocaleValues = ['fr', 'en'] as const;

export const usernameSchema = z.string().regex(/^[a-z0-9_-]{3,32}$/);

/** Syncable user profile & progressive onboarding state (table `user_profiles`, §11). */
export const userProfileSchema = z.object({
  ...authBase,
  username: usernameSchema.optional(),
  displayName: z.string().trim().min(1).max(80).optional(),
  avatarUrl: z.string().trim().min(1).max(2000).optional(),
  bio: z.string().trim().max(240).optional(),
  accountVisibility: accountVisibilitySchema.optional(),
  birthDate: z.iso.date().optional(),
  biologicalSex: profileBiologicalSexSchema.optional(),
  heightCm: z.number().finite().min(50).max(280).optional(),
  weightKg: z.number().finite().min(10).max(500).optional(),
  targetWeightKg: z.number().finite().min(10).max(500).optional(),
  activityLevel: activityLevelSchema.optional(),
  fitnessGoal: fitnessGoalSchema.optional(),
  trainingInterest: trainingInterestSchema.optional(),
  liftingExperience: liftingExperienceSchema.optional(),
  weeklySessions: z.number().int().min(0).max(14).optional(),
  availableEquipment: z
    .array(z.string().trim().min(1).max(80))
    .max(40)
    .optional(),
  dietaryPreferences: z
    .array(z.string().trim().min(1).max(80))
    .max(30)
    .optional(),
  allergens: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  weightUnit: z.enum(weightUnitValues).optional(),
  distanceUnit: z.enum(distanceUnitValues).optional(),
  measurementUnit: z.enum(bodyMeasurementUnitValues).optional(),
  locale: z.enum(profileLocaleValues).optional(),
  onboardingCompleted: z.boolean(),
  onboardingStep: z.number().int().min(0).max(6),
  completedAt: z.iso.datetime().nullable().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type UserProfile = z.infer<typeof userProfileSchema>;

// ---------------------------------------------------------------------------
// Auth, Account Isolation & Local Migration Contracts (§10, §167)
// ---------------------------------------------------------------------------

export const authProviderKinds = ['EMAIL', 'APPLE', 'GOOGLE'] as const;
export const authProviderKindSchema = z.enum(authProviderKinds);
export type AuthProviderKind = (typeof authProviderKinds)[number];

export const authSessionSchema = z.object({
  accountId: z.uuid(),
  email: z.string().trim().min(3).max(320).nullable(),
  provider: authProviderKindSchema,
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1).nullable().optional(),
  expiresAt: z.iso.datetime(),
  emailVerified: z.boolean().optional(),
});
export type AuthSession = z.infer<typeof authSessionSchema>;

export const authStatusValues = [
  'LOCAL_ONLY',
  'AUTHENTICATED',
  'UNCONFIGURED',
] as const;
export type AuthStatus = (typeof authStatusValues)[number];

export interface AuthState {
  status: AuthStatus;
  activeOwnerId: string;
  databaseName: string;
  session: AuthSession | null;
  hasUnmigratedLocalData: boolean;
}

export const localMigrationSummarySchema = z.object({
  sourceOwnerId: z.uuid(),
  targetAccountId: z.uuid(),
  tablesCopied: z.record(z.string(), z.number().int().nonnegative()),
  totalEntitiesMigrated: z.number().int().nonnegative(),
  outboxOpsEnqueued: z.number().int().nonnegative(),
  receiptKey: z.string().min(1),
  migratedAt: z.iso.datetime(),
});
export type LocalMigrationSummary = z.infer<typeof localMigrationSummarySchema>;

// ---------------------------------------------------------------------------
// Bidirectional Sync & Conflict Resolution Contracts (§163–§165)
// ---------------------------------------------------------------------------

export const syncConflictResolutions = [
  'KEEP_LOCAL',
  'KEEP_REMOTE',
  'MERGED',
] as const;
export const syncConflictResolutionSchema = z.enum(syncConflictResolutions);
export type SyncConflictResolution = (typeof syncConflictResolutions)[number];

export interface SyncCursor {
  ownerId: string;
  entityType: EntityType;
  lastUpdatedAt: string;
  lastId: string;
}

export interface SyncConflictRecord {
  operationId: string;
  ownerId: string;
  entityType: EntityType;
  entityId: string;
  localRevision: number;
  remoteRevision: number;
  localPayload: Record<string, unknown>;
  remotePayload: Record<string, unknown> | null;
  detectedAt: string;
  resolvedAt: string | null;
  resolution: SyncConflictResolution | null;
}

export interface RemoteEntityRow {
  id: string;
  ownerId: string;
  revision: number;
  payload: Record<string, unknown>;
  updatedAt: string;
}

export interface SyncPullSummary {
  entityTypesPulled: number;
  rowsFetched: number;
  rowsApplied: number;
  rowsSkippedSameOrOlder: number;
  conflictsDetected: number;
  cursorsUpdated: number;
}

export interface BidirectionalSyncSummary {
  pushedApplied: number;
  pushedDuplicate: number;
  pushedConflicts: number;
  pushedPermanentErrors: number;
  pull: SyncPullSummary;
  compactedSyncedOps: number;
  pendingCount: number;
  unresolvedConflictCount: number;
  syncedAt: string;
}

/**
 * Server-authoritative entity types that clients may PULL via `pull_owner_changes`
 * / `get_remote_entity`, but MUST NEVER push via `apply_local_operation` or claim
 * during local-to-account migration (§158–§160, §174).
 */
export const PULL_ONLY_ENTITY_TYPES = [
  'subscriptions',
  'entitlements',
] as const;
export type PullOnlyEntityType = (typeof PULL_ONLY_ENTITY_TYPES)[number];

const PULL_ONLY_ENTITY_SET = new Set<string>(PULL_ONLY_ENTITY_TYPES);

export function isPullOnlyEntityType(
  entityType: EntityType,
): entityType is PullOnlyEntityType {
  return PULL_ONLY_ENTITY_SET.has(entityType);
}

/**
 * Foreign-key-safe parent-before-child ordering of all 64 syncable entity types
 * (62 push+pull + 2 pull-only: `subscriptions`, `entitlements`).
 * Used by local-to-account migration (§167) and bidirectional pull/replay (§163–§165).
 */
export const SYNCABLE_ENTITY_ORDER: readonly EntityType[] = [
  'user_profiles',
  'exercises',
  'exercise_media',
  'routine_folders',
  'routines',
  'programs',
  'program_routines',
  'workouts',
  'superset_groups',
  'routine_exercises',
  'routine_sets',
  'workout_exercises',
  'workout_sets',
  'workout_media',
  'meal_slots',
  'user_foods',
  'food_diary_entries',
  'food_notes',
  'food_reports',
  'saved_meals',
  'saved_meal_items',
  'recipes',
  'recipe_ingredients',
  'nutrition_goals',
  'daily_nutrition_overrides',
  'water_logs',
  'activity_entries',
  'step_entries',
  'weight_entries',
  'measurement_types',
  'measurement_entries',
  'daily_completions',
  'fasting_plans',
  'fasting_logs',
  'progress_photos',
  'meal_plans',
  'meal_plan_days',
  'meal_plan_meals',
  'grocery_lists',
  'grocery_items',
  'pantry_items',
  'optional_medication_logs',
  'optional_side_effect_logs',
  'follows',
  'follow_requests',
  'blocks',
  'posts',
  'workout_posts',
  'community_groups',
  'group_members',
  'group_posts',
  'group_comments',
  'likes',
  'comments',
  'reports',
  'notifications',
  'diary_share_permissions',
  'share_links',
  'activity_adjustments',
  'health_connections',
  'consent_records',
  'home_preferences',
  'subscriptions',
  'entitlements',
] as const;
