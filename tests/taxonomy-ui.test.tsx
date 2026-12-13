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

import { setup, exerciseInput } from './helpers/database';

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

it('creates canonical values from French choices, toggles secondary roles and displays both languages offline', async () => {
  await openForm();
  await tap('Nouvel exercice');
  await type(fr.exerciseName, 'Choix guidés');
  await tap(fr.choosePrimaryMuscle);
  const primaryOptions = nodes('Pressable').filter((n) =>
    n.props.accessibilityLabel?.startsWith(`${fr.choosePrimaryMuscle} · `),
  );
  expect(primaryOptions).toHaveLength(21);
  const upperChestOption = button(
    `${fr.choosePrimaryMuscle} · Haut des pectoraux`,
  );
  expect(renderedText(upperChestOption)).toBe('Haut des pectoraux');
  expect(renderedText(upperChestOption)).not.toContain(fr.choosePrimaryMuscle);
  await tap(`${fr.choosePrimaryMuscle} · Haut des pectoraux`);
  await tap(fr.chooseSecondaryMuscles);
  expect(
    button(`${fr.chooseSecondaryMuscles} · Haut des pectoraux`),
  ).toBeUndefined();
  await tap(`${fr.chooseSecondaryMuscles} · Triceps`);
  await tap(`${fr.chooseSecondaryMuscles} · Deltoïdes antérieurs`);
  await tap(`${fr.chooseSecondaryMuscles} · Triceps`);
  expect(field(fr.secondaryMuscles).props.value).toBe('Deltoïdes antérieurs');
  await tap(fr.chooseEquipment);
  expect(
    nodes('Pressable').filter((n) =>
      n.props.accessibilityLabel?.startsWith(`${fr.chooseEquipment} · `),
    ),
  ).toHaveLength(18);
  await type(`${fr.taxonomySearch} · ${fr.chooseEquipment}`, 'dumbbell');
  expect(button(`${fr.chooseEquipment} · Barre`)).toBeUndefined();
  await tap(`${fr.chooseEquipment} · Haltère`);
  expect(field(fr.equipment).props.value).toBe('Haltère');
  await tap(fr.createExercise);
  const records = await services.repo.list('exercises');
  expect(records).toHaveLength(1);
  expect(records[0]).toMatchObject({
    primaryMuscle: 'upper_chest',
    secondaryMuscles: ['front_delts'],
    equipment: 'dumbbell',
  });
  // Secondary muscles remain available to filters but are hidden on the detail sheet.
  expect(text()).toContain('Haut des pectoraux · Haltère');
  expect(text()).not.toContain('Deltoïdes antérieurs');
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await act(async () => usePreferences.setState({ locale: 'en' }));
  expect(text()).toContain('Upper chest · Dumbbell');
  expect(text()).not.toContain('Front delts');
  await tap(en.closeExerciseDetails);
  expect(await services.repo.list('exercises')).toEqual(records);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});

it('combines selected secondary-muscle and equipment filters across languages and resets them', async () => {
  const matching = await services.training.createExercise({
    ...exerciseInput,
    name: 'Press',
    secondaryMuscles: ['front_delts'],
    equipment: 'dumbbell',
  });
  const other = await services.training.createExercise({
    ...exerciseInput,
    name: 'Other press',
  });
  await openForm();
  await tap(fr.exerciseFilters);
  await tap(fr.chooseMuscleFilter);
  await type(`${fr.taxonomySearch} · ${fr.chooseMuscleFilter}`, 'anterieurs');
  await tap(`${fr.chooseMuscleFilter} · Deltoïdes antérieurs`);
  await tap(fr.chooseEquipmentFilter);
  await tap(`${fr.chooseEquipmentFilter} · Haltère`);
  expect(button(`${fr.addExercise} · ${matching.name}`)).toBeDefined();
  expect(button(`${fr.addExercise} · ${other.name}`)).toBeUndefined();
  await act(async () => usePreferences.setState({ locale: 'en' }));
  expect(button(`${en.addExercise} · ${matching.name}`)).toBeDefined();
  await tap(`${en.chooseEquipmentFilter} · Barbell`);
  expect(text()).toContain(en.noMatchingExercises);
  await tap(en.resetExerciseFilters);
  expect(button(`${en.addExercise} · ${other.name}`)).toBeDefined();
});

it('keeps free extensions available when reference search has no result', async () => {
  await openForm();
  await tap('Nouvel exercice');
  await tap(fr.choosePrimaryMuscle);
  await type(
    `${fr.taxonomySearch} · ${fr.choosePrimaryMuscle}`,
    'Zone personnelle',
  );
  expect(text()).toContain(fr.taxonomyEmpty);
  await type(fr.exerciseName, 'Exercice personnel');
  await type(fr.muscle, 'Zone personnelle');
  await type(fr.secondaryMuscles, 'Muscle personnel');
  await type(fr.equipment, 'Appareil personnel');
  await tap(fr.createExercise);
  expect((await services.repo.list('exercises'))[0]).toMatchObject({
    primaryMuscle: 'Zone personnelle',
    secondaryMuscles: ['muscle personnel'],
    equipment: 'Appareil personnel',
  });
  await act(async () => usePreferences.setState({ locale: 'en' }));
  expect(text()).toContain('Zone personnelle');
  expect(text()).toContain('Appareil personnel');
});
