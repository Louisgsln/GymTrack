import { renderedText } from './helpers/renderedText';
import React from 'react';
import { randomUUID } from 'node:crypto';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RECIPE_LIBRARY_ITEMS } from '../src/data/recipeLibrary';
import { FastingCard } from '../src/features/health/FastingCard';
import { FoodDetails } from '../src/features/nutrition/FoodDetails';
import { MealPlannerView } from '../src/features/planning/MealPlannerView';
import { BoundPlanningView } from '../src/features/planning/ConnectedPlanningView';
import { RecipeLibraryView } from '../src/features/planning/RecipeLibraryView';
import { BoundProgressView } from '../src/features/progress/ConnectedProgressView';
import { BoundSocialView } from '../src/features/social/ConnectedSocialView';
import { SocialFeedView } from '../src/features/social/SocialFeedView';
import { BoundTodayView } from '../src/features/today/ConnectedTodayView';
import { buildTodayDashboardSummary } from '../src/features/today/model';
import { TodayDashboard } from '../src/features/today/TodayDashboard';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { progressEn } from '../src/i18n/progress';
import { socialSharingEn } from '../src/i18n/socialSharing';
import { tUiPolish, uiPolishEn, uiPolishFr } from '../src/i18n/uiPolish';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { createHealthProgressServices } from '../src/services/healthProgress';
import type { ReminderNotificationAdapter } from '../src/services/loggingReminders';
import type { MealPlanDetails } from '../src/services/mealPlanner';
import {
  ALLERGEN_DISCLAIMER_EN,
  ALLERGEN_DISCLAIMER_FR,
  getPendingFeatureDiscoveryTips,
} from '../src/services/personalization';
import type { FeedItem } from '../src/services/socialFeed';
import { usePreferences } from '../src/store/preferences';
import type { CanonicalFoodItem } from '../src/types/nutrition';
import { setup, startWithSet } from './helpers/database';

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEWS');
  },
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  usePreferences.setState({ locale: 'en', weightUnit: 'kg' });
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

