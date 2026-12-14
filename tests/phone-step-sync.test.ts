import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EntityRepository } from '../src/repositories/entities';
import { upsertGarminSteps } from '../src/services/garminSteps';
import {
  PhoneStepSync,
  type PhonePlatform,
  type PhoneStepsBridge,
} from '../src/services/phoneStepSync';
import { setup } from './helpers/database';

const today = '2026-01-03';
const yesterday = '2026-01-02';
const sample = (steps: number, diaryDate = today) => ({ diaryDate, steps });
const getAvailability = vi.fn<PhoneStepsBridge['getAvailability']>();
const requestAccess = vi.fn<PhoneStepsBridge['requestAccess']>();
const readSteps = vi.fn<PhoneStepsBridge['readSteps']>();
const bridge = { getAvailability, requestAccess, readSteps };
const ios: PhonePlatform = { source: 'APPLE_HEALTH', expoGo: false, bridge };
const android: PhonePlatform = {
  source: 'HEALTH_CONNECT',
  expoGo: false,
  bridge,
};

describe('device step synchronization', () => {
  let system: Awaited<ReturnType<typeof setup>>;
  let sync: PhoneStepSync;
  let now: Date;
  let current: boolean;
  const createSync = (platform = ios, repo = system.repo) =>
    new PhoneStepSync(
      repo,
      platform,
      () => current,
      () => now,
    );
  const advance = (ms: number) => {
    now = new Date(now.getTime() + ms);
    system.clock.value = now.toISOString();
  };
  beforeEach(async () => {
    system = await setup();
    current = true;
    now = new Date(2026, 0, 3, 12);
    advance(0);
    getAvailability.mockReset().mockResolvedValue('available');
    requestAccess.mockReset().mockResolvedValue(true);
    readSteps.mockReset().mockResolvedValue([sample(3210)]);
    sync = createSync();
  });
  afterEach(async () => {
    await sync.dispose();
    system.close();
    vi.restoreAllMocks();
  });

  it('only reads after opt-in and restores consent only for this account and platform', async () => {
    await sync.sync(true);
    await sync.sync();
    expect(getAvailability).not.toHaveBeenCalled();
    expect(requestAccess).not.toHaveBeenCalled();
    expect(readSteps).not.toHaveBeenCalled();
    await sync.connect();
    expect(readSteps).toHaveBeenLastCalledWith('2025-12-05', today);
    expect(sync.getSnapshot()).toMatchObject({
      connected: true,
      busy: false,
      lastSyncAt: now.toISOString(),
      day: { date: today, steps: 3210, excluded: false, missing: false },
    });
    const other = new EntityRepository(
      system.db,
      randomUUID(),
      system.repo.runtime,
    );
    const secondAccount = createSync(ios, other);
    const secondPlatform = createSync(android);
    try {
      await secondAccount.sync(true);
      await secondPlatform.sync(true);
      expect(secondAccount.getSnapshot().connected).toBe(false);
      expect(secondPlatform.getSnapshot().connected).toBe(false);
      expect(await other.list('step_entries')).toHaveLength(0);
      expect(readSteps).toHaveBeenCalledOnce();
    } finally {
      await secondAccount.dispose();
      await secondPlatform.dispose();
    }

    await sync.dispose();
    sync = createSync();
    await sync.sync(true);
    expect(sync.getSnapshot().connected).toBe(true);
    expect(requestAccess).toHaveBeenCalledOnce();
    expect(readSteps).toHaveBeenCalledTimes(2);
    await sync.disconnect();
    await sync.dispose();
    sync = createSync();
    await sync.sync(true);
    expect(sync.getSnapshot().connected).toBe(false);
    expect(readSteps).toHaveBeenCalledTimes(2);
    expect(await system.healthProgress.listDaySteps(today)).toMatchObject([
      { steps: 3210 },
    ]);
  });

  it.each([true, false])(
    'skips an absent bridge (Expo Go = %s)',
    async (expoGo) => {
      await sync.dispose();
      sync = createSync({ ...ios, expoGo, bridge: null });
      await sync.connect();
      await sync.sync(true);
      expect(sync.getSnapshot()).toMatchObject({
        connected: false,
        busy: false,
      });
      expect(readSteps).not.toHaveBeenCalled();
      expect(await system.repo.list('step_entries')).toHaveLength(0);
    },
  );

  it.each([
    ['unavailable', 'UNAVAILABLE'],
    ['update', 'UPDATE'],
  ] as const)(
    'reports %s without requesting access or reading any steps',
    async (availability, error) => {
      await sync.dispose();
      sync = createSync(android);
      getAvailability.mockResolvedValue(availability);
      await sync.connect();
      expect(sync.getSnapshot()).toMatchObject({
        connected: false,
        busy: false,
        error,
      });
      expect(requestAccess).not.toHaveBeenCalled();
      expect(readSteps).not.toHaveBeenCalled();
    },
  );

  it('rolls back step entries if local opt-in storage fails', async () => {
    await system.db
      .exec(`CREATE TRIGGER reject_opt_in BEFORE INSERT ON local_settings
      WHEN NEW.key LIKE 'orbit.steps.%'
      BEGIN SELECT RAISE(ABORT, 'no opt-in storage'); END;`);
    await sync.connect();
    expect(sync.getSnapshot()).toMatchObject({
      connected: false,
      error: 'STORAGE',
    });
    expect(await system.repo.list('step_entries')).toEqual([]);
  });

  it('does not remember denied Android permission or prompt again during automatic sync', async () => {
    await sync.dispose();
    sync = createSync(android);
    requestAccess.mockResolvedValue(false);
    await sync.connect();
    expect(sync.getSnapshot()).toMatchObject({
      connected: false,
      error: 'AUTH',
    });
    await sync.dispose();
    sync = createSync(android);
    await sync.sync(true);
    expect(requestAccess).toHaveBeenCalledOnce();
    expect(readSteps).not.toHaveBeenCalled();
    expect(sync.getSnapshot().connected).toBe(false);
  });

  it('treats a completed iOS request with no readable samples as missing and never fabricates a zero', async () => {
    const health = system.healthProgress;
    await health.logSteps(sample(10000));
    await upsertGarminSteps(system.repo, [sample(7612)]);
    readSteps.mockResolvedValueOnce([]);
    await sync.connect();
    expect(sync.getSnapshot().day).toMatchObject({
      date: today,
      missing: true,
      excluded: false,
    });
    expect(sync.getSnapshot().day?.steps).toBeUndefined();
    expect((await health.getDayActivitySummary(today)).totalSteps).toBe(7612);
    readSteps.mockResolvedValueOnce([sample(0), sample(8142, yesterday)]);
    await sync.sync();
    expect(sync.getSnapshot().day).toMatchObject({ steps: 0, missing: false });
    // P1-16: a 0-step phone reading must NEVER overwrite existing positive steps (Garmin/manual)
    expect((await health.getDayActivitySummary(today)).totalSteps).toBe(7612);
    expect((await health.getDayActivitySummary(yesterday)).totalSteps).toBe(
      8142,
    );
    readSteps.mockResolvedValueOnce([]);
    await sync.sync();
    expect(sync.getSnapshot().day).toMatchObject({ steps: 0, missing: true });
    expect(await health.listDaySteps(today)).toHaveLength(3);
    expect(requestAccess).toHaveBeenCalledOnce();
  });

  it('prioritizes the Health Connect total over manual and Garmin, and honors deletion until explicit restoration', async () => {
    await sync.dispose();
    sync = createSync(android);
    const health = system.healthProgress;
    await health.logSteps(sample(10000));
    await upsertGarminSteps(system.repo, [sample(8214)]);
    await sync.connect();
    const day = await health.getDayActivitySummary(today);
    expect(day).toMatchObject({
      totalSteps: 3210,
      phoneSource: 'HEALTH_CONNECT',
    });
    await health.deleteStepEntry(day.phoneStepsId!);
    await sync.sync();
    expect(sync.getSnapshot().day).toMatchObject({ excluded: true });
    expect((await health.getDayActivitySummary(today)).totalSteps).toBe(8214);
    await sync.restoreToday(today);
    expect(sync.getSnapshot().day).toMatchObject({
      excluded: false,
      steps: 3210,
    });
    expect((await health.getDayActivitySummary(today)).totalSteps).toBe(3210);
    expect(await health.listDaySteps(today)).toHaveLength(3);
  });

  it('throttles foreground refresh but allows manual sync and a new local day', async () => {
    now = new Date(2026, 0, 3, 23, 55);
    await sync.connect();
    advance(60000);
    await sync.sync(true);
    expect(readSteps).toHaveBeenCalledOnce();
    expect(sync.nextSyncDelay()).toBe(14 * 60000);
    await sync.sync();
    expect(readSteps).toHaveBeenCalledTimes(2);
    advance(4 * 60000);
    expect(sync.nextSyncDelay()).toBe(0);
    readSteps.mockResolvedValueOnce([sample(13, '2026-01-04')]);
    await sync.sync(true);
    expect(readSteps).toHaveBeenLastCalledWith('2025-12-06', '2026-01-04');
    expect(sync.getSnapshot().day).toMatchObject({
      date: '2026-01-04',
      steps: 13,
    });
  });

  it('ignores a permission result arriving after disconnect', async () => {
    const consent = Promise.withResolvers<boolean>();
    requestAccess.mockReturnValueOnce(consent.promise);
    const pending = sync.connect();
    await vi.waitFor(() => expect(requestAccess).toHaveBeenCalledOnce());
    await sync.disconnect();
    consent.resolve(true);
    await pending;
    expect(readSteps).not.toHaveBeenCalled();
    expect(sync.getSnapshot()).toMatchObject({ connected: false, busy: false });
  });

  it.each(['disconnect', 'dispose', 'switch'])(
    'drops late readings after %s and prevents concurrent imports',
    async (action) => {
      const result =
        Promise.withResolvers<
          Awaited<ReturnType<PhoneStepsBridge['readSteps']>>
        >();
      readSteps.mockReturnValueOnce(result.promise);
      const pending = sync.connect();
      await vi.waitFor(() => expect(readSteps).toHaveBeenCalledOnce());
      await sync.connect();
      await sync.sync();
      expect(readSteps).toHaveBeenCalledOnce();
      if (action === 'disconnect') await sync.disconnect();
      else if (action === 'dispose') await sync.dispose();
      else current = false;
      result.resolve([sample(9123)]);
      await pending;
      expect(await system.repo.list('step_entries')).toHaveLength(0);
      await sync.dispose();
      current = true;
      sync = createSync();
      await sync.sync(true);
      expect(sync.getSnapshot().connected).toBe(false);
      expect(readSteps).toHaveBeenCalledOnce();
    },
  );

  it.each([
    ['ERR_STEPS_PERMISSION', 'AUTH'],
    ['ERR_STEPS_UNAVAILABLE', 'UNAVAILABLE'],
    ['UNEXPECTED', 'READ'],
  ] as const)(
    'reports only a safe code for a native %s failure and preserves prior good values',
    async (code, error) => {
      await sync.connect();
      const lastSyncAt = now.toISOString();
      advance(16 * 60000);
      readSteps.mockRejectedValueOnce(
        Object.assign(new Error('private-native-details'), { code }),
      );
      await sync.sync(true);
      expect(sync.getSnapshot()).toMatchObject({
        busy: false,
        error,
        day: { steps: 3210 },
        lastSyncAt,
      });
      expect(JSON.stringify(sync.getSnapshot())).not.toContain(
        'private-native-details',
      );
      expect(requestAccess).toHaveBeenCalledOnce();
      expect(await system.healthProgress.listDaySteps(today)).toMatchObject([
        { steps: 3210 },
      ]);
    },
  );

  it('rejects duplicate and out-of-window days before partial imports', async () => {
    for (const invalid of [
      sample(7, today),
      sample(4, '2025-12-04'),
      sample(90, '2026-01-04'),
    ]) {
      readSteps.mockResolvedValueOnce([sample(3210), invalid]);
      await sync.connect();
      expect(sync.getSnapshot()).toMatchObject({
        connected: false,
        error: 'READ',
      });
    }
    expect(await system.repo.list('step_entries')).toHaveLength(0);
  });

  it('does not persist consent after a failed local write', async () => {
    await system.db
      .exec(`CREATE TRIGGER reject_phone_data BEFORE INSERT ON step_entries
      BEGIN SELECT RAISE(ABORT, 'sensitive-storage-detail'); END;`);
    await sync.connect();
    expect(sync.getSnapshot()).toMatchObject({
      connected: false,
      busy: false,
      error: 'STORAGE',
    });
    expect(JSON.stringify(sync.getSnapshot())).not.toContain(
      'sensitive-storage-detail',
    );
    await sync.dispose();
    sync = createSync();
    await sync.sync(true);
    expect(readSteps).toHaveBeenCalledOnce();
    expect(await system.repo.list('step_entries')).toHaveLength(0);
  });
});
