import { memo, useId, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { useTheme } from '../../theme/useTheme';
import { weightForDisplay, type WeightTrendPoint } from './body';

export interface WeightChartSeriesPoint {
  date: number;
  diaryDate: string;
  weightKg: number;
  movingAverage7dKg: number;
}

// One point per civil day. The model computes the mean before slicing the period,
// so the first six days can also include readings preceding the visible window.
export function computeMovingAverage7dSeries(
  points: readonly WeightTrendPoint[],
): WeightChartSeriesPoint[] {
  const days = new Map<string, WeightTrendPoint>();
  for (const point of points) {
    const current = days.get(point.diaryDate);
    if (
      !current ||
      point.loggedAt > current.loggedAt ||
      (point.loggedAt === current.loggedAt && point.entryId > current.entryId)
    )
      days.set(point.diaryDate, point);
  }
  return [...days.values()]
    .sort((a, b) => a.diaryDate.localeCompare(b.diaryDate))
    .map(({ diaryDate, weightKg, movingAverage7dKg }) => ({
      date: Date.parse(diaryDate + 'T00:00:00Z'),
      diaryDate,
      weightKg,
      movingAverage7dKg,
    }));
}

interface ChartProps {
  points: readonly WeightTrendPoint[];
  unit: 'kg' | 'lb';
  locale: 'fr' | 'en';
  onSelect?: (date: string | null) => void;
  selectedDate?: string | null;
}

const width = 320;
const inset = 10;
export const WeightChart = memo(function WeightChart({
  points,
  unit,
  locale,
  onSelect,
  selectedDate,
}: ChartProps) {
  const c = useTheme();
  const id = 'fill' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const [layoutWidth, setLayoutWidth] = useState(width);
  const series = computeMovingAverage7dSeries(points);
  if (series.length < 2) return null;
  const first = series[0]!,
    last = series[series.length - 1]!;
  const selected = series.find((p) => p.diaryDate === selectedDate) ?? last;
  const values = series.flatMap((p) => [p.weightKg, p.movingAverage7dKg]);
  const low = Math.min(...values),
    high = Math.max(...values);
  const mid = (low + high) / 2;
  const x = (p: WeightChartSeriesPoint) =>
    inset +
    ((width - 2 * inset) * (p.date - first.date)) / (last.date - first.date);
  // A small fluctuation should not fill the entire chart.
  const y = (kg: number) => 51 - ((kg - mid) * 76) / Math.max(1, high - low);
  const path = (key: 'weightKg' | 'movingAverage7dKg') =>
    series
      .map(
        (p, i) =>
          (i ? 'L' : 'M') + x(p).toFixed(2) + ' ' + y(p[key]).toFixed(2),
      )
      .join(' ');
  const main = path('weightKg');
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format;
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
    .format;
  const label = (kg: number) => num(weightForDisplay(kg, unit)) + ' ' + unit;
  const legend = locale === 'fr' ? 'Poids · Tendance 7 j' : 'Weight · 7d trend';
  const select = (point: WeightChartSeriesPoint) =>
    onSelect?.(
      point === last || point.diaryDate === selectedDate
        ? null
        : point.diaryDate,
    );
  const avgColor = c.carbs;
  const plot = (
    <View pointerEvents="none" style={s.plot}>
      <Svg viewBox="0 0 320 104" width="100%" height="100%" accessible={false}>
        <Defs>
          <LinearGradient id={id} x1="0%" y1="0%" x2="0%" y2="100%">
            <Stop offset="0%" stopColor={c.accent} stopOpacity={0.38} />
            <Stop offset="100%" stopColor={c.primary} stopOpacity={0.01} />
          </LinearGradient>
        </Defs>
        <Path
          d="M10 13H310 M10 51H310 M10 89H310"
          stroke={c.border}
          strokeWidth={0.85}
          strokeDasharray="3 5"
        />
        <Path d={main + ' L310 103 H10 Z'} fill={`url(#${id})`} />
        <Path
          testID="weight-chart-trend-7d"
          d={path('movingAverage7dKg')}
          fill="none"
          stroke={avgColor}
          strokeWidth={1.7}
          strokeDasharray="4 5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Path
          testID="weight-chart-line"
          d={main}
          fill="none"
          stroke={c.accent}
          strokeWidth={2.8}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {series.length <= 12 &&
          series.map((p) => (
            <Circle
              key={p.diaryDate}
              cx={x(p)}
              cy={y(p.weightKg)}
              r={3}
              fill={c.accent}
            />
          ))}
        {selected !== last && (
          <Path
            d={`M${x(selected)} 4V99`}
            stroke={c.muted}
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        )}
        <Circle
          cx={x(selected)}
          cy={y(selected.movingAverage7dKg)}
          r={3.3}
          fill={avgColor}
        />
        <Circle
          cx={x(selected)}
          cy={y(selected.weightKg)}
          r={10}
          fill={c.accent}
          fillOpacity={0.24}
        />
        <Circle
          cx={x(selected)}
          cy={y(selected.weightKg)}
          r={5}
          fill={c.accent}
          stroke={c.surface}
          strokeWidth={1.8}
        />
      </Svg>
    </View>
  );
  return (
    <View style={s.container}>
      {!onSelect && (
        <View style={s.row}>
          <AppText style={[s.axis, { color: c.muted }]}>
            Min. {label(Math.min(...points.map((p) => p.weightKg)))}
          </AppText>
          <AppText style={[s.axis, { color: c.muted }]}>
            Max. {label(Math.max(...points.map((p) => p.weightKg)))}
          </AppText>
        </View>
      )}
      {onSelect ? (
        <Pressable
          testID="progress-weight-chart"
          accessibilityRole="adjustable"
          accessibilityLabel={legend}
          accessibilityValue={{
            text: [
              date(selected.date),
              label(selected.weightKg),
              label(selected.movingAverage7dKg),
            ].join(', '),
          }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={({ nativeEvent }) => {
            const target =
              series[
                series.indexOf(selected) +
                  (nativeEvent.actionName === 'increment' ? 1 : -1)
              ];
            if (target) select(target);
          }}
          onLayout={({ nativeEvent }) =>
            setLayoutWidth(nativeEvent.layout.width)
          }
          onPress={({ nativeEvent }) => {
            const at =
              (nativeEvent.locationX * width) / Math.max(1, layoutWidth);
            select(
              series.reduce((best, p) =>
                Math.abs(x(p) - at) < Math.abs(x(best) - at) ? p : best,
              ),
            );
          }}
        >
          {plot}
        </Pressable>
      ) : (
        plot
      )}
      <View style={s.row}>
        <AppText style={[s.axis, { color: c.muted }]}>
          {date(first.date)}
        </AppText>
        {series.length >= 5 && (
          <AppText style={[s.axis, { color: c.muted }]}>
            {date((first.date + last.date) / 2)}
          </AppText>
        )}
        <AppText style={[s.axis, { color: c.muted }]}>
          {date(last.date)}
        </AppText>
      </View>
      {!onSelect && (
        <View testID="weight-chart-legend" style={s.legend}>
          <View style={[s.line, { backgroundColor: c.accent }]} />
          <View style={[s.dash, { borderColor: avgColor }]} />
          <AppText style={[s.axis, { color: c.muted }]}>{legend}</AppText>
        </View>
      )}
    </View>
  );
});
const s = StyleSheet.create({
  container: { gap: 2 },
  plot: { width: '100%', aspectRatio: 320 / 104 },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  axis: { fontSize: 12, fontWeight: '500', letterSpacing: -0.1 },
  legend: { flexDirection: 'row', gap: 6, marginTop: 4, alignItems: 'center' },
  line: { height: 2.5, width: 14, borderRadius: 2 },
  dash: { width: 14, borderTopWidth: 1.6, borderStyle: 'dashed' },
});
