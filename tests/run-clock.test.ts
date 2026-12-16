import { expect, it } from 'vitest';
import {
  advance,
  newClock,
  toggleClock,
  type Phase,
} from '../src/features/running/runClock';

function fix(seconds: number, meters: number) {
  return {
    timestamp: seconds * 1000,
    latitude: (meters / 6371000) * (180 / Math.PI),
    longitude: 0,
    altitude: null,
    altitudeAccuracy: null,
    accuracy: 3,
  };
}

it('advances 400 m repeats, interpolates the recovery and ends at the planned distance', () => {
  const phases: Phase[] = [
    { seconds: 10, title: 'Warm-up' },
    { meters: 400, title: 'Run' },
    { seconds: 10, title: 'Recover' },
    { meters: 400, title: 'Run' },
  ];
  const batch = Array.from({ length: 24 }, (_, i) => fix(10 * i, i * 40));
  const first = advance(newClock(0), phases, 115000, batch.slice(0, 12));
  expect(first.index).toBe(2);
  expect(first.phaseStart).toBeCloseTo(110000);
  const last = advance(first, phases, 240000, batch.slice(12));
  expect(last.index).toBe(4);
  expect(last.elapsed).toBeCloseTo(220000);
  expect(last.runningSince).toBeNull();
  expect(last.track.meters).toBeCloseTo(880);
  expect(advance(last, phases, 270000, [fix(270, 1000)])).toBe(last);
});

it('trims a delayed final GPS segment between fixes', () => {
  const result = advance(newClock(0), [{ title: 'Run', meters: 50 }], 30000, [
    fix(0, 0),
    fix(10, 40),
    fix(20, 80),
    fix(25, 100),
  ]);
  expect(result.elapsed).toBeCloseTo(12500);
  expect(result.track.meters).toBeCloseTo(50);
  expect(result.track.points.at(-1)?.elapsedMs).toBeCloseTo(12500);
  expect(result.track.points.at(-1)?.latitude).toBeCloseTo(
    fix(0, 50).latitude,
    8,
  );
});

it('rejects cached, paused, and out-of-session locations and resumes without joining the gap', () => {
  const start = advance(newClock(1000), undefined, 11000, [
    fix(0, 0),
    fix(1, 10),
    fix(11, 60),
  ]);
  const paused = toggleClock(start, undefined, 12000);
  expect(advance(paused, undefined, 20000, [fix(20, 130)])).toBe(paused);
  const running = toggleClock(paused, undefined, 25000);
  const result = advance(running, undefined, 31000, [
    fix(24, 190),
    fix(25, 200),
    fix(30, 220),
    fix(40, 290),
  ]);
  expect(result.track.points).toHaveLength(4);
  expect(result.track.points[2]?.breakBefore).toBe(true);
  expect(result.elapsed).toBe(17000);
  expect(result.track.meters).toBeCloseTo(70);
});
