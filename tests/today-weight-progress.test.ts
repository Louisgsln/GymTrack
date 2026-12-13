import { describe, expect, it } from 'vitest';
import { buildWeightProgress } from '../src/features/today/weightProgress';
import type { WeightEntry } from '../src/types/healthProgress';

const today = '2026-03-30';

function weigh(
  diaryDate: string,
  weightKg: number,
  overrides: Partial<WeightEntry> = {},
): WeightEntry {
  const timestamp = diaryDate + 'T09:00:00Z';
  return {
    id: '00000000-0000-4000-8000-000000000001',
    ownerId: '00000000-0000-4000-8000-000000000002',
    revision: 1,
    createdAt: timestamp,
    updatedAt: timestamp,
    diaryDate,
    loggedAt: timestamp,
    weightKg,
    ...overrides,
  };
}

describe('Today weight progress', () => {
  it('does not present a profile value as a weigh-in or invent a trend', () => {
    expect(buildWeightProgress([], today)).toEqual({ points: [] });
    expect(
      buildWeightProgress([], today, { weightKg: 90, targetWeightKg: 80 }),
    ).toEqual({ points: [], startKg: 90, targetKg: 80 });
  });

  it('excludes future, invalid and deleted readings but keeps the latest older measurement', () => {
    const result = buildWeightProgress(
      [
        weigh('2026-03-22', 84.9),
        weigh('2026-03-31', 88),
        weigh('2026-03-29', 80, { deletedAt: '2026-03-30T10:00:00Z' }),
        weigh('2026-02-31', 72),
        weigh(today, 79, { loggedAt: 'bad-date' }),
        weigh(today, NaN),
        weigh(today, 0),
        weigh(today, 600),
      ],
      today,
      { weightKg: -1, targetWeightKg: Infinity },
    );
    expect(result).toEqual({
      latestKg: 84.9,
      latestDate: '2026-03-22',
      startKg: 84.9,
      points: [],
    });
  });

  it('uses diary dates across DST, preserves gaps and includes both ends of a full week', () => {
    const result = buildWeightProgress(
      [
        weigh(today, 86.9, { loggedAt: '2026-03-29T22:30:00Z' }),
        weigh('2026-03-22', 89),
        weigh('2026-03-29', 87.2),
        weigh('2026-03-23', 87.65),
      ],
      today,
    );
    expect(result.points).toEqual([
      { day: 0, kg: 87.65 },
      { day: 6, kg: 87.2 },
      { day: 7, kg: 86.9 },
    ]);
    expect(result.spanDays).toBe(7);
    expect(result.deltaKg).toBeCloseTo(-0.75);
    expect(result.latestDate).toBe(today);
    expect(result.startKg).toBe(89);
    expect(result.targetKg).toBeUndefined();
    expect(result.fraction).toBeUndefined();
  });

  it('uses the last reading per day with stable tie-breaking, regardless of input order', () => {
    const entries = [
      weigh(today, 80, { loggedAt: '2026-03-30T07:00:00Z' }),
      weigh(today, 80.5),
      weigh(today, 80.6, { revision: 2 }),
      weigh(today, 80.7, {
        revision: 2,
        id: '00000000-0000-4000-8000-000000000003',
      }),
    ];
    const result = buildWeightProgress(entries, today);
    expect(result).toEqual(buildWeightProgress([...entries].reverse(), today));
    expect(result).toEqual({
      startKg: 80,
      latestKg: 80.7,
      latestDate: today,
      points: [{ day: 7, kg: 80.7 }],
    });
  });

  it('describes the actual span of a sparse week across a year boundary', () => {
    const result = buildWeightProgress(
      [weigh('2025-12-30', 64.32), weigh('2026-01-02', 64.32)],
      '2026-01-03',
    );
    expect(result.points).toEqual([
      { day: 3, kg: 64.32 },
      { day: 6, kg: 64.32 },
    ]);
    expect(result.deltaKg).toBe(0);
    expect(result.spanDays).toBe(3);
  });

  it.each([
    [90, 85, 80, 0.5],
    [80, 81, 85, 0.2],
    [80, 81, 70, 0],
    [80, 76, 82, 0],
    [90, 81, 82, 1],
    [78, 82, 80, 1],
    [80, 80, 80, 1],
    [80, 81, 80, undefined],
  ] as const)(
    'compares start %s kg and latest %s kg to target %s kg',
    (weightKg, current, targetWeightKg, expected) => {
      const result = buildWeightProgress([weigh(today, current)], today, {
        weightKg,
        targetWeightKg,
      });
      expect(result.fraction).toBe(expected);
      expect(result.spanDays).toBeUndefined();
    },
  );

  it('uses the first measurement before the window when the profile lacks a baseline', () => {
    const result = buildWeightProgress(
      [weigh(today, 86.9), weigh('2025-10-12', 90)],
      today,
      { targetWeightKg: 80 },
    );
    expect(result.fraction).toBeCloseTo(0.31);
    expect(result.deltaKg).toBeUndefined();
  });
});
