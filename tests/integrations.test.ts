import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  listActivityAdjustments,
  syncHealthPlatformData,
  UnconfiguredAppleHealthAdapter,
  UnconfiguredHealthConnectAdapter,
  type ExternalHealthWorkout,
  type HealthPlatformAdapter,
} from '../src/providers/healthIntegration';
import {
  connectIntegration,
  createDefaultPartnerAdapters,
  disconnectIntegration,
  getHealthConnection,
  listHealthConnections,
  partnerIntegrationProviders,
  UnconfiguredPartnerIntegrationAdapter,
} from '../src/providers/partnerIntegration';
import {
  buildWatchSyncSnapshot,
  buildWidgetSnapshots,
  COMPANION_SYNC_DEBOUNCE_MS,
  isCompanionRelevantQueryKey,
  resolveCompanionDisplayState,
} from '../src/services/wearablesWidgets';
import { exerciseInput, nutritionGoalInput, setup } from './helpers/database';

function createMockHealthAdapter(
  provider: 'APPLE_HEALTH' | 'HEALTH_CONNECT',
  data: {
    workouts: ExternalHealthWorkout[];
    steps: number | null;
    stepsExternalEventId?: string;
    stepsCaloriesEstimated?: number;
  },
): HealthPlatformAdapter {
  return {
    provider,
    isAvailable: async () => ({ available: true, status: 'AVAILABLE' }),
    requestPermissions: async (scopes) => ({
      status: 'GRANTED',
      grantedScopes: [...scopes],
      deniedScopes: [],
    }),
    fetchExternalWorkouts: async () => ({
      status: 'OK',
      workouts: data.workouts,
    }),
    fetchDailySteps: async () => ({
      status: 'OK',
      steps: data.steps,
      ...(data.stepsExternalEventId !== undefined
        ? { externalEventId: data.stepsExternalEventId }
        : {}),
      ...(data.stepsCaloriesEstimated !== undefined
        ? { caloriesEstimated: data.stepsCaloriesEstimated }
        : {}),
    }),
  };
}

