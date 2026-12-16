import { z } from 'zod';
import { WriteQueue } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  progressPhotoMimeTypes,
  progressPhotoMimeTypeSchema,
  progressPhotoPoseSchema,
  type ProgressPhoto,
  type ProgressPhotoFileRecord,
  type ProgressPhotoMimeType,
  type ProgressPhotoPose,
} from '../types/planningPhotos';
import { DomainError, reportError } from '../utils/errors';

export const PROGRESS_PHOTO_DIRECTORY = 'progress-photos';
export const PROGRESS_PHOTO_MAX_BYTES = 15 * 1024 * 1024;

export const PROGRESS_PHOTO_EXTENSIONS: Record<
  ProgressPhotoMimeType,
  'jpg' | 'png' | 'webp'
> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export type ProgressPhotoExtension =
  (typeof PROGRESS_PHOTO_EXTENSIONS)[ProgressPhotoMimeType];

export const progressPhotoSourceSchema = z
  .object({
    uri: z.string().regex(/^(file|content):\/\//),
    width: z.number().int().positive().max(16384).optional(),
    height: z.number().int().positive().max(16384).optional(),
    mimeType: progressPhotoMimeTypeSchema.optional(),
    byteSize: z.number().int().positive().optional(),
    sha256: z.string().trim().min(1).max(128).optional(),
  })
  .strict();

export type ProgressPhotoSource = z.infer<typeof progressPhotoSourceSchema>;

export interface ProgressPhotoInspectResult {
  size: number;
  header: Uint8Array;
  sha256?: string;
}

export interface ProgressPhotoCopyResult {
  localUri: string;
  mimeType: ProgressPhotoMimeType;
  byteSize: number;
  sha256?: string;
}

export interface ProgressPhotoFileStore {
  inspect(uri: string): Promise<ProgressPhotoInspectResult>;
  uri(
    ownerId: string,
    photoId: string,
    extension: ProgressPhotoExtension,
  ): string;
  copy(
    sourceUri: string,
    ownerId: string,
    photoId: string,
    extension: ProgressPhotoExtension,
  ): Promise<ProgressPhotoCopyResult>;
  get(
    ownerId: string,
    photoId: string,
    extension: ProgressPhotoExtension,
  ): Promise<{ uri: string; size: number } | null>;
  remove(
    ownerId: string,
    photoId: string,
    extension: ProgressPhotoExtension,
  ): Promise<void>;
}

export interface ProgressPhotoPicker {
  pick(): Promise<ProgressPhotoSource | null>;
  pending(): Promise<ProgressPhotoSource | null>;
}

const PNG_MAGIC = [137, 80, 78, 71, 13, 10, 26, 10] as const;

export function detectProgressPhoto(
  header: Uint8Array,
  byteSize: number,
): {
  mimeType: ProgressPhotoMimeType;
  extension: ProgressPhotoExtension;
  byteSize: number;
} {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...header.slice(start, end));

  let mimeType: ProgressPhotoMimeType | undefined;
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff) {
    mimeType = 'image/jpeg';
  } else if (PNG_MAGIC.every((byte, idx) => header[idx] === byte)) {
    mimeType = 'image/png';
  } else if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    mimeType = 'image/webp';
  }

  if (!mimeType) {
    throw new DomainError('MEDIA_UNSUPPORTED');
  }

  if (
    !Number.isInteger(byteSize) ||
    byteSize <= 0 ||
    byteSize > PROGRESS_PHOTO_MAX_BYTES
  ) {
    throw new DomainError('MEDIA_TOO_LARGE');
  }

  return {
    mimeType,
    extension: PROGRESS_PHOTO_EXTENSIONS[mimeType],
    byteSize,
  };
}

