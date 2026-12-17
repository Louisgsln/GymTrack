import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { migrate } from '../src/database/migrations';
import { EntityRepository } from '../src/repositories/entities';
import {
  checkDailyQuota,
  consumeRateLimit,
  DEFAULT_RATE_LIMITS,
  purgeExpiredRateLimitBuckets,
  QuotaExceededError,
  RateLimitExceededError,
} from '../src/services/abusePrevention';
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
} from '../src/services/communityGroups';
import {
  createDomainEventBus,
  recordDomainEvent,
} from '../src/services/eventBus';
import {
  deliverNotification,
  getNotificationPreferences,
  getUnreadNotificationCount,
  isWithinQuietHours,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  saveNotificationPreferences,
  wireSocialNotificationBus,
} from '../src/services/notifications';
import { SOCIAL_NOTIFICATION_TYPES } from '../src/types/social';
import { DomainError } from '../src/utils/errors';
import { blockInput, nodeDatabase, setup } from './helpers/database';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Community Groups & Moderation (§144–§145)', () => {
  it('atomically creates a group with founding OWNER membership and handles public vs private join & bans', async () => {
    const sys = await setup();
    const { db, repo, ownerId } = sys;
    const memberA = randomUUID();
    const memberB = randomUUID();
    const bannedUser = randomUUID();

    // Public group creation atomically adds OWNER ACTIVE membership
    const { group: pubGroup, membership: ownerMembership } =
      await createCommunityGroup(db, repo, ownerId, {
        name: 'Strength Athletes',
        description: 'Evidence-based lifting group',
        visibility: 'PUBLIC',
        requiresPostModeration: false,
      });

    expect(pubGroup.slug).toBe('strength-athletes');
    expect(ownerMembership.groupId).toBe(pubGroup.id);
    expect(ownerMembership.userId).toBe(ownerId);
    expect(ownerMembership.role).toBe('OWNER');
    expect(ownerMembership.status).toBe('ACTIVE');

    // Duplicate slug rejected cleanly
    await expect(
      createCommunityGroup(db, repo, ownerId, {
        name: 'Strength Athletes Duplicate',
        slug: 'strength-athletes',
        visibility: 'PUBLIC',
      }),
    ).rejects.toThrow('CONFLICT');

    // Public group join -> immediate ACTIVE
    const pubJoin = await joinCommunityGroup(db, repo, ownerId, {
      groupId: pubGroup.id,
      userId: memberA,
    });
    expect(pubJoin.status).toBe('ACTIVE');
    expect(pubJoin.role).toBe('MEMBER');

    // Private group join -> PENDING until approved by OWNER/MODERATOR
    const { group: privGroup } = await createCommunityGroup(db, repo, ownerId, {
      name: 'Coaches Circle',
      visibility: 'PRIVATE',
      requiresPostModeration: true,
    });

    const privJoin = await joinCommunityGroup(db, repo, ownerId, {
      groupId: privGroup.id,
      userId: memberB,
    });
    expect(privJoin.status).toBe('PENDING');

    // Regular member (not moderator) cannot approve pending membership
    await expect(
      approveGroupMember(db, repo, ownerId, {
        groupId: privGroup.id,
        moderatorId: memberA,
        userId: memberB,
      }),
    ).rejects.toThrow('GROUP_PERMISSION_DENIED');

    // Owner approves pending member -> ACTIVE
    const approvedMember = await approveGroupMember(db, repo, ownerId, {
      groupId: privGroup.id,
      moderatorId: ownerId,
      userId: memberB,
    });
    expect(approvedMember.status).toBe('ACTIVE');

    // Owner promotes memberA to MODERATOR in public group; memberA bans bannedUser
    const promoted = await setGroupMemberRole(db, repo, ownerId, {
      groupId: pubGroup.id,
      actorId: ownerId,
      userId: memberA,
      role: 'MODERATOR',
    });
    expect(promoted.role).toBe('MODERATOR');

    // Moderator cannot ban OWNER or self-ban
    await expect(
      banGroupMember(db, repo, ownerId, {
        groupId: pubGroup.id,
        moderatorId: memberA,
        userId: ownerId,
      }),
    ).rejects.toThrow('GROUP_PERMISSION_DENIED');
    await expect(
      banGroupMember(db, repo, ownerId, {
        groupId: pubGroup.id,
        moderatorId: memberA,
        userId: memberA,
      }),
    ).rejects.toThrow('SELF_ACTION_NOT_ALLOWED');

    // Ban user -> subsequent join attempt rejected with GROUP_PERMISSION_DENIED
    const banned = await banGroupMember(db, repo, ownerId, {
      groupId: pubGroup.id,
      moderatorId: memberA,
      userId: bannedUser,
    });
    expect(banned.status).toBe('BANNED');

    await expect(
      joinCommunityGroup(db, repo, ownerId, {
        groupId: pubGroup.id,
        userId: bannedUser,
      }),
    ).rejects.toThrow('GROUP_PERMISSION_DENIED');

    // Banned user cannot clear ban by leaving
    await expect(
      leaveCommunityGroup(db, repo, ownerId, {
        groupId: pubGroup.id,
        userId: bannedUser,
      }),
    ).rejects.toThrow('GROUP_PERMISSION_DENIED');

    // Sole OWNER cannot leave group
    await expect(
      leaveCommunityGroup(db, repo, ownerId, {
        groupId: pubGroup.id,
        userId: ownerId,
      }),
    ).rejects.toThrow('GROUP_PERMISSION_DENIED');

    // Active moderator leaves cleanly and can rejoin public group as MEMBER
    const left = await leaveCommunityGroup(db, repo, ownerId, {
      groupId: pubGroup.id,
      userId: memberA,
    });
    expect(left.status).toBe('LEFT');

    const rejoined = await joinCommunityGroup(db, repo, ownerId, {
      groupId: pubGroup.id,
      userId: memberA,
    });
    expect(rejoined.status).toBe('ACTIVE');
    expect(rejoined.role).toBe('MEMBER');

    const listed = await listCommunityGroups(repo, ownerId, {
      query: 'coaches',
    });
    expect(listed.map((g) => g.id)).toEqual([privGroup.id]);
    expect((await getCommunityGroup(repo, ownerId, pubGroup.id)).name).toBe(
      'Strength Athletes',
    );
    expect(
      (await listGroupMembers(repo, ownerId, pubGroup.id, { status: 'ACTIVE' }))
        .length,
    ).toBe(2);
  });

  it('enforces post moderation queue, moderator-only decisions, comments on approved posts only, and blocked author filtering', async () => {
    const sys = await setup();
    const { db, repo, ownerId } = sys;
    const modId = randomUUID();
    const memberId = randomUUID();
    const blockedAuthorId = randomUUID();
    const pendingUserId = randomUUID();

    const { group } = await createCommunityGroup(db, repo, ownerId, {
      name: 'Moderated Nutrition',
      visibility: 'PRIVATE',
      requiresPostModeration: true,
    });

    // Add moderator, regular active member, blocked author, and a pending user
    for (const uid of [modId, memberId, blockedAuthorId, pendingUserId]) {
      await joinCommunityGroup(db, repo, ownerId, {
        groupId: group.id,
        userId: uid,
      });
    }
    for (const uid of [modId, memberId, blockedAuthorId]) {
      await approveGroupMember(db, repo, ownerId, {
        groupId: group.id,
        moderatorId: ownerId,
        userId: uid,
      });
    }
    await setGroupMemberRole(db, repo, ownerId, {
      groupId: group.id,
      actorId: ownerId,
      userId: modId,
      role: 'MODERATOR',
    });

    // Pending (non-active) user cannot create a post
    await expect(
      createGroupPost(db, repo, ownerId, {
        groupId: group.id,
        authorId: pendingUserId,
        body: 'Should be denied',
      }),
    ).rejects.toThrow('GROUP_PERMISSION_DENIED');

    // Active members' posts enter PENDING_REVIEW in moderated group
    const post1 = await createGroupPost(db, repo, ownerId, {
      groupId: group.id,
      authorId: memberId,
      title: 'Protein Prep',
      body: 'Batch cooking chicken and rice for the week.',
    });
    const post2 = await createGroupPost(db, repo, ownerId, {
      groupId: group.id,
      authorId: memberId,
      title: 'Spam Promo',
      body: 'Buy miracle pills now!',
    });
    const blockedPost = await createGroupPost(db, repo, ownerId, {
      groupId: group.id,
      authorId: blockedAuthorId,
      title: 'Blocked Author Post',
      body: 'Visible only to users who did not block me.',
    });

    expect(post1.moderationStatus).toBe('PENDING_REVIEW');
    expect(post2.moderationStatus).toBe('PENDING_REVIEW');

    // Regular member CANNOT moderate posts
    await expect(
      moderateGroupPost(repo, ownerId, {
        groupPostId: post1.id,
        moderatorId: memberId,
        decision: 'APPROVED',
      }),
    ).rejects.toThrow('GROUP_PERMISSION_DENIED');

    // Regular member sees 0 posts while all are PENDING_REVIEW (even if requesting includePendingForModerator)
    const memberBeforeMod = await listGroupPosts(repo, ownerId, {
      groupId: group.id,
      viewerId: memberId,
      includePendingForModerator: true,
    });
    expect(memberBeforeMod).toHaveLength(0);

    // Moderator sees pending posts when includePendingForModerator is true
    const modQueue = await listGroupPosts(repo, ownerId, {
      groupId: group.id,
      viewerId: modId,
      includePendingForModerator: true,
    });
    expect(modQueue).toHaveLength(3);

    // Comments are forbidden on unapproved posts
    await expect(
      addGroupComment(db, repo, ownerId, {
        groupPostId: post1.id,
        authorId: memberId,
        body: 'Cannot comment yet',
      }),
    ).rejects.toThrow('GROUP_PERMISSION_DENIED');

    // Moderator approves post1 & blockedPost, rejects post2
    const approvedPost1 = await moderateGroupPost(repo, ownerId, {
      groupPostId: post1.id,
      moderatorId: modId,
      decision: 'APPROVED',
    });
    expect(approvedPost1.moderationStatus).toBe('APPROVED');
    expect(approvedPost1.moderatedBy).toBe(modId);
    expect(approvedPost1.moderatedAt).toBeTruthy();

    await moderateGroupPost(repo, ownerId, {
      groupPostId: blockedPost.id,
      moderatorId: modId,
      decision: 'APPROVED',
    });

    const rejectedPost2 = await moderateGroupPost(repo, ownerId, {
      groupPostId: post2.id,
      moderatorId: modId,
      decision: 'REJECTED',
    });
    expect(rejectedPost2.moderationStatus).toBe('REJECTED');

    // Explicit blockedIds hides blocked author's approved post
    const visibleWithoutBlocked = await listGroupPosts(repo, ownerId, {
      groupId: group.id,
      viewerId: memberId,
      blockedIds: [blockedAuthorId],
    });
    expect(visibleWithoutBlocked.map((p) => p.id)).toEqual([post1.id]);

    // Comments on approved post work and filter blocked comment authors
    const comment1 = await addGroupComment(db, repo, ownerId, {
      groupPostId: post1.id,
      authorId: modId,
      body: 'Great meal prep strategy!',
    });
    await addGroupComment(db, repo, ownerId, {
      groupPostId: post1.id,
      authorId: blockedAuthorId,
      body: 'Comment from blocked user',
    });

    const filteredComments = await listGroupComments(repo, ownerId, {
      groupPostId: post1.id,
      blockedIds: [blockedAuthorId],
    });
    expect(filteredComments.map((c) => c.id)).toEqual([comment1.id]);

    // Removing an approved post hides it from regular members and comments
    const removed = await moderateGroupPost(repo, ownerId, {
      groupPostId: post1.id,
      moderatorId: ownerId,
      decision: 'REMOVED',
    });
    expect(removed.moderationStatus).toBe('REMOVED');

    const afterRemove = await listGroupPosts(repo, ownerId, {
      groupId: group.id,
      viewerId: memberId,
      blockedIds: [blockedAuthorId],
    });
    expect(afterRemove).toHaveLength(0);
    expect(
      await listGroupComments(repo, ownerId, { groupPostId: post1.id }),
    ).toEqual([]);
  });
});

