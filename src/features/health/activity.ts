import {
  activityTypeSchema,
  type ActivityEntry,
  type ActivityType,
  type StepEntry,
} from '../../types/healthProgress';
import type {
  ActivitySource,
  ExerciseCalorieEntry,
  ExerciseCalorieMode,
} from '../../types/nutritionAdvanced';
import { DomainError } from '../../utils/errors';
import {
  ACTIVITY_SOURCE_PRIORITY,
  applyExerciseCalorieSetting,
  deduplicateExerciseCalories,
  type DeduplicatedExerciseEntry,
} from '../nutrition/goals';
import { assertValidDiaryDate } from '../nutrition/diaryOperations';

/**
 * Conservative moderate-intensity MET values (Compendium of Physical Activities).
 * Used ONLY for optional user-visible cardio calorie estimation — never for fabricating wearable or step data.
 */
export const CARDIO_MET_VALUES: Record<ActivityType, number> = {
  WALKING: 3.5,
  CYCLING: 6.8,
  RUNNING: 8.3,
  SWIMMING: 6.0,
  HIIT: 8.0,
  CARDIO: 6.0,
  SPORTS: 6.0,
  OTHER: 4.0,
};

export const DEFAULT_ESTIMATE_WEIGHT_KG = 70;
export const MAX_ACTIVITY_DURATION_MINUTES = 1440;
export const MAX_ACTIVITY_DISTANCE_METERS = 500000;
export const MAX_ACTIVITY_CALORIES = 25000;
export const MAX_STEPS_PER_ENTRY = 250000;

export interface CardioCalorieEstimate {
  activityType: ActivityType;
  durationMinutes: number;
  weightKg: number;
  met: number;
  caloriesEstimated: number;
  isEstimate: true;
  isMedicalAdvice: false;
  usedDefaultWeight: boolean;
}

export interface DayActivitySummaryOptions {
  exerciseCalorieMode?: ExerciseCalorieMode;
  exerciseCaloriePercent?: number;
  baseCalories?: number;
  activitySourcePriority?: readonly ActivitySource[];
}

export interface DayActivitySummary {
  diaryDate: string;
  activities: ActivityEntry[];
  stepsEntries: StepEntry[];
  totalSteps: number;
  activeMinutes: number;
  totalRawCalories: number;
  deduplicatedExerciseCalories: number;
  calorieAdjustmentBonus: number;
  exerciseCalorieMode: ExerciseCalorieMode;
  appliedExerciseCaloriePercent: number;
  acceptedEntries: ExerciseCalorieEntry[];
  deduplicatedEntries: DeduplicatedExerciseEntry[];
}

