import { renderedText } from '../helpers/renderedText';
import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SocialFeedView } from '../../src/features/social/SocialFeedView';
import type { HealthPlatformAdapter } from '../../src/providers/healthIntegration';
import type { DayDiaryView } from '../../src/services/nutritionDiary';
import {
  applyOptimisticLikeToggle,
  commitOptimisticLikeToggle,
  createOptimisticLikeEntry,
  makeLikeTargetKey,
  type FeedItem,
  type OptimisticLikeState,
} from '../../src/services/socialFeed';
import { setup, startWithSet } from '../helpers/database';

const allDiaryEntries = (diary: DayDiaryView) => [
  ...Object.values(diary.entriesBySlot).flat(),
  ...diary.unassignedEntries,
];

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

describe('§214–§216 E2E Social, Private Diary Sharing & Health Platform Deduplication', () => {
  it('§214 Social: follow request accept -> workout post hiding weights -> optimistic like + comment -> block severs follow & hides feed -> report', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-social-'));
    const dbPath = join(dir, 'social.db');
    const ownerId = randomUUID();
    const friendId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-05T10:00:00.000Z';

      // 1. Follow request sent & accepted -> creates active follow relationship
      const req = await s.social.graph.sendFollowRequest({
        requesterId: friendId,
        targetId: ownerId,
      });
      expect(req.status).toBe('PENDING');

      const accepted = await s.social.graph.respondToFollowRequest({
        requestId: req.id,
        action: 'ACCEPTED',
      });
      expect(accepted.request.status).toBe('ACCEPTED');
      expect(accepted.follow?.followerId).toBe(friendId);
      expect(accepted.follow?.followeeId).toBe(ownerId);

      // Owner also follows friend back so friend appears in FOLLOWING feed
      await s.social.graph.follow({
        followerId: ownerId,
        followeeId: friendId,
      });
      const friends = await s.social.graph.getFriendIds(ownerId, {
        mutualOnly: true,
      });
      expect(friends).toContain(friendId);

      // 2. Finish a real workout and explicitly publish it with hideWeights: true
      const { workout, set } = await startWithSet(s);
      await s.training.updateSet(set.id, {
        weightKg: 100,
        reps: 5,
        rpe: 9,
      });
      s.clock.value = '2026-09-05T10:30:00.000Z';
      await s.training.completeSet(set.id, true);
      s.clock.value = '2026-09-05T10:45:00.000Z';
      await s.training.finish(workout.id);

      const workoutPost = await s.social.feed.publishWorkoutPost({
        workoutId: workout.id,
        visibility: 'FRIENDS',
        hideWeights: true,
        caption: 'Séance force matinale !',
      });
      expect(workoutPost.hideWeights).toBe(true);
      expect(workoutPost.summary.totalVolumeKg).toBeUndefined();
      expect(workoutPost.summary.totalSets).toBe(1);

      // Also publish a friend post visible in FOLLOWING scope
      const friendPost = await s.social.feed.createPost({
        authorId: friendId,
        visibility: 'FRIENDS',
        body: 'Bonne séance jambes aujourd’hui !',
      });

      // 3. Optimistic like transition + real SQLite like + comment on workout post
      const targetKey = makeLikeTargetKey('WORKOUT_POST', workoutPost.id);
      let likeState: OptimisticLikeState = {
        [targetKey]: createOptimisticLikeEntry({ liked: false, count: 0 }),
      };
      const optimistic = applyOptimisticLikeToggle(likeState, {
        targetKey,
        reaction: 'LIKE',
      });
      expect(optimistic.nextState[targetKey]?.liked).toBe(true);
      expect(optimistic.nextState[targetKey]?.count).toBe(1);
      expect(optimistic.nextState[targetKey]?.pending).toBe(true);

      const likeRes = await s.social.feed.toggleLike({
        targetType: 'WORKOUT_POST',
        targetId: workoutPost.id,
        reaction: 'LIKE',
        userId: friendId,
      });
      expect(likeRes.liked).toBe(true);
      expect(likeRes.likeCount).toBe(1);

      likeState = commitOptimisticLikeToggle(optimistic.nextState, targetKey, {
        liked: likeRes.liked,
        count: likeRes.likeCount,
        reaction: likeRes.reaction,
      });
      expect(likeState[targetKey]?.pending).toBe(false);

      const comment = await s.social.feed.addComment({
        targetType: 'WORKOUT_POST',
        targetId: workoutPost.id,
        body: 'Solide séance !',
        authorId: friendId,
      });
      expect(comment.body).toBe('Solide séance !');

      // Render SocialFeedView with real SQLite feed items (BEFORE block)
      const feedBeforeBlock: FeedItem[] = await s.social.feed.listVisible({
        viewerId: ownerId,
        scope: 'FOLLOWING',
      });
      expect(feedBeforeBlock.some((item) => item.id === friendPost.id)).toBe(
        true,
      );
      const myFeed = await s.social.feed.listVisible({
        viewerId: ownerId,
        scope: 'MINE',
      });
      const myWorkoutFeedItem = myFeed.find(
        (item) => item.id === workoutPost.id,
      );
      expect(myWorkoutFeedItem?.likeCount).toBe(1);
      expect(myWorkoutFeedItem?.commentCount).toBe(1);

      await act(async () => {
        root = create(
          <SocialFeedView
            locale="fr"
            viewerId={ownerId}
            scope="FOLLOWING"
            items={feedBeforeBlock}
            authorNames={{ [ownerId]: 'Alex', [friendId]: 'Sam' }}
            onChangeScope={() => {}}
            onToggleLike={async (input) => {
              const res = await s!.social.feed.toggleLike(input);
              return {
                liked: res.liked,
                likeCount: res.likeCount,
                reaction: res.reaction,
              };
            }}
          />,
        );
      });
      expect(allText()).toContain('Bonne séance jambes aujourd’hui !');

      // 4. Report friend's post & block friend -> severs follow AND hides friend's posts from feed
      const report = await s.social.feed.submitReport({
        targetType: 'POST',
        targetId: friendPost.id,
        targetOwnerId: friendId,
        reason: 'SPAM',
        details: 'Contenu indésirable',
      });
      expect(report.status).toBe('OPEN');

      await s.social.graph.block({
        blockedId: friendId,
        reason: 'Spam',
      });
      expect(await s.social.graph.isBlockedBetween(ownerId, friendId)).toBe(
        true,
      );
      expect(await s.social.graph.listFollowing(ownerId)).toEqual([]);
      expect(await s.social.graph.listFollowers(ownerId)).toEqual([]);

      const feedAfterBlock = await s.social.feed.listVisible({
        viewerId: ownerId,
        scope: 'FOLLOWING',
      });
      expect(feedAfterBlock.some((item) => item.authorId === friendId)).toBe(
        false,
      );

      // 5. Close & reopen on-disk SQLite v17 -> verify block, report, workout post & comments persist
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);
      expect(await s.social.graph.isBlockedBetween(ownerId, friendId)).toBe(
        true,
      );
      expect((await s.social.feed.listMyReports()).length).toBe(1);
      const reopenedMine = await s.social.feed.listVisible({
        viewerId: ownerId,
        scope: 'MINE',
      });
      expect(reopenedMine.some((item) => item.id === workoutPost.id)).toBe(
        true,
      );
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
        root = undefined;
      }
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('§215 Private Diary Sharing: private default -> scoped revocable link -> zero private note / medication leakage -> copyFriendMeal independent snapshot -> revoke blocks access', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-diary-share-'));
    const ownerDbPath = join(dir, 'owner.db');
    const friendDbPath = join(dir, 'friend.db');
    const ownerId = randomUUID();
    const friendId = randomUUID();
    let owner: Awaited<ReturnType<typeof setup>> | undefined;
    let friend: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      owner = await setup(ownerDbPath, ownerId);
      friend = await setup(friendDbPath, friendId);
      owner.clock.value = '2026-09-05T12:00:00.000Z';
      friend.clock.value = '2026-09-05T12:00:00.000Z';

      const ownerSlots = await owner.nutritionCore.ensureDefaultMealSlots('fr');
      const friendSlots =
        await friend.nutritionCore.ensureDefaultMealSlots('fr');
      const ownerLunch =
        ownerSlots.find((sl) => sl.key === 'LUNCH') ?? ownerSlots[0]!;
      const friendLunch =
        friendSlots.find((sl) => sl.key === 'LUNCH') ?? friendSlots[0]!;

      // 1. Verify private-by-default nutrition diary settings & denied access before permission
      const defaultPrivacy = await owner.social.graph.getPrivacySettings();
      expect(defaultPrivacy.nutritionDiaryVisibility).toBe('PRIVATE');
      await expect(
        owner.social.diarySharing.viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId: friendId,
          diaryDate: '2026-09-05',
          isFriend: true,
          isBlocked: false,
        }),
      ).rejects.toThrow();

      // 2. Owner logs lunch WITH a private diary note, a food_notes journal, water, AND a private GLP-1 medication dose
      const SECRET_NOTE = 'CONFIDENTIAL_EMOTIONAL_NOTE_991';
      const SECRET_FOOD_JOURNAL = 'PRIVATE_JOURNAL_ANXIETY_772';
      const SECRET_MED_NAME = 'SemaglutideSecretBrand';

      const ownerEntry = await owner.nutritionCore.quickAddNutrition({
        diaryDate: '2026-09-05',
        mealSlotId: ownerLunch.id,
        label: 'Bowl saumon avocat riz',
        calories: 620,
        protein: 42,
        carbs: 58,
        fat: 24,
        note: SECRET_NOTE,
      });
      await owner.nutritionCore.saveFoodNote({
        diaryDate: '2026-09-05',
        content: SECRET_FOOD_JOURNAL,
      });
      await owner.healthProgress.logWater({
        diaryDate: '2026-09-05',
        amountMl: 750,
      });
      await owner.aiSmartHealth.medication.savePrefs({
        enabled: true,
        nonMedicalAcknowledged: true,
      });
      await owner.aiSmartHealth.medication.logDose({
        medicationName: SECRET_MED_NAME,
        category: 'GLP1',
        doseValue: 0.25,
        doseUnit: 'mg',
        diaryDate: '2026-09-05',
        note: 'Private dose note',
      });

      // 3. Attempting to share notes or medication MUST throw SOCIAL_PRIVACY_DENIED
      await expect(
        owner.social.diarySharing.createPermission({
          scope: 'ACCESS_LINK',
          shareFoods: true,
          shareNotes: true,
        }),
      ).rejects.toThrow();
      await expect(
        owner.social.diarySharing.createPermission({
          scope: 'ACCESS_LINK',
          shareFoods: true,
          shareMedication: true,
        }),
      ).rejects.toThrow();

      // 4. Create scoped permission + revocable share link (raw token hashed in DB, never stored raw)
      const perm = await owner.social.diarySharing.createPermission({
        scope: 'ACCESS_LINK',
        shareCalories: true,
        shareMacros: true,
        shareFoods: true,
        shareWater: true,
      });
      const { link, rawToken } = await owner.social.diarySharing.createLink({
        permissionId: perm.id,
        label: 'Lien partage ami',
      });
      expect(rawToken.length).toBeGreaterThan(10);
      expect(link.tokenHash).toBe(
        owner.social.diarySharing.hashToken(rawToken),
      );
      expect(link.tokenHash).not.toBe(rawToken);

      // 5. Friend views owner's shared diary -> sees meal/macros/water, ZERO private notes or medication!
      const sharedView = await owner.social.diarySharing.viewSharedDiary({
        ownerRepo: owner.repo,
        viewerId: friendId,
        diaryDate: '2026-09-05',
        isFriend: true,
        isBlocked: false,
        rawToken,
        nowIso: owner.clock.value,
      });
      expect(sharedView.totalCalories).toBe(620);
      expect(sharedView.macros?.proteinG).toBe(42);
      expect(sharedView.waterMl).toBe(750);
      expect(sharedView.entries).toHaveLength(1);
      expect(sharedView.entries?.[0]?.name).toBe('Bowl saumon avocat riz');
      expect(sharedView.sharedFields.notes).toBe(false);
      expect(sharedView.sharedFields.medication).toBe(false);

      const serializedShared = JSON.stringify(sharedView);
      expect(serializedShared).not.toContain(SECRET_NOTE);
      expect(serializedShared).not.toContain(SECRET_FOOD_JOURNAL);
      expect(serializedShared).not.toContain(SECRET_MED_NAME);

      // 6. Friend copies owner's shared meal into friend's own SQLite diary -> independent immutable snapshot!
      const copied = await friend.social.diarySharing.copyFriendMeal({
        sharedEntries: sharedView.entries!,
        targetDate: '2026-09-06',
        targetMealSlotId: friendLunch.id,
        requestId: `copy-friend-${randomUUID()}`,
      });
      expect(copied).toHaveLength(1);
      expect(copied[0]?.name).toBe('Bowl saumon avocat riz');
      expect(copied[0]?.nutrients.energy_kcal?.value).toBe(620);

      // Owner deletes their original diary entry -> friend's copied snapshot remains 100% intact!
      await owner.nutritionCore.deleteDiaryEntry(ownerEntry.id);
      expect(
        allDiaryEntries(await owner.nutritionCore.getDayDiary('2026-09-05')),
      ).toEqual([]);
      expect(
        allDiaryEntries(await friend.nutritionCore.getDayDiary('2026-09-06')),
      ).toHaveLength(1);

      // 7. Owner revokes share link -> further access is immediately denied!
      await owner.social.diarySharing.revokeLink(link.id);
      await expect(
        owner.social.diarySharing.viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId: friendId,
          diaryDate: '2026-09-05',
          isFriend: true,
          isBlocked: false,
          rawToken,
          nowIso: owner.clock.value,
        }),
      ).rejects.toThrow();

      // 8. Close & reopen both on-disk SQLite v17 DBs -> verify revocation & friend's copied snapshot persist
      owner.close();
      owner = undefined;
      friend.close();
      friend = undefined;

      owner = await setup(ownerDbPath, ownerId);
      friend = await setup(friendDbPath, friendId);
      await expect(
        owner.social.diarySharing.viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId: friendId,
          diaryDate: '2026-09-05',
          isFriend: true,
          isBlocked: false,
          rawToken,
        }),
      ).rejects.toThrow();
      const friendDiaryReopened =
        await friend.nutritionCore.getDayDiary('2026-09-06');
      expect(allDiaryEntries(friendDiaryReopened)).toHaveLength(1);
      expect(friendDiaryReopened.dayTotals.calories).toBe(620);
    } finally {
      owner?.close();
      friend?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('§216 Apple Health / Health Connect Sync: anti-double-counting deduplication with local workout + steps persisted in activity_adjustments', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-health-sync-'));
    const dbPath = join(dir, 'health-sync.db');
    const ownerId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-05T10:00:00.000Z';

      // 1. User completes a local GymTrack strength workout from 10:00 to 10:45 (360 kcal)
      const { workout, set } = await startWithSet(s);
      await s.training.updateSet(set.id, { weightKg: 90, reps: 8 });
      s.clock.value = '2026-09-05T10:25:00.000Z';
      await s.training.completeSet(set.id, true);
      s.clock.value = '2026-09-05T10:45:00.000Z';
      const review = await s.workoutSummary.review(workout.id);
      await s.workoutSummary.finalize({
        review: review.review,
        metadata: {
          title: 'Local Strength Session',
          notes: '',
          privacy: 'PRIVATE',
          caloriesKcal: 360,
        },
      });

      // 2. Connect Apple Health & provide mock adapter with:
      //    - an OVERLAPPING external workout (10:05–10:45, 350 kcal) that MUST be deduplicated!
      //    - a NON-overlapping afternoon walk (17:00–17:30, 140 kcal) that SHOULD count!
      //    - 9,200 daily steps
      await s.ecosystemPlatform.integrations.connect({
        provider: 'APPLE_HEALTH',
        scopes: ['workouts.read', 'steps.read', 'active_energy.read'],
      });

      const appleHealthAdapter: HealthPlatformAdapter = {
        provider: 'APPLE_HEALTH',
        isAvailable: async () => ({ available: true, status: 'AVAILABLE' }),
        requestPermissions: async (scopes) => ({
          status: 'GRANTED',
          grantedScopes: [...scopes],
          deniedScopes: [],
        }),
        fetchExternalWorkouts: async () => ({
          status: 'OK',
          workouts: [
            {
              externalEventId: 'hk-workout-overlap-001',
              diaryDate: '2026-09-05',
              activityType: 'OTHER',
              label: 'Apple Watch Functional Strength',
              durationMinutes: 40,
              caloriesEstimated: 350,
              startedAt: '2026-09-05T10:05:00.000Z',
              endedAt: '2026-09-05T10:45:00.000Z',
            },
            {
              externalEventId: 'hk-workout-walk-002',
              diaryDate: '2026-09-05',
              activityType: 'WALKING',
              label: 'Evening Walk',
              durationMinutes: 30,
              distanceMeters: 2800,
              caloriesEstimated: 140,
              startedAt: '2026-09-05T17:00:00.000Z',
              endedAt: '2026-09-05T17:30:00.000Z',
            },
          ],
        }),
        fetchDailySteps: async () => ({
          status: 'OK',
          steps: 9200,
          externalEventId: 'hk-steps-2026-09-05',
        }),
      };

      s.clock.value = '2026-09-05T18:00:00.000Z';
      const sync1 = await s.ecosystemPlatform.integrations.syncHealthPlatform({
        adapter: appleHealthAdapter,
        diaryDate: '2026-09-05',
        exerciseCalorieMode: 'PERCENTAGE',
        exerciseCaloriePercent: 50,
      });

      expect(sync1.status).toBe('OK');
      expect(sync1.importedActivities).toHaveLength(2);
      expect(sync1.stepEntry?.steps).toBe(9200);
      // Local GymTrack workout (360) + non-overlapping walk (140) = 500 kcal deduplicated!
      // Overlapping Apple Watch strength (350 kcal) MUST NOT be double-counted!
      expect(sync1.deduplicatedEntries.length).toBeGreaterThanOrEqual(1);
      expect(sync1.totalRawCalories).toBeGreaterThan(
        sync1.deduplicatedCalories,
      );
      expect(sync1.deduplicatedCalories).toBe(500);
      expect(sync1.appliedBonusCalories).toBe(250); // 50% of 500 kcal
      expect(sync1.adjustment?.deduplicatedCalories).toBe(500);
      expect(sync1.adjustment?.appliedBonusCalories).toBe(250);

      // 3. Second sync with same externalEventIds is idempotent (zero duplicate activities)
      const sync2 = await s.ecosystemPlatform.integrations.syncHealthPlatform({
        adapter: appleHealthAdapter,
        diaryDate: '2026-09-05',
        exerciseCalorieMode: 'PERCENTAGE',
        exerciseCaloriePercent: 50,
      });
      expect(sync2.importedActivities).toHaveLength(0);
      expect(sync2.skippedDuplicateActivities).toBe(2);
      expect(sync2.deduplicatedCalories).toBe(500);

      // 4. Close & reopen on-disk SQLite v17 -> verify activity_adjustments & steps persisted
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);
      const adjustmentsAfter =
        await s.ecosystemPlatform.integrations.listActivityAdjustments(
          '2026-09-05',
        );
      expect(adjustmentsAfter.length).toBeGreaterThanOrEqual(1);
      expect(adjustmentsAfter.at(-1)?.deduplicatedCalories).toBe(500);
      expect(adjustmentsAfter.at(-1)?.appliedBonusCalories).toBe(250);
      const connectionAfter =
        await s.ecosystemPlatform.integrations.getConnection('APPLE_HEALTH');
      expect(connectionAfter?.status).toBe('CONNECTED');
      expect(connectionAfter?.lastSyncedAt).toBeTruthy();
    } finally {
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
