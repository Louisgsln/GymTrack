import { z } from 'zod';
import {
  schemas,
  type WorkoutMedia,
  type ExerciseMedia,
} from '../types/entities';
import type { EntityRepository } from '../repositories/entities';
import type { SqlConnection } from '../database/connection';
import { WriteQueue } from '../database/connection';
import { DomainError, reportError } from '../utils/errors';
import {
  detectMedia,
  extensions,
  mediaSourceSchema,
  type MediaExtension,
  type MediaFiles,
  type MediaPicker,
} from '../features/media/model';

type Attachment = WorkoutMedia | ExerciseMedia;
type ScopedAttachment<S> = S extends 'workout' ? WorkoutMedia : ExerciseMedia;

type LocalFile = {
  media_id: string;
  extension: MediaExtension;
  state: 'STAGED' | 'READY' | 'DELETE_PENDING';
};
export class MediaService<S extends 'workout' | 'exercise'> {
  private recoveryFailed = false;
  private get pickerKey() {
    return `${this.scope === 'workout' ? 'media-picker' : 'exercise-media-picker'}:${this.repo.ownerId}`;
  }
  constructor(
    private readonly scope: S,
    private readonly repo: EntityRepository,
    private readonly files: MediaFiles,
    private readonly picker: MediaPicker,
    private readonly queue = new WriteQueue(),
  ) {}
  private get table() {
    return this.scope === 'workout'
      ? ('workout_media' as const)
      : ('exercise_media' as const);
  }
  private get fileTable() {
    return `${this.scope}_media_files`;
  }
  private parent(media: Attachment) {
    return 'workoutId' in media ? media.workoutId : media.exerciseId;
  }
  private parentFields(id: string) {
    return this.scope === 'workout' ? { workoutId: id } : { exerciseId: id };
  }
  private typed(media: Attachment): ScopedAttachment<S> {
    return (
      this.scope === 'workout'
        ? schemas.workout_media.parse(media)
        : schemas.exercise_media.parse(media)
    ) as ScopedAttachment<S>;
  }
  private async save(media: Attachment, tx: SqlConnection) {
    const saved = await ('workoutId' in media
      ? this.repo.save('workout_media', media, tx)
      : this.repo.save('exercise_media', media, tx));
    return this.typed(saved);
  }
  private async available(id: string, tx: SqlConnection) {
    if (this.scope === 'exercise') return this.repo.get('exercises', id, tx);
    const workout = await this.repo.get('workouts', id, tx);
    if (workout.status === 'DISCARDED') throw new DomainError('WORKOUT_CLOSED');
    return workout;
  }
  private async cleanup() {
    // A future pulled tombstone must also remove this device's private copy.
    await this.repo.db.transaction(async (tx) => {
      const media = new Map(
        (await this.repo.list(this.table, tx)).map((m) => [m.id, m]),
      );
      const ready = await tx.all<LocalFile>(
        `SELECT * FROM ${this.fileTable} WHERE owner_id=? AND state=?`,
        [this.repo.ownerId, 'READY'],
      );
      for (const row of ready)
        if (!media.has(row.media_id) || media.get(row.media_id)?.deletedAt)
          await tx.run(
            `UPDATE ${this.fileTable} SET state=? WHERE owner_id=? AND media_id=?`,
            ['DELETE_PENDING', this.repo.ownerId, row.media_id],
          );
    });
    const rows = await this.repo.db.all<LocalFile>(
      `SELECT * FROM ${this.fileTable} WHERE owner_id=? AND state!=?`,
      [this.repo.ownerId, 'READY'],
    );
    let remaining = 0;
    for (const row of rows) {
      try {
        await this.files.remove(this.repo.ownerId, row.media_id, row.extension);
        await this.repo.db.transaction((tx) =>
          tx.run(
            `DELETE FROM ${this.fileTable} WHERE owner_id=? AND media_id=? AND state!=?`,
            [this.repo.ownerId, row.media_id, 'READY'],
          ),
        );
      } catch (error) {
        remaining++;
        reportError('media-cleanup', error);
      }
    }
    return remaining;
  }
  private async clearPicker() {
    await this.repo.db.transaction((tx) =>
      tx.run('DELETE FROM local_settings WHERE key=?', [this.pickerKey]),
    );
  }
  recover() {
    return this.queue.run(async () => {
      await this.cleanup();
      const target = await this.repo.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key=?',
        [this.pickerKey],
      );
      if (target) {
        try {
          const stored = JSON.parse(target.value);
          const request =
            this.scope === 'workout'
              ? z
                  .object({ workoutId: z.uuid(), id: z.uuid() })
                  .transform((v) => ({ parentId: v.workoutId, id: v.id }))
                  .parse(stored)
              : z
                  .object({ exerciseId: z.uuid(), id: z.uuid() })
                  .transform((v) => ({ parentId: v.exerciseId, id: v.id }))
                  .parse(stored);
          const source = await this.picker.pending();
          if (source)
            await this.importFile(request.parentId, source, request.id);
        } catch (error) {
          this.recoveryFailed = true;
          reportError('media-picker-recovery', error);
        } finally {
          await this.clearPicker();
        }
      }
    });
  }
  select(parentId: string) {
    return this.queue.run(async () => {
      const request = {
        ...this.parentFields(parentId),
        id: this.repo.runtime.id(),
      };
      await this.repo.db.transaction(async (tx) => {
        await this.available(parentId, tx);
        await tx.run(
          'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
          [this.pickerKey, JSON.stringify(request)],
        );
      });
      try {
        const source = await this.picker.pick();
        return source
          ? await this.importFile(parentId, source, request.id)
          : null;
      } finally {
        await this.clearPicker();
      }
    });
  }
  add(parentId: string, input: unknown) {
    return this.queue.run(() => this.importFile(parentId, input));
  }
  private async importFile(
    parentId: string,
    input: unknown,
    importId?: string,
  ) {
    const source = mediaSourceSchema.parse(input);
    await this.repo.db.transaction((tx) => this.available(parentId, tx));
    if (importId) {
      z.uuid().parse(importId);
      const existing = (await this.repo.list(this.table)).find(
        (m) => m.id === importId,
      );
      if (existing) {
        if (this.parent(existing) !== parentId)
          throw new DomainError('NOT_FOUND');
        return this.typed(existing);
      }
    }
    const info = await this.files.inspect(source.uri);
    const detected = detectMedia(info.header, info.size);
    const extension = extensions[detected.mimeType];
    const base = this.repo.base();
    if (importId) base.id = importId;
    await this.repo.db.transaction((tx) =>
      tx.run(
        `INSERT INTO ${this.fileTable}(media_id,owner_id,extension,state) VALUES (?,?,?,?)`,
        [base.id, this.repo.ownerId, extension, 'STAGED'],
      ),
    );
    try {
      await this.files.copy(source.uri, this.repo.ownerId, base.id, extension);
      const copied = await this.files.inspect(
        this.files.uri(this.repo.ownerId, base.id, extension),
      );
      if (
        copied.size !== info.size ||
        detectMedia(copied.header, copied.size).mimeType !== detected.mimeType
      )
        throw new DomainError('MEDIA_MISSING');
      return await this.repo.db.transaction(async (tx) => {
        await this.available(parentId, tx);
        const siblings = (await this.repo.list(this.table, tx)).filter(
          (m) => this.parent(m) === parentId && !m.deletedAt,
        );
        const media = await this.save(
          {
            ...base,
            ...this.parentFields(parentId),
            ...detected,
            sizeBytes: copied.size,
            width: source.width,
            height: source.height,
            durationSeconds:
              detected.kind === 'VIDEO' ? source.durationSeconds : null,
            caption: '',
            position: Math.max(-1, ...siblings.map((m) => m.position)) + 1,
            deletedAt: null,
          },
          tx,
        );
        await tx.run(
          `UPDATE ${this.fileTable} SET state=? WHERE media_id=? AND owner_id=?`,
          ['READY', media.id, this.repo.ownerId],
        );
        return media;
      });
    } catch (error) {
      await this.cleanup();
      throw error;
    }
  }
  list(parentId: string) {
    return this.queue.run(async () => {
      const cleanupPending = await this.cleanup();
      const media = await this.repo.db.transaction(async (tx) => {
        await this.available(parentId, tx);
        return (await this.repo.list(this.table, tx))
          .filter((m) => this.parent(m) === parentId && !m.deletedAt)
          .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
      });
      const items = [];
      for (const item of media) {
        const file = await this.repo.db.first<LocalFile>(
          `SELECT * FROM ${this.fileTable} WHERE media_id=? AND owner_id=? AND state=?`,
          [item.id, this.repo.ownerId, 'READY'],
        );
        const local =
          file && file.extension === extensions[item.mimeType]
            ? await this.files.get(this.repo.ownerId, item.id, file.extension)
            : null;
        items.push({
          media: this.typed(item),
          uri: local?.size === item.sizeBytes ? local.uri : null,
        });
      }
      return { items, cleanupPending, recoveryFailed: this.recoveryFailed };
    });
  }
  caption(id: string, text: string) {
    z.string().max(2000).parse(text);
    return this.queue.run(() =>
      this.repo.db.transaction(async (tx) => {
        const media = await this.repo.get(this.table, id, tx);
        await this.available(this.parent(media), tx);
        if (media.deletedAt) throw new DomainError('NOT_FOUND');
        return this.save({ ...media, caption: text }, tx);
      }),
    );
  }
  remove(id: string) {
    return this.queue.run(async () => {
      await this.repo.db.transaction(async (tx) => {
        const media = await this.repo.get(this.table, id, tx);
        await this.available(this.parent(media), tx);
        if (!media.deletedAt)
          await this.save({ ...media, deletedAt: this.repo.runtime.now() }, tx);
        await tx.run(
          `UPDATE ${this.fileTable} SET state=? WHERE media_id=? AND owner_id=?`,
          ['DELETE_PENDING', id, this.repo.ownerId],
        );
      });
      if (await this.cleanup()) throw new DomainError('MEDIA_CLEANUP_PENDING');
    });
  }
}
