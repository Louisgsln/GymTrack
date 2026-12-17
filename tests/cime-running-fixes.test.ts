import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import React from 'react';
import {
  Encoder,
  Profile,
  Utils,
  type FileIdMesg,
  type SessionMesg,
} from '@garmin/fitsdk';
import MapView, { Polyline } from 'react-native-maps';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decodeGarminRun } from '../src/features/running/garminActivity';
import { RunPaceChart } from '../src/features/running/RunCharts';
import { RunGps } from '../src/features/running/RunGps';
import * as gps from '../src/features/running/runLocation';
import { RunLogSheet } from '../src/features/running/RunLogSheet';
import { RunMap } from '../src/features/running/RunMap';
import { preset } from '../src/features/running/runPlan';
import { RunTimer } from '../src/features/running/RunTimer';
import {
  addFix,
  appendFix,
  cloneTrack,
  emptyTrack,
  type RunFix,
  type RunTrack,
} from '../src/features/running/runTrack';
import { fetchGarminRunList } from '../src/providers/garminPersonal';
import { importGarminRun } from '../src/services/garminRunImport';
import {
  PHONE_STEP_SYNC_WINDOW_DAYS,
  PhoneStepSync,
  type PhoneStepsBridge,
} from '../src/services/phoneStepSync';
import { upsertPhoneSteps } from '../src/services/phoneSteps';
import { readRunRecord } from '../src/services/runRecord';
import { setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

const nativeMocks = vi.hoisted(() => ({
  alert: vi.fn(),
  vibrate: vi.fn(),
  openSettings: vi.fn(async () => {}),
  permission: vi.fn(),
  background: vi.fn(),
  requestBg: vi.fn(),
  services: vi.fn(),
  watch: vi.fn(),
  defineTask: vi.fn(),
  startUpdates: vi.fn(),
  stopUpdates: vi.fn(),
  removeWatch: vi.fn(),
}));

vi.mock('expo', () => ({ isRunningInExpoGo: () => false }));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  Text: 'Text',
  TextInput: 'TextInput',
  View: 'View',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {} },
  useColorScheme: () => 'dark',
  Alert: { alert: nativeMocks.alert },
  Linking: { openSettings: nativeMocks.openSettings },
  Vibration: { vibrate: nativeMocks.vibrate },
  BackHandler: {
    addEventListener: () => ({ remove: () => {} }),
  },
  AppState: {
    addEventListener: () => ({ remove: () => {} }),
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
vi.mock('expo-task-manager', () => ({
  defineTask: nativeMocks.defineTask,
  isAvailableAsync: async () => true,
}));
vi.mock('expo-location', () => ({
  Accuracy: { BestForNavigation: 6 },
  ActivityType: { Fitness: 3 },
  requestForegroundPermissionsAsync: nativeMocks.permission,
  requestBackgroundPermissionsAsync: nativeMocks.requestBg,
  getBackgroundPermissionsAsync: nativeMocks.background,
  hasServicesEnabledAsync: nativeMocks.services,
  watchPositionAsync: nativeMocks.watch,
  startLocationUpdatesAsync: nativeMocks.startUpdates,
  hasStartedLocationUpdatesAsync: async () => true,
  stopLocationUpdatesAsync: nativeMocks.stopUpdates,
}));

const backgroundTask = nativeMocks.defineTask.mock.calls[0]?.[1] as
  | ((event: {
      data?: { locations?: unknown[] };
      error?: unknown;
    }) => Promise<void>)
  | undefined;

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  nativeMocks.alert.mockReset();
  nativeMocks.vibrate.mockReset();
  nativeMocks.openSettings.mockReset().mockResolvedValue(undefined);
  nativeMocks.permission.mockReset().mockResolvedValue({ granted: true });
  nativeMocks.background.mockReset().mockResolvedValue({ granted: true });
  nativeMocks.requestBg.mockReset().mockResolvedValue({ granted: true });
  nativeMocks.services.mockReset().mockResolvedValue(true);
  nativeMocks.watch
    .mockReset()
    .mockResolvedValue({ remove: nativeMocks.removeWatch });
  nativeMocks.startUpdates.mockReset().mockResolvedValue(undefined);
  nativeMocks.stopUpdates.mockReset().mockResolvedValue(undefined);
  nativeMocks.removeWatch.mockReset();
});

afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount());
    root = undefined;
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('RN-1 & RN-6: native step sync modules', () => {
  it('RN-1: iOS OrbitStepsModule allows the full 30-day PHONE_STEP_SYNC_WINDOW_DAYS range', () => {
    const swiftPath = resolve(
      process.cwd(),
      'modules/orbit-steps/ios/OrbitStepsModule.swift',
    );
    const source = readFileSync(swiftPath, 'utf8');
    expect(PHONE_STEP_SYNC_WINDOW_DAYS).toBe(30);
    expect(source).toContain('(0..<30).contains(distance)');
    expect(source).not.toContain('(0..<7).contains(distance)');
  });

  it('RN-6: Android OrbitStepsModule routes API 28-33 to LegacyHealthConnectSteps and reports unavailable on API < 28', () => {
    const ktPath = resolve(
      process.cwd(),
      'modules/orbit-steps/android/src/main/java/app/orbit/steps/OrbitStepsModule.kt',
    );
    const source = readFileSync(ktPath, 'utf8');
    expect(source).toContain('Build.VERSION.SDK_INT < 28 -> "unavailable"');
    expect(source).toContain(
      'Build.VERSION.SDK_INT <= 33 -> LegacyHealthConnectSteps.sdkStatus(context)',
    );
    expect(source).not.toContain('isLegacyHealthConnectInstalled');
    expect(source).toContain('readStepsInChunks(startDate, endDate)');
    expect(source).toContain('LegacyHealthConnectSteps.read(');
  });
});

describe('RN-3: background GPS recovery after transient error', () => {
  it('restores background mode when fixes resume after a transient background task error', async () => {
    expect(backgroundTask).toBeTypeOf('function');
    const onMode = vi.fn();
    const onFixes = vi.fn();
    const stop = gps.watchRun({ locale: 'en', onMode, onFixes });
    await new Promise((r) => setTimeout(r, 0));
    expect(onMode).toHaveBeenLastCalledWith('background');

    await backgroundTask!({ error: new Error('kCLErrorLocationUnknown') });
    expect(onMode).toHaveBeenLastCalledWith('unavailable');

    await backgroundTask!({
      data: {
        locations: [
          {
            timestamp: 10_000,
            coords: {
              latitude: 48.85,
              longitude: 2.35,
              accuracy: 4,
              altitude: null,
              altitudeAccuracy: null,
            },
          },
        ],
      },
    });
    expect(onMode).toHaveBeenLastCalledWith('background');
    expect(onFixes).toHaveBeenCalledOnce();
    stop();
    await new Promise((r) => setTimeout(r, 0));
  });
});

describe('RN-4: RunPaceChart stationary outlier handling', () => {
  it('never renders a dash tick or out-of-bounds y coordinate when a run includes a brief unpaused stop', async () => {
    // 5:00/km running followed by a 25s stoplight wait moving only 2m (~12,500 s/km)
    const track: RunTrack = {
      meters: 1002,
      gain: 0,
      points: [
        { latitude: 48.85, longitude: 2.35, elapsedMs: 0, meters: 0 },
        { latitude: 48.855, longitude: 2.35, elapsedMs: 150_000, meters: 500 },
        { latitude: 48.859, longitude: 2.35, elapsedMs: 300_000, meters: 1000 },
        {
          latitude: 48.85902,
          longitude: 2.35,
          elapsedMs: 325_000,
          meters: 1002,
        },
      ],
    };
    await act(async () => {
      root = create(
        React.createElement(RunPaceChart, {
          track,
          elapsedSeconds: 325,
          locale: 'en',
          unit: 'km',
        }),
      );
    });
    const text = renderedText(root!.root);
    expect(text).not.toContain('—');
    const pathD: string = root!.root.findByProps({
      testID: 'run-pace-line',
    }).props.d;
    expect(pathD).not.toMatch(/NaN|Infinity/);
    const ys = [...pathD.matchAll(/[ML][\d.-]+\s+([\d.-]+)/g)].map((m) =>
      Number(m[1]),
    );
    expect(ys.length).toBeGreaterThan(2);
    for (const y of ys) {
      expect(y).toBeGreaterThanOrEqual(9);
      expect(y).toBeLessThanOrEqual(103);
    }
  });
});

