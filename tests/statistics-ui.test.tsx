import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import History from '../app/history';
import {
  WeeklyChart,
  computeChartScale,
} from '../src/features/statistics/WeeklyChart';
import { setup, exerciseInput } from './helpers/database';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
import { Card } from '../src/components/ui';
import { ExercisePicker } from '../src/features/training/ExercisePicker';
import { HistoryInsights } from '../src/features/history/HistoryInsights';
import { ProgressOverview } from '../src/features/progress/ProgressOverview';

it('creates an exercise with validated secondary muscles, deduplicates its primary and clears the optional draft', async () => {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <ExercisePicker
          exercises={[]}
          training={services.training}
          onAddMany={async () => {}}
          pending={false}
          run={async (action) => {
            await action();
            return true;
          }}
        />
      </QueryClientProvider>,
    );
  });
  await tap('Nouvel exercice');
  const input = (label: string) =>
    nodes('TextInput').find((n) => n.props.accessibilityLabel === label)!;
  for (const [label, value] of [
    [fr.exerciseName, 'New exercise'],
    [fr.muscle, ' Chest '],
    [fr.equipment, 'Barbell'],
    [fr.secondaryMuscles, 'x'.repeat(81)],
  ])
    await act(async () => input(label!).props.onChangeText(value));
  expect(button(fr.createExercise).props.disabled).toBe(true);
  expect(await services.repo.list('exercises')).toEqual([]);
  await act(async () =>
    input(fr.secondaryMuscles).props.onChangeText(
      'triceps, TRICEPS ; chest\n Épaules ; ',
    ),
  );
  await tap(fr.createExercise);
  const exercises = await services.repo.list('exercises');
  await tap(fr.closeExerciseDetails);
  expect(exercises).toHaveLength(1);
  expect(exercises[0]!.secondaryMuscles).toEqual(['triceps', 'épaules']);
  expect(input(fr.secondaryMuscles).props.value).toBe('');
  expect(
    await services.db.all(
      "SELECT * FROM sync_queue WHERE entity_type='exercises'",
    ),
  ).toHaveLength(1);
  await act(async () =>
    input(fr.exerciseName).props.onChangeText('No secondary'),
  );
  await tap(fr.createExercise);
  expect(
    (await services.repo.list('exercises')).find(
      (e) => e.name === 'No secondary',
    )!.secondaryMuscles,
  ).toEqual([]);
});

const muscleCards = () =>
  root!.root.findAllByType(Card).map((card) =>
    card
      .findAll((n) => String(n.type) === 'Text')
      .map((n) => renderedText(n))
      .join('\n'),
  );
