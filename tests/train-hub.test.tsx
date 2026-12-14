import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Train from '../app/(tabs)/train';
import { BoundTodayView } from '../src/features/today/ConnectedTodayView';
import { TodayDashboard } from '../src/features/today/TodayDashboard';
import { fr, en } from '../src/i18n/messages';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { setup, startWithSet } from './helpers/database';
import { renderedText } from './helpers/renderedText';

let services: Awaited<ReturnType<typeof setup>>;
let client: QueryClient;
let root: ReactTestRenderer;
const navigate = vi.hoisted(() => vi.fn());
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
vi.mock('expo-router', () => ({ router: { navigate } }));
vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: ({
    children,
    ...props
  }: {
    children?:
      React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
    [key: string]: unknown;
  }) =>
    React.createElement(
      'Pressable',
      props,
      typeof children === 'function' ? children({ pressed: false }) : children,
    ),
  Modal: 'Modal',
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 },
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

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.setSystemTime(new Date(2026, 8, 5, 12));
  services = await setup();
  client = createLocalQueryClient();
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg', effort: 'RPE' });
  onlineManager.setOnline(false);
  navigate.mockClear();
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  client.clear();
  services.close();
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function settle() {
  await act(async () => {
    await services.db.transaction(async () => undefined);
    await new Promise((resolve) => setTimeout(resolve, 25));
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
const buttons = () =>
  root.root.findAll((node) => String(node.type) === 'Pressable');
const button = (label: string) =>
  buttons().find((node) => node.props.accessibilityLabel === label);
async function tap(label: string) {
  const control = button(label);
  expect(control, label).toBeDefined();
  expect(control!.props.disabled).toBeFalsy();
  await act(async () => {
    await control!.props.onPress();
  });
  await settle();
}
function expectNoPlateCalculator() {
  expect(renderedText(root.root)).not.toContain('Calculateur de disques');
  expect(buttons().map((b) => b.props.accessibilityLabel)).not.toContain(
    'Calculateur de disques',
  );
}

it('opens routines, programs and history from an empty workout hub without starting a session', async () => {
  await mount();
  expect(
    renderedText(root.root.findByProps({ testID: 'train-screen' })),
  ).toContain(fr.train);
  expectNoPlateCalculator();
  const week = root.root.findByProps({ testID: 'training-week' });
  expect(
    week
      .findAll((node) => String(node.type) === 'Text')
      .map((node) => renderedText(node)),
  ).toContain('0 séance');
  const days = week.findAll((node) => node.props.accessible === true);
  expect(days).toHaveLength(7);
  expect(days[5]?.props.accessibilityLabel).toContain(fr.today);
  await tap(fr.routines);
  expect(navigate).toHaveBeenLastCalledWith('/plan');
  await tap(fr.programs);
  expect(navigate).toHaveBeenLastCalledWith('/plan/programs');
  await tap(fr.history);
  expect(navigate).toHaveBeenLastCalledWith('/history');
  expect(await services.repo.list('workouts')).toHaveLength(0);
});

it('keeps actionable workout and schedule hints even when both lists have content', async () => {
  const saved = await services.routines.create('Dos');
  const program = await services.programs.create('Force');
  const entry = await services.programs.addRoutine(program.id, saved.id);
  await services.programs.assignDay(3, entry.id);
  await mount();
  expect(fr.routines).toBe('Mes séances');
  expect(fr.programs).toBe('Mon planning');
  expect(renderedText(button(fr.routines)!)).toContain(
    'exercices et mes séries',
  );
  expect(renderedText(button(fr.programs)!)).toContain('sur la semaine');
  await act(async () => {
    usePreferences.setState({ locale: 'en' });
  });
  expect(renderedText(button(en.routines)!)).toContain('exercises and sets');
  expect(renderedText(button(en.programs)!)).toContain('day of the week');
});

it('starts a durable free workout offline and exposes the Orbit plate calculator in workout options', async () => {
  await mount();
  expect(button(fr.start)?.props.testID).toBe('workout-start');
  await tap(fr.start);
  expect((await services.training.state()).active?.title).toBe(
    fr.defaultWorkout,
  );
  expect(button(fr.start)).toBeUndefined();
  await tap('Options de la séance');
  expect(button(fr.discard)).toBeDefined();
  expect(button(fr.plateCalculator)).toBeDefined();
});

it('displays today scheduled workout card and quick routines directly on TrainingHome (P1-07/P1-08)', async () => {
  // 2026-09-05 is Saturday (ISO weekday 6)
  const exercise = await services.training.createExercise({
    name: 'Bench Press',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps'],
    equipment: 'barbell',
    trackingType: 'WEIGHT_REPS',
    instructions: '',
    defaultRestSeconds: 90,
  });
  const routine = await services.routines.create('Push Samedi');
  await services.routines.addExercise(routine.id, exercise.id);
  const program = await services.programs.create('PPL');
  const entry = await services.programs.addRoutine(program.id, routine.id);
  await services.programs.assignDay(6, entry.id);

  await mount();
  const scheduledCard = root.root.findByProps({
    testID: 'training-today-scheduled',
  });
  expect(renderedText(scheduledCard)).toContain(fr.scheduledTodayTitle);
  expect(renderedText(scheduledCard)).toContain('Push Samedi');
  expect(renderedText(scheduledCard)).toContain('PPL');
  expect(
    root.root.findByProps({ testID: 'training-quick-routines' }),
  ).toBeDefined();

  // Start today's scheduled workout in 1 tap
  const startScheduledBtn = root.root.findByProps({
    testID: 'training-start-scheduled',
  });
  await act(async () => startScheduledBtn.props.onPress());
  await settle();
  const active = (await services.training.state()).active;
  expect(active?.routineId).toBe(routine.id);
  expect(active?.title).toBe('Push Samedi');
});

it('shows newly completed sets on Today when minimizing without reloading the workout twice', async () => {
  const { set } = await startWithSet(services);
  await services.training.updateSet(set.id, { reps: 8 });
  const state = vi.spyOn(services.training, 'state');
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <BoundTodayView
          todayDate="2026-09-05"
          healthProgress={services.healthProgress}
          nutritionCore={services.nutritionCore}
          nutritionAdvanced={services.nutritionAdvanced}
          training={services.training}
          onResumeWorkout={() => navigate('/train')}
        />
        <Train />
      </QueryClientProvider>,
    );
  });
  await settle();
  const workout = () =>
    root.root.findByType(TodayDashboard).props.summary.activeWorkout;
  expect(workout()).toMatchObject({ exerciseCount: 1, completedSets: 0 });
  await tap(fr.complete);
  await tap('Réduire la séance');
  expect(navigate).toHaveBeenLastCalledWith('/');
  await vi.waitFor(async () => {
    await settle();
    expect(workout()).toMatchObject({ exerciseCount: 1, completedSets: 1 });
  });
  expect(state).toHaveBeenCalledTimes(2);
});

it('counts only completed sessions in the current local week and keeps the latest workout visible', async () => {
  async function workout(day: string, title: string, discard = false) {
    services.clock.value = new Date(day + 'T12:00:00').toISOString();
    const item = await services.training.start(title);
    await services.training.finish(item.id, discard);
  }
  await workout('2026-08-30', 'Dimanche précédent');
  await workout('2026-08-31', 'Haut du corps');
  await workout('2026-09-02', 'Jambes');
  await workout('2026-09-04', 'Séance abandonnée', true);
  await mount();
  const text = renderedText(root.root);
  expect(text).toMatch(/2\s+séances/i);
  expect(text).toContain('Jambes');
  expect(text).not.toContain('Séance abandonnée');
});
