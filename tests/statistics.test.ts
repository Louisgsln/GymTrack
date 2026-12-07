import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import {
  buildStatistics,
  statisticsRange,
  statisticsPeriods,
  type StatisticsSource,
} from '../src/features/statistics/model';
import {
  exerciseTypes,
  type Exercise,
  type WorkoutSet,
} from '../src/types/entities';
import { setup, exerciseInput, startWithSet } from './helpers/database';
import { TrainingService } from '../src/services/training';
import { EntityRepository } from '../src/repositories/entities';

const instant = (day: string, hour = 12) =>
  new Date(`${day}T${String(hour).padStart(2, '0')}:00:00`).toISOString();
const now = new Date(instant('2026-09-08', 18));
it.each([
  {
    zone: 'Europe/Paris',
    day: '2026-03-29',
    start: '2026-03-28T23:00:00Z',
    finish: '2026-03-29T22:00:00Z',
    seconds: 23 * 3600,
  },
  {
    zone: 'Europe/Paris',
    day: '2026-10-25',
    start: '2026-10-24T22:00:00Z',
    finish: '2026-10-25T23:00:00Z',
    seconds: 25 * 3600,
  },
  {
    zone: 'America/Los_Angeles',
    day: '2026-09-05',
    start: '2026-09-06T01:00:00Z',
    finish: '2026-09-06T02:00:00Z',
    seconds: 3600,
  },
  {
    zone: 'Pacific/Kiritimati',
    day: '2026-09-06',
    start: '2026-09-05T12:00:00Z',
    finish: '2026-09-05T13:00:00Z',
    seconds: 3600,
  },
])(
  'groups by local start day in $zone and preserves elapsed seconds ($day)',
  ({ zone, day, start, finish, seconds }) => {
    const originalZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    vi.stubEnv('TZ', zone);
    try {
      const source = fixture([day]);
      source.history[0]!.startedAt = start;
      source.history[0]!.finishedAt = finish;
      source.sets[0]!.completedAt = start;
      const stats = buildStatistics(source, 'ALL', new Date(finish));
      expect(stats.range.start).toBe(day);
      expect(stats.totals.seconds).toBe(seconds);
      expect(stats.weeks[0]!.totals.workouts).toBe(1);
    } finally {
      vi.unstubAllEnvs();
      // Deleting TZ does not reset the cached zone on Windows Node.
      process.env.TZ = originalZone;
    }
  },
);
function fixture(
  days = ['2026-09-01', '2026-09-08'],
  type: Exercise['trackingType'] = 'WEIGHT_REPS',
): StatisticsSource {
  const base = {
    id: 'exercise',
    ownerId: 'owner',
    revision: 1,
    createdAt: instant('2026-01-01'),
    updatedAt: instant('2026-01-01'),
  };
  return {
    ownerId: 'owner',
    exercises: [{ ...base, ...exerciseInput, trackingType: type }],
    history: days.map((day, i) => ({
      ...base,
      id: `w${i}`,
      title: 'Workout',
      startedAt: instant(day),
      finishedAt: instant(day, 13),
      status: 'FINISHED',
      notes: '',
      privacy: 'PRIVATE',
      routineId: null,
      restEndsAt: null,
    })),
    workoutExercises: days.map((_, i) => ({
      ...base,
      id: `e${i}`,
      workoutId: `w${i}`,
      exerciseId: base.id,
      position: 0,
      notes: '',
      restSeconds: null,
      supersetGroupId: null,
    })),
    sets: days.map((day, i) => ({
      ...base,
      id: `s${i}`,
      workoutExerciseId: `e${i}`,
      position: 0,
      type: 'NORMAL',
      weightKg: 100,
      reps: 6,
      rpe: null,
      rir: null,
      durationSeconds: 30,
      distanceMeters: 200,
      completedAt: instant(day),
      deletedAt: null,
    })),
  };
}
it('uses rolling calendar months with clamped anniversaries and inclusive civil boundaries', () => {
  expect(statisticsRange('1M', '2026-09-08')).toEqual({
    start: '2026-08-09',
    end: '2026-09-08',
  });
  expect(statisticsRange('1M', '2024-03-31').start).toBe('2024-03-01');
  expect(statisticsRange('1Y', '2024-02-29').start).toBe('2023-03-01');
  expect(statisticsRange('3M', '2026-09-08').start).toBe('2026-06-09');
  expect(statisticsRange('6M', '2026-09-08').start).toBe('2026-03-09');
  expect(() => statisticsRange('1M', '2026-02-30')).toThrow();
  expect(() =>
    buildStatistics(fixture(), 'ALL', new Date('invalid')),
  ).toThrow();
  const result = buildStatistics(
    fixture(['2026-08-08', '2026-08-09', '2026-09-08', '2026-09-09']),
    '1M',
    now,
  );
  expect(result.totals.workouts).toBe(2);
  expect(result.weeks[0]?.start).toBe('2026-08-09');
  expect(result.weeks.at(-1)?.end).toBe('2026-09-08');
});
it('includes zero weeks and partial boundaries in averages, sums elapsed time and deduplicates exercise frequency', () => {
  const source = fixture();
  source.workoutExercises.push({
    ...source.workoutExercises[0]!,
    id: 'repeat',
  });
  source.sets.push({
    ...source.sets[0]!,
    id: 'repeat-set',
    workoutExerciseId: 'repeat',
    weightKg: 50,
    reps: 10,
  });
  const before = structuredClone(source);
  const result = buildStatistics(source, '1M', now);
  expect(result.totals).toEqual({
    workouts: 2,
    sets: 3,
    volumeKg: 1700,
    seconds: 7200,
  });
  expect(result.weeks).toHaveLength(6);
  expect(result.workoutsPerWeek).toBe(2 / 6);
  expect(result.setsPerWeek).toBe(0.5);
  expect(result.exercise).toEqual({
    maxWeightKg: 100,
    estimated1RM: 120,
    reps: 22,
    frequency: 2,
    volumeKg: 1700,
  });
  expect(result.weeks.filter((w) => w.totals.workouts === 0)).toHaveLength(4);
  for (const period of statisticsPeriods) {
    const stats = buildStatistics(source, period, now);
    for (const key of ['workouts', 'sets', 'volumeKg', 'seconds'] as const)
      expect(stats.weeks.reduce((sum, w) => sum + w.totals[key], 0)).toBe(
        stats.totals[key],
      );
    expect(stats.weeks.reduce((sum, w) => sum + w.exercise.frequency, 0)).toBe(
      stats.exercise.frequency,
    );
  }
  expect(source).toEqual(before);
});
it('excludes deleted/uncompleted/future sets and active/discarded/foreign workouts without mixing same-named exercises', () => {
  const source = fixture([
    '2026-09-01',
    '2026-09-02',
    '2026-09-03',
    '2026-09-04',
    '2026-09-05',
  ]);
  source.history[1]!.status = 'ACTIVE';
  source.history[2]!.status = 'DISCARDED';
  source.history[3]!.ownerId = 'other';
  source.history[4]!.finishedAt = instant('2026-09-09');
  const first = source.sets[0]!;
  const extra = (id: string, patch: Partial<WorkoutSet>) => ({
    ...first,
    id,
    ...patch,
  });
  source.sets.push(
    extra('deleted', { deletedAt: now.toISOString() }),
    extra('draft', { completedAt: null }),
    extra('foreign', { ownerId: 'other' }),
    extra('future', { completedAt: instant('2026-09-09') }),
    extra('warmup', { type: 'WARMUP', weightKg: 1000 }),
  );
  const other = { ...source.exercises[0]!, id: 'same-name' };
  source.exercises.push(other);
  source.workoutExercises.push({
    ...source.workoutExercises[0]!,
    id: 'another',
    exerciseId: other.id,
  });
  source.sets.push(
    extra('another-set', { workoutExerciseId: 'another', weightKg: 20 }),
  );
  const result = buildStatistics(source, 'ALL', now, 'exercise');
  expect(result.totals).toEqual({
    workouts: 1,
    sets: 3,
    volumeKg: 720,
    seconds: 3600,
  });
  expect(result.exercise).toEqual({
    maxWeightKg: 100,
    estimated1RM: 120,
    volumeKg: 600,
    reps: 6,
    frequency: 1,
  });
  expect(result.available).toHaveLength(2);
  expect(
    buildStatistics(source, 'ALL', now, other.id).exercise.maxWeightKg,
  ).toBe(20);
});
it.each(exerciseTypes)(
  'respects supported metrics for %s without inventing bodyweight or treating assistance as load',
  (type) => {
    const result = buildStatistics(fixture(undefined, type), 'ALL', now);
    const weighted = type === 'WEIGHT_REPS';
    const repetitions = [
      'WEIGHT_REPS',
      'BODYWEIGHT_REPS',
      'ASSISTED_BODYWEIGHT',
    ].includes(type);
    expect(result.exercise).toEqual({
      maxWeightKg: weighted || type === 'WEIGHT_DURATION' ? 100 : null,
      estimated1RM: weighted ? 120 : null,
      volumeKg: weighted ? 1200 : null,
      reps: repetitions ? 12 : null,
      frequency: 2,
    });
    expect(result.totals.volumeKg).toBe(weighted ? 1200 : 0);
    expect(result.totals.sets).toBe(2);
  },
);
it('counts weekly streaks across years, tolerates the open current week and resets after a whole missed week', () => {
  const source = fixture([
    '2025-12-22',
    '2025-12-28',
    '2025-12-30',
    '2026-01-05',
  ]);
  expect(
    buildStatistics(source, 'ALL', new Date(instant('2026-01-05', 18)))
      .currentStreak,
  ).toBe(3);
  expect(
    buildStatistics(source, '1M', new Date(instant('2026-01-18', 18)))
      .currentStreak,
  ).toBe(3);
  expect(
    buildStatistics(source, 'ALL', new Date(instant('2026-01-19', 18)))
      .currentStreak,
  ).toBe(0);
  const stats = buildStatistics(
    fixture([
      '2026-08-10',
      '2026-08-17',
      '2026-08-24',
      '2026-09-01',
      '2026-09-08',
    ]),
    '1M',
    now,
  );
  expect(stats.currentStreak).toBe(5);
  expect(stats.weeks.at(-1)?.streak).toBe(5);
});
it('keeps streak context before the selected period, handles missing metrics and empty history without NaN', () => {
  const source = fixture([
    '2026-08-03',
    '2026-08-10',
    '2026-08-17',
    '2026-08-24',
    '2026-09-01',
    '2026-09-08',
  ]);
  expect(buildStatistics(source, '1M', now).currentStreak).toBe(6);
  expect(buildStatistics(fixture(['2026-01-01']), '1M', now).exercise).toEqual({
    frequency: 0,
    reps: 0,
    volumeKg: 0,
    maxWeightKg: null,
    estimated1RM: null,
  });
  const empty = buildStatistics(fixture([]), 'ALL', now);
  expect(empty.totals).toEqual({
    workouts: 0,
    sets: 0,
    volumeKg: 0,
    seconds: 0,
  });
  expect(empty.currentStreak).toBe(0);
  expect(empty.weeks).toHaveLength(1);
  expect(empty.workoutsPerWeek).toBe(0);
  const one = fixture(['2026-09-08']);
  one.sets[0]!.reps = 1;
  expect(buildStatistics(one, 'ALL', now).exercise.estimated1RM).toBe(100);
  one.sets[0]!.type = 'WARMUP';
  expect(buildStatistics(one, 'ALL', now).exercise).toEqual({
    frequency: 1,
    reps: 0,
    volumeKg: 0,
    maxWeightKg: null,
    estimated1RM: null,
  });
});
it('rebuilds from reopened SQLite without writes and isolates owners', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-statistics-'));
  let s: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    s = await setup(join(dir, 'statistics.db'));
    const { workout, set } = await startWithSet(s);
    await s.training.updateSet(set.id, { reps: 10, weightKg: 60 });
    await s.training.completeSet(set.id, true);
    s.clock.value = '2026-09-05T13:00:00.000Z';
    await s.training.finish(workout.id);
    const owner = s.ownerId;
    const before = buildStatistics(await s.training.state(), 'ALL', now);
    const queue = await s.db.all('SELECT * FROM sync_queue');
    s.close();
    s = undefined;
    s = await setup(join(dir, 'statistics.db'), owner);
    expect(buildStatistics(await s.training.state(), 'ALL', now)).toEqual(
      before,
    );
    const other = new TrainingService(
      new EntityRepository(s.db, randomUUID(), s.repo.runtime),
    );
    expect(
      buildStatistics(await other.state(), 'ALL', now).totals.workouts,
    ).toBe(0);
    await s.db.run(
      "UPDATE workout_sets SET payload=json_set(payload,'$.completedAt',null) WHERE id=?",
      [set.id],
    );
    expect(
      buildStatistics(await s.training.state(), 'ALL', now).totals.volumeKg,
    ).toBe(0);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  } finally {
    s?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
