import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  addComment,
  applyOptimisticLikeToggle,
  commitOptimisticLikeToggle,
  createOptimisticLikeEntry,
  createPost,
  deleteComment,
  deletePost,
  listComments,
  listMyReports,
  listVisibleFeed,
  makeLikeTargetKey,
  publishWorkoutPost,
  rollbackOptimisticLikeToggle,
  submitReport,
  toggleLike,
  type OptimisticLikeState,
} from '../src/services/socialFeed';
import {
  blockUser,
  followUser,
  getFriendIds,
  getSocialPrivacySettings,
  isBlockedBetween,
  listBlockedUserIds,
  listFollowers,
  listFollowing,
  listPendingFollowRequests,
  respondToFollowRequest,
  saveSocialPrivacySettings,
  sendFollowRequest,
  socialPrivacySettingKey,
  unblockUser,
  unfollowUser,
} from '../src/services/socialGraph';
import {
  DEFAULT_SOCIAL_PRIVACY_SETTINGS,
  reportTargetTypes,
} from '../src/types/social';
import { DomainError } from '../src/utils/errors';
import {
  optionalMedicationLogInput,
  setup,
  weightEntryInput,
} from './helpers/database';

async function expectDomainError(
  promise: Promise<unknown>,
  expectedCode: DomainError['code'],
) {
  await expect(promise).rejects.toSatisfy(
    (err: unknown) => err instanceof DomainError && err.code === expectedCode,
  );
}

async function createFinishedWorkout(
  sys: Awaited<ReturnType<typeof setup>>,
  options?: { caloriesKcal?: number },
) {
  const exercise = await sys.training.createExercise({
    name: 'Barbell Bench Press',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps'],
    equipment: 'barbell',
    trackingType: 'WEIGHT_REPS',
    instructions: 'Lower bar with control and press.',
    defaultRestSeconds: 90,
  });

  const startedAt = '2026-09-05T10:00:00.000Z';
  sys.clock.value = startedAt;
  const workout = await sys.training.start('Upper Push A');
  const item = await sys.training.addExercise(workout.id, exercise.id);

  // addExercise creates an initial set; update and complete it, then add a 2nd set
  const initialState = await sys.training.state();
  const set1 = initialState.sets.find((s) => s.workoutExerciseId === item.id)!;
  sys.clock.value = '2026-09-05T10:15:00.000Z';
  await sys.training.updateSet(set1.id, {
    type: 'NORMAL',
    weightKg: 80,
    reps: 8,
    rpe: 8,
    rir: 2,
  });
  await sys.training.completeSet(set1.id, true);

  sys.clock.value = '2026-09-05T10:25:00.000Z';
  const set2 = await sys.training.addSet(item.id);
  await sys.training.updateSet(set2.id, {
    type: 'NORMAL',
    weightKg: 80,
    reps: 8,
    rpe: 8.5,
    rir: 1,
  });
  await sys.training.completeSet(set2.id, true);

  sys.clock.value = '2026-09-05T10:45:00.000Z';
  const review = await sys.workoutSummary.review(workout.id);
  const finished = await sys.workoutSummary.finalize({
    review: review.review,
    metadata: {
      title: 'Upper Push A',
      notes: 'Felt strong',
      privacy: 'PRIVATE',
      caloriesKcal: options?.caloriesKcal ?? 420,
    },
  });

  return { workout: finished, exercise };
}

