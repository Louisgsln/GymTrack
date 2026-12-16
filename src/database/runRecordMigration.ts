// Local GPS traces must be erased even when sync applies a remote edit or
// tombstone directly to activity_entries, bypassing the activity service.
export const runRecordMigration = {
  version: 21,
  sql: `
    CREATE TRIGGER IF NOT EXISTS run_track_after_activity_update
    AFTER UPDATE OF payload, owner_id, id ON activity_entries
    WHEN NEW.deleted_at IS NOT NULL
      OR NEW.owner_id IS NOT OLD.owner_id
      OR NEW.id IS NOT OLD.id
      OR json_extract(NEW.payload, '$.activityType') IS NOT json_extract(OLD.payload, '$.activityType')
      OR json_extract(NEW.payload, '$.distanceMeters') IS NOT json_extract(OLD.payload, '$.distanceMeters')
      OR round(NEW.duration_minutes * 60) IS NOT round(OLD.duration_minutes * 60)
      OR json_extract(NEW.payload, '$.startedAt') IS NOT json_extract(OLD.payload, '$.startedAt')
      OR json_extract(NEW.payload, '$.endedAt') IS NOT json_extract(OLD.payload, '$.endedAt')
    BEGIN
      DELETE FROM local_settings WHERE key = 'run-track:' || OLD.owner_id || ':' || OLD.id;
    END;

    CREATE TRIGGER IF NOT EXISTS run_track_after_activity_delete
    AFTER DELETE ON activity_entries
    BEGIN
      DELETE FROM local_settings WHERE key = 'run-track:' || OLD.owner_id || ':' || OLD.id;
    END;
  `,
} as const;
