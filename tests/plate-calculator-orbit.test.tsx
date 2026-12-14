import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Train from '../app/(tabs)/train';
import { calculatePlates } from '../src/features/calculators/plates';
import { PlateCalculator } from '../src/features/calculators/PlateCalculator';
import { WarmupCalculator } from '../src/features/calculators/WarmupCalculator';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr } from '../src/i18n/messages';
import { setup, startWithSet } from './helpers/database';
import { renderedText } from './helpers/renderedText';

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
  Platform: { OS: 'ios' },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  InputAccessoryView: 'InputAccessoryView',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
  useColorScheme: () => 'dark',
  useWindowDimensions: () => ({
    width: 393,
    height: 852,
    scale: 3,
    fontScale: 1,
  }),
  Alert: { alert: vi.fn() },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
vi.mock('react-native-svg', () => ({
  default: 'Svg',
  Svg: 'Svg',
  G: 'G',
  Path: 'Path',
  Circle: 'Circle',
  SvgXml: 'SvgXml',
}));

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}

async function mount(element: React.ReactElement) {
  if (root) await act(async () => root!.unmount());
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
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);
const text = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const control = button(label);
  expect(control, label).toBeDefined();
  expect(control!.props.disabled).not.toBe(true);
  await act(async () => {
    await control!.props.onPress();
  });
  await settle();
}

describe('Orbit PlateCalculator (P1-02)', () => {
  it('computes optimal symmetric plate loading, shortfalls and below-bar states', () => {
    const exact = calculatePlates({
      unit: 'kg',
      targetWeight: 102.5,
      barWeight: 20,
      plates: [
        { weight: 20, count: 4 },
        { weight: 10, count: 2 },
        { weight: 5, count: 2 },
        { weight: 2.5, count: 2 },
        { weight: 1.25, count: 2 },
      ],
    });
    expect(exact).toEqual({
      status: 'EXACT',
      achievedWeight: 102.5,
      shortfall: 0,
      perSide: [
        { weight: 20, count: 2 },
        { weight: 1.25, count: 1 },
      ],
      plateCount: 6,
    });

    const belowBar = calculatePlates({
      unit: 'lb',
      targetWeight: 35,
      barWeight: 45,
      plates: [{ weight: 45, count: 4 }],
    });
    expect(belowBar.status).toBe('BELOW_BAR');
    expect(belowBar.achievedWeight).toBeNull();
  });

  it('renders SVG barbell diagram, switches 20 kg / 45 lb presets and persists inventory offline', async () => {
    const onClose = vi.fn();
    await mount(<PlateCalculator initialWeightKg={102.5} onClose={onClose} />);

    expect(
      root!.root.findByProps({ testID: 'plate-barbell-svg' }),
    ).toBeDefined();
    expect(
      renderedText(root!.root.findByProps({ testID: 'plate-achieved-weight' })),
    ).toContain('102,5 kg');
    expect(text()).toContain(fr.plateExact);

    // Switch to 45 lb Olympic preset
    await tap(fr.platePreset45lb);
    expect(
      renderedText(root!.root.findByProps({ testID: 'plate-achieved-weight' })),
    ).toContain('lb');

    // Step +5 lb and back to 20 kg preset
    const plusBtn = root!.root.findByProps({ testID: 'plate-step-plus' });
    await act(async () => plusBtn.props.onPress());
    await settle();

    await tap(fr.platePreset20kg);
    await tap(fr.plateInventory);
    await tap(fr.plateSaveInventory);
    expect(text()).toContain(fr.plateSaved);

    const saved = await services.training.loadPlateCalculator();
    expect(saved.kg?.barWeight).toBe(20);
  });

  it('keeps the plate calculator in the set controls and applies the calculated weight', async () => {
    const { set } = await startWithSet(services);
    await services.training.updateSet(set.id, { weightKg: 100, reps: 5 });
    await mount(<Train />);

    await tap('Options de la séance');
    expect(nodes('Modal')).toHaveLength(1);
    expect(button(fr.plateCalculator)).toBeUndefined();
    expect(text()).not.toContain(fr.plateCalculator);
    await tap(fr.close);
    expect(nodes('Modal')).toHaveLength(0);

    // Open from expanded SetRow and apply weight back to set
    await tap(`${fr.setOptions} · 1`);
    await tap(fr.plateCalculator);
    expect(nodes('Modal')).toHaveLength(1);
    expect(
      root!.root.findByProps({ testID: 'plate-barbell-svg' }),
    ).toBeDefined();
    const plusBtn = root!.root.findByProps({ testID: 'plate-step-plus' });
    await act(async () => plusBtn.props.onPress());
    await settle();
    const applyBtn = nodes('Pressable').find((n) =>
      String(n.props.accessibilityLabel).startsWith(fr.plateApplyWeight),
    );
    expect(applyBtn).toBeDefined();
    await act(async () => applyBtn!.props.onPress());
    await settle();
    expect((await services.training.state()).sets[0]?.weightKg).toBe(102.5);
  });

  it('opens PlateCalculator inline from WarmupCalculator without nested modals', async () => {
    const { set } = await startWithSet(services);
    await services.training.updateSet(set.id, { weightKg: 100, reps: 5 });
    await mount(<WarmupCalculator sourceId={set.id} onClose={() => {}} />);

    expect(nodes('Modal')).toHaveLength(1);
    await tap(fr.plateCalculator);
    expect(nodes('Modal')).toHaveLength(1);
    expect(
      root!.root.findByProps({ testID: 'plate-barbell-svg' }),
    ).toBeDefined();
    await tap(fr.plateClose);
    expect(text()).toContain(fr.warmupPreview);
  });
});
