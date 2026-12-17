import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { deflateRawSync } from 'node:zlib';
import {
  Decoder as FullDecoder,
  Encoder as FullEncoder,
  Profile as FullProfile,
  Stream as FullStream,
  Utils as FullUtils,
  type ActivityMesg,
  type DeviceInfoMesg,
  type EventMesg,
  type FileIdMesg,
  type RecordMesg,
  type SessionMesg,
  type WorkoutMesg,
} from '@garmin/fitsdk';
import { describe, expect, it, vi } from 'vitest';
import { decodeGarminRun } from '../src/features/running/garminActivity';
import garminSlimProfile from '../src/features/running/garminSlimProfile';
import { encodeGarminWorkout } from '../src/features/running/garminWorkout';
import {
  preset,
  type RunPlan,
  type RunTemplate,
} from '../src/features/running/runPlan';
import {
  decodeBase64,
  decodeDeflatedJson,
  type CompressedJsonEnvelope,
} from '../src/utils/compressedData';

const REPO_ROOT = resolve(__dirname, '..');

describe('Deliverable 1: fflate compressedData helper and 5 deflated JSON catalogs', () => {
  it('decodes base64 across padding variants and rejects malformed payloads', () => {
    expect(decodeBase64('')).toEqual(new Uint8Array(0));
    const samples = [
      new Uint8Array([0]),
      new Uint8Array([1, 2]),
      new Uint8Array([1, 2, 3]),
      new Uint8Array([0, 127, 128, 255, 42, 99, 200]),
      new TextEncoder().encode('Épinard, cuit 100% 🏃‍♂️ Carré frais 0%'),
    ];
    for (const sample of samples) {
      const b64 = Buffer.from(sample).toString('base64');
      expect(decodeBase64(b64)).toEqual(sample);
      expect(decodeBase64(`${b64}\n`)).toEqual(sample);
    }
    expect(() => decodeBase64('abc')).toThrow();
    expect(() => decodeBase64('ab$d')).toThrow();
    expect(() => decodeBase64('ab=d')).toThrow();
  });

  it('round-trips raw deflate JSON payloads with UTF-8 accents and emoji', () => {
    const original = {
      title: 'Développé couché · Épinard 100%',
      items: [1, 2.5, null, true, '🏃'],
      nested: { a: 'œuf', b: 'æ' },
    };
    const deflated = deflateRawSync(
      Buffer.from(JSON.stringify(original), 'utf8'),
      { level: 9 },
    ).toString('base64');
    expect(decodeDeflatedJson<typeof original>(deflated)).toEqual(original);
  });

  it('stores all 5 bundled JSON datasets as compact v2 deflate envelopes with intact contents', () => {
    const specs = [
      ['src/data/off-fr.json', 1_700_000],
      ['src/data/ciqual2025.json', 280_000],
      ['src/data/freeExercises.json', 200_000],
      ['src/data/exerciseCuesFr.json', 50_000],
      ['src/data/exerciseNamesFr.json', 25_000],
    ] as const;

    for (const [relPath, maxBytes] of specs) {
      const fullPath = resolve(REPO_ROOT, relPath);
      const size = statSync(fullPath).size;
      expect(size, relPath).toBeLessThan(maxBytes);
      const envelope = JSON.parse(
        readFileSync(fullPath, 'utf8'),
      ) as CompressedJsonEnvelope;
      expect(envelope.v, relPath).toBe(2);
      expect(typeof envelope.d, relPath).toBe('string');
      expect(envelope.d.length, relPath).toBeGreaterThan(100);
    }

    const offFr = decodeDeflatedJson<{
      count: number;
      date: string;
      rowsAscii: string;
    }>(
      (
        JSON.parse(
          readFileSync(resolve(REPO_ROOT, 'src/data/off-fr.json'), 'utf8'),
        ) as CompressedJsonEnvelope
      ).d,
    );
    expect(offFr.count).toBeGreaterThanOrEqual(30_000);
    expect(offFr.rowsAscii.split('\n')).toHaveLength(offFr.count);

    const ciqual = decodeDeflatedJson<{ foods: Record<string, string> }>(
      (
        JSON.parse(
          readFileSync(resolve(REPO_ROOT, 'src/data/ciqual2025.json'), 'utf8'),
        ) as CompressedJsonEnvelope
      ).d,
    );
    expect(Object.keys(ciqual.foods)).toHaveLength(3339);

    const freeEx = decodeDeflatedJson<{ id: string; name: string }[]>(
      (
        JSON.parse(
          readFileSync(
            resolve(REPO_ROOT, 'src/data/freeExercises.json'),
            'utf8',
          ),
        ) as CompressedJsonEnvelope
      ).d,
    );
    const cuesFr = decodeDeflatedJson<Record<string, string>>(
      (
        JSON.parse(
          readFileSync(
            resolve(REPO_ROOT, 'src/data/exerciseCuesFr.json'),
            'utf8',
          ),
        ) as CompressedJsonEnvelope
      ).d,
    );
    const namesFr = decodeDeflatedJson<Record<string, string>>(
      (
        JSON.parse(
          readFileSync(
            resolve(REPO_ROOT, 'src/data/exerciseNamesFr.json'),
            'utf8',
          ),
        ) as CompressedJsonEnvelope
      ).d,
    );
    expect(freeEx).toHaveLength(742);
    expect(Object.keys(cuesFr)).toHaveLength(742);
    expect(Object.keys(namesFr)).toHaveLength(880);
    for (const entry of freeEx) {
      expect(namesFr[entry.id], entry.id).toBeTruthy();
    }

    const offScript = readFileSync(
      resolve(REPO_ROOT, 'scripts/import-off-fr.py'),
      'utf8',
    );
    expect(offScript).toContain('zlib.compressobj');
    expect(offScript).toContain("'v': 2");
  });
});

