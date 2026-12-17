import * as Crypto from 'expo-crypto';
import { Directory, File, FileMode, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { z } from 'zod';
import {
  PROGRESS_PHOTO_DIRECTORY,
  PROGRESS_PHOTO_EXTENSIONS,
  PROGRESS_PHOTO_MAX_BYTES,
  detectProgressPhoto,
  progressPhotoSourceSchema,
  validateProgressPhotoMimeAndSize,
  type ProgressPhotoCopyResult,
  type ProgressPhotoExtension,
  type ProgressPhotoFileStore,
  type ProgressPhotoInspectResult,
  type ProgressPhotoPicker,
  type ProgressPhotoSource,
} from '../../services/progressPhotos';
import {
  sanitizeAndValidateImageBytes,
  stripImageMetadata,
  stripJpegMetadata,
  stripPngMetadata,
  stripWebpMetadata,
} from '../media/native';
import { DomainError } from '../../utils/errors';

export {
  PROGRESS_PHOTO_DIRECTORY,
  PROGRESS_PHOTO_EXTENSIONS,
  PROGRESS_PHOTO_MAX_BYTES,
  detectProgressPhoto,
  progressPhotoSourceSchema,
  sanitizeAndValidateImageBytes,
  stripImageMetadata,
  stripJpegMetadata,
  stripPngMetadata,
  stripWebpMetadata,
  validateProgressPhotoMimeAndSize,
  type ProgressPhotoCopyResult,
  type ProgressPhotoExtension,
  type ProgressPhotoFileStore,
  type ProgressPhotoInspectResult,
  type ProgressPhotoPicker,
  type ProgressPhotoSource,
};

function ownedProgressPhotoFile(
  ownerId: string,
  photoId: string,
  extension: ProgressPhotoExtension,
): File {
  z.uuid().parse(ownerId);
  z.uuid().parse(photoId);
  if (!Object.values(PROGRESS_PHOTO_EXTENSIONS).includes(extension)) {
    throw new DomainError('MEDIA_UNSUPPORTED');
  }
  return new File(
    Paths.document,
    PROGRESS_PHOTO_DIRECTORY,
    ownerId,
    `${photoId}.${extension}`,
  );
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function computeFileSha256(file: File): Promise<string | undefined> {
  if (!file.exists || file.size <= 0 || file.size > PROGRESS_PHOTO_MAX_BYTES) {
    return undefined;
  }
  const handle = file.open(FileMode.ReadOnly);
  try {
    const bytes = await handle.readBytes(file.size);
    const digest = await Crypto.digest(
      Crypto.CryptoDigestAlgorithm.SHA256,
      bytes,
    );
    return toHex(digest);
  } catch {
    return undefined;
  } finally {
    handle.close();
  }
}

export const expoProgressPhotoFileStore: ProgressPhotoFileStore = {
  async inspect(uri: string): Promise<ProgressPhotoInspectResult> {
    if (!/^(file|content):\/\//.test(uri)) {
      throw new DomainError('MEDIA_UNSUPPORTED');
    }
    const file = new File(uri);
    if (!file.exists) {
      throw new DomainError('MEDIA_MISSING');
    }
    const handle = file.open(FileMode.ReadOnly);
    try {
      const size = file.size;
      const header = await handle.readBytes(Math.min(32, size));
      return { size, header };
    } finally {
      handle.close();
    }
  },

  uri(
    ownerId: string,
    photoId: string,
    extension: ProgressPhotoExtension,
  ): string {
    return ownedProgressPhotoFile(ownerId, photoId, extension).uri;
  },

  async copy(
    sourceUri: string,
    ownerId: string,
    photoId: string,
    extension: ProgressPhotoExtension,
  ): Promise<ProgressPhotoCopyResult> {
    const sourceInfo = await this.inspect(sourceUri);
    const detected = detectProgressPhoto(sourceInfo.header, sourceInfo.size);
    if (detected.extension !== extension) {
      throw new DomainError('MEDIA_UNSUPPORTED');
    }

    const sourceFile = new File(sourceUri);
    const sourceHandle = sourceFile.open(FileMode.ReadOnly);
    let rawBytes: Uint8Array;
    try {
      rawBytes = await sourceHandle.readBytes(sourceInfo.size);
    } finally {
      sourceHandle.close();
    }

    const sanitized = sanitizeAndValidateImageBytes(
      rawBytes,
      detected.mimeType,
      PROGRESS_PHOTO_MAX_BYTES,
    );

    const destination = ownedProgressPhotoFile(ownerId, photoId, extension);
    new Directory(Paths.document, PROGRESS_PHOTO_DIRECTORY, ownerId).create({
      intermediates: true,
      idempotent: true,
    });

    await destination.write(sanitized);

    const copiedInfo = await this.inspect(destination.uri);
    if (
      copiedInfo.size !== sanitized.byteLength ||
      detectProgressPhoto(copiedInfo.header, copiedInfo.size).mimeType !==
        detected.mimeType
    ) {
      if (destination.exists) destination.delete();
      throw new DomainError('MEDIA_MISSING');
    }

    const sha256 = await computeFileSha256(destination);

    return {
      localUri: destination.uri,
      mimeType: detected.mimeType,
      byteSize: copiedInfo.size,
      sha256,
    };
  },

  async get(
    ownerId: string,
    photoId: string,
    extension: ProgressPhotoExtension,
  ): Promise<{ uri: string; size: number } | null> {
    const file = ownedProgressPhotoFile(ownerId, photoId, extension);
    return file.exists ? { uri: file.uri, size: file.size } : null;
  },

  async remove(
    ownerId: string,
    photoId: string,
    extension: ProgressPhotoExtension,
  ): Promise<void> {
    const file = ownedProgressPhotoFile(ownerId, photoId, extension);
    if (file.exists) {
      file.delete();
    }
  },
};

function mapPickerSelection(
  result:
    ImagePicker.ImagePickerResult | ImagePicker.ImagePickerErrorResult | null,
): ProgressPhotoSource | null {
  if (!result) return null;
  if ('code' in result) {
    throw new DomainError('MEDIA_PICKER_FAILED');
  }
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!asset || (asset.type !== undefined && asset.type !== 'image')) {
    throw new DomainError('MEDIA_UNSUPPORTED');
  }
  return {
    uri: asset.uri,
    width: asset.width && asset.width > 0 ? asset.width : undefined,
    height: asset.height && asset.height > 0 ? asset.height : undefined,
  };
}

export interface CameraPhotoPickerDeps {
  requestCameraPermissions?: () => Promise<{ granted: boolean }>;
  launchCamera?: typeof ImagePicker.launchCameraAsync;
}

/**
 * Captures a private progress photo from the device camera after requesting
 * camera permissions, then validates and strips EXIF/metadata using the same
 * secure image pipeline as gallery imports.
 */
export async function pickProgressPhotoFromCamera(
  deps?: CameraPhotoPickerDeps,
): Promise<ProgressPhotoSource | null> {
  const requestPermission =
    deps?.requestCameraPermissions ?? ImagePicker.requestCameraPermissionsAsync;
  const launchCamera = deps?.launchCamera ?? ImagePicker.launchCameraAsync;

  const permission = await requestPermission();
  if (!permission?.granted) {
    throw new DomainError('MEDIA_PICKER_FAILED');
  }

  const source = mapPickerSelection(
    await launchCamera({
      mediaTypes: ['images'],
      allowsEditing: false,
      exif: false,
      base64: false,
    }),
  );
  if (!source) return null;

  const validatedSource = progressPhotoSourceSchema.parse(source);

  try {
    const capturedFile = new File(validatedSource.uri);
    if (capturedFile.exists && capturedFile.size > 0) {
      const info = await expoProgressPhotoFileStore.inspect(
        validatedSource.uri,
      );
      const detected = detectProgressPhoto(info.header, info.size);
      const handle = capturedFile.open(FileMode.ReadOnly);
      let rawBytes: Uint8Array;
      try {
        rawBytes = await handle.readBytes(info.size);
      } finally {
        handle.close();
      }
      const sanitized = sanitizeAndValidateImageBytes(
        rawBytes,
        detected.mimeType,
        PROGRESS_PHOTO_MAX_BYTES,
      );
      if (
        sanitized.byteLength !== rawBytes.byteLength &&
        validatedSource.uri.startsWith('file://') &&
        typeof capturedFile.write === 'function'
      ) {
        await capturedFile.write(sanitized);
      }
      return {
        ...validatedSource,
        mimeType: detected.mimeType,
        byteSize: sanitized.byteLength,
      };
    }
  } catch (error) {
    if (error instanceof DomainError) {
      throw error;
    }
  }

  return validatedSource;
}

export const expoProgressPhotoPicker: ProgressPhotoPicker = {
  async pick(): Promise<ProgressPhotoSource | null> {
    let preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode | undefined;
    try {
      preferredAssetRepresentationMode =
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode?.Compatible;
    } catch {
      // Enum may be omitted from minimal test mocks of expo-image-picker.
    }
    return mapPickerSelection(
      await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        allowsEditing: false,
        exif: false,
        base64: false,
        ...(preferredAssetRepresentationMode
          ? { preferredAssetRepresentationMode }
          : {}),
      }),
    );
  },

  async pending(): Promise<ProgressPhotoSource | null> {
    return mapPickerSelection(await ImagePicker.getPendingResultAsync());
  },
};
