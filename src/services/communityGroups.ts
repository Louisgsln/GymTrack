import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  communityGroupSchema,
  groupCommentSchema,
  groupMemberRoleSchema,
  groupMemberSchema,
  groupMemberStatusSchema,
  groupPostSchema,
  groupVisibilitySchema,
  type CommunityGroup,
  type GroupComment,
  type GroupMember,
  type GroupMemberRole,
  type GroupMemberStatus,
  type GroupPost,
  type GroupVisibility,
} from '../types/social';
import { DomainError } from '../utils/errors';

// ---------------------------------------------------------------------------
// Input / Output Contracts (§144–§145)
// ---------------------------------------------------------------------------

export interface CreateCommunityGroupInput {
  name: string;
  slug?: string;
  description?: string;
  visibility?: GroupVisibility;
  requiresPostModeration?: boolean;
  createdBy?: string;
}

export interface CreateCommunityGroupResult {
  group: CommunityGroup;
  membership: GroupMember;
}

export interface ListCommunityGroupsOptions {
  visibility?: GroupVisibility;
  includeArchived?: boolean;
  query?: string;
}

export interface ListGroupMembersOptions {
  status?: GroupMemberStatus;
  role?: GroupMemberRole;
}

export interface JoinCommunityGroupInput {
  groupId: string;
  userId: string;
}

export interface ApproveGroupMemberInput {
  groupId: string;
  moderatorId: string;
  userId: string;
}

export interface SetGroupMemberRoleInput {
  groupId: string;
  actorId: string;
  userId: string;
  role: GroupMemberRole;
}

export interface BanGroupMemberInput {
  groupId: string;
  moderatorId: string;
  userId: string;
}

export interface LeaveCommunityGroupInput {
  groupId: string;
  userId: string;
}

export interface CreateGroupPostInput {
  groupId: string;
  authorId: string;
  title?: string;
  body: string;
}

export type GroupPostModerationDecision = 'APPROVED' | 'REJECTED' | 'REMOVED';

export interface ModerateGroupPostInput {
  groupPostId: string;
  moderatorId: string;
  decision: GroupPostModerationDecision;
}

export interface ListGroupPostsOptions {
  groupId: string;
  viewerId?: string;
  includePendingForModerator?: boolean;
  blockedIds?: readonly string[] | ReadonlySet<string>;
}

export interface AddGroupCommentInput {
  groupPostId: string;
  authorId: string;
  body: string;
  blockedIds?: readonly string[] | ReadonlySet<string>;
}

export interface ListGroupCommentsOptions {
  groupPostId: string;
  viewerId?: string;
  blockedIds?: readonly string[] | ReadonlySet<string>;
}

// ---------------------------------------------------------------------------
// Internal Validation & Lookup Helpers
// ---------------------------------------------------------------------------

const uuidSchema = z.uuid();
const moderationDecisionSchema = z.enum(['APPROVED', 'REJECTED', 'REMOVED']);

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

export function slugifyGroupName(name: string): string {
  const normalized = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  if (normalized.length >= 2) {
    return normalized;
  }
  return `group-${normalized || 'community'}`;
}

function normalizeOptionalTrimmed(
  value: string | undefined,
): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function isModeratorRole(role: GroupMemberRole): boolean {
  return role === 'OWNER' || role === 'MODERATOR';
}

async function getActiveGroup(
  repo: EntityRepository,
  groupId: string,
  tx: SqlConnection,
): Promise<CommunityGroup> {
  const validGroupId = uuidSchema.parse(groupId);
  try {
    const group = await repo.get('community_groups', validGroupId, tx);
    if (group.deletedAt) {
      throw new DomainError('GROUP_NOT_FOUND');
    }
    return group;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('GROUP_NOT_FOUND');
    }
    throw error;
  }
}

