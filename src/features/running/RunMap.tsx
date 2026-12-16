import { useMemo, useState, type PropsWithChildren } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import Constants from 'expo-constants';
import { isRunningInExpoGo } from 'expo';
import MapView, { Marker, Polyline, type LatLng } from 'react-native-maps';
import { AppText } from '../../components/AppText';
import { useTheme } from '../../theme/useTheme';
import type { RunTrack } from './runTrack';

const MAX_RAW_SEGMENT_POINTS = 500;

function perpendicularDistanceSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
) {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const ex = px - ax;
    const ey = py - ay;
    return ex * ex + ey * ey;
  }
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  const ex = px - (ax + t * dx);
  const ey = py - (ay + t * dy);
  return ex * ex + ey * ey;
}

function simplifySegment(
  points: LatLng[],
  tolerance: number,
  scale: number,
): LatLng[] {
  const n = points.length;
  if (n <= MAX_RAW_SEGMENT_POINTS || tolerance <= 0) return points;
  const refLon = points[0]!.longitude;
  const xs = new Float64Array(n);
  const ys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    xs[i] = (((p.longitude - refLon + 540) % 360) - 180) * scale;
    ys[i] = p.latitude;
  }
  const keep = new Uint8Array(n);
  keep[0] = 1;
  keep[n - 1] = 1;
  const tolSq = tolerance * tolerance;
  const stack: [number, number][] = [[0, n - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let maxDistSq = -1;
    let index = first;
    const ax = xs[first]!;
    const ay = ys[first]!;
    const bx = xs[last]!;
    const by = ys[last]!;
    for (let i = first + 1; i < last; i++) {
      const distSq = perpendicularDistanceSq(xs[i]!, ys[i]!, ax, ay, bx, by);
      if (distSq > maxDistSq) {
        maxDistSq = distSq;
        index = i;
      }
    }
    if (maxDistSq > tolSq && index > first && index < last) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }
  const simplified: LatLng[] = [];
  for (let i = 0; i < n; i++) {
    if (keep[i]) simplified.push(points[i]!);
  }
  return simplified;
}

function geometry(track: RunTrack) {
  const rawSegments: LatLng[][] = [];
  let top = -90,
    bottom = 90,
    left = Infinity,
    right = -Infinity;
  const start = track.points[0]?.longitude ?? 0;
  for (const point of track.points) {
    if (!rawSegments.length || point.breakBefore) rawSegments.push([]);
    rawSegments[rawSegments.length - 1]!.push({
      latitude: point.latitude,
      longitude: point.longitude,
    });
    const lng = start + ((point.longitude - start + 540) % 360) - 180;
    top = Math.max(top, point.latitude);
    bottom = Math.min(bottom, point.latitude);
    left = Math.min(left, lng);
    right = Math.max(right, lng);
  }
  const latitude = (bottom + top) / 2;
  const scale = Math.max(Math.cos((latitude * Math.PI) / 180), 0.01);
  const extent = Math.max(1e-5, top - bottom, (right - left) * scale);
  const tolerance = extent / 600;
  const segments = rawSegments.map((line) =>
    simplifySegment(line, tolerance, scale),
  );
  const height =
    Math.max(0.001, top - bottom, ((right - left) * scale) / 2) * 1.65;
  return {
    segments,
    region: {
      latitude,
      longitude: (((left + right) / 2 + 540) % 360) - 180,
      latitudeDelta: height,
      longitudeDelta: (2 * height) / scale,
    },
  };
}

export function RunMap({
  track,
  locale,
  children,
}: PropsWithChildren<{ track: RunTrack; locale: 'fr' | 'en' }>) {
  const c = useTheme();
  const [map, setMap] = useState(false);
  const fr = locale === 'fr';
  const route = useMemo(() => (map ? geometry(track) : null), [map, track]);
  const start = track.points[0],
    end = track.points.at(-1);
  const supported =
    Platform.OS === 'ios' ||
    (Platform.OS === 'android' &&
      (isRunningInExpoGo() || Constants.expoConfig?.extra?.androidRunMap));
  if (!supported || !start || !end || track.meters <= 0) return <>{children}</>;
  const provider = Platform.OS === 'ios' ? 'Apple Maps' : 'Google Maps';
  const label = map
    ? fr
      ? 'Voir le tracé seul'
      : 'Show route only'
    : (fr ? 'Afficher sur ' : 'Show on ') + provider;
  return (
    <>
      {route ? (
        <View style={s.frame}>
          <MapView
            style={s.map}
            initialRegion={route.region}
            rotateEnabled={false}
            toolbarEnabled={false}
            pitchEnabled={false}
            showsUserLocation={false}
          >
            {route.segments.map((line, index) =>
              line.length > 1 ? (
                <Polyline
                  key={index}
                  coordinates={line}
                  strokeColor="#007FC9"
                  strokeWidth={4}
                />
              ) : null,
            )}
            <Marker
              coordinate={{
                latitude: start.latitude,
                longitude: start.longitude,
              }}
              title={fr ? 'Départ' : 'Start'}
              pinColor="#15976D"
            />
            <Marker
              coordinate={{ latitude: end.latitude, longitude: end.longitude }}
              title={fr ? 'Arrivée' : 'Finish'}
              pinColor="#007FC9"
            />
          </MapView>
        </View>
      ) : (
        children
      )}
      <Pressable
        testID="run-map-toggle"
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setMap(!map)}
        style={s.toggle}
      >
        <AppText style={[s.label, { color: c.accent }]}>{label}</AppText>
      </Pressable>
    </>
  );
}

const s = StyleSheet.create({
  frame: { borderRadius: 18, overflow: 'hidden' },
  map: { height: 240, width: '100%' },
  toggle: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 14, fontWeight: '700' },
});
