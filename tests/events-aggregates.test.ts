import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { epley } from '../src/features/training/calculations';
import { buildPerformance } from '../src/features/training/performance';
import { EntityRepository } from '../src/repositories/entities';
import {
  computeDailyAggregateFromSources,
  getDailyAggregate,
  listDailyAggregates,
  processPendingDailyEvents,
  rebuildAllDailyAggregates,
  recomputeDailyAggregate,
} from '../src/services/dailyAggregates';
import {
  createDomainEventBus,
  listDomainEvents,
  listUnprocessedEvents,
  markEventsProcessed,
  purgeProcessedEvents,
  recordDomainEvent,
  withTransactionalEvents,
} from '../src/services/eventBus';
import {
  computeTrainingAggregatesFromSources,
  getExerciseTrainingAggregate,
  getUserTrainingAggregate,
  listExerciseTrainingAggregates,
  processPendingTrainingEvents,
  recomputeTrainingAggregates,
  USER_SUMMARY_SCOPE_KEY,
} from '../src/services/trainingAggregates';
import type { DomainEvent } from '../src/types/healthProgress';
import { DomainError } from '../src/utils/errors';
import {
  activityEntryInput,
  dailyCompletionInput,
  exerciseInput,
  setup,
  stepEntryInput,
  waterLogInput,
  weightEntryInput,
} from './helpers/database';

function withTempDbPath(fn: (dbPath: string) => Promise<void>): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-events-aggregates-'));
  const dbPath = join(dir, 'test.db');
  return fn(dbPath).finally(() => {
    rmSync(dir, { recursive: true, force: true });
  });
}

