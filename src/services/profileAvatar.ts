import type { Database } from '../database/connection';
import { File, Paths } from 'expo-file-system';
import { launchImageLibraryAsync } from 'expo-image-picker';
import {
  ImageManipulator,
  SaveFormat,
  type ImageManipulatorContext,
  type ImageRef,
} from 'expo-image-manipulator';

// A bounded thumbnail in local_settings is replaced atomically by SQLite. The
// owner suffix also includes it in the existing account deletion transaction.
const key = (ownerId: string) => 'profile-avatar:' + ownerId;
const jpegPrefix = 'data:image/jpeg;base64,';
const maxEncodedLength = 512 * 1024;
const edge = 480;

export async function readProfileAvatar(
  db: Database,
  ownerId: string,
): Promise<string | null> {
  const row = await db.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [key(ownerId)],
  );
  return row?.value.startsWith(jpegPrefix) &&
    row.value.length <= maxEncodedLength
    ? row.value
    : null;
}

function discardTemporaryCopy(uri: string) {
  try {
    const cache = Paths.cache.uri.replace(/\/$/, '') + '/';
    if (!uri.startsWith(cache)) return;
    const file = new File(uri);
    if (file.uri.startsWith(cache) && file.exists) file.delete();
  } catch {
    // The OS may already have reclaimed a temporary image.
  }
}

export async function pickProfileAvatar(
  db: Database,
  ownerId: string,
): Promise<string | null> {
  const result = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    allowsMultipleSelection: false,
    quality: 0.9,
    exif: false,
    base64: false,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset?.uri || (asset.type && asset.type !== 'image'))
    throw new Error('AVATAR_UNAVAILABLE');
  let context: ImageManipulatorContext | undefined;
  let image: ImageRef | undefined;
  let thumbnail: string;
  try {
    context = ImageManipulator.manipulate(asset.uri);
    // A few Android pickers return an uncropped image even in square mode.
    const { width, height } = asset;
    const side = Math.min(width, height);
    if (side > 0 && width !== height)
      context.crop({
        originX: Math.floor((width - side) / 2),
        originY: Math.floor((height - side) / 2),
        width: side,
        height: side,
      });
    const size = side > 0 ? Math.min(edge, side) : edge;
    image = await context.resize({ width: size, height: size }).renderAsync();
    const saved = await image.saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.82,
      base64: true,
    });
    discardTemporaryCopy(saved.uri);
    if (
      !saved.base64 ||
      saved.base64.length + jpegPrefix.length > maxEncodedLength
    )
      throw new Error('AVATAR_INVALID');
    thumbnail = jpegPrefix + saved.base64;
  } finally {
    image?.release();
    context?.release();
    discardTemporaryCopy(asset.uri);
  }
  await db.run(
    'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
    [key(ownerId), thumbnail],
  );
  return thumbnail;
}

export async function removeProfileAvatar(
  db: Database,
  ownerId: string,
): Promise<void> {
  await db.run('DELETE FROM local_settings WHERE key = ?', [key(ownerId)]);
}
