import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  cmToInches,
  computeWeightTrend,
  DEFAULT_MEASUREMENT_TYPES,
  inchesToCm,
  kgToLb,
  lbToKg,
} from '../src/features/progress/body';
import {
  buildFoodGroupInsights,
  buildProgressOverview,
  buildWeeklyDigest,
  computeStreakFromDates,
  computeUserStreaks,
} from '../src/features/progress/overview';
import {
  archiveMeasurementType,
  createMeasurementType,
  deleteMeasurement,
  deleteWeight,
  ensureDefaultMeasurementTypes,
  listMeasurementHistory,
  listMeasurementTypes,
  listWeightHistory,
  logMeasurement,
  logWeight,
  measurementTypesSeedReceiptKey,
} from '../src/services/bodyMetrics';
import {
  completeDay,
  getDayCompletion,
  listDayCompletions,
  reopenDay,
} from '../src/services/dailyCompletion';
import {
  getLoggingReminderPrefs,
  isTimeInQuietHours,
  LoggingReminderService,
  loggingRemindersSettingKey,
  saveLoggingReminderPrefs,
  syncLoggingReminders,
  type DailyReminderScheduleRequest,
  type ReminderNotificationAdapter,
  type ReminderPermissionStatus,
} from '../src/services/loggingReminders';
import { DomainError } from '../src/utils/errors';
import {
  activityEntryInput,
  exerciseInput,
  nutritionGoalInput,
  setup,
  stepEntryInput,
  waterLogInput,
} from './helpers/database';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('body metrics conversions, weight logging & 7-day moving average (§103)', () => {
  it('performs lossless kg<->lb and cm<->in conversions', () => {
    expect(lbToKg(kgToLb(78.45))).toBeCloseTo(78.45, 10);
    expect(kgToLb(100)).toBeCloseTo(220.4622621849, 6);
    expect(inchesToCm(cmToInches(84.2))).toBeCloseTo(84.2, 10);
    expect(cmToInches(25.4)).toBeCloseTo(10, 10);
  });

  it('logs weights in kg and lb canonically, computes 7d rolling average, slices periods, and supports soft delete', async () => {
    const sys = await setup();
    try {
      // Log weights across 10 days including a lb input
      await logWeight(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-08-20',
        weightKg: 82.0,
      });
      await logWeight(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-01',
        weightKg: 80.4,
      });
      await logWeight(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-03',
        weightKg: 80.0,
        bodyFatPercent: 16.5,
      });
      const lbEntry = await logWeight(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-05',
        weightLb: kgToLb(79.6),
        note: 'Morning weigh-in',
      });
      expect(lbEntry.weightKg).toBeCloseTo(79.6, 6);
      expect(lbEntry.note).toBe('Morning weigh-in');

      // Validation rejects out-of-range weights & body fat
      await expect(
        logWeight(sys.db, sys.repo, sys.ownerId, {
          diaryDate: '2026-09-05',
          weightKg: 5,
        }),
      ).rejects.toThrow(new DomainError('INVALID_WEIGHT'));
      await expect(
        logWeight(sys.db, sys.repo, sys.ownerId, {
          diaryDate: '2026-09-05',
          weightKg: 75,
          bodyFatPercent: 90,
        }),
      ).rejects.toThrow(new DomainError('INVALID_WEIGHT'));

      const history = await listWeightHistory(sys.repo, sys.ownerId);
      expect(history).toHaveLength(4);
      expect(history[0]!.diaryDate).toBe('2026-09-05');

      const trend7d = computeWeightTrend(history, {
        period: '7D',
        referenceDate: '2026-09-05',
      });
      // 7D window: 2026-08-30 .. 2026-09-05 -> 3 entries: 80.4, 80.0, 79.6
      expect(trend7d.points).toHaveLength(3);
      expect(trend7d.latestKg).toBeCloseTo(79.6, 4);
      expect(trend7d.minKg).toBeCloseTo(79.6, 4);
      expect(trend7d.maxKg).toBeCloseTo(80.4, 4);
      expect(trend7d.deltaKg).toBeCloseTo(-0.8, 4);
      // 7-day moving average on 2026-09-05 = (80.4 + 80.0 + 79.6) / 3 = 80.0
      expect(trend7d.latestMovingAverage7dKg).toBeCloseTo(80.0, 4);

      const trend30d = computeWeightTrend(history, {
        period: '30D',
        referenceDate: '2026-09-05',
      });
      expect(trend30d.points).toHaveLength(4);
      expect(trend30d.deltaKg).toBeCloseTo(-2.4, 4);

      // Soft delete removes entry from history and trend
      await deleteWeight(sys.repo, sys.ownerId, lbEntry.id);
      const afterDelete = await listWeightHistory(sys.repo, sys.ownerId);
      expect(afterDelete).toHaveLength(3);
      expect(afterDelete[0]!.diaryDate).toBe('2026-09-03');
    } finally {
      sys.close();
    }
  });
});

