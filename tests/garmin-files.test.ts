import {
  Decoder,
  Encoder,
  Profile,
  Stream,
  type FileIdMesg,
  type SessionMesg,
} from '@garmin/fitsdk';
import { zipSync } from 'fflate/browser';
import { beforeEach, expect, it, vi } from 'vitest';
import { MAX_GARMIN_RUN_BYTES } from '../src/features/running/garminActivity';
import {
  pickGarminRun,
  readGarminFile,
  shareGarminWorkout,
  saveGarminWorkout,
} from '../src/features/running/garminFiles';
import { preset } from '../src/features/running/runPlan';

const native = vi.hoisted(() => ({
  pick: vi.fn(),
  folder: vi.fn(),
  bytes: vi.fn(),
  size: 0,
  remove: vi.fn(),
  available: vi.fn(),
  share: vi.fn(),
  write: vi.fn(),
  previous: [] as { name: string; time: number }[],
}));
vi.mock('expo-sharing', () => ({
  isAvailableAsync: native.available,
  shareAsync: native.share,
}));
vi.mock('expo-file-system', () => {
  class File {
    static pickFileAsync = native.pick;
    uri: string;
    size = native.size;
    exists = true;
    write = native.write;
    bytes = native.bytes;
    constructor(
      dir: string | Directory,
      name?: string,
      public modificationTime = Date.now(),
    ) {
      this.uri = typeof dir === 'string' ? dir : dir.uri + '/' + name;
    }
    get parentDirectory() {
      return { uri: this.uri.slice(0, this.uri.lastIndexOf('/')) };
    }
    delete() {
      native.remove(this.uri);
    }
  }
  class Directory {
    static pickDirectoryAsync = native.folder;
    uri: string;
    constructor(root: string, name: string) {
      this.uri = root + '/' + name;
    }
    create() {}
    list() {
      return native.previous.map(
        ({ name, time }) => new File(this, name, time),
      );
    }
  }
  return { File, Directory, Paths: { cache: 'file:///cache' } };
});

const file: FileIdMesg = { type: 'activity', manufacturer: 'garmin' };
const session: SessionMesg = {
  startTime: new Date('2026-03-05T13:00:00Z'),
  sport: 'running',
  totalTimerTime: 1800,
  totalDistance: 5000,
};
const fit = new Encoder()
  .onMesg(Profile.MesgNum.FILE_ID!, file)
  .onMesg(Profile.MesgNum.SESSION!, session)
  .close();
const item = {
  ...preset('easy', 'fr'),
  id: 'cf1ab199-ad52-4c7f-9f2c-412957697577',
};

beforeEach(() => {
  vi.resetAllMocks();
  native.previous = [];
  native.bytes.mockResolvedValue(fit);
  native.size = fit.length;
  native.available.mockResolvedValue(true);
});

it('reads a raw run and a Garmin ZIP with a single nested FIT and macOS resource fork', () => {
  const run = readGarminFile(fit);
  expect(run).toMatchObject({ seconds: 1800, meters: 5000 });
  const archive = zipSync({
    'activity/123.FIT': fit,
    '__MACOSX/activity/._123.FIT': new Uint8Array([0]),
    'activity/info.txt': new Uint8Array([1]),
  });
  expect(readGarminFile(archive)).toEqual(run);
});

it('rejects missing, ambiguous, corrupt and overpopulated archives', () => {
  const padding = Object.fromEntries(
    Array.from({ length: 32 }, (_, i) => [String(i), new Uint8Array()]),
  );
  for (const bytes of [
    zipSync({ '123.tcx': fit }),
    zipSync({ 'a.fit': fit, 'b.fit': fit }),
    zipSync({ 'a.fit': fit.slice(0, -1) }),
    zipSync({ 'a.fit': fit, ...padding }),
    zipSync({ 'a.fit': fit }).slice(0, -5),
  ]) {
    expect(() => readGarminFile(bytes)).toThrow('INVALID_ACTIVITY');
  }
});