describe('Domain Event Bus & Durable Event Log (§231)', () => {
  it('supports in-memory subscribe/emit/unsubscribe and isolates failing listeners', () => {
    const bus = createDomainEventBus();
    const received: DomainEvent[] = [];
    const unsubscribeGood = bus.subscribe((event) => {
      received.push(event);
    });
    const unsubscribeBad = bus.subscribe(() => {
      throw new Error('listener boom');
    });
    const receivedAfterBad: string[] = [];
    const unsubscribeSecond = bus.subscribe((event) => {
      receivedAfterBad.push(event.id);
    });

    expect(bus.listenerCount()).toBe(3);

    const sampleEvent: DomainEvent = {
      id: randomUUID(),
      ownerId: randomUUID(),
      eventType: 'WATER_LOGGED',
      entityType: 'water_logs',
      entityId: randomUUID(),
      diaryDate: '2026-09-05',
      payload: { amountMl: 500 },
      createdAt: '2026-09-05T12:00:00.000Z',
      processedAt: null,
    };

    expect(() => bus.emit(sampleEvent)).not.toThrow();
    expect(received).toHaveLength(1);
    expect(receivedAfterBad).toEqual([sampleEvent.id]);

    unsubscribeGood();
    unsubscribeBad();
    unsubscribeSecond();
    expect(bus.listenerCount()).toBe(0);

    bus.emit(sampleEvent);
    expect(received).toHaveLength(1);
  });

  it('persists domain events locally without enqueuing sync_queue and rolls back atomically on transaction failure', async () => {
    const system = await setup();
    try {
      const bus = createDomainEventBus();
      const emitted: DomainEvent[] = [];
      bus.subscribe((event) => emitted.push(event));

      await expect(
        withTransactionalEvents(
          system.db,
          async (tx, emit) => {
            await emit({
              ownerId: system.ownerId,
              eventType: 'FOOD_LOGGED',
              entityType: 'food_diary_entries',
              entityId: randomUUID(),
              diaryDate: '2026-09-05',
              payload: { calories: 420 },
              createdAt: '2026-09-05T08:00:00.000Z',
            });
            throw new Error('SIMULATED_TX_FAILURE');
          },
          bus,
        ),
      ).rejects.toThrow('SIMULATED_TX_FAILURE');

      expect(await listUnprocessedEvents(system.db, system.ownerId)).toEqual(
        [],
      );
      expect(emitted).toEqual([]);

      await expect(
        system.db.transaction(async (tx) => {
          await recordDomainEvent(
            tx,
            {
              ownerId: system.ownerId,
              eventType: 'WATER_LOGGED',
              entityType: 'water_logs',
              entityId: randomUUID(),
              diaryDate: '2026-09-05',
              payload: { amountMl: 300 },
            },
            { bus, notify: false },
          );
          throw new Error('ROLLBACK_RAW_TX');
        }),
      ).rejects.toThrow('ROLLBACK_RAW_TX');

      expect(await listUnprocessedEvents(system.db, system.ownerId)).toEqual(
        [],
      );

      const committed = await withTransactionalEvents(
        system.db,
        async (tx, emit) =>
          emit({
            ownerId: system.ownerId,
            eventType: 'WATER_LOGGED',
            entityType: 'water_logs',
            entityId: randomUUID(),
            diaryDate: '2026-09-05',
            payload: { amountMl: 500 },
            createdAt: '2026-09-05T09:00:00.000Z',
          }),
        bus,
      );

      expect(emitted).toHaveLength(1);
      expect(emitted[0]!.id).toBe(committed.id);

      const syncCount = await system.db.first<{ count: number }>(
        'SELECT COUNT(*) AS count FROM sync_queue',
      );
      expect(syncCount?.count).toBe(0);
    } finally {
      system.close();
    }
  });

  it('lists, filters, drains, marks processed, purges old processed events, and isolates owners', async () => {
    const system = await setup();
    try {
      const otherOwnerId = randomUUID();
      const entityA = randomUUID();
      const entityB = randomUUID();

      const e1 = await recordDomainEvent(
        system.db,
        {
          ownerId: system.ownerId,
          eventType: 'FOOD_LOGGED',
          entityType: 'food_diary_entries',
          entityId: entityA,
          diaryDate: '2026-09-04',
          payload: { calories: 500 },
          createdAt: '2026-09-04T08:00:00.000Z',
        },
        { notify: false },
      );
      const e2 = await recordDomainEvent(
        system.db,
        {
          ownerId: system.ownerId,
          eventType: 'WATER_LOGGED',
          entityType: 'water_logs',
          entityId: entityB,
          diaryDate: '2026-09-05',
          payload: { amountMl: 750 },
          createdAt: '2026-09-05T09:00:00.000Z',
        },
        { notify: false },
      );
      const e3 = await recordDomainEvent(
        system.db,
        {
          ownerId: system.ownerId,
          eventType: 'WORKOUT_COMPLETED',
          entityType: 'workouts',
          entityId: randomUUID(),
          diaryDate: '2026-09-05',
          payload: { sets: 12 },
          createdAt: '2026-09-05T11:00:00.000Z',
        },
        { notify: false },
      );
      const otherEvent = await recordDomainEvent(
        system.db,
        {
          ownerId: otherOwnerId,
          eventType: 'WATER_LOGGED',
          entityType: 'water_logs',
          entityId: randomUUID(),
          diaryDate: '2026-09-05',
          payload: { amountMl: 1000 },
          createdAt: '2026-09-05T10:00:00.000Z',
        },
        { notify: false },
      );

      expect(
        (await listUnprocessedEvents(system.db, system.ownerId, 2)).map(
          (e) => e.id,
        ),
      ).toEqual([e1.id, e2.id]);

      const filtered = await listDomainEvents(system.db, system.ownerId, {
        eventTypes: ['WATER_LOGGED', 'WORKOUT_COMPLETED'],
        diaryDate: '2026-09-05',
        order: 'DESC',
      });
      expect(filtered.map((e) => e.id)).toEqual([e3.id, e2.id]);

      // Cross-owner mark attempt should not affect otherOwnerId's event
      const markedFirst = await markEventsProcessed(
        system.db,
        system.ownerId,
        [e1.id, otherEvent.id],
        '2026-09-04T12:00:00.000Z',
      );
      expect(markedFirst).toBe(1);

      // Marking an already-processed event is idempotent (0 newly marked)
      expect(
        await markEventsProcessed(
          system.db,
          system.ownerId,
          [e1.id],
          '2026-09-05T12:00:00.000Z',
        ),
      ).toBe(0);

      await markEventsProcessed(
        system.db,
        system.ownerId,
        [e2.id],
        '2026-09-05T12:00:00.000Z',
      );

      // Purge strictly older than 2026-09-05T00:00:00.000Z: removes e1, keeps e2 (newer processed) and e3 (unprocessed)
      const purged = await purgeProcessedEvents(
        system.db,
        system.ownerId,
        '2026-09-05T00:00:00.000Z',
      );
      expect(purged).toBe(1);

      const remainingOwner = await listDomainEvents(system.db, system.ownerId);
      expect(remainingOwner.map((e) => e.id)).toEqual([e2.id, e3.id]);
      expect(
        (await listUnprocessedEvents(system.db, otherOwnerId)).map((e) => e.id),
      ).toEqual([otherEvent.id]);
    } finally {
      system.close();
    }
  });

  it('persists domain_events across SQLite close and reopen on disk', async () => {
    await withTempDbPath(async (dbPath) => {
      const ownerId = randomUUID();
      let recordedId = '';

      const first = await setup(dbPath, ownerId);
      try {
        const event = await recordDomainEvent(
          first.db,
          {
            ownerId,
            eventType: 'WEIGHT_LOGGED',
            entityType: 'weight_entries',
            entityId: randomUUID(),
            diaryDate: '2026-09-05',
            payload: { weightKg: 78.2 },
            createdAt: '2026-09-05T07:30:00.000Z',
          },
          { notify: false },
        );
        recordedId = event.id;
      } finally {
        first.close();
      }

      const reopened = await setup(dbPath, ownerId);
      try {
        const pending = await listUnprocessedEvents(reopened.db, ownerId);
        expect(pending).toHaveLength(1);
        expect(pending[0]!.id).toBe(recordedId);
        expect(pending[0]!.payload).toEqual({ weightKg: 78.2 });
      } finally {
        reopened.close();
      }
    });
  });
});

