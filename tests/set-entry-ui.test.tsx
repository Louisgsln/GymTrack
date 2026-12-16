import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { Alert, Linking } from 'react-native';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import Train from '../app/(tabs)/train';
import PreferencesScreen from '../app/preferences';
import { SettingsService } from '../src/services/settings';
import { PreviousSet } from '../src/features/training/PerformanceView';
import { RoutineEditor } from '../src/features/routines/RoutineEditor';
import { setup, startWithSet } from './helpers/database';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { palettes } from '../src/theme/colors';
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
  useIsFocused: () => true,
  router: { navigate: vi.fn() },
  useLocalSearchParams: () => ({ section: 'settings' }),
}));
const vibrateMock = vi.hoisted(() => vi.fn());
const mockPlatform = vi.hoisted(() => ({ OS: 'ios' as string }));
const mockDimensions = vi.hoisted(() => ({ width: 393, height: 852 }));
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
  InputAccessoryView: 'InputAccessoryView',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
  useColorScheme: () => 'dark',
  useWindowDimensions: () => ({
    width: mockDimensions.width,
    height: mockDimensions.height,
    scale: 3,
    fontScale: 1,
  }),
  Alert: { alert: vi.fn() },
  Linking: { openSettings: vi.fn(async () => {}) },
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
  mockDimensions.width = 393;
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
  // The simplified active workout does not change planning shortcuts.
  expect(text()).toContain('−2,5 kg');
  expect(text()).toContain('+2,5 kg');
  await tap(`${fr.setOptions} · 1`);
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
it('manages the existing rest alert from training preferences, independently of haptics and duration', async () => {
  const { workout } = await startWithSet(services);
  const active = await services.restTimer.command({
    requestId: services.training.newExerciseId(),
    workoutId: workout.id,
    action: { type: 'START', seconds: 75 },
  });
  const permission = vi.spyOn(services.restAdapter, 'permission');
  services.notificationPermission.granted = false;
  await mount(<PreferencesScreen />);
  expect(text()).toContain(fr.restAlert);
  expect(permission).not.toHaveBeenCalledWith(true);
  expect(button(fr.enableRestNotifications).props.accessibilityRole).toBe(
    'switch',
  );
  await tap(fr.enableRestNotifications);
  expect(permission).toHaveBeenCalledWith(true);
  expect(text()).toContain(fr.restNotificationsDenied);
  expect(services.scheduledRest.size).toBe(0);
  await tap(fr.openNotificationSettings);
  expect(Linking.openSettings).toHaveBeenCalledOnce();

  // AppProvider reconciles notifications when the app returns to the foreground.
  services.notificationPermission.granted = true;
  await act(async () => services.restNotifications.reconcile());
  expect(text()).not.toContain(fr.restNotificationsDenied);
  expect([...services.scheduledRest.values()][0]?.deadline).toBe(
    active.restEndsAt,
  );
  await act(async () => root!.unmount());
  root = undefined;
  client.clear();
  await mount(<PreferencesScreen />);
  expect(
    button(fr.disableRestNotifications).props.accessibilityState.checked,
  ).toBe(true);
  expect(permission.mock.calls.filter(([request]) => request)).toHaveLength(1);
  await tap(fr.disableRestNotifications);
  expect(services.scheduledRest.size).toBe(0);
  expect(await services.restTimer.settings()).toMatchObject({
    notifications: false,
    seconds: 75,
  });
  expect((await services.training.state()).active?.restEndsAt).toBe(
    active.restEndsAt,
  );
  expect(usePreferences.getState().hapticsEnabled).toBe(true);
});
it('retries failed rest notification changes in preferences without reporting false success', async () => {
  await mount(<PreferencesScreen />);
  vi.spyOn(services.restAdapter, 'permission').mockRejectedValueOnce(
    new Error('PERMISSION_FAILED'),
  );
  await tap(fr.enableRestNotifications);
  expect(text()).toContain(fr.restNotificationsError);
  expect((await services.restTimer.settings()).notifications).toBe(false);
  await tap(fr.retry);
  expect(text()).not.toContain(fr.restNotificationsError);
  expect((await services.restTimer.settings()).notifications).toBe(true);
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

it('marks zero reps on the input without a visible message or blocking Finish workout', async () => {
  const { set } = await startWithSet(services);
  await mount();
  const completeSpy = vi.spyOn(services.training, 'completeSet');
  const normalBorder = field(fr.reps).props.style.borderColor;
  await tap(fr.complete);
  expect(completeSpy).not.toHaveBeenCalled();
  expect(text()).not.toContain(fr.setNeedMinReps);
  expect(field(fr.reps).props.accessibilityHint).toContain(fr.setNeedMinReps);
  expect(field(fr.reps).props.style.borderColor).not.toBe(normalBorder);
  expect(button(fr.finish).props.disabled).toBe(false);

  await type(fr.reps, '10');
  expect(field(fr.reps).props.accessibilityHint).toBeUndefined();
  expect(field(fr.reps).props.style.borderColor).toBe(normalBorder);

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

it('debounces rapid numeric edits (300ms) and flushes immediately on blur without reloading the session', async () => {
  await startWithSet(services);
  const unrelatedRefetch = vi.fn(async () => ({ ok: true }));
  await client.fetchQuery({
    queryKey: ['today', 'unrelated'],
    queryFn: unrelatedRefetch,
  });
  expect(unrelatedRefetch).toHaveBeenCalledTimes(1);

  await mount();
  const updateSpy = vi.spyOn(services.training, 'updateSet');
  const reload = vi.spyOn(services.training, 'state');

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
  expect(reload).not.toHaveBeenCalled();
  expect((await services.training.state()).sets[0]?.weightKg).toBe(100);
  reload.mockClear();
  expect(unrelatedRefetch).toHaveBeenCalledTimes(1);

  // Blur flushes immediately without waiting 300ms
  await type(fr.reps, '6');
  expect(updateSpy).toHaveBeenCalledTimes(1);
  await blur(fr.reps);
  expect(updateSpy).toHaveBeenCalledTimes(2);
  expect(reload).not.toHaveBeenCalled();
  expect((await services.training.state()).sets[0]?.reps).toBe(6);
  expect(unrelatedRefetch).toHaveBeenCalledTimes(1);
});

it('keeps the most recent text when a slower earlier save returns during typing', async () => {
  const { set } = await startWithSet(services);
  await mount();
  const weight = `${fr.weight} (kg)`;
  const save = Promise.withResolvers<void>();
  const updateSet = services.training.updateSet.bind(services.training);
  vi.spyOn(services.training, 'updateSet').mockImplementationOnce(
    async (...args) => {
      await save.promise;
      return updateSet(...args);
    },
  );
  const cachedSet = () =>
    client
      .getQueryData<Awaited<ReturnType<typeof services.training.state>>>([
        'training',
      ])
      ?.sets.find((s) => s.id === set.id);
  await act(async () => field(weight).props.onFocus());
  await type(weight, '45');
  await waitForDebounce();
  await type(weight, '45,5');
  await act(async () => save.resolve());
  await settle();
  expect(cachedSet()?.weightKg).toBe(45);
  expect(field(weight).props.value).toBe('45,5');
  await waitForDebounce();
  expect(cachedSet()?.weightKg).toBe(45.5);
  expect(field(weight).props.value).toBe('45,5');
});

it('does not let an overlapping session refresh overwrite an edited row', async () => {
  const { item } = await startWithSet(services);
  await mount();
  await services.training.addSet(item.id);
  const staleSnapshot = await services.training.state();
  const read = Promise.withResolvers<void>();
  const reload = vi
    .spyOn(services.training, 'state')
    .mockImplementationOnce(async () => {
      await read.promise;
      return staleSnapshot;
    });
  const refresh = client.invalidateQueries({ queryKey: ['training'] });
  try {
    expect(reload).toHaveBeenCalledOnce();
    await type(fr.reps, '11');
    await blur(fr.reps);
  } finally {
    read.resolve();
    await refresh;
    await settle();
  }
  expect(
    nodes('TextInput')
      .filter((n) => n.props.accessibilityLabel === fr.reps)
      .map((n) => n.props.value),
  ).toEqual(['11', '0']);
});

it('keeps completed-set records in sync after retrying a failed numeric edit', async () => {
  const { set, workout } = await startWithSet(services);
  await services.training.updateSet(set.id, { weightKg: 50, reps: 8 });
  await services.training.completeSet(set.id, true);
  await mount();
  vi.spyOn(services.training, 'updateSet').mockRejectedValueOnce(
    new Error('Write failed'),
  );
  await type(fr.reps, '10');
  await blur(fr.reps);
  expect(field(fr.reps).props.value).toBe('10');
  expect(button(fr.finish).props.disabled).toBe(true);
  await tap(fr.retry);
  expect(button(fr.finish).props.disabled).toBe(false);
  const cached = client.getQueryData<
    Awaited<ReturnType<typeof services.training.state>>
  >(['training']);
  const { performance } = await services.training.state();
  expect(cached?.performance).toEqual(performance);
  expect(cached?.performance.recordsByWorkoutId[workout.id]).toContainEqual(
    expect.objectContaining({ type: 'MAX_SET_VOLUME', value: 500 }),
  );
});

it('keeps both rows and the add-set control visually stable while weights and reps are being saved', async () => {
  const { item, set } = await startWithSet(services);
  const sibling = await services.training.addSet(item.id);
  await services.training.updateSet(sibling.id, { weightKg: 50, reps: 12 });
  await mount();

  const weight = `${fr.weight} (kg)`;
  const inputs = () =>
    nodes('TextInput').filter((n) =>
      [weight, fr.reps].includes(n.props.accessibilityLabel),
    );
  const original = inputs();
  expect(original).toHaveLength(4);
  const siblingHandler = original[2]!.props.onChangeText;
  const opacities = () =>
    nodes('Pressable')
      .filter((n) =>
        [fr.complete, fr.addSet].includes(n.props.accessibilityLabel),
      )
      .map((n) => n.props.style({ pressed: false }).opacity ?? 1);
  const baseline = opacities();
  expect(baseline).toEqual([1, 1, 1]);
  const save = Promise.withResolvers<void>();
  const updateSet = services.training.updateSet.bind(services.training);
  const update = vi
    .spyOn(services.training, 'updateSet')
    .mockImplementation(async (...args) => {
      await save.promise;
      return updateSet(...args);
    });
  try {
    await type(weight, '42,5');
    await blur(weight);
    expect(update).toHaveBeenCalledWith(set.id, { weightKg: 42.5 });
    expect.soft(opacities()).toEqual(baseline);
    await act(async () => field(fr.reps).props.onFocus());
    await type(fr.reps, '08');
    await waitForDebounce();
    expect(button(fr.complete).props.disabled).toBe(true);
    expect.soft(opacities()).toEqual(baseline);
    expect(inputs().map((n) => n.props.value)).toEqual([
      '42,5',
      '08',
      '50',
      '12',
    ]);
  } finally {
    await act(async () => save.resolve());
    await settle();
  }
  inputs().forEach((input, i) => expect(input).toBe(original[i]));
  expect(inputs()[2]!.props.onChangeText).toBe(siblingHandler);
  expect(field(fr.reps).props.value).toBe('08');
  expect(opacities()).toEqual(baseline);
  expect(button(fr.complete).props.disabled).toBe(false);
  const { sets } = await services.training.state();
  expect(sets.find((s) => s.id === set.id)).toMatchObject({
    weightKg: 42.5,
    reps: 8,
  });
  expect(sets.find((s) => s.id === sibling.id)).toMatchObject({
    weightKg: 50,
    reps: 12,
  });
});

it('keeps the reps input mounted without extra rows during validation, saving and completion', async () => {
  const { set } = await startWithSet(services);
  await mount();
  const reps = field(fr.reps);
  const expectStableEntry = () => {
    expect(field(fr.reps)).toBe(reps);
    const visible = text();
    expect(visible).not.toContain(fr.nextExercise);
    expect(visible).not.toContain(fr.followCircuit);
    expect(visible).not.toContain(fr.validation);
    expect(visible).not.toContain(fr.saving);
  };
  expectStableEntry();
  await act(async () => reps.props.onFocus());
  await type(fr.reps, '');
  expectStableEntry();
  expect(reps.props.accessibilityHint).toBe(fr.validation);
  expect(reps.props.style.borderColor).toBe(palettes.light.danger);
  expect(button(fr.complete).props.disabled).toBe(true);

  const save = Promise.withResolvers<void>();
  const updateSet = services.training.updateSet.bind(services.training);
  const update = vi
    .spyOn(services.training, 'updateSet')
    .mockImplementationOnce(async (...args) => {
      await save.promise;
      return updateSet(...args);
    });
  try {
    await type(fr.reps, '8');
    await waitForDebounce();
    expect(update).toHaveBeenCalledWith(set.id, { reps: 8 });
    expectStableEntry();
    expect(reps.props.accessibilityHint).toBeUndefined();
    expect(reps.props.style.borderColor).not.toBe(palettes.light.danger);
  } finally {
    await act(async () => save.resolve());
    await settle();
  }
  expectStableEntry();
  await blur(fr.reps);

  const completion = Promise.withResolvers<void>();
  const completeSet = services.training.completeSet.bind(services.training);
  const complete = vi
    .spyOn(services.training, 'completeSet')
    .mockImplementationOnce(async (...args) => {
      await completion.promise;
      return completeSet(...args);
    });
  try {
    await tap(fr.complete);
    expect(complete).toHaveBeenCalledWith(set.id, true);
    expectStableEntry();
  } finally {
    await act(async () => completion.resolve());
    await settle();
  }
  expect(button(`✓ ${fr.uncomplete}`)).toBeDefined();
  expectStableEntry();
  expect(reps.props.value).toBe('8');
});

it('replaces individual notes with a per-exercise rest editor and preserves the original notes', async () => {
  const { workout, item, exercise } = await startWithSet(services);
  await services.training.editExercise(item.id, 'Keep elbows tucked');
  const second = await services.training.addExercise(workout.id, exercise.id);
  const control = (id: string) => root!.root.findByProps({ testID: id });
  const press = async (id: string) => {
    await act(async () => control(id).props.onPress());
    await settle();
  };
  await mount();
  expect(field(fr.exerciseNotes)).toBeUndefined();
  expect(text()).not.toContain('Keep elbows tucked');
  expect(text()).not.toContain(fr.addExerciseNote);
  await press('exercise-rest-' + item.id);
  expect(field(fr.restSeconds)).toBeUndefined();
  expect(text()).not.toContain(fr.plus15);
  expect(text()).not.toContain(fr.minus15);
  await press('exercise-rest-custom');
  await type(fr.restSeconds, '120');
  await press('sheet-close');
  expect(renderedText(control('exercise-rest-' + item.id))).toContain('01:30');
  await press('exercise-rest-' + item.id);
  await press('exercise-rest-custom');
  await type(fr.restSeconds, '3601');
  expect(control('exercise-rest-save').props.disabled).toBe(true);
  await type(fr.restSeconds, '67');
  await press('exercise-rest-save');
  expect(renderedText(control('exercise-rest-' + item.id))).toContain('01:07');
  expect(renderedText(control('exercise-rest-' + second.id))).toContain(
    '01:30',
  );
  await press('exercise-rest-' + second.id);
  await press('exercise-rest-preset-0');
  expect(root!.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(
    0,
  );
  expect(renderedText(control('exercise-rest-' + second.id))).toContain(
    fr.restOff,
  );
  const state = await services.training.state();
  expect(state.active!.restEndsAt).toBeNull();
  expect(state.workoutExercises).toMatchObject([
    { id: item.id, notes: 'Keep elbows tucked', restSeconds: 67 },
    { id: second.id, restSeconds: 0 },
  ]);
  await mount();
  expect(renderedText(control('exercise-rest-' + item.id))).toContain('01:07');
});

it('supports tap-to-copy on PreviousSet and a high-contrast completed check button', async () => {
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

  // Wide layouts expose the compact previous column and preserve the same copy action.
  const grid = nodes('View').find((n) =>
    String(n.props.testID).startsWith('set-grid-'),
  )!;
  await act(async () =>
    grid.props.onLayout({ nativeEvent: { layout: { width: 322 } } }),
  );
  expect(text()).toContain(fr.previous);
  expect(text()).toContain('82,5 × 10');
  expect(text()).not.toContain('82,5 kg · 10');
  await tap(`${fr.setOptions} · 1`);
  expect(text()).toContain('82,5 kg · 10');
  expect(text()).toContain('RPE 8');
  await tap(`${fr.setOptions} · 1`);

  // Tap-to-copy previous set fills weight and reps in 1 tap
  await tap(`${fr.copyPreviousSet} · 1`);
  const activeSet = (await services.training.state()).sets.find(
    (s) => s.id !== priorSet.id,
  )!;
  expect(activeSet).toMatchObject({ weightKg: 82.5, reps: 10 });

  // Narrow grids move history below the inputs without losing a draft.
  await type(`${fr.weight} (kg)`, '82,5');
  await act(async () =>
    grid.props.onLayout({ nativeEvent: { layout: { width: 268 } } }),
  );
  expect(field(`${fr.weight} (kg)`).props.value).toBe('82,5');
  expect(text()).toContain('82,5 kg · 10');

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

it('keeps PRÉC. on 1 line at 375px with RPE enabled without layout flash (P1-04)', async () => {
  mockDimensions.width = 375;
  const {
    exercise,
    workout: prior,
    set: priorSet,
  } = await startWithSet(services);
  await services.training.updateSet(priorSet.id, {
    weightKg: 80,
    reps: 10,
    rpe: 8,
  });
  await services.training.completeSet(priorSet.id, true);
  await services.training.finish(prior.id);

  const workout = await services.training.start('375px session');
  await services.training.addExercise(workout.id, exercise.id);
  await mount();

  // Immediately on first render (estimated gridWidth = 375 - 68 = 307 >= 295)
  expect(text()).toContain(fr.previous);
  expect(text()).toContain('80 × 10');
  expect(text()).not.toContain('80 kg · 10');

  // After onLayout reports 307px on a 375px iPhone screen, PRÉC. stays on 1 line
  const grid = nodes('View').find((n) =>
    String(n.props.testID).startsWith('set-grid-'),
  )!;
  await act(async () =>
    grid.props.onLayout({ nativeEvent: { layout: { width: 307 } } }),
  );
  expect(text()).toContain(fr.previous);
  expect(text()).toContain('80 × 10');
  expect(text()).not.toContain('80 kg · 10');
});

it('enables ±2,5 kg / ±5 lb quick weight steppers on active sets (P2-03)', async () => {
  const { workout, set } = await startWithSet(services);
  await services.training.updateSet(set.id, { weightKg: 60, reps: 8 });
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

  for (const unit of ['kg', 'lb'] as const) {
    await act(async () => usePreferences.setState({ weightUnit: unit }));
    await settle();
    const label = `${fr.weight} (${unit})`;
    expect(
      nodes('TextInput').filter((n) => n.props.accessibilityLabel === label),
    ).toHaveLength(1);
    const accessory = nodes('InputAccessoryView').find(
      (n) => n.props.nativeID === field(label).props.inputAccessoryViewID,
    )!;
    const controls = accessory.findAll((n) => String(n.type) === 'Pressable');
    expect(controls.map((n) => n.props.testID)).toEqual([
      'weight-step-decrease',
      'weight-step-increase',
      undefined,
    ]);
    const beforeKg = (await services.training.state()).sets.find(
      (s) => s.id === set.id,
    )!.weightKg;
    await act(async () => controls[1]!.props.onPress());
    await settle();
    const afterIncreaseKg = (await services.training.state()).sets.find(
      (s) => s.id === set.id,
    )!.weightKg;
    const expectedDeltaKg = unit === 'kg' ? 2.5 : 5 * 0.45359237;
    expect(afterIncreaseKg).toBeCloseTo(beforeKg + expectedDeltaKg, 2);
  }
});

it('replaces an exercise in place and views ExerciseDetails History & PRs tab without leaving workout (P3-05)', async () => {
  const {
    exercise: first,
    workout: prior,
    set: priorSet,
  } = await startWithSet(services);
  await services.training.updateSet(priorSet.id, { weightKg: 90, reps: 8 });
  await services.training.completeSet(priorSet.id, true);
  await services.training.finish(prior.id);

  const alt = await services.training.createExercise({
    name: 'Dumbbell Press',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps'],
    equipment: 'dumbbell',
    trackingType: 'WEIGHT_REPS',
    instructions: 'Press dumbbells up.',
    defaultRestSeconds: 90,
  });

  const activeWorkout = await services.training.start('Live session');
  const item = await services.training.addExercise(activeWorkout.id, first.id);
  await services.training.addSet(item.id);
  await mount();

  // Open ExerciseDetails -> switch to History & PRs tab
  await tap(`${fr.exerciseDetails} · ${first.name}`);
  await tap(fr.exerciseTabHistory);
  expect(text()).toContain(fr.exerciseBestRecords);
  expect(text()).toContain(fr.exerciseHistoryRecent);
  expect(text()).toContain('90 kg × 8');
  await tap(fr.closeExerciseDetails);

  // Replace exercise in place keeping position and 2 sets
  await tap(`${fr.replaceExercise} · ${first.name}`);
  await tap(`${fr.addExercise} · ${alt.name}`);
  const state = await services.training.state();
  const updatedItem = state.workoutExercises.find((we) => we.id === item.id)!;
  expect(updatedItem.exerciseId).toBe(alt.id);
  expect(updatedItem.position).toBe(0);
  expect(
    state.sets.filter((s) => s.workoutExerciseId === item.id),
  ).toHaveLength(2);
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
  await tap(`✓ ${fr.uncomplete}`);
  await tap(fr.complete);
  expect(vibrateMock).not.toHaveBeenCalled();

  // Web platform safely no-ops
  await act(async () =>
    usePreferences.setState({ hapticsEnabled: true } as Partial<
      ReturnType<typeof usePreferences.getState>
    >),
  );
  mockPlatform.OS = 'web';
  await tap(`✓ ${fr.uncomplete}`);
  await tap(fr.complete);
  expect(vibrateMock).not.toHaveBeenCalled();

  // Finishing the workout via WorkoutSummary triggers success haptic
  mockPlatform.OS = 'ios';
  vibrateMock.mockClear();
  await tap(fr.finish);
  await tap(fr.summarySave);
  expect(vibrateMock).toHaveBeenCalledWith(30);
});
