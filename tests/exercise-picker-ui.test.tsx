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
import { RoutineEditor } from '../src/features/routines/RoutineEditor';
import { setup, exerciseInput } from './helpers/database';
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
  Image: 'Image',
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  FlatList: ({
    ListFooterComponent,
    data,
    renderItem,
    keyExtractor,
  }: {
    ListFooterComponent?: React.ReactNode;
    data: unknown[];
    renderItem: (info: { item: unknown; index: number }) => React.ReactNode;
    keyExtractor?: (item: unknown, index: number) => string;
  }) =>
    React.createElement(
      'FlatList',
      null,
      data.map((item, index) =>
        React.createElement(
          React.Fragment,
          { key: keyExtractor ? keyExtractor(item, index) : String(index) },
          renderItem({ item, index }),
        ),
      ),
      ListFooterComponent,
    ),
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
  client.setDefaultOptions({
    queries: { retry: false, networkMode: 'always' },
  });
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg', effort: 'OFF' });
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
    await new Promise((resolve) => setTimeout(resolve, 20));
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
async function openForm() {
  await services.training.start('Create exercise');
  await mount();
  await tap(fr.addExercise);
}

it('filters instantly by accent-insensitive name, secondary muscle, equipment and type, and persists favorites offline', async () => {
  const a = await services.training.createExercise({
    ...exerciseInput,
    name: 'Développé Couché',
  });
  const b = await services.training.createExercise({
    ...exerciseInput,
    name: 'Course',
    trackingType: 'DISTANCE_DURATION',
    equipment: 'Tapis',
  });
  await openForm();
  await tap(fr.exerciseFilters);
  await type(fr.search, 'developpe');
  expect(button(`${fr.addExercise} · ${a.name}`)).toBeDefined();
  expect(button(`${fr.addExercise} · ${b.name}`)).toBeUndefined();
  await type(fr.filterMuscle, 'TRICEPS');
  await type(fr.filterEquipment, 'bar');
  await tap(`${fr.filterExerciseType} · ${fr.WEIGHT_REPS}`);
  await tap(`${fr.addExerciseFavorite} · ${a.name}`);
  expect((await services.training.library.state()).favorites).toEqual([a.id]);
  await tap(fr.filterFavorites);
  expect(button(`${fr.addExercise} · ${a.name}`)).toBeDefined();
  await tap(fr.filterCustom);
  await tap(fr.filterRecent);
  expect(text()).toContain(fr.noMatchingExercises);
  await tap(fr.filterRecent);
  await tap(`${fr.addExercise} · ${a.name}`);
  // Single-mode add auto-closes the picker Sheet
  expect(nodes('Modal')).toHaveLength(0);
  // Reopen picker to verify Recent & Favorite filtering
  await tap(fr.addExercise);
  await tap(fr.exerciseFilters);
  await tap(fr.filterRecent);
  await tap(fr.filterFavorites);
  expect(button(`${fr.addExercise} · ${a.name}`)).toBeDefined();
  await tap(`${fr.removeExerciseFavorite} · ${a.name}`);
  expect(text()).toContain(fr.noMatchingExercises);
  await tap(fr.resetExerciseFilters);
  expect(button(`${fr.addExercise} · ${b.name}`)).toBeDefined();
});

it('keeps selection order across filters and pages, supports deselection and adds every selected exercise once', async () => {
  const exercises = [];
  for (let i = 0; i < 32; i++)
    exercises.push(
      await services.training.createExercise({
        ...exerciseInput,
        name: `Move ${String(i).padStart(2, '0')}`,
      }),
    );
  await openForm();
  expect(button(`${fr.addExercise} · Move 31`)).toBeUndefined();
  await tap(fr.selectMultipleExercises);
  await tap(`${fr.selectExercise} · Move 02`);
  await tap(fr.nextExercisePage);
  await tap(`${fr.selectExercise} · Move 31`);
  await type(fr.search, 'Move 00');
  await tap(`${fr.selectExercise} · Move 00`);
  await tap(`${fr.deselectExercise} · 2 · Move 31`);
  await type(fr.search, 'no result');
  expect(text()).toContain(fr.noMatchingExercises);
  await tap(`${fr.addSelectedExercises} · 2`);
  const state = await services.training.state();
  expect(state.workoutExercises.map((e) => e.exerciseId)).toEqual([
    exercises[2]!.id,
    exercises[0]!.id,
  ]);
  expect(state.sets).toHaveLength(2);
  expect(button(`${fr.addSelectedExercises} · 0`).props.disabled).toBe(true);
  await type(fr.search, 'Move 31');
  await tap(`${fr.selectExercise} · Move 31`);
  await tap(fr.clearExerciseSelection);
  expect(button(`${fr.addSelectedExercises} · 0`).props.disabled).toBe(true);
});

