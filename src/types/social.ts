import { z } from 'zod';
import { accountVisibilitySchema } from './authSync';
import { hhmmTimeSchema } from './healthProgress';

const socialBase = {
  id: z.uuid(),
  ownerId: z.uuid(),
  revision: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

// ---------------------------------------------------------------------------
// Supporting Enums & Shared Contracts (Wave 7: §137–§150, §172, §225)
// ---------------------------------------------------------------------------

export const socialVisibilities = ['PRIVATE', 'FRIENDS', 'PUBLIC'] as const;
export const socialVisibilitySchema = z.enum(socialVisibilities);
export type SocialVisibility = (typeof socialVisibilities)[number];

export const diaryShareScopes = [
  'PRIVATE',
  'FRIENDS',
  'PUBLIC',
  'ACCESS_LINK',
] as const;
export const diaryShareScopeSchema = z.enum(diaryShareScopes);
export type DiaryShareScope = (typeof diaryShareScopes)[number];

export const followStatuses = ['ACTIVE', 'REMOVED'] as const;
export const followStatusSchema = z.enum(followStatuses);
export type FollowStatus = (typeof followStatuses)[number];

export const followRequestStatuses = [
  'PENDING',
  'ACCEPTED',
  'DECLINED',
  'CANCELLED',
] as const;
export const followRequestStatusSchema = z.enum(followRequestStatuses);
export type FollowRequestStatus = (typeof followRequestStatuses)[number];

export const likeTargetTypes = ['POST', 'WORKOUT_POST', 'GROUP_POST'] as const;
export const likeTargetTypeSchema = z.enum(likeTargetTypes);
export type LikeTargetType = (typeof likeTargetTypes)[number];

export const likeReactions = ['LIKE', 'FIRE', 'CLAP', 'STRONG'] as const;
export const likeReactionSchema = z.enum(likeReactions);
export type LikeReaction = (typeof likeReactions)[number];

export const commentTargetTypes = ['POST', 'WORKOUT_POST'] as const;
export const commentTargetTypeSchema = z.enum(commentTargetTypes);
export type CommentTargetType = (typeof commentTargetTypes)[number];

export const groupVisibilities = ['PUBLIC', 'PRIVATE'] as const;
export const groupVisibilitySchema = z.enum(groupVisibilities);
export type GroupVisibility = (typeof groupVisibilities)[number];

export const groupMemberRoles = ['OWNER', 'MODERATOR', 'MEMBER'] as const;
export const groupMemberRoleSchema = z.enum(groupMemberRoles);
export type GroupMemberRole = (typeof groupMemberRoles)[number];

export const groupMemberStatuses = [
  'ACTIVE',
  'PENDING',
  'BANNED',
  'LEFT',
] as const;
export const groupMemberStatusSchema = z.enum(groupMemberStatuses);
export type GroupMemberStatus = (typeof groupMemberStatuses)[number];

export const groupPostModerationStatuses = [
  'APPROVED',
  'PENDING_REVIEW',
  'REJECTED',
  'REMOVED',
] as const;
export const groupPostModerationStatusSchema = z.enum(
  groupPostModerationStatuses,
);
export type GroupPostModerationStatus =
  (typeof groupPostModerationStatuses)[number];

export const reportTargetTypes = [
  'USER',
  'POST',
  'WORKOUT_POST',
  'COMMENT',
  'GROUP_POST',
  'GROUP_COMMENT',
] as const;
export const reportTargetTypeSchema = z.enum(reportTargetTypes);
export type ReportTargetType = (typeof reportTargetTypes)[number];

export const reportReasons = [
  'SPAM',
  'HARASSMENT',
  'HATE',
  'MISINFORMATION',
  'SELF_HARM',
  'INAPPROPRIATE',
  'OTHER',
] as const;
export const reportReasonSchema = z.enum(reportReasons);
export type ReportReason = (typeof reportReasons)[number];

export const reportStatuses = [
  'OPEN',
  'REVIEWED',
  'ACTIONED',
  'DISMISSED',
] as const;
export const reportStatusSchema = z.enum(reportStatuses);
export type ReportStatus = (typeof reportStatuses)[number];

export const SOCIAL_NOTIFICATION_TYPES = [
  'FOLLOW_NEW',
  'FOLLOW_REQUEST',
  'FOLLOW_ACCEPTED',
  'POST_LIKE',
  'POST_COMMENT',
  'WORKOUT_PR_CHEER',
  'GROUP_INVITE',
  'GROUP_POST_APPROVED',
  'GROUP_POST_COMMENT',
  'DIARY_SHARED',
  'LEADERBOARD_RANK',
  'STREAK_MILESTONE',
  'MODERATION_UPDATE',
  'SYSTEM_ANNOUNCEMENT',
] as const;
export const socialNotificationTypeSchema = z.enum(SOCIAL_NOTIFICATION_TYPES);
export type SocialNotificationType = (typeof SOCIAL_NOTIFICATION_TYPES)[number];

export const workoutPostSummarySchema = z.object({
  durationMinutes: z.number().finite().nonnegative().max(1440).optional(),
  totalVolumeKg: z.number().finite().nonnegative().max(10_000_000).optional(),
  totalSets: z.number().int().nonnegative().max(10_000).optional(),
  exerciseCount: z.number().int().nonnegative().max(500).optional(),
  prCount: z.number().int().nonnegative().max(500).optional(),
});
export type WorkoutPostSummary = z.infer<typeof workoutPostSummarySchema>;

// ---------------------------------------------------------------------------
// 15 Syncable Wave 7 Social Entity Schemas (SQLite v15, §137–§150, §172)
// ---------------------------------------------------------------------------

/** 1. Syncable follow relationship (table `follows`, §138). */
export const followSchema = z
  .object({
    ...socialBase,
    followerId: z.uuid(),
    followeeId: z.uuid(),
    status: followStatusSchema,
    deletedAt: z.iso.datetime().nullable().optional(),
  })
  .refine((v) => v.followerId !== v.followeeId, 'SELF_ACTION_NOT_ALLOWED');
export type Follow = z.infer<typeof followSchema>;

/** 2. Syncable follow request for private accounts (table `follow_requests`, §138). */
export const followRequestSchema = z
  .object({
    ...socialBase,
    requesterId: z.uuid(),
    targetId: z.uuid(),
    status: followRequestStatusSchema,
    respondedAt: z.iso.datetime().nullable().optional(),
    deletedAt: z.iso.datetime().nullable().optional(),
  })
  .refine((v) => v.requesterId !== v.targetId, 'SELF_ACTION_NOT_ALLOWED');
export type FollowRequest = z.infer<typeof followRequestSchema>;

/** 3. Syncable user block record (table `blocks`, §146). */
export const blockSchema = z
  .object({
    ...socialBase,
    blockerId: z.uuid(),
    blockedId: z.uuid(),
    reason: z.string().max(1000).optional(),
    deletedAt: z.iso.datetime().nullable().optional(),
  })
  .refine((v) => v.blockerId !== v.blockedId, 'SELF_ACTION_NOT_ALLOWED');
export type Block = z.infer<typeof blockSchema>;

/** 4. Syncable community post (table `posts`, §143). */
export const postSchema = z.object({
  ...socialBase,
  authorId: z.uuid(),
  visibility: socialVisibilitySchema,
  body: z.string().trim().min(1).max(4000),
  mediaRefs: z.array(z.string().trim().min(1).max(500)).max(10).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type Post = z.infer<typeof postSchema>;

/** 5. Syncable workout feed post with summary & optional weight hiding (table `workout_posts`, §139). */
export const workoutPostSchema = z.object({
  ...socialBase,
  postId: z.uuid().nullable().optional(),
  workoutId: z.uuid(),
  authorId: z.uuid(),
  visibility: socialVisibilitySchema,
  title: z.string().trim().min(1).max(200),
  summary: workoutPostSummarySchema,
  caption: z.string().max(2000).optional(),
  hideWeights: z.boolean().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type WorkoutPost = z.infer<typeof workoutPostSchema>;

/** 6. Syncable reaction/like on a post, workout post, or group post (table `likes`, §139, §143). */
export const likeSchema = z.object({
  ...socialBase,
  targetType: likeTargetTypeSchema,
  targetId: z.uuid(),
  userId: z.uuid(),
  reaction: likeReactionSchema,
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type Like = z.infer<typeof likeSchema>;

/** 7. Syncable comment on a post or workout post (table `comments`, §139, §143). */
export const commentSchema = z.object({
  ...socialBase,
  targetType: commentTargetTypeSchema,
  targetId: z.uuid(),
  authorId: z.uuid(),
  body: z.string().trim().min(1).max(2000),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type Comment = z.infer<typeof commentSchema>;

/** 8. Syncable community group (table `community_groups`, §144). */
export const communityGroupSchema = z.object({
  ...socialBase,
  name: z.string().trim().min(1).max(160),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[a-z0-9-]+$/),
  description: z.string().max(2000).optional(),
  visibility: groupVisibilitySchema,
  requiresPostModeration: z.boolean(),
  createdBy: z.uuid(),
  archived: z.boolean().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type CommunityGroup = z.infer<typeof communityGroupSchema>;

/** 9. Syncable group membership (table `group_members`, §144). */
export const groupMemberSchema = z.object({
  ...socialBase,
  groupId: z.uuid(),
  userId: z.uuid(),
  role: groupMemberRoleSchema,
  status: groupMemberStatusSchema,
  joinedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type GroupMember = z.infer<typeof groupMemberSchema>;

/** 10. Syncable moderated group post (table `group_posts`, §145). */
export const groupPostSchema = z.object({
  ...socialBase,
  groupId: z.uuid(),
  authorId: z.uuid(),
  title: z.string().trim().min(1).max(200).optional(),
  body: z.string().trim().min(1).max(4000),
  moderationStatus: groupPostModerationStatusSchema,
  moderatedBy: z.uuid().nullable().optional(),
  moderatedAt: z.iso.datetime().nullable().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type GroupPost = z.infer<typeof groupPostSchema>;

/** 11. Syncable comment inside a group post (table `group_comments`, §145). */
export const groupCommentSchema = z.object({
  ...socialBase,
  groupPostId: z.uuid(),
  groupId: z.uuid(),
  authorId: z.uuid(),
  body: z.string().trim().min(1).max(2000),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type GroupComment = z.infer<typeof groupCommentSchema>;

/** 12. Syncable abuse/content report (table `reports`, §147). */
export const reportSchema = z.object({
  ...socialBase,
  reporterId: z.uuid(),
  targetType: reportTargetTypeSchema,
  targetId: z.uuid(),
  targetOwnerId: z.uuid().nullable().optional(),
  reason: reportReasonSchema,
  details: z.string().max(2000).optional(),
  status: reportStatusSchema,
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type Report = z.infer<typeof reportSchema>;

/** 13. Syncable social/system notification across 14 granular types (table `notifications`, §150). */
export const notificationSchema = z.object({
  ...socialBase,
  recipientId: z.uuid(),
  actorId: z.uuid().nullable().optional(),
  type: socialNotificationTypeSchema,
  title: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(2000),
  entityType: z.string().trim().min(1).max(80).optional(),
  entityId: z.string().trim().min(1).max(160).optional(),
  readAt: z.iso.datetime().nullable().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type SocialNotification = z.infer<typeof notificationSchema>;

/** 14. Syncable nutrition diary sharing permission — private food notes & medication NEVER shared (table `diary_share_permissions`, §140–§141). */
export const diarySharePermissionSchema = z.object({
  ...socialBase,
  viewerId: z.uuid().nullable().optional(),
  scope: diaryShareScopeSchema,
  shareCalories: z.boolean(),
  shareMacros: z.boolean(),
  shareFoods: z.boolean(),
  shareWater: z.boolean(),
  shareNotes: z.literal(false),
  shareMedication: z.literal(false),
  revokedAt: z.iso.datetime().nullable().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type DiarySharePermission = z.infer<typeof diarySharePermissionSchema>;

/** 15. Syncable revocable hashed access link for diary sharing (table `share_links`, §141). */
export const shareLinkSchema = z.object({
  ...socialBase,
  permissionId: z.uuid(),
  tokenHash: z.string().trim().min(16).max(128),
  label: z.string().trim().min(1).max(120).optional(),
  expiresAt: z.iso.datetime().nullable().optional(),
  revokedAt: z.iso.datetime().nullable().optional(),
  accessCount: z.number().int().nonnegative(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type ShareLink = z.infer<typeof shareLinkSchema>;

// ---------------------------------------------------------------------------
// Supporting Local-Only & Domain Types (§140, §148–§150, §225)
// ---------------------------------------------------------------------------

const notificationTypeMapShape = Object.fromEntries(
  SOCIAL_NOTIFICATION_TYPES.map((type) => [type, z.boolean()]),
) as Record<SocialNotificationType, z.ZodBoolean>;

/** Local-only granular notification preferences for all 14 notification types (table `notification_preferences`, §150). */
export const notificationPreferencesSchema = z.object({
  enabledTypes: z.object(notificationTypeMapShape),
  muteAll: z.boolean(),
  quietHoursStart: hhmmTimeSchema.optional(),
  quietHoursEnd: hhmmTimeSchema.optional(),
});
export type NotificationPreferences = z.infer<
  typeof notificationPreferencesSchema
>;

export function createDefaultNotificationPreferences(): NotificationPreferences {
  const enabledTypes = Object.fromEntries(
    SOCIAL_NOTIFICATION_TYPES.map((type) => [type, true]),
  ) as Record<SocialNotificationType, boolean>;
  return {
    enabledTypes,
    muteAll: false,
  };
}

/** Local-only abuse-prevention rate-limit bucket (table `rate_limit_buckets`, §225). */
export const rateLimitBucketSchema = z.object({
  owner_id: z.uuid(),
  action_key: z.string().trim().min(1).max(120),
  window_start: z.iso.datetime(),
  count: z.number().int().nonnegative(),
  updated_at: z.iso.datetime(),
});
export type RateLimitBucket = z.infer<typeof rateLimitBucketSchema>;

/** Privacy-first social settings defaulting all sharing/opt-ins to OFF / PRIVATE (§137, §140, §148–§149). */
export const socialPrivacySettingsSchema = z.object({
  accountVisibility: accountVisibilitySchema.default('PRIVATE'),
  nutritionDiaryVisibility: diaryShareScopeSchema,
  leaderboardOptIn: z.boolean(),
  comparisonOptIn: z.boolean(),
  autoPublishWorkouts: z.boolean(),
  shareBodyWeight: z.boolean(),
});
export type SocialPrivacySettings = z.infer<typeof socialPrivacySettingsSchema>;

export const DEFAULT_SOCIAL_PRIVACY_SETTINGS: SocialPrivacySettings = {
  accountVisibility: 'PRIVATE',
  nutritionDiaryVisibility: 'PRIVATE',
  leaderboardOptIn: false,
  comparisonOptIn: false,
  autoPublishWorkouts: false,
  shareBodyWeight: false,
};

export function createDefaultSocialPrivacySettings(): SocialPrivacySettings {
  return { ...DEFAULT_SOCIAL_PRIVACY_SETTINGS };
}

export const leaderboardMetrics = [
  'WORKOUTS_COMPLETED',
  'TOTAL_VOLUME_KG',
  'LOGGING_STREAK_DAYS',
  'TRAINING_STREAK_DAYS',
] as const;
export const leaderboardMetricSchema = z.enum(leaderboardMetrics);
export type LeaderboardMetric = (typeof leaderboardMetrics)[number];

/** Opt-in leaderboard entry (§148). */
export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  metric: LeaderboardMetric;
  value: number;
  unit: string;
  optedIn: true;
}

/** Opt-in user-to-user comparison snapshot excluding body weight & private health unless opted in (§149). */
export interface UserComparisonSnapshot {
  periodDays: number;
  userA: {
    userId: string;
    displayName: string;
    workoutsCompleted: number;
    totalVolumeKg: number;
    totalSets: number;
    trainingStreakDays: number;
  };
  userB: {
    userId: string;
    displayName: string;
    workoutsCompleted: number;
    totalVolumeKg: number;
    totalSets: number;
    trainingStreakDays: number;
  };
  generatedAt: string;
}
