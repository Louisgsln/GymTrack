import { Decoder, Stream, Utils, type FitMessages } from '@garmin/fitsdk';
import { DomainError } from '../../utils/errors';
import { localDiaryDate } from '../nutrition/calculations';
import type { RunTrack, TrackPoint } from './runTrack';

export const MAX_GARMIN_RUN_BYTES = 8 * 1024 * 1024;
export type GarminRun = {
  startedAt: string;
  endedAt: string;
  date: string;
  seconds: number;
  meters: number;
  calories?: number;
  avgHeartRate?: number;
  maxHeartRate?: number;
  avgCadence?: number;
  gain?: number;
  workoutName?: string;
  track?: RunTrack;
};

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function readActivity(bytes: Uint8Array) {
  if (bytes.length < 14 || bytes.length > MAX_GARMIN_RUN_BYTES)
    throw new DomainError('INVALID_ACTIVITY');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The SDK accepts chained FIT files. Import exactly one CRC-protected file.
  if (bytes[0]! + view.getUint32(4, true) + 2 !== bytes.length)
    throw new DomainError('INVALID_ACTIVITY');
  const decoder = new Decoder(Stream.fromByteArray(bytes));
  if (!decoder.checkIntegrity()) throw new DomainError('INVALID_ACTIVITY');
  let count = 0;
  const { messages, errors } = decoder.read({
    convertDateTimesToDates: false,
    mergeHeartRates: false,
    mesgListener() {
      // Bound the decoded object count as well as the binary input.
      if (++count > 120_000) throw new DomainError('INVALID_ACTIVITY');
    },
  });
  if (
    errors.length ||
    messages.fileIdMesgs?.length !== 1 ||
    messages.fileIdMesgs[0]!.type !== 'activity' ||
    messages.sessionMesgs?.length !== 1 ||
    messages.sessionMesgs[0]!.sport !== 'running' ||
    (messages.activityMesgs?.length ?? 0) > 1 ||
    (messages.activityMesgs?.[0]?.numSessions ?? 1) !== 1
  )
    throw new DomainError('INVALID_ACTIVITY');
  return messages;
}

function startDay(messages: FitMessages, start: Date) {
  const { localTimestamp, timestamp } = messages.activityMesgs?.[0] ?? {};
  if (finite(localTimestamp) && finite(timestamp)) {
    const offset = localTimestamp - timestamp;
    if (Math.abs(offset) <= 14 * 3600)
      return new Date(start.getTime() + offset * 1000)
        .toISOString()
        .slice(0, 10);
  }
  return localDiaryDate(start);
}

function timerPauses(messages: FitMessages, start: number, end: number) {
  const pauses: { from: number; to: number }[] = [];
  let stopped: number | undefined;
  for (const { event, eventType, timestamp } of messages.eventMesgs ?? []) {
    if (
      event !== 'timer' ||
      !finite(timestamp) ||
      timestamp < start ||
      timestamp > end
    )
      continue;
    if (eventType === 'start') {
      if (stopped !== undefined && timestamp > stopped)
        pauses.push({ from: stopped, to: timestamp });
      stopped = undefined;
    } else if (typeof eventType === 'string' && eventType.startsWith('stop')) {
      stopped ??= timestamp;
    }
  }
  return pauses;
}

// Some watches omit distance on individual GPS fixes. Interpolate only
// between measured distances, using relative segment lengths. A jump across
// a pause contributes no distance. FIT's session total anchors the last fix.
function applyDistances(points: TrackPoint[], total: number) {
  points[0]!.meters = 0;
  points.at(-1)!.meters = total;
  let anchor = 0;
  for (let i = 1; i < points.length; i++) {
    const point = points[i]!;
    if (point.breakBefore || !finite(point.meters)) continue;
    const start = points[anchor]!.meters;
    point.meters = Math.max(start, Math.min(total, point.meters));
    if (i > anchor + 1) {
      let length = 0;
      for (let j = anchor + 1; j <= i; j++) {
        const a = points[j - 1]!;
        const b = points[j]!;
        if (!b.breakBefore) {
          const dx = ((b.longitude - a.longitude + 540) % 360) - 180;
          const cos = Math.cos(((a.latitude + b.latitude) * Math.PI) / 360);
          length += Math.hypot(dx * cos, b.latitude - a.latitude);
        }
        if (j < i) b.meters = length;
      }
      for (let j = anchor + 1; j < i; j++) {
        const p = points[j]!;
        const fraction = length > 0 ? p.meters / length : 0;
        p.meters = Math.min(
          point.meters,
          start + fraction * (point.meters - start),
        );
      }
    }
    anchor = i;
  }
}

