import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  blockSchema,
  createDefaultSocialPrivacySettings,
  followRequestSchema,
  followSchema,
  socialPrivacySettingsSchema,
  type Block,
  type Follow,
  type FollowRequest,
  type SocialPrivacySettings,
} from '../types/social';
import { DomainError } from '../utils/errors';

// ---------------------------------------------------------------------------
// Privacy-First Social Settings (§137, §140, §148–§149)
// ---------------------------------------------------------------------------

export type SocialPrivacySettingsPatch = Partial<SocialPrivacySettings>;

export function socialPrivacySettingKey(ownerId: string): string {
  return `social-privacy:${ownerId}`;
}

async function readSocialPrivacySettings(
  conn: SqlConnection,
  ownerId: string,
): Promise<SocialPrivacySettings> {
  const row = await conn.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [socialPrivacySettingKey(ownerId)],
  );
  if (!row) {
    return createDefaultSocialPrivacySettings();
  }
  try {
    const parsed = socialPrivacySettingsSchema.safeParse(JSON.parse(row.value));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Fall back safely to privacy-first defaults on unreadable setting.
  }
  return createDefaultSocialPrivacySettings();
}

/**
 * Load social privacy settings for `ownerId` from `local_settings`.
 * Strictly defaults to private nutrition diary and all sharing/opt-ins OFF.
 */
export async function getSocialPrivacySettings(
  db: Database,
  ownerId: string,
): Promise<SocialPrivacySettings> {
  return readSocialPrivacySettings(db, ownerId);
}

/**
 * Validate and persist a partial update to social privacy settings in `local_settings`.
 */
export async function saveSocialPrivacySettings(
  db: Database,
  ownerId: string,
  patch: SocialPrivacySettingsPatch,
): Promise<SocialPrivacySettings> {
  return db.transaction(async (tx) => {
    const current = await readSocialPrivacySettings(tx, ownerId);
    const merged: SocialPrivacySettings = {
      accountVisibility: patch.accountVisibility ?? current.accountVisibility,
      nutritionDiaryVisibility:
        patch.nutritionDiaryVisibility ?? current.nutritionDiaryVisibility,
      leaderboardOptIn: patch.leaderboardOptIn ?? current.leaderboardOptIn,
      comparisonOptIn: patch.comparisonOptIn ?? current.comparisonOptIn,
      autoPublishWorkouts:
        patch.autoPublishWorkouts ?? current.autoPublishWorkouts,
      shareBodyWeight: patch.shareBodyWeight ?? current.shareBodyWeight,
    };
    const validated = socialPrivacySettingsSchema.parse(merged);
    await tx.run(
      'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [socialPrivacySettingKey(ownerId), JSON.stringify(validated)],
    );
    return validated;
  });
}

// ---------------------------------------------------------------------------
// Input / Output Contracts (§138, §146)
// ---------------------------------------------------------------------------

export interface FollowUserInput {
  followeeId: string;
  followerId?: string;
}

export interface UnfollowUserInput {
  followeeId: string;
  followerId?: string;
}

export interface SendFollowRequestInput {
  targetId: string;
  requesterId?: string;
}

export type FollowRequestResponseAction = 'ACCEPTED' | 'DECLINED' | 'CANCELLED';

export interface RespondToFollowRequestInput {
  requestId: string;
  action: FollowRequestResponseAction;
}

export interface RespondToFollowRequestResult {
  request: FollowRequest;
  follow: Follow | null;
}

export interface ListPendingFollowRequestsOptions {
  targetId?: string;
  requesterId?: string;
  direction?: 'INCOMING' | 'OUTGOING' | 'ALL';
}

export interface GetFriendIdsOptions {
  mutualOnly?: boolean;
}

export interface BlockUserInput {
  blockedId: string;
  blockerId?: string;
  reason?: string;
}

export interface UnblockUserInput {
  blockedId: string;
  blockerId?: string;
}

// ---------------------------------------------------------------------------
// Internal Validation & Helpers
// ---------------------------------------------------------------------------

const uuidSchema = z.uuid();
const responseActionSchema = z.enum(['ACCEPTED', 'DECLINED', 'CANCELLED']);

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function assertNotSelf(actorId: string, targetId: string): void {
  if (actorId === targetId) {
    throw new DomainError('SELF_ACTION_NOT_ALLOWED');
  }
}

function normalizeOptionalReason(reason?: string): string | undefined {
  if (reason === undefined) return undefined;
  const trimmed = reason.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function compareCreatedDesc(
  a: { createdAt: string; id: string },
  b: { createdAt: string; id: string },
): number {
  return b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);
}

