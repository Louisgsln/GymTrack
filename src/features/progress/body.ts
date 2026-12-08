import {
  assertValidDiaryDate,
  shiftDiaryDate,
} from '../nutrition/diaryOperations';
import type {
  MeasurementEntry,
  MeasurementType,
  MeasurementUnit,
  WeightEntry,
} from '../../types/healthProgress';
import { DomainError } from '../../utils/errors';

export const KG_PER_LB = 0.45359237;
export const CM_PER_INCH = 2.54;

export const WEIGHT_TREND_PERIODS = ['7D', '30D', '90D', '1Y', 'ALL'] as const;
export type WeightTrendPeriod = (typeof WEIGHT_TREND_PERIODS)[number];

export interface DefaultMeasurementTypeSpec {
  readonly key: string;
  readonly labelEn: string;
  readonly labelFr: string;
  readonly unit: MeasurementUnit;
}

export const DEFAULT_MEASUREMENT_TYPES: readonly DefaultMeasurementTypeSpec[] =
  [
    { key: 'waist', labelEn: 'Waist', labelFr: 'Tour de taille', unit: 'cm' },
    { key: 'chest', labelEn: 'Chest', labelFr: 'Poitrine', unit: 'cm' },
    { key: 'hips', labelEn: 'Hips', labelFr: 'Hanches', unit: 'cm' },
    {
      key: 'left_arm',
      labelEn: 'Left arm',
      labelFr: 'Bras gauche',
      unit: 'cm',
    },
    {
      key: 'right_arm',
      labelEn: 'Right arm',
      labelFr: 'Bras droit',
      unit: 'cm',
    },
    {
      key: 'left_thigh',
      labelEn: 'Left thigh',
      labelFr: 'Cuisse gauche',
      unit: 'cm',
    },
    {
      key: 'right_thigh',
      labelEn: 'Right thigh',
      labelFr: 'Cuisse droite',
      unit: 'cm',
    },
    { key: 'neck', labelEn: 'Neck', labelFr: 'Cou', unit: 'cm' },
    {
      key: 'body_fat',
      labelEn: 'Body fat',
      labelFr: 'Masse grasse',
      unit: 'percent',
    },
  ] as const;

export function measurementLabel(
  type: Pick<MeasurementType, 'key' | 'label' | 'isDefault'>,
  locale: 'fr' | 'en',
): string {
  const spec = DEFAULT_MEASUREMENT_TYPES.find((item) => item.key === type.key);
  if (
    !type.isDefault ||
    !spec ||
    (type.label !== spec.labelEn && type.label !== spec.labelFr)
  )
    return type.label;
  return locale === 'fr' ? spec.labelFr : spec.labelEn;
}

function assertFiniteNumber(
  value: number,
  code: 'INVALID_WEIGHT' | 'INVALID_MEASUREMENT',
): void {
  if (!Number.isFinite(value)) {
    throw new DomainError(code);
  }
}

/** Lossless canonical kg -> lb display conversion. */
export function kgToLb(kg: number): number {
  assertFiniteNumber(kg, 'INVALID_WEIGHT');
  return kg / KG_PER_LB;
}

/** Lossless lb -> canonical kg conversion. */
export function lbToKg(lb: number): number {
  assertFiniteNumber(lb, 'INVALID_WEIGHT');
  return lb * KG_PER_LB;
}

/** Lossless canonical cm -> inches display conversion. */
export function cmToInches(cm: number): number {
  assertFiniteNumber(cm, 'INVALID_MEASUREMENT');
  return cm / CM_PER_INCH;
}

/** Lossless inches -> canonical cm conversion. */
export function inchesToCm(inches: number): number {
  assertFiniteNumber(inches, 'INVALID_MEASUREMENT');
  return inches * CM_PER_INCH;
}

/** Convert canonical weight (kg) to display unit (`kg` or `lb`) without rounding. */
export function weightForDisplay(weightKg: number, unit: 'kg' | 'lb'): number {
  return unit === 'lb' ? kgToLb(weightKg) : weightKg;
}

/** Convert canonical measurement value to metric or imperial display value + unit suffix. */
export function measurementForDisplay(
  valueCanonical: number,
  unit: MeasurementUnit,
  system: 'metric' | 'imperial' = 'metric',
): { value: number; unitLabel: string } {
  if (unit === 'percent') {
    return { value: valueCanonical, unitLabel: '%' };
  }
  if (unit === 'mm') {
    return { value: valueCanonical, unitLabel: 'mm' };
  }
  if (system === 'imperial') {
    return { value: cmToInches(valueCanonical), unitLabel: 'in' };
  }
  return { value: valueCanonical, unitLabel: 'cm' };
}

export interface WeightTrendPoint {
  entryId: string;
  diaryDate: string;
  loggedAt: string;
  weightKg: number;
  bodyFatPercent?: number;
  movingAverage7dKg: number;
}

export interface WeightTrendSummary {
  period: WeightTrendPeriod;
  referenceDate: string | null;
  points: WeightTrendPoint[];
  latestKg: number | null;
  minKg: number | null;
  maxKg: number | null;
  startKg: number | null;
  deltaKg: number | null;
  latestMovingAverage7dKg: number | null;
}

const PERIOD_SPAN_DAYS: Record<Exclude<WeightTrendPeriod, 'ALL'>, number> = {
  '7D': 7,
  '30D': 30,
  '90D': 90,
  '1Y': 365,
};

