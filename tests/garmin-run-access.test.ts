import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as garmin from '../src/providers/garminPersonal';
import { createMemorySessionStore } from '../src/providers/supabaseAuth';
import { GarminSync } from '../src/services/garminSync';
import { setup } from './helpers/database';

const key = 'fixture-personal-secret';
const summary: garmin.GarminRunSummary = {
  id: '12345',
  title: 'Sortie du matin',
  date: '2026-01-02',
  startedAt: '2026-01-02T09:00:00.000Z',
  meters: 5000,
  seconds: 1800,
};
const file = Uint8Array.of(0x50, 0x4b, 3, 4);

describe('Personal Garmin running access', () => {
  let system: Awaited<ReturnType<typeof setup>>;
  let store: ReturnType<typeof createMemorySessionStore>;
  let sync: GarminSync;
  let current: boolean;

  beforeEach(async () => {
    system = await setup();
    store = createMemorySessionStore();
    current = true;
    sync = new GarminSync(
      system.repo,
      store,
      () => current,
      async () => [],
      () => new Date(2026, 0, 3, 0, 1),
    );
    vi.spyOn(garmin, 'fetchGarminRunList').mockResolvedValue([summary]);
    vi.spyOn(garmin, 'fetchGarminRunFile').mockResolvedValue(file);
  });

  afterEach(async () => {
    await sync.dispose();
    system.close();
    vi.restoreAllMocks();
  });

  it('refuses both operations before linking without reading the key or contacting Garmin', async () => {
    const stored = vi.spyOn(store, 'getItem');
    await expect(sync.listRuns()).rejects.toMatchObject({ code: 'AUTH' });
    await expect(sync.downloadRun(summary.id)).rejects.toMatchObject({
      code: 'AUTH',
    });
    expect(stored).not.toHaveBeenCalled();
    expect(garmin.fetchGarminRunList).not.toHaveBeenCalled();
    expect(garmin.fetchGarminRunFile).not.toHaveBeenCalled();
  });

  it('only reads runs on demand, scopes the query to seven local dates and keeps the key private', async () => {
    const snapshots: string[] = [];
    sync.subscribe(() => snapshots.push(JSON.stringify(sync.getSnapshot())));
    await sync.connect(key);
    await sync.sync();
    expect(garmin.fetchGarminRunList).not.toHaveBeenCalled();
    expect(garmin.fetchGarminRunFile).not.toHaveBeenCalled();
    const status = sync.getSnapshot();
    expect(status.connected).toBe(true);
    await expect(sync.listRuns()).resolves.toStrictEqual([summary]);
    expect(garmin.fetchGarminRunList).toHaveBeenCalledExactlyOnceWith(
      key,
      '2025-12-28',
      '2026-01-03',
    );
    expect(garmin.fetchGarminRunFile).not.toHaveBeenCalled();
    await expect(sync.downloadRun(summary.id)).resolves.toEqual(file);
    expect(garmin.fetchGarminRunFile).toHaveBeenCalledExactlyOnceWith(
      key,
      summary.id,
    );
    expect(sync.getSnapshot()).toBe(status);
    expect(JSON.stringify(status)).not.toContain(key);
    expect(snapshots.join('')).not.toContain(key);
    expect(await system.repo.list('activity_entries')).toHaveLength(0);
  });

  it.each(['disconnect and relink', 'account switch', 'disposal'])(
    'discards both in-flight results after %s',
    async (change) => {
      await sync.connect(key);
      const listing = Promise.withResolvers<garmin.GarminRunSummary[]>();
      const download = Promise.withResolvers<Uint8Array>();
      vi.mocked(garmin.fetchGarminRunList).mockReturnValueOnce(listing.promise);
      vi.mocked(garmin.fetchGarminRunFile).mockReturnValueOnce(
        download.promise,
      );
      const pendingList = sync.listRuns();
      const pendingFile = sync.downloadRun(summary.id);
      await vi.waitFor(() => {
        expect(garmin.fetchGarminRunList).toHaveBeenCalledOnce();
        expect(garmin.fetchGarminRunFile).toHaveBeenCalledOnce();
      });
      if (change === 'disconnect and relink') {
        await sync.disconnect();
        await sync.connect('another-fixture-secret');
      } else if (change === 'account switch') current = false;
      else await sync.dispose();
      listing.resolve([summary]);
      download.resolve(file);
      await Promise.all([
        expect(pendingList).rejects.toMatchObject({ code: 'AUTH' }),
        expect(pendingFile).rejects.toMatchObject({ code: 'AUTH' }),
      ]);
    },
  );

  it('checks the account again after awaiting secure storage', async () => {
    await sync.connect(key);
    const pending = sync.listRuns();
    current = false;
    await expect(pending).rejects.toMatchObject({ code: 'AUTH' });
    expect(garmin.fetchGarminRunList).not.toHaveBeenCalled();
  });

  it('does not forward missing or corrupt credentials and hides storage errors', async () => {
    await sync.connect(key);
    vi.spyOn(store, 'getItem')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce('{bad json')
      .mockRejectedValueOnce(new Error(key));
    for (let i = 0; i < 3; i++)
      await expect(sync.downloadRun(summary.id)).rejects.toMatchObject({
        code: 'AUTH',
        message: 'AUTH',
      });
    expect(garmin.fetchGarminRunFile).not.toHaveBeenCalled();
  });
});