async function upsertActiveFollow(
  repo: EntityRepository,
  followerId: string,
  followeeId: string,
  tx: SqlConnection,
): Promise<Follow> {
  const allFollows = await repo.list('follows', tx);
  const existing = allFollows.find(
    (row) =>
      !row.deletedAt &&
      row.followerId === followerId &&
      row.followeeId === followeeId,
  );
  if (existing) {
    if (existing.status === 'ACTIVE') {
      return existing;
    }
    return repo.save('follows', { ...existing, status: 'ACTIVE' }, tx);
  }
  const candidate = followSchema.parse({
    ...repo.base(),
    followerId,
    followeeId,
    status: 'ACTIVE',
    deletedAt: null,
  });
  return repo.save('follows', candidate, tx);
}

// ---------------------------------------------------------------------------
// Blocking (§146)
// ---------------------------------------------------------------------------

/** Check whether an active block exists in either direction between `userA` and `userB`. */
export async function isBlockedBetween(
  repo: EntityRepository,
  ownerId: string,
  userA: string,
  userB: string,
  tx: SqlConnection = repo.db,
): Promise<boolean> {
  assertOwner(repo, ownerId);
  const a = uuidSchema.parse(userA);
  const b = uuidSchema.parse(userB);
  if (a === b) return false;
  const blocks = await repo.list('blocks', tx);
  return blocks.some(
    (row) =>
      !row.deletedAt &&
      ((row.blockerId === a && row.blockedId === b) ||
        (row.blockerId === b && row.blockedId === a)),
  );
}

/** Return sorted unique user IDs blocked in either direction relative to `userId`. */
export async function listAllBlockedRelationsForUser(
  repo: EntityRepository,
  ownerId: string,
  userId: string = ownerId,
  tx: SqlConnection = repo.db,
): Promise<string[]> {
  assertOwner(repo, ownerId);
  const uid = uuidSchema.parse(userId);
  const blocks = await repo.list('blocks', tx);
  const related = new Set<string>();
  for (const row of blocks) {
    if (row.deletedAt) continue;
    if (row.blockerId === uid) related.add(row.blockedId);
    if (row.blockedId === uid) related.add(row.blockerId);
  }
  return [...related].sort();
}

/**
 * Block a user: rejects self-block (`SELF_ACTION_NOT_ALLOWED`), atomically creates
 * an active `blocks` row, and severs all active `follows` and pending `follow_requests`
 * between the two users in both directions.
 */
export async function blockUser(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: BlockUserInput,
): Promise<Block> {
  assertOwner(repo, ownerId);
  const blockerId = uuidSchema.parse(input.blockerId ?? ownerId);
  const blockedId = uuidSchema.parse(input.blockedId);
  assertNotSelf(blockerId, blockedId);
  const reason = normalizeOptionalReason(input.reason);

  return db.transaction(async (tx) => {
    const existingBlocks = await repo.list('blocks', tx);
    const activeBlock = existingBlocks.find(
      (row) =>
        !row.deletedAt &&
        row.blockerId === blockerId &&
        row.blockedId === blockedId,
    );

    let savedBlock: Block;
    if (activeBlock) {
      if (reason !== undefined && reason !== activeBlock.reason) {
        savedBlock = await repo.save('blocks', { ...activeBlock, reason }, tx);
      } else {
        savedBlock = activeBlock;
      }
    } else {
      const candidate = blockSchema.parse({
        ...repo.base(),
        blockerId,
        blockedId,
        ...(reason !== undefined ? { reason } : {}),
        deletedAt: null,
      });
      savedBlock = await repo.save('blocks', candidate, tx);
    }

    // Atomically sever active follows in both directions
    const follows = await repo.list('follows', tx);
    for (const follow of follows) {
      if (follow.deletedAt || follow.status !== 'ACTIVE') continue;
      const betweenPair =
        (follow.followerId === blockerId && follow.followeeId === blockedId) ||
        (follow.followerId === blockedId && follow.followeeId === blockerId);
      if (betweenPair) {
        await repo.save('follows', { ...follow, status: 'REMOVED' }, tx);
      }
    }

    // Atomically cancel pending follow requests in both directions
    const requests = await repo.list('follow_requests', tx);
    const now = repo.runtime.now();
    for (const req of requests) {
      if (req.deletedAt || req.status !== 'PENDING') continue;
      const betweenPair =
        (req.requesterId === blockerId && req.targetId === blockedId) ||
        (req.requesterId === blockedId && req.targetId === blockerId);
      if (betweenPair) {
        await repo.save(
          'follow_requests',
          { ...req, status: 'CANCELLED', respondedAt: now },
          tx,
        );
      }
    }

    return savedBlock;
  });
}

