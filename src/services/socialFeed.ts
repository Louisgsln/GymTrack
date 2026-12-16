import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import { buildPerformance } from '../features/training/performance';
import { workoutSummary } from '../features/training/summary';
import type { EntityRepository } from '../repositories/entities';
import {
  commentSchema,
  commentTargetTypeSchema,
  likeReactionSchema,
  likeSchema,
  likeTargetTypeSchema,
  postSchema,
  reportReasonSchema,
  reportSchema,
  reportTargetTypeSchema,
  socialVisibilitySchema,
  workoutPostSchema,
  workoutPostSummarySchema,
  type Comment,
  type CommentTargetType,
  type Like,
  type LikeReaction,
  type LikeTargetType,
  type Post,
  type Report,
  type ReportReason,
  type ReportTargetType,
  type SocialVisibility,
  type WorkoutPost,
  type WorkoutPostSummary,
} from '../types/social';
import { DomainError } from '../utils/errors';
import {
  getFriendIds,
  isBlockedBetween,
  listAllBlockedRelationsForUser,
} from './socialGraph';

// ---------------------------------------------------------------------------
// Input / Output Contracts (§139, §143, §147, §223)
// ---------------------------------------------------------------------------

export type FeedScope = 'FOLLOWING' | 'COMMUNITY' | 'MINE';

export interface PublishWorkoutPostInput {
  workoutId: string;
  visibility: SocialVisibility;
  caption?: string;
  hideWeights?: boolean;
  title?: string;
  authorId?: string;
}

export interface CreatePostInput {
  visibility: SocialVisibility;
  body: string;
  mediaRefs?: string[];
  authorId?: string;
}

export interface ListVisibleFeedOptions {
  viewerId: string;
  scope: FeedScope;
  friendIds?: readonly string[];
  blockedIds?: readonly string[];
  limit?: number;
}

export interface FeedPostItem {
  kind: 'POST';
  id: string;
  authorId: string;
  visibility: SocialVisibility;
  createdAt: string;
  updatedAt: string;
  post: Post;
  likeCount: number;
  likedByViewer: boolean;
  viewerReaction: LikeReaction | null;
  commentCount: number;
}

export interface FeedWorkoutPostItem {
  kind: 'WORKOUT_POST';
  id: string;
  authorId: string;
  visibility: SocialVisibility;
  createdAt: string;
  updatedAt: string;
  workoutPost: WorkoutPost;
  likeCount: number;
  likedByViewer: boolean;
  viewerReaction: LikeReaction | null;
  commentCount: number;
}

export type FeedItem = FeedPostItem | FeedWorkoutPostItem;

export interface ToggleLikeInput {
  targetType: LikeTargetType;
  targetId: string;
  reaction?: LikeReaction;
  userId?: string;
}

export interface ToggleLikeResult {
  liked: boolean;
  like: Like;
  reaction: LikeReaction | null;
  likeCount: number;
}

export interface AddCommentInput {
  targetType: CommentTargetType;
  targetId: string;
  body: string;
  authorId?: string;
}

export interface ListCommentsOptions {
  targetType: CommentTargetType;
  targetId: string;
  viewerId?: string;
  blockedIds?: readonly string[];
}

export interface SubmitReportInput {
  targetType: ReportTargetType;
  targetId: string;
  reason: ReportReason;
  details?: string;
  targetOwnerId?: string | null;
  reporterId?: string;
}

// ---------------------------------------------------------------------------
// Optimistic Like State & Rollback Helpers (§223)
// ---------------------------------------------------------------------------

export interface OptimisticLikeEntry {
  liked: boolean;
  count: number;
  reaction: LikeReaction | null;
  pending: boolean;
  error: string | null;
}

export type OptimisticLikeState = Record<string, OptimisticLikeEntry>;

export interface OptimisticLikeAction {
  targetKey: string;
  reaction?: LikeReaction;
}

export interface OptimisticLikeToggleResult {
  nextState: OptimisticLikeState;
  previousEntry: OptimisticLikeEntry;
}

export function makeLikeTargetKey(
  targetType: LikeTargetType,
  targetId: string,
): string {
  return `${targetType}:${targetId}`;
}

export function createOptimisticLikeEntry(
  partial: Partial<OptimisticLikeEntry> = {},
): OptimisticLikeEntry {
  return {
    liked: partial.liked ?? false,
    count: Math.max(0, partial.count ?? 0),
    reaction: partial.reaction ?? null,
    pending: partial.pending ?? false,
    error: partial.error ?? null,
  };
}