function readTrack(
  messages: FitMessages,
  start: number,
  elapsed: number,
  seconds: number,
  meters: number,
) {
  const end = start + Math.ceil(elapsed);
  const pauses = timerPauses(messages, start, end);
  // When a file omits timer events, keep the full route on the active clock
  // instead of clipping the final fixes to the same timestamp.
  const span = elapsed - pauses.reduce((sum, p) => sum + (p.to - p.from), 0);
  const scale = span > seconds + 1 ? seconds / span : 1;
  const points: TrackPoint[] = [];
  let index = 0,
    paused = 0,
    ascent = 0;
  let baseline: number | undefined;
  let resume = false;
  for (const record of messages.recordMesgs ?? []) {
    const { timestamp, positionLat, positionLong, distance } = record;
    if (!finite(timestamp) || timestamp < start || timestamp > end) continue;
    while (pauses[index] && timestamp >= pauses[index]!.to) {
      const { from, to } = pauses[index++]!;
      paused += to - from;
      resume = true;
      baseline = undefined;
    }
    if (pauses[index] && timestamp > pauses[index]!.from) continue;

    // Use the watch's total ascent when available. Otherwise, ignore small
    // altitude oscillations and never count elevation changes during a pause.
    const altitude = record.enhancedAltitude ?? record.altitude;
    if (finite(altitude) && altitude >= -500 && altitude <= 9000) {
      baseline ??= altitude;
      if (Math.abs(altitude - baseline) >= 3) {
        ascent += Math.max(0, altitude - baseline);
        baseline = altitude;
      }
    }
    if (!finite(positionLat) || !finite(positionLong)) continue;
    const latitude = positionLat * (180 / 2 ** 31);
    const longitude = positionLong * (180 / 2 ** 31);
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) continue;
    const active = (timestamp - start - paused) * scale;
    if (active < 0) continue;
    const elapsedMs = Math.round(Math.min(seconds, active) * 1000);
    const last = points.at(-1);
    if (
      last &&
      (elapsedMs < last.elapsedMs || (elapsedMs === last.elapsedMs && !resume))
    )
      continue;
    points.push({
      latitude,
      longitude,
      elapsedMs,
      meters: distance ?? NaN,
      ...(last && resume && { breakBefore: true }),
    });
    resume = false;
  }
  const reported = messages.sessionMesgs?.[0]?.totalAscent;
  const gain =
    finite(reported) && reported >= 0
      ? reported
      : baseline !== undefined
        ? Math.round(ascent)
        : undefined;
  while (points.at(-1)?.breakBefore) points.pop();
  if (points.length < 2 || points.length > 100_000) return { gain };
  applyDistances(points, meters);
  return { gain, track: { points, meters, gain: gain ?? null } };
}

export function decodeGarminRun(bytes: Uint8Array): GarminRun {
  try {
    const messages = readActivity(bytes);
    const session = messages.sessionMesgs![0]!;
    const {
      startTime,
      timestamp,
      totalTimerTime,
      totalDistance,
      totalCalories,
      avgHeartRate,
      maxHeartRate,
      avgFractionalCadence,
    } = session;
    if (
      !finite(startTime) ||
      startTime < 0x10000000 ||
      !finite(totalTimerTime) ||
      totalTimerTime < 0.5 ||
      totalTimerTime > 86_400 ||
      !finite(totalDistance) ||
      totalDistance <= 0 ||
      totalDistance > 500_000
    )
      throw new DomainError('INVALID_ACTIVITY');
    const elapsed =
      session.totalElapsedTime ??
      (finite(timestamp) ? timestamp - startTime : totalTimerTime);
    if (!finite(elapsed) || elapsed <= 0 || elapsed + 1 < totalTimerTime)
      throw new DomainError('INVALID_ACTIVITY');
    const seconds = Math.round(totalTimerTime);
    const meters = totalDistance;
    const start = Utils.convertDateTimeToDate(startTime);
    const name = messages.workoutMesgs?.[0]?.wktName;
    const workoutName = typeof name === 'string' ? name.trim() : undefined;
    // FIT running cadence is strides/min, Cime displays steps/min.
    const cadence = session.avgRunningCadence ?? session.avgCadence;
    const fraction =
      finite(avgFractionalCadence) &&
      avgFractionalCadence >= 0 &&
      avgFractionalCadence < 1
        ? avgFractionalCadence
        : 0;
    const avgCadence =
      finite(cadence) && cadence > 0 ? Math.round(2 * (cadence + fraction)) : 0;
    return {
      startedAt: start.toISOString(),
      endedAt: new Date(start.getTime() + elapsed * 1000).toISOString(),
      date: startDay(messages, start),
      meters,
      seconds,
      ...(workoutName && { workoutName }),
      ...(finite(totalCalories) &&
        totalCalories > 0 &&
        totalCalories <= 25_000 && { calories: totalCalories }),
      ...(finite(avgHeartRate) && avgHeartRate > 0 && { avgHeartRate }),
      ...(finite(maxHeartRate) && maxHeartRate > 0 && { maxHeartRate }),
      ...(avgCadence > 0 && { avgCadence }),
      ...readTrack(messages, startTime, elapsed, seconds, meters),
    };
  } catch {
    // Never surface decoder diagnostics containing private file contents.
    throw new DomainError('INVALID_ACTIVITY');
  }
}