describe('body measurement types & entries (§104)', () => {
  it('idempotently seeds 9 default types with receipt, allows unlimited custom types, archiving, and logging', async () => {
    const sys = await setup();
    try {
      const seededFirst = await ensureDefaultMeasurementTypes(
        sys.db,
        sys.repo,
        sys.ownerId,
        'en',
      );
      expect(seededFirst).toHaveLength(DEFAULT_MEASUREMENT_TYPES.length);
      expect(seededFirst.map((t) => t.key)).toEqual([
        'waist',
        'chest',
        'hips',
        'left_arm',
        'right_arm',
        'left_thigh',
        'right_thigh',
        'neck',
        'body_fat',
      ]);

      // Verify exact receipt key in local_settings
      const receipt = await sys.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [measurementTypesSeedReceiptKey(sys.ownerId)],
      );
      expect(receipt).not.toBeNull();

      // Repeated & concurrent calls remain strictly idempotent
      const [second, third] = await Promise.all([
        ensureDefaultMeasurementTypes(sys.db, sys.repo, sys.ownerId, 'en'),
        ensureDefaultMeasurementTypes(sys.db, sys.repo, sys.ownerId, 'fr'),
      ]);
      expect(second).toHaveLength(9);
      expect(third).toHaveLength(9);

      // Unlimited custom measurement types
      const calfLeft = await createMeasurementType(
        sys.db,
        sys.repo,
        sys.ownerId,
        { label: 'Left Calf', unit: 'cm' },
      );
      const skinfold = await createMeasurementType(
        sys.db,
        sys.repo,
        sys.ownerId,
        { label: 'Abdominal Skinfold', unit: 'mm' },
      );
      expect(calfLeft.isDefault).toBe(false);
      expect(skinfold.unit).toBe('mm');

      // Log canonical & imperial-converted measurements
      const waist = seededFirst.find((t) => t.key === 'waist')!;
      const m1 = await logMeasurement(sys.db, sys.repo, sys.ownerId, {
        measurementTypeId: waist.id,
        diaryDate: '2026-09-01',
        valueCanonical: 84.0,
      });
      const m2 = await logMeasurement(sys.db, sys.repo, sys.ownerId, {
        measurementTypeId: waist.id,
        diaryDate: '2026-09-05',
        valueInches: cmToInches(82.5),
      });
      expect(m2.valueCanonical).toBeCloseTo(82.5, 6);
      expect(m2.unit).toBe('cm');

      const history = await listMeasurementHistory(sys.repo, sys.ownerId, {
        measurementTypeId: waist.id,
      });
      expect(history).toHaveLength(2);
      expect(history[0]!.id).toBe(m2.id);

      // Delete measurement
      await deleteMeasurement(sys.repo, sys.ownerId, m1.id);
      const afterDelete = await listMeasurementHistory(sys.repo, sys.ownerId, {
        measurementTypeId: waist.id,
      });
      expect(afterDelete).toHaveLength(1);

      // Archive hides type by default without deleting its history
      await archiveMeasurementType(sys.repo, sys.ownerId, calfLeft.id);
      const visibleTypes = await listMeasurementTypes(sys.repo, sys.ownerId);
      expect(visibleTypes.some((t) => t.id === calfLeft.id)).toBe(false);
      const allTypes = await listMeasurementTypes(sys.repo, sys.ownerId, {
        includeArchived: true,
      });
      expect(allTypes.some((t) => t.id === calfLeft.id && t.archived)).toBe(
        true,
      );

      // Error handling
      await expect(
        logMeasurement(sys.db, sys.repo, sys.ownerId, {
          measurementTypeId: '00000000-0000-4000-8000-000000009999',
          diaryDate: '2026-09-05',
          valueCanonical: 40,
        }),
      ).rejects.toThrow(new DomainError('MEASUREMENT_TYPE_NOT_FOUND'));
    } finally {
      sys.close();
    }
  });
});

