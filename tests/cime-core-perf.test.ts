import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import {
  getSystemColorScheme,
  setSystemColorSchemeResolver,
} from '../src/theme/systemScheme';
import {
  buildShareCard,
  renderShareCardSvg,
  renderShareCardSvgAsync,
  setSystemColorSchemeResolver as reexportedSetSystemColorSchemeResolver,
} from '../src/services/personalization';
import { exerciseCatalog } from '../src/features/training/catalog';
import {
  EXERCISE_CATALOG_COUNT,
  EXERCISE_CATALOG_VERSION,
  exerciseCatalogVersionKey,
  installExerciseCatalog,
} from '../src/services/exerciseCatalog';
import { Icon, getIconSvgXml } from '../src/components/Icon';
import { MetricRing } from '../src/components/MetricRing';
import { expoDatabase, type ExpoConnection } from '../src/database/expo';
import { migrate } from '../src/database/migrations';
import { EntityRepository } from '../src/repositories/entities';
import { createHealthProgressServices } from '../src/services/healthProgress';
import { pullRemoteChanges } from '../src/sync/pull';
import { resolveSyncConflict, upsertSyncConflict } from '../src/sync/conflicts';
import { usePreferences } from '../src/store/preferences';
import { loggingReminderPrefix } from '../src/services/loggingReminders';
import { medicationReminderPrefix } from '../src/services/medicationTracking';
import { FEATURE_FLAG_KEYS } from '../src/types/ecosystemPlatform';
import {
  expoReminderNotifications,
  resetRestNotificationsModuleCache,
} from '../src/features/training/restNotificationsNative';
import { bootstrap } from '../src/services/bootstrap';
import { useActiveWorkout } from '../src/hooks/useActiveWorkout';
import TabNavigation from '../app/(tabs)/_layout';
import DiaryRoute from '../app/(tabs)/diary';
import ProgressRoute from '../app/(tabs)/progress';
import MealPlanRoute from '../app/meal-plan';
import OnboardingRoute from '../app/onboarding';
import PreferencesRoute from '../app/preferences';
import TodayRoute from '../app/(tabs)/index';
import {
  BoundEcosystemView,
  ConnectedEcosystemView,
} from '../src/features/platform/ConnectedEcosystemView';
import {
  BoundAccountView,
  ConnectedAccountView,
} from '../src/features/auth/ConnectedAccountView';

(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const hoisted = vi.hoisted(() => ({
  platform: { OS: 'ios' as 'ios' | 'android' },
  constants: {
    executionEnvironment: 'standalone' as string | undefined,
    appOwnership: null as string | null,
  },
  notifications: {
    permission: {
      granted: true,
      canAskAgain: true,
      status: 'granted',
      ios: undefined as undefined | { status: number },
    },
    setChannel: vi.fn(async () => {}),
    getPermissions: vi.fn(),
    requestPermissions: vi.fn(async () => ({
      granted: true,
      canAskAgain: true,
      status: 'granted',
    })),
    schedule: vi.fn(async () => 'notif-id'),
    cancel: vi.fn(async () => {}),
    list: vi.fn(async () => [] as { identifier: string }[]),
    setHandler: vi.fn(),
  },
  router: {
    navigate: vi.fn(),
    push: vi.fn(),
    replace: vi.fn(),
    back: vi.fn(),
    canGoBack: vi.fn(() => false),
  },
  pathname: '/',
  searchParams: {} as Record<string, string | undefined>,
  keystore: new Map<string, string>(),
  openDatabaseAsync: vi.fn(),
  deleteDatabaseAsync: vi.fn(),
  servicesOverride: null as Record<string, unknown> | null,
  sessionOverride: {
    reloadAccount: vi.fn(async () => {}),
    finishSetup: vi.fn(async () => {}),
  },
  capturedDiaryProps: null as Record<string, unknown> | null,
  diaryMountCount: 0,
  capturedHistoryProps: null as Record<string, unknown> | null,
  historyMountCount: 0,
  capturedPlanningProps: null as Record<string, unknown> | null,
  planningMountCount: 0,
  capturedBoundAccountProps: null as Record<string, unknown> | null,
  capturedOnboardingProps: null as Record<string, unknown> | null,
  statusBarRenders: 0,
}));

vi.mock('react-native', () => ({
  Platform: hoisted.platform,
  Appearance: {
    getColorScheme: () => 'light',
    setColorScheme: vi.fn(),
  },
  Alert: { alert: vi.fn() },
  AppState: {
    addEventListener: () => ({ remove: vi.fn() }),
  },
  Keyboard: { dismiss: vi.fn() },
  Modal: 'Modal',
  Image: 'Image',
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: {
    create: <T extends Record<string, unknown>>(s: T) => s,
    flatten: (s: unknown) => s,
    hairlineWidth: 1,
    absoluteFill: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
  },
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
  useColorScheme: () => 'light',
  useWindowDimensions: () => ({
    width: 412,
    height: 892,
    fontScale: 1,
    scale: 2,
  }),
  Easing: { out: (fn: unknown) => fn, cubic: (t: number) => t },
}));

vi.mock('react-native-reanimated', () => ({
  default: { View: 'AnimatedView' },
  Easing: { out: vi.fn(), cubic: vi.fn() },
  useDerivedValue: (get: () => number) => ({ get }),
  useAnimatedStyle: (compute: () => unknown) => compute(),
  withTiming: (value: number) => value,
  useReducedMotion: () => true,
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  SafeAreaProvider: ({ children }: { children?: React.ReactNode }) => children,
}));

vi.mock('expo', () => ({
  requireOptionalNativeModule: () => null,
}));

vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn(async () => {}),
  notificationAsync: vi.fn(async () => {}),
  selectionAsync: vi.fn(async () => {}),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
}));

vi.mock('expo-file-system', () => ({
  File: class {},
  Paths: { cache: '/tmp' },
}));

vi.mock('expo-sharing', () => ({
  isAvailableAsync: vi.fn(async () => false),
  shareAsync: vi.fn(async () => {}),
}));

