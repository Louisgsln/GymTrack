import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setup, exerciseInput } from './helpers/database';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
import History from '../app/history';
import type { Exercise } from '../src/types/entities';
import { DomainError } from '../src/utils/errors';

let services: Awaited<ReturnType<typeof setup>>;
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
let root: ReactTestRenderer | undefined;
let client: QueryClient;
const nativeShare = vi.hoisted(() => vi.fn());
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('expo-router', () => ({ router: { navigate: vi.fn() } }));
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (value: unknown) => value },
  useColorScheme: () => 'dark',
  Alert: { alert: vi.fn() },
  Share: {
    share: nativeShare,
    dismissedAction: 'dismissedAction',
    sharedAction: 'sharedAction',
  },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 8, 8, 12));
  services = await setup();
  nativeShare.mockReset();
  nativeShare.mockResolvedValue({ action: 'dismissedAction' });
  client = createLocalQueryClient();
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg', effort: 'RPE' });
  onlineManager.setOnline(false);
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client.clear();
  onlineManager.setOnline(true);
  services.close();
  vi.useRealTimers();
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
        <History />
      </QueryClientProvider>,
    );
  });
  await settle();
}
const button = (label: string) =>
  root!.root.findAll(
    (n) =>
      String(n.type) === 'Pressable' && n.props.accessibilityLabel === label,
  )[0]!;
async function tap(label: string) {
  expect(button(label)?.props.disabled).not.toBe(true);
  await act(async () => button(label).props.onPress());
  await settle();
}
const text = () =>
  root!.root
    .findAll((n) => String(n.type) === 'Text')
    .map((n) => renderedText(n))
    .join('\n');

const preview = () =>
  root!.root.findAll(
    (n) =>
      String(n.type) === 'TextInput' &&
      n.props.accessibilityLabel === fr.workoutShareContent,
  )[0]?.props.value as string | undefined;
