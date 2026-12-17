import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  onlineManager,
  QueryClientProvider,
  type QueryClient,
} from '@tanstack/react-query';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import Today from '../app/(tabs)/index';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr } from '../src/i18n/messages';
import { todayFr } from '../src/i18n/today';
import { exerciseInput, setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

let services: Awaited<ReturnType<typeof setup>>;
let root: ReactTestRenderer | undefined;
let client: QueryClient;
const native = vi.hoisted(() => ({
  navigate: vi.fn(),
  alert: vi.fn(),
  listeners: new Set<(state: string) => void>(),
}));
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('expo-router', () => ({ router: { navigate: native.navigate } }));
vi.mock('react-native', () => ({
  AppState: {
    addEventListener: (_event: string, callback: (state: string) => void) => {
      native.listeners.add(callback);
      return { remove: () => native.listeners.delete(callback) };
    },
  },
  Alert: { alert: native.alert },
  Platform: { OS: 'ios' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: ({
    children,
  }: {
    children?:
      React.ReactNode | ((state: { pressed: boolean }) => React.ReactNode);
  }) =>
    typeof children === 'function' ? children({ pressed: false }) : children,
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

function setLocalTime(time: Date) {
  vi.setSystemTime(time);
  services.clock.value = time.toISOString();
}

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  services = await setup();
  setLocalTime(new Date(2026, 8, 7, 0, 15)); // Monday, just after local midnight.
  client = createLocalQueryClient();
  onlineManager.setOnline(false);
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg' });
  native.navigate.mockClear();
  native.alert.mockClear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  client.clear();
  services.close();
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function scheduleMonday() {
  const program = await services.programs.create('Force');
  const routine = await services.routines.create('Dos et épaules');
  const exercise = await services.training.createExercise(exerciseInput);
  await services.routines.addExercise(routine.id, exercise.id);
  const { exercises } = await services.routines.detail(routine.id);
  await services.routines.updateSet(exercises[0]!.sets[0]!.id, {
    weightKg: 42.5,
    reps: 8,
  });
  const entry = await services.programs.addRoutine(program.id, routine.id);
  await services.programs.assignDay(1, entry.id);
  return { program, routine, exercise };
}

const action = () =>
  root!.root.findAllByProps({ testID: 'today-training-action' })[0];
const card = () =>
  renderedText(root!.root.findByProps({ testID: 'today-card-TRAINING' }));

async function settle() {
  await act(async () => {
    await services.db.transaction(async () => undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
async function mount() {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <Today />
      </QueryClientProvider>,
    );
  });
  await settle();
  expect(action()).toBeDefined();
}
async function tap() {
  expect(action()!.props.disabled).toBeFalsy();
  await act(async () => {
    await action()!.props.onPress();
  });
  await settle();
}
async function reopenOn(date: Date) {
  await act(async () => {
    for (const listener of native.listeners) listener('background');
    setLocalTime(date);
    for (const listener of native.listeners) listener('active');
  });
  await settle();
}

it('opens notifications directly from the bell with no home menu or quick action button', async () => {
  await mount();
  for (const label of [
    todayFr['today.header.options'],
    todayFr['today.quickAddButton'],
  ]) {
    expect(
      root!.root.findAllByProps({ accessibilityLabel: label }),
    ).toHaveLength(0);
  }
  const bell = root!.root.findByProps({ testID: 'today-notifications-action' });
  await act(async () => bell.props.onPress());
  expect(native.navigate).toHaveBeenCalledExactlyOnceWith('/notifications');
});

it('uses the weekly plan for today and future goals without rewriting past days or manual choices', async () => {
  await scheduleMonday();
  const nutrition = services.nutritionAdvanced;
  await nutrition.saveNutritionGoal({
    mode: 'GRAMS',
    targetCalories: 2400,
    proteinG: 180,
    carbsG: 250,
    fatG: 75,
    trainingDayCaloriesDelta: 300,
  });
  await mount();
  const dayLabel = () =>
    renderedText(root!.root.findByProps({ testID: 'today-day-type' }));
  expect(dayLabel()).toBe(todayFr['today.dayType.TRAINING']);
  expect(await nutrition.resolveDailyNutritionGoal('2026-08-31')).toMatchObject(
    {
      dayType: 'REST',
    },
  );
  expect(await nutrition.resolveDailyNutritionGoal('2026-09-14')).toMatchObject(
    {
      dayType: 'TRAINING',
      dayTypeSource: 'PROGRAM',
      effectiveCalories: 2700,
    },
  );
  await nutrition.setDailyNutritionOverride({
    diaryDate: '2026-09-14',
    dayType: 'REST',
  });
  await reopenOn(new Date(2026, 8, 8, 0, 10));
  expect(dayLabel()).toBe(todayFr['today.dayType.REST']);
  await reopenOn(new Date(2026, 8, 14, 8));
  expect(card()).toContain('Dos et épaules');
  expect(dayLabel()).toBe(todayFr['today.dayType.REST']);
  expect(await services.repo.list('workouts')).toHaveLength(0);
});

it('starts the assigned session offline from Today with the exact exercise and set targets', async () => {
  const { program, routine, exercise } = await scheduleMonday();
  await mount();
  expect(card()).toContain(program.name);
  expect(card()).toContain(routine.name);
  await tap();
  expect(native.navigate).toHaveBeenLastCalledWith('/train');
  const state = await services.training.state();
  expect(state.active).toMatchObject({
    title: routine.name,
    routineId: routine.id,
  });
  expect(state.workoutExercises).toMatchObject([
    { exerciseId: exercise.id, workoutId: state.active!.id },
  ]);
  expect(state.sets).toMatchObject([
    { weightKg: 42.5, reps: 8, completedAt: null },
  ]);
});

it('gives priority to an unrelated active workout', async () => {
  await scheduleMonday();
  const active = await services.training.start('Cardio');
  await mount();
  expect(card()).toContain(active.title);
  expect(renderedText(action()!)).toContain(
    todayFr['today.training.resumeShort'],
  );
  await tap();
  expect(native.navigate).toHaveBeenLastCalledWith('/train');
  expect((await services.training.state()).active?.id).toBe(active.id);
  expect(await services.repo.list('workouts')).toHaveLength(1);
});

it('explains why an empty routine cannot start and leaves the workout log untouched', async () => {
  const program = await services.programs.create('Débutant');
  const routine = await services.routines.create('À compléter');
  const entry = await services.programs.addRoutine(program.id, routine.id);
  await services.programs.assignDay(1, entry.id);
  await mount();
  expect(card()).toContain(routine.name);
  await tap();
  expect(native.alert).toHaveBeenCalledWith(fr.routineEmpty);
  expect(native.navigate).not.toHaveBeenCalled();
  expect(await services.repo.list('workouts')).toHaveLength(0);
});

it('offers the next planned workout instead of history after the first one finishes', async () => {
  const { routine, program, exercise } = await scheduleMonday();
  const next = await services.routines.create('Bras');
  await services.routines.addExercise(next.id, exercise.id);
  const entry = await services.programs.addRoutine(program.id, next.id);
  await services.programs.assignDay(1, entry.id);
  const first = await services.workoutTemplates.startRoutine(routine.id);
  await services.training.finish(first.id);
  await mount();
  expect(card()).toContain(next.name);
  await tap();
  expect((await services.training.state()).active?.routineId).toBe(next.id);
});

it('rejects a stale assignment and refreshes the card before starting a different routine', async () => {
  const { routine, program, exercise } = await scheduleMonday();
  await mount();
  expect(card()).toContain(routine.name);
  // Simulate a change from another device between rendering and tapping.
  const replacement = await services.routines.create('Bras');
  await services.routines.addExercise(replacement.id, exercise.id);
  const entry = await services.programs.addRoutine(program.id, replacement.id);
  await services.programs.assignDay(1, null);
  await services.programs.assignDay(1, entry.id);
  await tap();
  expect(native.alert).toHaveBeenCalledWith(todayFr['today.training.changed']);
  expect(native.navigate).not.toHaveBeenCalled();
  expect(await services.repo.list('workouts')).toHaveLength(0);
  expect(card()).toContain(replacement.name);
  await tap();
  expect((await services.training.state()).active?.routineId).toBe(
    replacement.id,
  );
});

it('refreshes the plan across local midnight and allows a free workout on an unassigned day', async () => {
  const { routine } = await scheduleMonday();
  await mount();
  expect(card()).toContain(routine.name);
  await reopenOn(new Date(2026, 8, 8, 0, 10));
  expect(card()).not.toContain(routine.name);
  await tap();
  expect(native.navigate).toHaveBeenLastCalledWith('/train');
  expect((await services.training.state()).active).toMatchObject({
    routineId: null,
  });
});

it('opens history once completed and offers the routine again the following Monday', async () => {
  const { routine } = await scheduleMonday();
  const workout = await services.workoutTemplates.startRoutine(routine.id);
  await services.training.finish(workout.id);
  await mount();
  expect(card()).toContain(routine.name);
  await tap();
  expect(native.navigate).toHaveBeenLastCalledWith('/history');
  expect((await services.training.state()).active).toBeNull();
  expect(await services.repo.list('workouts')).toHaveLength(1);
  await reopenOn(new Date(2026, 8, 14, 8));
  expect(card()).toContain(routine.name);
  await tap();
  expect(native.navigate).toHaveBeenLastCalledWith('/train');
  expect((await services.training.state()).active?.routineId).toBe(routine.id);
});
