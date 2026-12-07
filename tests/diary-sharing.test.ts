import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrate } from '../src/database/migrations';
import { EntityRepository } from '../src/repositories/entities';
import {
  copyFriendMeal,
  createDiaryShareLink,
  createDiarySharePermission,
  friendCopyReceiptKey,
  hashShareToken,
  listDiaryShareLinks,
  listDiarySharePermissions,
  revokeDiaryShareLink,
  revokeDiarySharePermission,
  viewSharedDiary,
  type SharedDiaryFoodItem,
} from '../src/services/diarySharing';
import {
  buildLeaderboard,
  buildUserComparison,
  type ComparisonUserMetrics,
  type LeaderboardParticipant,
} from '../src/services/leaderboards';
import { DomainError } from '../src/utils/errors';
import {
  blockInput,
  nodeDatabase,
  optionalMedicationLogInput,
  setup,
  waterLogInput,
  weightEntryInput,
} from './helpers/database';

async function seedOwnerDayData(
  owner: Awaited<ReturnType<typeof setup>>,
  diaryDate = '2026-09-05',
) {
  await owner.db.transaction(async (tx) => {
    await owner.repo.save(
      'food_diary_entries',
      {
        ...owner.repo.base(),
        diaryDate,
        meal: 'Lunch',
        name: 'Grilled Chicken Bowl',
        grams: 350,
        source: 'CUSTOM',
        foodId: 'food-chicken-bowl',
        nutrients: {
          energy_kcal: { value: 520, unit: 'kcal' },
          protein: { value: 48, unit: 'g' },
          carbohydrates: { value: 42, unit: 'g' },
          fat: { value: 16, unit: 'g' },
          fiber: { value: 6, unit: 'g' },
        },
        loggedAt: '2026-09-05T12:30:00.000Z',
        deletedAt: null,
        note: 'SECRET_ENTRY_NOTE_NEVER_SHARE',
        foodBrand: 'Home Prep',
      },
      tx,
    );

    await owner.repo.save(
      'food_diary_entries',
      {
        ...owner.repo.base(),
        diaryDate,
        meal: 'Lunch',
        name: 'Greek Yogurt',
        grams: 150,
        source: 'QUICK_ADD',
        foodId: null,
        nutrients: {
          energy_kcal: { value: 140, unit: 'kcal' },
          protein: { value: 15, unit: 'g' },
          carbohydrates: { value: 8, unit: 'g' },
          fat: { value: 4, unit: 'g' },
        },
        loggedAt: '2026-09-05T12:35:00.000Z',
        deletedAt: null,
        note: 'SECOND_SECRET_NOTE',
      },
      tx,
    );

    await owner.repo.save(
      'food_notes',
      {
        ...owner.repo.base(),
        diaryDate,
        mealSlotId: null,
        content: 'PRIVATE_DAILY_FOOD_NOTE_SECRET',
        isPrivate: true,
        deletedAt: null,
      },
      tx,
    );

    await owner.repo.save(
      'water_logs',
      waterLogInput(owner.repo, {
        diaryDate,
        amountMl: 750,
        note: 'WATER_PRIVATE_NOTE_SECRET',
      }),
      tx,
    );

    await owner.repo.save(
      'weight_entries',
      weightEntryInput(owner.repo, {
        diaryDate,
        weightKg: 78.4,
        note: 'WEIGHT_SECRET',
      }),
      tx,
    );

    await owner.repo.save(
      'optional_medication_logs',
      optionalMedicationLogInput(owner.repo, {
        diaryDate,
        medicationName: 'SECRET_GLP1_MEDICATION',
        note: 'MEDICATION_SECRET_NOTE',
      }),
      tx,
    );
  });
}

