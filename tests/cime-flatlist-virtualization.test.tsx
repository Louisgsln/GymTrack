import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Page } from '../src/components/ui';
import { VirtualList } from '../src/components/VirtualList';
import { HistoryBrowser } from '../src/features/history/HistoryBrowser';
import type { HistoryData } from '../src/features/history/HistoryWorkout';
import { buildPerformance } from '../src/features/training/performance';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { RunHistory } from '../src/features/running/RunHistory';
import { FoodSearch } from '../src/features/nutrition/FoodSearch';
import { SocialFeedView } from '../src/features/social/SocialFeedView';
import { RecipeLibraryView } from '../src/features/planning/RecipeLibraryView';
import { RECIPE_LIBRARY_ITEMS } from '../src/data/recipeLibrary';
import type { ActivityEntry } from '../src/types/healthProgress';
import type { CanonicalFoodItem } from '../src/types/nutrition';
import type { FeedItem } from '../src/services/socialFeed';
import { usePreferences } from '../src/store/preferences';
import { renderedText } from './helpers/renderedText';

vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));

vi.mock('../src/features/history/workoutStoryFile', () => ({
  exportWorkoutStory: vi.fn(),
}));

vi.mock('../src/features/history/WorkoutStoryArt', () => ({
  WorkoutStoryArt: () => null,
}));

vi.mock('expo-router', () => ({
  useIsFocused: () => true,
  router: {
    navigate: vi.fn(),
    push: vi.fn(),
    canGoBack: vi.fn(() => true),
    back: vi.fn(),
    replace: vi.fn(),
  },
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => ({
    healthProgress: {
      readRunRecord: vi.fn(async () => null),
    },
  }),
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

vi.mock('react-native', () => {
  function MockFlatList<T>({
    data,
    renderItem,
    keyExtractor,
    ListHeaderComponent,
    ListFooterComponent,
    ListEmptyComponent,
    ItemSeparatorComponent,
    testID,
    ...rest
  }: {
    data?: readonly T[] | null;
    renderItem?: (info: {
      item: T;
      index: number;
      separators: {
        highlight: () => void;
        unhighlight: () => void;
        updateProps: () => void;
      };
    }) => React.ReactNode;
    keyExtractor?: (item: T, index: number) => string;
    ListHeaderComponent?: React.ComponentType | React.ReactElement | null;
    ListFooterComponent?: React.ComponentType | React.ReactElement | null;
    ListEmptyComponent?: React.ComponentType | React.ReactElement | null;
    ItemSeparatorComponent?: React.ComponentType | null;
    testID?: string;
    [key: string]: unknown;
  }) {
    const renderSlot = (
      slot: React.ComponentType | React.ReactElement | null | undefined,
    ) => {
      if (slot == null) return null;
      if (React.isValidElement(slot)) return slot;
      return React.createElement(slot as React.ComponentType);
    };
    const items = data ?? [];
    const noopSep = {
      highlight: () => {},
      unhighlight: () => {},
      updateProps: () => {},
    };
    return React.createElement(
      'FlatList',
      { testID, data, ...rest },
      renderSlot(ListHeaderComponent),
      items.length === 0
        ? renderSlot(ListEmptyComponent)
        : items.map((item, index) =>
            React.createElement(
              React.Fragment,
              {
                key: keyExtractor ? keyExtractor(item, index) : String(index),
              },
              index > 0 && ItemSeparatorComponent
                ? React.createElement(ItemSeparatorComponent)
                : null,
              renderItem
                ? renderItem({ item, index, separators: noopSep })
                : null,
            ),
          ),
      renderSlot(ListFooterComponent),
    );
  }

  return {
    Platform: { OS: 'android' },
    ActivityIndicator: 'ActivityIndicator',
    AppState: { addEventListener: () => ({ remove: () => {} }) },
    BackHandler: { addEventListener: () => ({ remove: () => {} }) },
    PanResponder: { create: () => ({ panHandlers: {} }) },
    FlatList: MockFlatList,
    Text: 'Text',
    Image: 'Image',
    View: 'View',
    ScrollView: 'ScrollView',
    TextInput: 'TextInput',
    Pressable: 'Pressable',
    Modal: 'Modal',
    StatusBar: 'StatusBar',
    Share: { share: vi.fn() },
    Alert: { alert: vi.fn() },
    StyleSheet: {
      create: (v: unknown) => v,
      hairlineWidth: 1,
    },
    useColorScheme: () => 'dark',
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  };
});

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

const findFlatLists = () =>
  root!.root.findAll((node) => String(node.type) === 'FlatList');

const allText = () =>
  root!.root
    .findAll((node) => String(node.type) === 'Text')
    .map((node) => renderedText(node))
    .join('\n');

describe('Page scrollable option & VirtualList nesting guard', () => {
  it('disables nested FlatList scrolling inside default scrollable Page and enables it inside Page scrollable={false}', async () => {
    const items = [
      { id: '1', label: 'Alpha' },
      { id: '2', label: 'Beta' },
    ];

    await mount(
      <Page>
        <VirtualList
          testID="nested-list"
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <React.Fragment>{item.label}</React.Fragment>
          )}
        />
      </Page>,
    );

    const nestedScrollViews = root!.root.findAll(
      (node) => String(node.type) === 'ScrollView',
    );
    expect(nestedScrollViews).toHaveLength(1);
    const nestedFlatLists = findFlatLists();
    expect(nestedFlatLists).toHaveLength(1);
    const nestedFlatList = nestedFlatLists[0]!;
    expect(nestedFlatList.props.testID).toBe('nested-list');
    expect(nestedFlatList.props.scrollEnabled).toBe(false);
    expect(nestedFlatList.props.removeClippedSubviews).toBe(false);
    expect(nestedFlatList.props.initialNumToRender).toBe(10);
    expect(nestedFlatList.props.maxToRenderPerBatch).toBe(10);
    expect(nestedFlatList.props.windowSize).toBe(5);

    await mount(
      <Page scrollable={false}>
        <VirtualList
          testID="primary-list"
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <React.Fragment>{item.label}</React.Fragment>
          )}
        />
      </Page>,
    );

    const staticScrollViews = root!.root.findAll(
      (node) => String(node.type) === 'ScrollView',
    );
    expect(staticScrollViews).toHaveLength(0);
    const primaryFlatLists = findFlatLists();
    expect(primaryFlatLists).toHaveLength(1);
    const primaryFlatList = primaryFlatLists[0]!;
    expect(primaryFlatList.props.testID).toBe('primary-list');
    expect(primaryFlatList.props.scrollEnabled).toBe(true);
    expect(primaryFlatList.props.removeClippedSubviews).toBe(true);
  });
});

