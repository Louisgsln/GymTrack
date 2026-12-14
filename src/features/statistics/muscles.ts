import { localDay, parseDay, type DateRange } from '../history/dates';
import { normalizeMuscle } from '../training/muscles';
import {
  selectStatisticsSource,
  statisticsRange,
  type StatisticsSource,
} from './model';
export { normalizeMuscle } from '../training/muscles';

export const musclePeriods = ['7D', '30D', '3M', '1Y'] as const;
export type MusclePeriod = (typeof musclePeriods)[number];
export type MuscleRole = 'primary' | 'secondary' | 'combined';
export const secondaryWeights = [0.5, 1] as const;
export type SecondaryWeight = (typeof secondaryWeights)[number];
export type MuscleStatisticsOptions = {
  secondaryWeight?: SecondaryWeight;
};
export type MuscleMeasures = {
  sets: number;
  volumeKg: number | null;
  weightedSets: number;
  frequency: number;
};
export type MuscleRow = {
  muscle: string;
  primary: MuscleMeasures;
  secondary: MuscleMeasures;
  combined: MuscleMeasures;
};

export function muscleRange(period: MusclePeriod, today: string): DateRange {
  if (!musclePeriods.includes(period)) throw new Error('INVALID_MUSCLE_PERIOD');
  if (period === '3M' || period === '1Y') return statisticsRange(period, today);
  const date = parseDay(today);
  if (!date) throw new Error('INVALID_DAY');
  date.setUTCDate(date.getUTCDate() - (period === '7D' ? 6 : 29));
  return {
    start:
      date.getUTCFullYear() < 1
        ? '0001-01-01'
        : date.toISOString().slice(0, 10),
    end: today,
  };
}
type Accumulator = {
  sets: number;
  volumeKg: number;
  weightedSets: number;
  workouts: Set<string>;
};
const empty = (): Accumulator => ({
  sets: 0,
  volumeKg: 0,
  weightedSets: 0,
  workouts: new Set(),
});
const roundMeasure = (value: number) => Math.round(value * 1000) / 1000;
const measures = (value: Accumulator): MuscleMeasures => ({
  sets: roundMeasure(value.sets),
  volumeKg: value.weightedSets ? roundMeasure(value.volumeKg) : null,
  weightedSets: roundMeasure(value.weightedSets),
  frequency: value.workouts.size,
});

export function buildMuscleStatistics(
  source: StatisticsSource,
  period: MusclePeriod,
  now: Date,
  options?: MuscleStatisticsOptions,
) {
  const secondaryWeight: SecondaryWeight =
    options?.secondaryWeight === 0.5 ? 0.5 : 1;
  const { workouts, exercises, items, sets } = selectStatisticsSource(
    source,
    now,
  );
  const range = muscleRange(period, localDay(now));
  const included = new Set(
    workouts
      .filter((w) => {
        const day = localDay(w.startedAt);
        return day >= range.start && day <= range.end;
      })
      .map((w) => w.id),
  );
  const muscles = new Map<string, Record<MuscleRole, Accumulator>>();
  const contribute = (
    muscle: string,
    role: 'primary' | 'secondary',
    workout: string,
    volume: number | null,
  ) => {
    if (!muscle) return;
    let row = muscles.get(muscle);
    if (!row) {
      row = { primary: empty(), secondary: empty(), combined: empty() };
      muscles.set(muscle, row);
    }
    const direct = row[role];
    direct.sets += 1;
    direct.workouts.add(workout);
    if (volume !== null) {
      direct.weightedSets += 1;
      direct.volumeKg += volume;
    }

    const weight = role === 'secondary' ? secondaryWeight : 1;
    row.combined.sets += weight;
    row.combined.workouts.add(workout);
    if (volume !== null) {
      row.combined.weightedSets += weight;
      row.combined.volumeKg += volume * weight;
    }
  };
  let workingSets = 0;
  for (const set of sets) {
    const item = items.get(set.workoutExerciseId)!;
    if (set.type === 'WARMUP' || !included.has(item.workoutId)) continue;
    workingSets++;
    const exercise = exercises.get(item.exerciseId)!;
    const primary = normalizeMuscle(exercise.primaryMuscle);
    const secondary = new Set(
      exercise.secondaryMuscles
        .map(normalizeMuscle)
        .filter((m) => m && m !== primary),
    );
    const volume =
      exercise.trackingType === 'WEIGHT_REPS' ? set.weightKg * set.reps : null;
    contribute(primary, 'primary', item.workoutId, volume);
    for (const muscle of secondary)
      contribute(muscle, 'secondary', item.workoutId, volume);
  }
  const rows: MuscleRow[] = [...muscles]
    .map(([muscle, row]) => ({
      muscle,
      primary: measures(row.primary),
      secondary: measures(row.secondary),
      combined: measures(row.combined),
    }))
    .sort((a, b) => a.muscle.localeCompare(b.muscle));
  return { range, rows, workingSets, secondaryWeight };
}