const muscleCard = (name: string) => {
  const label =
    name === 'chest'
      ? usePreferences.getState().locale === 'fr'
        ? 'Pectoraux'
        : 'Chest'
      : name === 'triceps'
        ? 'Triceps'
        : name;
  return muscleCards().find((value) => value.split('\n')[0] === label)!;
};
it('shows primary/secondary/combined muscle work and partial volume offline without changing data', async () => {
  const press = await services.training.createExercise(exerciseInput);
  const bodyweight = await services.training.createExercise({
    ...exerciseInput,
    name: 'Extension',
    primaryMuscle: 'triceps',
    secondaryMuscles: ['chest', ' Chest ', 'triceps'],
    trackingType: 'BODYWEIGHT_REPS',
  });
  await session('2026-09-02', press.id);
  await session('2026-09-03', bodyweight.id);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await mount();
  await tap('Explorer les progrès');
  await tap(fr.muscleStatistics);
  expect(
    nodes('Text').filter((n) => renderedText(n) === fr.muscleStatistics),
  ).toHaveLength(1);
  expect(muscleCard('chest')).toContain(`${fr.muscleVolume}\u202f: 600 kg·rep`);
  expect(muscleCard('triceps')).toContain(`${fr.muscleVolume}\u202f: —`);
  await tap(fr.muscleSecondary);
  expect(muscleCard('chest')).toContain(`${fr.muscleVolume}\u202f: —`);
  expect(muscleCard('triceps')).toContain(
    `${fr.muscleVolume}\u202f: 600 kg·rep`,
  );
  await tap(fr.muscleCombined);
  // Default Combined mode weights secondary sets at 0.5x (P3-01)
  expect(muscleCard('chest')).toContain(`${fr.muscleSets}\u202f: 1,5`);
  expect(muscleCard('chest')).toContain(
    `${fr.muscleVolumeCoverage}\u202f: 1/1,5`,
  );
  expect(muscleCard('chest')).toContain(`${fr.muscleFrequency}\u202f: 2`);
  expect(text()).toContain(fr.muscleWeightHalfHint);
  // Toggle to 1x secondary weighting
  const weightFullBtn = root!.root.findByProps({ testID: 'muscle-weight-1' });
  await act(async () => weightFullBtn.props.onPress());
  await settle();
  expect(muscleCard('chest')).toContain(`${fr.muscleSets}\u202f: 2`);
  expect(muscleCard('chest')).toContain(
    `${fr.muscleVolumeCoverage}\u202f: 1/2`,
  );
  expect(muscleCard('chest')).toContain(`${fr.muscleFrequency}\u202f: 2`);
  await act(async () =>
    usePreferences.setState({ locale: 'en', weightUnit: 'lb' }),
  );
  expect(muscleCard('chest')).toContain(`${en.muscleVolume}: 1,322.77 lb·rep`);
  expect(muscleCard('chest')).not.toContain(`${en.muscleVolume} :`);
  expect(text()).toContain(en.muscleSecondaryRules);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('applies all muscle periods, preserves role selection and searches normalized muscle names', async () => {
  const exercise = await services.training.createExercise(exerciseInput);
  for (const day of ['2025-09-09', '2026-06-09', '2026-08-10', '2026-09-08'])
    await session(day, exercise.id);
  await mount();
  await tap('Explorer les progrès');
  await tap(fr.muscleStatistics);
  await tap(fr.muscleSecondary);
  for (const [period, count] of [
    ['7D', 1],
    ['30D', 2],
    ['3M', 3],
    ['1Y', 4],
  ] as const) {
    await tap(period);
    expect(button(period).props.accessibilityState.selected).toBe(true);
    expect(button(fr.muscleSecondary).props.accessibilityState.selected).toBe(
      true,
    );
    expect(muscleCard('triceps')).toContain(`${fr.muscleSets}\u202f: ${count}`);
  }
  const search = nodes('TextInput').find(
    (n) => n.props.accessibilityLabel === fr.muscleSearch,
  )!;
  await act(async () => search.props.onChangeText(' TRICEPS '));
  expect(muscleCards()).toHaveLength(1);
  await act(async () => search.props.onChangeText('absent'));
  expect(text()).toContain(fr.muscleEmpty);
});
it('paginates muscle lists and clamps the page after data corrections', async () => {
  const exercise = await services.training.createExercise({
    ...exerciseInput,
    secondaryMuscles: Array.from(
      { length: 25 },
      (_, i) => `muscle ${String(i).padStart(2, '0')}`,
    ),
  });
  await session('2026-09-08', exercise.id);
  await mount();
  await tap('Explorer les progrès');
  await tap(fr.muscleStatistics);
  await tap(fr.muscleSecondary);
  expect(muscleCards()).toHaveLength(12);
  await tap(fr.muscleNext);
  expect(muscleCards()).toHaveLength(12);
  await tap(fr.muscleNext);
  expect(muscleCards()).toHaveLength(1);
  expect(button(fr.muscleNext).props.disabled).toBe(true);
  await services.db.run(
    "UPDATE exercises SET payload=json_set(payload,'$.secondaryMuscles',json('[]')) WHERE id=?",
    [exercise.id],
  );
  await tap(fr.statsRefresh);
  expect(text()).toContain(fr.muscleEmpty);
  expect(button(fr.musclePrevious).props.disabled).toBe(true);
  await tap(fr.musclePrimary);
  expect(muscleCard('chest')).toBeDefined();
});
it('recovers muscle reads, labels stale results and updates civil periods on foreground without losing sessions', async () => {
  client.setDefaultOptions({
    queries: { ...client.getDefaultOptions().queries, retry: false },
  });
  const exercise = await services.training.createExercise(exerciseInput);
  await session('2026-09-05', exercise.id);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  const reader = vi
    .spyOn(services.training, 'state')
    .mockRejectedValueOnce(new Error('SQLITE_BUSY'));
  await mount();
  await tap('Explorer les progrès');
  await tap(fr.muscleStatistics);
  expect(text()).toContain(fr.statsReadFailed);
  await tap(fr.retry);
  expect(muscleCard('chest')).toBeDefined();
  reader.mockRejectedValueOnce(new Error('SQLITE_BUSY'));
  await tap(fr.statsRefresh);
  expect(text()).toContain(fr.statsReadFailed);
  expect(muscleCard('chest')).toBeDefined();
  await tap(fr.retry);
  vi.setSystemTime(new Date(2026, 8, 15, 18));
  await act(async () => native.subscribe.mock.calls.at(-1)![1]('active'));
  expect(text()).toContain(fr.muscleEmpty);
  await tap('30D');
  expect(muscleCard('chest')).toBeDefined();
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await tap('Explorer les progrès');
  await tap(fr.history);
  expect(native.remove).toHaveBeenCalled();
});

let services: Awaited<ReturnType<typeof setup>>;
let root: ReactTestRenderer | undefined;
let client: QueryClient;
const native = vi.hoisted(() => ({ subscribe: vi.fn(), remove: vi.fn() }));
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
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Modal: 'Modal',
  Pressable: 'Pressable',
  PanResponder: { create: () => ({ panHandlers: {} }) },
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
  Alert: { alert: vi.fn() },
  Share: { share: vi.fn() },
  AppState: { addEventListener: native.subscribe },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 8, 18));
  services = await setup();
  client = createLocalQueryClient();
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg' });
  onlineManager.setOnline(false);
  native.subscribe.mockReset();
  native.remove.mockReset();
  native.subscribe.mockReturnValue({ remove: native.remove });
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client.clear();
  services.close();
  onlineManager.setOnline(true);
  vi.useRealTimers();
  vi.restoreAllMocks();
});
async function settle() {
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
}
async function mount() {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <History />
      </QueryClientProvider>,
    );
  });
  await settle();
  await tap('Explorer les progrès');
  await tap(fr.workoutStatistics);
}
const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);
const button = (label: string, index = 0) =>
  nodes('Pressable').filter((n) => n.props.accessibilityLabel === label)[
    index
  ]!;
