import type { RunPlan } from './runPlan';
import {
  addFix,
  appendFix,
  emptyTrack,
  elapsedAtMeters,
  metersAt,
  type RunFix,
  type RunTrack,
} from './runTrack';

export type Phase = RunPlan['target'] & { title: string };
export function newClock(now: number) {
  return {
    elapsed: 0,
    phaseStart: 0,
    index: 0,
    runningSince: now as number | null,
    resumedAt: now,
    newSegment: true,
    signalAt: null as number | null,
    track: emptyTrack(),
  };
}

export type Clock = ReturnType<typeof newClock>;

export function phasesFor(plan: RunPlan, fr: boolean): Phase[] {
  const phases: Phase[] = [];
  if (plan.warmup)
    phases.push({
      title: fr ? 'Échauffement' : 'Warm-up',
      seconds: plan.warmup,
    });
  for (let rep = 1; rep <= plan.repeats; rep++) {
    if (rep > 1 && plan.recovery) {
      phases.push({
        title: fr ? 'Récupération' : 'Recovery',
        seconds: plan.recovery,
      });
    }
    const title =
      plan.repeats > 1
        ? `${fr ? 'Répétition' : 'Rep'} ${rep}/${plan.repeats}`
        : plan.kind === 'tempo'
          ? 'Tempo'
          : fr
            ? 'Course'
            : 'Run';
    phases.push({ ...plan.target, title });
  }
  if (plan.cooldown)
    phases.push({
      title: fr ? 'Retour au calme' : 'Cool-down',
      seconds: plan.cooldown,
    });
  return phases;
}

// Interpolate the finish if a location straddles the last goal. A batched
// update may include several fixes collected after the workout was over.
function trimAt(track: RunTrack, elapsedMs: number): RunTrack {
  const end = track.points.findIndex((point) => point.elapsedMs > elapsedMs);
  if (end < 0) return track;
  const points = track.points.slice(0, end);
  const a = points.at(-1),
    b = track.points[end]!;
  const meters = metersAt(track, elapsedMs);
  if (a && meters > a.meters) {
    const ratio = (elapsedMs - a.elapsedMs) / (b.elapsedMs - a.elapsedMs);
    const longitude =
      a.longitude + (((b.longitude - a.longitude + 540) % 360) - 180) * ratio;
    points.push({
      elapsedMs,
      meters,
      latitude: a.latitude + (b.latitude - a.latitude) * ratio,
      longitude: ((longitude + 540) % 360) - 180,
    });
  }
  return { points, meters, gain: track.gain };
}

// Use active milliseconds for both the timer and GPS. Project a fix's original
// timestamp into the current interval, even if a background batch arrived late.
export function advance(
  clock: Clock,
  phases: Phase[] | undefined,
  now: number,
  fixes: RunFix[] = [],
  options?: { appendTrack?: boolean },
): Clock {
  if (clock.runningSince === null) return clock;
  const tick = Math.max(now, clock.runningSince);
  const elapsed = clock.elapsed + tick - clock.runningSince;
  let { index, phaseStart, track, newSegment, signalAt } = clock;
  const pushFix = options?.appendTrack ? appendFix : addFix;
  for (const fix of fixes) {
    if (fix.timestamp < clock.resumedAt || fix.timestamp > tick + 1000)
      continue;
    const time = Math.min(elapsed, elapsed + fix.timestamp - tick);
    if (fix.accuracy !== null && fix.accuracy >= 0 && fix.accuracy <= 25)
      signalAt = Math.max(time, signalAt ?? 0);
    const updated = pushFix(track, fix, time, newSegment);
    if (updated !== track) newSegment = false;
    track = updated;
  }
  let phase = phases?.[index];
  while (phase) {
    const boundary =
      'seconds' in phase
        ? phaseStart + phase.seconds * 1000
        : elapsedAtMeters(track, metersAt(track, phaseStart) + phase.meters);
    if (elapsed < boundary) break;
    phaseStart = boundary;
    phase = phases?.[++index];
  }
  const done = !!phases && !phase;
  return {
    ...clock,
    newSegment,
    signalAt,
    elapsed: done ? phaseStart : elapsed,
    track: done ? trimAt(track, phaseStart) : track,
    phaseStart,
    index,
    runningSince: done ? null : tick,
  };
}

export function toggleClock(
  clock: Clock,
  phases: Phase[] | undefined,
  now: number,
): Clock {
  const current = advance(clock, phases, now);
  if (phases && !phases[current.index]) return current;
  return current.runningSince === null
    ? {
        ...current,
        runningSince: now,
        resumedAt: now,
        newSegment: true,
        signalAt: null,
      }
    : { ...current, runningSince: null };
}
