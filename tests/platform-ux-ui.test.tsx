import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuickActionSheet } from '../src/features/today/QuickActionSheet';
import { DevCommandPalette } from '../src/features/platform/DevCommandPalette';
import { GlobalSearchModal } from '../src/features/platform/GlobalSearchModal';
import { HomePersonalizationSheet } from '../src/features/platform/HomePersonalizationSheet';
import {
  ShareCardModal,
  type ShareCardExportPayload,
} from '../src/features/platform/ShareCardModal';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { platformEn, platformFr, tPlatform } from '../src/i18n/platform';
import {
  SqliteGlobalSearchProvider,
  type GlobalSearchResultItem,
  type SearchEngineProvider,
} from '../src/services/globalSearch';
import { resolveGlobalSearchNavigation } from '../app/(tabs)/index';
import { canAccessAccountRoutes } from '../app/_layout';
import Profile from '../app/(tabs)/profile';
import { QueryClientProvider } from '@tanstack/react-query';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { palettes } from '../src/theme/colors';
import { setup, startWithSet, mealPlanInput } from './helpers/database';
import type { ParsedDeepLink } from '../src/services/personalization';
import {
  createDefaultHomePreferencesValues,
  type HomePreferences,
  type SearchHistoryRecord,
} from '../src/types/ecosystemPlatform';

const routerPushMock = vi.fn();
const routerNavigateMock = vi.fn();
let mockProfileServices: Record<string, unknown> | null = null;

vi.mock('expo-router', () => ({
  router: {
    push: (...args: unknown[]) => routerPushMock(...args),
    navigate: (...args: unknown[]) => routerNavigateMock(...args),
    replace: vi.fn(),
    back: vi.fn(),
    canGoBack: () => true,
  },
  Stack: Object.assign(() => null, {
    Protected: () => null,
    Screen: () => null,
  }),
}));

vi.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: vi.fn(async () => {}),
  hideAsync: vi.fn(async () => {}),
}));

vi.mock('expo-font', () => ({
  useFonts: () => [true, null],
}));

vi.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

vi.mock('../src/theme/fontAssets', () => ({
  fontAssets: {},
}));

vi.mock('../src/features/platform/shareCardFile', () => ({
  shareCardFile: vi.fn(),
}));

vi.mock('../src/features/platform/CompanionSync', () => ({
  CompanionSync: () => null,
}));

vi.mock('../src/features/integrations/GarminAutoSync', () => ({
  StepAutoSync: () => null,
}));

vi.mock('../src/features/integrations/GarminRow', () => ({
  GarminRow: () => null,
}));

vi.mock('../src/features/integrations/PhoneStepsRow', () => ({
  PhoneStepsRow: () => null,
}));

vi.mock('../src/features/profile/ProfileAvatar', () => ({
  ProfileAvatar: () => null,
}));

vi.mock('../src/providers/AppProvider', () => ({
  AppProvider: ({ children }: { children?: React.ReactNode }) => children,
  useServices: () => {
    if (!mockProfileServices) throw new Error('USE_BOUND_VIEWS');
    return mockProfileServices;
  },
  useAppSession: () => ({
    reloadAccount: vi.fn(async () => {}),
  }),
}));