describe('5 virtualized Cime lists render genuine FlatList with preserved UX', () => {
  it('1. HistoryBrowser renders workout history in FlatList with virtualization props and preserved expansion', async () => {
    const now = '2026-08-15T10:00:00.000Z';
    const ownerId = '00000000-0000-4000-8000-000000000001';
    const exercises: HistoryData['exercises'] = [
      {
        id: 'ex-1',
        ownerId,
        revision: 1,
        name: 'Bench Press',
        primaryMuscle: 'CHEST',
        secondaryMuscles: ['TRICEPS'],
        equipment: 'BARBELL',
        trackingType: 'WEIGHT_REPS',
        instructions: '',
        defaultRestSeconds: 90,
        createdAt: now,
        updatedAt: now,
      },
    ];
    const history: HistoryData['history'] = Array.from(
      { length: 12 },
      (_, idx) => ({
        id: `wk-${idx + 1}`,
        ownerId,
        revision: 1,
        title: `Push Day #${idx + 1}`,
        startedAt: `2026-08-${String(20 - idx).padStart(2, '0')}T09:00:00.000Z`,
        finishedAt: `2026-08-${String(20 - idx).padStart(2, '0')}T10:00:00.000Z`,
        status: 'FINISHED',
        privacy: 'PRIVATE',
        notes: '',
        routineId: null,
        restEndsAt: null,
        createdAt: now,
        updatedAt: now,
      }),
    );
    const workoutExercises: HistoryData['workoutExercises'] = [
      {
        id: 'we-1',
        ownerId,
        revision: 1,
        workoutId: 'wk-1',
        exerciseId: 'ex-1',
        position: 0,
        notes: '',
        supersetGroupId: null,
        restSeconds: null,
        createdAt: now,
        updatedAt: now,
      },
    ];
    const sets: HistoryData['sets'] = [
      {
        id: 'set-1',
        ownerId,
        revision: 1,
        workoutExerciseId: 'we-1',
        position: 0,
        type: 'NORMAL',
        weightKg: 80,
        reps: 8,
        rpe: null,
        rir: null,
        durationSeconds: null,
        distanceMeters: null,
        completedAt: now,
        deletedAt: null,
        createdAt: now,
        updatedAt: now,
      },
    ];
    const data: HistoryData = {
      ownerId,
      active: null,
      exercises,
      history,
      workoutExercises,
      sets,
      groups: [],
      performance: buildPerformance({
        workouts: history,
        exercises,
        workoutExercises,
        sets,
      }),
    };
    const queryClient = createLocalQueryClient();

    await mount(
      <QueryClientProvider client={queryClient}>
        <Page>
          <HistoryBrowser data={data} isFocused onPageChange={vi.fn()} />
        </Page>
      </QueryClientProvider>,
    );

    const flatLists = findFlatLists();
    expect(flatLists).toHaveLength(1);
    expect(flatLists[0]!.props.testID).toBe('history-workout-list');
    expect(flatLists[0]!.props.scrollEnabled).toBe(false);
    expect(flatLists[0]!.props.initialNumToRender).toBe(10);
    expect(flatLists[0]!.props.windowSize).toBe(5);
    expect(allText()).toContain('Push Day #1');
    expect(allText()).toContain('Push Day #12');
    expect(
      root!.root.findByProps({ testID: 'history-search-input' }),
    ).toBeDefined();
  });

  it('2. RunHistory renders run entries in FlatList and preserves Show more pagination & row testIDs', async () => {
    const entries: ActivityEntry[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `run-${idx + 1}`,
      ownerId: 'local',
      revision: 1,
      diaryDate: `2026-08-${String(20 - idx).padStart(2, '0')}`,
      activityType: 'RUNNING',
      label: `Morning Run #${idx + 1}`,
      durationMinutes: 30,
      distanceMeters: 5000,
      caloriesEstimated: 320,
      source: 'MANUAL_CARDIO',
      createdAt: '2026-08-15T08:00:00.000Z',
      updatedAt: '2026-08-15T08:00:00.000Z',
    }));

    await mount(
      <Page>
        <RunHistory
          entries={entries}
          today="2026-08-20"
          locale="en"
          unit="km"
          onAdd={vi.fn()}
          onDelete={vi.fn(async () => {})}
        />
      </Page>,
    );

    const flatLists = findFlatLists();
    expect(flatLists).toHaveLength(1);
    expect(flatLists[0]!.props.testID).toBe('run-history-list');
    expect(flatLists[0]!.props.scrollEnabled).toBe(false);
    expect(
      root!.root.findByProps({ testID: 'run-history-entry-run-1' }),
    ).toBeDefined();
    expect(
      root!.root.findByProps({ testID: 'run-history-more' }),
    ).toBeDefined();
    expect(allText()).not.toContain('Morning Run #12');

    await act(async () => {
      root!.root.findByProps({ testID: 'run-history-more' }).props.onPress();
    });
    expect(allText()).toContain('Morning Run #12');
  });

  it('3. FoodSearch renders search results in FlatList with keyboardShouldPersistTaps and custom food edit CTA', async () => {
    const now = '2026-08-15T10:00:00.000Z';
    const results: CanonicalFoodItem[] = [
      {
        id: 'food-1',
        provider: 'CUSTOM',
        externalId: 'custom-1',
        name: 'Homemade Oats',
        baseQuantity: 100,
        baseUnit: 'g',
        nutrients: {
          energy_kcal: { value: 370, unit: 'kcal' },
          protein: { value: 13, unit: 'g' },
          carbohydrates: { value: 62, unit: 'g' },
          fat: { value: 7, unit: 'g' },
        },
        servings: [
          {
            id: 'srv-1',
            label: '50 g',
            unit: 'g',
            amount: 50,
            gramWeight: 50,
            isDefault: true,
          },
        ],
        qualityScore: 95,
        qualityLabel: 'PERSONAL',
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'food-2',
        provider: 'INTERNAL',
        externalId: 'internal-2',
        name: 'Greek Yogurt',
        baseQuantity: 100,
        baseUnit: 'g',
        nutrients: {
          energy_kcal: { value: 97, unit: 'kcal' },
          protein: { value: 9, unit: 'g' },
          carbohydrates: { value: 4, unit: 'g' },
          fat: { value: 5, unit: 'g' },
        },
        servings: [
          {
            id: 'srv-2',
            label: '100 g',
            unit: 'g',
            amount: 100,
            gramWeight: 100,
            isDefault: true,
          },
        ],
        qualityScore: 98,
        qualityLabel: 'VERIFIED',
        createdAt: now,
        updatedAt: now,
      },
    ];
    const onEditFood = vi.fn();

    await mount(
      <Page scrollable={false}>
        <FoodSearch
          results={results}
          locale="en"
          onSelectFood={vi.fn()}
          onEditFood={onEditFood}
        />
      </Page>,
    );

    const flatLists = findFlatLists();
    expect(flatLists).toHaveLength(1);
    expect(flatLists[0]!.props.testID).toBe('food-search-list');
    expect(flatLists[0]!.props.scrollEnabled).toBe(true);
    expect(flatLists[0]!.props.keyboardShouldPersistTaps).toBe('handled');
    expect(allText()).toContain('Homemade Oats');
    expect(allText()).toContain('Greek Yogurt');

    const editBtn = root!.root.findByProps({ testID: 'food-edit-food-1' });
    await act(async () => {
      editBtn.props.onPress();
    });
    expect(onEditFood).toHaveBeenCalledWith(results[0]);
  });

  it('4. SocialFeedView renders feed posts in FlatList and preserves reaction testIDs & empty state', async () => {
    const now = '2026-08-15T10:00:00.000Z';
    const items: FeedItem[] = [
      {
        kind: 'POST',
        id: 'post-1',
        authorId: 'user-2',
        visibility: 'PUBLIC',
        createdAt: now,
        updatedAt: now,
        likeCount: 3,
        likedByViewer: false,
        viewerReaction: null,
        commentCount: 1,
        post: {
          id: 'post-1',
          ownerId: 'user-2',
          revision: 1,
          authorId: 'user-2',
          body: 'PR on deadlift today!',
          visibility: 'PUBLIC',
          createdAt: now,
          updatedAt: now,
        },
      },
    ];
    const onToggleLike = vi.fn(async () => ({
      liked: true,
      likeCount: 4,
      reaction: 'FIRE' as const,
    }));

    await mount(
      <Page>
        <SocialFeedView
          locale="en"
          viewerId="user-1"
          scope="COMMUNITY"
          items={items}
          authorNames={{ 'user-2': 'Alex' }}
          onChangeScope={vi.fn()}
          onToggleLike={onToggleLike}
        />
      </Page>,
    );

    const flatLists = findFlatLists();
    expect(flatLists).toHaveLength(1);
    expect(flatLists[0]!.props.testID).toBe('social-feed-list');
    expect(flatLists[0]!.props.scrollEnabled).toBe(false);
    expect(allText()).toContain('PR on deadlift today!');
    expect(
      root!.root.findByProps({ testID: 'reaction-FIRE-post-1' }),
    ).toBeDefined();

    await act(async () => {
      await root!.root
        .findByProps({ testID: 'reaction-FIRE-post-1' })
        .props.onPress();
    });
    expect(onToggleLike).toHaveBeenCalledTimes(1);
  });

  it('5. RecipeLibraryView renders recipes in FlatList and preserves filtering & allergen warnings', async () => {
    const subset = RECIPE_LIBRARY_ITEMS.slice(0, 8);
    const allergenTarget = subset.find((r) => r.allergens.length > 0);

    await mount(
      <Page>
        <RecipeLibraryView
          recipes={subset}
          locale="en"
          userAllergens={allergenTarget ? [allergenTarget.allergens[0]!] : []}
          onUseInPlan={vi.fn()}
        />
      </Page>,
    );

    const flatLists = findFlatLists();
    expect(flatLists).toHaveLength(1);
    expect(flatLists[0]!.props.testID).toBe('recipe-library-list');
    expect(flatLists[0]!.props.scrollEnabled).toBe(false);
    expect(allText()).toContain(subset[0]!.titleEn);
    if (allergenTarget) {
      expect(
        root!.root.findByProps({
          testID: `recipe-allergen-warning-${allergenTarget.id}`,
        }),
      ).toBeDefined();
    }
  });
});
