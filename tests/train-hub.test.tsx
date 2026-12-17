import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Train from '../app/(tabs)/train';
import Running from '../app/running';
import { WorkoutHero } from '../src/components/WorkoutHero';
import {
  plansForDates,
  preset,
  weeklyTemplate,
} from '../src/features/running/runPlan';
import {
  changeSchedule,
  readRuns,
  readSchedule,
} from '../src/services/running';
import { BoundTodayView } from '../src/features/today/ConnectedTodayView';
import { TodayDashboard } from '../src/features/today/TodayDashboard';
import { fr, en } from '../src/i18n/messages';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { exerciseInput, setup, startWithSet } from './helpers/database';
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
let params: Record<string, string> = {};
vi.mock('expo-router', () => ({
  router: { navigate },
  useIsFocused: () => true,
  useLocalSearchParams: () => params,
}));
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
  params = {};
  usePreferences.setState({
    locale: 'fr',
    weightUnit: 'kg',
    effort: 'RPE',
    trainingInterest: 'both',
  });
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
const today = '2026-09-05';
async function mountToday(sibling?: React.ReactNode) {
  const callbacks = {
    onOpenRunning: vi.fn(),
    onOpenRunLibrary: vi.fn(),
    onOpenRunHistory: vi.fn(),
    onStartRun: vi.fn(),
    onStartWorkout: vi.fn(),
    onOpenRoutines: vi.fn(),
    onResumeWorkout: vi.fn(),
    onOpenHistory: vi.fn(),
  };
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <BoundTodayView
          todayDate={today}
          programs={services.programs}
          healthProgress={services.healthProgress}
          nutritionCore={services.nutritionCore}
          nutritionAdvanced={services.nutritionAdvanced}
          training={services.training}
          {...callbacks}
        />
        {sibling}
      </QueryClientProvider>,
    );
  });
  await settle();
  return callbacks;
}

function expectTodayHero(
  sport: 'strength' | 'running',
  title: string,
  mixed = true,
) {
  const dashboard = root.root.findByType(TodayDashboard);
  const hero = dashboard.findByType(WorkoutHero);
  expect(hero.findAllByProps({ testID: 'today-day-art' })).toHaveLength(1);
  expect(renderedText(hero.findByProps({ accessibilityRole: 'header' }))).toBe(
    title,
  );
  expect(renderedText(hero.findByProps({ testID: 'today-sport-label' }))).toBe(
    sport === 'strength' ? 'Muscu' : 'Running',
  );
  const controls = (id: string) =>
    dashboard.findAll(
      (node) => String(node.type) === 'Pressable' && node.props.testID === id,
    );
  expect(controls('today-sport-switch')).toHaveLength(mixed ? 1 : 0);
  expect(controls('today-training-action')).toHaveLength(
    sport === 'strength' ? 1 : 0,
  );
  expect(controls('today-run-action')).toHaveLength(
    sport === 'running' ? 1 : 0,
  );
  expect(controls('running-link')).toHaveLength(sport === 'running' ? 1 : 0);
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
async function press(testID: string) {
  const node = buttons().find((b) => b.props.testID === testID);
  expect(node, testID).toBeDefined();
  expect(node!.props.disabled).toBeFalsy();
  await act(async () => {
    await node!.props.onPress();
  });
  await settle();
}

function expectNoPlateCalculator() {
  expect(renderedText(root.root)).not.toContain(fr.plateCalculator);
  expect(button(fr.plateCalculator)).toBeUndefined();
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
  const days = buttons().filter((node) =>
    node.props.testID?.startsWith('training-week-day-'),
  );
  expect(days).toHaveLength(7);
  expect(days[5]?.props.accessibilityLabel).toContain(fr.today);
  expect(renderedText(button(fr.start)!)).toContain('Séance libre');
  expect(renderedText(button('Course à pied')!)).toContain('Mes sorties');
  await tap(fr.routines);
  expect(navigate).toHaveBeenLastCalledWith('/plan');
  await tap(fr.programs);
  expect(navigate).toHaveBeenLastCalledWith('/plan/programs');
  await tap('Course à pied');
  expect(navigate).toHaveBeenLastCalledWith('/running');
  await tap(fr.history);
  expect(navigate).toHaveBeenLastCalledWith('/history');
  expect(await services.repo.list('workouts')).toHaveLength(0);
});

