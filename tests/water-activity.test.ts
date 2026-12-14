import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  activitiesAndStepsToExerciseEntries,
  estimateCardioCalories,
  phoneStepsEventId,
  selectedStepEntries,
} from '../src/features/health/activity';
import {
  computeFastingProgress,
  FASTING_PROTOCOL_PRESETS,
  formatFastingDuration,
  resolveFastingProtocolHours,
} from '../src/features/health/fasting';
import {
  DEFAULT_WATER_PREFS,
  fluidOzToMl,
  formatWaterAmount,
  litersToMl,
  mlToFluidOz,
  mlToLiters,
} from '../src/features/health/water';
import {
  deleteActivity,
  deleteStepEntry,
  getDayActivitySummary,
  listActivitiesInRange,
  listDayActivities,
  listDaySteps,
  logActivity,
  logSteps,
  updateActivity,
} from '../src/services/activity';
import {
  cancelFast,
  endFast,
  getActiveFast,
  getFastingPlan,
  listFastingHistory,
  saveFastingPlan,
  startFast,
} from '../src/services/fasting';
import {
  deleteWaterLog,
  getDayWater,
  getWaterHistory,
  getWaterPrefs,
  logWater,
  saveWaterPrefs,
  waterPrefsSettingKey,
} from '../src/services/water';
import { DomainError } from '../src/utils/errors';
import { setup } from './helpers/database';

function expectDomainError(fn: () => unknown, code: DomainError['code']): void {
  try {
    fn();
    expect.unreachable(`Expected DomainError(${code})`);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(code);
  }
}

async function expectAsyncDomainError(
  promise: Promise<unknown>,
  code: DomainError['code'],
): Promise<void> {
  try {
    await promise;
    expect.unreachable(`Expected DomainError(${code})`);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(code);
  }
}

