export const healthProgressMigration = {
  version: 11,
  sql: `
    -- 9 syncable Wave 3 health & progress tables
    CREATE TABLE IF NOT EXISTS water_logs (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      amount_ml REAL GENERATED ALWAYS AS (json_extract(payload, '$.amountMl')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(amount_ml IS NOT NULL AND amount_ml > 0 AND amount_ml <= 20000),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS water_logs_owner_date
      ON water_logs(owner_id, diary_date) WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS activity_entries (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      source TEXT GENERATED ALWAYS AS (json_extract(payload, '$.source')) VIRTUAL,
      external_event_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.externalEventId')) VIRTUAL,
      duration_minutes REAL GENERATED ALWAYS AS (json_extract(payload, '$.durationMinutes')) VIRTUAL,
      calories_estimated REAL GENERATED ALWAYS AS (json_extract(payload, '$.caloriesEstimated')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(source IN ('WORKOUT_LOG','MANUAL_CARDIO','APPLE_HEALTH','HEALTH_CONNECT','STRAVA','GARMIN','FITBIT','WATCH')),
      CHECK(duration_minutes IS NOT NULL AND duration_minutes > 0 AND duration_minutes <= 1440),
      CHECK(calories_estimated IS NOT NULL AND calories_estimated >= 0 AND calories_estimated <= 25000),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS activity_entries_owner_date
      ON activity_entries(owner_id, diary_date) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS activity_entries_owner_source_ext
      ON activity_entries(owner_id, source, external_event_id)
      WHERE external_event_id IS NOT NULL AND deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS step_entries (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      steps INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.steps')) VIRTUAL,
      source TEXT GENERATED ALWAYS AS (json_extract(payload, '$.source')) VIRTUAL,
      external_event_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.externalEventId')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(steps IS NOT NULL AND steps >= 0 AND steps <= 250000),
      CHECK(source IN ('WORKOUT_LOG','MANUAL_CARDIO','APPLE_HEALTH','HEALTH_CONNECT','STRAVA','GARMIN','FITBIT','WATCH')),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS step_entries_owner_date
      ON step_entries(owner_id, diary_date) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS step_entries_owner_source_ext
      ON step_entries(owner_id, source, external_event_id)
      WHERE external_event_id IS NOT NULL AND deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS weight_entries (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      weight_kg REAL GENERATED ALWAYS AS (json_extract(payload, '$.weightKg')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(weight_kg IS NOT NULL AND weight_kg >= 10 AND weight_kg <= 500),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS weight_entries_owner_date
      ON weight_entries(owner_id, diary_date) WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS measurement_types (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      type_key TEXT GENERATED ALWAYS AS (json_extract(payload, '$.key')) VIRTUAL,
      position INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.position')) VIRTUAL,
      archived INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(payload, '$.archived'), 0)) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(type_key IS NOT NULL),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS measurement_types_owner_position
      ON measurement_types(owner_id, position) WHERE deleted_at IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS measurement_types_owner_key_active
      ON measurement_types(owner_id, type_key) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS measurement_types_owner_immutable BEFORE UPDATE ON measurement_types
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'MEASUREMENT_TYPE_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS measurement_entries (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      measurement_type_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.measurementTypeId')) STORED NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      value_canonical REAL GENERATED ALWAYS AS (json_extract(payload, '$.valueCanonical')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(value_canonical IS NOT NULL AND value_canonical > 0),
      FOREIGN KEY(measurement_type_id, owner_id) REFERENCES measurement_types(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS measurement_entries_owner_type_date
      ON measurement_entries(owner_id, measurement_type_id, diary_date) WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS daily_completions (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(status IN ('COMPLETED', 'REOPENED')),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS daily_completions_owner_date_active
      ON daily_completions(owner_id, diary_date) WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS fasting_plans (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      protocol TEXT GENERATED ALWAYS AS (json_extract(payload, '$.protocol')) VIRTUAL,
      fasting_hours REAL GENERATED ALWAYS AS (json_extract(payload, '$.fastingHours')) VIRTUAL,
      eating_hours REAL GENERATED ALWAYS AS (json_extract(payload, '$.eatingHours')) VIRTUAL,
      enabled INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(payload, '$.enabled'), 0)) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(protocol IN ('16_8','18_6','14_10','20_4','CUSTOM')),
      CHECK(fasting_hours IS NOT NULL AND fasting_hours >= 1 AND fasting_hours <= 24),
      CHECK(eating_hours IS NOT NULL AND eating_hours >= 0 AND eating_hours <= 23),
      CHECK(fasting_hours + eating_hours <= 24),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS fasting_plans_owner_enabled
      ON fasting_plans(owner_id, enabled) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS fasting_plans_owner_immutable BEFORE UPDATE ON fasting_plans
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'FASTING_PLAN_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS fasting_logs (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.planId')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      started_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.startedAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(status IN ('ACTIVE','COMPLETED','CANCELLED')),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_fast
      ON fasting_logs(owner_id) WHERE status = 'ACTIVE' AND deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS fasting_logs_owner_started
      ON fasting_logs(owner_id, started_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS fasting_logs_plan_insert BEFORE INSERT ON fasting_logs
    WHEN NEW.plan_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM fasting_plans p WHERE p.id = NEW.plan_id AND p.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'FASTING_PLAN_OWNER_MISMATCH'); END;
    CREATE TRIGGER IF NOT EXISTS fasting_logs_plan_update BEFORE UPDATE OF payload ON fasting_logs
    WHEN NEW.plan_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM fasting_plans p WHERE p.id = NEW.plan_id AND p.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'FASTING_PLAN_OWNER_MISMATCH'); END;

    -- 3 local-only derived / durable event tables (never enqueued in sync_queue)
    CREATE TABLE IF NOT EXISTS domain_events (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN (
        'WORKOUT_COMPLETED','WORKOUT_UPDATED','FOOD_LOGGED','FOOD_UPDATED',
        'WATER_LOGGED','ACTIVITY_LOGGED','STEPS_LOGGED','WEIGHT_LOGGED',
        'MEASUREMENT_LOGGED','DAY_COMPLETED','FAST_UPDATED','GOAL_UPDATED'
      )),
      entity_type TEXT,
      entity_id TEXT,
      diary_date TEXT,
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      created_at TEXT NOT NULL,
      processed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS domain_events_owner_unprocessed
      ON domain_events(owner_id, created_at) WHERE processed_at IS NULL;
    CREATE INDEX IF NOT EXISTS domain_events_owner_type
      ON domain_events(owner_id, event_type, created_at);

    CREATE TABLE IF NOT EXISTS daily_aggregates (
      owner_id TEXT NOT NULL,
      diary_date TEXT NOT NULL,
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      PRIMARY KEY(owner_id, diary_date)
    );
    CREATE INDEX IF NOT EXISTS daily_aggregates_owner_updated
      ON daily_aggregates(owner_id, updated_at);

    CREATE TABLE IF NOT EXISTS training_aggregates (
      owner_id TEXT NOT NULL,
      scope TEXT NOT NULL CHECK(scope IN ('USER_SUMMARY','EXERCISE')),
      scope_key TEXT NOT NULL,
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      PRIMARY KEY(owner_id, scope, scope_key)
    );
    CREATE INDEX IF NOT EXISTS training_aggregates_owner_scope
      ON training_aggregates(owner_id, scope);
  `,
} as const;