/** Soft-delete an active block created by `blockerId` against `blockedId`. */
export async function unblockUser(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: UnblockUserInput,
): Promise<Block> {
  assertOwner(repo, ownerId);
  const blockerId = uuidSchema.parse(input.blockerId ?? ownerId);
  const blockedId = uuidSchema.parse(input.blockedId);
  assertNotSelf(blockerId, blockedId);

  return db.transaction(async (tx) => {
    const blocks = await repo.list('blocks', tx);
    const active = blocks.find(
      (row) =>
        !row.deletedAt &&
        row.blockerId === blockerId &&
        row.blockedId === blockedId,
    );
    if (!active) {
      throw new DomainError('NOT_FOUND');
    }
    return repo.save(
      'blocks',
      { ...active, deletedAt: repo.runtime.now() },
      tx,
    );
  });
}

/** List sorted unique user IDs actively blocked by `blockerId`. */
export async function listBlockedUserIds(
  repo: EntityRepository,
  ownerId: string,
  blockerId: string = ownerId,
  tx: SqlConnection = repo.db,
): Promise<string[]> {
  assertOwner(repo, ownerId);
  const uid = uuidSchema.parse(blockerId);
  const blocks = await repo.list('blocks', tx);
  const blocked = new Set<string>();
  for (const row of blocks) {
    if (!row.deletedAt && row.blockerId === uid) {
      blocked.add(row.blockedId);
    }
  }
  return [...blocked].sort();
}

/** List active block records created by `blockerId`. */
export async function listBlocks(
  repo: EntityRepository,
  ownerId: string,
  blockerId: string = ownerId,
  tx: SqlConnection = repo.db,
): Promise<Block[]> {
  assertOwner(repo, ownerId);
  const uid = uuidSchema.parse(blockerId);
  const blocks = await repo.list('blocks', tx);
  return blocks
    .filter((row) => !row.deletedAt && row.blockerId === uid)
    .sort(compareCreatedDesc);
}

// ---------------------------------------------------------------------------
// Follows & Follow Requests (§138)
// ---------------------------------------------------------------------------

/** Follow another user immediately (for public accounts). Rejects self-follow and blocked pairs. */
export async function followUser(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: FollowUserInput,
): Promise<Follow> {
  assertOwner(repo, ownerId);
  const followerId = uuidSchema.parse(input.followerId ?? ownerId);
  const followeeId = uuidSchema.parse(input.followeeId);
  assertNotSelf(followerId, followeeId);

  return db.transaction(async (tx) => {
    if (await isBlockedBetween(repo, ownerId, followerId, followeeId, tx)) {
      throw new DomainError('USER_BLOCKED');
    }
    return upsertActiveFollow(repo, followerId, followeeId, tx);
  });
}

/** Remove an active follow relationship. */
export async function unfollowUser(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: UnfollowUserInput,
): Promise<Follow> {
  assertOwner(repo, ownerId);
  const followerId = uuidSchema.parse(input.followerId ?? ownerId);
  const followeeId = uuidSchema.parse(input.followeeId);
  assertNotSelf(followerId, followeeId);

  return db.transaction(async (tx) => {
    const follows = await repo.list('follows', tx);
    const active = follows.find(
      (row) =>
        !row.deletedAt &&
        row.followerId === followerId &&
        row.followeeId === followeeId &&
        row.status === 'ACTIVE',
    );
    if (!active) {
      throw new DomainError('NOT_FOUND');
    }
    return repo.save('follows', { ...active, status: 'REMOVED' }, tx);
  });
}

/** Send a follow request to a private account. Rejects self-request, blocked pairs, and already-active follows. */
export async function sendFollowRequest(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: SendFollowRequestInput,
): Promise<FollowRequest> {
  assertOwner(repo, ownerId);
  const requesterId = uuidSchema.parse(input.requesterId ?? ownerId);
  const targetId = uuidSchema.parse(input.targetId);
  assertNotSelf(requesterId, targetId);

  return db.transaction(async (tx) => {
    if (await isBlockedBetween(repo, ownerId, requesterId, targetId, tx)) {
      throw new DomainError('USER_BLOCKED');
    }

    const follows = await repo.list('follows', tx);
    const alreadyFollowing = follows.some(
      (row) =>
        !row.deletedAt &&
        row.followerId === requesterId &&
        row.followeeId === targetId &&
        row.status === 'ACTIVE',
    );
    if (alreadyFollowing) {
      throw new DomainError('CONFLICT');
    }

    const requests = await repo.list('follow_requests', tx);
    const existingPending = requests.find(
      (row) =>
        !row.deletedAt &&
        row.requesterId === requesterId &&
        row.targetId === targetId &&
        row.status === 'PENDING',
    );
    if (existingPending) {
      return existingPending;
    }

    const candidate = followRequestSchema.parse({
      ...repo.base(),
      requesterId,
      targetId,
      status: 'PENDING',
      respondedAt: null,
      deletedAt: null,
    });
    return repo.save('follow_requests', candidate, tx);
  });
}

/**
 * Respond to a pending follow request.
 * - `ACCEPTED` atomically marks the request accepted AND creates/reactivates an active `follows` row.
 * - `DECLINED` or `CANCELLED` marks the request accordingly without creating a follow.
 */
