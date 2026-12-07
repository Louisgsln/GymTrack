export const summaryMigration = {
  version: 7,
  sql: `
    -- Missing calories remain unknown in legacy entities and queued payloads.
    CREATE TRIGGER workout_calories_insert BEFORE INSERT ON workouts
    WHEN json_type(NEW.payload,'$.caloriesKcal') IS NOT NULL
      AND json_type(NEW.payload,'$.caloriesKcal') != 'null'
      AND (json_type(NEW.payload,'$.caloriesKcal') NOT IN ('integer','real')
        OR json_extract(NEW.payload,'$.caloriesKcal') NOT BETWEEN 0 AND 100000)
    BEGIN SELECT RAISE(ABORT,'INVALID_CALORIES'); END;
    CREATE TRIGGER workout_calories_update BEFORE UPDATE OF payload ON workouts
    WHEN json_type(NEW.payload,'$.caloriesKcal') IS NOT NULL
      AND json_type(NEW.payload,'$.caloriesKcal') != 'null'
      AND (json_type(NEW.payload,'$.caloriesKcal') NOT IN ('integer','real')
        OR json_extract(NEW.payload,'$.caloriesKcal') NOT BETWEEN 0 AND 100000)
    BEGIN SELECT RAISE(ABORT,'INVALID_CALORIES'); END;
  `,
} as const;
