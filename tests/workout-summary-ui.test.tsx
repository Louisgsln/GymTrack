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
import History from '../app/history';
import { ActiveWorkout } from '../src/features/training/ActiveWorkout';
import { setup, startWithSet } from './helpers/database';
import { photoSource, pngHeader } from './helpers/media';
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
vi.mock('expo-router', () => ({
  router: { navigate: vi.fn() },
  useIsFocused: () => true,
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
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
    await new Promise((resolve) => setTimeout(resolve, 25));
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
const summaryText = (part: string) =>
  renderedText(root!.root.findByProps({ testID: `summary-${part}` }));
async function toggleSummaryInfo() {
  const info = root!.root.findByProps({ testID: 'summary-info' });
  await act(async () => info.props.onPress());
}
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
  await services.training.updateSet(data.set.id, { weightKg: 100, reps: 8 });
  await services.training.completeSet(data.set.id, true);
  services.clock.value = '2026-09-05T12:30:45.000Z';
  return data;
}
it('reviews and edits a real workout offline, attaches a photo before finishing and displays saved metadata in history', async () => {
  const { workout, exercise } = await working();
  await mount();
  await tap(fr.finish);
  expect(summaryText('duration')).toBe('30:45');
  expect(summaryText('exercises')).toBe('1');
  expect(summaryText('sets')).toBe('1');
  expect(summaryText('volume')).toBe('800 kg');
  expect(
    root!.root.findAllByProps({ testID: 'summary-unfinished' }),
  ).toHaveLength(0);
  expect(text()).toContain('Pectoraux');
  expect(text()).toContain('Triceps');
  expect(text()).toContain(fr.weight);
  expect(text()).not.toContain(fr.MAX_WEIGHT);
  expect(text()).not.toContain(fr.recordWorkoutVolume);
  await tap(fr.provisionalRecords);
  expect(text()).toContain(fr.recordWorkoutVolume);
  const tile = () =>
    root!.root.findByProps({
      testID: 'summary-record-MAX_WEIGHT-' + exercise.id,
    });
  await act(async () => tile().props.onPress());
  expect(renderedText(tile())).toContain(fr.MAX_WEIGHT);
  expect(renderedText(tile())).toContain(fr.firstRecord);
  await tap(fr.provisionalRecords);
  expect(text()).not.toContain(fr.recordWorkoutVolume);
  await type(fr.summaryWorkoutTitle, 'Séance finale');
  await type(fr.summaryNotes, 'Technique');
  await tap(fr.FRIENDS);
  await type(fr.summaryCalories, '123,5');
  services.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
  services.media.selection.value = photoSource;
  await tap(fr.addWorkoutMedia);
  expect((await services.workoutMedia.list(workout.id)).items).toHaveLength(1);
  services.clock.value = '2026-09-05T12:40:00.000Z';
  await tap(fr.summarySave);
  const saved = (await services.training.state()).history[0]!;
  expect(saved).toMatchObject({
    title: 'Séance finale',
    notes: 'Technique',
    privacy: 'FRIENDS',
    caloriesKcal: 123.5,
    finishedAt: '2026-09-05T12:30:45.000Z',
  });
  expect(saved.estimatedCaloriesKcal).toBeUndefined();
  expect(nodes('Modal')).toHaveLength(0);
  await act(async () => root!.unmount());
  root = undefined;
  await mount(<History />);
  await tap(fr.details);
  expect(text()).toContain('123,5 kcal');
  expect(text()).toContain(fr.FRIENDS);
  expect(button(fr.close).props.accessibilityValue.text).toContain(
    `${fr.summaryPrivacy} · ${fr.FRIENDS}`,
  );
  expect(text()).toContain(fr.mediaPhoto);
});
it('shows the automatic kcal estimate, allows restoring it, and marks it as estimated in history', async () => {
  await working();
  await mount();
  await tap(fr.finish);
  const kcal = () => field(fr.summaryCalories).props.value;
  expect(kcal()).toBe('126');
  expect(text()).toContain(fr.summaryEstimate);
  expect(text()).toContain(fr.summaryDefaultWeight + ' · 70 kg');
  await type(fr.summaryCalories, '0');
  expect(kcal()).toBe('0');
  expect(text()).not.toContain(fr.summaryEstimate);
  await tap(fr.summaryUseEstimate);
  expect(kcal()).toBe('126');
  await type(fr.summaryCalories, '123,5');
  await type(fr.summaryCalories, '');
  expect(kcal()).toBe('126');
  services.clock.value = '2026-09-05T13:40:00.000Z';
  await tap(fr.summarySave);
  const saved = (await services.training.state()).history[0];
  expect(saved).toMatchObject({
    caloriesKcal: null,
    estimatedCaloriesKcal: 126,
  });
  await act(async () => root!.unmount());
  root = undefined;
  await mount(<History />);
  await tap(fr.details);
  expect(text()).toContain(fr.summaryEstimate);
  expect(text()).toContain('≈ 126 kcal');
});
it('formats long sessions in hours and keeps unfinished sets out of the totals while toggling the summary details', async () => {
  const { item } = await startWithSet(services);
  for (let i = 1; i < 15; i++) await services.training.addSet(item.id);
  services.clock.value = '2026-09-05T19:58:14.000Z';
  await mount();
  await tap(fr.finish);
  expect(summaryText('duration')).toBe('07:58:14');
  expect(summaryText('exercises')).toBe('0');
  expect(summaryText('sets')).toBe('0');
  expect(summaryText('unfinished')).toContain('15');
  expect(text()).not.toContain(fr.summaryHelp);
  expect(text()).not.toContain(fr.summaryCounting);
  await type(fr.summaryNotes, 'À reprendre demain');
  await toggleSummaryInfo();
  expect(text()).toContain(fr.summaryHelp);
  expect(text()).toContain(fr.summaryCounting);
  services.clock.value = '2026-09-05T20:01:00.000Z';
  await toggleSummaryInfo();
  expect(text()).not.toContain(fr.summaryHelp);
  expect(text()).not.toContain(fr.summaryCounting);
  expect(field(fr.summaryNotes).props.value).toBe('À reprendre demain');
  expect(summaryText('duration')).toBe('07:58:14');
  await tap(fr.summaryBack);
  expect((await services.training.state()).sets).toHaveLength(15);
});
it('cancels metadata drafts without remounting or changing the active workout and validates required/optional inputs', async () => {
  await working();
  await mount();
  const active = root!.root.findByType(ActiveWorkout),
    before = await services.training.state();
  await tap(fr.finish);
  await type(fr.summaryWorkoutTitle, ' ');
  expect(button(fr.summarySave).props.disabled).toBe(true);
  await type(fr.summaryWorkoutTitle, 'Draft');
  await type(fr.summaryCalories, '-');
  expect(button(fr.summarySave).props.disabled).toBe(true);
  await type(fr.summaryCalories, '');
  expect(button(fr.summarySave).props.disabled).toBe(false);
  await act(async () => nodes('Modal')[0]!.props.onRequestClose());
  await settle();
  expect(root!.root.findByType(ActiveWorkout)).toBe(active);
  expect(await services.training.state()).toEqual(before);
  await tap(fr.finish);
  expect(field(fr.summaryWorkoutTitle).props.value).toBe(before.active!.title);
});
it('handles empty workouts with no calories estimate and translates the summary with lb values', async () => {
  const empty = await services.training.start('Empty');
  usePreferences.setState({ locale: 'en', weightUnit: 'lb' });
  await mount();
  await tap('Workout options');
  expect(nodes('Modal')).toHaveLength(1);
  // US-4: Finish is disabled in Options when the workout has 0 exercises
  expect(button(en.finish)?.props.disabled).toBe(true);
  const exercise = await services.training.createExercise({
    name: 'Uncompleted Bench',
    primaryMuscle: 'chest',
    secondaryMuscles: [],
    equipment: 'barbell',
    trackingType: 'WEIGHT_REPS',
    instructions: '',
    defaultRestSeconds: 90,
  });
  const we = await services.training.addExercise(empty.id, exercise.id);
  for (const s of (await services.training.state()).sets.filter(
    (st) => st.workoutExerciseId === we.id,
  )) {
    await services.training.deleteSet(s.id);
  }
  await act(async () => client.invalidateQueries());
  await settle();
  await tap(en.finish);
  // P0 #2: Opening WorkoutSummary from Options Sheet closes Sheet so at most 1 Modal is open
  expect(nodes('Modal')).toHaveLength(1);
  expect(text()).toContain(en.summaryTitle);
  expect(text()).not.toContain('No new records for this workout.');
  expect(text()).not.toContain(en.provisionalRecords);
  expect(summaryText('exercises')).toBe('0');
  expect(field(en.summaryCalories).props.value).toBe('');
  await tap(en.summarySave);
  expect((await services.training.state()).history[0]?.caloriesKcal).toBeNull();
  await working();
  await act(async () => client.invalidateQueries());
  await settle();
  await tap(en.finish);
  const pounds = new Intl.NumberFormat('en', {
    maximumFractionDigits: 2,
  }).format(800 / 0.45359237);
  expect(summaryText('volume')).toBe(`${pounds} lb`);
  await type(en.summaryCalories, '0');
  await tap(en.summarySave);
  expect(
    (await services.training.state()).history.find(
      (w) => w.title === 'Test workout',
    )?.caloriesKcal,
  ).toBe(0);
});
it('retries read/write failures, freezes the submitted draft and retries lost acknowledgements without extra outbox', async () => {
  await working();
  vi.spyOn(services.workoutSummary, 'review').mockRejectedValueOnce(
    new Error('READ_FAILED'),
  );
  await mount();
  await tap(fr.finish);
  expect(button(fr.summarySave)).toBeUndefined();
  await tap(fr.retry);
  const realFinalize = services.workoutSummary.finalize.bind(
    services.workoutSummary,
  );
  const finalize = vi
    .spyOn(services.workoutSummary, 'finalize')
    .mockRejectedValueOnce(new Error('WRITE_FAILED'));
  await type(fr.summaryWorkoutTitle, 'Retry');
  await tap(fr.summarySave);
  expect(text()).toContain(fr.summaryError);
  expect(field(fr.summaryWorkoutTitle).props.editable).toBe(false);
  expect((await services.training.state()).active).not.toBeNull();
  finalize.mockImplementationOnce(async (request) => {
    await realFinalize(request);
    throw new Error('LOST_ACK');
  });
  await tap(fr.summarySave);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await tap(fr.summarySave);
  expect(nodes('Modal')).toHaveLength(0);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  expect((await services.training.state()).history[0]?.title).toBe('Retry');
});
it('blocks duplicate finalization and navigation during saving, then requires fresh review after a concurrent edit', async () => {
  const { set } = await working();
  await mount();
  await tap(fr.finish);
  await type(fr.summaryNotes, 'Keep this draft');
  await services.training.updateSet(set.id, { weightKg: 110 });
  await tap(fr.summarySave);
  expect(text()).toContain(fr.summaryStale);
  expect(button(fr.summarySave).props.disabled).toBe(true);
  await tap(fr.summaryRefresh);
  expect(field(fr.summaryNotes).props.value).toBe('Keep this draft');
  expect(summaryText('volume')).toBe('880 kg');
  const realFinalize = services.workoutSummary.finalize.bind(
    services.workoutSummary,
  );
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const finalize = vi
    .spyOn(services.workoutSummary, 'finalize')
    .mockImplementation(async (request) => {
      await gate;
      return realFinalize(request);
    });
  await act(async () => {
    const press = button(fr.summarySave).props.onPress;
    press();
    press();
  });
  expect(finalize).toHaveBeenCalledTimes(1);
  expect(button(fr.summaryBack).props.disabled).toBe(true);
  expect(button(fr.addWorkoutMedia).props.disabled).toBe(true);
  await act(async () => nodes('Modal')[0]!.props.onRequestClose());
  expect(nodes('Modal')).toHaveLength(1);
  await act(async () => release());
  await settle();
  expect(nodes('Modal')).toHaveLength(0);
});
it('waits for an in-flight native media selection before permitting finalization or return', async () => {
  await working();
  await mount();
  await tap(fr.finish);
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(services.media.picker, 'pick').mockImplementation(async () => {
    await gate;
    return null;
  });
  await act(async () => button(fr.addWorkoutMedia).props.onPress());
  await settle();
  expect(button(fr.summarySave).props.disabled).toBe(true);
  expect(button(fr.summaryBack).props.disabled).toBe(true);
  await act(async () => nodes('Modal')[0]!.props.onRequestClose());
  expect(nodes('Modal')).toHaveLength(1);
  await act(async () => release());
  await settle();
  expect(button(fr.summarySave).props.disabled).toBe(false);
  await tap(fr.summarySave);
});

it('validates the name and opens review directly from workout options with the latest edits', async () => {
  await working();
  await mount();
  await tap('Options de la séance');
  const finish = () =>
    root!.root.findByProps({ testID: 'workout-options-finish' });
  await type(fr.workoutTitle, '   ');
  expect(finish().props.disabled).toBe(true);
  expect(text()).toContain(fr.summaryTitleRequired);
  await type(fr.workoutTitle, 'Séance du soir');
  await type(fr.notes, 'Bonne progression');
  expect(finish().props.disabled).toBe(false);
  await act(async () => finish().props.onPress());
  await settle();
  expect(nodes('Modal')).toHaveLength(1);
  expect(field(fr.summaryWorkoutTitle).props.value).toBe('Séance du soir');
  expect(field(fr.summaryNotes).props.value).toBe('Bonne progression');
});

it('keeps the active workout mounted and carries edits from options into the review', async () => {
  await working();
  await mount();
  const active = root!.root.findByType(ActiveWorkout);
  await tap('Options de la séance');
  expect(nodes('Modal')).toHaveLength(1);
  expect(button(fr.plateCalculator)).toBeUndefined();
  expect(button(fr.discard)).toBeDefined();
  await type(fr.workoutTitle, 'Dos et épaules');
  await type(fr.notes, 'Bonne séance');
  await tap(fr.close);
  expect(nodes('Modal')).toHaveLength(0);
  await tap(fr.finish);
  expect(nodes('Modal')).toHaveLength(1);
  expect(field(fr.summaryWorkoutTitle).props.value).toBe('Dos et épaules');
  expect(field(fr.summaryNotes).props.value).toBe('Bonne séance');
  expect(button(fr.summarySave)).toBeDefined();
  expect(root!.root.findByType(ActiveWorkout)).toBe(active);
});

it('offers active unfinished set actions and routine update toggle on routine-based sessions (P3-05)', async () => {
  const exercise = await services.training.createExercise({
    name: 'Bench Press',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps'],
    equipment: 'barbell',
    trackingType: 'WEIGHT_REPS',
    instructions: '',
    defaultRestSeconds: 90,
  });
  const routine = await services.routines.create('Push A');
  await services.routines.addExercise(routine.id, exercise.id);
  const initialSet = (await services.routines.detail(routine.id)).exercises[0]!
    .sets[0]!;
  await services.routines.updateSet(initialSet.id, { weightKg: 80, reps: 8 });

  const started = await services.workoutTemplates.startRoutine(routine.id);
  const item = (await services.training.state()).workoutExercises.find(
    (we) => we.workoutId === started.id,
  )!;
  const set1 = (await services.training.state()).sets.find(
    (s) => s.workoutExerciseId === item.id,
  )!;
  // Fill set1 with higher load (85 kg x 10) without completing it, plus add an empty set2 (reps = 0)
  await services.training.updateSet(set1.id, { weightKg: 85, reps: 10 });
  const set2 = await services.training.addSet(item.id);
  await services.training.updateSet(set2.id, { reps: 0 });

  await mount();
  await tap(fr.finish);

  // Active actions for filled (1) and empty (1) unfinished sets
  const completeFilledBtn = root!.root.findByProps({
    testID: 'summary-complete-filled',
  });
  await act(async () => completeFilledBtn.props.onPress());
  await settle();
  expect(summaryText('sets')).toBe('1');
  expect(summaryText('volume')).toBe('850 kg');

  const discardEmptyBtn = root!.root.findByProps({
    testID: 'summary-discard-empty',
  });
  await act(async () => discardEmptyBtn.props.onPress());
  await settle();
  expect(
    root!.root.findAllByProps({ testID: 'summary-unfinished' }),
  ).toHaveLength(0);

  // Toggle "Mettre à jour la routine" and save workout
  await tap(fr.updateRoutineLabel);
  await tap(fr.summarySave);

  const updatedRoutine = await services.routines.detail(routine.id);
  expect(updatedRoutine.exercises[0]?.sets).toHaveLength(1);
  expect(updatedRoutine.exercises[0]?.sets[0]).toMatchObject({
    weightKg: 85,
    reps: 10,
  });
});
