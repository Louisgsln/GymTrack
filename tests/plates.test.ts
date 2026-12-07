import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import {
  calculatePlates,
  parsePlateCount,
  parsePlateMass,
  plateConfigurationSchema,
  type PlateConfiguration,
} from '../src/features/calculators/plates';
import { PlateCalculatorService } from '../src/services/plateCalculator';
import { EntityRepository } from '../src/repositories/entities';
import { setup, startWithSet } from './helpers/database';

const config = (
  targetWeight = 100,
  plates = [{ weight: 20, count: 4 }],
): PlateConfiguration => ({ unit: 'kg', targetWeight, barWeight: 20, plates });
it('builds identical sides with the fewest plates and preserves its inputs', () => {
  const value = config(100, [
    { weight: 10, count: 8 },
    { weight: 20, count: 4 },
  ]);
  const before = structuredClone(value);
  expect(calculatePlates(value)).toEqual({
    status: 'EXACT',
    achievedWeight: 100,
    shortfall: 0,
    perSide: [{ weight: 20, count: 2 }],
    plateCount: 4,
  });
  expect(value).toEqual(before);
});
it('finds non-greedy exact combinations and the best lower achievable weight', () => {
  const value = {
    ...config(24, [
      { weight: 9, count: 2 },
      { weight: 6, count: 4 },
    ]),
    barWeight: 0,
  };
  expect(calculatePlates(value).perSide).toEqual([{ weight: 6, count: 2 }]);
  expect(calculatePlates({ ...value, targetWeight: 25 })).toMatchObject({
    status: 'BELOW',
    achievedWeight: 24,
    shortfall: 1,
  });
});
it('merges duplicate weights before forming pairs and leaves odd unmatched plates unused', () => {
  expect(
    calculatePlates(
      config(44, [
        { weight: 6, count: 3 },
        { weight: 6, count: 1 },
      ]),
    ).perSide,
  ).toEqual([{ weight: 6, count: 2 }]);
  expect(
    calculatePlates(config(100, [{ weight: 20, count: 3 }])),
  ).toMatchObject({ status: 'BELOW', achievedWeight: 60, plateCount: 2 });
  expect(
    calculatePlates(config(100, [{ weight: 20, count: 1 }])),
  ).toMatchObject({ status: 'BELOW', achievedWeight: 20, plateCount: 0 });
});
it('handles bar-only targets, zero, unavailable plates and below-bar targets honestly', () => {
  expect(calculatePlates(config(20, []))).toMatchObject({
    status: 'EXACT',
    achievedWeight: 20,
    perSide: [],
  });
  expect(calculatePlates({ ...config(0, []), barWeight: 0 }).status).toBe(
    'EXACT',
  );
  expect(calculatePlates(config(10))).toEqual({
    status: 'BELOW_BAR',
    achievedWeight: null,
    shortfall: null,
    perSide: [],
    plateCount: 0,
  });
  expect(
    calculatePlates(config(100, [{ weight: 20, count: 0 }])).achievedWeight,
  ).toBe(20);
});
it('uses integer thousandths for microplates, odd target remainders and independent lb inputs', () => {
  expect(
    calculatePlates(config(20.25, [{ weight: 0.125, count: 2 }])),
  ).toMatchObject({ status: 'EXACT', achievedWeight: 20.25 });
  expect(
    calculatePlates(config(20.001, [{ weight: 0.001, count: 2 }])),
  ).toMatchObject({ status: 'BELOW', achievedWeight: 20, shortfall: 0.001 });
  expect(
    calculatePlates({
      unit: 'lb',
      targetWeight: 135,
      barWeight: 45,
      plates: [{ weight: 45, count: 2 }],
    }),
  ).toMatchObject({
    status: 'EXACT',
    achievedWeight: 135,
    perSide: [{ weight: 45, count: 1 }],
  });
});
it('validates decimal/comma input and bounded inventory without truncation or scientific notation', () => {
  expect(parsePlateMass(' 1,125 ')).toBe(1.125);
  expect(parsePlateMass('0')).toBe(0);
  for (const value of [
    '',
    '1.0001',
    '-1',
    '1e2',
    'Infinity',
    '20.',
    '1 000',
    '2,001.5',
    '2001',
  ])
    expect(parsePlateMass(value)).toBeNull();
  for (const value of ['', '-1', '1.5', '201', '1e2'])
    expect(parsePlateCount(value)).toBeNull();
  expect(parsePlateCount('0')).toBe(0);
  for (const value of [
    config(NaN),
    config(Infinity),
    config(1.2345),
    config(100, [{ weight: 0, count: 2 }]),
    config(100, [{ weight: 1e-15, count: 2 }]),
    config(100, [{ weight: 2, count: 1.5 }]),
    config(100, [
      { weight: 1, count: 101 },
      { weight: 2, count: 100 },
    ]),
    config(
      100,
      Array.from({ length: 25 }, () => ({ weight: 1, count: 0 })),
    ),
    { ...config(), unit: 'mixed' },
    { ...config(), extra: true },
  ])
    expect(() => calculatePlates(value)).toThrow();
});
it('matches exhaustive bounded search for 300 deterministic inventories including ties and shortages', () => {
  let seed = 719;
  const random = (max: number) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed % max;
  };
  for (let trial = 0; trial < 300; trial++) {
    const input = {
      unit: 'kg' as const,
      targetWeight: random(80) / 1000,
      barWeight: 0,
      plates: Array.from({ length: 4 }, () => ({
        weight: (random(15) + 1) / 1000,
        count: random(8),
      })),
    };
    const merged = new Map<number, number>();
    for (const p of input.plates) {
      const weight = Math.round(p.weight * 1000);
      merged.set(weight, (merged.get(weight) ?? 0) + p.count);
    }
    const inventory = [...merged];
    let best = 0,
      fewest = 0;
    const visit = (index: number, sum: number, count: number) => {
      if (sum > Math.round(input.targetWeight * 1000)) return;
      if (index === inventory.length) {
        if (sum > best || (sum === best && count < fewest)) {
          best = sum;
          fewest = count;
        }
        return;
      }
      const [weight, available] = inventory[index]!;
      for (let n = 0; n <= Math.floor(available / 2); n++)
        visit(index + 1, sum + 2 * weight * n, count + 2 * n);
    };
    visit(0, 0, 0);
    const result = calculatePlates(input);
    expect(result.achievedWeight).toBe(best / 1000);
    expect(result.plateCount).toBe(fewest);
    expect(
      result.perSide.reduce(
        (sum, p) => sum + Math.round(p.weight * 1000) * p.count * 2,
        0,
      ),
    ).toBe(best);
    for (const p of result.perSide)
      expect(p.count * 2).toBeLessThanOrEqual(
        merged.get(Math.round(p.weight * 1000))!,
      );
    expect(
      calculatePlates({ ...input, plates: [...input.plates].reverse() }),
    ).toEqual(result);
  }
});
it('handles the documented mass and precision limits with a dense search space', () => {
  const result = calculatePlates({
    unit: 'kg',
    targetWeight: 2000,
    barWeight: 0,
    plates: [
      { weight: 999.999, count: 2 },
      { weight: 0.001, count: 198 },
    ],
  });
  expect(result).toMatchObject({
    status: 'EXACT',
    achievedWeight: 2000,
    plateCount: 4,
  });
});
it('persists independent owner/unit configurations across SQLite reopen without changing workout or outbox', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-plates-'));
  let s: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    s = await setup(join(dir, 'plates.db'));
    await startWithSet(s);
    const before = await s.training.state(),
      queue = await s.db.all('SELECT * FROM sync_queue');
    expect(await s.plateCalculator.load()).toEqual({ kg: null, lb: null });
    await s.plateCalculator.save(config());
    const lb = {
      unit: 'lb' as const,
      targetWeight: 135,
      barWeight: 45,
      plates: [{ weight: 45, count: 2 }],
    };
    await s.plateCalculator.save(lb);
    const owner = s.ownerId;
    s.close();
    s = undefined;
    s = await setup(join(dir, 'plates.db'), owner);
    expect(await s.plateCalculator.load()).toEqual({ kg: config(), lb });
    expect(await s.training.state()).toEqual(before);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    const other = new PlateCalculatorService(
      new EntityRepository(s.db, randomUUID(), s.repo.runtime),
    );
    expect(await other.load()).toEqual({ kg: null, lb: null });
    await other.save(config(120));
    expect((await s.plateCalculator.load()).kg).toEqual(config());
  } finally {
    s?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it('preserves saved configurations on write failure and refuses corrupt/foreign-unit data without resetting it', async () => {
  const s = await setup();
  try {
    await s.plateCalculator.save(config());
    await s.db.exec(
      "CREATE TRIGGER reject_plate_update BEFORE UPDATE ON local_settings BEGIN SELECT RAISE(ABORT, 'WRITE_FAILED'); END",
    );
    await expect(s.plateCalculator.save(config(120))).rejects.toThrow(
      'WRITE_FAILED',
    );
    expect((await s.plateCalculator.load()).kg).toEqual(config());
    await s.db.exec('DROP TRIGGER reject_plate_update');
    const key = `plate-calculator:${s.ownerId}:kg`;
    for (const value of [
      'broken json',
      JSON.stringify({ version: 2, configuration: config() }),
      JSON.stringify({
        version: 1,
        configuration: { ...config(), unit: 'lb' },
      }),
    ]) {
      await s.db.run('UPDATE local_settings SET value=? WHERE key=?', [
        value,
        key,
      ]);
      await expect(s.plateCalculator.load()).rejects.toThrow();
      expect(
        (await s.db.first<{ value: string }>(
          'SELECT value FROM local_settings WHERE key=?',
          [key],
        ))!.value,
      ).toBe(value);
    }
    expect(
      plateConfigurationSchema.safeParse({
        ...config(),
        plates: [{ weight: 20, count: -1 }],
      }).success,
    ).toBe(false);
  } finally {
    s.close();
  }
});
