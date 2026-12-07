export const nutritionCoreMigration = {
  version: 9,
  sql: `
    CREATE TABLE IF NOT EXISTS user_foods (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      name TEXT GENERATED ALWAYS AS (json_extract(payload, '$.name')) VIRTUAL,
      barcode TEXT GENERATED ALWAYS AS (json_extract(payload, '$.barcode')) VIRTUAL,
      brand TEXT GENERATED ALWAYS AS (json_extract(payload, '$.brand')) VIRTUAL,
      archived INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(payload, '$.archived'), 0)) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS user_foods_owner_name
      ON user_foods(owner_id, name) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS user_foods_owner_barcode
      ON user_foods(owner_id, barcode) WHERE barcode IS NOT NULL AND deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS meal_slots (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      slot_key TEXT GENERATED ALWAYS AS (json_extract(payload, '$.key')) VIRTUAL,
      position INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.position')) VIRTUAL,
      archived INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(payload, '$.archived'), 0)) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS meal_slots_owner_position
      ON meal_slots(owner_id, position) WHERE deleted_at IS NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS meal_slots_owner_key_active
      ON meal_slots(owner_id, slot_key) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS meal_slot_owner_immutable BEFORE UPDATE ON meal_slots
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'MEAL_SLOT_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS food_notes (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      meal_slot_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.mealSlotId')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS food_notes_owner_date
      ON food_notes(owner_id, diary_date, meal_slot_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS food_notes_meal_slot_insert BEFORE INSERT ON food_notes
    WHEN NEW.meal_slot_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM meal_slots m WHERE m.id = NEW.meal_slot_id AND m.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'MEAL_SLOT_OWNER_MISMATCH'); END;
    CREATE TRIGGER IF NOT EXISTS food_notes_meal_slot_update BEFORE UPDATE OF payload ON food_notes
    WHEN NEW.meal_slot_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM meal_slots m WHERE m.id = NEW.meal_slot_id AND m.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'MEAL_SLOT_OWNER_MISMATCH'); END;

    CREATE TABLE IF NOT EXISTS food_reports (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      provider TEXT GENERATED ALWAYS AS (json_extract(payload, '$.provider')) VIRTUAL,
      external_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.externalId')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS food_reports_owner_status
      ON food_reports(owner_id, status);
    CREATE INDEX IF NOT EXISTS food_reports_provider_food
      ON food_reports(provider, external_id);

    -- Local-only non-synced food metadata & nutrient cache.
    CREATE TABLE IF NOT EXISTS food_cache (
      cache_key TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      external_id TEXT NOT NULL,
      barcode TEXT,
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL,
      brand TEXT,
      country TEXT,
      language TEXT,
      quality_score REAL NOT NULL CHECK(quality_score >= 0 AND quality_score <= 100),
      quality_label TEXT NOT NULL CHECK(quality_label IN ('VERIFIED','TRUSTED','COMMUNITY','PERSONAL')),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      last_synced_at TEXT NOT NULL,
      provider_revision TEXT,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS food_cache_barcode
      ON food_cache(barcode) WHERE barcode IS NOT NULL;
    CREATE INDEX IF NOT EXISTS food_cache_normalized_name
      ON food_cache(normalized_name);
    CREATE UNIQUE INDEX IF NOT EXISTS food_cache_provider_external
      ON food_cache(provider, external_id);
    CREATE INDEX IF NOT EXISTS food_cache_expires
      ON food_cache(expires_at);

    -- Non-destructive additive index & optional-field validation triggers on food_diary_entries.
    CREATE INDEX IF NOT EXISTS diary_owner_date_slot
      ON food_diary_entries(owner_id, diary_date, json_extract(payload, '$.mealSlotId'));
    CREATE TRIGGER IF NOT EXISTS diary_optional_fields_insert BEFORE INSERT ON food_diary_entries
    WHEN (
      json_type(NEW.payload, '$.servings') IS NOT NULL
      AND json_type(NEW.payload, '$.servings') != 'null'
      AND (json_type(NEW.payload, '$.servings') NOT IN ('integer', 'real')
        OR json_extract(NEW.payload, '$.servings') <= 0)
    ) OR (
      json_type(NEW.payload, '$.foodQualityLabel') IS NOT NULL
      AND json_type(NEW.payload, '$.foodQualityLabel') != 'null'
      AND json_extract(NEW.payload, '$.foodQualityLabel') NOT IN ('VERIFIED','TRUSTED','COMMUNITY','PERSONAL')
    ) OR (
      json_type(NEW.payload, '$.foodProvider') IS NOT NULL
      AND json_type(NEW.payload, '$.foodProvider') != 'null'
      AND json_extract(NEW.payload, '$.foodProvider') NOT IN ('INTERNAL','CUSTOM','OPEN_FOOD_FACTS','USDA','RESTAURANT')
    )
    BEGIN SELECT RAISE(ABORT, 'INVALID_DIARY_OPTIONAL_FIELD'); END;
    CREATE TRIGGER IF NOT EXISTS diary_optional_fields_update BEFORE UPDATE OF payload ON food_diary_entries
    WHEN (
      json_type(NEW.payload, '$.servings') IS NOT NULL
      AND json_type(NEW.payload, '$.servings') != 'null'
      AND (json_type(NEW.payload, '$.servings') NOT IN ('integer', 'real')
        OR json_extract(NEW.payload, '$.servings') <= 0)
    ) OR (
      json_type(NEW.payload, '$.foodQualityLabel') IS NOT NULL
      AND json_type(NEW.payload, '$.foodQualityLabel') != 'null'
      AND json_extract(NEW.payload, '$.foodQualityLabel') NOT IN ('VERIFIED','TRUSTED','COMMUNITY','PERSONAL')
    ) OR (
      json_type(NEW.payload, '$.foodProvider') IS NOT NULL
      AND json_type(NEW.payload, '$.foodProvider') != 'null'
      AND json_extract(NEW.payload, '$.foodProvider') NOT IN ('INTERNAL','CUSTOM','OPEN_FOOD_FACTS','USDA','RESTAURANT')
    )
    BEGIN SELECT RAISE(ABORT, 'INVALID_DIARY_OPTIONAL_FIELD'); END;
    CREATE TRIGGER IF NOT EXISTS diary_meal_slot_insert BEFORE INSERT ON food_diary_entries
    WHEN json_type(NEW.payload, '$.mealSlotId') = 'text'
      AND NOT EXISTS (
        SELECT 1 FROM meal_slots m
        WHERE m.id = json_extract(NEW.payload, '$.mealSlotId')
          AND m.owner_id = NEW.owner_id
      )
    BEGIN SELECT RAISE(ABORT, 'MEAL_SLOT_OWNER_MISMATCH'); END;
    CREATE TRIGGER IF NOT EXISTS diary_meal_slot_update BEFORE UPDATE OF payload ON food_diary_entries
    WHEN json_type(NEW.payload, '$.mealSlotId') = 'text'
      AND NOT EXISTS (
        SELECT 1 FROM meal_slots m
        WHERE m.id = json_extract(NEW.payload, '$.mealSlotId')
          AND m.owner_id = NEW.owner_id
      )
    BEGIN SELECT RAISE(ABORT, 'MEAL_SLOT_OWNER_MISMATCH'); END;
  `,
} as const;
