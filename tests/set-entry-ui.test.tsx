import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { Alert } from 'react-native';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import Train from '../app/(tabs)/train';
import PreferencesScreen from '../app/preferences';
import { SettingsService } from '../src/services/settings';
import { PreviousSet } from '../src/features/training/PerformanceView';
import { RoutineEditor } from '../src/features/routines/RoutineEditor';
import { setup, startWithSet } from './helpers/database';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
let services: Awaited<ReturnType<typeof setup>> & { settings: SettingsService };
let root: ReactTestRenderer | undefined;
let client: QueryClient;
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
vi.mock('expo-router', () => ({
  router: { navigate: vi.fn() },
  useLocalSearchParams: () => ({ section: 'settings' }),
}));
const vibrateMock = vi.hoisted(() => vi.fn());
const mockPlatform = vi.hoisted(() => ({ OS: 'ios' as string }));
vi.mock('react-native', () => ({
  Image: 'Image',
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: mockPlatform,
  Vibration: { vibrate: vibrateMock },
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
  const system = await setup();
  services = { ...system, settings: new SettingsService(system.db) };
  client = createLocalQueryClient();
  client.setDefaultOptions({
    queries: { retry: false, networkMode: 'always' },
  });
  usePreferences.setState({
    locale: 'fr',
    weightUnit: 'kg',
    effort: 'RPE',
    ...({ hapticsEnabled: true } as object),
  });
  mockPlatform.OS = 'ios';
  vibrateMock.mockReset();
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
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label)!;
const field = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label)!;
const text = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');
async function tap(label: string) {
  for (
    let i = 0;
    i < 30 && (!button(label) || button(label).props.disabled);
    i++
  )
    await settle();
  expect(button(label)?.props.disabled).toBe(false);
  await act(async () => button(label).props.onPress());
  await settle();
}
async function type(label: string, value: string) {
  await act(async () => field(label).props.onChangeText(value));
  await settle();
}
async function blur(label: string) {
  await act(async () => field(label).props.onBlur?.());
  await settle();
}
async function waitForDebounce() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 340));
  });
  await settle();
}

it('keeps decimal drafts while typing, exposes direct numeric keyboards and saves only valid changes', async () => {
  const { set } = await startWithSet(services);
  await mount();
  expect(field(`${fr.weight} (kg)`).props.keyboardType).toBe('decimal-pad');
  expect(field(`${fr.weight} (kg)`).props.selectTextOnFocus).toBe(true);
  expect(field(`${fr.weight} (kg)`).props.returnKeyType).toBe('done');
  expect(field(fr.reps).props.keyboardType).toBe('number-pad');
  expect(field(fr.reps).props.returnKeyType).toBe('done');
  await type(`${fr.weight} (kg)`, '12,');
  expect(field(`${fr.weight} (kg)`).props.value).toBe('12,');
  await type(`${fr.weight} (kg)`, '12,5');
  await blur(`${fr.weight} (kg)`);
  await type(fr.reps, '8');
  await blur(fr.reps);
  await type('RPE', '8,5');
  await blur('RPE');
  expect((await services.training.state()).sets[0]).toMatchObject({
    weightKg: 12.5,
    reps: 8,
    rpe: 8.5,
  });
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await type(`${fr.weight} (kg)`, 'invalid');
  expect(button(fr.complete).props.disabled).toBe(true);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await type(`${fr.weight} (kg)`, '12,5');
  await tap(fr.complete);
  expect(
    (await services.training.state()).sets.find((row) => row.id === set.id)
      ?.completedAt,
  ).not.toBeNull();
});

