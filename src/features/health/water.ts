import {
  waterDisplayUnitSchema,
  waterPrefsSchema,
  type WaterDisplayUnit,
  type WaterLog,
  type WaterPrefs,
} from '../../types/healthProgress';
import { DomainError } from '../../utils/errors';
import {
  assertValidDiaryDate,
  enumerateDateRange,
} from '../nutrition/diaryOperations';

export const ML_PER_LITER = 1000;
export const ML_PER_FLUID_OZ = 29.5735295625;
export const MAX_WATER_AMOUNT_ML = 20000;

export const DEFAULT_WATER_PREFS: WaterPrefs = {
  dailyGoalMl: 2500,
  preferredUnit: 'ml',
  quickPresetsMl: [250, 500, 750],
};

export interface DayWaterSummary {
  diaryDate: string;
  totalMl: number;
  goalMl: number;
  remainingMl: number;
  percent: number;
  goalMet: boolean;
  logs: WaterLog[];
}

export interface WaterHistoryDay {
  diaryDate: string;
  totalMl: number;
  goalMl: number;
  goalMet: boolean;
  logCount: number;
}

export interface WaterHistorySummary {
  startDate: string;
  endDate: string;
  goalMl: number;
  days: WaterHistoryDay[];
  totalMl: number;
  averageMl: number;
  daysGoalMet: number;
  daysLogged: number;
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  const rounded = Math.round((value + Number.EPSILON) * factor) / factor;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function assertFiniteNonNegative(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new DomainError('INVALID_WATER_AMOUNT');
  }
  return value;
}

/** Validate a positive hydration log amount in canonical milliliters `(0, 20000]`. */
export function assertValidWaterAmountMl(amountMl: number): number {
  if (
    typeof amountMl !== 'number' ||
    !Number.isFinite(amountMl) ||
    amountMl <= 0 ||
    amountMl > MAX_WATER_AMOUNT_ML
  ) {
    throw new DomainError('INVALID_WATER_AMOUNT');
  }
  return amountMl;
}

/** Lossless conversion from milliliters to liters. */
export function mlToLiters(ml: number): number {
  return assertFiniteNonNegative(ml) / ML_PER_LITER;
}

/** Lossless conversion from liters to milliliters. */
export function litersToMl(liters: number): number {
  return assertFiniteNonNegative(liters) * ML_PER_LITER;
}

/** Lossless conversion from milliliters to US fluid ounces. */
export function mlToFluidOz(ml: number): number {
  return assertFiniteNonNegative(ml) / ML_PER_FLUID_OZ;
}

/** Lossless conversion from US fluid ounces to milliliters. */
export function fluidOzToMl(fluidOz: number): number {
  return assertFiniteNonNegative(fluidOz) * ML_PER_FLUID_OZ;
}

/** Convert an amount in a display unit (`ml`, `L`, `oz`) to canonical milliliters losslessly. */
export function unitAmountToMl(amount: number, unit: WaterDisplayUnit): number {
  const validUnit = waterDisplayUnitSchema.safeParse(unit);
  if (!validUnit.success) {
    throw new DomainError('INVALID_WATER_AMOUNT');
  }
  if (validUnit.data === 'L') return litersToMl(amount);
  if (validUnit.data === 'oz') return fluidOzToMl(amount);
  return assertFiniteNonNegative(amount);
}

/** Convert once at the display boundary, without rounding persisted quantities. */
export function waterDisplayValue(ml: number, unit: WaterDisplayUnit): number {
  const validMl = assertFiniteNonNegative(ml);
  const validUnit = waterDisplayUnitSchema.safeParse(unit);
  if (!validUnit.success) {
    throw new DomainError('INVALID_WATER_AMOUNT');
  }
  if (validUnit.data === 'L') return roundTo(mlToLiters(validMl), 2);
  if (validUnit.data === 'oz') return roundTo(mlToFluidOz(validMl), 1);
  return roundTo(validMl, 1);
}

/** Format a canonical milliliter value for display in `ml`, `L`, or `oz` without mutating source data. */
export function formatWaterAmount(ml: number, unit: WaterDisplayUnit): string {
  return `${waterDisplayValue(ml, unit)} ${unit}`;
}