vi.mock('expo-router/react-navigation', () => ({
  PlatformPressable: 'PlatformPressable',
}));

vi.mock('react-native-svg', () => ({
  default: 'Svg',
  Svg: 'Svg',
  Circle: 'Circle',
  SvgXml: 'SvgXml',
}));

vi.mock('expo-status-bar', () => ({
  StatusBar: (props: Record<string, unknown>) => {
    hoisted.statusBarRenders += 1;
    return React.createElement('StatusBar', props);
  },
}));

vi.mock('expo-router', () => ({
  router: hoisted.router,
  usePathname: () => hoisted.pathname,
  useIsFocused: () => true,
  useLocalSearchParams: () => hoisted.searchParams,
  Tabs: Object.assign(
    ({ children }: { children?: React.ReactNode }) =>
      React.createElement('Tabs', null, children),
    {
      Screen: (props: Record<string, unknown>) =>
        React.createElement('TabsScreen', props),
    },
  ),
}));

vi.mock('expo-constants', () => ({
  default: hoisted.constants,
}));

vi.mock('expo-notifications', () => ({
  setNotificationChannelAsync: hoisted.notifications.setChannel,
  getPermissionsAsync: hoisted.notifications.getPermissions,
  requestPermissionsAsync: hoisted.notifications.requestPermissions,
  scheduleNotificationAsync: hoisted.notifications.schedule,
  cancelScheduledNotificationAsync: hoisted.notifications.cancel,
  getAllScheduledNotificationsAsync: hoisted.notifications.list,
  setNotificationHandler: hoisted.notifications.setHandler,
  AndroidImportance: { DEFAULT: 3, HIGH: 4 },
  AndroidNotificationVisibility: { PRIVATE: 0 },
  IosAuthorizationStatus: {
    NOT_DETERMINED: 0,
    DENIED: 1,
    AUTHORIZED: 2,
    PROVISIONAL: 3,
    EPHEMERAL: 4,
  },
  SchedulableTriggerInputTypes: {
    DATE: 'date',
    DAILY: 'daily',
    WEEKLY: 'weekly',
  },
}));

vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  isAvailableAsync: vi.fn(async () => true),
  getItemAsync: async (key: string) => hoisted.keystore.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    hoisted.keystore.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    hoisted.keystore.delete(key);
  },
}));

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, value: string) =>
    createHash(algorithm).update(value).digest('hex'),
  randomUUID,
  getRandomBytesAsync: async (size: number) => randomBytes(size),
}));

vi.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'fr' }],
}));

vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: hoisted.openDatabaseAsync,
  deleteDatabaseAsync: hoisted.deleteDatabaseAsync,
}));

vi.mock('../src/features/media/native', () => ({
  expoMediaFiles: {},
  expoExerciseMediaFiles: {},
  expoMediaPicker: {},
  eraseOwnerMedia: vi.fn(),
}));

vi.mock('../src/features/progress/photoNative', () => ({
  expoProgressPhotoFileStore: {},
  expoProgressPhotoPicker: {},
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => hoisted.servicesOverride,
  useAppSession: () => hoisted.sessionOverride,
}));

vi.mock('../src/features/nutrition/ConnectedDiaryView', () => ({
  ConnectedDiaryView: (props: Record<string, unknown>) => {
    hoisted.capturedDiaryProps = props;
    React.useEffect(() => {
      hoisted.diaryMountCount += 1;
    }, []);
    return React.createElement('ConnectedDiaryView', props);
  },
}));

vi.mock('../src/features/history/HistoryScreen', () => ({
  HistoryScreen: (props: Record<string, unknown>) => {
    hoisted.capturedHistoryProps = props;
    React.useEffect(() => {
      hoisted.historyMountCount += 1;
    }, []);
    return React.createElement('HistoryScreen', props);
  },
}));

vi.mock('../src/features/planning/ConnectedPlanningView', () => ({
  ConnectedPlanningView: (props: Record<string, unknown>) => {
    hoisted.capturedPlanningProps = props;
    React.useEffect(() => {
      hoisted.planningMountCount += 1;
    }, []);
    return React.createElement('ConnectedPlanningView', props);
  },
}));

vi.mock('../src/features/onboarding/OnboardingFlow', () => ({
  OnboardingFlow: (props: Record<string, unknown>) => {
    hoisted.capturedOnboardingProps = props;
    return React.createElement('OnboardingFlow', props);
  },
}));

vi.mock('../src/features/training/RestNotificationPreference', () => ({
  RestNotificationPreference: () => null,
}));

vi.mock('../src/features/social/ConnectedSocialView', () => ({
  ConnectedSocialView: 'ConnectedSocialView',
}));

vi.mock('../src/features/platform/GlobalSearchModal', () => ({
  GlobalSearchModal: () => null,
}));

vi.mock('../src/features/platform/HomePersonalizationSheet', () => ({
  HomePersonalizationSheet: () => null,
}));

vi.mock('../src/features/platform/ShareCardModal', () => ({
  ShareCardModal: () => null,
}));

vi.mock('../src/features/platform/shareCardFile', () => ({
  shareCardFile: vi.fn(),
}));

vi.mock('../src/components/WorkoutHero', () => ({
  BrandWordmark: 'BrandWordmark',
  TrainingPhoto: 'TrainingPhoto',
  WorkoutHero: 'WorkoutHero',
}));

vi.mock('../src/components/BrandArt', () => ({
  StudioLight: 'StudioLight',
  BrandPhoto: 'BrandPhoto',
  RidgeBackdrop: 'RidgeBackdrop',
}));

vi.mock('../src/features/auth/guestDatabase', () => ({
  withNativeLocalGuestDb: vi.fn(async () => null),
  visitNativeLocalMigrationSources: vi.fn(async () => []),
}));

vi.mock('../src/services/applyOnboarding', () => ({
  applyOnboarding: vi.fn(async () => {}),
}));

