import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { getWeekDates } from '../src/features/nutrition/diaryOperations';
import {
  ACTIVITY_SOURCE_PRIORITY,
  applyExerciseCalorieSetting,
  calculateEnergyGoal,
  computeDisplayedCarbs,
  deduplicateExerciseCalories,
  getDayOfWeekFromDate,
  macrosFromPercentages,
  MIN_SAFE_RECOMMENDED_CALORIES,
  percentagesFromMacros,
  resolveDailyGoal,
  validateGoalTargets,
} from '../src/features/nutrition/goals';
import {
  clearDailyNutritionOverride,
  getActiveNutritionGoal,
  listDailyNutritionOverrides,
  resolveDailyNutritionGoal,
  saveNutritionGoal,
  setDailyNutritionOverride,
} from '../src/services/nutritionGoals';
import type { ExerciseCalorieEntry } from '../src/types/nutritionAdvanced';
import { DomainError } from '../src/utils/errors';
import { nutritionGoalInput, setup } from './helpers/database';

describe('Macro Gram <-> Percentage Engine (§83–§84)', () => {
  it('converts calories and percentages to grams using 4/4/9 kcal/g', () => {
    const grams = macrosFromPercentages(2000, {
      proteinPct: 30,
      carbsPct: 40,
      fatPct: 30,
    });
    expect(grams).toEqual({
      proteinG: 150,
      carbsG: 200,
      fatG: 66.67,
    });
  });

  it('allows sums within ±0.01 tolerance and rejects invalid percentages', () => {
    expect(() =>
      macrosFromPercentages(2000, {
        proteinPct: 33.34,
        carbsPct: 33.33,
        fatPct: 33.33,
      }),
    ).not.toThrow();

    expect(() =>
      macrosFromPercentages(2000, {
        proteinPct: 33.33,
        carbsPct: 33.33,
        fatPct: 33.33,
      }),
    ).not.toThrow();

    for (const invalid of [
      { proteinPct: 30, carbsPct: 30, fatPct: 30 },
      { proteinPct: 40, carbsPct: 40, fatPct: 20.02 },
      { proteinPct: -5, carbsPct: 55, fatPct: 50 },
      { proteinPct: 105, carbsPct: 0, fatPct: -5 },
      { proteinPct: Number.NaN, carbsPct: 50, fatPct: 50 },
    ]) {
      try {
        macrosFromPercentages(2000, invalid);
        expect.unreachable('Expected INVALID_MACRO_PERCENTAGES');
      } catch (err) {
        expect(err).toBeInstanceOf(DomainError);
        expect((err as DomainError).code).toBe('INVALID_MACRO_PERCENTAGES');
      }
    }

    try {
      macrosFromPercentages(0, { proteinPct: 30, carbsPct: 40, fatPct: 30 });
      expect.unreachable('Expected INVALID_GOAL');
    } catch (err) {
      expect(err).toBeInstanceOf(DomainError);
      expect((err as DomainError).code).toBe('INVALID_GOAL');
    }
  });

  it('computes exact non-drifting percentages summing to 100 and returns 0s when all macros are 0', () => {
    expect(percentagesFromMacros({ proteinG: 0, carbsG: 0, fatG: 0 })).toEqual({
      proteinPct: 0,
      carbsPct: 0,
      fatPct: 0,
    });

    const thirds = percentagesFromMacros({
      proteinG: 100,
      carbsG: 100,
      fatG: 400 / 9,
    });
    expect(
      Math.round((thirds.proteinPct + thirds.carbsPct + thirds.fatPct) * 100) /
        100,
    ).toBe(100);

    // Round-trip stability: percentages -> macros -> percentages must not drift
    for (const split of [
      { proteinPct: 30, carbsPct: 40, fatPct: 30 },
      { proteinPct: 35, carbsPct: 45, fatPct: 20 },
      { proteinPct: 33.34, carbsPct: 33.33, fatPct: 33.33 },
      { proteinPct: 25, carbsPct: 50, fatPct: 25 },
    ]) {
      const grams = macrosFromPercentages(2400, split);
      const back = percentagesFromMacros(grams);
      expect(
        Math.round((back.proteinPct + back.carbsPct + back.fatPct) * 100) / 100,
      ).toBe(100);
      expect(back).toEqual(split);
    }
  });

  it('validates goal targets and rejects invalid constraints', () => {
    expect(
      validateGoalTargets({
        mode: 'GRAMS',
        targetCalories: 2400,
        proteinG: 180,
        carbsG: 240,
        fatG: 80,
      }),
    ).toEqual({ valid: true, macroCalories: 2400 });

    expect(() =>
      validateGoalTargets({
        mode: 'GRAMS',
        targetCalories: -100,
        proteinG: 180,
        carbsG: 240,
        fatG: 80,
      }),
    ).toThrow(DomainError);

    expect(() =>
      validateGoalTargets({
        mode: 'PERCENTAGE',
        targetCalories: 2400,
        proteinG: 180,
        carbsG: 240,
        fatG: 80,
        proteinPct: 30,
        carbsPct: 30,
        fatPct: 30,
      }),
    ).toThrow(DomainError);

    expect(() =>
      validateGoalTargets({
        mode: 'GRAMS',
        targetCalories: 2400,
        proteinG: 180,
        carbsG: 240,
        fatG: 80,
        exerciseCalorieMode: 'PERCENTAGE',
        exerciseCaloriePercent: 120,
      }),
    ).toThrow(DomainError);
  });
});