async function shareFixture() {
  const workout = await services.training.start('Review this workout');
  await services.training.editWorkout(workout.id, { notes: 'Private details' });
  const exercise = await services.training.createExercise(exerciseInput);
  const item = await services.training.addExercise(workout.id, exercise.id);
  const set = (await services.training.state()).sets[0]!;
  await services.training.updateSet(set.id, { weightKg: 50, reps: 8 });
  await services.training.completeSet(set.id, true);
  await services.training.finish(workout.id);
  return { workout, item, set };
}
it('requires review, makes notes/loads explicit choices and shares exactly the displayed snapshot without changing privacy or outbox', async () => {
  const { workout } = await shareFixture();
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await mount();
  await tap(fr.details);
  await tap(fr.shareWorkout);
  expect(nativeShare).not.toHaveBeenCalled();
  expect(preview()).not.toContain('Private details');
  expect(preview()).not.toContain('50 kg');
  await tap(fr.shareIncludeNotes);
  expect(preview()).toContain('Private details');
  expect(preview()).not.toContain('50 kg');
  await tap(fr.shareIncludeLoads);
  expect(preview()).toContain('50 kg');
  const reviewed = preview();
  await tap(fr.shareSystem);
  expect(nativeShare).toHaveBeenCalledWith({
    title: 'Review this workout',
    message: reviewed,
  });
  expect(text()).toContain(fr.workoutShareDismissed);
  expect((await services.repo.get('workouts', workout.id)).privacy).toBe(
    'PRIVATE',
  );
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await tap(fr.closeWorkoutShare);
  await tap(fr.shareWorkout);
  expect(preview()).not.toContain('Private details');
  expect(preview()).not.toContain('50 kg');
});
it('blocks duplicate native shares, handles errors and retry, and sends the reviewed text even if source data changes', async () => {
  const { workout } = await shareFixture();
  await mount();
  await tap(fr.details);
  await tap(fr.shareWorkout);
  const reviewed = preview();
  await services.db.transaction(async (tx) => {
    const original = await services.repo.get('workouts', workout.id, tx);
    await services.repo.save(
      'workouts',
      { ...original, title: 'Changed after review' },
      tx,
    );
  });
  let reject: (error: Error) => void = () => {};
  nativeShare.mockImplementationOnce(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  const press = button(fr.shareSystem).props.onPress as () => void;
  await act(async () => {
    press();
    press();
  });
  expect(nativeShare).toHaveBeenCalledTimes(1);
  expect(nativeShare.mock.calls[0]?.[0].message).toBe(reviewed);
  expect(button(fr.closeWorkoutShare).props.disabled).toBe(true);
  expect(button(fr.shareIncludeNotes).props.disabled).toBe(true);
  const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await act(async () => reject(new Error('Private details from OS')));
  await settle();
  expect(text()).toContain(fr.workoutShareFailed);
  expect(log.mock.calls.flat().join(' ')).not.toContain('Private details');
  nativeShare.mockResolvedValueOnce({ action: 'sharedAction' });
  await tap(fr.shareSystem);
  expect(nativeShare).toHaveBeenCalledTimes(2);
  expect(nativeShare.mock.calls[1]?.[0].message).toBe(reviewed);
  expect(text()).not.toContain(fr.workoutShareFailed);
  expect(text()).not.toContain(fr.workoutShareDismissed);
  await tap(fr.closeWorkoutShare);
  await tap(fr.shareWorkout);
  expect(preview()).toContain('Changed after review');
});
it('never offers stale text after options change or read failure, and recovers through retry', async () => {
  await shareFixture();
  await mount();
  await tap(fr.details);
  const realExport = services.workoutSharing.export.bind(
    services.workoutSharing,
  );
  const exporter = vi
    .spyOn(services.workoutSharing, 'export')
    .mockRejectedValueOnce(new Error('SQLITE_BUSY'));
  await tap(fr.shareWorkout);
  expect(preview()).toBeUndefined();
  expect(button(fr.shareSystem)).toBeUndefined();
  await tap(fr.retry);
  expect(preview()).toBeDefined();
  let resolveOld: (value: {
    title: string;
    message: string;
  }) => void = () => {};
  exporter.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
  );
  await tap(fr.shareIncludeNotes);
  expect(preview()).toBeUndefined();
  expect(button(fr.shareSystem)).toBeUndefined();
  exporter.mockImplementation(realExport);
  await tap(fr.shareIncludeNotes);
  const current = preview();
  expect(current).not.toContain('Private details');
  await act(async () =>
    resolveOld({ title: 'Stale', message: 'Private stale payload' }),
  );
  await settle();
  expect(preview()).toBe(current);
  exporter.mockRejectedValueOnce(new DomainError('SHARE_TOO_LARGE'));
  await tap(fr.shareIncludeNotes);
  expect(text()).toContain(fr.workoutShareTooLarge);
  expect(button(fr.shareSystem)).toBeUndefined();
  expect(nativeShare).not.toHaveBeenCalled();
  await tap(fr.shareIncludeNotes);
  expect(preview()).toBeDefined();
});
async function type(label: string, value: string) {
  await act(async () =>
    root!.root
      .find(
        (n) =>
          String(n.type) === 'TextInput' &&
          n.props.accessibilityLabel === label,
      )
      .props.onChangeText(value),
  );
  await settle();
}
const dayButton = (day: string) =>
  root!.root.find(
    (n) =>
      String(n.type) === 'Pressable' && n.props.testID === `history-day-${day}`,
  );
async function dayTap(day: string) {
  await act(async () => dayButton(day).props.onPress());
  await settle();
}
async function session(
  title: string,
  year: number,
  month: number,
  day: number,
) {
  services.clock.value = new Date(year, month - 1, day, 12).toISOString();
  const workout = await services.training.start(title);
  await services.training.finish(workout.id);
  return workout;
}
async function applyRange(start: string, end: string) {
  await tap(fr.historyCustom);
  await type(fr.historyFrom, start);
  await type(fr.historyTo, end);
  await tap(fr.applyDateRange);
}