describe('Deliverable 2: Slim Garmin FIT profile and Metro resolver hook', () => {
  it('mirrors @garmin/fitsdk Profile shape with exact field/type parity and stays compact', () => {
    const slimSize = statSync(
      resolve(REPO_ROOT, 'src/features/running/garminSlimProfile.ts'),
    ).size;
    expect(slimSize).toBeLessThan(40_000);

    expect(garminSlimProfile.version).toEqual(FullProfile.version);
    expect(garminSlimProfile.CommonFields).toEqual(FullProfile.CommonFields);

    const requiredMesgKeys = [
      'FILE_ID',
      'SESSION',
      'LAP',
      'RECORD',
      'EVENT',
      'WORKOUT',
      'WORKOUT_STEP',
      'ACTIVITY',
      'FIELD_DESCRIPTION',
      'DEVELOPER_DATA_ID',
    ] as const;

    for (const key of requiredMesgKeys) {
      const fullNum = (FullProfile.MesgNum as Record<string, number>)[key]!;
      const slimNum = (garminSlimProfile.MesgNum as Record<string, number>)[
        key
      ];
      expect(slimNum, key).toBe(fullNum);
      expect(garminSlimProfile.messages[fullNum], key).toEqual(
        (FullProfile.messages as Record<number, unknown>)[fullNum],
      );
    }

    const requiredTypes = [
      'mesgNum',
      'file',
      'manufacturer',
      'sport',
      'subSport',
      'intensity',
      'wktStepDuration',
      'wktStepTarget',
      'event',
      'eventType',
      'activity',
      'dateTime',
    ] as const;
    for (const typeName of requiredTypes) {
      expect(garminSlimProfile.types[typeName], typeName).toEqual(
        (FullProfile.types as Record<string, unknown>)[typeName],
      );
    }
  });

  it('intercepts ONLY ./profile(.js) from @garmin/fitsdk/src in metro.config.js', () => {
    const requireFn = createRequire(import.meta.url);
    const metroConfig = requireFn(join(REPO_ROOT, 'metro.config.js')) as {
      resolver?: {
        resolveRequest?: (
          context: {
            originModulePath: string;
            resolveRequest: (
              ctx: unknown,
              name: string,
              platform: string | null,
            ) => unknown;
          },
          moduleName: string,
          platform: string | null,
        ) => { filePath: string; type: string };
      };
    };

    const resolveRequest = metroConfig.resolver?.resolveRequest;
    expect(typeof resolveRequest).toBe('function');

    const fallback = vi.fn(() => ({
      filePath: '/fallback.js',
      type: 'sourceFile',
    }));
    const expectedSlim = resolve(
      REPO_ROOT,
      'src/features/running/garminSlimProfile.ts',
    );

    // Matches Windows and POSIX paths inside @garmin/fitsdk/src
    for (const origin of [
      'C:\\repo\\node_modules\\@garmin\\fitsdk\\src\\decoder.js',
      '/repo/node_modules/@garmin/fitsdk/src/encoder.js',
      '/repo/node_modules/@garmin/fitsdk/src/index.js',
    ]) {
      for (const spec of ['./profile.js', './profile']) {
        const res = resolveRequest!(
          { originModulePath: origin, resolveRequest: fallback },
          spec,
          'ios',
        );
        expect(res).toEqual({ filePath: expectedSlim, type: 'sourceFile' });
      }
    }
    expect(fallback).not.toHaveBeenCalled();

    // Does NOT intercept other modules or other origins
    resolveRequest!(
      {
        originModulePath: '/repo/node_modules/@garmin/fitsdk/src/decoder.js',
        resolveRequest: fallback,
      },
      './fit.js',
      'android',
    );
    resolveRequest!(
      {
        originModulePath: '/repo/src/features/profile/index.ts',
        resolveRequest: fallback,
      },
      './profile.js',
      'ios',
    );
    expect(fallback).toHaveBeenCalledTimes(2);
  });

  it('produces 100% identical FIT workout encodes and activity decodes when @garmin/fitsdk uses garminSlimProfile', async () => {
    const now = new Date('2026-12-15T08:15:00Z');
    const template: RunTemplate = {
      ...preset('easy', 'fr'),
      title: 'Footing',
      id: 'cf1ab199-ad52-4c7f-9f2c-412957697577',
    };
    const intervalRun: RunPlan = {
      ...preset('interval', 'fr'),
      date: '2026-12-16',
      id: `weekly:${template.id}:2026-12-16`,
      target: { meters: 400.25 },
      pace: 300,
      repeats: 8,
    };

    // Baseline outputs using the full @garmin/fitsdk Profile
    const fullWorkoutBytes = encodeGarminWorkout(intervalRun, now);
    const fullTemplateBytes = encodeGarminWorkout(template, now);

    const start = new Date('2026-04-04T23:59:30.000Z');
    const t = FullUtils.convertDateToDateTime(start);
    const convert = (deg: number) => Math.round((deg * 2 ** 31) / 180);
    const encoder = new FullEncoder();
    const m = FullProfile.MesgNum;
    const file: FileIdMesg = { type: 'activity', manufacturer: 'garmin' };
    const workout: WorkoutMesg = { wktName: 'Cime 3VAG42 Fractionné' };
    const events: EventMesg[] = [
      { event: 'timer', eventType: 'start', timestamp: t },
      { event: 'timer', eventType: 'stopAll', timestamp: t + 30 },
      { event: 'timer', eventType: 'start', timestamp: t + 40 },
      { event: 'timer', eventType: 'stopAll', timestamp: t + 70 },
    ];
    const records: RecordMesg[] = [
      {
        timestamp: t,
        distance: 0,
        altitude: 10,
        positionLat: convert(47.1234),
        positionLong: convert(-1),
      },
      {
        timestamp: t + 30,
        distance: 95,
        altitude: 16,
        positionLat: convert(47.124),
        positionLong: convert(-0.998),
      },
      {
        timestamp: t + 70,
        distance: 200.2,
        altitude: 22,
        positionLat: convert(47.125),
        positionLong: convert(-0.996),
      },
    ];
    const session: SessionMesg = {
      startTime: t,
      timestamp: t + 70,
      sport: 'running',
      totalElapsedTime: 70,
      totalTimerTime: 60.25,
      totalDistance: 200.2,
      totalCalories: 32,
      avgHeartRate: 157,
      maxHeartRate: 173,
      avgCadence: 82,
      avgFractionalCadence: 0.5,
      totalAscent: 12,
    };
    const actMesg: ActivityMesg = {
      timestamp: t + 70,
      localTimestamp: t + 70 + 3600,
      numSessions: 1,
    };
    encoder.onMesg(m.FILE_ID!, file);
    // Include an unprofiled message (DEVICE_INFO) to confirm slim decoder skips unknown messages cleanly.
    const deviceInfo: DeviceInfoMesg = {
      timestamp: t,
      deviceIndex: 0,
      manufacturer: 'garmin',
    };
    encoder.onMesg(m.DEVICE_INFO!, deviceInfo);
    encoder.onMesg(m.WORKOUT!, workout);
    for (const ev of events) encoder.onMesg(m.EVENT!, ev);
    for (const rec of records) encoder.onMesg(m.RECORD!, rec);
    encoder.onMesg(m.SESSION!, session);
    encoder.onMesg(m.ACTIVITY!, actMesg);
    const activityBytes = encoder.close();
    const fullDecodedRun = decodeGarminRun(activityBytes);

    // Now test against @garmin/fitsdk wired to garminSlimProfile (same substitution Metro performs)
    vi.resetModules();
    vi.doMock('../node_modules/@garmin/fitsdk/src/profile.js', () => ({
      default: garminSlimProfile,
    }));
    try {
      const slimWorkoutMod =
        await import('../src/features/running/garminWorkout');
      const slimActivityMod =
        await import('../src/features/running/garminActivity');
      const slimWorkoutBytes = slimWorkoutMod.encodeGarminWorkout(
        intervalRun,
        now,
      );
      const slimTemplateBytes = slimWorkoutMod.encodeGarminWorkout(
        template,
        now,
      );
      expect(slimWorkoutBytes).toEqual(fullWorkoutBytes);
      expect(slimTemplateBytes).toEqual(fullTemplateBytes);

      // Verify full SDK decoder reads slim-encoded workout cleanly
      const decodedFull = new FullDecoder(
        FullStream.fromByteArray(slimWorkoutBytes),
      ).read();
      expect(decodedFull.errors).toEqual([]);
      expect(decodedFull.messages.workoutMesgs).toHaveLength(1);
      expect(decodedFull.messages.workoutStepMesgs?.length).toBeGreaterThan(3);

      // Verify slim decoder decodes real activity (with extra DEVICE_INFO message) identically
      const slimDecodedRun = slimActivityMod.decodeGarminRun(activityBytes);
      expect(slimDecodedRun).toEqual(fullDecodedRun);
    } finally {
      vi.doUnmock('../node_modules/@garmin/fitsdk/src/profile.js');
      vi.resetModules();
    }
  });
});