it('accepts rapid edits across fields and follows a later durable correction after blur', async () => {
  const { set } = await startWithSet(services);
  await mount();
  await act(async () => {
    field(`${fr.weight} (kg)`).props.onChangeText('1');
    field(fr.reps).props.onChangeText('8');
    field(`${fr.weight} (kg)`).props.onChangeText('12,5');
  });
  await waitForDebounce();
  expect((await services.training.state()).sets[0]).toMatchObject({
    weightKg: 12.5,
    reps: 8,
  });
  expect(field(`${fr.weight} (kg)`).props.value).toBe('12,5');
  await act(async () => field(`${fr.weight} (kg)`).props.onBlur());
  await settle();
  await services.training.updateSet(set.id, { weightKg: 15 });
  await act(async () => {
    await client.invalidateQueries();
  });
  await settle();
  expect(field(`${fr.weight} (kg)`).props.value).toBe('15');
});
it('preserves invalid effort drafts through OFF/RIR and clears only visible validation blocks', async () => {
  await startWithSet(services);
  await mount();
  await type(fr.reps, '8');
  await type('RPE', '5');
  expect(button(fr.complete).props.disabled).toBe(true);
  await act(async () => usePreferences.setState({ effort: 'OFF' }));
  await settle();
  expect(field('RPE')).toBeUndefined();
  expect(button(fr.complete).props.disabled).toBe(false);
  await act(async () => usePreferences.setState({ effort: 'RIR' }));
  await settle();
  await type('RIR', '0');
  await act(async () => usePreferences.setState({ effort: 'RPE' }));
  await settle();
  expect(field('RPE').props.value).toBe('5');
  expect(button(fr.complete).props.disabled).toBe(true);
  await tap(`${fr.setOptions} · 1`);
  await tap(fr.chooseEffort);
  await tap('RPE 8.5');
  expect(button(fr.complete).props.disabled).toBe(false);
  expect((await services.training.state()).sets[0]).toMatchObject({
    rpe: 8.5,
    rir: 0,
  });
  await tap(fr.clearEffort);
  expect((await services.training.state()).sets[0]).toMatchObject({
    rpe: null,
    rir: 0,
  });
});
it('preserves invalid weight by unit without reinterpreting it and converts later valid edits', async () => {
  await startWithSet(services);
  await mount();
  await type(fr.reps, '8');
  await type(`${fr.weight} (kg)`, 'bad');
  await act(async () => usePreferences.setState({ weightUnit: 'lb' }));
  await settle();
  expect(field(`${fr.weight} (lb)`).props.value).toBe('0');
  expect(button(fr.complete).props.disabled).toBe(false);
  await act(async () => usePreferences.setState({ weightUnit: 'kg' }));
  await settle();
  expect(field(`${fr.weight} (kg)`).props.value).toBe('bad');
  expect(button(fr.complete).props.disabled).toBe(true);
  await type(`${fr.weight} (kg)`, '10');
  await act(async () => usePreferences.setState({ weightUnit: 'lb' }));
  await settle();
  expect(Number(field(`${fr.weight} (lb)`).props.value)).toBeCloseTo(
    22.0462,
    4,
  );
  await type(`${fr.weight} (lb)`, '44.092452437');
  await act(async () => usePreferences.setState({ weightUnit: 'kg' }));
  await settle();
  expect(Number(field(`${fr.weight} (kg)`).props.value)).toBeCloseTo(20, 4);
});
it('selects all RPE steps and series types through the shared routine editor', async () => {
  const { exercise } = await startWithSet(services);
  const routine = await services.routines.create('Targets');
  await services.routines.addExercise(routine.id, exercise.id);
  await mount(<RoutineEditor id={routine.id} onClose={() => {}} />);
  await tap(fr.chooseEffort);
  for (const value of [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10]) {
    await tap(`RPE ${value}`);
    expect(
      (await services.routines.detail(routine.id)).exercises[0]!.sets[0]!.rpe,
    ).toBe(value);
  }
  const values = [
    ['WARMUP', fr.warmup],
    ['DROP_SET', fr.drop],
    ['FAILURE', fr.failure],
    ['AMRAP', fr.amrap],
    ['BACKOFF', fr.backoff],
    ['MYO_REP', fr.myoRep],
    ['CUSTOM', fr.customSet],
    ['NORMAL', fr.normal],
  ];
  for (const [type, label] of values) {
    await tap(label!);
    expect(
      (await services.routines.detail(routine.id)).exercises[0]!.sets[0]!.type,
    ).toBe(type);
    expect(button(`✓ ${label}`).props.accessibilityState.selected).toBe(true);
  }
});
it('retries profile persistence without pretending the new effort mode was saved', async () => {
  await mount(<PreferencesScreen />);
  await tap(fr.effort);
  vi.spyOn(services.settings, 'save').mockRejectedValueOnce(
    new Error('WRITE_FAIL'),
  );
  await tap('RIR');
  expect(usePreferences.getState().effort).toBe('RPE');
  expect(await services.settings.load()).toBeNull();
  expect(button(fr.off).props.disabled).toBe(true);
  await tap(fr.retry);
  expect(usePreferences.getState().effort).toBe('RIR');
  expect((await services.settings.load())?.effort).toBe('RIR');
  await tap(fr.off);
  expect((await services.settings.load())?.effort).toBe('OFF');
});
it('shows previous RIR or RPE according to preference and no invented bodyweight load', async () => {
  const { workout, set } = await startWithSet(services);
  const previous = {
    workoutId: workout.id,
    startedAt: workout.startedAt,
    set: { ...set, rpe: 8.5, rir: 2, reps: 8, weightKg: 0 },
  };
  await mount(
    <PreviousSet previous={previous} trackingType="BODYWEIGHT_REPS" />,
  );
  expect(text()).toContain('RPE 8.5');
  expect(text()).not.toContain('0 kg');
  await act(async () =>
    usePreferences.setState({ effort: 'RIR', locale: 'en' }),
  );
  await settle();
  expect(text()).toContain('RIR 2');
  expect(text()).not.toContain('RPE');
  expect(text()).toContain(en.previousPerformance);
  await act(async () => usePreferences.setState({ effort: 'OFF' }));
  await settle();
  expect(text()).not.toContain('RIR');
});

