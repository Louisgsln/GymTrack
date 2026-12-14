import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { router } from 'expo-router';
import { setup, exerciseInput } from './helpers/database';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
import { tMineral } from '../src/i18n/mineralCopy';
import History from '../app/history';
import { HistoryScreen } from '../src/features/history/HistoryScreen';
import { buildStatistics } from '../src/features/statistics/model';
import type { Exercise } from '../src/types/entities';
import { DomainError } from '../src/utils/errors';

let services: Awaited<ReturnType<typeof setup>>;
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
let root: ReactTestRenderer | undefined;
let client: QueryClient;
const nativeShare = vi.hoisted(() => vi.fn());
const backListener = vi.hoisted(() => vi.fn(() => ({ remove: vi.fn() })));
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('expo-router', () => ({
  router: {
    navigate: vi.fn(),
    canGoBack: vi.fn(() => true),
    back: vi.fn(),
    replace: vi.fn(),
  },
}));
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  BackHandler: { addEventListener: backListener },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  Modal: 'Modal',
  Image: 'Image',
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
it('releases the Android back button when the progress tab loses focus', async () => {
  const tree = (isFocused: boolean) => (
    <QueryClientProvider client={client}>
      <HistoryScreen
        initialView="PROGRESS"
        progressTab="ACTIVITY"
        isFocused={isFocused}
      />
    </QueryClientProvider>
  );
  backListener.mockClear();
  await act(async () => {
    root = create(tree(true));
  });
  const listener = backListener.mock.results.at(-1)?.value;
  expect(listener).toBeDefined();
  await act(async () => {
    root!.update(tree(false));
  });
  expect(listener.remove).toHaveBeenCalledOnce();
  await act(async () => {
    root!.update(tree(true));
  });
  expect(backListener).toHaveBeenCalledTimes(2);
});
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
async function shareFixture(seconds = 0) {
  const workout = await services.training.start('Review this workout');
  await services.training.editWorkout(workout.id, { notes: 'Private details' });
  const exercise = await services.training.createExercise(exerciseInput);
  const item = await services.training.addExercise(workout.id, exercise.id);
  const set = (await services.training.state()).sets[0]!;
  await services.training.updateSet(set.id, { weightKg: 50, reps: 8 });
  await services.training.completeSet(set.id, true);
  services.clock.value = new Date(
    Date.parse(workout.startedAt) + seconds * 1000,
  ).toISOString();
  await services.training.finish(workout.id);
  return { workout, item, set };
}
it('keeps elapsed time, completed sets and volume consistent across card expansion', async () => {
  await shareFixture(3723);
  await mount();
  expect(text()).toContain('1 h 02');
  expect(text()).toContain('1 série');
  expect(text()).toContain('400 kg');
  expect(text()).not.toContain('Private details');
  expect(button(fr.details).props.accessibilityState.expanded).toBe(false);
  await tap(fr.details);
  expect(button(fr.close).props.accessibilityState.expanded).toBe(true);
  const metric = (testID: string) =>
    renderedText(root!.root.findByProps({ testID }));
  expect(metric('summary-duration')).toBe('01:02:03');
  expect(metric('summary-sets')).toBe('1');
  expect(metric('summary-volume')).toBe('400 kg');
  expect(text()).toContain('Private details');
  await tap(fr.close);
  expect(text()).not.toContain('Private details');
  expect(text()).toContain('400 kg');
});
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
const dayButton = (day: string, grid: 'history' | 'calendar' = 'history') =>
  root!.root.find(
    (n) =>
      String(n.type) === 'Pressable' && n.props.testID === `${grid}-day-${day}`,
  );