function round1(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function round2(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function resolveEndedAt(
  startedAt: string | undefined,
  endedAt: string | undefined,
  durationMinutes: number,
): string | undefined {
  if (endedAt) return endedAt;
  if (!startedAt) return undefined;
  const startMs = Date.parse(startedAt);
  if (!Number.isFinite(startMs)) return undefined;
  return new Date(startMs + durationMinutes * 60_000).toISOString();
}

/**
 * Conservative MET-based optional cardio calorie estimator (§99).
 * Formula: `MET × weightKg × (durationMinutes / 60)`.
 * Clearly marked `isEstimate: true` and `isMedicalAdvice: false`.
 */
export function estimateCardioCalories(
  activityType: ActivityType,
  durationMinutes: number,
  weightKg?: number,
): CardioCalorieEstimate {
  const parsedType = activityTypeSchema.safeParse(activityType);
  if (!parsedType.success) {
    throw new DomainError('INVALID_ACTIVITY');
  }
  if (
    typeof durationMinutes !== 'number' ||
    !Number.isFinite(durationMinutes) ||
    durationMinutes <= 0 ||
    durationMinutes > MAX_ACTIVITY_DURATION_MINUTES
  ) {
    throw new DomainError('INVALID_ACTIVITY');
  }
  if (
    weightKg !== undefined &&
    (typeof weightKg !== 'number' ||
      !Number.isFinite(weightKg) ||
      weightKg < 10 ||
      weightKg > 500)
  ) {
    throw new DomainError('INVALID_ACTIVITY');
  }

  const effectiveWeightKg = weightKg ?? DEFAULT_ESTIMATE_WEIGHT_KG;
  const met = CARDIO_MET_VALUES[parsedType.data];
  const rawCalories = met * effectiveWeightKg * (durationMinutes / 60);
  const caloriesEstimated = Math.min(
    MAX_ACTIVITY_CALORIES,
    round1(rawCalories),
  );

  return {
    activityType: parsedType.data,
    durationMinutes,
    weightKg: effectiveWeightKg,
    met,
    caloriesEstimated,
    isEstimate: true,
    isMedicalAdvice: false,
    usedDefaultWeight: weightKg === undefined,
  };
}

/** Validate a daily step count (strict integer `0..250000`). */
export function assertValidStepCount(steps: number): number {
  if (
    typeof steps !== 'number' ||
    !Number.isInteger(steps) ||
    steps < 0 ||
    steps > MAX_STEPS_PER_ENTRY
  ) {
    throw new DomainError('INVALID_STEPS');
  }
  return steps;
}

/**
 * Bridge `ActivityEntry[]` and `StepEntry[]` into canonical `ExerciseCalorieEntry[]`
 * for `deduplicateExerciseCalories` & `applyExerciseCalorieSetting` (§90, §101).
 * Never fabricates step calories when `StepEntry.caloriesEstimated` is omitted.
 */
export function activitiesAndStepsToExerciseEntries(
  activities: readonly ActivityEntry[],
  steps: readonly StepEntry[] = [],
): ExerciseCalorieEntry[] {
  const result: ExerciseCalorieEntry[] = [];

  for (const entry of activities) {
    if (entry.deletedAt) continue;
    const endedAt = resolveEndedAt(
      entry.startedAt,
      entry.endedAt,
      entry.durationMinutes,
    );
    result.push({
      id: entry.id,
      source: entry.source,
      ...(entry.externalEventId !== undefined
        ? { externalEventId: entry.externalEventId }
        : {}),
      diaryDate: entry.diaryDate,
      calories: entry.caloriesEstimated,
      ...(entry.startedAt !== undefined ? { startedAt: entry.startedAt } : {}),
      ...(endedAt !== undefined ? { endedAt } : {}),
      label: entry.label,
    });
  }

  for (const stepEntry of steps) {
    if (stepEntry.deletedAt) continue;
    if (
      stepEntry.caloriesEstimated === undefined ||
      stepEntry.caloriesEstimated <= 0
    ) {
      continue;
    }
    result.push({
      id: stepEntry.id,
      source: stepEntry.source,
      ...(stepEntry.externalEventId !== undefined
        ? { externalEventId: stepEntry.externalEventId }
        : {}),
      diaryDate: stepEntry.diaryDate,
      calories: stepEntry.caloriesEstimated,
      label: `${stepEntry.steps} steps`,
    });
  }

  return result;
}

/**
 * Pure daily activity aggregation with §90 anti-double-counting deduplication
 * and §101 exercise calorie adjustment preview.
 */
export function summarizeDayActivity(
  diaryDate: string,
  activities: readonly ActivityEntry[],
  stepsEntries: readonly StepEntry[],
  options: DayActivitySummaryOptions & {
    extraExerciseEntries?: readonly ExerciseCalorieEntry[];
  } = {},
): DayActivitySummary {
  assertValidDiaryDate(diaryDate);

  const liveActivities = activities
    .filter((item) => !item.deletedAt && item.diaryDate === diaryDate)
    .sort(
      (a, b) =>
        (a.startedAt ?? a.createdAt).localeCompare(
          b.startedAt ?? b.createdAt,
        ) || a.id.localeCompare(b.id),
    );

  const liveSteps = stepsEntries
    .filter((item) => !item.deletedAt && item.diaryDate === diaryDate)
    .sort(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );

  const bridgedEntries = activitiesAndStepsToExerciseEntries(
    liveActivities,
    liveSteps,
  );
  const allExerciseEntries: ExerciseCalorieEntry[] = [
    ...(options.extraExerciseEntries ?? []).filter(
      (entry) => entry.diaryDate === diaryDate,
    ),
    ...bridgedEntries,
  ];

  const totalRawCalories = round2(
    allExerciseEntries.reduce((sum, entry) => sum + entry.calories, 0),
  );

  const dedup = deduplicateExerciseCalories(
    allExerciseEntries,
    options.activitySourcePriority ?? ACTIVITY_SOURCE_PRIORITY,
  );

  const mode = options.exerciseCalorieMode ?? 'OFF';
  const baseCalories = options.baseCalories ?? 1000;
  const adjustment = applyExerciseCalorieSetting(
    baseCalories,
    dedup.totalExerciseCalories,
    mode,
    options.exerciseCaloriePercent,
  );

  const totalSteps = liveSteps.reduce((sum, item) => sum + item.steps, 0);
  const activeMinutes = round1(
    liveActivities.reduce((sum, item) => sum + item.durationMinutes, 0),
  );

  return {
    diaryDate,
    activities: liveActivities,
    stepsEntries: liveSteps,
    totalSteps,
    activeMinutes,
    totalRawCalories,
    deduplicatedExerciseCalories: dedup.totalExerciseCalories,
    calorieAdjustmentBonus: adjustment.exerciseCaloriesAdded,
    exerciseCalorieMode: adjustment.mode,
    appliedExerciseCaloriePercent: adjustment.appliedPercent,
    acceptedEntries: dedup.accepted,
    deduplicatedEntries: dedup.deduplicated,
  };
}