describe('Notifications & Granular Preferences (§150)', () => {
  it('ignores legacy quiet hours while honoring muteAll, categories, blocked actors and read counts', async () => {
    const sys = await setup();
    const { db, repo, ownerId } = sys;
    const friendId = randomUUID();
    const blockedActorId = randomUUID();

    // Default prefs: all 14 types enabled, muteAll = false
    const defaults = await getNotificationPreferences(db, ownerId);
    expect(defaults.muteAll).toBe(false);
    expect(Object.keys(defaults.enabledTypes).sort()).toEqual(
      [...SOCIAL_NOTIFICATION_TYPES].sort(),
    );
    for (const type of SOCIAL_NOTIFICATION_TYPES) {
      expect(defaults.enabledTypes[type]).toBe(true);
    }

    // Older versions stored overnight quiet hours alongside category choices.
    const savedPrefs = await saveNotificationPreferences(db, ownerId, {
      enabledTypes: { POST_LIKE: false },
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
    expect(savedPrefs.enabledTypes.POST_LIKE).toBe(false);
    expect(savedPrefs.enabledTypes.FOLLOW_NEW).toBe(true);
    expect(savedPrefs.quietHoursStart).toBe('22:00');
    expect(savedPrefs.quietHoursEnd).toBe('07:00');

    // Local-only guarantee: notification_preferences never enters sync_queue
    const syncRows = await db.all<{ entity_type: string }>(
      `SELECT entity_type FROM sync_queue WHERE entity_type = 'notification_preferences'`,
    );
    expect(syncRows).toHaveLength(0);

    // Invalid quiet hours rejected
    await expect(
      saveNotificationPreferences(db, ownerId, { quietHoursStart: '25:99' }),
    ).rejects.toThrow('INVALID_REMINDER_TIME');

    // Pure quiet-hours check in device local time (§P1-18)
    const localIso = (hour: number, minute: number) =>
      new Date(2026, 8, 5, hour, minute, 0).toISOString();

    expect(isWithinQuietHours(localIso(23, 30), '22:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(localIso(6, 59), '22:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(localIso(12, 0), '22:00', '07:00')).toBe(false);

    // Disabled type -> suppressed
    const suppressedByType = await deliverNotification(db, repo, ownerId, {
      actorId: friendId,
      type: 'POST_LIKE',
      title: 'Like',
      body: 'Liked your post',
      nowIso: localIso(12, 0),
    });
    expect(suppressedByType).toBeNull();

    // Blocked actor (explicit blockedIds AND persisted blocks row) -> never delivered
    const suppressedByArg = await deliverNotification(db, repo, ownerId, {
      actorId: blockedActorId,
      type: 'FOLLOW_NEW',
      title: 'Blocked',
      body: 'Should never arrive',
      blockedIds: [blockedActorId],
      nowIso: localIso(12, 0),
    });
    expect(suppressedByArg).toBeNull();

    await db.transaction(async (tx) => {
      await repo.save('blocks', blockInput(repo, blockedActorId), tx);
    });
    const suppressedByDbBlock = await deliverNotification(db, repo, ownerId, {
      actorId: blockedActorId,
      type: 'POST_COMMENT',
      title: 'Blocked DB',
      body: 'Also suppressed by blocks table',
      nowIso: localIso(12, 0),
    });
    expect(suppressedByDbBlock).toBeNull();

    // Both sides of the old overnight range must allow delivery.
    const n1 = await deliverNotification(db, repo, ownerId, {
      actorId: friendId,
      type: 'FOLLOW_NEW',
      title: 'New follower',
      body: 'Alex started following you.',
      nowIso: localIso(6, 59),
    });
    const n2 = await deliverNotification(db, repo, ownerId, {
      actorId: friendId,
      type: 'GROUP_POST_APPROVED',
      title: 'Post approved',
      body: 'Your group post is now live.',
      nowIso: localIso(23, 15),
    });
    expect(n1).not.toBeNull();
    expect(n2).not.toBeNull();

    // muteAll suppresses everything
    await saveNotificationPreferences(db, ownerId, { muteAll: true });
    const suppressedByMute = await deliverNotification(db, repo, ownerId, {
      actorId: friendId,
      type: 'SYSTEM_ANNOUNCEMENT',
      title: 'Muted',
      body: 'Suppressed by muteAll',
      nowIso: localIso(13, 0),
    });
    expect(suppressedByMute).toBeNull();

    // Unread counts & mark read / mark all read
    expect(await getUnreadNotificationCount(repo, ownerId)).toBe(2);
    const list = await listNotifications(repo, ownerId);
    expect(list.map((n) => n.id)).toEqual([n2!.id, n1!.id]);

    const readOne = await markNotificationRead(repo, ownerId, n1!.id);
    expect(readOne.readAt).toBeTruthy();
    expect(await getUnreadNotificationCount(repo, ownerId)).toBe(1);

    const markedAll = await markAllNotificationsRead(repo, ownerId);
    expect(markedAll).toBe(1);
    expect(await getUnreadNotificationCount(repo, ownerId)).toBe(0);
  });

  it('retains muted categories when a legacy schedule is malformed', async () => {
    const sys = await setup();
    try {
      const { db, repo, ownerId } = sys;
      await db.run(
        'INSERT INTO notification_preferences(owner_id, payload, updated_at) VALUES (?, ?, ?)',
        [
          ownerId,
          JSON.stringify({
            enabledTypes: { POST_LIKE: false },
            quietHoursStart: '25:99',
            quietHoursEnd: '06:00',
          }),
          new Date().toISOString(),
        ],
      );
      const prefs = await getNotificationPreferences(db, ownerId);
      expect(prefs.enabledTypes.POST_LIKE).toBe(false);
      expect(
        await deliverNotification(db, repo, ownerId, {
          type: 'POST_LIKE',
          title: 'Like',
          body: 'Liked your post',
        }),
      ).toBeNull();
    } finally {
      sys.close();
    }
  });

  it('wires DomainEventBus to deliver milestone and PR notifications and unsubscribes cleanly', async () => {
    const sys = await setup();
    const { db, repo, ownerId } = sys;
    const bus = createDomainEventBus();

    const deliveredPromises: Promise<void>[] = [];
    let resolveNext: (() => void) | null = null;
    const waitForDelivery = () =>
      new Promise<void>((resolve) => {
        resolveNext = resolve;
      });

    const unsubscribe = wireSocialNotificationBus(bus, {
      db,
      repo,
      ownerId,
      onDelivered: () => {
        resolveNext?.();
        resolveNext = null;
      },
    });

    const p1 = waitForDelivery();
    deliveredPromises.push(p1);
    await recordDomainEvent(
      db,
      {
        ownerId,
        eventType: 'WORKOUT_COMPLETED',
        entityType: 'workouts',
        entityId: randomUUID(),
        payload: { prCount: 2 },
        createdAt: '2026-09-05T14:00:00.000Z',
      },
      { bus },
    );
    await p1;

    const p2 = waitForDelivery();
    await recordDomainEvent(
      db,
      {
        ownerId,
        eventType: 'DAY_COMPLETED',
        entityType: 'daily_completions',
        entityId: randomUUID(),
        diaryDate: '2026-09-05',
        payload: { streakDays: 7 },
        createdAt: '2026-09-05T15:00:00.000Z',
      },
      { bus },
    );
    await p2;

    const all = await listNotifications(repo, ownerId);
    expect(all).toHaveLength(2);
    expect(all.map((n) => n.type).sort()).toEqual([
      'STREAK_MILESTONE',
      'WORKOUT_PR_CHEER',
    ]);

    // After unsubscribe, further events produce no notifications
    unsubscribe();
    await recordDomainEvent(
      db,
      {
        ownerId,
        eventType: 'WORKOUT_COMPLETED',
        payload: { prCount: 1 },
        createdAt: '2026-09-05T16:00:00.000Z',
      },
      { bus },
    );
    expect(await listNotifications(repo, ownerId)).toHaveLength(2);
  });

  it('evaluates quiet hours using local clock and localizes PR & streak notifications in FR and EN (P1-18)', async () => {
    // Construct an exact local time at 22:30 (inside 22:00..07:00) and 07:05 (outside)
    const local2230 = new Date(2026, 8, 5, 22, 30, 0).toISOString();
    const local0705 = new Date(2026, 8, 5, 7, 5, 0).toISOString();
    expect(isWithinQuietHours(local2230, '22:00', '07:00')).toBe(true);
    expect(isWithinQuietHours(local0705, '22:00', '07:00')).toBe(false);

    // Wire DomainEventBus with FR locale -> PR & streak notifications generated in French
    const sys = await setup();
    try {
      const { db, repo, ownerId } = sys;
      const bus = createDomainEventBus();
      let resolveDelivery: (() => void) | null = null;
      const nextDelivery = () =>
        new Promise<void>((resolve) => {
          resolveDelivery = resolve;
        });

      const unsub = wireSocialNotificationBus(bus, {
        db,
        repo,
        ownerId,
        locale: 'fr',
        onDelivered: () => {
          resolveDelivery?.();
          resolveDelivery = null;
        },
      });

      const prDone = nextDelivery();
      await recordDomainEvent(
        db,
        {
          ownerId,
          eventType: 'WORKOUT_COMPLETED',
          entityType: 'workouts',
          entityId: randomUUID(),
          payload: { prCount: 2 },
          createdAt: new Date(2026, 8, 5, 14, 0, 0).toISOString(),
        },
        { bus },
      );
      await prDone;

      const streakDone = nextDelivery();
      await recordDomainEvent(
        db,
        {
          ownerId,
          eventType: 'DAY_COMPLETED',
          entityType: 'daily_completions',
          entityId: randomUUID(),
          diaryDate: '2026-09-05',
          payload: { streakDays: 14 },
          createdAt: new Date(2026, 8, 5, 15, 0, 0).toISOString(),
        },
        { bus },
      );
      await streakDone;
      unsub();

      const items = await listNotifications(repo, ownerId);
      const prNotif = items.find((n) => n.type === 'WORKOUT_PR_CHEER');
      const streakNotif = items.find((n) => n.type === 'STREAK_MILESTONE');
      expect(prNotif?.title).toBe('Nouveaux records personnels');
      expect(prNotif?.body).toContain('2 records personnels');
      expect(streakNotif?.title).toBe('Palier de régularité : 14 jours');
      expect(streakNotif?.body).toContain('14 jours');
    } finally {
      sys.close();
    }
  });
});

describe('Abuse Prevention / Rate Limiting (§225)', () => {
  it('defines default limits for all 6 actions, increments, blocks with retry info, resets expired windows, enforces daily quotas, and purges old buckets', async () => {
    const sys = await setup();
    const { db, ownerId } = sys;

    expect(Object.keys(DEFAULT_RATE_LIMITS).sort()).toEqual([
      'COMMENT_CREATE',
      'FOOD_REPORT_SUBMIT',
      'MEAL_SCAN',
      'POST_CREATE',
      'REPORT_SUBMIT',
      'SHARE_LINK_CREATE',
    ]);

    // Window increment & block
    const hit1 = await consumeRateLimit(db, ownerId, {
      action: 'POST_CREATE',
      maxHits: 2,
      windowSeconds: 60,
      nowIso: '2026-09-05T12:00:00.000Z',
    });
    expect(hit1.count).toBe(1);
    expect(hit1.remaining).toBe(1);

    const hit2 = await consumeRateLimit(db, ownerId, {
      action: 'POST_CREATE',
      maxHits: 2,
      windowSeconds: 60,
      nowIso: '2026-09-05T12:00:20.000Z',
    });
    expect(hit2.count).toBe(2);
    expect(hit2.remaining).toBe(0);

    // 3rd hit inside window throws DomainError('RATE_LIMIT_EXCEEDED') with retry info
    let caught: unknown;
    try {
      await consumeRateLimit(db, ownerId, {
        action: 'POST_CREATE',
        maxHits: 2,
        windowSeconds: 60,
        nowIso: '2026-09-05T12:00:35.000Z',
      });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(DomainError);
    expect(caught).toBeInstanceOf(RateLimitExceededError);
    expect((caught as RateLimitExceededError).code).toBe('RATE_LIMIT_EXCEEDED');
    expect((caught as RateLimitExceededError).retryAfterSeconds).toBe(25);
    expect((caught as RateLimitExceededError).resetAt).toBe(
      '2026-09-05T12:01:00.000Z',
    );

    // After window expires -> resets cleanly
    const hitAfterReset = await consumeRateLimit(db, ownerId, {
      action: 'POST_CREATE',
      maxHits: 2,
      windowSeconds: 60,
      nowIso: '2026-09-05T12:01:01.000Z',
    });
    expect(hitAfterReset.count).toBe(1);
    expect(hitAfterReset.remaining).toBe(1);

    // Daily quota guard
    const q1 = await checkDailyQuota(db, ownerId, {
      quotaKey: 'MEAL_SCAN',
      limit: 2,
      diaryDate: '2026-09-05',
      nowIso: '2026-09-05T09:00:00.000Z',
    });
    expect(q1.used).toBe(1);
    expect(q1.remaining).toBe(1);

    await checkDailyQuota(db, ownerId, {
      quotaKey: 'MEAL_SCAN',
      limit: 2,
      diaryDate: '2026-09-05',
      nowIso: '2026-09-05T10:00:00.000Z',
    });

    await expect(
      checkDailyQuota(db, ownerId, {
        quotaKey: 'MEAL_SCAN',
        limit: 2,
        diaryDate: '2026-09-05',
        nowIso: '2026-09-05T11:00:00.000Z',
      }),
    ).rejects.toThrow(QuotaExceededError);

    // Next day resets quota
    const nextDay = await checkDailyQuota(db, ownerId, {
      quotaKey: 'MEAL_SCAN',
      limit: 2,
      diaryDate: '2026-09-06',
      nowIso: '2026-09-06T08:00:00.000Z',
    });
    expect(nextDay.used).toBe(1);

    // Local-only guarantee: rate_limit_buckets never enters sync_queue
    const syncRows = await db.all<{ entity_type: string }>(
      `SELECT entity_type FROM sync_queue WHERE entity_type = 'rate_limit_buckets'`,
    );
    expect(syncRows).toHaveLength(0);

    // Purge expired buckets older than 2026-09-05T12:00:00.000Z removes the 2026-09-05 daily quota only
    const purged = await purgeExpiredRateLimitBuckets(
      db,
      '2026-09-05T12:00:00.000Z',
    );
    expect(purged).toBe(1);

    const remainingBuckets = await db.all<{ action_key: string }>(
      'SELECT action_key FROM rate_limit_buckets',
    );
    expect(remainingBuckets).toHaveLength(2);
  });
});

describe('Disk reopen persistence (SQLite v15)', () => {
  it('persists groups, moderated posts, comments, notifications, local preferences, and rate-limit buckets across SQLite close & reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-w7-groups-'));
    tempDirs.push(dir);
    const dbPath = join(dir, 'groups-notifs.sqlite');
    const ownerId = randomUUID();
    const memberId = randomUUID();

    let tick = 0;
    const runtime = {
      id: () => randomUUID(),
      now: () =>
        new Date(
          Date.parse('2026-09-05T10:00:00.000Z') + ++tick * 1000,
        ).toISOString(),
    };

    // Session 1: write data and close DB
    const conn1 = nodeDatabase(dbPath);
    let groupId = '';
    let postId = '';
    try {
      await migrate(conn1.db);
      const repo1 = new EntityRepository(conn1.db, ownerId, runtime);

      const { group } = await createCommunityGroup(conn1.db, repo1, ownerId, {
        name: 'Persistence Runners',
        visibility: 'PUBLIC',
        requiresPostModeration: true,
      });
      groupId = group.id;
      await joinCommunityGroup(conn1.db, repo1, ownerId, {
        groupId: group.id,
        userId: memberId,
      });
      const post = await createGroupPost(conn1.db, repo1, ownerId, {
        groupId: group.id,
        authorId: memberId,
        title: '10k PB',
        body: 'Ran 10k under 45 minutes!',
      });
      postId = post.id;
      await moderateGroupPost(repo1, ownerId, {
        groupPostId: post.id,
        moderatorId: ownerId,
        decision: 'APPROVED',
      });
      await addGroupComment(conn1.db, repo1, ownerId, {
        groupPostId: post.id,
        authorId: ownerId,
        body: 'Congrats on the milestone!',
      });

      await saveNotificationPreferences(conn1.db, ownerId, {
        enabledTypes: { LEADERBOARD_RANK: false },
        quietHoursStart: '23:00',
        quietHoursEnd: '06:00',
      });
      await deliverNotification(conn1.db, repo1, ownerId, {
        actorId: memberId,
        type: 'GROUP_POST_COMMENT',
        title: 'New comment',
        body: 'Congrats on the milestone!',
        nowIso: '2026-09-05T12:00:00.000Z',
      });

      await consumeRateLimit(conn1.db, ownerId, {
        action: 'POST_CREATE',
        maxHits: 2,
        windowSeconds: 3600,
        nowIso: '2026-09-05T12:00:00.000Z',
      });
    } finally {
      conn1.close();
    }

    // Session 2: reopen from disk and verify everything survived
    const conn2 = nodeDatabase(dbPath);
    try {
      await migrate(conn2.db);
      const repo2 = new EntityRepository(conn2.db, ownerId, runtime);

      const loadedGroup = await getCommunityGroup(repo2, ownerId, groupId);
      expect(loadedGroup.name).toBe('Persistence Runners');

      const posts = await listGroupPosts(repo2, ownerId, {
        groupId,
        viewerId: memberId,
      });
      expect(posts).toHaveLength(1);
      expect(posts[0]?.title).toBe('10k PB');

      const comments = await listGroupComments(repo2, ownerId, {
        groupPostId: postId,
      });
      expect(comments).toHaveLength(1);
      expect(comments[0]?.body).toBe('Congrats on the milestone!');

      const prefs = await getNotificationPreferences(conn2.db, ownerId);
      expect(prefs.enabledTypes.LEADERBOARD_RANK).toBe(false);
      expect(prefs.quietHoursStart).toBe('23:00');
      expect(await getUnreadNotificationCount(repo2, ownerId)).toBe(1);

      // Rate-limit bucket persisted: 2nd hit succeeds, 3rd blocks!
      const secondHit = await consumeRateLimit(conn2.db, ownerId, {
        action: 'POST_CREATE',
        maxHits: 2,
        windowSeconds: 3600,
        nowIso: '2026-09-05T12:10:00.000Z',
      });
      expect(secondHit.count).toBe(2);

      await expect(
        consumeRateLimit(conn2.db, ownerId, {
          action: 'POST_CREATE',
          maxHits: 2,
          windowSeconds: 3600,
          nowIso: '2026-09-05T12:20:00.000Z',
        }),
      ).rejects.toThrow('RATE_LIMIT_EXCEEDED');
    } finally {
      conn2.close();
    }
  });
});
