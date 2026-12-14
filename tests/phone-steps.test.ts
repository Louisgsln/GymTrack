import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { selectedStepEntries } from '../src/features/health/activity';
import { EntityRepository } from '../src/repositories/entities';
import { upsertGarminSteps } from '../src/services/garminSteps';
import { readPhoneDay, upsertPhoneSteps } from '../src/services/phoneSteps';
import { setup, stepEntryInput } from './helpers/database';

const today = '2026-09-05';
const yesterday = '2026-09-04';
const sample = (steps: number, diaryDate = today) => ({ diaryDate, steps });

describe('phone step imports', () => {
  let system: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    system = await setup();
  });
  afterEach(() => system.close());

  it.each(['APPLE_HEALTH', 'HEALTH_CONNECT'] as const)(
    '%s replaces the total without dropping manual or partial history or adding Garmin twice',
    async (source) => {
      const { repo, healthProgress: health, db } = system;
      const manual = await health.logSteps({
        ...sample(10000),
        caloriesEstimated: 205,
      });
      const partial = await health.logSteps({
        ...sample(512),
        source,
        externalEventId: 'pedometer:1',
      });
      expect(await readPhoneDay(repo, source, today)).toBeUndefined();
      expect((await health.getDayActivitySummary(today)).totalSteps).toBe(
        10512,
      );
      const daily = [sample(7000), sample(5310)];
      expect(
        await Promise.all([
          upsertPhoneSteps(repo, source, daily),
          upsertPhoneSteps(repo, source, daily),
        ]),
      ).toEqual([[today], []]);
      const phone = await readPhoneDay(repo, source, today);
      expect(phone).toMatchObject({
        steps: 5310,
        revision: 1,
        externalEventId: 'steps:' + today,
      });
      system.clock.value = '2026-09-05T13:00:00.000Z';
      await upsertGarminSteps(repo, [sample(4210), sample(3250, yesterday)]);
      const summary = await health.getDayActivitySummary(today);
      expect(summary).toMatchObject({
        phoneSource: source,
        phoneStepsId: phone!.id,
        totalSteps: 5310,
        totalRawCalories: 0,
      });
      expect(summary.garminStepsId).toBeUndefined();
      expect(summary.stepsEntries).toHaveLength(4);
      expect(summary.stepsEntries).toEqual(
        expect.arrayContaining([phone, manual, partial]),
      );
      expect(await health.buildWeeklyDigest(today)).toMatchObject({
        totalSteps: 8560,
      });
      expect(
        await health.buildProgressOverview({ referenceDate: today }),
      ).toMatchObject({ averageSteps7d: 4280 });
      expect(await upsertPhoneSteps(repo, source, [sample(0)])).toEqual([
        today,
      ]);
      expect(await upsertPhoneSteps(repo, source, [])).toEqual([]);
      expect(await readPhoneDay(repo, source, today)).toMatchObject({
        id: phone!.id,
        revision: 2,
        steps: 0,
      });
      expect(
        await db.all('SELECT entity_id FROM sync_queue WHERE entity_id=?', [
          phone!.id,
        ]),
      ).toHaveLength(2);
      // P1-16: a 0-step phone reading must NOT overwrite existing positive steps (Garmin/manual)
      expect((await health.getDayActivitySummary(today)).totalSteps).toBe(4210);
      expect(
        await health.getDailyAggregate(today, { allowRecompute: false }),
      ).toMatchObject({ steps: 4210, deduplicatedExerciseCalories: 0 });
      await health.deleteStepEntry(phone!.id);
      expect(await upsertPhoneSteps(repo, source, [sample(6040)])).toEqual([]);
      expect((await readPhoneDay(repo, source, today))?.deletedAt).toBeTruthy();
      const fallback = await health.getDayActivitySummary(today);
      expect(fallback.phoneSource).toBeUndefined();
      expect(fallback.garminStepsId).toBeDefined();
      expect(fallback.totalSteps).toBe(4210);
      expect(
        await health.getDailyAggregate(today, { allowRecompute: false }),
      ).toMatchObject({ steps: 4210 });
      await health.deleteStepEntry(fallback.garminStepsId!);
      expect((await health.getDayActivitySummary(today)).totalSteps).toBe(
        10512,
      );
      expect(
        await upsertPhoneSteps(repo, source, [sample(6040)], {
          restoreDate: today,
        }),
      ).toEqual([today]);
      expect(await readPhoneDay(repo, source, today)).toMatchObject({
        id: phone!.id,
        steps: 6040,
        deletedAt: null,
      });
    },
  );

  it('uses the newest platform total per account, suppressing copies only for the deleted source', async () => {
    const { db, repo, healthProgress: health } = system;
    const other = new EntityRepository(db, randomUUID(), repo.runtime);
    await upsertPhoneSteps(repo, 'APPLE_HEALTH', [sample(7580)]);
    await upsertPhoneSteps(other, 'APPLE_HEALTH', [sample(8240)]);
    system.clock.value = '2026-09-05T13:00:00.000Z';
    await upsertPhoneSteps(repo, 'HEALTH_CONNECT', [sample(9120)]);
    expect(await health.getDayActivitySummary(today)).toMatchObject({
      totalSteps: 9120,
      phoneSource: 'HEALTH_CONNECT',
    });
    const apple = await readPhoneDay(repo, 'APPLE_HEALTH', today);
    system.clock.value = '2026-09-05T14:00:00.000Z';
    const latest = await db.transaction((tx) =>
      repo.save(
        'step_entries',
        stepEntryInput(repo, {
          ...sample(6710),
          source: 'APPLE_HEALTH',
          externalEventId: apple!.externalEventId,
        }),
        tx,
      ),
    );
    const all = [
      ...(await repo.list('step_entries')),
      ...(await other.list('step_entries')),
    ];
    expect(
      selectedStepEntries(all)
        .map((entry) => entry.steps)
        .sort(),
    ).toEqual([6710, 8240]);
    expect(await health.getDayActivitySummary(today)).toMatchObject({
      totalSteps: 6710,
      phoneSource: 'APPLE_HEALTH',
      phoneStepsId: latest.id,
    });
    await health.deleteStepEntry(latest.id);
    expect(await health.listDaySteps(today)).toMatchObject([
      { source: 'HEALTH_CONNECT' },
    ]);
    expect(
      await upsertPhoneSteps(repo, 'APPLE_HEALTH', [sample(7310)]),
    ).toEqual([]);
    expect(await readPhoneDay(other, 'APPLE_HEALTH', today)).toMatchObject({
      steps: 8240,
    });
  });

  it('rejects malformed or out-of-range readings before writing a batch', async () => {
    for (const invalid of [
      sample(-2),
      sample(3.5),
      sample(250001),
      sample(1, '2026-02-29'),
    ]) {
      await expect(
        upsertPhoneSteps(system.repo, 'HEALTH_CONNECT', [
          sample(512, yesterday),
          invalid,
        ]),
      ).rejects.toThrow();
    }
    await expect(
      upsertPhoneSteps(system.repo, 'GARMIN' as 'APPLE_HEALTH', [sample(123)]),
    ).rejects.toThrow();
    expect(await system.repo.list('step_entries')).toEqual([]);
  });

  it('rolls back the entire import, synced entities and cached totals on write failure', async () => {
    const { repo, db, healthProgress: health } = system;
    await db.exec(`CREATE TRIGGER fail_phone_test BEFORE INSERT ON daily_aggregates
      WHEN NEW.diary_date='2026-09-05'
      BEGIN SELECT RAISE(ABORT, 'simulate write failure'); END;`);
    await expect(
      upsertPhoneSteps(repo, 'APPLE_HEALTH', [
        sample(1200, yesterday),
        sample(6380),
      ]),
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