async function tap(label: string, index = 0) {
  expect(button(label, index)?.props.disabled).not.toBe(true);
  await act(async () => button(label, index).props.onPress());
  await settle();
}
const text = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');
async function session(day: string, exerciseId: string, weightKg = 60) {
  services.clock.value = `${day}T12:00:00.000Z`;
  const workout = await services.training.start('Statistics fixture');
  const item = await services.training.addExercise(workout.id, exerciseId);
  const set = (await services.training.state()).sets.find(
    (s) => s.workoutExerciseId === item.id,
  )!;
  await services.training.updateSet(set.id, { weightKg, reps: 10 });
  await services.training.completeSet(set.id, true);
  services.clock.value = `${day}T13:00:00.000Z`;
  await services.training.finish(workout.id);
  return { workout, set };
}
it('navigates all graph periods offline, shows exact values, converts units/language and writes no data', async () => {
  const exercise = await services.training.createExercise(exerciseInput);
  await session('2026-09-01', exercise.id);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await mount();
  expect(text()).toContain(`${fr.volume}\u202f: 600 kg·rep`);
  expect(text()).toContain(`${fr.statsEstimated1RM}\u202f: 80 kg`);
  expect(text()).toContain(`${fr.statsTrainingTime}\u202f: 60 min`);
  for (const period of ['3M', '6M', '1Y', 'ALL', '1M']) {
    await tap(period);
    expect(button(period).props.accessibilityState.selected).toBe(true);
  }
  await tap(fr.volume);
  expect(
    root!.root
      .findAllByType(WeeklyChart)[0]!
      .props.points.some((p: { value: number }) => p.value === 600),
  ).toBe(true);
  await act(async () =>
    usePreferences.setState({ locale: 'en', weightUnit: 'lb' }),
  );
  expect(text()).toContain(`${en.statsEstimated1RM}: 176.37 lb`);
  expect(text()).toContain(`${en.volume}: 1,322.77 lb·rep`);
  expect(text()).not.toContain(`${en.volume} :`);
  expect(text()).toContain(en.statsWeeklyChart);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('keeps exercise selection by identity, distinguishes unsupported metrics and filters the picker', async () => {
  const first = await services.training.createExercise(exerciseInput);
  const second = await services.training.createExercise({
    ...exerciseInput,
    name: 'Tractions',
    trackingType: 'BODYWEIGHT_REPS',
  });
  await session('2026-09-01', first.id);
  await session('2026-09-02', second.id);
  await mount();
  await tap('Tractions · Barre');
  expect(text()).toContain(`${fr.statsMaxWeight}\u202f: —`);
  expect(text()).toContain(`${fr.statsReps}\u202f: 10`);
  await tap(fr.statsMaxWeight);
  const chart = root!.root.findAllByType(WeeklyChart)[1]!;
  expect(
    chart.props.points.every((p: { value: number | null }) => p.value === null),
  ).toBe(true);
  const search = nodes('TextInput').find(
    (n) => n.props.accessibilityLabel === fr.statsFindExercise,
  )!;
  await act(async () => search.props.onChangeText('introuvable'));
  expect(text()).toContain(fr.statsNoMatch);
  expect(root!.root.findAllByType(WeeklyChart)[1]!.props.title).toContain(
    'Tractions',
  );
  await act(async () => search.props.onChangeText('test'));
  await tap('Test press · Barre');
  expect(text()).toContain(`${fr.statsMaxWeight}\u202f: 60 kg`);
});
it('offers retry on SQLite errors, refreshes corrected data and recomputes the streak on foreground', async () => {
  client.setDefaultOptions({
    queries: { ...client.getDefaultOptions().queries, retry: false },
  });
  const exercise = await services.training.createExercise(exerciseInput);
  const { set } = await session('2026-09-01', exercise.id);
  const state = vi
    .spyOn(services.training, 'state')
    .mockRejectedValueOnce(new Error('READ_FAILED'));
  await mount();
  expect(text()).toContain(fr.statsReadFailed);
  await tap(fr.retry);
  expect(text()).toContain(`${fr.volume}\u202f: 600 kg·rep`);
  await services.db.run(
    "UPDATE workout_sets SET payload=json_set(payload,'$.completedAt',null) WHERE id=?",
    [set.id],
  );
  await tap(fr.statsRefresh);
  expect(text()).toContain(`${fr.volume}\u202f: 0 kg·rep`);
  expect(text()).toContain(fr.statsNoExercises);
  expect(text()).toContain(`${fr.statsCurrentStreak}\u202f: 1`);
  vi.setSystemTime(new Date(2026, 8, 14, 18));
  await act(async () => native.subscribe.mock.calls.at(-1)![1]('active'));
  expect(text()).toContain(`${fr.statsCurrentStreak}\u202f: 0`);
  expect(state).toHaveBeenCalled();
  native.remove.mockClear();
  await tap('Explorer les progrès');
  await tap(fr.history);
  expect(native.remove).toHaveBeenCalled();
});
it('renders explicit empty states and paginates long graphs without changing their scale', async () => {
  await mount();
  expect(text()).toContain(fr.statsEmpty);
  expect(text()).toContain(fr.statsNoExercises);
  await tap('1Y');
  const firstChart = root!.root.findAllByType(WeeklyChart)[0]!;
  expect(firstChart.props.points.length).toBeGreaterThan(50);
  const labels = () =>
    nodes('View')
      .filter((n) => n.props.accessible && n.props.accessibilityLabel)
      .map((n) => n.props.accessibilityLabel as string);
  expect(labels()).toHaveLength(13);
  const latest = labels();
  await tap(fr.statsOlderWeeks);
  expect(labels()).toHaveLength(13);
  expect(labels()).not.toEqual(latest);
  await tap(fr.statsNewerWeeks);
  expect(labels()).toEqual(latest);
  expect(button(fr.statsNewerWeeks).props.disabled).toBe(true);
  await tap('3M');
  expect(labels().length).toBeGreaterThanOrEqual(13);
  expect(button(fr.statsOlderWeeks).props.disabled).toBe(true);
  await tap('ALL');
  expect(labels()).toHaveLength(1);
  expect(button(fr.statsOlderWeeks).props.disabled).toBe(true);
});

it('suspends the 60s statistics clock interval in background and resumes it on active', async () => {
  const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
  const clearIntervalSpy = vi.spyOn(globalThis, 'clearInterval');
  await mount();
  const initialStarts = setIntervalSpy.mock.calls.filter(
    (call) => call[1] === 60000,
  ).length;
  expect(initialStarts).toBeGreaterThanOrEqual(1);
  const clearsBefore = clearIntervalSpy.mock.calls.length;
  const listener = native.subscribe.mock.calls.at(-1)![1] as (
    state: string,
  ) => void;
  await act(async () => listener('background'));
  expect(clearIntervalSpy.mock.calls.length).toBeGreaterThan(clearsBefore);
  const startsBeforeActive = setIntervalSpy.mock.calls.filter(
    (call) => call[1] === 60000,
  ).length;
  await act(async () => listener('inactive'));
  expect(
    setIntervalSpy.mock.calls.filter((call) => call[1] === 60000).length,
  ).toBe(startsBeforeActive);
  await act(async () => listener('active'));
  expect(
    setIntervalSpy.mock.calls.filter((call) => call[1] === 60000).length,
  ).toBe(startsBeforeActive + 1);
});

it('renders a compact SVG WeeklyChart and WCAG-accessible MuscleMap chips with clear filter button', async () => {
  const press = await services.training.createExercise(exerciseInput);
  const bodyweight = await services.training.createExercise({
    ...exerciseInput,
    name: 'Extension',
    primaryMuscle: 'triceps',
    secondaryMuscles: ['chest'],
    trackingType: 'BODYWEIGHT_REPS',
  });
  await session('2026-09-02', press.id);
  await session('2026-09-03', bodyweight.id);
  await mount();

  // WeeklyChart renders compact Mineral SVG (< half screen height) with accessibility label
  const weeklySvgs = nodes('Svg').filter(
    (n) => n.props.testID === 'weekly-chart-svg',
  );
  expect(weeklySvgs.length).toBeGreaterThanOrEqual(1);
  expect(weeklySvgs[0]!.props.height).toBeLessThanOrEqual(140);
  expect(weeklySvgs[0]!.props.accessibilityLabel).toBeTruthy();

  // Switch to MuscleStatistics and verify MuscleMap WCAG accessibility
  await tap('Explorer les progrès');
  await tap(fr.muscleStatistics);

  const frontSvg = root!.root.find(
    (n) =>
      String(n.type) === 'Svg' && n.props.testID === 'muscle-map-svg-front',
  );
  const backSvg = root!.root.find(
    (n) => String(n.type) === 'Svg' && n.props.testID === 'muscle-map-svg-back',
  );
  expect(frontSvg.props.accessible).toBe(true);
  expect(frontSvg.props.accessibilityLabel).toContain('Pectoraux');
  expect(backSvg.props.accessible).toBe(true);
  expect(backSvg.props.accessibilityLabel).toContain('Triceps');

  // Accessible muscle chips have minHeight >= 44 and filter muscle cards
  const flattenStyle = (styleProp: unknown) => {
    const resolved =
      typeof styleProp === 'function'
        ? styleProp({ pressed: false })
        : styleProp;
    return Array.isArray(resolved)
      ? Object.assign({}, ...resolved)
      : (resolved as Record<string, unknown>);
  };
  const chestChip = root!.root.find(
    (n) =>
      String(n.type) === 'Pressable' && n.props.testID === 'muscle-chip-chest',
  );
  expect(chestChip.props.accessibilityRole).toBe('button');
  expect(flattenStyle(chestChip.props.style).minHeight).toBeGreaterThanOrEqual(
    44,
  );
  expect(chestChip.props.accessibilityState.selected).toBe(false);

  await act(async () => chestChip.props.onPress());
  await settle();
  expect(
    root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.testID === 'muscle-chip-chest',
    ).props.accessibilityState.selected,
  ).toBe(true);
  expect(muscleCards()).toHaveLength(1);
  expect(muscleCard('chest')).toBeDefined();

  // Clear filter button × resets search and restores both muscle cards
  const clearBtn = root!.root.find(
    (n) =>
      String(n.type) === 'Pressable' &&
      n.props.testID === 'muscle-map-clear-filter',
  );
  expect(flattenStyle(clearBtn.props.style).minHeight).toBeGreaterThanOrEqual(
    44,
  );
  await act(async () => clearBtn.props.onPress());
  await settle();
  expect(muscleCards()).toHaveLength(2);

  // P2-05: clearing search input directly syncs selectedMuscle back to null on MuscleMap
  await act(async () => chestChip.props.onPress());
  await settle();
  const search = nodes('TextInput').find(
    (n) => n.props.accessibilityLabel === fr.muscleSearch,
  )!;
  await act(async () => search.props.onChangeText(''));
  await settle();
  expect(
    root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.testID === 'muscle-chip-chest',
    ).props.accessibilityState.selected,
  ).toBe(false);
});

