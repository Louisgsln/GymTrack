import { z } from 'zod';
import { activitySourceSchema } from './nutritionAdvanced';

const ecosystemBase = {
  id: z.uuid(),
  ownerId: z.uuid(),
  revision: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

// ---------------------------------------------------------------------------
// Supporting Enums & Platform Contracts (Wave 8: §151–§160, §174, §176, §178,
// §180–§183, §191–§192, §195–§197, §222–§223, §226, §232, §235–§242, §245)
// ---------------------------------------------------------------------------

export const healthIntegrationProviders = [
  'APPLE_HEALTH',
  'HEALTH_CONNECT',
  'STRAVA',
  'GARMIN',
  'FITBIT',
  'SAMSUNG_HEALTH',
  'WEAR_OS',
  'APPLE_WATCH',
] as const;
export const healthIntegrationProviderSchema = z.enum(
  healthIntegrationProviders,
);
export type HealthIntegrationProviderId =
  (typeof healthIntegrationProviders)[number];

export const healthConnectionStatuses = [
  'DISCONNECTED',
  'CONNECTED',
  'ERROR',
  'UNAVAILABLE',
] as const;
export const healthConnectionStatusSchema = z.enum(healthConnectionStatuses);
export type HealthConnectionStatus = (typeof healthConnectionStatuses)[number];

export const consentTypes = [
  'TERMS',
  'PRIVACY',
  'ANALYTICS',
  'ERROR_TELEMETRY',
  'AI_PROCESSING',
  'HEALTH_SYNC',
  'MARKETING',
] as const;
export const consentTypeSchema = z.enum(consentTypes);
export type ConsentType = (typeof consentTypes)[number];

export const HOME_CARD_IDS = [
  'TRAINING',
  'NUTRITION',
  'HYDRATION',
  'ACTIVITY',
  'FASTING',
  'STREAKS',
  'PROGRESS',
] as const;
export const homeCardIdSchema = z.enum(HOME_CARD_IDS);
export type HomeCardId = (typeof HOME_CARD_IDS)[number];

// Keep STREAKS readable in saved and synced preferences from older versions.
export type ActiveHomeCardId = Exclude<HomeCardId, 'STREAKS'>;
export function activeHomeCardOrder(
  order: readonly HomeCardId[] = [],
): ActiveHomeCardId[] {
  return [...new Set([...order, ...HOME_CARD_IDS])].filter(
    (id) => id !== 'STREAKS',
  );
}

export const subscriptionTiers = ['FREE', 'PRO', 'PRO_PLUS'] as const;
export const subscriptionTierSchema = z.enum(subscriptionTiers);
export type SubscriptionTier = (typeof subscriptionTiers)[number];

export const subscriptionStatuses = [
  'ACTIVE',
  'TRIALING',
  'GRACE_PERIOD',
  'EXPIRED',
  'CANCELLED',
] as const;
export const subscriptionStatusSchema = z.enum(subscriptionStatuses);
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];

export const billingProviders = [
  'NONE',
  'APP_STORE',
  'PLAY_STORE',
  'STRIPE',
  'SERVER_GRANT',
] as const;
export const billingProviderSchema = z.enum(billingProviders);
export type BillingProvider = (typeof billingProviders)[number];

export const entitlementSourceTiers = [
  'FREE',
  'PRO',
  'PRO_PLUS',
  'OVERRIDE',
] as const;
export const entitlementSourceTierSchema = z.enum(entitlementSourceTiers);
export type EntitlementSourceTier = (typeof entitlementSourceTiers)[number];

/** All 10 contractual feature flags (§159). */
export const FEATURE_FLAG_KEYS = [
  'MEAL_SCAN',
  'VOICE_LOGGING',
  'MEAL_PLANNER',
  'ADVANCED_ANALYTICS',
  'UNLIMITED_ROUTINES',
  'DATA_EXPORT',
  'SOCIAL_LEADERBOARDS',
  'HEALTH_INTEGRATIONS',
  'GLP1_TRACKING',
  'WEB_COMPANION',
] as const;
export const featureFlagKeySchema = z.enum(FEATURE_FLAG_KEYS);
export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number];