function sqliteExpoHandle(raw: DatabaseSync): ExpoConnection {
  return {
    execAsync: async (sql: string) => {
      raw.exec(sql);
    },
    runAsync: async (sql: string, ...args: unknown[]) => {
      const params = (args[0] ?? []) as SQLInputValue[];
      const result = raw.prepare(sql).run(...params);
      return {
        lastInsertRowId: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      };
    },
    getAllAsync: async <T>(sql: string, ...args: unknown[]) => {
      const params = (args[0] ?? []) as SQLInputValue[];
      return raw.prepare(sql).all(...params) as T[];
    },
    getFirstAsync: async <T>(sql: string, ...args: unknown[]) => {
      const params = (args[0] ?? []) as SQLInputValue[];
      return (raw.prepare(sql).get(...params) as T | undefined) ?? null;
    },
  };
}

function createMemoryDb() {
  const raw = new DatabaseSync(':memory:');
  const handle = sqliteExpoHandle(raw);
  const db = expoDatabase(handle, handle);
  return { raw, db };
}

async function settle(ticks = 6) {
  for (let i = 0; i < ticks; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

let mounted: ReactTestRenderer | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  resetRestNotificationsModuleCache();
  hoisted.platform.OS = 'ios';
  hoisted.constants.executionEnvironment = 'standalone';
  hoisted.constants.appOwnership = null;
  hoisted.notifications.permission = {
    granted: true,
    canAskAgain: true,
    status: 'granted',
    ios: undefined,
  };
  hoisted.notifications.getPermissions.mockImplementation(
    async () => hoisted.notifications.permission,
  );
  hoisted.notifications.list.mockResolvedValue([]);
  hoisted.pathname = '/';
  hoisted.searchParams = {};
  hoisted.keystore.clear();
  hoisted.servicesOverride = null;
  hoisted.capturedDiaryProps = null;
  hoisted.diaryMountCount = 0;
  hoisted.capturedHistoryProps = null;
  hoisted.historyMountCount = 0;
  hoisted.capturedPlanningProps = null;
  hoisted.planningMountCount = 0;
  hoisted.capturedBoundAccountProps = null;
  hoisted.capturedOnboardingProps = null;
  hoisted.statusBarRenders = 0;
  usePreferences.setState({
    locale: 'fr',
    theme: 'light',
    weightUnit: 'kg',
    effort: 'RPE',
    hapticsEnabled: true,
    trainingInterest: 'both',
  });
  setSystemColorSchemeResolver(null);
});