async function dayTap(day: string, grid: 'history' | 'calendar' = 'history') {
  const cell = dayButton(day, grid);
  expect(cell.props.disabled).not.toBe(true);
  await act(async () => cell.props.onPress());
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
async function choosePeriod(label: string) {
  await tap(fr.historyPeriod);
  await tap(label);
  expect(button(fr.historyWeek)).toBeUndefined();
}
async function expectSelectedPeriod(label: string) {
  await tap(fr.historyPeriod);
  expect(button(label).props.accessibilityState.selected).toBe(true);
  await tap(fr.close);
}
async function openCustomDates() {
  await tap(fr.historyPeriod);
  await tap(fr.historyCustom);
}
async function applyRange(start: string, end: string) {
  await openCustomDates();
  await tap(fr.historyFrom);
  await dayTap(start, 'calendar');
  expect(button(fr.historyTo).props.accessibilityState.selected).toBe(true);
  await dayTap(end, 'calendar');
  await tap(fr.applyDateRange);
  expect(button(fr.applyDateRange)).toBeUndefined();
}

it('returns from the history header to its caller, or to training when opened directly', async () => {
  await mount();
  const back = tMineral('fr', 'mineral.common.back');
  await tap(back);
  expect(router.back).toHaveBeenCalledOnce();
  expect(router.replace).not.toHaveBeenCalled();
  vi.mocked(router.canGoBack).mockReturnValueOnce(false);
  await tap(back);
  expect(router.replace).toHaveBeenCalledWith('/train');
  expect(router.back).toHaveBeenCalledOnce();
});

it('keeps filters in a sheet and discards unconfirmed date changes', async () => {
  await session('Visible workout', 2026, 9, 8);
  await session('Older workout', 2026, 8, 24);
  await mount();
  expect(button(fr.historyPeriod).props.testID).toBe('history-period');
  expect(button(fr.historyWeek)).toBeUndefined();
  expect(button(fr.historyQuickToday)).toBeUndefined();
  expect(button(fr.historyCustom)).toBeUndefined();
  expect(text()).not.toContain(fr.historyDateHelp);
  await applyRange('2026-09-08', '2026-09-08');
  expect(text()).toContain('Visible workout');
  expect(text()).not.toContain('Older workout');
  await openCustomDates();
  await tap(fr.historyFrom);
  await dayTap('2026-09-03', 'calendar');
  await dayTap('2026-09-05', 'calendar');
  expect(button(fr.applyDateRange).props.disabled).not.toBe(true);
  await tap(fr.close);
  expect(button(fr.applyDateRange)).toBeUndefined();
  expect(text()).toContain('Visible workout');
  expect(text()).not.toContain('Older workout');
  await openCustomDates();
  expect(
    dayButton('2026-09-08', 'calendar').props.accessibilityState.selected,
  ).toBe(true);
  await tap(fr.applyDateRange);
  expect(text()).toContain('Visible workout');
});

it('filters week/month/year offline, navigates periods and resets pagination after narrowing a list', async () => {
  for (let i = 0; i < 21; i++) await session(`September ${i}`, 2026, 9, 8);
  await session('August session', 2026, 8, 31);
  await session('Old year', 2025, 12, 31);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await mount();
  expect(text()).toContain('23 séances');
  await tap(fr.next);
  expect(text()).toContain('Page 2 / 2');
  await choosePeriod(fr.historyWeek);
  await expectSelectedPeriod(fr.historyWeek);
  expect(text()).toContain('21 séances');
  expect(text()).toContain('Page 1 / 2');
  await tap(fr.previousPeriod);
  expect(text()).toContain('August session');
  expect(text()).not.toContain('September 0');
  await tap(fr.currentPeriod);
  expect(text()).toContain('21 séances');
  await choosePeriod(fr.historyMonth);
  await tap(fr.previousPeriod);
  expect(text()).toContain('1 séance');
  await choosePeriod(fr.historyYear);
  expect(text()).toContain('22 séances');
  await tap(fr.previousPeriod);
  expect(text()).toContain('Old year');
  await tap(fr.nextPeriod);
  expect(text()).toContain('22 séances');
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('shares inclusive custom filters between calendar/list, validates dates, selects and clears days', async () => {
  await session('First', 2026, 8, 31);
  await session('Second', 2026, 9, 1);
  await session('Third', 2026, 9, 1);
  await session('Outside', 2026, 9, 2);
  await mount();
  await applyRange('2026-08-31', '2026-09-01');
  expect(text()).toContain('3 séances');
  expect(text()).not.toContain('Outside');
  await openCustomDates();
  await tap(fr.historyTo);
  await tap(fr.previousMonth);
  await dayTap('2026-08-30', 'calendar');
  expect(button(fr.applyDateRange).props.disabled).toBe(true);
  expect(text()).toContain(fr.invalidDateRange);
  expect(text()).toContain('3 séances');
  await dayTap('2026-09-01', 'calendar');
  expect(button(fr.applyDateRange).props.disabled).toBe(false);
  expect(text()).not.toContain(fr.invalidDateRange);
  await tap(fr.applyDateRange);
  await tap(fr.historyCalendar);
  expect(dayButton('2026-08-31').props.accessibilityLabel).toContain(
    '1 séance',
  );
  expect(dayButton('2026-09-01').props.accessibilityLabel).toContain(
    '2 séances',
  );
  expect(dayButton('2026-09-02').props.disabled).toBe(true);
  expect(button(fr.previousMonth).props.disabled).toBe(true);
  await tap(fr.nextMonth);
  expect(button(fr.nextMonth).props.disabled).toBe(true);
  await dayTap('2026-09-01');
  expect(dayButton('2026-09-01').props.accessibilityState.selected).toBe(true);
  expect(text()).toContain('2 séances');
  expect(text()).not.toContain('\nFirst\n');
  await tap(fr.historyList);
  expect(text()).toContain('2 séances');
  await tap(fr.clearHistoryDay);
  expect(text()).toContain('3 séances');
  await tap(fr.historyCalendar);
  await dayTap('2026-09-01');
  await dayTap('2026-09-01');
  expect(text()).toContain('3 séances');
  await choosePeriod(fr.historyAll);
  await dayTap('2026-09-03');
  expect(text()).toContain(fr.noHistoryResults);
  expect(text()).not.toContain(fr.emptyHistory);
  await tap(fr.historyAll);
  expect(text()).toContain('4 séances');
  expect(button(fr.clearHistoryDay)).toBeUndefined();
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
  await choosePeriod(fr.historyMonth);
  await session('Newly finished', 2026, 9, 9);
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await act(async () => {
    await client.invalidateQueries();
  });
  await settle();
  expect(text()).toContain('Newly finished');
  expect(text()).toContain('2 séances');
  await act(async () => usePreferences.setState({ locale: 'en' }));
  expect(text()).toContain('2 workouts');
  await tap(en.historyCalendar);
  expect(dayButton('2026-09-09').props.accessibilityLabel).toContain(
    'Wednesday, September 9, 2026',
  );
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('links to training when empty and lets the user resume without creating another session', async () => {
  await mount();
  await tap('Aller à l’entraînement');
  expect(router.navigate).toHaveBeenLastCalledWith('/train');
  expect((await services.training.state()).active).toBeNull();
  const active = await services.training.start('In progress');
  await act(async () => {
    await client.invalidateQueries();
  });
  await settle();
  expect(button('Aller à l’entraînement')).toBeUndefined();
  vi.mocked(router.navigate).mockClear();
  await tap(fr.resume);
  expect(router.navigate).toHaveBeenCalledWith('/train');
  expect((await services.training.state()).active?.id).toBe(active.id);
});
it('shows a genuine empty state and clamps a stale page when refreshed data shrinks', async () => {
  await mount();
  expect(text()).toContain(fr.emptyHistory);
  expect(text()).not.toContain('0 séance');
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

it('keeps calendar targets at least 44 points high and applies Today / 7d / 30d from the filter sheet', async () => {
  // System date in beforeEach is 2026-09-08
  await session('Today workout', 2026, 9, 8);
  await session('Five days ago', 2026, 9, 3);
  await session('Twenty days ago', 2026, 8, 19);
  await session('Older than 30d', 2026, 7, 25);
  await mount();

  expect(text()).toContain('4 séances');
  expect(text().match(/Septembre 2026/g)).toHaveLength(1);
  expect(text()).toContain('Août 2026');
  expect(text()).toContain('Juillet 2026');

  // Quick shortcut: Aujourd’hui
  await choosePeriod(fr.historyQuickToday);
  await expectSelectedPeriod(fr.historyQuickToday);
  expect(text()).toContain('1 séance');
  expect(text()).toContain('Today workout');
  expect(text()).not.toContain('Five days ago');

  // Quick shortcut: 7 j
  await choosePeriod(fr.historyQuick7d);
  await expectSelectedPeriod(fr.historyQuick7d);
  expect(text()).toContain('2 séances');
  expect(text()).toContain('Five days ago');
  expect(text()).not.toContain('Twenty days ago');

  // Quick shortcut: 30 j
  await choosePeriod(fr.historyQuick30d);
  await expectSelectedPeriod(fr.historyQuick30d);
  expect(text()).toContain('3 séances');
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
  await tap(en.historyPeriod);
  expect(button(en.historyQuickToday)).toBeDefined();
  expect(button(en.historyQuick7d)).toBeDefined();
  expect(button(en.historyQuick30d)).toBeDefined();
});

it('edits a finished workout inline to fix an 800 kg typo, updates duration/sets, recalculates PRs & stats and invalidates queries', async () => {
  const bench = await services.training.createExercise({
    ...exerciseInput,
    name: 'Bench Press',
  });

  // Session 1: baseline 75 kg x 8
  services.clock.value = new Date(2026, 8, 7, 10, 0).toISOString();
  const w1 = await services.training.start('Séance référence');
  const item1 = await services.training.addExercise(w1.id, bench.id);
  const set1 = (await services.training.state()).sets.find(
    (s) => s.workoutExerciseId === item1.id,
  )!;
  await services.training.updateSet(set1.id, { weightKg: 75, reps: 8 });
  await services.training.completeSet(set1.id, true);
  services.clock.value = new Date(2026, 8, 7, 10, 45).toISOString();
  await services.training.finish(w1.id);

  // Session 2: 800 kg typo + extra set + 4h forgotten timer
  services.clock.value = new Date(2026, 8, 8, 9, 0).toISOString();
  const w2 = await services.training.start('Séance faute de frappe');
  const item2 = await services.training.addExercise(w2.id, bench.id);
  const s2a = (await services.training.state()).sets.find(
    (s) => s.workoutExerciseId === item2.id,
  )!;
  await services.training.updateSet(s2a.id, { weightKg: 800, reps: 8 });
  await services.training.completeSet(s2a.id, true);
  const s2b = await services.training.addSet(item2.id);
  await services.training.updateSet(s2b.id, { weightKg: 60, reps: 10 });
  await services.training.completeSet(s2b.id, true);
  services.clock.value = new Date(2026, 8, 8, 13, 0).toISOString();
  await services.training.finish(w2.id);

  await mount();
  expect(text()).toContain('Séance faute de frappe');
  expect(text()).toContain('4 h 00');

  // Open Session 2 details -> Actions -> Edit workout
  const w2Card = root!.root.findByProps({
    testID: `history-workout-${w2.id}`,
  });
  await act(async () => w2Card.props.onPress());
  await settle();
  expect(text()).toContain('800 kg');

  await tap(fr.workoutActions);
  await tap(fr.editFinishedWorkout);

  const invalidateSpy = vi.spyOn(client, 'invalidateQueries');

  // Fix title, duration (240 -> 55 min), set 1 weight (800 -> 80 kg), delete set 2, add a new set (75 kg x 10)
  const titleInput = root!.root.findByProps({ testID: 'history-edit-title' });
  const durationInput = root!.root.findByProps({
    testID: 'history-edit-duration',
  });
  const weight1Input = root!.root.findByProps({
    testID: `history-edit-weight-${s2a.id}`,
  });
  await act(async () => {
    titleInput.props.onChangeText('Séance corrigée');
    durationInput.props.onChangeText('55');
    weight1Input.props.onChangeText('80');
  });
  await settle();

  const deleteSet2Btn = root!.root.findByProps({
    testID: `history-edit-delete-set-${s2b.id}`,
  });
  await act(async () => deleteSet2Btn.props.onPress());
  await settle();

  const addSetBtn = root!.root.findByProps({
    testID: `history-edit-add-set-${item2.id}`,
  });
  await act(async () => addSetBtn.props.onPress());
  await settle();

  const newWeightInput = root!.root.find(
    (n) =>
      String(n.type) === 'TextInput' &&
      typeof n.props.testID === 'string' &&
      n.props.testID.startsWith('history-edit-weight-new-'),
  );
  const newRepsInput = root!.root.find(
    (n) =>
      String(n.type) === 'TextInput' &&
      typeof n.props.testID === 'string' &&
      n.props.testID.startsWith('history-edit-reps-new-'),
  );
  await act(async () => {
    newWeightInput.props.onChangeText('75');
    newRepsInput.props.onChangeText('10');
  });
  await settle();

  await tap(fr.saveWorkoutEdits);

  // UI immediately reflects corrected title, duration and sets without 800 kg
  expect(text()).toContain('Séance corrigée');
  expect(text()).not.toContain('Séance faute de frappe');
  expect(text()).not.toContain('800 kg');
  expect(text()).toContain('80 kg');
  expect(text()).toContain('75 kg');
  expect(
    renderedText(root!.root.findByProps({ testID: 'summary-duration' })),
  ).toBe('55:00');

  // Query invalidations cover training, today and progress
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['training'] });
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['today'] });
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['progress'] });

  // PRs and stats reflect true 80 kg values (not 800 kg / 1013 kg)
  const state = await services.training.state();
  const w2Records = state.performance.recordsByWorkoutId[w2.id]!;
  expect(w2Records.find((r) => r.type === 'MAX_WEIGHT')?.value).toBe(80);
  expect(
    w2Records.find((r) => r.type === 'MAX_ESTIMATED_1RM')?.value,
  ).toBeCloseTo(80 * (1 + 8 / 30), 6);

  const stats = buildStatistics(
    state,
    '1M',
    new Date(2026, 8, 8, 15, 0),
    bench.id,
  );
  expect(stats.exercise.maxWeightKg).toBe(80);
  expect(stats.exercise.estimated1RM).toBeCloseTo(80 * (1 + 8 / 30), 6);
});

it('deletes a finished workout with 2-step confirmation, restores true PRs & stats, invalidates queries and supports EN labels', async () => {
  const bench = await services.training.createExercise({
    ...exerciseInput,
    name: 'Bench Press',
  });

  // Session 1: true 80 kg x 8
  services.clock.value = new Date(2026, 8, 7, 10, 0).toISOString();
  const w1 = await services.training.start('Séance valide');
  const item1 = await services.training.addExercise(w1.id, bench.id);
  const set1 = (await services.training.state()).sets.find(
    (s) => s.workoutExerciseId === item1.id,
  )!;
  await services.training.updateSet(set1.id, { weightKg: 80, reps: 8 });
  await services.training.completeSet(set1.id, true);
  services.clock.value = new Date(2026, 8, 7, 10, 45).toISOString();
  await services.training.finish(w1.id);

  // Session 2: corrupted 800 kg x 8
  services.clock.value = new Date(2026, 8, 8, 10, 0).toISOString();
  const w2 = await services.training.start('Séance corrompue');
  const item2 = await services.training.addExercise(w2.id, bench.id);
  const set2 = (await services.training.state()).sets.find(
    (s) => s.workoutExerciseId === item2.id,
  )!;
  await services.training.updateSet(set2.id, { weightKg: 800, reps: 8 });
  await services.training.completeSet(set2.id, true);
  services.clock.value = new Date(2026, 8, 8, 10, 30).toISOString();
  await services.training.finish(w2.id);

  await mount();
  expect(text()).toContain('2 séances');
  expect(text()).toContain('Séance corrompue');

  // Expand corrupted workout -> Actions -> Delete (Step 1) -> Cancel -> no deletion
  const w2Card = root!.root.findByProps({
    testID: `history-workout-${w2.id}`,
  });
  await act(async () => w2Card.props.onPress());
  await settle();
  await tap(fr.workoutActions);
  await tap(fr.deleteFinishedWorkout);
  expect(text()).toContain(fr.deleteFinishedWorkoutTitle);
  expect(button(fr.confirmDeleteWorkout)).toBeDefined();
  await tap(fr.cancel);
  expect(button(fr.confirmDeleteWorkout)).toBeUndefined();
  expect((await services.training.state()).history).toHaveLength(2);

  // Step 1 + Step 2 confirmation deletes workout and invalidates queries
  const invalidateSpy = vi.spyOn(client, 'invalidateQueries');
  await tap(fr.deleteFinishedWorkout);
  await tap(fr.confirmDeleteWorkout);

  expect(text()).not.toContain('Séance corrompue');
  expect(text()).toContain('1 séance');
  expect(text()).toContain('Séance valide');
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['training'] });
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['today'] });
  expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['progress'] });

  const state = await services.training.state();
  expect(state.history.map((w) => w.id)).toEqual([w1.id]);
  expect(
    state.performance.recordsByWorkoutId[w1.id]!.find(
      (r) => r.type === 'MAX_WEIGHT',
    )?.value,
  ).toBe(80);
  const stats = buildStatistics(
    state,
    '1M',
    new Date(2026, 8, 8, 15, 0),
    bench.id,
  );
  expect(stats.exercise.maxWeightKg).toBe(80);
  expect(stats.exercise.estimated1RM).toBeCloseTo(80 * (1 + 8 / 30), 6);

  // EN parity check for edit/delete actions
  await act(async () => usePreferences.setState({ locale: 'en' }));
  await settle();
  const w1Card = root!.root.findByProps({
    testID: `history-workout-${w1.id}`,
  });
  await act(async () => w1Card.props.onPress());
  await settle();
  await tap(en.workoutActions);
  expect(button(en.editFinishedWorkout)).toBeDefined();
  expect(button(en.deleteFinishedWorkout)).toBeDefined();
});

