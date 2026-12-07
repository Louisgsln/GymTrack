import type {
  Exercise,
  Workout,
  WorkoutSet,
  Entities,
} from '../../types/entities';
import { epley } from '../training/calculations';
import {
  localDay,
  parseDay,
  periodRange,
  type DateRange,
} from '../history/dates';

export const statisticsPeriods = ['1M', '3M', '6M', '1Y', 'ALL'] as const;
export type StatisticsPeriod = (typeof statisticsPeriods)[number];
export type StatisticsSource = {
  ownerId: string;
  history: Workout[];
  exercises: Exercise[];
  workoutExercises: Entities['workout_exercises'][];
  sets: WorkoutSet[];
};
export type Totals = {
  workouts: number;
  sets: number;
  volumeKg: number;
  seconds: number;
};
export type ExerciseTotals = {
  maxWeightKg: number | null;
  estimated1RM: number | null;
  volumeKg: number | null;
  reps: number | null;
  frequency: number;
};
export type StatisticsWeek = {
  start: string;
  end: string;
  totals: Totals;
  exercise: ExerciseTotals;
  streak: number;
};
const dayString = (date: Date) => date.toISOString().slice(0, 10);
function addDays(day: string, amount: number) {
  const date = parseDay(day);
  if (!date) throw new Error('INVALID_DAY');
  date.setUTCDate(date.getUTCDate() + amount);
  return dayString(date);
}
const weekOf = (day: string) => periodRange('WEEK', day)!.start;
export function statisticsRange(
  period: StatisticsPeriod,
  today: string,
  firstDay?: string,
): DateRange {
  const date = parseDay(today);
  if (!date || !statisticsPeriods.includes(period))
    throw new Error('INVALID_STATISTICS_PERIOD');
  if (period === 'ALL')
    return {
      start: firstDay && firstDay < today ? firstDay : today,
      end: today,
    };
  const months = { '1M': 1, '3M': 3, '6M': 6, '1Y': 12 }[period];
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() - months, 1);
  const last = new Date(date);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  date.setUTCDate(Math.min(day, last.getUTCDate()));
  return {
    start:
      date.getUTCFullYear() < 1 ? '0001-01-01' : addDays(dayString(date), 1),
    end: today,
  };
}
const emptyTotals = (): Totals => ({
  workouts: 0,
  sets: 0,
  volumeKg: 0,
  seconds: 0,
});
function emptyExercise(exercise: Exercise | undefined): ExerciseTotals {
  return {
    maxWeightKg: null,
    estimated1RM: null,
    volumeKg: exercise?.trackingType === 'WEIGHT_REPS' ? 0 : null,
    reps:
      exercise &&
      ['WEIGHT_REPS', 'BODYWEIGHT_REPS', 'ASSISTED_BODYWEIGHT'].includes(
        exercise.trackingType,
      )
        ? 0
        : null,
    frequency: 0,
  };
}
function addSet(total: ExerciseTotals, set: WorkoutSet, exercise: Exercise) {
  if (set.type === 'WARMUP') return;
  if (total.reps !== null) total.reps += set.reps;
  if (['WEIGHT_REPS', 'WEIGHT_DURATION'].includes(exercise.trackingType))
    total.maxWeightKg = Math.max(total.maxWeightKg ?? 0, set.weightKg);
  if (exercise.trackingType === 'WEIGHT_REPS') {
    total.volumeKg! += set.weightKg * set.reps;
    total.estimated1RM = Math.max(
      total.estimated1RM ?? 0,
      epley.estimate(set.weightKg, set.reps),
    );
  }
}

/** Shared owner/relationship/time checks for read-only Training projections. */
export function selectStatisticsSource(source: StatisticsSource, now: Date) {
  const timestamp = now.getTime();
  if (!Number.isFinite(timestamp)) throw new Error('INVALID_DATE');
  const workouts = source.history.filter(
    (w) =>
      w.ownerId === source.ownerId &&
      w.status === 'FINISHED' &&
      w.finishedAt &&
      Date.parse(w.finishedAt) <= timestamp &&
      Date.parse(w.startedAt) <= timestamp,
  );
  const history = new Map(workouts.map((w) => [w.id, w]));
  const exercises = new Map(
    source.exercises
      .filter((e) => e.ownerId === source.ownerId)
      .map((e) => [e.id, e]),
  );
  const items = new Map(
    source.workoutExercises
      .filter(
        (e) =>
          e.ownerId === source.ownerId &&
          history.has(e.workoutId) &&
          exercises.has(e.exerciseId),
      )
      .map((e) => [e.id, e]),
  );
  const sets = source.sets.filter(
    (s) =>
      s.ownerId === source.ownerId &&
      s.completedAt &&
      Date.parse(s.completedAt) <= timestamp &&
      !s.deletedAt &&
      items.has(s.workoutExerciseId),
  );
  return { workouts, exercises, items, sets };
}