describe('RN-5: PhoneStepSync.refreshToday on a new day', () => {
  it('sets missing: false when today has a live row on a new local day', async () => {
    const system = await setup();
    let now = new Date(2026, 0, 3, 12);
    const bridge: PhoneStepsBridge = {
      getAvailability: vi.fn(async () => 'available' as const),
      requestAccess: vi.fn(async () => true),
      readSteps: vi.fn(async () => [{ diaryDate: '2026-01-03', steps: 4200 }]),
    };
    const sync = new PhoneStepSync(
      system.repo,
      { source: 'APPLE_HEALTH', expoGo: false, bridge },
      () => true,
      () => now,
    );
    try {
      await sync.connect();
      expect(sync.getSnapshot().day).toMatchObject({
        date: '2026-01-03',
        steps: 4200,
        missing: false,
      });

      // Advance to the next local day where SQLite already has live steps
      now = new Date(2026, 0, 4, 9);
      system.clock.value = now.toISOString();
      await upsertPhoneSteps(system.repo, 'APPLE_HEALTH', [
        { diaryDate: '2026-01-04', steps: 1850 },
      ]);
      await sync.refreshToday();

      expect(sync.getSnapshot().day).toEqual({
        date: '2026-01-04',
        steps: 1850,
        excluded: false,
        missing: false,
      });
    } finally {
      await sync.dispose();
      system.close();
    }
  });
});

describe('RN-7: RunLogSheet unit switch preserves GPS distance & route', () => {
  it('keeps unedited distance synced when unit resolves from km to mi without inflating meters or dropping track', async () => {
    const track: RunTrack = {
      meters: 5000,
      gain: 25,
      points: [
        { latitude: 48.85, longitude: 2.35, elapsedMs: 0, meters: 0 },
        {
          latitude: 48.895,
          longitude: 2.35,
          elapsedMs: 1500_000,
          meters: 5000,
        },
      ],
    };
    const onSave = vi.fn(async () => {});
    const onClose = vi.fn();
    await act(async () => {
      root = create(
        React.createElement(RunLogSheet, {
          today: '2026-12-14',
          locale: 'en',
          unit: 'km',
          elapsed: 1500,
          track,
          onSave,
          onClose,
        }),
      );
    });
    // Profile resolves to imperial miles after mount
    await act(async () => {
      root!.update(
        React.createElement(RunLogSheet, {
          today: '2026-12-14',
          locale: 'en',
          unit: 'mi',
          elapsed: 1500,
          track,
          onSave,
          onClose,
        }),
      );
    });
    await act(async () => {
      await root!.root.findByProps({ testID: 'run-log-save' }).props.onPress();
    });
    expect(onSave).toHaveBeenCalledExactlyOnceWith({
      date: '2026-12-14',
      title: 'Run',
      seconds: 1500,
      meters: 5000,
      track,
    });
  });
});

