export const aiSmartHealthMigration = {
  version: 14,
  sql: `
    -- 6 syncable Wave 6 tables: AI Coach (§125–§132, §173) & Optional Private Health/Medication (§133–§136, §171)
    CREATE TABLE IF NOT EXISTS ai_conversations (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      title TEXT GENERATED ALWAYS AS (json_extract(payload, '$.title')) VIRTUAL,
      domain TEXT GENERATED ALWAYS AS (json_extract(payload, '$.domain')) VIRTUAL,
      archived INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(payload, '$.archived'), 0)) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(title IS NOT NULL AND length(trim(title)) >= 1),
      CHECK(domain IN ('UNIFIED','NUTRITION','TRAINING')),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS ai_conversations_owner_updated
      ON ai_conversations(owner_id, updated_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS ai_conversations_owner_immutable BEFORE UPDATE ON ai_conversations
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'AI_CONVERSATION_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS ai_messages (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      conversation_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.conversationId')) STORED NOT NULL,
      role TEXT GENERATED ALWAYS AS (json_extract(payload, '$.role')) VIRTUAL,
      content TEXT GENERATED ALWAYS AS (json_extract(payload, '$.content')) VIRTUAL,
      created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(role IN ('USER','ASSISTANT','SYSTEM')),
      CHECK(content IS NOT NULL AND length(trim(content)) >= 1 AND length(content) <= 8000),
      FOREIGN KEY(conversation_id, owner_id) REFERENCES ai_conversations(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS ai_messages_conversation_created
      ON ai_messages(conversation_id, created_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS ai_messages_owner_immutable BEFORE UPDATE ON ai_messages
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'AI_MESSAGE_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS ai_permissions (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      allow_training_data INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.allowTrainingData')) VIRTUAL,
      allow_nutrition_data INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.allowNutritionData')) VIRTUAL,
      allow_body_metrics INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.allowBodyMetrics')) VIRTUAL,
      allow_health_activity INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.allowHealthActivity')) VIRTUAL,
      allow_progress_photos INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.allowProgressPhotos')) VIRTUAL,
      allow_private_food_notes INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.allowPrivateFoodNotes')) VIRTUAL,
      allow_medication_data INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.allowMedicationData')) VIRTUAL,
      updated_by_user_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.updatedByUserAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(allow_training_data IN (0, 1)),
      CHECK(allow_nutrition_data IN (0, 1)),
      CHECK(allow_body_metrics IN (0, 1)),
      CHECK(allow_health_activity IN (0, 1)),
      CHECK(allow_progress_photos IN (0, 1)),
      CHECK(allow_private_food_notes IN (0, 1)),
      CHECK(allow_medication_data IN (0, 1)),
      CHECK(updated_by_user_at IS NOT NULL),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS one_active_ai_permissions
      ON ai_permissions(owner_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS ai_permissions_owner_immutable BEFORE UPDATE ON ai_permissions
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'AI_PERMISSIONS_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS ai_generated_drafts (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      conversation_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.conversationId')) VIRTUAL,
      draft_type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.draftType')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(draft_type IN ('ROUTINE','MEAL','RECIPE','MEAL_PLAN')),
      CHECK(status IN ('PROPOSED','CONFIRMED','DISMISSED')),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS ai_generated_drafts_owner_status
      ON ai_generated_drafts(owner_id, status, updated_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS ai_generated_drafts_owner_immutable BEFORE UPDATE ON ai_generated_drafts
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'AI_DRAFT_OWNER_IMMUTABLE'); END;
    CREATE TRIGGER IF NOT EXISTS ai_generated_drafts_conv_insert BEFORE INSERT ON ai_generated_drafts
    WHEN NEW.conversation_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM ai_conversations c WHERE c.id = NEW.conversation_id AND c.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'AI_DRAFT_CONVERSATION_OWNER_MISMATCH'); END;
    CREATE TRIGGER IF NOT EXISTS ai_generated_drafts_conv_update BEFORE UPDATE OF payload ON ai_generated_drafts
    WHEN NEW.conversation_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM ai_conversations c WHERE c.id = NEW.conversation_id AND c.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'AI_DRAFT_CONVERSATION_OWNER_MISMATCH'); END;

    CREATE TABLE IF NOT EXISTS optional_medication_logs (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      category TEXT GENERATED ALWAYS AS (json_extract(payload, '$.category')) VIRTUAL,
      dose_value REAL GENERATED ALWAYS AS (json_extract(payload, '$.doseValue')) VIRTUAL,
      dose_unit TEXT GENERATED ALWAYS AS (json_extract(payload, '$.doseUnit')) VIRTUAL,
      taken_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.takenAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(category IN ('GLP1','OTHER_OPTIONAL')),
      CHECK(dose_value IS NOT NULL AND dose_value > 0),
      CHECK(dose_unit IN ('mg','mcg','ml','iu','tablet')),
      CHECK(taken_at IS NOT NULL),
      CHECK(json_extract(payload, '$.visibility') = 'PRIVATE'),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS optional_medication_logs_owner_date
      ON optional_medication_logs(owner_id, diary_date) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS optional_medication_logs_owner_immutable BEFORE UPDATE ON optional_medication_logs
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'MEDICATION_LOG_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS optional_side_effect_logs (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      symptom TEXT GENERATED ALWAYS AS (json_extract(payload, '$.symptom')) VIRTUAL,
      severity INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.severity')) VIRTUAL,
      logged_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.loggedAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(symptom IN ('NAUSEA','FATIGUE','HEADACHE','APPETITE_CHANGE','GI_DISCOMFORT','DIZZINESS','OTHER')),
      CHECK(severity IS NOT NULL AND severity >= 1 AND severity <= 5),
      CHECK(logged_at IS NOT NULL),
      CHECK(json_extract(payload, '$.visibility') = 'PRIVATE'),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS optional_side_effect_logs_owner_date
      ON optional_side_effect_logs(owner_id, diary_date) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS optional_side_effect_logs_owner_immutable BEFORE UPDATE ON optional_side_effect_logs
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'SIDE_EFFECT_LOG_OWNER_IMMUTABLE'); END;

    -- Local-only temporary AI image store with TTL expiry (never enqueued in sync_queue, §179)
    CREATE TABLE IF NOT EXISTS temp_ai_images (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      local_uri TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      byte_size INTEGER NOT NULL CHECK(byte_size > 0),
      keep_explicit INTEGER NOT NULL DEFAULT 0 CHECK(keep_explicit IN (0, 1)),
      status TEXT NOT NULL CHECK(status IN ('PENDING', 'PROCESSED', 'DELETED')),
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS temp_ai_images_owner_expiry
      ON temp_ai_images(owner_id, status, expires_at);
  `,
} as const;
