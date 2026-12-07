export const ecosystemPlatformMigration = {
  version: 16,
  sql: `
    -- 6 syncable Wave 8 tables (4 push+pull + 2 pull-only server-authoritative: subscriptions, entitlements)
    CREATE TABLE IF NOT EXISTS activity_adjustments (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      source TEXT GENERATED ALWAYS AS (json_extract(payload, '$.source')) VIRTUAL,
      external_event_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.externalEventId')) VIRTUAL,
      raw_calories REAL GENERATED ALWAYS AS (json_extract(payload, '$.rawCalories')) VIRTUAL,
      deduplicated_calories REAL GENERATED ALWAYS AS (json_extract(payload, '$.deduplicatedCalories')) VIRTUAL,
      applied_bonus_calories REAL GENERATED ALWAYS AS (json_extract(payload, '$.appliedBonusCalories')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL AND length(diary_date) = 10),
      CHECK(source IN ('WORKOUT_LOG','MANUAL_CARDIO','APPLE_HEALTH','HEALTH_CONNECT','STRAVA','GARMIN','FITBIT','WATCH')),
      CHECK(raw_calories IS NOT NULL AND raw_calories >= 0),
      CHECK(deduplicated_calories IS NOT NULL AND deduplicated_calories >= 0),
      CHECK(applied_bonus_calories IS NOT NULL AND applied_bonus_calories >= 0),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS activity_adjustments_owner_date
      ON activity_adjustments(owner_id, diary_date) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS activity_adjustments_owner_source_ext
      ON activity_adjustments(owner_id, source, external_event_id)
      WHERE deleted_at IS NULL AND external_event_id IS NOT NULL;
    CREATE TRIGGER IF NOT EXISTS activity_adjustments_owner_immutable BEFORE UPDATE ON activity_adjustments
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'ACTIVITY_ADJUSTMENT_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS health_connections (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      provider TEXT GENERATED ALWAYS AS (json_extract(payload, '$.provider')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      share_nutrition_default INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.shareNutritionDefault')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(provider IN ('APPLE_HEALTH','HEALTH_CONNECT','STRAVA','GARMIN','FITBIT','SAMSUNG_HEALTH','WEAR_OS','APPLE_WATCH')),
      CHECK(status IN ('DISCONNECTED','CONNECTED','ERROR','UNAVAILABLE')),
      CHECK(share_nutrition_default = 0),
      CHECK(json_type(payload, '$.scopes') = 'array'),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS health_connections_owner_provider_active
      ON health_connections(owner_id, provider) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS health_connections_owner_immutable BEFORE UPDATE ON health_connections
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'HEALTH_CONNECTION_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS consent_records (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      consent_type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.consentType')) VIRTUAL,
      version TEXT GENERATED ALWAYS AS (json_extract(payload, '$.version')) VIRTUAL,
      granted INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.granted')) VIRTUAL,
      granted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.grantedAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(consent_type IN ('TERMS','PRIVACY','ANALYTICS','ERROR_TELEMETRY','AI_PROCESSING','HEALTH_SYNC','MARKETING')),
      CHECK(version IS NOT NULL AND length(trim(version)) >= 1),
      CHECK(granted IN (0, 1)),
      CHECK(granted_at IS NOT NULL),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS consent_records_owner_type_granted
      ON consent_records(owner_id, consent_type, granted_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS consent_records_owner_immutable BEFORE UPDATE ON consent_records
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'CONSENT_RECORD_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS home_preferences (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      compact_mode INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.compactMode')) VIRTUAL,
      coach_tone TEXT GENERATED ALWAYS AS (json_extract(payload, '$.coachTone')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(compact_mode IN (0, 1)),
      CHECK(coach_tone IN ('CONCISE','DETAILED','ENCOURAGING')),
      CHECK(json_type(payload, '$.cardOrder') = 'array'),
      CHECK(json_type(payload, '$.hiddenCards') = 'array'),
      CHECK(json_type(payload, '$.dismissedDiscoveryTips') = 'array'),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_home_preferences
      ON home_preferences(owner_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS home_preferences_owner_immutable BEFORE UPDATE ON home_preferences
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'HOME_PREFERENCES_OWNER_IMMUTABLE'); END;

    -- Pull-only server-authoritative subscription & entitlement tables (§158–§160, §174)
    CREATE TABLE IF NOT EXISTS subscriptions (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      tier TEXT GENERATED ALWAYS AS (json_extract(payload, '$.tier')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      billing_provider TEXT GENERATED ALWAYS AS (json_extract(payload, '$.billingProvider')) VIRTUAL,
      cancel_at_period_end INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.cancelAtPeriodEnd')) VIRTUAL,
      verified_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.verifiedAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(tier IN ('FREE','PRO','PRO_PLUS')),
      CHECK(status IN ('ACTIVE','TRIALING','GRACE_PERIOD','EXPIRED','CANCELLED')),
      CHECK(billing_provider IN ('NONE','APP_STORE','PLAY_STORE','STRIPE','SERVER_GRANT')),
      CHECK(cancel_at_period_end IN (0, 1)),
      CHECK(verified_at IS NOT NULL),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_subscription
      ON subscriptions(owner_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS subscriptions_owner_immutable BEFORE UPDATE ON subscriptions
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'SUBSCRIPTION_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS entitlements (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      feature_key TEXT GENERATED ALWAYS AS (json_extract(payload, '$.featureKey')) VIRTUAL,
      enabled INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.enabled')) VIRTUAL,
      source_tier TEXT GENERATED ALWAYS AS (json_extract(payload, '$.sourceTier')) VIRTUAL,
      verified_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.verifiedAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(feature_key IN (
        'AI_COACH','MEAL_SCAN','VOICE_LOGGING','MEAL_PLANNER','ADVANCED_ANALYTICS',
        'UNLIMITED_ROUTINES','DATA_EXPORT','SOCIAL_LEADERBOARDS','HEALTH_INTEGRATIONS',
        'GLP1_TRACKING','WEB_COMPANION'
      )),
      CHECK(enabled IN (0, 1)),
      CHECK(source_tier IN ('FREE','PRO','PRO_PLUS','OVERRIDE')),
      CHECK(verified_at IS NOT NULL),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS entitlements_owner_feature_active
      ON entitlements(owner_id, feature_key) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS entitlements_owner_immutable BEFORE UPDATE ON entitlements
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'ENTITLEMENT_OWNER_IMMUTABLE'); END;

    -- 3 local-only non-synced tables (never enqueued in sync_queue)
    CREATE TABLE IF NOT EXISTS search_history (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      scope TEXT NOT NULL CHECK(scope IN ('FOOD','EXERCISE','RECIPE','GROUP')),
      query TEXT NOT NULL CHECK(length(trim(query)) >= 1),
      normalized_query TEXT NOT NULL CHECK(length(trim(normalized_query)) >= 1),
      searched_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS search_history_owner_scope_norm
      ON search_history(owner_id, scope, normalized_query);
    CREATE INDEX IF NOT EXISTS search_history_owner_scope_recent
      ON search_history(owner_id, scope, searched_at DESC);

    CREATE TABLE IF NOT EXISTS background_jobs (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      job_type TEXT NOT NULL CHECK(job_type IN (
        'REBUILD_DAILY_AGGREGATES','REBUILD_TRAINING_AGGREGATES',
        'PURGE_TEMP_AI_IMAGES','PURGE_EXPIRED_FOOD_CACHE',
        'COMPACT_SYNC_QUEUE','SYNC_HEALTH_INTEGRATIONS'
      )),
      status TEXT NOT NULL CHECK(status IN ('PENDING','RUNNING','COMPLETED','FAILED')),
      scheduled_at TEXT NOT NULL,
      started_at TEXT,
      finished_at TEXT,
      attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts >= 0),
      last_error TEXT,
      payload TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(payload))
    );
    CREATE INDEX IF NOT EXISTS background_jobs_owner_status_scheduled
      ON background_jobs(owner_id, status, scheduled_at);

    CREATE TABLE IF NOT EXISTS feature_flags_cache (
      owner_id TEXT NOT NULL,
      flag_key TEXT NOT NULL CHECK(flag_key IN (
        'AI_COACH','MEAL_SCAN','VOICE_LOGGING','MEAL_PLANNER','ADVANCED_ANALYTICS',
        'UNLIMITED_ROUTINES','DATA_EXPORT','SOCIAL_LEADERBOARDS','HEALTH_INTEGRATIONS',
        'GLP1_TRACKING','WEB_COMPANION'
      )),
      enabled INTEGER NOT NULL CHECK(enabled IN (0, 1)),
      source TEXT NOT NULL CHECK(source IN ('DEFAULT','SERVER_ENTITLEMENT','LOCAL_OVERRIDE')),
      updated_at TEXT NOT NULL,
      PRIMARY KEY(owner_id, flag_key)
    );
  `,
} as const;