afterEach(async () => {
  if (mounted) {
    await act(async () => {
      mounted!.unmount();
    });
    mounted = null;
  }
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('OPT-4b: split systemScheme & lazy webTypography out of startup path', () => {
  it('app/_layout.tsx imports setSystemColorSchemeResolver from systemScheme (not personalization) and personalization has no static webTypography import', () => {
    const rootLayoutSrc = readFileSync(
      join(process.cwd(), 'app/_layout.tsx'),
      'utf8',
    );
    expect(rootLayoutSrc).toContain('../src/theme/systemScheme');
    expect(rootLayoutSrc).not.toContain('../src/services/personalization');

    const personalizationSrc = readFileSync(
      join(process.cwd(), 'src/services/personalization.ts'),
      'utf8',
    );
    expect(personalizationSrc).not.toMatch(
      /^import\s+.*from\s+['"]\.\.\/theme\/webTypography['"]/m,
    );
    expect(personalizationSrc).toContain("import('../theme/webTypography')");
    expect(reexportedSetSystemColorSchemeResolver).toBe(
      setSystemColorSchemeResolver,
    );
  });

  it('resolves system color scheme via systemScheme and lazily loads webFontFaces in renderShareCardSvgAsync', async () => {
    setSystemColorSchemeResolver(() => 'dark');
    expect(getSystemColorScheme()).toBe('dark');
    setSystemColorSchemeResolver(() => 'light');
    expect(getSystemColorScheme()).toBe('light');
    setSystemColorSchemeResolver(null);

    const card = buildShareCard({
      kind: 'WORKOUT',
      title: 'Push Day',
      durationMinutes: 45,
      locale: 'en',
    });
    const syncSvg = renderShareCardSvg(card, 'dark');
    expect(syncSvg).toContain('Push Day');
    expect(syncSvg).toContain('data-theme="dark"');

    const asyncSvg = await renderShareCardSvgAsync(card, 'light');
    expect(asyncSvg).toContain('@font-face');
    expect(asyncSvg).toContain('data:font/woff2;base64,');
  });
});

describe('OPT-10: localQueryClient staleTime/gcTime & Today home-preferences dedup', () => {
  it('configures staleTime=30s, gcTime=10m, refetchOnWindowFocus=false', () => {
    const qc = createLocalQueryClient();
    const defaults = qc.getDefaultOptions();
    expect(defaults.queries?.staleTime).toBe(30_000);
    expect(defaults.queries?.gcTime).toBe(10 * 60_000);
    expect(defaults.queries?.refetchOnWindowFocus).toBe(false);
    expect(defaults.queries?.networkMode).toBe('always');
  });

  it('deduplicates getHomePreferences between app/(tabs)/index.tsx and BoundTodayView', async () => {
    const ownerId = randomUUID();
    const getHomePreferences = vi.fn(async () => ({
      id: randomUUID(),
      ownerId,
      revision: 1,
      createdAt: '2026-05-01T10:00:00.000Z',
      updatedAt: '2026-05-01T10:00:00.000Z',
      cardOrder: ['TRAINING', 'NUTRITION', 'HYDRATION'],
      hiddenCards: [],
      compactMode: false,
      dismissedDiscoveryTips: [],
      deletedAt: null,
    }));
    const { raw, db } = createMemoryDb();
    await migrate(db);
    const repo = new EntityRepository(db, ownerId, {
      id: randomUUID,
      now: () => '2026-05-01T10:00:00.000Z',
    });
    const healthProgress = createHealthProgressServices(repo);

    hoisted.servicesOverride = {
      social: {
        ownerId,
        graph: { listAllBlockedRelations: vi.fn(async () => []) },
        notifications: { getUnreadCount: vi.fn(async () => 0) },
      },
      ecosystemPlatform: {
        ownerId,
        personalization: {
          getHomePreferences,
          saveHomePreferences: vi.fn(),
        },
        globalSearch: {
          provider: { search: vi.fn(async () => []) },
          listHistory: vi.fn(async () => []),
          recordHistory: vi.fn(async () => {}),
          clearHistory: vi.fn(async () => {}),
        },
      },
      healthProgress,
      nutritionCore: {},
      nutritionAdvanced: {
        resolveDailyNutritionGoal: vi.fn(async () => ({
          baseCalories: 2200,
          effectiveCalories: 2200,
          proteinG: 160,
          carbsG: 220,
          fatG: 70,
          source: 'DEFAULT',
          exerciseBonusKcal: 0,
        })),
      },
      training: {
        state: vi.fn(async () => ({
          active: null,
          history: [],
          exercises: [],
          workoutExercises: [],
          sets: [],
        })),
        start: vi.fn(),
      },
      programs: {
        week: vi.fn(async () => []),
      },
    };

    const qc = createLocalQueryClient();
    await act(async () => {
      mounted = create(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(TodayRoute),
        ),
      );
    });
    await settle(10);

    // Shared ['home-preferences', ownerId] query must execute only once!
    expect(getHomePreferences).toHaveBeenCalledTimes(1);
    raw.close();
  });
});

describe('OPT-11: Icon XML cache & MetricRing memo', () => {
  it('keeps Icon as a plain function component for React 19 findByType(Icon) and caches SVG XML', async () => {
    expect(typeof Icon).toBe('function');
    const xml1 = getIconSvgXml('dumbbell', '#123456', false);
    const xml2 = getIconSvgXml('dumbbell', '#123456', false);
    expect(xml1).toBe(xml2);
    expect(xml1).toContain('#123456');

    await act(async () => {
      mounted = create(
        React.createElement(Icon, { name: 'dumbbell', color: '#123456' }),
      );
    });
    expect(mounted!.root.findByType(Icon)).toBeDefined();
    const svg = mounted!.root.find((n) => String(n.type) === 'SvgXml');
    expect(svg.props.xml).toBe(xml1);
  });

  it('wraps MetricRing in React.memo', () => {
    expect((MetricRing as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo'),
    );
  });
});

describe('OPT-6 & US-6: lightweight useActiveWorkout and no forced light StatusBar', () => {
  it('queries only 1 active workout row and refreshes on ["training"] prefix invalidation', async () => {
    const ownerId = randomUUID();
    const { raw, db } = createMemoryDb();
    await migrate(db);
    const repo = new EntityRepository(db, ownerId, {
      id: randomUUID,
      now: () => '2026-05-01T10:00:00.000Z',
    });
    const firstSpy = vi.spyOn(db, 'first');
    const allSpy = vi.spyOn(db, 'all');

    hoisted.servicesOverride = {
      authSync: { ownerId, db },
    };

    let latest: ReturnType<typeof useActiveWorkout> | null = null;
    function Probe() {
      latest = useActiveWorkout();
      return null;
    }

    const qc = createLocalQueryClient();
    await act(async () => {
      mounted = create(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(Probe),
        ),
      );
    });
    await settle();

    expect(latest!.data).toBeNull();
    expect(allSpy).not.toHaveBeenCalled();
    expect(firstSpy).toHaveBeenCalledWith(
      expect.stringContaining("status = 'ACTIVE' LIMIT 1"),
      [ownerId],
    );

    const activeWorkout = {
      ...repo.base(),
      title: 'Upper A',
      startedAt: '2026-05-01T10:00:00.000Z',
      finishedAt: null,
      status: 'ACTIVE' as const,
      privacy: 'PRIVATE' as const,
      notes: '',
      routineId: null,
      restEndsAt: null,
    };
    await db.transaction((tx) => repo.save('workouts', activeWorkout, tx));

    await act(async () => {
      await qc.invalidateQueries({ queryKey: ['training'] });
    });
    await settle();

    expect(latest!.data?.id).toBe(activeWorkout.id);
    expect(latest!.data?.title).toBe('Upper A');
    raw.close();
  });

  it('does not render a hardcoded <StatusBar style="light" /> when active workout is open on /train in light mode (US-6)', async () => {
    const ownerId = randomUUID();
    const { raw, db } = createMemoryDb();
    await migrate(db);
    const repo = new EntityRepository(db, ownerId, {
      id: randomUUID,
      now: () => '2026-05-01T10:00:00.000Z',
    });
    await db.transaction((tx) =>
      repo.save(
        'workouts',
        {
          ...repo.base(),
          title: 'Active Push',
          startedAt: '2026-05-01T10:00:00.000Z',
          finishedAt: null,
          status: 'ACTIVE',
          privacy: 'PRIVATE',
          notes: '',
          routineId: null,
          restEndsAt: null,
        },
        tx,
      ),
    );
    hoisted.pathname = '/train';
    hoisted.servicesOverride = {
      authSync: { ownerId, db },
    };

    const qc = createLocalQueryClient();
    await act(async () => {
      mounted = create(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(TabNavigation),
        ),
      );
    });
    await settle();

    expect(hoisted.statusBarRenders).toBe(0);
    raw.close();
  });
});

describe('UN-5 & UR-6: Today repeat-tap actionRequest / Progress request & route keys', () => {
  it('remounts DiaryRoute on new actionRequest/query, ProgressRoute on new request, and MealPlanRoute on new mealPlanId/query', async () => {
    hoisted.servicesOverride = { aiSmartHealth: {} };

    hoisted.searchParams = {
      action: 'search',
      actionRequest: 'req-1',
      query: 'oats',
    };
    await act(async () => {
      mounted = create(React.createElement(DiaryRoute));
    });
    expect(hoisted.diaryMountCount).toBe(1);

    hoisted.searchParams = {
      action: 'search',
      actionRequest: 'req-2',
      query: 'oats',
    };
    await act(async () => {
      mounted!.update(React.createElement(DiaryRoute));
    });
    expect(hoisted.diaryMountCount).toBe(2);

    hoisted.searchParams = { section: 'water', request: 'p-1' };
    await act(async () => {
      mounted!.update(React.createElement(ProgressRoute));
    });
    expect(hoisted.historyMountCount).toBe(1);

    hoisted.searchParams = { section: 'water', request: 'p-2' };
    await act(async () => {
      mounted!.update(React.createElement(ProgressRoute));
    });
    expect(hoisted.historyMountCount).toBe(2);

    hoisted.searchParams = {
      section: 'planner',
      mealPlanId: 'plan-1',
      query: 'pasta',
    };
    await act(async () => {
      mounted!.update(React.createElement(MealPlanRoute));
    });
    expect(hoisted.planningMountCount).toBe(1);

    hoisted.searchParams = {
      section: 'planner',
      mealPlanId: 'plan-2',
      query: 'salad',
    };
    await act(async () => {
      mounted!.update(React.createElement(MealPlanRoute));
    });
    expect(hoisted.planningMountCount).toBe(2);
  });
});

describe('UN-1: ConnectedEcosystemView & BoundEcosystemView account deletion cleanup', () => {
  it('calls onAfterDeletion (reloadAccount) when connected and invalidates all queries when standalone', async () => {
    const ownerId = randomUUID();
    const requestAccountDeletion = vi.fn(async () => ({
      deletedTables: 64,
      deletedRows: 10,
      completedAt: '2026-05-01T10:00:00.000Z',
    }));
    const mockEcosystem = {
      ownerId,
      db: { first: vi.fn(async () => ({ count: 0 })) },
      repo: { list: vi.fn(async () => []) },
      integrations: {
        listConnections: vi.fn(async () => []),
        appleHealthAdapter: {
          isAvailable: vi.fn(async () => ({
            available: false,
            status: 'UNAVAILABLE',
          })),
        },
        healthConnectAdapter: {
          isAvailable: vi.fn(async () => ({
            available: false,
            status: 'UNAVAILABLE',
          })),
        },
        partnerAdapters: {
          STRAVA: { isConfigured: () => false },
          GARMIN: { isConfigured: () => false },
          FITBIT: { isConfigured: () => false },
          SAMSUNG_HEALTH: { isConfigured: () => false },
        },
      },
      wearablesWidgets: {
        buildWatchSyncSnapshot: vi.fn(async () => ({})),
        buildWidgetSnapshots: vi.fn(async () => ({ widgets: [] })),
      },
      subscriptions: {
        getActive: vi.fn(async () => ({ tier: 'FREE', status: 'ACTIVE' })),
        evaluateAllFlags: vi.fn(async () =>
          Object.fromEntries(
            FEATURE_FLAG_KEYS.map((key) => [
              key,
              { enabled: false, reason: 'DEFAULT' },
            ]),
          ),
        ),
      },
      gdpr: {
        listActiveConsents: vi.fn(async () => []),
        recordConsent: vi.fn(),
        revokeConsent: vi.fn(),
        requestAccountDeletion,
      },
      backgroundJobs: {
        list: vi.fn(async () => []),
        runPending: vi.fn(),
      },
      billing: { provider: {} },
      dataExport: {},
      dataImport: {},
    };

    hoisted.servicesOverride = {
      ecosystemPlatform: mockEcosystem,
      authSync: { auth: { getState: () => ({ session: null }) } },
    };

    const qc = createLocalQueryClient();
    await act(async () => {
      mounted = create(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(ConnectedEcosystemView, {
            initialTab: 'PRIVACY',
            sectionOnly: true,
          }),
        ),
      );
    });
    await settle();

    const bound = mounted!.root.findByType(BoundEcosystemView);
    expect(bound.props.onAfterDeletion).toBe(
      hoisted.sessionOverride.reloadAccount,
    );

    // Invoke deletion via PrivacyCenterView's onRequestDeletion prop
    const privacyView = mounted!.root.find(
      (n) => typeof n.props.onRequestDeletion === 'function',
    );
    await act(async () => {
      await privacyView.props.onRequestDeletion({
        confirmationText: 'DELETE',
        acknowledged: true,
      });
    });
    expect(requestAccountDeletion).toHaveBeenCalledTimes(1);
    expect(hoisted.sessionOverride.reloadAccount).toHaveBeenCalledTimes(1);

    // Standalone BoundEcosystemView falls back to queryClient.invalidateQueries()
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    await act(async () => {
      mounted!.update(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(BoundEcosystemView, {
            ecosystemPlatform: mockEcosystem as never,
            initialTab: 'PRIVACY',
            sectionOnly: true,
          }),
        ),
      );
    });
    await settle();
    const standalonePrivacy = mounted!.root.find(
      (n) => typeof n.props.onRequestDeletion === 'function',
    );
    await act(async () => {
      await standalonePrivacy.props.onRequestDeletion({
        confirmationText: 'DELETE',
        acknowledged: true,
      });
    });
    expect(invalidateSpy).toHaveBeenCalledWith();
  });
});

