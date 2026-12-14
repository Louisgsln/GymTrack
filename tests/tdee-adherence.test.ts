import { describe, expect, it } from 'vitest';
import {
  computeTdeeAdherenceReport,
  MAX_WEEKLY_ADJUSTMENT_KCAL,
  MIN_SAFE_CALORIES_FEMALE,
  MIN_SAFE_CALORIES_MALE,
  resolveEnergyGoalType,
  resolveSafetyFloorCalories,
  type DailyCalorieSample,
} from '../src/features/progress/tdeeAdherence';
import { shiftDiaryDate } from '../src/features/nutrition/diaryOperations';
import type { DiaryEntry } from '../src/types/entities';
import type { WeightEntry } from '../src/types/healthProgress';

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const REF_DATE = '2026-09-30';

function makeDailyCalories(
  referenceDate: string,
  daysCount: number,
  kcalForOffset: (offsetFromStart: number) => number,
): DailyCalorieSample[] {
  const start = shiftDiaryDate(referenceDate, -(daysCount - 1));
  return Array.from({ length: daysCount }, (_, i) => ({
    diaryDate: shiftDiaryDate(start, i),
    calories: kcalForOffset(i),
  }));
}

function makeWeightSeries(
  referenceDate: string,
  dayOffsetsBack: readonly number[],
  startKg: number,
  weeklyDeltaKg: number,
): WeightEntry[] {
  const orderedBack = [...dayOffsetsBack].sort((a, b) => b - a);
  const oldestBack = orderedBack[0] ?? 0;
  return orderedBack.map((daysBack, index) => {
    const diaryDate = shiftDiaryDate(referenceDate, -daysBack);
    const elapsedDays = oldestBack - daysBack;
    const weightKg = startKg + (weeklyDeltaKg / 7) * elapsedDays;
    return {
      id: `00000000-0000-4000-8000-000000001${String(index).padStart(3, '0')}`,
      ownerId: OWNER_ID,
      revision: 1,
      createdAt: `${diaryDate}T08:00:00.000Z`,
      updatedAt: `${diaryDate}T08:00:00.000Z`,
      diaryDate,
      weightKg,
      loggedAt: `${diaryDate}T08:00:00.000Z`,
      deletedAt: null,
    };
  });
}

function makeDiaryEntry(
  diaryDate: string,
  calories: number,
  idx: number,
): DiaryEntry {
  return {
    id: `00000000-0000-4000-8000-000000002${String(idx).padStart(3, '0')}`,
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: `${diaryDate}T12:00:00.000Z`,
    updatedAt: `${diaryDate}T12:00:00.000Z`,
    diaryDate,
    meal: 'LUNCH',
    name: 'Repas',
    grams: null,
    source: 'QUICK_ADD',
    foodId: null,
    nutrients: { energy_kcal: { value: calories, unit: 'kcal' } },
    loggedAt: `${diaryDate}T12:00:00.000Z`,
    deletedAt: null,
  };
}