describe('complete day & reopen workflow (§110)', () => {
  it('completes days with non-blocking low-intake warning under 800 kcal, reopens, and re-completes cleanly', async () => {
    const sys = await setup();
    try {
      // Low intake (< 800 kcal) triggers gentle completeness warning without blocking
      const lowResult = await completeDay(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-04',
        totalCalories: 550,
        goalCalories: 2200,
        note: 'Travel day',
      });
      expect(lowResult.lowIntakeWarning).toBe(true);
      expect(lowResult.warningCode).toBe('LOW_CALORIE_COMPLETENESS_CHECK');
      expect(lowResult.completion.status).toBe('COMPLETED');
      expect(lowResult.completion.note).toBe('Travel day');

      // Reopen day
      const reopened = await reopenDay(sys.repo, sys.ownerId, '2026-09-04');
      expect(reopened.status).toBe('REOPENED');
      expect(reopened.id).toBe(lowResult.completion.id);

      // Re-complete same day with normal calories (upserts same active row, no UNIQUE violation)
      const normalResult = await completeDay(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-04',
        totalCalories: 2150,
        goalCalories: 2200,
      });
      expect(normalResult.lowIntakeWarning).toBe(false);
      expect(normalResult.warningCode).toBeUndefined();
      expect(normalResult.completion.id).toBe(lowResult.completion.id);
      expect(normalResult.completion.status).toBe('COMPLETED');

      const fetched = await getDayCompletion(
        sys.repo,
        sys.ownerId,
        '2026-09-04',
      );
      expect(fetched?.totalCalories).toBe(2150);

      const list = await listDayCompletions(sys.repo, sys.ownerId, {
        status: 'COMPLETED',
      });
      expect(list).toHaveLength(1);
    } finally {
      sys.close();
    }
  });
});