it('searches and displays French exercise labels in WorkoutStatistics and WorkoutRecords PRs (P1-03)', async () => {
  const bench = await services.training.createExercise({
    name: 'Barbell Bench Press',
    aliases: ['Développé couché barre'],
    source: 'GYMTRACK',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps'],
    equipment: 'barbell',
    trackingType: 'WEIGHT_REPS',
    instructions: '',
    defaultRestSeconds: 90,
  });
  const { workout } = await session('2026-09-02', bench.id, 80);
  await mount();

  // Displayed in FR (not canonical EN name) and searchable in FR without accents
  expect(text()).toContain('Développé couché barre');
  const search = nodes('TextInput').find(
    (n) => n.props.accessibilityLabel === fr.statsFindExercise,
  )!;
  await act(async () => search.props.onChangeText('developpe couche'));
  expect(text()).not.toContain(fr.statsNoMatch);
  expect(text()).toContain('Développé couché barre');

  // Non-provisional WorkoutRecords (History PRs) also displays FR exercise label
  const state = await services.training.state();
  await act(async () => root!.unmount());
  root = undefined;
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <HistoryInsights
          names={[]}
          records={state.performance.recordsByWorkoutId[workout.id] ?? []}
          exercises={state.exercises}
        />
      </QueryClientProvider>,
    );
  });
  await settle();
  expect(button(fr.personalRecords).props.accessibilityState.expanded).toBe(
    false,
  );
  expect(text()).not.toContain('Développé couché barre');
  await tap(fr.personalRecords);
  expect(button(fr.personalRecords).props.accessibilityState.expanded).toBe(
    true,
  );
  expect(text()).toContain('Développé couché barre');
  expect(text()).not.toContain('Barbell Bench Press');
  await act(async () =>
    root!.root.findByProps({ testID: 'sheet-close' }).props.onPress(),
  );
  expect(button(fr.personalRecords).props.accessibilityState.expanded).toBe(
    false,
  );
  expect(text()).not.toContain('Développé couché barre');
});

