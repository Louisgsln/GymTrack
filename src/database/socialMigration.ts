export const socialMigration = {
  version: 15,
  sql: `
    -- 15 syncable Wave 7 social tables (§137–§150, §172)
    CREATE TABLE IF NOT EXISTS follows (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      follower_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.followerId')) VIRTUAL,
      followee_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.followeeId')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(follower_id IS NOT NULL AND followee_id IS NOT NULL AND follower_id != followee_id),
      CHECK(status IN ('ACTIVE','REMOVED')),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS follows_owner_pair_active
      ON follows(owner_id, follower_id, followee_id) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS follows_owner_status
      ON follows(owner_id, status) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS follows_owner_immutable BEFORE UPDATE ON follows
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'FOLLOW_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS follow_requests (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      requester_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.requesterId')) VIRTUAL,
      target_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.targetId')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(requester_id IS NOT NULL AND target_id IS NOT NULL AND requester_id != target_id),
      CHECK(status IN ('PENDING','ACCEPTED','DECLINED','CANCELLED')),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS follow_requests_owner_target_status
      ON follow_requests(owner_id, target_id, status) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS follow_requests_owner_immutable BEFORE UPDATE ON follow_requests
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'FOLLOW_REQUEST_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS blocks (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      blocker_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.blockerId')) VIRTUAL,
      blocked_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.blockedId')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(blocker_id IS NOT NULL AND blocked_id IS NOT NULL AND blocker_id != blocked_id),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS blocks_owner_pair_active
      ON blocks(owner_id, blocker_id, blocked_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS blocks_owner_immutable BEFORE UPDATE ON blocks
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'BLOCK_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      author_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.authorId')) VIRTUAL,
      visibility TEXT GENERATED ALWAYS AS (json_extract(payload, '$.visibility')) VIRTUAL,
      body TEXT GENERATED ALWAYS AS (json_extract(payload, '$.body')) VIRTUAL,
      created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(author_id IS NOT NULL),
      CHECK(visibility IN ('PRIVATE','FRIENDS','PUBLIC')),
      CHECK(body IS NOT NULL AND length(trim(body)) >= 1 AND length(body) <= 4000),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS posts_owner_created
      ON posts(owner_id, created_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS posts_owner_immutable BEFORE UPDATE ON posts
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'POST_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS workout_posts (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      post_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.postId')) VIRTUAL,
      workout_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.workoutId')) VIRTUAL,
      author_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.authorId')) VIRTUAL,
      visibility TEXT GENERATED ALWAYS AS (json_extract(payload, '$.visibility')) VIRTUAL,
      created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(workout_id IS NOT NULL AND author_id IS NOT NULL),
      CHECK(visibility IN ('PRIVATE','FRIENDS','PUBLIC')),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS workout_posts_owner_workout
      ON workout_posts(owner_id, workout_id) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS workout_posts_owner_created
      ON workout_posts(owner_id, created_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS workout_posts_owner_immutable BEFORE UPDATE ON workout_posts
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'WORKOUT_POST_OWNER_IMMUTABLE'); END;
    CREATE TRIGGER IF NOT EXISTS workout_posts_post_insert BEFORE INSERT ON workout_posts
    WHEN NEW.post_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.id = NEW.post_id AND p.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'WORKOUT_POST_PARENT_OWNER_MISMATCH'); END;
    CREATE TRIGGER IF NOT EXISTS workout_posts_post_update BEFORE UPDATE OF payload ON workout_posts
    WHEN NEW.post_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.id = NEW.post_id AND p.owner_id = NEW.owner_id)
    BEGIN SELECT RAISE(ABORT, 'WORKOUT_POST_PARENT_OWNER_MISMATCH'); END;

    CREATE TABLE IF NOT EXISTS community_groups (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      slug TEXT GENERATED ALWAYS AS (json_extract(payload, '$.slug')) VIRTUAL,
      visibility TEXT GENERATED ALWAYS AS (json_extract(payload, '$.visibility')) VIRTUAL,
      requires_post_moderation INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.requiresPostModeration')) VIRTUAL,
      created_by TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdBy')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(slug IS NOT NULL AND length(trim(slug)) >= 2),
      CHECK(visibility IN ('PUBLIC','PRIVATE')),
      CHECK(requires_post_moderation IN (0, 1)),
      CHECK(created_by IS NOT NULL),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS community_groups_owner_slug_active
      ON community_groups(owner_id, slug) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS community_groups_owner_immutable BEFORE UPDATE ON community_groups
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'COMMUNITY_GROUP_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS group_members (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      group_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.groupId')) STORED NOT NULL,
      user_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.userId')) VIRTUAL,
      role TEXT GENERATED ALWAYS AS (json_extract(payload, '$.role')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(user_id IS NOT NULL),
      CHECK(role IN ('OWNER','MODERATOR','MEMBER')),
      CHECK(status IN ('ACTIVE','PENDING','BANNED','LEFT')),
      FOREIGN KEY(group_id, owner_id) REFERENCES community_groups(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS group_members_group_user_active
      ON group_members(group_id, user_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS group_members_owner_immutable BEFORE UPDATE ON group_members
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'GROUP_MEMBER_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS group_posts (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      group_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.groupId')) STORED NOT NULL,
      author_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.authorId')) VIRTUAL,
      body TEXT GENERATED ALWAYS AS (json_extract(payload, '$.body')) VIRTUAL,
      moderation_status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.moderationStatus')) VIRTUAL,
      created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(author_id IS NOT NULL),
      CHECK(body IS NOT NULL AND length(trim(body)) >= 1 AND length(body) <= 4000),
      CHECK(moderation_status IN ('APPROVED','PENDING_REVIEW','REJECTED','REMOVED')),
      FOREIGN KEY(group_id, owner_id) REFERENCES community_groups(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS group_posts_group_status_created
      ON group_posts(group_id, moderation_status, created_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS group_posts_owner_immutable BEFORE UPDATE ON group_posts
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'GROUP_POST_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS group_comments (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      group_post_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.groupPostId')) STORED NOT NULL,
      group_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.groupId')) STORED NOT NULL,
      author_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.authorId')) VIRTUAL,
      body TEXT GENERATED ALWAYS AS (json_extract(payload, '$.body')) VIRTUAL,
      created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(author_id IS NOT NULL),
      CHECK(body IS NOT NULL AND length(trim(body)) >= 1 AND length(body) <= 2000),
      FOREIGN KEY(group_post_id, owner_id) REFERENCES group_posts(id, owner_id),
      FOREIGN KEY(group_id, owner_id) REFERENCES community_groups(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS group_comments_post_created
      ON group_comments(group_post_id, created_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS group_comments_owner_immutable BEFORE UPDATE ON group_comments
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'GROUP_COMMENT_OWNER_IMMUTABLE'); END;
    CREATE TRIGGER IF NOT EXISTS group_comments_post_group_insert BEFORE INSERT ON group_comments
    WHEN NOT EXISTS (
      SELECT 1 FROM group_posts gp
      WHERE gp.id = NEW.group_post_id
        AND gp.group_id = NEW.group_id
        AND gp.owner_id = NEW.owner_id
    )
    BEGIN SELECT RAISE(ABORT, 'GROUP_COMMENT_PARENT_MISMATCH'); END;
    CREATE TRIGGER IF NOT EXISTS group_comments_post_group_update BEFORE UPDATE OF payload ON group_comments
    WHEN NOT EXISTS (
      SELECT 1 FROM group_posts gp
      WHERE gp.id = NEW.group_post_id
        AND gp.group_id = NEW.group_id
        AND gp.owner_id = NEW.owner_id
    )
    BEGIN SELECT RAISE(ABORT, 'GROUP_COMMENT_PARENT_MISMATCH'); END;

    CREATE TABLE IF NOT EXISTS likes (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      target_type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.targetType')) VIRTUAL,
      target_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.targetId')) VIRTUAL,
      user_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.userId')) VIRTUAL,
      reaction TEXT GENERATED ALWAYS AS (json_extract(payload, '$.reaction')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(target_type IN ('POST','WORKOUT_POST','GROUP_POST')),
      CHECK(target_id IS NOT NULL AND user_id IS NOT NULL),
      CHECK(reaction IN ('LIKE','FIRE','CLAP','STRONG')),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS likes_owner_target_user_active
      ON likes(owner_id, target_type, target_id, user_id) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS likes_target
      ON likes(target_type, target_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS likes_owner_immutable BEFORE UPDATE ON likes
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'LIKE_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      target_type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.targetType')) VIRTUAL,
      target_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.targetId')) VIRTUAL,
      author_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.authorId')) VIRTUAL,
      body TEXT GENERATED ALWAYS AS (json_extract(payload, '$.body')) VIRTUAL,
      created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(target_type IN ('POST','WORKOUT_POST')),
      CHECK(target_id IS NOT NULL AND author_id IS NOT NULL),
      CHECK(body IS NOT NULL AND length(trim(body)) >= 1 AND length(body) <= 2000),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS comments_target_created
      ON comments(target_type, target_id, created_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS comments_owner_immutable BEFORE UPDATE ON comments
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'COMMENT_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      reporter_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.reporterId')) VIRTUAL,
      target_type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.targetType')) VIRTUAL,
      target_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.targetId')) VIRTUAL,
      reason TEXT GENERATED ALWAYS AS (json_extract(payload, '$.reason')) VIRTUAL,
      status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) VIRTUAL,
      created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(reporter_id IS NOT NULL AND target_id IS NOT NULL),
      CHECK(target_type IN ('USER','POST','WORKOUT_POST','COMMENT','GROUP_POST','GROUP_COMMENT')),
      CHECK(reason IN ('SPAM','HARASSMENT','HATE','MISINFORMATION','SELF_HARM','INAPPROPRIATE','OTHER')),
      CHECK(status IN ('OPEN','REVIEWED','ACTIONED','DISMISSED')),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS reports_owner_status_created
      ON reports(owner_id, status, created_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS reports_owner_immutable BEFORE UPDATE ON reports
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'REPORT_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      recipient_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.recipientId')) VIRTUAL,
      type TEXT GENERATED ALWAYS AS (json_extract(payload, '$.type')) VIRTUAL,
      read_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.readAt')) VIRTUAL,
      created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(recipient_id IS NOT NULL),
      CHECK(type IN (
        'FOLLOW_NEW','FOLLOW_REQUEST','FOLLOW_ACCEPTED','POST_LIKE','POST_COMMENT',
        'WORKOUT_PR_CHEER','GROUP_INVITE','GROUP_POST_APPROVED','GROUP_POST_COMMENT',
        'DIARY_SHARED','LEADERBOARD_RANK','STREAK_MILESTONE','MODERATION_UPDATE',
        'SYSTEM_ANNOUNCEMENT'
      )),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS notifications_owner_recipient_read
      ON notifications(owner_id, recipient_id, read_at, created_at) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS notifications_owner_immutable BEFORE UPDATE ON notifications
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'NOTIFICATION_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS diary_share_permissions (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      scope TEXT GENERATED ALWAYS AS (json_extract(payload, '$.scope')) VIRTUAL,
      share_calories INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.shareCalories')) VIRTUAL,
      share_macros INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.shareMacros')) VIRTUAL,
      share_foods INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.shareFoods')) VIRTUAL,
      share_water INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.shareWater')) VIRTUAL,
      share_notes INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.shareNotes')) VIRTUAL,
      share_medication INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.shareMedication')) VIRTUAL,
      revoked_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.revokedAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(scope IN ('PRIVATE','FRIENDS','PUBLIC','ACCESS_LINK')),
      CHECK(share_calories IN (0, 1)),
      CHECK(share_macros IN (0, 1)),
      CHECK(share_foods IN (0, 1)),
      CHECK(share_water IN (0, 1)),
      CHECK(share_notes = 0),
      CHECK(share_medication = 0),
      UNIQUE(id, owner_id)
    );
    CREATE INDEX IF NOT EXISTS diary_share_permissions_owner_scope
      ON diary_share_permissions(owner_id, scope) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS diary_share_permissions_owner_immutable BEFORE UPDATE ON diary_share_permissions
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'DIARY_SHARE_PERMISSION_OWNER_IMMUTABLE'); END;

    CREATE TABLE IF NOT EXISTS share_links (
      id TEXT PRIMARY KEY,
      owner_id TEXT NOT NULL,
      revision INTEGER NOT NULL CHECK(revision > 0),
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL,
      permission_id TEXT GENERATED ALWAYS AS (json_extract(payload, '$.permissionId')) STORED NOT NULL,
      token_hash TEXT GENERATED ALWAYS AS (json_extract(payload, '$.tokenHash')) VIRTUAL,
      access_count INTEGER GENERATED ALWAYS AS (json_extract(payload, '$.accessCount')) VIRTUAL,
      revoked_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.revokedAt')) VIRTUAL,
      deleted_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.deletedAt')) VIRTUAL,
      CHECK(token_hash IS NOT NULL AND length(token_hash) >= 16 AND length(token_hash) <= 128),
      CHECK(access_count IS NOT NULL AND access_count >= 0),
      FOREIGN KEY(permission_id, owner_id) REFERENCES diary_share_permissions(id, owner_id),
      UNIQUE(id, owner_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS share_links_owner_token_active
      ON share_links(owner_id, token_hash) WHERE deleted_at IS NULL;
    CREATE INDEX IF NOT EXISTS share_links_permission
      ON share_links(permission_id) WHERE deleted_at IS NULL;
    CREATE TRIGGER IF NOT EXISTS share_links_owner_immutable BEFORE UPDATE ON share_links
    WHEN NEW.owner_id != OLD.owner_id
    BEGIN SELECT RAISE(ABORT, 'SHARE_LINK_OWNER_IMMUTABLE'); END;

    -- 2 local-only non-synced tables (never enqueued in sync_queue)
    CREATE TABLE IF NOT EXISTS notification_preferences (
      owner_id TEXT PRIMARY KEY,
      payload TEXT NOT NULL CHECK(json_valid(payload)),
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_limit_buckets (
      owner_id TEXT NOT NULL,
      action_key TEXT NOT NULL,
      window_start TEXT NOT NULL,
      count INTEGER NOT NULL CHECK(count >= 0),
      updated_at TEXT NOT NULL,
      PRIMARY KEY(owner_id, action_key, window_start)
    );
    CREATE INDEX IF NOT EXISTS rate_limit_buckets_owner_action
      ON rate_limit_buckets(owner_id, action_key, window_start);
  `,
} as const;