it('bounds both input size and the declared decompressed size before inflation', () => {
  const archive = zipSync({ 'a.fit': fit });
  const view = new DataView(archive.buffer, archive.byteOffset, archive.length);
  const directory = view.getUint32(archive.length - 6, true);
  view.setUint32(directory + 24, MAX_GARMIN_RUN_BYTES + 1, true);
  expect(() => readGarminFile(archive)).toThrow('INVALID_ACTIVITY');
  expect(() =>
    readGarminFile(new Uint8Array(MAX_GARMIN_RUN_BYTES + 1)),
  ).toThrow('INVALID_ACTIVITY');
});

it('handles cancellation and uses the selected file without modifying it', async () => {
  native.pick
    .mockResolvedValueOnce({ canceled: true })
    .mockResolvedValueOnce({
      canceled: false,
      result: { size: fit.length, bytes: native.bytes, delete: native.remove },
    });
  await expect(pickGarminRun()).resolves.toBeNull();
  expect(native.bytes).not.toHaveBeenCalled();
  expect(native.pick).toHaveBeenCalledWith({ mimeTypes: ['*/*'] });
  await expect(pickGarminRun()).resolves.toMatchObject({
    seconds: 1800,
    meters: 5000,
  });
  expect(native.remove).not.toHaveBeenCalled();
});

it('bounds the selected file before reading any bytes', async () => {
  for (const size of [0, MAX_GARMIN_RUN_BYTES + 1]) {
    native.pick.mockResolvedValueOnce({
      canceled: false,
      result: { size, bytes: native.bytes },
    });
    await expect(pickGarminRun()).rejects.toMatchObject({
      code: 'INVALID_ACTIVITY',
    });
  }
  expect(native.bytes).not.toHaveBeenCalled();
});

it('can save directly to a chosen folder on Android and cancel without writing', async () => {
  const createFile = vi.fn(() => ({ write: native.write }));
  native.folder
    .mockRejectedValueOnce({ code: 'ERR_PICKER_CANCELLED' })
    .mockResolvedValueOnce({ createFile });
  expect(await saveGarminWorkout(item)).toBeNull();
  expect(native.write).not.toHaveBeenCalled();
  const name = await saveGarminWorkout(item);
  expect(createFile).toHaveBeenCalledWith(name, 'application/octet-stream');
  expect(name).toMatch(/^Orbit-3VAG42-\d+\.fit$/);
  expect(
    new Decoder(
      Stream.fromByteArray(native.write.mock.calls[0]![0]),
    ).checkIntegrity(),
  ).toBe(true);
});

it('shares a fully written FIT and retains recent exports for delayed readers', async () => {
  native.previous = [
    { name: 'old.fit', time: 0 },
    { name: 'recent.fit', time: Date.now() },
  ];
  let finish!: () => void;
  native.write.mockReturnValue(
    new Promise<void>((resolve) => {
      finish = resolve;
    }),
  );
  const sharing = shareGarminWorkout(item, 'fr');
  await vi.waitFor(() => expect(native.write).toHaveBeenCalledOnce());
  expect(native.share).not.toHaveBeenCalled();
  finish();
  await sharing;
  const decoded = new Decoder(
    Stream.fromByteArray(native.write.mock.calls[0]![0]),
  ).read();
  expect(decoded.messages.workoutMesgs).toMatchObject([{ sport: 'running' }]);
  expect(native.share).toHaveBeenCalledWith(
    expect.stringMatching(/Orbit-3VAG42-\d+\.fit$/),
    expect.objectContaining({ dialogTitle: 'Exporter la séance Garmin' }),
  );
  expect(native.remove).toHaveBeenCalledExactlyOnceWith(
    'file:///cache/garmin-workouts/old.fit',
  );
});

it('avoids staging when sharing is unavailable and discards a failed export', async () => {
  native.available.mockResolvedValueOnce(false);
  await expect(shareGarminWorkout(item, 'en')).rejects.toMatchObject({
    code: 'MEDIA_UNSUPPORTED',
  });
  expect(native.write).not.toHaveBeenCalled();
  native.share.mockRejectedValueOnce(new Error('Share failed'));
  await expect(shareGarminWorkout(item, 'en')).rejects.toThrow('Share failed');
  expect(native.remove).toHaveBeenCalledExactlyOnceWith(
    native.share.mock.calls[0]![0],
  );
});