describe('Transparent Energy Goal Engine — Mifflin-St Jeor (§88)', () => {
  it('computes exact Mifflin-St Jeor BMR, TDEE, and CUT/MAINTAIN/BULK adjustments with non-medical metadata', () => {
    const maleCut = calculateEnergyGoal({
      sex: 'MALE',
      weightKg: 80,
      heightCm: 180,
      ageYears: 30,
      activityFactor: 1.55,
      goalType: 'CUT',
      weeklyRateKg: 0.5,
    });
    // BMR = 10*80 + 6.25*180 - 5*30 + 5 = 1780
    // TDEE = 1780 * 1.55 = 2759; Cut 0.5 kg/wk = -550 kcal/day => 2209
    expect(maleCut).toEqual({
      bmr: 1780,
      tdee: 2759,
      recommendedCalories: 2209,
      dailyAdjustmentKcal: -550,
      clampedToFloor: false,
      formula: 'MIFFLIN_ST_JEOR',
      usedCustomOverride: false,
      disclaimerKey: 'nutritionGoals.disclaimerNonMedical',
      isMedicalAdvice: false,
    });

    const femaleMaintain = calculateEnergyGoal({
      sex: 'FEMALE',
      weightKg: 60,
      heightCm: 165,
      ageYears: 28,
      activityFactor: 1.375,
      goalType: 'MAINTAIN',
    });
    // BMR = 600 + 1031.25 - 140 - 161 = 1330.25
    expect(femaleMaintain.bmr).toBe(1330.25);
    expect(femaleMaintain.tdee).toBe(1829.09);
    expect(femaleMaintain.recommendedCalories).toBe(1829.09);

    const unspecifiedBulk = calculateEnergyGoal({
      sex: 'UNSPECIFIED',
      weightKg: 70,
      heightCm: 175,
      ageYears: 25,
      activityFactor: 1.55,
      goalType: 'BULK',
      weeklyRateKg: 0.25,
    });
    // BMR = 700 + 1093.75 - 125 - 78 = 1590.75
    // Bulk 0.25 kg/wk = +275 kcal/day
    expect(unspecifiedBulk.bmr).toBe(1590.75);
    expect(unspecifiedBulk.dailyAdjustmentKcal).toBe(275);
    expect(unspecifiedBulk.recommendedCalories).toBe(
      Math.round((unspecifiedBulk.tdee + 275) * 100) / 100,
    );
  });

  it('applies conservative 1200 kcal floor unless explicit custom BMR/TDEE override is provided', () => {
    const clamped = calculateEnergyGoal({
      sex: 'FEMALE',
      weightKg: 50,
      heightCm: 155,
      ageYears: 40,
      activityFactor: 1.2,
      goalType: 'CUT',
      weeklyRateKg: 0.75,
    });
    expect(clamped.clampedToFloor).toBe(true);
    expect(clamped.recommendedCalories).toBe(MIN_SAFE_RECOMMENDED_CALORIES);
    expect(clamped.usedCustomOverride).toBe(false);

    const customTdee = calculateEnergyGoal({
      customTdeeOverride: 1150,
      goalType: 'MAINTAIN',
    });
    expect(customTdee.usedCustomOverride).toBe(true);
    expect(customTdee.clampedToFloor).toBe(false);
    expect(customTdee.tdee).toBe(1150);
    expect(customTdee.recommendedCalories).toBe(1150);

    const customBmr = calculateEnergyGoal({
      customBmrOverride: 1900,
      activityFactor: 1.5,
      goalType: 'BULK',
      weeklyRateKg: 0.25,
    });
    expect(customBmr.usedCustomOverride).toBe(true);
    expect(customBmr.bmr).toBe(1900);
    expect(customBmr.tdee).toBe(2850);
    expect(customBmr.recommendedCalories).toBe(3125);
  });
});