vi.mock('react-native', () => ({
  Alert: { alert: vi.fn() },
  Appearance: { setColorScheme: vi.fn() },
  Modal: 'Modal',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (value: unknown) => value, absoluteFill: {} },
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

describe('Platform i18n parity & collision safety', () => {
  it('enforces 100% FR/EN parity, platform.* prefix, and zero collisions with messages.ts', () => {
    const frKeys = Object.keys(platformFr).sort();
    const enKeys = Object.keys(platformEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.every((key) => key.startsWith('platform.'))).toBe(true);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;
    for (const key of frKeys as (keyof typeof platformFr)[]) {
      expect(baseFrMap[key]).toBe(platformFr[key]);
      expect(baseEnMap[key]).toBe(platformEn[key]);
    }

    expect(tPlatform('en', 'platform.search.resultCount', { count: 4 })).toBe(
      '4 result(s)',
    );
    expect(tPlatform('fr', 'platform.search.resultCount', { count: 4 })).toBe(
      '4 résultat(s)',
    );
  });
});

describe('GlobalSearchModal UI (§241)', () => {
  it('displays recent queries, clears history, runs debounced search, and selects a result', async () => {
    const selected: GlobalSearchResultItem[] = [];
    const recorded: string[] = [];
    const onClearHistory = vi.fn();

    const provider: SearchEngineProvider = {
      id: 'mock',
      search: async ({ query }) => [
        {
          domain: 'EXERCISES',
          totalCount: 1,
          items: [
            {
              id: 'ex-1',
              domain: 'EXERCISES',
              title: `Bench Press (${query})`,
              subtitle: 'chest · barbell',
              route: 'train',
              score: 100,
            },
          ],
        },
      ],
    };

    const recentQueries: SearchHistoryRecord[] = [
      {
        id: '22222222-2222-4222-8222-222222222222',
        owner_id: OWNER_ID,
        scope: 'EXERCISE',
        query: 'Squat',
        normalized_query: 'squat',
        searched_at: '2026-09-05T12:00:00.000Z',
      },
    ];

    await mount(
      <GlobalSearchModal
        locale="en"
        visible
        provider={provider}
        recentQueries={recentQueries}
        debounceMs={0}
        onRecordHistory={(q) => void recorded.push(q)}
        onClearHistory={onClearHistory}
        onSelectResult={(item) => void selected.push(item)}
        onClose={vi.fn()}
      />,
    );

    expect(allText()).toContain('Recent Searches');
    expect(allText()).toContain('Squat');

    const flattenStyle = (input: unknown): Record<string, unknown> => {
      if (!input) return {};
      if (typeof input === 'function') {
        return flattenStyle(input({ pressed: false }));
      }
      if (Array.isArray(input)) {
        return input.reduce<Record<string, unknown>>(
          (acc, entry) => ({ ...acc, ...flattenStyle(entry) }),
          {},
        );
      }
      return typeof input === 'object'
        ? (input as Record<string, unknown>)
        : {};
    };
    const recentChip = findPressable('Squat');
    expect(recentChip).toBeDefined();
    expect(
      flattenStyle(recentChip!.props.style).minHeight,
    ).toBeGreaterThanOrEqual(44);

    await tap('Clear History');
    expect(onClearHistory).toHaveBeenCalledTimes(1);

    await typeInto('Global search query', 'Bench');
    await act(async () => {
      await Promise.resolve();
    });

    expect(allText()).toContain('Bench Press (Bench)');
    const resultBtn = findPressable('Bench Press (Bench)');
    expect(
      flattenStyle(resultBtn!.props.style).minHeight,
    ).toBeGreaterThanOrEqual(44);
    await tap('Bench Press (Bench)');
    expect(recorded).toEqual(['Bench']);
    expect(selected).toHaveLength(1);
    expect(selected[0]?.route).toBe('train');
  });
});

describe('ShareCardModal UI (§239)', () => {
  it('excludes body weight and calories by default and includes them only after explicit opt-in', async () => {
    const sharedPayloads: ShareCardExportPayload[] = [];

    await mount(
      <ShareCardModal
        locale="en"
        visible
        input={{
          kind: 'WORKOUT',
          title: 'Push Day',
          durationMinutes: 50,
          totalSets: 16,
          bodyWeightKg: 77.2,
          caloriesKcal: 2180,
        }}
        onShare={(payload) => void sharedPayloads.push(payload)}
        onClose={vi.fn()}
      />,
    );

    // Default state: weight and calories strictly excluded from preview & export
    expect(allText()).toContain('Push Day');
    expect(allText()).not.toContain('77.2 kg');
    expect(allText()).not.toContain('2180 kcal');

    await tap('Share Card');
    expect(sharedPayloads).toHaveLength(1);
    expect(sharedPayloads[0]?.card.includedWeightKg).toBeNull();
    expect(sharedPayloads[0]?.card.includedCaloriesKcal).toBeNull();
    expect(sharedPayloads[0]?.svg).not.toContain('77.2');
    expect(sharedPayloads[0]?.svg).not.toContain('2180');

    // Explicitly opt in to both toggles
    await tap('Include body weight: Excluded');
    await tap('Include calories: Excluded');

    expect(allText()).toContain('77.2 kg');
    expect(allText()).toContain('2180 kcal');

    await tap('Share Card');
    expect(sharedPayloads).toHaveLength(2);
    expect(sharedPayloads[1]?.card.includedWeightKg).toBe(77.2);
    expect(sharedPayloads[1]?.card.includedCaloriesKcal).toBe(2180);
    expect(sharedPayloads[1]?.svg).toContain('77.2 kg');
    expect(sharedPayloads[1]?.svg).toContain('2180 kcal');
  });

  it('uses formal FR vouvoiement ("Réessayez.") on share error and proper FR colon spacing', async () => {
    const failingShare = vi.fn().mockRejectedValueOnce(new Error('SHARE_ERR'));
    await mount(
      <ShareCardModal
        locale="fr"
        visible
        input={{
          kind: 'WORKOUT',
          title: 'Séance Haut',
          bodyWeightKg: 75,
          caloriesKcal: 2000,
        }}
        onShare={failingShare}
        onClose={vi.fn()}
      />,
    );

    expect(allText()).toContain('Inclure le poids corporel : Masqué');
    expect(allText()).toContain('Inclure les calories : Masqué');

    await tap('Partager la carte');
    expect(allText()).toContain('Le partage a échoué. Réessayez.');
    expect(allText()).not.toContain('Réessaie.');
  });

  it('renders Orbit dark theme SVG when user preference is dark (P2-15)', async () => {
    const prevTheme = usePreferences.getState().theme;
    const payloads: ShareCardExportPayload[] = [];
    try {
      usePreferences.setState({ theme: 'dark' });
      await mount(
        <ShareCardModal
          locale="fr"
          visible
          input={{
            kind: 'STREAK',
            title: 'Orbit',
            streakDays: 14,
          }}
          onShare={(payload) => void payloads.push(payload)}
          onClose={vi.fn()}
        />,
      );
      await tap('Partager la carte');
      expect(payloads).toHaveLength(1);
      expect(payloads[0]?.svg).toContain(`fill="${palettes.dark.background}"`);
      expect(payloads[0]?.svg).toContain(`fill="${palettes.dark.primary}"`);
    } finally {
      usePreferences.setState({ theme: prevTheme });
    }
  });
});

describe('HomePersonalizationSheet UI (§235)', () => {
  it('reorders cards, hides a card, toggles compact mode, and saves the updated preferences', async () => {
    const onSave = vi.fn();
    const initialPrefs: HomePreferences = {
      id: '33333333-3333-4333-8333-333333333333',
      ownerId: OWNER_ID,
      revision: 1,
      createdAt: '2026-09-05T12:00:00.000Z',
      updatedAt: '2026-09-05T12:00:00.000Z',
      ...createDefaultHomePreferencesValues(),
      cardOrder: ['TRAINING', 'STREAKS', 'NUTRITION'],
      hiddenCards: ['STREAKS'],
      deletedAt: null,
    };

    await mount(
      <HomePersonalizationSheet
        locale="en"
        visible
        preferences={initialPrefs}
        onSave={onSave}
        onClose={vi.fn()}
      />,
    );

    // Clean short visible button labels without concatenated card names
    expect(allText()).not.toContain('Move Nutrition up');
    expect(allText()).not.toContain('Hide Fasting');
    expect(allText()).not.toContain('Streaks');
    expect(findPressable('Show Streaks')).toBeUndefined();

    // Move Nutrition up above Training
    await tap('Move Nutrition up');
    // Hide Fasting card
    await tap('Hide Fasting');
    // Toggle compact mode ON
    await tap('Compact mode: off');
    // Save
    await tap('Save');

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        cardOrder: expect.arrayContaining(['NUTRITION', 'TRAINING']),
        hiddenCards: ['FASTING'],
        compactMode: true,
      }),
    );
    const savedOrder = onSave.mock.calls[0]?.[0]?.cardOrder as string[];
    expect(savedOrder[0]).toBe('NUTRITION');
    expect(savedOrder[1]).toBe('TRAINING');
    expect(savedOrder).not.toContain('STREAKS');

    await tap('Reset Defaults');
    expect(allText()).not.toContain('Streaks');
    expect(findPressable('Hide Streaks')).toBeUndefined();
    expect(findPressable('Hide Progress')).toBeDefined();

    // Async save failure shows visible error alert
    onSave.mockRejectedValueOnce(new Error('SAVE_FAILED'));
    await tap('Save');
    expect(allText()).toContain(platformEn['platform.homePrefs.saveError']);
  });
});