describe('RN-8: importGarminRun deduplicates across ISO timezone offsets', () => {
  it('matches same UTC second across offsets and does not collide on same local prefix in different timezone', async () => {
    const system = await setup();
    try {
      // Simulate a synced/HealthKit activity stored with a non-UTC offset (+02:00)
      const insertWithStartedAt = async (
        id: string,
        diaryDate: string,
        startedAt: string,
      ) => {
        const payload = JSON.stringify({
          id,
          ownerId: system.ownerId,
          revision: 1,
          createdAt: '2026-09-05T09:00:00.000Z',
          updatedAt: '2026-09-05T09:00:00.000Z',
          diaryDate,
          activityType: 'RUNNING',
          label: 'Morning Run',
          durationMinutes: 25,
          distanceMeters: 5000,
          caloriesEstimated: 300,
          source: 'APPLE_HEALTH',
          startedAt,
        });
        await system.db.run(
          'INSERT INTO activity_entries(id, owner_id, revision, payload, updated_at) VALUES (?,?,?,?,?)',
          [id, system.ownerId, 1, payload, '2026-09-05T09:00:00.000Z'],
        );
      };

      // 2026-09-05T01:00:00+02:00 is 2026-09-04T23:00:00Z — shares the 19-char prefix
      // with 2026-09-05T01:00:00.000Z, but is a different UTC instant so it must NOT
      // block importing 2026-09-05T01:00:00.000Z.
      await insertWithStartedAt(
        '00000000-0000-4000-8000-000000000801',
        '2026-09-04',
        '2026-09-05T01:00:00+02:00',
      );
      const imported = await importGarminRun(
        system.repo,
        {
          date: '2026-09-05',
          startedAt: '2026-09-05T01:00:00.000Z',
          seconds: 1500,
          meters: 5000,
        },
        { keepRoute: false, label: 'Garmin Run' },
      );
      expect(imported.status).toBe('imported');

      // 11:00:00+02:00 is 09:00:00Z — different 19-char prefix, same UTC second,
      // so importing 09:00:00.000Z MUST be detected as a duplicate.
      await insertWithStartedAt(
        '00000000-0000-4000-8000-000000000802',
        '2026-09-05',
        '2026-09-05T11:00:00+02:00',
      );
      const duplicate = await importGarminRun(
        system.repo,
        {
          date: '2026-09-05',
          startedAt: '2026-09-05T09:00:00.000Z',
          seconds: 1500,
          meters: 5000,
        },
        { keepRoute: false, label: 'Garmin Run 2' },
      );
      expect(duplicate).toEqual({ status: 'duplicate' });
    } finally {
      system.close();
    }
  });
});

describe('RN-9: RunTimer finish/skip before onReady and fresh clockRef', () => {
  it('does not count pre-onReady permission wait time when finishing early', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(100_000);
    vi.spyOn(gps, 'watchRun').mockReturnValue(vi.fn());
    const onFinish = vi.fn();
    await act(async () => {
      root = create(
        React.createElement(RunTimer, {
          locale: 'en',
          unit: 'km',
          onFinish,
          onDiscard: vi.fn(),
        }),
      );
    });
    // Wait 15 seconds while permission dialog is still open (onReady never fired)
    await act(async () => {
      vi.advanceTimersByTime(15_000);
    });
    await act(async () => {
      root!.root.findByProps({ accessibilityLabel: 'Finish' }).props.onPress();
    });
    expect(onFinish).toHaveBeenCalledExactlyOnceWith(0);
  });

  it('prevents a late onReady from resetting phase index after skip()', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    let control: Parameters<typeof gps.watchRun>[0] | undefined;
    vi.spyOn(gps, 'watchRun').mockImplementation((watch) => {
      control = watch;
      return vi.fn();
    });
    const plan = {
      ...preset('interval', 'en'),
      id: 'plan-rn9',
      date: '2026-12-14',
      warmup: 60,
      repeats: 2,
      target: { seconds: 120 },
      recovery: 30,
      cooldown: 0,
    };
    await act(async () => {
      root = create(
        React.createElement(RunTimer, {
          plan,
          locale: 'en',
          unit: 'km',
          onFinish: vi.fn(),
          onDiscard: vi.fn(),
        }),
      );
    });
    expect(renderedText(root!.root)).toContain('Warm-up');
    await act(async () => {
      root!.root
        .findByProps({ accessibilityLabel: 'Next step' })
        .props.onPress();
    });
    expect(renderedText(root!.root)).toContain('Rep 1/2');
    // Late permission resolution must not reset phase back to Warm-up
    await act(async () => {
      control?.onReady?.();
    });
    expect(renderedText(root!.root)).toContain('Rep 1/2');
  });
});

