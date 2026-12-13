import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GarminPersonalError,
  type fetchGarminPersonalSteps,
} from '../src/providers/garminPersonal';
import { createMemorySessionStore } from '../src/providers/supabaseAuth';
import { EntityRepository } from '../src/repositories/entities';
import { GARMIN_SYNC_INTERVAL, GarminSync } from '../src/services/garminSync';
import { setup } from './helpers/database';

const today = '2026-01-03';
const yesterday = '2026-01-02';
const sample = (steps: number, diaryDate = today) => ({ diaryDate, steps });
const fixtureKey = 'fixture-personal-secret';
const read = vi.fn<typeof fetchGarminPersonalSteps>();

describe('Garmin daily sync', () => {
  let system: Awaited<ReturnType<typeof setup>>;
  let store: ReturnType<typeof createMemorySessionStore>;
  let sync: GarminSync;
  let current: boolean;
  let now: Date;
  const createSync = (repo = system.repo) =>
    new GarminSync(
      repo,
      store,
      () => current,
      read,
      () => now,
    );
  const advance = (ms: number) => {
    now = new Date(now.getTime() + ms);
    system.clock.value = now.toISOString();
  };

  beforeEach(async () => {
    system = await setup();
    store = createMemorySessionStore();
    current = true;
    now = new Date(2026, 0, 3, 12, 0);
    advance(0);
    read.mockReset().mockResolvedValue([sample(100)]);
    sync = createSync();
  });
  afterEach(async () => {
    await sync.dispose();
    system.close();
    vi.restoreAllMocks();
  });

  it('only links on request and updates the seven local calendar dates across New Year', async () => {
    await sync.sync(true);
    expect(read).not.toHaveBeenCalled();
    const save = vi.spyOn(store, 'setItem');
    const listener = vi.fn();
    const unsubscribe = sync.subscribe(listener);
    read.mockResolvedValueOnce([sample(9072, yesterday), sample(0)]);
    const connecting = sync.connect(' ' + fixtureKey + ' ');
    expect(sync.getSnapshot()).toMatchObject({ connected: false, busy: true });
    expect(save).not.toHaveBeenCalled();
    await connecting;
    expect(read).toHaveBeenCalledWith(fixtureKey, '2025-12-28', today);
    expect(sync.getSnapshot()).toMatchObject({
      connected: true,
      busy: false,
      lastSyncAt: now.toISOString(),
      empty: false,
      today: { date: today, steps: 0, excluded: false },
    });
    expect(JSON.stringify(sync.getSnapshot())).not.toContain(fixtureKey);
    expect(save).toHaveBeenCalledOnce();
    expect(
      (await system.healthProgress.getDayActivitySummary(yesterday)).totalSteps,
    ).toBe(9072);
    expect(await system.healthProgress.listDaySteps(today)).toMatchObject([
      { source: 'GARMIN', steps: 0 },
    ]);
    expect(
      JSON.stringify(await system.repo.list('step_entries')),
    ).not.toContain(fixtureKey);
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    listener.mockClear();
    read.mockResolvedValueOnce([sample(9010, yesterday)]);
    await sync.sync();
    expect(sync.getSnapshot().empty).toBe(true);
    expect(listener).not.toHaveBeenCalled();
    expect(await system.healthProgress.listDaySteps(yesterday)).toMatchObject([
      { steps: 9010 },
    ]);
  });

  it('restores a valid secure link after SQLite restarts and throttles only automatic refreshes', async () => {
    const file = join(tmpdir(), 'orbit-garmin-' + randomUUID() + '.sqlite');
    let disk = await setup(file);
    let link = createSync(disk.repo);
    try {
      await link.connect(fixtureKey);
      const ownerId = disk.ownerId;
      await link.dispose();
      disk.close();
      disk = await setup(file, ownerId);
      link = createSync(disk.repo);
      advance(GARMIN_SYNC_INTERVAL - 1);
      await link.sync(true);
      expect(read).toHaveBeenCalledOnce();
      expect(link.getSnapshot()).toMatchObject({
        connected: true,
        busy: false,
        empty: false,
      });
      expect(
        (await disk.healthProgress.getDayActivitySummary(today)).totalSteps,
      ).toBe(100);
      advance(1);
      await link.sync(true);
      await link.sync(true);
      expect(read).toHaveBeenCalledTimes(2);
      read.mockResolvedValueOnce([sample(405)]);
      await link.sync();
      expect(read).toHaveBeenCalledTimes(3);
      expect(await disk.healthProgress.listDaySteps(today)).toMatchObject([
        { steps: 405 },
      ]);
    } finally {
      await link.dispose();
      disk.close();
      rmSync(file, { force: true });
    }
  });

  it('verifies the stored source and only restores a deleted day on explicit request', async () => {
    const health = system.healthProgress;
    await health.logSteps(sample(10000));
    read.mockResolvedValue([sample(3210), sample(1234, yesterday)]);
    await sync.connect(fixtureKey);
    expect(sync.getSnapshot().today).toEqual({
      date: today,
      steps: 3210,
      excluded: false,
    });
    for (const date of [today, yesterday]) {
      const { garminStepsId } = await health.getDayActivitySummary(date);
      await health.deleteStepEntry(garminStepsId!);
    }
    await sync.refreshToday();
    expect(sync.getSnapshot().today).toMatchObject({
      date: today,
      excluded: true,
    });
    await sync.sync();
    expect(sync.getSnapshot().today?.steps).toBeUndefined();
    expect((await health.getDayActivitySummary(today)).totalSteps).toBe(10000);
    await sync.restoreToday(today);
    expect(sync.getSnapshot().today).toEqual({
      date: today,
      steps: 3210,
      excluded: false,
    });
    expect((await health.getDayActivitySummary(today)).totalSteps).toBe(3210);
    expect((await health.getDayActivitySummary(yesterday)).totalSteps).toBe(0);
    expect(await health.listDaySteps(today)).toHaveLength(2);
    await sync.dispose();
    sync = createSync();
    await sync.sync(true);
    expect(sync.getSnapshot().today?.steps).toBe(3210);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('refreshes on local midnight even inside the cooldown', async () => {
    now = new Date(2026, 0, 3, 23, 59);
    await sync.connect(fixtureKey);
    advance(120_000);
    read.mockResolvedValueOnce([sample(8, '2026-01-04')]);
    await sync.sync(true);
    expect(read).toHaveBeenLastCalledWith(
      fixtureKey,
      '2025-12-29',
      '2026-01-04',
    );
    expect(sync.getSnapshot().empty).toBe(false);
  });

  it('keeps secure links and data isolated even when two accounts use the same device', async () => {
    await sync.connect(fixtureKey);
    const other = new EntityRepository(
      system.db,
      randomUUID(),
      system.repo.runtime,
    );
    const otherLink = createSync(other);
    try {
      await otherLink.sync(true);
      expect(read).toHaveBeenCalledOnce();
      expect(otherLink.getSnapshot().connected).toBe(false);
      read.mockResolvedValueOnce([sample(505)]);
      await otherLink.connect('other-fixture-key');
      expect(await other.list('step_entries')).toMatchObject([{ steps: 505 }]);
      await otherLink.disconnect();
      await sync.sync();
      expect(read).toHaveBeenLastCalledWith(fixtureKey, '2025-12-28', today);
      expect(await system.healthProgress.listDaySteps(today)).toMatchObject([
        { steps: 100 },
      ]);
    } finally {
      await otherLink.dispose();
    }
  });

  it('ignores a late result on disconnect, preserves history, and cannot reconnect on restart', async () => {
    const save = vi.spyOn(store, 'setItem');
    await sync.connect(fixtureKey);
    const storeKey = save.mock.calls[0]![0];
    const pending =
      Promise.withResolvers<
        Awaited<ReturnType<typeof fetchGarminPersonalSteps>>
      >();
    read.mockReturnValueOnce(pending.promise);
    const request = sync.sync();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await sync.sync();
    await sync.connect('ignored-while-busy');
    expect(read).toHaveBeenCalledTimes(2);
    await sync.disconnect();
    pending.resolve([sample(9000)]);
    await request;
    expect(await store.getItem(storeKey)).toBeNull();
    expect(sync.getSnapshot()).toMatchObject({ connected: false, busy: false });
    expect(await system.healthProgress.listDaySteps(today)).toMatchObject([
      { steps: 100 },
    ]);
    await sync.dispose();
    sync = createSync();
    await sync.sync(true);
    expect(read).toHaveBeenCalledTimes(2);
    expect(sync.getSnapshot().connected).toBe(false);
  });

  it.each(['inactive account', 'disposed service'])(
    'drops an in-flight link after %s',
    async (reason) => {
      const save = vi.spyOn(store, 'setItem');
      const pending =
        Promise.withResolvers<
          Awaited<ReturnType<typeof fetchGarminPersonalSteps>>
        >();
      read.mockReturnValueOnce(pending.promise);
      const request = sync.connect(fixtureKey);
      expect(read).toHaveBeenCalledOnce();
      if (reason === 'inactive account') current = false;
      else await sync.dispose();
      pending.resolve([sample(777)]);
      await request;
      expect(save).not.toHaveBeenCalled();
      expect(await system.healthProgress.listDaySteps(today)).toHaveLength(0);
      await sync.connect(fixtureKey);
      expect(read).toHaveBeenCalledOnce();
    },
  );

  it('never persists an invalid credential and reports only sanitized errors', async () => {
    const save = vi.spyOn(store, 'setItem');
    read.mockRejectedValueOnce(new GarminPersonalError('AUTH'));
    await sync.connect(fixtureKey);
    expect(sync.getSnapshot()).toMatchObject({
      connected: false,
      busy: false,
      error: 'AUTH',
    });
    expect(save).not.toHaveBeenCalled();
    expect(await system.repo.list('step_entries')).toHaveLength(0);
    vi.spyOn(store, 'getItem').mockRejectedValueOnce(new Error(fixtureKey));
    await sync.sync();
    expect(sync.getSnapshot()).toMatchObject({ busy: false, error: 'STORAGE' });
    expect(JSON.stringify(sync.getSnapshot())).not.toContain(fixtureKey);
  });

  it('preserves the prior last successful import on failure, throttles retries and allows an explicit retry', async () => {
    await sync.connect(fixtureKey);
    const lastSyncAt = now.toISOString();
    advance(GARMIN_SYNC_INTERVAL);
    read.mockRejectedValueOnce(new GarminPersonalError('LIMIT'));
    await sync.sync(true);
    expect(sync.getSnapshot()).toMatchObject({
      connected: true,
      busy: false,
      lastSyncAt,
      error: 'LIMIT',
    });
    await sync.sync(true);
    expect(read).toHaveBeenCalledTimes(2);
    await sync.sync();
    expect(read).toHaveBeenCalledTimes(3);
    expect(sync.getSnapshot().error).toBeUndefined();
    expect(sync.getSnapshot().lastSyncAt).toBe(now.toISOString());
  });
});
