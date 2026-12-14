import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import {
  calculateWarmups,
  defaultWarmupConfiguration,
  parseWarmupNumber,
  warmupConfigurationSchema,
} from '../src/features/calculators/warmups';
import { toKg } from '../src/features/training/calculations';
import { WarmupCalculatorService } from '../src/services/warmupCalculator';
import { EntityRepository } from '../src/repositories/entities';
import { setup, startWithSet } from './helpers/database';

const config = () => defaultWarmupConfiguration('kg');
async function working(s: Awaited<ReturnType<typeof setup>>) {
  const data = await startWithSet(s);
  await s.training.updateSet(data.set.id, {
    weightKg: 100,
    reps: 10,
    rpe: 8,
    rir: 2,
  });
  return data;
}
it('generates configurable progressive stages on the selected unit grid without mutating input', () => {
  const input = config(),
    before = structuredClone(input);
  expect(calculateWarmups(100, input).map((s) => [s.weightKg, s.reps])).toEqual(
    [
      [40, 8],
      [60, 5],
      [80, 3],
    ],
  );
  expect(input).toEqual(before);
  expect(
    calculateWarmups(103, { ...input, increment: 1.25 }).map((s) => s.weight),
  ).toEqual([40, 61.25, 81.25]);
  expect(
    calculateWarmups(toKg(135, 'lb'), defaultWarmupConfiguration('lb')).map(
      (s) => s.weight,
    ),
  ).toEqual([50, 80, 105]);
  expect(
    calculateWarmups(0.1, { ...input, increment: 0.001 }).map((s) => s.weight),
  ).toEqual([0.04, 0.06, 0.08]);
});
it('enforces progression and bounded configuration; does not silently merge or remove impossible stages', () => {
  for (const input of [
    { ...config(), increment: 0 },
    { ...config(), increment: Infinity },
    { ...config(), increment: 0.0001 },
    { ...config(), unit: 'stone' },
    { ...config(), stages: [{ percent: 40, reps: 8 }] },
    {
      ...config(),
      stages: Array.from({ length: 9 }, (_, i) => ({
        percent: i + 1,
        reps: 1,
      })),
    },
    ...[0, 100, NaN, 40.05].map((percent) => ({
      ...config(),
      stages: [
        { percent, reps: 8 },
        { percent: 80, reps: 2 },
      ],
    })),
    ...[0, 1.5, 10001].map((reps) => ({
      ...config(),
      stages: [
        { percent: 40, reps },
        { percent: 80, reps: 2 },
      ],
    })),
    {
      ...config(),
      stages: [
        { percent: 80, reps: 1 },
        { percent: 40, reps: 1 },
      ],
    },
    {
      ...config(),
      stages: [
        { percent: 40, reps: 1 },
        { percent: 40, reps: 1 },
      ],
    },
  ])
    expect(warmupConfigurationSchema.safeParse(input).success).toBe(false);
  for (const weight of [0, -1, NaN, Infinity, 2001])
    expect(() => calculateWarmups(weight, config())).toThrow();
  expect(() => calculateWarmups(2, config())).toThrow('WARMUP_PROGRESSION');
  expect(() => calculateWarmups(10, { ...config(), increment: 5 })).toThrow(
    'WARMUP_PROGRESSION',
  );
  expect(parseWarmupNumber(' 1,25 ')).toBe(1.25);
  for (const text of ['', '-', '1e2', '0x10', '2.0001', '1,2.3'])
    expect(parseWarmupNumber(text)).toBeNull();
});
it('preserves positive strict progress and never exceeds the percentage target over varied kg/lb inputs', () => {
  for (const unit of ['kg', 'lb'] as const)
    for (let weight = 1; weight <= 2000; weight += 7) {
      const input = { ...defaultWarmupConfiguration(unit), increment: 0.001 };
      const result = calculateWarmups(weight, input);
      for (const [i, stage] of result.entries()) {
        expect(stage.weightKg).toBeGreaterThan(i ? result[i - 1]!.weightKg : 0);
        expect(stage.weightKg).toBeLessThan(weight);
        expect(stage.weightKg).toBeLessThanOrEqual(
          (weight * stage.percent) / 100 + 1e-10,
        );
        expect(
          Math.abs(stage.weight * 1000 - Math.round(stage.weight * 1000)),
        ).toBeLessThan(1e-6);
      }
    }
});
it('previews without writes, inserts before the working set and atomically persists canonical sets/outbox/settings', async () => {
  const s = await setup();
  try {
    const { set, item } = await working(s);
    const later = await s.training.addSet(item.id);
    const before = await s.training.state(),
      queue = await s.db.all('SELECT * FROM sync_queue');
    const preview = await s.warmupCalculator.preview(set.id, config());
    expect(await s.training.state()).toEqual(before);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    const ids = await s.warmupCalculator.apply(preview.request);
    const sets = (await s.training.state()).sets.sort(
      (a, b) => a.position - b.position,
    );
    expect(sets.map((s) => s.id)).toEqual([...ids, set.id, later.id]);
    expect(sets.map((s) => s.position)).toEqual([0, 1, 2, 3, 4]);
    expect(sets.slice(0, 3).map((s) => s.weightKg)).toEqual([40, 60, 80]);
    for (const generated of sets.slice(0, 3))
      expect(generated).toMatchObject({
        type: 'WARMUP',
        completedAt: null,
        deletedAt: null,
        rpe: null,
        rir: null,
        durationSeconds: null,
        distanceMeters: null,
      });
    expect(sets[3]).toMatchObject({
      weightKg: 100,
      reps: 10,
      rpe: 8,
      rir: 2,
      type: 'NORMAL',
    });
    expect(await s.warmupCalculator.load('kg')).toEqual(config());
    expect(await s.warmupCalculator.load('lb')).toBeNull();
    // 3 inserted warmup sets + 1 repositioned later set (working set edit coalesces under P1-23)
    expect(await s.db.all('SELECT * FROM sync_queue')).toHaveLength(
      queue.length + 4,
    );
    for (const id of ids) await s.training.completeSet(id, true);
    expect(
      Object.values(
        (await s.training.state()).performance.recordsByWorkoutId,
      ).flat(),
    ).toEqual([]);
    expect((await s.training.summary(before.active!.id)).volumeKg).toBe(0);
  } finally {
    s.close();
  }
});
it('rejects stale source edits, reorder, insertion, deletion and closed workouts without any extra writes', async () => {
  for (const change of [
    'edit',
    'reorder',
    'insert',
    'delete',
    'finish',
    'complete',
  ] as const) {
    const s = await setup();
    try {
      const { set, item, workout } = await working(s);
      const second = await s.training.addSet(item.id);
      const preview = await s.warmupCalculator.preview(set.id, config());
      if (change === 'edit')
        await s.training.updateSet(set.id, { weightKg: 120 });
      if (change === 'reorder')
        await s.training.reorderSets(item.id, [second.id, set.id]);
      if (change === 'insert') await s.training.addSet(item.id);
      if (change === 'delete') await s.training.deleteSet(set.id);
      if (change === 'finish') await s.training.finish(workout.id);
      if (change === 'complete') await s.training.completeSet(set.id, true);
      const before = await s.training.state(),
        queue = await s.db.all('SELECT * FROM sync_queue');
      await expect(s.warmupCalculator.apply(preview.request)).rejects.toThrow();
      expect(await s.training.state()).toEqual(before);
      expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
      expect(await s.warmupCalculator.load('kg')).toBeNull();
    } finally {
      s.close();
    }
  }
});
it('inserts in the middle without disturbing prior completed sets or tombstones and rejects a concurrent second preview', async () => {
  const s = await setup();
  try {
    const { set: first, item } = await working(s);
    await s.training.completeSet(first.id, true);
    const removed = await s.training.addSet(item.id);
    const anchor = await s.training.addSet(item.id);
    const tail = await s.training.addSet(item.id);
    await s.training.deleteSet(removed.id);
    const firstBefore = await s.repo.get('workout_sets', first.id);
    const removedBefore = await s.repo.get('workout_sets', removed.id);
    const preview = await s.warmupCalculator.preview(anchor.id, config());
    const competing = await s.warmupCalculator.preview(anchor.id, config());
    const ids = await s.warmupCalculator.apply(preview.request);
    expect(
      (await s.training.state()).sets
        .sort((a, b) => a.position - b.position)
        .map((s) => s.id),
    ).toEqual([first.id, ...ids, anchor.id, tail.id]);
    expect(await s.repo.get('workout_sets', first.id)).toEqual(firstBefore);
    expect(await s.repo.get('workout_sets', removed.id)).toEqual(removedBefore);
    await expect(s.warmupCalculator.apply(competing.request)).rejects.toThrow(
      'CONFLICT',
    );
  } finally {
    s.close();
  }
});
it('rolls back partial insertion, outbox and preferences on both outbox and receipt failure, then retries', async () => {
  for (const table of ['sync_queue', 'local_settings']) {
    const s = await setup();
    try {
      const { set } = await working(s);
      const preview = await s.warmupCalculator.preview(set.id, config());
      const before = await s.training.state(),
        queue = await s.db.all('SELECT * FROM sync_queue');
      await s.db.exec(
        table === 'sync_queue'
          ? "CREATE TRIGGER fail_warmup BEFORE INSERT ON sync_queue WHEN json_extract(NEW.payload, '$.type')='WARMUP' AND json_extract(NEW.payload, '$.weightKg')=60 BEGIN SELECT RAISE(ABORT, 'WRITE_FAILED'); END"
          : "CREATE TRIGGER fail_warmup BEFORE INSERT ON local_settings WHEN NEW.key LIKE 'warmup-applied:%' BEGIN SELECT RAISE(ABORT, 'WRITE_FAILED'); END",
      );
      await expect(s.warmupCalculator.apply(preview.request)).rejects.toThrow(
        'WRITE_FAILED',
      );
      expect(await s.training.state()).toEqual(before);
      expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
      expect(await s.warmupCalculator.load('kg')).toBeNull();
      await s.db.exec('DROP TRIGGER fail_warmup');
      expect(await s.warmupCalculator.apply(preview.request)).toHaveLength(3);
    } finally {
      s.close();
    }
  }
});
it('survives reopen and concurrent/lost-ack retries without resurrecting removed sets; isolates owners', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-warmups-'));
  let s: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    const path = join(dir, 'warmups.db');
    s = await setup(path);
    const { set } = await working(s);
    const preview = await s.warmupCalculator.preview(set.id, config());
    const [ids, repeated] = await Promise.all([
      s.warmupCalculator.apply(preview.request),
      s.warmupCalculator.apply(preview.request),
    ]);
    expect(repeated).toEqual(ids);
    await s.training.deleteSet(ids[0]!);
    const before = await s.training.state(),
      queue = await s.db.all('SELECT * FROM sync_queue');
    const owner = s.ownerId;
    s.close();
    s = undefined;
    s = await setup(path, owner);
    expect(await s.warmupCalculator.apply(preview.request)).toEqual(ids);
    expect(await s.training.state()).toEqual(before);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    expect(await s.warmupCalculator.load('kg')).toEqual(config());
    await expect(
      s.warmupCalculator.apply({
        ...preview.request,
        configuration: { ...config(), increment: 1 },
      }),
    ).rejects.toThrow('CONFLICT');
    const other = new WarmupCalculatorService(
      new EntityRepository(s.db, randomUUID(), s.repo.runtime),
    );
    expect(await other.load('kg')).toBeNull();
    await expect(other.preview(set.id, config())).rejects.toThrow('NOT_FOUND');
    await expect(other.apply(preview.request)).rejects.toThrow('NOT_FOUND');
  } finally {
    s?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it('refuses invalid anchors and permits group preview while preserving guided rounds on apply', async () => {
  const s = await setup();
  try {
    const { set, item, exercise, workout } = await working(s);
    const second = await s.training.addExercise(workout.id, exercise.id);
    await s.supersets.create(
      { workoutId: workout.id },
      [item.id, second.id],
      60,
    );
    const preview = await s.warmupCalculator.preview(set.id, config());
    expect(preview.grouped).toBe(true);
    await expect(s.warmupCalculator.apply(preview.request)).rejects.toThrow(
      'WARMUP_GROUPED',
    );
    await s.training.updateSet(set.id, { type: 'WARMUP' });
    await expect(s.warmupCalculator.preview(set.id, config())).rejects.toThrow(
      'INVALID_SET',
    );
    await s.training.updateSet(set.id, { type: 'NORMAL' });
    await s.repo.db.transaction((tx) =>
      s.repo.save(
        'exercises',
        { ...exercise, trackingType: 'ASSISTED_BODYWEIGHT' },
        tx,
      ),
    );
    await expect(s.warmupCalculator.preview(set.id, config())).rejects.toThrow(
      'INVALID_SET',
    );
  } finally {
    s.close();
  }
});
it('rejects malformed, foreign-unit and future settings without overwriting them', async () => {
  const s = await setup();
  try {
    const key = `warmup-calculator:${s.ownerId}:kg`;
    for (const value of [
      'bad json',
      JSON.stringify({ version: 2, configuration: config() }),
      JSON.stringify({
        version: 1,
        configuration: defaultWarmupConfiguration('lb'),
      }),
    ]) {
      await s.db.run(
        'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
        [key, value],
      );
      await expect(s.warmupCalculator.load('kg')).rejects.toThrow();
      expect(
        (await s.db.first<{ value: string }>(
          'SELECT value FROM local_settings WHERE key=?',
          [key],
        ))!.value,
      ).toBe(value);
    }
  } finally {
    s.close();
  }
});