export async function respondToFollowRequest(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: RespondToFollowRequestInput,
): Promise<RespondToFollowRequestResult> {
  assertOwner(repo, ownerId);
  const requestId = uuidSchema.parse(input.requestId);
  const action = responseActionSchema.parse(input.action);

  return db.transaction(async (tx) => {
    const existing = await repo.get('follow_requests', requestId, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    if (existing.status !== 'PENDING') {
      throw new DomainError('CONFLICT');
    }

    if (
      action === 'ACCEPTED' &&
      (await isBlockedBetween(
        repo,
        ownerId,
        existing.requesterId,
        existing.targetId,
        tx,
      ))
    ) {
      throw new DomainError('USER_BLOCKED');
    }

    const updatedRequest = await repo.save(
      'follow_requests',
      {
        ...existing,
        status: action,
        respondedAt: repo.runtime.now(),
      },
      tx,
    );

    if (action === 'ACCEPTED') {
      const follow = await upsertActiveFollow(
        repo,
        existing.requesterId,
        existing.targetId,
        tx,
      );
      return { request: updatedRequest, follow };
    }

    return { request: updatedRequest, follow: null };
  });
}

/** List active `follows` where `followerId === userId`. */
export async function listFollowing(
  repo: EntityRepository,
  ownerId: string,
  userId: string = ownerId,
  tx: SqlConnection = repo.db,
): Promise<Follow[]> {
  assertOwner(repo, ownerId);
  const uid = uuidSchema.parse(userId);
  const follows = await repo.list('follows', tx);
  return follows
    .filter(
      (row) =>
        !row.deletedAt && row.followerId === uid && row.status === 'ACTIVE',
    )
    .sort(compareCreatedDesc);
}

/** List active `follows` where `followeeId === userId`. */
export async function listFollowers(
  repo: EntityRepository,
  ownerId: string,
  userId: string = ownerId,
  tx: SqlConnection = repo.db,
): Promise<Follow[]> {
  assertOwner(repo, ownerId);
  const uid = uuidSchema.parse(userId);
  const follows = await repo.list('follows', tx);
  return follows
    .filter(
      (row) =>
        !row.deletedAt && row.followeeId === uid && row.status === 'ACTIVE',
    )
    .sort(compareCreatedDesc);
}

/** List pending non-deleted follow requests, optionally scoped by direction, target, or requester. */
export async function listPendingFollowRequests(
  repo: EntityRepository,
  ownerId: string,
  options: ListPendingFollowRequestsOptions = {},
  tx: SqlConnection = repo.db,
): Promise<FollowRequest[]> {
  assertOwner(repo, ownerId);
  const targetId = options.targetId
    ? uuidSchema.parse(options.targetId)
    : undefined;
  const requesterId = options.requesterId
    ? uuidSchema.parse(options.requesterId)
    : undefined;

  const requests = await repo.list('follow_requests', tx);
  return requests
    .filter((row) => {
      if (row.deletedAt || row.status !== 'PENDING') return false;
      if (targetId && row.targetId !== targetId) return false;
      if (requesterId && row.requesterId !== requesterId) return false;
      if (options.direction === 'INCOMING' && row.targetId !== ownerId) {
        return false;
      }
      if (options.direction === 'OUTGOING' && row.requesterId !== ownerId) {
        return false;
      }
      return true;
    })
    .sort(compareCreatedDesc);
}

/**
 * Return sorted unique friend IDs for `userId`, always excluding blocked users.
 * - Default (`mutualOnly: false`): users actively followed by `userId`.
 * - `mutualOnly: true`: users with an active mutual follow in both directions.
 */
export async function getFriendIds(
  repo: EntityRepository,
  ownerId: string,
  userId: string = ownerId,
  options: GetFriendIdsOptions = {},
  tx: SqlConnection = repo.db,
): Promise<string[]> {
  assertOwner(repo, ownerId);
  const uid = uuidSchema.parse(userId);
  const [follows, blockedRelations] = await Promise.all([
    repo.list('follows', tx),
    listAllBlockedRelationsForUser(repo, ownerId, uid, tx),
  ]);
  const blockedSet = new Set(blockedRelations);

  const followingSet = new Set<string>();
  const followerSet = new Set<string>();
  for (const row of follows) {
    if (row.deletedAt || row.status !== 'ACTIVE') continue;
    if (row.followerId === uid && !blockedSet.has(row.followeeId)) {
      followingSet.add(row.followeeId);
    }
    if (row.followeeId === uid && !blockedSet.has(row.followerId)) {
      followerSet.add(row.followerId);
    }
  }

  if (options.mutualOnly) {
    return [...followingSet].filter((id) => followerSet.has(id)).sort();
  }
  return [...followingSet].sort();
}
