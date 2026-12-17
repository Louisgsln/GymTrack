import { beforeEach, expect, it } from 'vitest';
import type { GarminRun } from '../src/features/running/garminActivity';
import {
  garminPlanChoices,
  withGarminSummary,
} from '../src/features/running/garminMatch';
import { garminWorkoutName } from '../src/features/running/garminWorkout';
import {
  plansForDates,
  preset,
  runEventId,
} from '../src/features/running/runPlan';
import type { GarminRunSummary } from '../src/providers/garminPersonal';
import { EntityRepository } from '../src/repositories/entities';
import {
  importGarminRun,
  isRecordedRun,
} from '../src/services/garminRunImport';
import { readRunRecord } from '../src/services/runRecord';
import { changeSchedule, readDayRun, readRuns } from '../src/services/running';
import { setup } from './helpers/database';

const date = '2026-09-05';
const metrics = {
  avgHeartRate: 153,
  maxHeartRate: 177,
  avgCadence: 171,
  gain: 26,
};
const summary: GarminRunSummary = {
  id: '472991',
  title: 'Sortie du matin',
  date,
  startedAt: date + 'T08:00:00.000Z',
  meters: 5001.45,
  seconds: 1483,
  calories: 318,
  ...metrics,
};
const fit: GarminRun = {
  startedAt: summary.startedAt,
  endedAt: date + 'T08:25:10.000Z',
  date,
  meters: summary.meters,
  seconds: summary.seconds,
  calories: summary.calories,
  ...metrics,
  track: {
    meters: summary.meters,
    gain: metrics.gain,
    points: [
      { latitude: 46.78543, longitude: 2, meters: 0, elapsedMs: 0 },
      {
        latitude: 46.82543,
        longitude: 2,
        meters: summary.meters,
        elapsedMs: summary.seconds * 1000,
      },
    ],
  },
};
const options = { keepRoute: true, label: summary.title };
let system: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  system = await setup();
  return () => system.close();
});

async function scheduleRun() {
  return changeSchedule(system.repo, {
    action: 'plan',
    date,
    weeks: 1,
    workout: preset('tempo', 'fr'),
  });
}

it('preselects an explicitly opened plan or a matching Cime code, never just the date', async () => {
  const schedule = await scheduleRun();
  const plan = schedule.plans[0]!;
  expect(garminPlanChoices(fit, schedule, [])).toEqual({
    plans: [plan],
    selected: undefined,
  });
  expect(garminPlanChoices(fit, schedule, [], plan).selected).toEqual(plan);
  expect(
    garminPlanChoices({ date: '2026-09-06' }, schedule, [], plan).selected,
  ).toEqual(plan);
  const tagged = { date, workoutName: garminWorkoutName(plan).slice(0, 11) };
  expect(garminPlanChoices(tagged, schedule, []).selected).toEqual(plan);
  const legacy = {
    date,
    workoutName: tagged.workoutName.replace('Cime ', 'Orbit '),
  };
  expect(garminPlanChoices(legacy, schedule, []).selected).toEqual(plan);
  expect(
    garminPlanChoices(
      { date, workoutName: 'Cime 123456 Other' },
      schedule,
      [],
      plan,
    ).selected,
  ).toBeUndefined();
});

it('matches a weekly template to the correct occurrence and completes only that day', async () => {
  const { repo } = system;
  await scheduleRun();
  const schedule = await changeSchedule(repo, {
    action: 'createAssigned',
    date: '2026-08-29',
    workout: preset('easy', 'fr'),
  });
  const template = schedule.templates[0]!;
  const occurrence = plansForDates(schedule, [date]).find(
    (plan) => plan.weeklyId,
  )!;
  const tagged = { ...fit, workoutName: garminWorkoutName(template) };
  const { selected } = garminPlanChoices(tagged, schedule, []);
  expect(selected).toEqual(occurrence);
  expect(garminPlanChoices(fit, schedule, [], template).selected).toEqual(
    occurrence,
  );
  const result = await importGarminRun(repo, tagged, {
    ...options,
    plan: selected,
  });
  expect(result).toMatchObject({
    status: 'imported',
    entry: {
      externalEventId: runEventId(occurrence.id),
      label: template.title,
    },
  });
  const done = await readRuns(repo);
  expect(garminPlanChoices(tagged, schedule, done)).toEqual({
    plans: schedule.plans,
    selected: undefined,
  });
  expect(await readDayRun(repo, '2026-09-12')).toMatchObject({
    title: template.title,
    done: false,
  });
});

