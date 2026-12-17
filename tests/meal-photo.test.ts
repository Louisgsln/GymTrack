import { beforeEach, expect, it, vi } from 'vitest';
import { pickMealPhoto } from '../src/features/smartLogging/mealPhoto';

const native = vi.hoisted(() => ({
  cameraPermission: vi.fn(),
  libraryPermission: vi.fn(),
  camera: vi.fn(),
  library: vi.fn(),
  copy: vi.fn(),
  discard: vi.fn(),
  files: new Set<string>(),
}));

vi.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: native.cameraPermission,
  requestMediaLibraryPermissionsAsync: native.libraryPermission,
  launchCameraAsync: native.camera,
  launchImageLibraryAsync: native.library,
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'unique-id' }));
vi.mock('expo-file-system', () => {
  class Directory {
    uri: string;
    constructor(parent: Directory | string, name?: string) {
      this.uri = typeof parent === 'string' ? parent : parent.uri + '/' + name;
    }
  }
  return {
    Directory,
    Paths: { cache: new Directory('file:///cache') },
    File: class extends Directory {
      parentDirectory = new Directory(
        this.uri.slice(0, this.uri.lastIndexOf('/')),
      );
      extension = this.uri.slice(this.uri.lastIndexOf('.'));
      type = 'image/jpeg';
      get exists() {
        return native.files.has(this.uri);
      }
      get size() {
        return this.exists ? 10240 : 0;
      }
      async copy(dest: Directory) {
        native.files.add(dest.uri);
        await native.copy(this.uri, dest.uri);
      }
      delete() {
        native.files.delete(this.uri);
        native.discard(this.uri);
      }
    },
  };
});

const cached = 'file:///cache/ImagePicker/meal.jpg';
const original = 'file:///photos/original.heic';

beforeEach(() => {
  vi.resetAllMocks();
  native.files.clear();
  native.files.add(cached);
  native.files.add(original);
});

it('opens the single-photo picker without requesting library access and releases its cache copy', async () => {
  native.library.mockResolvedValue({
    canceled: false,
    assets: [{ uri: cached }],
  });
  const photo = await pickMealPhoto('GALLERY');
  expect(native.libraryPermission).not.toHaveBeenCalled();
  expect(native.cameraPermission).not.toHaveBeenCalled();
  expect(native.library).toHaveBeenCalledWith(
    expect.objectContaining({
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      exif: false,
      base64: false,
    }),
  );
  expect(photo).toMatchObject({
    uri: cached,
    byteSize: 10240,
    mimeType: 'image/jpeg',
  });
  expect(native.copy).not.toHaveBeenCalled();
  await photo?.dispose?.();
  await photo?.dispose?.();
  expect(native.discard.mock.calls).toEqual([[cached]]);
});

it('requires camera permission before capture and treats cancellation as a no-op', async () => {
  native.cameraPermission
    .mockResolvedValueOnce({ granted: false })
    .mockResolvedValueOnce({ granted: true });
  await expect(pickMealPhoto('CAMERA')).rejects.toThrow(
    'CAMERA_PERMISSION_DENIED',
  );
  expect(native.camera).not.toHaveBeenCalled();
  native.camera.mockResolvedValue({ canceled: true, assets: null });
  await expect(pickMealPhoto('CAMERA')).resolves.toBeNull();
  expect(native.camera).toHaveBeenCalledWith(
    expect.objectContaining({ mediaTypes: ['images'] }),
  );
  expect(native.discard).not.toHaveBeenCalled();
});

it('never gives the scanner an original URI and tolerates cleanup by the scanner', async () => {
  native.library.mockResolvedValue({
    canceled: false,
    assets: [{ uri: original, mimeType: 'image/heic' }],
  });
  const photo = await pickMealPhoto('GALLERY');
  const copy = 'file:///cache/smartlog-unique-id.heic';
  expect(native.copy).toHaveBeenCalledWith(original, copy);
  expect(photo).toMatchObject({ uri: copy, mimeType: 'image/heic' });
  native.files.delete(copy);
  await photo?.dispose?.();
  expect(native.discard).not.toHaveBeenCalled();
  expect(native.files.has(original)).toBe(true);
});

it('cleans up only the partial copy when an import fails', async () => {
  native.library.mockResolvedValue({
    canceled: false,
    assets: [{ uri: original }],
  });
  native.copy.mockRejectedValue(new Error('copy failed'));
  await expect(pickMealPhoto('GALLERY')).rejects.toThrow('copy failed');
  expect(native.discard.mock.calls).toEqual([
    ['file:///cache/smartlog-unique-id.heic'],
  ]);
  expect(native.files.has(original)).toBe(true);
});
