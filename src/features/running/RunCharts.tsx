import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Icon } from '../../components/Icon';
import { AppText as Text } from '../../components/AppText';
import { useTheme } from '../../theme/useTheme';
import { RunMap } from './RunMap';
import type { Locale } from './runPlan';
import { formatDuration, formatPace, type RunUnit } from './runStats';
import { paceLast30, type RunTrack } from './runTrack';

type Props = { track: RunTrack; locale: Locale; unit: RunUnit };

// Local, north-up projection. Keep the same scale on both axes, including
// when the track crosses longitude 180°. This preview needs no map service.
function project(points: RunTrack['points']) {
  const first = points[0];
  if (!first || points.length < 2) return null;
  const scaleX = Math.cos((first.latitude * Math.PI) / 180);
  const east = (lon: number) =>
    (((lon - first.longitude + 540) % 360) - 180) * scaleX;
  let left = 0,
    right = 0,
    top = first.latitude,
    bottom = first.latitude;
  for (const point of points) {
    const x = east(point.longitude);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.max(top, point.latitude);
    bottom = Math.min(bottom, point.latitude);
  }
  const scale = Math.min(284 / (right - left), 124 / (top - bottom));
  if (!Number.isFinite(scale)) return null;
  const coordinates = (point: typeof first) => ({
    cx: 160 + (east(point.longitude) - (right + left) / 2) * scale,
    cy: 80 + ((top + bottom) / 2 - point.latitude) * scale,
  });
  let d = '';
  let previous = coordinates(first);
  for (const [i, point] of points.entries()) {
    const { cx, cy } = coordinates(point);
    const start = !i || point.breakBefore;
    const next = points[i + 1];
    // Skip sub-pixel movements, retaining both ends of each segment.
    if (
      !start &&
      next &&
      !next.breakBefore &&
      Math.hypot(previous.cx - cx, previous.cy - cy) < 0.6
    )
      continue;
    d += (start ? 'M' : 'L') + cx.toFixed(1) + ' ' + cy.toFixed(1);
    previous = { cx, cy };
  }
  return { d, start: coordinates(first), end: previous };
}

const grid = Array.from({ length: 15 }, (_, i) => {
  const n = (i + 1) * 20;
  return 'M' + n + ' 0V160' + (n < 160 ? 'M0 ' + n + 'H320' : '');
}).join(' ');

export const RunRoute = memo(function RunRoute({ track, locale, unit }: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const route = useMemo(() => project(track.points), [track.points]);
  const gain =
    track.gain === null
      ? '—'
      : unit === 'mi'
        ? Math.round(track.gain / 0.3048) + ' ft'
        : Math.round(track.gain) + ' m';
  return (
    <View style={s.chart}>
      {route ? (
        <RunMap track={track} locale={locale}>
          <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={fr ? 'Tracé GPS de la sortie' : 'GPS route'}
            style={{ aspectRatio: 2 }}
          >
            <Svg
              width="100%"
              height="100%"
              viewBox="0 0 320 160"
              accessible={false}
            >
              <Path d={grid} stroke={c.border} strokeWidth={0.75} />
              <Path
                d={route.d}
                fill="none"
                stroke={c.accent}
                strokeOpacity={0.16}
                strokeWidth={10}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Path
                testID="run-route-line"
                d={route.d}
                fill="none"
                stroke={c.accent}
                strokeWidth={4}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <Circle
                {...route.start}
                r={9}
                fill={c.success}
                stroke={c.surface}
                strokeWidth={2}
              />
              <Circle
                {...route.end}
                r={5}
                fill={c.primary}
                stroke={c.onPrimary}
                strokeWidth={2.5}
              />
            </Svg>
          </View>
        </RunMap>
      ) : (
        <Text style={[s.message, { color: c.muted }]}>
          {fr ? 'Tracé GPS indisponible' : 'GPS route unavailable'}
        </Text>
      )}
      <View style={s.legend}>
        {route && (
          <>
            <View style={[s.dot, { backgroundColor: c.success }]} />
            <Text style={[s.tick, { color: c.muted }]}>
              {fr ? 'Départ' : 'Start'}
            </Text>
            <View
              style={[s.dot, { backgroundColor: c.primary, marginLeft: 8 }]}
            />
            <Text style={[s.tick, { color: c.muted }]}>
              {fr ? 'Arrivée' : 'Finish'}
            </Text>
          </>
        )}
        <View
          style={{
            marginLeft: 'auto',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
          }}
        >
          <Icon name="elevation" color={c.accent} size={16} />
          <Text
            accessibilityLabel={
              (fr ? 'Dénivelé positif ' : 'Elevation gain ') + gain
            }
            style={[s.tick, { color: c.text }]}
          >
            {fr ? 'D+ ' : 'Gain '}
            {gain}
          </Text>
        </View>
      </View>
    </View>
  );
});

