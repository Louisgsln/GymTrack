import type { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { APP_NAME } from '../../constants/brand';

function isUnavailableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; name?: unknown };
  return (
    candidate.code === 'ERR_UNAVAILABLE' ||
    candidate.name === 'UnavailabilityError'
  );
}

function discard(file: File) {
  try {
    if (file.exists) file.delete();
  } catch {
    // The OS may have evicted the cache entry during the handoff.
  }
}

async function stagePng(
  base64: string,
  send: (uri: string) => Promise<'saved' | 'shared'>,
) {
  const { Directory, File, Paths } = await import('expo-file-system');
  const { randomUUID } = await import('expo-crypto');
  const cache = new Directory(Paths.cache, 'workout-stories');
  cache.create({ idempotent: true });

  // Android targets can read the URI after the chooser closes. Prune old
  // exports on the next use instead of deleting a file still being read.
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const entry of cache.list()) {
    if (
      entry instanceof File &&
      (entry.modificationTime ?? Infinity) < cutoff
    ) {
      discard(entry);
    }
  }

  const file = new File(cache, `${APP_NAME.toLowerCase()}-${randomUUID()}.png`);
  let shared = false;
  try {
    await file.write(base64, { encoding: 'base64' });
    const result = await send(file.uri);
    shared = result === 'shared';
    return result;
  } finally {
    if (!shared) discard(file);
  }
}

export async function exportWorkoutStory(
  base64: string,
  action: 'save' | 'share',
  dialogTitle: string,
): Promise<'saved' | 'shared' | 'denied' | 'unavailable'> {
  if (!base64.startsWith('iVBORw0KGgo')) throw new Error('Invalid PNG');

  if (action === 'share') {
    if (!(await Sharing.isAvailableAsync())) return 'unavailable';
    return stagePng(base64, async (uri) => {
      await Sharing.shareAsync(uri, {
        mimeType: 'image/png',
        UTI: 'public.png',
        dialogTitle,
      });
      // The chooser closed. This does not confirm delivery.
      return 'shared';
    });
  }

  if (Platform.OS === 'web') return 'unavailable';

  let mediaLibrary: typeof import('expo-media-library');
  try {
    mediaLibrary = await import('expo-media-library');
  } catch {
    return 'unavailable';
  }
  if (
    typeof mediaLibrary.requestPermissionsAsync !== 'function' ||
    typeof mediaLibrary.Asset?.create !== 'function'
  ) {
    return 'unavailable';
  }

  // Android 11+ writes new images through MediaStore without read access.
  if (Platform.OS === 'ios' || Number(Platform.Version) < 30) {
    try {
      const permission = await mediaLibrary.requestPermissionsAsync(true, []);
      if (!permission.granted) return 'denied';
    } catch (error) {
      if (isUnavailableError(error)) return 'unavailable';
      throw error;
    }
  }
  try {
    return await stagePng(base64, async (uri) => {
      await mediaLibrary.Asset.create(uri);
      return 'saved';
    });
  } catch (error) {
    if (isUnavailableError(error)) return 'unavailable';
    throw error;
  }
}
