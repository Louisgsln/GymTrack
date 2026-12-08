import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrate } from '../src/database/migrations';
import { EntityRepository } from '../src/repositories/entities';
import {
  PROGRESS_PHOTO_EXTENSIONS,
  PROGRESS_PHOTO_MAX_BYTES,
  detectProgressPhoto,
  expoProgressPhotoFileStore,
  expoProgressPhotoPicker,
  validateProgressPhotoMimeAndSize,
  type ProgressPhotoExtension,
  type ProgressPhotoFileStore,
  type ProgressPhotoPicker,
  type ProgressPhotoSource,
} from '../src/features/progress/photoNative';
import {
  ProgressPhotoService,
  buildPhotoComparison,
} from '../src/services/progressPhotos';
import type {
  ProgressPhoto,
  ProgressPhotoFileRecord,
} from '../src/types/planningPhotos';
import { nodeDatabase, setup } from './helpers/database';

const nativeMocks = vi.hoisted(() => ({
  objects: new Map<string, Uint8Array>(),
  open: vi.fn(),
  close: vi.fn(),
  read: vi.fn(),
  copy: vi.fn(),
  directory: vi.fn(),
  pick: vi.fn(),
  pending: vi.fn(),
}));

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digest: async (_alg: string, bytes: Uint8Array) =>
    Uint8Array.from([0xab, 0xcd, bytes.length & 0xff, 0x01]).buffer,
}));

vi.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: nativeMocks.pick,
  getPendingResultAsync: nativeMocks.pending,
}));

vi.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...parts: string[]) {
      this.uri = parts.join('/');
    }
    get exists() {
      return nativeMocks.objects.has(this.uri);
    }
    get size() {
      return nativeMocks.objects.get(this.uri)!.length;
    }
    open(mode: string) {
      nativeMocks.open(mode);
      return {
        readBytes: async (count: number) => {
          nativeMocks.read(count);
          return nativeMocks.objects.get(this.uri)!.slice(0, count);
        },
        close: nativeMocks.close,
      };
    }
    async copy(destination: File) {
      await nativeMocks.copy();
      nativeMocks.objects.set(
        destination.uri,
        nativeMocks.objects.get(this.uri)!.slice(),
      );
    }
    async write(content: Uint8Array | string) {
      await nativeMocks.copy();
      const bytes =
        typeof content === 'string'
          ? new TextEncoder().encode(content)
          : content.slice();
      nativeMocks.objects.set(this.uri, bytes);
    }
    delete() {
      nativeMocks.objects.delete(this.uri);
    }
  }
  return {
    File,
    FileMode: { ReadOnly: 'read-only' },
    Paths: { document: 'file:///documents' },
    Directory: class {
      create(options: unknown) {
        nativeMocks.directory(options);
      }
    },
  };
});

const jpegHeader = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const pngHeader = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
const webpHeader = new TextEncoder().encode('RIFF1234WEBP');
const heicHeader = new TextEncoder().encode('0000ftypheic');

function createMockPhotoStore() {
  const objects = new Map<
    string,
    { size: number; header: Uint8Array; sha256?: string }
  >();
  const faults = { copy: false, partial: false, remove: false };

  const store: ProgressPhotoFileStore = {
    uri(ownerId, photoId, extension) {
      return `file:///private/progress-photos/${ownerId}/${photoId}.${extension}`;
    },
    async inspect(uri) {
      const value = objects.get(uri);
      if (!value) throw new Error('MEDIA_MISSING');
      return { size: value.size, header: value.header, sha256: value.sha256 };
    },
    async copy(sourceUri, ownerId, photoId, extension) {
      const source = objects.get(sourceUri);
      if (!source) throw new Error('MEDIA_MISSING');
      const detected = detectProgressPhoto(source.header, source.size);
      const localUri = store.uri(ownerId, photoId, extension);
      objects.set(localUri, {
        ...source,
        size: faults.partial ? 1 : source.size,
      });
      if (faults.copy) throw new Error('COPY_FAILED');
      return {
        localUri,
        mimeType: detected.mimeType,
        byteSize: faults.partial ? 1 : source.size,
        sha256: source.sha256 ?? `sha256-${photoId}`,
      };
    },
    async get(ownerId, photoId, extension) {
      const localUri = store.uri(ownerId, photoId, extension);
      const value = objects.get(localUri);
      return value ? { uri: localUri, size: value.size } : null;
    },
    async remove(ownerId, photoId, extension) {
      if (faults.remove) throw new Error('REMOVE_FAILED');
      objects.delete(store.uri(ownerId, photoId, extension));
    },
  };

  const pickerState = {
    value: null as ProgressPhotoSource | null,
    pending: null as ProgressPhotoSource | null,
    calls: 0,
  };

  const picker: ProgressPhotoPicker = {
    async pick() {
      pickerState.calls++;
      return pickerState.value;
    },
    async pending() {
      return pickerState.pending;
    },
  };

  return { store, picker, objects, faults, pickerState };
}