it('filters week/month/year offline, navigates periods and resets pagination after narrowing a list', async () => {
  for (let i = 0; i < 21; i++) await session(`September ${i}`, 2026, 9, 8);
  await session('August session', 2026, 8, 31);
  await session('Old year', 2025, 12, 31);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await mount();
  expect(text()).toContain('23 séance(s)');
  await tap(fr.next);
  expect(text()).toContain('Page 2 / 2');
  await tap(fr.historyWeek);
  expect(button(fr.historyWeek).props.accessibilityState.selected).toBe(true);
  expect(text()).toContain('21 séance(s)');
  expect(text()).toContain('Page 1 / 2');
  await tap(fr.previousPeriod);
  expect(text()).toContain('August session');
  expect(text()).not.toContain('September 0');
  await tap(fr.currentPeriod);
  expect(text()).toContain('21 séance(s)');
  await tap(fr.historyMonth);
  await tap(fr.previousPeriod);
  expect(text()).toContain('1 séance(s)');
  await tap(fr.historyYear);
  expect(text()).toContain('22 séance(s)');
  await tap(fr.previousPeriod);
  expect(text()).toContain('Old year');
  await tap(fr.nextPeriod);
  expect(text()).toContain('22 séance(s)');
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('shares inclusive custom filters between calendar/list, validates dates, selects and clears days', async () => {
  await session('First', 2026, 8, 31);
  await session('Second', 2026, 9, 1);
  await session('Third', 2026, 9, 1);
  await session('Outside', 2026, 9, 2);
  await mount();
  await applyRange('2026-08-31', '2026-09-01');
  expect(text()).toContain('3 séance(s)');
  expect(text()).not.toContain('Outside');
  await type(fr.historyFrom, '2026-02-30');
  expect(button(fr.applyDateRange).props.disabled).toBe(true);
  expect(text()).toContain(fr.invalidDateRange);
  expect(text()).toContain('3 séance(s)');
  await type(fr.historyFrom, '2026-09-03');
  expect(button(fr.applyDateRange).props.disabled).toBe(true);
  await type(fr.historyFrom, '2026-08-31');
  await tap(fr.historyCalendar);
  expect(dayButton('2026-08-31').props.accessibilityLabel).toContain(
    '1 séance(s)',
  );
  expect(dayButton('2026-09-01').props.accessibilityLabel).toContain(
    '2 séance(s)',
  );
  expect(dayButton('2026-09-02').props.disabled).toBe(true);
  expect(button(fr.previousMonth).props.disabled).toBe(true);
  await tap(fr.nextMonth);
  expect(button(fr.nextMonth).props.disabled).toBe(true);
  await dayTap('2026-09-01');
  expect(dayButton('2026-09-01').props.accessibilityState.selected).toBe(true);
  expect(text()).toContain('2 séance(s)');
  expect(text()).not.toContain('\nFirst\n');
  await tap(fr.historyList);
  expect(text()).toContain('2 séance(s)');
  await tap(fr.clearHistoryDay);
  expect(text()).toContain('3 séance(s)');
  await tap(fr.historyCalendar);
  await dayTap('2026-09-01');
  await dayTap('2026-09-01');
  expect(text()).toContain('3 séance(s)');
  await tap(fr.historyAll);
  await dayTap('2026-09-03');
  expect(text()).toContain(fr.noHistoryResults);
});
it('recovers from a failed initial read and refreshes a finished workout while preserving filters without writing on navigation', async () => {
  await session('Saved', 2026, 9, 8);
  client.setDefaultOptions({
    queries: { ...client.getDefaultOptions().queries, retry: false },
  });
  vi.spyOn(services.training, 'state').mockRejectedValueOnce(
    new Error('SQLITE_BUSY'),
  );
  await mount();
  expect(text()).toContain(fr.error);
  await tap(fr.retry);
  expect(text()).toContain('Saved');
  await tap(fr.historyMonth);
  await session('Newly finished', 2026, 9, 9);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await act(async () => {
    await client.invalidateQueries();
  });
  await settle();
  expect(text()).toContain('Newly finished');
  expect(text()).toContain('2 séance(s)');
  await act(async () => usePreferences.setState({ locale: 'en' }));
  expect(text()).toContain('2 workout(s)');
  await tap(en.historyCalendar);
  expect(dayButton('2026-09-09').props.accessibilityLabel).toContain(
    'Wednesday, September 9, 2026',
  );
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('shows a genuine empty state and clamps a stale page when refreshed data shrinks', async () => {
  await mount();
  expect(text()).toContain(fr.emptyHistory);
  for (let i = 0; i < 21; i++) await session(`Session ${i}`, 2026, 9, 8);
  await act(async () => {
    await client.invalidateQueries();
  });
  await settle();
  await tap(fr.next);
  const data = await services.training.state();
  await act(async () => {
    client.setQueryData(['training'], {
      ...data,
      history: data.history.slice(0, 1),
    });
  });
  await settle();
  expect(text()).toContain(data.history[0]!.title);
  expect(text()).not.toContain('Page 2');
});
it('renders duration, distance, assistance and bodyweight details in order, keeps RPE/RIR and converts kg/lb without writes', async () => {
  const workout = await services.training.start('All tracking');
  for (const type of [
    'DURATION',
    'DISTANCE',
    'DISTANCE_DURATION',
    'WEIGHT_DURATION',
    'ASSISTED_BODYWEIGHT',
    'BODYWEIGHT_REPS',
    'WEIGHT_REPS',
  ] as Exercise['trackingType'][]) {
    const exercise = await services.training.createExercise({
      ...exerciseInput,
      name: type,
      trackingType: type,
    });
    const item = await services.training.addExercise(workout.id, exercise.id);
    const set = (await services.training.state()).sets.find(
      (s) => s.workoutExerciseId === item.id,
    )!;
    await services.training.updateSet(set.id, {
      weightKg: 10,
      reps: 8,
      durationSeconds: 90,
      distanceMeters: 400,
      rpe: 8.5,
      rir: 2,
    });
    await services.training.completeSet(set.id, true);
  }
  await services.training.finish(workout.id);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await mount();
  await tap(fr.details);
  expect(text()).toContain(`${fr.durationSeconds} : 90`);
  expect(text()).toContain(`${fr.distanceMeters} : 400`);
  expect(text()).toContain(`${fr.assistance} 10 kg`);
  expect(text()).toContain('RPE 8,5 · RIR 2');
  const setLines = root!.root
    .findAll((n) => String(n.type) === 'Text')
    .map((n) => renderedText(n))
    .filter((line) => line.startsWith(`${fr.set} 1 ·`));
  expect(setLines).toHaveLength(7);
  expect(setLines[0]).not.toContain('kg');
  expect(setLines[0]).not.toContain(fr.reps);
  expect(setLines[5]).not.toContain('kg');
  expect(setLines[5]).toContain(`8 ${fr.reps}`);
  await act(async () => usePreferences.setState({ weightUnit: 'lb' }));
  expect(text()).toContain(`${fr.assistance} 22,05 lb`);
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});

it('ensures calendar day cells reach minHeight >= 44 and supports 1-tap Today / 7d / 30d quick date shortcuts', async () => {
  // System date in beforeEach is 2026-09-08
  await session('Today workout', 2026, 9, 8);
  await session('Five days ago', 2026, 9, 3);
  await session('Twenty days ago', 2026, 8, 19);
  await session('Older than 30d', 2026, 7, 25);
  await mount();

  expect(text()).toContain('4 séance(s)');

  // Quick shortcut: Aujourd’hui
  const todayBtn = button(fr.historyQuickToday);
  expect(todayBtn).toBeDefined();
  await tap(fr.historyQuickToday);
  expect(button(fr.historyQuickToday).props.accessibilityState.selected).toBe(
    true,
  );
  expect(text()).toContain('1 séance(s)');
  expect(text()).toContain('Today workout');
  expect(text()).not.toContain('Five days ago');

  // Quick shortcut: 7 j
  await tap(fr.historyQuick7d);
  expect(button(fr.historyQuick7d).props.accessibilityState.selected).toBe(
    true,
  );
  expect(text()).toContain('2 séance(s)');
  expect(text()).toContain('Five days ago');
  expect(text()).not.toContain('Twenty days ago');

  // Quick shortcut: 30 j
  await tap(fr.historyQuick30d);
  expect(button(fr.historyQuick30d).props.accessibilityState.selected).toBe(
    true,
  );
  expect(text()).toContain('3 séance(s)');
  expect(text()).toContain('Twenty days ago');
  expect(text()).not.toContain('Older than 30d');

  // Calendar day cells reach WCAG minHeight >= 44
  await tap(fr.historyCalendar);
  const cell = dayButton('2026-09-08');
  const cellStyle =
    typeof cell.props.style === 'function'
      ? cell.props.style({ pressed: false })
      : cell.props.style;
  expect(cellStyle.minHeight).toBeGreaterThanOrEqual(44);

  // English labels for quick shortcuts
  await act(async () => usePreferences.setState({ locale: 'en' }));
  await settle();
  expect(button(en.historyQuickToday)).toBeDefined();
  expect(button(en.historyQuick7d)).toBeDefined();
  expect(button(en.historyQuick30d)).toBeDefined();
});