it('validates 0-rep completion inline without locking Finish workout and clears set errors on edit/delete (P0 #1)', async () => {
  const { set } = await startWithSet(services);
  await mount();
  const completeSpy = vi.spyOn(services.training, 'completeSet');
  await tap(fr.complete);
  expect(completeSpy).not.toHaveBeenCalled();
  expect(text()).toContain(fr.setNeedMinReps);
  expect(button(fr.finish).props.disabled).toBe(false);

  // Edit reps clears inline hint and allows completion
  await type(fr.reps, '10');
  expect(text()).not.toContain(fr.setNeedMinReps);

  // Even if completeSet throws a transient error, Finish workout stays enabled and editing/deleting purges the error
  completeSpy.mockRejectedValueOnce(new Error('TRANSIENT_FAILURE'));
  await tap(fr.complete);
  expect(text()).toContain(fr.error);
  expect(button(fr.finish).props.disabled).toBe(false);

  // Editing the set clears the stale complete-${set.id} error
  await type(fr.reps, '12');
  expect(text()).not.toContain(fr.error);
  await tap(fr.complete);
  expect(
    (await services.training.state()).sets.find((s) => s.id === set.id)
      ?.completedAt,
  ).not.toBeNull();
});

it('removes an exercise directly from an active workout after confirmation (P0 #4)', async () => {
  const { exercise } = await startWithSet(services);
  await mount();
  const alertSpy = vi.mocked(Alert.alert);
  alertSpy.mockImplementationOnce((_title, _body, buttons) => {
    const destructive = buttons?.find((b) => b.style === 'destructive');
    destructive?.onPress?.();
  });
  await tap(`${fr.removeExercise} · ${exercise.name}`);
  expect((await services.training.state()).workoutExercises).toHaveLength(0);
  expect((await services.training.state()).sets).toHaveLength(0);
});

