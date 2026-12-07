import {
  STORAGE_BUCKETS,
  storageBucketSchema,
  type StorageBucket,
} from '../types/ecosystemPlatform';
import { DomainError } from '../utils/errors';

export type SecureImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface StorageBucketPolicy {
  readonly bucket: StorageBucket;
  readonly isPublic: boolean;
  readonly maxBytes: number;
  readonly allowedMimeTypes: readonly string[];
  readonly signedUrlTtlSeconds: number;
  readonly requireOwnerPrefix: boolean;
  readonly requireExifStripped: boolean;
}

const IMAGE_MIME_TYPES: readonly SecureImageMimeType[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

const WORKOUT_MEDIA_MIME_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/quicktime',
] as const;

/**
 * Security policies for all 6 contractual storage buckets (§178, §226).
 * Every bucket defaults to private signed-URL access with strict owner-prefix isolation.
 */
export const STORAGE_BUCKET_POLICIES: Readonly<
  Record<StorageBucket, StorageBucketPolicy>
> = {
  avatars: {
    bucket: 'avatars',
    isPublic: false,
    maxBytes: 5 * 1024 * 1024,
    allowedMimeTypes: IMAGE_MIME_TYPES,
    signedUrlTtlSeconds: 3600,
    requireOwnerPrefix: true,
    requireExifStripped: true,
  },
  'workout-media': {
    bucket: 'workout-media',
    isPublic: false,
    maxBytes: 100 * 1024 * 1024,
    allowedMimeTypes: WORKOUT_MEDIA_MIME_TYPES,
    signedUrlTtlSeconds: 900,
    requireOwnerPrefix: true,
    requireExifStripped: true,
  },
  'progress-photos': {
    bucket: 'progress-photos',
    isPublic: false,
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: IMAGE_MIME_TYPES,
    signedUrlTtlSeconds: 300,
    requireOwnerPrefix: true,
    requireExifStripped: true,
  },
  'meal-scan-temp': {
    bucket: 'meal-scan-temp',
    isPublic: false,
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: IMAGE_MIME_TYPES,
    signedUrlTtlSeconds: 300,
    requireOwnerPrefix: true,
    requireExifStripped: true,
  },
  'recipe-images': {
    bucket: 'recipe-images',
    isPublic: false,
    maxBytes: 10 * 1024 * 1024,
    allowedMimeTypes: IMAGE_MIME_TYPES,
    signedUrlTtlSeconds: 3600,
    requireOwnerPrefix: true,
    requireExifStripped: true,
  },
  'community-media': {
    bucket: 'community-media',
    isPublic: false,
    maxBytes: 15 * 1024 * 1024,
    allowedMimeTypes: IMAGE_MIME_TYPES,
    signedUrlTtlSeconds: 900,
    requireOwnerPrefix: true,
    requireExifStripped: true,
  },
} as const;

export function getStorageBucketPolicy(
  bucket: StorageBucket,
): StorageBucketPolicy {
  const parsed = storageBucketSchema.safeParse(bucket);
  if (!parsed.success) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }
  return STORAGE_BUCKET_POLICIES[parsed.data];
}

export function listStorageBucketPolicies(): readonly StorageBucketPolicy[] {
  return STORAGE_BUCKETS.map((bucket) => STORAGE_BUCKET_POLICIES[bucket]);
}

const SAFE_PATH_SEGMENT = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_EXTENSION = /^[a-z0-9]{1,10}$/;
const FORBIDDEN_EXTENSIONS = new Set([
  'svg',
  'svgz',
  'html',
  'htm',
  'xhtml',
  'xml',
  'js',
  'mjs',
  'cjs',
  'php',
  'exe',
  'sh',
  'bat',
  'cmd',
]);

function hasTraversalToken(segment: string): boolean {
  const lower = segment.toLowerCase();
  return (
    segment.includes('..') ||
    segment.includes('/') ||
    segment.includes('\\') ||
    segment.includes('\0') ||
    lower.includes('%2e') ||
    lower.includes('%2f') ||
    lower.includes('%5c')
  );
}

/**
 * Builds an owner-isolated storage path `<bucket>/<ownerId>/<objectId>.<ext>`.
 * Strictly rejects path traversal (`..`, `/`, `\`, encoded traversal, null bytes)
 * and unsafe/active-content extensions (§178, §226).
 */