const MAX_PACE_AXIS_SECONDS_PER_KM = 1800;

function pacePlot(track: RunTrack, seconds: number, target?: number) {
  if (seconds <= 0) return null;
  // Sample the same rolling pace as the live view. A break must not become
  // a line between two unrelated values, even in a very long session.
  const count = Math.min(140, Math.ceil(seconds));
  let segment = 0;
  let point = 0;
  const samples = Array.from({ length: count + 1 }, (_, i) => {
    const at = (seconds * 1000 * i) / count;
    while (
      point < track.points.length &&
      track.points[point]!.elapsedMs <= at
    ) {
      if (track.points[point]!.breakBefore) segment++;
      point++;
    }
    return {
      x: 5 + (270 * i) / count,
      seconds: at / 1000,
      pace: paceLast30(track, at),
      segment,
    };
  });
  // Cap extreme stationary pace outliers when scaling the Y-axis so brief stops
  // do not flatten the running curve or produce a non-positive top tick label.
  const paces = samples.flatMap(({ pace }) =>
    pace === null ? [] : [Math.min(pace, MAX_PACE_AXIS_SECONDS_PER_KM)],
  );
  if (paces.length < 2) return null;
  if (target) paces.push(Math.min(target, MAX_PACE_AXIS_SECONDS_PER_KM));
  const min = Math.min(...paces),
    max = Math.max(...paces);
  const mid = (min + max) / 2;
  const spread = Math.max(15, (max - min) * 0.55);
  const minLabel = Math.max(1, mid - spread);
  const maxLabel = mid + spread;
  const midLabel = (minLabel + maxLabel) / 2;
  const halfRange = Math.max(1, (maxLabel - minLabel) / 2);
  const y = (pace: number) =>
    Math.max(9, Math.min(103, 56 + ((pace - midLabel) * 47) / halfRange));
  let d = '';
  const readings = [];
  for (const [i, sample] of samples.entries()) {
    if (sample.pace === null) continue;
    const prev = samples[i - 1];
    const start =
      !prev || prev.pace === null || prev.segment !== sample.segment;
    const cy = y(sample.pace);
    readings.push({
      x: sample.x,
      y: cy,
      pace: sample.pace,
      seconds: sample.seconds,
    });
    d += (start ? 'M' : 'L') + sample.x.toFixed(1) + ' ' + cy.toFixed(1);
  }
  return d.includes('L')
    ? {
        d,
        readings,
        labels: [minLabel, midLabel, maxLabel],
        targetY: target && y(target),
      }
    : null;
}

