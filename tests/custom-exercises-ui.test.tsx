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
import { ExerciseDetails } from '../src/features/training/ExerciseDetails';
import { RoutineExerciseEditor } from '../src/features/routines/RoutineExerciseEditor';
import { setup, exerciseInput } from './helpers/database';
import { photoSource, pngHeader } from './helpers/media';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
import { exerciseTypes } from '../src/types/entities';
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
async function fill(name = 'Custom move') {
  await tap('Nouvel exercice');
  await type(fr.exerciseName, name);
  await type(fr.muscle, 'Chest');
  await type(fr.equipment, 'Other');
  await type(fr.restSeconds, '45');
  await type(fr.exerciseInstructions, 'Move slowly');
}
it.each(exerciseTypes)(
  'creates %s through the actual form and displays/validates the corresponding workout fields',
  async (trackingType) => {
    await openForm();
    await fill();
    await tap(fr[trackingType]);
    await tap(fr.createExercise);
    expect(nodes('Modal')).toHaveLength(2);
    expect(text()).toContain('Move slowly');
    expect(text()).toContain(`${fr.exerciseTracking} · ${fr[trackingType]}`);
    const exercise = (await services.training.state()).exercises[0]!;
    expect(exercise).toMatchObject({
      trackingType,
      instructions: 'Move slowly',
      defaultRestSeconds: 45,
    });
    await tap(fr.closeExerciseDetails);
    await tap(fr.library);
    await tap(`${fr.addExercise} · Custom move`);
    await tap('Fermer');
    const expected: Record<typeof trackingType, string[]> = {
      WEIGHT_REPS: [`${fr.weight} (kg)`, fr.reps],
      BODYWEIGHT_REPS: [fr.reps],
      ASSISTED_BODYWEIGHT: [`${fr.assistance} (kg)`, fr.reps],
      WEIGHT_DURATION: [`${fr.weight} (kg)`, fr.durationSeconds],
      DURATION: [fr.durationSeconds],
      DISTANCE: [fr.distanceMeters],
      DISTANCE_DURATION: [fr.distanceMeters, fr.durationSeconds],
    };
    for (const label of [
      `${fr.weight} (kg)`,
      `${fr.assistance} (kg)`,
      fr.reps,
      fr.durationSeconds,
      fr.distanceMeters,
    ]) {
      expect(!!field(label)).toBe(expected[trackingType].includes(label));
    }
    for (const label of expected[trackingType]) await type(label, '10');
    await tap(fr.complete);
    const state = await services.training.state();
    expect(state.sets[0]?.completedAt).not.toBeNull();
    expect(state.active?.restEndsAt).toBe('2026-09-05T12:00:45.000Z');
  },
);
it('validates rest and retries a lost creation acknowledgement with the same identity and preserved input', async () => {
  await openForm();
  await fill();
  await type(fr.restSeconds, '3601');
  expect(button(fr.createExercise).props.disabled).toBe(true);
  await type(fr.restSeconds, '0');
  const realCreate = services.training.createExercise.bind(services.training);
  vi.spyOn(services.training, 'createExercise').mockImplementationOnce(
    async (input, id) => {
      await realCreate(input, id);
      throw new Error('LOST_ACK');
    },
  );
  await tap(fr.createExercise);
  expect(field(fr.exerciseInstructions).props.value).toBe('Move slowly');
  expect(field(fr.exerciseName).props.editable).toBe(false);
  expect((await services.training.state()).exercises).toHaveLength(1);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await tap(fr.retry);
  expect(nodes('Modal')).toHaveLength(2);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('adds durable exercise media, retries selection failure and blocks closing while the picker is pending', async () => {
  const exercise = await services.training.createExercise(exerciseInput);
  const close = vi.fn();
  await mount(<ExerciseDetails exercise={exercise} onClose={close} />);
  services.exerciseFiles.objects.set(photoSource.uri, {
    size: 100,
    header: pngHeader,
  });
  services.media.selection.denied = true;
  await tap(fr.addWorkoutMedia);
  expect(text()).toContain(fr.mediaActionFailed);
  services.media.selection.denied = false;
  services.media.selection.value = photoSource;
  await tap(fr.retryMediaAction);
  expect((await services.exerciseMedia.list(exercise.id)).items).toHaveLength(
    1,
  );
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(services.media.picker, 'pick').mockImplementation(async () => {
    await gate;
    return null;
  });
  await act(async () => button(fr.addWorkoutMedia).props.onPress());
  expect(button(fr.closeExerciseDetails).props.disabled).toBe(true);
  await act(async () => nodes('Modal')[0]!.props.onRequestClose());
  expect(close).not.toHaveBeenCalled();
  await act(async () => release());
  await settle();
  await tap(fr.closeExerciseDetails);
  expect(close).toHaveBeenCalledTimes(1);
});
it('opens the same exercise instructions/media from a routine and translates the detail in English', async () => {
  const exercise = await services.training.createExercise({
    ...exerciseInput,
    trackingType: 'DURATION',
    instructions: 'Hold position',
    defaultRestSeconds: 0,
  });
  services.exerciseFiles.objects.set(photoSource.uri, {
    size: 100,
    header: pngHeader,
  });
  await services.exerciseMedia.add(exercise.id, photoSource);
  const routine = await services.routines.create('Routine');
  await services.routines.addExercise(routine.id, exercise.id);
  const entry = (await services.routines.detail(routine.id)).exercises[0]!;
  usePreferences.setState({ locale: 'en' });
  await mount(
    <RoutineExerciseEditor
      entry={entry}
      routines={services.routines}
      pending={false}
      run={async (action) => {
        await action();
        return true;
      }}
      onValidity={() => {}}
    />,
  );
  await tap(`${en.exerciseDetails} · ${exercise.name}`);
  expect(text()).toContain('Hold position');
  expect(text()).toContain(en.exerciseMedia);
  expect(text()).toContain(en.DURATION);
  expect(text()).toContain(en.mediaPhoto);
});