describe('Anti Double-Counting & Exercise Calorie Engine (§89–§90)', () => {
  it('orders ACTIVITY_SOURCE_PRIORITY with WORKOUT_LOG highest and MANUAL_CARDIO lowest', () => {
    expect(ACTIVITY_SOURCE_PRIORITY[0]).toBe('WORKOUT_LOG');
    expect(ACTIVITY_SOURCE_PRIORITY.indexOf('WATCH')).toBeLessThan(
      ACTIVITY_SOURCE_PRIORITY.indexOf('APPLE_HEALTH'),
    );
    expect(ACTIVITY_SOURCE_PRIORITY[ACTIVITY_SOURCE_PRIORITY.length - 1]).toBe(
      'MANUAL_CARDIO',
    );
  });

  it('deduplicates exact (source, externalEventId) and overlapping time intervals keeping higher-priority source', () => {
    const entries: ExerciseCalorieEntry[] = [
      {
        id: 'apple-1',
        source: 'APPLE_HEALTH',
        externalEventId: 'hk-100',
        diaryDate: '2026-09-05',
        calories: 460,
        startedAt: '2026-09-05T09:05:00.000Z',
        endedAt: '2026-09-05T10:00:00.000Z',
        label: 'Strength Training',
      },
      {
        id: 'workout-1',
        source: 'WORKOUT_LOG',
        externalEventId: 'wk-1',
        diaryDate: '2026-09-05',
        calories: 410,
        startedAt: '2026-09-05T09:00:00.000Z',
        endedAt: '2026-09-05T10:00:00.000Z',
        label: 'Upper Body',
      },
      {
        id: 'watch-1',
        source: 'WATCH',
        externalEventId: 'wt-1',
        diaryDate: '2026-09-05',
        calories: 440,
        startedAt: '2026-09-05T09:02:00.000Z',
        endedAt: '2026-09-05T09:58:00.000Z',
      },
      // Exact duplicate (source, externalEventId) on a separate evening run
      {
        id: 'strava-1',
        source: 'STRAVA',
        externalEventId: 'strava-run-77',
        diaryDate: '2026-09-05',
        calories: 320,
        startedAt: '2026-09-05T18:00:00.000Z',
        endedAt: '2026-09-05T18:30:00.000Z',
      },
      {
        id: 'strava-1-dup',
        source: 'STRAVA',
        externalEventId: 'strava-run-77',
        diaryDate: '2026-09-05',
        calories: 320,
        startedAt: '2026-09-05T18:00:00.000Z',
        endedAt: '2026-09-05T18:30:00.000Z',
      },
    ];

    const result = deduplicateExerciseCalories(entries);
    expect(result.accepted.map((e) => e.id)).toEqual(['workout-1', 'strava-1']);
    expect(result.deduplicated.map((e) => e.id).sort()).toEqual([
      'apple-1',
      'strava-1-dup',
      'watch-1',
    ]);
    expect(
      result.deduplicated.find((e) => e.id === 'strava-1-dup')?.reason,
    ).toBe('DUPLICATE_EXTERNAL_ID');
    expect(result.deduplicated.find((e) => e.id === 'watch-1')?.reason).toBe(
      'OVERLAPPING_WINDOW',
    );
    expect(result.totalExerciseCalories).toBe(730);
  });

  it('deduplicates same-date duration matches across different sources while preserving distinct same-source sessions', () => {
    const result = deduplicateExerciseCalories([
      {
        id: 'wk-morning',
        source: 'WORKOUT_LOG',
        diaryDate: '2026-09-05',
        calories: 400,
        startedAt: '2026-09-05T08:00:00.000Z',
        endedAt: '2026-09-05T08:45:00.000Z',
      },
      // Timezone-shifted 45 min match from GARMIN on same date -> deduplicated
      {
        id: 'garmin-shifted',
        source: 'GARMIN',
        diaryDate: '2026-09-05',
        calories: 430,
        startedAt: '2026-09-05T10:00:00.000Z',
        endedAt: '2026-09-05T10:45:00.000Z',
      },
      // Distinct second WORKOUT_LOG later the same day -> kept!
      {
        id: 'wk-evening',
        source: 'WORKOUT_LOG',
        diaryDate: '2026-09-05',
        calories: 350,
        startedAt: '2026-09-05T18:00:00.000Z',
        endedAt: '2026-09-05T18:45:00.000Z',
      },
    ]);

    expect(result.accepted.map((e) => e.id)).toEqual([
      'wk-morning',
      'wk-evening',
    ]);
    expect(result.deduplicated.map((e) => e.id)).toEqual(['garmin-shifted']);
    expect(result.deduplicated[0]?.reason).toBe('SAME_DATE_DURATION_MATCH');
    expect(result.totalExerciseCalories).toBe(750);
  });

  it('applies OFF, ADD_TO_GOAL, and PERCENTAGE exercise calorie modes accurately', () => {
    expect(applyExerciseCalorieSetting(2200, 400, 'OFF')).toEqual({
      baseCalories: 2200,
      exerciseCaloriesAdded: 0,
      effectiveCalories: 2200,
      mode: 'OFF',
      appliedPercent: 0,
    });
    expect(applyExerciseCalorieSetting(2200, 400, 'ADD_TO_GOAL')).toEqual({
      baseCalories: 2200,
      exerciseCaloriesAdded: 400,
      effectiveCalories: 2600,
      mode: 'ADD_TO_GOAL',
      appliedPercent: 100,
    });
    expect(applyExerciseCalorieSetting(2200, 400, 'PERCENTAGE', 50)).toEqual({
      baseCalories: 2200,
      exerciseCaloriesAdded: 200,
      effectiveCalories: 2400,
      mode: 'PERCENTAGE',
      appliedPercent: 50,
    });
  });
});