export const RunPaceChart = memo(function RunPaceChart({
  track,
  locale,
  unit,
  elapsedSeconds,
  target,
}: Props & {
  elapsedSeconds: number;
  target?: number;
}) {
  const c = useTheme();
  const fr = locale === 'fr';
  const [selected, setSelected] = useState(-1);
  const [width, setWidth] = useState(280);
  const plot = useMemo(
    () => pacePlot(track, elapsedSeconds, target),
    [track, elapsedSeconds, target],
  );
  if (!plot)
    return (
      <Text style={[s.message, { color: c.muted }]}>
        {fr
          ? 'Pas assez de mesures pour tracer l’allure.'
          : 'Not enough data for a pace chart.'}
      </Text>
    );
  const muted = [s.tick, { color: c.muted }];
  const reading = plot.readings[selected];
  const label = (fr ? 'Allure sur 30 s' : '30s pace') + ' /' + unit;
  const description = reading
    ? formatDuration(reading.seconds) +
      ' · ' +
      formatPace(reading.pace, unit) +
      ' /' +
      unit
    : label;
  return (
    <View style={s.chart}>
      <View style={s.legend}>
        <Text style={[s.tick, { color: reading ? c.accent : c.muted }]}>
          {description}
        </Text>
        {target && (
          <Text style={[s.tick, { color: c.fat, marginLeft: 'auto' }]}>
            {fr ? 'Cible ' : 'Target '}
            {formatPace(target, unit)}
          </Text>
        )}
      </View>
      <View style={s.axes}>
        <View style={s.ticks}>
          {plot.labels.map((pace) => (
            <Text style={muted} key={pace}>
              {formatPace(pace, unit)}
            </Text>
          ))}
        </View>
        <View style={{ flex: 1 }}>
          <Pressable
            testID="run-pace-chart"
            accessibilityRole="adjustable"
            accessibilityLabel={label}
            accessibilityValue={{ text: description }}
            accessibilityActions={[
              { name: 'increment' },
              { name: 'decrement' },
            ]}
            onAccessibilityAction={({ nativeEvent }) => {
              const next =
                selected + (nativeEvent.actionName === 'increment' ? 1 : -1);
              setSelected(
                Math.max(0, Math.min(next, plot.readings.length - 1)),
              );
            }}
            onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
            onPress={({ nativeEvent }) => {
              const at = (nativeEvent.locationX * 280) / Math.max(1, width);
              const closest = plot.readings.reduce(
                (best, p, i) =>
                  Math.abs(p.x - at) < Math.abs(plot.readings[best]!.x - at)
                    ? i
                    : best,
                0,
              );
              setSelected(selected === closest ? -1 : closest);
            }}
          >
            <Svg
              pointerEvents="none"
              width="100%"
              height={112}
              viewBox="0 0 280 112"
              preserveAspectRatio="none"
              accessible={false}
            >
              <Path
                d="M0 9H280 M0 56H280 M0 103H280"
                stroke={c.border}
                strokeWidth={1}
              />
              {plot.targetY !== undefined && (
                <Path
                  testID="run-pace-target"
                  d={'M0 ' + plot.targetY + 'H280'}
                  stroke={c.fat}
                  strokeDasharray="5 4"
                  strokeWidth={2}
                />
              )}
              <Path
                testID="run-pace-line"
                d={plot.d}
                stroke={c.accent}
                strokeWidth={2.75}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
              {reading && (
                <>
                  <Path
                    d={'M' + reading.x + ' 4V108'}
                    stroke={c.muted}
                    strokeWidth={1}
                    strokeDasharray="3 4"
                  />
                  <Circle
                    cx={reading.x}
                    cy={reading.y}
                    r={4.5}
                    fill={c.accent}
                    stroke={c.surface}
                    strokeWidth={2}
                  />
                </>
              )}
            </Svg>
          </Pressable>
          <View style={s.labels}>
            {[0, elapsedSeconds / 2, elapsedSeconds].map((t) => (
              <Text key={t} style={muted}>
                {formatDuration(t)}
              </Text>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
});

const s = StyleSheet.create({
  chart: { gap: 12 },
  legend: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  tick: { fontWeight: '600', fontSize: 12 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  axes: { flexDirection: 'row', gap: 8 },
  ticks: {
    height: 112,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  labels: { flexDirection: 'row', justifyContent: 'space-between' },
  message: { fontSize: 14, paddingVertical: 22, textAlign: 'center' },
});
