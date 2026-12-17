import type { ActivityEntry } from '../../types/healthProgress';
import {
  linkedRuns,
  plansForDates,
  weeklyRules,
  type RunPlan,
  type RunSchedule,
  type RunTemplate,
} from './runPlan';
import { garminWorkoutCode } from './garminCode';
import type { GarminRun } from './garminActivity';
import type { GarminRunSummary } from '../../providers/garminPersonal';
import { DomainError } from '../../utils/errors';

// Never combine metrics or coordinates from an unrelated downloaded activity.
export function withGarminSummary(
  run: GarminRun,
  summary: GarminRunSummary,
): GarminRun {
  if (
    Math.floor(Date.parse(run.startedAt) / 1000) !==
    Math.floor(Date.parse(summary.startedAt) / 1000)
  )
    throw new DomainError('INVALID_ACTIVITY');
  const gain = run.gain ?? summary.gain;
  return {
    ...run,
    date: summary.date,
    avgHeartRate: run.avgHeartRate ?? summary.avgHeartRate,
    maxHeartRate: run.maxHeartRate ?? summary.maxHeartRate,
    avgCadence: run.avgCadence ?? summary.avgCadence,
    calories: run.calories ?? summary.calories,
    gain,
    track: run.track && { ...run.track, gain: gain ?? null },
    workoutName: run.workoutName ?? summary.title,
  };
}

export function garminPlanChoices(
  run: Pick<GarminRun, 'date' | 'workoutName'>,
  schedule: RunSchedule,
  entries: readonly ActivityEntry[],
  item?: RunPlan | RunTemplate,
) {
  const explicit = item && 'date' in item ? item : undefined;
  const done = linkedRuns(entries);
  const plans = plansForDates(schedule, [run.date]).filter(
    (plan) => !done.has(plan.id),
  );
  // An explicitly opened occurrence may be on a different civil day.
  if (explicit && explicit.date !== run.date && !done.has(explicit.id))
    plans.unshift(explicit);
  const templateIds = new Map(
    weeklyRules(schedule, run.date).map((rule) => [rule.id, rule.templateId]),
  );
  const templateFor = (plan: RunPlan) => {
    if (!plan.weeklyId || plan.date !== run.date) return undefined;
    const id = templateIds.get(plan.weeklyId);
    return schedule.templates.find((template) => template.id === id);
  };
  const tag = run.workoutName
    ?.match(/^(?:Cime|Orbit) ([A-Z0-9]{6})(?=\s|$)/i)?.[1]
    ?.toUpperCase();
  const matchesTag = (candidate: RunPlan | RunTemplate) =>
    garminWorkoutCode(candidate) === tag;
  const matches = tag
    ? plans.filter((plan) => {
        const template = templateFor(plan);
        return matchesTag(plan) || (template && matchesTag(template));
      })
    : [];
  // A date alone isn't evidence that the planned workout was performed.
  const selected = tag
    ? matches.length === 1
      ? matches[0]
      : undefined
    : plans.find(
        (plan) =>
          plan.id === explicit?.id ||
          (item && templateFor(plan)?.id === item.id),
      );
  return { plans, selected };
}