describe('Documented Net Carbs — US vs EU (§91)', () => {
  it('returns raw carbs in TOTAL_CARBS mode and undefined when missing', () => {
    const res = computeDisplayedCarbs(
      {
        carbohydrates: { value: 45, unit: 'g' },
        fiber: { value: 8, unit: 'g' },
      },
      'TOTAL_CARBS',
      'US',
    );
    expect(res.value).toBe(45);
    expect(res.missingComponents).toEqual([]);

    const missing = computeDisplayedCarbs({}, 'TOTAL_CARBS', 'EU');
    expect(missing.value).toBeUndefined();
    expect(missing.missingComponents).toEqual(['carbohydrates']);
  });

  it('computes US net carbs (carbs - fiber - sugarAlcohols) and EU net carbs without double-subtracting fiber', () => {
    const us = computeDisplayedCarbs(
      {
        carbohydrates: { value: 30, unit: 'g' },
        fiber: { value: 8, unit: 'g' },
        sugar_alcohols: { value: 4, unit: 'g' },
      },
      'NET_CARBS',
      'US',
    );
    expect(us.value).toBe(18);
    expect(us.fiberSubtractedG).toBe(8);
    expect(us.sugarAlcoholsSubtractedG).toBe(4);
    expect(us.missingComponents).toEqual([]);

    // EU label already reports available carbs (22g) net of fiber (8g): must NOT subtract 8g again!
    const eu = computeDisplayedCarbs(
      {
        carbohydrates: { value: 22, unit: 'g' },
        fiber: { value: 8, unit: 'g' },
        sugar_alcohols: { value: 4, unit: 'g' },
      },
      'NET_CARBS',
      'EU',
    );
    expect(eu.value).toBe(18);
    expect(eu.fiberSubtractedG).toBe(0);
    expect(eu.sugarAlcoholsSubtractedG).toBe(4);
    expect(eu.missingComponents).toEqual([]);
  });

  it('flags missing components and clamps negative values to 0', () => {
    const usMissing = computeDisplayedCarbs({ carbsG: 25 }, 'NET_CARBS', 'US');
    expect(usMissing.value).toBe(25);
    expect(usMissing.missingComponents).toEqual(['fiber', 'sugar_alcohols']);

    const euMissing = computeDisplayedCarbs({ carbsG: 25 }, 'NET_CARBS', 'EU');
    expect(euMissing.value).toBe(25);
    expect(euMissing.missingComponents).toEqual(['sugar_alcohols']);

    const clamped = computeDisplayedCarbs(
      {
        carbohydrates: { value: 5, unit: 'g' },
        fiber: { value: 7, unit: 'g' },
        sugar_alcohols: { value: 2, unit: 'g' },
      },
      'NET_CARBS',
      'US',
    );
    expect(clamped.value).toBe(0);
  });
});

