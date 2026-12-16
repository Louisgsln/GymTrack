import { metersPerUnit, type RunUnit } from './runStats';

export type RunFix = {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  timestamp: number;
};

export type TrackPoint = {
  latitude: number;
  longitude: number;
  elapsedMs: number;
  meters: number;
  breakBefore?: boolean;
};

export type RunTrack = {
  points: TrackPoint[];
  meters: number;
  gain: number | null;
  lastTimestamp?: number;
  lastAccuracy?: number;
  elevation?: { baseline: number; filtered: number; elapsedMs: number };
};

export type RunSplit = {
  meters: number;
  seconds: number;
  complete: boolean;
};

const maxGapMs = 30_000;
const radians = Math.PI / 180;
const epsilon = 1e-6;

export function emptyTrack(): RunTrack {
  return { points: [], meters: 0, gain: null };
}

function distance(from: TrackPoint, to: RunFix) {
  const dLat = (to.latitude - from.latitude) * radians;
  const dLon = (to.longitude - from.longitude) * radians;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(from.latitude * radians) *
      Math.cos(to.latitude * radians) *
      Math.sin(dLon / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(a)));
}

function climb(
  track: RunTrack,
  fix: RunFix,
  elapsedMs: number,
  reset: boolean,
) {
  const { altitude, altitudeAccuracy } = fix;
  const previous = reset ? undefined : track.elevation;
  const unchanged = { gain: track.gain, elevation: previous };
  if (
    altitude === null ||
    !Number.isFinite(altitude) ||
    altitudeAccuracy === null ||
    !Number.isFinite(altitudeAccuracy) ||
    altitudeAccuracy < 0 ||
    altitudeAccuracy > 10
  )
    return unchanged;

  const gain = track.gain ?? 0;
  if (!previous || elapsedMs - previous.elapsedMs > maxGapMs)
    return {
      gain,
      elevation: { baseline: altitude, filtered: altitude, elapsedMs },
    };

  // Smooth high-frequency noise and only count changes of at least 3 m.
  const dt = (elapsedMs - previous.elapsedMs) / 1000;
  const delta = altitude - previous.filtered;
  if (Math.abs(delta) > Math.max(8, 2 * dt)) return unchanged;
  const filtered = previous.filtered + (delta * dt) / (dt + 3);
  const change = filtered - previous.baseline;
  const baseline = Math.abs(change) >= 3 ? filtered : previous.baseline;
  return {
    gain: gain + Math.max(0, baseline - previous.baseline),
    elevation: { baseline, filtered, elapsedMs },
  };
}

function computeFix(
  track: RunTrack,
  fix: RunFix,
  elapsedMs: number,
  newSegment: boolean,
) {
  const { latitude, longitude, accuracy, timestamp } = fix;
  const last = track.points.at(-1);
  if (
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180 ||
    accuracy === null ||
    !Number.isFinite(accuracy) ||
    accuracy < 0 ||
    accuracy > 25 ||
    !Number.isFinite(timestamp) ||
    timestamp < 0 ||
    (track.lastTimestamp !== undefined && timestamp <= track.lastTimestamp) ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs < 0 ||
    (last && elapsedMs < last.elapsedMs)
  )
    return null;

  const gap = last ? elapsedMs - last.elapsedMs : 0;
  const reset =
    newSegment ||
    gap > maxGapMs ||
    (track.lastTimestamp !== undefined &&
      timestamp - track.lastTimestamp > maxGapMs);
  let meters = track.meters;
  if (last && !reset) {
    const step = distance(last, fix);
    // Measure against the last accepted position so slow movement accumulates
    // while stationary drift inside the GPS error radius does not.
    const radius = Math.max(2.5, accuracy, track.lastAccuracy ?? 0);
    if (step + epsilon < radius || step > (gap / 1000) * 12.5 + epsilon)
      return null;
    meters += step;
  }
  const point: TrackPoint = {
    latitude,
    longitude,
    elapsedMs,
    meters,
    ...(last && reset && { breakBefore: true }),
  };
  return {
    point,
    meters,
    lastTimestamp: timestamp,
    lastAccuracy: accuracy,
    ...climb(track, fix, elapsedMs, reset),
  };
}

