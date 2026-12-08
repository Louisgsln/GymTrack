import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import Train from '../app/(tabs)/train';
import History from '../app/history';
import { ActiveWorkout } from '../src/features/training/ActiveWorkout';
import { setup, startWithSet } from './helpers/database';
import { photoSource, pngHeader } from './helpers/media';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
let services: Awaited<ReturnType<typeof setup>>;
let root: ReactTestRenderer | undefined;
let client: QueryClient;
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
vi.mock('expo-router', () => ({ router: { navigate: vi.fn() } }));
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
  Alert: { alert: vi.fn() },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  services = await setup();
  client = createLocalQueryClient();
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg', effort: 'RPE' });
  onlineManager.setOnline(false);
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client.clear();
  services.close();
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}
async function mount(element = <Train />) {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>{element}</QueryClientProvider>,
    );
  });
  await settle();
}
const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);
const button = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label)!;
const field = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label)!;
const text = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');
async function tap(label: string) {
  expect(button(label)?.props.disabled).toBe(false);
  await act(async () => button(label).props.onPress());
  await settle();
}
async function type(label: string, value: string) {
  await act(async () => field(label).props.onChangeText(value));
  await settle();
}
async function working() {
  const data = await startWithSet(services);
  await services.training.updateSet(data.set.id, { weightKg: 100, reps: 8 });
  await services.training.completeSet(data.set.id, true);
  services.clock.value = '2026-09-05T12:30:45.000Z';
  return data;
}
it('reviews and edits a real workout offline, attaches a photo before finishing and displays saved metadata in history', async () => {
  const { workout } = await working();
  await mount();
  await tap(fr.finish);
  expect(text()).toContain(`${fr.elapsed} · 30:45`);
  expect(text()).toContain(`${fr.summaryExercises} · 1`);
  expect(text()).toContain('Pectoraux, Triceps');
  expect(text()).toContain(fr.MAX_WEIGHT);
  await type(fr.summaryWorkoutTitle, 'Séance finale');
  await type(fr.summaryNotes, 'Technique');
  await tap(fr.FRIENDS);
  await type(fr.summaryCalories, '123,5');
  services.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
  services.media.selection.value = photoSource;
  await tap(fr.addWorkoutMedia);
  expect((await services.workoutMedia.list(workout.id)).items).toHaveLength(1);
  services.clock.value = '2026-09-05T12:40:00.000Z';
  await tap(fr.summarySave);
  const saved = (await services.training.state()).history[0]!;
  expect(saved).toMatchObject({
    title: 'Séance finale',
    notes: 'Technique',
    privacy: 'FRIENDS',
    caloriesKcal: 123.5,
    finishedAt: '2026-09-05T12:30:45.000Z',
  });
  expect(nodes('Modal')).toHaveLength(0);
  await act(async () => root!.unmount());
  root = undefined;
  await mount(<History />);
  await tap(fr.details);
  expect(text()).toContain('123,5 kcal');
  expect(text()).toContain(`${fr.summaryPrivacy} · ${fr.FRIENDS}`);
  expect(text()).toContain(fr.mediaPhoto);
});
it('cancels metadata drafts without remounting or changing the active workout and validates required/optional inputs', async () => {
  await working();
  await mount();
  const active = root!.root.findByType(ActiveWorkout),
    before = await services.training.state();
  await tap(fr.finish);
  await type(fr.summaryWorkoutTitle, ' ');
  expect(button(fr.summarySave).props.disabled).toBe(true);
  await type(fr.summaryWorkoutTitle, 'Draft');
  await type(fr.summaryCalories, '-');
  expect(button(fr.summarySave).props.disabled).toBe(true);
  await type(fr.summaryCalories, '');
  expect(button(fr.summarySave).props.disabled).toBe(false);
  await act(async () => nodes('Modal')[0]!.props.onRequestClose());
  await settle();
  expect(root!.root.findByType(ActiveWorkout)).toBe(active);
  expect(await services.training.state()).toEqual(before);
  await tap(fr.finish);
  expect(field(fr.summaryWorkoutTitle).props.value).toBe(before.active!.title);
});
it('handles empty workouts with no calories estimate and translates the summary with lb values', async () => {
  await services.training.start('Empty');
  usePreferences.setState({ locale: 'en', weightUnit: 'lb' });
  await mount();
  await tap('Workout options');
  expect(nodes('Modal')).toHaveLength(1);
  await tap(en.finish);
  // P0 #2: Opening WorkoutSummary from Options Sheet closes Sheet so at most 1 Modal is open
  expect(nodes('Modal')).toHaveLength(1);
  expect(text()).toContain(en.summaryNoRecords);
  expect(text()).toContain(`${en.summaryExercises} · 0`);
  expect(field(en.summaryCalories).props.value).toBe('');
  await tap(en.summarySave);
  expect((await services.training.state()).history[0]?.caloriesKcal).toBeNull();
  await working();
  await act(async () => client.invalidateQueries());
  await settle();
  await tap(en.finish);
  expect(text()).toContain('1,763.7 lb');
  await type(en.summaryCalories, '0');
  await tap(en.summarySave);
  expect(
    (await services.training.state()).history.find(
      (w) => w.title === 'Test workout',
    )?.caloriesKcal,
  ).toBe(0);
});
it('retries read/write failures, freezes the submitted draft and retries lost acknowledgements without extra outbox', async () => {
  await working();
  vi.spyOn(services.workoutSummary, 'review').mockRejectedValueOnce(
    new Error('READ_FAILED'),
  );
  await mount();
  await tap(fr.finish);
  expect(button(fr.summarySave)).toBeUndefined();
  await tap(fr.retry);
  const realFinalize = services.workoutSummary.finalize.bind(
    services.workoutSummary,
  );
  const finalize = vi
    .spyOn(services.workoutSummary, 'finalize')
    .mockRejectedValueOnce(new Error('WRITE_FAILED'));
  await type(fr.summaryWorkoutTitle, 'Retry');
  await tap(fr.summarySave);
  expect(text()).toContain(fr.summaryError);
  expect(field(fr.summaryWorkoutTitle).props.editable).toBe(false);
  expect((await services.training.state()).active).not.toBeNull();
  finalize.mockImplementationOnce(async (request) => {
    await realFinalize(request);
    throw new Error('LOST_ACK');
  });
  await tap(fr.summarySave);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await tap(fr.summarySave);
  expect(nodes('Modal')).toHaveLength(0);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  expect((await services.training.state()).history[0]?.title).toBe('Retry');
});
it('blocks duplicate finalization and navigation during saving, then requires fresh review after a concurrent edit', async () => {
  const { set } = await working();
  await mount();
  await tap(fr.finish);
  await type(fr.summaryNotes, 'Keep this draft');
  await services.training.updateSet(set.id, { weightKg: 110 });
  await tap(fr.summarySave);
  expect(text()).toContain(fr.summaryStale);
  expect(button(fr.summarySave).props.disabled).toBe(true);
  await tap(fr.summaryRefresh);
  expect(field(fr.summaryNotes).props.value).toBe('Keep this draft');
  expect(text()).toContain('880 kg');
  const realFinalize = services.workoutSummary.finalize.bind(
    services.workoutSummary,
  );
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const finalize = vi
    .spyOn(services.workoutSummary, 'finalize')
    .mockImplementation(async (request) => {
      await gate;
      return realFinalize(request);
    });
  await act(async () => {
    const press = button(fr.summarySave).props.onPress;
    press();
    press();
  });
  expect(finalize).toHaveBeenCalledTimes(1);
  expect(button(fr.summaryBack).props.disabled).toBe(true);
  expect(button(fr.addWorkoutMedia).props.disabled).toBe(true);
  await act(async () => nodes('Modal')[0]!.props.onRequestClose());
  expect(nodes('Modal')).toHaveLength(1);
  await act(async () => release());
  await settle();
  expect(nodes('Modal')).toHaveLength(0);
});
it('waits for an in-flight native media selection before permitting finalization or return', async () => {
  await working();
  await mount();
  await tap(fr.finish);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(services.media.picker, 'pick').mockImplementation(async () => {
    await gate;
    return null;
  });
  await act(async () => button(fr.addWorkoutMedia).props.onPress());
  await settle();
  expect(button(fr.summarySave).props.disabled).toBe(true);
  expect(button(fr.summaryBack).props.disabled).toBe(true);
  await act(async () => nodes('Modal')[0]!.props.onRequestClose());
  expect(nodes('Modal')).toHaveLength(1);
  await act(async () => release());
  await settle();
  expect(button(fr.summarySave).props.disabled).toBe(false);
  await tap(fr.summarySave);
});

it('opens PlateCalculator from Workout options without nesting two Modals (P0 #2)', async () => {
  await working();
  await mount();
  await tap('Options de la séance');
  expect(nodes('Modal')).toHaveLength(1);
  await tap(fr.plateCalculator);
  expect(nodes('Modal')).toHaveLength(1);
  expect(text()).toContain(fr.plateCalculator);
  expect(button(fr.plateClose)).toBeDefined();
  await tap(fr.plateClose);
  expect(nodes('Modal')).toHaveLength(1);
});
