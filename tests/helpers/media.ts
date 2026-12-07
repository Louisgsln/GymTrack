import type {
  MediaFiles,
  MediaPicker,
  MediaSource,
} from '../../src/features/media/model';

export function memoryMedia(scope = '') {
  const objects = new Map<string, { size: number; header: Uint8Array }>();
  const faults = { copy: false, remove: false, partial: false };
  const files: MediaFiles = {
    uri: (owner, id, extension) =>
      `file:///private/${scope ? `${scope}/` : ''}${owner}/${id}.${extension}`,
    async inspect(uri) {
      const value = objects.get(uri);
      if (!value) throw new Error('MISSING');
      return value;
    },
    async copy(source, owner, id, extension) {
      const value = objects.get(source);
      if (!value) throw new Error('MISSING');
      objects.set(files.uri(owner, id, extension), {
        ...value,
        size: faults.partial ? 1 : value.size,
      });
      if (faults.copy) throw new Error('COPY_FAILED');
    },
    async get(owner, id, extension) {
      const uri = files.uri(owner, id, extension);
      const value = objects.get(uri);
      return value ? { uri, size: value.size } : null;
    },
    async remove(owner, id, extension) {
      if (faults.remove) throw new Error('DELETE_FAILED');
      objects.delete(files.uri(owner, id, extension));
    },
  };
  const selection = {
    value: null as MediaSource | null,
    pending: null as MediaSource | null,
    denied: false,
    calls: 0,
  };
  const picker: MediaPicker = {
    async pick() {
      selection.calls++;
      if (selection.denied) throw new Error('PERMISSION_DENIED');
      return selection.value;
    },
    async pending() {
      return selection.pending;
    },
  };
  return { files, picker, objects, faults, selection };
}
export const photoSource: MediaSource = {
  uri: 'file:///library/photo.png',
  width: 640,
  height: 480,
  durationSeconds: null,
};
export const pngHeader = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);
export const mp4Header = Uint8Array.from([
  0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109,
]);
