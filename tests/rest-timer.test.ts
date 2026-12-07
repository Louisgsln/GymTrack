import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { setup, startWithSet } from './helpers/database';
import { restPresets, RestTimerService } from '../src/services/restTimer';
import {
  RestNotifications,
  restNotificationPrefix,
} from '../src/services/restNotifications';
import { observeDatabase } from '../src/database/observed';
import { EntityRepository } from '../src/repositories/entities';
import { TrainingService } from '../src/services/training';
import { SupersetService } from '../src/services/supersets';
import { WorkoutSummaryService } from '../src/services/workoutSummary';
import { remainingSeconds } from '../src/features/training/calculations';

let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});
afterEach(() => {
  vi.restoreAllMocks();
  s.close();
});

it('observes superset round completion and summary finalization through the same committed deadline', async () => {
  const { workout, exercise, item, set } = await startWithSet(s);
  const second = await s.training.addExercise(workout.id, exercise.id);
  const secondSet = (await s.training.state()).sets.find(
    (row) => row.workoutExerciseId === second.id,
  )!;
  const observed = observeDatabase(s.db);
  const repo = new EntityRepository(observed.db, s.ownerId, s.repo.runtime);
  const training = new TrainingService(repo);
  const notifications = new RestNotifications(repo, s.restAdapter, () => 'fr');
  const stop = observed.subscribe(() => {
    void notifications.reconcile();
  });
  try {
    await new SupersetService(repo).create(
      { workoutId: workout.id },
      [item.id, second.id],
      45,
    );
    await notifications.enable();
    for (const row of [set, secondSet])
      await training.updateSet(row.id, { weightKg: 10, reps: 10 });
    await training.completeSet(set.id, true);
    await notifications.reconcile();
    expect(s.scheduledRest.size).toBe(0);
    await training.completeSet(secondSet.id, true);
    await notifications.reconcile();
    expect([...s.scheduledRest.values()][0]!.deadline).toBe(
      '2026-09-05T12:00:45.000Z',
    );
    const summary = new WorkoutSummaryService(repo);
    const review = await summary.review(workout.id);
    await summary.finalize({
      review: review.review,
      metadata: {
        title: 'Finished',
        notes: '',
        privacy: 'PRIVATE',
        caloriesKcal: null,
      },
    });
    await notifications.reconcile();
    expect(s.scheduledRest.size).toBe(0);
  } finally {
    stop();
    await notifications.reconcile();
  }
});