/** Read-only projection of one owner's consistent Training snapshot. */
export function buildStatistics(
  source: StatisticsSource,
  period: StatisticsPeriod,
  now: Date,
  exerciseId?: string,
) {
  const { workouts, exercises, items, sets } = selectStatisticsSource(
    source,
    now,
  );
  const today = localDay(now);
  const availableIds = new Set(
    sets.map((s) => items.get(s.workoutExerciseId)!.exerciseId),
  );
  const available = [...exercises.values()]
    .filter((e) => availableIds.has(e.id))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const selected = available.find((e) => e.id === exerciseId) ?? available[0];
  const days = workouts.map((w) => localDay(w.startedAt));
  const firstDay = days.reduce(
    (first, day) => (day < first ? day : first),
    today,
  );
  const range = statisticsRange(period, today, firstDay);
  const activeWeeks = [...new Set(days.map(weekOf))].sort();
  const streaks = new Map<string, number>();
  let previous: string | undefined,
    streak = 0;
  for (const week of activeWeeks) {
    streak = previous && addDays(previous, 7) === week ? streak + 1 : 1;
    streaks.set(week, streak);
    previous = week;
  }
  const thisWeek = weekOf(today);
  const currentStreak =
    streaks.get(thisWeek) ?? streaks.get(addDays(thisWeek, -7)) ?? 0;
  const totals = emptyTotals(),
    exercise = emptyExercise(selected);
  const weeks: StatisticsWeek[] = [];
  const byWeek = new Map<string, StatisticsWeek>();
  for (
    let time = parseDay(weekOf(range.start))!.getTime();
    time <= parseDay(range.end)!.getTime();
    time += 7 * 86400000
  ) {
    const start = dayString(new Date(time));
    const end = periodRange('WEEK', start)!.end;
    const week = {
      start: start < range.start ? range.start : start,
      end: end > range.end ? range.end : end,
      totals: emptyTotals(),
      exercise: emptyExercise(selected),
      streak: streaks.get(start) ?? 0,
    };
    weeks.push(week);
    byWeek.set(start, week);
  }
  const included = new Map<string, StatisticsWeek>();
  for (const w of workouts) {
    const day = localDay(w.startedAt);
    if (day < range.start || day > range.end) continue;
    const week = byWeek.get(weekOf(day))!;
    const seconds = Math.max(
      0,
      (Date.parse(w.finishedAt!) - Date.parse(w.startedAt)) / 1000,
    );
    for (const target of [totals, week.totals]) {
      target.workouts++;
      target.seconds += seconds;
    }
    included.set(w.id, week);
  }
  const exerciseWorkouts = new Set<string>();
  for (const set of sets) {
    const item = items.get(set.workoutExerciseId)!;
    const week = included.get(item.workoutId);
    if (!week) continue;
    const definition = exercises.get(item.exerciseId)!;
    for (const target of [totals, week.totals]) {
      target.sets++;
      if (definition.trackingType === 'WEIGHT_REPS' && set.type !== 'WARMUP')
        target.volumeKg += set.weightKg * set.reps;
    }
    if (selected?.id !== item.exerciseId) continue;
    if (!exerciseWorkouts.has(item.workoutId)) {
      exerciseWorkouts.add(item.workoutId);
      exercise.frequency++;
      week.exercise.frequency++;
    }
    addSet(exercise, set, definition);
    addSet(week.exercise, set, definition);
  }
  return {
    range,
    totals,
    weeks,
    currentStreak,
    available,
    selected,
    exercise,
    workoutsPerWeek: totals.workouts / weeks.length,
    setsPerWeek: totals.sets / weeks.length,
  };
}