it.each(['both', 'running', 'strength'] as const)(
  'shows rest with the right library and free start for each sport in %s mode',
  async (trainingInterest) => {
    usePreferences.setState({ trainingInterest });
    const {
      onOpenRunLibrary,
      onOpenRunning,
      onStartRun,
      onStartWorkout,
      onOpenRoutines,
    } = await mountToday();
    const mixed = trainingInterest === 'both';
    if (mixed) {
      expectTodayHero('strength', 'Repos');
      await press('today-sport-switch');
    }
    if (trainingInterest !== 'strength') {
      expectTodayHero('running', 'Repos', mixed);
      expect(renderedText(button('Démarrer la sortie')!)).toBe('Sortie libre');
      expect(button('Mes séances')?.props.testID).toBe('running-link');
      expect(button('Démarrer la sortie')?.props.testID).toBe(
        'today-run-action',
      );
      await tap('Mes séances');
      expect(onOpenRunLibrary).toHaveBeenCalledOnce();
      expect(onStartRun).not.toHaveBeenCalled();
      await press('today-run-action');
      expect(onStartRun).toHaveBeenCalledOnce();
      expect(onStartRun.mock.calls[0]![0]).toBeUndefined();
      expect(onOpenRunning).not.toHaveBeenCalled();
      expect(onStartWorkout).not.toHaveBeenCalled();
      expect(onOpenRoutines).not.toHaveBeenCalled();
    }
    if (mixed) await press('today-sport-switch');
    if (trainingInterest !== 'running') {
      expectTodayHero('strength', 'Repos', mixed);
      expect(renderedText(button('Démarrer une séance')!)).toBe('Séance libre');
      expect(button('Mes séances')?.props.testID).toBe(
        'today-training-routines',
      );
      await tap('Mes séances');
      expect(onOpenRoutines).toHaveBeenCalledOnce();
      expect(onStartWorkout).not.toHaveBeenCalled();
      await press('today-training-action');
      expect(onStartWorkout).toHaveBeenCalledExactlyOnceWith();
      expect(onOpenRunLibrary).toHaveBeenCalledTimes(mixed ? 1 : 0);
      expect(onStartRun).toHaveBeenCalledTimes(mixed ? 1 : 0);
    }
    expect((await readSchedule(services.repo)).plans).toEqual([]);
  },
);