describe('local-date streaks without UTC drift (§111)', () => {
  it('handles month boundaries, leap years, year boundaries, yesterday grace, and gaps accurately', () => {
    // Across August -> September boundary
    const monthCross = computeStreakFromDates(
      ['2026-08-29', '2026-08-30', '2026-08-31', '2026-09-01'],
      '2026-09-01',
    );
    expect(monthCross).toEqual({
      current: 4,
      longest: 4,
      lastActiveDate: '2026-09-01',
    });

    // Yesterday grace: today (Sep 2) not logged yet -> streak still active at 4
    const grace = computeStreakFromDates(
      ['2026-08-29', '2026-08-30', '2026-08-31', '2026-09-01'],
      '2026-09-02',
    );
    expect(grace.current).toBe(4);
    expect(grace.longest).toBe(4);

    // Missed a full calendar day (ref Sep 3) -> current resets to 0, longest preserved
    const broken = computeStreakFromDates(
      ['2026-08-29', '2026-08-30', '2026-08-31', '2026-09-01'],
      '2026-09-03',
    );
    expect(broken).toEqual({
      current: 0,
      longest: 4,
      lastActiveDate: '2026-09-01',
    });

    // Leap year Feb 28 -> Feb 29 -> Mar 01
    const leap = computeStreakFromDates(
      ['2024-02-28', '2024-02-29', '2024-03-01'],
      '2024-03-01',
    );
    expect(leap.current).toBe(3);
    expect(leap.longest).toBe(3);

    // Year boundary Dec 30 -> Dec 31 -> Jan 01
    const yearBoundary = computeStreakFromDates(
      ['2025-12-30', '2025-12-31', '2026-01-01'],
      '2026-01-01',
    );
    expect(yearBoundary.current).toBe(3);
  });

  it('computes multi-dimension streaks across logging, training, water goal, and completion', async () => {
    const sys = await setup();
    try {
      // Food logging: 3 consecutive days (Aug 31, Sep 01, Sep 02)
      for (const date of ['2026-08-31', '2026-09-01', '2026-09-02']) {
        await sys.nutrition.quickAdd({
          diaryDate: date,
          meal: 'Lunch',
          name: 'Chicken Bowl',
          nutrients: {
            energy_kcal: { value: 650, unit: 'kcal' },
            protein: { value: 50, unit: 'g' },
            carbohydrates: { value: 60, unit: 'g' },
            fat: { value: 18, unit: 'g' },
          },
        });
      }

      // Training: 2 consecutive finished workouts (Sep 01, Sep 02)
      sys.clock.value = '2026-09-01T12:00:00.000Z';
      const w1 = await sys.training.start('Push');
      await sys.training.finish(w1.id);
      sys.clock.value = '2026-09-02T12:00:00.000Z';
      const w2 = await sys.training.start('Pull');
      await sys.training.finish(w2.id);

      // Water goal (2000 ml): hit on Sep 01 (2200) and Sep 02 (2000), missed on Aug 31 (1200)
      await sys.db.transaction(async (tx) => {
        await sys.repo.save(
          'water_logs',
          waterLogInput(sys.repo, { diaryDate: '2026-08-31', amountMl: 1200 }),
          tx,
        );
        await sys.repo.save(
          'water_logs',
          waterLogInput(sys.repo, { diaryDate: '2026-09-01', amountMl: 2200 }),
          tx,
        );
        await sys.repo.save(
          'water_logs',
          waterLogInput(sys.repo, { diaryDate: '2026-09-02', amountMl: 1000 }),
          tx,
        );
        await sys.repo.save(
          'water_logs',
          waterLogInput(sys.repo, { diaryDate: '2026-09-02', amountMl: 1000 }),
          tx,
        );
      });

      // Daily completions: Sep 01 completed, Sep 02 completed then reopened
      await completeDay(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-01',
        totalCalories: 2100,
      });
      await completeDay(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-02',
        totalCalories: 2050,
      });
      await reopenDay(sys.repo, sys.ownerId, '2026-09-02');

      const streaks = await computeUserStreaks(
        sys.repo,
        sys.ownerId,
        '2026-09-02',
        2000,
      );
      expect(streaks.logging.currentDays).toBe(3);
      expect(streaks.training.currentDays).toBe(2);
      expect(streaks.water.currentDays).toBe(2);
      // Sep 02 was reopened, so latest completed is Sep 01 (yesterday grace -> current 1)
      expect(streaks.completion.currentDays).toBe(1);
      expect(streaks.completion.lastActiveDate).toBe('2026-09-01');
    } finally {
      sys.close();
    }
  });
});