describe('UN-3, UN-7, UR-3: ConnectedAccountView forwarding & cache invalidations', () => {
  it('forwards deviceAuthTransport and invalidates planning allergens + body metrics on measurementUnit', async () => {
    const ownerId = randomUUID();
    const deviceAuthTransport = {
      createRecoveryCode: vi.fn(),
      issueResetChallenge: vi.fn(),
      completePasswordReset: vi.fn(),
    };
    const updateUserProfile = vi.fn(async (patch: Record<string, unknown>) => ({
      id: randomUUID(),
      ownerId,
      revision: 2,
      createdAt: '2026-05-01T10:00:00.000Z',
      updatedAt: '2026-05-01T10:00:00.000Z',
      onboardingStep: 6,
      onboardingCompleted: true,
      ...patch,
    }));
    const mockAuthSync = {
      ownerId,
      db: {},
      repo: { runtime: { now: () => '2026-05-01T10:00:00.000Z' } },
      auth: {
        getState: () => ({
          status: 'AUTHENTICATED',
          session: { accountId: ownerId, email: 'u@example.com' },
          hasUnmigratedLocalData: false,
        }),
        initialize: vi.fn(),
      },
      isCloudConfigured: () => false,
      getUserProfile: vi.fn(async () => ({
        id: randomUUID(),
        ownerId,
        revision: 1,
        createdAt: '2026-05-01T10:00:00.000Z',
        updatedAt: '2026-05-01T10:00:00.000Z',
        onboardingStep: 6,
        onboardingCompleted: true,
        allergens: [],
        measurementUnit: 'cm',
      })),
      updateUserProfile,
      saveOnboardingStep: vi.fn(
        async ({ patch }: { patch: Record<string, unknown> }) =>
          updateUserProfile(patch),
      ),
      getSyncStatusSummary: vi.fn(async () => ({
        pendingCount: 0,
        errorCount: 0,
        openConflictCount: 0,
        lastSyncedAt: null,
      })),
      listOpenSyncConflicts: vi.fn(async () => []),
      inspectLocalMigrationCandidates: vi.fn(async () => ({
        sourceOwnerId: ownerId,
        totalEntities: 0,
        tables: {},
        domains: { training: 0, nutrition: 0, health: 0, profile: 0 },
      })),
    };

    hoisted.servicesOverride = {
      authSync: mockAuthSync,
      settings: { save: vi.fn(async () => {}) },
      deviceAuthTransport,
    };

    const qc = createLocalQueryClient();
    const invalidateSpy = vi.spyOn(qc, 'invalidateQueries');
    await act(async () => {
      mounted = create(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(ConnectedAccountView, {
            initialSection: 'onboarding',
            sectionOnly: true,
          }),
        ),
      );
    });
    await settle();

    const bound = mounted!.root.findByType(BoundAccountView);
    expect(bound.props.deviceAuthTransport).toBe(deviceAuthTransport);
    expect(hoisted.capturedOnboardingProps).not.toBeNull();

    const onSaveStep = hoisted.capturedOnboardingProps!.onSaveStep as (
      step: number,
      patch: Record<string, unknown>,
    ) => Promise<void>;
    await act(async () => {
      await onSaveStep(0, {
        allergens: ['peanuts'],
        measurementUnit: 'in',
      });
    });

    const invalidatedKeys = invalidateSpy.mock.calls.map(
      (call) => (call[0] as { queryKey?: unknown[] } | undefined)?.queryKey,
    );
    expect(invalidatedKeys).toContainEqual([
      'nutrition',
      'userAllergens',
      ownerId,
    ]);
    expect(invalidatedKeys).toContainEqual([
      'planning',
      'userAllergens',
      ownerId,
    ]);
    expect(invalidatedKeys).toContainEqual(['progress', ownerId, 'body']);
  });
});

