import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IntegrationsView } from '../src/features/integrations/IntegrationsView';
import {
  integrationsEn,
  integrationsFr,
  tIntegrations,
} from '../src/i18n/integrations';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import type {
  WatchSyncSnapshot,
  WidgetSnapshotsBundle,
} from '../src/services/wearablesWidgets';
import type { HealthConnection } from '../src/types/ecosystemPlatform';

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

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
}

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const NOW = '2026-09-05T12:00:00.000Z';

const SAMPLE_WATCH_SNAPSHOT: WatchSyncSnapshot = {
  schemaVersion: 1,
  generatedAt: NOW,
  diaryDate: '2026-09-05',
  activeWorkout: {
    workoutId: '00000000-0000-4000-8000-000000000501',
    title: 'Upper Body Power',
    startedAt: '2026-09-05T11:30:00.000Z',
    completedSets: 3,
    totalSets: 8,
    currentExerciseName: 'Bench Press',
    restTimer: {
      active: true,
      endsAt: '2026-09-05T12:01:05.000Z',
      remainingSeconds: 65,
    },
  },
  nutrition: {
    consumedCalories: 950,
    targetCalories: 2400,
    remainingCalories: 1450,
    consumedProteinG: 72,
    targetProteinG: 180,
    remainingProteinG: 108,
  },
  hydration: {
    consumedMl: 1200,
    goalMl: 2000,
    remainingMl: 800,
  },
  activity: {
    steps: 8450,
    activeMinutes: 45,
    deduplicatedExerciseCalories: 390,
  },
};

const SAMPLE_WIDGETS: WidgetSnapshotsBundle = {
  schemaVersion: 1,
  generatedAt: NOW,
  diaryDate: '2026-09-05',
  widgets: {
    CALORIES_MACROS: {
      kind: 'CALORIES_MACROS',
      diaryDate: '2026-09-05',
      consumedCalories: 950,
      targetCalories: 2400,
      remainingCalories: 1450,
      proteinG: 72,
      targetProteinG: 180,
      remainingProteinG: 108,
      carbsG: 110,
      targetCarbsG: 250,
      fatG: 26,
      targetFatG: 75,
      progressRatio: 0.396,
    },
    HYDRATION: {
      kind: 'HYDRATION',
      diaryDate: '2026-09-05',
      consumedMl: 1200,
      goalMl: 2000,
      remainingMl: 800,
      progressRatio: 0.6,
      quickAddPresetsMl: [250, 500, 750],
    },
    WORKOUT_STREAK: {
      kind: 'WORKOUT_STREAK',
      diaryDate: '2026-09-05',
      currentTrainingStreakDays: 4,
      longestTrainingStreakDays: 9,
      currentLoggingStreakDays: 7,
      longestLoggingStreakDays: 14,
      lastWorkoutDate: '2026-09-05',
      hasActiveWorkout: true,
      workoutsThisWeek: 3,
    },
    QUICK_LOG_ACTIONS: {
      kind: 'QUICK_LOG_ACTIONS',
      diaryDate: '2026-09-05',
      actions: [
        {
          id: 'RESUME_WORKOUT',
          route: 'train',
          deepLink: 'gymtrack://train?action=resume',
        },
        {
          id: 'LOG_FOOD',
          route: 'diary',
          deepLink: 'gymtrack://diary?date=2026-09-05&action=quick-add',
        },
        {
          id: 'SCAN_BARCODE',
          route: 'diary',
          deepLink: 'gymtrack://diary?date=2026-09-05&action=barcode',
        },
        {
          id: 'LOG_WATER',
          route: 'today',
          deepLink: 'gymtrack://today?date=2026-09-05&action=log-water',
        },
      ],
    },
  },
  list: [
    {
      kind: 'CALORIES_MACROS',
      diaryDate: '2026-09-05',
      consumedCalories: 950,
      targetCalories: 2400,
      remainingCalories: 1450,
      proteinG: 72,
      targetProteinG: 180,
      remainingProteinG: 108,
      carbsG: 110,
      targetCarbsG: 250,
      fatG: 26,
      targetFatG: 75,
      progressRatio: 0.396,
    },
    {
      kind: 'HYDRATION',
      diaryDate: '2026-09-05',
      consumedMl: 1200,
      goalMl: 2000,
      remainingMl: 800,
      progressRatio: 0.6,
      quickAddPresetsMl: [250, 500, 750],
    },
    {
      kind: 'WORKOUT_STREAK',
      diaryDate: '2026-09-05',
      currentTrainingStreakDays: 4,
      longestTrainingStreakDays: 9,
      currentLoggingStreakDays: 7,
      longestLoggingStreakDays: 14,
      lastWorkoutDate: '2026-09-05',
      hasActiveWorkout: true,
      workoutsThisWeek: 3,
    },
    {
      kind: 'QUICK_LOG_ACTIONS',
      diaryDate: '2026-09-05',
      actions: [
        {
          id: 'RESUME_WORKOUT',
          route: 'train',
          deepLink: 'gymtrack://train?action=resume',
        },
        {
          id: 'LOG_FOOD',
          route: 'diary',
          deepLink: 'gymtrack://diary?date=2026-09-05&action=quick-add',
        },
        {
          id: 'SCAN_BARCODE',
          route: 'diary',
          deepLink: 'gymtrack://diary?date=2026-09-05&action=barcode',
        },
        {
          id: 'LOG_WATER',
          route: 'today',
          deepLink: 'gymtrack://today?date=2026-09-05&action=log-water',
        },
      ],
    },
  ],
};

