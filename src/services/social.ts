import type { EntityRepository } from '../repositories/entities';
import {
  checkDailyQuota,
  consumeRateLimit,
  DEFAULT_RATE_LIMITS,
  purgeExpiredRateLimitBuckets,
  type CheckDailyQuotaInput,
  type ConsumeRateLimitInput,
} from './abusePrevention';
import {
  addGroupComment,
  approveGroupMember,
  banGroupMember,
  createCommunityGroup,
  createGroupPost,
  getCommunityGroup,
  joinCommunityGroup,
  leaveCommunityGroup,
  listCommunityGroups,
  listGroupComments,
  listGroupMembers,
  listGroupPosts,
  moderateGroupPost,
  setGroupMemberRole,
  slugifyGroupName,
  type AddGroupCommentInput,
  type ApproveGroupMemberInput,
  type BanGroupMemberInput,
  type CreateCommunityGroupInput,
  type CreateGroupPostInput,
  type JoinCommunityGroupInput,
  type LeaveCommunityGroupInput,
  type ListCommunityGroupsOptions,
  type ListGroupCommentsOptions,
  type ListGroupMembersOptions,
  type ListGroupPostsOptions,
  type ModerateGroupPostInput,
  type SetGroupMemberRoleInput,
} from './communityGroups';
import {
  copyFriendMeal,
  createDiaryShareLink,
  createDiarySharePermission,
  hashShareToken,
  listDiaryShareLinks,
  listDiarySharePermissions,
  revokeDiaryShareLink,
  revokeDiarySharePermission,
  viewSharedDiary,
  type CopyFriendMealInput,
  type CreateDiaryShareLinkInput,
  type CreateDiarySharePermissionInput,
  type ViewSharedDiaryInput,
} from './diarySharing';
import type { DomainEventBus } from './eventBus';
import {
  buildLeaderboard,
  buildUserComparison,
  type BuildLeaderboardInput,
  type BuildUserComparisonInput,
} from './leaderboards';
import {
  deliverNotification,
  getNotificationPreferences,
  getUnreadNotificationCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  saveNotificationPreferences,
  wireSocialNotificationBus,
  type DeliverNotificationInput,
  type ListNotificationsOptions,
  type MarkAllNotificationsReadOptions,
  type NotificationPreferencesPatch,
  type UnreadNotificationCountOptions,
} from './notifications';
import {
  discoverPublicProfiles,
  getDiscoverableProfileDetail,
  type RemoteSocialDiscoveryProvider,
} from './profileDiscovery';
import {
  addComment,
  createPost,
  deleteComment,
  deletePost,
  listComments,
  listMyReports,
  listVisibleFeed,
  publishWorkoutPost,
  submitReport,
  toggleLike,
  type AddCommentInput,
  type CreatePostInput,
  type ListCommentsOptions,
  type ListVisibleFeedOptions,
  type PublishWorkoutPostInput,
  type SubmitReportInput,
  type ToggleLikeInput,
} from './socialFeed';
import {
  blockUser,
  followUser,
  getFriendIds,
  getSocialPrivacySettings,
  isBlockedBetween,
  listAllBlockedRelationsForUser,
  listBlockedUserIds,
  listBlocks,
  listFollowers,
  listFollowing,
  listPendingFollowRequests,
  respondToFollowRequest,
  saveSocialPrivacySettings,
  sendFollowRequest,
  unblockUser,
  unfollowUser,
  type BlockUserInput,
  type FollowUserInput,
  type GetFriendIdsOptions,
  type ListPendingFollowRequestsOptions,
  type RespondToFollowRequestInput,
  type SendFollowRequestInput,
  type SocialPrivacySettingsPatch,
  type UnblockUserInput,
  type UnfollowUserInput,
} from './socialGraph';

export interface CreateSocialServicesOptions {
  remoteDiscovery?: RemoteSocialDiscoveryProvider | null;
}

/**
 * Unified owner-bound Wave 7 Social facade exposing graph, feed, diary sharing,
 * leaderboards, community groups, notifications, profile discovery, and abuse prevention (§137–§150, §225).
 */
