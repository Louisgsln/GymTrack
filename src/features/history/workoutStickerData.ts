import type {
  Exercise,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../../types/entities';
import anatomy from '../statistics/anatomy.json';
import { formatWorkoutTime, fromKg } from '../training/calculations';
import { exerciseDisplayName } from '../training/exerciseSearch';
import type { PersonalRecord } from '../training/performance';
import type { workoutSummary } from '../training/summary';
import { orderedSets } from '../training/supersets';
import { muscles, taxonomyValue } from '../training/taxonomy';
import { formatSetDetails } from './formatSet';

type Locale = 'fr' | 'en';

export interface WorkoutStoryData {
  title: string;
  date: string;
  duration: string;
  exercises: string;
  sets: string;
  volume?: string;
  locale?: Locale;
  weekday?: string;
  day?: string;
  longDate?: string;
  setCount?: number;
  exerciseCount?: number;
  recordCount?: number;
  muscles?: string[];
  bodyLabel?: string;
  highlight?: { name: string; value: string };
}

interface StickerSource {
  workout: Workout;
  exercises: Exercise[];
  items: WorkoutExercise[];
  sets: WorkoutSet[];
  records: PersonalRecord[];
  summary: ReturnType<typeof workoutSummary>;
  locale: Locale;
  unit: 'kg' | 'lb';
  labels: Pick<WorkoutStoryData, 'exercises' | 'sets' | 'weekday'> & {
    volume: string;
  };
}

const mapped = new Set(
  [anatomy.front, anatomy.back].flatMap((side) =>
    side.muscles.map((muscle) => muscle.id),
  ),
);
const lower = new Set([
  'glutes',
  'quadriceps',
  'hamstrings',
  'calves',
  'adductors',
]);
const core = new Set(['abs', 'obliques', 'lower_back']);

function bodyLabel(ids: string[], locale: Locale) {
  if (!ids.length) return undefined;
  const fr = locale === 'fr';
  const legs = ids.some((id) => lower.has(id));
  const upper = ids.some((id) => !lower.has(id) && !core.has(id));
  if (legs && upper) return fr ? 'Corps entier' : 'Full body';
  if (legs) return fr ? 'Bas du corps' : 'Lower body';
  if (upper) return fr ? 'Haut du corps' : 'Upper body';
  return fr ? 'Tronc' : 'Core';
}

// Prefer the first working set in workout order over any warmup.
function featuredSet({ workout, exercises, items, sets }: StickerSource) {
  const definitions = new Map(
    exercises
      .filter((e) => e.ownerId === workout.ownerId)
      .map((e) => [e.id, e]),
  );
  const end = workout.finishedAt ?? workout.startedAt;
  const completed = sets.filter(
    (s) =>
      s.ownerId === workout.ownerId && s.completedAt && s.completedAt <= end,
  );
  let warmup: { exercise: Exercise; set: WorkoutSet } | undefined;
  for (const item of items) {
    if (item.workoutId !== workout.id || item.ownerId !== workout.ownerId)
      continue;
    const exercise = definitions.get(item.exerciseId);
    if (!exercise) continue;
    for (const set of orderedSets(completed, item.id)) {
      if (set.type !== 'WARMUP') return { exercise, set };
      warmup ??= { exercise, set };
    }
  }
  return warmup;
}

export function workoutStickerData(source: StickerSource): WorkoutStoryData {
  const { workout, summary, locale, unit, labels } = source;
  const date = new Date(workout.startedAt);
  const muscleIds = [
    ...new Set(
      summary.muscles
        .map((name) => taxonomyValue(muscles, name))
        .filter((id) => mapped.has(id)),
    ),
  ];
  const records = source.records.filter(
    (record) => record.workoutId === workout.id,
  );
  const featured = featuredSet(source);
  let highlight: WorkoutStoryData['highlight'];
  if (featured) {
    const { exercise, set } = featured;
    const value =
      exercise.trackingType === 'WEIGHT_REPS'
        ? `${set.reps} × ${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(fromKg(set.weightKg, unit))} ${unit}`
        : formatSetDetails(set, exercise.trackingType, locale, unit).short;
    highlight = { name: exerciseDisplayName(exercise, locale), value };
  }
  return {
    ...labels,
    locale,
    title: workout.title,
    date: date.toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
    longDate: date.toLocaleDateString(locale, { dateStyle: 'long' }),
    day: String(date.getDate()),
    duration: formatWorkoutTime(summary.seconds),
    setCount: summary.completedSets,
    exerciseCount: summary.exercises,
    muscles: muscleIds,
    bodyLabel: bodyLabel(muscleIds, locale),
    recordCount: records.length,
    highlight,
  };
}