describe('integrations i18n parity & collision safety', () => {
  it('maintains 100% FR/EN parity, integrations.* prefix, and zero collisions with messages.ts', () => {
    const frKeys = Object.keys(
      integrationsFr,
    ).sort() as (keyof typeof integrationsFr)[];
    const enKeys = Object.keys(integrationsEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(35);

    const baseFrMap = baseFr as Record<string, string>;
    const baseEnMap = baseEn as Record<string, string>;

    for (const key of frKeys) {
      expect(key.startsWith('integrations.')).toBe(true);
      expect(integrationsFr[key].trim().length).toBeGreaterThan(0);
      expect(integrationsEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFrMap[key]).toBe(integrationsFr[key]);
      expect(baseEnMap[key]).toBe(integrationsEn[key]);
    }

    expect(
      tIntegrations('en', 'integrations.watch.activeWorkout', {
        title: 'Push',
        done: 2,
        total: 6,
      }),
    ).toBe('Active workout: Push (2/6 sets)');
    expect(
      tIntegrations('fr', 'integrations.watch.activeWorkout', {
        title: 'Push',
        done: 2,
        total: 6,
      }),
    ).toBe('Séance active : Push (2/6 séries)');
  });
});

describe('IntegrationsView UI', () => {
  it('lists all 8 providers with honest UNAVAILABLE/CONFIG_REQUIRED badges, explicit nutrition privacy notice, and Watch/Widgets preview', async () => {
    const onConnect = vi.fn(async (provider: string) =>
      provider === 'STRAVA'
        ? ('CONFIG_REQUIRED' as const)
        : ('UNAVAILABLE' as const),
    );

    await mount(
      <IntegrationsView
        connections={[]}
        locale="en"
        watchSnapshot={SAMPLE_WATCH_SNAPSHOT}
        widgetSnapshots={SAMPLE_WIDGETS}
        onConnect={onConnect}
      />,
    );

    const text = allText();
    // All 8 platforms & wearables listed
    expect(text).toContain('Apple Health');
    expect(text).toContain('Health Connect');
    expect(text).toContain('Strava');
    expect(text).toContain('Garmin');
    expect(text).toContain('Fitbit');
    expect(text).toContain('Samsung Health');
    expect(text).toContain('Apple Watch');
    expect(text).toContain('Wear OS');

    // Honest status badges & explicit privacy notice
    expect(text).toContain('UNAVAILABLE');
    expect(text).toContain('CONFIG_REQUIRED');
    expect(text).toContain('Nutrition is never shared by default');
    expect(text).toContain('Nutrition never shared by default');
    expect(text).toContain('Zero OAuth tokens are stored on this device.');

    // Watch companion preview
    expect(text).toContain('Upper Body Power (3/8 sets)');
    expect(text).toContain('Rest timer active: 65s');
    expect(text).toContain('Remaining: 1450 kcal · 108g protein');
    expect(text).toContain('Water: 1200 ml · Steps: 8450');

    // All 4 widgets preview
    expect(text).toContain('Calories & Macros');
    expect(text).toContain('950 / 2400 kcal');
    expect(text).toContain('Hydration');
    expect(text).toContain('1200 / 2000 ml (800 ml left)');
    expect(text).toContain('Workout Streak');
    expect(text).toContain('Training: 4d · Logging: 7d · This week: 3');
    expect(text).toContain('Quick Log Actions');
    expect(text).toContain('Resume workout');

    // Triggering connect on unconfigured Strava surfaces honest CONFIG_REQUIRED feedback
    await tap('Connect Strava');
    expect(onConnect).toHaveBeenCalledWith('STRAVA');
    expect(allText()).toContain(
      'Strava requires server OAuth proxy configuration.',
    );

    // Triggering connect on unavailable Apple Health surfaces honest UNAVAILABLE feedback
    await tap('Connect Apple Health');
    expect(onConnect).toHaveBeenCalledWith('APPLE_HEALTH');
    expect(allText()).toContain('Apple Health is unavailable in this runtime.');
  });

  it('triggers sync and disconnect callbacks for connected providers and renders localized FR view', async () => {
    const onSync = vi.fn(async () => 'OK' as const);
    const onDisconnect = vi.fn(async () => undefined);

    const connected: HealthConnection[] = [
      {
        id: '00000000-0000-4000-8000-000000000601',
        ownerId: OWNER_ID,
        revision: 2,
        createdAt: NOW,
        updatedAt: NOW,
        provider: 'APPLE_HEALTH',
        status: 'CONNECTED',
        scopes: ['workouts.read', 'steps.read'],
        shareNutritionDefault: false,
        lastSyncedAt: NOW,
        deletedAt: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000602',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        provider: 'STRAVA',
        status: 'CONNECTED',
        scopes: ['activity:read'],
        shareNutritionDefault: false,
        externalAccountLabel: 'Alex Runner',
        lastSyncedAt: null,
        deletedAt: null,
      },
    ];

    await mount(
      <IntegrationsView
        connections={connected}
        locale="fr"
        availability={{ APPLE_HEALTH: true, STRAVA: true }}
        onSync={onSync}
        onDisconnect={onDisconnect}
      />,
    );

    const text = allText();
    expect(text).toContain('Intégrations & appareils');
    expect(text).toContain('La nutrition n’est jamais partagée par défaut');
    expect(text).toContain('Apple Santé');
    expect(text).toContain('Compte : Alex Runner');

    await tap('Synchroniser Apple Santé');
    expect(onSync).toHaveBeenCalledWith('APPLE_HEALTH');
    expect(allText()).toContain('Apple Santé synchronisé.');

    await tap('Déconnecter Strava');
    expect(onDisconnect).toHaveBeenCalledWith('STRAVA');
    expect(allText()).toContain('Strava déconnecté.');
  });
});
