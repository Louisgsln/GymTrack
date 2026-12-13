import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  activitiesAndStepsToExerciseEntries,
  selectedStepEntries,
} from '../src/features/health/activity';
import { EntityRepository } from '../src/repositories/entities';
import { upsertGarminSteps } from '../src/services/garminSteps';
import { setup, stepEntryInput } from './helpers/database';

const today = '2026-09-05';
const yesterday = '2026-09-04';
const sample = (steps: number, diaryDate = today) => ({ diaryDate, steps });

describe('Garmin daily step import', () => {
  let system: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    system = await setup();
  });
  afterEach(() => system.close());

  it('updates one stable entry per day, including downward corrections, without queuing unchanged values', async () => {
    const { repo, healthProgress, db, ownerId } = system;
    const queued = async () =>
      db.all(
        "SELECT entity_id FROM sync_queue WHERE owner_id=? AND entity_type='step_entries'",
        [ownerId],
      );
    expect(await upsertGarminSteps(repo, [])).toEqual([]);
    const input = [sample(11), sample(9134)];
    expect(
      await Promise.all([
        upsertGarminSteps(repo, input),
        upsertGarminSteps(repo, input),
      ]),
    ).toEqual([[today], []]);
    const [first] = await healthProgress.listDaySteps(today);
    expect(first).toMatchObject({
      source: 'GARMIN',
      steps: 9134,
      revision: 1,
      externalEventId: 'garmin:steps:' + today,
    });
    expect(first?.caloriesEstimated).toBeUndefined();
    expect(await queued()).toHaveLength(1);
    expect(await upsertGarminSteps(repo, [sample(8549)])).toEqual([today]);
    expect(await healthProgress.listDaySteps(today)).toEqual([
      expect.objectContaining({ id: first!.id, steps: 8549, revision: 2 }),
    ]);
    expect(await upsertGarminSteps(repo, [sample(8549)])).toEqual([]);
    expect(await queued()).toHaveLength(2);
    expect(
      await healthProgress.getDailyAggregate(today, { allowRecompute: false }),
    ).toMatchObject({ steps: 8549 });
  });

  it('prefers Garmin exclusively and preserves the earlier sources for manual fallback', async () => {
    const { repo, healthProgress: health } = system;
    const manual = await health.logSteps({
      ...sample(1220),
      caloriesEstimated: 79,
    });
    const apple = await health.logSteps({
      ...sample(1700),
      source: 'APPLE_HEALTH',
      caloriesEstimated: 22,
    });
    await health.logActivity({
      diaryDate: today,
      label: 'Run',
      activityType: 'RUNNING',
      durationMinutes: 10,
      caloriesEstimated: 70,
    });
    await health.recomputeDailyAggregate(today);
    await health.logSteps(sample(3900, yesterday));
    await upsertGarminSteps(repo, [sample(6200)]);
    const summary = await health.getDayActivitySummary(today);
    const garmin = summary.stepsEntries.find((e) => e.source === 'GARMIN');
    expect(garmin).toBeDefined();
    expect(summary.garminStepsId).toBe(garmin!.id);
    expect(summary.stepsEntries).toEqual(
      expect.arrayContaining([manual, apple, garmin]),
    );
    expect(summary.totalSteps).toBe(6200);
    expect(summary.totalRawCalories).toBe(70);
    expect(
      activitiesAndStepsToExerciseEntries([], summary.stepsEntries),
    ).toEqual([]);
    expect(
      await health.getDailyAggregate(today, { allowRecompute: false }),
    ).toMatchObject({ steps: 6200, deduplicatedExerciseCalories: 70 });
    expect(await health.buildWeeklyDigest(today)).toMatchObject({
      totalSteps: 10100,
    });
    expect(
      await health.buildProgressOverview({ referenceDate: today }),
    ).toMatchObject({ averageSteps7d: 5050 });
    expect(await upsertGarminSteps(repo, [sample(0)])).toEqual([today]);
    expect((await health.getDayActivitySummary(today)).totalSteps).toBe(0);
    await health.deleteStepEntry(garmin!.id);
    expect(await upsertGarminSteps(repo, [sample(7250)])).toEqual([]);
    expect(
      (await health.getDayActivitySummary(today)).garminStepsId,
    ).toBeUndefined();
    expect((await health.getDayActivitySummary(today)).totalSteps).toBe(2920);
    expect(
      await health.getDailyAggregate(today, { allowRecompute: false }),
    ).toMatchObject({ steps: 2920 });
    expect(await health.listDaySteps(today)).toHaveLength(2);
  });

  it('keeps dates and accounts isolated, and collapses copies from a second device', async () => {
    const { db, repo, healthProgress: health } = system;
    const other = new EntityRepository(db, randomUUID(), repo.runtime);
    await upsertGarminSteps(repo, [sample(2600), sample(3700, yesterday)]);
    await upsertGarminSteps(other, [sample(1000)]);
    system.clock.value = '2026-09-05T13:00:00.000Z';
    const newer = await db.transaction((tx) =>
      repo.save(
        'step_entries',
        stepEntryInput(repo, {
          ...sample(2020),
          source: 'GARMIN',
          externalEventId: 'garmin:steps:' + today,
        }),
        tx,
      ),
    );
    const rows = [
      ...(await repo.list('step_entries')),
      ...(await other.list('step_entries')),
    ];
    expect(
      selectedStepEntries(rows)
        .map((e) => e.steps)
        .sort(),
    ).toEqual([1000, 2020, 3700]);
    expect((await health.getDayActivitySummary(today)).totalSteps).toBe(2020);
    expect((await health.recomputeDailyAggregate(today)).steps).toBe(2020);
    await health.deleteStepEntry(newer.id);
    expect(await health.listDaySteps(today)).toEqual([]);
    expect(await upsertGarminSteps(repo, [sample(2300)])).toEqual([]);
    expect((await other.list('step_entries'))[0]?.steps).toBe(1000);
    expect(await upsertGarminSteps(other, [sample(1200)])).toEqual([today]);
    expect((await health.getDayActivitySummary(yesterday)).totalSteps).toBe(
      3700,
    );
  });

  it('validates every date and count before making a single write', async () => {
    for (const invalid of [
      sample(-1),
      sample(1.5),
      sample(250001),
      sample(NaN),
      sample(10, '2026-02-29'),
      sample(1, '2026-09-05T12:00:00Z'),
      sample('42' as unknown as number),
    ]) {
      await expect(
        upsertGarminSteps(system.repo, [sample(2500, yesterday), invalid]),
      ).rejects.toThrow();
    }
    expect(await system.repo.list('step_entries')).toEqual([]);
  });

  it('rolls back cached totals, source rows and sync operations as a single unit on write failure', async () => {
    const { repo, db, healthProgress: health } = system;
    await db.exec(`CREATE TRIGGER fail_garmin_test BEFORE INSERT ON daily_aggregates
      WHEN NEW.diary_date='2026-09-05'
      BEGIN SELECT RAISE(ABORT, 'simulate write failure'); END;`);
    await expect(
      upsertGarminSteps(repo, [sample(5, yesterday), sample(7)]),
    ).rejects.toThrow('simulate write failure');
    expect(await repo.list('step_entries')).toEqual([]);
    expect(
      await db.all(
        "SELECT entity_id FROM sync_queue WHERE entity_type='step_entries'",
      ),
    ).toEqual([]);
    expect(
      await health.getDailyAggregate(yesterday, { allowRecompute: false }),
    ).toBeNull();
  });
});