describe('RN-10: appendFix & cloneTrack keep pure addFix intact', () => {
  it('appends in O(1) while pure addFix never mutates input points', () => {
    const makeFix = (sec: number): RunFix => ({
      latitude: 0,
      longitude: ((sec * 4) / 6_371_000) * (180 / Math.PI),
      timestamp: 1_800_000_000_000 + sec * 1000,
      accuracy: 3,
      altitude: null,
      altitudeAccuracy: null,
    });
    const base = addFix(emptyTrack(), makeFix(0), 0, false);
    const pureNext = addFix(base, makeFix(1), 1000, false);
    expect(base.points).toHaveLength(1);
    expect(pureNext.points).toHaveLength(2);

    let live = emptyTrack();
    for (let s = 0; s < 10; s++) {
      live = appendFix(live, makeFix(s), s * 1000, false);
    }
    const snapshot = cloneTrack(live);
    live = appendFix(live, makeFix(10), 10_000, false);
    expect(snapshot.points).toHaveLength(10);
    expect(live.points).toHaveLength(11);
  });
});

describe('RN-11: RunMap Douglas-Peucker simplification for large tracks', () => {
  it('simplifies segments exceeding 500 points while preserving endpoints', async () => {
    const count = 2000;
    const points = Array.from({ length: count }, (_, i) => ({
      latitude: 48.85 + (i / count) * 0.05 + Math.sin(i / 200) * 0.002,
      longitude: 2.35 + (i / count) * 0.05,
      elapsedMs: i * 1000,
      meters: i * 4,
    }));
    const track: RunTrack = {
      meters: (count - 1) * 4,
      gain: 0,
      points,
    };
    await act(async () => {
      root = create(
        React.createElement(
          RunMap,
          { track, locale: 'en' },
          React.createElement('View'),
        ),
      );
    });
    await act(async () => {
      root!.root.findByProps({ testID: 'run-map-toggle' }).props.onPress();
    });
    const mapView = root!.root.findByType(MapView);
    const polyline = mapView.findByType(Polyline);
    const coords = polyline.props.coordinates as {
      latitude: number;
      longitude: number;
    }[];
    expect(coords.length).toBeLessThan(200);
    expect(coords.length).toBeGreaterThanOrEqual(2);
    expect(coords[0]).toEqual({
      latitude: points[0]!.latitude,
      longitude: points[0]!.longitude,
    });
    expect(coords.at(-1)).toEqual({
      latitude: points.at(-1)!.latitude,
      longitude: points.at(-1)!.longitude,
    });
  });
});

describe('RN-13: RunGps unmount guard during allowLockedRun', () => {
  it('does not call onEnable or Alert.alert after unmounting mid-request', async () => {
    const deferred = Promise.withResolvers<{ granted: boolean }>();
    nativeMocks.requestBg.mockReturnValueOnce(deferred.promise);
    const onEnable = vi.fn();
    await act(async () => {
      root = create(
        React.createElement(RunGps, {
          locale: 'en',
          mode: 'foreground',
          good: true,
          onEnable,
        }),
      );
    });
    // Open GPS dialog and tap "Allow while locked"
    await act(async () => {
      root!.root.findByProps({ testID: 'run-gps' }).props.onPress();
    });
    const buttons = nativeMocks.alert.mock.calls[0]![2] as {
      text: string;
      onPress?: () => void;
    }[];
    const lockBtn = buttons.find((b) => b.text === 'Allow while locked');
    expect(lockBtn).toBeDefined();
    nativeMocks.alert.mockClear();

    await act(async () => {
      lockBtn!.onPress?.();
    });
    // Unmount before requestBackgroundPermissionsAsync settles
    await act(async () => {
      root!.unmount();
      root = undefined;
    });
    deferred.resolve({ granted: false });
    await new Promise((r) => setTimeout(r, 0));
    expect(onEnable).not.toHaveBeenCalled();
    expect(nativeMocks.alert).not.toHaveBeenCalled();
  });
});