/**
 * Pure reducer applying an immediate optimistic like toggle and returning the
 * exact previous entry snapshot so failed writes can cleanly roll back (§223).
 */
export function applyOptimisticLikeToggle(
  state: OptimisticLikeState,
  action: OptimisticLikeAction,
): OptimisticLikeToggleResult {
  const existing = state[action.targetKey];
  const previousEntry: OptimisticLikeEntry = existing
    ? {
        liked: existing.liked,
        count: Math.max(0, existing.count),
        reaction: existing.reaction,
        pending: false,
        error: null,
      }
    : createOptimisticLikeEntry();

  let nextEntry: OptimisticLikeEntry;
  if (previousEntry.liked) {
    if (action.reaction && action.reaction !== previousEntry.reaction) {
      nextEntry = {
        liked: true,
        count: previousEntry.count,
        reaction: action.reaction,
        pending: true,
        error: null,
      };
    } else {
      nextEntry = {
        liked: false,
        count: Math.max(0, previousEntry.count - 1),
        reaction: null,
        pending: true,
        error: null,
      };
    }
  } else {
    nextEntry = {
      liked: true,
      count: previousEntry.count + 1,
      reaction: action.reaction ?? 'LIKE',
      pending: true,
      error: null,
    };
  }

  return {
    nextState: {
      ...state,
      [action.targetKey]: nextEntry,
    },
    previousEntry,
  };
}

/** Commit an optimistic like update after the authoritative write succeeds. */
export function commitOptimisticLikeToggle(
  state: OptimisticLikeState,
  targetKey: string,
  confirmed: {
    liked: boolean;
    count: number;
    reaction: LikeReaction | null;
  },
): OptimisticLikeState {
  return {
    ...state,
    [targetKey]: {
      liked: confirmed.liked,
      count: Math.max(0, confirmed.count),
      reaction: confirmed.liked ? (confirmed.reaction ?? 'LIKE') : null,
      pending: false,
      error: null,
    },
  };
}

/** Roll back a failed optimistic like update to its exact prior count & state (§223). */
export function rollbackOptimisticLikeToggle(
  state: OptimisticLikeState,
  targetKey: string,
  previousEntry: OptimisticLikeEntry,
  errorMessage: string,
): OptimisticLikeState {
  return {
    ...state,
    [targetKey]: {
      liked: previousEntry.liked,
      count: Math.max(0, previousEntry.count),
      reaction: previousEntry.reaction,
      pending: false,
      error: errorMessage,
    },
  };
}

// ---------------------------------------------------------------------------
// Internal Validation & Helpers
// ---------------------------------------------------------------------------

const uuidSchema = z.uuid();

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function normalizeOptionalTrimmed(value?: string): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function sanitizeWorkoutPostForViewer(post: WorkoutPost): WorkoutPost {
  if (!post.hideWeights) return post;
  if (post.summary.totalVolumeKg === undefined) return post;
  const { totalVolumeKg: _omitted, ...safeSummary } = post.summary;
  return {
    ...post,
    summary: safeSummary,
  };
}

async function resolveLikeTargetMeta(
  repo: EntityRepository,
  targetType: LikeTargetType,
  targetId: string,
  tx: SqlConnection,
): Promise<{ authorId: string; visibility: SocialVisibility | null }> {
  try {
    if (targetType === 'POST') {
      const post = await repo.get('posts', targetId, tx);
      if (post.deletedAt) throw new DomainError('POST_NOT_FOUND');
      return { authorId: post.authorId, visibility: post.visibility };
    }
    if (targetType === 'WORKOUT_POST') {
      const post = await repo.get('workout_posts', targetId, tx);
      if (post.deletedAt) throw new DomainError('POST_NOT_FOUND');
      return { authorId: post.authorId, visibility: post.visibility };
    }
    const groupPost = await repo.get('group_posts', targetId, tx);
    if (groupPost.deletedAt) throw new DomainError('POST_NOT_FOUND');
    return { authorId: groupPost.authorId, visibility: null };
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('POST_NOT_FOUND');
    }
    throw error;
  }
}

