export const removeAiCoachMigration = {
  version: 18,
  sql: `
    -- Wave 10: Clean, complete removal of AI Coach (§125–§132, §173, §236).
    -- Keeps Smart Logging (temp_ai_images) and Optional Medication Tracking
    -- (optional_medication_logs, optional_side_effect_logs) 100% intact.

    DROP TABLE IF EXISTS ai_messages;
    DROP TABLE IF EXISTS ai_generated_drafts;
    DROP TABLE IF EXISTS ai_permissions;
    DROP TABLE IF EXISTS ai_conversations;

    -- Clean any stale sync state for the 4 removed AI Coach entity types
    DELETE FROM sync_queue
      WHERE entity_type IN ('ai_conversations', 'ai_messages', 'ai_permissions', 'ai_generated_drafts');
    DELETE FROM sync_cursors
      WHERE entity_type IN ('ai_conversations', 'ai_messages', 'ai_permissions', 'ai_generated_drafts');
    DELETE FROM sync_conflicts
      WHERE entity_type IN ('ai_conversations', 'ai_messages', 'ai_permissions', 'ai_generated_drafts');

    -- Clean any stale AI_COACH feature flag / entitlement rows
    DELETE FROM feature_flags_cache WHERE flag_key = 'AI_COACH';
    DELETE FROM entitlements WHERE feature_key = 'AI_COACH';

    -- Rebuild home_preferences without the removed coach_tone column/CHECK constraint
    CREATE TABLE home_preferences_v18 (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      compact_mode INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.compactMode')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(compact_mode IN (0, 1)),
      CHECK(json_type(payload, '$.cardOrder') = 'array'),
      CHECK(json_type(payload, '$.hiddenCards') = 'array'),
      CHECK(json_type(payload, '$.dismissedDiscoveryTips') = 'array'),
      UNIQUE(id, owner_id)
    );
    INSERT INTO home_preferences_v18(id, owner_id, revision, payload, updated_at)
      SELECT id, owner_id, revision, json_remove(payload, '$.coachTone'), updated_at
      FROM home_preferences;
    DROP TABLE home_preferences;
    ALTER TABLE home_preferences_v18 RENAME TO home_preferences;
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_home_preferences
      ON home_preferences(owner_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS home_preferences_owner_immutable BEFORE UPDATE ON home_preferences
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'HOME_PREFERENCES_OWNER_IMMUTABLE'); END;
  `,
} as const;
