import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import {
  buildMuscleStatistics,
  muscleRange,
  normalizeMuscle,
  musclePeriods,
} from '../src/features/statistics/muscles';
import type { StatisticsSource } from '../src/features/statistics/model';
import { exerciseTypes, type Exercise } from '../src/types/entities';
import { setup, exerciseInput, startWithSet } from './helpers/database';
import { EntityRepository } from '../src/repositories/entities';
import { TrainingService } from '../src/services/training';

const instant = (day: string) => new Date(`${day}T12:00:00`).toISOString();
const now = () => new Date('2026-09-08T18:00:00');
function fixture() {
  const source: StatisticsSource = {
    ownerId: 'owner',
    history: [],
    exercises: [],
    workoutExercises: [],
    sets: [],
  };
  const base = {
    ownerId: 'owner',
    revision: 1,
    createdAt: instant('2026-01-01'),
    updatedAt: instant('2026-01-01'),
  };
  const add = (
    day = '2026-09-08',
    primary = 'chest',
    secondary = ['triceps'],
    type: Exercise['trackingType'] = 'WEIGHT_REPS',
    workoutId = day,
  ) => {
    const id = String(source.sets.length);
    if (!source.history.some((w) => w.id === workoutId))
      source.history.push({
        ...base,
        id: workoutId,
        title: 'Muscles',
        status: 'FINISHED',
        startedAt: instant(day),
        finishedAt: instant(day),
        notes: '',
        privacy: 'PRIVATE',
        routineId: null,
        restEndsAt: null,
      });
    source.exercises.push({
      ...base,
      ...exerciseInput,
      id: `x${id}`,
      primaryMuscle: primary,
      secondaryMuscles: secondary,
      trackingType: type,
    });
    source.workoutExercises.push({
      ...base,
      id: `e${id}`,
      workoutId,
      exerciseId: `x${id}`,
      position: 0,
      notes: '',
      supersetGroupId: null,
      restSeconds: null,
    });
    const set = {
      ...base,
      id: `s${id}`,
      workoutExerciseId: `e${id}`,
      position: 0,
      type: 'NORMAL' as const,
      weightKg: 60,
      reps: 10,
      rpe: null,
      rir: null,
      durationSeconds: 60,
      distanceMeters: 100,
      completedAt: instant(day),
      deletedAt: null,
    };
    source.sets.push(set);
    return source.sets.at(-1)!;
  };
  return { source, add };
}
it('separates direct/secondary work, deduplicates names and unions distinct workouts across roles', () => {
  const { source, add } = fixture();
  add('2026-09-08', ' CHEST ', ['triceps', 'Triceps ', ' CHEST', '', '   ']);
  add('2026-09-08', 'chest');
  add('2026-09-08', 'triceps', ['chest']);
  add('2026-09-07', 'chest');
  const before = structuredClone(source);
  const stats = buildMuscleStatistics(source, '7D', now());
  expect(stats.workingSets).toBe(4);
  expect(stats.rows).toHaveLength(2);
  const chest = stats.rows.find((r) => r.muscle === 'chest')!;
  expect(chest.primary).toEqual({
    sets: 3,
    weightedSets: 3,
    volumeKg: 1800,
    frequency: 2,
  });
  expect(chest.secondary).toEqual({
    sets: 1,
    weightedSets: 1,
    volumeKg: 600,
    frequency: 1,
  });
  expect(chest.combined).toEqual({
    sets: 4,
    weightedSets: 4,
    volumeKg: 2400,
    frequency: 2,
  });
  expect(stats.rows.find((r) => r.muscle === 'triceps')!.combined).toEqual(
    chest.combined,
  );
  expect(source).toEqual(before);
});
it.each(exerciseTypes)(
  'counts working sets and frequency but only measurable volume for %s',
  (type) => {
    const { source, add } = fixture();
    add(undefined, undefined, undefined, type);
    const stats = buildMuscleStatistics(source, '7D', now());
    expect(stats.rows[0]!.primary).toEqual({
      sets: 1,
      frequency: 1,
      volumeKg: type === 'WEIGHT_REPS' ? 600 : null,
      weightedSets: type === 'WEIGHT_REPS' ? 1 : 0,
    });
    expect(stats.rows[1]!.secondary).toEqual(stats.rows[0]!.primary);
  },
);
it('distinguishes zero measured volume from unknown volume and exposes partial coverage', () => {
  const { source, add } = fixture();
  add().weightKg = 0;
  add(undefined, undefined, undefined, 'BODYWEIGHT_REPS');
  const row = buildMuscleStatistics(source, '7D', now()).rows[0]!;
  expect(row.primary).toEqual({
    sets: 2,
    volumeKg: 0,
    weightedSets: 1,
    frequency: 1,
  });
  expect(row.secondary.volumeKg).toBeNull();
});
it('excludes warmup, deleted, unfinished, future and foreign data and invalid parent relationships', () => {
  const { source, add } = fixture();
  add();
  add().type = 'WARMUP';
  add().deletedAt = instant('2026-09-08');
  add().completedAt = null;
  add().completedAt = instant('2026-09-09');
  add().ownerId = 'other';
  add().workoutExerciseId = 'missing';
  for (const status of ['ACTIVE', 'DISCARDED'] as const) {
    add('2026-09-07', 'ignored', [], 'WEIGHT_REPS', status);
    source.history.at(-1)!.status = status;
  }
  add('2026-09-06', 'foreign');
  source.history.at(-1)!.ownerId = 'other';
  add('2026-09-09', 'future');
  add('2026-09-05', 'foreign definition');
  source.exercises.at(-1)!.ownerId = 'other';
  add('2026-09-04', 'foreign occurrence');
  source.workoutExercises.at(-1)!.ownerId = 'other';
  const result = buildMuscleStatistics(source, '7D', now());
  expect(result.workingSets).toBe(1);
  expect(result.rows.map((r) => r.muscle)).toEqual(['chest', 'triceps']);
  expect(result.rows[0]!.primary.sets).toBe(1);
});
it('normalizes Unicode/case/whitespace without inventing synonym or language mappings', () => {
  const { source, add } = fixture();
  add(undefined, ' ÉPAULES ', [
    'e\u0301paules',
    'haut   du dos',
    'haut du dos',
    'shoulders',
  ]);
  const rows = buildMuscleStatistics(source, '7D', now()).rows;
  expect(rows).toHaveLength(3);
  expect(rows.find((r) => r.muscle === 'épaules')!.combined.sets).toBe(1);
  expect(rows.find((r) => r.muscle === 'haut du dos')!.secondary.sets).toBe(1);
  expect(normalizeMuscle(' Grand   DORSAL ')).toBe('grand dorsal');
});
it('uses inclusive civil 7/30-day periods and the existing rolling month/year rules', () => {
  expect(muscleRange('7D', '2026-09-08')).toEqual({
    start: '2026-09-02',
    end: '2026-09-08',
  });
  expect(muscleRange('30D', '2026-09-08').start).toBe('2026-08-10');
  expect(muscleRange('3M', '2026-09-08').start).toBe('2026-06-09');
  expect(muscleRange('1Y', '2024-02-29').start).toBe('2023-03-01');
  expect(muscleRange('7D', '2024-03-01').start).toBe('2024-02-24');
  expect(() => muscleRange('7D', '2026-02-30')).toThrow();
  const { source, add } = fixture();
  for (const day of ['2026-09-01', '2026-09-02', '2026-09-08', '2026-09-09'])
    add(day);
  expect(buildMuscleStatistics(source, '7D', now()).workingSets).toBe(2);
  expect(buildMuscleStatistics(source, '30D', now()).workingSets).toBe(3);
  for (const period of musclePeriods)
    expect(buildMuscleStatistics(fixture().source, period, now()).rows).toEqual(
      [],
    );
});
it.each([
  {
    day: '2026-03-30',
    included: '2026-03-23T23:30:00Z',
    excluded: '2026-03-23T22:30:00Z',
    start: '2026-03-24',
  },
  {
    day: '2026-10-26',
    included: '2026-10-19T22:30:00Z',
    excluded: '2026-10-19T21:30:00Z',
    start: '2026-10-20',
  },
])(
  'uses seven local days across the DST change ending $day',
  ({ day, included, excluded, start }) => {
    const originalZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    vi.stubEnv('TZ', 'Europe/Paris');
    try {
      const { source, add } = fixture();
      for (const time of [included, excluded]) {
        const set = add(start, 'chest', [], 'WEIGHT_REPS', time);
        source.history.at(-1)!.startedAt = time;
        source.history.at(-1)!.finishedAt = time;
        set.completedAt = time;
      }
      const stats = buildMuscleStatistics(source, '7D', new Date(instant(day)));
      expect(stats.range.start).toBe(start);
      expect(stats.workingSets).toBe(1);
    } finally {
      vi.unstubAllEnvs();
      process.env.TZ = originalZone;
    }
  },
);
it('reopens SQLite, rebuilds after correction and never writes while reading or switching periods', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-muscles-'));
  let s: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    s = await setup(join(dir, 'muscles.db'));
    const { workout, set, exercise } = await startWithSet(s);
    await s.training.updateSet(set.id, { reps: 10, weightKg: 50 });
    await s.training.completeSet(set.id, true);
    await s.training.finish(workout.id);
    const result = buildMuscleStatistics(await s.training.state(), '7D', now());
    const owner = s.ownerId;
    const queue = await s.db.all('SELECT * FROM sync_queue');
    s.close();
    s = undefined;
    s = await setup(join(dir, 'muscles.db'), owner);
    expect(
      buildMuscleStatistics(await s.training.state(), '7D', now()),
    ).toEqual(result);
    const foreign = new TrainingService(
      new EntityRepository(s.db, randomUUID(), s.repo.runtime),
    );
    expect(
      buildMuscleStatistics(await foreign.state(), '7D', now()).rows,
    ).toEqual([]);
    for (const period of musclePeriods)
      buildMuscleStatistics(await s.training.state(), period, now());
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    await s.db.run(
      "UPDATE exercises SET payload=json_set(payload,'$.primaryMuscle','back') WHERE id=?",
      [exercise.id],
    );
    expect(
      buildMuscleStatistics(await s.training.state(), '7D', now()).rows.map(
        (r) => r.muscle,
      ),
    ).toEqual(['back', 'triceps']);
    await s.db.run(
      "UPDATE workout_sets SET payload=json_set(payload,'$.deletedAt',?) WHERE id=?",
      [now().toISOString(), set.id],
    );
    expect(
      buildMuscleStatistics(await s.training.state(), '7D', now()).rows,
    ).toEqual([]);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  } finally {
    s?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it('supports 0.5x secondary weighting in Combined mode without altering primary/secondary totals or frequency (P3-01)', () => {
  const { source, add } = fixture();
  add('2026-09-08', 'chest', ['triceps']);
  add('2026-09-08', 'chest', ['triceps']);
  add('2026-09-08', 'triceps', ['chest']);
  add('2026-09-07', 'chest', ['triceps']);

  const half = buildMuscleStatistics(source, '7D', now(), {
    secondaryWeight: 0.5,
  });
  const full = buildMuscleStatistics(source, '7D', now(), {
    secondaryWeight: 1,
  });
  expect(half.secondaryWeight).toBe(0.5);
  expect(full.secondaryWeight).toBe(1);

  const chestHalf = half.rows.find((r) => r.muscle === 'chest')!;
  const tricepsHalf = half.rows.find((r) => r.muscle === 'triceps')!;
  expect(chestHalf.primary).toEqual({
    sets: 3,
    weightedSets: 3,
    volumeKg: 1800,
    frequency: 2,
  });
  expect(chestHalf.secondary).toEqual({
    sets: 1,
    weightedSets: 1,
    volumeKg: 600,
    frequency: 1,
  });
  expect(chestHalf.combined).toEqual({
    sets: 3.5,
    weightedSets: 3.5,
    volumeKg: 2100,
    frequency: 2,
  });
  // Triceps had 1 primary (600) + 3 secondary (1800 * 0.5 = 900) => 2.5 sets, 1500 kg·rep
  expect(tricepsHalf.combined).toEqual({
    sets: 2.5,
    weightedSets: 2.5,
    volumeKg: 1500,
    frequency: 2,
  });
  // Full 1x mode preserves 4 sets / 2400 kg·rep
  expect(full.rows.find((r) => r.muscle === 'triceps')!.combined).toEqual({
    sets: 4,
    weightedSets: 4,
    volumeKg: 2400,
    frequency: 2,
  });
});
