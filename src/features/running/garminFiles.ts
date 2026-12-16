import type { File } from 'expo-file-system';
import { unzipSync } from 'fflate/browser';
import { DomainError } from '../../utils/errors';
import {
  decodeGarminRun,
  MAX_GARMIN_RUN_BYTES,
  type GarminRun,
} from './garminActivity';
import { encodeGarminWorkout, garminWorkoutName } from './garminWorkout';
import type { Locale, RunPlan, RunTemplate } from './runPlan';

function checkSize(size: number) {
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_GARMIN_RUN_BYTES)
    throw new DomainError('INVALID_ACTIVITY');
}

function unzipRun(bytes: Uint8Array): Uint8Array {
  try {
    let entries = 0;
    let total = 0;
    let expectedSize = 0;
    // Validate the central directory metadata before fflate allocates output.
    // No archive path is ever written to disk.
    const files = unzipSync(bytes, {
      filter({ name, size, originalSize }) {
        total += originalSize;
        if (
          ++entries > 32 ||
          size > bytes.length ||
          total > MAX_GARMIN_RUN_BYTES
        )
          throw new DomainError('INVALID_ACTIVITY');
        if (!/\.fit$/i.test(name) || /(^|[\\/])__MACOSX[\\/]/i.test(name))
          return false;
        if (expectedSize) throw new DomainError('INVALID_ACTIVITY');
        checkSize(originalSize);
        expectedSize = originalSize;
        return true;
      },
    });
    const [fit] = Object.values(files);
    if (!fit || fit.length !== expectedSize)
      throw new DomainError('INVALID_ACTIVITY');
    return fit;
  } catch {
    throw new DomainError('INVALID_ACTIVITY');
  }
}

export function readGarminFile(bytes: Uint8Array): GarminRun {
  checkSize(bytes.length);
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  return decodeGarminRun(zip ? unzipRun(bytes) : bytes);
}

function discard(file: File) {
  try {
    if (file.exists) file.delete();
  } catch {
    // The OS may already have evicted this temporary file.
  }
}

export async function pickGarminRun(): Promise<GarminRun | null> {
  // Use Expo's File picker so the returned document carries the OS read
  // grant on Android, including Expo Go's scoped filesystem.
  const { File } = await import('expo-file-system');
  const picked = await File.pickFileAsync({ mimeTypes: ['*/*'] });
  if (picked.canceled) return null;
  const file = picked.result;
  checkSize(file.size);
  return readGarminFile(await file.bytes());
}

function filename(item: RunPlan | RunTemplate) {
  return `Orbit-${garminWorkoutName(item).slice(6, 12)}-${Date.now()}.fit`;
}

// Android's share sheet does not always have a "Save to files" target.
export async function saveGarminWorkout(item: RunPlan | RunTemplate) {
  const { Directory } = await import('expo-file-system');
  const bytes = encodeGarminWorkout(item);
  const directory = await Directory.pickDirectoryAsync().catch((e: unknown) => {
    if (
      e &&
      typeof e === 'object' &&
      'code' in e &&
      e.code === 'ERR_PICKER_CANCELLED'
    )
      return null;
    throw e;
  });
  if (!directory) return null;
  const name = filename(item);
  const output = directory.createFile(name, 'application/octet-stream');
  try {
    await output.write(bytes);
    return name;
  } catch (error) {
    discard(output);
    throw error;
  }
}

export async function shareGarminWorkout(
  item: RunPlan | RunTemplate,
  locale: Locale,
): Promise<void> {
  const sharing = await import('expo-sharing');
  if (!(await sharing.isAvailableAsync()))
    throw new DomainError('MEDIA_UNSUPPORTED');
  const { Directory, File, Paths } = await import('expo-file-system');
  const cache = new Directory(Paths.cache, 'garmin-workouts');
  cache.create({ idempotent: true });
  // Android recipients may open the URI after the share sheet closes.
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const entry of cache.list()) {
    if (entry instanceof File && (entry.modificationTime ?? Infinity) < cutoff)
      discard(entry);
  }
  const file = new File(cache, filename(item));
  try {
    await file.write(encodeGarminWorkout(item));
    await sharing.shareAsync(file.uri, {
      mimeType: 'application/octet-stream',
      UTI: 'public.data',
      dialogTitle:
        locale === 'fr' ? 'Exporter la séance Garmin' : 'Export Garmin workout',
    });
  } catch (error) {
    discard(file);
    throw error;
  }
}
