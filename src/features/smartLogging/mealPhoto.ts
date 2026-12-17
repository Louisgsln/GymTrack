import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as picker from 'expo-image-picker';

export type MealPhotoSourceMode = 'CAMERA' | 'GALLERY';

export interface PickedMealPhoto {
  uri: string;
  mimeType: string;
  byteSize: number;
  aspectRatio?: number;
  dispose?: () => Promise<void>;
}

const photoOptions: picker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: false,
  exif: false,
  base64: false,
  quality: 0.85,
};

export async function pickMealPhoto(
  source: MealPhotoSourceMode,
): Promise<PickedMealPhoto | null> {
  if (source === 'CAMERA') {
    const permission = await picker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('CAMERA_PERMISSION_DENIED');
  }
  const result =
    source === 'CAMERA'
      ? await picker.launchCameraAsync(photoOptions)
      : await picker.launchImageLibraryAsync({
          ...photoOptions,
          allowsMultipleSelection: false,
        });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset?.uri || (asset.type && asset.type !== 'image')) {
    throw new Error('MEAL_PHOTO_UNAVAILABLE');
  }

  // The scan service deletes its input. Only hand it an app-owned cache file.
  const original = new File(asset.uri);
  const pickerCache = new Directory(Paths.cache, 'ImagePicker');
  let photo = original;
  if (original.parentDirectory.uri !== pickerCache.uri) {
    const ext = /^\.[a-z0-9]{2,6}$/i.test(original.extension)
      ? original.extension
      : '.jpg';
    photo = new File(Paths.cache, `smartlog-${randomUUID()}${ext}`);
  }
  const dispose = async () => {
    try {
      if (photo.exists) photo.delete();
    } catch {
      // The scan service or the OS may already have removed this copy.
    }
  };
  try {
    if (photo !== original) await original.copy(photo);
    const byteSize = photo.size;
    if (!byteSize) throw new Error('MEAL_PHOTO_UNAVAILABLE');
    return {
      uri: photo.uri,
      mimeType: asset.mimeType || photo.type || 'image/jpeg',
      byteSize,
      aspectRatio:
        asset.width > 0 && asset.height > 0
          ? asset.width / asset.height
          : undefined,
      dispose,
    };
  } catch (error) {
    await dispose();
    throw error;
  }
}
