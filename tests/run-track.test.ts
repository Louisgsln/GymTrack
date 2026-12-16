import { expect, it } from 'vitest';
import {
  addFix,
  elapsedAtMeters,
  emptyTrack,
  metersAt,
  paceLast30,
  splitsFor,
  type RunFix,
  type RunTrack,
} from '../src/features/running/runTrack';

// Straight tracks at the equator give deterministic distances on the sphere.
function fix(
  seconds: number,
  meters: number,
  overrides?: Partial<RunFix>,
): RunFix {
  return {
    latitude: 0,
    longitude: (meters / 6_371_000) * (180 / Math.PI),
    timestamp: 1_800_000_000_000 + seconds * 1000,
    accuracy: 3,
    altitude: null,
    altitudeAccuracy: null,
    ...overrides,
  };
}

function route(...samples: [seconds: number, meters: number][]) {
  return samples.reduce(
    (track, [s, m]) => addFix(track, fix(s, m), s * 1000, false),
    emptyTrack(),
  );
}

it('waits for a reliable fix and a real displacement before reporting metrics', () => {
  const empty = emptyTrack();
  for (const invalid of [
    { latitude: 91 },
    { latitude: NaN },
    { longitude: -181 },
    { longitude: Infinity },
    { accuracy: -1 },
    { accuracy: null },
    { accuracy: 26 },
    { accuracy: NaN },
    { timestamp: NaN },
  ])
    expect(addFix(empty, fix(1, 0, invalid), 1000, true)).toBe(empty);

  const first = addFix(empty, fix(1, 50), 1000, true);
  for (const track of [empty, first]) {
    expect(track.meters).toBe(0);
    expect(track.gain).toBeNull();
    expect(splitsFor(track, 5000, 'km')).toEqual([]);
    expect(paceLast30(track, 5000)).toBeNull();
    expect(metersAt(track, 5000)).toBe(0);
    expect(elapsedAtMeters(track, 20)).toBe(Infinity);
    expect(elapsedAtMeters(track, 0)).toBe(0);
  }
});

it('rejects repeated, out-of-order, noisy and impossible steps without moving the anchor', () => {
  const track = route([2, 0]);
  expect(addFix(track, fix(2, 5), 3000, false)).toBe(track);
  expect(addFix(track, fix(1, 5), 3000, false)).toBe(track);
  expect(addFix(track, fix(3, 5), 1500, true)).toBe(track);
  expect(addFix(track, fix(3, 5), 2000, false)).toBe(track);
  expect(addFix(track, fix(3, 5), NaN, false)).toBe(track);
  expect(addFix(track, fix(3, 50), 3000, false)).toBe(track);
  expect(addFix(track, fix(3, 2), 3000, false)).toBe(track);
  expect(addFix(track, fix(4, 7, { accuracy: 9 }), 4000, false)).toBe(track);

  const next = addFix(track, fix(5, 9), 5000, false);
  expect(track.points).toHaveLength(1);
  expect(next.points).toHaveLength(2);
  expect(next.meters).toBeCloseTo(9);
  expect(metersAt(next, 1000)).toBe(0);
  expect(metersAt(next, 3000)).toBeCloseTo(3);
  expect(elapsedAtMeters(next, 3)).toBeCloseTo(3000);
});

it('resumes after a pause without measuring movement or elevation while paused', () => {
  const track = route([0, 0], [10, 40]);
  const resumed = addFix(track, fix(25, 115), 10_000, true);
  const next = addFix(resumed, fix(35, 135), 20_000, false);
  expect(next.points[2]?.breakBefore).toBe(true);
  expect(next.meters).toBeCloseTo(60);
  expect(metersAt(next, 10_000)).toBeCloseTo(40);
  expect(elapsedAtMeters(next, 50)).toBeCloseTo(15_000);
  expect(paceLast30(next, 10_000)).toBeNull();
  expect(paceLast30(next, 12_000)).toBeNull();
  expect(paceLast30(next, 20_000)).toBeCloseTo(500);
});