describe('Wave 7 diary sharing (§140–§142) & leaderboards/comparison (§148–§149)', () => {
  it('hashes share tokens deterministically with standard SHA-256 and rejects blank tokens', () => {
    const token = 'gt_share_secret_token_éàü_2026';
    const expected = createHash('sha256').update(token, 'utf8').digest('hex');

    expect(hashShareToken(token)).toBe(expected);
    expect(hashShareToken(token)).toBe(hashShareToken(`  ${token}  `));
    expect(hashShareToken(token)).toHaveLength(64);

    expect(() => hashShareToken('   ')).toThrowError(DomainError);
    try {
      hashShareToken('');
    } catch (error) {
      expect((error as DomainError).code).toBe('SOCIAL_PRIVACY_DENIED');
    }
  });

  it('defaults diary to PRIVATE and permanently forces shareNotes=false & shareMedication=false', async () => {
    const owner = await setup();
    const viewerId = randomUUID();
    try {
      await seedOwnerDayData(owner);

      // No permissions -> PRIVATE by default
      await expect(
        viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId,
          diaryDate: '2026-09-05',
          isFriend: true,
          isBlocked: false,
        }),
      ).rejects.toMatchObject({ code: 'SOCIAL_PRIVACY_DENIED' });

      // Default permission is PRIVATE with all fields off
      const defaultPerm = await createDiarySharePermission(
        owner.db,
        owner.repo,
        owner.ownerId,
      );
      expect(defaultPerm.scope).toBe('PRIVATE');
      expect(defaultPerm.shareCalories).toBe(false);
      expect(defaultPerm.shareMacros).toBe(false);
      expect(defaultPerm.shareFoods).toBe(false);
      expect(defaultPerm.shareWater).toBe(false);
      expect(defaultPerm.shareNotes).toBe(false);
      expect(defaultPerm.shareMedication).toBe(false);

      // Attempting to share notes or medication throws SOCIAL_PRIVACY_DENIED
      await expect(
        createDiarySharePermission(owner.db, owner.repo, owner.ownerId, {
          scope: 'FRIENDS',
          shareCalories: true,
          shareNotes: true,
        }),
      ).rejects.toMatchObject({ code: 'SOCIAL_PRIVACY_DENIED' });

      await expect(
        createDiarySharePermission(owner.db, owner.repo, owner.ownerId, {
          scope: 'FRIENDS',
          shareCalories: true,
          shareMedication: true,
        }),
      ).rejects.toMatchObject({ code: 'SOCIAL_PRIVACY_DENIED' });

      // Viewing while only PRIVATE permission exists still throws SOCIAL_PRIVACY_DENIED
      await expect(
        viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId,
          diaryDate: '2026-09-05',
          isFriend: true,
          isBlocked: false,
        }),
      ).rejects.toMatchObject({ code: 'SOCIAL_PRIVACY_DENIED' });
    } finally {
      owner.close();
    }
  });

  it('projects ONLY permitted diary fields and strictly strips notes, food_notes, medication, and weight', async () => {
    const owner = await setup();
    const friendId = randomUUID();
    const strangerId = randomUUID();
    try {
      await seedOwnerDayData(owner);

      // Calories-only permission for friends
      const calOnlyPerm = await createDiarySharePermission(
        owner.db,
        owner.repo,
        owner.ownerId,
        {
          scope: 'FRIENDS',
          shareCalories: true,
          shareMacros: false,
          shareFoods: false,
          shareWater: false,
        },
      );

      // Stranger cannot view FRIENDS diary
      await expect(
        viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId: strangerId,
          diaryDate: '2026-09-05',
          isFriend: false,
          isBlocked: false,
        }),
      ).rejects.toMatchObject({ code: 'SOCIAL_PRIVACY_DENIED' });

      const calOnlyView = await viewSharedDiary({
        ownerRepo: owner.repo,
        viewerId: friendId,
        diaryDate: '2026-09-05',
        isFriend: true,
        isBlocked: false,
      });

      expect(calOnlyView.totalCalories).toBe(660);
      expect(calOnlyView.macros).toBeUndefined();
      expect(calOnlyView.waterMl).toBeUndefined();
      expect(calOnlyView.entries).toBeUndefined();
      expect(calOnlyView.meals).toBeUndefined();
      expect(calOnlyView.sharedFields.notes).toBe(false);
      expect(calOnlyView.sharedFields.medication).toBe(false);

      // Revoke calories-only and create full permitted share (calories + macros + foods + water)
      await revokeDiarySharePermission(
        owner.repo,
        owner.ownerId,
        calOnlyPerm.id,
      );
      owner.clock.value = '2026-09-05T13:00:00.000Z';

      await createDiarySharePermission(owner.db, owner.repo, owner.ownerId, {
        scope: 'FRIENDS',
        shareCalories: true,
        shareMacros: true,
        shareFoods: true,
        shareWater: true,
      });

      const fullView = await viewSharedDiary({
        ownerRepo: owner.repo,
        viewerId: friendId,
        diaryDate: '2026-09-05',
        isFriend: true,
        isBlocked: false,
      });

      expect(fullView.totalCalories).toBe(660);
      expect(fullView.macros).toEqual({
        proteinG: 63,
        carbsG: 50,
        fatG: 20,
        fiberG: 6,
      });
      expect(fullView.waterMl).toBe(750);
      expect(fullView.entries).toHaveLength(2);
      expect(fullView.meals).toHaveLength(1);
      expect(fullView.meals?.[0]?.meal).toBe('Lunch');

      // Zero leakage check on full serialized payload
      const serialized = JSON.stringify(fullView);
      expect(serialized).not.toContain('SECRET_ENTRY_NOTE_NEVER_SHARE');
      expect(serialized).not.toContain('SECOND_SECRET_NOTE');
      expect(serialized).not.toContain('PRIVATE_DAILY_FOOD_NOTE_SECRET');
      expect(serialized).not.toContain('WATER_PRIVATE_NOTE_SECRET');
      expect(serialized).not.toContain('SECRET_GLP1_MEDICATION');
      expect(serialized).not.toContain('MEDICATION_SECRET_NOTE');
      expect(serialized).not.toContain('WEIGHT_SECRET');
      expect(serialized).not.toContain('78.4');
    } finally {
      owner.close();
    }
  });

  it('stores only tokenHash in share_links, enforces expiry, revocation, and blocklist denial', async () => {
    const owner = await setup();
    const viewerId = randomUUID();
    try {
      await seedOwnerDayData(owner);

      const perm = await createDiarySharePermission(
        owner.db,
        owner.repo,
        owner.ownerId,
        {
          scope: 'ACCESS_LINK',
          shareCalories: true,
          shareMacros: true,
          shareFoods: true,
          shareWater: false,
        },
      );

      const { link, rawToken } = await createDiaryShareLink(
        owner.db,
        owner.repo,
        owner.ownerId,
        {
          permissionId: perm.id,
          label: 'Nutrition coach',
          expiresAt: '2026-09-10T00:00:00.000Z',
        },
      );

      // Raw token is NEVER stored anywhere in share_links
      expect(link.tokenHash).toBe(hashShareToken(rawToken));
      const rows = await owner.db.all<{ payload: string }>(
        'SELECT payload FROM share_links WHERE owner_id = ?',
        [owner.ownerId],
      );
      expect(rows).toHaveLength(1);
      expect(rows[0]?.payload).not.toContain(rawToken);
      expect(rows[0]?.payload).toContain(link.tokenHash);

      // Valid token grants access & increments accessCount
      const shared = await viewSharedDiary({
        ownerRepo: owner.repo,
        viewerId,
        diaryDate: '2026-09-05',
        isFriend: false,
        isBlocked: false,
        rawToken,
        nowIso: '2026-09-06T00:00:00.000Z',
      });
      expect(shared.accessLinkId).toBe(link.id);
      expect(shared.totalCalories).toBe(660);

      const updatedLinks = await listDiaryShareLinks(owner.repo, owner.ownerId);
      expect(updatedLinks[0]?.accessCount).toBe(1);

      // Blocked user is denied immediately even with valid rawToken
      await expect(
        viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId,
          diaryDate: '2026-09-05',
          isFriend: true,
          isBlocked: true,
          rawToken,
          nowIso: '2026-09-06T00:00:00.000Z',
        }),
      ).rejects.toMatchObject({ code: 'USER_BLOCKED' });

      // Persisted SQLite block record also blocks access
      const blockedViewer = randomUUID();
      await owner.db.transaction(async (tx) => {
        await owner.repo.save(
          'blocks',
          blockInput(owner.repo, blockedViewer),
          tx,
        );
      });
      await expect(
        viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId: blockedViewer,
          diaryDate: '2026-09-05',
          isFriend: true,
          isBlocked: false,
          rawToken,
          nowIso: '2026-09-06T00:00:00.000Z',
        }),
      ).rejects.toMatchObject({ code: 'USER_BLOCKED' });

      // Expired link throws SHARE_LINK_EXPIRED
      await expect(
        viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId,
          diaryDate: '2026-09-05',
          isFriend: false,
          isBlocked: false,
          rawToken,
          nowIso: '2026-09-10T00:00:01.000Z',
        }),
      ).rejects.toMatchObject({ code: 'SHARE_LINK_EXPIRED' });

      // Revoked link throws DIARY_SHARE_REVOKED
      await revokeDiaryShareLink(owner.repo, owner.ownerId, link.id);
      await expect(
        viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId,
          diaryDate: '2026-09-05',
          isFriend: false,
          isBlocked: false,
          rawToken,
          nowIso: '2026-09-06T00:00:00.000Z',
        }),
      ).rejects.toMatchObject({ code: 'DIARY_SHARE_REVOKED' });

      // Revoking permission cascades to active links
      const secondLink = await createDiaryShareLink(
        owner.db,
        owner.repo,
        owner.ownerId,
        { permissionId: perm.id, label: 'Second link' },
      );
      await revokeDiarySharePermission(owner.repo, owner.ownerId, perm.id);
      const activeLinks = await listDiaryShareLinks(owner.repo, owner.ownerId, {
        activeOnly: true,
      });
      expect(activeLinks).toHaveLength(0);
      await expect(
        viewSharedDiary({
          ownerRepo: owner.repo,
          viewerId,
          diaryDate: '2026-09-05',
          isFriend: false,
          isBlocked: false,
          rawToken: secondLink.rawToken,
        }),
      ).rejects.toMatchObject({ code: 'DIARY_SHARE_REVOKED' });
    } finally {
      owner.close();
    }
  });

  it('copies friend meal as independent immutable snapshots with idempotency and zero note leakage (§142)', async () => {
    const owner = await setup();
    const viewer = await setup();
    try {
      await seedOwnerDayData(owner);

      await createDiarySharePermission(owner.db, owner.repo, owner.ownerId, {
        scope: 'FRIENDS',
        shareCalories: true,
        shareMacros: true,
        shareFoods: true,
        shareWater: false,
      });

      const shared = await viewSharedDiary({
        ownerRepo: owner.repo,
        viewerId: viewer.ownerId,
        diaryDate: '2026-09-05',
        isFriend: true,
        isBlocked: false,
      });
      const sharedEntries = shared.entries ?? [];
      expect(sharedEntries).toHaveLength(2);

      // Even if a rogue runtime `note` property were attached, copyFriendMeal MUST NOT copy it
      const entriesWithRogueNote = sharedEntries.map(
        (item) =>
          ({
            ...item,
            note: 'ROGUE_NOTE_MUST_BE_STRIPPED',
          }) as SharedDiaryFoodItem,
      );

      const firstCopy = await copyFriendMeal(
        viewer.db,
        viewer.repo,
        viewer.ownerId,
        {
          sharedEntries: entriesWithRogueNote,
          targetDate: '2026-09-06',
          targetMealName: 'Post-Workout Lunch',
          requestId: 'req-copy-1',
        },
      );

      expect(firstCopy).toHaveLength(2);
      for (let i = 0; i < firstCopy.length; i += 1) {
        const copied = firstCopy[i]!;
        const source = sharedEntries[i]!;
        expect(copied.id).not.toBe(source.id);
        expect(copied.ownerId).toBe(viewer.ownerId);
        expect(copied.diaryDate).toBe('2026-09-06');
        expect(copied.meal).toBe('Post-Workout Lunch');
        expect(copied.name).toBe(source.name);
        expect(copied.note).toBeUndefined();
      }

      // Idempotency receipt key verified and retry returns identical rows without duplicating
      const receiptRow = await viewer.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [friendCopyReceiptKey(viewer.ownerId, 'req-copy-1')],
      );
      expect(receiptRow).not.toBeNull();

      const retryCopy = await copyFriendMeal(
        viewer.db,
        viewer.repo,
        viewer.ownerId,
        {
          sharedEntries: entriesWithRogueNote,
          targetDate: '2026-09-06',
          targetMealName: 'Post-Workout Lunch',
          requestId: 'req-copy-1',
        },
      );
      expect(retryCopy.map((e) => e.id)).toEqual(firstCopy.map((e) => e.id));

      const allViewerEntries = await viewer.repo.list('food_diary_entries');
      expect(allViewerEntries).toHaveLength(2);

      // Mutating / deleting owner's original entries leaves viewer's snapshots intact
      const ownerEntries = await owner.repo.list('food_diary_entries');
      await owner.db.transaction(async (tx) => {
        for (const entry of ownerEntries) {
          await owner.repo.save(
            'food_diary_entries',
            {
              ...entry,
              name: 'MUTATED_OWNER_FOOD',
              deletedAt: owner.clock.value,
            },
            tx,
          );
        }
      });

      const reloadedViewerEntries =
        await viewer.repo.list('food_diary_entries');
      expect(reloadedViewerEntries[0]?.name).toBe('Grilled Chicken Bowl');
      expect(reloadedViewerEntries[0]?.deletedAt).toBeNull();
      expect(reloadedViewerEntries[0]?.note).toBeUndefined();
    } finally {
      owner.close();
      viewer.close();
    }
  });

  it('builds Friends vs Global opt-in leaderboards with blocked exclusion and deterministic tie-breaking (§148)', () => {
    const viewerId = 'u-viewer';
    const participants: LeaderboardParticipant[] = [
      {
        userId: viewerId,
        displayName: 'Alex',
        isFriend: true,
        leaderboardOptIn: false,
        workoutCount: 12,
        totalVolumeKg: 24000,
        loggingStreak: 14,
        bestE1rmKg: 135,
      },
      {
        userId: 'u-friend-opted-in',
        displayName: 'Chloe',
        isFriend: true,
        leaderboardOptIn: true,
        workoutCount: 15,
        totalVolumeKg: 28000,
        loggingStreak: 20,
        bestE1rmKg: 140,
      },
      {
        userId: 'u-friend-tie',
        displayName: 'Ben',
        isFriend: true,
        leaderboardOptIn: true,
        workoutCount: 15,
        totalVolumeKg: 22000,
        loggingStreak: 10,
        bestE1rmKg: 140,
      },
      {
        userId: 'u-stranger-opt-in',
        displayName: 'Dana',
        isFriend: false,
        leaderboardOptIn: true,
        workoutCount: 25,
        totalVolumeKg: 45000,
        loggingStreak: 30,
        bestE1rmKg: 180,
      },
      {
        userId: 'u-stranger-opt-out',
        displayName: 'Evan',
        isFriend: false,
        leaderboardOptIn: false,
        workoutCount: 99,
        totalVolumeKg: 99000,
        loggingStreak: 99,
        bestE1rmKg: 300,
      },
      {
        userId: 'u-blocked',
        displayName: 'BlockedUser',
        isFriend: true,
        leaderboardOptIn: true,
        workoutCount: 50,
        totalVolumeKg: 80000,
        loggingStreak: 50,
        bestE1rmKg: 250,
      },
    ];

    // FRIENDS scope: viewer + friends only, excludes blocked & strangers, tie-breaks Ben before Chloe
    const friendsBoard = buildLeaderboard({
      metric: 'WORKOUT_COUNT',
      scope: 'FRIENDS',
      viewerId,
      participants,
      blockedIds: ['u-blocked'],
    });
    expect(friendsBoard.excludedBlockedCount).toBe(1);
    expect(
      friendsBoard.entries.map((e) => [e.rank, e.displayName, e.value]),
    ).toEqual([
      [1, 'Ben', 15],
      [2, 'Chloe', 15],
      [3, 'Alex', 12],
    ]);
    expect(friendsBoard.viewerRank).toBe(3);

    // GLOBAL scope: strictly ONLY participants with leaderboardOptIn === true (excludes Alex & Evan & BlockedUser)
    const globalBoard = buildLeaderboard({
      metric: 'BEST_E1RM_KG',
      scope: 'GLOBAL',
      viewerId,
      participants,
      blockedIds: ['u-blocked'],
    });
    expect(globalBoard.entries.every((e) => e.leaderboardOptIn)).toBe(true);
    expect(
      globalBoard.entries.map((e) => [e.rank, e.displayName, e.value]),
    ).toEqual([
      [1, 'Dana', 180],
      [2, 'Ben', 140],
      [3, 'Chloe', 140],
    ]);
    expect(globalBoard.viewerRank).toBeNull();
  });

  it('enforces privacy-safe user comparison with opt-in, blocklist, and zero sensitive health leakage (§149)', () => {
    const viewer: ComparisonUserMetrics = {
      userId: 'u-viewer',
      displayName: 'Alex',
      comparisonOptIn: true,
      workoutsLast30Days: 14,
      weeklyVolumeKg: 18500,
      prCount: 4,
      consistencyStreakDays: 12,
    };

    const peerWithExtraSensitiveFields = {
      userId: 'u-peer',
      displayName: 'Sam',
      comparisonOptIn: true,
      workoutsLast30Days: 11,
      weeklyVolumeKg: 20000,
      prCount: 2,
      consistencyStreakDays: 15,
      bodyWeightKg: 84.5,
      calories: 2450,
      foodDiary: ['Chicken & Rice'],
      medication: 'PRIVATE_MED',
    } as ComparisonUserMetrics;

    // Blocked peer -> USER_BLOCKED
    expect(() =>
      buildUserComparison({
        viewer,
        peer: peerWithExtraSensitiveFields,
        blockedIds: ['u-peer'],
      }),
    ).toThrowError(DomainError);
    try {
      buildUserComparison({
        viewer,
        peer: peerWithExtraSensitiveFields,
        blockedIds: ['u-peer'],
      });
    } catch (error) {
      expect((error as DomainError).code).toBe('USER_BLOCKED');
    }

    // Peer opted out -> SOCIAL_PRIVACY_DENIED
    try {
      buildUserComparison({
        viewer,
        peer: { ...peerWithExtraSensitiveFields, comparisonOptIn: false },
      });
      expect.unreachable('Expected SOCIAL_PRIVACY_DENIED');
    } catch (error) {
      expect((error as DomainError).code).toBe('SOCIAL_PRIVACY_DENIED');
    }

    // Opted-in peer -> safe comparison with exact deltas and ZERO sensitive leakage
    const comparison = buildUserComparison({
      viewer,
      peer: peerWithExtraSensitiveFields,
    });
    expect(comparison.metrics).toEqual([
      {
        key: 'workoutsLast30Days',
        unit: 'workouts',
        viewerValue: 14,
        peerValue: 11,
        delta: 3,
      },
      {
        key: 'weeklyVolumeKg',
        unit: 'kg',
        viewerValue: 18500,
        peerValue: 20000,
        delta: -1500,
      },
      {
        key: 'prCount',
        unit: 'prs',
        viewerValue: 4,
        peerValue: 2,
        delta: 2,
      },
      {
        key: 'consistencyStreakDays',
        unit: 'days',
        viewerValue: 12,
        peerValue: 15,
        delta: -3,
      },
    ]);

    const serialized = JSON.stringify(comparison);
    expect(serialized).not.toContain('84.5');
    expect(serialized).not.toContain('2450');
    expect(serialized).not.toContain('Chicken & Rice');
    expect(serialized).not.toContain('PRIVATE_MED');
  });

  it('persists diary share permissions, hashed share links, and copied meals across SQLite disk reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-diary-share-'));
    const dbPath = join(dir, 'social-sharing.sqlite');
    const ownerId = randomUUID();
    const viewerId = randomUUID();

    let rawToken = '';
    let copiedEntryId = '';

    try {
      // Session 1: write to real SQLite file on disk
      const conn1 = nodeDatabase(dbPath);
      try {
        await migrate(conn1.db);
        const ownerRepo = new EntityRepository(conn1.db, ownerId, {
          id: randomUUID,
          now: () => '2026-09-05T14:00:00.000Z',
        });
        const viewerRepo = new EntityRepository(conn1.db, viewerId, {
          id: randomUUID,
          now: () => '2026-09-05T14:05:00.000Z',
        });

        await conn1.db.transaction(async (tx) => {
          await ownerRepo.save(
            'food_diary_entries',
            {
              ...ownerRepo.base(),
              diaryDate: '2026-09-05',
              meal: 'Breakfast',
              name: 'Oatmeal',
              grams: 200,
              source: 'CUSTOM',
              foodId: 'oatmeal-1',
              nutrients: {
                energy_kcal: { value: 320, unit: 'kcal' },
                protein: { value: 12, unit: 'g' },
                carbohydrates: { value: 54, unit: 'g' },
                fat: { value: 6, unit: 'g' },
              },
              loggedAt: '2026-09-05T08:00:00.000Z',
              deletedAt: null,
              note: 'DISK_PRIVATE_NOTE',
            },
            tx,
          );
        });

        const perm = await createDiarySharePermission(
          conn1.db,
          ownerRepo,
          ownerId,
          {
            scope: 'ACCESS_LINK',
            shareCalories: true,
            shareMacros: true,
            shareFoods: true,
            shareWater: false,
          },
        );
        const createdLink = await createDiaryShareLink(
          conn1.db,
          ownerRepo,
          ownerId,
          { permissionId: perm.id, label: 'Persisted link' },
        );
        rawToken = createdLink.rawToken;

        const shared = await viewSharedDiary({
          ownerRepo,
          viewerId,
          diaryDate: '2026-09-05',
          isFriend: false,
          isBlocked: false,
          rawToken,
        });
        const copied = await copyFriendMeal(conn1.db, viewerRepo, viewerId, {
          sharedEntries: shared.entries ?? [],
          targetDate: '2026-09-06',
          requestId: 'disk-copy-1',
        });
        copiedEntryId = copied[0]!.id;
      } finally {
        conn1.close();
      }

      // Session 2: reopen from disk and verify persistence
      const conn2 = nodeDatabase(dbPath);
      try {
        const ownerRepo2 = new EntityRepository(conn2.db, ownerId, {
          id: randomUUID,
          now: () => '2026-09-05T15:00:00.000Z',
        });
        const viewerRepo2 = new EntityRepository(conn2.db, viewerId, {
          id: randomUUID,
          now: () => '2026-09-05T15:00:00.000Z',
        });

        const perms = await listDiarySharePermissions(ownerRepo2, ownerId);
        expect(perms).toHaveLength(1);
        expect(perms[0]?.shareNotes).toBe(false);
        expect(perms[0]?.shareMedication).toBe(false);

        const links = await listDiaryShareLinks(ownerRepo2, ownerId);
        expect(links).toHaveLength(1);
        expect(links[0]?.tokenHash).toBe(hashShareToken(rawToken));
        expect(links[0]?.accessCount).toBe(1);

        const sharedAgain = await viewSharedDiary({
          ownerRepo: ownerRepo2,
          viewerId,
          diaryDate: '2026-09-05',
          isFriend: false,
          isBlocked: false,
          rawToken,
        });
        expect(sharedAgain.totalCalories).toBe(320);
        expect(JSON.stringify(sharedAgain)).not.toContain('DISK_PRIVATE_NOTE');

        const persistedCopy = await viewerRepo2.get(
          'food_diary_entries',
          copiedEntryId,
        );
        expect(persistedCopy.name).toBe('Oatmeal');
        expect(persistedCopy.note).toBeUndefined();
      } finally {
        conn2.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