it('syncs the workout list with the displayed calendar month and offers an explicit All history chip (P1-06)', async () => {
  await session('September Lift', 2026, 9, 5);
  await session('August Lift', 2026, 8, 18);
  await mount();

  // Switch to calendar mode: list filters to September (displayed month)
  await tap(fr.historyCalendar);
  expect(text()).toContain('September Lift');
  expect(text()).not.toContain('August Lift');

  // Navigate calendar back to August: list updates immediately to August only
  await tap(fr.previousMonth);
  expect(text()).toContain('August Lift');
  expect(text()).not.toContain('September Lift');

  // Explicit "Tout l'historique" chip shows sessions from all months
  const allChip = root!.root.findByProps({
    testID: 'history-calendar-all-chip',
  });
  await act(async () => allChip.props.onPress());
  await settle();
  expect(text()).toContain('August Lift');
  expect(text()).toContain('September Lift');
});

it('filters history sessions by workout title or FR/EN exercise name and clears cleanly (P3-06)', async () => {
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
  const squat = await services.training.createExercise({
    name: 'Barbell Squat',
    aliases: ['Squat barre'],
    source: 'GYMTRACK',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes'],
    equipment: 'barbell',
    trackingType: 'WEIGHT_REPS',
    instructions: '',
    defaultRestSeconds: 120,
  });

  services.clock.value = new Date(2026, 8, 7, 10, 0).toISOString();
  const push = await services.training.start('Séance Haut du corps');
  await services.training.addExercise(push.id, bench.id);
  await services.training.finish(push.id);

  services.clock.value = new Date(2026, 8, 8, 10, 0).toISOString();
  const legs = await services.training.start('Séance Jambes');
  await services.training.addExercise(legs.id, squat.id);
  await services.training.finish(legs.id);

  await mount();
  expect(text()).toContain('Séance Haut du corps');
  expect(text()).toContain('Séance Jambes');

  const searchInput = root!.root.findByProps({
    testID: 'history-search-input',
  });

  // Search by FR exercise name (accent-insensitive)
  await act(async () => searchInput.props.onChangeText('developpe couche'));
  await settle();
  expect(text()).toContain('Séance Haut du corps');
  expect(text()).not.toContain('Séance Jambes');

  // Search by EN canonical exercise name
  await act(async () => searchInput.props.onChangeText('barbell squat'));
  await settle();
  expect(text()).toContain('Séance Jambes');
  expect(text()).not.toContain('Séance Haut du corps');

  // Search by workout title
  await act(async () => searchInput.props.onChangeText('haut du corps'));
  await settle();
  expect(text()).toContain('Séance Haut du corps');
  expect(text()).not.toContain('Séance Jambes');

  // Clear search restores all sessions
  const clearBtn = root!.root.findByProps({ testID: 'history-search-clear' });
  await act(async () => clearBtn.props.onPress());
  await settle();
  expect(text()).toContain('Séance Haut du corps');
  expect(text()).toContain('Séance Jambes');
});