it('switches sports while Today and Train stay mounted without changing either plan', async () => {
  const routine = await services.routines.create('Dos');
  const program = await services.programs.create('Force');
  const entry = await services.programs.addRoutine(program.id, routine.id);
  await services.programs.assignDay(6, entry.id);
  const schedule = await changeSchedule(services.repo, {
    action: 'plan',
    date: today,
    weeks: 1,
    workout: preset('tempo', 'fr'),
  });
  const run = schedule.plans[0]!;
  const { onOpenRunning, onStartRun, onStartWorkout, onOpenRunLibrary } =
    await mountToday(<Train />);
  const switchTo = async (
    trainingInterest: 'both' | 'running' | 'strength',
  ) => {
    await act(async () => usePreferences.setState({ trainingInterest }));
    await settle();
  };
  const visible = (id: string) =>
    root.root.findAllByProps({ testID: id }).length > 0;
  const expectBothPlans = () =>
    vi.waitFor(async () => {
      await settle();
      expectTodayHero('strength', routine.name);
      expect(visible('training-week-run-' + run.id)).toBe(true);
      expect(visible('training-start-scheduled')).toBe(true);
    });
  await expectBothPlans();
  expect(visible('quick-action-PLAN_RUN')).toBe(false);
  expect(visible('quick-action-START_WORKOUT')).toBe(false);
  await press('today-training-action');
  expect(onStartWorkout).toHaveBeenCalledExactlyOnceWith({
    day: 6,
    entryId: entry.id,
  });
  await press('today-sport-switch');
  expectTodayHero('running', run.title);
  await tap('Course à pied · Tempo');
  expect(onOpenRunning).toHaveBeenCalledExactlyOnceWith(run.id);
  expect(onStartRun).not.toHaveBeenCalled();
  await press('today-run-action');
  expect(onStartRun).toHaveBeenCalledExactlyOnceWith(run.id);
  expect(onOpenRunLibrary).not.toHaveBeenCalled();
  await switchTo('strength');
  expectTodayHero('strength', routine.name, false);
  expect(visible('running-link')).toBe(false);
  expect(visible('training-week-run-' + run.id)).toBe(false);
  expect(visible('today-run-action')).toBe(false);
  expect(visible('today-training-action')).toBe(true);
  await switchTo('running');
  expectTodayHero('running', run.title, false);
  expect(visible('today-training-action')).toBe(false);
  expect(visible('workout-start')).toBe(false);
  expect(visible('run-hero')).toBe(true);
  expect(renderedText(root.root)).not.toContain('Dos');
  await press('today-run-action');
  expect(onStartRun).toHaveBeenCalledTimes(2);
  expect(onStartRun).toHaveBeenLastCalledWith(run.id);
  await switchTo('both');
  await expectBothPlans();
  expect(await readSchedule(services.repo)).toEqual(schedule);
  expect((await services.programs.week())[0]?.weekdays).toEqual([6]);
});

it('keeps an active workout first even when only a run was planned', async () => {
  const workout = await services.training.start('Dos');
  await changeSchedule(services.repo, {
    action: 'plan',
    date: today,
    weeks: 1,
    workout: preset('tempo', 'fr'),
  });
  const { onResumeWorkout, onStartWorkout } = await mountToday();
  expectTodayHero('strength', workout.title);
  await press('today-training-action');
  expect(onResumeWorkout).toHaveBeenCalledOnce();
  expect(onStartWorkout).not.toHaveBeenCalled();
  await press('today-sport-switch');
  expectTodayHero('running', 'Tempo');
  expect((await services.training.state()).active?.id).toBe(workout.id);
});

it('keeps the name of a finished workout that was not on the schedule', async () => {
  const workout = await services.training.start('Dos et épaules');
  await services.training.finish(workout.id);
  const { onOpenHistory, onStartWorkout } = await mountToday();
  expectTodayHero('strength', workout.title);
  const hero = root.root.findByType(WorkoutHero);
  expect(renderedText(hero)).toContain('Séance terminée');
  expect(renderedText(hero)).not.toContain('1 séance terminée aujourd’hui');
  await press('today-training-action');
  expect(onOpenHistory).toHaveBeenCalledOnce();
  expect(onStartWorkout).not.toHaveBeenCalled();
});

it('opens history for a completed free run without starting a new timer', async () => {
  usePreferences.setState({ trainingInterest: 'running' });
  await services.healthProgress.logActivity({
    diaryDate: today,
    activityType: 'RUNNING',
    label: 'Tour du lac',
    durationMinutes: 24,
    distanceMeters: 4000,
  });
  const { onOpenRunHistory, onStartRun, onOpenRunLibrary } = await mountToday();
  expectTodayHero('running', 'Tour du lac', false);
  await press('today-run-action');
  expect(onOpenRunHistory).toHaveBeenCalledOnce();
  expect(onOpenRunLibrary).not.toHaveBeenCalled();
  expect(onStartRun).not.toHaveBeenCalled();
});