it('debounces rapid numeric edits (300ms), flushes immediately on blur, and invalidates only training queries', async () => {
  await startWithSet(services);
  const unrelatedRefetch = vi.fn(async () => ({ ok: true }));
  await client.fetchQuery({
    queryKey: ['today', 'unrelated'],
    queryFn: unrelatedRefetch,
  });
  expect(unrelatedRefetch).toHaveBeenCalledTimes(1);

  await mount();
  const updateSpy = vi.spyOn(services.training, 'updateSet');

  // Rapid typing coalesces into a single write after 300ms debounce
  await act(async () => {
    field(`${fr.weight} (kg)`).props.onChangeText('1');
    field(`${fr.weight} (kg)`).props.onChangeText('10');
    field(`${fr.weight} (kg)`).props.onChangeText('100');
  });
  await settle();
  expect(updateSpy).toHaveBeenCalledTimes(0);

  await waitForDebounce();
  expect(updateSpy).toHaveBeenCalledTimes(1);
  expect((await services.training.state()).sets[0]?.weightKg).toBe(100);
  // Targeted invalidation: unrelated React Query caches must NOT be invalidated
  expect(unrelatedRefetch).toHaveBeenCalledTimes(1);

  // Blur flushes immediately without waiting 300ms
  await type(fr.reps, '6');
  expect(updateSpy).toHaveBeenCalledTimes(1);
  await blur(fr.reps);
  expect(updateSpy).toHaveBeenCalledTimes(2);
  expect((await services.training.state()).sets[0]?.reps).toBe(6);
  expect(unrelatedRefetch).toHaveBeenCalledTimes(1);
});

it('supports tap-to-copy on PreviousSet, high-contrast completed check button, and collapsible exercise notes', async () => {
  const {
    exercise,
    workout: prior,
    set: priorSet,
  } = await startWithSet(services);
  await services.training.updateSet(priorSet.id, {
    weightKg: 82.5,
    reps: 10,
    rpe: 8,
  });
  await services.training.completeSet(priorSet.id, true);
  await services.training.finish(prior.id);

  // Start a new workout with the same exercise
  const workout = await services.training.start('Next session');
  await services.training.addExercise(workout.id, exercise.id);
  await mount();

  // Exercise notes start collapsed behind a discreet Note button
  expect(field(fr.exerciseNotes)).toBeUndefined();
  await tap(`${fr.exerciseNoteButton} · ${exercise.name}`);
  expect(field(fr.exerciseNotes)).toBeDefined();
  await type(fr.exerciseNotes, 'Keep elbows tucked');
  await blur(fr.exerciseNotes);
  expect(
    (await services.training.state()).workoutExercises.find(
      (we) => we.workoutId === workout.id,
    )?.notes,
  ).toBe('Keep elbows tucked');

  // Tap-to-copy previous set fills weight and reps in 1 tap
  await tap(`${fr.copyPreviousSet} · 1`);
  const activeSet = (await services.training.state()).sets.find(
    (s) => s.id !== priorSet.id,
  )!;
  expect(activeSet).toMatchObject({ weightKg: 82.5, reps: 10 });

  // Completed check button switches to high-contrast selected state
  const beforeCompleteStyle = button(fr.complete).props.style({
    pressed: false,
  });
  await tap(fr.complete);
  const completedBtn = button(`✓ ${fr.uncomplete}`);
  expect(completedBtn.props.accessibilityState.selected).toBe(true);
  const afterCompleteStyle = completedBtn.props.style({ pressed: false });
  expect(afterCompleteStyle.backgroundColor).not.toBe(
    beforeCompleteStyle.backgroundColor,
  );
});

