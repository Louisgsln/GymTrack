import {
  Encoder,
  Profile,
  Utils,
  type ActivityMesg,
  type EventMesg,
  type FileIdMesg,
  type RecordMesg,
  type SessionMesg,
  type WorkoutMesg,
} from '@garmin/fitsdk';
import { expect, it } from 'vitest';
import { localDiaryDate } from '../src/features/nutrition/calculations';
import {
  decodeGarminRun,
  MAX_GARMIN_RUN_BYTES,
} from '../src/features/running/garminActivity';
import { readRunRecord } from '../src/services/runRecord';
import { setup } from './helpers/database';

const start = new Date('2026-04-04T23:59:30.000Z');
const t = Utils.convertDateToDateTime(start);
const session: SessionMesg = {
  startTime: t,
  timestamp: t + 70,
  sport: 'running',
  totalElapsedTime: 70,
  totalTimerTime: 60.25,
  totalDistance: 200.2,
};

function activity(
  options: {
    file?: FileIdMesg;
    sessions?: SessionMesg[];
    activity?: ActivityMesg;
    events?: EventMesg[];
    records?: RecordMesg[];
    workout?: WorkoutMesg;
  } = {},
) {
  const encoder = new Encoder();
  const m = Profile.MesgNum;
  const file: FileIdMesg = {
    type: 'activity',
    manufacturer: 'garmin',
    ...options.file,
  };
  encoder.onMesg(m.FILE_ID!, file);
  if (options.workout) encoder.onMesg(m.WORKOUT!, options.workout);
  for (const event of options.events ?? []) encoder.onMesg(m.EVENT!, event);
  for (const record of options.records ?? []) encoder.onMesg(m.RECORD!, record);
  for (const item of options.sessions ?? [session])
    encoder.onMesg(m.SESSION!, item);
  if (options.activity) encoder.onMesg(m.ACTIVITY!, options.activity);
  return encoder.close();
}

function fix(s: number, distance: number, altitude: number): RecordMesg {
  const convert = (degrees: number) => Math.round((degrees * 2 ** 31) / 180);
  return {
    timestamp: t + s,
    distance,
    altitude,
    positionLat: convert(47.1234),
    positionLong: convert(-1 + s / 20_000),
  };
}
const events: EventMesg[] = [
  { event: 'timer', eventType: 'start', timestamp: t },
  { event: 'timer', eventType: 'stopAll', timestamp: t + 30 },
  { event: 'timer', eventType: 'start', timestamp: t + 40 },
  { event: 'timer', eventType: 'stopAll', timestamp: t + 70 },
];
const records = [
  fix(0, 0, 10),
  fix(25, 82.25, 14),
  fix(30, 95, 14),
  fix(35, 95, 90),
  fix(40, 95, 33),
  fix(60, 170, 34),
  fix(70, 199, 39),
];

it('uses the watch time zone at the start and keeps active duration distinct from elapsed time', () => {
  const bytes = activity({
    activity: {
      timestamp: t + 70,
      localTimestamp: t + 70 + 3600,
      numSessions: 1,
    },
    workout: { wktName: 'Orbit A12BCD Fractionné' },
    sessions: [
      {
        ...session,
        totalCalories: 32,
        avgHeartRate: 157,
        maxHeartRate: 173,
        avgCadence: 82,
        avgFractionalCadence: 0.5,
        totalAscent: 8,
      },
    ],
    events,
    records,
  });
  const run = decodeGarminRun(bytes);
  expect(run).toMatchObject({
    startedAt: start.toISOString(),
    endedAt: '2026-04-05T00:00:40.000Z',
    date: '2026-04-05',
    seconds: 60,
    meters: 200.2,
    calories: 32,
    avgHeartRate: 157,
    maxHeartRate: 173,
    avgCadence: 165,
    gain: 8,
    workoutName: 'Orbit A12BCD Fractionné',
    track: { gain: 8, meters: 200.2 },
  });
  expect(run.track?.points[0]?.latitude).toBeCloseTo(47.1234, 6);
  expect(run.track?.points[0]?.longitude).toBeCloseTo(-1, 6);
  expect(
    run.track?.points.map((p) => [p.elapsedMs, p.meters, !!p.breakBefore]),
  ).toEqual([
    [0, 0, false],
    [25_000, 82.25, false],
    [30_000, 95, false],
    [30_000, 95, true],
    [50_000, 170, false],
    [60_000, run.meters, false],
  ]);
});