describe('Daily Aggregates (§233)', () => {
  it('computes daily aggregates across all source tables with §90 exercise deduplication and soft-delete exclusion', async () => {
    const system = await setup();
    try {
      const date = '2026-09-05';
      system.clock.value = '2026-09-05T10:00:00.000Z';

      // Nutrition: 2 active entries + 1 soft-deleted entry
      await system.nutrition.quickAdd({
        diaryDate: date,
        meal: 'Breakfast',
        name: 'Oats & Whey',
        nutrients: {
          energy_kcal: { value: 520, unit: 'kcal' },
          protein: { value: 40, unit: 'g' },
          carbohydrates: { value: 62, unit: 'g' },
          fat: { value: 12, unit: 'g' },
          fiber: { value: 9.5, unit: 'g' },
        },
      });
      await system.nutrition.quickAdd({
        diaryDate: date,
        meal: 'Lunch',
        name: 'Chicken Bowl',
        nutrients: {
          energy_kcal: { value: 680, unit: 'kcal' },
          protein: { value: 55, unit: 'g' },
          carbohydrates: { value: 70, unit: 'g' },
          fat: { value: 18, unit: 'g' },
        },
      });
      const deletedMeal = await system.nutrition.quickAdd({
        diaryDate: date,
        meal: 'Snacks',
        name: 'Deleted Snack',
        nutrients: {
          energy_kcal: { value: 999, unit: 'kcal' },
          protein: { value: 50, unit: 'g' },
          carbohydrates: { value: 50, unit: 'g' },
          fat: { value: 50, unit: 'g' },
        },
      });
      await system.nutrition.remove(deletedMeal.id);

      // Water: 2 active + 1 soft-deleted
      await system.db.transaction(async (tx) => {
        await system.repo.save(
          'water_logs',
          waterLogInput(system.repo, { diaryDate: date, amountMl: 500 }),
          tx,
        );
        await system.repo.save(
          'water_logs',
          waterLogInput(system.repo, { diaryDate: date, amountMl: 750 }),
          tx,
        );
        await system.repo.save(
          'water_logs',
          waterLogInput(system.repo, {
            diaryDate: date,
            amountMl: 1000,
            deletedAt: '2026-09-05T10:05:00.000Z',
          }),
          tx,
        );
      });

      // Workout (FINISHED, 400 kcal, 10:00–11:00) + Discarded workout (excluded!)
      const bench = await system.training.createExercise({
        ...exerciseInput,
        name: 'Barbell Bench Press',
      });
      const workout = await system.training.start('Push Session');
      const item = await system.training.addExercise(workout.id, bench.id);
      const initialSet = (await system.training.state()).sets[0]!;
      // Warmup set (excluded from volume)
      await system.training.updateSet(initialSet.id, {
        type: 'WARMUP',
        weightKg: 60,
        reps: 10,
      });
      await system.training.completeSet(initialSet.id, true);
      // Working set 1: 100kg x 5 = 500kg
      const set2 = await system.training.addSet(item.id);
      await system.training.updateSet(set2.id, { weightKg: 100, reps: 5 });
      await system.training.completeSet(set2.id, true);
      // Working set 2: 100kg x 5 = 500kg
      const set3 = await system.training.addSet(item.id);
      await system.training.updateSet(set3.id, { weightKg: 100, reps: 5 });
      await system.training.completeSet(set3.id, true);
      system.clock.value = '2026-09-05T11:00:00.000Z';
      await system.training.finish(workout.id);
      // Record caloriesKcal on finished workout (400 kcal)
      await system.db.transaction(async (tx) => {
        const storedWorkout = await system.repo.get('workouts', workout.id, tx);
        await system.repo.save(
          'workouts',
          { ...storedWorkout, caloriesKcal: 400 },
          tx,
        );
      });

      // Discarded workout on same date should be completely excluded
      system.clock.value = '2026-09-05T14:00:00.000Z';
      const discarded = await system.training.start('Abandoned Session');
      const discardedItem = await system.training.addExercise(
        discarded.id,
        bench.id,
      );
      const discardedSet = await system.training.addSet(discardedItem.id);
      await system.training.updateSet(discardedSet.id, {
        weightKg: 200,
        reps: 10,
      });
      await system.training.completeSet(discardedSet.id, true);
      await system.training.finish(discarded.id, true);

      // Activities:
      // 1) WATCH overlapping the 10:00–11:00 workout (420 kcal) -> deduplicated in favor of WORKOUT_LOG (400 kcal)!
      // 2) MANUAL_CARDIO distinct evening run (320 kcal, 18:00–18:30) -> kept!
      // 3) STRAVA overlapping the evening run (315 kcal, 18:00–18:30) -> STRAVA outranks MANUAL_CARDIO, so STRAVA (315) kept and MANUAL_CARDIO (320) deduplicated!
      // 4) Soft-deleted activity (500 kcal) -> excluded from both raw and deduplicated!
      await system.db.transaction(async (tx) => {
        await system.repo.save(
          'activity_entries',
          activityEntryInput(system.repo, {
            diaryDate: date,
            label: 'Watch Gym Session',
            source: 'WATCH',
            durationMinutes: 60,
            caloriesEstimated: 420,
            startedAt: '2026-09-05T10:00:00.000Z',
            endedAt: '2026-09-05T11:00:00.000Z',
          }),
          tx,
        );
        await system.repo.save(
          'activity_entries',
          activityEntryInput(system.repo, {
            diaryDate: date,
            label: 'Evening Run Manual',
            source: 'MANUAL_CARDIO',
            durationMinutes: 30,
            caloriesEstimated: 320,
            startedAt: '2026-09-05T18:00:00.000Z',
            endedAt: '2026-09-05T18:30:00.000Z',
          }),
          tx,
        );
        await system.repo.save(
          'activity_entries',
          activityEntryInput(system.repo, {
            diaryDate: date,
            label: 'Evening Run Strava',
            source: 'STRAVA',
            durationMinutes: 30,
            caloriesEstimated: 315,
            startedAt: '2026-09-05T18:00:00.000Z',
            endedAt: '2026-09-05T18:30:00.000Z',
          }),
          tx,
        );
        await system.repo.save(
          'activity_entries',
          activityEntryInput(system.repo, {
            diaryDate: date,
            label: 'Deleted Swim',
            source: 'MANUAL_CARDIO',
            durationMinutes: 45,
            caloriesEstimated: 500,
            deletedAt: '2026-09-05T19:00:00.000Z',
          }),
          tx,
        );
      });

      // Steps: 2 active + 1 duplicate externalEventId (latest wins) + 1 soft-deleted
      await system.db.transaction(async (tx) => {
        await system.repo.save(
          'step_entries',
          stepEntryInput(system.repo, {
            diaryDate: date,
            steps: 3000,
            source: 'MANUAL_CARDIO',
          }),
          tx,
        );
        await system.repo.save(
          'step_entries',
          stepEntryInput(system.repo, {
            diaryDate: date,
            steps: 5000,
            source: 'APPLE_HEALTH',
            externalEventId: 'hk-day-2026-09-05',
            updatedAt: '2026-09-05T12:00:00.000Z',
          }),
          tx,
        );
        system.clock.value = '2026-09-05T16:00:00.000Z';
        await system.repo.save(
          'step_entries',
          stepEntryInput(system.repo, {
            diaryDate: date,
            steps: 6200,
            source: 'APPLE_HEALTH',
            externalEventId: 'hk-day-2026-09-05',
          }),
          tx,
        );
        await system.repo.save(
          'step_entries',
          stepEntryInput(system.repo, {
            diaryDate: date,
            steps: 9000,
            source: 'MANUAL_CARDIO',
            deletedAt: '2026-09-05T16:05:00.000Z',
          }),
          tx,
        );
      });

      // Weight: morning + afternoon -> latest loggedAt wins; deleted excluded
      await system.db.transaction(async (tx) => {
        await system.repo.save(
          'weight_entries',
          weightEntryInput(system.repo, {
            diaryDate: date,
            weightKg: 79.1,
            loggedAt: '2026-09-05T07:00:00.000Z',
          }),
          tx,
        );
        await system.repo.save(
          'weight_entries',
          weightEntryInput(system.repo, {
            diaryDate: date,
            weightKg: 78.6,
            loggedAt: '2026-09-05T17:30:00.000Z',
          }),
          tx,
        );
        await system.repo.save(
          'weight_entries',
          weightEntryInput(system.repo, {
            diaryDate: date,
            weightKg: 75.0,
            loggedAt: '2026-09-05T20:00:00.000Z',
            deletedAt: '2026-09-05T20:05:00.000Z',
          }),
          tx,
        );
      });

      // Daily completion: COMPLETED
      await system.db.transaction(async (tx) => {
        await system.repo.save(
          'daily_completions',
          dailyCompletionInput(system.repo, {
            diaryDate: date,
            totalCalories: 1200,
            status: 'COMPLETED',
          }),
          tx,
        );
      });

      const computed = await computeDailyAggregateFromSources(
        system.repo,
        system.ownerId,
        date,
      );

      expect(computed).toEqual({
        diaryDate: date,
        calories: 1200,
        proteinG: 95,
        carbsG: 132,
        fatG: 30,
        fiberG: 9.5,
        waterMl: 1250,
        steps: 9200, // 3000 manual + 6200 latest apple health
        activityCalories: 1055, // 420 + 320 + 315
        deduplicatedExerciseCalories: 715, // 400 (WORKOUT_LOG beats WATCH 420) + 315 (STRAVA beats MANUAL_CARDIO 320)
        workoutCount: 1,
        workoutVolumeKg: 1000, // 2 working sets * 100kg * 5 reps
        dayCompleted: true,
        latestWeightKg: 78.6,
        entryCount: 2,
      });

      // Cache miss with allowRecompute: false -> null
      expect(
        await getDailyAggregate(system.db, system.repo, system.ownerId, date, {
          allowRecompute: false,
        }),
      ).toBeNull();

      // Cache miss with default allowRecompute: true -> computes & persists
      const cached = await getDailyAggregate(
        system.db,
        system.repo,
        system.ownerId,
        date,
      );
      expect(cached).toEqual(computed);

      // Verify cache hit reads directly from daily_aggregates
      const cacheHit = await getDailyAggregate(
        system.db,
        system.repo,
        system.ownerId,
        date,
        { allowRecompute: false },
      );
      expect(cacheHit).toEqual(computed);
    } finally {
      system.close();
    }
  });

  it('rebuilds all daily aggregates after manual cache wipe to match source 100% and drains pending daily events atomically', async () => {
    const system = await setup();
    try {
      const day1 = '2026-09-03';
      const day2 = '2026-09-04';
      const day3 = '2026-09-05';

      await system.nutrition.quickAdd({
        diaryDate: day1,
        meal: 'Lunch',
        name: 'Rice & Salmon',
        nutrients: {
          energy_kcal: { value: 700, unit: 'kcal' },
          protein: { value: 45, unit: 'g' },
          carbohydrates: { value: 80, unit: 'g' },
          fat: { value: 20, unit: 'g' },
        },
      });
      await system.db.transaction(async (tx) => {
        await system.repo.save(
          'water_logs',
          waterLogInput(system.repo, { diaryDate: day2, amountMl: 1500 }),
          tx,
        );
        await system.repo.save(
          'weight_entries',
          weightEntryInput(system.repo, {
            diaryDate: day3,
            weightKg: 77.9,
            loggedAt: '2026-09-05T08:00:00.000Z',
          }),
          tx,
        );
      });

      // Insert a stale bogus cache row for an unreferenced date + another owner's row
      const otherOwnerId = randomUUID();
      await system.db.run(
        `INSERT INTO daily_aggregates(owner_id, diary_date, payload, updated_at)
         VALUES (?, ?, ?, ?)`,
        [
          system.ownerId,
          '2026-08-01',
          JSON.stringify({
            diaryDate: '2026-08-01',
            calories: 9999,
            proteinG: 0,
            carbsG: 0,
            fatG: 0,
            waterMl: 0,
            steps: 0,
            activityCalories: 0,
            deduplicatedExerciseCalories: 0,
            workoutCount: 0,
            workoutVolumeKg: 0,
            dayCompleted: false,
            entryCount: 0,
          }),
          '2026-08-01T12:00:00.000Z',
        ],
      );
      await system.db.run(
        `INSERT INTO daily_aggregates(owner_id, diary_date, payload, updated_at)
         VALUES (?, ?, ?, ?)`,
        [
          otherOwnerId,
          day1,
          JSON.stringify({
            diaryDate: day1,
            calories: 333,
            proteinG: 10,
            carbsG: 20,
            fatG: 5,
            waterMl: 200,
            steps: 1000,
            activityCalories: 0,
            deduplicatedExerciseCalories: 0,
            workoutCount: 0,
            workoutVolumeKg: 0,
            dayCompleted: false,
            entryCount: 1,
          }),
          '2026-09-03T12:00:00.000Z',
        ],
      );

      // Wipe owner's daily_aggregates manually, then rebuild
      await system.db.run('DELETE FROM daily_aggregates WHERE owner_id = ?', [
        system.ownerId,
      ]);
      const rebuilt = await rebuildAllDailyAggregates(
        system.db,
        system.repo,
        system.ownerId,
      );
      expect(rebuilt.map((item) => item.diaryDate)).toEqual([day1, day2, day3]);

      for (const item of rebuilt) {
        const expected = await computeDailyAggregateFromSources(
          system.repo,
          system.ownerId,
          item.diaryDate,
        );
        expect(item).toEqual(expected);
      }

      // Range listing matches rebuilt rows
      const listed = await listDailyAggregates(
        system.db,
        system.repo,
        system.ownerId,
        day1,
        day3,
      );
      expect(listed).toEqual(rebuilt);

      // Stale date is gone and other owner's row was preserved untouched
      expect(
        await getDailyAggregate(
          system.db,
          system.repo,
          system.ownerId,
          '2026-08-01',
          { allowRecompute: false },
        ),
      ).toBeNull();
      const otherOwnerRow = await system.db.first<{ payload: string }>(
        'SELECT payload FROM daily_aggregates WHERE owner_id = ? AND diary_date = ?',
        [otherOwnerId, day1],
      );
      expect(otherOwnerRow).not.toBeNull();

      // Add new water on day2 + emit daily event + emit undated goal event
      await system.db.transaction(async (tx) => {
        const log = await system.repo.save(
          'water_logs',
          waterLogInput(system.repo, { diaryDate: day2, amountMl: 500 }),
          tx,
        );
        await recordDomainEvent(
          tx,
          {
            ownerId: system.ownerId,
            eventType: 'WATER_LOGGED',
            entityType: 'water_logs',
            entityId: log.id,
            diaryDate: day2,
            payload: { amountMl: 500 },
            createdAt: '2026-09-04T15:00:00.000Z',
          },
          { notify: false },
        );
        await recordDomainEvent(
          tx,
          {
            ownerId: system.ownerId,
            eventType: 'GOAL_UPDATED',
            entityType: 'nutrition_goals',
            entityId: randomUUID(),
            diaryDate: null,
            payload: { targetCalories: 2300 },
            createdAt: '2026-09-04T15:05:00.000Z',
          },
          { notify: false },
        );
      });

      const drained = await processPendingDailyEvents(
        system.db,
        system.repo,
        system.ownerId,
      );
      expect(drained.processedEventIds).toHaveLength(1);
      expect(drained.updatedDates).toEqual([day2]);
      expect(drained.aggregates[0]!.waterMl).toBe(2000);

      // Undated event remains unprocessed
      const remainingUnprocessed = await listUnprocessedEvents(
        system.db,
        system.ownerId,
      );
      expect(remainingUnprocessed).toHaveLength(1);
      expect(remainingUnprocessed[0]!.eventType).toBe('GOAL_UPDATED');

      // Invalid range rejected
      await expect(
        listDailyAggregates(system.db, system.repo, system.ownerId, day3, day1),
      ).rejects.toThrow(DomainError);

      // Mismatched owner rejected
      await expect(
        recomputeDailyAggregate(system.db, system.repo, otherOwnerId, day1),
      ).rejects.toThrow(DomainError);
    } finally {
      system.close();
    }
  });

  it('persists daily_aggregates across SQLite close and reopen on disk', async () => {
    await withTempDbPath(async (dbPath) => {
      const ownerId = randomUUID();
      const date = '2026-09-05';

      const first = await setup(dbPath, ownerId);
      try {
        await first.nutrition.quickAdd({
          diaryDate: date,
          meal: 'Dinner',
          name: 'Steak & Potatoes',
          nutrients: {
            energy_kcal: { value: 850, unit: 'kcal' },
            protein: { value: 62, unit: 'g' },
            carbohydrates: { value: 75, unit: 'g' },
            fat: { value: 30, unit: 'g' },
          },
        });
        await recomputeDailyAggregate(first.db, first.repo, ownerId, date);
      } finally {
        first.close();
      }

      const reopened = await setup(dbPath, ownerId);
      try {
        const cached = await getDailyAggregate(
          reopened.db,
          reopened.repo,
          ownerId,
          date,
          { allowRecompute: false },
        );
        expect(cached).not.toBeNull();
        expect(cached!.calories).toBe(850);
        expect(cached!.proteinG).toBe(62);
        expect(cached!.fiberG).toBeUndefined();
      } finally {
        reopened.close();
      }
    });
  });
});

