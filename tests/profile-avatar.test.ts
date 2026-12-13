import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, it, vi } from 'vitest';
import { migrate } from '../src/database/migrations';
import {
  ACCOUNT_DELETION_CONFIRMATION_PHRASE,
  requestAccountDeletion,
} from '../src/services/gdpr';
import {
  pickProfileAvatar,
  readProfileAvatar,
  removeProfileAvatar,
} from '../src/services/profileAvatar';
import { nodeDatabase } from './helpers/database';

const native = vi.hoisted(() => ({
  pick: vi.fn(),
  save: vi.fn(),
  crop: vi.fn(),
  resize: vi.fn(),
  release: vi.fn(),
  discard: vi.fn(),
}));
vi.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: class {
    exists = true;
    constructor(public uri: string) {}
    delete() {
      native.discard(this.uri);
    }
  },
}));
vi.mock('expo-image-picker', () => ({ launchImageLibraryAsync: native.pick }));
vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: () => native },
}));

const original = 'file:///photos/original.jpg';
const temporary = 'file:///cache/thumb.jpg';
const owner = randomUUID();
const other = randomUUID();

beforeEach(() => {
  vi.resetAllMocks();
  native.pick.mockResolvedValue({
    canceled: false,
    assets: [{ uri: original, width: 1280, height: 960, type: 'image' }],
  });
  native.resize.mockReturnValue({
    renderAsync: async () => ({
      saveAsync: native.save,
      release: native.release,
    }),
  });
  native.save.mockResolvedValue({ uri: temporary, base64: '/9j/2Q==' });
});

it('crops and persists only a small, account-specific JPEG across restarts', async () => {
  const path = join(tmpdir(), 'orbit-avatar-' + randomUUID() + '.sqlite');
  let connection = nodeDatabase(path);
  try {
    await migrate(connection.db);
    const uri = await pickProfileAvatar(connection.db, owner);
    expect(uri).toBe('data:image/jpeg;base64,/9j/2Q==');
    expect(native.pick).toHaveBeenCalledWith(
      expect.objectContaining({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
      }),
    );
    expect(native.crop).toHaveBeenCalledWith({
      originX: 160,
      originY: 0,
      width: 960,
      height: 960,
    });
    expect(native.resize).toHaveBeenCalledWith({ width: 480, height: 480 });
    expect(native.discard.mock.calls).toEqual([[temporary]]);
    connection.close();
    connection = nodeDatabase(path);
    expect(await readProfileAvatar(connection.db, owner)).toBe(uri);
    expect(await readProfileAvatar(connection.db, other)).toBeNull();
    native.save.mockResolvedValue({ uri: temporary, base64: 'AAAA' });
    const updated = await pickProfileAvatar(connection.db, owner);
    expect(updated).not.toBe(uri);
    expect(await readProfileAvatar(connection.db, owner)).toBe(updated);
    await removeProfileAvatar(connection.db, owner);
    expect(await readProfileAvatar(connection.db, owner)).toBeNull();
  } finally {
    connection.close();
    rmSync(path, { force: true });
  }
});

it('preserves the previous avatar on cancel, invalid output or a write error', async () => {
  const { db, close } = nodeDatabase();
  try {
    await migrate(db);
    const before = await pickProfileAvatar(db, owner);
    native.pick.mockResolvedValueOnce({ canceled: true, assets: null });
    expect(await pickProfileAvatar(db, owner)).toBeNull();
    native.save.mockResolvedValueOnce({
      uri: temporary,
      base64: 'x'.repeat(512 * 1024),
    });
    await expect(pickProfileAvatar(db, owner)).rejects.toThrow(
      'AVATAR_INVALID',
    );
    native.save.mockResolvedValueOnce({ uri: temporary, base64: 'BBBB' });
    vi.spyOn(db, 'run').mockRejectedValueOnce(new Error('disk full'));
    await expect(pickProfileAvatar(db, owner)).rejects.toThrow('disk full');
    expect(await readProfileAvatar(db, owner)).toBe(before);
    expect(native.discard).not.toHaveBeenCalledWith(original);
  } finally {
    close();
  }
});

it('cleans up temporary picker files on failure and erases only the deleted account’s avatar', async () => {
  const { db, close } = nodeDatabase();
  try {
    await migrate(db);
    const cacheUri = 'file:///cache/ImagePicker/picked.jpg';
    native.pick.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: cacheUri, width: 140, height: 140 }],
    });
    native.save.mockRejectedValueOnce(new Error('encoding failed'));
    await expect(pickProfileAvatar(db, owner)).rejects.toThrow(
      'encoding failed',
    );
    expect(native.crop).not.toHaveBeenCalled();
    expect(native.resize).toHaveBeenCalledWith({ width: 140, height: 140 });
    expect(native.release).toHaveBeenCalledTimes(2);
    expect(native.discard).toHaveBeenCalledWith(cacheUri);
    await pickProfileAvatar(db, owner);
    const retained = await pickProfileAvatar(db, other);
    await requestAccountDeletion(db, owner, {
      confirmed: true,
      confirmationPhrase: ACCOUNT_DELETION_CONFIRMATION_PHRASE,
    });
    expect(await readProfileAvatar(db, owner)).toBeNull();
    expect(await readProfileAvatar(db, other)).toBe(retained);
  } finally {
    close();
  }
});