it('shows a pending run first when today’s scheduled strength session is finished', async () => {
  const routine = await services.routines.create('Dos');
  const exercise = await services.training.createExercise(exerciseInput);
  await services.routines.addExercise(routine.id, exercise.id);
  const program = await services.programs.create('Force');
  const entry = await services.programs.addRoutine(program.id, routine.id);
  await services.programs.assignDay(6, entry.id);
  const workout = await services.programs.startScheduled(6, entry.id);
  await services.training.finish(workout.id);
  const schedule = await changeSchedule(services.repo, {
    action: 'plan',
    date: today,
    weeks: 1,
    workout: preset('tempo', 'fr'),
  });
  const { onOpenHistory, onStartRun } = await mountToday();
  expectTodayHero('running', schedule.plans[0]!.title);
  await press('today-run-action');
  expect(onStartRun).toHaveBeenCalledExactlyOnceWith(schedule.plans[0]!.id);
  await press('today-sport-switch');
  expectTodayHero('strength', routine.name);
  await press('today-training-action');
  expect(onOpenHistory).toHaveBeenCalledOnce();
});

it('keeps an active strength workout accessible in running mode', async () => {
  usePreferences.setState({ trainingInterest: 'running' });
  const workout = await services.training.start('Active sport');
  await mount();
  expect(renderedText(root.root)).toContain('Active sport');
  expect((await services.training.state()).active?.id).toBe(workout.id);
  expect(button('Planifier une sortie')).toBeUndefined();
});

it('assigns a saved run to multiple weekdays and clears just one without touching strength', async () => {
  const routine = await services.routines.create('Dos');
  const program = await services.programs.create('Force');
  const entry = await services.programs.addRoutine(program.id, routine.id);
  await services.programs.assignDay(6, entry.id);
  const date = '2026-09-05';
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <Running />
        <BoundTodayView
          todayDate={date}
          programs={services.programs}
          healthProgress={services.healthProgress}
          nutritionCore={services.nutritionCore}
          nutritionAdvanced={services.nutritionAdvanced}
          training={services.training}
          onOpenRunning={(planId) => navigate('/running', planId)}
        />
      </QueryClientProvider>,
    );
  });
  await settle();
  await press('running-library');
  await press('run-library-create');
  await press('run-kind-tempo');
  await press('run-editor-save');
  const saved = await readSchedule(services.repo);
  expect(saved.templates).toHaveLength(1);
  expect(saved.plans).toHaveLength(0);
  const template = saved.templates[0]!;
  await press('run-week-day-6');
  await press('run-week-day-7');
  await press('run-week-done');
  await press('running-plan');
  const read = () => readSchedule(services.repo);
  const planned = plansForDates(await read(), [
    date,
    '2026-09-06',
    '2028-07-01',
  ]);
  expect(planned.map((p) => p.title)).toEqual(['Tempo', 'Tempo', 'Tempo']);
  await press('today-sport-switch');
  await tap('Course à pied · Tempo');
  expect(navigate).toHaveBeenLastCalledWith('/running', planned[0]!.id);
  await press('run-day-' + date);
  expect(
    root.root.findByProps({ testID: 'run-assignment-' + template.id }).props
      .accessibilityState.checked,
  ).toBe(true);
  await press('run-assignment-rest');
  expect(weeklyTemplate(await read(), date)).toBeUndefined();
  expect(weeklyTemplate(await read(), '2026-09-13')?.id).toBe(template.id);
  expect((await services.programs.week())[0]?.weekdays).toEqual([6]);
  await press('run-next-week');
  await press('run-day-2026-09-12');
  await press('run-assignment-' + template.id);
  expect(weeklyTemplate(await read(), '2026-09-19')?.id).toBe(template.id);
  expect((await read()).templates).toHaveLength(1);
});