describe('P3-09: Caloric adherence (7d/30d) & MacroFactor-style observed TDEE', () => {
  it('computes 7d and 30d caloric adherence within ±10% on logged days only', () => {
    // 20 logged days in the last 30d:
    // Days 0..12 (older than 7d): 13 days at 2000 kcal (within ±10% of 2000)
    // Last 7 days: [1800 (in), 2200 (in), 2000 (in), 2050 (in), 2500 (out), 1500 (out), unlogged]
    const samples: DailyCalorieSample[] = [];
    for (let back = 25; back >= 13; back -= 1) {
      samples.push({
        diaryDate: shiftDiaryDate(REF_DATE, -back),
        calories: 2000,
      });
    }
    const recent = [
      { back: 6, kcal: 1800 }, // exact -10% boundary -> in
      { back: 5, kcal: 2200 }, // exact +10% boundary -> in
      { back: 4, kcal: 2000 }, // in
      { back: 3, kcal: 2050 }, // in
      { back: 2, kcal: 2500 }, // out (> +10%)
      { back: 1, kcal: 1500 }, // out (< -10%)
      // back 0 is unlogged (must NOT be counted as 0 kcal)
    ];
    for (const item of recent) {
      samples.push({
        diaryDate: shiftDiaryDate(REF_DATE, -item.back),
        calories: item.kcal,
      });
    }

    const report = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      dailyCalories: samples,
      weightEntries: [],
      targetCalories: 2000,
      goalType: 'MAINTAIN',
    });

    // 7d window: 6 logged days, 4 within ±10% -> 66.7%, avg = 12050/6 = 2008
    expect(report.adherence7d.loggedDays).toBe(6);
    expect(report.adherence7d.daysWithinTarget).toBe(4);
    expect(report.adherence7d.adherencePercent).toBe(66.7);
    expect(report.adherence7d.averageCalories).toBe(2008);

    // 30d window: 19 logged days, 17 within ±10% -> 89.5%
    expect(report.adherence30d.loggedDays).toBe(19);
    expect(report.adherence30d.daysWithinTarget).toBe(17);
    expect(report.adherence30d.adherencePercent).toBe(89.5);
    expect(report.isMedicalAdvice).toBe(false);
    expect(report.disclaimerKey).toBe('progress.tdee.disclaimer');
  });

  it('estimates observed TDEE accurately on weight loss (CUT) and caps extreme weekly drops at -250 kcal', () => {
    // Case A: On-track cut (-0.5 kg/week at 2000 kcal -> observed TDEE = 2550 kcal, target 2000 kcal -> KEEP)
    const onTrackWeights = makeWeightSeries(
      REF_DATE,
      [28, 21, 14, 7, 0],
      80,
      -0.5,
    );
    const onTrackCalories = makeDailyCalories(REF_DATE, 28, () => 2000);

    const onTrack = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      dailyCalories: onTrackCalories,
      weightEntries: onTrackWeights,
      targetCalories: 2000,
      goalType: 'CUT',
      weeklyRateKg: 0.5,
      biologicalSex: 'MALE',
    });

    expect(onTrack.status).toBe('READY');
    expect(onTrack.weeklyWeightDeltaKg).toBeCloseTo(-0.5, 2);
    expect(onTrack.estimatedTdeeKcal).toBe(2550);
    expect(onTrack.suggestion?.direction).toBe('KEEP');
    expect(onTrack.suggestion?.suggestedTargetCalories).toBe(2000);
    expect(onTrack.suggestion?.adjustmentKcal).toBe(0);

    // Case B: Slow cut (-0.1 kg/week at 2000 kcal -> observed TDEE = 2110 kcal, ideal = 1560 kcal,
    // raw delta = -440 kcal -> capped at -250 kcal -> suggests 1750 kcal)
    const slowCutWeights = makeWeightSeries(
      REF_DATE,
      [28, 24, 20, 16, 12, 8, 4, 0],
      80,
      -0.1,
    );
    const slowCut = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      dailyCalories: onTrackCalories,
      weightEntries: slowCutWeights,
      targetCalories: 2000,
      goalType: 'CUT',
      weeklyRateKg: 0.5,
      biologicalSex: 'MALE',
    });

    expect(slowCut.status).toBe('READY');
    expect(slowCut.estimatedTdeeKcal).toBe(2110);
    expect(slowCut.suggestion?.direction).toBe('DECREASE');
    expect(slowCut.suggestion?.cappedByMaxStep).toBe(true);
    expect(slowCut.suggestion?.adjustmentKcal).toBe(
      -MAX_WEEKLY_ADJUSTMENT_KCAL,
    );
    expect(slowCut.suggestion?.suggestedTargetCalories).toBe(1750);
    expect(slowCut.suggestion?.clampedToSafetyFloor).toBe(false);
  });

  it('estimates observed TDEE on maintenance (MAINTAIN) and suggests realistic calorie increase', () => {
    const flatWeights = makeWeightSeries(
      REF_DATE,
      Array.from({ length: 21 }, (_, i) => i),
      75,
      0,
    );
    const calories = makeDailyCalories(REF_DATE, 21, () => 2400);

    const report = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      dailyCalories: calories,
      weightEntries: flatWeights,
      targetCalories: 2200,
      goalType: 'MAINTAIN',
    });

    expect(report.status).toBe('READY');
    expect(report.weeklyWeightDeltaKg).toBe(0);
    expect(report.estimatedTdeeKcal).toBe(2400);
    expect(report.suggestion?.direction).toBe('INCREASE');
    expect(report.suggestion?.adjustmentKcal).toBe(200);
    expect(report.suggestion?.suggestedTargetCalories).toBe(2400);
    expect(report.suggestion?.cappedByMaxStep).toBe(false);
  });

  it('estimates observed TDEE on muscle gain (BULK) and caps weekly increase at +250 kcal', () => {
    // Weight flat at 2800 kcal while goal is BULK (+0.25 kg/wk = +275 kcal) -> raw +275 capped to +250
    const flatWeights = makeWeightSeries(REF_DATE, [21, 14, 7, 0], 70, 0);
    const diaryEntries: DiaryEntry[] = Array.from({ length: 18 }, (_, i) =>
      makeDiaryEntry(shiftDiaryDate(REF_DATE, -i), 2800, i),
    );

    const report = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      diaryEntries,
      weightEntries: flatWeights,
      targetCalories: 2800,
      fitnessGoal: 'MUSCLE_GAIN',
      biologicalSex: 'MALE',
    });

    expect(report.status).toBe('READY');
    expect(report.goalType).toBe('BULK');
    expect(report.estimatedTdeeKcal).toBe(2800);
    expect(report.suggestion?.direction).toBe('INCREASE');
    expect(report.suggestion?.cappedByMaxStep).toBe(true);
    expect(report.suggestion?.adjustmentKcal).toBe(MAX_WEEKLY_ADJUSTMENT_KCAL);
    expect(report.suggestion?.suggestedTargetCalories).toBe(3050);

    // Gaining +0.25 kg/wk at 2800 kcal -> observed TDEE = 2525 kcal -> ideal = 2800 -> KEEP
    const steadyBulkWeights = makeWeightSeries(
      REF_DATE,
      [21, 14, 7, 0],
      70,
      0.25,
    );
    const steadyBulk = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      diaryEntries,
      weightEntries: steadyBulkWeights,
      targetCalories: 2800,
      goalType: 'BULK',
      weeklyRateKg: 0.25,
    });
    expect(steadyBulk.estimatedTdeeKcal).toBe(2525);
    expect(steadyBulk.suggestion?.direction).toBe('KEEP');
  });

  it('enforces biological safety floors (1200 kcal female/unspecified, 1500 kcal male)', () => {
    const flatWeights = makeWeightSeries(REF_DATE, [21, 14, 7, 0], 60, 0);

    // Female cut: eating 1450 kcal, target 1350 kcal -> ideal 1450 - 550 = 900 kcal -> clamped to 1200 kcal
    const femaleReport = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      dailyCalories: makeDailyCalories(REF_DATE, 20, () => 1450),
      weightEntries: flatWeights,
      targetCalories: 1350,
      goalType: 'CUT',
      biologicalSex: 'FEMALE',
    });
    expect(femaleReport.safetyFloorKcal).toBe(MIN_SAFE_CALORIES_FEMALE);
    expect(femaleReport.suggestion?.clampedToSafetyFloor).toBe(true);
    expect(femaleReport.suggestion?.suggestedTargetCalories).toBe(1200);
    expect(femaleReport.suggestion?.adjustmentKcal).toBe(-150);

    // Male cut: eating 1750 kcal, target 1650 kcal -> ideal 1750 - 550 = 1200 kcal -> clamped to 1500 kcal
    const maleReport = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      dailyCalories: makeDailyCalories(REF_DATE, 20, () => 1750),
      weightEntries: flatWeights,
      targetCalories: 1650,
      goalType: 'CUT',
      biologicalSex: 'MALE',
    });
    expect(maleReport.safetyFloorKcal).toBe(MIN_SAFE_CALORIES_MALE);
    expect(maleReport.suggestion?.clampedToSafetyFloor).toBe(true);
    expect(maleReport.suggestion?.suggestedTargetCalories).toBe(1500);
    expect(maleReport.suggestion?.adjustmentKcal).toBe(-150);

    expect(resolveSafetyFloorCalories('MALE')).toBe(1500);
    expect(resolveSafetyFloorCalories('FEMALE')).toBe(1200);
    expect(resolveSafetyFloorCalories('UNSPECIFIED')).toBe(1200);
    expect(resolveEnergyGoalType(undefined, 'FAT_LOSS')).toBe('CUT');
    expect(resolveEnergyGoalType(undefined, 'MUSCLE_GAIN')).toBe('BULK');
    expect(resolveEnergyGoalType(undefined, 'RECOMPOSITION')).toBe('MAINTAIN');
  });

  it('guards against insufficient logged days, insufficient weigh-ins, and cramped weight spans', () => {
    // Only 10 food days + 4 weigh-ins -> NEEDS_MORE_FOOD_DAYS
    const lowFood = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      dailyCalories: makeDailyCalories(REF_DATE, 10, () => 2100),
      weightEntries: makeWeightSeries(REF_DATE, [21, 14, 7, 0], 80, -0.3),
      targetCalories: 2100,
    });
    expect(lowFood.status).toBe('INSUFFICIENT_DATA');
    expect(lowFood.insufficientReasons).toEqual(['NEEDS_MORE_FOOD_DAYS']);
    expect(lowFood.estimatedTdeeKcal).toBeNull();
    expect(lowFood.suggestion).toBeNull();
    expect(lowFood.adherence30d.loggedDays).toBe(10);
    expect(lowFood.adherence30d.adherencePercent).toBe(100);

    // 16 food days + only 3 weigh-ins -> NEEDS_MORE_WEIGH_INS
    const lowWeights = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      dailyCalories: makeDailyCalories(REF_DATE, 16, () => 2100),
      weightEntries: makeWeightSeries(REF_DATE, [14, 7, 0], 80, -0.3),
      targetCalories: 2100,
    });
    expect(lowWeights.status).toBe('INSUFFICIENT_DATA');
    expect(lowWeights.insufficientReasons).toEqual(['NEEDS_MORE_WEIGH_INS']);
    expect(lowWeights.estimatedTdeeKcal).toBeNull();

    // 16 food days + 4 weigh-ins crammed into 4 consecutive days -> NEEDS_LONGER_WEIGHT_SPAN
    const shortSpan = computeTdeeAdherenceReport({
      referenceDate: REF_DATE,
      dailyCalories: makeDailyCalories(REF_DATE, 16, () => 2100),
      weightEntries: makeWeightSeries(REF_DATE, [3, 2, 1, 0], 80, -0.3),
      targetCalories: 2100,
    });
    expect(shortSpan.status).toBe('INSUFFICIENT_DATA');
    expect(shortSpan.insufficientReasons).toEqual(['NEEDS_LONGER_WEIGHT_SPAN']);
    expect(shortSpan.estimatedTdeeKcal).toBeNull();
  });
});
