import Svg, { Circle, Path } from 'react-native-svg';
import { StyleSheet, View } from 'react-native';
import { Label } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import { weightForDisplay, type WeightTrendPoint } from './body';

const MS_PER_DAY = 86_400_000;
const MOVING_AVG_WINDOW_MS = 6 * MS_PER_DAY;

export interface WeightChartSeriesPoint {
  date: number;
  diaryDate: string;
  weightKg: number;
  movingAverage7dKg: number;
}

/**
 * Sorts weigh-ins chronologically and computes a 7-day rolling moving average
 * (averaging multiple weigh-ins per calendar day so no single day skews the window).
 */
export function computeMovingAverage7dSeries(
  points: readonly WeightTrendPoint[],
): WeightChartSeriesPoint[] {
  const sorted = [...points].sort(
    (a, b) =>
      a.diaryDate.localeCompare(b.diaryDate) ||
      a.loggedAt.localeCompare(b.loggedAt) ||
      a.entryId.localeCompare(b.entryId),
  );

  const parsed = sorted.map((point) => ({
    date: Date.parse(point.diaryDate + 'T00:00:00Z'),
    diaryDate: point.diaryDate,
    weightKg: point.weightKg,
  }));

  return parsed.map((current, index) => {
    const windowStart = current.date - MOVING_AVG_WINDOW_MS;
    const perDay = new Map<string, { sum: number; count: number }>();

    for (let j = index; j >= 0; j -= 1) {
      const candidate = parsed[j]!;
      if (candidate.date < windowStart) break;
      const bucket = perDay.get(candidate.diaryDate);
      if (bucket) {
        bucket.sum += candidate.weightKg;
        bucket.count += 1;
      } else {
        perDay.set(candidate.diaryDate, { sum: candidate.weightKg, count: 1 });
      }
    }

    let dayMeanSum = 0;
    for (const bucket of perDay.values()) {
      dayMeanSum += bucket.sum / bucket.count;
    }

    return {
      date: current.date,
      diaryDate: current.diaryDate,
      weightKg: current.weightKg,
      movingAverage7dKg: dayMeanSum / perDay.size,
    };
  });
}

export function WeightChart({
  points,
  unit,
  locale,
}: {
  points: readonly WeightTrendPoint[];
  unit: 'kg' | 'lb';
  locale: 'fr' | 'en';
}) {
  const c = useTheme();
  if (!points.length) return null;

  const series = computeMovingAverage7dSeries(points);
  const samples = series.map((point) => ({
    date: point.date,
    value: weightForDisplay(point.weightKg, unit),
    trend: weightForDisplay(point.movingAverage7dKg, unit),
  }));

  const first = samples[0]!;
  const last = samples[samples.length - 1]!;
  const allValues = samples.flatMap((p) => [p.value, p.trend]);
  const low = Math.min(...allValues);
  const high = Math.max(...allValues);

  const x = (date: number) =>
    last.date === first.date
      ? 160
      : 8 + (304 * (date - first.date)) / (last.date - first.date);
  const y = (value: number) =>
    high === low ? 44 : 78 - (66 * (value - low)) / (high - low);

  const line = samples
    .map(
      (p, i) =>
        (i ? 'L' : 'M') + x(p.date).toFixed(2) + ' ' + y(p.value).toFixed(2),
    )
    .join(' ');
  const trendLine = samples
    .map(
      (p, i) =>
        (i ? 'L' : 'M') + x(p.date).toFixed(2) + ' ' + y(p.trend).toFixed(2),
    )
    .join(' ');

  const label = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
    .format;
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format;

  return (
    <View style={{ gap: 3 }}>
      <View style={styles.edgeRow}>
        <Label muted>
          {(low === high ? '' : 'Min. ') + label(low) + ' ' + unit}
        </Label>
        {low !== high && (
          <Label muted>{'Max. ' + label(high) + ' ' + unit}</Label>
        )}
      </View>
      <Svg viewBox="0 0 320 88" width="100%" height={86} accessible={false}>
        <Path
          d="M8 78H312 M8 44H312 M8 12H312"
          stroke={c.border}
          strokeWidth={0.8}
          strokeDasharray="3 5"
        />
        <Path
          testID="weight-chart-line"
          d={line}
          fill="none"
          stroke={c.accent}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Path
          testID="weight-chart-trend-7d"
          d={trendLine}
          fill="none"
          stroke={c.text}
          strokeOpacity={0.65}
          strokeWidth={1.8}
          strokeDasharray="5 4"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Circle cx={x(last.date)} cy={y(last.value)} r={4} fill={c.accent} />
        <Circle
          cx={x(last.date)}
          cy={y(last.trend)}
          r={2.8}
          fill={c.text}
          fillOpacity={0.7}
        />
      </Svg>
      <View style={styles.edgeRow}>
        <Label muted>{date(first.date)}</Label>
        {first.date !== last.date && <Label muted>{date(last.date)}</Label>}
      </View>
      <View testID="weight-chart-legend" style={styles.legendRow}>
        <View style={[styles.swatchSolid, { backgroundColor: c.accent }]} />
        <View style={[styles.swatchDashed, { borderColor: c.muted }]} />
        <Label muted>
          {locale === 'fr' ? 'Poids · Tendance 7 j' : 'Weight · 7d trend'}
        </Label>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  edgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  swatchSolid: {
    width: 14,
    height: 2.5,
    borderRadius: 2,
  },
  swatchDashed: {
    width: 14,
    height: 0,
    borderTopWidth: 1.8,
    borderStyle: 'dashed',
  },
});