it('retries a committed selection after lost acknowledgement without duplicates or lost selection', async () => {
  const a = await services.training.createExercise({
    ...exerciseInput,
    name: 'A',
  });
  const b = await services.training.createExercise({
    ...exerciseInput,
    name: 'B',
  });
  await openForm();
  await tap(fr.selectMultipleExercises);
  await tap(`${fr.selectExercise} · B`);
  await tap(`${fr.selectExercise} · A`);
  const original = services.training.addExercises.bind(services.training);
  vi.spyOn(services.training, 'addExercises').mockImplementationOnce(
    async (...args) => {
      await original(...args);
      throw new Error('LOST_ACK');
    },
  );
  await tap(`${fr.addSelectedExercises} · 2`);
  expect(text()).toContain(fr.exerciseSelectionRetry);
  // P0 #3: UI must not deadlock after failure
  expect(button(fr.clearExerciseSelection).props.disabled).toBe(false);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await tap(fr.retry);
  expect(
    (await services.training.state()).workoutExercises.map((e) => e.exerciseId),
  ).toEqual([b.id, a.id]);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  expect(button(`${fr.addSelectedExercises} · 0`).props.disabled).toBe(true);
});

it('locks double submission, selection and picker toggle during a delayed write', async () => {
  const a = await services.training.createExercise(exerciseInput);
  await openForm();
  await tap(fr.selectMultipleExercises);
  await tap(`${fr.selectExercise} · ${a.name}`);
  let release!: () => void;
  const delay = new Promise<void>((resolve) => {
    release = resolve;
  });
  const original = services.training.addExercises.bind(services.training);
  const spy = vi
    .spyOn(services.training, 'addExercises')
    .mockImplementation(async (...args) => {
      await delay;
      return original(...args);
    });
  const submit = button(`${fr.addSelectedExercises} · 1`).props.onPress;
  await act(async () => {
    submit();
    submit();
  });
  expect(spy).toHaveBeenCalledTimes(1);
  expect(button(fr.selectMultipleExercises).props.disabled).toBe(true);
  expect(button(fr.addExercise).props.disabled).toBe(true);
  expect(button(fr.clearExerciseSelection).props.disabled).toBe(true);
  await act(async () => release());
  await settle();
  expect((await services.training.state()).workoutExercises).toHaveLength(1);
});

it('adds an ordered multiple selection to a routine in English using the same picker', async () => {
  const a = await services.training.createExercise({
    ...exerciseInput,
    name: 'A',
  });
  const b = await services.training.createExercise({
    ...exerciseInput,
    name: 'B',
    defaultRestSeconds: 37,
  });
  const routine = await services.routines.create('Plan');
  usePreferences.setState({ locale: 'en' });
  await mount(<RoutineEditor id={routine.id} onClose={() => {}} />);
  await tap(en.addExercise);
  await tap(en.selectMultipleExercises);
  await tap(`${en.selectExercise} · B`);
  await tap(`${en.selectExercise} · A`);
  await tap(`${en.addSelectedExercises} · 2`);
  const detail = await services.routines.detail(routine.id);
  expect(detail.exercises.map((e) => e.exercise.id)).toEqual([b.id, a.id]);
  expect(detail.exercises.map((e) => e.item.restSeconds)).toEqual([37, 90]);
  expect(detail.exercises.every((e) => e.sets.length === 1)).toBe(true);
  expect((await services.training.state()).active).toBeNull();
});

it('renders a local thumbnail, handles image failure and reload, and omits missing thumbnails', async () => {
  const a = await services.training.createExercise({
    ...exerciseInput,
    name: 'Photo',
  });
  await services.training.createExercise({ ...exerciseInput, name: 'Empty' });
  services.exerciseFiles.objects.set(photoSource.uri, {
    size: 100,
    header: pngHeader,
  });
  await services.exerciseMedia.add(a.id, photoSource);
  await openForm();
  expect(nodes('Image')).toHaveLength(1);
  expect(nodes('Image')[0]!.props.source.uri).toContain('/exercise/');
  expect(text()).not.toContain(fr.noExerciseThumbnail);
  await act(async () => nodes('Image')[0]!.props.onError());
  expect(nodes('Image')).toHaveLength(0);
  await tap(`${fr.retryThumbnail} · Photo`);
  expect(nodes('Image')).toHaveLength(1);
});