it('keeps a distance crossing just before an outage despite floating point drift', () => {
  const track = route([0, 0], [25, 250], [75, 700], [85, 745]);
  expect(elapsedAtMeters(track, 250)).toBeCloseTo(25_000);
  expect(metersAt(track, 55_000)).toBeCloseTo(250);
});

it('does not connect a long gap and preserves the exact first crossing', () => {
  const track = route([0, 0], [10, 35], [60, 400], [70, 430]);
  expect(track.points[2]?.breakBefore).toBe(true);
  expect(track.meters).toBeCloseTo(65);
  expect(metersAt(track, 40_000)).toBeCloseTo(35);
  expect(elapsedAtMeters(track, track.points[1]!.meters)).toBeCloseTo(10_000);
  expect(paceLast30(track, 40_000)).toBeNull();
  expect(paceLast30(track, 62_000)).toBeNull();
  expect(paceLast30(track, 70_000)).toBeCloseTo(1000 / 3);
});

it('uses only the last 30 active seconds for pace, including interpolated history', () => {
  const track = route([0, 0], [20, 40], [40, 120], [60, 200]);
  expect(paceLast30(track, 0)).toBeNull();
  expect(paceLast30(track, 12_000)).toBeCloseTo(500);
  expect(paceLast30(track, 35_000)).toBeCloseTo(30_000 / 90);
  expect(paceLast30(track, 60_000)).toBeCloseTo(250);
  expect(paceLast30(track, 61_000)).toBeCloseTo(250);
  expect(paceLast30(track, 71_000)).toBeNull();
});

it('interpolates kilometre and mile splits and includes the unfinished portion once', () => {
  let track = emptyTrack();
  for (let s = 0; s <= 540; s += 27)
    track = addFix(track, fix(s, s * 4), s * 1000, false);
  expect(elapsedAtMeters(track, 400)).toBeCloseTo(100_000);
  expect(splitsFor(track, 500_000, 'km')).toEqual([
    { meters: 1000, seconds: expect.closeTo(250), complete: true },
    { meters: 1000, seconds: expect.closeTo(250), complete: true },
  ]);
  expect(splitsFor(track, 540_000, 'km')).toEqual([
    { meters: 1000, seconds: expect.closeTo(250), complete: true },
    { meters: 1000, seconds: expect.closeTo(250), complete: true },
    {
      meters: expect.closeTo(160),
      seconds: expect.closeTo(40),
      complete: false,
    },
  ]);
  expect(splitsFor(track, 542_000, 'mi')).toEqual([
    { meters: 1609.344, seconds: expect.closeTo(402.336), complete: true },
    {
      meters: expect.closeTo(550.656),
      seconds: expect.closeTo(139.664),
      complete: false,
    },
  ]);
});

it('smooths altitude, ignores spikes and descent, and can continue a serialized run', () => {
  const step = (
    track: RunTrack,
    s: number,
    altitude: number,
    accuracy = 4,
    reset = false,
  ) =>
    addFix(
      track,
      fix(s, s * 3, { altitude, altitudeAccuracy: accuracy }),
      s * 1000,
      reset,
    );
  let track = step(emptyTrack(), 0, 200, 15);
  expect(track.gain).toBeNull();
  track = step(track, 2, 100);
  track = step(track, 4, 102);
  track = step(track, 6, 99);
  track = step(track, 8, 200);
  track = step(track, 10, 130, 20);
  expect(track.gain).toBe(0);
  const ascent = step(track, 16, 110);
  expect(ascent.gain).toBeGreaterThan(7);
  expect(ascent.gain).toBeLessThan(11);
  const reloaded = JSON.parse(JSON.stringify(ascent));
  const descent = step(reloaded, 26, 95);
  expect(descent).toEqual(step(ascent, 26, 95));
  expect(descent.gain).toBe(ascent.gain);
  expect(step(descent, 36, 112, 4, true).gain).toBe(ascent.gain);
});