export function validateProgressPhotoMimeAndSize(
  mimeType: string,
  byteSize: number,
): ProgressPhotoMimeType {
  if (!(progressPhotoMimeTypes as readonly string[]).includes(mimeType)) {
    throw new DomainError('MEDIA_UNSUPPORTED');
  }
  if (
    !Number.isInteger(byteSize) ||
    byteSize <= 0 ||
    byteSize > PROGRESS_PHOTO_MAX_BYTES
  ) {
    throw new DomainError('MEDIA_TOO_LARGE');
  }
  return mimeType as ProgressPhotoMimeType;
}

export interface AddProgressPhotoInput {
  source: ProgressPhotoSource;
  diaryDate: string;
  pose: ProgressPhotoPose;
  customPoseLabel?: string;
  weightKgSnapshot?: number;
  note?: string;
  capturedAt?: string;
  visibility?: string;
}

export interface ProgressPhotoFilter {
  pose?: ProgressPhotoPose;
  startDate?: string;
  endDate?: string;
}

export interface ProgressPhotoItem {
  photo: ProgressPhoto;
  localUri: string | null;
}

export interface ProgressPhotoRecoveryResult {
  cleanedCount: number;
  remainingPendingCount: number;
}

export interface PhotoComparisonResult {
  before: ProgressPhoto;
  after: ProgressPhoto;
  daysElapsed: number;
  weightDeltaKg: number | null;
}

const MS_PER_DAY = 86_400_000;

const dateSchema = z.iso.date();
const dateTimeSchema = z.iso.datetime();

function assertPrivateVisibility(visibility: unknown): void {
  if (visibility !== undefined && visibility !== 'PRIVATE') {
    throw new DomainError('PHOTO_PRIVACY_VIOLATION');
  }
}

function parseIsoDateToUtcMs(isoDate: string): number {
  const validated = dateSchema.parse(isoDate);
  const [year, month, day] = validated.split('-').map(Number);
  return Date.UTC(year!, month! - 1, day!);
}

