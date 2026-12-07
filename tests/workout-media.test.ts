import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { nodeDatabase, setup } from './helpers/database';
import { pngHeader, mp4Header, photoSource } from './helpers/media';
import { WorkoutMediaService } from '../src/services/workoutMedia';
import { EntityRepository } from '../src/repositories/entities';
import { migrate, migrations } from '../src/database/migrations';
import { detectMedia } from '../src/features/media/model';
let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
  s.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
});
afterEach(() => {
  s.close();
  vi.restoreAllMocks();
});
async function workout() {
  const w = await s.training.start('Media workout');
  await s.training.finish(w.id);
  return w;
}
it('copies photos and videos before storing metadata, preserves the original and syncs no URI/filename/EXIF', async () => {
  const w = await workout();
  const photo = await s.workoutMedia.add(w.id, photoSource);
  s.media.objects.set('file:///library/video.mov', {
    size: 200,
    header: mp4Header,
  });
  const video = await s.workoutMedia.add(w.id, {
    ...photoSource,
    uri: 'file:///library/video.mov',
    durationSeconds: 3.5,
  });
  expect(video).toMatchObject({
    kind: 'VIDEO',
    mimeType: 'video/mp4',
    durationSeconds: 3.5,
    position: 1,
  });
  expect(photo).toMatchObject({
    kind: 'IMAGE',
    sizeBytes: 100,
    durationSeconds: null,
    position: 0,
  });
  const view = await s.workoutMedia.list(w.id);
  expect(view.items.map((i) => i.media.id)).toEqual([photo.id, video.id]);
  expect(view.items.every((i) => i.uri?.startsWith('file:///private/'))).toBe(
    true,
  );
  await s.workoutMedia.caption(photo.id, 'Technique');
  const queue = await s.db.all<{ payload: string }>(
    "SELECT payload FROM sync_queue WHERE entity_type='workout_media'",
  );
  expect(queue).toHaveLength(3);
  for (const entry of queue)
    for (const forbidden of [
      'file://',
      'content://',
      'photo.png',
      'EXIF',
      'uri',
    ])
      expect(entry.payload).not.toContain(forbidden);
  expect(s.media.objects.has(photoSource.uri)).toBe(true);
  const text = await s.workoutSharing.export(w.id, {
    locale: 'fr',
    weightUnit: 'kg',
    includeNotes: true,
  });
  expect(text.message).not.toContain('Technique');
  expect(text.message).not.toContain(photo.id);
});
it('rejects unsupported/remote/oversized inputs and discarded or foreign workouts before copying', async () => {
  const w = await s.training.start('Active');
  await s.training.finish(w.id, true);
  await expect(s.workoutMedia.add(w.id, photoSource)).rejects.toMatchObject({
    code: 'WORKOUT_CLOSED',
  });
  const valid = await workout();
  const other = new WorkoutMediaService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
    s.media.files,
    s.media.picker,
  );
  await expect(other.add(w.id, photoSource)).rejects.toMatchObject({
    code: 'NOT_FOUND',
  });
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await expect(
    s.workoutMedia.add(valid.id, {
      ...photoSource,
      uri: 'https://example.com/file',
    }),
  ).rejects.toThrow();
  await expect(
    s.workoutMedia.add(valid.id, { ...photoSource, width: 0 }),
  ).rejects.toThrow();
  s.media.objects.set(photoSource.uri, {
    size: 21 * 1024 * 1024,
    header: pngHeader,
  });
  await expect(s.workoutMedia.add(valid.id, photoSource)).rejects.toMatchObject(
    {
      code: 'MEDIA_TOO_LARGE',
    },
  );
  s.media.objects.set(photoSource.uri, {
    size: 100,
    header: new Uint8Array([1, 2, 3]),
  });
  await expect(s.workoutMedia.add(valid.id, photoSource)).rejects.toMatchObject(
    {
      code: 'MEDIA_UNSUPPORTED',
    },
  );
  expect(await s.repo.list('workout_media')).toEqual([]);
  expect(await s.db.all('SELECT * FROM workout_media_files')).toEqual([]);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('validates container signatures and byte limits without trusting the picker MIME label', () => {
  expect(detectMedia(new Uint8Array([255, 216, 255]), 3).mimeType).toBe(
    'image/jpeg',
  );
  expect(
    detectMedia(new TextEncoder().encode('RIFFxxxxWEBP'), 12).mimeType,
  ).toBe('image/webp');
  expect(
    detectMedia(new TextEncoder().encode('xxxxftypheic'), 12).mimeType,
  ).toBe('image/heic');
  expect(
    detectMedia(new TextEncoder().encode('xxxxftypqt  '), 12).mimeType,
  ).toBe('video/quicktime');
  expect(() => detectMedia(mp4Header, 101 * 1024 * 1024)).toThrow(
    'MEDIA_TOO_LARGE',
  );
  expect(() => detectMedia(pngHeader, 0)).toThrow('MEDIA_TOO_LARGE');
});
it('rolls back metadata/outbox and cleans partial files after copy and database failures', async () => {
  const w = await workout();
  const queue = await s.db.all('SELECT * FROM sync_queue');
  s.media.faults.copy = true;
  await expect(s.workoutMedia.add(w.id, photoSource)).rejects.toThrow(
    'COPY_FAILED',
  );
  s.media.faults.copy = false;
  s.media.faults.partial = true;
  await expect(s.workoutMedia.add(w.id, photoSource)).rejects.toThrow(
    'MEDIA_MISSING',
  );
  s.media.faults.partial = false;
  await s.db.exec(
    "CREATE TRIGGER fail_media BEFORE INSERT ON sync_queue WHEN NEW.entity_type='workout_media' BEGIN SELECT RAISE(ABORT,'OUTBOX_FAILED'); END;",
  );
  await expect(s.workoutMedia.add(w.id, photoSource)).rejects.toThrow(
    'OUTBOX_FAILED',
  );
  expect(await s.repo.list('workout_media')).toEqual([]);
  expect(await s.db.all('SELECT * FROM workout_media_files')).toEqual([]);
  expect([...s.media.objects.keys()]).toEqual([photoSource.uri]);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('journals unsuccessful cleanup and retries it without removing ready files or another owner files', async () => {
  const w = await workout();
  const ready = await s.workoutMedia.add(w.id, photoSource);
  s.media.faults.copy = true;
  s.media.faults.remove = true;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await expect(s.workoutMedia.add(w.id, photoSource)).rejects.toThrow();
  expect(
    await s.db.all("SELECT * FROM workout_media_files WHERE state='STAGED'"),
  ).toHaveLength(1);
  const otherOwner = randomUUID(),
    otherId = randomUUID();
  await s.db.run('INSERT INTO workout_media_files VALUES (?,?,?,?)', [
    otherId,
    otherOwner,
    'png',
    'STAGED',
  ]);
  s.media.objects.set(s.media.files.uri(otherOwner, otherId, 'png'), {
    size: 100,
    header: pngHeader,
  });
  s.media.faults.copy = false;
  s.media.faults.remove = false;
  await s.workoutMedia.recover();
  expect((await s.workoutMedia.list(w.id)).items[0]?.media.id).toBe(ready.id);
  expect(
    s.media.objects.has(s.media.files.uri(otherOwner, otherId, 'png')),
  ).toBe(true);
  expect(
    await s.db.all('SELECT * FROM workout_media_files WHERE owner_id=?', [
      s.ownerId,
    ]),
  ).toHaveLength(1);
});
it('keeps deletion atomic until the tombstone commits and retries physical cleanup without duplicate tombstones', async () => {
  const w = await workout();
  const m = await s.workoutMedia.add(w.id, photoSource);
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await s.db.exec(
    "CREATE TRIGGER fail_media BEFORE INSERT ON sync_queue WHEN NEW.entity_type='workout_media' BEGIN SELECT RAISE(ABORT,'OUTBOX_FAILED'); END;",
  );
  await expect(s.workoutMedia.remove(m.id)).rejects.toThrow();
  expect((await s.workoutMedia.list(w.id)).items).toHaveLength(1);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await s.db.exec('DROP TRIGGER fail_media');
  s.media.faults.remove = true;
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await expect(s.workoutMedia.remove(m.id)).rejects.toMatchObject({
    code: 'MEDIA_CLEANUP_PENDING',
  });
  expect((await s.workoutMedia.list(w.id)).items).toEqual([]);
  expect(
    await s.db.all(
      "SELECT * FROM workout_media_files WHERE state='DELETE_PENDING'",
    ),
  ).toHaveLength(1);
  const tombstones = await s.db.all('SELECT * FROM sync_queue');
  s.media.faults.remove = false;
  await s.workoutMedia.remove(m.id);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(tombstones);
  expect([...s.media.objects.keys()]).toEqual([photoSource.uri]);
  expect((await s.training.state()).history).toHaveLength(1);
});
it('reports missing files, accepts metadata without a local blob and cleans a pulled tombstone', async () => {
  const w = await workout();
  const m = await s.workoutMedia.add(w.id, photoSource);
  s.media.objects.delete(s.media.files.uri(s.ownerId, m.id, 'png'));
  expect((await s.workoutMedia.list(w.id)).items[0]?.uri).toBeNull();
  s.media.objects.set(s.media.files.uri(s.ownerId, m.id, 'png'), {
    size: 100,
    header: pngHeader,
  });
  await s.db.transaction((tx) =>
    s.repo.save('workout_media', { ...m, deletedAt: s.clock.value }, tx),
  );
  await s.workoutMedia.recover();
  expect(s.media.objects.has(s.media.files.uri(s.ownerId, m.id, 'png'))).toBe(
    false,
  );
});
it('does not create an attachment when selection is cancelled or denied, and guards concurrent additions', async () => {
  const w = await workout();
  const queue = await s.db.all('SELECT * FROM sync_queue');
  expect(await s.workoutMedia.select(w.id)).toBeNull();
  s.media.selection.denied = true;
  await expect(s.workoutMedia.select(w.id)).rejects.toThrow(
    'PERMISSION_DENIED',
  );
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  expect(
    await s.db.all(
      "SELECT * FROM local_settings WHERE key LIKE 'media-picker:%'",
    ),
  ).toEqual([]);
  const results = await Promise.all([
    s.workoutMedia.add(w.id, photoSource),
    s.workoutMedia.add(w.id, photoSource),
  ]);
  expect(results.map((m) => m.position)).toEqual([0, 1]);
});
it('recovers Android pending selections into their original workout exactly once even after commit-before-clear', async () => {
  const w = await workout();
  const id = randomUUID();
  const key = `media-picker:${s.ownerId}`,
    value = JSON.stringify({ workoutId: w.id, id });
  await s.db.run('INSERT INTO local_settings VALUES (?,?)', [key, value]);
  s.media.selection.pending = photoSource;
  await s.workoutMedia.recover();
  expect((await s.workoutMedia.list(w.id)).items[0]?.media.id).toBe(id);
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await s.db.run('INSERT INTO local_settings VALUES (?,?)', [key, value]);
  await s.workoutMedia.recover();
  expect((await s.workoutMedia.list(w.id)).items).toHaveLength(1);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('reopens SQLite with durable file locators and unchanged pending operations', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-media-'));
  let db: Awaited<ReturnType<typeof setup>> | undefined;
  try {
    db = await setup(join(dir, 'media.db'));
    const w = await db.training.start('Saved');
    await db.training.finish(w.id);
    db.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
    const m = await db.workoutMedia.add(w.id, photoSource);
    const storage = db.media,
      owner = db.ownerId;
    const queue = await db.db.all('SELECT * FROM sync_queue');
    db.close();
    db = undefined;
    db = await setup(join(dir, 'media.db'), owner);
    const service = new WorkoutMediaService(
      db.repo,
      storage.files,
      storage.picker,
    );
    await service.recover();
    expect((await service.list(w.id)).items[0]?.media.id).toBe(m.id);
    expect((await service.list(w.id)).items[0]?.uri).toBeTruthy();
    expect(await db.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  } finally {
    db?.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
it('upgrades v5 without rewriting workouts or pending operations', async () => {
  const old = nodeDatabase();
  try {
    await old.db.exec(
      'PRAGMA foreign_keys=ON; CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY)',
    );
    for (const migration of migrations.slice(0, 5)) {
      await old.db.exec(migration.sql);
      await old.db.run('INSERT INTO schema_migrations VALUES (?)', [
        migration.version,
      ]);
    }
    const w = await workout();
    const payload = JSON.stringify(w);
    await old.db.run(
      'INSERT INTO workouts(id,owner_id,revision,payload,updated_at) VALUES (?,?,?,?,?)',
      [w.id, w.ownerId, w.revision, payload, w.updatedAt],
    );
    await old.db.run(
      "INSERT INTO sync_queue(operation_id,owner_id,entity_type,entity_id,operation,payload,base_revision,created_at,next_attempt_at) VALUES (?,?,'workouts',?,'UPSERT',?,0,?,?)",
      [randomUUID(), w.ownerId, w.id, payload, w.createdAt, w.createdAt],
    );
    const rows = await old.db.all('SELECT * FROM workouts'),
      queue = await old.db.all('SELECT * FROM sync_queue');
    await migrate(old.db);
    await migrate(old.db);
    expect(await old.db.all('SELECT * FROM workouts')).toEqual(rows);
    expect(await old.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    expect(await old.db.all('SELECT * FROM workout_media')).toEqual([]);
  } finally {
    old.close();
  }
});
