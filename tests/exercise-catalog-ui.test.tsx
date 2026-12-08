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

import { setup } from './helpers/database';

import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
import { installExerciseCatalog } from '../src/services/exerciseCatalog';
import { exerciseCatalog } from '../src/features/training/catalog';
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
    data,
    renderItem,
    keyExtractor,
  }: {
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

it('finds a seeded exercise by French alias, shows provenance and adds it offline', async () => {
  await installExerciseCatalog(services.repo);
  await openForm();
  await type(fr.search, 'developpe couche');
  await tap(`${fr.exerciseDetails} · Barbell Bench Press`);
  // P0 #2: ExerciseDetails renders inline inside the picker Sheet — never 2 nested Modals
  expect(nodes('Modal')).toHaveLength(1);
  expect(text()).toContain(fr.sourceGymTrack);
  expect(text()).toContain('Développé couché à la barre');
  await act(async () => usePreferences.setState({ locale: 'en' }));
  expect(text()).toContain(en.sourceGymTrack);
  await tap(en.closeExerciseDetails);
  expect(nodes('Modal')).toHaveLength(1);
  await tap(`${en.addExercise} · Barbell Bench Press`);
  // Single-mode add auto-closes the Sheet
  expect(nodes('Modal')).toHaveLength(0);
  expect((await services.training.state()).workoutExercises).toHaveLength(1);
  expect((await services.training.state()).sets).toHaveLength(1);
});

it('validates and stores custom aliases, clears the draft and excludes catalog entries from Custom', async () => {
  await installExerciseCatalog(services.repo);
  await openForm();
  await tap('Nouvel exercice');
  await type(fr.exerciseName, 'Personal press');
  await type(fr.muscle, 'chest');
  await type(fr.equipment, 'barbell');
  await type(fr.exerciseAliases, 'x'.repeat(121));
  expect(button(fr.createExercise).props.disabled).toBe(true);
  expect(await services.repo.list('exercises')).toHaveLength(
    exerciseCatalog.length,
  );
  await type(
    fr.exerciseAliases,
    'Développé maison; developpe maison; PERSONAL PRESS',
  );
  await tap(fr.createExercise);
  expect(nodes('Modal')).toHaveLength(1);
  expect(text()).toContain(fr.sourceCustom);
  await tap(fr.closeExerciseDetails);
  expect(field(fr.exerciseAliases).props.value).toBe('');
  const custom = (await services.repo.list('exercises')).find(
    (e) => e.name === 'Personal press',
  )!;
  expect(custom).toMatchObject({
    aliases: ['Développé maison'],
    source: 'CUSTOM',
  });
  await tap(fr.library);
  await type(fr.search, 'developpe');
  await tap(fr.exerciseFilters);
  await tap(fr.filterCustom);
  expect(button(`${fr.addExercise} · Personal press`)).toBeDefined();
  expect(button(`${fr.addExercise} · Barbell Bench Press`)).toBeUndefined();
});