describe('Water module (§96–§97)', () => {
  it('performs lossless ml/L/oz conversions and formats amounts cleanly', () => {
    expect(mlToLiters(2500)).toBe(2.5);
    expect(litersToMl(2.5)).toBe(2500);
    expect(litersToMl(mlToLiters(333.75))).toBeCloseTo(333.75, 10);

    const oz = mlToFluidOz(500);
    expect(oz).toBeCloseTo(16.907, 3);
    expect(fluidOzToMl(oz)).toBeCloseTo(500, 10);

    expect(formatWaterAmount(250, 'ml')).toBe('250 ml');
    expect(formatWaterAmount(1500, 'L')).toBe('1.5 L');
    expect(formatWaterAmount(500, 'oz')).toBe('16.9 oz');

    expectDomainError(() => mlToLiters(-10), 'INVALID_WATER_AMOUNT');
    expectDomainError(() => fluidOzToMl(Number.NaN), 'INVALID_WATER_AMOUNT');
  });

  it('persists water prefs, logs water with validation & idempotency, summarizes day & history, and survives SQLite reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-water-'));
    const dbPath = join(dir, 'water.db');
    const ownerId = randomUUID();
    let activeDb: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      const s1 = await setup(dbPath, ownerId);
      activeDb = s1;

      // Default prefs
      const initialPrefs = await getWaterPrefs(s1.db, ownerId);
      expect(initialPrefs).toEqual(DEFAULT_WATER_PREFS);

      // Save custom prefs under `water-prefs:<ownerId>`
      const savedPrefs = await saveWaterPrefs(s1.db, ownerId, {
        dailyGoalMl: 2000,
        preferredUnit: 'L',
        quickPresetsMl: [250, 500, 1000],
      });
      expect(savedPrefs.dailyGoalMl).toBe(2000);
      expect(savedPrefs.preferredUnit).toBe('L');

      const rawSetting = await s1.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [waterPrefsSettingKey(ownerId)],
      );
      expect(rawSetting).not.toBeNull();

      // Validation guards
      await expectAsyncDomainError(
        logWater(s1.db, s1.repo, ownerId, {
          diaryDate: '2026-09-05',
          amountMl: 0,
        }),
        'INVALID_WATER_AMOUNT',
      );
      await expectAsyncDomainError(
        logWater(s1.db, s1.repo, ownerId, {
          diaryDate: '2026-09-05',
          amountMl: 20001,
        }),
        'INVALID_WATER_AMOUNT',
      );
      await expectAsyncDomainError(
        logWater(s1.db, s1.repo, randomUUID(), {
          diaryDate: '2026-09-05',
          amountMl: 500,
        }),
        'NOT_FOUND',
      );

      // Idempotent logging with requestId
      const first = await logWater(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-05',
        amountMl: 750,
        note: 'Morning bottle',
        requestId: 'req-water-1',
      });
      const replay = await logWater(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-05',
        amountMl: 750,
        requestId: 'req-water-1',
      });
      expect(replay.id).toBe(first.id);

      s1.clock.value = '2026-09-05T14:00:00.000Z';
      const second = await logWater(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-05',
        amountMl: 1250,
      });
      s1.clock.value = '2026-09-05T15:00:00.000Z';
      const toDelete = await logWater(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-05',
        amountMl: 300,
      });
      await deleteWaterLog(s1.repo, ownerId, toDelete.id);
      await expectAsyncDomainError(
        deleteWaterLog(s1.repo, ownerId, toDelete.id),
        'NOT_FOUND',
      );

      // Another day below goal
      await logWater(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-06',
        amountMl: 1000,
      });

      const day5 = await getDayWater(s1.db, s1.repo, ownerId, '2026-09-05');
      expect(day5.totalMl).toBe(2000);
      expect(day5.goalMl).toBe(2000);
      expect(day5.remainingMl).toBe(0);
      expect(day5.percent).toBe(100);
      expect(day5.goalMet).toBe(true);
      expect(day5.logs.map((l) => l.id)).toEqual([first.id, second.id]);

      const history = await getWaterHistory(
        s1.db,
        s1.repo,
        ownerId,
        '2026-09-05',
        '2026-09-07',
      );
      expect(history.days).toHaveLength(3);
      expect(history.totalMl).toBe(3000);
      expect(history.averageMl).toBe(1000);
      expect(history.daysGoalMet).toBe(1);
      expect(history.daysLogged).toBe(2);

      // Close and reopen SQLite DB to verify durable persistence
      s1.close();
      activeDb = undefined;
      const s2 = await setup(dbPath, ownerId);
      activeDb = s2;
      const reloadedPrefs = await getWaterPrefs(s2.db, ownerId);
      expect(reloadedPrefs.dailyGoalMl).toBe(2000);
      expect(reloadedPrefs.preferredUnit).toBe('L');

      const reloadedDay5 = await getDayWater(
        s2.db,
        s2.repo,
        ownerId,
        '2026-09-05',
      );
      expect(reloadedDay5.totalMl).toBe(2000);
      expect(reloadedDay5.logs).toHaveLength(2);
      s2.close();
      activeDb = undefined;
    } finally {
      activeDb?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Activity, Cardio, Steps & Calorie Adjustment (§98–§101)', () => {
  it('computes conservative MET estimates clearly labeled as estimates and never fabricates step calories', () => {
    const runEstimate = estimateCardioCalories('RUNNING', 30, 80);
    expect(runEstimate.met).toBe(8.3);
    expect(runEstimate.caloriesEstimated).toBe(332);
    expect(runEstimate.isEstimate).toBe(true);
    expect(runEstimate.isMedicalAdvice).toBe(false);
    expect(runEstimate.usedDefaultWeight).toBe(false);

    const walkDefault = estimateCardioCalories('WALKING', 60);
    expect(walkDefault.weightKg).toBe(70);
    expect(walkDefault.caloriesEstimated).toBe(245);
    expect(walkDefault.usedDefaultWeight).toBe(true);

    expectDomainError(
      () => estimateCardioCalories('RUNNING', 0, 75),
      'INVALID_ACTIVITY',
    );
    expectDomainError(
      () => estimateCardioCalories('RUNNING', 30, 5),
      'INVALID_ACTIVITY',
    );
  });

  it('supports activity & step CRUD, step upsert deduplication, anti-double-counting across workout/watch/manual sources, and calorie adjustment modes', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-activity-'));
    const dbPath = join(dir, 'activity.db');
    const ownerId = randomUUID();
    let activeDb: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      const s1 = await setup(dbPath, ownerId);
      activeDb = s1;

      // Log strength workout in `workouts` table with calories (10:00 - 11:00)
      s1.clock.value = '2026-09-05T10:00:00.000Z';
      const workout = await s1.training.start('Upper Strength');
      await s1.repo.db.transaction(async (tx) => {
        const current = await s1.repo.get('workouts', workout.id, tx);
        await s1.repo.save(
          'workouts',
          {
            ...current,
            status: 'FINISHED',
            finishedAt: '2026-09-05T11:00:00.000Z',
            caloriesKcal: 360,
          },
          tx,
        );
      });

      // Overlapping WATCH activity during the exact same window (10:05 - 10:55) -> must be deduplicated in favor of WORKOUT_LOG
      const watchOverlap = await logActivity(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-05',
        activityType: 'OTHER',
        label: 'Watch Strength Auto-Detect',
        durationMinutes: 50,
        caloriesEstimated: 390,
        source: 'WATCH',
        externalEventId: 'watch-evt-1',
        startedAt: '2026-09-05T10:05:00.000Z',
        endedAt: '2026-09-05T10:55:00.000Z',
      });

      // Distinct evening run (18:00 - 18:30)
      const eveningRun = await logActivity(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-05',
        activityType: 'RUNNING',
        label: 'Evening 5K',
        durationMinutes: 30,
        distanceMeters: 5000,
        caloriesEstimated: 300,
        source: 'MANUAL_CARDIO',
        startedAt: '2026-09-05T18:00:00.000Z',
        endedAt: '2026-09-05T18:30:00.000Z',
      });

      // Duplicate watch event matching the evening run window (18:00 - 18:30) -> WATCH beats MANUAL_CARDIO
      const watchRun = await logActivity(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-05',
        activityType: 'RUNNING',
        label: 'Watch 5K',
        durationMinutes: 30,
        caloriesEstimated: 320,
        source: 'WATCH',
        externalEventId: 'watch-run-5k',
        startedAt: '2026-09-05T18:00:00.000Z',
        endedAt: '2026-09-05T18:30:00.000Z',
      });

      // Update activity label/duration & test range query
      const updatedRun = await updateActivity(s1.repo, ownerId, eveningRun.id, {
        label: 'Evening 5K Tempo',
      });
      expect(updatedRun.label).toBe('Evening 5K Tempo');

      // Wearable activity without calories must NOT fabricate calories
      const wearableNoCals = await logActivity(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-06',
        activityType: 'WALKING',
        label: 'Strava Walk',
        durationMinutes: 20,
        source: 'STRAVA',
      });
      expect(wearableNoCals.caloriesEstimated).toBe(0);

      const rangeActivities = await listActivitiesInRange(
        s1.repo,
        ownerId,
        '2026-09-05',
        '2026-09-06',
      );
      expect(rangeActivities).toHaveLength(4);

      // Step validation & upsert deduplication
      await expectAsyncDomainError(
        logSteps(s1.db, s1.repo, ownerId, {
          diaryDate: '2026-09-05',
          steps: -5,
        }),
        'INVALID_STEPS',
      );
      await expectAsyncDomainError(
        logSteps(s1.db, s1.repo, ownerId, {
          diaryDate: '2026-09-05',
          steps: 1234.5,
        }),
        'INVALID_STEPS',
      );
      await expectAsyncDomainError(
        logSteps(s1.db, s1.repo, ownerId, {
          diaryDate: '2026-09-05',
          steps: 250001,
        }),
        'INVALID_STEPS',
      );

      const step1 = await logSteps(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-05',
        steps: 6000,
        source: 'MANUAL_CARDIO',
      });
      const step1Updated = await logSteps(s1.db, s1.repo, ownerId, {
        diaryDate: '2026-09-05',
        steps: 9200,
        source: 'MANUAL_CARDIO',
      });
      // Upserted same row in place (same id, revision incremented)
      expect(step1Updated.id).toBe(step1.id);
      expect(step1Updated.revision).toBe(2);
      expect(step1Updated.steps).toBe(9200);
      expect(step1Updated.caloriesEstimated).toBeUndefined();

      // Bridge must not fabricate calories for steps without caloriesEstimated
      const bridged = activitiesAndStepsToExerciseEntries(
        await listDayActivities(s1.repo, ownerId, '2026-09-05'),
        await listDaySteps(s1.repo, ownerId, '2026-09-05'),
      );
      expect(bridged.find((e) => e.id === step1.id)).toBeUndefined();

      // Summary with OFF mode:
      // Accepted: workout (360) + watchRun (320) = 680 kcal
      // Deduplicated: watchOverlap (390) + eveningRun (300)
      // Raw: 360 + 390 + 300 + 320 = 1370 kcal
      const summaryOff = await getDayActivitySummary(
        s1.repo,
        ownerId,
        '2026-09-05',
        { exerciseCalorieMode: 'OFF' },
      );
      expect(summaryOff.totalSteps).toBe(9200);
      expect(summaryOff.activeMinutes).toBe(110);
      expect(summaryOff.totalRawCalories).toBe(1370);
      expect(summaryOff.deduplicatedExerciseCalories).toBe(680);
      expect(summaryOff.calorieAdjustmentBonus).toBe(0);
      expect(summaryOff.deduplicatedEntries).toHaveLength(2);
      expect(summaryOff.deduplicatedEntries.map((e) => e.id).sort()).toEqual(
        [eveningRun.id, watchOverlap.id].sort(),
      );

      // ADD_TO_GOAL mode: 100% of 680 = +680 kcal
      const summaryFull = await getDayActivitySummary(
        s1.repo,
        ownerId,
        '2026-09-05',
        { exerciseCalorieMode: 'ADD_TO_GOAL' },
      );
      expect(summaryFull.calorieAdjustmentBonus).toBe(680);

      // PERCENTAGE mode: 50% of 680 = +340 kcal
      const summaryHalf = await getDayActivitySummary(
        s1.repo,
        ownerId,
        '2026-09-05',
        { exerciseCalorieMode: 'PERCENTAGE', exerciseCaloriePercent: 50 },
      );
      expect(summaryHalf.calorieAdjustmentBonus).toBe(340);

      // Soft delete one activity & step entry, then reopen DB
      await deleteActivity(s1.repo, ownerId, watchRun.id);
      await deleteStepEntry(s1.repo, ownerId, step1.id);

      s1.close();
      activeDb = undefined;
      const s2 = await setup(dbPath, ownerId);
      activeDb = s2;
      const reloadedActivities = await listDayActivities(
        s2.repo,
        ownerId,
        '2026-09-05',
      );
      expect(reloadedActivities).toHaveLength(2);
      expect(await listDaySteps(s2.repo, ownerId, '2026-09-05')).toHaveLength(
        0,
      );
      s2.close();
      activeDb = undefined;
    } finally {
      activeDb?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('unifies phone step externalEventId to steps:<date> and NEVER overwrites positive manual steps with 0 (P1-16)', () => {
    const ownerId = randomUUID();
    const date = '2026-09-05';
    expect(phoneStepsEventId('APPLE_HEALTH', date)).toBe('steps:2026-09-05');
    expect(phoneStepsEventId('HEALTH_CONNECT', date)).toBe('steps:2026-09-05');

    const manual = {
      id: randomUUID(),
      ownerId,
      revision: 1,
      createdAt: '2026-09-05T08:00:00.000Z',
      updatedAt: '2026-09-05T08:00:00.000Z',
      diaryDate: date,
      steps: 8500,
      source: 'MANUAL_CARDIO' as const,
      deletedAt: null,
    };
    const zeroPhone = {
      id: randomUUID(),
      ownerId,
      revision: 1,
      createdAt: '2026-09-05T09:00:00.000Z',
      updatedAt: '2026-09-05T09:00:00.000Z',
      diaryDate: date,
      steps: 0,
      source: 'APPLE_HEALTH' as const,
      externalEventId: 'steps:2026-09-05',
      deletedAt: null,
    };

    // 0-step phone sync MUST NOT wipe out positive manual steps
    expect(selectedStepEntries([manual, zeroPhone])).toEqual([manual]);

    // When there is NO manual positive entry, 0-step phone reading is kept
    expect(selectedStepEntries([zeroPhone])).toEqual([zeroPhone]);

    // When phone sync reports positive steps, phone aggregate takes precedence
    const positivePhone = { ...zeroPhone, steps: 9320 };
    expect(selectedStepEntries([manual, positivePhone])).toEqual([
      positivePhone,
    ]);
  });
});

