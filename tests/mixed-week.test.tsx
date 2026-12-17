import { QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { preset, runEventId } from '../src/features/running/runPlan';
import { MixedWeek } from '../src/features/training/MixedWeek';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { updateUserProfile } from '../src/services/onboarding';
import { changeSchedule } from '../src/services/running';
import { usePreferences } from '../src/store/preferences';
import type { Workout } from '../src/types/entities';
import { setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

const today = '2026-09-05';
let services: Awaited<ReturnType<typeof setup>>;
let client: ReturnType<typeof createLocalQueryClient>;
let root: ReactTestRenderer;
const navigate = vi.hoisted(() => vi.fn());
const start = vi.fn();
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('expo-router', () => ({ router: { navigate } }));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
vi.mock('react-native', () => ({
  Modal: 'Modal',
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  useWindowDimensions: () => ({ width: 343, fontScale: 1 }),
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 },
  useColorScheme: () => 'light',
}));

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  services = await setup();
  client = createLocalQueryClient();
  onlineManager.setOnline(false);
  usePreferences.setState({ locale: 'fr' });
  navigate.mockClear();
  start.mockClear();
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  client.clear();
  services.close();
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

async function mount(history: Workout[] = [], busy = false) {
  const week = await services.programs.week();
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <MixedWeek
          today={today}
          history={history}
          week={week}
          busy={busy}
          onStartScheduled={start}
        />
      </QueryClientProvider>,
    );
  });
  await act(async () => {
    await services.db.transaction(async () => undefined);
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

function control(testID: string) {
  return root.root.findByProps({ testID });
}

function expectNoPlanningButtons() {
  for (const testID of [
    'training-week-add-strength',
    'training-week-add-run',
  ]) {
    expect(root.root.findAllByProps({ testID })).toHaveLength(0);
  }
}

async function press(testID: string) {
  const button = control(testID);
  expect(button.props.disabled).toBeFalsy();
  await act(async () => button.props.onPress());
}

async function scheduleStrength() {
  const routine = await services.routines.create('Dos et jambes');
  const program = await services.programs.create('Force');
  const entry = await services.programs.addRoutine(program.id, routine.id);
  await services.programs.assignDay(6, entry.id);
  return routine;
}

async function scheduleRun(title: string) {
  const result = await changeSchedule(services.repo, {
    action: 'plan',
    date: today,
    weeks: 1,
    workout: { ...preset('easy', 'fr'), title, target: { meters: 1609.344 } },
  });
  return result.plans.find((run) => run.title === title)!;
}

it('navigates between weeks and back to today without add buttons on empty days', async () => {
  await mount();
  expectNoPlanningButtons();
  expect(renderedText(control('training-week'))).toContain('0 séance');
  expect(renderedText(control('training-week-agenda'))).toContain(
    'Aucune séance prévue',
  );
  await press('training-week-next');
  expect(
    control('training-week-day-2026-09-12').props.accessibilityState.selected,
  ).toBe(true);
  await press('training-week-day-2026-09-13');
  expect(
    control('training-week-day-2026-09-13').props.accessibilityState.selected,
  ).toBe(true);
  expectNoPlanningButtons();
  await press('training-week-previous');
  expect(
    control('training-week-day-2026-09-06').props.accessibilityState.selected,
  ).toBe(true);
  const agenda = () => renderedText(control('training-week-agenda'));
  expect(agenda()).toContain('Dimanche 6');
  expect(agenda()).not.toContain('Aujourd’hui');
  await press('training-week-day-' + today);
  expect(agenda()).toContain('Aujourd’hui');
  expect(
    control('training-week-day-' + today).props.accessibilityState.selected,
  ).toBe(true);
  expect(navigate).not.toHaveBeenCalled();
});

it('keeps a fixed height for rest, one session and two directly visible sessions without scrolling', async () => {
  const routine = await scheduleStrength();
  const title =
    'Sortie longue avec accélération progressive en fin de parcours';
  const run = await scheduleRun(title);
  await mount();
  const sessions = () => control('training-week-sessions');
  await press('training-week-day-2026-09-06');
  const restHeight = sessions().props.style.height;
  expect(restHeight).toBeGreaterThanOrEqual(44);
  expect(renderedText(sessions())).toContain('Aucune séance prévue');

  await press('training-week-day-' + today);
  expect(sessions().props.style.height).toBe(restHeight);
  expect(
    sessions().findAll((node) => String(node.type) === 'ScrollView'),
  ).toHaveLength(0);
  expect(renderedText(sessions())).toContain(routine.name);
  expect(renderedText(sessions())).toContain(title);
  expect(
    root.root.findAllByProps({ testID: 'training-week-all' }),
  ).toHaveLength(0);
  const planned = control('training-week-run-' + run.id);
  for (const slot of [control('training-start-scheduled'), planned]) {
    expect(slot.findAllByProps({ name: 'chevron-right' })).toHaveLength(1);
    expect(slot.findAllByProps({ name: 'play' })).toHaveLength(0);
  }
  expect(planned.props.accessibilityLabel).toContain(title);
  const labels = planned.findAll((node) => String(node.type) === 'Text');
  expect(labels).toHaveLength(2);
  for (const label of labels) expect(label.props.numberOfLines).toBe(1);

  await press('training-week-next');
  expect(sessions().props.style.height).toBe(restHeight);
  expect(renderedText(control('training-week-agenda'))).not.toContain(
    'Aujourd’hui',
  );
  expect(sessions().findAllByProps({ horizontal: true })).toHaveLength(0);
  expect(renderedText(sessions())).toContain(routine.name);
});

it('offers the scheduled workout and each planned run separately on the same day offline', async () => {
  const routine = await scheduleStrength();
  const first = await scheduleRun('Morning');
  const second = await scheduleRun('Evening');
  usePreferences.setState({ locale: 'en' });
  await updateUserProfile(services.db, services.repo, services.ownerId, {
    distanceUnit: 'mi',
  });
  await mount();
  expect(renderedText(control('training-today-scheduled'))).toContain(
    'Dos et jambes',
  );
  expectNoPlanningButtons();
  expect(
    control('training-week-day-' + today).props.accessibilityLabel,
  ).toContain('3 workouts');
  await press('training-start-scheduled');
  expect(start).toHaveBeenCalledOnce();
  expect(renderedText(control('training-week-all'))).toContain('View all (3)');
  const slots = control('training-week-sessions');
  expect(
    slots.findAll((node) => String(node.type) === 'Pressable'),
  ).toHaveLength(2);
  expect(
    slots.findAll((node) => String(node.type) === 'ScrollView'),
  ).toHaveLength(0);
  for (const run of [first, second]) {
    await press('training-week-all');
    const id = 'sheet-training-week-run-' + run.id;
    expect(renderedText(control(id))).toContain('1 mi');
    await press(id);
    expect(root.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(
      0,
    );
    expect(navigate).toHaveBeenLastCalledWith({
      pathname: '/running',
      params: { date: today, planId: run.id },
    });
  }
  await press('training-week-next');
  await press('training-week-routine-' + routine.id);
  expect(navigate).toHaveBeenLastCalledWith({
    pathname: '/plan/programs',
    params: { weekday: '6' },
  });
  expect(start).toHaveBeenCalledOnce();
});

it('counts linked completions once alongside an extra run and opens its history', async () => {
  const routine = await scheduleStrength();
  const plan = await scheduleRun('Tempo');
  const data = {
    activityType: 'RUNNING',
    diaryDate: today,
    label: 'Parc',
    durationMinutes: 20,
    distanceMeters: 3100,
  } as const;
  await services.healthProgress.logActivity({
    ...data,
    externalEventId: runEventId(plan.id),
  });
  const extra = await services.healthProgress.logActivity(data);
  const workout: Workout = {
    ...services.repo.base(),
    title: routine.name,
    routineId: routine.id,
    status: 'FINISHED',
    privacy: 'PRIVATE',
    startedAt: new Date(2026, 8, 5, 12).toISOString(),
    finishedAt: new Date(2026, 8, 5, 13).toISOString(),
    notes: '',
    restEndsAt: null,
  };
  await mount([workout]);
  expect(renderedText(control('training-week'))).toContain('3 séances');
  expect(
    root.root.findAllByProps({ testID: 'training-start-scheduled' }),
  ).toHaveLength(0);
  expect(control('training-scheduled-done-badge')).toBeDefined();
  await press('training-week-all');
  expect(renderedText(control('sheet-surface'))).toContain('Fait');
  expect(renderedText(control('training-week-run-' + plan.id))).toContain(
    '3,10 km',
  );
  await press('sheet-training-week-run-' + extra.id);
  expect(navigate).toHaveBeenLastCalledWith({
    pathname: '/running',
    params: { tab: 'history' },
  });
});

it('shows weekly runs in the mixed calendar across weeks, alongside strength', async () => {
  await scheduleStrength();
  await changeSchedule(services.repo, {
    action: 'createAssigned',
    workout: preset('interval', 'fr'),
    date: today,
  });
  await mount();
  expect(renderedText(control('training-today-scheduled'))).toContain(
    'Fractionné',
  );
  expect(renderedText(control('training-today-scheduled'))).toContain(
    'Dos et jambes',
  );
  await press('training-week-next');
  const agenda = control('training-week-agenda');
  expect(renderedText(agenda)).toContain('Fractionné');
  const link = agenda.find(
    (n) =>
      String(n.type) === 'Pressable' &&
      n.props.testID?.startsWith('training-week-run-'),
  );
  await press(link.props.testID);
  expect(navigate).toHaveBeenLastCalledWith({
    pathname: '/running',
    params: {
      date: '2026-09-12',
      planId: expect.stringContaining('2026-09-12'),
    },
  });
});

it('disables both scheduled strength and running sessions while a workout is starting', async () => {
  await scheduleStrength();
  const run = await scheduleRun('Tempo');
  await mount([], true);
  for (const id of [
    'training-start-scheduled',
    'training-week-run-' + run.id,
  ]) {
    const button = control(id);
    expect(button.props.disabled).toBe(true);
    expect(button.props.accessibilityState.disabled).toBe(true);
    await act(async () => button.props.onPress());
  }
  expect(start).not.toHaveBeenCalled();
  expect(navigate).not.toHaveBeenCalled();
});