describe('UR-9 & UR-10: Preferences mirroring and Onboarding resume preferences', () => {
  it('mirrors weightUnit and locale updates from PreferencesScreen to authSync.updateUserProfile (UR-9)', async () => {
    const ownerId = randomUUID();
    const settingsSave = vi.fn(async () => {});
    const updateUserProfile = vi.fn(async () => ({}));
    hoisted.searchParams = { section: 'settings' };
    hoisted.servicesOverride = {
      settings: { save: settingsSave },
      restTimer: { settings: vi.fn(async () => ({ seconds: 90 })) },
      training: { saveDefaultRestSeconds: vi.fn(async () => {}) },
      authSync: { ownerId, updateUserProfile },
    };

    const qc = createLocalQueryClient();
    await act(async () => {
      mounted = create(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(PreferencesRoute),
        ),
      );
    });
    await settle();

    const unitRow = mounted!.root.findByProps({
      testID: 'preference-weightUnit',
    });
    await act(async () => {
      unitRow.props.onPress();
    });
    await settle();

    const lbOption = mounted!.root.find(
      (n) =>
        String(n.type) === 'Pressable' && n.props.accessibilityLabel === 'lb',
    );
    await act(async () => {
      lbOption.props.onPress();
    });
    await settle();

    expect(settingsSave).toHaveBeenCalledWith(
      expect.objectContaining({ weightUnit: 'lb' }),
    );
    expect(updateUserProfile).toHaveBeenCalledWith({ weightUnit: 'lb' });
  });

  it('syncs Step 0 locale/weightUnit when resuming incomplete onboarding and saves preferences on completion (UR-10)', async () => {
    const ownerId = randomUUID();
    const settingsSave = vi.fn(async () => {});
    const incompleteProfile = {
      id: randomUUID(),
      ownerId,
      revision: 1,
      createdAt: '2026-05-01T10:00:00.000Z',
      updatedAt: '2026-05-01T10:00:00.000Z',
      onboardingStep: 2,
      onboardingCompleted: false,
      locale: 'en' as const,
      weightUnit: 'lb' as const,
    };
    hoisted.servicesOverride = {
      settings: { save: settingsSave },
      authSync: {
        ownerId,
        db: {},
        repo: { runtime: { now: () => '2026-05-01T10:00:00.000Z' } },
        auth: {
          getState: () => ({ session: { accountId: ownerId } }),
          signOut: vi.fn(),
        },
        isCloudConfigured: () => false,
        restoreProfile: vi.fn(async () => incompleteProfile),
        saveOnboardingStep: vi.fn(),
      },
    };

    const qc = createLocalQueryClient();
    await act(async () => {
      mounted = create(
        React.createElement(
          QueryClientProvider,
          { client: qc },
          React.createElement(OnboardingRoute),
        ),
      );
    });
    await settle();

    expect(usePreferences.getState().locale).toBe('en');
    expect(usePreferences.getState().weightUnit).toBe('lb');
    expect(hoisted.capturedOnboardingProps).not.toBeNull();

    const onComplete = hoisted.capturedOnboardingProps!.onComplete as (
      draft: Record<string, unknown>,
      applyNutritionGoal: boolean,
    ) => Promise<void>;
    await act(async () => {
      await onComplete({ locale: 'en', weightUnit: 'lb' }, false);
    });

    expect(settingsSave).toHaveBeenCalledWith(
      expect.objectContaining({ locale: 'en', weightUnit: 'lb' }),
    );
    expect(hoisted.sessionOverride.finishSetup).toHaveBeenCalledTimes(1);
  });
});

