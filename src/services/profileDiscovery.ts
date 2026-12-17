import type { SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import type {
  AccountVisibility,
  FitnessGoal,
  TrainingInterest,
  UserProfile,
} from '../types/authSync';
import type { FeedItem, FeedScope } from './socialFeed';
import {
  listAllBlockedRelationsForUser,
  listFollowers,
  listFollowing,
} from './socialGraph';

export interface DiscoverableProfile {
  userId: string;
  displayName: string;
  username?: string;
  avatarUrl?: string;
  bio?: string;
  accountVisibility: AccountVisibility;
  trainingInterest?: TrainingInterest;
  fitnessGoal?: FitnessGoal;
  weeklySessions?: number;
  followerCount: number;
  followingCount: number;
  publicPostCount: number;
}

export type ProfileAccessResult =
  | {
      access: 'OWNER' | 'PUBLIC';
      profile: DiscoverableProfile;
      posts: FeedItem[];
    }
  | {
      access: 'PRIVATE_LOCKED';
      userId: string;
      displayName?: string;
      username?: string;
    }
  | {
      access: 'BLOCKED';
      userId: string;
    }
  | {
      access: 'NOT_FOUND';
      userId: string;
    };

export interface RemoteFeedPage {
  items: FeedItem[];
  authorNames: Record<string, string>;
  authorVisibility: Record<string, AccountVisibility>;
}

export interface RemoteSocialDiscoveryProvider {
  discoverPublicProfiles(
    query?: string,
    limit?: number,
  ): Promise<DiscoverableProfile[]>;
  getPublicProfileDetail(targetUserId: string): Promise<ProfileAccessResult>;
  listRemoteFeed(scope: FeedScope, limit?: number): Promise<RemoteFeedPage>;
}

/**
 * Strict privacy-first helper: a profile is public ONLY when explicitly set to `'PUBLIC'`.
 * Undefined, null, or `'PRIVATE'` are ALWAYS treated as private.
 */
export function isProfilePublic(
  profile: { accountVisibility?: AccountVisibility | null } | null | undefined,
): boolean {
  return profile?.accountVisibility === 'PUBLIC';
}

export interface FilterDiscoverableProfilesOptions {
  viewerId: string;
  blockedIds?: readonly string[];
  query?: string;
  limit?: number;
}

/**
 * Pure filter enforcing strict discovery privacy:
 * - Excludes viewer's own profile.
 * - Excludes blocked users (both directions).
 * - Excludes ALL non-public profiles (`accountVisibility !== 'PUBLIC'`).
 * - Applies case-insensitive search on displayName, @username, and bio.
 */
export function filterDiscoverableProfiles(
  candidates: readonly DiscoverableProfile[],
  options: FilterDiscoverableProfilesOptions,
): DiscoverableProfile[] {
  const blocked = new Set(options.blockedIds ?? []);
  const q = (options.query ?? '').trim().replace(/^@/, '').toLowerCase();
  const limit = Math.max(1, Math.min(100, options.limit ?? 30));

  const seen = new Set<string>();
  const result: DiscoverableProfile[] = [];

  for (const candidate of candidates) {
    if (seen.has(candidate.userId)) continue;
    if (candidate.userId === options.viewerId) continue;
    if (blocked.has(candidate.userId)) continue;
    if (!isProfilePublic(candidate)) continue;

    if (q.length > 0) {
      const haystacks = [
        candidate.displayName,
        candidate.username ?? '',
        candidate.bio ?? '',
      ];
      const matched = haystacks.some((h) => h.toLowerCase().includes(q));
      if (!matched) continue;
    }

    seen.add(candidate.userId);
    result.push(candidate);
    if (result.length >= limit) break;
  }

  return result;
}

/**
 * Pure access gate enforcing:
 * - Blocked users -> BLOCKED (zero data).
 * - Missing profile -> NOT_FOUND.
 * - Own profile -> OWNER (full view).
 * - Non-public profile -> PRIVATE_LOCKED (no bio, no counts, no posts).
 * - Public profile -> PUBLIC (public profile info + PUBLIC posts only).
 */
export function resolveProfileAccess(
  viewerId: string,
  target: DiscoverableProfile | null | undefined,
  options: {
    targetUserId: string;
    blockedIds?: readonly string[];
    posts?: readonly FeedItem[];
    isFollower?: boolean;
  },
): ProfileAccessResult {
  const blocked = new Set(options.blockedIds ?? []);
  if (blocked.has(options.targetUserId)) {
    return { access: 'BLOCKED', userId: options.targetUserId };
  }
  if (!target) {
    return { access: 'NOT_FOUND', userId: options.targetUserId };
  }
  const targetPosts = options.posts ?? [];
  if (target.userId === viewerId) {
    return {
      access: 'OWNER',
      profile: target,
      posts: [...targetPosts],
    };
  }
  if (!isProfilePublic(target)) {
    return {
      access: 'PRIVATE_LOCKED',
      userId: target.userId,
      displayName: target.displayName,
      ...(target.username ? { username: target.username } : {}),
    };
  }
  const visiblePosts = targetPosts.filter(
    (item) =>
      item.authorId === target.userId &&
      (item.visibility === 'PUBLIC' ||
        (options.isFollower === true && item.visibility === 'FRIENDS')),
  );
  return {
    access: 'PUBLIC',
    profile: target,
    posts: visiblePosts,
  };
}

function toDiscoverableFromLocalProfile(
  profile: UserProfile,
  counts: {
    followerCount: number;
    followingCount: number;
    publicPostCount: number;
  },
): DiscoverableProfile {
  const displayName =
    profile.displayName?.trim() ||
    (profile.username ? `@${profile.username}` : 'Membre');
  return {
    userId: profile.ownerId,
    displayName,
    ...(profile.username ? { username: profile.username } : {}),
    ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
    ...(profile.bio ? { bio: profile.bio } : {}),
    accountVisibility: profile.accountVisibility ?? 'PRIVATE',
    ...(profile.trainingInterest
      ? { trainingInterest: profile.trainingInterest }
      : {}),
    ...(profile.fitnessGoal ? { fitnessGoal: profile.fitnessGoal } : {}),
    ...(profile.weeklySessions !== undefined
      ? { weeklySessions: profile.weeklySessions }
      : {}),
    followerCount: counts.followerCount,
    followingCount: counts.followingCount,
    publicPostCount: counts.publicPostCount,
  };
}

/**
 * Discover public profiles from local SQLite (and optional remote Supabase provider).
 * Strictly filters out private accounts and blocked users at both layers.
 */
export async function discoverPublicProfiles(
  repo: EntityRepository,
  ownerId: string,
  options: {
    query?: string;
    limit?: number;
    remote?: RemoteSocialDiscoveryProvider | null;
  } = {},
  tx: SqlConnection = repo.db,
): Promise<DiscoverableProfile[]> {
  const [localProfiles, posts, workoutPosts, blockedIds, remoteProfiles] =
    await Promise.all([
      repo.list('user_profiles', tx),
      repo.list('posts', tx),
      repo.list('workout_posts', tx),
      listAllBlockedRelationsForUser(repo, ownerId, ownerId, tx),
      options.remote
        ? options.remote
            .discoverPublicProfiles(options.query, options.limit)
            .catch(() => [] as DiscoverableProfile[])
        : Promise.resolve<DiscoverableProfile[]>([]),
    ]);

  const publicPostsByAuthor = new Map<string, number>();
  for (const post of posts) {
    if (post.deletedAt || post.visibility !== 'PUBLIC') continue;
    publicPostsByAuthor.set(
      post.authorId,
      (publicPostsByAuthor.get(post.authorId) ?? 0) + 1,
    );
  }
  for (const wp of workoutPosts) {
    if (wp.deletedAt || wp.visibility !== 'PUBLIC') continue;
    publicPostsByAuthor.set(
      wp.authorId,
      (publicPostsByAuthor.get(wp.authorId) ?? 0) + 1,
    );
  }

  const localCandidates: DiscoverableProfile[] = [];
  for (const profile of localProfiles) {
    if (profile.deletedAt) continue;
    if (profile.ownerId === ownerId) continue;
    if (!isProfilePublic(profile)) continue;
    const [followers, following] = await Promise.all([
      listFollowers(repo, ownerId, profile.ownerId, tx),
      listFollowing(repo, ownerId, profile.ownerId, tx),
    ]);
    localCandidates.push(
      toDiscoverableFromLocalProfile(profile, {
        followerCount: followers.length,
        followingCount: following.length,
        publicPostCount: publicPostsByAuthor.get(profile.ownerId) ?? 0,
      }),
    );
  }

  // Merge remote first (authoritative), then any local-only public profiles
  const combined = [...remoteProfiles, ...localCandidates];
  return filterDiscoverableProfiles(combined, {
    viewerId: ownerId,
    blockedIds,
    query: options.query,
    limit: options.limit,
  });
}

/**
 * Inspect a target profile with strict public/private access enforcement.
 * Returns `PRIVATE_LOCKED` whenever the target account is private (or unset).
 */
export async function getDiscoverableProfileDetail(
  repo: EntityRepository,
  ownerId: string,
  targetUserId: string,
  options: {
    remote?: RemoteSocialDiscoveryProvider | null;
    localFeedItems?: readonly FeedItem[];
    knownFallback?: {
      displayName?: string;
      username?: string;
      accountVisibility?: AccountVisibility;
    };
  } = {},
  tx: SqlConnection = repo.db,
): Promise<ProfileAccessResult> {
  const [blockedIds, followingList] = await Promise.all([
    listAllBlockedRelationsForUser(repo, ownerId, ownerId, tx),
    listFollowing(repo, ownerId, ownerId, tx),
  ]);

  if (blockedIds.includes(targetUserId)) {
    return { access: 'BLOCKED', userId: targetUserId };
  }

  const isFollower = followingList.some((f) => f.followeeId === targetUserId);

  // If authenticated remote provider is available, consult it first for other users.
  if (options.remote && targetUserId !== ownerId) {
    try {
      const remoteResult =
        await options.remote.getPublicProfileDetail(targetUserId);
      if (remoteResult.access !== 'NOT_FOUND') {
        if (
          remoteResult.access === 'PUBLIC' &&
          !isProfilePublic(remoteResult.profile)
        ) {
          return {
            access: 'PRIVATE_LOCKED',
            userId: targetUserId,
            displayName: remoteResult.profile.displayName,
            ...(remoteResult.profile.username
              ? { username: remoteResult.profile.username }
              : {}),
          };
        }
        return remoteResult;
      }
    } catch {
      // Fall through to local inspection when offline/transient network failure.
    }
  }

  const localProfiles = await repo.list('user_profiles', tx);
  const localMatch = localProfiles.find(
    (p) => !p.deletedAt && p.ownerId === targetUserId,
  );

  if (localMatch) {
    const [followers, following] = await Promise.all([
      listFollowers(repo, ownerId, targetUserId, tx),
      listFollowing(repo, ownerId, targetUserId, tx),
    ]);
    const matchingPosts = (options.localFeedItems ?? []).filter(
      (item) => item.authorId === targetUserId,
    );
    const publicCount = matchingPosts.filter(
      (item) => item.visibility === 'PUBLIC',
    ).length;
    const summary = toDiscoverableFromLocalProfile(localMatch, {
      followerCount: followers.length,
      followingCount: following.length,
      publicPostCount: publicCount,
    });
    return resolveProfileAccess(ownerId, summary, {
      targetUserId,
      blockedIds,
      posts: matchingPosts,
      isFollower,
    });
  }

  if (options.knownFallback) {
    if (options.knownFallback.accountVisibility === 'PUBLIC') {
      const [followers, following] = await Promise.all([
        listFollowers(repo, ownerId, targetUserId, tx),
        listFollowing(repo, ownerId, targetUserId, tx),
      ]);
      const matchingPosts = (options.localFeedItems ?? []).filter(
        (item) => item.authorId === targetUserId,
      );
      return resolveProfileAccess(
        ownerId,
        {
          userId: targetUserId,
          displayName: options.knownFallback.displayName ?? 'Membre',
          ...(options.knownFallback.username
            ? { username: options.knownFallback.username }
            : {}),
          accountVisibility: 'PUBLIC',
          followerCount: followers.length,
          followingCount: following.length,
          publicPostCount: matchingPosts.filter(
            (item) => item.visibility === 'PUBLIC',
          ).length,
        },
        {
          targetUserId,
          blockedIds,
          posts: matchingPosts,
          isFollower,
        },
      );
    }
    return {
      access: 'PRIVATE_LOCKED',
      userId: targetUserId,
      ...(options.knownFallback.displayName
        ? { displayName: options.knownFallback.displayName }
        : {}),
      ...(options.knownFallback.username
        ? { username: options.knownFallback.username }
        : {}),
    };
  }

  return { access: 'NOT_FOUND', userId: targetUserId };
}