it('exposes direct Cime shortcuts for Strength & Volume and Muscle Map on ProgressOverview (P1-08)', async () => {
  const onOpenWorkoutStats = vi.fn();
  const onOpenMuscleStats = vi.fn();
  const overview = await services.healthProgress.buildProgressOverview({
    referenceDate: '2026-09-08',
    periodDays: 30,
  });
  const weeklyDigest =
    await services.healthProgress.buildWeeklyDigest('2026-09-08');
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <ProgressOverview
          locale="fr"
          overview={overview}
          weeklyDigest={weeklyDigest}
          foodGroupInsights={[]}
          reminderPrefs={{ enabled: false }}
          onOpenWorkoutStats={onOpenWorkoutStats}
          onOpenMuscleStats={onOpenMuscleStats}
        />
      </QueryClientProvider>,
    );
  });
  await settle();

  const strengthBtn = root!.root.findByProps({
    testID: 'progress-shortcut-workout-stats',
  });
  const muscleBtn = root!.root.findByProps({
    testID: 'progress-shortcut-muscle-stats',
  });
  await act(async () => strengthBtn.props.onPress());
  await act(async () => muscleBtn.props.onPress());
  expect(onOpenWorkoutStats).toHaveBeenCalledOnce();
  expect(onOpenMuscleStats).toHaveBeenCalledOnce();
});

