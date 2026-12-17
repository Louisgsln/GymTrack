import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { z } from 'zod';
import {
  validateSecureImagePayload,
  type SecureImageMimeType,
} from '../../services/storageSecurity';
import { DomainError } from '../../utils/errors';
import {
  extensions,
  type MediaExtension,
  type MediaFiles,
  type MediaPicker,
  type MediaSource,
} from './model';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;
const IMAGE_MAX_BYTES = 20 * 1024 * 1024;

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  const end = Math.min(bytes.byteLength, start + length);
  let out = '';
  for (let i = start; i < end; i += 1) {
    out += String.fromCharCode(bytes[i] ?? 0);
  }
  return out;
}

function concatUint8Arrays(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

/**
 * Losslessly strips JPEG APP1 (EXIF/GPS/XMP), APP13 (IPTC/Photoshop), and COM (comment)
 * segments from raw JPEG bytes while preserving all image encoding & scan data.
 */
export function stripJpegMetadata(bytes: Uint8Array): Uint8Array {
  if (bytes.byteLength < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return bytes.slice();
  }

  const out: Uint8Array[] = [bytes.subarray(0, 2)];
  let offset = 2;

  while (offset < bytes.byteLength) {
    if (bytes[offset] !== 0xff) {
      out.push(bytes.subarray(offset));
      break;
    }

    const markerStart = offset;
    while (offset < bytes.byteLength && bytes[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= bytes.byteLength) {
      out.push(bytes.subarray(markerStart));
      break;
    }

    const marker = bytes[offset] ?? 0;
    offset += 1;

    // Start of Scan (SOS): entropy-coded pixel data until EOI follows immediately.
    if (marker === 0xda) {
      out.push(bytes.subarray(markerStart));
      break;
    }

    // End of Image (EOI).
    if (marker === 0xd9) {
      out.push(Uint8Array.from([0xff, 0xd9]));
      break;
    }

    // Standalone markers without length payload (RST0..RST7, SOI, TEM, stuffed 0x00).
    if (
      (marker >= 0xd0 && marker <= 0xd8) ||
      marker === 0x01 ||
      marker === 0x00
    ) {
      out.push(Uint8Array.from([0xff, marker]));
      continue;
    }

    if (offset + 1 >= bytes.byteLength) {
      out.push(bytes.subarray(markerStart));
      break;
    }

    const segmentLength =
      ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
    if (segmentLength < 2) {
      out.push(bytes.subarray(markerStart));
      break;
    }

    const segmentEnd = Math.min(bytes.byteLength, offset + segmentLength);
    // Drop APP1 (EXIF/GPS/XMP), APP13 (IPTC/Photoshop), and COM (comments).
    const isSensitiveMetadata =
      marker === 0xe1 || marker === 0xed || marker === 0xfe;
    if (!isSensitiveMetadata) {
      out.push(bytes.subarray(markerStart, segmentEnd));
    }
    offset = segmentEnd;
  }

  return concatUint8Arrays(out);
}

/**
 * Losslessly strips PNG `eXIf`, `tEXt`, `iTXt`, and `zTXt` metadata chunks
 * while preserving image structure and pixel chunks (`IHDR`, `IDAT`, `IEND`, etc.).
 */
export function stripPngMetadata(bytes: Uint8Array): Uint8Array {
  if (
    bytes.byteLength < PNG_SIGNATURE.length ||
    !PNG_SIGNATURE.every((b, idx) => bytes[idx] === b)
  ) {
    return bytes.slice();
  }
  if (bytes.byteLength < 20) {
    return bytes.slice();
  }

  const out: Uint8Array[] = [bytes.subarray(0, 8)];
  let offset = 8;

  while (offset + 12 <= bytes.byteLength) {
    const length =
      (((bytes[offset] ?? 0) << 24) >>> 0) +
      ((bytes[offset + 1] ?? 0) << 16) +
      ((bytes[offset + 2] ?? 0) << 8) +
      (bytes[offset + 3] ?? 0);
    const chunkType = readAscii(bytes, offset + 4, 4);
    const totalLength = 12 + length;

    if (offset + totalLength > bytes.byteLength) {
      out.push(bytes.subarray(offset));
      break;
    }

    const isMetadataChunk =
      chunkType === 'eXIf' ||
      chunkType === 'tEXt' ||
      chunkType === 'iTXt' ||
      chunkType === 'zTXt';
    if (!isMetadataChunk) {
      out.push(bytes.subarray(offset, offset + totalLength));
    }

    offset += totalLength;
    if (chunkType === 'IEND') {
      break;
    }
  }

  return concatUint8Arrays(out);
}

/**
 * Losslessly strips WebP `EXIF` and `XMP ` chunks and updates RIFF/VP8X headers.
 */
export function stripWebpMetadata(bytes: Uint8Array): Uint8Array {
  if (
    bytes.byteLength < 12 ||
    readAscii(bytes, 0, 4) !== 'RIFF' ||
    readAscii(bytes, 8, 4) !== 'WEBP'
  ) {
    return bytes.slice();
  }
  if (bytes.byteLength === 12) {
    return bytes.slice();
  }

  const chunks: Uint8Array[] = [];
  let offset = 12;

  while (offset + 8 <= bytes.byteLength) {
    const fourCc = readAscii(bytes, offset, 4);
    const chunkSize =
      ((bytes[offset + 4] ?? 0) +
        ((bytes[offset + 5] ?? 0) << 8) +
        ((bytes[offset + 6] ?? 0) << 16) +
        (((bytes[offset + 7] ?? 0) << 24) >>> 0)) >>>
      0;
    const paddedSize = chunkSize + (chunkSize % 2);
    const chunkEnd = Math.min(bytes.byteLength, offset + 8 + paddedSize);

    if (fourCc !== 'EXIF' && fourCc !== 'XMP ') {
      const slice = bytes.slice(offset, chunkEnd);
      if (fourCc === 'VP8X' && slice.byteLength >= 9) {
        // Clear EXIF (bit 3: 0x08) and XMP (bit 2: 0x04) flags in VP8X header.
        slice[8] = (slice[8] ?? 0) & ~(0x08 | 0x04);
      }
      chunks.push(slice);
    }

    offset = chunkEnd;
  }

  const payload = concatUint8Arrays(chunks);
  const riffSize = 4 + payload.byteLength;
  const header = new Uint8Array(12);
  header.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
  header[4] = riffSize & 0xff;
  header[5] = (riffSize >>> 8) & 0xff;
  header[6] = (riffSize >>> 16) & 0xff;
  header[7] = (riffSize >>> 24) & 0xff;
  header.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
  return concatUint8Arrays([header, payload]);
}

/**
 * Pure binary metadata stripper for JPEG (APP1/EXIF, APP13, COM),
 * PNG (`eXIf`, `tEXt`, `iTXt`, `zTXt`), and WebP (`EXIF`, `XMP `).
 */
export function stripImageMetadata(
  bytes: Uint8Array,
  mimeType: SecureImageMimeType,
): Uint8Array {
  if (mimeType === 'image/jpeg') return stripJpegMetadata(bytes);
  if (mimeType === 'image/png') return stripPngMetadata(bytes);
  return stripWebpMetadata(bytes);
}

/**
 * Strips EXIF/GPS/text metadata from image bytes and enforces `validateSecureImagePayload`
 * with `requireExifStripped: true` before any file is written to private storage.
 */
export function sanitizeAndValidateImageBytes(
  bytes: Uint8Array,
  declaredMime: SecureImageMimeType,
  maxBytes: number,
): Uint8Array {
  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength === 0 ||
    bytes.byteLength > maxBytes
  ) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }
  const stripped = stripImageMetadata(bytes, declaredMime);
  validateSecureImagePayload({
    bytes: stripped,
    declaredMime,
    maxBytes,
    requireExifStripped: true,
  });
  return stripped;
}