describe('UR-2: expoReminderNotifications adapter & bootstrap wiring', () => {
  it('schedules DAILY and WEEKLY triggers, cancels by prefix, and guards Expo Go Android', async () => {
    hoisted.platform.OS = 'android';
    expect(await expoReminderNotifications.getPermissionStatus(false)).toBe(
      'granted',
    );
    expect(hoisted.notifications.setChannel).toHaveBeenCalledWith(
      'logging-reminders',
      expect.objectContaining({ sound: 'default' }),
    );

    await expoReminderNotifications.scheduleDailyReminder({
      id: `${loggingReminderPrefix}owner:breakfast`,
      kind: 'BREAKFAST',
      time: '08:30',
      title: 'Breakfast',
      body: 'Log breakfast',
    });
    expect(hoisted.notifications.schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: `${loggingReminderPrefix}owner:breakfast`,
        trigger: {
          type: 'daily',
          hour: 8,
          minute: 30,
          channelId: 'logging-reminders',
        },
      }),
    );

    await expoReminderNotifications.scheduleDailyReminder({
      id: `${medicationReminderPrefix}owner:SUN`,
      kind: 'WEIGH_IN',
      time: '09:15',
      weekday: 'SUN',
      title: 'Medication',
      body: 'Weekly reminder',
    });
    expect(hoisted.notifications.schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        identifier: `${medicationReminderPrefix}owner:SUN`,
        trigger: {
          type: 'weekly',
          weekday: 1,
          hour: 9,
          minute: 15,
          channelId: 'logging-reminders',
        },
      }),
    );

    hoisted.notifications.list.mockResolvedValue([
      { identifier: `${loggingReminderPrefix}owner:breakfast` },
      { identifier: `${medicationReminderPrefix}owner:SUN` },
      { identifier: 'gymtrack-rest:active' },
    ]);
    await expoReminderNotifications.cancelAllReminders(
      `${loggingReminderPrefix}owner:`,
    );
    expect(hoisted.notifications.cancel).toHaveBeenCalledTimes(1);
    expect(hoisted.notifications.cancel).toHaveBeenCalledWith(
      `${loggingReminderPrefix}owner:breakfast`,
    );

    // Expo Go Android guard returns 'unavailable'
    resetRestNotificationsModuleCache();
    hoisted.constants.executionEnvironment = 'storeClient';
    expect(await expoReminderNotifications.getPermissionStatus(true)).toBe(
      'unavailable',
    );
  });
});

describe('UN-10: daily_aggregates cache invalidation in sync pull & conflict resolution', () => {
  it('invalidates cached daily_aggregates on pullRemoteChanges for diary and workout tables', async () => {
    const ownerId = randomUUID();
    const { raw, db } = createMemoryDb();
    await migrate(db);
    const repo = new EntityRepository(db, ownerId, {
      id: randomUUID,
      now: () => '2026-05-01T12:00:00.000Z',
    });
    const health = createHealthProgressServices(repo);

    // Prime daily_aggregates cache for 2026-05-01
    const before = await health.getDailyAggregate('2026-05-01');
    expect(before?.waterMl).toBe(0);
    const cachedBefore = await db.first<{ diary_date: string }>(
      'SELECT diary_date FROM daily_aggregates WHERE owner_id = ? AND diary_date = ?',
      [ownerId, '2026-05-01'],
    );
    expect(cachedBefore?.diary_date).toBe('2026-05-01');

    // Pull a remote water log for 2026-05-01
    const waterId = randomUUID();
    const waterRow = {
      id: waterId,
      ownerId,
      revision: 1,
      createdAt: '2026-05-01T12:05:00.000Z',
      updatedAt: '2026-05-01T12:05:00.000Z',
      diaryDate: '2026-05-01',
      amountMl: 750,
      loggedAt: '2026-05-01T12:05:00.000Z',
      deletedAt: null,
    };
    await pullRemoteChanges(
      db,
      ownerId,
      {
        pullOwnerChanges: async () => ({
          rows: [
            {
              id: waterId,
              ownerId,
              entityType: 'water_logs',
              revision: 1,
              updatedAt: waterRow.updatedAt,
              payload: waterRow,
            },
          ],
          hasMore: false,
        }),
      },
      { entityTypes: ['water_logs'] },
    );

    const cachedAfterPull = await db.first<{ diary_date: string }>(
      'SELECT diary_date FROM daily_aggregates WHERE owner_id = ? AND diary_date = ?',
      [ownerId, '2026-05-01'],
    );
    expect(cachedAfterPull).toBeNull();

    const fresh = await health.getDailyAggregate('2026-05-01');
    expect(fresh?.waterMl).toBe(750);
    raw.close();
  });

  it('invalidates cached daily_aggregates on resolveSyncConflict (KEEP_REMOTE)', async () => {
    const ownerId = randomUUID();
    const { raw, db } = createMemoryDb();
    await migrate(db);
    const repo = new EntityRepository(db, ownerId, {
      id: randomUUID,
      now: () => '2026-05-02T10:00:00.000Z',
    });
    const health = createHealthProgressServices(repo);

    const waterId = randomUUID();
    const localWater = {
      id: waterId,
      ownerId,
      revision: 1,
      createdAt: '2026-05-02T09:00:00.000Z',
      updatedAt: '2026-05-02T09:00:00.000Z',
      diaryDate: '2026-05-02',
      amountMl: 250,
      loggedAt: '2026-05-02T09:00:00.000Z',
      deletedAt: null,
    };
    const remoteWater = {
      ...localWater,
      revision: 2,
      updatedAt: '2026-05-02T10:00:00.000Z',
      amountMl: 900,
    };
    await db.transaction((tx) => repo.save('water_logs', localWater, tx));
    expect((await health.getDailyAggregate('2026-05-02'))?.waterMl).toBe(250);

    const opId = randomUUID();
    await upsertSyncConflict(db, {
      operationId: opId,
      ownerId,
      entityType: 'water_logs',
      entityId: waterId,
      localRevision: 1,
      remoteRevision: 2,
      localPayload: localWater,
      remotePayload: remoteWater,
      detectedAt: '2026-05-02T10:01:00.000Z',
      resolvedAt: null,
      resolution: null,
    });

    await resolveSyncConflict(db, ownerId, {
      operationId: opId,
      resolution: 'KEEP_REMOTE',
      now: '2026-05-02T10:02:00.000Z',
    });

    const cachedAfterResolve = await db.first<{ diary_date: string }>(
      'SELECT diary_date FROM daily_aggregates WHERE owner_id = ? AND diary_date = ?',
      [ownerId, '2026-05-02'],
    );
    expect(cachedAfterResolve).toBeNull();
    expect((await health.getDailyAggregate('2026-05-02'))?.waterMl).toBe(900);
    raw.close();
  });
});

