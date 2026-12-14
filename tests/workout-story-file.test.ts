import { beforeEach, describe, expect, it, vi } from 'vitest';
import { exportWorkoutStory } from '../src/features/history/workoutStoryFile';

const native = vi.hoisted(() => ({
  platform: { OS: 'android', Version: 35 },
  write: vi.fn(),
  remove: vi.fn(),
  share: vi.fn(),
  available: vi.fn(),
  permission: vi.fn(),
  save: vi.fn(),
  previous: [] as { name: string; time: number }[],
}));

vi.mock('react-native', () => ({ Platform: native.platform }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'random' }));
vi.mock('expo-sharing', () => ({
  isAvailableAsync: native.available,
  shareAsync: native.share,
}));
vi.mock('expo-media-library', () => ({
  Asset: { create: native.save },
  requestPermissionsAsync: native.permission,
}));
vi.mock('expo-file-system', () => {
  class File {
    uri: string;
    exists = true;
    write = native.write;
    constructor(
      dir: Directory,
      name: string,
      public modificationTime = Date.now(),
    ) {
      this.uri = dir.uri + '/' + name;
    }
    delete() {
      native.remove(this.uri);
    }
  }
  class Directory {
    uri: string;
    constructor(root: string, path: string) {
      this.uri = root + '/' + path;
    }
    create() {}
    list() {
      return native.previous.map(
        ({ name, time }) => new File(this, name, time),
      );
    }
  }
  return { Paths: { cache: 'file:///cache' }, File, Directory };
});

const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=';
const directory = 'file:///cache/workout-stories/';
const uri = directory + 'orbit-random.png';

describe('workout PNG export', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    native.previous = [];
    native.platform.OS = 'android';
    native.platform.Version = 35;
    native.available.mockResolvedValue(true);
    native.permission.mockResolvedValue({ granted: true });
  });

  it('shares only a fully written PNG, retaining recent files for delayed readers', async () => {
    native.previous = [
      { name: 'old.png', time: Date.now() - 25 * 3600000 },
      { name: 'recent.png', time: Date.now() - 1000 },
    ];
    let finish!: () => void;
    native.write.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const result = exportWorkoutStory(png, 'share', 'Partager la séance');
    await vi.waitFor(() =>
      expect(native.write).toHaveBeenCalledWith(png, { encoding: 'base64' }),
    );
    expect(native.share).not.toHaveBeenCalled();
    finish();
    await expect(result).resolves.toBe('shared');
    expect(native.share).toHaveBeenCalledWith(uri, {
      dialogTitle: 'Partager la séance',
      mimeType: 'image/png',
      UTI: 'public.png',
    });
    expect(native.permission).not.toHaveBeenCalled();
    expect(native.save).not.toHaveBeenCalled();
    expect(native.remove).toHaveBeenCalledExactlyOnceWith(
      directory + 'old.png',
    );
  });

  it('does not write or share another format if the chooser is unavailable', async () => {
    native.available.mockResolvedValue(false);
    await expect(exportWorkoutStory(png, 'share', 'Share')).resolves.toBe(
      'unavailable',
    );
    expect(native.write).not.toHaveBeenCalled();
    expect(native.share).not.toHaveBeenCalled();
  });

  it('saves to the Android gallery without requesting access to existing media', async () => {
    await expect(exportWorkoutStory(png, 'save', '')).resolves.toBe('saved');
    expect(native.permission).not.toHaveBeenCalled();
    expect(native.save).toHaveBeenCalledExactlyOnceWith(uri);
    expect(native.remove).toHaveBeenCalledExactlyOnceWith(uri);
    expect(native.share).not.toHaveBeenCalled();
  });

  it.each([
    ['ios', 18],
    ['android', 29],
  ] as const)(
    'only requests write permission on %s and stops on denial',
    async (os, version) => {
      native.platform.OS = os;
      native.platform.Version = version;
      native.permission.mockResolvedValue({ granted: false });
      await expect(exportWorkoutStory(png, 'save', '')).resolves.toBe('denied');
      expect(native.permission).toHaveBeenCalledExactlyOnceWith(true, []);
      expect(native.write).not.toHaveBeenCalled();
      expect(native.save).not.toHaveBeenCalled();
    },
  );

  it('cleans up failed transfers and surfaces errors for retry', async () => {
    native.share.mockRejectedValue(new Error('OS error'));
    await expect(exportWorkoutStory(png, 'share', 'Share')).rejects.toThrow(
      'OS error',
    );
    expect(native.remove).toHaveBeenCalledExactlyOnceWith(uri);
  });

  it('rejects invalid captures before attempting to save', async () => {
    await expect(exportWorkoutStory('', 'save', '')).rejects.toThrow(
      'Invalid PNG',
    );
    expect(native.write).not.toHaveBeenCalled();
  });
});
