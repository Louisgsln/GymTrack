import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import type { GarminMetrics } from '../../services/runRecord';
import { useTheme } from '../../theme/useTheme';
import type { Locale } from './runPlan';
import type { RunUnit } from './runStats';

export function GarminRunMetrics({
  metrics,
  locale,
  unit,
  withRoute,
}: {
  metrics: GarminMetrics;
  locale: Locale;
  unit: RunUnit;
  withRoute?: boolean;
}) {
  const c = useTheme();
  const fr = locale === 'fr';
  const { avgHeartRate, maxHeartRate, avgCadence, gain } = metrics;
  const values = [
    {
      label: fr ? 'FC moyenne' : 'Avg. HR',
      value: avgHeartRate,
      suffix: 'bpm',
    },
    { label: fr ? 'FC max.' : 'Max HR', value: maxHeartRate, suffix: 'bpm' },
    {
      label: fr ? 'Cadence moy.' : 'Avg. cadence',
      value: avgCadence,
      suffix: fr ? 'pas/min' : 'spm',
    },
    {
      label: fr ? 'Dénivelé +' : 'Elevation gain',
      value:
        withRoute || gain === undefined
          ? undefined
          : Math.round(unit === 'mi' ? gain / 0.3048 : gain),
      suffix: unit === 'mi' ? 'ft' : 'm',
    },
  ].filter((m) => m.value !== undefined);
  if (!values.length) return null;
  return (
    <View style={s.grid}>
      {values.map((metric) => (
        <View
          key={metric.label}
          style={[s.cell, { backgroundColor: c.background }]}
        >
          <Text style={[s.label, { color: c.muted }]}>{metric.label}</Text>
          <Text style={[s.value, { color: c.text }]}>
            {metric.value}{' '}
            <Text style={[s.label, { color: c.muted }]}>{metric.suffix}</Text>
          </Text>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { flexGrow: 1, flexBasis: 100, borderRadius: 16, padding: 12, gap: 3 },
  label: { fontSize: 12, lineHeight: 17, fontWeight: '500' },
  value: {
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
});