async function resolveCommentTargetMeta(
  repo: EntityRepository,
  targetType: CommentTargetType,
  targetId: string,
  tx: SqlConnection,
): Promise<{ authorId: string; visibility: SocialVisibility }> {
  try {
    if (targetType === 'POST') {
      const post = await repo.get('posts', targetId, tx);
      if (post.deletedAt) throw new DomainError('POST_NOT_FOUND');
      return { authorId: post.authorId, visibility: post.visibility };
    }
    const post = await repo.get('workout_posts', targetId, tx);
    if (post.deletedAt) throw new DomainError('POST_NOT_FOUND');
    return { authorId: post.authorId, visibility: post.visibility };
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('POST_NOT_FOUND');
    }
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Workout Sharing & Community Posts (§139, §143)
// ---------------------------------------------------------------------------

/**
 * Explicitly publish a finished workout summary to the social feed.
 * - NEVER auto-publishes.
 * - Computes summary solely from finished training data (duration, sets, exercises, PRs, volume).
 * - Strictly omits `totalVolumeKg` when `hideWeights: true`.
 * - NEVER reads or includes calories, body weight, nutrition diary, or medication data.
 */
export async function publishWorkoutPost(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: PublishWorkoutPostInput,
): Promise<WorkoutPost> {
  assertOwner(repo, ownerId);
  const workoutId = uuidSchema.parse(input.workoutId);
  const visibility = socialVisibilitySchema.parse(input.visibility);
  const authorId = uuidSchema.parse(input.authorId ?? ownerId);
  const hideWeights = Boolean(input.hideWeights);
  const caption = normalizeOptionalTrimmed(input.caption);

  return db.transaction(async (tx) => {
    const workout = await repo.get('workouts', workoutId, tx);
    if (workout.status !== 'FINISHED' || !workout.finishedAt) {
      throw new DomainError('CONFLICT');
    }

    const [workouts, exercises, allWorkoutExercises, sets] = await Promise.all([
      repo.list('workouts', tx),
      repo.list('exercises', tx),
      repo.list('workout_exercises', tx),
      repo.list('workout_sets', tx),
    ]);
    const workoutExercises = allWorkoutExercises.filter((e) => !e.deletedAt);

    const computed = workoutSummary(
      workout,
      exercises,
      workoutExercises,
      sets,
      workout.finishedAt,
    );

    const performance = buildPerformance({
      workouts,
      exercises,
      workoutExercises,
      sets: sets.filter(
        (s) => !s.completedAt || s.completedAt <= workout.finishedAt!,
      ),
    });
    const prCount = (performance.recordsByWorkoutId[workout.id] ?? []).length;

    const rawSummary: WorkoutPostSummary = {
      durationMinutes: Math.round(computed.seconds / 60),
      totalSets: computed.completedSets,
      exerciseCount: computed.exercises,
      prCount,
      ...(hideWeights
        ? {}
        : { totalVolumeKg: Math.round(computed.volumeKg * 100) / 100 }),
    };

    const summary = workoutPostSummarySchema.parse(rawSummary);
    const title = normalizeOptionalTrimmed(input.title) ?? workout.title;

    const candidate = workoutPostSchema.parse({
      ...repo.base(),
      postId: null,
      workoutId: workout.id,
      authorId,
      visibility,
      title,
      summary,
      ...(caption !== undefined ? { caption } : {}),
      hideWeights,
      deletedAt: null,
    });

    return repo.save('workout_posts', candidate, tx);
  });
}

/** Publish a standalone text/media community post. */
export async function createPost(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CreatePostInput,
): Promise<Post> {
  assertOwner(repo, ownerId);
  const authorId = uuidSchema.parse(input.authorId ?? ownerId);
  const visibility = socialVisibilitySchema.parse(input.visibility);

  return db.transaction(async (tx) => {
    const candidate = postSchema.parse({
      ...repo.base(),
      authorId,
      visibility,
      body: input.body,
      ...(input.mediaRefs && input.mediaRefs.length > 0
        ? { mediaRefs: input.mediaRefs }
        : {}),
      deletedAt: null,
    });
    return repo.save('posts', candidate, tx);
  });
}

/** Soft-delete a community post or workout post belonging to `ownerId`. */
export async function deletePost(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  postId: string,
  targetType?: 'POST' | 'WORKOUT_POST',
): Promise<Post | WorkoutPost> {
  assertOwner(repo, ownerId);
  const id = uuidSchema.parse(postId);

  return db.transaction(async (tx) => {
    if (targetType !== 'WORKOUT_POST') {
      try {
        const existing = await repo.get('posts', id, tx);
        if (existing.deletedAt) {
          throw new DomainError('POST_NOT_FOUND');
        }
        return repo.save(
          'posts',
          { ...existing, deletedAt: repo.runtime.now() },
          tx,
        );
      } catch (error) {
        if (
          targetType === 'POST' ||
          !(error instanceof DomainError && error.code === 'NOT_FOUND')
        ) {
          if (error instanceof DomainError && error.code === 'NOT_FOUND') {
            throw new DomainError('POST_NOT_FOUND');
          }
          throw error;
        }
      }
    }

    try {
      const existingWorkoutPost = await repo.get('workout_posts', id, tx);
      if (existingWorkoutPost.deletedAt) {
        throw new DomainError('POST_NOT_FOUND');
      }
      return repo.save(
        'workout_posts',
        { ...existingWorkoutPost, deletedAt: repo.runtime.now() },
        tx,
      );
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') {
        throw new DomainError('POST_NOT_FOUND');
      }
      throw error;
    }
  });
}

