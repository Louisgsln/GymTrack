import { randomUUID } from 'node:crypto';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  expoMediaFiles,
  expoExerciseMediaFiles,
  expoMediaPicker,
} from '../src/features/media/native';
import { photoSource, pngHeader } from './helpers/media';

const mocks = vi.hoisted(() => ({
  objects: new Map<string, Uint8Array>(),
  open: vi.fn(),
  close: vi.fn(),
  read: vi.fn(),
  copy: vi.fn(),
  directory: vi.fn(),
  pick: vi.fn(),
  pending: vi.fn(),
}));
vi.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: mocks.pick,
  getPendingResultAsync: mocks.pending,
}));
vi.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    get exists() {
      return mocks.objects.has(this.uri);
    }
    get size() {
      return mocks.objects.get(this.uri)!.length;
    }
    open(mode: string) {
      mocks.open(mode);
      return {
        readBytes: async (count: number) => {
          mocks.read(count);
          return mocks.objects.get(this.uri)!.slice(0, count);
        },
        close: mocks.close,
      };
    }
    async copy(destination: File) {
      await mocks.copy();
      mocks.objects.set(destination.uri, mocks.objects.get(this.uri)!.slice());
    }
    delete() {
      mocks.objects.delete(this.uri);
    }
  }
  return {
    File,
    FileMode: { ReadOnly: 'read-only' },
    Paths: { document: 'file:///documents' },
    Directory: class {
      create(options: unknown) {
        mocks.directory(options);
      }
    },
  };
});
beforeEach(() => {
  mocks.objects.clear();
  vi.clearAllMocks();
  mocks.read.mockReset();
  mocks.copy.mockReset();
  mocks.objects.set(photoSource.uri, pngHeader);
});
it('keeps exercise files in a separate private directory even for matching owner and media identities', async () => {
  const owner = randomUUID(),
    id = randomUUID();
  await expoMediaFiles.copy(photoSource.uri, owner, id, 'png');
  await expoExerciseMediaFiles.copy(photoSource.uri, owner, id, 'png');
  expect((await expoExerciseMediaFiles.get(owner, id, 'png'))?.uri).toBe(
    `file:///documents/exercise-media/${owner}/${id}.png`,
  );
  await expoExerciseMediaFiles.remove(owner, id, 'png');
  expect(await expoExerciseMediaFiles.get(owner, id, 'png')).toBeNull();
  expect(await expoMediaFiles.get(owner, id, 'png')).not.toBeNull();
  expect(mocks.objects.has(photoSource.uri)).toBe(true);
});
it('reads a bounded header read-only and always closes the native handle', async () => {
  expect(await expoMediaFiles.inspect(photoSource.uri)).toEqual({
    size: 8,
    header: pngHeader,
  });
  expect(mocks.open).toHaveBeenCalledWith('read-only');
  expect(mocks.read).toHaveBeenCalledWith(8);
  expect(mocks.close).toHaveBeenCalledTimes(1);
  mocks.read.mockImplementationOnce(() => {
    throw new Error('READ_FAILED');
  });
  await expect(expoMediaFiles.inspect(photoSource.uri)).rejects.toThrow(
    'READ_FAILED',
  );
  expect(mocks.close).toHaveBeenCalledTimes(2);
  await expect(
    expoMediaFiles.inspect('https://example.com/photo.png'),
  ).rejects.toThrow('MEDIA_UNSUPPORTED');
});
it('awaits copies to private UUID paths, rejects traversal and never removes the library original', async () => {
  const owner = randomUUID(),
    id = randomUUID();
  let resolve: () => void = () => {};
  mocks.copy.mockImplementationOnce(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  const operation = expoMediaFiles.copy(photoSource.uri, owner, id, 'png');
  expect(await expoMediaFiles.get(owner, id, 'png')).toBeNull();
  resolve();
  await operation;
  const local = await expoMediaFiles.get(owner, id, 'png');
  expect(local).toEqual({
    uri: `file:///documents/workout-media/${owner}/${id}.png`,
    size: 8,
  });
  expect(mocks.directory).toHaveBeenCalledWith({
    intermediates: true,
    idempotent: true,
  });
  await expect(
    expoMediaFiles.remove('../library', id, 'png'),
  ).rejects.toThrow();
  await expect(
    expoMediaFiles.remove(owner, '../photo', 'png'),
  ).rejects.toThrow();
  await expoMediaFiles.remove(owner, id, 'png');
  expect(await expoMediaFiles.get(owner, id, 'png')).toBeNull();
  expect(mocks.objects.get(photoSource.uri)).toEqual(pngHeader);
});
it('maps native selection and Android recovery without requesting EXIF/base64, handling cancellation and errors', async () => {
  const result = {
    canceled: false,
    assets: [
      {
        ...photoSource,
        type: 'video',
        duration: 3500,
        exif: { GPS: 'private' },
        fileName: 'private.mp4',
      },
    ],
  };
  mocks.pick.mockResolvedValue(result);
  mocks.pending.mockResolvedValue(result);
  const selected = { ...photoSource, durationSeconds: 3.5 };
  expect(await expoMediaPicker.pick()).toEqual(selected);
  expect(await expoMediaPicker.pending()).toEqual(selected);
  expect(mocks.pick).toHaveBeenCalledWith({
    mediaTypes: ['images', 'videos'],
    allowsMultipleSelection: false,
    allowsEditing: false,
    exif: false,
    base64: false,
  });
  mocks.pick.mockResolvedValue({ canceled: true, assets: null });
  expect(await expoMediaPicker.pick()).toBeNull();
  mocks.pending.mockResolvedValue({ code: 'E_PICKER', message: 'No result' });
  await expect(expoMediaPicker.pending()).rejects.toThrow(
    'MEDIA_PICKER_FAILED',
  );
});