it('opens the selected running day, its detail, and history from route parameters', async () => {
  const open = async (next: Record<string, string>) => {
    params = next;
    await act(async () => {
      root = create(
        <QueryClientProvider client={client}>
          <Running />
        </QueryClientProvider>,
      );
    });
    await settle();
  };
  const date = '2026-09-13';
  await open({ date, action: 'add' });
  await act(async () =>
    root.root.findByProps({ testID: 'run-assignment-create' }).props.onPress(),
  );
  await act(async () =>
    root.root.findByProps({ testID: 'run-editor-save' }).props.onPress(),
  );
  await settle();
  const store = await readSchedule(services.repo);
  const plan = plansForDates(store, [date])[0]!;
  expect(weeklyTemplate(store, '2026-09-20')?.title).toBe(plan.title);
  expect(store.plans).toHaveLength(0);
  expect(plan.date).toBe(date);
  await act(async () => root.unmount());
  await open({ date, planId: plan.id });
  expect(root.root.findByProps({ testID: 'run-detail-edit' })).toBeDefined();
  await act(async () => root.unmount());
  await open({ tab: 'history' });
  expect(root.root.findByProps({ testID: 'run-history-add' })).toBeDefined();
});

it('schedules a run offline, shows it on Today and only credits the actual completed session', async () => {
  const startRun = vi.fn();
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>
        <Running />
        <BoundTodayView
          todayDate="2026-09-05"
          healthProgress={services.healthProgress}
          nutritionCore={services.nutritionCore}
          nutritionAdvanced={services.nutritionAdvanced}
          training={services.training}
          onOpenRunning={(id) => navigate('/running', id)}
          onStartRun={startRun}
        />
      </QueryClientProvider>,
    );
  });
  await settle();
  await press('run-day-2026-09-05');
  await press('run-assignment-one-off');
  await press('run-kind-interval');
  await press('run-editor-save');
  const plans = (await readSchedule(services.repo)).plans;
  expect(plans).toHaveLength(1);
  expect(await readRuns(services.repo)).toHaveLength(0);
  expectTodayHero('running', 'Fractionné');
  await tap('Course à pied · Fractionné');
  expect(navigate).toHaveBeenLastCalledWith('/running', plans[0]!.id);
  await press('run-hero');
  await press('run-detail-log');
  const setField = async (testID: string, value: string) => {
    await act(async () =>
      root.root.findByProps({ testID }).props.onChangeText(value),
    );
  };
  await setField('run-log-minutes', '31');
  await setField('run-log-distance', '5,2');
  await press('run-log-save');
  const [record] = await readRuns(services.repo);
  expect(record).toMatchObject({
    durationMinutes: 31,
    distanceMeters: 5200,
    activityType: 'RUNNING',
  });
  expect(button('Course à pied · Fractionné · Terminée')).toBeDefined();
  navigate.mockClear();
  await press('today-run-action');
  expect(navigate).toHaveBeenCalledExactlyOnceWith('/running', plans[0]!.id);
  expect(startRun).not.toHaveBeenCalled();
  await press('running-history');
  expect(renderedText(root.root)).toContain('5,20 km');
  await press('run-history-entry-' + record!.id);
  await press('run-history-delete');
  await press('run-history-confirm');
  expect(await readRuns(services.repo)).toHaveLength(0);
  expect(button('Course à pied · Fractionné')).toBeDefined();
  expect((await readSchedule(services.repo)).plans).toEqual(plans);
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
  expect(renderedText(button(fr.routines)!)).toContain('Créer et modifier');
  expect(renderedText(button(fr.programs)!)).toContain('Planifier la semaine');
  await act(async () => {
    usePreferences.setState({ locale: 'en' });
  });
  expect(renderedText(button(en.routines)!)).toContain('Create and edit');
  expect(renderedText(button(en.programs)!)).toContain('Plan the week');
});