// ---------------------------------------------------------------------------
// Visible Feed Query with Strict Privacy & Block Filtering (§139, §143, §146)
// ---------------------------------------------------------------------------

/**
 * List visible feed items (posts + workout posts) for `viewerId` under `scope`:
 * - Always excludes soft-deleted items.
 * - Always excludes ANY content from or for blocked users (both DB blocks & `blockedIds`).
 * - Strictly excludes `PRIVATE` posts of other users.
 * - Strictly excludes `FRIENDS` posts unless viewer is the author or `authorId` is in `friendIds`.
 * - `COMMUNITY` scope strictly returns `PUBLIC` non-blocked items only.
 * - `FOLLOWING` scope returns viewer's own items + friends' `FRIENDS`/`PUBLIC` items.
 * - `MINE` scope returns only `viewerId`'s own items.
 */
export async function listVisibleFeed(
  repo: EntityRepository,
  ownerId: string,
  options: ListVisibleFeedOptions,
  tx: SqlConnection = repo.db,
): Promise<FeedItem[]> {
  assertOwner(repo, ownerId);
  const viewerId = uuidSchema.parse(options.viewerId);

  const [posts, workoutPosts, likes, comments, dbBlockedRelations, dbFriends] =
    await Promise.all([
      repo.list('posts', tx),
      repo.list('workout_posts', tx),
      repo.list('likes', tx),
      repo.list('comments', tx),
      listAllBlockedRelationsForUser(repo, ownerId, viewerId, tx),
      options.friendIds === undefined
        ? getFriendIds(repo, ownerId, viewerId, {}, tx)
        : Promise.resolve<string[]>([]),
    ]);

  const blockedSet = new Set<string>(dbBlockedRelations);
  if (options.blockedIds) {
    for (const id of options.blockedIds) {
      blockedSet.add(uuidSchema.parse(id));
    }
  }

  const friendSet = new Set<string>();
  const rawFriends = options.friendIds ?? dbFriends;
  for (const id of rawFriends) {
    const parsed = uuidSchema.parse(id);
    if (!blockedSet.has(parsed) && parsed !== viewerId) {
      friendSet.add(parsed);
    }
  }

  const isVisibleToViewer = (
    authorId: string,
    visibility: SocialVisibility,
  ): boolean => {
    if (blockedSet.has(authorId)) return false;

    const isSelf = authorId === viewerId;
    if (options.scope === 'MINE') {
      return isSelf;
    }
    if (options.scope === 'COMMUNITY') {
      return visibility === 'PUBLIC';
    }
    // FOLLOWING scope
    if (isSelf) return true;
    if (!friendSet.has(authorId)) return false;
    return visibility === 'FRIENDS' || visibility === 'PUBLIC';
  };

  // Pre-aggregate likes & comments (excluding interactions from blocked users)
  const likeCounts = new Map<string, number>();
  const viewerLikes = new Map<string, LikeReaction>();
  for (const like of likes) {
    if (like.deletedAt || blockedSet.has(like.userId)) continue;
    const key = makeLikeTargetKey(like.targetType, like.targetId);
    likeCounts.set(key, (likeCounts.get(key) ?? 0) + 1);
    if (like.userId === viewerId) {
      viewerLikes.set(key, like.reaction);
    }
  }

  const commentCounts = new Map<string, number>();
  for (const comment of comments) {
    if (comment.deletedAt || blockedSet.has(comment.authorId)) continue;
    const key = `${comment.targetType}:${comment.targetId}`;
    commentCounts.set(key, (commentCounts.get(key) ?? 0) + 1);
  }

  const items: FeedItem[] = [];

  for (const post of posts) {
    if (post.deletedAt) continue;
    if (!isVisibleToViewer(post.authorId, post.visibility)) continue;
    const key = makeLikeTargetKey('POST', post.id);
    const viewerReaction = viewerLikes.get(key) ?? null;
    items.push({
      kind: 'POST',
      id: post.id,
      authorId: post.authorId,
      visibility: post.visibility,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      post,
      likeCount: likeCounts.get(key) ?? 0,
      likedByViewer: viewerReaction !== null,
      viewerReaction,
      commentCount: commentCounts.get(key) ?? 0,
    });
  }

  for (const workoutPost of workoutPosts) {
    if (workoutPost.deletedAt) continue;
    if (!isVisibleToViewer(workoutPost.authorId, workoutPost.visibility)) {
      continue;
    }
    const key = makeLikeTargetKey('WORKOUT_POST', workoutPost.id);
    const viewerReaction = viewerLikes.get(key) ?? null;
    const safePost = sanitizeWorkoutPostForViewer(workoutPost);
    items.push({
      kind: 'WORKOUT_POST',
      id: safePost.id,
      authorId: safePost.authorId,
      visibility: safePost.visibility,
      createdAt: safePost.createdAt,
      updatedAt: safePost.updatedAt,
      workoutPost: safePost,
      likeCount: likeCounts.get(key) ?? 0,
      likedByViewer: viewerReaction !== null,
      viewerReaction,
      commentCount: commentCounts.get(key) ?? 0,
    });
  }

  items.sort(
    (a, b) =>
      b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  );

  if (options.limit !== undefined && options.limit >= 0) {
    return items.slice(0, options.limit);
  }
  return items;
}