export function buildOwnerStoragePath(
  bucket: StorageBucket,
  ownerId: string,
  objectId: string,
  ext: string,
): string {
  const parsedBucket = storageBucketSchema.safeParse(bucket);
  if (!parsedBucket.success) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }

  if (
    typeof ownerId !== 'string' ||
    typeof objectId !== 'string' ||
    typeof ext !== 'string'
  ) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }

  if (
    hasTraversalToken(ownerId) ||
    hasTraversalToken(objectId) ||
    hasTraversalToken(ext)
  ) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }

  const normalizedExt = (ext.startsWith('.') ? ext.slice(1) : ext)
    .trim()
    .toLowerCase();

  if (
    !SAFE_PATH_SEGMENT.test(ownerId) ||
    !SAFE_PATH_SEGMENT.test(objectId) ||
    !SAFE_EXTENSION.test(normalizedExt) ||
    FORBIDDEN_EXTENSIONS.has(normalizedExt)
  ) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }

  return `${parsedBucket.data}/${ownerId}/${objectId}.${normalizedExt}`;
}

export function assertOwnerStoragePath(
  bucket: StorageBucket,
  ownerId: string,
  path: string,
): void {
  const parsedBucket = storageBucketSchema.safeParse(bucket);
  if (!parsedBucket.success || hasTraversalToken(ownerId)) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }
  const lowerPath = path.toLowerCase();
  if (
    path.includes('..') ||
    path.includes('\\') ||
    path.includes('\0') ||
    lowerPath.includes('%2e') ||
    lowerPath.includes('%2f') ||
    lowerPath.includes('%5c')
  ) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }
  const expectedPrefix = `${parsedBucket.data}/${ownerId}/`;
  if (
    !path.startsWith(expectedPrefix) ||
    path.length <= expectedPrefix.length
  ) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }
}

export interface SignedUploadUrlRequest {
  bucket: StorageBucket;
  ownerId: string;
  objectId: string;
  ext: string;
  contentType: string;
  maxBytes?: number;
}

export interface SignedUploadUrlResult {
  bucket: StorageBucket;
  path: string;
  uploadUrl: string;
  expiresAt: string;
}

export interface SignedDownloadUrlRequest {
  bucket: StorageBucket;
  ownerId: string;
  path: string;
  ttlSeconds?: number;
}

export interface SignedDownloadUrlResult {
  bucket: StorageBucket;
  path: string;
  signedUrl: string;
  expiresAt: string;
}

export interface StorageDeleteRequest {
  bucket: StorageBucket;
  ownerId: string;
  path: string;
}

export interface SignedUrlProvider {
  readonly isConfigured: boolean;
  createSignedUploadUrl(
    input: SignedUploadUrlRequest,
  ): Promise<SignedUploadUrlResult>;
  createSignedDownloadUrl(
    input: SignedDownloadUrlRequest,
  ): Promise<SignedDownloadUrlResult>;
  deleteObject(input: StorageDeleteRequest): Promise<void>;
}

/**
 * Default local-only SignedUrlProvider when Supabase Storage is not configured (§178).
 * Honestly returns `DomainError('CONFIG_REQUIRED')` instead of fabricating URLs.
 */
export class UnconfiguredSignedUrlProvider implements SignedUrlProvider {
  readonly isConfigured = false;

  async createSignedUploadUrl(
    _input: SignedUploadUrlRequest,
  ): Promise<SignedUploadUrlResult> {
    throw new DomainError('CONFIG_REQUIRED');
  }

  async createSignedDownloadUrl(
    _input: SignedDownloadUrlRequest,
  ): Promise<SignedDownloadUrlResult> {
    throw new DomainError('CONFIG_REQUIRED');
  }

  async deleteObject(_input: StorageDeleteRequest): Promise<void> {
    throw new DomainError('CONFIG_REQUIRED');
  }
}

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

function readAscii(bytes: Uint8Array, start: number, length: number): string {
  const end = Math.min(bytes.byteLength, start + length);
  let out = '';
  for (let i = start; i < end; i++) {
    out += String.fromCharCode(bytes[i] ?? 0);
  }
  return out;
}

