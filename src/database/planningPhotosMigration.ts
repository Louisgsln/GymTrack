export const planningPhotosMigration = {
  version: 13,
  sql: `
    -- 7 syncable Wave 5 tables: Progress Photos (§105–§106), Meal Planner (§113–§118), Grocery & Pantry (§119–§123)
    CREATE TABLE IF NOT EXISTS progress_photos (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      pose TEXT GENERATED ALWAYS AS (json_extract(payload, '$.pose')) VIRTUAL,
      visibility TEXT GENERATED ALWAYS AS (json_extract(payload, '$.visibility')) VIRTUAL,
      mime_type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.mimeType')) VIRTUAL,
      byte_size INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.byteSize')) VIRTUAL,
      captured_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.capturedAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(pose IN ('FRONT','SIDE','BACK','CUSTOM')),
      CHECK(json_extract(payload, '$.visibility') = 'PRIVATE'),
      CHECK(mime_type IN ('image/jpeg','image/png','image/webp')),
      CHECK(byte_size IS NOT NULL AND byte_size > 0),
      CHECK(captured_at IS NOT NULL),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS progress_photos_owner_date
      ON progress_photos(owner_id, diary_date) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS progress_photos_owner_immutable BEFORE UPDATE ON progress_photos
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'PROGRESS_PHOTO_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS meal_plans (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      start_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.startDate')) VIRTUAL,
      days_count INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.daysCount')) VIRTUAL,
      meals_per_day INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.mealsPerDay')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(start_date IS NOT NULL),
      CHECK(days_count IS NOT NULL AND days_count >= 1 AND days_count <= 14),
      CHECK(meals_per_day IS NOT NULL AND meals_per_day >= 1 AND meals_per_day <= 6),
      CHECK(status IN ('DRAFT','ACTIVE','ARCHIVED')),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS meal_plans_owner_status_start
      ON meal_plans(owner_id, status, start_date) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS meal_plans_owner_immutable BEFORE UPDATE ON meal_plans
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'MEAL_PLAN_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS meal_plan_days (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      meal_plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.mealPlanId')) STORED NOT NULL,
      day_index INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.dayIndex')) VIRTUAL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(day_index IS NOT NULL AND day_index >= 0 AND day_index <= 13),
      CHECK(diary_date IS NOT NULL),
      FOREIGN KEY(meal_plan_id, owner_id) REFERENCES meal_plans(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS meal_plan_days_plan_day
      ON meal_plan_days(meal_plan_id, day_index) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS meal_plan_days_owner_immutable BEFORE UPDATE ON meal_plan_days
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'MEAL_PLAN_DAY_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS meal_plan_meals (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      meal_plan_day_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.mealPlanDayId')) STORED NOT NULL,
      meal_plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.mealPlanId')) STORED NOT NULL,
      position INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.position')) VIRTUAL,
      source_type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.sourceType')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(position IS NOT NULL AND position >= 0),
      CHECK(source_type IN ('RECIPE_LIBRARY','USER_RECIPE','SAVED_MEAL','FOOD')),
      FOREIGN KEY(meal_plan_day_id, owner_id) REFERENCES meal_plan_days(id, owner_id),
      FOREIGN KEY(meal_plan_id, owner_id) REFERENCES meal_plans(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS meal_plan_meals_day_position
      ON meal_plan_meals(meal_plan_day_id, position) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS meal_plan_meals_plan
      ON meal_plan_meals(owner_id, meal_plan_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS meal_plan_meals_owner_immutable BEFORE UPDATE ON meal_plan_meals
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'MEAL_PLAN_MEAL_OWNER_IMMUTABLE'); END;
    CREATE TRIGGER IF NOT EXISTS meal_plan_meals_day_plan_insert BEFORE INSERT ON meal_plan_meals
    WHEN NOT EXISTS (
      SELECT 1 FROM meal_plan_days d
      WHERE d.id = NEW.meal_plan_day_id
        AND d.meal_plan_id = NEW.meal_plan_id
        AND d.owner_id = NEW.owner_id
    )
    BEGIN SELECT RAISE(ABORT, 'MEAL_PLAN_MEAL_PARENT_MISMATCH'); END;
    CREATE TRIGGER IF NOT EXISTS meal_plan_meals_day_plan_update BEFORE UPDATE OF payload ON meal_plan_meals
    WHEN NOT EXISTS (
      SELECT 1 FROM meal_plan_days d
      WHERE d.id = NEW.meal_plan_day_id
        AND d.meal_plan_id = NEW.meal_plan_id
        AND d.owner_id = NEW.owner_id
    )
    BEGIN SELECT RAISE(ABORT, 'MEAL_PLAN_MEAL_PARENT_MISMATCH'); END;

    CREATE TABLE IF NOT EXISTS grocery_lists (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      meal_plan_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.mealPlanId')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(status IN ('ACTIVE','COMPLETED','ARCHIVED')),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS grocery_lists_owner_status
      ON grocery_lists(owner_id, status) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS grocery_lists_owner_immutable BEFORE UPDATE ON grocery_lists
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'GROCERY_LIST_OWNER_IMMUTABLE'); END;
    CREATE TRIGGER IF NOT EXISTS grocery_lists_plan_insert BEFORE INSERT ON grocery_lists
    WHEN NEW.meal_plan_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM meal_plans p WHERE p.id = NEW.meal_plan_id AND p.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'GROCERY_LIST_PLAN_OWNER_MISMATCH'); END;
    CREATE TRIGGER IF NOT EXISTS grocery_lists_plan_update BEFORE UPDATE OF payload ON grocery_lists
    WHEN NEW.meal_plan_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM meal_plans p WHERE p.id = NEW.meal_plan_id AND p.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'GROCERY_LIST_PLAN_OWNER_MISMATCH'); END;

    CREATE TABLE IF NOT EXISTS grocery_items (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      grocery_list_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.groceryListId')) STORED NOT NULL,
      category TEXT GENERATED ALWAYS AS (json_extract(payload, '$.category')) VIRTUAL,
      normalized_name TEXT GENERATED ALWAYS AS (json_extract(payload, '$.normalizedName')) VIRTUAL,
      quantity REAL GENERATED ALWAYS AS (json_extract(payload, '$.quantity')) VIRTUAL,
      unit TEXT GENERATED ALWAYS AS (json_extract(payload, '$.unit')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(category IN ('PRODUCE','PROTEIN','DAIRY','GRAINS','PANTRY_STAPLES','FROZEN','BEVERAGES','SPICES_CONDIMENTS','OTHER')),
      CHECK(normalized_name IS NOT NULL),
      CHECK(quantity IS NOT NULL AND quantity > 0),
      CHECK(unit IN ('g','kg','ml','l','piece','tbsp','tsp','cup','oz','serving')),
      FOREIGN KEY(grocery_list_id, owner_id) REFERENCES grocery_lists(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS grocery_items_list_category
      ON grocery_items(grocery_list_id, category) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS grocery_items_owner_immutable BEFORE UPDATE ON grocery_items
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'GROCERY_ITEM_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS pantry_items (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      normalized_name TEXT GENERATED ALWAYS AS (json_extract(payload, '$.normalizedName')) VIRTUAL,
      category TEXT GENERATED ALWAYS AS (json_extract(payload, '$.category')) VIRTUAL,
      quantity REAL GENERATED ALWAYS AS (json_extract(payload, '$.quantity')) VIRTUAL,
      unit TEXT GENERATED ALWAYS AS (json_extract(payload, '$.unit')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(normalized_name IS NOT NULL),
      CHECK(category IN ('PRODUCE','PROTEIN','DAIRY','GRAINS','PANTRY_STAPLES','FROZEN','BEVERAGES','SPICES_CONDIMENTS','OTHER')),
      CHECK(quantity IS NOT NULL AND quantity >= 0),
      CHECK(unit IN ('g','kg','ml','l','piece','tbsp','tsp','cup','oz','serving')),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS pantry_items_owner_name
      ON pantry_items(owner_id, normalized_name) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS pantry_items_owner_immutable BEFORE UPDATE ON pantry_items
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'PANTRY_ITEM_OWNER_IMMUTABLE'); END;

    -- Local-only progress photo file tracking journal (never enqueued in sync_queue)
    CREATE TABLE IF NOT EXISTS progress_photo_files (
      photo_id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      local_uri TEXT NOT NULL,
      sha256 TEXT,
      byte_size INTEGER NOT NULL CHECK(byte_size > 0),
      mime_type TEXT NOT NULL CHECK(mime_type IN ('image/jpeg','image/png','image/webp')),
      status TEXT NOT NULL CHECK(status IN ('PENDING','COMMITTED','CLEANUP_PENDING')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS progress_photo_files_owner_status
      ON progress_photo_files(owner_id, status);
  `,
} as const;
