import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  BoundEcosystemView,
  resolveCompanionWearableAvailability,
} from '../src/features/platform/ConnectedEcosystemView';
import { IntegrationsView } from '../src/features/integrations/IntegrationsView';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { createEcosystemPlatformServices } from '../src/services/ecosystemPlatform';
import { usePreferences } from '../src/store/preferences';
import { setup } from './helpers/database';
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

vi.mock('expo-router', () => ({
  router: { navigate: vi.fn() },
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEWS');
  },
}));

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

  it('passes real platform availability from BoundEcosystemView into IntegrationsView', async () => {
    const s = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'en' });
      const availableAppleHealth = {
        provider: 'APPLE_HEALTH' as const,
        isAvailable: vi.fn(async () => ({
          available: true,
          status: 'AVAILABLE' as const,
        })),
        requestPermissions: vi.fn(async () => ({
          status: 'GRANTED' as const,
          grantedScopes: ['workouts.read'],
          deniedScopes: [],
        })),
        fetchExternalWorkouts: vi.fn(async () => ({
          status: 'OK' as const,
          workouts: [],
        })),
        fetchDailySteps: vi.fn(async () => ({
          status: 'OK' as const,
          steps: null,
        })),
      };
      const ecosystem = createEcosystemPlatformServices(s.repo, {
        appleHealthAdapter: availableAppleHealth,
      });

      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundEcosystemView
            ecosystemPlatform={ecosystem}
            initialTab="INTEGRATIONS"
            sectionOnly
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 20; i += 1) {
        if (allText().includes('Apple Health')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      const text = allText();
      expect(text).toContain('Apple Health');
      // Because Apple Health adapter reports available=true, status is Disconnected (not UNAVAILABLE)
      expect(text).toContain('Disconnected');
      expect(availableAppleHealth.isAvailable).toHaveBeenCalled();
    } finally {
      s.close();
    }
  });

  it('derives APPLE_WATCH and WEAR_OS availability from the real GymTrackCompanions bridge (P1-16)', async () => {
    const mockBridge = { publish: vi.fn(async () => {}) };
    expect(resolveCompanionWearableAvailability(null, 'ios')).toEqual({
      appleWatch: false,
      wearOs: false,
    });
    expect(resolveCompanionWearableAvailability(mockBridge, 'ios')).toEqual({
      appleWatch: true,
      wearOs: false,
    });
    expect(resolveCompanionWearableAvailability(mockBridge, 'android')).toEqual(
      {
        appleWatch: false,
        wearOs: true,
      },
    );

    const s = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'en' });
      // Default adapters are UNCONFIGURED, yet GymTrackCompanions bridge on iOS makes Apple Watch available!
      const ecosystem = createEcosystemPlatformServices(s.repo);
      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundEcosystemView
            ecosystemPlatform={ecosystem}
            companionBridge={mockBridge}
            platformOs="ios"
            initialTab="INTEGRATIONS"
            sectionOnly
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 20; i += 1) {
        if (allText().includes('Apple Watch')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      // Apple Watch can be connected and synced directly via the companion bridge
      await tap('Connect Apple Watch');
      for (let i = 0; i < 20; i += 1) {
        if (findButton('Sync Apple Watch')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }
      await tap('Sync Apple Watch');
      expect(mockBridge.publish).toHaveBeenCalledTimes(1);
    } finally {
      s.close();
    }
  });

  it('restores all domains (routines, programs, weight, water, workouts, diary) via JSON import in BoundEcosystemView (P1-20)', async () => {
    const source = await setup(':memory:', randomUUID());
    const target = await setup(':memory:', randomUUID());
    try {
      usePreferences.setState({ locale: 'en' });
      const routine = await source.routines.create('Push A');
      const program = await source.programs.create('Hypertrophy 4d');
      await source.programs.scheduleRoutine(1, routine.id, {
        programId: program.id,
      });
      await source.db.transaction(async (tx) => {
        await source.repo.save(
          'weight_entries',
          {
            ...source.repo.base(),
            diaryDate: '2026-09-05',
            weightKg: 76.4,
            loggedAt: NOW,
            deletedAt: null,
          },
          tx,
        );
        await source.repo.save(
          'water_logs',
          {
            ...source.repo.base(),
            diaryDate: '2026-09-05',
            amountMl: 750,
            loggedAt: NOW,
            deletedAt: null,
          },
          tx,
        );
      });
      const workout = await source.training.start('Full Body Restore');
      await source.training.finish(workout.id);
      await source.nutrition.quickAdd({
        diaryDate: '2026-09-05',
        meal: 'LUNCH',
        name: 'Salmon Bowl',
        nutrients: {
          energy_kcal: { value: 620, unit: 'kcal' },
          protein: { value: 42, unit: 'g' },
        },
      });

      const sourceEco = createEcosystemPlatformServices(source.repo);
      const exportedPayload = await sourceEco.dataExport.exportJson();
      const compactJson = sourceEco.dataExport.serializeJson(exportedPayload);
      expect(compactJson.includes('\n')).toBe(false);

      const targetEco = createEcosystemPlatformServices(target.repo);
      const client = createLocalQueryClient();
      await mount(
        <QueryClientProvider client={client}>
          <BoundEcosystemView
            ecosystemPlatform={targetEco}
            initialTab="EXPORT_IMPORT"
            sectionOnly
          />
        </QueryClientProvider>,
      );

      for (let i = 0; i < 20; i += 1) {
        if (findButton('JSON Backup')) break;
        await act(async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
        });
      }

      await tap('JSON Backup');
      const payloadInput = nodes('TextInput').find(
        (n) =>
          n.props.accessibilityLabel === 'CSV or JSON payload to import' ||
          n.props.placeholder === 'Paste your CSV or JSON content here…',
      );
      expect(payloadInput).toBeDefined();
      await act(async () => {
        payloadInput!.props.onChangeText(compactJson);
      });

      await tap('Preview Import');
      await tap('Confirm Import');

      expect(
        (await target.repo.list('routines')).some((r) => r.name === 'Push A'),
      ).toBe(true);
      expect(
        (await target.repo.list('programs')).some(
          (p) => p.name === 'Hypertrophy 4d',
        ),
      ).toBe(true);
      expect(
        (await target.repo.list('weight_entries')).some(
          (w) => w.weightKg === 76.4,
        ),
      ).toBe(true);
      expect(
        (await target.repo.list('water_logs')).some((w) => w.amountMl === 750),
      ).toBe(true);
      expect(
        (await target.repo.list('workouts')).some(
          (w) => w.title === 'Full Body Restore',
        ),
      ).toBe(true);
      expect(
        (await target.repo.list('food_diary_entries')).some(
          (e) => e.name === 'Salmon Bowl',
        ),
      ).toBe(true);
    } finally {
      source.close();
      target.close();
    }
  });
});
