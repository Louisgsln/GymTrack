import { z } from 'zod';
import { shiftDiaryDate } from '../nutrition/diaryOperations';
import { weekdayForDate } from '../programs/week';
import {
  formatDuration,
  formatPace,
  metersPerUnit,
  type RunUnit,
} from './runStats';
import type { ActivityEntry } from '../../types/healthProgress';

export type Locale = 'fr' | 'en';
export const kinds = ['easy', 'interval', 'tempo', 'long'] as const;
export type RunKind = (typeof kinds)[number];
const duration = z.number().int().min(0).max(86400);
export const workoutSchema = z
  .object({
    title: z.string().trim().min(1).max(100),
    kind: z.enum(kinds),
    target: z.union([
      z.object({ seconds: duration.positive() }),
      z.object({ meters: z.number().positive().max(500000) }),
    ]),
    warmup: duration,
    cooldown: duration,
    repeats: z.number().int().min(1).max(100),
    recovery: duration,
    pace: z.number().positive().max(3600).optional(),
    note: z.string().trim().max(500).optional(),
  })
  .refine((value) => {
    const seconds =
      value.warmup + value.cooldown + (value.repeats - 1) * value.recovery;
    return 'seconds' in value.target
      ? seconds + value.repeats * value.target.seconds <= 86400
      : seconds < 86400 && value.repeats * value.target.meters <= 500000;
  });
export type RunWorkout = z.infer<typeof workoutSchema>;
const occurrenceId = z.templateLiteral([
  'weekly:',
  z.uuid(),
  ':',
  z.iso.date(),
]);
export const planSchema = workoutSchema.and(
  z.object({
    id: z.union([z.uuid(), occurrenceId]),
    date: z.iso.date(),
    seriesId: z.uuid().optional(),
    weeklyId: z.uuid().optional(),
  }),
);
export type RunPlan = z.infer<typeof planSchema>;
export const templateSchema = workoutSchema.and(z.object({ id: z.uuid() }));
export type RunTemplate = z.infer<typeof templateSchema>;
const weeklySchema = z.object({
  id: z.uuid(),
  templateId: z.uuid(),
  weekday: z.number().int().min(1).max(7),
  start: z.iso.date(),
  // Exclusive date of replacement or cancellation. Omit for an open series.
  end: z.iso.date().optional(),
});
type WeeklyRun = z.infer<typeof weeklySchema>;
export const scheduleSchema = z.object({
  plans: z.array(planSchema),
  templates: z.array(templateSchema),
  weekly: z.array(weeklySchema).optional(),
});
export type RunSchedule = z.infer<typeof scheduleSchema>;

export function weeklyRules(schedule: RunSchedule, date: string) {
  const weekday = weekdayForDate(date);
  return (schedule.weekly ?? []).filter(
    (rule) =>
      rule.weekday === weekday &&
      rule.start <= date &&
      (!rule.end || date < rule.end),
  );
}

export function weeklyTemplates(schedule: RunSchedule, date: string) {
  return weeklyRules(schedule, date).flatMap((rule) => {
    const template = schedule.templates.find(
      (item) => item.id === rule.templateId,
    );
    return template ? [template] : [];
  });
}

export function weeklyTemplate(
  schedule: RunSchedule,
  date: string,
): RunTemplate | undefined {
  return weeklyTemplates(schedule, date)[0];
}

function occurrence(
  template: RunTemplate,
  rule: WeeklyRun,
  date: string,
): RunPlan {
  return {
    ...template,
    id: `weekly:${rule.id}:${date}`,
    date,
    weeklyId: rule.id,
  };
}

/** A completed snapshot replaces only its own occurrence, not its siblings on the same day. */
export function plansForDates(
  schedule: RunSchedule,
  dates: readonly string[],
): RunPlan[] {
  const requested = new Set(dates);
  const plans = schedule.plans.filter((item) => requested.has(item.date));
  const frozen = new Set(plans.map((item) => item.id));
  const templates = new Map(schedule.templates.map((item) => [item.id, item]));
  for (const date of requested) {
    for (const rule of weeklyRules(schedule, date)) {
      const template = templates.get(rule.templateId);
      if (!template) continue;
      const item = occurrence(template, rule, date);
      if (!frozen.has(item.id)) plans.push(item);
    }
  }
  return plans.sort((a, b) => a.date.localeCompare(b.date));
}

export function upcomingPlan(
  schedule: RunSchedule,
  today: string,
  completed: ReadonlyMap<string, unknown>,
): RunPlan | undefined {
  let next: RunPlan | undefined;
  const frozen = new Set<string>();
  for (const plan of schedule.plans) {
    if (plan.date < today) continue;
    if (plan.weeklyId) frozen.add(plan.id);
    if (!completed.has(plan.id) && (!next || plan.date < next.date))
      next = plan;
  }
  const weekday = weekdayForDate(today);
  for (const rule of schedule.weekly ?? []) {
    if (rule.end && rule.end <= today) continue;
    const template = schedule.templates.find(
      (item) => item.id === rule.templateId,
    );
    if (!template) continue;
    let date =
      rule.start > today
        ? rule.start
        : shiftDiaryDate(today, (rule.weekday - weekday + 7) % 7);
    while ((!rule.end || date < rule.end) && (!next || date < next.date)) {
      const item = occurrence(template, rule, date);
      if (!frozen.has(item.id) && !completed.has(item.id)) {
        next = item;
        break;
      }
      date = shiftDiaryDate(date, 7);
    }
  }
  return next;
}