/** All distances are cumulative. Times exclude pauses, including fixes delivered in batches. */
export function addFix(
  track: RunTrack,
  fix: RunFix,
  elapsedMs: number,
  newSegment: boolean,
): RunTrack {
  const next = computeFix(track, fix, elapsedMs, newSegment);
  if (!next) return track;
  const { point, ...meta } = next;
  return {
    points: [...track.points, point],
    ...meta,
  };
}

/**
 * Append-only variant of addFix for live GPS sessions to avoid O(N^2) point
 * array copies. Call cloneTrack() before exposing a finished snapshot.
 */
export function appendFix(
  track: RunTrack,
  fix: RunFix,
  elapsedMs: number,
  newSegment: boolean,
): RunTrack {
  const next = computeFix(track, fix, elapsedMs, newSegment);
  if (!next) return track;
  const { point, ...meta } = next;
  track.points.push(point);
  return {
    points: track.points,
    ...meta,
  };
}

export function cloneTrack(track: RunTrack): RunTrack {
  return {
    ...track,
    points: track.points.slice(),
  };
}

// Both axes are monotonic. Return the earliest crossing, even if a pause
// or a signal outage leaves several points at the same distance.
function firstAt(
  points: TrackPoint[],
  axis: 'elapsedMs' | 'meters',
  value: number,
) {
  let low = 0;
  let high = points.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (points[mid]![axis] < value) low = mid + 1;
    else high = mid;
  }
  return low;
}

export function metersAt(track: RunTrack, elapsedMs: number): number {
  const { points } = track;
  const index = firstAt(points, 'elapsedMs', elapsedMs);
  const after = points[index];
  if (!after) return track.meters;
  const before = points[index - 1];
  if (!before) return 0;
  if (after.breakBefore) return before.meters;
  const portion =
    (elapsedMs - before.elapsedMs) / (after.elapsedMs - before.elapsedMs);
  return before.meters + portion * (after.meters - before.meters);
}

/** Active milliseconds at a distance boundary, or Infinity if not yet reached. */
export function elapsedAtMeters(track: RunTrack, meters: number): number {
  if (meters <= 0) return 0;
  if (meters > track.meters + epsilon) return Infinity;
  const { points } = track;
  const index = firstAt(points, 'meters', meters - epsilon);
  const after = points[index];
  if (!after) return Infinity;
  const before = points[index - 1];
  if (!before || after.meters <= meters) return after.elapsedMs;
  const portion = (meters - before.meters) / (after.meters - before.meters);
  return before.elapsedMs + portion * (after.elapsedMs - before.elapsedMs);
}

/** Seconds/km, over up to 30 seconds in the same continuous segment. */
export function paceLast30(track: RunTrack, elapsedMs: number): number | null {
  if (!Number.isFinite(elapsedMs)) return null;
  const { points } = track;
  let index = firstAt(points, 'elapsedMs', elapsedMs);
  // The first fix after resuming may have the same active time as the last
  // one before pausing. Pace must start over at the newer fix.
  while (points[index + 1]?.elapsedMs === elapsedMs) index++;
  const next = points[index];
  if (!next || (next.breakBefore && next.elapsedMs > elapsedMs)) index--;
  const last = points[index];
  if (!last || elapsedMs - last.elapsedMs > 10_000) return null;
  const end = Math.min(elapsedMs, last.elapsedMs);
  let start = end - 30_000;
  while (
    index > 0 &&
    !points[index]!.breakBefore &&
    points[index]!.elapsedMs > start
  )
    index--;
  start = Math.max(start, points[index]!.elapsedMs);
  if (end - start < 5000) return null;
  const meters = metersAt(track, end) - metersAt(track, start);
  return meters > 0 ? (end - start) / meters : null;
}

export function splitsFor(
  track: RunTrack,
  elapsedMs: number,
  unit: RunUnit,
): RunSplit[] {
  const length = metersPerUnit(unit);
  const total = metersAt(track, elapsedMs);
  const splits: RunSplit[] = [];
  let start = 0;
  const count = Math.floor((total + epsilon) / length);
  for (let i = 1; i <= count; i++) {
    const end = elapsedAtMeters(track, length * i);
    splits.push({
      meters: length,
      seconds: (end - start) / 1000,
      complete: true,
    });
    start = end;
  }
  const remaining = total - count * length;
  if (remaining > epsilon)
    splits.push({
      meters: remaining,
      seconds: (elapsedMs - start) / 1000,
      complete: false,
    });
  return splits;
}
