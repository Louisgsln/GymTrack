import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tUiPolish } from '../../i18n/uiPolish';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import type { GroupPostModerationDecision } from '../../services/communityGroups';
import type {
  SharedDiaryMealGroup,
  SharedDiaryView,
} from '../../services/diarySharing';
import type {
  LeaderboardScope,
  LeaderboardServiceMetric,
  SafeUserComparisonResult,
} from '../../services/leaderboards';
import type { NotificationPreferencesPatch } from '../../services/notifications';
import type { SocialServices } from '../../services/social';
import type { FeedScope } from '../../services/socialFeed';
import type { SocialPrivacySettingsPatch } from '../../services/socialGraph';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type {
  Comment,
  CommentTargetType,
  GroupComment,
  LikeReaction,
  LikeTargetType,
  ReportTargetType,
  SocialVisibility,
} from '../../types/social';
import { DomainError } from '../../utils/errors';
import { localDay } from '../history/dates';
import { localDiaryDate } from '../nutrition/calculations';
import { shiftDiaryDate } from '../nutrition/diaryOperations';
import { computeUserStreaks } from '../progress/overview';
import { summarizeSets } from '../training/calculations';
import { buildPerformance } from '../training/performance';
import {
  DiarySharingView,
  type DiaryShareLinkFormPayload,
  type DiarySharePermissionFormPayload,
} from './DiarySharingView';
import { FollowRequestsView } from './FollowRequestsView';
import {
  FriendDiaryViewer,
  type FriendDiaryErrorCode,
} from './FriendDiaryViewer';
import { GroupDetailView } from './GroupDetailView';
import {
  GroupsView,
  type CreateGroupFormPayload,
  type GroupSummaryItem,
} from './GroupsView';
import { LeaderboardsView } from './LeaderboardsView';
import { NotificationsView } from './NotificationsView';
import { ReportModal, type ReportModalSubmission } from './ReportModal';
import { SocialFeedView, type ShareableWorkoutOption } from './SocialFeedView';
import { SocialProfileView } from './SocialProfileView';
import {
  UserComparisonView,
  type ComparisonErrorCode,
} from './UserComparisonView';

export type SocialSubTab =
  | 'FEED'
  | 'GROUPS'
  | 'SHARING'
  | 'LEADERBOARDS'
  | 'NOTIFICATIONS'
  | 'SOCIAL_PROFILE';

export interface BoundSocialViewProps {
  social: SocialServices;
  initialSubTab?: SocialSubTab;
  referenceDate?: string;
}

export type ConnectedSocialViewProps = Omit<BoundSocialViewProps, 'social'>;

export function ConnectedSocialView(props: ConnectedSocialViewProps) {
  const { social } = useServices();
  return <BoundSocialView {...props} social={social} />;
}