function roundWeightDelta(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function compareChronological(a: ProgressPhoto, b: ProgressPhoto): number {
  return (
    a.diaryDate.localeCompare(b.diaryDate) ||
    a.capturedAt.localeCompare(b.capturedAt) ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Pure comparison helper ordering two private progress photos chronologically
 * and calculating days elapsed and weight delta (null when either snapshot is missing).
 */
export function buildPhotoComparison(
  photoA: ProgressPhoto,
  photoB: ProgressPhoto,
): PhotoComparisonResult {
  if (photoA.visibility !== 'PRIVATE' || photoB.visibility !== 'PRIVATE') {
    throw new DomainError('PHOTO_PRIVACY_VIOLATION');
  }

  const [before, after] =
    compareChronological(photoA, photoB) <= 0
      ? [photoA, photoB]
      : [photoB, photoA];

  const daysElapsed = Math.max(
    0,
    Math.round(
      (parseIsoDateToUtcMs(after.diaryDate) -
        parseIsoDateToUtcMs(before.diaryDate)) /
        MS_PER_DAY,
    ),
  );

  const weightDeltaKg =
    before.weightKgSnapshot != null && after.weightKgSnapshot != null
      ? roundWeightDelta(after.weightKgSnapshot - before.weightKgSnapshot)
      : null;

  return {
    before,
    after,
    daysElapsed,
    weightDeltaKg,
  };
}

export class ProgressPhotoService {
  constructor(
    private readonly repo: EntityRepository,
    private readonly files: ProgressPhotoFileStore,
    private readonly picker?: ProgressPhotoPicker,
    private readonly queue = new WriteQueue(),
  ) {}

  get ownerId(): string {
    return this.repo.ownerId;
  }

  private async cleanupPendingFiles(): Promise<ProgressPhotoRecoveryResult> {
    const now = this.repo.runtime.now();
    await this.repo.db.transaction(async (tx) => {
      const photos = new Map(
        (await this.repo.list('progress_photos', tx)).map((photo) => [
          photo.id,
          photo,
        ]),
      );
      const committed = await tx.all<ProgressPhotoFileRecord>(
        'SELECT * FROM progress_photo_files WHERE owner_id = ? AND status = ?',
        [this.repo.ownerId, 'COMMITTED'],
      );
      for (const row of committed) {
        const photo = photos.get(row.photo_id);
        if (!photo || photo.deletedAt) {
          await tx.run(
            'UPDATE progress_photo_files SET status = ?, updated_at = ? WHERE owner_id = ? AND photo_id = ?',
            ['CLEANUP_PENDING', now, this.repo.ownerId, row.photo_id],
          );
        }
      }
    });

    const staleRows = await this.repo.db.all<ProgressPhotoFileRecord>(
      'SELECT * FROM progress_photo_files WHERE owner_id = ? AND status != ?',
      [this.repo.ownerId, 'COMMITTED'],
    );

    let cleanedCount = 0;
    let remainingPendingCount = 0;
    for (const row of staleRows) {
      const extension = PROGRESS_PHOTO_EXTENSIONS[row.mime_type];
      try {
        await this.files.remove(this.repo.ownerId, row.photo_id, extension);
        await this.repo.db.transaction((tx) =>
          tx.run(
            'DELETE FROM progress_photo_files WHERE owner_id = ? AND photo_id = ? AND status != ?',
            [this.repo.ownerId, row.photo_id, 'COMMITTED'],
          ),
        );
        cleanedCount++;
      } catch (error) {
        remainingPendingCount++;
        reportError('progress-photo-cleanup', error);
      }
    }

    return { cleanedCount, remainingPendingCount };
  }

  private async importPhoto(
    input: AddProgressPhotoInput,
  ): Promise<ProgressPhotoItem> {
    assertPrivateVisibility(input.visibility);

    const source = progressPhotoSourceSchema.parse(input.source);
    const diaryDate = dateSchema.parse(input.diaryDate);
    const pose = progressPhotoPoseSchema.parse(input.pose);
    const capturedAt = input.capturedAt
      ? dateTimeSchema.parse(input.capturedAt)
      : undefined;

    if (input.weightKgSnapshot !== undefined) {
      if (
        !Number.isFinite(input.weightKgSnapshot) ||
        input.weightKgSnapshot < 10 ||
        input.weightKgSnapshot > 500
      ) {
        throw new DomainError('INVALID_WEIGHT');
      }
    }

    const trimmedCustomLabel = input.customPoseLabel?.trim();
    const customPoseLabel =
      trimmedCustomLabel && trimmedCustomLabel.length > 0
        ? z.string().min(1).max(80).parse(trimmedCustomLabel)
        : undefined;

    const note =
      input.note !== undefined
        ? z.string().max(2000).parse(input.note)
        : undefined;

    const info = await this.files.inspect(source.uri);
    const detected = detectProgressPhoto(info.header, info.size);
    const base = this.repo.base();
    const localUri = this.files.uri(
      this.repo.ownerId,
      base.id,
      detected.extension,
    );

    // Write-ahead local-only file tracking (PENDING -> COMMITTED -> CLEANUP_PENDING).
    // Never enqueued in sync_queue.
    await this.repo.db.transaction((tx) =>
      tx.run(
        `INSERT INTO progress_photo_files(
          photo_id, owner_id, local_uri, sha256, byte_size, mime_type, status, created_at, updated_at
        ) VALUES (?,?,?,?,?,?,?,?,?)`,
        [
          base.id,
          this.repo.ownerId,
          localUri,
          info.sha256 ?? source.sha256 ?? null,
          detected.byteSize,
          detected.mimeType,
          'PENDING',
          base.createdAt,
          base.updatedAt,
        ],
      ),
    );

    try {
      const copied = await this.files.copy(
        source.uri,
        this.repo.ownerId,
        base.id,
        detected.extension,
      );

      const verified = await this.files.inspect(copied.localUri);
      const verifiedDetected = detectProgressPhoto(
        verified.header,
        verified.size,
      );
      if (
        verified.size !== copied.byteSize ||
        verified.size < 4 ||
        verifiedDetected.mimeType !== detected.mimeType
      ) {
        throw new DomainError('MEDIA_MISSING');
      }

      const resolvedSha256 =
        copied.sha256 ?? verified.sha256 ?? info.sha256 ?? source.sha256;

      const photo = await this.repo.db.transaction(async (tx) => {
        const saved = await this.repo.save(
          'progress_photos',
          {
            ...base,
            diaryDate,
            pose,
            customPoseLabel,
            visibility: 'PRIVATE',
            weightKgSnapshot: input.weightKgSnapshot,
            note,
            mimeType: detected.mimeType,
            byteSize: copied.byteSize,
            width: source.width,
            height: source.height,
            sha256: resolvedSha256,
            localFileId: base.id,
            capturedAt: capturedAt ?? base.createdAt,
            deletedAt: null,
          },
          tx,
        );

        await tx.run(
          `UPDATE progress_photo_files
           SET status = ?, local_uri = ?, sha256 = ?, byte_size = ?, updated_at = ?
           WHERE photo_id = ? AND owner_id = ?`,
          [
            'COMMITTED',
            copied.localUri,
            resolvedSha256 ?? null,
            copied.byteSize,
            saved.updatedAt,
            saved.id,
            this.repo.ownerId,
          ],
        );

        return saved;
      });

      return { photo, localUri: copied.localUri };
    } catch (error) {
      await this.repo.db
        .transaction((tx) =>
          tx.run(
            `UPDATE progress_photo_files
             SET status = ?, updated_at = ?
             WHERE photo_id = ? AND owner_id = ? AND status = ?`,
            [
              'CLEANUP_PENDING',
              this.repo.runtime.now(),
              base.id,
              this.repo.ownerId,
              'PENDING',
            ],
          ),
        )
        .catch(() => undefined);
      await this.cleanupPendingFiles();
      throw error;
    }
  }

  addProgressPhoto(input: AddProgressPhotoInput): Promise<ProgressPhotoItem> {
    return this.queue.run(() => this.importPhoto(input));
  }

  pickAndAddProgressPhoto(
    meta: Omit<AddProgressPhotoInput, 'source'>,
  ): Promise<ProgressPhotoItem | null> {
    return this.queue.run(async () => {
      assertPrivateVisibility(meta.visibility);
      if (!this.picker) {
        throw new DomainError('MEDIA_PICKER_FAILED');
      }
      const source = await this.picker.pick();
      if (!source) return null;
      return this.importPhoto({ ...meta, source });
    });
  }

  listProgressPhotos(
    filter: ProgressPhotoFilter = {},
  ): Promise<ProgressPhotoItem[]> {
    return this.queue.run(async () => {
      const pose = filter.pose
        ? progressPhotoPoseSchema.parse(filter.pose)
        : undefined;
      const startDate = filter.startDate
        ? dateSchema.parse(filter.startDate)
        : undefined;
      const endDate = filter.endDate
        ? dateSchema.parse(filter.endDate)
        : undefined;

      if (startDate && endDate && startDate > endDate) {
        throw new DomainError('INVALID_DATE_RANGE');
      }

      const allPhotos = await this.repo.list('progress_photos');
      const matching = allPhotos
        .filter((photo) => {
          if (photo.deletedAt) return false;
          if (photo.visibility !== 'PRIVATE') {
            throw new DomainError('PHOTO_PRIVACY_VIOLATION');
          }
          if (pose && photo.pose !== pose) return false;
          if (startDate && photo.diaryDate < startDate) return false;
          if (endDate && photo.diaryDate > endDate) return false;
          return true;
        })
        .sort((a, b) => compareChronological(b, a));

      if (matching.length === 0) return [];

      const fileRowByPhotoId = new Map<string, ProgressPhotoFileRecord>();
      const photoIds = matching.map((photo) => photo.id);
      for (let i = 0; i < photoIds.length; i += 200) {
        const chunk = photoIds.slice(i, i + 200);
        const placeholders = chunk.map(() => '?').join(',');
        const rows = await this.repo.db.all<ProgressPhotoFileRecord>(
          `SELECT * FROM progress_photo_files WHERE owner_id = ? AND status = ? AND photo_id IN (${placeholders})`,
          [this.repo.ownerId, 'COMMITTED', ...chunk],
        );
        for (const row of rows) {
          fileRowByPhotoId.set(row.photo_id, row);
        }
      }

      const results = await Promise.all(
        matching.map(async (photo) => {
          const fileRow = fileRowByPhotoId.get(photo.id);
          const extension = PROGRESS_PHOTO_EXTENSIONS[photo.mimeType];
          const local = fileRow
            ? await this.files.get(this.repo.ownerId, photo.id, extension)
            : null;
          return {
            photo,
            localUri: local && local.size === photo.byteSize ? local.uri : null,
          };
        }),
      );

      return results;
    });
  }

  getProgressPhoto(photoId: string): Promise<ProgressPhotoItem> {
    return this.queue.run(async () => {
      let photo: ProgressPhoto;
      try {
        photo = await this.repo.get('progress_photos', photoId);
      } catch (error) {
        if (error instanceof DomainError && error.code === 'NOT_FOUND') {
          throw new DomainError('PHOTO_NOT_FOUND');
        }
        throw error;
      }
      if (photo.deletedAt) {
        throw new DomainError('PHOTO_NOT_FOUND');
      }
      if (photo.visibility !== 'PRIVATE') {
        throw new DomainError('PHOTO_PRIVACY_VIOLATION');
      }
      const fileRow = await this.repo.db.first<ProgressPhotoFileRecord>(
        'SELECT * FROM progress_photo_files WHERE photo_id = ? AND owner_id = ? AND status = ?',
        [photo.id, this.repo.ownerId, 'COMMITTED'],
      );
      const extension = PROGRESS_PHOTO_EXTENSIONS[photo.mimeType];
      const local = fileRow
        ? await this.files.get(this.repo.ownerId, photo.id, extension)
        : null;
      return {
        photo,
        localUri: local && local.size === photo.byteSize ? local.uri : null,
      };
    });
  }

  deleteProgressPhoto(photoId: string): Promise<void> {
    return this.queue.run(async () => {
      const now = this.repo.runtime.now();
      await this.repo.db.transaction(async (tx) => {
        let photo: ProgressPhoto;
        try {
          photo = await this.repo.get('progress_photos', photoId, tx);
        } catch (error) {
          if (error instanceof DomainError && error.code === 'NOT_FOUND') {
            throw new DomainError('PHOTO_NOT_FOUND');
          }
          throw error;
        }
        if (photo.deletedAt) {
          throw new DomainError('PHOTO_NOT_FOUND');
        }
        if (photo.visibility !== 'PRIVATE') {
          throw new DomainError('PHOTO_PRIVACY_VIOLATION');
        }

        await this.repo.save(
          'progress_photos',
          {
            ...photo,
            deletedAt: now,
          },
          tx,
        );

        await tx.run(
          `UPDATE progress_photo_files
           SET status = ?, updated_at = ?
           WHERE photo_id = ? AND owner_id = ?`,
          ['CLEANUP_PENDING', now, photoId, this.repo.ownerId],
        );
      });

      const cleanup = await this.cleanupPendingFiles();
      if (cleanup.remainingPendingCount > 0) {
        throw new DomainError('MEDIA_CLEANUP_PENDING');
      }
    });
  }

  recover(): Promise<ProgressPhotoRecoveryResult> {
    return this.queue.run(() => this.cleanupPendingFiles());
  }

  buildPhotoComparison(
    photoA: ProgressPhoto,
    photoB: ProgressPhoto,
  ): PhotoComparisonResult {
    return buildPhotoComparison(photoA, photoB);
  }
}