// ---------------------------------------------------------------------------
// Likes & Comments (§139, §143, §146)
// ---------------------------------------------------------------------------

/** Toggle a reaction/like on a post, workout post, or group post. */
export async function toggleLike(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: ToggleLikeInput,
): Promise<ToggleLikeResult> {
  assertOwner(repo, ownerId);
  const targetType = likeTargetTypeSchema.parse(input.targetType);
  const targetId = uuidSchema.parse(input.targetId);
  const userId = uuidSchema.parse(input.userId ?? ownerId);
  const requestedReaction =
    input.reaction !== undefined
      ? likeReactionSchema.parse(input.reaction)
      : undefined;

  return db.transaction(async (tx) => {
    const meta = await resolveLikeTargetMeta(repo, targetType, targetId, tx);
    if (await isBlockedBetween(repo, ownerId, userId, meta.authorId, tx)) {
      throw new DomainError('USER_BLOCKED');
    }
    if (meta.visibility === 'PRIVATE' && meta.authorId !== userId) {
      throw new DomainError('SOCIAL_PRIVACY_DENIED');
    }

    const allLikes = await repo.list('likes', tx);
    const activeTargetLikes = allLikes.filter(
      (row) =>
        !row.deletedAt &&
        row.targetType === targetType &&
        row.targetId === targetId,
    );
    const existing = activeTargetLikes.find((row) => row.userId === userId);

    if (existing) {
      if (
        requestedReaction !== undefined &&
        requestedReaction !== existing.reaction
      ) {
        const updated = await repo.save(
          'likes',
          { ...existing, reaction: requestedReaction },
          tx,
        );
        return {
          liked: true,
          like: updated,
          reaction: updated.reaction,
          likeCount: activeTargetLikes.length,
        };
      }

      const removed = await repo.save(
        'likes',
        { ...existing, deletedAt: repo.runtime.now() },
        tx,
      );
      return {
        liked: false,
        like: removed,
        reaction: null,
        likeCount: Math.max(0, activeTargetLikes.length - 1),
      };
    }

    const reaction = requestedReaction ?? 'LIKE';
    const candidate = likeSchema.parse({
      ...repo.base(),
      targetType,
      targetId,
      userId,
      reaction,
      deletedAt: null,
    });
    const saved = await repo.save('likes', candidate, tx);
    return {
      liked: true,
      like: saved,
      reaction: saved.reaction,
      likeCount: activeTargetLikes.length + 1,
    };
  });
}