/** All 6 contractual Supabase Storage buckets (§178). */
export const STORAGE_BUCKETS = [
  'avatars',
  'workout-media',
  'progress-photos',
  'meal-scan-temp',
  'recipe-images',
  'community-media',
] as const;
export const storageBucketSchema = z.enum(STORAGE_BUCKETS);
export type StorageBucket = (typeof STORAGE_BUCKETS)[number];

/** All 11 opt-in product analytics events (§195 — zero PII / health payload). */
export const ANALYTICS_EVENTS = [
  'WORKOUT_STARTED',
  'WORKOUT_COMPLETED',
  'FOOD_LOGGED',
  'BARCODE_SCANNED',
  'MEAL_SCAN_CONFIRMED',
  'VOICE_LOG_CONFIRMED',
  'MEAL_PLAN_GENERATED',
  'GROCERY_LIST_GENERATED',
  'DAY_COMPLETED',
  'SOCIAL_POST_PUBLISHED',
  'DATA_EXPORTED',
] as const;
export const analyticsEventSchema = z.enum(ANALYTICS_EVENTS);
export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];

/** All 6 offline/deferred background maintenance jobs (§232). */
export const BACKGROUND_JOB_TYPES = [
  'REBUILD_DAILY_AGGREGATES',
  'REBUILD_TRAINING_AGGREGATES',
  'PURGE_TEMP_AI_IMAGES',
  'PURGE_EXPIRED_FOOD_CACHE',
  'COMPACT_SYNC_QUEUE',
  'SYNC_HEALTH_INTEGRATIONS',
] as const;
export const backgroundJobTypeSchema = z.enum(BACKGROUND_JOB_TYPES);
export type BackgroundJobType = (typeof BACKGROUND_JOB_TYPES)[number];

export const backgroundJobStatuses = [
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'FAILED',
] as const;
export const backgroundJobStatusSchema = z.enum(backgroundJobStatuses);
export type BackgroundJobStatus = (typeof backgroundJobStatuses)[number];

/** All 6 supported in-app deep link routes (§240). */
export const DEEP_LINK_ROUTES = [
  'today',
  'train',
  'workout',
  'diary',
  'plan',
  'profile',
] as const;
export const deepLinkRouteSchema = z.enum(DEEP_LINK_ROUTES);
export type DeepLinkRoute = (typeof DEEP_LINK_ROUTES)[number];

export const searchHistoryScopes = [
  'FOOD',
  'EXERCISE',
  'RECIPE',
  'GROUP',
] as const;
export const searchHistoryScopeSchema = z.enum(searchHistoryScopes);
export type SearchHistoryScope = (typeof searchHistoryScopes)[number];

export const featureFlagCacheSources = [
  'DEFAULT',
  'SERVER_ENTITLEMENT',
  'LOCAL_OVERRIDE',
] as const;
export const featureFlagCacheSourceSchema = z.enum(featureFlagCacheSources);
export type FeatureFlagCacheSource = (typeof featureFlagCacheSources)[number];

// ---------------------------------------------------------------------------
// 6 Syncable Wave 8 Entity Schemas (SQLite v16, +6 -> 68 total)
// Push+Pull (+4): activity_adjustments, health_connections, consent_records,
//                 home_preferences
// Pull-Only (+2): subscriptions, entitlements (server-authoritative §158–§160)
// ---------------------------------------------------------------------------

