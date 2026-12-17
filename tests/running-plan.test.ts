import { beforeEach, describe, expect, it } from 'vitest';
import {
  decimalInput,
  linkedRuns,
  parseTime,
  plannedTotals,
  plansForDates,
  planSummary,
  preset,
  runEventId,
  targetLabel,
  upcomingPlan,
  weeklyTemplate,
  weeklyTemplates,
  workoutSchema,
  type RunPlan,
} from '../src/features/running/runPlan';
import { EntityRepository } from '../src/repositories/entities';
import {
  changeSchedule,
  readDayRun,
  readRuns,
  readSchedule,
} from '../src/services/running';
import { setup } from './helpers/database';

const easy = preset('easy', 'fr');
const intervals = preset('interval', 'fr');
const plan = {
  action: 'plan',
  workout: easy,
  date: '2026-08-03',
  weeks: 1,
} as const;

it('counts recovery only between repetitions and keeps distance separate from time', () => {
  expect(plannedTotals(intervals)).toEqual({ seconds: 1560, meters: 0 });
  const laps = { ...intervals, target: { meters: 400 } };
  expect(plannedTotals(laps)).toEqual({ seconds: 1200, meters: 2400 });
  expect(targetLabel(laps, 'km', 'fr')).toBe('6 × 400 m');
  expect(planSummary({ ...laps, pace: 300 }, 'km', 'fr')).toContain('5:00 /km');
  expect(
    targetLabel({ ...easy, target: { meters: 1609.344 } }, 'mi', 'en'),
  ).toBe('1 mi');
  expect(decimalInput(' 5,25 ')).toBe(5.25);
  expect(decimalInput('1.2.3')).toBeNaN();
  expect(parseTime('8', '05')).toBe(485);
  expect(parseTime('8', '60')).toBeNaN();
});

it('validates complete interval workouts, including the combined time and distance limits', () => {
  for (const patch of [
    { title: '  ' },
    { target: { seconds: 0 } },
    { target: { meters: -100 } },
    { repeats: 1.5 },
    { pace: 0 },
    { recovery: -1 },
    { note: 'x'.repeat(501) },
    { target: { seconds: 14400 } },
    { target: { meters: 90000 } },
  ]) {
    expect(workoutSchema.safeParse({ ...intervals, ...patch }).success).toBe(
      false,
    );
  }
});