describe('Wave 8 Stage B — Health Integrations, Partner Integrations, Watch & Widgets', () => {
  it('returns honest UNAVAILABLE from default Apple Health & Health Connect adapters with zero fake data or DB writes', async () => {
    const sys = await setup();
    try {
      const apple = new UnconfiguredAppleHealthAdapter();
      const healthConnect = new UnconfiguredHealthConnectAdapter();

      for (const adapter of [apple, healthConnect]) {
        expect(await adapter.isAvailable()).toMatchObject({
          available: false,
          status: 'UNAVAILABLE',
        });
        expect(
          await adapter.requestPermissions(['workouts.read']),
        ).toMatchObject({
          status: 'UNAVAILABLE',
          grantedScopes: [],
          deniedScopes: ['workouts.read'],
        });
        expect(
          await adapter.fetchExternalWorkouts('2026-09-05T00:00:00.000Z'),
        ).toMatchObject({
          status: 'UNAVAILABLE',
          workouts: [],
        });
        expect(await adapter.fetchDailySteps('2026-09-05')).toMatchObject({
          status: 'UNAVAILABLE',
          steps: null,
        });
        expect(
          await adapter.writeWorkout?.({
            workoutId: randomUUID(),
            title: 'Push Day',
            startedAt: '2026-09-05T10:00:00.000Z',
            finishedAt: '2026-09-05T11:00:00.000Z',
            durationMinutes: 60,
            caloriesKcal: 400,
          }),
        ).toMatchObject({
          status: 'UNAVAILABLE',
        });

        const syncResult = await syncHealthPlatformData(
          sys.db,
          sys.repo,
          sys.ownerId,
          {
            adapter,
            diaryDate: '2026-09-05',
            exerciseCalorieMode: 'ADD_TO_GOAL',
          },
        );
        expect(syncResult.status).toBe('UNAVAILABLE');
        expect(syncResult.importedActivities).toEqual([]);
        expect(syncResult.stepEntry).toBeNull();
        expect(syncResult.adjustment).toBeNull();
        expect(syncResult.connection).toBeNull();
      }

      expect(await sys.repo.list('activity_entries')).toHaveLength(0);
      expect(await sys.repo.list('step_entries')).toHaveLength(0);
      expect(await sys.repo.list('activity_adjustments')).toHaveLength(0);
      expect(await sys.repo.list('health_connections')).toHaveLength(0);
    } finally {
      sys.close();
    }
  });

  it('returns honest CONFIG_REQUIRED for all unconfigured partner adapters (Strava, Garmin, Fitbit, Samsung Health)', async () => {
    const defaults = createDefaultPartnerAdapters();
    for (const provider of partnerIntegrationProviders) {
      const adapter = defaults[provider];
      expect(adapter).toBeInstanceOf(UnconfiguredPartnerIntegrationAdapter);
      expect(adapter.isConfigured()).toBe(false);
      expect(await adapter.beginOAuthConnect(['activity:read'])).toMatchObject({
        status: 'CONFIG_REQUIRED',
      });
      expect(
        await adapter.fetchPartnerWorkouts('2026-09-05T00:00:00.000Z'),
      ).toMatchObject({
        status: 'CONFIG_REQUIRED',
        workouts: [],
      });
      expect(
        await adapter.publishWorkoutSummary?.({
          workoutId: randomUUID(),
          title: 'Upper Body',
          startedAt: '2026-09-05T10:00:00.000Z',
          finishedAt: '2026-09-05T11:00:00.000Z',
          durationMinutes: 60,
          caloriesKcal: 380,
        }),
      ).toMatchObject({
        status: 'CONFIG_REQUIRED',
      });
    }
  });

  it('syncs Apple Health mock workouts & steps idempotently, deduplicates overlapping local workout calories, writes activity_adjustments, and updates lastSyncedAt', async () => {
    const sys = await setup();
    try {
      // Create a finished local workout on 2026-09-05 from 10:00 to 11:00 UTC with 420 kcal
      sys.clock.value = '2026-09-05T10:00:00.000Z';
      const ex = await sys.training.createExercise(exerciseInput);
      const workout = await sys.training.start('Morning Strength');
      await sys.training.addExercise(workout.id, ex.id);
      const set = (await sys.training.state()).sets[0]!;
      await sys.training.updateSet(set.id, { weightKg: 80, reps: 8 });
      await sys.training.completeSet(set.id, true);
      sys.clock.value = '2026-09-05T11:00:00.000Z';
      const review = await sys.workoutSummary.review(workout.id);
      await sys.workoutSummary.finalize({
        review: review.review,
        metadata: {
          title: 'Morning Strength',
          notes: '',
          privacy: 'PRIVATE',
          caloriesKcal: 420,
        },
      });

      sys.clock.value = '2026-09-05T19:00:00.000Z';
      const adapter = createMockHealthAdapter('APPLE_HEALTH', {
        workouts: [
          {
            // Overlaps 10:00-11:00 local workout (>= 50% overlap) -> must be deduplicated!
            externalEventId: 'hk-workout-001',
            diaryDate: '2026-09-05',
            activityType: 'OTHER',
            label: 'Apple Watch Traditional Strength',
            durationMinutes: 56,
            caloriesEstimated: 430,
            startedAt: '2026-09-05T10:02:00.000Z',
            endedAt: '2026-09-05T10:58:00.000Z',
          },
          {
            // Distinct evening walk -> must be counted once
            externalEventId: 'hk-workout-002',
            diaryDate: '2026-09-05',
            activityType: 'WALKING',
            label: 'Evening Walk',
            durationMinutes: 30,
            distanceMeters: 2800,
            caloriesEstimated: 180,
            startedAt: '2026-09-05T18:00:00.000Z',
            endedAt: '2026-09-05T18:30:00.000Z',
          },
        ],
        steps: 9420,
      });

      const firstSync = await syncHealthPlatformData(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          adapter,
          diaryDate: '2026-09-05',
          exerciseCalorieMode: 'PERCENTAGE',
          exerciseCaloriePercent: 50,
        },
      );

      expect(firstSync.status).toBe('OK');
      expect(firstSync.importedActivities).toHaveLength(2);
      expect(firstSync.skippedDuplicateActivities).toBe(0);
      expect(firstSync.stepEntry?.steps).toBe(9420);
      expect(firstSync.stepEntry?.source).toBe('APPLE_HEALTH');
      // 420 (local workout) + 430 (overlapping Apple Health) + 180 (walk) = 1030 raw
      expect(firstSync.totalRawCalories).toBe(1030);
      // Overlapping 430 kcal is deduplicated -> 420 + 180 = 600 kcal (NEVER double-counted!)
      expect(firstSync.deduplicatedCalories).toBe(600);
      expect(firstSync.deduplicatedEntries).toHaveLength(1);
      expect(firstSync.deduplicatedEntries[0]?.source).toBe('APPLE_HEALTH');
      expect(firstSync.deduplicatedEntries[0]?.reason).toBe(
        'OVERLAPPING_WINDOW',
      );
      // 50% of 600 = 300 bonus kcal
      expect(firstSync.appliedBonusCalories).toBe(300);
      expect(firstSync.adjustment).toMatchObject({
        diaryDate: '2026-09-05',
        source: 'APPLE_HEALTH',
        rawCalories: 1030,
        deduplicatedCalories: 600,
        appliedBonusCalories: 300,
      });
      expect(firstSync.connection).toMatchObject({
        provider: 'APPLE_HEALTH',
        status: 'CONNECTED',
        shareNutritionDefault: false,
        lastSyncedAt: '2026-09-05T19:00:00.000Z',
      });

      // Second sync with identical external events must be idempotent (0 new activity rows)
      sys.clock.value = '2026-09-05T19:15:00.000Z';
      const secondSync = await syncHealthPlatformData(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          adapter,
          diaryDate: '2026-09-05',
          exerciseCalorieMode: 'ADD_TO_GOAL',
        },
      );

      expect(secondSync.status).toBe('OK');
      expect(secondSync.importedActivities).toHaveLength(0);
      expect(secondSync.skippedDuplicateActivities).toBe(2);
      expect(secondSync.deduplicatedCalories).toBe(600);
      expect(secondSync.appliedBonusCalories).toBe(600);
      expect(secondSync.connection?.lastSyncedAt).toBe(
        '2026-09-05T19:15:00.000Z',
      );

      expect(await sys.repo.list('activity_entries')).toHaveLength(2);
      expect(await sys.repo.list('step_entries')).toHaveLength(1);
      const adjustments = await listActivityAdjustments(
        sys.repo,
        sys.ownerId,
        '2026-09-05',
      );
      expect(adjustments).toHaveLength(1);
      expect(adjustments[0]?.appliedBonusCalories).toBe(600);
      expect(adjustments[0]?.revision).toBe(2);
    } finally {
      sys.close();
    }
  });

  it('syncs Health Connect mock data, deduplicates overlapping local activity_entries, and upserts updated daily steps', async () => {
    const sys = await setup();
    try {
      // User already logged a manual run from 07:00 to 07:35 (350 kcal)
      await sys.healthProgress.logActivity({
        diaryDate: '2026-09-05',
        activityType: 'RUNNING',
        label: 'Manual 5K',
        durationMinutes: 35,
        caloriesEstimated: 350,
        source: 'MANUAL_CARDIO',
        startedAt: '2026-09-05T07:00:00.000Z',
        endedAt: '2026-09-05T07:35:00.000Z',
      });

      const hcAdapter1 = createMockHealthAdapter('HEALTH_CONNECT', {
        workouts: [
          {
            externalEventId: 'hc-run-1',
            diaryDate: '2026-09-05',
            activityType: 'RUNNING',
            label: 'Health Connect Run',
            durationMinutes: 35,
            caloriesEstimated: 360,
            startedAt: '2026-09-05T07:01:00.000Z',
            endedAt: '2026-09-05T07:36:00.000Z',
          },
        ],
        steps: 6100,
      });

      const res1 = await syncHealthPlatformData(sys.db, sys.repo, sys.ownerId, {
        adapter: hcAdapter1,
        diaryDate: '2026-09-05',
        exerciseCalorieMode: 'OFF',
      });

      expect(res1.status).toBe('OK');
      expect(res1.importedActivities).toHaveLength(1);
      // HEALTH_CONNECT has higher priority than MANUAL_CARDIO -> keeps 360, deduplicates 350
      expect(res1.totalRawCalories).toBe(710);
      expect(res1.deduplicatedCalories).toBe(360);
      expect(res1.appliedBonusCalories).toBe(0);
      expect(res1.stepEntry?.steps).toBe(6100);

      // Later in the day, Health Connect reports 10,250 steps -> upserts same step row
      const hcAdapter2 = createMockHealthAdapter('HEALTH_CONNECT', {
        workouts: [],
        steps: 10250,
      });
      const res2 = await syncHealthPlatformData(sys.db, sys.repo, sys.ownerId, {
        adapter: hcAdapter2,
        diaryDate: '2026-09-05',
        exerciseCalorieMode: 'OFF',
      });
      expect(res2.stepEntry?.steps).toBe(10250);
      expect(await sys.repo.list('step_entries')).toHaveLength(1);
    } finally {
      sys.close();
    }
  });

  it('enforces shareNutritionDefault: false and zero OAuth token storage in SQLite health_connections for Strava & partners', async () => {
    const sys = await setup();
    try {
      // Even if a malicious/buggy caller attempts to inject OAuth tokens or shareNutritionDefault: true via cast
      const hostileInput = {
        provider: 'STRAVA' as const,
        scopes: ['activity:read', 'activity:read', 'activity:write'],
        externalAccountLabel: 'Athlete #42',
        shareNutritionDefault: true,
        accessToken: 'sk_live_should_never_persist',
        refreshToken: 'rt_live_should_never_persist',
        clientSecret: 'secret_should_never_persist',
      };

      const connected = await connectIntegration(
        sys.db,
        sys.repo,
        sys.ownerId,
        hostileInput,
      );

      expect(connected.provider).toBe('STRAVA');
      expect(connected.status).toBe('CONNECTED');
      expect(connected.shareNutritionDefault).toBe(false);
      expect(connected.scopes).toEqual(['activity:read', 'activity:write']);
      expect(connected.externalAccountLabel).toBe('Athlete #42');

      // Inspect raw SQLite payload column directly to guarantee ZERO token leakage
      const rawRow = await sys.db.first<{
        payload: string;
        share_nutrition_default: number;
      }>(
        'SELECT payload, share_nutrition_default FROM health_connections WHERE id = ?',
        [connected.id],
      );
      expect(rawRow).not.toBeNull();
      expect(rawRow!.share_nutrition_default).toBe(0);
      expect(rawRow!.payload).not.toContain('accessToken');
      expect(rawRow!.payload).not.toContain('refreshToken');
      expect(rawRow!.payload).not.toContain('clientSecret');
      expect(rawRow!.payload).not.toContain('should_never_persist');

      await connectIntegration(sys.db, sys.repo, sys.ownerId, {
        provider: 'GARMIN',
        scopes: ['activities.read'],
        externalAccountLabel: 'Garmin Connect',
      });

      const list = await listHealthConnections(sys.repo, sys.ownerId);
      expect(list.map((c) => c.provider)).toEqual(['STRAVA', 'GARMIN']);
      expect(list.every((c) => c.shareNutritionDefault === false)).toBe(true);

      // Disconnect Strava -> transitions to DISCONNECTED, clears scopes/label, keeps shareNutritionDefault: false
      const disconnected = await disconnectIntegration(
        sys.repo,
        sys.ownerId,
        'STRAVA',
      );
      expect(disconnected?.status).toBe('DISCONNECTED');
      expect(disconnected?.scopes).toEqual([]);
      expect(disconnected?.externalAccountLabel).toBeUndefined();
      expect(disconnected?.shareNutritionDefault).toBe(false);

      // Disconnecting a provider that was never connected returns null cleanly
      expect(
        await disconnectIntegration(sys.repo, sys.ownerId, 'FITBIT'),
      ).toBeNull();

      // Reconnecting Strava updates the same row cleanly without violating unique partial index
      const reconnected = await connectIntegration(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          provider: 'STRAVA',
          scopes: ['activity:read'],
        },
      );
      expect(reconnected.id).toBe(connected.id);
      expect(reconnected.status).toBe('CONNECTED');
      expect(reconnected.shareNutritionDefault).toBe(false);
      expect(
        (await getHealthConnection(sys.repo, sys.ownerId, 'STRAVA'))?.status,
      ).toBe('CONNECTED');
    } finally {
      sys.close();
    }
  });

  it('builds accurate Watch sync snapshot and all 4 Widget snapshots from real SQLite state', async () => {
    const sys = await setup();
    try {
      const diaryDate = '2026-09-05';

      // 1. Nutrition goal (2400 kcal, 180g protein, 250g carbs, 75g fat)
      await sys.db.transaction(async (tx) => {
        await sys.repo.save(
          'nutrition_goals',
          nutritionGoalInput(sys.repo, {
            targetCalories: 2400,
            proteinG: 180,
            carbsG: 250,
            fatG: 75,
            exerciseCalorieMode: 'OFF',
          }),
          tx,
        );
      });

      // 2. Log food diary entry on 2026-09-05 (750 kcal, 62g protein, 80g carbs, 20g fat)
      await sys.nutrition.quickAdd({
        diaryDate,
        meal: 'Lunch',
        name: 'Chicken Rice Bowl',
        nutrients: {
          energy_kcal: { value: 750, unit: 'kcal' },
          protein: { value: 62, unit: 'g' },
          carbohydrates: { value: 80, unit: 'g' },
          fat: { value: 20, unit: 'g' },
        },
      });

      // 3. Log water (750 ml against default 2500 ml goal) & steps (7250)
      await sys.healthProgress.logWater({ diaryDate, amountMl: 500 });
      await sys.healthProgress.logWater({ diaryDate, amountMl: 250 });
      await sys.healthProgress.logSteps({
        diaryDate,
        steps: 7250,
        source: 'APPLE_HEALTH',
        externalEventId: 'hk-steps-2026-09-05',
      });

      // 4. Create 2 consecutive FINISHED workouts (Sep 4 & Sep 5) for a 2-day training streak
      const ex = await sys.training.createExercise({
        ...exerciseInput,
        name: 'Barbell Squat',
      });
      sys.clock.value = '2026-09-04T09:00:00.000Z';
      const wYesterday = await sys.training.start('Pull Day');
      await sys.training.addExercise(wYesterday.id, ex.id);
      const setYesterday = (await sys.training.state()).sets[0]!;
      await sys.training.updateSet(setYesterday.id, { weightKg: 100, reps: 5 });
      await sys.training.completeSet(setYesterday.id, true);
      sys.clock.value = '2026-09-04T10:00:00.000Z';
      const revYesterday = await sys.workoutSummary.review(wYesterday.id);
      await sys.workoutSummary.finalize({
        review: revYesterday.review,
        metadata: {
          title: 'Pull Day',
          notes: '',
          privacy: 'PRIVATE',
        },
      });

      sys.clock.value = '2026-09-05T08:00:00.000Z';
      const wTodayFinished = await sys.training.start('Push Day');
      await sys.training.addExercise(wTodayFinished.id, ex.id);
      const setTodayFin = (await sys.training.state()).sets.find(
        (s) => s.completedAt === null,
      )!;
      await sys.training.updateSet(setTodayFin.id, { weightKg: 100, reps: 5 });
      await sys.training.completeSet(setTodayFin.id, true);
      sys.clock.value = '2026-09-05T09:00:00.000Z';
      const revToday = await sys.workoutSummary.review(wTodayFinished.id);
      await sys.workoutSummary.finalize({
        review: revToday.review,
        metadata: {
          title: 'Push Day',
          notes: '',
          privacy: 'PRIVATE',
        },
      });

      // 5. Start an ACTIVE workout with 2 sets (1 completed, 1 pending) + 90s active rest timer
      sys.clock.value = '2026-09-05T12:00:00.000Z';
      const activeWorkout = await sys.training.start('Leg Session');
      const we = await sys.training.addExercise(activeWorkout.id, ex.id);
      await sys.training.addSet(we.id);
      const activeSets = (await sys.training.state()).sets.filter(
        (s) => s.workoutExerciseId === we.id && !s.deletedAt,
      );
      await sys.training.updateSet(activeSets[0]!.id, {
        weightKg: 110,
        reps: 5,
      });
      await sys.training.completeSet(activeSets[0]!.id, true);
      await sys.restTimer.command({
        requestId: randomUUID(),
        workoutId: activeWorkout.id,
        action: { type: 'START', seconds: 90 },
      });
      // Advance 15 seconds so 75s remain on rest timer
      sys.clock.value = '2026-09-05T12:00:15.000Z';

      const watch = await buildWatchSyncSnapshot(
        sys.repo,
        sys.ownerId,
        diaryDate,
      );
      expect(watch.schemaVersion).toBe(1);
      expect(watch.diaryDate).toBe(diaryDate);
      expect(watch.activeWorkout).toMatchObject({
        workoutId: activeWorkout.id,
        title: 'Leg Session',
        completedSets: 1,
        totalSets: 2,
        currentExerciseName: 'Barbell Squat',
        restTimer: {
          active: true,
          remainingSeconds: 75,
        },
      });
      expect(watch.nutrition).toEqual({
        consumedCalories: 750,
        targetCalories: 2400,
        remainingCalories: 1650,
        consumedProteinG: 62,
        targetProteinG: 180,
        remainingProteinG: 118,
      });
      expect(watch.hydration).toEqual({
        consumedMl: 750,
        goalMl: 2500,
        remainingMl: 1750,
      });
      expect(watch.activity.steps).toBe(7250);

      const widgets = await buildWidgetSnapshots(
        sys.repo,
        sys.ownerId,
        diaryDate,
      );
      expect(widgets.schemaVersion).toBe(1);
      expect(widgets.list).toHaveLength(4);
      expect(widgets.widgets.CALORIES_MACROS).toMatchObject({
        kind: 'CALORIES_MACROS',
        consumedCalories: 750,
        targetCalories: 2400,
        remainingCalories: 1650,
        proteinG: 62,
        targetProteinG: 180,
        carbsG: 80,
        fatG: 20,
      });
      expect(widgets.widgets.HYDRATION).toMatchObject({
        kind: 'HYDRATION',
        consumedMl: 750,
        goalMl: 2500,
        remainingMl: 1750,
      });
      expect(widgets.widgets.WORKOUT_STREAK).toMatchObject({
        kind: 'WORKOUT_STREAK',
        currentTrainingStreakDays: 2,
        longestTrainingStreakDays: 2,
        currentLoggingStreakDays: 1,
        hasActiveWorkout: true,
        workoutsThisWeek: 2,
      });
      expect(widgets.widgets.QUICK_LOG_ACTIONS.kind).toBe('QUICK_LOG_ACTIONS');
      expect(widgets.widgets.QUICK_LOG_ACTIONS.actions[0]).toMatchObject({
        id: 'RESUME_WORKOUT',
        route: 'train',
      });
      expect(
        widgets.widgets.QUICK_LOG_ACTIONS.actions.map((a) => a.id),
      ).toEqual(['RESUME_WORKOUT', 'LOG_FOOD', 'SCAN_BARCODE', 'LOG_WATER']);
    } finally {
      sys.close();
    }
  });

  it('persists health_connections, synced activities/steps, and activity_adjustments across SQLite disk reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-integrations-'));
    const dbPath = join(dir, 'integrations.sqlite');
    const ownerId = randomUUID();

    try {
      const first = await setup(dbPath, ownerId);
      try {
        await connectIntegration(first.db, first.repo, ownerId, {
          provider: 'STRAVA',
          scopes: ['activity:read'],
          externalAccountLabel: 'Strava Runner',
        });

        const mockApple = createMockHealthAdapter('APPLE_HEALTH', {
          workouts: [
            {
              externalEventId: 'hk-disk-001',
              diaryDate: '2026-09-05',
              activityType: 'CYCLING',
              label: 'Outdoor Ride',
              durationMinutes: 45,
              distanceMeters: 16_000,
              caloriesEstimated: 410,
              startedAt: '2026-09-05T08:00:00.000Z',
              endedAt: '2026-09-05T08:45:00.000Z',
            },
          ],
          steps: 11200,
        });

        await syncHealthPlatformData(first.db, first.repo, ownerId, {
          adapter: mockApple,
          diaryDate: '2026-09-05',
          exerciseCalorieMode: 'PERCENTAGE',
          exerciseCaloriePercent: 50,
        });
      } finally {
        first.close();
      }

      // Reopen fresh connection against the same SQLite file on disk
      const reopened = await setup(dbPath, ownerId);
      try {
        const connections = await listHealthConnections(reopened.repo, ownerId);
        expect(connections.map((c) => c.provider)).toEqual([
          'APPLE_HEALTH',
          'STRAVA',
        ]);
        expect(
          connections.every((c) => c.shareNutritionDefault === false),
        ).toBe(true);
        expect(connections[0]?.lastSyncedAt).toBe('2026-09-05T12:00:00.000Z');
        expect(connections[1]?.externalAccountLabel).toBe('Strava Runner');

        const adjustments = await listActivityAdjustments(
          reopened.repo,
          ownerId,
          '2026-09-05',
        );
        expect(adjustments).toHaveLength(1);
        expect(adjustments[0]).toMatchObject({
          source: 'APPLE_HEALTH',
          rawCalories: 410,
          deduplicatedCalories: 410,
          appliedBonusCalories: 205,
        });

        const watch = await buildWatchSyncSnapshot(
          reopened.repo,
          reopened.ownerId,
          '2026-09-05',
        );
        expect(watch.activity.steps).toBe(11200);
        expect(watch.activity.deduplicatedExerciseCalories).toBe(410);
      } finally {
        reopened.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('uses custom user baseCalories and unified steps:<date> externalEventId in syncHealthPlatformData (P1-16)', async () => {
    const sys = await setup();
    try {
      const adapter = createMockHealthAdapter('APPLE_HEALTH', {
        workouts: [
          {
            externalEventId: 'hk-custom-cal-1',
            diaryDate: '2026-09-05',
            activityType: 'RUNNING',
            label: 'Morning Run',
            durationMinutes: 40,
            caloriesEstimated: 400,
          },
        ],
        steps: 8500,
      });

      const res = await syncHealthPlatformData(sys.db, sys.repo, sys.ownerId, {
        adapter,
        diaryDate: '2026-09-05',
        baseCalories: 2650,
        exerciseCalorieMode: 'PERCENTAGE',
        exerciseCaloriePercent: 50,
      });

      expect(res.status).toBe('OK');
      expect(res.stepEntry?.externalEventId).toBe('steps:2026-09-05');
      expect(res.appliedBonusCalories).toBe(200);
    } finally {
      sys.close();
    }
  });

  it('preserves workout streak and Yesterday state across midnight rollover, exposes wrist quick actions, and filters CompanionSync keys (P1-17, P3-11)', async () => {
    const sys = await setup();
    try {
      const diaryDate = '2026-09-05';
      const ex = await sys.training.createExercise(exerciseInput);
      sys.clock.value = '2026-09-05T10:00:00.000Z';
      const w = await sys.training.start('Late Push');
      await sys.training.addExercise(w.id, ex.id);
      const set = (await sys.training.state()).sets[0]!;
      await sys.training.updateSet(set.id, { weightKg: 80, reps: 8 });
      await sys.training.completeSet(set.id, true);
      await sys.training.finish(w.id);

      const watch = await buildWatchSyncSnapshot(
        sys.repo,
        sys.ownerId,
        diaryDate,
      );
      const widgets = await buildWidgetSnapshots(
        sys.repo,
        sys.ownerId,
        diaryDate,
      );

      expect(watch.quickActions).toEqual({
        addWater250DeepLink: 'gymtrack://water/add?ml=250',
        restTimerDeepLink: 'gymtrack://train?action=rest',
        trainDeepLink: 'gymtrack://train',
      });
      expect(widgets.widgets.WORKOUT_STREAK.validThroughDate).toBe(
        '2026-09-06',
      );

      // At 00:01 the next day (2026-09-06), display transitions cleanly to Yesterday ("Hier") while preserving the streak
      const afterMidnightFr = resolveCompanionDisplayState(
        watch,
        widgets.widgets.WORKOUT_STREAK,
        '2026-09-06',
        'fr',
      );
      expect(afterMidnightFr).toMatchObject({
        freshness: 'YESTERDAY',
        dayBadge: 'Hier',
        preservesStreak: true,
        preservesDailyMetrics: true,
        streakDays: 1,
      });

      const afterMidnightEn = resolveCompanionDisplayState(
        watch,
        widgets.widgets.WORKOUT_STREAK,
        '2026-09-06',
        'en',
      );
      expect(afterMidnightEn.dayBadge).toBe('Yesterday');

      // CompanionSync debounce & relevant query filtering
      expect(COMPANION_SYNC_DEBOUNCE_MS).toBe(1500);
      expect(isCompanionRelevantQueryKey(['training'])).toBe(true);
      expect(isCompanionRelevantQueryKey(['today', sys.ownerId])).toBe(true);
      expect(isCompanionRelevantQueryKey(['water', sys.ownerId])).toBe(true);
      expect(
        isCompanionRelevantQueryKey(['exerciseLibrary', sys.ownerId]),
      ).toBe(false);
      expect(isCompanionRelevantQueryKey(['exerciseMediaBatch'])).toBe(false);
      expect(isCompanionRelevantQueryKey(['social-feed'])).toBe(false);
    } finally {
      sys.close();
    }
  });
});