/** Add a comment to a post or workout post. Rejects with `USER_BLOCKED` if blocked between actor and author. */
export async function addComment(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: AddCommentInput,
): Promise<Comment> {
  assertOwner(repo, ownerId);
  const targetType = commentTargetTypeSchema.parse(input.targetType);
  const targetId = uuidSchema.parse(input.targetId);
  const authorId = uuidSchema.parse(input.authorId ?? ownerId);

  return db.transaction(async (tx) => {
    const meta = await resolveCommentTargetMeta(repo, targetType, targetId, tx);
    if (await isBlockedBetween(repo, ownerId, authorId, meta.authorId, tx)) {
      throw new DomainError('USER_BLOCKED');
    }
    if (meta.visibility === 'PRIVATE' && meta.authorId !== authorId) {
      throw new DomainError('SOCIAL_PRIVACY_DENIED');
    }

    const candidate = commentSchema.parse({
      ...repo.base(),
      targetType,
      targetId,
      authorId,
      body: input.body,
      deletedAt: null,
    });
    return repo.save('comments', candidate, tx);
  });
}

/** Soft-delete a comment. */
export async function deleteComment(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  commentId: string,
): Promise<Comment> {
  assertOwner(repo, ownerId);
  const id = uuidSchema.parse(commentId);

  return db.transaction(async (tx) => {
    const existing = await repo.get('comments', id, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    return repo.save(
      'comments',
      { ...existing, deletedAt: repo.runtime.now() },
      tx,
    );
  });
}

/** List non-deleted comments on a post or workout post (excluding blocked authors), oldest first. */
export async function listComments(
  repo: EntityRepository,
  ownerId: string,
  options: ListCommentsOptions,
  tx: SqlConnection = repo.db,
): Promise<Comment[]> {
  assertOwner(repo, ownerId);
  const targetType = commentTargetTypeSchema.parse(options.targetType);
  const targetId = uuidSchema.parse(options.targetId);
  const viewerId = uuidSchema.parse(options.viewerId ?? ownerId);

  const [comments, dbBlocked] = await Promise.all([
    repo.list('comments', tx),
    listAllBlockedRelationsForUser(repo, ownerId, viewerId, tx),
  ]);
  const blockedSet = new Set<string>(dbBlocked);
  if (options.blockedIds) {
    for (const id of options.blockedIds) {
      blockedSet.add(uuidSchema.parse(id));
    }
  }

  return comments
    .filter(
      (row) =>
        !row.deletedAt &&
        row.targetType === targetType &&
        row.targetId === targetId &&
        !blockedSet.has(row.authorId),
    )
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
}

// ---------------------------------------------------------------------------
// Reporting (§147)
// ---------------------------------------------------------------------------

/**
 * Submit an abuse/content report across all 6 target types.
 * Rejects duplicate open reports by the same reporter on the same target with `DUPLICATE_REPORT`.
 */
export async function submitReport(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: SubmitReportInput,
): Promise<Report> {
  assertOwner(repo, ownerId);
  const reporterId = uuidSchema.parse(input.reporterId ?? ownerId);
  const targetType = reportTargetTypeSchema.parse(input.targetType);
  const targetId = uuidSchema.parse(input.targetId);
  const reason = reportReasonSchema.parse(input.reason);
  const targetOwnerId =
    input.targetOwnerId !== undefined && input.targetOwnerId !== null
      ? uuidSchema.parse(input.targetOwnerId)
      : null;
  const details = normalizeOptionalTrimmed(input.details);

  if (targetType === 'USER' && targetId === reporterId) {
    throw new DomainError('SELF_ACTION_NOT_ALLOWED');
  }

  return db.transaction(async (tx) => {
    const existingReports = await repo.list('reports', tx);
    const duplicateOpen = existingReports.some(
      (row) =>
        !row.deletedAt &&
        row.reporterId === reporterId &&
        row.targetType === targetType &&
        row.targetId === targetId &&
        row.status === 'OPEN',
    );
    if (duplicateOpen) {
      throw new DomainError('DUPLICATE_REPORT');
    }

    const candidate = reportSchema.parse({
      ...repo.base(),
      reporterId,
      targetType,
      targetId,
      targetOwnerId,
      reason,
      ...(details !== undefined ? { details } : {}),
      status: 'OPEN',
      deletedAt: null,
    });
    return repo.save('reports', candidate, tx);
  });
}

/** List non-deleted reports submitted by `reporterId`, newest first. */
export async function listMyReports(
  repo: EntityRepository,
  ownerId: string,
  reporterId: string = ownerId,
  tx: SqlConnection = repo.db,
): Promise<Report[]> {
  assertOwner(repo, ownerId);
  const uid = uuidSchema.parse(reporterId);
  const reports = await repo.list('reports', tx);
  return reports
    .filter((row) => !row.deletedAt && row.reporterId === uid)
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    );
}
