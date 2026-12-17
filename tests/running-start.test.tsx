import { QueryClientProvider, onlineManager } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Running from '../app/running';
import {
  plansForDates,
  preset,
  runEventId,
} from '../src/features/running/runPlan';
import * as garminFiles from '../src/features/running/garminFiles';
import { GarminPersonalError } from '../src/providers/garminPersonal';
import { readRunRecord } from '../src/services/runRecord';
import * as gps from '../src/features/running/runLocation';
import { RunTimer } from '../src/features/running/RunTimer';
import { RunLogSheet } from '../src/features/running/RunLogSheet';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import {
  changeSchedule,
  readRuns,
  readSchedule,
} from '../src/services/running';
import { usePreferences } from '../src/store/preferences';
import { setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

const date = '2026-09-05';
const noon = new Date(2026, 8, 5, 12).getTime();
const { back, alert } = vi.hoisted(() => ({ back: vi.fn(), alert: vi.fn() }));
let params: Record<string, string>;
let services: Awaited<ReturnType<typeof setup>>;
let client: ReturnType<typeof createLocalQueryClient>;
let root: ReactTestRenderer | undefined;

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('expo-router', () => ({
  useLocalSearchParams: () => params,
  router: { back, canGoBack: () => true },
}));
vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  TextInput: 'TextInput',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  Modal: 'Modal',
  Platform: { OS: 'android' },
  StyleSheet: { create: (value: unknown) => value, hairlineWidth: 1 },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  Alert: { alert },
  useWindowDimensions: () => ({ width: 343, height: 760, fontScale: 1 }),
  useColorScheme: () => 'light',
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.setSystemTime(noon);
  services = await setup();
  client = createLocalQueryClient();
  onlineManager.setOnline(false);
  usePreferences.setState({ locale: 'fr' });
  back.mockClear();
  alert.mockClear();
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  client.clear();
  services.close();
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open(next: Record<string, string>) {
  params = next;
  await act(async () => {
    const tree = (
      <QueryClientProvider client={client}>
        <Running />
      </QueryClientProvider>
    );
    if (root) root.update(tree);
    else root = create(tree);
  });
  await act(async () => {
    await services.db.transaction(async () => undefined);
    await new Promise((resolve) => setTimeout(resolve, 25));
  });
}
const timers = () => root!.root.findAllByType(RunTimer);
const control = (testID: string) => root!.root.findByProps({ testID });
async function finish() {
  vi.setSystemTime(noon + 65_000);
  await act(async () =>
    root!.root.findByProps({ accessibilityLabel: 'Terminer' }).props.onPress(),
  );
  expect(root!.root.findByType(RunLogSheet).props.elapsed).toBe(65);
  expect(await readRuns(services.repo)).toEqual([]);
  await act(async () => control('run-log-save').props.onPress());
  expect(back).toHaveBeenCalledOnce();
  return readRuns(services.repo);
}

it('starts an unplanned stopwatch and creates a single unlinked run only when logged', async () => {
  await open({ date, action: 'start' });
  expect(renderedText(root!.root)).toContain('Sortie libre');
  const saved = await finish();
  expect(saved).toHaveLength(1);
  expect(saved[0]?.durationMinutes).toBeCloseTo(65 / 60);
  expect(saved[0]?.externalEventId).toBeUndefined();
  expect((await readSchedule(services.repo)).plans).toEqual([]);
  await open({ date, action: 'start' });
  expect(timers()).toHaveLength(0);
});

it('starts the requested recurring run among same-day plans and saves its exact link', async () => {
  const { repo } = services;
  await changeSchedule(repo, {
    action: 'plan',
    date,
    weeks: 1,
    workout: preset('easy', 'fr'),
  });
  const schedule = await changeSchedule(repo, {
    action: 'createAssigned',
    date,
    workout: preset('interval', 'fr'),
  });
  const target = plansForDates(schedule, [date]).find((item) => item.weeklyId)!;
  await open({ date, action: 'start', planId: target.id });
  expect(timers()[0]?.props.plan).toEqual(target);
  const saved = await finish();
  expect(saved[0]?.externalEventId).toBe(runEventId(target.id));
});

it('shows all strength sessions on the same day in the running planner and picker', async () => {
  usePreferences.setState({ trainingInterest: 'both' });
  const { programs, routines } = services;
  const program = await programs.create('Force');
  for (const name of ['Dos', 'Jambes']) {
    const routine = await routines.create(name);
    const entry = await programs.addRoutine(program.id, routine.id);
    await programs.assignDay(6, entry.id);
  }
  await open({ date, action: 'add' });
  expect(renderedText(control('run-assignment-strength'))).toContain(
    'Dos · Jambes',
  );
  await act(async () => control('sheet-close').props.onPress());
  expect(renderedText(control('run-day-' + date))).toContain('Dos · Jambes');
});

it('selects two runs together and removes just the second from its own detail', async () => {
  const { repo } = services;
  await changeSchedule(repo, {
    action: 'template',
    workout: preset('easy', 'fr'),
  });
  const { templates } = await changeSchedule(repo, {
    action: 'template',
    workout: preset('tempo', 'fr'),
  });
  await open({ date, action: 'add' });
  for (const template of templates) {
    await act(async () => {
      await control('run-assignment-' + template.id).props.onPress();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
  for (const template of templates)
    expect(
      control('run-assignment-' + template.id).props.accessibilityState.checked,
    ).toBe(true);
  const plans = plansForDates(await readSchedule(repo), [date]);
  expect(plans.map((plan) => plan.title)).toEqual(
    templates.map((template) => template.title),
  );
  await act(async () => control('sheet-close').props.onPress());
  await act(async () =>
    control('run-view-' + date + '-' + plans[1]!.id).props.onPress(),
  );
  await act(async () => control('run-detail-remove').props.onPress());
  await act(async () => control('run-detail-confirm').props.onPress());
  expect(plansForDates(await readSchedule(repo), [date])).toEqual([plans[0]]);
});

it('resolves a changed route once, confirms discard and does not relaunch when queries refresh', async () => {
  const saved = await changeSchedule(services.repo, {
    action: 'plan',
    date,
    weeks: 1,
    workout: preset('easy', 'fr'),
  });
  const planId = saved.plans[0]!.id;
  await open({ date, planId });
  expect(control('run-detail-start')).toBeDefined();
  await open({ date, planId, action: 'start' });
  expect(timers()[0]?.props.plan.id).toBe(planId);
  await act(async () =>
    root!.root
      .findByProps({ accessibilityLabel: 'Abandonner la sortie' })
      .props.onPress(),
  );
  expect(back).not.toHaveBeenCalled();
  await act(async () => alert.mock.calls[0]![2][1].onPress());
  expect(back).toHaveBeenCalledOnce();
  await act(async () => client.invalidateQueries());
  expect(timers()).toHaveLength(0);
  expect(await readRuns(services.repo)).toEqual([]);
});

it('guards completed, missing, malformed and stale requests without falling back to a free run', async () => {
  const { repo, ownerId, healthProgress } = services;
  const saved = await changeSchedule(repo, {
    action: 'plan',
    date,
    weeks: 1,
    workout: preset('easy', 'fr'),
  });
  const planId = saved.plans[0]!.id;
  client.setQueryData(['run-schedule', ownerId], saved);
  client.setQueryData(['progress', ownerId, 'activity', 'runs'], []);
  await healthProgress.logActivity({
    diaryDate: date,
    activityType: 'RUNNING',
    durationMinutes: 30,
    label: 'Parc',
    externalEventId: runEventId(planId),
  });
  await open({ date, action: 'start', planId });
  expect(timers()).toHaveLength(0);
  expect(control('sheet-close')).toBeDefined();
  for (const id of ['', repo.runtime.id()]) {
    await open({ date, action: 'start', planId: id });
    expect(timers()).toHaveLength(0);
  }
  for (const day of ['2026-09-04', '2026-09-06', 'invalid']) {
    await open({ date: day, action: 'start' });
    expect(timers()).toHaveLength(0);
  }
});
it.each([true, false])(
  'previews a measured run, then saves exact totals and honors route retention = %s',
  async (keep) => {
    const remove = vi.fn();
    const watch = vi
      .spyOn(gps, 'watchRun')
      .mockImplementationOnce((listener) => {
        listener.onMode('foreground');
        return remove;
      });
    await open({ date, action: 'start' });
    const listener = watch.mock.calls[0]![0];
    const elapsed = 300;
    vi.setSystemTime(noon + elapsed * 1000);
    await act(async () =>
      listener.onFixes(
        Array.from({ length: 31 }, (_, i) => ({
          latitude: i * 0.00031,
          longitude: 1,
          accuracy: 3,
          timestamp: noon + i * 10000,
          altitude: null,
          altitudeAccuracy: null,
        })),
      ),
    );
    expect(renderedText(root!.root)).toContain('GPS actif');
    expect(renderedText(root!.root)).toContain('Kilomètre 2');
    await act(async () =>
      root!.root
        .findByProps({ accessibilityLabel: 'Terminer' })
        .props.onPress(),
    );
    expect(remove).toHaveBeenCalledOnce();
    const route = control('run-recap');
    expect(renderedText(route)).toContain('Allure moyenne');
    expect(await readRuns(services.repo)).toHaveLength(0);
    const meters = root!.root.findByType(RunLogSheet).props.track.meters;
    if (!keep) await act(async () => control('run-log-route').props.onPress());
    await act(async () => control('run-log-save').props.onPress());
    const entries = await readRuns(services.repo);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.durationMinutes).toBe(5);
    expect(entries[0]?.distanceMeters).toBe(meters);
    const record = await readRunRecord(services.repo, entries[0]!);
    if (keep) expect(record?.track?.points).toHaveLength(31);
    else expect(record).toBeNull();
    await open({ date, tab: 'history' });
    await act(async () =>
      control('run-history-entry-' + entries[0]!.id).props.onPress(),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(root!.root.findAllByProps({ testID: 'run-recap' }).length > 0).toBe(
      keep,
    );
    watch.mockRestore();
  },
);
const watchRun = {
  date,
  startedAt: date + 'T07:30:00.000Z',
  endedAt: date + 'T08:00:00.000Z',
  meters: 5000,
  seconds: 1800,
  avgHeartRate: 145,
  avgCadence: 169,
  gain: 44,
  track: {
    meters: 5000,
    gain: 44,
    points: [
      { latitude: 42, longitude: 1, meters: 0, elapsedMs: 0 },
      { latitude: 42.04, longitude: 1, meters: 5000, elapsedMs: 1800000 },
    ],
  },
};

async function pressRun(id: string) {
  await act(async () => control(id).props.onPress());
}

it('shares a planned Garmin workout and previews the selected FIT without saving a route by default', async () => {
  const { repo } = services;
  const { plans } = await changeSchedule(repo, {
    action: 'plan',
    date,
    weeks: 1,
    workout: preset('interval', 'fr'),
  });
  const plan = plans[0]!;
  const share = vi.spyOn(garminFiles, 'shareGarminWorkout').mockResolvedValue();
  vi.spyOn(garminFiles, 'pickGarminRun').mockResolvedValue(watchRun);
  await open({ date, planId: plan.id });
  await pressRun('run-detail-garmin');
  await pressRun('garmin-run-export');
  expect(share).toHaveBeenCalledWith(plan, 'fr');
  await pressRun('garmin-run-file');
  expect(await readRuns(repo)).toEqual([]);
  expect(
    control('garmin-plan-' + plan.id).props.accessibilityState.checked,
  ).toBe(true);
  expect(control('garmin-run-route').props.accessibilityState.checked).toBe(
    false,
  );
  await pressRun('garmin-run-save');
  await pressRun('garmin-run-done');
  const [entry] = await readRuns(repo);
  expect(entry).toMatchObject({
    source: 'GARMIN',
    label: plan.title,
    externalEventId: runEventId(plan.id),
  });
  const record = await readRunRecord(repo, entry!);
  expect(record?.track).toBeUndefined();
  expect(record?.garmin).toMatchObject({ avgHeartRate: 145, avgCadence: 169 });
});

it('syncs only the requested Garmin run, saves the route on request and blocks a second import', async () => {
  const { repo } = services;
  const listRuns = vi
    .fn()
    .mockResolvedValue([{ ...watchRun, id: '52', title: 'Quais' }]);
  const downloadRun = vi.fn().mockResolvedValue(Uint8Array.of(1));
  Object.assign(services, {
    garmin: {
      subscribe: () => () => {},
      getSnapshot: () => ({ connected: true }),
      listRuns,
      downloadRun,
    },
  });
  vi.spyOn(garminFiles, 'readGarminFile').mockReturnValue(watchRun);
  await open({ date });
  await pressRun('running-garmin');
  expect(listRuns).not.toHaveBeenCalled();
  await pressRun('garmin-run-sync');
  expect(downloadRun).not.toHaveBeenCalled();
  await pressRun('garmin-result-52');
  expect(downloadRun).toHaveBeenCalledWith('52');
  await pressRun('garmin-run-route');
  await pressRun('garmin-run-save');
  await pressRun('garmin-run-done');
  await open({ date });
  expect(control('running-history').props.accessibilityState.selected).toBe(
    true,
  );
  const [entry] = await readRuns(repo);
  expect((await readRunRecord(repo, entry!))?.track).toEqual(watchRun.track);
  await pressRun('running-garmin');
  await pressRun('garmin-run-sync');
  expect(control('garmin-result-52').props.disabled).toBe(true);
  expect(await readRuns(repo)).toHaveLength(1);
});

it('keeps the import empty after picker cancellation and never imports summaries on auth failure', async () => {
  const { repo } = services;
  Object.assign(services, {
    garmin: {
      subscribe: () => () => {},
      getSnapshot: () => ({ connected: true }),
      listRuns: async () => [{ ...watchRun, id: '52', title: 'Quais' }],
      downloadRun: async () => {
        throw new GarminPersonalError('AUTH');
      },
    },
  });
  vi.spyOn(garminFiles, 'pickGarminRun').mockResolvedValue(null);
  await open({ date });
  await pressRun('running-garmin');
  await pressRun('garmin-run-file');
  await pressRun('garmin-run-sync');
  await pressRun('garmin-result-52');
  expect(renderedText(root!.root)).toContain('Clé refusée');
  expect(root!.root.findAllByProps({ testID: 'garmin-run-save' })).toHaveLength(
    0,
  );
  expect(await readRuns(repo)).toEqual([]);
});
