import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  BoundSocialView,
  decodePortableDiarySnapshot,
  encodePortableDiarySnapshot,
} from '../src/features/social/ConnectedSocialView';
import { DiarySharingView } from '../src/features/social/DiarySharingView';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { setup } from './helpers/database';
import { FriendDiaryViewer } from '../src/features/social/FriendDiaryViewer';
import { LeaderboardsView } from '../src/features/social/LeaderboardsView';
import { UserComparisonView } from '../src/features/social/UserComparisonView';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  socialSharingEn,
  socialSharingFr,
  tSocialSharing,
} from '../src/i18n/socialSharing';
import type { SharedDiaryView } from '../src/services/diarySharing';
import {
  buildLeaderboard,
  buildUserComparison,
} from '../src/services/leaderboards';
import type { DiarySharePermission, ShareLink } from '../src/types/social';

const nativeShare = vi.hoisted(() => vi.fn());

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEWS');
  },
}));

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Share: { share: nativeShare },
  StyleSheet: { create: (value: unknown) => value },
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

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((node) => String(node.type) === type);

const findPressable = (label: string) =>
  nodes('Pressable').find((node) => node.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((node) => node.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((node) => renderedText(node))
    .join('\n');

async function tap(label: string) {
  const btn = findPressable(label);
  expect(btn, `Missing pressable "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeInto(label: string, value: string) {
  const input = findInput(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const PERM_ID = '22222222-2222-4222-8222-222222222222';
const LINK_ID = '33333333-3333-4333-8333-333333333333';

const SAMPLE_PERMISSION: DiarySharePermission = {
  id: PERM_ID,
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T10:00:00.000Z',
  updatedAt: '2026-09-05T10:00:00.000Z',
  viewerId: null,
  scope: 'FRIENDS',
  shareCalories: true,
  shareMacros: true,
  shareFoods: true,
  shareWater: false,
  shareNotes: false,
  shareMedication: false,
  revokedAt: null,
  deletedAt: null,
};

const SAMPLE_LINK: ShareLink = {
  id: LINK_ID,
  ownerId: OWNER_ID,
  revision: 1,
  createdAt: '2026-09-05T10:05:00.000Z',
  updatedAt: '2026-09-05T10:05:00.000Z',
  permissionId: PERM_ID,
  tokenHash: 'a'.repeat(64),
  label: 'Coach link',
  expiresAt: '2026-10-01T00:00:00.000Z',
  revokedAt: null,
  accessCount: 2,
  deletedAt: null,
};

const SAMPLE_SHARED_DIARY: SharedDiaryView = {
  ownerId: OWNER_ID,
  diaryDate: '2026-09-05',
  scope: 'FRIENDS',
  permissionId: PERM_ID,
  accessLinkId: null,
  sharedFields: {
    calories: true,
    macros: true,
    foods: true,
    water: true,
    notes: false,
    medication: false,
  },
  totalCalories: 660,
  macros: { proteinG: 63, carbsG: 50, fatG: 20 },
  waterMl: 1500,
  entries: [
    {
      id: '44444444-4444-4444-8444-444444444444',
      meal: 'Lunch',
      mealSlotId: null,
      name: 'Salmon Rice Bowl',
      foodBrand: 'Fresh Kitchen',
      grams: 320,
      servings: 1,
      servingId: null,
      servingDescription: '1 bowl',
      source: 'CUSTOM',
      foodId: 'salmon-bowl',
      foodProvider: null,
      foodExternalId: null,
      foodQualityLabel: null,
      foodBarcode: null,
      calories: 660,
      macros: { proteinG: 63, carbsG: 50, fatG: 20 },
      nutrients: {
        energy_kcal: { value: 660, unit: 'kcal' },
        protein: { value: 63, unit: 'g' },
        carbohydrates: { value: 50, unit: 'g' },
        fat: { value: 20, unit: 'g' },
      },
    },
  ],
  meals: [
    {
      meal: 'Lunch',
      mealSlotId: null,
      calories: 660,
      macros: { proteinG: 63, carbsG: 50, fatG: 20 },
      entries: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          meal: 'Lunch',
          mealSlotId: null,
          name: 'Salmon Rice Bowl',
          foodBrand: 'Fresh Kitchen',
          grams: 320,
          servings: 1,
          servingId: null,
          servingDescription: '1 bowl',
          source: 'CUSTOM',
          foodId: 'salmon-bowl',
          foodProvider: null,
          foodExternalId: null,
          foodQualityLabel: null,
          foodBarcode: null,
          calories: 660,
          macros: { proteinG: 63, carbsG: 50, fatG: 20 },
          nutrients: {
            energy_kcal: { value: 660, unit: 'kcal' },
            protein: { value: 63, unit: 'g' },
            carbohydrates: { value: 50, unit: 'g' },
            fat: { value: 20, unit: 'g' },
          },
        },
      ],
    },
  ],
};

describe('Wave 7 diary sharing, leaderboards & user comparison UI + i18n', () => {
  it('maintains 100% FR/EN parity, strict socialSharing.* prefix, and exact integration into messages.ts', () => {
    const frKeys = Object.keys(
      socialSharingFr,
    ).sort() as (keyof typeof socialSharingFr)[];
    const enKeys = Object.keys(socialSharingEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(40);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;

    for (const key of frKeys) {
      expect(key.startsWith('socialSharing.')).toBe(true);
      expect(baseFrMap[key]).toBe(socialSharingFr[key]);
      expect(baseEnMap[key]).toBe(socialSharingEn[key]);
    }

    expect(
      tSocialSharing('fr', 'socialSharing.diary.defaultPrivateBadge'),
    ).toBe('Journal privé par défaut');
    expect(
      tSocialSharing('en', 'socialSharing.diary.defaultPrivateBadge'),
    ).toBe('Diary private by default');
    expect(
      tSocialSharing('en', 'socialSharing.viewer.title', { name: 'Chloe' }),
    ).toContain('Chloe');
  });

  it('renders DiarySharingView with private default banner, locked notes/medication, and permission/link actions', async () => {
    const onCreatePermission = vi.fn();
    const onRevokePermission = vi.fn();
    const onCreateLink = vi.fn();
    const onRevokeLink = vi.fn();

    await mount(
      <DiarySharingView
        locale="en"
        permissions={[SAMPLE_PERMISSION]}
        shareLinks={[SAMPLE_LINK]}
        lastCreatedToken={{ linkId: LINK_ID, rawToken: 'gt_share_onetime_xyz' }}
        onCreatePermission={onCreatePermission}
        onRevokePermission={onRevokePermission}
        onCreateLink={onCreateLink}
        onRevokeLink={onRevokeLink}
      />,
    );

    const text = allText();
    expect(text).toContain('Diary private by default');
    expect(text).toContain('Private food notes — locked private');
    expect(text).toContain('Medication / GLP-1 logs — locked private');
    expect(text).toContain('gt_share_onetime_xyz');

    // Locked private switches are strictly disabled and unchecked
    const notesSwitch = findPressable('Private food notes — locked private');
    const medSwitch = findPressable('Medication / GLP-1 logs — locked private');
    expect(notesSwitch?.props.disabled).toBe(true);
    expect(notesSwitch?.props.accessibilityState).toEqual({
      checked: false,
      disabled: true,
    });
    expect(medSwitch?.props.disabled).toBe(true);
    expect(medSwitch?.props.accessibilityState).toEqual({
      checked: false,
      disabled: true,
    });

    // Switch scope to Friends, enable Calories + Foods, save (and verify WCAG >= 44pt chips)
    const friendsChip = findPressable('Friends');
    expect(friendsChip?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await tap('Friends');
    await tap('Calories');
    await tap('Foods & meals');
    await tap('Save share permission');
    expect(onCreatePermission).toHaveBeenCalledWith({
      scope: 'FRIENDS',
      shareCalories: true,
      shareMacros: false,
      shareFoods: true,
      shareWater: false,
    });

    // Create revocable share link
    await typeInto('Link label (optional)', 'My Coach');
    await tap('Create revocable link');
    expect(onCreateLink).toHaveBeenCalledWith({
      permissionId: PERM_ID,
      label: 'My Coach',
      expiresAt: null,
    });

    // Copy / Share link button on active token banner invokes native Share
    nativeShare.mockResolvedValueOnce({ action: 'sharedAction' });
    const shareTokenBtn = nodes('Pressable').find(
      (n) => n.props.testID === 'share-last-created-token',
    );
    expect(shareTokenBtn).toBeDefined();
    await act(async () => {
      await shareTokenBtn!.props.onPress();
    });
    expect(nativeShare).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'gt_share_onetime_xyz' }),
    );

    // Revoke permission & link (clean button titles without raw UUIDs)
    expect(allText()).not.toContain(`Revoke ${PERM_ID.slice(0, 6)}`);
    expect(allText()).not.toContain(`Revoke link ${LINK_ID.slice(0, 6)}`);
    await tap('Revoke');
    expect(onRevokePermission).toHaveBeenCalledWith(PERM_ID);

    await tap('Revoke link');
    expect(onRevokeLink).toHaveBeenCalledWith(LINK_ID);

    // Async revoke rejection displays visible error alert instead of failing silently
    onRevokeLink.mockRejectedValueOnce(new Error('REVOKE_FAILED'));
    await tap('Revoke link');
    expect(allText()).toContain(
      tSocialSharing('en', 'socialSharing.links.revokeError'),
    );
  });

  it('renders FriendDiaryViewer with 1-tap Copy Meal and clear blocked/revoked/expired states', async () => {
    const onCopyMeal = vi.fn();

    await mount(
      <FriendDiaryViewer
        locale="en"
        friendDisplayName="Chloe"
        sharedDiary={SAMPLE_SHARED_DIARY}
        targetDate="2026-09-06"
        onCopyMeal={onCopyMeal}
      />,
    );

    const text = allText();
    expect(text).toContain('Chloe’s Shared Diary');
    expect(text).toContain('Calories: 660 kcal');
    expect(text).toContain('Water: 1500 ml');
    expect(text).toContain('Salmon Rice Bowl (Fresh Kitchen)');

    await tap('Copy Meal: Lunch');
    expect(onCopyMeal).toHaveBeenCalledTimes(1);
    expect(onCopyMeal.mock.calls[0]?.[0]?.meal).toBe('Lunch');
    expect(allText()).toContain('Meal copied to your diary (2026-09-06)');

    // Revoked state
    await mount(
      <FriendDiaryViewer
        locale="fr"
        friendDisplayName="Chloé"
        sharedDiary={null}
        errorCode="DIARY_SHARE_REVOKED"
        targetDate="2026-09-06"
        onCopyMeal={onCopyMeal}
      />,
    );
    expect(allText()).toContain('révoqué');
  });

  it('renders LeaderboardsView with Friends/Global switching, metric selection, and opt-in toggle', async () => {
    const onChangeScope = vi.fn();
    const onChangeMetric = vi.fn();
    const onToggleOptIn = vi.fn();

    const board = buildLeaderboard({
      metric: 'WORKOUT_COUNT',
      scope: 'FRIENDS',
      viewerId: 'u-1',
      participants: [
        {
          userId: 'u-1',
          displayName: 'Alex',
          isFriend: true,
          leaderboardOptIn: false,
          workoutCount: 10,
          totalVolumeKg: 15000,
          loggingStreak: 8,
          bestE1rmKg: 120,
        },
        {
          userId: 'u-2',
          displayName: 'Chloe',
          isFriend: true,
          leaderboardOptIn: true,
          workoutCount: 14,
          totalVolumeKg: 21000,
          loggingStreak: 16,
          bestE1rmKg: 130,
        },
      ],
    });

    await mount(
      <LeaderboardsView
        locale="en"
        leaderboard={board}
        viewerOptedIn={false}
        onChangeScope={onChangeScope}
        onChangeMetric={onChangeMetric}
        onToggleOptIn={onToggleOptIn}
      />,
    );

    const text = allText();
    expect(text).toContain('Your rank: #2');
    expect(text).toContain('#1');
    expect(text).toContain('Chloe');
    expect(text).toContain('Alex (You)');

    const globalChip = findPressable('Global (opt-in)');
    expect(globalChip?.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await tap('Global (opt-in)');
    expect(onChangeScope).toHaveBeenCalledWith('GLOBAL');

    await tap('Best e1RM');
    expect(onChangeMetric).toHaveBeenCalledWith('BEST_E1RM_KG');

    await tap('Opt into global leaderboard');
    expect(onToggleOptIn).toHaveBeenCalledWith(true);
  });

  it('renders UserComparisonView with privacy-safe metrics and blocked/denied states', async () => {
    const comparison = buildUserComparison({
      viewer: {
        userId: 'u-1',
        displayName: 'Alex',
        comparisonOptIn: true,
        workoutsLast30Days: 16,
        weeklyVolumeKg: 22000,
        prCount: 5,
        consistencyStreakDays: 18,
      },
      peer: {
        userId: 'u-2',
        displayName: 'Sam',
        comparisonOptIn: true,
        workoutsLast30Days: 12,
        weeklyVolumeKg: 19000,
        prCount: 3,
        consistencyStreakDays: 14,
      },
    });

    await mount(<UserComparisonView locale="en" comparison={comparison} />);

    const text = allText();
    expect(text).toContain('Privacy-safe');
    expect(text).toContain('Body weight, calories, food diary entries');
    expect(text).toContain('Workouts (30 days)');
    expect(text).toContain('Delta: +4');
    expect(text).toContain('22000');
    expect(text).toContain('19000');

    // Privacy denied state
    await mount(
      <UserComparisonView
        locale="fr"
        comparison={null}
        errorCode="SOCIAL_PRIVACY_DENIED"
      />,
    );
    expect(allText()).toContain('n’a pas activé le partage de comparaison');
  });

  it('does not render private/access-denied error in BoundSocialView before submitting a share token', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'fr' });
      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundSocialView
            social={s.social}
            initialSubTab="SHARING"
            referenceDate="2026-09-05"
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 20; i += 1) {
        if (allText().includes(socialSharingFr['socialSharing.diary.title']))
          break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      const text = allText();
      expect(text).toContain(socialSharingFr['socialSharing.diary.title']);
      expect(text).not.toContain(
        socialSharingFr['socialSharing.viewer.error.SOCIAL_PRIVACY_DENIED'],
      );
    } finally {
      s.close();
    }
  });

  it('shows honest peer comparison state in BoundSocialView without fake peer opt-in toggle', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'fr' });
      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundSocialView
            social={s.social}
            initialSubTab="LEADERBOARDS"
            referenceDate="2026-09-05"
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 30; i += 1) {
        if (
          allText().includes(
            socialSharingFr['socialSharing.leaderboards.title'],
          )
        )
          break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      const text = allText();
      expect(text).toContain(
        socialSharingFr['socialSharing.comparison.noOptedInFriends'],
      );
      expect(text).not.toContain('peer-comparison-target');

      // Viewer can toggle their OWN comparison opt-in cleanly
      const ownOptInBtn = nodes('Pressable').find(
        (n) => n.props.testID === 'comparison-own-opt-in-toggle',
      );
      expect(ownOptInBtn).toBeDefined();
      await act(async () => {
        await ownOptInBtn!.props.onPress();
      });

      const updatedPrivacy = await s.social.graph.getPrivacySettings();
      expect(updatedPrivacy.comparisonOptIn).toBe(true);
    } finally {
      s.close();
    }
  });

  it('displays honest local-mode banners on DiarySharingView & LeaderboardsView and shares Sarah’s diary snapshot with Mehdi across separate local DBs (P0-07)', async () => {
    // 1. Standalone LeaderboardsView in FR must explicitly label local leaderboard
    const soloBoard = buildLeaderboard({
      metric: 'WORKOUT_COUNT',
      scope: 'GLOBAL',
      viewerId: OWNER_ID,
      participants: [
        {
          userId: OWNER_ID,
          displayName: 'Sarah',
          isFriend: true,
          leaderboardOptIn: true,
          workoutCount: 12,
          totalVolumeKg: 18000,
          loggingStreak: 5,
          bestE1rmKg: 95,
        },
      ],
    });
    await mount(
      <LeaderboardsView
        locale="fr"
        leaderboard={soloBoard}
        viewerOptedIn={true}
        onChangeScope={vi.fn()}
        onChangeMetric={vi.fn()}
      />,
    );
    expect(allText()).toContain(
      'Classement local (en attente de synchronisation amis)',
    );
    expect(allText()).toContain(
      'Mode local — la synchronisation multi-utilisateurs requiert un serveur Supabase connecté',
    );

    // 2. Sarah creates a shared diary in her local DB (with private note & medication that MUST NOT leak)
    const sarahDb = await setup(':memory:', randomUUID());
    const mehdiDb = await setup(':memory:', randomUUID());
    try {
      const slots = await sarahDb.nutritionCore.ensureDefaultMealSlots('fr');
      await sarahDb.nutritionCore.quickAddNutrition({
        diaryDate: '2026-09-05',
        mealSlotId: slots[0]!.id,
        label: 'Bol Skyr Myrtilles',
        calories: 380,
        protein: 32,
        carbs: 44,
        fat: 6,
        note: 'PRIVATE_SARAH_NOTE_NEVER_LEAK',
      });
      const perm = await sarahDb.social.diarySharing.createPermission({
        scope: 'ACCESS_LINK',
        shareCalories: true,
        shareMacros: true,
        shareFoods: true,
        shareWater: false,
      });
      const link = await sarahDb.social.diarySharing.createLink({
        permissionId: perm.id,
        label: 'Pour Mehdi',
      });
      const projected = await sarahDb.social.diarySharing.viewSharedDiary({
        ownerRepo: sarahDb.social.repo,
        viewerId: sarahDb.ownerId,
        diaryDate: '2026-09-05',
        isFriend: true,
        isBlocked: false,
        rawToken: link.rawToken,
      });

      const portableCode = encodePortableDiarySnapshot({
        ownerName: 'Sarah',
        snapshot: projected,
        expiresAt: null,
      });
      expect(portableCode.startsWith('gt_diary_')).toBe(true);
      expect(portableCode).not.toContain('PRIVATE_SARAH_NOTE_NEVER_LEAK');

      // Tampered or expired snapshots are strictly rejected
      expect(() =>
        decodePortableDiarySnapshot(`${portableCode.slice(0, -1)}0`),
      ).toThrow();
      const expiredCode = encodePortableDiarySnapshot({
        ownerName: 'Sarah',
        snapshot: projected,
        expiresAt: '2020-01-01T00:00:00.000Z',
      });
      expect(() =>
        decodePortableDiarySnapshot(expiredCode, '2026-09-05T12:00:00.000Z'),
      ).toThrow(/SHARE_LINK_EXPIRED/);

      // 3. Mehdi (separate SQLite DB!) opens Sarah’s portable snapshot code and copies her meal
      usePreferences.setState({ locale: 'fr' });
      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundSocialView
            social={mehdiDb.social}
            initialSubTab="SHARING"
            referenceDate="2026-09-05"
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 30; i += 1) {
        if (allText().includes(socialSharingFr['socialSharing.diary.title']))
          break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      // Honest local-mode banner visible in DiarySharingView
      expect(allText()).toContain(
        'Mode local — la synchronisation multi-utilisateurs requiert un serveur Supabase connecté',
      );

      await typeInto('Jeton du lien de partage', portableCode);
      await tap('Ouvrir le journal partagé');

      expect(allText()).toContain('Journal partagé de Sarah');
      expect(allText()).toContain('Bol Skyr Myrtilles');
      expect(allText()).not.toContain('PRIVATE_SARAH_NOTE_NEVER_LEAK');

      // Copy Sarah's meal into Mehdi's own diary
      const copyBtn = nodes('Pressable').find(
        (n) =>
          typeof n.props.testID === 'string' &&
          n.props.testID.startsWith('copy-meal-'),
      );
      expect(copyBtn).toBeDefined();
      await act(async () => {
        await copyBtn!.props.onPress();
      });

      const mehdiDiary = await mehdiDb.nutritionCore.getDayDiary('2026-09-05');
      const mehdiEntries = [
        ...Object.values(mehdiDiary.entriesBySlot).flat(),
        ...mehdiDiary.unassignedEntries,
      ];
      expect(mehdiEntries.some((e) => e.name === 'Bol Skyr Myrtilles')).toBe(
        true,
      );
    } finally {
      sarahDb.close();
      mehdiDb.close();
    }
  });
});