async function listActiveMembersForGroup(
  repo: EntityRepository,
  groupId: string,
  tx: SqlConnection,
): Promise<GroupMember[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM group_members WHERE owner_id = ? AND group_id = ? ORDER BY rowid',
    [repo.ownerId, groupId],
  );
  const result: GroupMember[] = [];
  for (const row of rows) {
    const member = groupMemberSchema.parse(JSON.parse(row.payload));
    if (!member.deletedAt) {
      result.push(member);
    }
  }
  return result;
}

function findMemberByUser(
  members: readonly GroupMember[],
  userId: string,
): GroupMember | undefined {
  return members.find((m) => m.userId === userId);
}

function assertActiveModerator(
  members: readonly GroupMember[],
  actorId: string,
): GroupMember {
  const actor = findMemberByUser(members, actorId);
  if (!actor || actor.status !== 'ACTIVE' || !isModeratorRole(actor.role)) {
    throw new DomainError('GROUP_PERMISSION_DENIED');
  }
  return actor;
}

async function resolveBlockedSet(
  repo: EntityRepository,
  blockedIds?: readonly string[] | ReadonlySet<string>,
  viewerId?: string,
  tx: SqlConnection = repo.db,
): Promise<Set<string>> {
  const result = new Set<string>();
  if (blockedIds) {
    for (const id of blockedIds) {
      result.add(id);
    }
  }
  if (viewerId) {
    const validViewer = uuidSchema.parse(viewerId);
    const blocks = await repo.list('blocks', tx);
    for (const block of blocks) {
      if (block.deletedAt) continue;
      if (block.blockerId === validViewer) {
        result.add(block.blockedId);
      } else if (block.blockedId === validViewer) {
        result.add(block.blockerId);
      }
    }
  }
  return result;
}