it('matches a Garmin template to its own weekly occurrence when two runs share a date', async () => {
  const first = await changeSchedule(system.repo, {
    action: 'createAssigned',
    date,
    workout: preset('easy', 'fr'),
  });
  const both = await changeSchedule(system.repo, {
    action: 'createAssigned',
    date,
    workout: preset('interval', 'fr'),
  });
  const [early, late] = plansForDates(both, [date]);
  const fromWatch = {
    ...fit,
    workoutName: garminWorkoutName(both.templates[0]!),
  };
  expect(garminPlanChoices(fromWatch, both, []).selected).toEqual(late);
  expect(garminPlanChoices(fit, both, [], first.templates[0]).selected).toEqual(
    early,
  );
  expect(garminPlanChoices(fit, both, [], both.templates[0]).selected).toEqual(
    late,
  );
  expect(garminPlanChoices(fit, both, []).selected).toBeUndefined();
});

it('fills missing fields from the matching Connect summary only', () => {
  const partial = {
    ...fit,
    avgHeartRate: undefined,
    date: '2026-09-04',
    avgCadence: 175,
  };
  expect(withGarminSummary(partial, summary)).toMatchObject({
    date,
    avgHeartRate: metrics.avgHeartRate,
    avgCadence: 175,
    track: fit.track,
    workoutName: summary.title,
  });
  expect(() =>
    withGarminSummary(fit, { ...summary, startedAt: date + 'T08:00:01.000Z' }),
  ).toThrow('INVALID_ACTIVITY');
});

it.each([true, false])(
  'deduplicates concurrent Connect and FIT imports (Connect first: %s)',
  async (apiFirst) => {
    const { repo, healthProgress, db } = system;
    const plan = (await scheduleRun()).plans[0]!;
    const api = () =>
      importGarminRun(repo, summary, { ...options, keepRoute: false });
    const file = () => importGarminRun(repo, fit, { ...options, plan });
    const results = await Promise.all(
      apiFirst ? [api(), file()] : [file(), api()],
    );
    expect(results.map((r) => r.status)).toEqual(['imported', 'duplicate']);
    const entries = await readRuns(repo);
    expect(entries).toHaveLength(1);
    expect(isRecordedRun(entries, date + 'T08:00:00.999Z')).toBe(true);
    expect(isRecordedRun(entries, date + 'T08:00:01.000Z')).toBe(false);
    expect(entries[0]?.endedAt).toEqual(apiFirst ? undefined : fit.endedAt);
    expect(
      await healthProgress.getDailyAggregate(date, { allowRecompute: false }),
    ).toMatchObject({ activityCalories: summary.calories });
    expect(
      await db.all(
        "SELECT entity_id FROM sync_queue WHERE entity_type='activity_entries'",
      ),
    ).toHaveLength(1);
  },
);

it('does not overwrite a completed plan or attach a run after the plan was removed', async () => {
  const { repo, healthProgress } = system;
  const plan = (await scheduleRun()).plans[0]!;
  const entry = await healthProgress.logActivity({
    diaryDate: date,
    activityType: 'RUNNING',
    label: plan.title,
    durationMinutes: 30,
    startedAt: date + 'T06:00:00.000Z',
    externalEventId: runEventId(plan.id),
  });
  expect(await importGarminRun(repo, fit, { ...options, plan })).toMatchObject({
    status: 'duplicate',
  });
  const removed = (await scheduleRun()).plans.find(
    (item) => item.id !== plan.id,
  )!;
  await changeSchedule(repo, { action: 'removePlan', id: removed.id });
  await expect(
    importGarminRun(repo, fit, { ...options, plan: removed }),
  ).rejects.toThrow('CONFLICT');
  expect(await readRuns(repo)).toEqual([entry]);
});

it('keeps watch metrics and the opted-in trace local and separate for each owner', async () => {
  const { repo, db } = system;
  const other = new EntityRepository(db, repo.runtime.id(), repo.runtime);
  const first = await importGarminRun(repo, fit, options);
  const second = await importGarminRun(other, fit, {
    ...options,
    keepRoute: false,
  });
  if (first.status !== 'imported' || second.status !== 'imported')
    throw new Error('Expected both imports');
  expect(first.entry).toMatchObject({
    source: 'GARMIN',
    activityType: 'RUNNING',
    diaryDate: date,
    startedAt: fit.startedAt,
    endedAt: fit.endedAt,
    durationMinutes: fit.seconds / 60,
    distanceMeters: fit.meters,
    caloriesEstimated: fit.calories,
  });
  expect(await readRunRecord(repo, first.entry)).toEqual({
    garmin: metrics,
    track: fit.track,
  });
  expect(await readRunRecord(other, first.entry)).toBeNull();
  expect(await readRunRecord(other, second.entry)).toEqual({ garmin: metrics });
  const optedOut = await db.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key=?',
    ['run-track:' + other.ownerId + ':' + second.entry.id],
  );
  expect(optedOut?.value).not.toMatch(/latitude|longitude|46\.78543|track/);
  const queue = await db.all('SELECT payload FROM sync_queue');
  expect(queue.length).toBeGreaterThanOrEqual(2);
  expect(JSON.stringify(queue)).not.toMatch(
    /latitude|longitude|46\.78543|HeartRate|avgCadence|localRun/i,
  );
});
