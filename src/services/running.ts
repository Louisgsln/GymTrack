import type { EntityRepository } from '../repositories/entities';
import type { SqlConnection } from '../database/connection';
import { activityEntrySchema } from '../types/healthProgress';
import { DomainError } from '../utils/errors';
import { isValidDiaryDate } from '../features/nutrition/diaryOperations';
import { weekdayForDate } from '../features/programs/week';
import {
  plansForDates,
  repeatPlan,
  runEventId,
  scheduleSchema,
  weeklyTemplate,
  workoutSchema,
  type RunSchedule,
  type RunWorkout,
} from '../features/running/runPlan';

export type ScheduleChange =
  | {
      action: 'plan';
      workout: RunWorkout;
      date: string;
      weeks: number;
      id?: string;
    }
  | { action: 'template'; workout: RunWorkout; id?: string }
  | { action: 'assign'; date: string; templateId: string | null }
  | { action: 'createAssigned'; date: string; workout: RunWorkout }
  | { action: 'removeTemplate'; id: string }
  | { action: 'removePlan'; id: string; following?: boolean };

const scheduleKey = (repo: EntityRepository) =>
  'running-schedule:' + repo.ownerId;

async function loadSchedule(
  repo: EntityRepository,
  tx: SqlConnection,
  forChange: boolean,
) {
  const row = await tx.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key=?',
    [scheduleKey(repo)],
  );
  const data: RunSchedule = row
    ? scheduleSchema.parse(JSON.parse(row.value))
    : { plans: [], templates: [] };
  const snapshots = data.plans.some((item) => item.weeklyId);
  const done =
    forChange || snapshots ? await completedIds(repo, tx) : new Set<string>();
  // A deleted activity releases its slot to the current weekly template.
  if (snapshots)
    data.plans = data.plans.filter(
      (item) => !item.weeklyId || done.has(runEventId(item.id)),
    );
  return { data, done };
}

export async function readSchedule(
  repo: EntityRepository,
  tx: SqlConnection = repo.db,
): Promise<RunSchedule> {
  return (await loadSchedule(repo, tx, false)).data;
}

// A planned run may be completed on another date, including across midnight.
export async function readDayRun(repo: EntityRepository, date: string) {
  const plans = plansForDates(await readSchedule(repo), [date]);
  if (!plans.length) return null;
  const rows = await repo.db.all<{ external_event_id: string }>(
    `SELECT external_event_id FROM activity_entries
      WHERE owner_id=? AND deleted_at IS NULL
      AND json_extract(payload,'$.activityType')='RUNNING'
      AND external_event_id IN (SELECT value FROM json_each(?))`,
    [repo.ownerId, JSON.stringify(plans.map((plan) => runEventId(plan.id)))],
  );
  const linked = new Set(rows.map((r) => r.external_event_id));
  const next = plans.find((plan) => !linked.has(runEventId(plan.id)));
  const current = next ?? plans[0]!;
  return { ...current, done: !next };
}

export async function readRuns(repo: EntityRepository) {
  const rows = await repo.db.all<{ payload: string }>(
    "SELECT payload FROM activity_entries WHERE owner_id=? AND deleted_at IS NULL AND json_extract(payload,'$.activityType')='RUNNING' ORDER BY diary_date DESC, rowid DESC",
    [repo.ownerId],
  );
  return rows.map(({ payload }) =>
    activityEntrySchema.parse(JSON.parse(payload)),
  );
}

async function completedIds(repo: EntityRepository, tx: SqlConnection) {
  const rows = await tx.all<{ external_event_id: string }>(
    `SELECT external_event_id FROM activity_entries
      WHERE owner_id=? AND deleted_at IS NULL AND external_event_id LIKE 'orbit:run:%'
      AND json_extract(payload,'$.activityType')='RUNNING'`,
    [repo.ownerId],
  );
  return new Set(rows.map((r) => r.external_event_id));
}