export function BoundSocialView({
  social,
  initialSubTab = 'FEED',
  referenceDate,
}: BoundSocialViewProps) {
  const t = useTranslation();
  const locale = usePreferences((state) => state.locale);
  const theme = useTheme();
  const queryClient = useQueryClient();

  const todayDate = referenceDate ?? localDiaryDate(new Date());
  const [subTab, setSubTab] = useState<SocialSubTab>(initialSubTab);
  const [feedScope, setFeedScope] = useState<FeedScope>('COMMUNITY');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [leaderboardScope, setLeaderboardScope] =
    useState<LeaderboardScope>('FRIENDS');
  const [leaderboardMetric, setLeaderboardMetric] =
    useState<LeaderboardServiceMetric>('WORKOUT_COUNT');
  const [lastCreatedToken, setLastCreatedToken] = useState<{
    linkId: string;
    rawToken: string;
  } | null>(null);
  const [shareLookupToken, setShareLookupToken] = useState('');
  const [shareLookupDate, setShareLookupDate] = useState(todayDate);
  const [shareLookupValidationError, setShareLookupValidationError] = useState<
    string | null
  >(null);
  const [shareLookupLoading, setShareLookupLoading] = useState(false);
  const [sharedDiary, setSharedDiary] = useState<SharedDiaryView | null>(null);
  const [sharedDiaryError, setSharedDiaryError] =
    useState<FriendDiaryErrorCode | null>(null);

  const [selectedPeerId, setSelectedPeerId] = useState<string>('');
  const [peerDisplayName, setPeerDisplayName] = useState<string>('');
  const [peerOptIn, setPeerOptIn] = useState<boolean>(false);
  const [comparisonResult, setComparisonResult] =
    useState<SafeUserComparisonResult | null>(null);
  const [comparisonError, setComparisonError] =
    useState<ComparisonErrorCode | null>(null);

  const [reportTarget, setReportTarget] = useState<{
    targetType: ReportTargetType;
    targetId: string;
    targetOwnerId?: string | null;
  } | null>(null);

  const socialQuery = useQuery({
    queryKey: ['social', social.ownerId, feedScope, selectedGroupId, todayDate],
    queryFn: async () => {
      const [
        privacySettings,
        following,
        followers,
        incomingRequests,
        outgoingRequests,
        blockedIds,
        feedItems,
        groups,
        permissions,
        shareLinks,
        notifications,
        notificationPrefs,
        unreadCount,
        workouts,
        exercises,
        workoutExercises,
        workoutSets,
        streaks,
      ] = await Promise.all([
        social.graph.getPrivacySettings(),
        social.graph.listFollowing(),
        social.graph.listFollowers(),
        social.graph.listPendingFollowRequests({ direction: 'INCOMING' }),
        social.graph.listPendingFollowRequests({ direction: 'OUTGOING' }),
        social.graph.listAllBlockedRelations(),
        social.feed.listVisible({ scope: feedScope }),
        social.groups.list(),
        social.diarySharing.listPermissions(),
        social.diarySharing.listLinks(),
        social.notifications.list(),
        social.notifications.getPreferences(),
        social.notifications.getUnreadCount(),
        social.repo.list('workouts'),
        social.repo.list('exercises'),
        social.repo.list('workout_exercises'),
        social.repo.list('workout_sets'),
        computeUserStreaks(social.repo, social.ownerId, todayDate),
      ]);

      const commentsByTarget: Record<string, Comment[]> = {};
      for (const item of feedItems) {
        const targetType: CommentTargetType =
          item.kind === 'WORKOUT_POST' ? 'WORKOUT_POST' : 'POST';
        const targetId =
          item.kind === 'WORKOUT_POST' ? item.workoutPost.id : item.post.id;
        commentsByTarget[`${targetType}:${targetId}`] =
          await social.feed.listComments({ targetType, targetId });
      }

      const groupSummaries: GroupSummaryItem[] = await Promise.all(
        groups.map(async (group) => {
          const members = await social.groups.listMembers(group.id);
          const membership =
            members.find((m) => m.userId === social.ownerId) ?? null;
          return {
            group,
            membership,
            memberCount: members.filter((m) => m.status === 'ACTIVE').length,
          };
        }),
      );

      let activeGroupDetail: {
        group: (typeof groups)[number];
        membership: GroupSummaryItem['membership'];
        members: Awaited<ReturnType<typeof social.groups.listMembers>>;
        approvedPosts: Awaited<ReturnType<typeof social.groups.listPosts>>;
        pendingPosts: Awaited<ReturnType<typeof social.groups.listPosts>>;
        commentsByPostId: Record<string, GroupComment[]>;
      } | null = null;

      if (selectedGroupId) {
        const found = groupSummaries.find(
          (g) => g.group.id === selectedGroupId,
        );
        if (found) {
          const isMod =
            found.membership?.status === 'ACTIVE' &&
            (found.membership.role === 'OWNER' ||
              found.membership.role === 'MODERATOR');
          const [members, allVisiblePosts] = await Promise.all([
            social.groups.listMembers(selectedGroupId),
            social.groups.listPosts({
              groupId: selectedGroupId,
              includePendingForModerator: isMod,
              blockedIds,
            }),
          ]);
          const approvedPosts = allVisiblePosts.filter(
            (p) => p.moderationStatus === 'APPROVED',
          );
          const pendingPosts = allVisiblePosts.filter(
            (p) => p.moderationStatus === 'PENDING_REVIEW',
          );
          const commentsByPostId: Record<string, GroupComment[]> = {};
          for (const post of approvedPosts) {
            commentsByPostId[post.id] = await social.groups.listComments({
              groupPostId: post.id,
              blockedIds,
            });
          }
          activeGroupDetail = {
            group: found.group,
            membership: found.membership ?? null,
            members,
            approvedPosts,
            pendingPosts,
            commentsByPostId,
          };
        }
      }

      const finishedWorkouts = workouts.filter((w) => w.status === 'FINISHED');
      const finishedWorkoutIds = new Set(finishedWorkouts.map((w) => w.id));
      const workoutIdByExerciseItemId = new Map(
        workoutExercises.map((we) => [we.id, we.workoutId]),
      );
      const finishedSets = workoutSets.filter(
        (s) =>
          !s.deletedAt &&
          finishedWorkoutIds.has(
            workoutIdByExerciseItemId.get(s.workoutExerciseId) ?? '',
          ),
      );
      const allTimeSetSummary = summarizeSets(finishedSets);

      const cutoff30 = shiftDiaryDate(todayDate, -29);
      const cutoff7 = shiftDiaryDate(todayDate, -6);
      const workoutsLast30Days = finishedWorkouts.filter((w) => {
        const day = localDay(w.finishedAt ?? w.startedAt);
        return day >= cutoff30 && day <= todayDate;
      }).length;
      const last7WorkoutIds = new Set(
        finishedWorkouts
          .filter((w) => {
            const day = localDay(w.finishedAt ?? w.startedAt);
            return day >= cutoff7 && day <= todayDate;
          })
          .map((w) => w.id),
      );
      const weeklySets = workoutSets.filter(
        (s) =>
          !s.deletedAt &&
          last7WorkoutIds.has(
            workoutIdByExerciseItemId.get(s.workoutExerciseId) ?? '',
          ),
      );
      const weeklyVolumeKg =
        Math.round(summarizeSets(weeklySets).volumeKg * 10) / 10;

      const performance = buildPerformance({
        workouts,
        exercises,
        workoutExercises,
        sets: workoutSets,
      });
      const prCount = Object.values(performance.recordsByWorkoutId).reduce(
        (sum, records) => sum + records.length,
        0,
      );

      const localMetrics = {
        workoutCount: finishedWorkouts.length,
        totalVolumeKg: Math.round(allTimeSetSummary.volumeKg * 10) / 10,
        loggingStreak: streaks.logging.currentDays,
        bestE1rmKg: Math.round(allTimeSetSummary.estimated1RM * 10) / 10,
        workoutsLast30Days,
        weeklyVolumeKg,
        prCount,
        consistencyStreakDays: Math.max(
          streaks.training.currentDays,
          streaks.logging.currentDays,
        ),
      };

      const shareableWorkouts: ShareableWorkoutOption[] = finishedWorkouts
        .slice(-10)
        .reverse()
        .map((w) => ({
          id: w.id,
          title: w.title,
          finishedAt: w.finishedAt ?? w.updatedAt,
        }));

      return {
        privacySettings,
        following,
        followers,
        incomingRequests,
        outgoingRequests,
        blockedIds,
        feedItems,
        commentsByTarget,
        groupSummaries,
        activeGroupDetail,
        permissions,
        shareLinks,
        notifications,
        notificationPrefs,
        unreadCount,
        shareableWorkouts,
        finishedWorkoutsCount: finishedWorkouts.length,
        localMetrics,
      };
    },
  });

  const invalidateSocial = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['social'] });
    await queryClient.invalidateQueries({
      queryKey: ['social-unread-notifications'],
    });
  }, [queryClient]);

  const handleCreatePost = useCallback(
    async (input: { body: string; visibility: SocialVisibility }) => {
      await social.feed.createPost(input);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handlePublishWorkout = useCallback(
    async (input: {
      workoutId: string;
      visibility: SocialVisibility;
      caption?: string;
      hideWeights: boolean;
    }) => {
      await social.feed.publishWorkoutPost(input);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleToggleLike = useCallback(
    async (input: {
      targetType: LikeTargetType;
      targetId: string;
      reaction?: LikeReaction;
    }) => {
      const result = await social.feed.toggleLike(input);
      await invalidateSocial();
      return {
        liked: result.liked,
        likeCount: result.likeCount,
        reaction: result.like?.reaction ?? null,
      };
    },
    [invalidateSocial, social],
  );

  const handleAddComment = useCallback(
    async (input: {
      targetType: CommentTargetType;
      targetId: string;
      body: string;
    }) => {
      await social.feed.addComment(input);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleDeletePost = useCallback(
    async (input: { postId: string; targetType: 'POST' | 'WORKOUT_POST' }) => {
      await social.feed.deletePost(input.postId, input.targetType);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleSubmitReport = useCallback(
    async (input: ReportModalSubmission) => {
      await social.feed.submitReport(input);
      setReportTarget(null);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleSavePrivacy = useCallback(
    async (patch: SocialPrivacySettingsPatch) => {
      await social.graph.savePrivacySettings(patch);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleCreateGroup = useCallback(
    async (input: CreateGroupFormPayload) => {
      const created = await social.groups.create(input);
      setSelectedGroupId(created.group.id);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleJoinGroup = useCallback(
    async (groupId: string) => {
      await social.groups.join({ groupId, userId: social.ownerId });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleLeaveGroup = useCallback(
    async (groupId: string) => {
      await social.groups.leave({ groupId, userId: social.ownerId });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleCreateGroupPost = useCallback(
    async (input: { groupId: string; title?: string; body: string }) => {
      await social.groups.createPost({ ...input, authorId: social.ownerId });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleModerateGroupPost = useCallback(
    async (input: {
      groupPostId: string;
      decision: GroupPostModerationDecision;
    }) => {
      await social.groups.moderatePost({
        groupPostId: input.groupPostId,
        moderatorId: social.ownerId,
        decision: input.decision,
      });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleAddGroupComment = useCallback(
    async (input: { groupPostId: string; body: string }) => {
      await social.groups.addComment({ ...input, authorId: social.ownerId });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleApproveGroupMember = useCallback(
    async (userId: string) => {
      if (!selectedGroupId) return;
      await social.groups.approveMember({
        groupId: selectedGroupId,
        moderatorId: social.ownerId,
        userId,
      });
      await invalidateSocial();
    },
    [invalidateSocial, selectedGroupId, social],
  );

  const handleBanGroupMember = useCallback(
    async (userId: string) => {
      if (!selectedGroupId) return;
      await social.groups.banMember({
        groupId: selectedGroupId,
        moderatorId: social.ownerId,
        userId,
      });
      await invalidateSocial();
    },
    [invalidateSocial, selectedGroupId, social],
  );

  const handleCreatePermission = useCallback(
    async (input: DiarySharePermissionFormPayload) => {
      await social.diarySharing.createPermission({
        scope: input.scope,
        shareCalories: input.shareCalories,
        shareMacros: input.shareMacros,
        shareFoods: input.shareFoods,
        shareWater: input.shareWater,
      });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleRevokePermission = useCallback(
    async (permissionId: string) => {
      await social.diarySharing.revokePermission(permissionId);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleCreateShareLink = useCallback(
    async (input: DiaryShareLinkFormPayload) => {
      const created = await social.diarySharing.createLink(input);
      setLastCreatedToken({
        linkId: created.link.id,
        rawToken: created.rawToken,
      });
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleRevokeShareLink = useCallback(
    async (linkId: string) => {
      await social.diarySharing.revokeLink(linkId);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleCopySharedMeal = useCallback(
    async (mealGroup: SharedDiaryMealGroup) => {
      await social.diarySharing.copyFriendMeal({
        sharedEntries: mealGroup.entries,
        targetDate: todayDate,
        targetMealName: mealGroup.meal,
      });
      await queryClient.invalidateQueries({ queryKey: ['nutrition'] });
      await queryClient.invalidateQueries({ queryKey: ['today'] });
    },
    [queryClient, social, todayDate],
  );

  const handleLookupSharedDiary = useCallback(async () => {
    const trimmedToken = shareLookupToken.trim();
    const trimmedDate = shareLookupDate.trim();
    if (!trimmedToken) {
      setShareLookupValidationError(
        tUiPolish(locale, 'uiPolish.social.shareLookup.emptyTokenError'),
      );
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
      setShareLookupValidationError(
        tUiPolish(locale, 'uiPolish.social.shareLookup.invalidDateError'),
      );
      return;
    }
    setShareLookupValidationError(null);
    setShareLookupLoading(true);
    try {
      const viewed = await social.diarySharing.viewSharedDiary({
        ownerRepo: social.repo,
        viewerId: social.ownerId,
        diaryDate: trimmedDate,
        isFriend: true,
        isBlocked: false,
        rawToken: trimmedToken,
      });
      setSharedDiary(viewed);
      setSharedDiaryError(null);
      await invalidateSocial();
    } catch (error) {
      setSharedDiary(null);
      if (
        error instanceof DomainError &&
        (error.code === 'USER_BLOCKED' ||
          error.code === 'SOCIAL_PRIVACY_DENIED' ||
          error.code === 'DIARY_SHARE_REVOKED' ||
          error.code === 'SHARE_LINK_EXPIRED')
      ) {
        setSharedDiaryError(error.code);
      } else {
        setSharedDiaryError('SOCIAL_PRIVACY_DENIED');
      }
    } finally {
      setShareLookupLoading(false);
    }
  }, [invalidateSocial, locale, shareLookupDate, shareLookupToken, social]);

  const handleLoadComparison = useCallback(() => {
    const data = socialQuery.data;
    if (!data) return;
    const peerId =
      selectedPeerId && selectedPeerId !== social.ownerId
        ? selectedPeerId
        : 'peer-comparison-target';
    const resolvedName =
      peerDisplayName.trim() ||
      (selectedPeerId
        ? selectedPeerId.slice(0, 8)
        : locale === 'fr'
          ? 'Partenaire'
          : 'Peer');

    const peerWorkoutPosts = data.feedItems.filter(
      (item) => item.kind === 'WORKOUT_POST' && item.authorId === peerId,
    );
    const peerVolume = peerWorkoutPosts.reduce(
      (sum, item) =>
        item.kind === 'WORKOUT_POST'
          ? sum + (item.workoutPost.summary.totalVolumeKg ?? 0)
          : sum,
      0,
    );
    const peerPrs = peerWorkoutPosts.reduce(
      (sum, item) =>
        item.kind === 'WORKOUT_POST'
          ? sum + (item.workoutPost.summary.prCount ?? 0)
          : sum,
      0,
    );

    try {
      const result = social.leaderboards.buildUserComparison({
        viewer: {
          userId: social.ownerId,
          displayName: locale === 'fr' ? 'Vous' : 'You',
          comparisonOptIn: data.privacySettings.comparisonOptIn,
          workoutsLast30Days: data.localMetrics.workoutsLast30Days,
          weeklyVolumeKg: data.localMetrics.weeklyVolumeKg,
          prCount: data.localMetrics.prCount,
          consistencyStreakDays: data.localMetrics.consistencyStreakDays,
        },
        peer: {
          userId: peerId,
          displayName: resolvedName,
          comparisonOptIn: peerOptIn,
          workoutsLast30Days: peerWorkoutPosts.length,
          weeklyVolumeKg: Math.round(peerVolume * 10) / 10,
          prCount: peerPrs,
          consistencyStreakDays: peerWorkoutPosts.length > 0 ? 1 : 0,
        },
        blockedIds: data.blockedIds,
      });
      setComparisonResult(result);
      setComparisonError(null);
    } catch (error) {
      setComparisonResult(null);
      if (
        error instanceof DomainError &&
        (error.code === 'USER_BLOCKED' ||
          error.code === 'SOCIAL_PRIVACY_DENIED')
      ) {
        setComparisonError(error.code);
      } else {
        setComparisonError('SOCIAL_PRIVACY_DENIED');
      }
    }
  }, [
    locale,
    peerDisplayName,
    peerOptIn,
    selectedPeerId,
    social,
    socialQuery.data,
  ]);

  const handleMarkNotificationRead = useCallback(
    async (notificationId: string) => {
      await social.notifications.markRead(notificationId);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const handleMarkAllNotificationsRead = useCallback(async () => {
    await social.notifications.markAllRead();
    await invalidateSocial();
  }, [invalidateSocial, social]);

  const handleSaveNotificationPrefs = useCallback(
    async (patch: NotificationPreferencesPatch) => {
      await social.notifications.savePreferences(patch);
      await invalidateSocial();
    },
    [invalidateSocial, social],
  );

  const leaderboard = useMemo(() => {
    const data = socialQuery.data;
    const localMetrics = data?.localMetrics;
    return social.leaderboards.buildLeaderboard({
      metric: leaderboardMetric,
      scope: leaderboardScope,
      viewerId: social.ownerId,
      blockedIds: data?.blockedIds ?? [],
      participants: [
        {
          userId: social.ownerId,
          displayName: locale === 'fr' ? 'Vous' : 'You',
          leaderboardOptIn: data?.privacySettings.leaderboardOptIn ?? false,
          isFriend: true,
          workoutCount: localMetrics?.workoutCount ?? 0,
          totalVolumeKg: localMetrics?.totalVolumeKg ?? 0,
          loggingStreak: localMetrics?.loggingStreak ?? 0,
          bestE1rmKg: localMetrics?.bestE1rmKg ?? 0,
        },
      ],
    });
  }, [leaderboardMetric, leaderboardScope, locale, social, socialQuery.data]);

  if (socialQuery.isPending && !socialQuery.data) {
    return <Label>{t('loading')}</Label>;
  }

  const data = socialQuery.data;
  if (!data) {
    return <Label>{t('error')}</Label>;
  }

  return (
    <View style={{ gap: 12 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 8, alignItems: 'center' }}
      >
        {(
          [
            { key: 'FEED', label: t('socialSubFeed') },
            { key: 'GROUPS', label: t('socialSubGroups') },
            { key: 'SHARING', label: t('socialSubSharing') },
            { key: 'LEADERBOARDS', label: t('socialSubLeaderboards') },
            {
              key: 'NOTIFICATIONS',
              label:
                data.unreadCount > 0
                  ? `${t('socialSubNotifications')} (${data.unreadCount})`
                  : t('socialSubNotifications'),
            },
            { key: 'SOCIAL_PROFILE', label: t('socialSubProfile') },
          ] as const
        ).map((tab) => (
          <Button
            key={tab.key}
            title={tab.label}
            selected={subTab === tab.key}
            secondary={subTab !== tab.key}
            onPress={() => setSubTab(tab.key)}
          />
        ))}
      </ScrollView>

      {subTab === 'FEED' && (
        <SocialFeedView
          locale={locale}
          viewerId={social.ownerId}
          scope={feedScope}
          items={data.feedItems}
          authorNames={{
            [social.ownerId]: locale === 'fr' ? 'Vous' : 'You',
          }}
          commentsByTarget={data.commentsByTarget}
          shareableWorkouts={data.shareableWorkouts}
          onChangeScope={setFeedScope}
          onCreatePost={handleCreatePost}
          onPublishWorkout={handlePublishWorkout}
          onToggleLike={handleToggleLike}
          onAddComment={handleAddComment}
          onDeletePost={handleDeletePost}
          onOpenReport={(target) => setReportTarget(target)}
        />
      )}

      {subTab === 'GROUPS' &&
        (data.activeGroupDetail ? (
          <GroupDetailView
            locale={locale}
            group={data.activeGroupDetail.group}
            currentUserId={social.ownerId}
            membership={data.activeGroupDetail.membership ?? null}
            members={data.activeGroupDetail.members}
            approvedPosts={data.activeGroupDetail.approvedPosts}
            pendingPosts={data.activeGroupDetail.pendingPosts}
            commentsByPostId={data.activeGroupDetail.commentsByPostId}
            onBack={() => setSelectedGroupId(null)}
            onJoinGroup={handleJoinGroup}
            onLeaveGroup={handleLeaveGroup}
            onCreatePost={handleCreateGroupPost}
            onModeratePost={handleModerateGroupPost}
            onAddComment={handleAddGroupComment}
            onApproveMember={handleApproveGroupMember}
            onBanMember={handleBanGroupMember}
          />
        ) : (
          <GroupsView
            locale={locale}
            groups={data.groupSummaries}
            onCreateGroup={handleCreateGroup}
            onJoinGroup={handleJoinGroup}
            onLeaveGroup={handleLeaveGroup}
            onSelectGroup={(id) => setSelectedGroupId(id)}
          />
        ))}

      {subTab === 'SHARING' && (
        <View style={{ gap: 12 }}>
          <DiarySharingView
            locale={locale}
            permissions={data.permissions}
            shareLinks={data.shareLinks}
            lastCreatedToken={lastCreatedToken}
            onCreatePermission={handleCreatePermission}
            onRevokePermission={handleRevokePermission}
            onCreateLink={handleCreateShareLink}
            onRevokeLink={handleRevokeShareLink}
          />
          <Card>
            <Label large>
              {tUiPolish(locale, 'uiPolish.social.shareLookup.title')}
            </Label>
            <Label muted>
              {tUiPolish(locale, 'uiPolish.social.shareLookup.subtitle')}
            </Label>
            {lastCreatedToken ? (
              <Row>
                <Button
                  title={tUiPolish(
                    locale,
                    'uiPolish.social.shareLookup.useLastToken',
                  )}
                  secondary
                  onPress={() => {
                    setShareLookupToken(lastCreatedToken.rawToken);
                    setShareLookupValidationError(null);
                  }}
                />
              </Row>
            ) : null}
            <Field
              label={tUiPolish(
                locale,
                'uiPolish.social.shareLookup.tokenLabel',
              )}
              placeholder={tUiPolish(
                locale,
                'uiPolish.social.shareLookup.tokenPlaceholder',
              )}
              value={shareLookupToken}
              onChangeText={(next) => {
                setShareLookupToken(next);
                setShareLookupValidationError(null);
              }}
            />
            <Field
              label={tUiPolish(locale, 'uiPolish.social.shareLookup.dateLabel')}
              value={shareLookupDate}
              onChangeText={(next) => {
                setShareLookupDate(next);
                setShareLookupValidationError(null);
              }}
            />
            {shareLookupValidationError ? (
              <Text
                accessibilityRole="alert"
                style={{ color: theme.danger, fontSize: 13 }}
              >
                {shareLookupValidationError}
              </Text>
            ) : null}
            <Button
              title={
                shareLookupLoading
                  ? tUiPolish(locale, 'uiPolish.social.shareLookup.loading')
                  : tUiPolish(locale, 'uiPolish.social.shareLookup.loadButton')
              }
              disabled={shareLookupLoading}
              onPress={() => {
                void handleLookupSharedDiary();
              }}
            />
          </Card>
          {sharedDiary || sharedDiaryError ? (
            <FriendDiaryViewer
              locale={locale}
              friendDisplayName={locale === 'fr' ? 'Ami' : 'Friend'}
              sharedDiary={sharedDiary}
              errorCode={sharedDiaryError}
              targetDate={shareLookupDate || todayDate}
              onCopyMeal={handleCopySharedMeal}
            />
          ) : null}
        </View>
      )}

      {subTab === 'LEADERBOARDS' && (
        <View style={{ gap: 12 }}>
          <LeaderboardsView
            locale={locale}
            leaderboard={leaderboard}
            viewerOptedIn={data.privacySettings.leaderboardOptIn}
            onChangeScope={setLeaderboardScope}
            onChangeMetric={setLeaderboardMetric}
            onToggleOptIn={(next) =>
              handleSavePrivacy({ leaderboardOptIn: next })
            }
          />
          <Card>
            <Label large>
              {tUiPolish(locale, 'uiPolish.social.comparison.loaderTitle')}
            </Label>
            <Label muted>
              {tUiPolish(locale, 'uiPolish.social.comparison.loaderSubtitle')}
            </Label>
            {data.following.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Label muted>
                  {tUiPolish(
                    locale,
                    'uiPolish.social.comparison.followingLabel',
                  )}
                </Label>
                <Row>
                  {data.following.map((follow) => {
                    const label = follow.followeeId.slice(0, 8);
                    const selected = selectedPeerId === follow.followeeId;
                    return (
                      <Button
                        key={follow.id}
                        title={label}
                        selected={selected}
                        secondary={!selected}
                        onPress={() => {
                          setSelectedPeerId(follow.followeeId);
                          setPeerDisplayName(label);
                        }}
                      />
                    );
                  })}
                </Row>
              </View>
            ) : (
              <Label muted>
                {tUiPolish(locale, 'uiPolish.social.comparison.noFollowing')}
              </Label>
            )}
            <Field
              label={tUiPolish(
                locale,
                'uiPolish.social.comparison.peerNameLabel',
              )}
              placeholder={tUiPolish(
                locale,
                'uiPolish.social.comparison.peerNamePlaceholder',
              )}
              value={peerDisplayName}
              onChangeText={setPeerDisplayName}
            />
            <Row>
              <Button
                title={tUiPolish(
                  locale,
                  'uiPolish.social.comparison.peerOptInToggle',
                )}
                selected={peerOptIn}
                secondary={!peerOptIn}
                onPress={() => setPeerOptIn((prev) => !prev)}
              />
              <Button
                title={tUiPolish(
                  locale,
                  'uiPolish.social.comparison.compareButton',
                )}
                onPress={handleLoadComparison}
              />
            </Row>
          </Card>
          <UserComparisonView
            locale={locale}
            comparison={comparisonResult}
            errorCode={comparisonError}
          />
        </View>
      )}

      {subTab === 'NOTIFICATIONS' && (
        <NotificationsView
          locale={locale}
          notifications={data.notifications}
          preferences={data.notificationPrefs}
          unreadCount={data.unreadCount}
          onMarkRead={handleMarkNotificationRead}
          onMarkAllRead={handleMarkAllNotificationsRead}
          onSavePreferences={handleSaveNotificationPrefs}
        />
      )}

      {subTab === 'SOCIAL_PROFILE' && (
        <View style={{ gap: 12 }}>
          <SocialProfileView
            locale={locale}
            profile={{
              userId: social.ownerId,
              displayName: locale === 'fr' ? 'Votre profil' : 'Your Profile',
              followingCount: data.following.length,
              followerCount: data.followers.length,
            }}
            isOwnProfile
            privacySettings={data.privacySettings}
            onSavePrivacySettings={handleSavePrivacy}
          />
          <FollowRequestsView
            locale={locale}
            incomingRequests={data.incomingRequests}
            outgoingRequests={data.outgoingRequests}
            onAccept={async (requestId) => {
              await social.graph.respondToFollowRequest({
                requestId,
                action: 'ACCEPTED',
              });
              await invalidateSocial();
            }}
            onDecline={async (requestId) => {
              await social.graph.respondToFollowRequest({
                requestId,
                action: 'DECLINED',
              });
              await invalidateSocial();
            }}
            onCancel={async (requestId) => {
              await social.graph.respondToFollowRequest({
                requestId,
                action: 'CANCELLED',
              });
              await invalidateSocial();
            }}
          />
        </View>
      )}

      {reportTarget ? (
        <ReportModal
          locale={locale}
          visible
          targetType={reportTarget.targetType}
          targetId={reportTarget.targetId}
          targetOwnerId={reportTarget.targetOwnerId}
          onSubmit={handleSubmitReport}
          onClose={() => setReportTarget(null)}
        />
      ) : null}
    </View>
  );
}