function extensionToSecureImageMime(
  extension: MediaExtension,
): SecureImageMimeType | null {
  if (extension === 'jpg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  return null;
}

async function readFullFileBytes(
  uri: string,
  maxBytes: number,
): Promise<Uint8Array> {
  if (!/^(file|content):\/\//.test(uri)) {
    throw new DomainError('MEDIA_UNSUPPORTED');
  }
  const file = new File(uri);
  if (!file.exists) {
    throw new DomainError('MEDIA_MISSING');
  }
  const size = file.size;
  if (!Number.isInteger(size) || size <= 0 || size > maxBytes) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }
  const handle = file.open(FileMode.ReadOnly);
  try {
    return await handle.readBytes(size);
  } finally {
    handle.close();
  }
}

export async function eraseOwnerMedia(ownerId: string) {
  const validated = z.uuid().parse(ownerId);
  for (const name of ['workout-media', 'exercise-media', 'progress-photos']) {
    const directory = new Directory(Paths.document, name, validated);
    if (directory.exists) await directory.delete();
  }
}

function owned(
  owner: string,
  id: string,
  extension: MediaExtension,
  folder: 'workout-media' | 'exercise-media',
) {
  z.uuid().parse(owner);
  z.uuid().parse(id);
  if (!Object.values(extensions).includes(extension))
    throw new Error('INVALID_EXTENSION');
  return new File(Paths.document, folder, owner, `${id}.${extension}`);
}
function createMediaFiles(
  folder: 'workout-media' | 'exercise-media',
): MediaFiles {
  return {
    async inspect(uri) {
      if (!/^(file|content):\/\//.test(uri))
        throw new DomainError('MEDIA_UNSUPPORTED');
      const file = new File(uri);
      if (!file.exists) throw new DomainError('MEDIA_MISSING');
      const handle = file.open(FileMode.ReadOnly);
      try {
        return {
          size: file.size,
          header: await handle.readBytes(Math.min(32, file.size)),
        };
      } finally {
        handle.close();
      }
    },
    uri: (owner, id, extension) => owned(owner, id, extension, folder).uri,
    async copy(source, owner, id, extension) {
      const destination = owned(owner, id, extension, folder);
      new Directory(Paths.document, folder, owner).create({
        intermediates: true,
        idempotent: true,
      });
      const secureMime = extensionToSecureImageMime(extension);
      if (secureMime) {
        const rawBytes = await readFullFileBytes(source, IMAGE_MAX_BYTES);
        const sanitized = sanitizeAndValidateImageBytes(
          rawBytes,
          secureMime,
          IMAGE_MAX_BYTES,
        );
        await destination.write(sanitized);
        return sanitized.byteLength;
      }
      await new File(source).copy(destination);
    },
    async get(owner, id, extension) {
      const file = owned(owner, id, extension, folder);
      return file.exists ? { uri: file.uri, size: file.size } : null;
    },
    async remove(owner, id, extension) {
      const file = owned(owner, id, extension, folder);
      if (file.exists) file.delete();
    },
  };
}
export const expoMediaFiles = createMediaFiles('workout-media');
export const expoExerciseMediaFiles = createMediaFiles('exercise-media');
function selection(
  result:
    ImagePicker.ImagePickerResult | ImagePicker.ImagePickerErrorResult | null,
): MediaSource | null {
  if (!result) return null;
  if ('code' in result) throw new DomainError('MEDIA_PICKER_FAILED');
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset || !['image', 'video'].includes(asset.type ?? ''))
    throw new DomainError('MEDIA_UNSUPPORTED');
  return {
    uri: asset.uri,
    width: asset.width,
    height: asset.height,
    durationSeconds:
      asset.type === 'video' && asset.duration != null
        ? asset.duration / 1000
        : null,
  };
}
export const expoMediaPicker: MediaPicker = {
  async pick() {
    const preferredAssetRepresentationMode =
      'UIImagePickerPreferredAssetRepresentationMode' in ImagePicker
        ? ImagePicker.UIImagePickerPreferredAssetRepresentationMode?.Compatible
        : undefined;
    return selection(
      await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: false,
        allowsEditing: false,
        exif: false,
        base64: false,
        ...(preferredAssetRepresentationMode !== undefined
          ? { preferredAssetRepresentationMode }
          : {}),
      }),
    );
  },
  async pending() {
    return selection(await ImagePicker.getPendingResultAsync());
  },
};