describe('social graph, privacy settings & blocking (§137–§138, §146)', () => {
  it('strictly defaults social privacy settings to PRIVATE / all opt-ins OFF and persists updates', async () => {
    const sys = await setup();
    try {
      expect(socialPrivacySettingKey(sys.ownerId)).toBe(
        `social-privacy:${sys.ownerId}`,
      );

      const initial = await getSocialPrivacySettings(sys.db, sys.ownerId);
      expect(initial).toEqual(DEFAULT_SOCIAL_PRIVACY_SETTINGS);
      expect(initial.nutritionDiaryVisibility).toBe('PRIVATE');
      expect(initial.autoPublishWorkouts).toBe(false);
      expect(initial.leaderboardOptIn).toBe(false);
      expect(initial.comparisonOptIn).toBe(false);
      expect(initial.shareBodyWeight).toBe(false);

      const updated = await saveSocialPrivacySettings(sys.db, sys.ownerId, {
        leaderboardOptIn: true,
        comparisonOptIn: true,
      });
      expect(updated.leaderboardOptIn).toBe(true);
      expect(updated.comparisonOptIn).toBe(true);
      expect(updated.nutritionDiaryVisibility).toBe('PRIVATE');
      expect(updated.autoPublishWorkouts).toBe(false);
      expect(updated.shareBodyWeight).toBe(false);

      const reloaded = await getSocialPrivacySettings(sys.db, sys.ownerId);
      expect(reloaded).toEqual(updated);
    } finally {
      sys.close();
    }
  });

  it('rejects self-follow, self-request, self-block, and self-report with SELF_ACTION_NOT_ALLOWED', async () => {
    const sys = await setup();
    try {
      await expectDomainError(
        followUser(sys.db, sys.repo, sys.ownerId, { followeeId: sys.ownerId }),
        'SELF_ACTION_NOT_ALLOWED',
      );
      await expectDomainError(
        sendFollowRequest(sys.db, sys.repo, sys.ownerId, {
          targetId: sys.ownerId,
        }),
        'SELF_ACTION_NOT_ALLOWED',
      );
      await expectDomainError(
        blockUser(sys.db, sys.repo, sys.ownerId, { blockedId: sys.ownerId }),
        'SELF_ACTION_NOT_ALLOWED',
      );
      await expectDomainError(
        submitReport(sys.db, sys.repo, sys.ownerId, {
          targetType: 'USER',
          targetId: sys.ownerId,
          reason: 'SPAM',
        }),
        'SELF_ACTION_NOT_ALLOWED',
      );
    } finally {
      sys.close();
    }
  });

  it('handles follow requests: ACCEPTED atomically creates active follow, DECLINED/CANCELLED does not', async () => {
    const sys = await setup();
    try {
      const alice = randomUUID();
      const bob = randomUUID();
      const carol = randomUUID();

      // Incoming request from Alice to owner
      const reqAlice = await sendFollowRequest(sys.db, sys.repo, sys.ownerId, {
        requesterId: alice,
        targetId: sys.ownerId,
      });
      // Incoming request from Bob to owner
      const reqBob = await sendFollowRequest(sys.db, sys.repo, sys.ownerId, {
        requesterId: bob,
        targetId: sys.ownerId,
      });
      // Outgoing request from owner to Carol
      const reqCarol = await sendFollowRequest(sys.db, sys.repo, sys.ownerId, {
        requesterId: sys.ownerId,
        targetId: carol,
      });

      const incoming = await listPendingFollowRequests(sys.repo, sys.ownerId, {
        direction: 'INCOMING',
      });
      expect(incoming.map((r) => r.id)).toHaveLength(2);

      const outgoing = await listPendingFollowRequests(sys.repo, sys.ownerId, {
        direction: 'OUTGOING',
      });
      expect(outgoing.map((r) => r.id)).toEqual([reqCarol.id]);

      // Accept Alice's request -> atomically creates active follow (alice -> owner)
      const accepted = await respondToFollowRequest(
        sys.db,
        sys.repo,
        sys.ownerId,
        { requestId: reqAlice.id, action: 'ACCEPTED' },
      );
      expect(accepted.request.status).toBe('ACCEPTED');
      expect(accepted.request.respondedAt).not.toBeNull();
      expect(accepted.follow).not.toBeNull();
      expect(accepted.follow?.followerId).toBe(alice);
      expect(accepted.follow?.followeeId).toBe(sys.ownerId);
      expect(accepted.follow?.status).toBe('ACTIVE');

      const followers = await listFollowers(sys.repo, sys.ownerId, sys.ownerId);
      expect(followers.map((f) => f.followerId)).toEqual([alice]);

      // Responding again to already-responded request fails with CONFLICT
      await expectDomainError(
        respondToFollowRequest(sys.db, sys.repo, sys.ownerId, {
          requestId: reqAlice.id,
          action: 'DECLINED',
        }),
        'CONFLICT',
      );

      // Decline Bob -> no follow created
      const declined = await respondToFollowRequest(
        sys.db,
        sys.repo,
        sys.ownerId,
        { requestId: reqBob.id, action: 'DECLINED' },
      );
      expect(declined.request.status).toBe('DECLINED');
      expect(declined.follow).toBeNull();

      // Cancel outgoing request to Carol -> no follow created
      const cancelled = await respondToFollowRequest(
        sys.db,
        sys.repo,
        sys.ownerId,
        { requestId: reqCarol.id, action: 'CANCELLED' },
      );
      expect(cancelled.request.status).toBe('CANCELLED');
      expect(cancelled.follow).toBeNull();

      expect(
        await listPendingFollowRequests(sys.repo, sys.ownerId),
      ).toHaveLength(0);
    } finally {
      sys.close();
    }
  });

  it('supports follow, unfollow, re-follow, mutual friend lookup, and atomic block severance', async () => {
    const sys = await setup();
    try {
      const friendA = randomUUID();
      const friendB = randomUUID();

      // Mutual follow with friendA, one-way follow with friendB
      await followUser(sys.db, sys.repo, sys.ownerId, { followeeId: friendA });
      await followUser(sys.db, sys.repo, sys.ownerId, {
        followerId: friendA,
        followeeId: sys.ownerId,
      });
      await followUser(sys.db, sys.repo, sys.ownerId, { followeeId: friendB });

      expect(
        (await listFollowing(sys.repo, sys.ownerId)).map((f) => f.followeeId),
      ).toHaveLength(2);
      expect(
        await getFriendIds(sys.repo, sys.ownerId, sys.ownerId, {
          mutualOnly: true,
        }),
      ).toEqual([friendA]);

      // Unfollow then re-follow friendB cleanly
      await unfollowUser(sys.db, sys.repo, sys.ownerId, {
        followeeId: friendB,
      });
      expect(
        (await listFollowing(sys.repo, sys.ownerId)).map((f) => f.followeeId),
      ).toEqual([friendA]);

      await followUser(sys.db, sys.repo, sys.ownerId, { followeeId: friendB });
      expect(
        (await listFollowing(sys.repo, sys.ownerId)).map((f) => f.followeeId),
      ).toHaveLength(2);

      // Create pending request between owner and friendA as well (other direction not followed)
      const pendingUser = randomUUID();
      await sendFollowRequest(sys.db, sys.repo, sys.ownerId, {
        requesterId: pendingUser,
        targetId: sys.ownerId,
      });

      // Block friendA -> atomically severs both follow directions
      const block = await blockUser(sys.db, sys.repo, sys.ownerId, {
        blockedId: friendA,
        reason: 'Unwanted messages',
      });
      expect(block.blockerId).toBe(sys.ownerId);
      expect(block.blockedId).toBe(friendA);
      expect(
        await isBlockedBetween(sys.repo, sys.ownerId, sys.ownerId, friendA),
      ).toBe(true);
      expect(
        await isBlockedBetween(sys.repo, sys.ownerId, friendA, sys.ownerId),
      ).toBe(true);
      expect(await listBlockedUserIds(sys.repo, sys.ownerId)).toEqual([
        friendA,
      ]);

      // Both follow directions severed!
      expect(
        (await listFollowing(sys.repo, sys.ownerId, sys.ownerId)).map(
          (f) => f.followeeId,
        ),
      ).toEqual([friendB]);
      expect(
        await listFollowers(sys.repo, sys.ownerId, sys.ownerId),
      ).toHaveLength(0);
      expect(await getFriendIds(sys.repo, sys.ownerId)).toEqual([friendB]);

      // Block pendingUser -> cancels pending request automatically
      await blockUser(sys.db, sys.repo, sys.ownerId, {
        blockedId: pendingUser,
      });
      expect(
        await listPendingFollowRequests(sys.repo, sys.ownerId),
      ).toHaveLength(0);

      // Cannot follow or request blocked user
      await expectDomainError(
        followUser(sys.db, sys.repo, sys.ownerId, { followeeId: friendA }),
        'USER_BLOCKED',
      );
      await expectDomainError(
        sendFollowRequest(sys.db, sys.repo, sys.ownerId, {
          targetId: friendA,
        }),
        'USER_BLOCKED',
      );

      // Unblock allows future actions again (does not restore old follows)
      await unblockUser(sys.db, sys.repo, sys.ownerId, { blockedId: friendA });
      expect(
        await isBlockedBetween(sys.repo, sys.ownerId, sys.ownerId, friendA),
      ).toBe(false);
      expect(
        (await listFollowing(sys.repo, sys.ownerId)).map((f) => f.followeeId),
      ).toEqual([friendB]);
    } finally {
      sys.close();
    }
  });
});

