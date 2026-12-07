export const authSyncMigration = {
  version: 12,
  sql: `
    -- Syncable progressive onboarding & user profile table (§11)
    CREATE TABLE IF NOT EXISTS user_profiles (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      onboarding_completed INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(payload, '$.onboardingCompleted'), 0)) VIRTUAL,
      onboarding_step INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.onboardingStep')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(onboarding_step IS NOT NULL AND onboarding_step >= 0 AND onboarding_step <= 6),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_user_profile
      ON user_profiles(owner_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS user_profiles_owner_immutable BEFORE UPDATE ON user_profiles
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'USER_PROFILE_OWNER_IMMUTABLE'); END;

    -- Local-only keyset pull cursors (never enqueued in sync_queue, §163–§165)
    CREATE TABLE IF NOT EXISTS sync_cursors (
      owner_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      last_updated_at TEXT NOT NULL,
      last_id TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY(owner_id, entity_type)
    );

    -- Local-only explicit sync conflict store (no silent LWW, §163–§165)
    CREATE TABLE IF NOT EXISTS sync_conflicts (
      operation_id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      local_revision INTEGER NOT NULL CHECK(local_revision >= 0),
      remote_revision INTEGER NOT NULL CHECK(remote_revision >= 0),
      local_payload TEXT NOT NULL CHECK(json_valid(local_payload)),
      remote_payload TEXT CHECK(remote_payload IS NULL OR json_valid(remote_payload)),
      detected_at TEXT NOT NULL,
      resolved_at TEXT,
      resolution TEXT CHECK(resolution IS NULL OR resolution IN ('KEEP_LOCAL','KEEP_REMOTE','MERGED'))
    );
    CREATE INDEX IF NOT EXISTS sync_conflicts_owner_resolved
      ON sync_conflicts(owner_id, resolved_at);
    CREATE INDEX IF NOT EXISTS sync_conflicts_owner_entity
      ON sync_conflicts(owner_id, entity_type, entity_id);
  `,
} as const;