it('exposes favorite read and write failures with retry without claiming a saved change', async () => {
  const a = await services.training.createExercise(exerciseInput);
  const read = vi
    .spyOn(services.training.library, 'state')
    .mockRejectedValueOnce(new Error('READ_FAIL'));
  await openForm();
  expect(button(`${fr.addExerciseFavorite} · ${a.name}`).props.disabled).toBe(
    true,
  );
  await tap(fr.retryExerciseLibrary);
  expect(read).toHaveBeenCalledTimes(2);
  vi.spyOn(services.training.library, 'setFavorite').mockRejectedValueOnce(
    new Error('WRITE_FAIL'),
  );
  await tap(`${fr.addExerciseFavorite} · ${a.name}`);
  expect((await services.training.library.state()).favorites).toEqual([]);
  await tap(fr.retry);
  expect((await services.training.library.state()).favorites).toEqual([a.id]);
});

it('does not deadlock ExercisePicker creation form when createExercise fails (P0 #3)', async () => {
  await openForm();
  await tap('Nouvel exercice');
  await type(fr.exerciseName, 'Retry Lift');
  await type(fr.muscle, 'chest');
  await type(fr.equipment, 'barbell');
  vi.spyOn(services.training, 'createExercise').mockRejectedValueOnce(
    new Error('CREATE_FAIL'),
  );
  await tap(fr.createExercise);
  expect(field(fr.exerciseName).props.editable).toBe(true);
  expect(button(fr.createExercise).props.disabled).toBe(false);
  await tap(fr.createExercise);
  expect(
    (await services.repo.list('exercises')).some(
      (e) => e.name === 'Retry Lift',
    ),
  ).toBe(true);
});

it('searches Wger online catalog and imports an exercise to local SQLite in 1 tap', async () => {
  await openForm();
  const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce({
    ok: true,
    json: async () => ({
      suggestions: [
        {
          value: 'Zercher Squat',
          data: {
            id: 777,
            base_id: 777,
            name: 'Zercher Squat',
            category: 'Legs',
            equipment: 'Barbell',
            description: 'Hold barbell in elbow crooks and squat.',
          },
        },
      ],
    }),
  } as unknown as Response);

  await type(fr.search, 'Zercher');
  await tap(fr.wgerSearchButton);
  expect(fetchSpy).toHaveBeenCalledTimes(1);
  expect(text()).toContain('Zercher Squat');
  await tap(`${fr.wgerImport} · Zercher Squat`);
  expect(text()).toContain(fr.wgerImported);
  const stored = (await services.repo.list('exercises')).find(
    (e) => e.name === 'Zercher Squat',
  );
  expect(stored).toMatchObject({
    name: 'Zercher Squat',
    source: 'IMPORTED',
    primaryMuscle: 'quadriceps',
    equipment: 'barbell',
  });
});

it('uses FlatList, omits Card wrapper in Sheet modal, and batches exercise thumbnails instead of N+1 queries', async () => {
  const withPhoto = await services.training.createExercise({
    ...exerciseInput,
    name: 'Photo Lift',
  });
  for (let i = 0; i < 9; i++) {
    await services.training.createExercise({
      ...exerciseInput,
      name: `Plain Lift ${i}`,
    });
  }
  services.exerciseFiles.objects.set(photoSource.uri, {
    size: 100,
    header: pngHeader,
  });
  await services.exerciseMedia.add(withPhoto.id, photoSource);

  const listSpy = vi.spyOn(services.exerciseMedia, 'list');
  const batchSpy = vi.spyOn(services.exerciseMedia, 'listFirstImagesByParent');
  await openForm();

  // Renders inside FlatList without outer Card wrapper in modal Sheet
  expect(nodes('FlatList')).toHaveLength(1);
  expect(
    root!.root.findAll(
      (n) => n.props.testID === 'exercise-picker-modal-content',
    ),
  ).toHaveLength(1);
  // Batches all exercises with images into a single reader query (no N+1 exerciseMedia.list calls)
  expect(listSpy).not.toHaveBeenCalled();
  expect(batchSpy).toHaveBeenCalledTimes(1);
  expect(batchSpy).toHaveBeenCalledWith([withPhoto.id]);
  expect(nodes('Image')).toHaveLength(1);
});

it('offers a direct add-to-workout action immediately after creating a custom exercise (P2-04)', async () => {
  await openForm();
  await tap('Nouvel exercice');
  await type(fr.exerciseName, 'Pendulum Squat Custom');
  await type(fr.muscle, 'quadriceps');
  await type(fr.equipment, 'machine');
  await tap(fr.createExercise);

  // Direct add button is immediately visible after creation
  const addCreatedBtn = root!.root.findByProps({
    testID: 'add-created-exercise',
  });
  expect(addCreatedBtn).toBeDefined();
  await act(async () => addCreatedBtn.props.onPress());
  await settle();

  const state = await services.training.state();
  expect(state.workoutExercises).toHaveLength(1);
  const addedExercise = state.exercises.find(
    (e) => e.id === state.workoutExercises[0]!.exerciseId,
  );
  expect(addedExercise?.name).toBe('Pendulum Squat Custom');
  expect(nodes('Modal')).toHaveLength(0);
});
