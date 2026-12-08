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
import { ActiveWorkout } from '../src/features/training/ActiveWorkout';
import { setup, startWithSet } from './helpers/database';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
import { toKg } from '../src/features/training/calculations';

let services: Awaited<ReturnType<typeof setup>>;
let root: ReactTestRenderer | undefined;
let client: QueryClient;
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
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
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
async function mount() {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <Train />
      </QueryClientProvider>,
    );
  });
  await settle();
  await tap(
    `${usePreferences.getState().locale === 'fr' ? fr.setOptions : en.setOptions} · 1`,
  );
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
  await services.training.updateSet(data.set.id, { weightKg: 100, reps: 10 });
  return data;
}
it('previews and cancels offline without changing the workout, then inserts exactly the reviewed stages', async () => {
  await working();
  await mount();
  const active = root!.root.findByType(ActiveWorkout);
  const before = await services.training.state(),
    queue = await services.db.all('SELECT * FROM sync_queue');
  await tap(fr.warmupCalculator);
  await type(`${fr.warmupPercent} 1 (%)`, '35');
  await tap(fr.warmupPreview);
  expect(text()).toContain('1. 35 kg × 8');
  await act(async () => nodes('Modal')[0]!.props.onRequestClose());
  await settle();
  expect(root!.root.findByType(ActiveWorkout)).toBe(active);
  expect(await services.training.state()).toEqual(before);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await tap(fr.warmupCalculator);
  expect(field(`${fr.warmupPercent} 1 (%)`).props.value).toBe('40');
  await type(`${fr.warmupPercent} 1 (%)`, '35');
  await tap(fr.warmupPreview);
  await tap(fr.warmupApply);
  expect(nodes('Modal')).toHaveLength(0);
  expect(
    (await services.training.state()).sets
      .sort((a, b) => a.position - b.position)
      .map((s) => s.weightKg),
  ).toEqual([35, 60, 80, 100]);
  expect(root!.root.findByType(ActiveWorkout)).toBe(active);
  await tap(fr.warmupCalculator);
  expect(field(`${fr.warmupPercent} 1 (%)`).props.value).toBe('35');
});
it('validates drafts, clears stale previews, and exposes impossible rounding without inserting', async () => {
  await working();
  await mount();
  await tap(fr.warmupCalculator);
  await tap(fr.warmupPreview);
  expect(button(fr.warmupApply)).toBeDefined();
  await type(`${fr.warmupIncrement} (kg)`, '100');
  expect(button(fr.warmupApply)).toBeUndefined();
  await tap(fr.warmupPreview);
  expect(text()).toContain(fr.warmupProgression);
  await type(`${fr.warmupIncrement} (kg)`, '1,25');
  await type(`${fr.warmupPercent} 1 (%)`, '-');
  expect(button(fr.warmupPreview).props.disabled).toBe(true);
  await type(`${fr.warmupPercent} 1 (%)`, '40');
  await tap(`${fr.warmupRemove} 3`);
  expect(button(`${fr.warmupRemove} 1`).props.disabled).toBe(true);
  await tap(fr.warmupAdd);
  expect(button(fr.warmupPreview).props.disabled).toBe(true);
  await type(`${fr.warmupPercent} 3 (%)`, '75');
  await type(`${fr.reps} 3`, '2');
  await tap(fr.warmupPreview);
  expect(text()).toContain('3. 75 kg × 2');
  expect((await services.training.state()).sets).toHaveLength(1);
});
it('uses English and lb while storing canonical kg and separate unit preferences', async () => {
  const { set } = await working();
  await services.training.updateSet(set.id, { weightKg: toKg(135, 'lb') });
  usePreferences.setState({ locale: 'en', weightUnit: 'lb' });
  await mount();
  await tap(en.warmupCalculator);
  await tap(en.warmupPreview);
  expect(text()).toContain('Working set : 135 lb × 10');
  expect(text()).toContain('1. 50 lb × 8');
  await tap(en.warmupApply);
  expect(
    (await services.training.state()).sets.find((s) => s.type === 'WARMUP')
      ?.weightKg,
  ).toBe(toKg(50, 'lb'));
  expect((await services.warmupCalculator.load('lb'))?.increment).toBe(5);
  expect(await services.warmupCalculator.load('kg')).toBeNull();
});
it('recovers read and write failures, retries lost acknowledgements once and blocks double taps/close while pending', async () => {
  await working();
  vi.spyOn(services.warmupCalculator, 'load').mockRejectedValueOnce(
    new Error('READ_FAILED'),
  );
  await mount();
  await tap(fr.warmupCalculator);
  expect(text()).toContain(fr.warmupLoadError);
  await tap(fr.retry);
  await tap(fr.warmupPreview);
  const realApply = services.warmupCalculator.apply.bind(
    services.warmupCalculator,
  );
  const apply = vi
    .spyOn(services.warmupCalculator, 'apply')
    .mockRejectedValueOnce(new Error('WRITE_FAILED'));
  await tap(fr.warmupApply);
  expect(text()).toContain(fr.warmupActionError);
  expect((await services.training.state()).sets).toHaveLength(1);
  apply.mockImplementationOnce(async (request) => {
    await realApply(request);
    throw new Error('LOST_ACK');
  });
  await tap(fr.warmupApply);
  expect((await services.training.state()).sets).toHaveLength(4);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  apply.mockImplementation(async (request) => {
    await gate;
    return realApply(request);
  });
  await act(async () => {
    const press = button(fr.warmupApply).props.onPress;
    press();
    press();
  });
  expect(apply).toHaveBeenCalledTimes(3);
  expect(button(fr.warmupClose).props.disabled).toBe(true);
  expect(field(`${fr.warmupIncrement} (kg)`).props.editable).toBe(false);
  await act(async () => nodes('Modal')[0]!.props.onRequestClose());
  expect(nodes('Modal')).toHaveLength(1);
  await act(async () => release());
  await settle();
  expect(nodes('Modal')).toHaveLength(0);
  expect((await services.training.state()).sets).toHaveLength(4);
});
it('rejects an obsolete preview and requires a fresh review before applying', async () => {
  const { set } = await working();
  await mount();
  await tap(fr.warmupCalculator);
  await tap(fr.warmupPreview);
  await services.training.updateSet(set.id, { weightKg: 150 });
  await tap(fr.warmupApply);
  expect(text()).toContain(fr.warmupStale);
  expect(button(fr.warmupApply)).toBeUndefined();
  await tap(fr.warmupPreview);
  expect(text()).toContain('1. 60 kg × 8');
  await tap(fr.warmupApply);
  expect((await services.training.state()).sets).toHaveLength(4);
});
it('disables invalid working-set drafts and leaves superset insertion unavailable after preview', async () => {
  const { workout, exercise, item } = await working();
  const second = await services.training.addExercise(workout.id, exercise.id);
  await services.supersets.create(
    { workoutId: workout.id },
    [item.id, second.id],
    60,
  );
  await mount();
  await type(`${fr.weight} (kg)`, '-');
  expect(button(fr.warmupCalculator).props.disabled).toBe(true);
  await type(`${fr.weight} (kg)`, '100');
  await tap(fr.warmupCalculator);
  await tap(fr.warmupPreview);
  expect(text()).toContain(fr.warmupGrouped);
  expect(button(fr.warmupApply).props.disabled).toBe(true);
});