/** Clone default hydration preferences safely. */
export function cloneDefaultWaterPrefs(): WaterPrefs {
  return {
    dailyGoalMl: DEFAULT_WATER_PREFS.dailyGoalMl,
    preferredUnit: DEFAULT_WATER_PREFS.preferredUnit,
    quickPresetsMl: [...DEFAULT_WATER_PREFS.quickPresetsMl],
  };
}

/** Validate and normalize `WaterPrefs`, throwing `INVALID_WATER_AMOUNT` on invalid input. */
export function normalizeWaterPrefs(input: Partial<WaterPrefs>): WaterPrefs {
  const merged = {
    ...cloneDefaultWaterPrefs(),
    ...input,
  };
  const parsed = waterPrefsSchema.safeParse(merged);
  if (!parsed.success) {
    throw new DomainError('INVALID_WATER_AMOUNT');
  }
  return {
    dailyGoalMl: parsed.data.dailyGoalMl,
    preferredUnit: parsed.data.preferredUnit,
    quickPresetsMl: [...parsed.data.quickPresetsMl],
  };
}

/** Compute daily water progress from canonical milliliter logs and target goal. */
export function summarizeDayWater(
  diaryDate: string,
  logs: readonly WaterLog[],
  goalMl: number,
): DayWaterSummary {
  assertValidDiaryDate(diaryDate);
  const validGoalMl = assertValidWaterAmountMl(goalMl);

  const liveLogs = logs
    .filter((log) => !log.deletedAt && log.diaryDate === diaryDate)
    .sort(
      (a, b) =>
        a.loggedAt.localeCompare(b.loggedAt) ||
        a.createdAt.localeCompare(b.createdAt) ||
        a.id.localeCompare(b.id),
    );

  const totalMl = roundTo(
    liveLogs.reduce((sum, log) => sum + log.amountMl, 0),
    2,
  );
  const remainingMl = Math.max(0, roundTo(validGoalMl - totalMl, 2));
  const percent = roundTo((totalMl / validGoalMl) * 100, 1);

  return {
    diaryDate,
    totalMl,
    goalMl: validGoalMl,
    remainingMl,
    percent,
    goalMet: totalMl >= validGoalMl,
    logs: liveLogs,
  };
}

/** Compute hydration history across an inclusive date range (daily totals, average, daysGoalMet). */
export function summarizeWaterHistory(
  startDate: string,
  endDate: string,
  logs: readonly WaterLog[],
  goalMl: number,
  maxDays = 90,
): WaterHistorySummary {
  const validGoalMl = assertValidWaterAmountMl(goalMl);
  const dates = enumerateDateRange(startDate, endDate, maxDays);

  const totalsByDate = new Map<string, { totalMl: number; logCount: number }>();
  for (const date of dates) {
    totalsByDate.set(date, { totalMl: 0, logCount: 0 });
  }

  for (const log of logs) {
    if (log.deletedAt) continue;
    const bucket = totalsByDate.get(log.diaryDate);
    if (!bucket) continue;
    bucket.totalMl += log.amountMl;
    bucket.logCount += 1;
  }

  const days: WaterHistoryDay[] = dates.map((diaryDate) => {
    const bucket = totalsByDate.get(diaryDate)!;
    const totalMl = roundTo(bucket.totalMl, 2);
    return {
      diaryDate,
      totalMl,
      goalMl: validGoalMl,
      goalMet: totalMl >= validGoalMl,
      logCount: bucket.logCount,
    };
  });

  const totalMl = roundTo(
    days.reduce((sum, day) => sum + day.totalMl, 0),
    2,
  );
  const averageMl = days.length > 0 ? roundTo(totalMl / days.length, 2) : 0;
  const daysGoalMet = days.filter((day) => day.goalMet).length;
  const daysLogged = days.filter((day) => day.logCount > 0).length;

  return {
    startDate,
    endDate,
    goalMl: validGoalMl,
    days,
    totalMl,
    averageMl,
    daysGoalMet,
    daysLogged,
  };
}
