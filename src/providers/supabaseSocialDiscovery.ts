import { z } from 'zod';
import type { AuthService } from '../services/auth';
import type {
  DiscoverableProfile,
  ProfileAccessResult,
  RemoteFeedPage,
  RemoteSocialDiscoveryProvider,
} from '../services/profileDiscovery';
import type { FeedItem, FeedScope } from '../services/socialFeed';
import {
  accountVisibilitySchema,
  fitnessGoalSchema,
  trainingInterestSchema,
  type AccountVisibility,
} from '../types/authSync';
import {
  likeReactionSchema,
  postSchema,
  socialVisibilitySchema,
  workoutPostSchema,
} from '../types/social';
import { DomainError } from '../utils/errors';

const remoteDiscoverProfileRowSchema = z.object({
  user_id: z.uuid(),
  display_name: z.string(),
  username: z.string().nullable().optional(),
  avatar_url: z.string().nullable().optional(),
  bio: z.string().nullable().optional(),
  account_visibility: accountVisibilitySchema,
  training_interest: trainingInterestSchema.nullable().optional(),
  fitness_goal: fitnessGoalSchema.nullable().optional(),
  weekly_sessions: z.number().int().nullable().optional(),
  follower_count: z.number().int().nonnegative().default(0),
  following_count: z.number().int().nonnegative().default(0),
  public_post_count: z.number().int().nonnegative().default(0),
});

const remoteFeedItemRowSchema = z.object({
  kind: z.enum(['POST', 'WORKOUT_POST']),
  id: z.uuid(),
  author_id: z.uuid(),
  author_display_name: z.string().nullable().optional(),
  author_username: z.string().nullable().optional(),
  author_visibility: accountVisibilitySchema.nullable().optional(),
  visibility: socialVisibilitySchema,
  created_at: z.string(),
  updated_at: z.string(),
  payload: z.record(z.string(), z.unknown()),
  like_count: z.number().int().nonnegative().default(0),
  liked_by_viewer: z.boolean().default(false),
  viewer_reaction: likeReactionSchema.nullable().optional(),
  comment_count: z.number().int().nonnegative().default(0),
});

const remoteProfileDetailSchema = z.object({
  access: z.enum(['OWNER', 'PUBLIC', 'PRIVATE_LOCKED', 'BLOCKED', 'NOT_FOUND']),
  user_id: z.uuid(),
  display_name: z.string().nullable().optional(),
  username: z.string().nullable().optional(),
  profile: remoteDiscoverProfileRowSchema.nullable().optional(),
  posts: z.array(remoteFeedItemRowSchema).optional(),
});

function mapDiscoverProfile(
  row: z.infer<typeof remoteDiscoverProfileRowSchema>,
): DiscoverableProfile {
  return {
    userId: row.user_id,
    displayName: row.display_name,
    ...(row.username ? { username: row.username } : {}),
    ...(row.avatar_url ? { avatarUrl: row.avatar_url } : {}),
    ...(row.bio ? { bio: row.bio } : {}),
    accountVisibility: row.account_visibility,
    ...(row.training_interest
      ? { trainingInterest: row.training_interest }
      : {}),
    ...(row.fitness_goal ? { fitnessGoal: row.fitness_goal } : {}),
    ...(row.weekly_sessions !== null && row.weekly_sessions !== undefined
      ? { weeklySessions: row.weekly_sessions }
      : {}),
    followerCount: row.follower_count,
    followingCount: row.following_count,
    publicPostCount: row.public_post_count,
  };
}

function mapRemoteFeedRow(
  row: z.infer<typeof remoteFeedItemRowSchema>,
): FeedItem | null {
  if (row.kind === 'POST') {
    const parsed = postSchema.safeParse(row.payload);
    if (!parsed.success) return null;
    return {
      kind: 'POST',
      id: row.id,
      authorId: row.author_id,
      visibility: row.visibility,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      post: parsed.data,
      likeCount: row.like_count,
      likedByViewer: row.liked_by_viewer,
      viewerReaction: row.viewer_reaction ?? null,
      commentCount: row.comment_count,
    };
  }
  const parsed = workoutPostSchema.safeParse(row.payload);
  if (!parsed.success) return null;
  const wp = parsed.data;
  const safeSummary = wp.hideWeights
    ? {
        durationMinutes: wp.summary.durationMinutes,
        totalSets: wp.summary.totalSets,
        exerciseCount: wp.summary.exerciseCount,
        prCount: wp.summary.prCount,
      }
    : wp.summary;
  return {
    kind: 'WORKOUT_POST',
    id: row.id,
    authorId: row.author_id,
    visibility: row.visibility,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    workoutPost: { ...wp, summary: safeSummary },
    likeCount: row.like_count,
    likedByViewer: row.liked_by_viewer,
    viewerReaction: row.viewer_reaction ?? null,
    commentCount: row.comment_count,
  };
}

