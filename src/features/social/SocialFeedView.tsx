import React, {
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import type { IconName } from '../../theme/icons';
import { EmptyArtwork } from '../../components/EmptyArtwork';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { VirtualList } from '../../components/VirtualList';
import { tSocialFeed, type SocialFeedMessageKey } from '../../i18n/socialFeed';
import { tUiPolish, type UiPolishKey } from '../../i18n/uiPolish';
import {
  applyOptimisticLikeToggle,
  commitOptimisticLikeToggle,
  createOptimisticLikeEntry,
  makeLikeTargetKey,
  rollbackOptimisticLikeToggle,
  type FeedItem,
  type FeedScope,
  type OptimisticLikeEntry,
  type OptimisticLikeState,
} from '../../services/socialFeed';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { selectedSurface } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import {
  likeReactions,
  socialVisibilities,
  type Comment,
  type CommentTargetType,
  type LikeReaction,
  type LikeTargetType,
  type ReportTargetType,
  type SocialVisibility,
} from '../../types/social';
import { DomainError } from '../../utils/errors';

export interface ShareableWorkoutOption {
  id: string;
  title: string;
  finishedAt: string;
  durationMinutes?: number;
  totalVolumeKg?: number;
  totalSets?: number;
  exerciseCount?: number;
}

export interface LikeToggleHandlerResult {
  liked: boolean;
  likeCount: number;
  reaction?: LikeReaction | null;
}

export interface SocialFeedViewProps {
  locale: 'fr' | 'en';
  viewerId: string;
  scope: FeedScope;
  items: readonly FeedItem[];
  authorNames?: Record<string, string>;
  commentsByTarget?: Record<string, readonly Comment[]>;
  shareableWorkouts?: readonly ShareableWorkoutOption[];
  isLocalMode?: boolean;
  isSubmitting?: boolean;
  onChangeScope(scope: FeedScope): void;
  onCreatePost?(input: {
    body: string;
    visibility: SocialVisibility;
  }): Promise<void> | void;
  onPublishWorkout?(input: {
    workoutId: string;
    visibility: SocialVisibility;
    caption?: string;
    hideWeights: boolean;
  }): Promise<void> | void;
  onToggleLike(input: {
    targetType: LikeTargetType;
    targetId: string;
    reaction?: LikeReaction;
  }): Promise<LikeToggleHandlerResult | void> | LikeToggleHandlerResult | void;
  onAddComment?(input: {
    targetType: CommentTargetType;
    targetId: string;
    body: string;
  }): Promise<void> | void;
  onDeletePost?(input: {
    postId: string;
    targetType: 'POST' | 'WORKOUT_POST';
  }): Promise<void> | void;
  onOpenReport?(input: {
    targetType: ReportTargetType;
    targetId: string;
    targetOwnerId?: string | null;
  }): void;
  onPressAuthor?(authorId: string): void;
}

const FEED_SCOPES: readonly FeedScope[] = ['FOLLOWING', 'COMMUNITY', 'MINE'];

const SCOPE_LABEL_KEYS: Record<FeedScope, SocialFeedMessageKey> = {
  FOLLOWING: 'socialFeed.scope.FOLLOWING',
  COMMUNITY: 'socialFeed.scope.COMMUNITY',
  MINE: 'socialFeed.scope.MINE',
};

const EMPTY_LABEL_KEYS: Record<FeedScope, SocialFeedMessageKey> = {
  FOLLOWING: 'socialFeed.empty.FOLLOWING',
  COMMUNITY: 'socialFeed.empty.COMMUNITY',
  MINE: 'socialFeed.empty.MINE',
};

const VISIBILITY_LABEL_KEYS: Record<SocialVisibility, SocialFeedMessageKey> = {
  PRIVATE: 'socialFeed.visibility.PRIVATE',
  FRIENDS: 'socialFeed.visibility.FRIENDS',
  PUBLIC: 'socialFeed.visibility.PUBLIC',
};

const REACTION_LABEL_KEYS: Record<LikeReaction, UiPolishKey> = {
  LIKE: 'uiPolish.social.reaction.LIKE',
  FIRE: 'uiPolish.social.reaction.FIRE',
  CLAP: 'uiPolish.social.reaction.CLAP',
  STRONG: 'uiPolish.social.reaction.STRONG',
};

const REACTION_ICONS: Record<LikeReaction, IconName> = {
  LIKE: 'thumbs-up',
  FIRE: 'flame',
  CLAP: 'clap',
  STRONG: 'flex',
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveAuthorName(
  authorId: string,
  fallback: string,
  authorNames?: Record<string, string>,
): string {
  const known = authorNames?.[authorId]?.trim();
  if (known) return known;
  return UUID_PATTERN.test(authorId) ? fallback : authorId;
}

const EMPTY_COMMENTS: readonly Comment[] = [];

const feedItemKeyExtractor = (item: FeedItem) =>
  makeLikeTargetKey(item.kind === 'POST' ? 'POST' : 'WORKOUT_POST', item.id);

function FeedItemSeparator() {
  return <View style={styles.feedSeparator} />;
}

function getBaseLikeEntry(item: FeedItem): OptimisticLikeEntry {
  return createOptimisticLikeEntry({
    liked: item.likedByViewer,
    count: item.likeCount,
    reaction: item.viewerReaction,
  });
}

interface FeedPostCardProps {
  item: FeedItem;
  targetKey: string;
  locale: 'fr' | 'en';
  isOwn: boolean;
  authorLabel: string;
  authorNames?: Record<string, string>;
  optimisticLike?: OptimisticLikeEntry;
  commentsExpanded: boolean;
  itemComments: readonly Comment[];
  commentDraft: string;
  commentError?: string;
  isPendingDelete: boolean;
  deleteError: string | null;
  busy: boolean;
  canDelete: boolean;
  canReport: boolean;
  canComment: boolean;
  onReact: (item: FeedItem, reaction: LikeReaction) => void;
  onToggleComments: (targetKey: string) => void;
  onRequestDelete: (targetKey: string) => void;
  onConfirmDelete: (item: FeedItem) => void;
  onCancelDelete: () => void;
  onReport: (item: FeedItem) => void;
  onChangeCommentDraft: (targetKey: string, value: string) => void;
  onSubmitComment: (item: FeedItem) => void;
  onPressAuthor?: (authorId: string) => void;
}

const FeedPostCard = memo(function FeedPostCard({
  item,
  targetKey,
  locale,
  isOwn,
  authorLabel,
  authorNames,
  optimisticLike,
  commentsExpanded,
  itemComments,
  commentDraft,
  commentError,
  isPendingDelete,
  deleteError,
  busy,
  canDelete,
  canReport,
  canComment,
  onReact,
  onToggleComments,
  onRequestDelete,
  onConfirmDelete,
  onCancelDelete,
  onReport,
  onChangeCommentDraft,
  onSubmitComment,
  onPressAuthor,
}: FeedPostCardProps) {
  const theme = useTheme();
  const t = (
    key: SocialFeedMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialFeed(locale, key, params);

  const likeEntry = optimisticLike ?? getBaseLikeEntry(item);
  const reactionSummary = likeEntry.liked
    ? t('socialFeed.like.activeAction', { count: likeEntry.count })
    : t('socialFeed.like.count', { count: likeEntry.count });

  return (
    <Card>
      <View style={styles.cardHeader}>
        {onPressAuthor ? (
          <Pressable
            testID={`feed-author-${item.id}`}
            accessibilityRole="button"
            accessibilityLabel={authorLabel}
            onPress={() => onPressAuthor(item.authorId)}
            style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
          >
            <Text style={[styles.authorName, { color: theme.accent }]}>
              {authorLabel}
            </Text>
          </Pressable>
        ) : (
          <Text style={[styles.authorName, { color: theme.text }]}>
            {authorLabel}
          </Text>
        )}
        <Text style={[styles.metaText, { color: theme.muted }]}>
          {`${t(
            item.kind === 'WORKOUT_POST'
              ? 'socialFeed.card.workoutBadge'
              : 'socialFeed.card.postBadge',
          )} · ${t(VISIBILITY_LABEL_KEYS[item.visibility])}`}
        </Text>
      </View>

      {item.kind === 'POST' ? (
        <Label>{item.post.body}</Label>
      ) : (
        <View style={styles.workoutBody}>
          <Text style={[styles.workoutTitle, { color: theme.text }]}>
            {item.workoutPost.title}
          </Text>
          {item.workoutPost.caption ? (
            <Label>{item.workoutPost.caption}</Label>
          ) : null}
          <Row>
            {item.workoutPost.summary.durationMinutes !== undefined ? (
              <Text style={[styles.metricBadge, { color: theme.text }]}>
                {t('socialFeed.card.duration', {
                  minutes: item.workoutPost.summary.durationMinutes,
                })}
              </Text>
            ) : null}
            {item.workoutPost.summary.totalSets !== undefined ? (
              <Text style={[styles.metricBadge, { color: theme.text }]}>
                {t('socialFeed.card.sets', {
                  count: item.workoutPost.summary.totalSets,
                })}
              </Text>
            ) : null}
            {item.workoutPost.summary.exerciseCount !== undefined ? (
              <Text style={[styles.metricBadge, { color: theme.text }]}>
                {t('socialFeed.card.exercises', {
                  count: item.workoutPost.summary.exerciseCount,
                })}
              </Text>
            ) : null}
            {item.workoutPost.summary.prCount !== undefined &&
            item.workoutPost.summary.prCount > 0 ? (
              <Text style={[styles.metricBadge, { color: theme.accent }]}>
                {t('socialFeed.card.prs', {
                  count: item.workoutPost.summary.prCount,
                })}
              </Text>
            ) : null}
            {item.workoutPost.hideWeights ? (
              <Text style={[styles.metricBadge, { color: theme.muted }]}>
                {t('socialFeed.card.weightsHidden')}
              </Text>
            ) : item.workoutPost.summary.totalVolumeKg !== undefined ? (
              <Text style={[styles.metricBadge, { color: theme.text }]}>
                {t('socialFeed.card.volume', {
                  kg: item.workoutPost.summary.totalVolumeKg,
                })}
              </Text>
            ) : null}
          </Row>
        </View>
      )}

      {likeEntry.error ? (
        <Text
          accessibilityRole="alert"
          style={[styles.errorText, { color: theme.danger }]}
        >
          {likeEntry.error}
        </Text>
      ) : null}

      <Row>
        {likeReactions.map((reaction) => {
          const reactionLabel = tUiPolish(
            locale,
            REACTION_LABEL_KEYS[reaction],
          );
          const isActiveReaction =
            likeEntry.liked && likeEntry.reaction === reaction;
          return (
            <Pressable
              key={`${targetKey}-reaction-${reaction}`}
              testID={`reaction-${reaction}-${item.id}`}
              accessibilityRole="button"
              accessibilityLabel={tUiPolish(
                locale,
                'uiPolish.social.reaction.aria',
                { reaction: reactionLabel },
              )}
              accessibilityState={{
                selected: isActiveReaction,
                disabled: likeEntry.pending,
              }}
              disabled={likeEntry.pending}
              onPress={() => onReact(item, reaction)}
              style={[
                styles.reactionChip,
                isActiveReaction
                  ? selectedSurface(theme)
                  : {
                      backgroundColor: theme.raised,
                      borderColor: theme.edge,
                    },
                { opacity: likeEntry.pending ? 0.5 : 1 },
              ]}
            >
              <Icon
                name={REACTION_ICONS[reaction]}
                size={18}
                color={theme.accent}
              />
              <Text
                style={[
                  styles.chipText,
                  {
                    color: isActiveReaction ? theme.accent : theme.text,
                  },
                ]}
              >
                {reactionLabel}
              </Text>
            </Pressable>
          );
        })}
        <Text
          testID={`reaction-count-${item.id}`}
          style={[
            styles.metaText,
            { color: likeEntry.liked ? theme.accent : theme.muted },
          ]}
        >
          {reactionSummary}
        </Text>
      </Row>

      <Row>
        <Button
          title={t('socialFeed.comments.toggle', {
            count: Math.max(item.commentCount, itemComments.length),
          })}
          secondary
          onPress={() => onToggleComments(targetKey)}
        />
        {isOwn && canDelete && !isPendingDelete ? (
          <Button
            title={t('socialFeed.card.delete')}
            secondary
            disabled={busy}
            onPress={() => onRequestDelete(targetKey)}
          />
        ) : null}
        {!isOwn && canReport ? (
          <Button
            title={t('socialFeed.card.report')}
            secondary
            onPress={() => onReport(item)}
          />
        ) : null}
      </Row>

      {isOwn && canDelete && isPendingDelete ? (
        <View
          style={[
            styles.errorBanner,
            {
              borderColor: theme.danger,
              backgroundColor: theme.raised,
              gap: spacing.sm,
            },
          ]}
        >
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {t('socialFeed.card.deleteConfirmPrompt')}
          </Text>
          {deleteError ? (
            <Text
              accessibilityRole="alert"
              style={[styles.errorText, { color: theme.danger }]}
            >
              {deleteError}
            </Text>
          ) : null}
          <Row>
            <Button
              title={t('socialFeed.card.deleteConfirm')}
              disabled={busy}
              onPress={() => onConfirmDelete(item)}
            />
            <Button
              title={t('socialFeed.card.deleteCancel')}
              secondary
              disabled={busy}
              onPress={onCancelDelete}
            />
          </Row>
        </View>
      ) : null}

      {commentsExpanded ? (
        <View
          style={[
            styles.commentsBox,
            {
              backgroundColor: theme.raised,
              borderColor: theme.border,
            },
          ]}
        >
          {itemComments.length === 0 ? (
            <Label muted>{t('socialFeed.comments.empty')}</Label>
          ) : (
            itemComments.map((comment) => (
              <View key={comment.id} style={styles.commentRow}>
                <Text style={[styles.commentAuthor, { color: theme.text }]}>
                  {resolveAuthorName(
                    comment.authorId,
                    t('socialFeed.author.fallback'),
                    authorNames,
                  )}
                </Text>
                <Text style={[styles.commentBody, { color: theme.text }]}>
                  {comment.body}
                </Text>
              </View>
            ))
          )}

          {canComment ? (
            <View style={styles.commentComposer}>
              <Field
                label={t('socialFeed.comments.inputLabel')}
                placeholder={t('socialFeed.comments.inputPlaceholder')}
                value={commentDraft}
                onChangeText={(val) => onChangeCommentDraft(targetKey, val)}
                editable={!busy}
              />
              {commentError ? (
                <Text
                  accessibilityRole="alert"
                  style={[styles.errorText, { color: theme.danger }]}
                >
                  {commentError}
                </Text>
              ) : null}
              <Button
                title={t('socialFeed.comments.submit')}
                disabled={busy}
                onPress={() => onSubmitComment(item)}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
});

export function SocialFeedView({
  locale,
  viewerId,
  scope,
  items,
  authorNames,
  commentsByTarget = {},
  shareableWorkouts = [],
  isLocalMode = true,
  isSubmitting = false,
  onChangeScope,
  onCreatePost,
  onPublishWorkout,
  onToggleLike,
  onAddComment,
  onDeletePost,
  onOpenReport,
  onPressAuthor,
}: SocialFeedViewProps) {
  const theme = useTheme();
  const t = (
    key: SocialFeedMessageKey,
    params?: Record<string, string | number>,
  ) => tSocialFeed(locale, key, params);

  // Optimistic like map keyed by `${targetType}:${targetId}` (§223)
  const [optimisticLikes, setOptimisticLikes] = useState<OptimisticLikeState>(
    {},
  );
  const [likeBannerError, setLikeBannerError] = useState<string | null>(null);

  // Collapsible composer mode (collapsed by default so the feed stays immediately visible)
  const [activeComposer, setActiveComposer] = useState<
    'NONE' | 'WORKOUT' | 'POST'
  >('NONE');

  // Two-step post deletion confirmation
  const [pendingDeleteKey, setPendingDeleteKey] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Post composer state (§143)
  const [postBody, setPostBody] = useState('');
  const [postVisibility, setPostVisibility] =
    useState<SocialVisibility>('FRIENDS');
  const [postError, setPostError] = useState<string | null>(null);

  // Workout share state (§139)
  const [selectedWorkoutId, setSelectedWorkoutId] = useState<string>(
    shareableWorkouts[0]?.id ?? '',
  );
  const [workoutVisibility, setWorkoutVisibility] =
    useState<SocialVisibility>('FRIENDS');
  const [workoutCaption, setWorkoutCaption] = useState('');
  const [hideWeights, setHideWeights] = useState(false);
  const [workoutShareError, setWorkoutShareError] = useState<string | null>(
    null,
  );

  // Comments expansion & drafts
  const [expandedComments, setExpandedComments] = useState<
    Record<string, boolean>
  >({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>(
    {},
  );
  const [commentErrors, setCommentErrors] = useState<Record<string, string>>(
    {},
  );

  const [busyLocal, setBusyLocal] = useState(false);
  const busy = isSubmitting || busyLocal;

  const activeWorkoutId =
    selectedWorkoutId &&
    shareableWorkouts.some((w) => w.id === selectedWorkoutId)
      ? selectedWorkoutId
      : (shareableWorkouts[0]?.id ?? '');

  const handleCreatePost = async () => {
    if (!onCreatePost || busy) return;
    const trimmed = postBody.trim();
    if (!trimmed) {
      setPostError(t('socialFeed.composer.emptyError'));
      return;
    }
    setPostError(null);
    setBusyLocal(true);
    try {
      await onCreatePost({ body: trimmed, visibility: postVisibility });
      setPostBody('');
      setActiveComposer('NONE');
    } catch {
      setPostError(t('socialFeed.composer.submitError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handlePublishWorkout = async () => {
    if (!onPublishWorkout || !activeWorkoutId || busy) return;
    setWorkoutShareError(null);
    setBusyLocal(true);
    try {
      const trimmedCaption = workoutCaption.trim();
      await onPublishWorkout({
        workoutId: activeWorkoutId,
        visibility: workoutVisibility,
        ...(trimmedCaption.length > 0 ? { caption: trimmedCaption } : {}),
        hideWeights,
      });
      setWorkoutCaption('');
      setActiveComposer('NONE');
    } catch {
      setWorkoutShareError(t('socialFeed.workoutShare.submitError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const latestRef = useRef({
    busy,
    locale,
    optimisticLikes,
    commentDrafts,
    onToggleLike,
    onAddComment,
    onDeletePost,
    onOpenReport,
  });
  useLayoutEffect(() => {
    latestRef.current = {
      busy,
      locale,
      optimisticLikes,
      commentDrafts,
      onToggleLike,
      onAddComment,
      onDeletePost,
      onOpenReport,
    };
  });

  const handleConfirmDeletePost = useCallback(async (item: FeedItem) => {
    const { onDeletePost: deletePost, busy: isBusy } = latestRef.current;
    if (!deletePost || isBusy) return;
    setDeleteError(null);
    setBusyLocal(true);
    try {
      await deletePost({
        postId: item.id,
        targetType: item.kind === 'POST' ? 'POST' : 'WORKOUT_POST',
      });
      setPendingDeleteKey(null);
    } catch {
      setDeleteError(
        tSocialFeed(latestRef.current.locale, 'socialFeed.card.deleteError'),
      );
    } finally {
      setBusyLocal(false);
    }
  }, []);

  const handleOptimisticLike = useCallback(
    async (item: FeedItem, reaction: LikeReaction = 'LIKE') => {
      const targetType: LikeTargetType =
        item.kind === 'POST' ? 'POST' : 'WORKOUT_POST';
      const targetKey = makeLikeTargetKey(targetType, item.id);
      const currentLikes = latestRef.current.optimisticLikes;
      const currentEntry = currentLikes[targetKey] ?? getBaseLikeEntry(item);
      const snapshotState: OptimisticLikeState = {
        ...currentLikes,
        [targetKey]: currentEntry,
      };

      const { nextState, previousEntry } = applyOptimisticLikeToggle(
        snapshotState,
        { targetKey, reaction },
      );
      const optimisticEntry = nextState[targetKey]!;

      setLikeBannerError(null);
      setOptimisticLikes(nextState);

      try {
        const result = await latestRef.current.onToggleLike({
          targetType,
          targetId: item.id,
          reaction,
        });
        setOptimisticLikes((prev) =>
          commitOptimisticLikeToggle(prev, targetKey, {
            liked: result ? result.liked : optimisticEntry.liked,
            count: result ? result.likeCount : optimisticEntry.count,
            reaction: result
              ? (result.reaction ?? (result.liked ? reaction : null))
              : optimisticEntry.reaction,
          }),
        );
      } catch {
        const rollbackMsg = tSocialFeed(
          latestRef.current.locale,
          'socialFeed.like.rollbackError',
        );
        setOptimisticLikes((prev) =>
          rollbackOptimisticLikeToggle(
            prev,
            targetKey,
            previousEntry,
            rollbackMsg,
          ),
        );
        setLikeBannerError(rollbackMsg);
      }
    },
    [],
  );

  const handleAddComment = useCallback(async (item: FeedItem) => {
    const {
      onAddComment: addComment,
      busy: isBusy,
      commentDrafts: drafts,
      locale: currentLocale,
    } = latestRef.current;
    if (!addComment || isBusy) return;
    const targetType: CommentTargetType =
      item.kind === 'POST' ? 'POST' : 'WORKOUT_POST';
    const targetKey = `${targetType}:${item.id}`;
    const trimmed = (drafts[targetKey] ?? '').trim();
    if (!trimmed) {
      setCommentErrors((prev) => ({
        ...prev,
        [targetKey]: tSocialFeed(
          currentLocale,
          'socialFeed.comments.emptyError',
        ),
      }));
      return;
    }
    setCommentErrors((prev) => {
      const next = { ...prev };
      delete next[targetKey];
      return next;
    });
    setBusyLocal(true);
    try {
      await addComment({ targetType, targetId: item.id, body: trimmed });
      setCommentDrafts((prev) => ({ ...prev, [targetKey]: '' }));
    } catch (error) {
      const msg =
        error instanceof DomainError && error.code === 'USER_BLOCKED'
          ? tSocialFeed(
              latestRef.current.locale,
              'socialFeed.comments.blockedError',
            )
          : tSocialFeed(
              latestRef.current.locale,
              'socialFeed.comments.submitError',
            );
      setCommentErrors((prev) => ({ ...prev, [targetKey]: msg }));
    } finally {
      setBusyLocal(false);
    }
  }, []);

  const handleReactCard = useCallback(
    (item: FeedItem, reaction: LikeReaction) => {
      void handleOptimisticLike(item, reaction);
    },
    [handleOptimisticLike],
  );

  const handleToggleCommentsCard = useCallback((targetKey: string) => {
    setExpandedComments((prev) => ({
      ...prev,
      [targetKey]: !prev[targetKey],
    }));
  }, []);

  const handleRequestDeleteCard = useCallback((targetKey: string) => {
    setDeleteError(null);
    setPendingDeleteKey(targetKey);
  }, []);

  const handleConfirmDeleteCard = useCallback(
    (item: FeedItem) => {
      void handleConfirmDeletePost(item);
    },
    [handleConfirmDeletePost],
  );

  const handleCancelDeleteCard = useCallback(() => {
    setDeleteError(null);
    setPendingDeleteKey(null);
  }, []);

  const handleReportCard = useCallback((item: FeedItem) => {
    latestRef.current.onOpenReport?.({
      targetType: item.kind === 'POST' ? 'POST' : 'WORKOUT_POST',
      targetId: item.id,
      targetOwnerId: item.authorId,
    });
  }, []);

  const handleChangeCommentDraftCard = useCallback(
    (targetKey: string, val: string) => {
      setCommentDrafts((prev) => ({
        ...prev,
        [targetKey]: val,
      }));
    },
    [],
  );

  const handleSubmitCommentCard = useCallback(
    (item: FeedItem) => {
      void handleAddComment(item);
    },
    [handleAddComment],
  );

  const fallbackAuthor = tSocialFeed(locale, 'socialFeed.author.fallback');

  const renderFeedItem = useCallback(
    ({ item }: ListRenderItemInfo<FeedItem>) => {
      const targetType: LikeTargetType =
        item.kind === 'POST' ? 'POST' : 'WORKOUT_POST';
      const targetKey = makeLikeTargetKey(targetType, item.id);
      const isPendingDelete = pendingDeleteKey === targetKey;

      return (
        <FeedPostCard
          item={item}
          targetKey={targetKey}
          locale={locale}
          isOwn={item.authorId === viewerId}
          authorLabel={resolveAuthorName(
            item.authorId,
            fallbackAuthor,
            authorNames,
          )}
          authorNames={authorNames}
          optimisticLike={optimisticLikes[targetKey]}
          commentsExpanded={Boolean(expandedComments[targetKey])}
          itemComments={commentsByTarget[targetKey] ?? EMPTY_COMMENTS}
          commentDraft={commentDrafts[targetKey] ?? ''}
          commentError={commentErrors[targetKey]}
          isPendingDelete={isPendingDelete}
          deleteError={isPendingDelete ? deleteError : null}
          busy={busy}
          canDelete={Boolean(onDeletePost)}
          canReport={Boolean(onOpenReport)}
          canComment={Boolean(onAddComment)}
          onReact={handleReactCard}
          onToggleComments={handleToggleCommentsCard}
          onRequestDelete={handleRequestDeleteCard}
          onConfirmDelete={handleConfirmDeleteCard}
          onCancelDelete={handleCancelDeleteCard}
          onReport={handleReportCard}
          onChangeCommentDraft={handleChangeCommentDraftCard}
          onSubmitComment={handleSubmitCommentCard}
          onPressAuthor={onPressAuthor}
        />
      );
    },
    [
      authorNames,
      busy,
      commentDrafts,
      commentErrors,
      commentsByTarget,
      deleteError,
      expandedComments,
      fallbackAuthor,
      handleCancelDeleteCard,
      handleChangeCommentDraftCard,
      handleConfirmDeleteCard,
      handleReactCard,
      handleReportCard,
      handleRequestDeleteCard,
      handleSubmitCommentCard,
      handleToggleCommentsCard,
      locale,
      onAddComment,
      onDeletePost,
      onOpenReport,
      onPressAuthor,
      optimisticLikes,
      pendingDeleteKey,
      viewerId,
    ],
  );

  const renderVisibilityPicker = (
    current: SocialVisibility,
    onSelect: (v: SocialVisibility) => void,
    prefix: string,
  ) => (
    <Row>
      {socialVisibilities.map((vis) => {
        const label = t(VISIBILITY_LABEL_KEYS[vis]);
        const selected = current === vis;
        return (
          <Pressable
            key={`${prefix}-${vis}`}
            accessibilityRole="radio"
            accessibilityLabel={`${prefix} ${label}`}
            accessibilityState={{ selected }}
            onPress={() => onSelect(vis)}
            style={[
              styles.chip,
              {
                backgroundColor: selected ? theme.accent : theme.raised,
                borderColor: selected ? theme.accent : theme.border,
              },
            ]}
          >
            <Text
              style={[
                styles.chipText,
                { color: selected ? theme.accentText : theme.text },
              ]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </Row>
  );

  return (
    <View style={styles.container}>
      {isLocalMode ? (
        <View
          testID="social-feed-local-mode-banner"
          accessibilityRole="alert"
          style={[
            styles.localBanner,
            { backgroundColor: theme.raised, borderColor: theme.accent },
          ]}
        >
          <Text style={[styles.localBannerTitle, { color: theme.accent }]}>
            {t('socialFeed.localMode.title')}
          </Text>
          <Text style={[styles.metaText, { color: theme.muted }]}>
            {t('socialFeed.localMode.body')}
          </Text>
        </View>
      ) : null}

      <Card>
        <Label large>{t('socialFeed.title')}</Label>
        <Label muted>{t('socialFeed.subtitle')}</Label>
        <Row>
          {FEED_SCOPES.map((tab) => {
            const label = t(SCOPE_LABEL_KEYS[tab]);
            const selected = scope === tab;
            return (
              <Button
                key={tab}
                title={label}
                secondary={!selected}
                selected={selected}
                onPress={() => onChangeScope(tab)}
              />
            );
          })}
        </Row>
      </Card>

      {likeBannerError ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.errorBanner,
            { borderColor: theme.danger, backgroundColor: theme.raised },
          ]}
        >
          <Text style={[styles.errorText, { color: theme.danger }]}>
            {likeBannerError}
          </Text>
        </View>
      ) : null}

      {(onPublishWorkout && shareableWorkouts.length > 0) || onCreatePost ? (
        <Row>
          {onPublishWorkout && shareableWorkouts.length > 0 ? (
            <Button
              testID="toggle-workout-share-form"
              title={
                activeComposer === 'WORKOUT'
                  ? t('socialFeed.workoutShare.closeForm')
                  : t('socialFeed.workoutShare.openForm')
              }
              selected={activeComposer === 'WORKOUT'}
              secondary={activeComposer !== 'WORKOUT'}
              onPress={() =>
                setActiveComposer((prev) =>
                  prev === 'WORKOUT' ? 'NONE' : 'WORKOUT',
                )
              }
            />
          ) : null}
          {onCreatePost ? (
            <Button
              testID="toggle-post-composer-form"
              title={
                activeComposer === 'POST'
                  ? t('socialFeed.composer.closeForm')
                  : t('socialFeed.composer.openForm')
              }
              selected={activeComposer === 'POST'}
              secondary={activeComposer !== 'POST'}
              onPress={() =>
                setActiveComposer((prev) => (prev === 'POST' ? 'NONE' : 'POST'))
              }
            />
          ) : null}
        </Row>
      ) : null}

      {onPublishWorkout &&
      shareableWorkouts.length > 0 &&
      activeComposer === 'WORKOUT' ? (
        <Card>
          <Label large>{t('socialFeed.workoutShare.title')}</Label>
          <Label muted>{t('socialFeed.workoutShare.privacyNotice')}</Label>

          <Row>
            {shareableWorkouts.map((workout) => {
              const selected = workout.id === activeWorkoutId;
              return (
                <Pressable
                  key={workout.id}
                  accessibilityRole="radio"
                  accessibilityLabel={workout.title}
                  accessibilityState={{ selected }}
                  onPress={() => setSelectedWorkoutId(workout.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? theme.accent : theme.raised,
                      borderColor: selected ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? theme.accentText : theme.text },
                    ]}
                  >
                    {workout.title}
                  </Text>
                </Pressable>
              );
            })}
          </Row>

          <Label muted>{t('socialFeed.visibility.label')}</Label>
          {renderVisibilityPicker(
            workoutVisibility,
            setWorkoutVisibility,
            t('socialFeed.workoutShare.title'),
          )}

          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={t('socialFeed.workoutShare.hideWeightsLabel')}
            accessibilityState={{ checked: hideWeights }}
            onPress={() => setHideWeights((prev) => !prev)}
            style={[
              styles.checkboxRow,
              {
                backgroundColor: theme.raised,
                borderColor: hideWeights ? theme.accent : theme.border,
              },
            ]}
          >
            <View style={styles.checkboxTextGroup}>
              <Text style={[styles.checkboxLabel, { color: theme.text }]}>
                {t('socialFeed.workoutShare.hideWeightsLabel')}
              </Text>
              <Text style={[styles.metaText, { color: theme.muted }]}>
                {t('socialFeed.workoutShare.hideWeightsHint')}
              </Text>
            </View>
            <Text
              style={[
                styles.checkboxState,
                { color: hideWeights ? theme.accent : theme.muted },
              ]}
            >
              {hideWeights
                ? t('socialFeed.privacy.toggleOn')
                : t('socialFeed.privacy.toggleOff')}
            </Text>
          </Pressable>

          <Field
            label={t('socialFeed.workoutShare.captionLabel')}
            placeholder={t('socialFeed.workoutShare.captionPlaceholder')}
            value={workoutCaption}
            onChangeText={setWorkoutCaption}
            editable={!busy}
          />

          {workoutShareError ? (
            <Text
              accessibilityRole="alert"
              style={[styles.errorText, { color: theme.danger }]}
            >
              {workoutShareError}
            </Text>
          ) : null}

          <Button
            title={t('socialFeed.workoutShare.submit')}
            disabled={busy || !activeWorkoutId}
            onPress={() => {
              void handlePublishWorkout();
            }}
          />
        </Card>
      ) : null}

      {onCreatePost && activeComposer === 'POST' ? (
        <Card>
          <Label large>{t('socialFeed.composer.title')}</Label>
          <Field
            label={t('socialFeed.composer.bodyLabel')}
            placeholder={t('socialFeed.composer.bodyPlaceholder')}
            value={postBody}
            onChangeText={(val) => {
              setPostBody(val);
              setPostError(null);
            }}
            multiline
            editable={!busy}
          />
          {renderVisibilityPicker(
            postVisibility,
            setPostVisibility,
            t('socialFeed.composer.title'),
          )}
          {postError ? (
            <Text
              accessibilityRole="alert"
              style={[styles.errorText, { color: theme.danger }]}
            >
              {postError}
            </Text>
          ) : null}
          <Button
            title={t('socialFeed.composer.submit')}
            disabled={busy}
            onPress={() => {
              void handleCreatePost();
            }}
          />
        </Card>
      ) : null}

      <VirtualList
        testID="social-feed-list"
        data={items}
        keyExtractor={feedItemKeyExtractor}
        renderItem={renderFeedItem}
        ItemSeparatorComponent={FeedItemSeparator}
        ListEmptyComponent={
          <Card>
            <EmptyArtwork kind="diary">
              <Label muted>{t(EMPTY_LABEL_KEYS[scope])}</Label>
            </EmptyArtwork>
          </Card>
        }
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing.md,
  },
  feedSeparator: {
    height: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  authorName: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  metaText: {
    fontSize: typography.caption,
  },
  workoutBody: {
    gap: spacing.sm,
  },
  workoutTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  metricBadge: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    borderWidth: 1,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  reactionChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    justifyContent: 'center',
  },
  checkboxRow: {
    minHeight: 48,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  checkboxTextGroup: {
    flex: 1,
    gap: spacing.xs,
  },
  checkboxLabel: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  checkboxState: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  errorBanner: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  localBanner: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.xs,
  },
  localBannerTitle: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  commentsBox: {
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
    gap: spacing.sm,
  },
  commentRow: {
    gap: spacing.xs,
  },
  commentAuthor: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  commentBody: {
    fontSize: typography.body,
  },
  commentComposer: {
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
});
