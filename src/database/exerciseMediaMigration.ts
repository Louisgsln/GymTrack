export const exerciseMediaMigration = {
  version: 8,
  sql: `
    CREATE TABLE exercise_media (
      id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0),
      payload TEXT NOT NULL CHECK(json_valid(payload)), updated_at TEXT NOT NULL,
      exercise_id TEXT GENERATED ALWAYS AS (json_extract(payload,'$.exerciseId')) STORED NOT NULL,
      position INTEGER GENERATED ALWAYS AS (json_extract(payload,'$.position')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload,'$.deletedAt')) VIRTUAL,
      FOREIGN KEY(exercise_id,owner_id) REFERENCES exercises(id,owner_id), UNIQUE(id,owner_id)
    );
    CREATE INDEX exercise_media_parent ON exercise_media(owner_id,exercise_id,position) WHERE deleted_at IS NULL;
    -- Local-only journal: staged rows intentionally precede the canonical entity.
    CREATE TABLE exercise_media_files (
      media_id TEXT PRIMARY KEY, owner_id TEXT NOT NULL,
      extension TEXT NOT NULL CHECK(extension IN ('jpg','png','webp','heic','mp4','mov')),
      state TEXT NOT NULL CHECK(state IN ('STAGED','READY','DELETE_PENDING'))
    );
    CREATE INDEX exercise_media_files_owner ON exercise_media_files(owner_id,state);
  `,
} as const;