describe('progress overview, weekly digest & neutral food group insights (§107–§109)', () => {
  it('averages recorded daily step totals over the selected inclusive period', async () => {
    const sys = await setup();
    try {
      const referenceDate = '2026-03-31';
      const report = (periodDays: number) =>
        buildProgressOverview(sys.repo, sys.ownerId, {
          referenceDate,
          periodDays,
        });
      expect(await report(30)).not.toHaveProperty('averageStepsPeriod');

      await sys.db.transaction(async (tx) => {
        for (const entry of [
          { diaryDate: '2025-12-31', steps: 20000 },
          { diaryDate: '2026-01-01', steps: 12000 },
          { diaryDate: '2026-03-02', steps: 8000 },
          { diaryDate: '2026-03-25', steps: 1000 },
          { diaryDate: '2026-03-25', steps: 3001 },
          { diaryDate: referenceDate, steps: 10000 },
          { diaryDate: referenceDate, steps: 0, source: 'GARMIN' },
          { diaryDate: '2026-04-01', steps: 20000 },
        ] as const) {
          await sys.repo.save(
            'step_entries',
            stepEntryInput(sys.repo, entry),
            tx,
          );
        }
      });

      // The synced zero supersedes the manual 10,000. March 25 counts once.
      for (const [days, expected] of [
        [1, 0],
        [7, 2001],
        [30, 4000],
        [90, 6000],
      ] as const) {
        expect(await report(days)).toMatchObject({
          averageStepsPeriod: expected,
          averageSteps7d: 2001,
        });
      }
    } finally {
      sys.close();
    }
  });

  it('unifies weight, measurements, training volume, nutrition adherence, water, steps, weekly digest, and neutral food group insights', async () => {
    const sys = await setup();
    try {
      // Nutrition goal
      await sys.db.transaction(async (tx) => {
        await sys.repo.save(
          'nutrition_goals',
          nutritionGoalInput(sys.repo, {
            targetCalories: 2000,
            proteinG: 150,
          }),
          tx,
        );
      });

      // Weight entries
      await logWeight(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-01',
        weightKg: 80.5,
      });
      await logWeight(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-05',
        weightKg: 79.8,
      });

      // Measurement type + 2 entries
      const types = await ensureDefaultMeasurementTypes(
        sys.db,
        sys.repo,
        sys.ownerId,
      );
      const waist = types.find((t) => t.key === 'waist')!;
      await logMeasurement(sys.db, sys.repo, sys.ownerId, {
        measurementTypeId: waist.id,
        diaryDate: '2026-09-01',
        valueCanonical: 85.0,
      });
      await logMeasurement(sys.db, sys.repo, sys.ownerId, {
        measurementTypeId: waist.id,
        diaryDate: '2026-09-05',
        valueCanonical: 84.0,
      });

      // Finished workout with 2 completed working sets (100kg x 5 = 500kg each -> 1000kg volume)
      sys.clock.value = '2026-09-04T12:00:00.000Z';
      const ex = await sys.training.createExercise(exerciseInput);
      const workout = await sys.training.start('Strength Day');
      const we = await sys.training.addExercise(workout.id, ex.id);
      const initialSet = (await sys.training.state()).sets[0]!;
      await sys.training.updateSet(initialSet.id, { weightKg: 100, reps: 5 });
      await sys.training.completeSet(initialSet.id, true);
      const set2 = await sys.training.addSet(we.id);
      await sys.training.updateSet(set2.id, { weightKg: 100, reps: 5 });
      await sys.training.completeSet(set2.id, true);
      await sys.training.finish(workout.id);

      // Diary entries across 2 days covering diverse neutral food profiles
      await sys.db.transaction(async (tx) => {
        await sys.repo.save(
          'food_diary_entries',
          {
            ...sys.repo.base(),
            diaryDate: '2026-09-04',
            meal: 'Lunch',
            name: 'Grilled Chicken Breast',
            grams: 200,
            source: 'PROVIDER',
            foodId: 'internal-chicken',
            foodProvider: 'INTERNAL',
            nutrients: {
              energy_kcal: { value: 330, unit: 'kcal' },
              protein: { value: 62, unit: 'g' },
              carbohydrates: { value: 0, unit: 'g' },
              fat: { value: 7, unit: 'g' },
            },
            loggedAt: '2026-09-04T12:30:00.000Z',
            deletedAt: null,
          },
          tx,
        );
        await sys.repo.save(
          'food_diary_entries',
          {
            ...sys.repo.base(),
            diaryDate: '2026-09-04',
            meal: 'Breakfast',
            name: 'Rolled Oats',
            grams: 100,
            source: 'PROVIDER',
            foodId: 'internal-oats',
            foodProvider: 'INTERNAL',
            nutrients: {
              energy_kcal: { value: 380, unit: 'kcal' },
              protein: { value: 13, unit: 'g' },
              carbohydrates: { value: 66, unit: 'g' },
              fat: { value: 7, unit: 'g' },
              fiber: { value: 10, unit: 'g' },
            },
            loggedAt: '2026-09-04T08:00:00.000Z',
            deletedAt: null,
          },
          tx,
        );
        await sys.repo.save(
          'food_diary_entries',
          {
            ...sys.repo.base(),
            diaryDate: '2026-09-05',
            meal: 'Snack',
            name: 'Homemade Trail Mix',
            grams: 60,
            source: 'CUSTOM',
            foodId: 'custom-mix',
            foodProvider: 'CUSTOM',
            nutrients: {
              energy_kcal: { value: 290, unit: 'kcal' },
              protein: { value: 8, unit: 'g' },
              carbohydrates: { value: 24, unit: 'g' },
              fat: { value: 18, unit: 'g' },
            },
            loggedAt: '2026-09-05T15:00:00.000Z',
            deletedAt: null,
          },
          tx,
        );
        await sys.repo.save(
          'water_logs',
          waterLogInput(sys.repo, { diaryDate: '2026-09-04', amountMl: 2400 }),
          tx,
        );
        await sys.repo.save(
          'water_logs',
          waterLogInput(sys.repo, { diaryDate: '2026-09-05', amountMl: 2000 }),
          tx,
        );
        await sys.repo.save(
          'step_entries',
          stepEntryInput(sys.repo, { diaryDate: '2026-09-05', steps: 9500 }),
          tx,
        );
        await sys.repo.save(
          'activity_entries',
          activityEntryInput(sys.repo, {
            diaryDate: '2026-09-05',
            caloriesEstimated: 350,
          }),
          tx,
        );
      });

      await completeDay(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-04',
        totalCalories: 710,
      });

      const overview = await buildProgressOverview(sys.repo, sys.ownerId, {
        referenceDate: '2026-09-05',
        periodDays: 30,
        waterGoalMl: 2000,
      });
      expect(overview.latestWeightKg).toBe(79.8);
      expect(overview.weightDelta7dKg).toBeCloseTo(-0.7, 4);
      expect(overview.measurements).toHaveLength(1);
      expect(overview.measurements[0]!.delta).toBeCloseTo(-1.0, 4);
      expect(overview.periodWorkoutsCompleted).toBe(1);
      expect(overview.periodTrainingVolumeKg).toBe(1000);
      // 2 logged days: 710 kcal and 290 kcal -> avg 500 kcal (25% of 2000 goal)
      expect(overview.averageCaloriesPeriod).toBe(500);
      expect(overview.calorieAdherencePercent).toBe(25);
      expect(overview.averageWaterMlPeriod).toBe(2200);
      expect(overview.averageSteps7d).toBe(9500);
      expect(overview.completedDaysLast7d).toBe(1);

      const digest = await buildWeeklyDigest(
        sys.repo,
        sys.ownerId,
        '2026-09-05',
      );
      expect(digest.startDate).toBe('2026-08-30');
      expect(digest.endDate).toBe('2026-09-05');
      expect(digest.daysLogged).toBe(2);
      expect(digest.daysCompleted).toBe(1);
      expect(digest.averageCalories).toBe(500);
      expect(digest.workoutsCompleted).toBe(1);
      expect(digest.totalVolumeKg).toBe(1000);
      expect(digest.totalWaterMl).toBe(4400);
      expect(digest.averageWaterMl).toBe(2200);
      expect(digest.totalSteps).toBe(9500);
      expect(digest.totalActivityCalories).toBe(350);
      expect(digest.weightStartKg).toBe(80.5);
      expect(digest.weightEndKg).toBe(79.8);
      expect(digest.weightChangeKg).toBeCloseTo(-0.7, 4);
      expect(digest.highlights.length).toBeGreaterThanOrEqual(4);

      const allDiary = await sys.repo.list('food_diary_entries');
      const insights = buildFoodGroupInsights(allDiary);
      expect(insights).toHaveLength(3);
      expect(insights.map((i) => i.category)).toEqual([
        'FIBER_RICH',
        'PROTEIN_RICH',
        'CUSTOM_FOOD',
      ]);
      const shareSum = insights.reduce(
        (sum, item) => sum + item.calorieSharePercent,
        0,
      );
      expect(shareSum).toBeCloseTo(100, 1);
      // Verify neutral factual totals
      expect(
        insights.find((i) => i.category === 'PROTEIN_RICH')?.totalProteinG,
      ).toBe(62);
    } finally {
      sys.close();
    }
  });
});