describe('workout posts, feed visibility, optimistic likes, comments & reports (§139, §143, §147, §223)', () => {
  it('publishes finished workout manually, hides weights when requested, and strictly excludes calories/weight/diary/medication', async () => {
    const sys = await setup();
    try {
      // Seed sensitive health / nutrition / body weight data that must NEVER leak into workout posts
      await sys.db.transaction(async (tx) => {
        await sys.repo.save(
          'weight_entries',
          weightEntryInput(sys.repo, { weightKg: 81.2 }),
          tx,
        );
        await sys.repo.save(
          'optional_medication_logs',
          optionalMedicationLogInput(sys.repo, {
            medicationName: 'GLP-1 Dose',
          }),
          tx,
        );
      });

      // Active workout cannot be published until finished
      const activeWorkout = await sys.training.start('In Progress');
      await expectDomainError(
        publishWorkoutPost(sys.db, sys.repo, sys.ownerId, {
          workoutId: activeWorkout.id,
          visibility: 'PUBLIC',
        }),
        'CONFLICT',
      );
      await sys.training.finish(activeWorkout.id, true);

      // Finish a real workout -> NEVER auto-publishes
      const { workout } = await createFinishedWorkout(sys, {
        caloriesKcal: 510,
      });
      expect(await sys.repo.list('workout_posts')).toHaveLength(0);

      // Explicit publish with weights visible
      const postWithWeights = await publishWorkoutPost(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          workoutId: workout.id,
          visibility: 'FRIENDS',
          caption: 'Solid bench press session',
          hideWeights: false,
        },
      );
      expect(postWithWeights.summary.durationMinutes).toBe(45);
      expect(postWithWeights.summary.totalSets).toBe(2);
      expect(postWithWeights.summary.exerciseCount).toBe(1);
      expect(postWithWeights.summary.totalVolumeKg).toBe(1280);
      expect(postWithWeights.hideWeights).toBe(false);

      // Verify zero calorie/body-weight/diary/medication leakage in serialized payload (excluding random UUIDs)
      const contentPayload = Object.fromEntries(
        Object.entries(postWithWeights).filter(
          ([key]) =>
            !['id', 'ownerId', 'workoutId', 'authorId', 'postId'].includes(key),
        ),
      );
      const serialized = JSON.stringify(contentPayload);
      expect(serialized).not.toContain('caloriesKcal');
      expect(serialized).not.toContain('510');
      expect(serialized).not.toContain('81.2');
      expect(serialized).not.toContain('GLP-1');
      expect(serialized).not.toContain('medication');

      // Explicit publish with hideWeights: true -> totalVolumeKg strictly omitted
      const postHiddenWeights = await publishWorkoutPost(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          workoutId: workout.id,
          visibility: 'PUBLIC',
          hideWeights: true,
        },
      );
      expect(postHiddenWeights.hideWeights).toBe(true);
      expect(postHiddenWeights.summary.totalVolumeKg).toBeUndefined();
      expect('totalVolumeKg' in postHiddenWeights.summary).toBe(false);
      expect(postHiddenWeights.summary.durationMinutes).toBe(45);
      expect(postHiddenWeights.summary.totalSets).toBe(2);
    } finally {
      sys.close();
    }
  });

  it('filters PRIVATE posts of others, FRIENDS posts of non-friends, and ALL content of blocked users', async () => {
    const sys = await setup();
    try {
      const friendId = randomUUID();
      const strangerId = randomUUID();
      const blockedId = randomUUID();

      await followUser(sys.db, sys.repo, sys.ownerId, { followeeId: friendId });
      await followUser(sys.db, sys.repo, sys.ownerId, {
        followeeId: blockedId,
      });

      // Owner posts
      const myPrivate = await createPost(sys.db, sys.repo, sys.ownerId, {
        visibility: 'PRIVATE',
        body: 'My private training journal note',
      });
      const myPublic = await createPost(sys.db, sys.repo, sys.ownerId, {
        visibility: 'PUBLIC',
        body: 'My public PR announcement',
      });

      // Friend posts
      const friendPrivate = await createPost(sys.db, sys.repo, sys.ownerId, {
        authorId: friendId,
        visibility: 'PRIVATE',
        body: 'Friend private post',
      });
      const friendFriends = await createPost(sys.db, sys.repo, sys.ownerId, {
        authorId: friendId,
        visibility: 'FRIENDS',
        body: 'Friend friends-only post',
      });
      const friendPublic = await createPost(sys.db, sys.repo, sys.ownerId, {
        authorId: friendId,
        visibility: 'PUBLIC',
        body: 'Friend public post',
      });

      // Stranger posts
      const strangerFriends = await createPost(sys.db, sys.repo, sys.ownerId, {
        authorId: strangerId,
        visibility: 'FRIENDS',
        body: 'Stranger friends-only post',
      });
      const strangerPublic = await createPost(sys.db, sys.repo, sys.ownerId, {
        authorId: strangerId,
        visibility: 'PUBLIC',
        body: 'Stranger public post',
      });

      // Blocked user post
      const blockedPublic = await createPost(sys.db, sys.repo, sys.ownerId, {
        authorId: blockedId,
        visibility: 'PUBLIC',
        body: 'Blocked user public post',
      });
      await blockUser(sys.db, sys.repo, sys.ownerId, { blockedId });

      // FOLLOWING scope: sees own PRIVATE/PUBLIC + friend FRIENDS/PUBLIC; NEVER friend PRIVATE, stranger, or blocked
      const followingFeed = await listVisibleFeed(sys.repo, sys.ownerId, {
        viewerId: sys.ownerId,
        scope: 'FOLLOWING',
      });
      const followingIds = followingFeed.map((i) => i.id);
      expect(followingIds).toContain(myPrivate.id);
      expect(followingIds).toContain(myPublic.id);
      expect(followingIds).toContain(friendFriends.id);
      expect(followingIds).toContain(friendPublic.id);
      expect(followingIds).not.toContain(friendPrivate.id);
      expect(followingIds).not.toContain(strangerFriends.id);
      expect(followingIds).not.toContain(strangerPublic.id);
      expect(followingIds).not.toContain(blockedPublic.id);

      // COMMUNITY scope: PUBLIC non-blocked posts only
      const communityFeed = await listVisibleFeed(sys.repo, sys.ownerId, {
        viewerId: sys.ownerId,
        scope: 'COMMUNITY',
      });
      const communityIds = communityFeed.map((i) => i.id);
      expect(communityIds).toContain(myPublic.id);
      expect(communityIds).toContain(friendPublic.id);
      expect(communityIds).toContain(strangerPublic.id);
      expect(communityIds).not.toContain(myPrivate.id);
      expect(communityIds).not.toContain(friendPrivate.id);
      expect(communityIds).not.toContain(friendFriends.id);
      expect(communityIds).not.toContain(strangerFriends.id);
      expect(communityIds).not.toContain(blockedPublic.id);

      // MINE scope: only viewer's own posts
      const myFeed = await listVisibleFeed(sys.repo, sys.ownerId, {
        viewerId: sys.ownerId,
        scope: 'MINE',
      });
      expect(myFeed.map((i) => i.id).sort()).toEqual(
        [myPrivate.id, myPublic.id].sort(),
      );

      // Delete post hides it from feed
      await deletePost(sys.db, sys.repo, sys.ownerId, myPublic.id);
      const afterDelete = await listVisibleFeed(sys.repo, sys.ownerId, {
        viewerId: sys.ownerId,
        scope: 'MINE',
      });
      expect(afterDelete.map((i) => i.id)).toEqual([myPrivate.id]);
    } finally {
      sys.close();
    }
  });

  it('supports optimistic like toggle with clean rollback on failure (§223) and real SQLite like/comment guards', async () => {
    const sys = await setup();
    try {
      const friendId = randomUUID();
      const blockedId = randomUUID();

      const post = await createPost(sys.db, sys.repo, sys.ownerId, {
        authorId: friendId,
        visibility: 'PUBLIC',
        body: 'New squat PR!',
      });

      // Pure optimistic reducer test (§223)
      const targetKey = makeLikeTargetKey('POST', post.id);
      const initialState: OptimisticLikeState = {
        [targetKey]: createOptimisticLikeEntry({
          liked: false,
          count: 3,
          reaction: null,
        }),
      };

      const { nextState: optimisticState, previousEntry } =
        applyOptimisticLikeToggle(initialState, {
          targetKey,
          reaction: 'FIRE',
        });
      expect(optimisticState[targetKey]).toEqual({
        liked: true,
        count: 4,
        reaction: 'FIRE',
        pending: true,
        error: null,
      });

      // Simulate failed DB/server write -> clean rollback restores exact prior count & state
      const rolledBack = rollbackOptimisticLikeToggle(
        optimisticState,
        targetKey,
        previousEntry,
        'Network error',
      );
      expect(rolledBack[targetKey]).toEqual({
        liked: false,
        count: 3,
        reaction: null,
        pending: false,
        error: 'Network error',
      });

      // Successful commit sets confirmed count and clears pending/error
      const committed = commitOptimisticLikeToggle(optimisticState, targetKey, {
        liked: true,
        count: 4,
        reaction: 'FIRE',
      });
      expect(committed[targetKey]).toEqual({
        liked: true,
        count: 4,
        reaction: 'FIRE',
        pending: false,
        error: null,
      });

      // Real SQLite toggleLike (like -> switch reaction -> unlike)
      const liked = await toggleLike(sys.db, sys.repo, sys.ownerId, {
        targetType: 'POST',
        targetId: post.id,
        reaction: 'LIKE',
      });
      expect(liked.liked).toBe(true);
      expect(liked.likeCount).toBe(1);

      const switched = await toggleLike(sys.db, sys.repo, sys.ownerId, {
        targetType: 'POST',
        targetId: post.id,
        reaction: 'STRONG',
      });
      expect(switched.liked).toBe(true);
      expect(switched.reaction).toBe('STRONG');
      expect(switched.likeCount).toBe(1);

      const unliked = await toggleLike(sys.db, sys.repo, sys.ownerId, {
        targetType: 'POST',
        targetId: post.id,
        reaction: 'STRONG',
      });
      expect(unliked.liked).toBe(false);
      expect(unliked.likeCount).toBe(0);

      // Comments: allowed for unblocked user, rejected with USER_BLOCKED when blocked
      const comment = await addComment(sys.db, sys.repo, sys.ownerId, {
        targetType: 'POST',
        targetId: post.id,
        body: 'Awesome lift!',
      });
      expect(comment.body).toBe('Awesome lift!');
      expect(
        await listComments(sys.repo, sys.ownerId, {
          targetType: 'POST',
          targetId: post.id,
        }),
      ).toHaveLength(1);

      await blockUser(sys.db, sys.repo, sys.ownerId, {
        blockerId: friendId,
        blockedId,
      });
      await expectDomainError(
        addComment(sys.db, sys.repo, sys.ownerId, {
          targetType: 'POST',
          targetId: post.id,
          authorId: blockedId,
          body: 'Blocked comment attempt',
        }),
        'USER_BLOCKED',
      );

      // Delete comment removes it from listComments
      await deleteComment(sys.db, sys.repo, sys.ownerId, comment.id);
      expect(
        await listComments(sys.repo, sys.ownerId, {
          targetType: 'POST',
          targetId: post.id,
        }),
      ).toHaveLength(0);
    } finally {
      sys.close();
    }
  });

  it('supports reporting all 6 target types and rejects duplicate open report with DUPLICATE_REPORT', async () => {
    const sys = await setup();
    try {
      const targets = reportTargetTypes.map((targetType) => ({
        targetType,
        targetId: randomUUID(),
      }));

      for (const { targetType, targetId } of targets) {
        const report = await submitReport(sys.db, sys.repo, sys.ownerId, {
          targetType,
          targetId,
          reason: 'HARASSMENT',
          details: `Reporting ${targetType}`,
        });
        expect(report.targetType).toBe(targetType);
        expect(report.status).toBe('OPEN');
      }

      const myReports = await listMyReports(sys.repo, sys.ownerId);
      expect(myReports).toHaveLength(6);

      // Duplicate open report on same target fails with DUPLICATE_REPORT
      await expectDomainError(
        submitReport(sys.db, sys.repo, sys.ownerId, {
          targetType: targets[0]!.targetType,
          targetId: targets[0]!.targetId,
          reason: 'SPAM',
        }),
        'DUPLICATE_REPORT',
      );
    } finally {
      sys.close();
    }
  });

  it('persists privacy settings, follows, blocks, posts, workout posts, likes, comments, and reports across SQLite disk reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-social-feed-'));
    const dbPath = join(dir, 'social.sqlite');
    const ownerId = randomUUID();
    const friendId = randomUUID();
    const blockedId = randomUUID();
    const reportedTargetId = randomUUID();

    let postId = '';
    let workoutPostId = '';

    try {
      const first = await setup(dbPath, ownerId);
      try {
        await saveSocialPrivacySettings(first.db, ownerId, {
          leaderboardOptIn: true,
        });
        await followUser(first.db, first.repo, ownerId, {
          followeeId: friendId,
        });
        await blockUser(first.db, first.repo, ownerId, {
          blockedId,
          reason: 'Spam',
        });

        const post = await createPost(first.db, first.repo, ownerId, {
          visibility: 'PUBLIC',
          body: 'Persisted community update',
        });
        postId = post.id;

        const { workout } = await createFinishedWorkout(first);
        const workoutPost = await publishWorkoutPost(
          first.db,
          first.repo,
          ownerId,
          {
            workoutId: workout.id,
            visibility: 'FRIENDS',
            hideWeights: true,
          },
        );
        workoutPostId = workoutPost.id;

        await toggleLike(first.db, first.repo, ownerId, {
          targetType: 'POST',
          targetId: post.id,
          reaction: 'FIRE',
        });
        await addComment(first.db, first.repo, ownerId, {
          targetType: 'POST',
          targetId: post.id,
          body: 'Persisted comment',
        });
        await submitReport(first.db, first.repo, ownerId, {
          targetType: 'POST',
          targetId: reportedTargetId,
          reason: 'SPAM',
        });
      } finally {
        first.close();
      }

      // Reopen from disk
      const reopened = await setup(dbPath, ownerId);
      try {
        const privacy = await getSocialPrivacySettings(reopened.db, ownerId);
        expect(privacy.leaderboardOptIn).toBe(true);
        expect(privacy.nutritionDiaryVisibility).toBe('PRIVATE');
        expect(privacy.autoPublishWorkouts).toBe(false);

        expect(
          (await listFollowing(reopened.repo, ownerId)).map(
            (f) => f.followeeId,
          ),
        ).toEqual([friendId]);
        expect(await listBlockedUserIds(reopened.repo, ownerId)).toEqual([
          blockedId,
        ]);

        const feed = await listVisibleFeed(reopened.repo, ownerId, {
          viewerId: ownerId,
          scope: 'MINE',
        });
        expect(feed.map((i) => i.id).sort()).toEqual(
          [postId, workoutPostId].sort(),
        );

        const postItem = feed.find((i) => i.id === postId);
        expect(postItem?.likeCount).toBe(1);
        expect(postItem?.likedByViewer).toBe(true);
        expect(postItem?.viewerReaction).toBe('FIRE');
        expect(postItem?.commentCount).toBe(1);

        const workoutItem = feed.find((i) => i.id === workoutPostId);
        expect(workoutItem?.kind).toBe('WORKOUT_POST');
        if (workoutItem?.kind === 'WORKOUT_POST') {
          expect(workoutItem.workoutPost.hideWeights).toBe(true);
          expect(workoutItem.workoutPost.summary.totalVolumeKg).toBeUndefined();
        }

        const comments = await listComments(reopened.repo, ownerId, {
          targetType: 'POST',
          targetId: postId,
        });
        expect(comments.map((c) => c.body)).toEqual(['Persisted comment']);

        const reports = await listMyReports(reopened.repo, ownerId);
        expect(reports).toHaveLength(1);
        expect(reports[0]?.targetId).toBe(reportedTargetId);
      } finally {
        reopened.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