/**
 * Supabase RPC transport for public profile discovery & remote following/community feeds.
 * Strictly relies on authenticated JWT + server-side privacy enforcement.
 */
export function createSupabaseSocialDiscoveryProvider(
  auth: AuthService,
  url = process.env.EXPO_PUBLIC_SUPABASE_URL,
  key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  fetchFn: typeof fetch = fetch,
): RemoteSocialDiscoveryProvider {
  async function rpc(
    name: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    if (!url || !key) throw new DomainError('CONFIG_REQUIRED');
    let session = auth.getState().session;
    if (!session) throw new DomainError('AUTH_SESSION_EXPIRED');

    let refreshedBeforeRequest = false;
    if (Date.parse(session.expiresAt) <= Date.now() + 15_000) {
      session = (await auth.refreshSession()).session;
      refreshedBeforeRequest = true;
    }
    if (!session) throw new DomainError('AUTH_SESSION_EXPIRED');

    const send = (accessToken: string) =>
      fetchFn(`${url.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(params),
      });

    let response = await send(session.accessToken);
    if (response.status === 401 && !refreshedBeforeRequest) {
      const refreshed = (await auth.refreshSession()).session;
      if (!refreshed) throw new DomainError('AUTH_SESSION_EXPIRED');
      response = await send(refreshed.accessToken);
    }
    if (!response.ok) {
      throw new DomainError('SYNC_TRANSPORT');
    }
    return response.json();
  }

  return {
    async discoverPublicProfiles(
      query = '',
      limit = 30,
    ): Promise<DiscoverableProfile[]> {
      const raw = await rpc('discover_public_profiles', {
        p_query: query.trim(),
        p_limit: Math.max(1, Math.min(50, limit)),
      });
      const parsed = z.array(remoteDiscoverProfileRowSchema).safeParse(raw);
      if (!parsed.success) return [];
      return parsed.data
        .filter((row) => row.account_visibility === 'PUBLIC')
        .map(mapDiscoverProfile);
    },

    async getPublicProfileDetail(
      targetUserId: string,
    ): Promise<ProfileAccessResult> {
      const raw = await rpc('get_public_profile_detail', {
        p_target_user_id: targetUserId,
      });
      const parsed = remoteProfileDetailSchema.safeParse(raw);
      if (!parsed.success) {
        return { access: 'NOT_FOUND', userId: targetUserId };
      }
      const data = parsed.data;
      if (data.access === 'BLOCKED') {
        return { access: 'BLOCKED', userId: data.user_id };
      }
      if (data.access === 'NOT_FOUND') {
        return { access: 'NOT_FOUND', userId: data.user_id };
      }
      if (data.access === 'PRIVATE_LOCKED' || !data.profile) {
        return {
          access: 'PRIVATE_LOCKED',
          userId: data.user_id,
          ...(data.display_name ? { displayName: data.display_name } : {}),
          ...(data.username ? { username: data.username } : {}),
        };
      }
      const profile = mapDiscoverProfile(data.profile);
      if (data.access === 'PUBLIC' && profile.accountVisibility !== 'PUBLIC') {
        return {
          access: 'PRIVATE_LOCKED',
          userId: profile.userId,
          displayName: profile.displayName,
          ...(profile.username ? { username: profile.username } : {}),
        };
      }
      const posts = (data.posts ?? [])
        .map(mapRemoteFeedRow)
        .filter((item): item is FeedItem => item !== null);
      return {
        access: data.access,
        profile,
        posts,
      };
    },

    async listRemoteFeed(
      scope: FeedScope,
      limit = 30,
    ): Promise<RemoteFeedPage> {
      const raw = await rpc('list_remote_social_feed', {
        p_scope: scope,
        p_limit: Math.max(1, Math.min(50, limit)),
      });
      const parsed = z.array(remoteFeedItemRowSchema).safeParse(raw);
      if (!parsed.success) {
        return { items: [], authorNames: {}, authorVisibility: {} };
      }
      const items: FeedItem[] = [];
      const authorNames: Record<string, string> = {};
      const authorVisibility: Record<string, AccountVisibility> = {};
      for (const row of parsed.data) {
        const mapped = mapRemoteFeedRow(row);
        if (!mapped) continue;
        items.push(mapped);
        const resolvedName =
          row.author_display_name?.trim() ||
          (row.author_username ? `@${row.author_username}` : '');
        if (resolvedName) {
          authorNames[row.author_id] = resolvedName;
        }
        if (row.author_visibility) {
          authorVisibility[row.author_id] = row.author_visibility;
        }
      }
      return { items, authorNames, authorVisibility };
    },
  };
}