describe('RN-14 & CR-14: Garmin fractional metrics, negative fractional cadence & read-side source guard', () => {
  it('RN-14: fetchGarminRunList omits fractional HR/cadence in (0, 0.5) that would round to 0', async () => {
    const http = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('jwt.token.value'))
      .mockResolvedValueOnce(
        Response.json([
          {
            activityId: 991122,
            activityType: { typeKey: 'running', typeId: 1, parentTypeId: 17 },
            activityName: 'Easy jog',
            startTimeLocal: '2026-09-05 08:00:00',
            startTimeGMT: '2026-09-05 06:00:00',
            duration: 1200,
            distance: 4000,
            averageHR: 0.4,
            maxHR: 0.2,
            averageRunningCadenceInStepsPerMinute: 0.49,
          },
        ]),
      );
    const runs = await fetchGarminRunList(
      'fixture-key',
      '2026-09-05',
      '2026-09-05',
      http,
    );
    expect(runs).toHaveLength(1);
    expect(runs[0]).not.toHaveProperty('avgHeartRate');
    expect(runs[0]).not.toHaveProperty('maxHeartRate');
    expect(runs[0]).not.toHaveProperty('avgCadence');
  });

  it('RN-14: decodeGarminRun ignores negative avgFractionalCadence', () => {
    const start = new Date('2026-04-04T08:00:00.000Z');
    const t = Utils.convertDateToDateTime(start);
    const encoder = new Encoder();
    const file: FileIdMesg = {
      type: 'activity',
      manufacturer: 'garmin',
    };
    encoder.onMesg(Profile.MesgNum.FILE_ID!, file);
    const session: SessionMesg = {
      startTime: t,
      timestamp: t + 60,
      sport: 'running',
      totalElapsedTime: 60,
      totalTimerTime: 60,
      totalDistance: 200,
      avgCadence: 85,
      avgFractionalCadence: -0.5,
    };
    encoder.onMesg(Profile.MesgNum.SESSION!, session);
    const run = decodeGarminRun(encoder.close());
    expect(run.avgCadence).toBe(170);
  });

  it('CR-14: readRunRecord rejects and cleans up stale Garmin metrics when activity source changes', async () => {
    const system = await setup();
    try {
      const result = await importGarminRun(
        system.repo,
        {
          date: '2026-09-05',
          startedAt: '2026-09-05T08:00:00.000Z',
          seconds: 1500,
          meters: 5000,
          avgHeartRate: 150,
        },
        { keepRoute: false, label: 'Garmin Run' },
      );
      expect(result.status).toBe('imported');
      if (result.status !== 'imported') return;
      const entry = result.entry;
      expect(await readRunRecord(system.repo, entry)).toEqual({
        garmin: { avgHeartRate: 150 },
      });

      // Simulate source changing in activity_entries without triggering v21 update trigger
      const changedPayload = JSON.stringify({
        ...entry,
        source: 'MANUAL_CARDIO',
      });
      await system.db.run(
        'UPDATE activity_entries SET payload = ? WHERE id = ?',
        [changedPayload, entry.id],
      );

      // Even with a stale in-memory entry claiming source: 'GARMIN', readRunRecord must fail closed
      expect(await readRunRecord(system.repo, entry)).toBeNull();
      // And the orphaned local_settings row should have been cleaned up
      const remaining = await system.db.all(
        "SELECT key FROM local_settings WHERE key LIKE 'run-track:%'",
      );
      expect(remaining).toHaveLength(0);
    } finally {
      system.close();
    }
  });
});
