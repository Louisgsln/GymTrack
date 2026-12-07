export const adminAuditMigration = {
  version: 17,
  sql: `
    -- Local-only / admin tables (§185–§188) — NEVER added to user sync_queue
    CREATE TABLE IF NOT EXISTS admin_roles (
      user_id TEXT PRIMARY KEY,
      role TEXT NOT NULL CHECK(role IN ('SUPPORT','MODERATOR','CONTENT_ADMIN','SUPER_ADMIN')),
      granted_by TEXT,
      granted_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_admin_roles_role_active
      ON admin_roles(role) WHERE revoked_at IS NULL;

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      actor_role TEXT NOT NULL CHECK(actor_role IN ('SUPPORT','MODERATOR','CONTENT_ADMIN','SUPER_ADMIN')),
      action TEXT NOT NULL CHECK(action IN (
        'RESOLVE_FOOD_REPORT','MERGE_DUPLICATE_FOODS','VERIFY_FOOD','DISABLE_FOOD',
        'MANAGE_RESTAURANT_DATASET','MANAGE_PROGRAM_TEMPLATE','MANAGE_RECIPE_LIBRARY',
        'MANAGE_EXERCISE_CATALOG','MODERATE_REPORT','SUSPEND_USER','ASSIGN_ADMIN_ROLE'
      )),
      target_type TEXT NOT NULL CHECK(length(trim(target_type)) >= 1),
      target_id TEXT NOT NULL CHECK(length(trim(target_id)) >= 1),
      reason TEXT NOT NULL CHECK(length(trim(reason)) >= 1),
      details TEXT NOT NULL CHECK(json_valid(details)),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_created
      ON admin_audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_actor_action
      ON admin_audit_logs(actor_id, action, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_admin_audit_logs_target
      ON admin_audit_logs(target_type, target_id);

    -- Strict append-only immutability triggers on admin_audit_logs (§188)
    CREATE TRIGGER IF NOT EXISTS admin_audit_logs_no_update BEFORE UPDATE ON admin_audit_logs
    BEGIN SELECT RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE'); END;

    CREATE TRIGGER IF NOT EXISTS admin_audit_logs_no_delete BEFORE DELETE ON admin_audit_logs
    BEGIN SELECT RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS admin_food_overrides (
      food_key TEXT PRIMARY KEY,
      food_id TEXT NOT NULL CHECK(length(trim(food_id)) >= 1),
      provider TEXT NOT NULL CHECK(length(trim(provider)) >= 1),
      status TEXT NOT NULL CHECK(status IN ('ACTIVE','VERIFIED','DISABLED','MERGED')),
      merged_into_food_id TEXT,
      updated_by TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_admin_food_overrides_status
      ON admin_food_overrides(status, provider);

    -- Final §175 composite performance indexes
    CREATE INDEX IF NOT EXISTS idx_food_diary_entries_owner_updated
      ON food_diary_entries(owner_id, updated_at, id);
    CREATE INDEX IF NOT EXISTS idx_workouts_owner_updated
      ON workouts(owner_id, updated_at, id);
    CREATE INDEX IF NOT EXISTS idx_activity_entries_owner_date_source
      ON activity_entries(owner_id, diary_date, source);
  `,
} as const;