it('coalesces repeated reconciliation requests and retries a failed cancellation without touching unrelated alerts', async () => {
  const workout = await s.training.start('Rest');
  await s.restTimer.command({
    requestId: randomUUID(),
    workoutId: workout.id,
    action: { type: 'START', seconds: 60 },
  });
  await s.restNotifications.enable();
  const scheduled = s.restAdapter.scheduled;
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  const list = vi
    .spyOn(s.restAdapter, 'scheduled')
    .mockImplementationOnce(async () => {
      await wait;
      return scheduled();
    });
  const jobs = Array.from({ length: 50 }, () =>
    s.restNotifications.reconcile(),
  );
  release();
  await Promise.all(jobs);
  expect(list.mock.calls.length).toBeLessThanOrEqual(2);
  vi.spyOn(s.restAdapter, 'cancel').mockRejectedValueOnce(
    new Error('CANCEL_FAIL'),
  );
  await s.restNotifications.disable();
  expect(s.restNotifications.getSnapshot()).toBe('error');
  expect(s.scheduledRest.size).toBe(1);
  await s.restNotifications.reconcile();
  expect(s.scheduledRest.size).toBe(0);
  expect(s.restNotifications.getSnapshot()).toBe('off');
});
it.each(restPresets)(
  'starts the %s-second preset with a durable deadline and remembered duration',
  async (seconds) => {
    const workout = await s.training.start('Rest');
    await s.restTimer.command({
      requestId: randomUUID(),
      workoutId: workout.id,
      action: { type: 'START', seconds },
    });
    expect(
      remainingSeconds(
        (await s.training.state()).active!.restEndsAt,
        s.clock.value,
      ),
    ).toBe(seconds);
    expect(await s.restTimer.settings()).toEqual({
      version: 1,
      seconds,
      notifications: false,
    });
  },
);
it('supports custom rest, +/-15, skip, bounds and idempotent retries without shifting the deadline', async () => {
  const workout = await s.training.start('Rest');
  const request = {
    requestId: randomUUID(),
    workoutId: workout.id,
    action: { type: 'START' as const, seconds: 17 },
  };
  await Promise.all([
    s.restTimer.command(request),
    s.restTimer.command(request),
  ]);
  const end = (await s.training.state()).active!.restEndsAt;
  const queue = await s.db.all('SELECT * FROM sync_queue');
  s.clock.value = '2026-09-05T12:00:05.000Z';
  await s.restTimer.command(request);
  expect((await s.training.state()).active!.restEndsAt).toBe(end);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await expect(
    s.restTimer.command({ ...request, action: { type: 'START', seconds: 18 } }),
  ).rejects.toThrow('CONFLICT');
  for (const seconds of [-15, 15, 15] as const)
    await s.restTimer.command({
      requestId: randomUUID(),
      workoutId: workout.id,
      action: { type: 'ADJUST', seconds },
    });
  expect(
    remainingSeconds(
      (await s.training.state()).active!.restEndsAt,
      s.clock.value,
    ),
  ).toBe(30);
  await s.restTimer.command({
    ...request,
    requestId: randomUUID(),
    action: { type: 'START', seconds: 3600 },
  });
  await s.restTimer.command({
    ...request,
    requestId: randomUUID(),
    action: { type: 'ADJUST', seconds: 15 },
  });
  expect(
    remainingSeconds(
      (await s.training.state()).active!.restEndsAt,
      s.clock.value,
    ),
  ).toBe(3600);
  await s.restTimer.command({
    ...request,
    requestId: randomUUID(),
    action: { type: 'SKIP' },
  });
  expect((await s.training.state()).active!.restEndsAt).toBeNull();
  for (const seconds of [0, -1, 3601, 1.5, NaN])
    expect(() =>
      s.restTimer.command({
        ...request,
        requestId: randomUUID(),
        action: { type: 'START', seconds },
      }),
    ).toThrow();
});
it('rolls back workout, outbox, duration and receipt together and rejects foreign or closed workouts', async () => {
  const workout = await s.training.start('Rest');
  const request = {
    requestId: randomUUID(),
    workoutId: workout.id,
    action: { type: 'START' as const, seconds: 43 },
  };
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await s.db.exec(
    "CREATE TRIGGER fail_rest BEFORE INSERT ON local_settings WHEN NEW.key LIKE 'rest-command:%' BEGIN SELECT RAISE(ABORT,'FAIL'); END",
  );
  await expect(s.restTimer.command(request)).rejects.toThrow('FAIL');
  expect((await s.training.state()).active!.restEndsAt).toBeNull();
  expect((await s.restTimer.settings()).seconds).toBe(90);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await s.db.exec('DROP TRIGGER fail_rest');
  const other = new RestTimerService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  await expect(other.command(request)).rejects.toThrow('NOT_FOUND');
  await s.restTimer.command(request);
  await s.training.finish(workout.id);
  await expect(
    s.restTimer.command({ ...request, requestId: randomUUID() }),
  ).rejects.toThrow('WORKOUT_CLOSED');
  await s.restTimer.command(request);
  expect((await s.training.state()).history[0]!.restEndsAt).toBeNull();
});
it('preserves corrupt settings and isolates owner preferences', async () => {
  const key = `rest-timer:${s.ownerId}`;
  const value = '{"version":2,"seconds":42,"notifications":true}';
  await s.db.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
    key,
    value,
  ]);
  await expect(s.restTimer.notifications(false)).rejects.toThrow();
  expect(
    await s.db.first('SELECT value FROM local_settings WHERE key=?', [key]),
  ).toEqual({ value });
  const other = new RestTimerService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  expect(await other.settings()).toEqual({
    version: 1,
    seconds: 90,
    notifications: false,
  });
});
it('reconciles OS notifications without prompting automatically, replaces stale timers, preserves unrelated notifications and stops after expiry', async () => {
  const { workout, set } = await startWithSet(s);
  const permission = vi.spyOn(s.restAdapter, 'permission');
  const schedule = vi.spyOn(s.restAdapter, 'schedule');
  await s.training.updateSet(set.id, { weightKg: 10, reps: 10 });
  await s.training.completeSet(set.id, true);
  await s.restNotifications.reconcile();
  expect(permission).not.toHaveBeenCalled();
  await s.restNotifications.enable();
  expect(permission.mock.calls.some(([request]) => request)).toBe(true);
  expect(s.scheduledRest.size).toBe(1);
  const first = [...s.scheduledRest.keys()][0]!;
  expect(await s.restNotifications.shouldPresent(first)).toBe(true);
  s.scheduledRest.set('unrelated', {
    id: 'unrelated',
    deadline: s.clock.value,
    title: '',
    body: '',
  });
  await s.restNotifications.reconcile();
  expect(schedule).toHaveBeenCalledTimes(1);
  await s.restTimer.command({
    requestId: randomUUID(),
    workoutId: workout.id,
    action: { type: 'ADJUST', seconds: 15 },
  });
  await s.restNotifications.reconcile();
  expect(s.scheduledRest.has(first)).toBe(false);
  expect(await s.restNotifications.shouldPresent(first)).toBe(false);
  expect(s.scheduledRest.has('unrelated')).toBe(true);
  expect(s.restNotifications.getSnapshot()).toBe('scheduled');
  s.clock.value = '2026-09-05T12:05:00.000Z';
  await s.restNotifications.reconcile();
  expect([...s.scheduledRest.keys()]).toEqual(['unrelated']);
  expect(s.restNotifications.getSnapshot()).toBe('ready');
  expect(schedule).toHaveBeenCalledTimes(2);
});
it('handles denied permission, revoked permission, native failures and a lost scheduling acknowledgement', async () => {
  const workout = await s.training.start('Rest');
  await s.restTimer.command({
    requestId: randomUUID(),
    workoutId: workout.id,
    action: { type: 'START', seconds: 90 },
  });
  s.notificationPermission.granted = false;
  await s.restNotifications.enable();
  expect(s.restNotifications.getSnapshot()).toBe('denied');
  expect(s.scheduledRest.size).toBe(0);
  s.notificationPermission.granted = true;
  const original = s.restAdapter.schedule;
  const schedule = vi
    .spyOn(s.restAdapter, 'schedule')
    .mockImplementationOnce(async (n) => {
      await original(n);
      throw new Error('LOST_ACK');
    });
  await s.restNotifications.reconcile();
  expect(s.restNotifications.getSnapshot()).toBe('error');
  await s.restNotifications.reconcile();
  expect(s.restNotifications.getSnapshot()).toBe('scheduled');
  expect(schedule).toHaveBeenCalledTimes(1);
  s.notificationPermission.granted = false;
  await s.restNotifications.reconcile();
  expect(s.scheduledRest.size).toBe(0);
  expect(s.restNotifications.getSnapshot()).toBe('denied');
  await s.restNotifications.disable();
  expect(s.restNotifications.getSnapshot()).toBe('off');
});
it('reacts only to committed writes and cancels the old notification after a concurrent finish during scheduling', async () => {
  const observed = observeDatabase(s.db);
  const repo = new EntityRepository(observed.db, s.ownerId, s.repo.runtime);
  const training = new TrainingService(repo);
  const notifications = new RestNotifications(repo, s.restAdapter, () => 'en');
  const stop = observed.subscribe(() => {
    void notifications.reconcile();
  });
  try {
    const workout = await training.start('Rest');
    await new RestTimerService(repo).command({
      requestId: randomUUID(),
      workoutId: workout.id,
      action: { type: 'START', seconds: 60 },
    });
    let release!: () => void;
    const wait = new Promise<void>((resolve) => {
      release = resolve;
    });
    const original = s.restAdapter.schedule;
    let started!: () => void;
    const began = new Promise<void>((resolve) => {
      started = resolve;
    });
    vi.spyOn(s.restAdapter, 'schedule').mockImplementationOnce(
      async (notification) => {
        started();
        await wait;
        await original(notification);
      },
    );
    const enabling = notifications.enable();
    await began;
    await training.finish(workout.id);
    release();
    await enabling;
    await notifications.reconcile();
    expect(s.scheduledRest.size).toBe(0);
    const spy = vi.spyOn(s.restAdapter, 'scheduled');
    await observed.db.transaction((tx) => tx.first('SELECT * FROM workouts'));
    await expect(
      observed.db.transaction(async (tx) => {
        await tx.run(
          "INSERT INTO local_settings(key,value) VALUES ('rollback','x')",
        );
        throw new Error('ROLLBACK');
      }),
    ).rejects.toThrow('ROLLBACK');
    expect(spy).not.toHaveBeenCalled();
  } finally {
    stop();
    await notifications.reconcile();
  }
});
it('restores from SQLite after restart, reconstructs a missing OS request and never extends an expired rest', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'gymtrack-rest-'));
  let disk: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    const path = join(directory, 'data.db');
    disk = await setup(path, s.ownerId);
    const workout = await disk.training.start('Rest');
    const request = {
      requestId: randomUUID(),
      workoutId: workout.id,
      action: { type: 'START' as const, seconds: 120 },
    };
    await disk.restTimer.command(request);
    await disk.restNotifications.enable();
    disk.close();
    disk = undefined;
    disk = await setup(path, s.ownerId);
    disk.clock.value = '2026-09-05T12:01:00.000Z';
    await disk.restNotifications.reconcile();
    expect(disk.scheduledRest.size).toBe(1);
    expect([...disk.scheduledRest.values()][0]!.deadline).toBe(
      '2026-09-05T12:02:00.000Z',
    );
    expect([...disk.scheduledRest.keys()][0]).toContain(restNotificationPrefix);
    await disk.restTimer.command(request);
    disk.clock.value = '2026-09-05T13:00:00.000Z';
    expect(
      remainingSeconds(
        (await disk.training.state()).active!.restEndsAt,
        disk.clock.value,
      ),
    ).toBe(0);
    await disk.restNotifications.reconcile();
    expect(disk.scheduledRest.size).toBe(0);
  } finally {
    disk?.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