describe('logging reminders validation, quiet hours & opt-in adapter (§112)', () => {
  it('validates HH:MM times, respects overnight quiet hours, and never fakes OS delivery when denied or unavailable', async () => {
    const sys = await setup();
    try {
      // Quiet hours checks (overnight & same-day)
      expect(isTimeInQuietHours('23:00', '22:00', '07:00')).toBe(true);
      expect(isTimeInQuietHours('06:30', '22:00', '07:00')).toBe(true);
      expect(isTimeInQuietHours('07:00', '22:00', '07:00')).toBe(false);
      expect(isTimeInQuietHours('14:00', '13:00', '15:00')).toBe(true);

      // Invalid HH:MM throws INVALID_REMINDER_TIME
      await expect(
        saveLoggingReminderPrefs(sys.db, sys.ownerId, {
          enabled: true,
          breakfastTime: '25:00',
        }),
      ).rejects.toThrow(new DomainError('INVALID_REMINDER_TIME'));

      await expect(
        saveLoggingReminderPrefs(sys.db, sys.ownerId, {
          enabled: true,
          lunchTime: '8:30',
        }),
      ).rejects.toThrow(new DomainError('INVALID_REMINDER_TIME'));

      // Persist valid preferences where weighIn (06:30) and dinner (22:30) fall inside quiet hours 22:00..07:00
      const saved = await saveLoggingReminderPrefs(sys.db, sys.ownerId, {
        enabled: true,
        breakfastTime: '08:00',
        lunchTime: '12:30',
        dinnerTime: '22:30',
        weighInTime: '06:30',
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      });
      expect(saved.breakfastTime).toBe('08:00');

      const rawSetting = await sys.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [loggingRemindersSettingKey(sys.ownerId)],
      );
      expect(rawSetting).not.toBeNull();

      // 1) No adapter available -> status 'unavailable', scheduled = [] (never fakes OS delivery)
      const unavailableResult = await syncLoggingReminders(
        sys.db,
        sys.ownerId,
        { adapter: null },
      );
      expect(unavailableResult.status).toBe('unavailable');
      expect(unavailableResult.permission).toBe('unavailable');
      expect(unavailableResult.scheduled).toEqual([]);
      expect(unavailableResult.skippedQuietHours).toHaveLength(2);

      // 2) Injectable adapter with permission denied -> cancels & never schedules
      let permission: ReminderPermissionStatus = 'denied';
      const scheduled: DailyReminderScheduleRequest[] = [];
      let cancelCount = 0;
      const adapter: ReminderNotificationAdapter = {
        getPermissionStatus: async () => permission,
        scheduleDailyReminder: async (req) => {
          scheduled.push(req);
        },
        cancelAllReminders: async () => {
          cancelCount += 1;
          scheduled.length = 0;
        },
      };

      const deniedResult = await syncLoggingReminders(sys.db, sys.ownerId, {
        adapter,
        requestPermission: true,
      });
      expect(deniedResult.status).toBe('denied');
      expect(deniedResult.scheduled).toEqual([]);
      expect(scheduled).toEqual([]);
      expect(cancelCount).toBe(1);

      // 3) Permission granted -> schedules ONLY reminders outside quiet hours (breakfast & lunch)
      permission = 'granted';
      const service = new LoggingReminderService(
        sys.db,
        sys.ownerId,
        adapter,
        () => 'en',
      );
      const grantedResult = await service.reconcile(true);
      expect(grantedResult.status).toBe('scheduled');
      expect(service.getSnapshot()).toBe('scheduled');
      expect(grantedResult.scheduled.map((r) => r.kind)).toEqual([
        'BREAKFAST',
        'LUNCH',
      ]);
      expect(grantedResult.skippedQuietHours.map((r) => r.kind)).toEqual([
        'DINNER',
        'WEIGH_IN',
      ]);
      expect(scheduled).toHaveLength(2);

      // 4) Disabling cancels all scheduled reminders
      const offResult = await service.updatePrefs({ ...saved, enabled: false });
      expect(offResult.status).toBe('off');
      expect(scheduled).toHaveLength(0);
    } finally {
      sys.close();
    }
  });
});