describe('Deliverable 3: 924 optimized offline H.264 MP4 exercise clips', () => {
  it('keeps all 924 bundled MP4 clips valid, non-empty, free of temp leftovers, and significantly smaller', () => {
    const dataDir = resolve(REPO_ROOT, 'src/data');
    const mp4Paths: string[] = [];
    for (const src of ['exerciseClips.ts', 'orbitCatalogClips.ts']) {
      const content = readFileSync(join(dataDir, src), 'utf8');
      for (const match of content.matchAll(
        /from '(\.\.\/\.\.\/assets\/orbit-training\/[^']+\.mp4)'/g,
      )) {
        mp4Paths.push(resolve(dataDir, match[1]!));
      }
    }

    const unique = [...new Set(mp4Paths)];
    expect(unique).toHaveLength(924);

    let totalBytes = 0;
    for (const mp4 of unique) {
      expect(existsSync(mp4), mp4).toBe(true);
      const size = statSync(mp4).size;
      expect(size, mp4).toBeGreaterThan(1_000);
      totalBytes += size;
      const hdr = readFileSync(mp4).subarray(0, 12);
      expect(hdr.subarray(4, 8).toString('ascii'), mp4).toBe('ftyp');
    }

    // Original total was ~53.30 MB (53.51 MB including launch clip); optimized must save >12 MB
    expect(totalBytes).toBeLessThan(40_000_000);

    // Ensure zero temporary .tmp.mp4 files remain
    const rootFiles = readdirSync(resolve(REPO_ROOT, 'assets/orbit-training'));
    const catalogFiles = readdirSync(
      resolve(REPO_ROOT, 'assets/orbit-training/catalog'),
    );
    expect(rootFiles.filter((f) => f.endsWith('.tmp.mp4'))).toEqual([]);
    expect(catalogFiles.filter((f) => f.endsWith('.tmp.mp4'))).toEqual([]);
  });
});