describe('Training Aggregates (§234)', () => {
  it('computes user and per-exercise training aggregates excluding active and discarded workouts, aligned with epley and PRs', async () => {
    const system = await setup();
    try {
      const squat = await system.training.createExercise({
        ...exerciseInput,
        name: 'Back Squat',
        primaryMuscle: 'quads',
      });
      const pullup = await system.training.createExercise({
        ...exerciseInput,
        name: 'Pull-up',
        primaryMuscle: 'lats',
        trackingType: 'BODYWEIGHT_REPS',
      });

      // Workout 1 (FINISHED on 2026-09-01)
      system.clock.value = '2026-09-01T10:00:00.000Z';
      const w1 = await system.training.start('Lower A');
      const w1Squat = await system.training.addExercise(w1.id, squat.id);
      const w1SetsInitial = (await system.training.state()).sets;
      // Warmup set: 60kg x 5 (counts in totalSets, NOT in volume/bestWeight/bestE1rm)
      await system.training.updateSet(w1SetsInitial[0]!.id, {
        type: 'WARMUP',
        weightKg: 60,
        reps: 5,
      });
      await system.training.completeSet(w1SetsInitial[0]!.id, true);
      // Working set: 100kg x 5 -> volume 500, e1RM = 100 * (1 + 5/30)
      const w1Set2 = await system.training.addSet(w1Squat.id);
      await system.training.updateSet(w1Set2.id, { weightKg: 100, reps: 5 });
      await system.training.completeSet(w1Set2.id, true);
      // Uncompleted set (excluded!)
      const w1Unfinished = await system.training.addSet(w1Squat.id);
      await system.training.updateSet(w1Unfinished.id, {
        weightKg: 180,
        reps: 10,
      });
      // Deleted completed set (excluded!)
      const w1Deleted = await system.training.addSet(w1Squat.id);
      await system.training.updateSet(w1Deleted.id, {
        weightKg: 200,
        reps: 10,
      });
      await system.training.completeSet(w1Deleted.id, true);
      await system.training.deleteSet(w1Deleted.id);
      // Bodyweight exercise: 10 reps
      const w1Pullup = await system.training.addExercise(w1.id, pullup.id);
      const w1PullupSet = (await system.training.state()).sets.find(
        (s) => s.workoutExerciseId === w1Pullup.id,
      )!;
      await system.training.updateSet(w1PullupSet.id, {
        weightKg: 0,
        reps: 10,
      });
      await system.training.completeSet(w1PullupSet.id, true);
      system.clock.value = '2026-09-01T11:00:00.000Z';
      await system.training.finish(w1.id);

      // Workout 2 (FINISHED on 2026-09-04): heavier squat 120kg x 6 -> volume 720, e1RM = 144
      system.clock.value = '2026-09-04T10:00:00.000Z';
      const w2 = await system.training.start('Lower B');
      const w2Squat = await system.training.addExercise(w2.id, squat.id);
      const w2Set = (await system.training.state()).sets.find(
        (s) => s.workoutExerciseId === w2Squat.id,
      )!;
      await system.training.updateSet(w2Set.id, { weightKg: 120, reps: 6 });
      await system.training.completeSet(w2Set.id, true);
      system.clock.value = '2026-09-04T10:45:00.000Z';
      await system.training.finish(w2.id);

      // Workout 3 (DISCARDED on 2026-09-05): excluded!
      system.clock.value = '2026-09-05T09:00:00.000Z';
      const w3 = await system.training.start('Discarded');
      const w3Squat = await system.training.addExercise(w3.id, squat.id);
      const w3Set = (await system.training.state()).sets.find(
        (s) => s.workoutExerciseId === w3Squat.id,
      )!;
      await system.training.updateSet(w3Set.id, { weightKg: 250, reps: 5 });
      await system.training.completeSet(w3Set.id, true);
      await system.training.finish(w3.id, true);

      // Workout 4 (ACTIVE on 2026-09-05): excluded!
      system.clock.value = '2026-09-05T12:00:00.000Z';
      const w4 = await system.training.start('Active Now');
      const w4Squat = await system.training.addExercise(w4.id, squat.id);
      const w4Set = (await system.training.state()).sets.find(
        (s) => s.workoutExerciseId === w4Squat.id,
      )!;
      await system.training.updateSet(w4Set.id, { weightKg: 300, reps: 5 });
      await system.training.completeSet(w4Set.id, true);

      const computed = await computeTrainingAggregatesFromSources(
        system.repo,
        system.ownerId,
      );

      // Independently compute expected PR count via buildPerformance on finished workouts
      const [workouts, exercises, items, sets] = await Promise.all([
        system.repo.list('workouts'),
        system.repo.list('exercises'),
        system.repo.list('workout_exercises'),
        system.repo.list('workout_sets'),
      ]);
      const finishedOnly = workouts.filter((w) => w.status === 'FINISHED');
      const perf = buildPerformance({
        workouts: finishedOnly,
        exercises,
        workoutExercises: items,
        sets,
      });
      const expectedTotalPrs = finishedOnly.reduce(
        (sum, w) => sum + (perf.recordsByWorkoutId[w.id]?.length ?? 0),
        0,
      );
      const expectedSquatPrs = finishedOnly.reduce(
        (sum, w) =>
          sum +
          (perf.recordsByWorkoutId[w.id]?.filter(
            (r) => r.exerciseId === squat.id,
          ).length ?? 0),
        0,
      );
      const expectedPullupPrs = finishedOnly.reduce(
        (sum, w) =>
          sum +
          (perf.recordsByWorkoutId[w.id]?.filter(
            (r) => r.exerciseId === pullup.id,
          ).length ?? 0),
        0,
      );

      expect(computed.userSummary).toEqual({
        scope: 'USER_SUMMARY',
        completedWorkouts: 2,
        totalSets: 4, // w1: warmup + working squat + pullup (3) + w2: working squat (1)
        totalVolumeKg: 1220, // 500 + 720
        prCount: expectedTotalPrs,
        lastWorkoutDate: '2026-09-04',
        bestWeightKg: 120,
        bestE1rmKg: epley.estimate(120, 6),
      });

      expect(computed.exerciseSummaries[squat.id]).toEqual({
        scope: 'EXERCISE',
        exerciseId: squat.id,
        completedWorkouts: 2,
        totalSets: 3, // warmup + working in w1, working in w2
        totalVolumeKg: 1220,
        prCount: expectedSquatPrs,
        lastWorkoutDate: '2026-09-04',
        bestWeightKg: 120,
        bestE1rmKg: epley.estimate(120, 6),
      });

      expect(computed.exerciseSummaries[pullup.id]).toEqual({
        scope: 'EXERCISE',
        exerciseId: pullup.id,
        completedWorkouts: 1,
        totalSets: 1,
        totalVolumeKg: 0,
        prCount: expectedPullupPrs,
        lastWorkoutDate: '2026-09-01',
      });

      // Cache miss with allowRecompute: false -> null
      expect(
        await getUserTrainingAggregate(system.db, system.repo, system.ownerId, {
          allowRecompute: false,
        }),
      ).toBeNull();
      expect(
        await getExerciseTrainingAggregate(
          system.db,
          system.repo,
          system.ownerId,
          squat.id,
          { allowRecompute: false },
        ),
      ).toBeNull();

      // Recompute on miss & verify cached reads
      const userSummary = await getUserTrainingAggregate(
        system.db,
        system.repo,
        system.ownerId,
      );
      expect(userSummary).toEqual(computed.userSummary);

      const squatSummary = await getExerciseTrainingAggregate(
        system.db,
        system.repo,
        system.ownerId,
        squat.id,
        { allowRecompute: false },
      );
      expect(squatSummary).toEqual(computed.exerciseSummaries[squat.id]);

      const listed = await listExerciseTrainingAggregates(
        system.db,
        system.repo,
        system.ownerId,
      );
      expect(listed).toHaveLength(2);
    } finally {
      system.close();
    }
  });

  it('cleans up stale exercise aggregates on workout deletion/discard and processes pending training events atomically', async () => {
    const system = await setup();
    try {
      const bench = await system.training.createExercise({
        ...exerciseInput,
        name: 'Bench Press',
      });
      const row = await system.training.createExercise({
        ...exerciseInput,
        name: 'Barbell Row',
        primaryMuscle: 'back',
      });

      // Workout 1 with Bench
      system.clock.value = '2026-09-02T10:00:00.000Z';
      const w1 = await system.training.start('Push');
      const w1Bench = await system.training.addExercise(w1.id, bench.id);
      const w1Set = (await system.training.state()).sets.find(
        (s) => s.workoutExerciseId === w1Bench.id,
      )!;
      await system.training.updateSet(w1Set.id, { weightKg: 80, reps: 8 });
      await system.training.completeSet(w1Set.id, true);
      await system.training.finish(w1.id);

      // Workout 2 with Row
      system.clock.value = '2026-09-03T10:00:00.000Z';
      const w2 = await system.training.start('Pull');
      const w2Row = await system.training.addExercise(w2.id, row.id);
      const w2Set = (await system.training.state()).sets.find(
        (s) => s.workoutExerciseId === w2Row.id,
      )!;
      await system.training.updateSet(w2Set.id, { weightKg: 70, reps: 10 });
      await system.training.completeSet(w2Set.id, true);
      await system.training.finish(w2.id);

      // Populate cache via recompute
      await recomputeTrainingAggregates(system.db, system.repo, system.ownerId);
      expect(
        await getExerciseTrainingAggregate(
          system.db,
          system.repo,
          system.ownerId,
          row.id,
          { allowRecompute: false },
        ),
      ).not.toBeNull();

      // Now mark w2 DISCARDED and emit WORKOUT_UPDATED + non-training WATER_LOGGED event
      await system.db.transaction(async (tx) => {
        const storedW2 = await system.repo.get('workouts', w2.id, tx);
        await system.repo.save(
          'workouts',
          { ...storedW2, status: 'DISCARDED' },
          tx,
        );
        await recordDomainEvent(
          tx,
          {
            ownerId: system.ownerId,
            eventType: 'WORKOUT_UPDATED',
            entityType: 'workouts',
            entityId: w2.id,
            diaryDate: '2026-09-03',
            payload: { status: 'DISCARDED' },
            createdAt: '2026-09-03T11:00:00.000Z',
          },
          { notify: false },
        );
        await recordDomainEvent(
          tx,
          {
            ownerId: system.ownerId,
            eventType: 'WATER_LOGGED',
            entityType: 'water_logs',
            entityId: randomUUID(),
            diaryDate: '2026-09-03',
            payload: { amountMl: 400 },
            createdAt: '2026-09-03T11:05:00.000Z',
          },
          { notify: false },
        );
      });

      const drained = await processPendingTrainingEvents(
        system.db,
        system.repo,
        system.ownerId,
      );
      expect(drained.refreshed).toBe(true);
      expect(drained.processedEventIds).toHaveLength(1);
      expect(drained.aggregates?.userSummary.completedWorkouts).toBe(1);
      expect(drained.aggregates?.userSummary.totalVolumeKg).toBe(640);

      // Stale exercise scope for `row` MUST be deleted from SQLite!
      expect(
        await getExerciseTrainingAggregate(
          system.db,
          system.repo,
          system.ownerId,
          row.id,
          { allowRecompute: false },
        ),
      ).toBeNull();
      const cachedExercises = await listExerciseTrainingAggregates(
        system.db,
        system.repo,
        system.ownerId,
      );
      expect(cachedExercises.map((item) => item.exerciseId)).toEqual([
        bench.id,
      ]);

      // WATER_LOGGED remains unprocessed; subsequent training drain is a no-op
      const remaining = await listUnprocessedEvents(system.db, system.ownerId);
      expect(remaining).toHaveLength(1);
      expect(remaining[0]!.eventType).toBe('WATER_LOGGED');

      const secondDrain = await processPendingTrainingEvents(
        system.db,
        system.repo,
        system.ownerId,
      );
      expect(secondDrain).toEqual({
        processedEventIds: [],
        refreshed: false,
        aggregates: null,
      });
    } finally {
      system.close();
    }
  });

  it('enforces strict cross-owner isolation and persists across SQLite close/reopen on disk', async () => {
    await withTempDbPath(async (dbPath) => {
      const ownerA = randomUUID();
      const ownerB = randomUUID();
      let exerciseAId = '';

      const first = await setup(dbPath, ownerA);
      try {
        const repoB = new EntityRepository(first.db, ownerB, {
          id: randomUUID,
          now: () => '2026-09-05T12:00:00.000Z',
        });

        // Owner A completes a workout
        const exA = await first.training.createExercise({
          ...exerciseInput,
          name: 'Deadlift A',
        });
        exerciseAId = exA.id;
        const wA = await first.training.start('Pull A');
        const itemA = await first.training.addExercise(wA.id, exA.id);
        const setA = (await first.training.state()).sets.find(
          (s) => s.workoutExerciseId === itemA.id,
        )!;
        await first.training.updateSet(setA.id, { weightKg: 140, reps: 5 });
        await first.training.completeSet(setA.id, true);
        await first.training.finish(wA.id);

        // Recompute for both owners on same DB
        const snapA = await recomputeTrainingAggregates(
          first.db,
          first.repo,
          ownerA,
        );
        const snapB = await recomputeTrainingAggregates(
          first.db,
          repoB,
          ownerB,
        );

        expect(snapA.userSummary.completedWorkouts).toBe(1);
        expect(snapA.userSummary.totalVolumeKg).toBe(700);
        expect(snapB.userSummary).toEqual({
          scope: 'USER_SUMMARY',
          completedWorkouts: 0,
          totalSets: 0,
          totalVolumeKg: 0,
          prCount: 0,
        });
        expect(snapB.exerciseSummaries).toEqual({});

        // Cross-owner repo mismatch fails cleanly
        await expect(
          getUserTrainingAggregate(first.db, first.repo, ownerB),
        ).rejects.toThrow(DomainError);
        await expect(
          getExerciseTrainingAggregate(first.db, repoB, ownerA, exerciseAId),
        ).rejects.toThrow(DomainError);
      } finally {
        first.close();
      }

      // Reopen on disk and confirm persisted aggregates + full rebuildability after cache wipe
      const reopened = await setup(dbPath, ownerA);
      try {
        const persistedUser = await getUserTrainingAggregate(
          reopened.db,
          reopened.repo,
          ownerA,
          { allowRecompute: false },
        );
        const persistedExercise = await getExerciseTrainingAggregate(
          reopened.db,
          reopened.repo,
          ownerA,
          exerciseAId,
          { allowRecompute: false },
        );
        expect(persistedUser?.totalVolumeKg).toBe(700);
        expect(persistedExercise?.bestWeightKg).toBe(140);

        // Verify USER_SUMMARY key exists for ownerB still untouched
        const rowB = await reopened.db.first<{ payload: string }>(
          `SELECT payload FROM training_aggregates
           WHERE owner_id = ? AND scope = 'USER_SUMMARY' AND scope_key = ?`,
          [ownerB, USER_SUMMARY_SCOPE_KEY],
        );
        expect(rowB).not.toBeNull();

        // Wipe ownerA cache and rebuild from sources
        await reopened.db.run(
          'DELETE FROM training_aggregates WHERE owner_id = ?',
          [ownerA],
        );
        const rebuilt = await recomputeTrainingAggregates(
          reopened.db,
          reopened.repo,
          ownerA,
        );
        expect(rebuilt.userSummary).toEqual(persistedUser);
        expect(rebuilt.exerciseSummaries[exerciseAId]).toEqual(
          persistedExercise,
        );
      } finally {
        reopened.close();
      }
    });
  });
});
