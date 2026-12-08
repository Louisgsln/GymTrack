import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { z } from 'zod';
import { DomainError } from '../../utils/errors';
import {
  extensions,
  type MediaExtension,
  type MediaFiles,
  type MediaPicker,
  type MediaSource,
} from './model';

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
    return selection(
      await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsMultipleSelection: false,
        allowsEditing: false,
        exif: false,
        base64: false,
      }),
    );
  },
  async pending() {
    return selection(await ImagePicker.getPendingResultAsync());
  },
};