describe('on-disk SQLite v11 reopen persistence', () => {
  it('persists weights, measurement types/entries, completions, and logging reminders across DB close & reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-progress-'));
    tempDirs.push(dir);
    const dbPath = join(dir, 'progress.sqlite');

    const first = await setup(dbPath);
    const ownerId = first.ownerId;
    const types = await ensureDefaultMeasurementTypes(
      first.db,
      first.repo,
      ownerId,
    );
    const waist = types.find((t) => t.key === 'waist')!;
    await logWeight(first.db, first.repo, ownerId, {
      diaryDate: '2026-09-05',
      weightKg: 77.2,
    });
    await logMeasurement(first.db, first.repo, ownerId, {
      measurementTypeId: waist.id,
      diaryDate: '2026-09-05',
      valueCanonical: 81.5,
    });
    await completeDay(first.db, first.repo, ownerId, {
      diaryDate: '2026-09-05',
      totalCalories: 2100,
      note: 'Great consistency',
    });
    await saveLoggingReminderPrefs(first.db, ownerId, {
      enabled: true,
      breakfastTime: '08:15',
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
    first.close();

    const reopened = await setup(dbPath, ownerId);
    try {
      const weights = await listWeightHistory(reopened.repo, ownerId);
      expect(weights).toHaveLength(1);
      expect(weights[0]!.weightKg).toBe(77.2);

      const persistedTypes = await listMeasurementTypes(reopened.repo, ownerId);
      expect(persistedTypes).toHaveLength(9);

      const measurements = await listMeasurementHistory(reopened.repo, ownerId);
      expect(measurements).toHaveLength(1);
      expect(measurements[0]!.valueCanonical).toBe(81.5);

      const completion = await getDayCompletion(
        reopened.repo,
        ownerId,
        '2026-09-05',
      );
      expect(completion?.status).toBe('COMPLETED');
      expect(completion?.note).toBe('Great consistency');

      const prefs = await getLoggingReminderPrefs(reopened.db, ownerId);
      expect(prefs.enabled).toBe(true);
      expect(prefs.breakfastTime).toBe('08:15');
    } finally {
      reopened.close();
    }
  });
});
