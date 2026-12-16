import { z } from 'zod';
import type { WorkoutMedia } from '../../types/entities';
import { DomainError } from '../../utils/errors';

export const mediaSourceSchema = z
  .object({
    uri: z.string().regex(/^(file|content):\/\//),
    width: z.number().int().positive().max(16384),
    height: z.number().int().positive().max(16384),
    durationSeconds: z.number().finite().nonnegative().nullable(),
  })
  .strict();
export type MediaSource = z.infer<typeof mediaSourceSchema>;
export const extensions = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
} as const;
export type MediaExtension = (typeof extensions)[keyof typeof extensions];
export interface MediaFiles {
  inspect(uri: string): Promise<{ size: number; header: Uint8Array }>;
  uri(owner: string, id: string, extension: MediaExtension): string;
  copy(
    source: string,
    owner: string,
    id: string,
    extension: MediaExtension,
  ): Promise<number | void>;
  get(
    owner: string,
    id: string,
    extension: MediaExtension,
  ): Promise<{ uri: string; size: number } | null>;
  remove(owner: string, id: string, extension: MediaExtension): Promise<void>;
}
export interface MediaPicker {
  pick(): Promise<MediaSource | null>;
  pending(): Promise<MediaSource | null>;
}
export function detectMedia(
  header: Uint8Array,
  size: number,
): { mimeType: WorkoutMedia['mimeType']; kind: WorkoutMedia['kind'] } {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...header.slice(start, end));
  let mimeType: WorkoutMedia['mimeType'] | undefined;
  if (header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff)
    mimeType = 'image/jpeg';
  else if ([137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => header[i] === b))
    mimeType = 'image/png';
  else if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP')
    mimeType = 'image/webp';
  else if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (['heic', 'heix', 'hevc', 'hevx'].includes(brand))
      mimeType = 'image/heic';
    else if (brand === 'qt  ') mimeType = 'video/quicktime';
    else if (['isom', 'iso2', 'mp41', 'mp42', 'M4V ', 'avc1'].includes(brand))
      mimeType = 'video/mp4';
  }
  if (!mimeType) throw new DomainError('MEDIA_UNSUPPORTED');
  const kind = mimeType.startsWith('image/') ? 'IMAGE' : 'VIDEO';
  if (
    !Number.isInteger(size) ||
    size <= 0 ||
    size > (kind === 'IMAGE' ? 20 : 100) * 1024 * 1024
  )
    throw new DomainError('MEDIA_TOO_LARGE');
  return { mimeType, kind };
}