describe('Day-of-Week, Training-Aware Resolution & Per-Meal Goals (§85–§87)', () => {
  it('computes local DayOfWeek accurately without UTC shift and rejects invalid dates', () => {
    // 2026-09-07 is Monday, 2026-09-13 is Sunday
    expect(getDayOfWeekFromDate('2026-09-07')).toBe('MON');
    expect(getDayOfWeekFromDate('2026-09-08')).toBe('TUE');
    expect(getDayOfWeekFromDate('2026-09-09')).toBe('WED');
    expect(getDayOfWeekFromDate('2026-09-10')).toBe('THU');
    expect(getDayOfWeekFromDate('2026-09-11')).toBe('FRI');
    expect(getDayOfWeekFromDate('2026-09-12')).toBe('SAT');
    expect(getDayOfWeekFromDate('2026-09-13')).toBe('SUN');
    expect(() => getDayOfWeekFromDate('2026-02-30')).toThrow(DomainError);
    expect(() => getDayOfWeekFromDate('not-a-date')).toThrow(DomainError);
  });

  it('resolves priority: CUSTOM override > TRAINING/REST override > workout/program > dayOfWeekTargets > base goal + mealGoals', async () => {
    const sys = await setup();
    try {
      const goal = nutritionGoalInput(sys.repo, {
        targetCalories: 2400,
        proteinG: 180,
        carbsG: 250,
        fatG: 75,
        trainingDayCaloriesDelta: 300,
        trainingDayCarbsDeltaG: 60,
        trainingDayProteinDeltaG: 10,
        restDayCaloriesDelta: -200,
        restDayCarbsDeltaG: -40,
        exerciseCalorieMode: 'PERCENTAGE',
        exerciseCaloriePercent: 50,
        dayOfWeekTargets: {
          SAT: { calories: 2800, proteinG: 170, carbsG: 320, fatG: 90 },
        },
        mealGoals: {
          BREAKFAST: { calories: 600, proteinG: 45 },
          DINNER: { calories: 800, proteinG: 60 },
        },
      });

      // Saturday with no workout -> starts from SAT dayOfWeek target (2800) + rest delta (-200) = 2600
      const satRest = resolveDailyGoal({
        goal,
        diaryDate: '2026-09-12',
        hasWorkoutOnDate: false,
      });
      expect(satRest.dayType).toBe('REST');
      expect(satRest.dayTypeSource).toBe('DEFAULT');
      expect(satRest.baseCalories).toBe(2600);
      expect(satRest.carbsG).toBe(280);
      expect(satRest.mealGoals.BREAKFAST).toEqual({
        calories: 600,
        proteinG: 45,
      });

      // Monday with planned program workout + overlapping exercise entries (50% applied)
      const monProgram = resolveDailyGoal({
        goal,
        diaryDate: '2026-09-07',
        hasWorkoutOnDate: false,
        hasPlannedProgramWorkout: true,
        exerciseEntries: [
          {
            id: 'wk-1',
            source: 'WORKOUT_LOG',
            diaryDate: '2026-09-07',
            calories: 400,
            startedAt: '2026-09-07T08:00:00.000Z',
            endedAt: '2026-09-07T09:00:00.000Z',
          },
          {
            id: 'watch-1',
            source: 'WATCH',
            diaryDate: '2026-09-07',
            calories: 450,
            startedAt: '2026-09-07T08:05:00.000Z',
            endedAt: '2026-09-07T08:55:00.000Z',
          },
        ],
      });
      expect(monProgram.dayType).toBe('TRAINING');
      expect(monProgram.dayTypeSource).toBe('PROGRAM');
      expect(monProgram.baseCalories).toBe(2700);
      expect(monProgram.exerciseCaloriesAdded).toBe(200);
      expect(monProgram.effectiveCalories).toBe(2900);
      expect(monProgram.carbsG).toBe(310);
      expect(monProgram.proteinG).toBe(190);

      // Manual CUSTOM override beats workout history and ignores training/rest deltas
      const custom = resolveDailyGoal({
        goal,
        diaryDate: '2026-09-07',
        hasWorkoutOnDate: true,
        override: {
          ...sys.repo.base(),
          diaryDate: '2026-09-07',
          dayType: 'CUSTOM',
          customCalories: 3100,
          customProteinG: 200,
          customCarbsG: 360,
          customFatG: 95,
          deletedAt: null,
        },
      });
      expect(custom.dayType).toBe('CUSTOM');
      expect(custom.dayTypeSource).toBe('OVERRIDE');
      expect(custom.baseCalories).toBe(3100);
      expect(custom.effectiveCalories).toBe(3100);
      expect(custom.proteinG).toBe(200);
      expect(custom.carbsG).toBe(360);
      expect(custom.fatG).toBe(95);
    } finally {
      sys.close();
    }
  });
});