describe('ProgressPhotoService & SQLite v13 pipeline', () => {
  let sys: Awaited<ReturnType<typeof setup>>;
  let mock: ReturnType<typeof createMockPhotoStore>;
  let service: ProgressPhotoService;

  beforeEach(async () => {
    sys = await setup();
    mock = createMockPhotoStore();
    service = new ProgressPhotoService(sys.repo, mock.store, mock.picker);
    mock.objects.set('file:///library/front.jpg', {
      size: 120_000,
      header: jpegHeader,
      sha256: 'abc123jpeg',
    });
    mock.objects.set('file:///library/side.png', {
      size: 240_000,
      header: pngHeader,
      sha256: 'def456png',
    });
    mock.objects.set('file:///library/back.webp', {
      size: 95_000,
      header: webpHeader,
      sha256: 'ghi789webp',
    });
  });

  afterEach(() => {
    sys.close();
    vi.restoreAllMocks();
  });

  it('adds, lists, filters, and deletes private photos with local-only file journal never enqueued to sync_queue', async () => {
    sys.clock.value = '2026-08-01T08:00:00.000Z';
    const front = await service.addProgressPhoto({
      source: { uri: 'file:///library/front.jpg', width: 1080, height: 1440 },
      diaryDate: '2026-08-01',
      pose: 'FRONT',
      weightKgSnapshot: 82.4,
      note: 'Morning light',
    });

    sys.clock.value = '2026-08-15T08:30:00.000Z';
    const side = await service.addProgressPhoto({
      source: { uri: 'file:///library/side.png', width: 1080, height: 1440 },
      diaryDate: '2026-08-15',
      pose: 'SIDE',
      weightKgSnapshot: 81.1,
    });

    sys.clock.value = '2026-09-01T09:00:00.000Z';
    const custom = await service.addProgressPhoto({
      source: { uri: 'file:///library/back.webp', width: 900, height: 1200 },
      diaryDate: '2026-09-01',
      pose: 'CUSTOM',
      customPoseLabel: 'Double biceps',
    });

    expect(front.photo.visibility).toBe('PRIVATE');
    expect(front.photo.mimeType).toBe('image/jpeg');
    expect(front.localUri).toContain('/progress-photos/');
    expect(side.photo.mimeType).toBe('image/png');
    expect(custom.photo.mimeType).toBe('image/webp');
    expect(custom.photo.customPoseLabel).toBe('Double biceps');

    // Local file tracking table has 3 COMMITTED rows and NEVER appears in sync_queue
    const fileRows = await sys.db.all<ProgressPhotoFileRecord>(
      'SELECT * FROM progress_photo_files WHERE owner_id = ?',
      [sys.ownerId],
    );
    expect(fileRows).toHaveLength(3);
    expect(fileRows.every((row) => row.status === 'COMMITTED')).toBe(true);

    const fileSyncRows = await sys.db.all(
      "SELECT * FROM sync_queue WHERE entity_type = 'progress_photo_files'",
    );
    expect(fileSyncRows).toEqual([]);

    // progress_photos sync_queue payload keeps visibility PRIVATE and leaks no local URIs
    const photoSyncRows = await sys.db.all<{ payload: string }>(
      "SELECT payload FROM sync_queue WHERE entity_type = 'progress_photos'",
    );
    expect(photoSyncRows).toHaveLength(3);
    for (const row of photoSyncRows) {
      expect(row.payload).toContain('"visibility":"PRIVATE"');
      expect(row.payload).not.toContain('file://');
      expect(row.payload).not.toContain('content://');
      expect(row.payload).not.toContain('EXIF');
    }

    // List all (chronological descending)
    const all = await service.listProgressPhotos();
    expect(all.map((item) => item.photo.id)).toEqual([
      custom.photo.id,
      side.photo.id,
      front.photo.id,
    ]);

    // Filter by pose & date range
    const onlySide = await service.listProgressPhotos({ pose: 'SIDE' });
    expect(onlySide.map((item) => item.photo.id)).toEqual([side.photo.id]);

    const augustOnly = await service.listProgressPhotos({
      startDate: '2026-08-01',
      endDate: '2026-08-31',
    });
    expect(augustOnly.map((item) => item.photo.id)).toEqual([
      side.photo.id,
      front.photo.id,
    ]);

    await expect(
      service.listProgressPhotos({
        startDate: '2026-09-10',
        endDate: '2026-09-01',
      }),
    ).rejects.toMatchObject({ code: 'INVALID_DATE_RANGE' });

    // Delete photo: soft-deletes metadata, marks CLEANUP_PENDING, removes physical file & journal row
    await service.deleteProgressPhoto(side.photo.id);
    const deletedMeta = await sys.repo.get('progress_photos', side.photo.id);
    expect(deletedMeta.deletedAt).not.toBeNull();
    expect(mock.objects.has(side.localUri!)).toBe(false);
    // Original gallery image is preserved
    expect(mock.objects.has('file:///library/side.png')).toBe(true);

    const remainingFiles = await sys.db.all<ProgressPhotoFileRecord>(
      'SELECT * FROM progress_photo_files WHERE owner_id = ?',
      [sys.ownerId],
    );
    expect(remainingFiles.map((row) => row.photo_id).sort()).toEqual(
      [front.photo.id, custom.photo.id].sort(),
    );

    const afterDelete = await service.listProgressPhotos();
    expect(afterDelete.map((item) => item.photo.id)).toEqual([
      custom.photo.id,
      front.photo.id,
    ]);

    await expect(
      service.deleteProgressPhoto(side.photo.id),
    ).rejects.toMatchObject({ code: 'PHOTO_NOT_FOUND' });
    await expect(service.getProgressPhoto(side.photo.id)).rejects.toMatchObject(
      { code: 'PHOTO_NOT_FOUND' },
    );
    await expect(
      service.deleteProgressPhoto(randomUUID()),
    ).rejects.toMatchObject({ code: 'PHOTO_NOT_FOUND' });
  });

  it('enforces strict privacy lock and rejects unsupported MIME, oversized files, and remote URIs', async () => {
    // Tampered visibility throws PHOTO_PRIVACY_VIOLATION before copying or writing DB
    await expect(
      service.addProgressPhoto({
        source: { uri: 'file:///library/front.jpg' },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
        visibility: 'PUBLIC',
      }),
    ).rejects.toMatchObject({ code: 'PHOTO_PRIVACY_VIOLATION' });

    await expect(
      service.pickAndAddProgressPhoto({
        diaryDate: '2026-09-05',
        pose: 'FRONT',
        visibility: 'FRIENDS',
      }),
    ).rejects.toMatchObject({ code: 'PHOTO_PRIVACY_VIOLATION' });

    // Unsupported MIME (HEIC)
    mock.objects.set('file:///library/photo.heic', {
      size: 50_000,
      header: heicHeader,
    });
    await expect(
      service.addProgressPhoto({
        source: { uri: 'file:///library/photo.heic' },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_UNSUPPORTED' });

    // Oversized (> 15 MB)
    mock.objects.set('file:///library/huge.jpg', {
      size: PROGRESS_PHOTO_MAX_BYTES + 1,
      header: jpegHeader,
    });
    await expect(
      service.addProgressPhoto({
        source: { uri: 'file:///library/huge.jpg' },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_TOO_LARGE' });

    // Remote URI rejected by source schema
    await expect(
      service.addProgressPhoto({
        source: { uri: 'https://example.com/photo.jpg' },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
      }),
    ).rejects.toThrow();

    // Invalid weight snapshot
    await expect(
      service.addProgressPhoto({
        source: { uri: 'file:///library/front.jpg' },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
        weightKgSnapshot: 2,
      }),
    ).rejects.toMatchObject({ code: 'INVALID_WEIGHT' });

    expect(await sys.repo.list('progress_photos')).toEqual([]);
    expect(await sys.db.all('SELECT * FROM progress_photo_files')).toEqual([]);

    // Exact 15 MB boundary is allowed
    expect(
      detectProgressPhoto(jpegHeader, PROGRESS_PHOTO_MAX_BYTES).mimeType,
    ).toBe('image/jpeg');
    expect(
      validateProgressPhotoMimeAndSize('image/webp', PROGRESS_PHOTO_MAX_BYTES),
    ).toBe('image/webp');
    expect(() => validateProgressPhotoMimeAndSize('image/gif', 1024)).toThrow(
      'MEDIA_UNSUPPORTED',
    );
    expect(() =>
      validateProgressPhotoMimeAndSize(
        'image/png',
        PROGRESS_PHOTO_MAX_BYTES + 1,
      ),
    ).toThrow('MEDIA_TOO_LARGE');
  });

  it('rolls back DB and removes physical file on copy, verification, or database failure', async () => {
    const initialQueue = await sys.db.all('SELECT * FROM sync_queue');

    // 1. Copy fault
    mock.faults.copy = true;
    await expect(
      service.addProgressPhoto({
        source: { uri: 'file:///library/front.jpg' },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
      }),
    ).rejects.toThrow('COPY_FAILED');
    mock.faults.copy = false;

    // 2. Partial/corrupt copy verification fault
    mock.faults.partial = true;
    await expect(
      service.addProgressPhoto({
        source: { uri: 'file:///library/front.jpg' },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
      }),
    ).rejects.toMatchObject({ code: 'MEDIA_MISSING' });
    mock.faults.partial = false;

    // 3. Atomic DB insert failure (trigger aborts insert into progress_photos)
    await sys.db.exec(
      "CREATE TRIGGER fail_photo_insert BEFORE INSERT ON progress_photos BEGIN SELECT RAISE(ABORT, 'DB_INSERT_FAILED'); END;",
    );
    await expect(
      service.addProgressPhoto({
        source: { uri: 'file:///library/front.jpg' },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
      }),
    ).rejects.toThrow('DB_INSERT_FAILED');

    expect(await sys.repo.list('progress_photos')).toEqual([]);
    expect(await sys.db.all('SELECT * FROM progress_photo_files')).toEqual([]);
    expect(await sys.db.all('SELECT * FROM sync_queue')).toEqual(initialQueue);
    // No orphaned private files remain in the mock file store
    expect(
      [...mock.objects.keys()].filter((uri) =>
        uri.includes('/progress-photos/'),
      ),
    ).toEqual([]);
  });

  it('recovers PENDING crash leftovers, CLEANUP_PENDING deletes, and tombstoned orphans without touching active or foreign files', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    const active = await service.addProgressPhoto({
      source: { uri: 'file:///library/front.jpg' },
      diaryDate: '2026-09-01',
      pose: 'FRONT',
    });

    const toFailDelete = await service.addProgressPhoto({
      source: { uri: 'file:///library/side.png' },
      diaryDate: '2026-09-02',
      pose: 'SIDE',
    });

    // Simulate failed physical removal on delete -> leaves CLEANUP_PENDING
    mock.faults.remove = true;
    await expect(
      service.deleteProgressPhoto(toFailDelete.photo.id),
    ).rejects.toMatchObject({ code: 'MEDIA_CLEANUP_PENDING' });
    mock.faults.remove = false;

    // Simulate crashed upload leaving a PENDING file + physical artifact
    const crashedId = randomUUID();
    const crashedUri = mock.store.uri(sys.ownerId, crashedId, 'jpg');
    mock.objects.set(crashedUri, { size: 5000, header: jpegHeader });
    await sys.db.run(
      `INSERT INTO progress_photo_files(photo_id, owner_id, local_uri, sha256, byte_size, mime_type, status, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        crashedId,
        sys.ownerId,
        crashedUri,
        null,
        5000,
        'image/jpeg',
        'PENDING',
        sys.clock.value,
        sys.clock.value,
      ],
    );

    // Simulate orphaned COMMITTED file whose metadata is missing (e.g. pulled tombstone)
    const orphanId = randomUUID();
    const orphanUri = mock.store.uri(sys.ownerId, orphanId, 'webp');
    mock.objects.set(orphanUri, { size: 4000, header: webpHeader });
    await sys.db.run(
      `INSERT INTO progress_photo_files(photo_id, owner_id, local_uri, sha256, byte_size, mime_type, status, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        orphanId,
        sys.ownerId,
        orphanUri,
        null,
        4000,
        'image/webp',
        'COMMITTED',
        sys.clock.value,
        sys.clock.value,
      ],
    );

    // Simulate another owner's PENDING file (must never be touched!)
    const otherOwnerId = randomUUID();
    const otherPhotoId = randomUUID();
    const otherUri = mock.store.uri(otherOwnerId, otherPhotoId, 'png');
    mock.objects.set(otherUri, { size: 3000, header: pngHeader });
    await sys.db.run(
      `INSERT INTO progress_photo_files(photo_id, owner_id, local_uri, sha256, byte_size, mime_type, status, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`,
      [
        otherPhotoId,
        otherOwnerId,
        otherUri,
        null,
        3000,
        'image/png',
        'PENDING',
        sys.clock.value,
        sys.clock.value,
      ],
    );

    const recovery = await service.recover();
    expect(recovery).toEqual({ cleanedCount: 3, remainingPendingCount: 0 });

    // Active photo untouched
    expect(mock.objects.has(active.localUri!)).toBe(true);
    // All 3 stale files purged
    expect(mock.objects.has(toFailDelete.localUri!)).toBe(false);
    expect(mock.objects.has(crashedUri)).toBe(false);
    expect(mock.objects.has(orphanUri)).toBe(false);
    // Other owner's file untouched
    expect(mock.objects.has(otherUri)).toBe(true);

    const ownerFileRows = await sys.db.all<ProgressPhotoFileRecord>(
      'SELECT * FROM progress_photo_files WHERE owner_id = ?',
      [sys.ownerId],
    );
    expect(ownerFileRows.map((row) => row.photo_id)).toEqual([active.photo.id]);
  });

  it('supports picker workflow and handles picker cancellation cleanly', async () => {
    mock.pickerState.value = null;
    expect(
      await service.pickAndAddProgressPhoto({
        diaryDate: '2026-09-05',
        pose: 'FRONT',
      }),
    ).toBeNull();
    expect(await service.listProgressPhotos()).toEqual([]);

    mock.pickerState.value = {
      uri: 'file:///library/front.jpg',
      width: 1080,
      height: 1440,
    };
    const picked = await service.pickAndAddProgressPhoto({
      diaryDate: '2026-09-05',
      pose: 'FRONT',
      weightKgSnapshot: 77.5,
    });
    expect(picked?.photo.pose).toBe('FRONT');
    expect(picked?.photo.weightKgSnapshot).toBe(77.5);
  });

  it('computes chronological ordering, daysElapsed, and weightDeltaKg (including null when snapshot missing)', async () => {
    sys.clock.value = '2026-03-01T08:00:00.000Z';
    const march = await service.addProgressPhoto({
      source: { uri: 'file:///library/front.jpg' },
      diaryDate: '2026-03-01',
      pose: 'FRONT',
      weightKgSnapshot: 80.5,
    });

    sys.clock.value = '2026-04-01T08:00:00.000Z';
    const april = await service.addProgressPhoto({
      source: { uri: 'file:///library/side.png' },
      diaryDate: '2026-04-01',
      pose: 'FRONT',
      weightKgSnapshot: 78.2,
    });

    sys.clock.value = '2026-04-15T08:00:00.000Z';
    const noWeight = await service.addProgressPhoto({
      source: { uri: 'file:///library/back.webp' },
      diaryDate: '2026-04-15',
      pose: 'FRONT',
    });

    // Reverse argument order still produces chronological before -> after
    const cmpReversed = buildPhotoComparison(april.photo, march.photo);
    expect(cmpReversed.before.id).toBe(march.photo.id);
    expect(cmpReversed.after.id).toBe(april.photo.id);
    expect(cmpReversed.daysElapsed).toBe(31);
    expect(cmpReversed.weightDeltaKg).toBe(-2.3);

    // Missing weight snapshot produces null weightDeltaKg
    const cmpMissing = service.buildPhotoComparison(
      march.photo,
      noWeight.photo,
    );
    expect(cmpMissing.before.id).toBe(march.photo.id);
    expect(cmpMissing.after.id).toBe(noWeight.photo.id);
    expect(cmpMissing.daysElapsed).toBe(45);
    expect(cmpMissing.weightDeltaKg).toBeNull();

    // Tampered non-PRIVATE photo rejected
    const tampered = {
      ...march.photo,
      visibility: 'PUBLIC',
    } as unknown as ProgressPhoto;
    expect(() => buildPhotoComparison(tampered, april.photo)).toThrow(
      'PHOTO_PRIVACY_VIOLATION',
    );
  });

  it('persists progress photos and file tracking across real SQLite disk reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-photos-'));
    const dbPath = join(dir, 'gymtrack.sqlite');
    const ownerId = randomUUID();
    const sharedMock = createMockPhotoStore();
    sharedMock.objects.set('file:///library/disk.jpg', {
      size: 64_000,
      header: jpegHeader,
      sha256: 'disksha256',
    });

    try {
      const conn1 = nodeDatabase(dbPath);
      await migrate(conn1.db);
      const repo1 = new EntityRepository(conn1.db, ownerId, {
        id: randomUUID,
        now: () => '2026-09-05T10:00:00.000Z',
      });
      const svc1 = new ProgressPhotoService(repo1, sharedMock.store);
      const added = await svc1.addProgressPhoto({
        source: { uri: 'file:///library/disk.jpg', width: 800, height: 1200 },
        diaryDate: '2026-09-05',
        pose: 'BACK',
        weightKgSnapshot: 76.4,
        note: 'Persisted across restart',
      });
      conn1.close();

      // Reopen from disk
      const conn2 = nodeDatabase(dbPath);
      await migrate(conn2.db);
      const repo2 = new EntityRepository(conn2.db, ownerId, {
        id: randomUUID,
        now: () => '2026-09-06T10:00:00.000Z',
      });
      const svc2 = new ProgressPhotoService(repo2, sharedMock.store);
      const recovery = await svc2.recover();
      expect(recovery).toEqual({ cleanedCount: 0, remainingPendingCount: 0 });

      const listed = await svc2.listProgressPhotos();
      expect(listed).toHaveLength(1);
      expect(listed[0]?.photo.id).toBe(added.photo.id);
      expect(listed[0]?.photo.visibility).toBe('PRIVATE');
      expect(listed[0]?.photo.note).toBe('Persisted across restart');
      expect(listed[0]?.localUri).toBe(added.localUri);
      conn2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('Expo native progress photo adapter (photoNative.ts)', () => {
  beforeEach(() => {
    nativeMocks.objects.clear();
    vi.clearAllMocks();
    nativeMocks.objects.set('file:///library/pick.jpg', jpegHeader);
  });

  it('copies validated photos into private progress-photos/ directory, computes metadata, rejects traversal, and deletes safely', async () => {
    const ownerId = randomUUID();
    const photoId = randomUUID();
    const copied = await expoProgressPhotoFileStore.copy(
      'file:///library/pick.jpg',
      ownerId,
      photoId,
      PROGRESS_PHOTO_EXTENSIONS['image/jpeg'],
    );

    expect(copied.localUri).toBe(
      `file:///documents/progress-photos/${ownerId}/${photoId}.jpg`,
    );
    expect(copied.mimeType).toBe('image/jpeg');
    expect(copied.byteSize).toBe(jpegHeader.length);
    expect(copied.sha256).toBe('abcd0601');
    expect(nativeMocks.directory).toHaveBeenCalledWith({
      intermediates: true,
      idempotent: true,
    });
    expect(nativeMocks.close).toHaveBeenCalled();

    const found = await expoProgressPhotoFileStore.get(ownerId, photoId, 'jpg');
    expect(found).toEqual({
      uri: copied.localUri,
      size: jpegHeader.length,
    });

    await expect(
      expoProgressPhotoFileStore.remove('../escape', photoId, 'jpg'),
    ).rejects.toThrow();
    await expect(
      expoProgressPhotoFileStore.remove(
        ownerId,
        photoId,
        'exe' as ProgressPhotoExtension,
      ),
    ).rejects.toMatchObject({ code: 'MEDIA_UNSUPPORTED' });

    await expoProgressPhotoFileStore.remove(ownerId, photoId, 'jpg');
    expect(
      await expoProgressPhotoFileStore.get(ownerId, photoId, 'jpg'),
    ).toBeNull();
    // Original file stays untouched
    expect(nativeMocks.objects.has('file:///library/pick.jpg')).toBe(true);
  });

  it('picks images only without EXIF or base64 and maps cancellation and errors', async () => {
    nativeMocks.pick.mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///library/pick.jpg',
          type: 'image',
          width: 1080,
          height: 1440,
          exif: { GPSLatitude: 48.85 },
        },
      ],
    });
    const selected = await expoProgressPhotoPicker.pick();
    expect(selected).toEqual({
      uri: 'file:///library/pick.jpg',
      width: 1080,
      height: 1440,
    });
    expect(nativeMocks.pick).toHaveBeenCalledWith({
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      allowsEditing: false,
      exif: false,
      base64: false,
    });

    nativeMocks.pick.mockResolvedValue({ canceled: true, assets: null });
    expect(await expoProgressPhotoPicker.pick()).toBeNull();

    nativeMocks.pending.mockResolvedValue({
      code: 'E_PICKER',
      message: 'Failed',
    });
    await expect(expoProgressPhotoPicker.pending()).rejects.toMatchObject({
      code: 'MEDIA_PICKER_FAILED',
    });
  });

  it('strips binary JPEG APP1/EXIF/COM and PNG eXIf/tEXt/iTXt metadata before writing and blocks polyglots', async () => {
    const { hasExifMetadata } = await import('../src/services/storageSecurity');

    // JPEG with APP0 + APP1 ("Exif\0\0GPS") + COM ("secret comment") + SOS + EOI
    const jpegWithExifAndComment = Uint8Array.from([
      0xff,
      0xd8, // SOI
      0xff,
      0xe0,
      0x00,
      0x06,
      0x4a,
      0x46,
      0x49,
      0x46, // APP0 JFIF
      0xff,
      0xe1,
      0x00,
      0x0e,
      0x45,
      0x78,
      0x69,
      0x66,
      0x00,
      0x00,
      0x47,
      0x50,
      0x53,
      0x21,
      0x48,
      0x49, // APP1 Exif GPS
      0xff,
      0xfe,
      0x00,
      0x08,
      0x73,
      0x65,
      0x63,
      0x72,
      0x65,
      0x74, // COM "secret"
      0xff,
      0xda,
      0x00,
      0x04,
      0x11,
      0x22, // SOS + scan bytes
      0xff,
      0xd9, // EOI
    ]);
    expect(hasExifMetadata(jpegWithExifAndComment, 'image/jpeg')).toBe(true);

    nativeMocks.objects.set('file:///library/gps.jpg', jpegWithExifAndComment);
    const ownerId = randomUUID();
    const photoId = randomUUID();
    const copiedJpg = await expoProgressPhotoFileStore.copy(
      'file:///library/gps.jpg',
      ownerId,
      photoId,
      'jpg',
    );
    const savedJpg = nativeMocks.objects.get(copiedJpg.localUri)!;
    expect(savedJpg.byteLength).toBeLessThan(jpegWithExifAndComment.byteLength);
    expect(hasExifMetadata(savedJpg, 'image/jpeg')).toBe(false);
    expect(new TextDecoder().decode(savedJpg)).not.toContain('Exif');
    expect(new TextDecoder().decode(savedJpg)).not.toContain('secret');

    // PNG with eXIf, tEXt, iTXt chunks alongside IHDR + IEND
    const makePngChunk = (type: string, data: Uint8Array) => {
      const chunk = new Uint8Array(12 + data.length);
      const len = data.length;
      chunk[0] = (len >>> 24) & 0xff;
      chunk[1] = (len >>> 16) & 0xff;
      chunk[2] = (len >>> 8) & 0xff;
      chunk[3] = len & 0xff;
      for (let i = 0; i < 4; i += 1) chunk[4 + i] = type.charCodeAt(i);
      chunk.set(data, 8);
      return chunk;
    };
    const pngChunks = [
      pngHeader,
      makePngChunk('IHDR', new Uint8Array(13)),
      makePngChunk('eXIf', new TextEncoder().encode('GPS_COORDS')),
      makePngChunk('tEXt', new TextEncoder().encode('Author\0Private')),
      makePngChunk('iTXt', new TextEncoder().encode('Location\0Paris')),
      makePngChunk('IEND', new Uint8Array(0)),
    ];
    const totalPngLen = pngChunks.reduce((acc, c) => acc + c.byteLength, 0);
    const pngWithMeta = new Uint8Array(totalPngLen);
    let pos = 0;
    for (const c of pngChunks) {
      pngWithMeta.set(c, pos);
      pos += c.byteLength;
    }
    expect(hasExifMetadata(pngWithMeta, 'image/png')).toBe(true);

    nativeMocks.objects.set('file:///library/meta.png', pngWithMeta);
    const pngId = randomUUID();
    const copiedPng = await expoProgressPhotoFileStore.copy(
      'file:///library/meta.png',
      ownerId,
      pngId,
      'png',
    );
    const savedPng = nativeMocks.objects.get(copiedPng.localUri)!;
    expect(hasExifMetadata(savedPng, 'image/png')).toBe(false);
    const decodedPng = new TextDecoder().decode(savedPng);
    expect(decodedPng).not.toContain('GPS_COORDS');
    expect(decodedPng).not.toContain('Private');
    expect(decodedPng).not.toContain('Paris');
    expect(decodedPng).toContain('IHDR');
    expect(decodedPng).toContain('IEND');

    // Polyglot JPEG with embedded <script> MUST be rejected and never written
    const scriptBytes = new TextEncoder().encode('<script>alert(1)</script>');
    const polyglot = new Uint8Array(jpegHeader.length + scriptBytes.length);
    polyglot.set(jpegHeader, 0);
    polyglot.set(scriptBytes, jpegHeader.length);
    nativeMocks.objects.set('file:///library/polyglot.jpg', polyglot);
    const badId = randomUUID();
    await expect(
      expoProgressPhotoFileStore.copy(
        'file:///library/polyglot.jpg',
        ownerId,
        badId,
        'jpg',
      ),
    ).rejects.toMatchObject({ code: 'UNSAFE_IMAGE_PAYLOAD' });
    expect(
      await expoProgressPhotoFileStore.get(ownerId, badId, 'jpg'),
    ).toBeNull();
  });
});
