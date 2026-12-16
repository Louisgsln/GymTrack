import { expect, it } from 'vitest';
import {
  formatDistance,
  formatDuration,
  formatPace,
  metersPerUnit,
  paceFor,
  runStats,
} from '../src/features/running/runStats';
import type { ActivityEntry } from '../src/types/healthProgress';

function run(
  diaryDate: string,
  durationMinutes: number,
  distanceMeters?: number,
): ActivityEntry {
  const timestamp = diaryDate + 'T09:00:00Z';
  return {
    id: diaryDate,
    ownerId: 'runner',
    revision: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
    activityType: 'RUNNING',
    source: 'MANUAL_CARDIO',
    label: 'Course',
    caloriesEstimated: 0,
    diaryDate,
    durationMinutes,
    distanceMeters,
  };
}

it('keeps only completed diary days through today and sorts same-day runs by start time', () => {
  const early = run('2026-12-14', 20, 3500);
  const late = { ...early, id: 'late', startedAt: '2026-12-14T18:00:00Z' };
  const entries = [
    early,
    { ...early, activityType: 'WALKING' },
    { ...early, deletedAt: early.createdAt },
    late,
    run('2026-12-15', 30, 6000),
  ] as const;
  const stats = runStats(entries, '2026-12-14');
  expect(stats.runs).toEqual([late, early]);
  expect(stats.all.count).toBe(2);
  expect(entries[0]).toBe(early);
});

it('separates calendar months from Monday weeks and weights pace by recorded distance', () => {
  const historical = run('2026-11-01', 48, 8000);
  const monday = run('2026-12-28', 15, 3000);
  const stats = runStats(
    [
      historical,
      run('2026-12-27', 24, 4000),
      monday,
      run('2027-01-01', 6, 1000),
      run('2027-01-03', 10),
    ],
    '2027-01-03',
  );
  expect(stats.month).toEqual({
    count: 2,
    meters: 1000,
    seconds: 960,
    pace: 360,
  });
  expect(stats.week).toEqual({
    count: 3,
    meters: 4000,
    seconds: 1860,
    pace: 315,
  });
  expect(stats.all).toEqual({
    count: 5,
    meters: 16000,
    seconds: 6180,
    pace: 348.75,
  });
  expect(stats.weeks.map(({ start, count }) => [start, count])).toEqual([
    ['2026-11-23', 0],
    ['2026-11-30', 0],
    ['2026-12-07', 0],
    ['2026-12-14', 0],
    ['2026-12-21', 1],
    ['2026-12-28', 3],
  ]);
  expect(stats.weeks[5]).toEqual({ start: '2026-12-28', ...stats.week });
  expect(stats.longest).toBe(historical);
  expect(stats.fastest).toBe(monday);
});

it('keeps runs with zero or missing distance without inventing paces or records', () => {
  const today = '2026-12-14';
  const stats = runStats([run(today, 15, 0), run('2026-12-13', 12.5)], today);
  expect(stats.runs.map(paceFor)).toEqual([null, null]);
  expect(stats.all).toEqual({ count: 2, meters: 0, seconds: 1650, pace: null });
  expect(stats.fastest).toBeNull();
  expect(stats.longest).toBeNull();
  expect(runStats([], today).week).toEqual({
    count: 0,
    meters: 0,
    seconds: 0,
    pace: null,
  });
});

it('requires at least a kilometre for the fastest record', () => {
  const sprint = run('2026-12-14', 1, 400);
  const mile = run('2026-12-13', 9, 1609.344);
  const kilometre = run('2026-12-12', 5, 1000);
  expect(paceFor(sprint)).toBe(150);
  expect(runStats([sprint], sprint.diaryDate).fastest).toBeNull();
  expect(runStats([sprint, mile, kilometre], sprint.diaryDate).fastest).toBe(
    kilometre,
  );
});

it('formats distances, elapsed times and paces in the selected units', () => {
  expect(metersPerUnit('mi')).toBe(1609.344);
  expect(formatDistance(5000, 'km', 'fr')).toBe('5,00');
  expect(formatDistance(1609.344, 'mi', 'en')).toBe('1.00');
  expect(formatDistance(2356, 'km', 'en', 1)).toBe('2.4');
  expect(formatDuration(1502)).toBe('25:02');
  expect(formatDuration(4521)).toBe('1:15:21');
  expect(formatDuration(3599.8)).toBe('1:00:00');
  expect(formatPace(302, 'km')).toBe('5:02');
  expect(formatPace(300, 'mi')).toBe('8:03');
  expect(formatPace(null, 'km')).toBe('—');
});