describe('SQLite v10 Nutrition Goals Service Persistence', () => {
  it('saves goals atomically with single active goal per owner and enforces percentage validation', async () => {
    const sys = await setup();
    try {
      expect(await getActiveNutritionGoal(sys.repo, sys.ownerId)).toBeNull();

      const first = await saveNutritionGoal(sys.db, sys.repo, sys.ownerId, {
        mode: 'GRAMS',
        targetCalories: 2400,
        proteinG: 180,
        carbsG: 240,
        fatG: 80,
      });
      expect(first.active).toBe(true);
      expect(first.proteinPct).toBe(30);
      expect(first.carbsPct).toBe(40);
      expect(first.fatPct).toBe(30);

      sys.clock.value = '2026-09-05T13:00:00.000Z';
      const second = await saveNutritionGoal(sys.db, sys.repo, sys.ownerId, {
        mode: 'PERCENTAGE',
        targetCalories: 2000,
        proteinPct: 35,
        carbsPct: 40,
        fatPct: 25,
        carbDisplayMode: 'NET_CARBS',
        netCarbsRegion: 'US',
      });
      expect(second.active).toBe(true);
      expect(second.proteinG).toBe(175);
      expect(second.carbsG).toBe(200);
      expect(second.fatG).toBe(55.56);

      const allGoals = await sys.repo.list('nutrition_goals');
      const activeGoals = allGoals.filter((g) => g.active && !g.deletedAt);
      expect(activeGoals).toHaveLength(1);
      expect(activeGoals[0]?.id).toBe(second.id);

      const active = await getActiveNutritionGoal(sys.repo, sys.ownerId);
      expect(active?.id).toBe(second.id);

      // Invalid percentage sum rejected cleanly
      await expect(
        saveNutritionGoal(sys.db, sys.repo, sys.ownerId, {
          mode: 'PERCENTAGE',
          targetCalories: 2000,
          proteinPct: 50,
          carbsPct: 40,
          fatPct: 20,
        }),
      ).rejects.toMatchObject({ code: 'INVALID_MACRO_PERCENTAGES' });

      // Owner isolation
      await expect(
        getActiveNutritionGoal(sys.repo, randomUUID()),
      ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    } finally {
      sys.close();
    }
  });

  it('reads goals, training and activities once per week while keeping each date independent', async () => {
    const sys = await setup();
    try {
      const { nutritionAdvanced: nutrition } = sys;
      const days = getWeekDates('2026-09-09');
      const empty = await nutrition.resolveDiaryWeekGoals(days);
      expect(empty.activeGoal).toBeNull();
      expect(Object.values(empty.byDate)).toEqual(days.map(() => null));

      sys.clock.value = '2026-09-09T12:00:00.000Z';
      const goal = await nutrition.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2400,
        proteinG: 180,
        carbsG: 250,
        fatG: 75,
        trainingDayCaloriesDelta: 300,
        exerciseCalorieMode: 'ADD_TO_GOAL',
      });
      await nutrition.setDailyNutritionOverride({
        diaryDate: '2026-09-10',
        dayType: 'CUSTOM',
        customCalories: 1900,
      });
      await sys.healthProgress.logActivity({
        diaryDate: '2026-09-08',
        activityType: 'RUNNING',
        label: 'Sortie',
        durationMinutes: 30,
        caloriesEstimated: 320,
      });
      await sys.training.start('Mercredi');
      const program = await sys.programs.create('Programme');
      const routine = await sys.routines.create('Muscu');
      const item = await sys.programs.addRoutine(program.id, routine.id);
      await sys.programs.assignDay(1, item.id);
      await sys.programs.assignDay(5, item.id);

      const reads = vi.spyOn(sys.db, 'all');
      const { activeGoal, byDate } =
        await nutrition.resolveDiaryWeekGoals(days);
      expect(activeGoal).toEqual(goal);
      expect(byDate['2026-09-07']?.dayType).toBe('REST');
      expect(byDate['2026-09-08']?.exerciseCaloriesAdded).toBe(320);
      expect(byDate['2026-09-09']?.dayTypeSource).toBe('WORKOUT_HISTORY');
      expect(byDate['2026-09-10']?.effectiveCalories).toBe(1900);
      expect(byDate['2026-09-11']?.dayTypeSource).toBe('PROGRAM');
      expect(byDate['2026-09-12']?.effectiveCalories).toBe(2400);
      for (const table of [
        'nutrition_goals',
        'daily_nutrition_overrides',
        'workouts',
        'activity_entries',
        'program_routines',
      ]) {
        expect(
          reads.mock.calls.filter(([sql]) => sql.includes('FROM ' + table)),
          table,
        ).toHaveLength(1);
      }
      for (const day of days) {
        expect(byDate[day]).toEqual(
          await nutrition.resolveDailyNutritionGoal(day),
        );
      }
    } finally {
      sys.close();
    }
  });

  it('auto-detects TRAINING vs REST from real SQLite workouts and respects manual overrides', async () => {
    const sys = await setup();
    try {
      await saveNutritionGoal(sys.db, sys.repo, sys.ownerId, {
        mode: 'GRAMS',
        targetCalories: 2400,
        proteinG: 180,
        carbsG: 250,
        fatG: 75,
        trainingDayCaloriesDelta: 300,
        trainingDayCarbsDeltaG: 50,
        restDayCaloriesDelta: -150,
        restDayCarbsDeltaG: -30,
        exerciseCalorieMode: 'ADD_TO_GOAL',
      });

      // 2026-09-05 has no workouts yet -> REST
      const beforeWorkout = await resolveDailyNutritionGoal(
        sys.repo,
        sys.ownerId,
        '2026-09-05',
      );
      expect(beforeWorkout?.dayType).toBe('REST');
      expect(beforeWorkout?.dayTypeSource).toBe('DEFAULT');
      expect(beforeWorkout?.effectiveCalories).toBe(2250);
      expect(beforeWorkout?.carbsG).toBe(220);

      // Create and finish a real workout on 2026-09-05 (clock = 2026-09-05T12:00:00.000Z)
      const workout = await sys.training.start('Push Day');
      await sys.training.finish(workout.id);

      const withWorkout = await resolveDailyNutritionGoal(
        sys.repo,
        sys.ownerId,
        '2026-09-05',
      );
      expect(withWorkout?.dayType).toBe('TRAINING');
      expect(withWorkout?.dayTypeSource).toBe('WORKOUT_HISTORY');
      expect(withWorkout?.baseCalories).toBe(2700);
      expect(withWorkout?.carbsG).toBe(300);

      // Manual REST override takes precedence over real workout history
      const override = await setDailyNutritionOverride(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          diaryDate: '2026-09-05',
          dayType: 'REST',
          note: 'Deload light session',
        },
      );
      expect(override.dayType).toBe('REST');

      const overriddenRest = await resolveDailyNutritionGoal(
        sys.repo,
        sys.ownerId,
        '2026-09-05',
      );
      expect(overriddenRest?.dayType).toBe('REST');
      expect(overriddenRest?.dayTypeSource).toBe('OVERRIDE');
      expect(overriddenRest?.baseCalories).toBe(2250);

      // Upsert same date to CUSTOM without hitting unique index conflict
      const updatedOverride = await setDailyNutritionOverride(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          diaryDate: '2026-09-05',
          dayType: 'CUSTOM',
          customCalories: 2950,
          customProteinG: 195,
        },
      );
      expect(updatedOverride.id).toBe(override.id);
      expect(updatedOverride.revision).toBe(2);

      const overriddenCustom = await resolveDailyNutritionGoal(
        sys.repo,
        sys.ownerId,
        '2026-09-05',
      );
      expect(overriddenCustom?.dayType).toBe('CUSTOM');
      expect(overriddenCustom?.baseCalories).toBe(2950);
      expect(overriddenCustom?.proteinG).toBe(195);

      // List overrides with date range + invalid date range check
      await setDailyNutritionOverride(sys.db, sys.repo, sys.ownerId, {
        diaryDate: '2026-09-10',
        dayType: 'TRAINING',
      });
      const range = await listDailyNutritionOverrides(
        sys.repo,
        sys.ownerId,
        '2026-09-05',
        '2026-09-08',
      );
      expect(range).toHaveLength(1);
      expect(range[0]?.diaryDate).toBe('2026-09-05');

      await expect(
        listDailyNutritionOverrides(
          sys.repo,
          sys.ownerId,
          '2026-09-10',
          '2026-09-05',
        ),
      ).rejects.toMatchObject({ code: 'INVALID_DATE_RANGE' });

      // Clear override restores automatic WORKOUT_HISTORY detection
      const cleared = await clearDailyNutritionOverride(
        sys.repo,
        sys.ownerId,
        '2026-09-05',
      );
      expect(cleared?.deletedAt).not.toBeNull();

      const afterClear = await resolveDailyNutritionGoal(
        sys.repo,
        sys.ownerId,
        '2026-09-05',
      );
      expect(afterClear?.dayType).toBe('TRAINING');
      expect(afterClear?.dayTypeSource).toBe('WORKOUT_HISTORY');

      // Discarded workouts on another day must NOT trigger TRAINING
      sys.clock.value = '2026-09-06T12:00:00.000Z';
      const discarded = await sys.training.start('Aborted session');
      await sys.training.finish(discarded.id, true);

      const discardedDay = await resolveDailyNutritionGoal(
        sys.repo,
        sys.ownerId,
        '2026-09-06',
      );
      expect(discardedDay?.dayType).toBe('REST');
      expect(discardedDay?.dayTypeSource).toBe('DEFAULT');
    } finally {
      sys.close();
    }
  });

  it('persists nutrition goals and overrides across SQLite close and reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-goals-'));
    const dbPath = join(dir, 'goals.sqlite');
    const ownerId = randomUUID();

    try {
      const firstSession = await setup(dbPath, ownerId);
      try {
        await saveNutritionGoal(firstSession.db, firstSession.repo, ownerId, {
          mode: 'PERCENTAGE',
          targetCalories: 2500,
          proteinPct: 30,
          carbsPct: 45,
          fatPct: 25,
          carbDisplayMode: 'NET_CARBS',
          netCarbsRegion: 'EU',
          dashboardMode: 'BALANCED',
          exerciseCalorieMode: 'PERCENTAGE',
          exerciseCaloriePercent: 60,
          mealGoals: {
            LUNCH: { calories: 750, proteinG: 55 },
          },
        });
        await setDailyNutritionOverride(
          firstSession.db,
          firstSession.repo,
          ownerId,
          {
            diaryDate: '2026-09-07',
            dayType: 'CUSTOM',
            customCalories: 2800,
          },
        );
      } finally {
        firstSession.close();
      }

      const reopened = await setup(dbPath, ownerId);
      try {
        const goal = await getActiveNutritionGoal(reopened.repo, ownerId);
        expect(goal).not.toBeNull();
        expect(goal?.targetCalories).toBe(2500);
        expect(goal?.mode).toBe('PERCENTAGE');
        expect(goal?.carbDisplayMode).toBe('NET_CARBS');
        expect(goal?.netCarbsRegion).toBe('EU');
        expect(goal?.dashboardMode).toBe('BALANCED');
        expect(goal?.exerciseCaloriePercent).toBe(60);
        expect(goal?.mealGoals?.LUNCH).toEqual({
          calories: 750,
          proteinG: 55,
        });

        const overrides = await listDailyNutritionOverrides(
          reopened.repo,
          ownerId,
        );
        expect(overrides).toHaveLength(1);
        expect(overrides[0]?.customCalories).toBe(2800);

        const resolved = await resolveDailyNutritionGoal(
          reopened.repo,
          ownerId,
          '2026-09-07',
        );
        expect(resolved?.dayType).toBe('CUSTOM');
        expect(resolved?.effectiveCalories).toBe(2800);
      } finally {
        reopened.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
