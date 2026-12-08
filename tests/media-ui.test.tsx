import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setup } from './helpers/database';
import { pngHeader, mp4Header, photoSource } from './helpers/media';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
import { WorkoutMedia } from '../src/features/media/WorkoutMedia';

let services: Awaited<ReturnType<typeof setup>>;
let root: ReactTestRenderer | undefined;
let client: QueryClient;
let workoutId: string;
const native = vi.hoisted(() => ({
  alert: vi.fn(),
  play: vi.fn(),
  player: vi.fn(),
}));
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('expo', () => ({ useEvent: () => ({ status: 'readyToPlay' }) }));
vi.mock('expo-video', () => ({
  useVideoPlayer: native.player,
  VideoView: 'VideoView',
}));
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  Image: 'Image',
  StyleSheet: { create: (value: unknown) => value },
  useColorScheme: () => 'dark',
  Alert: { alert: native.alert },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  services = await setup();
  const w = await services.training.start('Photos');
  await services.training.finish(w.id);
  workoutId = w.id;
  services.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
  services.media.selection.value = photoSource;
  native.alert.mockReset();
  native.play.mockReset();
  native.player.mockReset();
  native.player.mockReturnValue({ status: 'readyToPlay', play: native.play });
  client = createLocalQueryClient();
  usePreferences.setState({ locale: 'fr' });
  onlineManager.setOnline(false);
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client.clear();
  onlineManager.setOnline(true);
  services.close();
  vi.restoreAllMocks();
});
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
async function mount() {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <WorkoutMedia workoutId={workoutId} />
      </QueryClientProvider>,
    );
  });
  await settle();
}
const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);
const button = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label)!;
async function tap(label: string) {
  expect(button(label)?.props.disabled).not.toBe(true);
  await act(async () => button(label).props.onPress());
  await settle();
}
const text = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

it('imports offline, explicitly saves captions, retries image decoding and confirms deletion without touching the original', async () => {
  await mount();
  await tap(fr.addWorkoutMedia);
  const item = (await services.workoutMedia.list(workoutId)).items[0]!;
  const field = nodes('TextInput')[0]!;
  await act(async () => field.props.onChangeText('Ma technique'));
  expect(
    (await services.repo.get('workout_media', item.media.id)).caption,
  ).toBe('');
  await tap(fr.saveMediaCaption);
  expect(
    (await services.repo.get('workout_media', item.media.id)).caption,
  ).toBe('Ma technique');
  await tap(`${fr.openMedia} · 1`);
  expect(nodes('Image')[0]!.props.source.uri).toBe(item.uri);
  await act(async () => nodes('Image')[0]!.props.onError());
  expect(text()).toContain(fr.mediaReadFailed);
  await tap(fr.reloadMedia);
  expect(text()).not.toContain(fr.mediaReadFailed);
  await tap(fr.closeMedia);
  expect(nodes('Modal')).toHaveLength(0);
  await tap(`${fr.removeMedia} · 1`);
  expect((await services.workoutMedia.list(workoutId)).items).toHaveLength(1);
  await act(async () => native.alert.mock.calls[0]![2][1].onPress());
  await settle();
  expect(text()).toContain(fr.noWorkoutMedia);
  expect(services.media.objects.has(item.uri!)).toBe(false);
  expect(services.media.objects.has(photoSource.uri)).toBe(true);
  expect((await services.repo.get('workouts', workoutId)).status).toBe(
    'FINISHED',
  );
});
it('handles cancellation, denial/retry and missing private files', async () => {
  const before = await services.db.all('SELECT * FROM sync_queue');
  services.media.selection.value = null;
  await mount();
  await tap(fr.addWorkoutMedia);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(before);
  services.media.selection.denied = true;
  await tap(fr.addWorkoutMedia);
  expect(text()).toContain(fr.mediaActionFailed);
  services.media.selection.denied = false;
  services.media.selection.value = photoSource;
  await tap(fr.retryMediaAction);
  const item = (await services.workoutMedia.list(workoutId)).items[0]!;
  services.media.objects.delete(item.uri!);
  await act(async () => {
    await client.invalidateQueries({ queryKey: ['workoutMedia', workoutId] });
  });
  await settle();
  expect(text()).toContain(fr.mediaMissing);
  expect(button(`${fr.openMedia} · 1`)).toBeUndefined();
});
it('opens videos only on request without autoplay and guards duplicate picker taps', async () => {
  usePreferences.setState({ locale: 'en' });
  services.media.objects.set(photoSource.uri, { size: 200, header: mp4Header });
  let resolve: (value: typeof photoSource) => void = () => {};
  const picker = vi.spyOn(services.media.picker, 'pick').mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  await mount();
  await act(async () => {
    const press = button(en.addWorkoutMedia).props.onPress;
    press();
    press();
  });
  await settle();
  expect(picker).toHaveBeenCalledTimes(1);
  await act(async () => resolve({ ...photoSource, durationSeconds: 3 }));
  await settle();
  expect(native.player).not.toHaveBeenCalled();
  await tap(`${en.openMedia} · 1`);
  expect(nodes('VideoView')).toHaveLength(1);
  expect(nodes('VideoView')[0]!.props.nativeControls).toBe(true);
  expect(native.play).not.toHaveBeenCalled();
  await tap(en.closeMedia);
  expect(nodes('VideoView')).toHaveLength(0);
});