function round4(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

/**
 * Compute chronological weight series, 7-day rolling moving average, and period summary.
 * Rolling 7-day averages are computed across the full active history before slicing to the
 * requested period so boundary points retain accurate trailing context.
 */
export function computeWeightTrend(
  entries: readonly WeightEntry[],
  options: { period?: WeightTrendPeriod; referenceDate?: string } = {},
): WeightTrendSummary {
  const period: WeightTrendPeriod = options.period ?? 'ALL';
  if (options.referenceDate !== undefined) {
    assertValidDiaryDate(options.referenceDate);
  }

  const active = entries
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        a.diaryDate.localeCompare(b.diaryDate) ||
        a.loggedAt.localeCompare(b.loggedAt) ||
        a.id.localeCompare(b.id),
    );

  if (active.length === 0) {
    return {
      period,
      referenceDate: options.referenceDate ?? null,
      points: [],
      latestKg: null,
      minKg: null,
      maxKg: null,
      startKg: null,
      deltaKg: null,
      latestMovingAverage7dKg: null,
    };
  }

  // Compute trailing 7-day rolling moving average for each chronological entry.
  // Multiple weigh-ins on the same calendar day are averaged per day so one day never dominates.
  const allPoints: WeightTrendPoint[] = [];
  for (let i = 0; i < active.length; i += 1) {
    const current = active[i]!;
    const windowStart = shiftDiaryDate(current.diaryDate, -6);

    const perDay = new Map<string, { sum: number; count: number }>();
    for (let j = i; j >= 0; j -= 1) {
      const candidate = active[j]!;
      if (candidate.diaryDate < windowStart) break;
      const bucket = perDay.get(candidate.diaryDate);
      if (bucket) {
        bucket.sum += candidate.weightKg;
        bucket.count += 1;
      } else {
        perDay.set(candidate.diaryDate, {
          sum: candidate.weightKg,
          count: 1,
        });
      }
    }

    let dayMeanSum = 0;
    for (const bucket of perDay.values()) {
      dayMeanSum += bucket.sum / bucket.count;
    }
    const movingAverage7dKg = round4(dayMeanSum / perDay.size);

    allPoints.push({
      entryId: current.id,
      diaryDate: current.diaryDate,
      loggedAt: current.loggedAt,
      weightKg: current.weightKg,
      ...(current.bodyFatPercent !== undefined
        ? { bodyFatPercent: current.bodyFatPercent }
        : {}),
      movingAverage7dKg,
    });
  }

  const refDate =
    options.referenceDate ?? allPoints[allPoints.length - 1]!.diaryDate;

  let points: WeightTrendPoint[];
  if (period === 'ALL') {
    points = options.referenceDate
      ? allPoints.filter((point) => point.diaryDate <= refDate)
      : allPoints;
  } else {
    const startDate = shiftDiaryDate(refDate, -(PERIOD_SPAN_DAYS[period] - 1));
    points = allPoints.filter(
      (point) => point.diaryDate >= startDate && point.diaryDate <= refDate,
    );
  }

  if (points.length === 0) {
    return {
      period,
      referenceDate: refDate,
      points: [],
      latestKg: null,
      minKg: null,
      maxKg: null,
      startKg: null,
      deltaKg: null,
      latestMovingAverage7dKg: null,
    };
  }

  let minKg = points[0]!.weightKg;
  let maxKg = points[0]!.weightKg;
  for (const point of points) {
    if (point.weightKg < minKg) minKg = point.weightKg;
    if (point.weightKg > maxKg) maxKg = point.weightKg;
  }

  const first = points[0]!;
  const latest = points[points.length - 1]!;

  return {
    period,
    referenceDate: refDate,
    points,
    latestKg: latest.weightKg,
    minKg,
    maxKg,
    startKg: first.weightKg,
    deltaKg: round4(latest.weightKg - first.weightKg),
    latestMovingAverage7dKg: latest.movingAverage7dKg,
  };
}

export interface MeasurementLatestDelta {
  measurementTypeId: string;
  key: string;
  label: string;
  unit: MeasurementUnit;
  latestValue: number;
  latestDate: string;
  previousValue?: number;
  previousDate?: string;
  delta?: number;
}

/** Compute latest value and delta vs previous measurement for each active measurement type that has logs. */
export function computeMeasurementDeltas(
  types: readonly MeasurementType[],
  entries: readonly MeasurementEntry[],
  referenceDate?: string,
): MeasurementLatestDelta[] {
  if (referenceDate !== undefined) {
    assertValidDiaryDate(referenceDate);
  }

  const activeEntries = entries.filter(
    (entry) =>
      !entry.deletedAt &&
      (referenceDate === undefined || entry.diaryDate <= referenceDate),
  );

  const byType = new Map<string, MeasurementEntry[]>();
  for (const entry of activeEntries) {
    const list = byType.get(entry.measurementTypeId);
    if (list) {
      list.push(entry);
    } else {
      byType.set(entry.measurementTypeId, [entry]);
    }
  }

  const activeTypes = [...types]
    .filter((type) => !type.deletedAt && !type.archived)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

  const results: MeasurementLatestDelta[] = [];
  for (const type of activeTypes) {
    const list = byType.get(type.id);
    if (!list || list.length === 0) continue;

    list.sort(
      (a, b) =>
        b.diaryDate.localeCompare(a.diaryDate) ||
        b.loggedAt.localeCompare(a.loggedAt) ||
        b.id.localeCompare(a.id),
    );

    const latest = list[0]!;
    const previous = list[1];
    results.push({
      measurementTypeId: type.id,
      key: type.key,
      label: type.label,
      unit: type.unit,
      latestValue: latest.valueCanonical,
      latestDate: latest.diaryDate,
      ...(previous
        ? {
            previousValue: previous.valueCanonical,
            previousDate: previous.diaryDate,
            delta: round4(latest.valueCanonical - previous.valueCanonical),
          }
        : {}),
    });
  }

  return results;
}