it('persists a paused route, excluding elevation changes during the stop', async () => {
  const run = decodeGarminRun(activity({ events, records }));
  expect(run.gain).toBe(10);
  const system = await setup();
  try {
    const entry = await system.healthProgress.logActivity({
      activityType: 'RUNNING',
      diaryDate: run.date,
      label: 'Garmin',
      durationMinutes: run.seconds / 60,
      distanceMeters: run.meters,
      localRun: { track: run.track! },
      requestId: 'run:fit',
    });
    expect(await readRunRecord(system.repo, entry)).toEqual({
      track: run.track,
    });
  } finally {
    system.close();
  }
});

it('accepts a treadmill activity without inventing GPS, calories or sensor data', () => {
  const bytes = activity({
    sessions: [
      { ...session, subSport: 'treadmill', totalCalories: 0, avgHeartRate: 0 },
    ],
    records: [
      { timestamp: t, distance: 0 },
      { timestamp: t + 70, distance: 200 },
    ],
  });
  const framed = new Uint8Array(bytes.length + 2);
  framed.set(bytes, 1);
  const run = decodeGarminRun(framed.subarray(1, -1));
  expect(run.date).toBe(localDiaryDate(start));
  expect(run.track).toBeUndefined();
  expect(run.calories).toBeUndefined();
  expect(run.avgHeartRate).toBeUndefined();
  expect(run.avgCadence).toBeUndefined();
  expect(run.gain).toBeUndefined();
});

it('uses the start day even when a run ends after local midnight', () => {
  const bytes = activity({
    activity: { timestamp: t + 70, localTimestamp: t + 70 },
  });
  expect(decodeGarminRun(bytes).date).toBe('2026-04-04');
});

it('retains the last GPS fix when timer events and intermediate distances are missing', () => {
  const sparse = [0, 35, 70].map((s) => {
    const sample = fix(s, 0, 100);
    delete sample.distance;
    return sample;
  });
  const run = decodeGarminRun(activity({ records: sparse }));
  const points = run.track!.points;
  expect(points.map((p) => p.elapsedMs)).toEqual([0, 30_000, 60_000]);
  expect(points[1]!.meters).toBeCloseTo(run.meters / 2, 1);
  expect(points[2]!.meters).toBe(run.meters);
});

it('rejects invalid lengths, chained FIT files and corruption in either CRC', () => {
  const valid = activity();
  const badHeader = valid.slice();
  badHeader[12] = badHeader[12]! ^ 1;
  const badData = valid.slice();
  badData[badData.length - 1] = badData[badData.length - 1]! ^ 1;
  for (const bytes of [
    new Uint8Array(),
    new Uint8Array(MAX_GARMIN_RUN_BYTES + 1),
    valid.slice(0, -2),
    new Uint8Array([...valid, ...valid]),
    badHeader,
    badData,
  ])
    expect(() => decodeGarminRun(bytes)).toThrow('INVALID_ACTIVITY');
});

it('rejects planned workouts, multisport files, non-running activities and unusable totals', () => {
  for (const bytes of [
    activity({ file: { type: 'workout' } }),
    activity({ sessions: [] }),
    activity({ sessions: [session, session] }),
    activity({ activity: { numSessions: 2 } }),
    activity({ sessions: [{ ...session, sport: 'cycling' }] }),
    activity({ sessions: [{ ...session, totalTimerTime: 0 }] }),
    activity({ sessions: [{ ...session, totalTimerTime: 85 }] }),
    activity({ sessions: [{ ...session, totalDistance: 0 }] }),
    activity({ sessions: [{ ...session, totalDistance: 500_001 }] }),
  ])
    expect(() => decodeGarminRun(bytes)).toThrow('INVALID_ACTIVITY');
});
