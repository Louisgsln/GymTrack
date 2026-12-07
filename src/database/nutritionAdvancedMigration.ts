export const nutritionAdvancedMigration = {
  version: 10,
  sql: `
    CREATE TABLE IF NOT EXISTS saved_meals (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      name TEXT GENERATED ALWAYS AS (json_extract(payload, '$.name')) VIRTUAL,
      default_meal_slot_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.defaultMealSlotId')) VIRTUAL,
      archived INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(payload, '$.archived'), 0)) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS saved_meals_owner_name
      ON saved_meals(owner_id, name) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS saved_meals_owner_immutable BEFORE UPDATE ON saved_meals
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'SAVED_MEAL_OWNER_IMMUTABLE'); END;
    CREATE TRIGGER IF NOT EXISTS saved_meals_slot_insert BEFORE INSERT ON saved_meals
    WHEN NEW.default_meal_slot_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM meal_slots m WHERE m.id = NEW.default_meal_slot_id AND m.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'MEAL_SLOT_OWNER_MISMATCH'); END;
    CREATE TRIGGER IF NOT EXISTS saved_meals_slot_update BEFORE UPDATE OF payload ON saved_meals
    WHEN NEW.default_meal_slot_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM meal_slots m WHERE m.id = NEW.default_meal_slot_id AND m.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'MEAL_SLOT_OWNER_MISMATCH'); END;

    CREATE TABLE IF NOT EXISTS saved_meal_items (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      saved_meal_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.savedMealId')) STORED NOT NULL,
      position INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.position')) VIRTUAL,
      servings REAL GENERATED ALWAYS AS (json_extract(payload, '$.servings')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(servings IS NOT NULL AND servings > 0),
      FOREIGN KEY(saved_meal_id, owner_id) REFERENCES saved_meals(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS saved_meal_items_parent
      ON saved_meal_items(owner_id, saved_meal_id, position) WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS recipes (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      name TEXT GENERATED ALWAYS AS (json_extract(payload, '$.name')) VIRTUAL,
      total_servings REAL GENERATED ALWAYS AS (json_extract(payload, '$.totalServings')) VIRTUAL,
      archived INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(payload, '$.archived'), 0)) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(total_servings IS NOT NULL AND total_servings > 0),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS recipes_owner_name
      ON recipes(owner_id, name) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS recipes_owner_immutable BEFORE UPDATE ON recipes
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'RECIPE_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS recipe_ingredients (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      recipe_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.recipeId')) STORED NOT NULL,
      position INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.position')) VIRTUAL,
      servings REAL GENERATED ALWAYS AS (json_extract(payload, '$.servings')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(servings IS NOT NULL AND servings > 0),
      FOREIGN KEY(recipe_id, owner_id) REFERENCES recipes(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS recipe_ingredients_parent
      ON recipe_ingredients(owner_id, recipe_id, position) WHERE deleted_at IS NULL;

    CREATE TABLE IF NOT EXISTS nutrition_goals (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      mode TEXT GENERATED ALWAYS AS (json_extract(payload, '$.mode')) VIRTUAL,
      target_calories REAL GENERATED ALWAYS AS (json_extract(payload, '$.targetCalories')) VIRTUAL,
      active INTEGER GENERATED ALWAYS AS (COALESCE(json_extract(payload, '$.active'), 0)) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(mode IN ('GRAMS', 'PERCENTAGE')),
      CHECK(target_calories IS NOT NULL AND target_calories > 0),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS nutrition_goals_owner_active
      ON nutrition_goals(owner_id, active) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS nutrition_goals_pct_insert BEFORE INSERT ON nutrition_goals
    WHEN NEW.mode = 'PERCENTAGE' AND (
      json_type(NEW.payload, '$.proteinPct') NOT IN ('integer', 'real')
      OR json_type(NEW.payload, '$.carbsPct') NOT IN ('integer', 'real')
      OR json_type(NEW.payload, '$.fatPct') NOT IN ('integer', 'real')
      OR ABS(
        json_extract(NEW.payload, '$.proteinPct')
        + json_extract(NEW.payload, '$.carbsPct')
        + json_extract(NEW.payload, '$.fatPct')
        - 100
      ) > 0.01
    )
    BEGIN SELECT RAISE(ABORT, 'INVALID_MACRO_PERCENTAGES'); END;
    CREATE TRIGGER IF NOT EXISTS nutrition_goals_pct_update BEFORE UPDATE OF payload ON nutrition_goals
    WHEN NEW.mode = 'PERCENTAGE' AND (
      json_type(NEW.payload, '$.proteinPct') NOT IN ('integer', 'real')
      OR json_type(NEW.payload, '$.carbsPct') NOT IN ('integer', 'real')
      OR json_type(NEW.payload, '$.fatPct') NOT IN ('integer', 'real')
      OR ABS(
        json_extract(NEW.payload, '$.proteinPct')
        + json_extract(NEW.payload, '$.carbsPct')
        + json_extract(NEW.payload, '$.fatPct')
        - 100
      ) > 0.01
    )
    BEGIN SELECT RAISE(ABORT, 'INVALID_MACRO_PERCENTAGES'); END;

    CREATE TABLE IF NOT EXISTS daily_nutrition_overrides (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      diary_date TEXT GENERATED ALWAYS AS (json_extract(payload, '$.diaryDate')) VIRTUAL,
      day_type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.dayType')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(diary_date IS NOT NULL),
      CHECK(day_type IN ('AUTO', 'TRAINING', 'REST', 'CUSTOM')),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS daily_nutrition_overrides_owner_date_active
      ON daily_nutrition_overrides(owner_id, diary_date) WHERE deleted_at IS NULL;
  `,
} as const;
