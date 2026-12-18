import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Heading, Sheet } from '../../components/mobile';
import { Button, Field, Label } from '../../components/ui';
import { tSocialFeed, type SocialFeedMessageKey } from '../../i18n/socialFeed';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import type { AuthSyncServices } from '../../services/authSync';
import type { SocialServices } from '../../services/social';
import type {
  DiscoverableProfile,
  ProfileAccessResult,
} from '../../services/profileDiscovery';
import type { FeedItem, FeedScope } from '../../services/socialFeed';
import { usePreferences } from '../../store/preferences';
import { radius } from '../../theme/radius';
import { softShadow } from '../../theme/shadows';
import { spacing } from '../../theme/spacing';
import { iconTile, inset, panel, selectedSurface } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import type { AccountVisibility } from '../../types/authSync';
import { workoutSchema } from '../../types/entities';
import {
  commentSchema,
  type Comment,
  type CommentTargetType,
  type LikeReaction,
  type LikeTargetType,
  type ReportTargetType,
  type SocialVisibility,
} from '../../types/social';
import { DiscoverProfilesView } from './DiscoverProfilesView';
import { PublicProfileSheet } from './PublicProfileSheet';
import { ReportModal, type ReportModalSubmission } from './ReportModal';
import { SocialFeedView, type ShareableWorkoutOption } from './SocialFeedView';

export type FeedDiscoverTab = 'FOLLOWING' | 'DISCOVER';

export interface BoundFeedDiscoverViewProps {
  social: SocialServices;
  authSync: AuthSyncServices;
  initialTab?: FeedDiscoverTab;
}

export interface ConnectedFeedDiscoverViewProps {
  initialTab?: FeedDiscoverTab;
}

export function ConnectedFeedDiscoverView({
  initialTab = 'FOLLOWING',
}: ConnectedFeedDiscoverViewProps) {
  const { social, authSync } = useServices();
  return (
    <BoundFeedDiscoverView
      social={social}
      authSync={authSync}
      initialTab={initialTab}
    />
  );
}