describe('offline running schedule', () => {
  let system: Awaited<ReturnType<typeof setup>>;
  beforeEach(async () => {
    system = await setup();
    return () => system.close();
  });

  function complete(item: RunPlan) {
    return system.healthProgress.logActivity({
      activityType: 'RUNNING',
      diaryDate: item.date,
      externalEventId: runEventId(item.id),
      label: item.title,
      durationMinutes: 32,
      distanceMeters: 5500,
    });
  }

  it('projects one reusable template on multiple weekdays without a fixed end date or duplicate assignments', async () => {
    const { repo } = system;
    const date = '2026-03-22';
    const saved = await changeSchedule(repo, {
      action: 'createAssigned',
      workout: easy,
      date,
    });
    const template = saved.templates[0]!;
    const assign = { action: 'assign', templateId: template.id } as const;
    const sunday = plansForDates(saved, [date])[0]!;
    expect(sunday.weeklyId).toBeDefined();
    expect(await changeSchedule(repo, { ...assign, date })).toEqual(saved);
    expect(
      await changeSchedule(repo, { ...assign, date: '2026-03-29' }),
    ).toEqual(saved);
    await changeSchedule(repo, { ...assign, date: '2026-03-24' });
    const schedule = await readSchedule(repo);
    expect(schedule.plans).toHaveLength(0);
    expect(schedule.weekly).toHaveLength(2);
    expect(weeklyTemplate(schedule, '2026-03-15')).toBeUndefined();
    expect(weeklyTemplate(schedule, '2026-03-31')).toEqual(template);
    const dates = [
      '2036-03-30',
      '2026-03-29',
      date,
      '2026-03-24',
      date,
      '2026-03-25',
    ];
    const projected = plansForDates(schedule, dates);
    expect(projected.map((p) => p.date)).toEqual([
      date,
      '2026-03-24',
      '2026-03-29',
      '2036-03-30',
    ]);
    expect(projected[0]).toEqual(sunday);
    expect(new Set(projected.map((p) => p.id)).size).toBe(4);
    expect(await readDayRun(repo, date)).toEqual({
      ...sunday,
      done: false,
    });
    expect(upcomingPlan(schedule, '2026-03-30', new Map())?.date).toBe(
      '2026-03-31',
    );
    expect(upcomingPlan(schedule, '2036-03-30', new Map())?.date).toBe(
      '2036-03-30',
    );
  });

  it('preserves completed weekly snapshots across template edits and deletion, even when logged after midnight', async () => {
    const { repo, healthProgress } = system;
    const dates = ['2026-08-03', '2026-08-10', '2026-08-17'];
    const saved = await changeSchedule(repo, {
      action: 'createAssigned',
      date: plan.date,
      workout: easy,
    });
    const template = saved.templates[0]!;
    const original = plansForDates(saved, dates);
    const first = original[0]!;
    const activity = await healthProgress.logActivity({
      diaryDate: '2026-08-04',
      activityType: 'RUNNING',
      label: first.title,
      externalEventId: runEventId(first.id),
      durationMinutes: 33,
    });
    const edited = await changeSchedule(repo, {
      action: 'template',
      id: template.id,
      workout: intervals,
    });
    const updated = plansForDates(edited, dates);
    expect(updated[0]).toEqual(first);
    expect(updated[1]).toMatchObject({ ...intervals, id: original[1]!.id });
    expect(await readDayRun(repo, plan.date)).toEqual({
      ...first,
      done: true,
    });
    expect(upcomingPlan(edited, plan.date, linkedRuns([activity]))).toEqual(
      updated[1],
    );
    await complete(updated[1]!);
    await changeSchedule(repo, { action: 'removeTemplate', id: template.id });
    const after = await readSchedule(repo);
    expect(after.templates).toHaveLength(0);
    expect(weeklyTemplate(after, '2026-08-17')).toBeUndefined();
    expect(plansForDates(after, dates)).toEqual(updated.slice(0, 2));
    expect(
      upcomingPlan(after, plan.date, linkedRuns(await readRuns(repo))),
    ).toBeUndefined();
    await expect(
      changeSchedule(repo, { action: 'removePlan', id: first.id }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
  });

  it('adds and clears several weekly runs from the selected date, keeping completed and dated runs', async () => {
    const { repo } = system;
    const dated = (await changeSchedule(repo, { ...plan, weeks: 4 })).plans;
    const saved = await changeSchedule(repo, {
      action: 'createAssigned',
      date: plan.date,
      workout: intervals,
    });
    const dates = dated.map((p) => p.date);
    const weekly = plansForDates(saved, dates).filter((p) => p.weeklyId);
    const completed = weekly[1]!;
    const run = await complete(completed);
    const added = await changeSchedule(repo, {
      action: 'createAssigned',
      date: completed.date,
      workout: easy,
    });
    const entries = plansForDates(added, dates);
    expect(entries.filter((p) => !p.weeklyId)).toEqual(dated);
    expect(entries.filter((p) => p.weeklyId).map((p) => p.title)).toEqual([
      intervals.title,
      intervals.title,
      easy.title,
      intervals.title,
      easy.title,
      intervals.title,
      easy.title,
    ]);
    expect(await readDayRun(repo, completed.date)).toEqual({
      ...dated[1]!,
      done: false,
    });
    const clear = {
      action: 'assign',
      templateId: null,
      date: dates[2]!,
    } as const;
    const cleared = await changeSchedule(repo, clear);
    expect(await changeSchedule(repo, clear)).toEqual(cleared);
    expect(weeklyTemplate(cleared, dates[0]!)).toEqual(saved.templates[0]);
    expect(weeklyTemplate(cleared, dates[3]!)).toBeUndefined();
    expect(plansForDates(cleared, dates).filter((p) => p.weeklyId)).toEqual(
      entries.filter((p) => p.weeklyId && p.date <= completed.date),
    );
    expect(await readRuns(repo)).toEqual([run]);
    expect(upcomingPlan(cleared, dates[2]!, new Map())).toEqual(dated[2]);
  });

  it('keeps weekly assignments independent after completion, edits and individual removal', async () => {
    const { repo } = system;
    const date = plan.date;
    const next = '2026-08-10';
    const first = await changeSchedule(repo, {
      action: 'createAssigned',
      date,
      workout: easy,
    });
    const second = await changeSchedule(repo, {
      action: 'template',
      workout: intervals,
    });
    const a = first.templates[0]!;
    const b = second.templates[0]!;
    const add = { action: 'assign', date, templateId: b.id } as const;
    const both = await changeSchedule(repo, add);
    expect(await changeSchedule(repo, add)).toEqual(both);
    expect(weeklyTemplates(both, date)).toEqual([a, b]);
    const [early, late] = plansForDates(both, [date]);
    expect(early!.id).not.toBe(late!.id);
    const logged = await complete(early!);
    const edited = await changeSchedule(repo, {
      action: 'template',
      id: a.id,
      workout: { ...easy, title: 'Footing' },
    });
    expect(plansForDates(edited, [date])).toEqual([early, late]);
    expect(upcomingPlan(edited, date, linkedRuns([logged]))).toEqual(late);
    expect(await readDayRun(repo, date)).toEqual({ ...late, done: false });
    await complete(late!);
    const removed = await changeSchedule(repo, {
      action: 'unassign',
      date,
      templateId: b.id,
    });
    expect(plansForDates(removed, [date])).toEqual([early, late]);
    expect(weeklyTemplates(removed, date).map((t) => t.id)).toEqual([a.id]);
    expect(plansForDates(removed, [next]).map((p) => p.title)).toEqual([
      'Footing',
    ]);
    expect(await readDayRun(repo, date)).toMatchObject({ done: true });
    const cleared = await changeSchedule(repo, {
      action: 'assign',
      date,
      templateId: null,
    });
    expect(plansForDates(cleared, [date, next])).toEqual([early, late]);
  });

  it('finds the first uncompleted weekly occurrence even if the whole visible week is finished', async () => {
    const { repo } = system;
    const saved = await changeSchedule(repo, {
      action: 'createAssigned',
      date: '2027-01-04',
      workout: easy,
    });
    const first = upcomingPlan(saved, '2026-09-05', new Map())!;
    expect(first.date).toBe('2027-01-04');
    const done = linkedRuns([await complete(first)]);
    expect(upcomingPlan(saved, '2027-01-04', done)?.date).toBe('2027-01-11');
    const cleared = await changeSchedule(repo, {
      action: 'assign',
      date: first.date,
      templateId: null,
    });
    expect(upcomingPlan(cleared, '2027-01-04', done)).toBeUndefined();
    expect(plansForDates(cleared, [first.date])).toEqual([first]);
  });

  it('lets an earlier run continue alongside a later one without duplicating either template', async () => {
    const { repo } = system;
    const later = await changeSchedule(repo, {
      action: 'createAssigned',
      date: '2026-09-20',
      workout: intervals,
    });
    const original = plansForDates(later, ['2026-09-20'])[0]!;
    const earlier = await changeSchedule(repo, {
      action: 'createAssigned',
      date: '2026-09-13',
      workout: easy,
    });
    expect(weeklyTemplate(earlier, '2026-09-13')?.title).toBe(easy.title);
    const both = plansForDates(earlier, ['2026-09-20']);
    expect(both).toEqual([
      original,
      expect.objectContaining({ title: easy.title }),
    ]);
    expect(weeklyTemplates(earlier, '2026-09-27').map((t) => t.title)).toEqual([
      intervals.title,
      easy.title,
    ]);
    const extended = await changeSchedule(repo, {
      action: 'assign',
      date: '2026-09-13',
      templateId: later.templates[0]!.id,
    });
    expect(weeklyTemplates(extended, '2026-09-13')).toHaveLength(2);
    expect(plansForDates(extended, ['2026-09-20'])).toEqual(both);
    const edited = await changeSchedule(repo, {
      action: 'assign',
      date: '2026-09-27',
      templateId: null,
    });
    expect(plansForDates(edited, ['2026-09-20'])).toEqual(both);
    expect(weeklyTemplate(edited, '2026-09-27')).toBeUndefined();
    const cleared = await changeSchedule(repo, {
      action: 'assign',
      date: '2026-09-13',
      templateId: null,
    });
    expect(weeklyTemplate(cleared, '2026-09-13')).toBeUndefined();
    expect(plansForDates(cleared, ['2026-09-20'])).toEqual([original]);
    expect(upcomingPlan(cleared, '2026-09-13', new Map())?.date).toBe(
      '2026-09-20',
    );
  });

  it('releases the frozen occurrence when a log is deleted without overriding a new assignment', async () => {
    const { repo, healthProgress } = system;
    const first = await changeSchedule(repo, {
      action: 'createAssigned',
      date: plan.date,
      workout: easy,
    });
    const original = plansForDates(first, [plan.date])[0]!;
    const logged = await complete(original);
    await changeSchedule(repo, {
      action: 'unassign',
      date: plan.date,
      templateId: first.templates[0]!.id,
    });
    const replaced = await changeSchedule(repo, {
      action: 'createAssigned',
      date: plan.date,
      workout: intervals,
    });
    const [snapshot, additional] = plansForDates(replaced, [plan.date]);
    expect(snapshot).toEqual(original);
    expect(additional?.title).toBe(intervals.title);
    const next = plansForDates(replaced, ['2026-08-10'])[0]!;
    await healthProgress.deleteActivity(logged.id);
    const refreshed = await readSchedule(repo);
    expect(await readDayRun(repo, plan.date)).toMatchObject({
      title: intervals.title,
      done: false,
    });
    expect(upcomingPlan(refreshed, plan.date, new Map())).toMatchObject({
      date: plan.date,
      title: intervals.title,
    });
    expect(plansForDates(refreshed, ['2026-08-10'])).toEqual([next]);
    const cleared = await changeSchedule(repo, {
      action: 'assign',
      date: plan.date,
      templateId: null,
    });
    expect(plansForDates(cleared, [plan.date, '2026-08-10'])).toEqual([]);
  });

  it('rolls back invalid weekly creations and rejects missing template references', async () => {
    const { repo } = system;
    await expect(
      changeSchedule(repo, {
        action: 'createAssigned',
        date: '2026-02-29',
        workout: easy,
      }),
    ).rejects.toThrow();
    await expect(
      changeSchedule(repo, {
        action: 'createAssigned',
        date: plan.date,
        workout: { ...easy, title: ' ' },
      }),
    ).rejects.toThrow();
    await expect(
      changeSchedule(repo, {
        action: 'assign',
        date: plan.date,
        templateId: repo.runtime.id(),
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await readSchedule(repo)).toEqual({ templates: [], plans: [] });
  });

  it('saves a template, then edits and removes it without rewriting a planned copy', async () => {
    const { repo } = system;
    expect(await readSchedule(repo)).toEqual({ templates: [], plans: [] });
    const { templates } = await changeSchedule(repo, {
      action: 'template',
      workout: { ...intervals, title: '  Piste  ' },
    });
    const template = templates[0]!;
    expect(template.title).toBe('Piste');
    const { plans } = await changeSchedule(repo, {
      ...plan,
      workout: template,
    });
    expect(plans[0]!.id).not.toBe(template.id);
    expect(plans[0]!.seriesId).toBeUndefined();
    await changeSchedule(repo, {
      action: 'template',
      id: template.id,
      workout: easy,
    });
    expect((await readSchedule(repo)).templates).toEqual([
      { ...easy, id: template.id },
    ]);
    await changeSchedule(repo, { action: 'removeTemplate', id: template.id });
    expect(await readSchedule(repo)).toEqual({ templates: [], plans });
    expect(plans[0]!.title).toBe('Piste');
    expect(await readRuns(repo)).toEqual([]);
  });

  it('preserves weekly civil dates across DST and moves only the edited occurrence', async () => {
    const { repo } = system;
    const { plans } = await changeSchedule(repo, {
      ...plan,
      date: '2026-03-22',
      weeks: 3,
      workout: { ...easy, note: 'Trail', pace: 360 },
    });
    expect(plans.map((item) => item.date)).toEqual([
      '2026-03-22',
      '2026-03-29',
      '2026-04-05',
    ]);
    const first = plans[0]!;
    const middle = plans[1]!;
    const last = plans[2]!;
    expect(first.seriesId).toBeDefined();
    expect(new Set(plans.map((item) => item.seriesId)).size).toBe(1);
    expect(new Set(plans.map((item) => item.id)).size).toBe(3);
    await changeSchedule(repo, {
      ...plan,
      id: middle.id,
      date: '2026-04-06',
      workout: intervals,
    });
    const moved = {
      ...intervals,
      id: middle.id,
      seriesId: middle.seriesId,
      date: '2026-04-06',
    };
    expect((await readSchedule(repo)).plans).toEqual([first, last, moved]);
    await changeSchedule(repo, { action: 'removePlan', id: last.id });
    expect((await readSchedule(repo)).plans).toEqual([first, moved]);
  });

  it('rolls back invalid repetitions, dates and replacement workouts', async () => {
    const { repo } = system;
    const saved = await changeSchedule(repo, plan);
    const id = saved.plans[0]!.id;
    for (const patch of [
      { weeks: 0 },
      { weeks: 53 },
      { weeks: 1.5 },
      { date: '2026-02-29' },
      { id, date: '2026-04-31' },
      { id, workout: { ...easy, repeats: 0 } },
    ]) {
      await expect(
        changeSchedule(repo, { ...plan, ...patch }),
      ).rejects.toThrow();
    }
    expect(await readSchedule(repo)).toEqual(saved);
  });

  it('keeps schedules, completion checks and run history scoped to the owner on one database', async () => {
    const { repo } = system;
    const other = new EntityRepository(
      repo.db,
      repo.runtime.id(),
      repo.runtime,
    );
    await changeSchedule(repo, { action: 'template', workout: intervals });
    const original = await changeSchedule(repo, plan);
    expect(await readSchedule(other)).toEqual({ templates: [], plans: [] });
    await expect(
      changeSchedule(other, {
        action: 'removePlan',
        id: original.plans[0]!.id,
      }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const foreign = (await changeSchedule(other, plan)).plans[0]!;
    // A matching event ID in another account cannot lock this occurrence.
    const run = await complete(foreign);
    expect(await readRuns(repo)).toEqual([run]);
    expect(await readRuns(other)).toEqual([]);
    await changeSchedule(other, { action: 'removePlan', id: foreign.id });
    expect(await readSchedule(repo)).toEqual(original);
  });

  it('keeps the original calendar slot when the actual run crosses midnight', async () => {
    const { repo, healthProgress } = system;
    const planned = (await changeSchedule(repo, plan)).plans[0]!;
    await healthProgress.logActivity({
      activityType: 'RUNNING',
      diaryDate: '2026-08-04',
      externalEventId: runEventId(planned.id),
      label: planned.title,
      durationMinutes: 24,
    });
    expect(await readDayRun(repo, '2026-08-03')).toEqual({
      ...planned,
      done: true,
    });
    expect(await readDayRun(repo, '2026-08-04')).toBeNull();
  });

  it('links only live runs, protects completed plans and unlocks them after deleting the run', async () => {
    const { repo, healthProgress } = system;
    const item = (await changeSchedule(repo, plan)).plans[0]!;
    const activity = {
      diaryDate: '2026-08-04',
      durationMinutes: 12,
      label: 'Parc',
    };
    const manual = await healthProgress.logActivity({
      ...activity,
      activityType: 'RUNNING',
    });
    await healthProgress.logActivity({
      ...activity,
      activityType: 'WALKING',
      externalEventId: runEventId(item.id),
    });
    expect(await readDayRun(repo, item.date)).toEqual({
      ...item,
      done: false,
    });
    const done = await complete(item);
    expect(await readDayRun(repo, item.date)).toEqual({
      ...item,
      done: true,
    });
    expect(await readRuns(repo)).toEqual([manual, done]);
    expect(linkedRuns(await readRuns(repo))).toEqual(
      new Map([[item.id, done]]),
    );
    const remove = { action: 'removePlan', id: item.id } as const;
    await expect(changeSchedule(repo, remove)).rejects.toMatchObject({
      code: 'CONFLICT',
    });
    await expect(
      changeSchedule(repo, { ...plan, id: item.id, date: '2026-08-08' }),
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await healthProgress.deleteActivity(done.id);
    expect(await readDayRun(repo, item.date)).toEqual({
      ...item,
      done: false,
    });
    expect(await readRuns(repo)).toEqual([manual]);
    expect(linkedRuns(await repo.list('activity_entries')).size).toBe(0);
    await changeSchedule(repo, remove);
    expect((await readSchedule(repo)).plans).toEqual([]);
  });

  it('removes this and following uncompleted occurrences only from the chosen series', async () => {
    const { repo } = system;
    const { plans } = await changeSchedule(repo, { ...plan, weeks: 5 });
    const completed = await complete(plans[2]!);
    const unrelated = await changeSchedule(repo, {
      ...plan,
      workout: intervals,
      date: plans[3]!.date,
      weeks: 2,
    });
    await changeSchedule(repo, {
      action: 'removePlan',
      id: plans[1]!.id,
      following: true,
    });
    const remaining = (await readSchedule(repo)).plans;
    expect(remaining).toEqual([
      plans[0],
      plans[2],
      ...unrelated.plans.filter((item) => item.seriesId !== plans[0]!.seriesId),
    ]);
    expect(await readRuns(repo)).toEqual([completed]);
  });
});
