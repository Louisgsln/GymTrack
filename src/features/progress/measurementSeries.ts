import type {
  MeasurementEntry,
  MeasurementUnit,
} from '../../types/healthProgress';
import { shiftDiaryDate } from '../nutrition/diaryOperations';
import { measurementForDisplay } from './body';

export const MEASUREMENT_CHART_PERIODS = ['30D', '90D', 'ALL'] as const;
export type MeasurementChartPeriod = (typeof MEASUREMENT_CHART_PERIODS)[number];

const MEASUREMENT_PERIOD_DAYS: Record<
  Exclude<MeasurementChartPeriod, 'ALL'>,
  number
> = {
  '30D': 30,
  '90D': 90,
};

export interface MeasurementSeriesPoint {
  diaryDate: string;
  dateMs: number;
  value: number;
  unitLabel: string;
}

export interface MeasurementSeriesSummary {
  period: MeasurementChartPeriod;
  points: MeasurementSeriesPoint[];
  latest: MeasurementSeriesPoint | null;
  first: MeasurementSeriesPoint | null;
  delta: number | null;
  spanDays: number;
  min: number | null;
  max: number | null;
  unitLabel: string;
}

export function computeMeasurementSeries(
  entries: readonly MeasurementEntry[],
  options: {
    measurementTypeId: string;
    unit: MeasurementUnit;
    period: MeasurementChartPeriod;
    referenceDate: string;
    measurementSystem?: 'metric' | 'imperial';
  },
): MeasurementSeriesSummary {
  const {
    measurementTypeId,
    unit,
    period,
    referenceDate,
    measurementSystem = 'metric',
  } = options;

  const startDate =
    period === 'ALL'
      ? null
      : shiftDiaryDate(referenceDate, -(MEASUREMENT_PERIOD_DAYS[period] - 1));

  const perDay = new Map<string, MeasurementEntry>();
  for (const entry of entries) {
    if (entry.deletedAt || entry.measurementTypeId !== measurementTypeId) {
      continue;
    }
    if (entry.diaryDate > referenceDate) continue;
    if (startDate !== null && entry.diaryDate < startDate) continue;

    const existing = perDay.get(entry.diaryDate);
    if (
      !existing ||
      entry.loggedAt > existing.loggedAt ||
      (entry.loggedAt === existing.loggedAt && entry.id > existing.id)
    ) {
      perDay.set(entry.diaryDate, entry);
    }
  }

  const defaultUnitLabel = measurementForDisplay(
    1,
    unit,
    measurementSystem,
  ).unitLabel;

  const points: MeasurementSeriesPoint[] = [...perDay.values()]
    .sort((a, b) => a.diaryDate.localeCompare(b.diaryDate))
    .map((entry) => {
      const display = measurementForDisplay(
        entry.valueCanonical,
        entry.unit,
        measurementSystem,
      );
      return {
        diaryDate: entry.diaryDate,
        dateMs: Date.parse(entry.diaryDate + 'T00:00:00Z'),
        value: display.value,
        unitLabel: display.unitLabel,
      };
    });

  if (points.length === 0) {
    return {
      period,
      points: [],
      latest: null,
      first: null,
      delta: null,
      spanDays: 0,
      min: null,
      max: null,
      unitLabel: defaultUnitLabel,
    };
  }

  const first = points[0]!;
  const latest = points[points.length - 1]!;
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const spanDays = Math.max(
    0,
    Math.round((latest.dateMs - first.dateMs) / 86_400_000),
  );
  const delta =
    points.length >= 2
      ? Math.round((latest.value - first.value) * 100) / 100
      : null;

  return {
    period,
    points,
    latest,
    first,
    delta,
    spanDays,
    min,
    max,
    unitLabel: latest.unitLabel,
  };
}