describe('QuickActionSheet Minéral <Sheet> migration', () => {
  it('renders inside shared <Sheet> with bottom SafeAreaView and backdrop close', async () => {
    const onClose = vi.fn();
    const onSelectAction = vi.fn();
    await mount(
      <QuickActionSheet
        visible
        locale="fr"
        actions={[
          {
            id: 'START_WORKOUT',
            labelKey: 'today.quickAction.START_WORKOUT.label',
            subtitleKey: 'today.quickAction.START_WORKOUT.subtitle',
            priority: 1,
            emphasized: true,
          },
        ]}
        onSelectAction={onSelectAction}
        onClose={onClose}
      />,
    );

    expect(nodes('Modal')).toHaveLength(1);
    expect(nodes('SafeAreaView')).toHaveLength(1);
    expect(nodes('SafeAreaView')[0]!.props.edges).toEqual([
      'bottom',
      'left',
      'right',
    ]);

    // Backdrop pressable closes the sheet
    const backdrop = nodes('Pressable').find(
      (n) =>
        n.props.accessible === false && typeof n.props.onPress === 'function',
    );
    expect(backdrop).toBeDefined();
    await act(async () => {
      backdrop!.props.onPress();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('DevCommandPalette UI (§242)', () => {
  it('never renders when isDev is false and runs dev actions when isDev is true', async () => {
    await mount(
      <DevCommandPalette
        locale="en"
        visible
        isDev={false}
        pendingSyncCount={3}
        onClose={vi.fn()}
      />,
    );
    expect(root!.toJSON()).toBeNull();

    const jumped: ParsedDeepLink[] = [];
    const onRunBackgroundJobs = vi.fn(async () => ({
      processed: 2,
      succeeded: 2,
      failed: 0,
      results: [],
    }));

    await mount(
      <DevCommandPalette
        locale="en"
        visible
        isDev
        pendingSyncCount={4}
        featureFlags={[
          { key: 'MEAL_SCAN', enabled: true, source: 'LOCAL_OVERRIDE' },
        ]}
        onRunBackgroundJobs={onRunBackgroundJobs}
        onJumpDeepLink={(parsed) => void jumped.push(parsed)}
        onClose={vi.fn()}
      />,
    );

    expect(allText()).toContain('DEV ONLY');
    expect(allText()).toContain('Pending sync queue ops: 4');
    expect(allText()).toContain('MEAL_SCAN: ON (LOCAL_OVERRIDE)');

    await tap('Run Pending Jobs');
    expect(onRunBackgroundJobs).toHaveBeenCalledTimes(1);
    expect(allText()).toContain('Processed 2 (2 succeeded, 0 failed).');

    // Invalid deep link shows inline error
    await typeInto('Deep link URL', 'https://evil.example.com/today');
    await tap('Jump to Link');
    expect(allText()).toContain('Invalid deep link');
    expect(jumped).toHaveLength(0);

    // Valid deep link parses and navigates
    await typeInto('Deep link URL', 'gymtrack://diary?date=2026-09-05');
    await tap('Jump to Link');
    expect(jumped).toHaveLength(1);
    expect(jumped[0]?.route).toBe('diary');
    expect(jumped[0]?.params).toEqual({ date: '2026-09-05' });
  });
});

describe('Wave 2 Global Search routes/params/FR catalog, modal polish & guest profile route (P1-15, P2-14, P2-22)', () => {
  it('returns French recipe titleFr, off-fr frProducts, exact routes (/meal-plan, /history), and forwards params through GlobalSearchModal', async () => {
    const sys = await setup();
    try {
      const { workout } = await startWithSet(sys);
      await sys.training.editWorkout(workout.id, {
        title: 'Séance Jambes Force',
      });
      await sys.training.finish(workout.id);

      await sys.db.transaction(async (tx) => {
        await sys.repo.save(
          'meal_plans',
          mealPlanInput(sys.repo, { name: 'Plan Sèche Printemps' }),
          tx,
        );
      });

      const provider = new SqliteGlobalSearchProvider(
        sys.db,
        sys.repo,
        sys.ownerId,
      );

      // 1. Curated recipe in FR locale shows titleFr and routes to /meal-plan with params
      const recipeGroups = await provider.search({
        query: 'poulet',
        domains: ['RECIPES'],
        locale: 'fr',
      });
      expect(recipeGroups).toHaveLength(1);
      const firstRecipe = recipeGroups[0]!.items[0]!;
      expect(firstRecipe.route).toBe('/meal-plan');
      expect(firstRecipe.params?.entityId).toBe(firstRecipe.id);
      expect(firstRecipe.params?.section).toBe('recipes');
      // Verify title is French (not raw English titleEn when French differs)
      expect(firstRecipe.title.toLowerCase()).toContain('poulet');

      // 2. WORKOUTS route to /history with params
      const workoutGroups = await provider.search({
        query: 'jambes',
        domains: ['WORKOUTS'],
        locale: 'fr',
      });
      expect(workoutGroups[0]?.items[0]?.route).toBe('/history');
      expect(workoutGroups[0]?.items[0]?.params?.entityId).toBe(workout.id);

      // 3. MEAL_PLANS route to /meal-plan with params
      const planGroups = await provider.search({
        query: 'printemps',
        domains: ['MEAL_PLANS'],
        locale: 'fr',
      });
      expect(planGroups[0]?.items[0]?.route).toBe('/meal-plan');
      expect(planGroups[0]?.items[0]?.params?.section).toBe('planner');

      // 4. FOODS includes French OFF-FR products (frProducts)
      const foodGroups = await provider.search({
        query: 'madrange',
        domains: ['FOODS'],
        locale: 'fr',
      });
      expect(foodGroups).toHaveLength(1);
      expect(foodGroups[0]?.items.some((item) => item.badge === 'OFF_FR')).toBe(
        true,
      );

      // 5. GlobalSearchModal selects a RECIPES result and resolves /meal-plan + params
      const selected: GlobalSearchResultItem[] = [];
      await mount(
        <GlobalSearchModal
          locale="fr"
          visible
          embeddedInSheet
          provider={provider}
          domains={['RECIPES']}
          debounceMs={0}
          onSelectResult={(item) => void selected.push(item)}
          onClose={vi.fn()}
        />,
      );
      // embeddedInSheet omits duplicate inner title and Close button
      expect(
        findPressable(platformFr['platform.search.close']),
      ).toBeUndefined();

      await typeInto(platformFr['platform.search.inputLabel'], 'poulet');
      await act(async () => {
        await Promise.resolve();
      });

      await tap(firstRecipe.title);
      expect(selected).toHaveLength(1);
      const navTarget = resolveGlobalSearchNavigation(selected[0]!, 'poulet');
      expect(navTarget).toEqual({
        pathname: '/meal-plan',
        params: expect.objectContaining({
          entityId: firstRecipe.id,
          section: 'recipes',
          query: 'poulet',
        }),
      });
    } finally {
      sys.close();
    }
  });

  it('omits duplicate headers/close buttons when embeddedInSheet and resets unsaved draft on cancel (P2-14)', async () => {
    const initialPrefs: HomePreferences = {
      id: '33333333-3333-4333-8333-333333333334',
      ownerId: OWNER_ID,
      revision: 1,
      createdAt: '2026-09-05T12:00:00.000Z',
      updatedAt: '2026-09-05T12:00:00.000Z',
      ...createDefaultHomePreferencesValues(),
      compactMode: false,
      deletedAt: null,
    };
    const onSave = vi.fn();
    const onClose = vi.fn();

    await mount(
      <HomePersonalizationSheet
        locale="fr"
        visible
        embeddedInSheet
        preferences={initialPrefs}
        onSave={onSave}
        onClose={onClose}
      />,
    );

    // No duplicate inner Close button or inner title when rendered inside <Sheet>
    expect(
      findPressable(platformFr['platform.homePrefs.close']),
    ).toBeUndefined();
    expect(allText()).not.toContain(platformFr['platform.homePrefs.title']);

    // Mutate compact mode draft, then close without saving
    await tap(platformFr['platform.homePrefs.compactOff']);
    expect(allText()).toContain(platformFr['platform.homePrefs.compactOn']);

    // Close and reopen -> draft must be reset back to saved preferences (compactOff)
    await act(async () => {
      root!.update(
        <HomePersonalizationSheet
          locale="fr"
          visible={false}
          embeddedInSheet
          preferences={initialPrefs}
          onSave={onSave}
          onClose={onClose}
        />,
      );
    });
    await act(async () => {
      root!.update(
        <HomePersonalizationSheet
          locale="fr"
          visible
          embeddedInSheet
          preferences={initialPrefs}
          onSave={onSave}
          onClose={onClose}
        />,
      );
    });
    expect(allText()).toContain(platformFr['platform.homePrefs.compactOff']);
    expect(onSave).not.toHaveBeenCalled();

    // ShareCardModal embeddedInSheet also omits duplicate Close button & title
    await mount(
      <ShareCardModal
        locale="fr"
        visible
        embeddedInSheet
        input={{ kind: 'STREAK', title: 'Orbit', streakDays: 13 }}
        onClose={vi.fn()}
      />,
    );
    expect(
      findPressable(platformFr['platform.shareCard.close']),
    ).toBeUndefined();
    expect(allText()).not.toContain(platformFr['platform.shareCard.title']);
  });

  it('authorizes guest profile navigation to /account/login in ready stage and blocks it once authenticated (P2-22)', async () => {
    expect(canAccessAccountRoutes('welcome', false)).toBe(true);
    expect(canAccessAccountRoutes('ready', false)).toBe(true);
    expect(canAccessAccountRoutes('ready', true)).toBe(false);
    expect(canAccessAccountRoutes('onboarding', true)).toBe(false);

    // Mount Profile in guest mode (session === null) and tap Sign In -> navigates to /account/login
    const sys = await setup();
    const client = createLocalQueryClient();
    routerPushMock.mockClear();
    mockProfileServices = {
      authSync: sys.authSync,
      ecosystemPlatform: sys.ecosystemPlatform,
      garmin: undefined,
      phoneSteps: undefined,
    };
    try {
      await mount(
        <QueryClientProvider client={client}>
          <Profile />
        </QueryClientProvider>,
      );
      const loginBtn = nodes('Pressable').find(
        (n) => n.props.testID === 'profile-login',
      );
      expect(loginBtn).toBeDefined();
      await act(async () => {
        await loginBtn!.props.onPress();
      });
      expect(routerPushMock).toHaveBeenCalledWith('/account/login');
    } finally {
      mockProfileServices = null;
      client.clear();
      sys.close();
    }
  });
});