describe('Intermittent Fasting (§102, optional, non-medical)', () => {
  it('validates presets and computes accurate non-medical fasting progress', () => {
    expect(FASTING_PROTOCOL_PRESETS['16_8']).toEqual({
      protocol: '16_8',
      label: '16:8',
      fastingHours: 16,
      eatingHours: 8,
    });
    expect(resolveFastingProtocolHours('18_6')).toEqual({
      fastingHours: 18,
      eatingHours: 6,
    });
    expect(resolveFastingProtocolHours('CUSTOM', 15, 9)).toEqual({
      fastingHours: 15,
      eatingHours: 9,
    });
    expectDomainError(
      () => resolveFastingProtocolHours('CUSTOM', 20, 6),
      'INVALID_FASTING_PLAN',
    );
    expect(formatFastingDuration(95)).toBe('1h 35m');

    const log = {
      id: randomUUID(),
      ownerId: randomUUID(),
      revision: 1,
      createdAt: '2026-09-05T12:00:00.000Z',
      updatedAt: '2026-09-05T12:00:00.000Z',
      planId: null,
      startedAt: '2026-09-05T12:00:00.000Z',
      targetEndAt: '2026-09-06T04:00:00.000Z',
      endedAt: null,
      status: 'ACTIVE' as const,
      deletedAt: null,
    };

    const halfway = computeFastingProgress(log, '2026-09-05T20:00:00.000Z');
    expect(halfway).toEqual({
      elapsedMinutes: 480,
      remainingMinutes: 480,
      targetMinutes: 960,
      percent: 50,
      isTargetReached: false,
      isMedicalAdvice: false,
    });

    const reached = computeFastingProgress(log, '2026-09-06T06:00:00.000Z');
    expect(reached.elapsedMinutes).toBe(1080);
    expect(reached.remainingMinutes).toBe(0);
    expect(reached.percent).toBe(100);
    expect(reached.isTargetReached).toBe(true);
    expect(reached.isMedicalAdvice).toBe(false);
  });

  it('requires non-medical acknowledgment to enable plan, enforces single active fast via guard + SQLite unique index, supports complete/cancel, and persists across reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-fasting-'));
    const dbPath = join(dir, 'fasting.db');
    const ownerId = randomUUID();
    let activeDb: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      const s1 = await setup(dbPath, ownerId);
      activeDb = s1;

      // Enabling without nonMedicalAcknowledged must fail
      await expectAsyncDomainError(
        saveFastingPlan(s1.db, s1.repo, ownerId, {
          protocol: '16_8',
          enabled: true,
          nonMedicalAcknowledged: false,
        }),
        'INVALID_FASTING_PLAN',
      );

      // Disabled plan without acknowledgment is allowed
      const disabledPlan = await saveFastingPlan(s1.db, s1.repo, ownerId, {
        protocol: '14_10',
        enabled: false,
        nonMedicalAcknowledged: false,
      });
      expect(disabledPlan.enabled).toBe(false);

      // Enabled plan with nonMedicalAcknowledged succeeds and updates existing plan
      const plan = await saveFastingPlan(s1.db, s1.repo, ownerId, {
        protocol: '18_6',
        enabled: true,
        nonMedicalAcknowledged: true,
      });
      expect(plan.id).toBe(disabledPlan.id);
      expect(plan.protocol).toBe('18_6');
      expect(plan.fastingHours).toBe(18);
      expect(plan.eatingHours).toBe(6);

      // Start first fast (inherits 18h from plan)
      s1.clock.value = '2026-09-05T12:00:00.000Z';
      const active1 = await startFast(s1.db, s1.repo, ownerId);
      expect(active1.planId).toBe(plan.id);
      expect(active1.status).toBe('ACTIVE');
      expect(active1.targetEndAt).toBe('2026-09-06T06:00:00.000Z');

      // Second concurrent fast rejected by service guard
      await expectAsyncDomainError(
        startFast(s1.db, s1.repo, ownerId),
        'ACTIVE_FAST_EXISTS',
      );

      // Direct SQLite unique partial index `one_active_fast` also blocks duplicate active rows
      const duplicatePayload = JSON.stringify({
        ...s1.repo.base(),
        planId: null,
        startedAt: '2026-09-05T13:00:00.000Z',
        targetEndAt: '2026-09-06T05:00:00.000Z',
        endedAt: null,
        status: 'ACTIVE',
        deletedAt: null,
      });
      await expect(
        s1.db.run(
          'INSERT INTO fasting_logs(id, owner_id, revision, payload, updated_at) VALUES (?,?,?,?,?)',
          [
            randomUUID(),
            ownerId,
            1,
            duplicatePayload,
            '2026-09-05T13:00:00.000Z',
          ],
        ),
      ).rejects.toThrow(/UNIQUE/i);

      // Complete first fast
      s1.clock.value = '2026-09-06T06:00:00.000Z';
      const completed = await endFast(s1.repo, ownerId, active1.id);
      expect(completed.status).toBe('COMPLETED');
      expect(completed.endedAt).toBe('2026-09-06T06:00:00.000Z');
      expect(await getActiveFast(s1.repo, ownerId)).toBeNull();

      // Completing again fails with CONFLICT; unknown ID fails with FAST_NOT_FOUND
      await expectAsyncDomainError(
        endFast(s1.repo, ownerId, active1.id),
        'CONFLICT',
      );
      await expectAsyncDomainError(
        endFast(s1.repo, ownerId, randomUUID()),
        'FAST_NOT_FOUND',
      );

      // Start second fast and cancel it
      s1.clock.value = '2026-09-06T14:00:00.000Z';
      const active2 = await startFast(s1.db, s1.repo, ownerId, {
        targetHours: 16,
      });
      s1.clock.value = '2026-09-06T18:00:00.000Z';
      const cancelled = await cancelFast(s1.repo, ownerId, active2.id);
      expect(cancelled.status).toBe('CANCELLED');

      // Start third fast and keep it active across DB reopen
      s1.clock.value = '2026-09-07T12:00:00.000Z';
      const active3 = await startFast(s1.db, s1.repo, ownerId);

      s1.close();
      activeDb = undefined;
      const s2 = await setup(dbPath, ownerId);
      activeDb = s2;

      const reloadedPlan = await getFastingPlan(s2.repo, ownerId);
      expect(reloadedPlan?.protocol).toBe('18_6');
      expect(reloadedPlan?.nonMedicalAcknowledged).toBe(true);

      const reloadedActive = await getActiveFast(s2.repo, ownerId);
      expect(reloadedActive?.id).toBe(active3.id);

      const history = await listFastingHistory(s2.repo, ownerId);
      expect(history.map((h) => h.status)).toEqual([
        'ACTIVE',
        'CANCELLED',
        'COMPLETED',
      ]);

      const completedOnly = await listFastingHistory(s2.repo, ownerId, {
        includeActive: false,
      });
      expect(completedOnly).toHaveLength(2);
      s2.close();
      activeDb = undefined;
    } finally {
      activeDb?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
