import { WeightChart } from './WeightChart';
import React, { useId, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tProgress, type ProgressKey } from '../../i18n/progress';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  measurementUnits,
  type MeasurementEntry,
  type MeasurementType,
  type MeasurementUnit,
  type WeightEntry,
} from '../../types/healthProgress';
import { shiftDiaryDate } from '../nutrition/diaryOperations';
import {
  computeWeightTrend,
  inchesToCm,
  lbToKg,
  measurementForDisplay,
  WEIGHT_TREND_PERIODS,
  weightForDisplay,
  type WeightTrendPeriod,
} from './body';

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const WEIGHT_HISTORY_PAGE_SIZE = 30;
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

function formatLocaleSigned(
  value: number,
  unitLabel: string,
  locale: 'fr' | 'en',
): string {
  const formatter = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
  });
  if (Math.abs(value) < 0.05) {
    return `0 ${unitLabel}`;
  }
  const sign = value > 0 ? '+' : '−';
  return `${sign}${formatter.format(Math.abs(value))} ${unitLabel}`;
}

function MeasurementTrendCard({
  label,
  locale,
  period,
  onPeriodChange,
  series,
}: {
  label: string;
  locale: 'fr' | 'en';
  period: MeasurementChartPeriod;
  onPeriodChange: (next: MeasurementChartPeriod) => void;
  series: MeasurementSeriesSummary;
}) {
  const theme = useTheme();
  const gradientId = 'measFill' + useId().replace(/[^a-zA-Z0-9]/g, '');

  const numFormat = new Intl.NumberFormat(locale, {
    maximumFractionDigits: 1,
  }).format;
  const dateFormat = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format;

  const deltaLabel = useMemo(() => {
    if (series.delta === null) return null;
    const formattedDelta = formatLocaleSigned(
      series.delta,
      series.unitLabel,
      locale,
    );
    if (period === '30D' || period === '90D') {
      return tProgress(locale, 'progress.body.chart.deltaWindow', {
        delta: formattedDelta,
        days: MEASUREMENT_PERIOD_DAYS[period],
      });
    }
    if (series.spanDays > 0) {
      return tProgress(locale, 'progress.body.chart.deltaWindow', {
        delta: formattedDelta,
        days: series.spanDays,
      });
    }
    return tProgress(locale, 'progress.body.chart.deltaSinceStart', {
      delta: formattedDelta,
    });
  }, [locale, period, series.delta, series.spanDays, series.unitLabel]);

  const width = 320;
  const height = 96;
  const inset = 10;
  const hasLine = series.points.length >= 2;
  const first = series.first;
  const latest = series.latest;

  let linePath = '';
  let areaPath = '';
  const coords: { diaryDate: string; cx: number; cy: number }[] = [];

  if (hasLine && first && latest) {
    const low = series.min ?? latest.value;
    const high = series.max ?? latest.value;
    const mid = (low + high) / 2;
    const dateSpan = Math.max(1, latest.dateMs - first.dateMs);
    const valueSpan = Math.max(1, high - low);

    const xOf = (p: MeasurementSeriesPoint) =>
      inset + ((width - 2 * inset) * (p.dateMs - first.dateMs)) / dateSpan;
    const yOf = (val: number) => 48 - ((val - mid) * 66) / valueSpan;

    for (let i = 0; i < series.points.length; i += 1) {
      const pt = series.points[i]!;
      const cx = xOf(pt);
      const cy = yOf(pt.value);
      coords.push({ diaryDate: pt.diaryDate, cx, cy });
      linePath += `${i === 0 ? 'M' : ' L'}${cx.toFixed(2)} ${cy.toFixed(2)}`;
    }
    areaPath = `${linePath} L${width - inset} ${height - 2} H${inset} Z`;
  }

  const lastCoord = coords[coords.length - 1];

  return (
    <View
      testID="measurement-chart-card"
      style={[
        styles.measurementChartCard,
        { backgroundColor: theme.raised, borderColor: theme.border },
      ]}
    >
      <View style={styles.measurementChartHeader}>
        <Text
          style={[styles.measurementChartTitle, { color: theme.text }]}
          numberOfLines={1}
        >
          {tProgress(locale, 'progress.body.chart.title', { label })}
        </Text>
        <View style={styles.measurementPeriods}>
          {MEASUREMENT_CHART_PERIODS.map((option) => {
            const selected = option === period;
            const periodText = tProgress(
              locale,
              `progress.common.period.${option}` as ProgressKey,
            );
            return (
              <Pressable
                key={option}
                testID={`measurement-period-${option}`}
                accessibilityRole="button"
                accessibilityLabel={tProgress(
                  locale,
                  'progress.body.chart.periodLabel',
                  { period: periodText },
                )}
                accessibilityState={{ selected }}
                onPress={() => onPeriodChange(option)}
                style={[
                  styles.measurementPeriodChip,
                  {
                    backgroundColor: selected ? theme.primary : theme.surface,
                    borderColor: selected ? theme.primary : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.measurementPeriodText,
                    { color: selected ? theme.onPrimary : theme.muted },
                  ]}
                >
                  {periodText}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {latest ? (
        <View style={styles.measurementHeadlineRow}>
          <View style={styles.measurementLatestBlock}>
            <Text style={[styles.measurementCaption, { color: theme.muted }]}>
              {tProgress(locale, 'progress.body.chart.latest')}
            </Text>
            <Text
              testID="measurement-chart-latest"
              style={[styles.measurementLatestValue, { color: theme.text }]}
            >
              {numFormat(latest.value)} {latest.unitLabel}
            </Text>
          </View>
          {deltaLabel ? (
            <View
              testID="measurement-chart-delta"
              style={[
                styles.measurementDeltaBadge,
                { backgroundColor: theme.soft },
              ]}
            >
              <Text
                style={[styles.measurementDeltaText, { color: theme.accent }]}
              >
                {deltaLabel}
              </Text>
            </View>
          ) : null}
        </View>
      ) : (
        <Text style={[styles.measurementCaption, { color: theme.muted }]}>
          {tProgress(locale, 'progress.body.chart.periodEmpty')}
        </Text>
      )}

      {hasLine && first && latest && lastCoord ? (
        <View style={styles.measurementPlotWrap}>
          <View style={styles.measurementPlotBox}>
            <Svg
              testID="measurement-chart-svg"
              viewBox={`0 0 ${width} ${height}`}
              width="100%"
              height="100%"
              accessible={false}
            >
              <Defs>
                <LinearGradient
                  id={gradientId}
                  x1="0%"
                  y1="0%"
                  x2="0%"
                  y2="100%"
                >
                  <Stop
                    offset="0%"
                    stopColor={theme.accent}
                    stopOpacity={0.32}
                  />
                  <Stop
                    offset="100%"
                    stopColor={theme.primary}
                    stopOpacity={0.02}
                  />
                </LinearGradient>
              </Defs>
              <Path
                d="M10 15H310 M10 48H310 M10 81H310"
                stroke={theme.border}
                strokeWidth={0.85}
                strokeDasharray="3 5"
              />
              <Path d={areaPath} fill={`url(#${gradientId})`} />
              <Path
                testID="measurement-chart-line"
                d={linePath}
                fill="none"
                stroke={theme.accent}
                strokeWidth={2.6}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
              {coords.length <= 16 &&
                coords.map((pt) => (
                  <Circle
                    key={pt.diaryDate}
                    cx={pt.cx}
                    cy={pt.cy}
                    r={2.8}
                    fill={theme.accent}
                  />
                ))}
              <Circle
                cx={lastCoord.cx}
                cy={lastCoord.cy}
                r={8.5}
                fill={theme.accent}
                fillOpacity={0.22}
              />
              <Circle
                cx={lastCoord.cx}
                cy={lastCoord.cy}
                r={4.2}
                fill={theme.accent}
                stroke={theme.surface}
                strokeWidth={1.6}
              />
            </Svg>
          </View>
          <View style={styles.measurementAxisRow}>
            <Text style={[styles.measurementAxisText, { color: theme.muted }]}>
              {dateFormat(first.dateMs)}
            </Text>
            {series.points.length >= 5 ? (
              <Text
                style={[styles.measurementAxisText, { color: theme.muted }]}
              >
                {dateFormat((first.dateMs + latest.dateMs) / 2)}
              </Text>
            ) : null}
            <Text style={[styles.measurementAxisText, { color: theme.muted }]}>
              {dateFormat(latest.dateMs)}
            </Text>
          </View>
          {series.min !== null && series.max !== null ? (
            <View style={styles.measurementAxisRow}>
              <Text
                style={[styles.measurementAxisText, { color: theme.muted }]}
              >
                Min. {numFormat(series.min)} {series.unitLabel}
              </Text>
              <Text
                style={[styles.measurementAxisText, { color: theme.muted }]}
              >
                Max. {numFormat(series.max)} {series.unitLabel}
              </Text>
            </View>
          ) : null}
        </View>
      ) : latest ? (
        <Text style={[styles.measurementCaption, { color: theme.muted }]}>
          {tProgress(locale, 'progress.body.chart.needTwo')}
        </Text>
      ) : null}
    </View>
  );
}

export interface BodyMetricsViewProps {
  locale: 'fr' | 'en';
  weightUnit: 'kg' | 'lb';
  measurementSystem?: 'metric' | 'imperial';
  referenceDate: string;
  weightEntries: readonly WeightEntry[];
  measurementTypes: readonly MeasurementType[];
  measurementEntries: readonly MeasurementEntry[];
  onLogWeight(input: {
    diaryDate: string;
    weightKg: number;
    bodyFatPercent?: number;
    note?: string;
  }): Promise<void> | void;
  onDeleteWeight(id: string): Promise<void> | void;
  onCreateMeasurementType(input: {
    label: string;
    unit: MeasurementUnit;
  }): Promise<void> | void;
  onLogMeasurement(input: {
    measurementTypeId: string;
    diaryDate: string;
    valueCanonical: number;
    note?: string;
  }): Promise<void> | void;
  onDeleteMeasurement?(id: string): Promise<void> | void;
}

function formatNumber(value: number, decimals = 1): string {
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return String(rounded);
}

function formatSignedDelta(value: number, unit: string): string {
  const formatted = formatNumber(value, 1);
  if (value > 0) return `+${formatted} ${unit}`;
  return `${formatted} ${unit}`;
}

function parseLocaleDecimal(raw: string): number {
  return Number(raw.trim().replace(',', '.'));
}

export function BodyMetricsView({
  locale,
  weightUnit,
  measurementSystem = 'metric',
  referenceDate,
  weightEntries,
  measurementTypes,
  measurementEntries,
  onLogWeight,
  onDeleteWeight,
  onCreateMeasurementType,
  onLogMeasurement,
  onDeleteMeasurement,
}: BodyMetricsViewProps) {
  const theme = useTheme();
  const yesterdayDate = useMemo(
    () => shiftDiaryDate(referenceDate, -1),
    [referenceDate],
  );
  const [period, setPeriod] = useState<WeightTrendPeriod>('30D');
  const [visibleWeights, setVisibleWeights] = useState(
    WEIGHT_HISTORY_PAGE_SIZE,
  );
  const [weightDate, setWeightDate] = useState(referenceDate);
  const [weightInput, setWeightInput] = useState('');
  const [bodyFatInput, setBodyFatInput] = useState('');
  const [weightNote, setWeightNote] = useState('');
  const [weightError, setWeightError] = useState<string | null>(null);
  const [pendingDeleteWeightId, setPendingDeleteWeightId] = useState<
    string | null
  >(null);

  const activeTypes = useMemo(
    () =>
      [...measurementTypes]
        .filter((type) => !type.deletedAt && !type.archived)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)),
    [measurementTypes],
  );

  const [selectedTypeId, setSelectedTypeId] = useState<string | null>(
    activeTypes[0]?.id ?? null,
  );
  const resolvedSelectedType =
    activeTypes.find((type) => type.id === selectedTypeId) ??
    activeTypes[0] ??
    null;

  const [customTypeLabel, setCustomTypeLabel] = useState('');
  const [customTypeUnit, setCustomTypeUnit] = useState<MeasurementUnit>('cm');
  const [measurementDate, setMeasurementDate] = useState(referenceDate);
  const [measurementPeriod, setMeasurementPeriod] =
    useState<MeasurementChartPeriod>('90D');
  const [measurementValueInput, setMeasurementValueInput] = useState('');
  const [measurementError, setMeasurementError] = useState<string | null>(null);
  const [pendingDeleteMeasurementId, setPendingDeleteMeasurementId] = useState<
    string | null
  >(null);
  const [busy, setBusy] = useState(false);

  const trend = useMemo(
    () => computeWeightTrend(weightEntries, { period, referenceDate }),
    [weightEntries, period, referenceDate],
  );

  const sortedWeights = useMemo(
    () =>
      [...weightEntries]
        .filter((entry) => !entry.deletedAt)
        .sort(
          (a, b) =>
            b.diaryDate.localeCompare(a.diaryDate) ||
            b.loggedAt.localeCompare(a.loggedAt) ||
            b.id.localeCompare(a.id),
        ),
    [weightEntries],
  );

  const selectedMeasurementEntries = useMemo(() => {
    if (!resolvedSelectedType) return [];
    return [...measurementEntries]
      .filter(
        (entry) =>
          !entry.deletedAt &&
          entry.measurementTypeId === resolvedSelectedType.id,
      )
      .sort(
        (a, b) =>
          b.diaryDate.localeCompare(a.diaryDate) ||
          b.loggedAt.localeCompare(a.loggedAt) ||
          b.id.localeCompare(a.id),
      );
  }, [measurementEntries, resolvedSelectedType]);

  const measurementSeries = useMemo(() => {
    if (!resolvedSelectedType) return null;
    return computeMeasurementSeries(measurementEntries, {
      measurementTypeId: resolvedSelectedType.id,
      unit: resolvedSelectedType.unit,
      period: measurementPeriod,
      referenceDate,
      measurementSystem,
    });
  }, [
    measurementEntries,
    resolvedSelectedType,
    measurementPeriod,
    referenceDate,
    measurementSystem,
  ]);

  const handleSaveWeight = async () => {
    if (busy) return;
    const trimmedDate = weightDate.trim();
    if (!ISO_DATE_PATTERN.test(trimmedDate)) {
      setWeightError(tProgress(locale, 'progress.body.invalidDate'));
      return;
    }

    const parsedDisplay = parseLocaleDecimal(weightInput);
    if (!Number.isFinite(parsedDisplay) || parsedDisplay <= 0) {
      setWeightError(tProgress(locale, 'progress.body.invalidWeight'));
      return;
    }
    const weightKg =
      weightUnit === 'lb' ? lbToKg(parsedDisplay) : parsedDisplay;
    if (weightKg < 10 || weightKg > 500) {
      setWeightError(tProgress(locale, 'progress.body.invalidWeight'));
      return;
    }

    let bodyFatPercent: number | undefined;
    if (bodyFatInput.trim().length > 0) {
      const parsedFat = parseLocaleDecimal(bodyFatInput);
      if (!Number.isFinite(parsedFat) || parsedFat < 1 || parsedFat > 75) {
        setWeightError(tProgress(locale, 'progress.body.invalidWeight'));
        return;
      }
      bodyFatPercent = parsedFat;
    }

    setWeightError(null);
    const trimmedNote = weightNote.trim();
    setBusy(true);
    try {
      await onLogWeight({
        diaryDate: trimmedDate,
        weightKg,
        ...(bodyFatPercent !== undefined ? { bodyFatPercent } : {}),
        ...(trimmedNote.length > 0 ? { note: trimmedNote } : {}),
      });
      setWeightInput('');
      setBodyFatInput('');
      setWeightNote('');
    } catch {
      setWeightError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteWeight = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await onDeleteWeight(id);
      setPendingDeleteWeightId(null);
    } catch {
      setWeightError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCustomType = async () => {
    if (busy) return;
    const label = customTypeLabel.trim();
    if (label.length === 0) {
      setMeasurementError(
        tProgress(locale, 'progress.body.invalidMeasurement'),
      );
      return;
    }
    setMeasurementError(null);
    setBusy(true);
    try {
      await onCreateMeasurementType({ label, unit: customTypeUnit });
      setCustomTypeLabel('');
    } catch {
      setMeasurementError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleLogMeasurement = async () => {
    if (busy || !resolvedSelectedType) return;
    const trimmedDate = measurementDate.trim();
    if (!ISO_DATE_PATTERN.test(trimmedDate)) {
      setMeasurementError(tProgress(locale, 'progress.body.invalidDate'));
      return;
    }

    const rawValue = parseLocaleDecimal(measurementValueInput);
    if (!Number.isFinite(rawValue) || rawValue <= 0) {
      setMeasurementError(
        tProgress(locale, 'progress.body.invalidMeasurement'),
      );
      return;
    }
    const valueCanonical =
      resolvedSelectedType.unit === 'cm' && measurementSystem === 'imperial'
        ? inchesToCm(rawValue)
        : rawValue;

    if (
      valueCanonical <= 0 ||
      valueCanonical > 10_000 ||
      (resolvedSelectedType.unit === 'percent' && valueCanonical > 100)
    ) {
      setMeasurementError(
        tProgress(locale, 'progress.body.invalidMeasurement'),
      );
      return;
    }

    setMeasurementError(null);
    setBusy(true);
    try {
      await onLogMeasurement({
        measurementTypeId: resolvedSelectedType.id,
        diaryDate: trimmedDate,
        valueCanonical,
      });
      setMeasurementValueInput('');
    } catch {
      setMeasurementError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteMeasurement = async (id: string) => {
    if (busy || !onDeleteMeasurement) return;
    setBusy(true);
    try {
      await onDeleteMeasurement(id);
      setPendingDeleteMeasurementId(null);
    } catch {
      setMeasurementError(tProgress(locale, 'progress.body.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const selectedUnitLabel = resolvedSelectedType
    ? resolvedSelectedType.unit === 'cm' && measurementSystem === 'imperial'
      ? tProgress(locale, 'progress.body.unit.in')
      : tProgress(
          locale,
          `progress.body.unit.${resolvedSelectedType.unit}` as ProgressKey,
        )
    : 'cm';

  return (
    <View style={styles.container}>
      {/* Weight Tracking (§103) */}
      <Card>
        <Label large>{tProgress(locale, 'progress.body.weightSection')}</Label>

        {sortedWeights.length > 0 && (
          <>
            <Row>
              {WEIGHT_TREND_PERIODS.map((p) => (
                <Button
                  key={p}
                  title={tProgress(
                    locale,
                    `progress.common.period.${p}` as ProgressKey,
                  )}
                  onPress={() => setPeriod(p)}
                  secondary={period !== p}
                  selected={period === p}
                />
              ))}
            </Row>

            <WeightChart
              points={trend.points}
              unit={weightUnit}
              locale={locale}
            />
            {trend.latestKg !== null ? (
              <View style={styles.metricsGrid}>
                <Text style={[styles.metricLine, { color: theme.text }]}>
                  {tProgress(locale, 'progress.body.latestWeight')}:{' '}
                  {formatNumber(weightForDisplay(trend.latestKg, weightUnit))}{' '}
                  {weightUnit}
                </Text>
                {trend.latestMovingAverage7dKg !== null ? (
                  <Text style={[styles.metricLine, { color: theme.text }]}>
                    {tProgress(locale, 'progress.body.movingAvg7d')}:{' '}
                    {formatNumber(
                      weightForDisplay(
                        trend.latestMovingAverage7dKg,
                        weightUnit,
                      ),
                    )}{' '}
                    {weightUnit}
                  </Text>
                ) : null}
                {trend.deltaKg !== null ? (
                  <Text style={[styles.metricLine, { color: theme.muted }]}>
                    {tProgress(locale, 'progress.body.periodDelta')}:{' '}
                    {formatSignedDelta(
                      weightForDisplay(trend.deltaKg, weightUnit),
                      weightUnit,
                    )}
                  </Text>
                ) : null}
                {trend.minKg !== null && trend.maxKg !== null ? (
                  <Text style={[styles.metricLine, { color: theme.muted }]}>
                    {tProgress(locale, 'progress.body.minMax')}:{' '}
                    {formatNumber(weightForDisplay(trend.minKg, weightUnit))} /{' '}
                    {formatNumber(weightForDisplay(trend.maxKg, weightUnit))}{' '}
                    {weightUnit}
                  </Text>
                ) : null}
              </View>
            ) : (
              <Label muted>
                {tProgress(locale, 'progress.body.weightEmpty')}
              </Label>
            )}
          </>
        )}

        <Row>
          <Button
            testID="weight-date-today"
            title={tProgress(locale, 'progress.common.today')}
            secondary={weightDate !== referenceDate}
            selected={weightDate === referenceDate}
            onPress={() => {
              setWeightDate(referenceDate);
              setWeightError(null);
            }}
          />
          <Button
            testID="weight-date-yesterday"
            title={tProgress(locale, 'progress.common.yesterday')}
            secondary={weightDate !== yesterdayDate}
            selected={weightDate === yesterdayDate}
            onPress={() => {
              setWeightDate(yesterdayDate);
              setWeightError(null);
            }}
          />
        </Row>
        <Field
          label={tProgress(locale, 'progress.body.weightDate')}
          value={weightDate}
          onChangeText={(value) => {
            setWeightDate(value);
            if (weightError) setWeightError(null);
          }}
        />
        <Field
          label={tProgress(locale, 'progress.body.weightInput', {
            unit: weightUnit,
          })}
          value={weightInput}
          onChangeText={setWeightInput}
          keyboardType="decimal-pad"
        />
        <Field
          label={tProgress(locale, 'progress.body.bodyFatInput')}
          value={bodyFatInput}
          onChangeText={setBodyFatInput}
          keyboardType="decimal-pad"
        />
        <Field
          label={tProgress(locale, 'progress.common.noteOptional')}
          value={weightNote}
          onChangeText={setWeightNote}
        />

        {weightError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: theme.danger }]}
          >
            {weightError}
          </Text>
        ) : null}

        <Button
          title={tProgress(locale, 'progress.body.logWeight')}
          onPress={handleSaveWeight}
        />

        <Label>{tProgress(locale, 'progress.body.weightHistory')}</Label>
        {sortedWeights.length === 0 ? (
          <Label muted>{tProgress(locale, 'progress.body.weightEmpty')}</Label>
        ) : (
          sortedWeights.slice(0, visibleWeights).map((entry) => {
            const isConfirming = pendingDeleteWeightId === entry.id;
            return (
              <View
                key={entry.id}
                style={[styles.historyItemWrap, { borderColor: theme.border }]}
              >
                <View style={styles.historyRowInner}>
                  <View style={styles.historyInfo}>
                    <Text
                      style={[styles.historyPrimary, { color: theme.text }]}
                    >
                      {entry.diaryDate} ·{' '}
                      {formatNumber(
                        weightForDisplay(entry.weightKg, weightUnit),
                      )}{' '}
                      {weightUnit}
                    </Text>
                    {entry.bodyFatPercent !== undefined ? (
                      <Text style={[styles.historySub, { color: theme.muted }]}>
                        {formatNumber(entry.bodyFatPercent)}%
                      </Text>
                    ) : null}
                  </View>
                  {!isConfirming ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tProgress(
                        locale,
                        'progress.body.deleteWeightLabel',
                        { date: entry.diaryDate },
                      )}
                      disabled={busy}
                      onPress={() => setPendingDeleteWeightId(entry.id)}
                      style={[
                        styles.deleteBtn,
                        { backgroundColor: theme.raised },
                      ]}
                    >
                      <Text style={{ color: theme.danger, fontWeight: '600' }}>
                        {tProgress(locale, 'progress.common.delete')}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
                {isConfirming ? (
                  <View
                    style={[
                      styles.confirmBox,
                      {
                        backgroundColor: theme.raised,
                        borderColor: theme.danger,
                      },
                    ]}
                  >
                    <Text style={[styles.errorText, { color: theme.danger }]}>
                      {tProgress(
                        locale,
                        'progress.body.deleteWeightConfirmPrompt',
                        { date: entry.diaryDate },
                      )}
                    </Text>
                    <Row>
                      <Button
                        testID={`confirm-delete-weight-${entry.id}`}
                        title={tProgress(locale, 'progress.common.confirm')}
                        disabled={busy}
                        onPress={() => {
                          void handleConfirmDeleteWeight(entry.id);
                        }}
                      />
                      <Button
                        testID={`cancel-delete-weight-${entry.id}`}
                        title={tProgress(locale, 'progress.common.cancel')}
                        secondary
                        disabled={busy}
                        onPress={() => setPendingDeleteWeightId(null)}
                      />
                    </Row>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
        {sortedWeights.length > visibleWeights && (
          <Button
            secondary
            title={tProgress(locale, 'progress.body.olderWeights')}
            onPress={() =>
              setVisibleWeights((count) => count + WEIGHT_HISTORY_PAGE_SIZE)
            }
          />
        )}
      </Card>

      {/* Body Measurements (§104) */}
      <Card>
        <Label large>
          {tProgress(locale, 'progress.body.measurementsSection')}
        </Label>

        <Label muted>{tProgress(locale, 'progress.body.selectType')}</Label>
        <Row>
          {activeTypes.map((type) => (
            <Button
              key={type.id}
              title={type.label}
              onPress={() => setSelectedTypeId(type.id)}
              secondary={resolvedSelectedType?.id !== type.id}
              selected={resolvedSelectedType?.id === type.id}
            />
          ))}
        </Row>

        {resolvedSelectedType ? (
          <View style={styles.sectionBlock}>
            <Row>
              <Button
                testID="measurement-date-today"
                title={tProgress(locale, 'progress.common.today')}
                secondary={measurementDate !== referenceDate}
                selected={measurementDate === referenceDate}
                onPress={() => {
                  setMeasurementDate(referenceDate);
                  setMeasurementError(null);
                }}
              />
              <Button
                testID="measurement-date-yesterday"
                title={tProgress(locale, 'progress.common.yesterday')}
                secondary={measurementDate !== yesterdayDate}
                selected={measurementDate === yesterdayDate}
                onPress={() => {
                  setMeasurementDate(yesterdayDate);
                  setMeasurementError(null);
                }}
              />
            </Row>
            <Field
              label={tProgress(locale, 'progress.body.measurementDate')}
              value={measurementDate}
              onChangeText={(value) => {
                setMeasurementDate(value);
                if (measurementError) setMeasurementError(null);
              }}
            />
            <Field
              label={tProgress(locale, 'progress.body.measurementValue', {
                unit: selectedUnitLabel,
              })}
              value={measurementValueInput}
              onChangeText={setMeasurementValueInput}
              keyboardType="decimal-pad"
            />
            <Button
              title={tProgress(locale, 'progress.body.logMeasurement')}
              onPress={handleLogMeasurement}
            />

            {selectedMeasurementEntries.length > 0 && measurementSeries ? (
              <MeasurementTrendCard
                label={resolvedSelectedType.label}
                locale={locale}
                period={measurementPeriod}
                onPeriodChange={setMeasurementPeriod}
                series={measurementSeries}
              />
            ) : null}

            <Label>
              {tProgress(locale, 'progress.body.measurementHistory')}
            </Label>
            {selectedMeasurementEntries.length === 0 ? (
              <Label muted>
                {tProgress(locale, 'progress.body.measurementEmpty')}
              </Label>
            ) : (
              selectedMeasurementEntries.map((entry) => {
                const display = measurementForDisplay(
                  entry.valueCanonical,
                  entry.unit,
                  measurementSystem,
                );
                const isConfirming = pendingDeleteMeasurementId === entry.id;
                return (
                  <View
                    key={entry.id}
                    style={[
                      styles.historyItemWrap,
                      { borderColor: theme.border },
                    ]}
                  >
                    <View style={styles.historyRowInner}>
                      <Text
                        style={[styles.historyPrimary, { color: theme.text }]}
                      >
                        {entry.diaryDate} · {formatNumber(display.value)}{' '}
                        {display.unitLabel}
                      </Text>
                      {onDeleteMeasurement && !isConfirming ? (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={tProgress(
                            locale,
                            'progress.body.deleteMeasurementLabel',
                            { date: entry.diaryDate },
                          )}
                          disabled={busy}
                          onPress={() =>
                            setPendingDeleteMeasurementId(entry.id)
                          }
                          style={[
                            styles.deleteBtn,
                            { backgroundColor: theme.raised },
                          ]}
                        >
                          <Text
                            style={{ color: theme.danger, fontWeight: '600' }}
                          >
                            {tProgress(locale, 'progress.common.delete')}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                    {onDeleteMeasurement && isConfirming ? (
                      <View
                        style={[
                          styles.confirmBox,
                          {
                            backgroundColor: theme.raised,
                            borderColor: theme.danger,
                          },
                        ]}
                      >
                        <Text
                          style={[styles.errorText, { color: theme.danger }]}
                        >
                          {tProgress(
                            locale,
                            'progress.body.deleteMeasurementConfirmPrompt',
                            { date: entry.diaryDate },
                          )}
                        </Text>
                        <Row>
                          <Button
                            testID={`confirm-delete-measurement-${entry.id}`}
                            title={tProgress(locale, 'progress.common.confirm')}
                            disabled={busy}
                            onPress={() => {
                              void handleConfirmDeleteMeasurement(entry.id);
                            }}
                          />
                          <Button
                            testID={`cancel-delete-measurement-${entry.id}`}
                            title={tProgress(locale, 'progress.common.cancel')}
                            secondary
                            disabled={busy}
                            onPress={() => setPendingDeleteMeasurementId(null)}
                          />
                        </Row>
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        <View style={[styles.divider, { borderColor: theme.border }]} />
        <Label>{tProgress(locale, 'progress.body.customTypeTitle')}</Label>
        <Field
          label={tProgress(locale, 'progress.body.customTypeName')}
          value={customTypeLabel}
          onChangeText={setCustomTypeLabel}
        />
        <Row>
          {measurementUnits.map((unit) => (
            <Button
              key={unit}
              title={tProgress(
                locale,
                `progress.body.unit.${unit}` as ProgressKey,
              )}
              onPress={() => setCustomTypeUnit(unit)}
              secondary={customTypeUnit !== unit}
              selected={customTypeUnit === unit}
            />
          ))}
        </Row>
        {measurementError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: theme.danger }]}
          >
            {measurementError}
          </Text>
        ) : null}
        <Button
          title={tProgress(locale, 'progress.body.createType')}
          onPress={handleCreateCustomType}
          secondary
        />
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    gap: spacing.lg,
  },
  metricsGrid: {
    gap: spacing.xs,
  },
  metricLine: {
    fontSize: typography.body,
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  historyItemWrap: {
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  historyRowInner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  confirmBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  historyInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  historyPrimary: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  historySub: {
    fontSize: typography.caption,
  },
  deleteBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
  },
  sectionBlock: {
    gap: spacing.md,
  },
  divider: {
    borderTopWidth: 1,
    marginVertical: spacing.xs,
  },
  measurementChartCard: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
  },
  measurementChartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  measurementChartTitle: {
    fontSize: typography.body,
    fontWeight: '700',
    flexShrink: 1,
  },
  measurementPeriods: {
    flexDirection: 'row',
    gap: spacing.xs,
  },
  measurementPeriodChip: {
    minHeight: 34,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  measurementPeriodText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  measurementHeadlineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  measurementLatestBlock: {
    gap: 2,
  },
  measurementLatestValue: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  measurementDeltaBadge: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
  },
  measurementDeltaText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  measurementCaption: {
    fontSize: typography.caption,
    fontWeight: '500',
  },
  measurementPlotWrap: {
    gap: 4,
  },
  measurementPlotBox: {
    width: '100%',
    aspectRatio: 320 / 96,
  },
  measurementAxisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  measurementAxisText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