// Keep the occurrence's original workout and event ID before a template or
// weekday changes. The log date may differ from the planned date.
function freezeCompleted(data: RunSchedule, done: ReadonlySet<string>) {
  if (!data.weekly?.length) return;
  const dates = new Set<string>();
  for (const event of done) {
    if (!event.startsWith(runEventId('weekly:'))) continue;
    const date = event.slice(-10);
    if (isValidDiaryDate(date)) dates.add(date);
  }
  for (const item of data.plans) if (item.weeklyId) dates.delete(item.date);
  for (const item of plansForDates(data, [...dates])) {
    if (item.weeklyId && done.has(runEventId(item.id))) data.plans.push(item);
  }
}

export async function changeSchedule(
  repo: EntityRepository,
  change: ScheduleChange,
): Promise<RunSchedule> {
  return repo.db.transaction(async (tx) => {
    const { data, done } = await loadSchedule(repo, tx, true);
    const id = () => repo.runtime.id();
    if (change.action === 'assign' || change.action === 'createAssigned') {
      const { date } = change;
      const weekday = weekdayForDate(date);
      let templateId: string | null;
      if (change.action === 'createAssigned') {
        templateId = id();
        data.templates.unshift({
          ...workoutSchema.parse(change.workout),
          id: templateId,
        });
      } else {
        templateId = change.templateId;
        if (
          templateId !== null &&
          !data.templates.some((item) => item.id === templateId)
        )
          throw new DomainError('NOT_FOUND');
        if ((weeklyTemplate(data, date)?.id ?? null) === templateId)
          return data;
      }
      freezeCompleted(data, done);
      // Only replace the interval containing this day. A later assignment or
      // explicit end of the current rule is already a decision for that date.
      data.weekly ??= [];
      const currentOrNext = data.weekly
        .filter(
          (rule) => rule.weekday === weekday && (!rule.end || rule.end > date),
        )
        .sort((a, b) => a.start.localeCompare(b.start))[0];
      const end =
        currentOrNext && currentOrNext.start > date
          ? currentOrNext.start
          : currentOrNext?.end;
      if (currentOrNext?.start === date)
        data.weekly = data.weekly.filter(
          (rule) => rule.id !== currentOrNext.id,
        );
      else if (currentOrNext && currentOrNext.start < date)
        currentOrNext.end = date;
      if (templateId)
        data.weekly.push({
          id: id(),
          templateId,
          weekday,
          start: date,
          ...(end && { end }),
        });
    } else if (
      change.action === 'template' ||
      change.action === 'removeTemplate'
    ) {
      if (change.id && !data.templates.some((t) => t.id === change.id))
        throw new DomainError('NOT_FOUND');
      if (change.id) freezeCompleted(data, done);
      data.templates = data.templates.filter((t) => t.id !== change.id);
      if (change.action === 'removeTemplate' && data.weekly)
        data.weekly = data.weekly.filter(
          (rule) => rule.templateId !== change.id,
        );
      if (change.action === 'template')
        data.templates.unshift({
          ...workoutSchema.parse(change.workout),
          id: change.id ?? id(),
        });
    } else if (change.action === 'plan' && !change.id) {
      data.plans.push(
        ...repeatPlan(change.workout, change.date, change.weeks, id),
      );
    } else {
      if (change.id && done.has(runEventId(change.id)))
        throw new DomainError('CONFLICT');
      const previous = data.plans.find((p) => p.id === change.id);
      if (!previous) throw new DomainError('NOT_FOUND');
      if (change.action === 'plan') {
        Object.assign(
          previous,
          { note: undefined, pace: undefined },
          workoutSchema.parse(change.workout),
          { date: change.date },
        );
      } else {
        data.plans = data.plans.filter(
          (p) =>
            p.id !== previous.id &&
            !(
              change.following &&
              previous.seriesId &&
              p.seriesId === previous.seriesId &&
              p.date >= previous.date &&
              !done.has(runEventId(p.id))
            ),
        );
      }
    }
    data.plans.sort((a, b) => a.date.localeCompare(b.date));
    const parsed = scheduleSchema.parse(data);
    await tx.run(
      'INSERT INTO local_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value',
      [scheduleKey(repo), JSON.stringify(parsed)],
    );
    return parsed;
  });
}