it('renders 13 weeks on 3M, tappable bars with selected callout, and smart zoomed scale for tight progressions (P2-06)', async () => {
  const tightPoints = Array.from({ length: 13 }, (_, idx) => {
    const day = String(idx + 1).padStart(2, '0');
    return {
      start: `2026-06-${day}`,
      end: `2026-06-${day}`,
      value: idx < 3 ? 80 + idx * 2.5 : 85,
    };
  });

  // Smart scale zooms tightly clustered progressions (+2.5 kg clearly visible)
  const autoScale = computeChartScale(tightPoints);
  expect(autoScale.canZoom).toBe(true);
  expect(autoScale.zoomed).toBe(true);
  expect(autoScale.domainMin).toBeGreaterThan(70);
  expect(autoScale.domainMin).toBeLessThan(80);
  expect(autoScale.domainMax).toBe(85);

  const zeroScale = computeChartScale(tightPoints, false);
  expect(zeroScale.zoomed).toBe(false);
  expect(zeroScale.domainMin).toBe(0);

  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <WeeklyChart
          title="1RM estimé"
          points={tightPoints}
          format={(v) => (v === null ? '—' : `${v} kg`)}
        />
      </QueryClientProvider>,
    );
  });
  await settle();

  // All 13 weeks visible on page 1 without truncating week 1
  const bars = nodes('Pressable').filter(
    (n) =>
      typeof n.props.testID === 'string' &&
      n.props.testID.startsWith('weekly-chart-bar-'),
  );
  expect(bars).toHaveLength(13);
  expect(button(fr.statsOlderWeeks).props.disabled).toBe(true);

  // Tapping week 2 updates the selected callout with exact value (82.5 kg)
  const week2Bar = root!.root.findByProps({
    testID: 'weekly-chart-bar-2026-06-02',
  });
  await act(async () => week2Bar.props.onPress());
  await settle();
  const callout = root!.root.findByProps({ testID: 'weekly-chart-selected' });
  expect(renderedText(callout)).toContain('82.5 kg');

  // Toggle between smart zoomed scale and 0-based scale
  const scaleToggle = root!.root.findByProps({
    testID: 'weekly-chart-scale-toggle',
  });
  expect(scaleToggle.props.accessibilityState.selected).toBe(true);
  expect(
    renderedText(root!.root.findByProps({ testID: 'weekly-chart-range' })),
  ).toContain('→ 85 kg');
  await act(async () => scaleToggle.props.onPress());
  await settle();
  expect(
    root!.root.findByProps({ testID: 'weekly-chart-scale-toggle' }).props
      .accessibilityState.selected,
  ).toBe(false);
  expect(
    renderedText(root!.root.findByProps({ testID: 'weekly-chart-range' })),
  ).toBe('85 kg');
});