function comparePostsDesc(a: GroupPost, b: GroupPost): number {
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

function compareCommentsAsc(a: GroupComment, b: GroupComment): number {
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

// ---------------------------------------------------------------------------
// Community Groups & Memberships (§144)
// ---------------------------------------------------------------------------

/**
 * Atomically creates a `community_groups` record and its founding `OWNER` (`ACTIVE`)
 * membership row in `group_members`.
 */
export async function createCommunityGroup(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CreateCommunityGroupInput,
): Promise<CreateCommunityGroupResult> {
  assertOwner(repo, ownerId);

  const createdBy = uuidSchema.parse(input.createdBy ?? ownerId);
  const visibility = groupVisibilitySchema.parse(input.visibility ?? 'PUBLIC');
  const requiresPostModeration = Boolean(input.requiresPostModeration ?? false);
  const slug =
    input.slug !== undefined
      ? input.slug.trim().toLowerCase()
      : slugifyGroupName(input.name);
  const description = normalizeOptionalTrimmed(input.description);

  return db.transaction(async (tx) => {
    const existingGroups = await repo.list('community_groups', tx);
    const duplicateSlug = existingGroups.some(
      (g) => !g.deletedAt && g.slug === slug,
    );
    if (duplicateSlug) {
      throw new DomainError('CONFLICT');
    }

    const groupCandidate = communityGroupSchema.parse({
      ...repo.base(),
      name: input.name,
      slug,
      ...(description !== undefined ? { description } : {}),
      visibility,
      requiresPostModeration,
      createdBy,
      archived: false,
      deletedAt: null,
    });
    const group = await repo.save('community_groups', groupCandidate, tx);

    const memberBase = repo.base();
    const memberCandidate = groupMemberSchema.parse({
      ...memberBase,
      groupId: group.id,
      userId: createdBy,
      role: 'OWNER',
      status: 'ACTIVE',
      joinedAt: memberBase.createdAt,
      deletedAt: null,
    });
    const membership = await repo.save('group_members', memberCandidate, tx);

    return { group, membership };
  });
}

/** List non-deleted community groups for `ownerId` with optional visibility/search filters. */
export async function listCommunityGroups(
  repo: EntityRepository,
  ownerId: string,
  options: ListCommunityGroupsOptions = {},
): Promise<CommunityGroup[]> {
  assertOwner(repo, ownerId);
  const visibility = options.visibility
    ? groupVisibilitySchema.parse(options.visibility)
    : undefined;
  const query = options.query?.trim().toLowerCase();

  const all = await repo.list('community_groups');
  return all
    .filter((group) => {
      if (group.deletedAt) return false;
      if (!options.includeArchived && group.archived) return false;
      if (visibility && group.visibility !== visibility) return false;
      if (query && query.length > 0) {
        const haystack =
          `${group.name} ${group.slug} ${group.description ?? ''}`.toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name),
    );
}

/** Retrieve a single active community group by ID. */
export async function getCommunityGroup(
  repo: EntityRepository,
  ownerId: string,
  groupId: string,
): Promise<CommunityGroup> {
  assertOwner(repo, ownerId);
  return getActiveGroup(repo, groupId, repo.db);
}

/** List non-deleted memberships for a community group. */
export async function listGroupMembers(
  repo: EntityRepository,
  ownerId: string,
  groupId: string,
  options: ListGroupMembersOptions = {},
): Promise<GroupMember[]> {
  assertOwner(repo, ownerId);
  await getActiveGroup(repo, groupId, repo.db);

  const status = options.status
    ? groupMemberStatusSchema.parse(options.status)
    : undefined;
  const role = options.role
    ? groupMemberRoleSchema.parse(options.role)
    : undefined;

  const members = await listActiveMembersForGroup(repo, groupId, repo.db);
  return members.filter((member) => {
    if (status && member.status !== status) return false;
    if (role && member.role !== role) return false;
    return true;
  });
}

/**
 * Join a community group:
 * - Immediate `ACTIVE` for `PUBLIC` groups
 * - `PENDING` approval request for `PRIVATE` groups
 * - Rejects `BANNED` users with `GROUP_PERMISSION_DENIED`
 */
export async function joinCommunityGroup(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: JoinCommunityGroupInput,
): Promise<GroupMember> {
  assertOwner(repo, ownerId);
  const validUserId = uuidSchema.parse(input.userId);

  return db.transaction(async (tx) => {
    const group = await getActiveGroup(repo, input.groupId, tx);
    if (group.archived) {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }

    const members = await listActiveMembersForGroup(repo, group.id, tx);
    const existing = findMemberByUser(members, validUserId);
    const targetStatus: GroupMemberStatus =
      group.visibility === 'PUBLIC' ? 'ACTIVE' : 'PENDING';

    if (existing) {
      if (existing.status === 'BANNED') {
        throw new DomainError('GROUP_PERMISSION_DENIED');
      }
      if (existing.status === 'ACTIVE' || existing.status === 'PENDING') {
        return existing;
      }
      // Previously LEFT -> re-join according to current group visibility
      return repo.save(
        'group_members',
        groupMemberSchema.parse({
          ...existing,
          role: 'MEMBER',
          status: targetStatus,
          joinedAt: repo.runtime.now(),
        }),
        tx,
      );
    }

    const base = repo.base();
    const candidate = groupMemberSchema.parse({
      ...base,
      groupId: group.id,
      userId: validUserId,
      role: 'MEMBER',
      status: targetStatus,
      joinedAt: base.createdAt,
      deletedAt: null,
    });
    return repo.save('group_members', candidate, tx);
  });
}

/** Approve a pending membership request (OWNER or MODERATOR only). */
export async function approveGroupMember(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: ApproveGroupMemberInput,
): Promise<GroupMember> {
  assertOwner(repo, ownerId);
  const validModeratorId = uuidSchema.parse(input.moderatorId);
  const validUserId = uuidSchema.parse(input.userId);

  return db.transaction(async (tx) => {
    const group = await getActiveGroup(repo, input.groupId, tx);
    const members = await listActiveMembersForGroup(repo, group.id, tx);
    assertActiveModerator(members, validModeratorId);

    const target = findMemberByUser(members, validUserId);
    if (!target) {
      throw new DomainError('NOT_FOUND');
    }
    if (target.status === 'BANNED') {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }
    if (target.status === 'ACTIVE') {
      return target;
    }

    return repo.save(
      'group_members',
      groupMemberSchema.parse({
        ...target,
        status: 'ACTIVE',
        joinedAt: repo.runtime.now(),
      }),
      tx,
    );
  });
}

/** Change a group member's role (OWNER or MODERATOR only; OWNER-only for OWNER transitions). */
export async function setGroupMemberRole(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: SetGroupMemberRoleInput,
): Promise<GroupMember> {
  assertOwner(repo, ownerId);
  const validActorId = uuidSchema.parse(input.actorId);
  const validUserId = uuidSchema.parse(input.userId);
  const nextRole = groupMemberRoleSchema.parse(input.role);

  return db.transaction(async (tx) => {
    const group = await getActiveGroup(repo, input.groupId, tx);
    const members = await listActiveMembersForGroup(repo, group.id, tx);
    const actor = assertActiveModerator(members, validActorId);

    const target = findMemberByUser(members, validUserId);
    if (!target) {
      throw new DomainError('NOT_FOUND');
    }
    if (target.status !== 'ACTIVE') {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }
    if (
      (nextRole === 'OWNER' || target.role === 'OWNER') &&
      actor.role !== 'OWNER'
    ) {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }
    if (target.role === 'OWNER' && nextRole !== 'OWNER') {
      const activeOwners = members.filter(
        (m) => m.status === 'ACTIVE' && m.role === 'OWNER',
      );
      if (activeOwners.length <= 1) {
        throw new DomainError('GROUP_PERMISSION_DENIED');
      }
    }
    if (target.role === nextRole) {
      return target;
    }

    return repo.save(
      'group_members',
      groupMemberSchema.parse({
        ...target,
        role: nextRole,
      }),
      tx,
    );
  });
}

/** Ban a user from a group (OWNER or MODERATOR only; prevents self-ban and banning an OWNER). */
export async function banGroupMember(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: BanGroupMemberInput,
): Promise<GroupMember> {
  assertOwner(repo, ownerId);
  const validModeratorId = uuidSchema.parse(input.moderatorId);
  const validUserId = uuidSchema.parse(input.userId);
  if (validModeratorId === validUserId) {
    throw new DomainError('SELF_ACTION_NOT_ALLOWED');
  }

  return db.transaction(async (tx) => {
    const group = await getActiveGroup(repo, input.groupId, tx);
    const members = await listActiveMembersForGroup(repo, group.id, tx);
    const actor = assertActiveModerator(members, validModeratorId);

    const target = findMemberByUser(members, validUserId);
    if (target) {
      if (target.role === 'OWNER') {
        throw new DomainError('GROUP_PERMISSION_DENIED');
      }
      if (target.role === 'MODERATOR' && actor.role !== 'OWNER') {
        throw new DomainError('GROUP_PERMISSION_DENIED');
      }
      if (target.status === 'BANNED') {
        return target;
      }
      return repo.save(
        'group_members',
        groupMemberSchema.parse({
          ...target,
          role: 'MEMBER',
          status: 'BANNED',
        }),
        tx,
      );
    }

    const base = repo.base();
    const candidate = groupMemberSchema.parse({
      ...base,
      groupId: group.id,
      userId: validUserId,
      role: 'MEMBER',
      status: 'BANNED',
      joinedAt: base.createdAt,
      deletedAt: null,
    });
    return repo.save('group_members', candidate, tx);
  });
}

/** Leave a community group (banned users cannot clear a ban; sole active OWNER cannot leave). */
export async function leaveCommunityGroup(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LeaveCommunityGroupInput,
): Promise<GroupMember> {
  assertOwner(repo, ownerId);
  const validUserId = uuidSchema.parse(input.userId);

  return db.transaction(async (tx) => {
    const group = await getActiveGroup(repo, input.groupId, tx);
    const members = await listActiveMembersForGroup(repo, group.id, tx);
    const target = findMemberByUser(members, validUserId);
    if (!target || target.status === 'LEFT') {
      throw new DomainError('NOT_FOUND');
    }
    if (target.status === 'BANNED') {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }
    if (target.role === 'OWNER') {
      const otherOwners = members.filter(
        (m) =>
          m.status === 'ACTIVE' &&
          m.role === 'OWNER' &&
          m.userId !== validUserId,
      );
      if (otherOwners.length === 0) {
        throw new DomainError('GROUP_PERMISSION_DENIED');
      }
    }

    return repo.save(
      'group_members',
      groupMemberSchema.parse({
        ...target,
        role: 'MEMBER',
        status: 'LEFT',
      }),
      tx,
    );
  });
}

// ---------------------------------------------------------------------------
// Group Posts, Moderation Queue & Group Comments (§145)
// ---------------------------------------------------------------------------

/**
 * Create a post inside a community group:
 * - Requires active membership (`status === 'ACTIVE'`).
 * - Sets `moderationStatus = 'PENDING_REVIEW'` when `group.requiresPostModeration === true`, else `'APPROVED'`.
 */
export async function createGroupPost(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CreateGroupPostInput,
): Promise<GroupPost> {
  assertOwner(repo, ownerId);
  const validAuthorId = uuidSchema.parse(input.authorId);
  const title = normalizeOptionalTrimmed(input.title);

  return db.transaction(async (tx) => {
    const group = await getActiveGroup(repo, input.groupId, tx);
    if (group.archived) {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }

    const members = await listActiveMembersForGroup(repo, group.id, tx);
    const authorMember = findMemberByUser(members, validAuthorId);
    if (!authorMember || authorMember.status !== 'ACTIVE') {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }

    const moderationStatus = group.requiresPostModeration
      ? 'PENDING_REVIEW'
      : 'APPROVED';

    const candidate = groupPostSchema.parse({
      ...repo.base(),
      groupId: group.id,
      authorId: validAuthorId,
      ...(title !== undefined ? { title } : {}),
      body: input.body,
      moderationStatus,
      moderatedBy: null,
      moderatedAt: null,
      deletedAt: null,
    });
    return repo.save('group_posts', candidate, tx);
  });
}

/**
 * Approve, reject, or remove a group post. Strictly restricted to active OWNER or MODERATOR.
 */
export async function moderateGroupPost(
  repo: EntityRepository,
  ownerId: string,
  input: ModerateGroupPostInput,
): Promise<GroupPost> {
  assertOwner(repo, ownerId);
  const validPostId = uuidSchema.parse(input.groupPostId);
  const validModeratorId = uuidSchema.parse(input.moderatorId);
  const decision = moderationDecisionSchema.parse(input.decision);

  return repo.db.transaction(async (tx) => {
    let post: GroupPost;
    try {
      post = await repo.get('group_posts', validPostId, tx);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') {
        throw new DomainError('POST_NOT_FOUND');
      }
      throw error;
    }
    if (post.deletedAt) {
      throw new DomainError('POST_NOT_FOUND');
    }

    await getActiveGroup(repo, post.groupId, tx);
    const members = await listActiveMembersForGroup(repo, post.groupId, tx);
    assertActiveModerator(members, validModeratorId);

    return repo.save(
      'group_posts',
      groupPostSchema.parse({
        ...post,
        moderationStatus: decision,
        moderatedBy: validModeratorId,
        moderatedAt: repo.runtime.now(),
      }),
      tx,
    );
  });
}

/**
 * List group posts:
 * - Always filters out deleted posts and blocked authors (`blockedIds` + active `blocks` for `viewerId`).
 * - Always hides unapproved posts (`PENDING_REVIEW`, `REJECTED`, `REMOVED`) from regular members.
 * - Includes `PENDING_REVIEW` posts only when `includePendingForModerator` is `true` AND the viewer is an active OWNER/MODERATOR.
 */
export async function listGroupPosts(
  repo: EntityRepository,
  ownerId: string,
  options: ListGroupPostsOptions,
): Promise<GroupPost[]> {
  assertOwner(repo, ownerId);
  const group = await getActiveGroup(repo, options.groupId, repo.db);
  const members = await listActiveMembersForGroup(repo, group.id, repo.db);
  const blockedSet = await resolveBlockedSet(
    repo,
    options.blockedIds,
    options.viewerId,
    repo.db,
  );

  const effectiveViewerId = options.viewerId
    ? uuidSchema.parse(options.viewerId)
    : ownerId;
  const viewerMember = findMemberByUser(members, effectiveViewerId);
  const viewerIsModerator = Boolean(
    viewerMember &&
    viewerMember.status === 'ACTIVE' &&
    isModeratorRole(viewerMember.role),
  );
  const canSeePending =
    Boolean(options.includePendingForModerator) && viewerIsModerator;

  const allPosts = await repo.list('group_posts');
  return allPosts
    .filter((post) => {
      if (post.deletedAt) return false;
      if (post.groupId !== group.id) return false;
      if (blockedSet.has(post.authorId)) return false;
      if (post.moderationStatus === 'APPROVED') return true;
      if (canSeePending && post.moderationStatus === 'PENDING_REVIEW') {
        return true;
      }
      return false;
    })
    .sort(comparePostsDesc);
}

/**
 * Add a comment to an `APPROVED` group post.
 * Requires active membership and rejects comments on unapproved posts or involving blocked users.
 */
export async function addGroupComment(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: AddGroupCommentInput,
): Promise<GroupComment> {
  assertOwner(repo, ownerId);
  const validPostId = uuidSchema.parse(input.groupPostId);
  const validAuthorId = uuidSchema.parse(input.authorId);

  return db.transaction(async (tx) => {
    let post: GroupPost;
    try {
      post = await repo.get('group_posts', validPostId, tx);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') {
        throw new DomainError('POST_NOT_FOUND');
      }
      throw error;
    }
    if (post.deletedAt) {
      throw new DomainError('POST_NOT_FOUND');
    }
    if (post.moderationStatus !== 'APPROVED') {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }

    const group = await getActiveGroup(repo, post.groupId, tx);
    if (group.archived) {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }

    const members = await listActiveMembersForGroup(repo, group.id, tx);
    const authorMember = findMemberByUser(members, validAuthorId);
    if (!authorMember || authorMember.status !== 'ACTIVE') {
      throw new DomainError('GROUP_PERMISSION_DENIED');
    }

    const blockedSet = await resolveBlockedSet(
      repo,
      input.blockedIds,
      validAuthorId,
      tx,
    );
    if (blockedSet.has(post.authorId) || blockedSet.has(validAuthorId)) {
      throw new DomainError('USER_BLOCKED');
    }

    const candidate = groupCommentSchema.parse({
      ...repo.base(),
      groupPostId: post.id,
      groupId: group.id,
      authorId: validAuthorId,
      body: input.body,
      deletedAt: null,
    });
    return repo.save('group_comments', candidate, tx);
  });
}

/**
 * List comments on an `APPROVED` group post, filtering out deleted comments and blocked authors.
 */
export async function listGroupComments(
  repo: EntityRepository,
  ownerId: string,
  options: ListGroupCommentsOptions,
): Promise<GroupComment[]> {
  assertOwner(repo, ownerId);
  const validPostId = uuidSchema.parse(options.groupPostId);

  let post: GroupPost;
  try {
    post = await repo.get('group_posts', validPostId);
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('POST_NOT_FOUND');
    }
    throw error;
  }
  if (post.deletedAt) {
    throw new DomainError('POST_NOT_FOUND');
  }
  if (post.moderationStatus !== 'APPROVED') {
    return [];
  }

  const blockedSet = await resolveBlockedSet(
    repo,
    options.blockedIds,
    options.viewerId,
    repo.db,
  );
  const all = await repo.list('group_comments');
  return all
    .filter((comment) => {
      if (comment.deletedAt) return false;
      if (comment.groupPostId !== post.id) return false;
      if (blockedSet.has(comment.authorId)) return false;
      return true;
    })
    .sort(compareCommentsAsc);
}