it('starts a free workout offline and hides the calculator in its options before adding exercises', async () => {
  await mount();
  expect(button(fr.start)?.props.testID).toBe('workout-start');
  await tap(fr.start);
  expect((await services.training.state()).active?.title).toBe(
    fr.defaultWorkout,
  );
  expect(button(fr.start)).toBeUndefined();
  await tap('Options de la séance');
  expect(button(fr.finish)).toBeDefined();
  expect(button(fr.discard)).toBeDefined();
  expectNoPlateCalculator();
});

it('keeps the scheduled workout and planning shortcuts without a second list of routines', async () => {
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
  // The week can finish loading after the shell.
  const scheduledCard = await vi.waitFor(async () => {
    await settle();
    return root.root.findByProps({ testID: 'training-today-scheduled' });
  });
  expect(renderedText(scheduledCard)).toContain(fr.scheduledTodayTitle);
  expect(renderedText(scheduledCard)).toContain('Push Samedi');
  expect(renderedText(scheduledCard)).toContain('PPL');
  const organization = root.root.findByProps({
    testID: 'training-organization',
  });
  expect(renderedText(organization)).toContain(fr.routines);
  expect(renderedText(organization)).toContain(fr.programs);
  expect(
    root.root.findAllByProps({ testID: 'training-quick-routines' }),
  ).toHaveLength(0);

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

it.each(['strength', 'both'] as const)(
  'starts the selected second strength session from the fixed week in %s mode',
  async (trainingInterest) => {
    usePreferences.setState({ trainingInterest });
    const program = await services.programs.create('Force');
    const exercise = await services.training.createExercise(exerciseInput);
    const assign = async (name: string) => {
      const routine = await services.routines.create(name);
      await services.routines.addExercise(routine.id, exercise.id);
      const entry = await services.programs.addRoutine(program.id, routine.id);
      await services.programs.assignDay(6, entry.id);
      return { routine, entry };
    };
    const first = await assign('Dos');
    const second = await assign('Jambes');
    await mount();
    const agenda = root.root.findByProps({ testID: 'training-week-sessions' });
    expect(renderedText(agenda)).toContain(first.routine.name);
    expect(renderedText(agenda)).toContain(second.routine.name);
    expect(
      agenda.findAll((node) => String(node.type) === 'ScrollView'),
    ).toHaveLength(0);
    await press('training-start-scheduled-' + second.entry.id);
    expect((await services.training.state()).active?.routineId).toBe(
      second.routine.id,
    );
  },
);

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

async function workout(day: string, title: string, discard = false) {
  services.clock.value = new Date(day + 'T12:00:00').toISOString();
  const item = await services.training.start(title);
  await services.training.finish(item.id, discard);
  return item;
}

it('counts only completed sessions in the current local week and keeps the latest workout visible', async () => {
  await workout('2026-08-30', 'Dimanche précédent');
  await workout('2026-08-31', 'Haut du corps');
  await workout('2026-09-02', 'Jambes');
  await workout('2026-09-04', 'Séance abandonnée', true);
  await mount();
  expect(
    renderedText(root.root.findByProps({ testID: 'training-week' })),
  ).toMatch(/2\s+séances/i);
  expect(
    renderedText(root.root.findByProps({ testID: 'training-history' })),
  ).toContain('Jambes');
  expect(renderedText(root.root)).not.toContain('Séance abandonnée');
});

it('shows only the two latest completed sessions below organization and filters runs in strength mode', async () => {
  await services.routines.create('Routine non réalisée');
  await workout('2026-08-31', 'Dos');
  const legs = await workout('2026-09-01', 'Jambes');
  const chest = await workout('2026-09-04', 'Pectoraux');
  await workout('2026-09-05', 'Séance abandonnée', true);
  // Logging a run later should still put it on the day it was performed.
  const run = await services.healthProgress.logActivity({
    diaryDate: '2026-09-02',
    activityType: 'RUNNING',
    label: 'Tour du lac',
    durationMinutes: 24,
    distanceMeters: 4000,
  });
  await mount();

  function expectSections(
    mode: 'both' | 'strength',
    expected: [string, string][],
  ) {
    const sectionIds = [
      'training-week',
      'training-organization',
      'training-history',
    ];
    const sections = root.root.findAll(
      (node) => sectionIds.includes(node.props.testID),
      { deep: false },
    );
    expect(sections.map((section) => section.props.testID)).toEqual(sectionIds);
    const titles = [
      'Organisation',
      fr.routines,
      fr.programs,
      'Séance libre',
      'Mes sorties',
    ];
    const visibleTitles = sections[1]!
      .findAll((node) => String(node.type) === 'Text')
      .map(renderedText)
      .filter((title) => titles.includes(title));
    expect(visibleTitles).toEqual(
      mode === 'both'
        ? titles
        : titles.filter((title) => title !== 'Mes sorties'),
    );
    const history = sections[2]!;
    expect(renderedText(history)).toContain('Historique des séances');
    const rows = history.findAll(
      (node) => /^training-history-(workout|run)-/.test(node.props.testID),
      { deep: false },
    );
    expect(rows.map((row) => row.props.testID)).toEqual(
      expected.map(([id]) => id),
    );
    expected.forEach(([, title], index) => {
      expect(renderedText(rows[index]!)).toContain(title);
    });
    expect(renderedText(history)).not.toContain('Séance abandonnée');
    expect(renderedText(root.root)).not.toMatch(
      /Mes routines|Dernière séance|Routine non réalisée/,
    );
    expect(
      root.root.findAllByProps({ testID: 'training-quick-routines' }),
    ).toHaveLength(0);
  }

  const row = (item: { id: string; title: string }): [string, string] => [
    'training-history-workout-' + item.id,
    item.title,
  ];
  await vi.waitFor(async () => {
    await settle();
    expectSections('both', [
      row(chest),
      ['training-history-run-' + run.id, run.label],
    ]);
  });
  await act(async () =>
    usePreferences.setState({ trainingInterest: 'strength' }),
  );
  await settle();
  expectSections('strength', [row(chest), row(legs)]);
  expect(renderedText(root.root)).not.toContain(run.label);
});

it('opens the selected recent workout expanded, shows a read-only run and links to all history', async () => {
  const completed = await workout('2026-09-03', 'Épaules');
  const run = await services.healthProgress.logActivity({
    diaryDate: '2026-09-04',
    activityType: 'RUNNING',
    label: 'Sortie du club',
    durationMinutes: 32,
    distanceMeters: 5600,
  });
  await mount();
  await vi.waitFor(async () => {
    await settle();
    expect(
      root.root.findByProps({ testID: 'training-history-run-' + run.id }),
    ).toBeDefined();
  });
  await press('training-history-run-' + run.id);
  const detail = root.root.findByProps({ testID: 'sheet-surface' });
  expect(renderedText(detail)).toContain('Détail de la sortie');
  expect(renderedText(detail)).toContain(run.label);
  expect(renderedText(detail)).toContain('5,60 km');
  expect(detail.findAllByProps({ testID: 'run-history-delete' })).toHaveLength(
    0,
  );
  await press('sheet-close');
  await press('training-history-workout-' + completed.id);
  const opened = root.root.findByProps({
    testID: 'history-workout-' + completed.id,
  });
  expect(opened.props.accessibilityState.expanded).toBe(true);
  expect(renderedText(opened)).toContain(completed.title);
  await press('history-workout-' + completed.id);
  expect(
    root.root.findAllByProps({ testID: 'history-workout-' + completed.id }),
  ).toHaveLength(0);
  expect(navigate).not.toHaveBeenCalled();
  expect(
    renderedText(root.root.findByProps({ testID: 'training-history-all' })),
  ).toContain('Voir tout');
  await press('training-history-all');
  expect(navigate).toHaveBeenCalledExactlyOnceWith('/history');
});