function detectImageMagicMime(bytes: Uint8Array): SecureImageMimeType | null {
  if (
    bytes.byteLength >= 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    bytes.byteLength >= PNG_MAGIC.length &&
    PNG_MAGIC.every((byte, idx) => bytes[idx] === byte)
  ) {
    return 'image/png';
  }
  if (
    bytes.byteLength >= 12 &&
    readAscii(bytes, 0, 4) === 'RIFF' &&
    readAscii(bytes, 8, 4) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

const POLYGLOT_PATTERNS: readonly RegExp[] = [
  /<svg[\s>/]/i,
  /<script[\s>/]/i,
  /<!doctype\s+html/i,
  /<html[\s>]/i,
  /<iframe[\s>]/i,
  /<foreignobject[\s>]/i,
  /<\?xml/i,
  /<\?php/i,
  /javascript:/i,
  /\bon(?:load|error|click|mouseover)\s*=/i,
];

function containsActiveContentPolyglot(bytes: Uint8Array): boolean {
  const scanLimit = Math.min(bytes.byteLength, 65_536);
  const headText = readAscii(bytes, 0, scanLimit);
  for (const pattern of POLYGLOT_PATTERNS) {
    if (pattern.test(headText)) {
      return true;
    }
  }
  if (bytes.byteLength > scanLimit) {
    const tailStart = Math.max(scanLimit, bytes.byteLength - 16_384);
    const tailText = readAscii(bytes, tailStart, bytes.byteLength - tailStart);
    for (const pattern of POLYGLOT_PATTERNS) {
      if (pattern.test(tailText)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Detects JPEG APP1 EXIF marker (`FF E1` followed by 2-byte length and ASCII `"Exif"`).
 */
export function hasJpegExifMetadata(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 8 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return false;
  }

  let offset = 2;
  while (offset + 1 < bytes.byteLength) {
    if (bytes[offset] !== 0xff) {
      break;
    }
    while (offset < bytes.byteLength && bytes[offset] === 0xff) {
      offset++;
    }
    if (offset >= bytes.byteLength) break;

    const marker = bytes[offset] ?? 0;
    offset++;

    // End Of Image (EOI) or Start Of Scan (SOS) ends metadata header segments
    if (marker === 0xd9 || marker === 0xda) {
      break;
    }
    // Standalone markers without length field (RST0..RST7, TEM, SOI)
    if ((marker >= 0xd0 && marker <= 0xd8) || marker === 0x01) {
      continue;
    }

    if (offset + 1 >= bytes.byteLength) {
      break;
    }
    const segmentLength =
      ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0);
    if (segmentLength < 2) {
      break;
    }

    if (marker === 0xe1) {
      const dataStart = offset + 2;
      if (
        dataStart + 4 <= bytes.byteLength &&
        readAscii(bytes, dataStart, 4) === 'Exif'
      ) {
        return true;
      }
    }

    offset += segmentLength;
  }

  return false;
}

function hasPngExifChunk(bytes: Uint8Array): boolean {
  let offset = 8;
  while (offset + 8 <= bytes.byteLength) {
    const length =
      (((bytes[offset] ?? 0) << 24) >>> 0) +
      ((bytes[offset + 1] ?? 0) << 16) +
      ((bytes[offset + 2] ?? 0) << 8) +
      (bytes[offset + 3] ?? 0);
    const chunkType = readAscii(bytes, offset + 4, 4);
    if (chunkType === 'eXIf') {
      return true;
    }
    if (chunkType === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  return false;
}

function hasWebpExifChunk(bytes: Uint8Array): boolean {
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const chunkId = readAscii(bytes, offset, 4);
    const chunkSize =
      ((bytes[offset + 4] ?? 0) +
        ((bytes[offset + 5] ?? 0) << 8) +
        ((bytes[offset + 6] ?? 0) << 16) +
        (((bytes[offset + 7] ?? 0) << 24) >>> 0)) >>>
      0;
    if (chunkId === 'EXIF') {
      return true;
    }
    const paddedSize = chunkSize + (chunkSize % 2);
    offset += 8 + paddedSize;
  }
  return false;
}

export function hasExifMetadata(
  bytes: Uint8Array,
  mimeType: SecureImageMimeType,
): boolean {
  if (mimeType === 'image/jpeg') return hasJpegExifMetadata(bytes);
  if (mimeType === 'image/png') return hasPngExifChunk(bytes);
  return hasWebpExifChunk(bytes);
}

export interface ValidateSecureImagePayloadInput {
  bytes: Uint8Array;
  declaredMime: string;
  maxBytes: number;
  requireExifStripped?: boolean;
}

export interface ValidatedImagePayload {
  detectedMime: SecureImageMimeType;
  byteLength: number;
  hasExif: boolean;
  safe: true;
}

/**
 * Validates raw image bytes against magic bytes, declared MIME match, size limit,
 * SVG/HTML/script polyglot signatures, and EXIF stripping enforcement (§226).
 */
export function validateSecureImagePayload(
  input: ValidateSecureImagePayloadInput,
): ValidatedImagePayload {
  const { bytes, declaredMime, maxBytes, requireExifStripped = false } = input;

  if (
    !(bytes instanceof Uint8Array) ||
    bytes.byteLength === 0 ||
    !Number.isFinite(maxBytes) ||
    maxBytes <= 0 ||
    bytes.byteLength > maxBytes
  ) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }

  const normalizedMime = declaredMime.trim().toLowerCase();
  if (
    normalizedMime !== 'image/jpeg' &&
    normalizedMime !== 'image/png' &&
    normalizedMime !== 'image/webp'
  ) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }

  const detectedMime = detectImageMagicMime(bytes);
  if (!detectedMime || detectedMime !== normalizedMime) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }

  if (containsActiveContentPolyglot(bytes)) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }

  const hasExif = hasExifMetadata(bytes, detectedMime);
  if (requireExifStripped && hasExif) {
    throw new DomainError('UNSAFE_IMAGE_PAYLOAD');
  }

  return {
    detectedMime,
    byteLength: bytes.byteLength,
    hasExif,
    safe: true,
  };
}