export function kindName(kind: RunKind, locale: Locale) {
  return (
    locale === 'fr'
      ? {
          easy: 'Footing',
          interval: 'Fractionné',
          tempo: 'Tempo',
          long: 'Sortie longue',
        }
      : {
          easy: 'Easy run',
          interval: 'Intervals',
          tempo: 'Tempo',
          long: 'Long run',
        }
  )[kind];
}
export function preset(kind: RunKind, locale: Locale): RunWorkout {
  const base = {
    kind,
    title: kindName(kind, locale),
    warmup: 0,
    cooldown: 0,
    repeats: 1,
    recovery: 0,
  };
  switch (kind) {
    case 'easy':
      return { ...base, target: { seconds: 1800 } };
    case 'interval':
      return {
        ...base,
        target: { seconds: 60 },
        repeats: 6,
        recovery: 60,
        warmup: 600,
        cooldown: 300,
      };
    case 'tempo':
      return { ...base, target: { seconds: 1200 }, warmup: 600, cooldown: 300 };
    case 'long':
      return { ...base, target: { seconds: 3600 } };
  }
}
export function timeLabel(seconds: number, locale: Locale) {
  if (seconds < 60) return seconds + ' s';
  if (seconds % 60 !== 0) return formatDuration(seconds);
  const minutes = seconds / 60;
  if (minutes < 60) return minutes + ' min';
  return (
    Math.floor(minutes / 60) +
    ' h' +
    (minutes % 60 ? ' ' + String(minutes % 60).padStart(2, '0') : '') +
    (locale === 'en' && minutes % 60 ? ' min' : '')
  );
}
export function targetLabel(
  workout: RunWorkout,
  unit: RunUnit,
  locale: Locale,
) {
  const t = workout.target;
  const target =
    'seconds' in t
      ? timeLabel(t.seconds, locale)
      : unit === 'km' && t.meters < 1000
        ? Math.round(t.meters) + ' m'
        : (t.meters / metersPerUnit(unit)).toLocaleString(locale, {
            maximumFractionDigits: 3,
          }) +
          ' ' +
          unit;
  return (workout.repeats > 1 ? workout.repeats + ' × ' : '') + target;
}
export function plannedTotals(workout: RunWorkout) {
  const { warmup, cooldown, recovery, repeats, target } = workout;
  const extra = warmup + cooldown + recovery * (repeats - 1);
  return 'seconds' in target
    ? { seconds: target.seconds * repeats + extra, meters: 0 }
    : { seconds: extra, meters: target.meters * repeats };
}
export function planSummary(
  workout: RunWorkout,
  unit: RunUnit,
  locale: Locale,
) {
  const parts = [targetLabel(workout, unit, locale)];
  const total = plannedTotals(workout);
  if (workout.pace) parts.push(formatPace(workout.pace, unit) + ' /' + unit);
  else if (
    total.seconds &&
    (workout.repeats > 1 || workout.warmup || workout.cooldown)
  )
    parts.push(
      (total.meters ? '+ ' : '') +
        timeLabel(total.seconds, locale) +
        (total.meters ? '' : locale === 'fr' ? ' au total' : ' total'),
    );
  return parts.join(' · ');
}
export const runEventId = (planId: string) => 'orbit:run:' + planId;
export function linkedRuns(entries: readonly ActivityEntry[]) {
  const map = new Map<string, ActivityEntry>();
  for (const entry of entries) {
    if (
      entry.activityType === 'RUNNING' &&
      !entry.deletedAt &&
      entry.externalEventId?.startsWith('orbit:run:')
    )
      map.set(entry.externalEventId.slice('orbit:run:'.length), entry);
  }
  return map;
}
export function repeatPlan(
  workout: RunWorkout,
  date: string,
  weeks: number,
  id: () => string,
): RunPlan[] {
  z.iso.date().parse(date);
  z.number().int().min(1).max(52).parse(weeks);
  const seriesId = weeks > 1 ? id() : undefined;
  return Array.from({ length: weeks }, (_, i) =>
    planSchema.parse({
      ...workout,
      date: shiftDiaryDate(date, 7 * i),
      seriesId,
      id: id(),
    }),
  );
}
export function decimalInput(text: string) {
  const value = text.trim().replace(',', '.');
  return /^\d+(?:\.\d+)?$/.test(value) ? Number(value) : NaN;
}
export function parseTime(minutes: string, seconds: string) {
  const m = minutes.trim() || '0',
    s = seconds.trim() || '0';
  if (!/^\d+$/.test(m) || !/^\d+$/.test(s) || Number(s) >= 60) return NaN;
  return Number(m) * 60 + Number(s);
}