describe('OPT-7 & UN-3 & UR-2: exerciseCatalog version fast-path and bootstrap wiring', () => {
  it('matches catalog length constant and stores compact exercise_catalog version key', async () => {
    expect(EXERCISE_CATALOG_COUNT).toBe(exerciseCatalog.length);
    expect(EXERCISE_CATALOG_VERSION).toBe(`v1:${exerciseCatalog.length}`);

    const ownerId = randomUUID();
    const { raw, db } = createMemoryDb();
    await migrate(db);
    const repo = new EntityRepository(db, ownerId, {
      id: randomUUID,
      now: () => '2026-05-01T10:00:00.000Z',
    });

    await installExerciseCatalog(repo);
    const versionRow = await db.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key = ?',
      [exerciseCatalogVersionKey(ownerId)],
    );
    expect(versionRow?.value).toBe(EXERCISE_CATALOG_VERSION);
    raw.close();
  });

  it('exposes deviceAuthTransport, wires reminder adapters + foreground handler, and fast-paths catalog on warm boot', async () => {
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', '');
    vi.stubGlobal('requestAnimationFrame', undefined);

    const dbFiles = new Map<string, DatabaseSync>();
    hoisted.openDatabaseAsync.mockImplementation(async (name: string) => {
      let raw = dbFiles.get(name);
      if (!raw) {
        raw = new DatabaseSync(':memory:');
        dbFiles.set(name, raw);
      }
      const handle = sqliteExpoHandle(raw);
      return {
        ...handle,
        closeAsync: async () => {},
      };
    });

    // Boot 1: guest mode
    const guestApp = await bootstrap({ deferMaintenance: false });
    expect(guestApp.deviceAuthTransport).toBeDefined();

    // Foreground notification handler allows reminder and medication reminder prefixes
    expect(hoisted.notifications.setHandler).toHaveBeenCalled();
    const handlerFn = hoisted.notifications.setHandler.mock.calls[0]![0]
      .handleNotification as (n: {
      request: { identifier: string };
    }) => Promise<{ shouldShowBanner: boolean }>;
    expect(
      (
        await handlerFn({
          request: { identifier: `${loggingReminderPrefix}u1:breakfast` },
        })
      ).shouldShowBanner,
    ).toBe(true);
    expect(
      (
        await handlerFn({
          request: { identifier: `${medicationReminderPrefix}u1:MON` },
        })
      ).shouldShowBanner,
    ).toBe(true);

    // Create a local device account & sign in
    await guestApp.authSync.auth.signUpWithEmail(
      'runner@example.com',
      'Password123!',
    );
    await guestApp.close();

    // Boot 2: first authenticated boot installs catalog + version key
    const firstAuthApp = await bootstrap({ deferMaintenance: false });
    const ownerId = firstAuthApp.authSync.ownerId;
    const versionAfterBoot2 = await firstAuthApp.authSync.db.first<{
      value: string;
    }>('SELECT value FROM local_settings WHERE key = ?', [
      exerciseCatalogVersionKey(ownerId),
    ]);
    expect(versionAfterBoot2?.value).toBe(EXERCISE_CATALOG_VERSION);

    // UR-2: logging reminders & medication reminders are wired to OS adapter (not 'unavailable')
    await firstAuthApp.healthProgress.saveLoggingReminderPrefs({
      enabled: true,
      breakfastTime: '08:00',
    });
    const reminderSync = await firstAuthApp.healthProgress.syncLoggingReminders(
      {
        requestPermission: false,
        locale: 'en',
      },
    );
    expect(reminderSync.status).toBe('scheduled');

    await firstAuthApp.aiSmartHealth.medication.savePrefs({
      enabled: true,
      nonMedicalAcknowledged: true,
      reminderDaysOfWeek: ['MON'],
      reminderTime: '09:00',
    });
    const medSync = await firstAuthApp.aiSmartHealth.medication.syncReminders({
      requestPermission: false,
      locale: 'en',
    });
    expect(medSync.status).toBe('scheduled');
    await firstAuthApp.close();

    // Boot 3: warm boot hits fast-path version check with all 924 exercises intact
    const warmAuthApp = await bootstrap({ deferMaintenance: false });
    const countRow = await warmAuthApp.authSync.db.first<{ count: number }>(
      "SELECT COUNT(*) AS count FROM exercises WHERE owner_id = ? AND json_extract(payload, '$.source') = 'GYMTRACK'",
      [warmAuthApp.authSync.ownerId],
    );
    expect(Number(countRow?.count)).toBe(exerciseCatalog.length);
    await warmAuthApp.close();

    for (const raw of dbFiles.values()) {
      raw.close();
    }
  });
});