it('adjusts weight in 1 tap with ±2.5 kg / ±5 lb steppers without keyboard and hides them on bodyweight sets', async () => {
  const { workout, set } = await startWithSet(services);
  const bwExercise = await services.training.createExercise({
    name: 'Tractions',
    primaryMuscle: 'back',
    secondaryMuscles: ['biceps'],
    equipment: 'bodyweight',
    trackingType: 'BODYWEIGHT_REPS',
    instructions: '',
    defaultRestSeconds: 90,
  });
  await services.training.addExercise(workout.id, bwExercise.id);
  await mount();

  const minusBtn = root!.root.find(
    (n) =>
      String(n.type) === 'Pressable' &&
      n.props.testID === `weight-step-minus-${set.id}`,
  );
  const plusBtn = root!.root.find(
    (n) =>
      String(n.type) === 'Pressable' &&
      n.props.testID === `weight-step-plus-${set.id}`,
  );
  expect(
    minusBtn.props.style({ pressed: false }).minHeight,
  ).toBeGreaterThanOrEqual(44);
  expect(
    plusBtn.props.style({ pressed: false }).minHeight,
  ).toBeGreaterThanOrEqual(44);
  // Only 1 set has weight steppers (bodyweight exercise must not show them)
  expect(
    nodes('Pressable').filter((n) =>
      String(n.props.testID ?? '').startsWith('weight-step-plus-'),
    ),
  ).toHaveLength(1);

  // +2.5 kg twice -> 5 kg
  await tap(`${fr.weightStepIncrease} 2,5 kg · 1`);
  await tap(`${fr.weightStepIncrease} 2,5 kg · 1`);
  expect((await services.training.state()).sets[0]?.weightKg).toBe(5);

  // -2.5 kg three times -> clamped to 0 kg
  await tap(`${fr.weightStepDecrease} 2,5 kg · 1`);
  expect((await services.training.state()).sets[0]?.weightKg).toBe(2.5);
  await tap(`${fr.weightStepDecrease} 2,5 kg · 1`);
  await tap(`${fr.weightStepDecrease} 2,5 kg · 1`);
  expect((await services.training.state()).sets[0]?.weightKg).toBe(0);

  // Switching to lb switches steppers to ±5 lb
  await act(async () => usePreferences.setState({ weightUnit: 'lb' }));
  await settle();
  await tap(`${fr.weightStepIncrease} 5 lb · 1`);
  expect(Number(field(`${fr.weight} (lb)`).props.value)).toBeCloseTo(5, 3);
  await tap(`${fr.weightStepDecrease} 5 lb · 1`);
  expect(Number(field(`${fr.weight} (lb)`).props.value)).toBeCloseTo(0, 3);
});

it('triggers light haptic on set completion, success haptic on PR & workout finish, and respects hapticsEnabled/platform', async () => {
  const { set } = await startWithSet(services);
  await services.training.updateSet(set.id, { weightKg: 60, reps: 8 });
  await mount();

  vibrateMock.mockClear();
  await tap(fr.complete);
  // Completing a set with a first-ever PR fires both light (completion) and success (PR detected)
  expect(vibrateMock).toHaveBeenCalledWith(10);
  expect(vibrateMock).toHaveBeenCalledWith(30);

  // Disabling haptics silences further feedback
  vibrateMock.mockClear();
  await act(async () =>
    usePreferences.setState({ hapticsEnabled: false } as Partial<
      ReturnType<typeof usePreferences.getState>
    >),
  );
  await tap(`${fr.weightStepIncrease} 2,5 kg · 1`);
  expect(vibrateMock).not.toHaveBeenCalled();

  // Web platform safely no-ops
  await act(async () =>
    usePreferences.setState({ hapticsEnabled: true } as Partial<
      ReturnType<typeof usePreferences.getState>
    >),
  );
  mockPlatform.OS = 'web';
  await tap(`${fr.weightStepIncrease} 2,5 kg · 1`);
  expect(vibrateMock).not.toHaveBeenCalled();

  // Finishing the workout via WorkoutSummary triggers success haptic
  mockPlatform.OS = 'ios';
  vibrateMock.mockClear();
  await tap(fr.finish);
  await tap(fr.summarySave);
  expect(vibrateMock).toHaveBeenCalledWith(30);
});