export function BoundFeedDiscoverView({
  social,
  authSync,
  initialTab = 'FOLLOWING',
}: BoundFeedDiscoverViewProps) {
  const locale = usePreferences((s) => s.locale);
  const tNav = useTranslation();
  const c = useTheme();
  const queryClient = useQueryClient();

  const t = useCallback(
    (key: SocialFeedMessageKey, params?: Record<string, string | number>) =>
      tSocialFeed(locale, key, params),
    [locale],
  );

  const [activeTab, setActiveTab] = useState<FeedDiscoverTab>(initialTab);
  const [feedScope, setFeedScope] = useState<FeedScope>('FOLLOWING');
  const [discoverQuery, setDiscoverQuery] = useState('');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const [inspectedUserId, setInspectedUserId] = useState<string | null>(null);
  const [inspectedFallback, setInspectedFallback] = useState<{
    displayName?: string;
    username?: string;
    accountVisibility?: AccountVisibility;
  } | null>(null);

  const [visibilitySheetOpen, setVisibilitySheetOpen] = useState(false);
  const [draftVisibility, setDraftVisibility] =
    useState<AccountVisibility>('PRIVATE');
  const [draftBio, setDraftBio] = useState('');
  const [visibilitySaving, setVisibilitySaving] = useState(false);
  const [visibilityError, setVisibilityError] = useState<string | null>(null);

  const [reportTarget, setReportTarget] = useState<{
    targetType: ReportTargetType;
    targetId: string;
    targetOwnerId?: string | null;
  } | null>(null);

  const isLocalMode = !social.isRemoteDiscoveryConnected;

  const invalidateAll = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ['feed-discover', social.ownerId],
    });
    await queryClient.invalidateQueries({
      queryKey: ['social', social.ownerId],
    });
    await queryClient.invalidateQueries({
      queryKey: ['authSync', authSync.ownerId],
    });
  }, [authSync.ownerId, queryClient, social.ownerId]);

  const feedQuery = useQuery({
    queryKey: ['feed-discover', social.ownerId, 'feed', feedScope],
    queryFn: async () => {
      const [
        privacySettings,
        ownProfile,
        following,
        blockedRelations,
        blockedByViewer,
        localFeedItems,
        remoteFeedPage,
        localProfiles,
        finishedRows,
      ] = await Promise.all([
        social.graph.getPrivacySettings(),
        authSync.getUserProfile(),
        social.graph.listFollowing(),
        social.graph.listAllBlockedRelations(),
        social.graph.listBlockedUserIds(),
        social.feed.listVisible({ scope: feedScope }),
        social.discovery
          .listRemoteFeed(feedScope, 30)
          .catch(() => ({ items: [], authorNames: {}, authorVisibility: {} })),
        social.repo.list('user_profiles'),
        social.db.all<{ payload: string }>(
          `SELECT payload FROM workouts
           WHERE owner_id = ? AND status = 'FINISHED'
           ORDER BY rowid`,
          [social.ownerId],
        ),
      ]);

      const blockedSet = new Set(blockedRelations);
      const authorNames: Record<string, string> = {
        ...remoteFeedPage.authorNames,
      };
      const authorVisibility: Record<string, AccountVisibility> = {
        ...remoteFeedPage.authorVisibility,
      };

      for (const profile of localProfiles) {
        if (profile.deletedAt) continue;
        const resolved =
          profile.displayName?.trim() ||
          (profile.username ? `@${profile.username}` : '');
        if (resolved) authorNames[profile.ownerId] = resolved;
        authorVisibility[profile.ownerId] =
          profile.accountVisibility ?? 'PRIVATE';
      }

      const ownName =
        ownProfile?.displayName?.trim() ||
        (ownProfile?.username ? `@${ownProfile.username}` : '') ||
        (locale === 'fr' ? 'Vous' : 'You');
      authorNames[social.ownerId] = ownName;

      const ownVisibility: AccountVisibility =
        ownProfile?.accountVisibility ??
        privacySettings.accountVisibility ??
        'PRIVATE';
      authorVisibility[social.ownerId] = ownVisibility;

      // Merge remote & local feed items deduplicated by kind:id, respecting blocks.
      const mergedMap = new Map<string, FeedItem>();
      for (const item of remoteFeedPage.items) {
        if (blockedSet.has(item.authorId)) continue;
        mergedMap.set(`${item.kind}:${item.id}`, item);
      }
      for (const item of localFeedItems) {
        if (blockedSet.has(item.authorId)) continue;
        mergedMap.set(`${item.kind}:${item.id}`, item);
      }
      const feedItems = [...mergedMap.values()].sort(
        (a, b) =>
          b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
      );

      // Load local comments for visible feed items in one batched query.
      const commentsByTarget: Record<string, Comment[]> = {};
      if (feedItems.length > 0) {
        const targetIds: string[] = [];
        const validKeys = new Set<string>();
        for (const item of feedItems) {
          const targetType: CommentTargetType =
            item.kind === 'WORKOUT_POST' ? 'WORKOUT_POST' : 'POST';
          const targetId =
            item.kind === 'WORKOUT_POST' ? item.workoutPost.id : item.post.id;
          const key = `${targetType}:${targetId}`;
          commentsByTarget[key] = [];
          validKeys.add(key);
          targetIds.push(targetId);
        }
        const uniqueTargetIds = [...new Set(targetIds)];
        for (let i = 0; i < uniqueTargetIds.length; i += 200) {
          const chunk = uniqueTargetIds.slice(i, i + 200);
          const placeholders = chunk.map(() => '?').join(',');
          const rows = await social.db.all<{ payload: string }>(
            `SELECT payload FROM comments
             WHERE owner_id = ? AND target_id IN (${placeholders})
             ORDER BY rowid`,
            [social.ownerId, ...chunk],
          );
          for (const row of rows) {
            const parsed = commentSchema.safeParse(JSON.parse(row.payload));
            if (!parsed.success || parsed.data.deletedAt) continue;
            if (blockedSet.has(parsed.data.authorId)) continue;
            const key = `${parsed.data.targetType}:${parsed.data.targetId}`;
            if (validKeys.has(key)) {
              commentsByTarget[key]!.push(parsed.data);
            }
          }
        }
      }

      const shareableWorkouts: ShareableWorkoutOption[] = finishedRows
        .map((row) => workoutSchema.parse(JSON.parse(row.payload)))
        .slice(-10)
        .reverse()
        .map((w) => ({
          id: w.id,
          title: w.title,
          finishedAt: w.finishedAt ?? w.updatedAt,
        }));

      return {
        ownVisibility,
        ownBio: ownProfile?.bio ?? '',
        followingIds: following.map((f) => f.followeeId),
        blockedByViewerIds: blockedByViewer,
        feedItems,
        authorNames,
        authorVisibility,
        commentsByTarget,
        shareableWorkouts,
      };
    },
  });

  const discoverQueryResult = useQuery({
    queryKey: [
      'feed-discover',
      social.ownerId,
      'discover',
      discoverQuery.trim().toLowerCase(),
    ],
    enabled: activeTab === 'DISCOVER',
    queryFn: () =>
      social.discovery.discoverPublicProfiles({
        query: discoverQuery,
        limit: 30,
      }),
  });

  const profileDetailQuery = useQuery<ProfileAccessResult | null>({
    queryKey: ['feed-discover', social.ownerId, 'profile', inspectedUserId],
    enabled: inspectedUserId !== null,
    queryFn: async () => {
      if (!inspectedUserId) return null;
      return social.discovery.getProfileDetail(inspectedUserId, {
        localFeedItems: feedQuery.data?.feedItems ?? [],
        knownFallback: inspectedFallback ?? undefined,
      });
    },
  });

  const followingIdSet = useMemo(
    () => new Set(feedQuery.data?.followingIds ?? []),
    [feedQuery.data?.followingIds],
  );

  const blockedByViewerSet = useMemo(
    () => new Set(feedQuery.data?.blockedByViewerIds ?? []),
    [feedQuery.data?.blockedByViewerIds],
  );

  const ownVisibility: AccountVisibility =
    feedQuery.data?.ownVisibility ?? 'PRIVATE';

  const openVisibilitySheet = useCallback(() => {
    setDraftVisibility(ownVisibility);
    setDraftBio(feedQuery.data?.ownBio ?? '');
    setVisibilityError(null);
    setVisibilitySheetOpen(true);
  }, [feedQuery.data?.ownBio, ownVisibility]);

  const handleSaveVisibility = useCallback(async () => {
    if (visibilitySaving) return;
    setVisibilitySaving(true);
    setVisibilityError(null);
    try {
      const trimmedBio = draftBio.trim();
      await social.graph.savePrivacySettings({
        accountVisibility: draftVisibility,
      });
      await authSync.updateUserProfile({
        accountVisibility: draftVisibility,
        bio: trimmedBio.length > 0 ? trimmedBio : null,
      });
      if (authSync.isCloudConfigured()) {
        void authSync.syncNow().catch(() => {});
      }
      await invalidateAll();
      setVisibilitySheetOpen(false);
    } catch {
      setVisibilityError(t('socialFeed.profile.actionError'));
    } finally {
      setVisibilitySaving(false);
    }
  }, [
    authSync,
    draftBio,
    draftVisibility,
    invalidateAll,
    social.graph,
    t,
    visibilitySaving,
  ]);

  const handleFollowUser = useCallback(
    async (targetUserId: string) => {
      setBusyUserId(targetUserId);
      try {
        await social.graph.follow({ followeeId: targetUserId });
        if (authSync.isCloudConfigured()) {
          void authSync.syncNow().catch(() => {});
        }
        await invalidateAll();
      } finally {
        setBusyUserId(null);
      }
    },
    [authSync, invalidateAll, social.graph],
  );

  const handleUnfollowUser = useCallback(
    async (targetUserId: string) => {
      setBusyUserId(targetUserId);
      try {
        await social.graph.unfollow({ followeeId: targetUserId });
        if (authSync.isCloudConfigured()) {
          void authSync.syncNow().catch(() => {});
        }
        await invalidateAll();
      } finally {
        setBusyUserId(null);
      }
    },
    [authSync, invalidateAll, social.graph],
  );

  const handleBlockUser = useCallback(
    async (targetUserId: string) => {
      setBusyUserId(targetUserId);
      try {
        await social.graph.block({ blockedId: targetUserId });
        if (authSync.isCloudConfigured()) {
          void authSync.syncNow().catch(() => {});
        }
        await invalidateAll();
        setInspectedUserId(null);
      } finally {
        setBusyUserId(null);
      }
    },
    [authSync, invalidateAll, social.graph],
  );

  const handleUnblockUser = useCallback(
    async (targetUserId: string) => {
      setBusyUserId(targetUserId);
      try {
        await social.graph.unblock({ blockedId: targetUserId });
        if (authSync.isCloudConfigured()) {
          void authSync.syncNow().catch(() => {});
        }
        await invalidateAll();
      } finally {
        setBusyUserId(null);
      }
    },
    [authSync, invalidateAll, social.graph],
  );

  const handleToggleFollowFromDiscover = useCallback(
    (profile: DiscoverableProfile, isFollowing: boolean) => {
      if (isFollowing) {
        void handleUnfollowUser(profile.userId);
      } else {
        void handleFollowUser(profile.userId);
      }
    },
    [handleFollowUser, handleUnfollowUser],
  );

  const handleInspectProfile = useCallback(
    (
      userId: string,
      fallback?: {
        displayName?: string;
        username?: string;
        accountVisibility?: AccountVisibility;
      },
    ) => {
      setInspectedFallback(fallback ?? null);
      setInspectedUserId(userId);
    },
    [],
  );

  const handlePressAuthor = useCallback(
    (authorId: string) => {
      const data = feedQuery.data;
      handleInspectProfile(authorId, {
        displayName: data?.authorNames[authorId],
        accountVisibility: data?.authorVisibility[authorId],
      });
    },
    [feedQuery.data, handleInspectProfile],
  );

  const handleCreatePost = useCallback(
    async (input: { body: string; visibility: SocialVisibility }) => {
      await social.feed.createPost(input);
      if (authSync.isCloudConfigured()) {
        void authSync.syncNow().catch(() => {});
      }
      await invalidateAll();
    },
    [authSync, invalidateAll, social.feed],
  );

  const handlePublishWorkout = useCallback(
    async (input: {
      workoutId: string;
      visibility: SocialVisibility;
      caption?: string;
      hideWeights: boolean;
    }) => {
      await social.feed.publishWorkoutPost(input);
      if (authSync.isCloudConfigured()) {
        void authSync.syncNow().catch(() => {});
      }
      await invalidateAll();
    },
    [authSync, invalidateAll, social.feed],
  );

  const handleToggleLike = useCallback(
    async (input: {
      targetType: LikeTargetType;
      targetId: string;
      reaction?: LikeReaction;
    }) => {
      const result = await social.feed.toggleLike(input);
      await invalidateAll();
      return {
        liked: result.liked,
        likeCount: result.likeCount,
        reaction: result.reaction,
      };
    },
    [invalidateAll, social.feed],
  );

  const handleAddComment = useCallback(
    async (input: {
      targetType: CommentTargetType;
      targetId: string;
      body: string;
    }) => {
      await social.feed.addComment(input);
      await invalidateAll();
    },
    [invalidateAll, social.feed],
  );

  const handleDeletePost = useCallback(
    async (input: { postId: string; targetType: 'POST' | 'WORKOUT_POST' }) => {
      await social.feed.deletePost(input.postId, input.targetType);
      await invalidateAll();
    },
    [invalidateAll, social.feed],
  );

  const handleSubmitReport = useCallback(
    async (submission: ReportModalSubmission) => {
      await social.feed.submitReport(submission);
      await invalidateAll();
    },
    [invalidateAll, social.feed],
  );

  return (
    <View testID="feed-discover-screen" style={styles.root}>
      <Heading
        title={tNav('feedNav')}
        testID="feed-screen-heading"
        action={
          <Pressable
            testID="feed-account-visibility-pill"
            accessibilityRole="button"
            accessibilityLabel={t('socialFeed.accountVisibility.title')}
            onPress={openVisibilitySheet}
            style={({ pressed }) => [
              styles.visibilityPill,
              ownVisibility === 'PUBLIC' ? selectedSurface(c) : panel(c),
              { opacity: pressed ? 0.78 : 1 },
            ]}
          >
            <Icon
              name={ownVisibility === 'PUBLIC' ? 'globe' : 'lock'}
              size={14}
              color={ownVisibility === 'PUBLIC' ? c.accent : c.muted}
            />
            <Text
              style={[
                styles.visibilityPillText,
                { color: ownVisibility === 'PUBLIC' ? c.accent : c.text },
              ]}
            >
              {ownVisibility === 'PUBLIC'
                ? t('socialFeed.accountVisibility.publicBadge')
                : t('socialFeed.accountVisibility.privateBadge')}
            </Text>
          </Pressable>
        }
      />

      {/* Cime segmented control: Abonnements vs Découvrir */}
      <View style={[panel(c), styles.segmentBar]}>
        {(
          [
            {
              key: 'FOLLOWING',
              label: t('socialFeed.tab.following'),
              icon: 'users' as const,
            },
            {
              key: 'DISCOVER',
              label: t('socialFeed.tab.discover'),
              icon: 'globe' as const,
            },
          ] as const
        ).map((tab) => {
          const selected = activeTab === tab.key;
          return (
            <Pressable
              key={tab.key}
              testID={`feed-tab-${tab.key.toLowerCase()}`}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={tab.label}
              onPress={() => setActiveTab(tab.key)}
              style={({ pressed }) => [
                styles.segmentItem,
                selected ? [selectedSurface(c), softShadow(c)] : null,
                { opacity: pressed ? 0.78 : 1 },
              ]}
            >
              <Icon
                name={tab.icon}
                size={16}
                color={selected ? c.accent : c.muted}
              />
              <Text
                style={[
                  styles.segmentLabel,
                  { color: selected ? c.accent : c.muted },
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {activeTab === 'FOLLOWING' ? (
        feedQuery.data ? (
          <SocialFeedView
            locale={locale}
            viewerId={social.ownerId}
            scope={feedScope}
            items={feedQuery.data.feedItems}
            authorNames={feedQuery.data.authorNames}
            commentsByTarget={feedQuery.data.commentsByTarget}
            shareableWorkouts={feedQuery.data.shareableWorkouts}
            isLocalMode={isLocalMode}
            onChangeScope={setFeedScope}
            onCreatePost={handleCreatePost}
            onPublishWorkout={handlePublishWorkout}
            onToggleLike={handleToggleLike}
            onAddComment={handleAddComment}
            onDeletePost={handleDeletePost}
            onOpenReport={(target) => setReportTarget(target)}
            onPressAuthor={handlePressAuthor}
          />
        ) : (
          <View style={[panel(c), styles.loadingBox]}>
            <Label muted>{tNav('loading')}</Label>
          </View>
        )
      ) : (
        <DiscoverProfilesView
          locale={locale}
          query={discoverQuery}
          profiles={discoverQueryResult.data ?? []}
          followingIds={followingIdSet}
          ownVisibility={ownVisibility}
          loading={discoverQueryResult.isPending}
          busyUserId={busyUserId}
          onChangeQuery={setDiscoverQuery}
          onSelectProfile={(profile) =>
            handleInspectProfile(profile.userId, {
              displayName: profile.displayName,
              username: profile.username,
              accountVisibility: profile.accountVisibility,
            })
          }
          onToggleFollow={handleToggleFollowFromDiscover}
          onOpenVisibilitySettings={openVisibilitySheet}
        />
      )}

      <PublicProfileSheet
        visible={inspectedUserId !== null}
        locale={locale}
        detail={profileDetailQuery.data ?? null}
        loading={profileDetailQuery.isPending}
        isFollowing={
          inspectedUserId !== null && followingIdSet.has(inspectedUserId)
        }
        isBlockedByViewer={
          inspectedUserId !== null && blockedByViewerSet.has(inspectedUserId)
        }
        busy={busyUserId !== null}
        onClose={() => {
          setInspectedUserId(null);
          setInspectedFallback(null);
        }}
        onFollow={handleFollowUser}
        onUnfollow={handleUnfollowUser}
        onBlock={handleBlockUser}
        onUnblock={handleUnblockUser}
        onReport={(userId) => {
          setInspectedUserId(null);
          setReportTarget({
            targetType: 'USER',
            targetId: userId,
            targetOwnerId: userId,
          });
        }}
      />

      <Sheet
        visible={visibilitySheetOpen}
        title={t('socialFeed.accountVisibility.title')}
        onClose={() => {
          if (!visibilitySaving) setVisibilitySheetOpen(false);
        }}
      >
        <View style={styles.visibilitySheetBody}>
          {(
            [
              {
                value: 'PRIVATE' as const,
                icon: 'lock' as const,
                title: t('socialFeed.accountVisibility.privateLabel'),
                hint: t('socialFeed.accountVisibility.privateHint'),
              },
              {
                value: 'PUBLIC' as const,
                icon: 'globe' as const,
                title: t('socialFeed.accountVisibility.publicLabel'),
                hint: t('socialFeed.accountVisibility.publicHint'),
              },
            ] as const
          ).map((option) => {
            const selected = draftVisibility === option.value;
            return (
              <Pressable
                key={option.value}
                testID={`account-visibility-option-${option.value.toLowerCase()}`}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={option.title}
                disabled={visibilitySaving}
                onPress={() => setDraftVisibility(option.value)}
                style={({ pressed }) => [
                  styles.visibilityOption,
                  selected ? selectedSurface(c) : inset(c),
                  { opacity: pressed ? 0.8 : 1 },
                ]}
              >
                <View style={iconTile(c, 40)}>
                  <Icon
                    name={option.icon}
                    size={19}
                    color={selected ? c.accent : c.muted}
                  />
                </View>
                <View style={styles.visibilityOptionCopy}>
                  <Text
                    style={[styles.visibilityOptionTitle, { color: c.text }]}
                  >
                    {option.title}
                  </Text>
                  <Text
                    style={[styles.visibilityOptionHint, { color: c.muted }]}
                  >
                    {option.hint}
                  </Text>
                </View>
                {selected ? (
                  <Icon name="check" size={18} color={c.accent} />
                ) : null}
              </Pressable>
            );
          })}

          {draftVisibility === 'PUBLIC' ? (
            <Field
              testID="account-visibility-bio-input"
              label={t('socialFeed.accountVisibility.bioLabel')}
              placeholder={t('socialFeed.accountVisibility.bioPlaceholder')}
              value={draftBio}
              onChangeText={(next) => setDraftBio(next.slice(0, 240))}
              multiline
              editable={!visibilitySaving}
            />
          ) : null}

          {visibilityError ? (
            <Text
              accessibilityRole="alert"
              style={[styles.errorText, { color: c.danger }]}
            >
              {visibilityError}
            </Text>
          ) : null}

          <Button
            testID="account-visibility-save"
            disabled={visibilitySaving}
            title={t('socialFeed.accountVisibility.save')}
            onPress={() => {
              void handleSaveVisibility();
            }}
          />
        </View>
      </Sheet>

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

const styles = StyleSheet.create({
  root: {
    gap: 14,
  },
  visibilityPill: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  visibilityPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  segmentBar: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
    borderRadius: radius.pill,
  },
  segmentItem: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
  },
  segmentLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
  loadingBox: {
    padding: spacing.xl,
    alignItems: 'center',
  },
  visibilitySheetBody: {
    gap: 12,
  },
  visibilityOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.md,
  },
  visibilityOptionCopy: {
    flex: 1,
    gap: 3,
  },
  visibilityOptionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  visibilityOptionHint: {
    fontSize: 12,
    lineHeight: 17,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