export function createSocialServices(
  repo: EntityRepository,
  options: CreateSocialServicesOptions = {},
) {
  const db = repo.db;
  const ownerId = repo.ownerId;
  const remoteDiscovery = options.remoteDiscovery ?? null;

  return {
    repo,
    db,
    ownerId,
    isRemoteDiscoveryConnected: remoteDiscovery !== null,

    discovery: {
      discoverPublicProfiles: (opts?: { query?: string; limit?: number }) =>
        discoverPublicProfiles(repo, ownerId, {
          ...opts,
          remote: remoteDiscovery,
        }),
      getProfileDetail: (
        targetUserId: string,
        opts?: {
          localFeedItems?: readonly import('./socialFeed').FeedItem[];
          knownFallback?: {
            displayName?: string;
            username?: string;
            accountVisibility?: import('../types/authSync').AccountVisibility;
          };
        },
      ) =>
        getDiscoverableProfileDetail(repo, ownerId, targetUserId, {
          ...opts,
          remote: remoteDiscovery,
        }),
      listRemoteFeed: (
        scope: import('./socialFeed').FeedScope,
        limit?: number,
      ) =>
        remoteDiscovery
          ? remoteDiscovery.listRemoteFeed(scope, limit)
          : Promise.resolve({
              items: [],
              authorNames: {},
              authorVisibility: {},
            }),
    },

    graph: {
      getPrivacySettings: () => getSocialPrivacySettings(db, ownerId),
      savePrivacySettings: (patch: SocialPrivacySettingsPatch) =>
        saveSocialPrivacySettings(db, ownerId, patch),
      follow: (input: FollowUserInput) => followUser(db, repo, ownerId, input),
      unfollow: (input: UnfollowUserInput) =>
        unfollowUser(db, repo, ownerId, input),
      sendFollowRequest: (input: SendFollowRequestInput) =>
        sendFollowRequest(db, repo, ownerId, input),
      respondToFollowRequest: (input: RespondToFollowRequestInput) =>
        respondToFollowRequest(db, repo, ownerId, input),
      listFollowing: (userId?: string) => listFollowing(repo, ownerId, userId),
      listFollowers: (userId?: string) => listFollowers(repo, ownerId, userId),
      listPendingFollowRequests: (opts?: ListPendingFollowRequestsOptions) =>
        listPendingFollowRequests(repo, ownerId, opts),
      getFriendIds: (userId?: string, opts?: GetFriendIdsOptions) =>
        getFriendIds(repo, ownerId, userId ?? ownerId, opts),
      block: (input: BlockUserInput) => blockUser(db, repo, ownerId, input),
      unblock: (input: UnblockUserInput) =>
        unblockUser(db, repo, ownerId, input),
      listBlockedUserIds: (blockerId?: string) =>
        listBlockedUserIds(repo, ownerId, blockerId),
      listBlocks: (blockerId?: string) => listBlocks(repo, ownerId, blockerId),
      isBlockedBetween: (userA: string, userB: string) =>
        isBlockedBetween(repo, ownerId, userA, userB),
      listAllBlockedRelations: (userId?: string) =>
        listAllBlockedRelationsForUser(repo, ownerId, userId),
    },

    feed: {
      publishWorkoutPost: (input: PublishWorkoutPostInput) =>
        publishWorkoutPost(db, repo, ownerId, input),
      createPost: (input: CreatePostInput) =>
        createPost(db, repo, ownerId, input),
      deletePost: (postId: string, targetType?: 'POST' | 'WORKOUT_POST') =>
        deletePost(db, repo, ownerId, postId, targetType),
      listVisible: (
        options: Omit<ListVisibleFeedOptions, 'viewerId'> & {
          viewerId?: string;
        },
      ) =>
        listVisibleFeed(repo, ownerId, {
          ...options,
          viewerId: options.viewerId ?? ownerId,
        }),
      toggleLike: (input: ToggleLikeInput) =>
        toggleLike(db, repo, ownerId, input),
      addComment: (input: AddCommentInput) =>
        addComment(db, repo, ownerId, input),
      deleteComment: (commentId: string) =>
        deleteComment(db, repo, ownerId, commentId),
      listComments: (options: ListCommentsOptions) =>
        listComments(repo, ownerId, options),
      submitReport: (input: SubmitReportInput) =>
        submitReport(db, repo, ownerId, input),
      listMyReports: (reporterId?: string) =>
        listMyReports(repo, ownerId, reporterId),
    },

    diarySharing: {
      hashToken: hashShareToken,
      createPermission: (input: CreateDiarySharePermissionInput) =>
        createDiarySharePermission(db, repo, ownerId, input),
      revokePermission: (permissionId: string) =>
        revokeDiarySharePermission(repo, ownerId, permissionId),
      listPermissions: (opts?: { activeOnly?: boolean }) =>
        listDiarySharePermissions(repo, ownerId, opts),
      createLink: (input: CreateDiaryShareLinkInput) =>
        createDiaryShareLink(db, repo, ownerId, input),
      revokeLink: (linkId: string) =>
        revokeDiaryShareLink(repo, ownerId, linkId),
      listLinks: (opts?: { permissionId?: string; activeOnly?: boolean }) =>
        listDiaryShareLinks(repo, ownerId, opts),
      viewSharedDiary: (input: ViewSharedDiaryInput) => viewSharedDiary(input),
      copyFriendMeal: (input: CopyFriendMealInput) =>
        copyFriendMeal(db, repo, ownerId, input),
    },

    leaderboards: {
      buildLeaderboard: (input: BuildLeaderboardInput) =>
        buildLeaderboard(input),
      buildUserComparison: (input: BuildUserComparisonInput) =>
        buildUserComparison(input),
    },

    groups: {
      slugifyName: slugifyGroupName,
      create: (input: CreateCommunityGroupInput) =>
        createCommunityGroup(db, repo, ownerId, input),
      list: (opts?: ListCommunityGroupsOptions) =>
        listCommunityGroups(repo, ownerId, opts),
      get: (groupId: string) => getCommunityGroup(repo, ownerId, groupId),
      listMembers: (groupId: string, opts?: ListGroupMembersOptions) =>
        listGroupMembers(repo, ownerId, groupId, opts),
      join: (input: JoinCommunityGroupInput) =>
        joinCommunityGroup(db, repo, ownerId, input),
      approveMember: (input: ApproveGroupMemberInput) =>
        approveGroupMember(db, repo, ownerId, input),
      setMemberRole: (input: SetGroupMemberRoleInput) =>
        setGroupMemberRole(db, repo, ownerId, input),
      banMember: (input: BanGroupMemberInput) =>
        banGroupMember(db, repo, ownerId, input),
      leave: (input: LeaveCommunityGroupInput) =>
        leaveCommunityGroup(db, repo, ownerId, input),
      createPost: (input: CreateGroupPostInput) =>
        createGroupPost(db, repo, ownerId, input),
      moderatePost: (input: ModerateGroupPostInput) =>
        moderateGroupPost(repo, ownerId, input),
      listPosts: (opts: ListGroupPostsOptions) =>
        listGroupPosts(repo, ownerId, opts),
      addComment: (input: AddGroupCommentInput) =>
        addGroupComment(db, repo, ownerId, input),
      listComments: (opts: ListGroupCommentsOptions) =>
        listGroupComments(repo, ownerId, opts),
    },

    notifications: {
      getPreferences: () => getNotificationPreferences(db, ownerId),
      savePreferences: (patch: NotificationPreferencesPatch) =>
        saveNotificationPreferences(db, ownerId, patch),
      deliver: (input: DeliverNotificationInput) =>
        deliverNotification(db, repo, ownerId, input),
      list: (opts?: ListNotificationsOptions) =>
        listNotifications(repo, ownerId, opts),
      markRead: (notificationId: string, readAt?: string) =>
        markNotificationRead(repo, ownerId, notificationId, readAt),
      markAllRead: (opts?: MarkAllNotificationsReadOptions) =>
        markAllNotificationsRead(repo, ownerId, opts),
      getUnreadCount: (opts?: UnreadNotificationCountOptions) =>
        getUnreadNotificationCount(repo, ownerId, opts),
      wireEventBus: (eventBus: DomainEventBus) =>
        wireSocialNotificationBus(eventBus, { db, repo, ownerId }),
    },

    abusePrevention: {
      defaultRateLimits: DEFAULT_RATE_LIMITS,
      consumeRateLimit: (input: ConsumeRateLimitInput) =>
        consumeRateLimit(db, ownerId, {
          nowIso: repo.runtime.now(),
          ...input,
        }),
      checkDailyQuota: (input: CheckDailyQuotaInput) =>
        checkDailyQuota(db, ownerId, input),
      purgeExpiredBuckets: (olderThanIso?: string) =>
        purgeExpiredRateLimitBuckets(db, olderThanIso ?? repo.runtime.now()),
    },
  };
}

export type SocialServices = ReturnType<typeof createSocialServices>;
