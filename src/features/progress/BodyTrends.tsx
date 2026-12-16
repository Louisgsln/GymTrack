import { useId, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { tProgress } from '../../i18n/progress';
import { radius } from '../../theme/radius';
import { panel, inset } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import type {
  WeightEntry,
  MeasurementEntry,
  MeasurementType,
} from '../../types/healthProgress';
import { displayDay } from '../history/dates';
import {
  computeWeightTrend,
  WEIGHT_TREND_PERIODS,
  weightForDisplay,
  type WeightTrendPeriod,
} from './body';
import {
  computeMeasurementSeries,
  MEASUREMENT_CHART_PERIODS,
  type MeasurementChartPeriod,
  type MeasurementSeriesSummary,
} from './measurementSeries';
import { WeightChart, computeMovingAverage7dSeries } from './WeightChart';

type Locale = 'fr' | 'en';

function Periods<P extends WeightTrendPeriod>({
  options,
  value,
  locale,
  onChange,
  kind,
}: {
  options: readonly P[];
  value: P;
  locale: Locale;
  onChange: (period: P) => void;
  kind: 'weight' | 'measurement';
}) {
  const c = useTheme();
  return (
    <View style={[s.periods, inset(c)]}>
      {options.map((p) => {
        const selected = value === p;
        const title = tProgress(locale, `progress.common.period.${p}`);
        return (
          <Pressable
            key={p}
            testID={kind + '-period-' + p}
            accessibilityRole="button"
            accessibilityLabel={
              kind === 'measurement'
                ? tProgress(locale, 'progress.body.chart.periodLabel', {
                    period: title,
                  })
                : title
            }
            accessibilityState={{ selected }}
            onPress={() => onChange(p)}
            style={({ pressed }) => [
              s.period,
              selected && { backgroundColor: c.primary },
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[s.duration, { color: selected ? c.onPrimary : c.muted }]}
            >
              {title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function deltaText(value: number, unit: string, locale: Locale) {
  const sign = Math.abs(value) < 0.05 ? '' : value > 0 ? '+' : '−';
  return (
    sign +
    Math.abs(value).toLocaleString(locale, { maximumFractionDigits: 1 }) +
    ' ' +
    unit
  );
}

export function WeightTrend({
  entries,
  referenceDate,
  locale,
  unit,
}: {
  entries: readonly WeightEntry[];
  referenceDate: string;
  locale: Locale;
  unit: 'kg' | 'lb';
}) {
  const c = useTheme();
  const fr = locale === 'fr';
  const [period, setPeriod] = useState<WeightTrendPeriod>('30D');
  const [selected, setSelected] = useState<string | null>(null);
  const trend = useMemo(
    () => computeWeightTrend(entries, { referenceDate, period }),
    [entries, period, referenceDate],
  );
  const days = useMemo(
    () => computeMovingAverage7dSeries(trend.points),
    [trend.points],
  );
  const last = days.at(-1),
    first = days[0];
  const reading = days.find((day) => day.diaryDate === selected);
  const weight = (kg: number) =>
    weightForDisplay(kg, unit).toLocaleString(locale, {
      maximumFractionDigits: 1,
    }) +
    ' ' +
    unit;
  const delta =
    last && first && days.length > 1
      ? deltaText(
          weightForDisplay(last.weightKg - first.weightKg, unit),
          unit,
          locale,
        )
      : null;
  return (
    <View testID="body-weight-trend" style={[s.chart, panel(c)]}>
      <View style={s.row}>
        <Text accessibilityRole="header" style={[s.heading, { color: c.text }]}>
          {fr ? 'Évolution' : 'Trend'}
        </Text>
        {delta && (
          <Text
            accessibilityLabel={
              tProgress(locale, 'progress.body.periodDelta') + ', ' + delta
            }
            style={[s.delta, { backgroundColor: c.soft, color: c.accent }]}
          >
            {delta}
          </Text>
        )}
      </View>
      <Periods
        options={WEIGHT_TREND_PERIODS}
        kind="weight"
        value={period}
        locale={locale}
        onChange={(p) => {
          setPeriod(p);
          setSelected(null);
        }}
      />
      {days.length >= 2 && last ? (
        <>
          <View style={s.legend}>
            <View style={[s.dot, { backgroundColor: c.accent }]} />
            <Text style={[s.small, { color: c.text }]}>
              {reading
                ? displayDay(reading.diaryDate, locale, {
                    month: 'short',
                    day: 'numeric',
                  })
                : fr
                  ? 'Poids'
                  : 'Weight'}
            </Text>
            <Text style={[s.reading, { color: c.text }]}>
              {weight((reading ?? last).weightKg)}
            </Text>
          </View>
          <WeightChart
            locale={locale}
            unit={unit}
            points={trend.points}
            selectedDate={reading?.diaryDate}
            onSelect={setSelected}
          />
          <View style={[s.numbers, { borderTopColor: c.border }]}>
            <View style={s.stat}>
              <View style={s.legend}>
                <View style={[s.dash, { borderColor: c.carbs }]} />
                <Text
                  accessibilityLabel={tProgress(
                    locale,
                    'progress.body.movingAvg7d',
                  )}
                  style={[s.small, { color: c.muted }]}
                >
                  {fr ? 'Moy. 7 j' : '7d avg'}
                </Text>
              </View>
              <Text style={[s.reading, { color: c.text }]}>
                {weight((reading ?? last).movingAverage7dKg)}
              </Text>
            </View>
            {(
              [
                ['Min.', trend.minKg],
                ['Max.', trend.maxKg],
              ] as const
            ).map(
              ([label, value]) =>
                value !== null && (
                  <View
                    style={[s.stat, s.divider, { borderLeftColor: c.border }]}
                    key={label}
                  >
                    <Text style={[s.small, { color: c.muted }]}>{label}</Text>
                    <Text style={[s.reading, { color: c.text }]}>
                      {weight(value)}
                    </Text>
                  </View>
                ),
            )}
          </View>
        </>
      ) : (
        <Text style={[s.small, { color: c.muted }]}>
          {last
            ? tProgress(locale, 'progress.body.weightNeedTwo')
            : tProgress(locale, 'progress.body.weightEmpty')}
        </Text>
      )}
    </View>
  );
}

function MeasurementLine({
  series,
  locale,
}: {
  series: MeasurementSeriesSummary;
  locale: Locale;
}) {
  const c = useTheme();
  const id = 'measure' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const { first, latest, min, max, points } = series;
  if (!first || !latest || max === null || min === null || points.length < 2)
    return null;
  const y = (value: number) =>
    48 - ((value - (min + max) / 2) * 66) / Math.max(1, max - min);
  const path = points
    .map(({ dateMs, value }, index) => {
      const x =
        10 + (300 * (dateMs - first.dateMs)) / (latest.dateMs - first.dateMs);
      return (index ? 'L' : 'M') + x.toFixed(2) + ' ' + y(value).toFixed(2);
    })
    .join(' ');
  return (
    <View style={{ gap: 4 }}>
      <View style={{ width: '100%', aspectRatio: 320 / 96 }}>
        <Svg
          testID="measurement-chart-svg"
          viewBox="0 0 320 96"
          width="100%"
          height="100%"
          accessible={false}
        >
          <Defs>
            <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
              <Stop offset="0%" stopColor={c.accent} stopOpacity={0.32} />
              <Stop offset="100%" stopColor={c.accent} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Path
            d="M10 15H310 M10 48H310 M10 81H310"
            stroke={c.border}
            strokeDasharray="3 5"
          />
          <Path d={path + ' L310 94 H10 Z'} fill={'url(#' + id + ')'} />
          <Path
            testID="measurement-chart-line"
            d={path}
            fill="none"
            stroke={c.accent}
            strokeWidth={2.6}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Circle
            cx={310}
            cy={y(latest.value)}
            r={9}
            fill={c.accent}
            fillOpacity={0.2}
          />
          <Circle
            cx={310}
            cy={y(latest.value)}
            r={5}
            fill={c.accent}
            stroke={c.surface}
            strokeWidth={2}
          />
        </Svg>
      </View>
      <View style={s.row}>
        {[first, latest].map(({ diaryDate }) => (
          <Text key={diaryDate} style={[s.small, { color: c.muted }]}>
            {displayDay(diaryDate, locale, {
              day: 'numeric',
              month: 'short',
              year:
                first.diaryDate.slice(0, 4) !== latest.diaryDate.slice(0, 4)
                  ? 'numeric'
                  : undefined,
            })}
          </Text>
        ))}
      </View>
      <View style={s.row}>
        {(
          [
            ['Min.', min],
            ['Max.', max],
          ] as const
        ).map(([label, value]) => (
          <Text key={label} style={[s.small, { color: c.muted }]}>
            {label} {value.toLocaleString(locale, { maximumFractionDigits: 1 })}{' '}
            {series.unitLabel}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function MeasurementTrend({
  type,
  entries,
  referenceDate,
  locale,
  measurementSystem,
}: {
  type: MeasurementType;
  entries: readonly MeasurementEntry[];
  referenceDate: string;
  locale: Locale;
  measurementSystem: 'metric' | 'imperial';
}) {
  const c = useTheme();
  const [period, setPeriod] = useState<MeasurementChartPeriod>('90D');
  const series = useMemo(
    () =>
      computeMeasurementSeries(entries, {
        measurementTypeId: type.id,
        unit: type.unit,
        period,
        referenceDate,
        measurementSystem,
      }),
    [entries, measurementSystem, period, referenceDate, type.id, type.unit],
  );
  const canCompare = entries.some((e) => e.diaryDate !== entries[0]?.diaryDate);
  const delta =
    series.delta === null
      ? null
      : deltaText(series.delta, series.unitLabel, locale);
  return (
    <View testID="measurement-chart-card" style={{ gap: 10 }}>
      {canCompare && (
        <Periods
          kind="measurement"
          locale={locale}
          options={MEASUREMENT_CHART_PERIODS}
          value={period}
          onChange={setPeriod}
        />
      )}
      {delta !== null ? (
        <>
          <Text
            testID="measurement-chart-delta"
            style={[s.reading, { color: c.accent }]}
          >
            {tProgress(locale, 'progress.body.chart.deltaWindow', {
              delta,
              days:
                period === 'ALL' ? series.spanDays : period === '30D' ? 30 : 90,
            })}
          </Text>
          <MeasurementLine series={series} locale={locale} />
        </>
      ) : (
        <Text style={[s.small, { color: c.muted }]}>
          {tProgress(
            locale,
            series.latest
              ? 'progress.body.chart.needTwo'
              : 'progress.body.chart.periodEmpty',
          )}
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  chart: { padding: 16, gap: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    flexWrap: 'wrap',
  },
  periods: { flexDirection: 'row', padding: 4 },
  period: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    paddingHorizontal: 3,
  },
  duration: { fontSize: 13, fontWeight: '700', textAlign: 'center' },
  heading: { fontSize: 18, fontWeight: '800', letterSpacing: -0.55 },
  delta: {
    fontSize: 14,
    fontWeight: '700',
    borderRadius: radius.sm,
    paddingHorizontal: 9,
    paddingVertical: 5,
    overflow: 'hidden',
  },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  dash: { width: 10, borderTopWidth: 2, borderStyle: 'dashed' },
  numbers: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 10 },
  stat: { flex: 1, gap: 3, alignItems: 'center' },
  divider: { borderLeftWidth: 1 },
  small: { fontSize: 13, lineHeight: 19, fontWeight: '500' },
  reading: { fontSize: 14, fontWeight: '700', letterSpacing: -0.2 },
});