async function flush(turns = 4) {
  for (let i = 0; i < turns; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const findPressable = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function waitFor(predicate: () => boolean, label: string) {
  for (let i = 0; i < 40; i += 1) {
    if (predicate()) return;
    await flush(1);
  }
  throw new Error(
    `Timed out waiting for: ${label}\nVisible text:\n${allText()}`,
  );
}

async function tap(label: string) {
  const btn = findPressable(label);
  expect(btn, `Missing pressable "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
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
const FRIEND_ID = '22222222-2222-4222-8222-222222222222';
const POST_ID = '33333333-3333-4333-8333-333333333333';
const NOW = '2026-09-15T12:00:00.000Z';

describe('uiPolish i18n parity & messages.ts integration', () => {
  it('maintains 100% FR/EN parity, uiPolish.* prefix, placeholder parity, and exact integration in messages.ts', () => {
    const frKeys = Object.keys(
      uiPolishFr,
    ).sort() as (keyof typeof uiPolishFr)[];
    const enKeys = Object.keys(uiPolishEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(25);

    for (const key of frKeys) {
      expect(key.startsWith('uiPolish.')).toBe(true);
      expect(uiPolishFr[key].trim().length).toBeGreaterThan(0);
      expect(uiPolishEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFr[key]).toBe(uiPolishFr[key]);
      expect(baseEn[key]).toBe(uiPolishEn[key]);

      const frPlaceholders = (uiPolishFr[key].match(/\{\w+\}/g) ?? []).sort();
      const enPlaceholders = (uiPolishEn[key].match(/\{\w+\}/g) ?? []).sort();
      expect(frPlaceholders, `Placeholder mismatch for ${key}`).toEqual(
        enPlaceholders,
      );
    }

    expect(
      tUiPolish('en', 'uiPolish.allergen.matchedLabel', { list: 'Dairy' }),
    ).toBe('Matched allergens: Dairy');
    expect(
      tUiPolish('fr', 'uiPolish.social.reaction.aria', { reaction: 'Feu' }),
    ).toBe('Réaction Feu');
  });
});

describe('TodayDashboard personalization & discovery tips', () => {
  it('reorders cards, omits hiddenCards, applies compactMode, and dismisses top FeatureDiscoveryTip', async () => {
    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      dailyAggregate: {
        diaryDate: '2026-09-15',
        calories: 1500,
        proteinG: 120,
        carbsG: 160,
        fatG: 45,
        waterMl: 1200,
        steps: 6400,
        activityCalories: 280,
        deduplicatedExerciseCalories: 240,
        workoutCount: 1,
        workoutVolumeKg: 4200,
        dayCompleted: false,
        latestWeightKg: 76.5,
        entryCount: 3,
      },
    });
    const tips = getPendingFeatureDiscoveryTips(
      { dismissedDiscoveryTips: [] },
      'en',
    );
    const onDismiss = vi.fn();

    await mount(
      <TodayDashboard
        summary={summary}
        locale="en"
        homePreferences={{
          cardOrder: [
            'HYDRATION',
            'PROGRESS',
            'TRAINING',
            'NUTRITION',
            'ACTIVITY',
            'FASTING',
            'STREAKS',
          ],
          hiddenCards: ['NUTRITION', 'ACTIVITY'],
          compactMode: true,
        }}
        discoveryTips={tips}
        onDismissDiscoveryTip={onDismiss}
      />,
    );

    const cardNodes = root!.root.findAll(
      (n) =>
        typeof n.props.testID === 'string' &&
        n.props.testID.startsWith('today-card-'),
    );
    expect(cardNodes.map((n) => n.props.testID)).toEqual([
      'today-card-HYDRATION',
      'today-card-PROGRESS',
      'today-card-TRAINING',
    ]);

    // Hidden cards are omitted
    expect(allText()).not.toContain('Log Food');
    expect(allText()).not.toContain('Log Activity');

    // Compact mode applies tighter container spacing
    const rootView = root!.root.find(
      (n) => n.props.testID === 'today-dashboard-root',
    );
    expect(rootView.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ gap: 8 })]),
    );

    // Discovery tip banner shows top pending tip and dispatches dismiss
    expect(allText()).not.toContain(tips[0]!.title);
    await tap('GymTrack tips');
    expect(allText()).toContain(tips[0]!.title);
    expect(allText()).toContain(tips[0]!.description);
    await tap(uiPolishEn['uiPolish.today.discovery.dismiss']);
    expect(onDismiss).toHaveBeenCalledWith(tips[0]!.id);
  });

  it('wires ecosystemPlatform.personalization in BoundTodayView and persists discovery tip dismissal', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      await s.ecosystemPlatform.personalization.saveHomePreferences({
        cardOrder: [
          'STREAKS',
          'TRAINING',
          'NUTRITION',
          'HYDRATION',
          'ACTIVITY',
          'FASTING',
          'PROGRESS',
        ],
        hiddenCards: ['ACTIVITY'],
        compactMode: true,
      });

      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundTodayView
            todayDate="2026-09-05"
            healthProgress={s.healthProgress}
            nutritionCore={s.nutritionCore}
            nutritionAdvanced={s.nutritionAdvanced}
            training={s.training}
            ecosystemPlatform={s.ecosystemPlatform}
          />
        </QueryClientProvider>,
      );

      await waitFor(
        () => Boolean(findPressable('GymTrack tips')),
        'Discovery menu ready',
      );
      await tap('GymTrack tips');
      await waitFor(
        () => allText().includes('Find anything fast'),
        'BoundTodayView loaded discovery tip',
      );

      const cardNodes = root!.root.findAll(
        (n) =>
          typeof n.props.testID === 'string' &&
          n.props.testID.startsWith('today-card-'),
      );
      expect(cardNodes[0]?.props.testID).toBe('today-card-TRAINING');
      expect(cardNodes.map((n) => n.props.testID)).not.toContain(
        'today-card-ACTIVITY',
      );

      await tap(uiPolishEn['uiPolish.today.discovery.dismiss']);
      await tap('GymTrack tips');
      await waitFor(
        () =>
          !allText().includes('Find anything fast') &&
          allText().includes('Customize your Today dashboard'),
        'Next discovery tip shown after dismissing first',
      );

      const savedPrefs =
        await s.ecosystemPlatform.personalization.getHomePreferences();
      expect(savedPrefs.dismissedDiscoveryTips).toContain('global_search');
    } finally {
      s.close();
    }
  });
});

describe('Allergen non-guarantee warnings (§191)', () => {
  it('renders matched allergen warning and mandatory non-guarantee disclaimer in FoodDetails', async () => {
    const peanutYogurt: CanonicalFoodItem = {
      id: 'food-peanut-yogurt',
      provider: 'INTERNAL',
      name: 'Peanut Butter Greek Yogurt',
      baseQuantity: 100,
      baseUnit: 'g',
      nutrients: {
        energy_kcal: { value: 180, unit: 'kcal' },
        protein: { value: 12, unit: 'g' },
      },
      servings: [
        {
          id: 'srv-100g',
          label: '100 g',
          unit: 'g',
          amount: 100,
          gramWeight: 100,
          isDefault: true,
        },
      ],
      allergens: ['milk', 'peanuts'],
      qualityScore: 90,
      qualityLabel: 'VERIFIED',
      createdAt: NOW,
      updatedAt: NOW,
    };

    await mount(
      <FoodDetails
        food={peanutYogurt}
        diaryDate="2026-09-15"
        userAllergens={['dairy', 'arachides']}
        locale="en"
        onLog={vi.fn()}
      />,
    );

    const text = allText();
    expect(text).toContain(uiPolishEn['uiPolish.allergen.warningTitle']);
    expect(text).toContain('Dairy, Peanuts');
    expect(text).toContain(ALLERGEN_DISCLAIMER_EN);
  });

  it('renders allergen warning and mandatory FR disclaimer in RecipeLibraryView and MealPlannerView', async () => {
    const dairyRecipe = RECIPE_LIBRARY_ITEMS.find((r) =>
      r.allergens.includes('dairy'),
    );
    expect(dairyRecipe).toBeDefined();

    await mount(
      <RecipeLibraryView
        recipes={[dairyRecipe!]}
        userAllergens={['lait']}
        locale="fr"
      />,
    );

    const recipeText = allText();
    expect(recipeText).toContain(uiPolishFr['uiPolish.allergen.warningTitle']);
    expect(recipeText).toContain('Produits laitiers');
    expect(recipeText).toContain(ALLERGEN_DISCLAIMER_FR);

    const planWithDairy: MealPlanDetails = {
      plan: {
        id: '00000000-0000-4000-8000-000000000601',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        name: 'Test Plan',
        startDate: '2026-09-15',
        daysCount: 1,
        targetCalories: 2000,
        targetProteinG: 140,
        targetCarbsG: 200,
        targetFatG: 65,
        mealsPerDay: 1,
        status: 'ACTIVE',
        deletedAt: null,
      },
      days: [
        {
          day: {
            id: '00000000-0000-4000-8000-000000000611',
            ownerId: OWNER_ID,
            revision: 1,
            createdAt: NOW,
            updatedAt: NOW,
            mealPlanId: '00000000-0000-4000-8000-000000000601',
            dayIndex: 0,
            diaryDate: '2026-09-15',
            deletedAt: null,
          },
          meals: [
            {
              id: '00000000-0000-4000-8000-000000000621',
              ownerId: OWNER_ID,
              revision: 1,
              createdAt: NOW,
              updatedAt: NOW,
              mealPlanDayId: '00000000-0000-4000-8000-000000000611',
              mealPlanId: '00000000-0000-4000-8000-000000000601',
              position: 0,
              slotKey: 'BREAKFAST',
              title: dairyRecipe!.titleFr,
              sourceType: 'RECIPE_LIBRARY',
              sourceId: dairyRecipe!.id,
              servings: 1,
              nutrients: dairyRecipe!.nutrientsPerServing,
              ingredients: dairyRecipe!.ingredients,
              loggedDiaryEntryId: null,
              loggedAt: null,
              deletedAt: null,
            },
          ],
          totals: {
            calories: 500,
            proteinG: 30,
            carbsG: 50,
            fatG: 15,
            nutrients: {},
          },
        },
      ],
      totals: {
        calories: 500,
        proteinG: 30,
        carbsG: 50,
        fatG: 15,
        nutrients: {},
      },
      averageDailyTotals: {
        calories: 500,
        proteinG: 30,
        carbsG: 50,
        fatG: 15,
        nutrients: {},
      },
    };

    await mount(
      <MealPlannerView
        plan={planWithDairy}
        userAllergens={['dairy']}
        locale="en"
      />,
    );

    const plannerText = allText();
    expect(plannerText).toContain(uiPolishEn['uiPolish.allergen.warningTitle']);
    expect(plannerText).toContain(ALLERGEN_DISCLAIMER_EN);
  });

  it('loads userAllergens from authSync.getUserProfile in BoundPlanningView for RecipeLibraryView', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      await s.authSync.updateUserProfile({ allergens: ['dairy'] });
      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundPlanningView
            planningPhotos={s.planningPhotos}
            authSync={s.authSync}
            initialSubTab="RECIPES"
            referenceDate="2026-09-15"
          />
        </QueryClientProvider>,
      );

      await waitFor(
        () =>
          allText().includes(uiPolishEn['uiPolish.allergen.warningTitle']) &&
          allText().includes(ALLERGEN_DISCLAIMER_EN),
        'BoundPlanningView loaded userAllergens from authSync.getUserProfile()',
      );
    } finally {
      s.close();
    }
  });
});

describe('FastingCard CUSTOM protocol validation & save (§102)', () => {
  it('validates custom fasting/eating hours <= 24 with inline error and saves valid custom protocol', async () => {
    const onSavePlan = vi.fn();
    const onStartFast = vi.fn();

    await mount(
      <FastingCard
        locale="en"
        plan={null}
        activeFast={null}
        history={[]}
        nowIso={NOW}
        onSavePlan={onSavePlan}
        onStartFast={onStartFast}
        onEndFast={vi.fn()}
        onCancelFast={vi.fn()}
      />,
    );

    await tap('I understand this timer is non-medical');
    await tap('Enable fasting tracker');
    await tap('Custom');

    // Invalid sum: 18 + 8 = 26 > 24
    await typeInto(uiPolishEn['uiPolish.fasting.customFastingHours'], '18');
    await typeInto(uiPolishEn['uiPolish.fasting.customEatingHours'], '8');
    await tap('Save protocol');
    expect(allText()).toContain(
      uiPolishEn['uiPolish.fasting.customValidationError'],
    );
    expect(onSavePlan).not.toHaveBeenCalled();

    // Valid custom window: 15 + 9 = 24
    await typeInto(uiPolishEn['uiPolish.fasting.customFastingHours'], '15');
    await typeInto(uiPolishEn['uiPolish.fasting.customEatingHours'], '9');
    await tap('Save protocol');
    expect(onSavePlan).toHaveBeenCalledWith({
      protocol: 'CUSTOM',
      fastingHours: 15,
      eatingHours: 9,
      enabled: true,
      nonMedicalAcknowledged: true,
    });

    await tap('Start fast');
    expect(onStartFast).toHaveBeenCalledWith({
      planId: null,
      targetHours: 15,
    });
  });
});

describe('BoundProgressView scrollable sub-tabs & real reminderStatus', () => {
  it('renders horizontal ScrollView sub-tabs and passes real reminderStatus from logging reminders', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      const adapter: ReminderNotificationAdapter = {
        getPermissionStatus: vi.fn().mockResolvedValue('granted'),
        scheduleDailyReminder: vi.fn().mockResolvedValue(undefined),
        cancelAllReminders: vi.fn().mockResolvedValue(undefined),
      };
      const healthWithAdapter = createHealthProgressServices(s.repo, {
        reminderAdapter: adapter,
      });
      await healthWithAdapter.saveLoggingReminderPrefs({
        enabled: true,
        breakfastTime: '08:00',
      });

      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundProgressView
            referenceDate="2026-09-05"
            healthProgress={healthWithAdapter}
          />
        </QueryClientProvider>,
      );

      await waitFor(
        () => Boolean(findPressable(progressEn['progress.reminders.title'])),
        'Reminders available',
      );
      await tap(progressEn['progress.reminders.title']);
      await waitFor(
        () =>
          allText().includes(progressEn['progress.reminders.status.scheduled']),
        'ProgressOverview rendered real scheduled reminderStatus',
      );

      const horizontalScrolls = nodes('ScrollView').filter(
        (n) => n.props.horizontal === true,
      );
      expect(horizontalScrolls.length).toBeGreaterThanOrEqual(1);
    } finally {
      s.close();
    }
  });
});

describe('SocialFeedView 4 reactions & BoundSocialView local wiring', () => {
  it('dispatches LIKE, FIRE, CLAP, and STRONG reactions alongside optimistic like toggle', async () => {
    const onToggleLike = vi
      .fn()
      .mockImplementation(
        async (input: { reaction?: 'LIKE' | 'FIRE' | 'CLAP' | 'STRONG' }) => ({
          liked: true,
          likeCount: 3,
          reaction: input.reaction ?? 'LIKE',
        }),
      );

    const postItem: FeedItem = {
      kind: 'POST',
      id: POST_ID,
      authorId: FRIEND_ID,
      visibility: 'PUBLIC',
      createdAt: NOW,
      updatedAt: NOW,
      post: {
        id: POST_ID,
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        authorId: FRIEND_ID,
        visibility: 'PUBLIC',
        body: 'New squat PR today!',
        deletedAt: null,
      },
      likeCount: 2,
      likedByViewer: false,
      viewerReaction: null,
      commentCount: 0,
    };

    await mount(
      <SocialFeedView
        locale="en"
        viewerId={OWNER_ID}
        scope="COMMUNITY"
        items={[postItem]}
        onChangeScope={vi.fn()}
        onToggleLike={onToggleLike}
      />,
    );

    await tap('React with Fire');
    expect(onToggleLike).toHaveBeenLastCalledWith({
      targetType: 'POST',
      targetId: POST_ID,
      reaction: 'FIRE',
    });
    expect(allText()).toContain('Liked (3)');

    await tap('React with Clap');
    expect(onToggleLike).toHaveBeenLastCalledWith({
      targetType: 'POST',
      targetId: POST_ID,
      reaction: 'CLAP',
    });

    await tap('React with Strong');
    expect(onToggleLike).toHaveBeenLastCalledWith({
      targetType: 'POST',
      targetId: POST_ID,
      reaction: 'STRONG',
    });

    await tap('React with Like');
    expect(onToggleLike).toHaveBeenLastCalledWith({
      targetType: 'POST',
      targetId: POST_ID,
      reaction: 'LIKE',
    });
  });

  it('wires BoundSocialView scrollable sub-tabs, share-link lookup, real leaderboard volume, and peer comparison loader', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      // Seed real finished workout with volume (100 kg x 5 = 500 kg)
      const { workout, set } = await startWithSet(s);
      await s.training.updateSet(set.id, { weightKg: 100, reps: 5 });
      await s.training.completeSet(set.id, true);
      await s.training.finish(workout.id);

      // Seed diary entry and share link token
      await s.nutritionCore.quickAddNutrition({
        diaryDate: '2026-09-05',
        label: 'Chicken Rice Bowl',
        calories: 650,
        protein: 52,
        carbs: 70,
        fat: 14,
      });
      const permission = await s.social.diarySharing.createPermission({
        scope: 'ACCESS_LINK',
        shareCalories: true,
        shareMacros: true,
        shareFoods: true,
        shareWater: false,
      });
      const createdLink = await s.social.diarySharing.createLink({
        permissionId: permission.id,
        label: 'Coach link',
      });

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

      await waitFor(
        () =>
          allText().includes(uiPolishEn['uiPolish.social.shareLookup.title']),
        'BoundSocialView Sharing tab mounted',
      );

      // Horizontal ScrollView sub-bar
      const horizontalScrolls = nodes('ScrollView').filter(
        (n) => n.props.horizontal === true,
      );
      expect(horizontalScrolls.length).toBeGreaterThanOrEqual(1);

      // Lookup shared diary by real token
      await typeInto(
        uiPolishEn['uiPolish.social.shareLookup.tokenLabel'],
        createdLink.rawToken,
      );
      await tap(uiPolishEn['uiPolish.social.shareLookup.loadButton']);

      await waitFor(
        () =>
          allText().includes('Chicken Rice Bowl') &&
          allText().includes('650 kcal'),
        'FriendDiaryViewer loaded shared diary via token lookup',
      );

      // Switch to Leaderboards tab and verify real volume + opt-in comparison loader
      await tap('Leaderboards');
      await waitFor(
        () =>
          allText().includes(
            uiPolishEn['uiPolish.social.comparison.loaderTitle'],
          ),
        'Leaderboards tab mounted',
      );

      await tap(
        socialSharingEn['socialSharing.leaderboards.metric.TOTAL_VOLUME_KG'],
      );
      await waitFor(
        () => allText().includes('500 kg'),
        'LeaderboardsView reflects real local workout volume (500 kg)',
      );

      // Honest comparison state: no forged peer toggle, shows noOptedInFriends and viewer's own opt-in toggle
      expect(allText()).toContain(
        socialSharingEn['socialSharing.comparison.noOptedInFriends'],
      );
      expect(allText()).toContain(
        socialSharingEn['socialSharing.comparison.viewerOptInOff'],
      );
      const ownOptInButton = nodes('Pressable').find(
        (n) => n.props.testID === 'comparison-own-opt-in-toggle',
      );
      expect(ownOptInButton).toBeDefined();

      // Toggle viewer's own comparison opt-in ON -> persists real privacy setting
      await tap(socialSharingEn['socialSharing.comparison.enableOwnOptIn']);
      await waitFor(
        () =>
          allText().includes(
            socialSharingEn['socialSharing.comparison.disableOwnOptIn'],
          ),
        'Own comparison opt-in updated to enabled',
      );
      expect(allText()).toContain(
        socialSharingEn['socialSharing.comparison.noOptedInFriends'],
      );
      expect((await s.social.graph.getPrivacySettings()).comparisonOptIn).toBe(
        true,
      );
    } finally {
      s.close();
    }
  });
});