/** 1. Push+Pull deduplicated activity calorie adjustment (table `activity_adjustments`, §151–§154). */
export const activityAdjustmentSchema = z.object({
  ...ecosystemBase,
  diaryDate: z.iso.date(),
  source: activitySourceSchema,
  externalEventId: z.string().trim().min(1).max(160).optional(),
  rawCalories: z.number().finite().nonnegative().max(100_000),
  deduplicatedCalories: z.number().finite().nonnegative().max(100_000),
  appliedBonusCalories: z.number().finite().nonnegative().max(100_000),
  reason: z.string().max(1000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type ActivityAdjustment = z.infer<typeof activityAdjustmentSchema>;

/** 2. Push+Pull external health/wearable connection metadata — NEVER stores OAuth tokens (table `health_connections`, §151–§156). */
export const healthConnectionSchema = z.object({
  ...ecosystemBase,
  provider: healthIntegrationProviderSchema,
  status: healthConnectionStatusSchema,
  scopes: z.array(z.string().trim().min(1).max(120)).max(50),
  shareNutritionDefault: z.literal(false),
  lastSyncedAt: z.iso.datetime().nullable().optional(),
  externalAccountLabel: z.string().trim().min(1).max(160).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type HealthConnection = z.infer<typeof healthConnectionSchema>;

/** 3. Push+Pull GDPR & telemetry consent record (table `consent_records`, §180, §195–§196). */
export const consentRecordSchema = z.object({
  ...ecosystemBase,
  consentType: consentTypeSchema,
  version: z.string().trim().min(1).max(40),
  granted: z.boolean(),
  grantedAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type ConsentRecord = z.infer<typeof consentRecordSchema>;

/** 4. Push+Pull Today card ordering & discovery tips (table `home_preferences`, §235–§237). */
export const homePreferencesSchema = z.object({
  ...ecosystemBase,
  cardOrder: z.array(homeCardIdSchema).min(1).max(HOME_CARD_IDS.length),
  hiddenCards: z.array(homeCardIdSchema).max(HOME_CARD_IDS.length),
  compactMode: z.boolean(),
  dismissedDiscoveryTips: z.array(z.string().trim().min(1).max(80)).max(50),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type HomePreferences = z.infer<typeof homePreferencesSchema>;

export function createDefaultHomePreferencesValues(): Pick<
  HomePreferences,
  'cardOrder' | 'hiddenCards' | 'compactMode' | 'dismissedDiscoveryTips'
> {
  return {
    cardOrder: [...HOME_CARD_IDS],
    hiddenCards: [],
    compactMode: false,
    dismissedDiscoveryTips: [],
  };
}

/** 5. PULL-ONLY server-verified subscription record (table `subscriptions`, §158, §160, §174). */
export const subscriptionSchema = z.object({
  ...ecosystemBase,
  tier: subscriptionTierSchema,
  status: subscriptionStatusSchema,
  billingProvider: billingProviderSchema,
  currentPeriodStart: z.iso.datetime().nullable().optional(),
  currentPeriodEnd: z.iso.datetime().nullable().optional(),
  cancelAtPeriodEnd: z.boolean(),
  verifiedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type Subscription = z.infer<typeof subscriptionSchema>;

/** 6. PULL-ONLY server-verified feature entitlement (table `entitlements`, §158–§160, §174). */
export const entitlementSchema = z.object({
  ...ecosystemBase,
  featureKey: featureFlagKeySchema,
  enabled: z.boolean(),
  sourceTier: entitlementSourceTierSchema,
  expiresAt: z.iso.datetime().nullable().optional(),
  verifiedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type Entitlement = z.infer<typeof entitlementSchema>;

// ---------------------------------------------------------------------------
// Local-Only Non-Synced Record Contracts (SQLite v16)
// ---------------------------------------------------------------------------

/** Local-only recent search query record (table `search_history`, §192). */
export const searchHistoryRecordSchema = z.object({
  id: z.uuid(),
  owner_id: z.uuid(),
  scope: searchHistoryScopeSchema,
  query: z.string().trim().min(1).max(200),
  normalized_query: z.string().trim().min(1).max(200),
  searched_at: z.iso.datetime(),
});
export type SearchHistoryRecord = z.infer<typeof searchHistoryRecordSchema>;

/** Local-only durable maintenance job record (table `background_jobs`, §232). */
export const backgroundJobRecordSchema = z.object({
  id: z.uuid(),
  owner_id: z.uuid(),
  job_type: backgroundJobTypeSchema,
  status: backgroundJobStatusSchema,
  scheduled_at: z.iso.datetime(),
  started_at: z.iso.datetime().nullable(),
  finished_at: z.iso.datetime().nullable(),
  attempts: z.number().int().nonnegative(),
  last_error: z.string().max(1000).nullable(),
  payload: z.record(z.string(), z.unknown()),
});
export type BackgroundJobRecord = z.infer<typeof backgroundJobRecordSchema>;

/** Local-only cached feature flag evaluation (table `feature_flags_cache`, §159). */
export const featureFlagCacheRecordSchema = z.object({
  owner_id: z.uuid(),
  flag_key: featureFlagKeySchema,
  enabled: z.boolean(),
  source: featureFlagCacheSourceSchema,
  updated_at: z.iso.datetime(),
});
export type FeatureFlagCacheRecord = z.infer<
  typeof featureFlagCacheRecordSchema
>;
