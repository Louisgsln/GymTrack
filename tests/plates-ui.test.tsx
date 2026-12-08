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
  PanResponder: { create: () => ({ panHandlers: {} }) },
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
  expect(button(label)?.props.disabled).not.toBe(true);
  await act(async () => button(label).props.onPress());
  await settle();
}
async function type(label: string, value: string) {
  await act(async () => field(label).props.onChangeText(value));
  await settle();
}
async function fill(
  unit = 'kg',
  target = '100',
  bar = '20',
  weight = '20',
  count = '4',
) {
  await type(`${fr.plateTarget} (${unit})`, target);
  await type(`${fr.plateBar} (${unit})`, bar);
  await tap(fr.plateAdd);
  await type(`${fr.plateWeight} 1 (${unit})`, weight);
  await type(`${fr.plateCount} 1`, count);
}
it('calculates both sides offline without remounting or changing an active workout and clears stale results on edit', async () => {
  await startWithSet(services);
  await mount();
  const active = root!.root.findByType(ActiveWorkout);
  await type(`${fr.weight} (kg)`, '-');
  expect(button(fr.complete).props.disabled).toBe(true);
  const before = await services.training.state(),
    queue = await services.db.all('SELECT * FROM sync_queue');
  await tap('Options de la séance');
  await tap(fr.plateCalculator);
  await fill();
  await tap(fr.plateCalculate);
  expect(text()).toContain(fr.plateExact);
  expect(text()).toContain(`${fr.plateAchieved} : 100 kg`);
  expect(text()).toContain(fr.plateLeft);
  expect(text()).toContain(fr.plateRight);
  expect(
    nodes('Text').filter((n) => renderedText(n) === '2 × 20 kg'),
  ).toHaveLength(2);
  await type(`${fr.plateCount} 1`, '-1');
  expect(text()).not.toContain(fr.plateExact);
  expect(button(fr.plateCalculate).props.disabled).toBe(true);
  await tap(`${fr.plateRemove} 1`);
  expect(button(fr.plateCalculate).props.disabled).toBe(false);
  await act(async () => nodes('Modal').at(-1)!.props.onRequestClose());
  await tap('Fermer');
  await settle();
  expect(root!.root.findByType(ActiveWorkout)).toBe(active);
  expect(button(fr.complete).props.disabled).toBe(true);
  expect(await services.training.state()).toEqual(before);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('keeps independent kg/lb drafts, saves explicitly and reopens the saved profiles with translated labels', async () => {
  await mount();
  await tap(fr.plateCalculator);
  await fill();
  expect(await services.plateCalculator.load()).toEqual({ kg: null, lb: null });
  await tap('lb');
  expect(field(`${fr.plateTarget} (lb)`).props.value).toBe('');
  await fill('lb', '135', '45', '45', '2');
  await tap(fr.plateSave);
  await tap('kg');
  expect(field(`${fr.plateTarget} (kg)`).props.value).toBe('100');
  await tap(fr.plateSave);
  expect(text()).toContain(fr.plateSaved);
  expect(usePreferences.getState().weightUnit).toBe('kg');
  await tap(fr.plateClose);
  await tap(fr.plateCalculator);
  expect(field(`${fr.plateWeight} 1 (kg)`).props.value).toBe('20');
  await tap('lb');
  await act(async () => usePreferences.setState({ locale: 'en' }));
  expect(field(`${en.plateTarget} (lb)`).props.value).toBe('135');
  await tap(en.plateCalculate);
  expect(text()).toContain(`${en.plateAchieved} : 135 lb`);
  expect(text()).toContain(en.plateUnitsHelp);
  expect(await services.db.all('SELECT * FROM sync_queue')).toHaveLength(0);
});
it('labels impossible targets and bar-only results, handles commas and odd inventory honestly', async () => {
  await mount();
  await tap(fr.plateCalculator);
  await type(`${fr.plateTarget} (kg)`, '10');
  await type(`${fr.plateBar} (kg)`, '20');
  await tap(fr.plateCalculate);
  expect(text()).toContain(fr.plateBelowBar);
  expect(text()).not.toContain(fr.plateAchieved);
  await type(`${fr.plateTarget} (kg)`, '20');
  await tap(fr.plateCalculate);
  expect(text()).toContain(fr.plateNoDiscs);
  await type(`${fr.plateTarget} (kg)`, '20,25');
  await tap(fr.plateAdd);
  await type(`${fr.plateWeight} 1 (kg)`, '0,125');
  await type(`${fr.plateCount} 1`, '2');
  await tap(fr.plateCalculate);
  expect(text()).toContain(`${fr.plateAchieved} : 20,25 kg`);
  await type(`${fr.plateCount} 1`, '1');
  await tap(fr.plateCalculate);
  expect(text()).toContain(fr.plateBelow);
  expect(text()).toContain(`${fr.plateShortfall} : 0,25 kg`);
});
it('reports load/save errors and retries without replacing input or claiming an unsuccessful save', async () => {
  vi.spyOn(services.plateCalculator, 'load').mockRejectedValueOnce(
    new Error('READ_FAILED'),
  );
  await mount();
  await tap(fr.plateCalculator);
  expect(text()).toContain(fr.plateLoadError);
  expect(field(`${fr.plateTarget} (kg)`)).toBeUndefined();
  await tap(fr.retry);
  await fill();
  vi.spyOn(services.plateCalculator, 'save').mockRejectedValueOnce(
    new Error('WRITE_FAILED'),
  );
  await tap(fr.plateSave);
  expect(text()).toContain(fr.plateActionError);
  expect(text()).not.toContain(fr.plateSaved);
  expect(field(`${fr.plateTarget} (kg)`).props.value).toBe('100');
  expect((await services.plateCalculator.load()).kg).toBeNull();
  await tap(fr.plateSave);
  expect(text()).toContain(fr.plateSaved);
});
it('guards duplicate saves and disables edits/unit switches while the exact configuration is being written', async () => {
  await mount();
  await tap(fr.plateCalculator);
  await fill();
  const realSave = services.plateCalculator.save.bind(services.plateCalculator);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const save = vi
    .spyOn(services.plateCalculator, 'save')
    .mockImplementation(async (value) => {
      await gate;
      await realSave(value);
    });
  await act(async () => {
    const press = button(fr.plateSave).props.onPress;
    press();
    press();
  });
  expect(save).toHaveBeenCalledTimes(1);
  expect(button('lb').props.disabled).toBe(true);
  expect(field(`${fr.plateTarget} (kg)`).props.editable).toBe(false);
  await act(async () => release());
  await settle();
  expect(text()).toContain(fr.plateSaved);
  expect((await services.plateCalculator.load()).kg?.targetWeight).toBe(100);
});

it('applies 1-tap Olympic 20 kg and 45 lb presets with standard plates and calculates immediately', async () => {
  await mount();
  await tap(fr.plateCalculator);
  await tap(fr.platePresetOlympicKg);
  expect(field(`${fr.plateBar} (kg)`).props.value).toBe('20');
  expect(field(`${fr.plateTarget} (kg)`).props.value).toBe('100');
  await tap(fr.plateCalculate);
  expect(text()).toContain(fr.plateExact);
  expect(text()).toContain(`${fr.plateAchieved} : 100 kg`);
  await tap(fr.platePresetOlympicLb);
  expect(field(`${fr.plateBar} (lb)`).props.value).toBe('45');
  expect(field(`${fr.plateTarget} (lb)`).props.value).toBe('135');
  await tap(fr.plateCalculate);
  expect(text()).toContain(fr.plateExact);
  expect(text()).toContain(`${fr.plateAchieved} : 135 lb`);
  expect(await services.plateCalculator.load()).toEqual({ kg: null, lb: null });
});

it('renders an accessible SVG barbell diagram with proportional heights and distinct semantic colors per plate weight', async () => {
  await mount();
  await tap(fr.plateCalculator);
  await tap(fr.platePresetOlympicKg);
  // Full Olympic kg set: 20 bar + 2×(25 + 20 + 20 + 15 + 10 + 5 + 2.5 + 1.25) = 217.5 kg -> all 7 denominations
  await type(`${fr.plateTarget} (kg)`, '217.5');
  await tap(fr.plateCalculate);

  const diagram = root!.root.find(
    (n) =>
      String(n.type) === 'View' && n.props.testID === 'plate-barbell-diagram',
  );
  const svg = root!.root.find(
    (n) => String(n.type) === 'Svg' && n.props.testID === 'plate-barbell-svg',
  );
  expect(diagram.props.accessible).toBe(true);
  expect(diagram.props.accessibilityLabel).toContain(fr.plateBarbellDiagram);
  expect(diagram.props.accessibilityLabel).toContain('217,5 kg');
  expect(diagram.props.accessibilityLabel).toContain('25 kg');
  expect(svg.props.accessibilityLabel).toBe(diagram.props.accessibilityLabel);

  // 8 symmetrical disc pairs (2×20 kg + 1 of each other denomination) using 7 distinct semantic fill colors
  const plateGroups = svg.findAll((n) => String(n.type) === 'G');
  expect(plateGroups).toHaveLength(8);
  const fills = plateGroups.map(
    (g) => g.findAll((n) => String(n.type) === 'Path')[0]!.props.fill as string,
  );
  expect(new Set(fills).size).toBe(7);

  // Bar-only target still renders diagram with no-discs label
  await type(`${fr.plateTarget} (kg)`, '20');
  await tap(fr.plateCalculate);
  const emptySvg = root!.root.find(
    (n) => String(n.type) === 'Svg' && n.props.testID === 'plate-barbell-svg',
  );
  expect(emptySvg.props.accessibilityLabel).toContain(fr.plateNoDiscs);
  expect(emptySvg.findAll((n) => String(n.type) === 'G')).toHaveLength(0);
});
