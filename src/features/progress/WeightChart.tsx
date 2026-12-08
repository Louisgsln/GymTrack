import Svg, { Circle, Path } from 'react-native-svg';
import { View } from 'react-native';
import { Label } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import { weightForDisplay, type WeightTrendPoint } from './body';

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
  const samples = points.map((point) => ({
    date: Date.parse(point.diaryDate + 'T00:00:00Z'),
    value: weightForDisplay(point.weightKg, unit),
  }));
  const first = samples[0]!,
    last = samples[samples.length - 1]!;
  const values = samples.map((p) => p.value);
  const low = Math.min(...values),
    high = Math.max(...values);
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
  const label = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
    .format;
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format;
  return (
    <View style={{ gap: 3 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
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
          d={line}
          fill="none"
          stroke={c.accent}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Circle cx={x(last.date)} cy={y(last.value)} r={4} fill={c.accent} />
      </Svg>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Label muted>{date(first.date)}</Label>
        {first.date !== last.date && <Label muted>{date(last.date)}</Label>}
      </View>
    </View>
  );
}
