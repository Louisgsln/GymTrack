import type { TrainingInterest } from '../../types/authSync';
import type { TodayMessageKey } from '../../i18n/today';
import type {
  DailyAggregatePayload,
  FastingProtocol,
  StreakSummary,
  TodayDashboardSummary as HealthTodayDashboardSummary,
} from '../../types/healthProgress';
import type { ComputedDailyGoal } from '../../types/nutritionAdvanced';

export type TodayDayType = 'TRAINING' | 'REST' | 'CUSTOM';

export interface TodayActiveWorkout {
  id?: string;
  title: string;
  exerciseCount: number;
  completedSets: number;
  startedAt: string;
}

export interface TodayNutritionSummary {
  caloriesConsumed: number;
  caloriesGoal?: number;
  caloriesRemaining?: number;
  proteinG: number;
  proteinGoalG?: number;
  carbsG: number;
  carbsGoalG?: number;
  fatG: number;
  fatGoalG?: number;
  dayType: TodayDayType;
  entryCount: number;
}

export interface TodayWaterSummary {
  totalMl: number;
  goalMl?: number;
  percent?: number;
}

export interface TodayActivitySummary {
  steps: number;
  usesGarmin?: boolean;
  phoneSource?: 'APPLE_HEALTH' | 'HEALTH_CONNECT';
  deduplicatedExerciseCalories: number;
  activityCount: number;
}

export interface TodayFastingSummary {
  active: boolean;
  protocol?: FastingProtocol;
  elapsedMinutes?: number;
  remainingMinutes?: number;
  percent?: number;
  startedAt?: string;
  targetEndAt?: string;
}

export interface TodayStreaksSummary {
  nutritionCurrent: number;
  trainingCurrent: number;
  waterCurrent: number;
  completionCurrent: number;
}

/** Unified Today dashboard view model (§12). */
export interface TodayDashboardSummary {
  diaryDate: string;
  activeWorkout: TodayActiveWorkout | null;
  workoutsCompletedToday: number;
  nutrition: TodayNutritionSummary;
  water: TodayWaterSummary;
  activity: TodayActivitySummary;
  fasting: TodayFastingSummary;
  streaks: TodayStreaksSummary;
  dayCompleted: boolean;
  latestWeightKg?: number;
  isOffline?: boolean;
}

export type TodayQuickActionId =
  | 'RESUME_WORKOUT'
  | 'START_WORKOUT'
  | 'PLAN_RUN'
  | 'LOG_FOOD'
  | 'QUICK_ADD'
  | 'LOG_WATER'
  | 'LOG_WEIGHT'
  | 'LOG_ACTIVITY'
  | 'COMPLETE_DAY'
  | 'REOPEN_DAY';

export interface TodayQuickAction {
  id: TodayQuickActionId;
  labelKey: TodayMessageKey;
  subtitleKey: TodayMessageKey;
  priority: number;
  emphasized?: boolean;
  params?: Record<string, string | number>;
}

export interface TodayDashboardInput {
  diaryDate: string;
  activeWorkout?: {
    id?: string;
    title: string;
    exerciseCount?: number;
    completedSets?: number;
    startedAt?: string;
  } | null;
  workoutsCompletedToday?: number;
  dailyAggregate?: DailyAggregatePayload | null;
  computedGoal?: ComputedDailyGoal | null;
  nutrition?: {
    caloriesConsumed?: number;
    caloriesGoal?: number | null;
    caloriesRemaining?: number;
    proteinG?: number;
    proteinGoalG?: number | null;
    carbsG?: number;
    carbsGoalG?: number | null;
    fatG?: number;
    fatGoalG?: number | null;
    dayType?: TodayDayType | 'STANDARD';
    entryCount?: number;
  };
  water?: {
    totalMl?: number;
    goalMl?: number | null;
    percent?: number;
  };
  activity?: Partial<TodayActivitySummary>;
  fasting?: {
    enabled?: boolean;
    active?: boolean;
    protocol?: FastingProtocol;
    elapsedMinutes?: number;
    remainingMinutes?: number;
    percent?: number;
    startedAt?: string;
    targetEndAt?: string;
    nowIso?: string;
  } | null;
  streaks?: Partial<TodayStreaksSummary> | StreakSummary | null;
  dayCompleted?: boolean;
  latestWeightKg?: number | null;
  isOffline?: boolean;
}

function sanitizeNonNegative(value: number | null | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return value;
}

function sanitizeNonNegativeInt(value: number | null | undefined): number {
  return Math.floor(sanitizeNonNegative(value));
}

function sanitizePositiveOptional(
  value: number | null | undefined,
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return undefined;
  }
  return value;
}

function sanitizeNonNegativeOptional(
  value: number | null | undefined,
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return undefined;
  }
  return value;
}

function roundMetric(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function isStreakSummary(
  value: Partial<TodayStreaksSummary> | StreakSummary,
): value is StreakSummary {
  return 'logging' in value && value.logging !== undefined;
}

function resolveDayType(
  explicit: TodayDayType | 'STANDARD' | undefined,
  hasActiveWorkout: boolean,
  workoutsCompletedToday: number,
): TodayDayType {
  if (explicit === 'TRAINING' || explicit === 'REST' || explicit === 'CUSTOM') {
    return explicit;
  }
  return hasActiveWorkout || workoutsCompletedToday > 0 ? 'TRAINING' : 'REST';
}

function buildFastingSummary(
  fasting: TodayDashboardInput['fasting'],
): TodayFastingSummary {
  if (!fasting || fasting.enabled === false || !fasting.active) {
    return { active: false };
  }

  let elapsedMinutes = sanitizeNonNegativeOptional(fasting.elapsedMinutes);
  let remainingMinutes = sanitizeNonNegativeOptional(fasting.remainingMinutes);

  if (
    (elapsedMinutes === undefined || remainingMinutes === undefined) &&
    fasting.startedAt &&
    fasting.targetEndAt
  ) {
    const startedMs = Date.parse(fasting.startedAt);
    const targetMs = Date.parse(fasting.targetEndAt);
    const nowMs = fasting.nowIso ? Date.parse(fasting.nowIso) : Date.now();
    if (
      Number.isFinite(startedMs) &&
      Number.isFinite(targetMs) &&
      Number.isFinite(nowMs)
    ) {
      if (elapsedMinutes === undefined) {
        elapsedMinutes = Math.max(0, Math.round((nowMs - startedMs) / 60000));
      }
      if (remainingMinutes === undefined) {
        remainingMinutes = Math.max(0, Math.round((targetMs - nowMs) / 60000));
      }
    }
  }

  let percent: number | undefined;
  if (typeof fasting.percent === 'number' && Number.isFinite(fasting.percent)) {
    percent = Math.max(0, Math.min(100, Math.round(fasting.percent)));
  } else if (elapsedMinutes !== undefined && remainingMinutes !== undefined) {
    const total = elapsedMinutes + remainingMinutes;
    if (total > 0) {
      percent = Math.max(
        0,
        Math.min(100, Math.round((elapsedMinutes / total) * 100)),
      );
    }
  }

  return {
    active: true,
    ...(fasting.protocol ? { protocol: fasting.protocol } : {}),
    ...(elapsedMinutes !== undefined ? { elapsedMinutes } : {}),
    ...(remainingMinutes !== undefined ? { remainingMinutes } : {}),
    ...(percent !== undefined ? { percent } : {}),
    ...(fasting.startedAt ? { startedAt: fasting.startedAt } : {}),
    ...(fasting.targetEndAt ? { targetEndAt: fasting.targetEndAt } : {}),
  };
}

/**
 * Compose a normalized, zero-fabrication `TodayDashboardSummary` from domain inputs,
 * optional `DailyAggregatePayload`, `ComputedDailyGoal`, and `StreakSummary` (§12).
 */
export function buildTodayDashboardSummary(
  input: TodayDashboardInput,
): TodayDashboardSummary {
  const aggregate = input.dailyAggregate ?? undefined;
  const computedGoal = input.computedGoal ?? undefined;

  const activeWorkout: TodayActiveWorkout | null =
    input.activeWorkout && input.activeWorkout.title.trim().length > 0
      ? {
          ...(input.activeWorkout.id ? { id: input.activeWorkout.id } : {}),
          title: input.activeWorkout.title.trim(),
          exerciseCount: sanitizeNonNegativeInt(
            input.activeWorkout.exerciseCount,
          ),
          completedSets: sanitizeNonNegativeInt(
            input.activeWorkout.completedSets,
          ),
          startedAt: input.activeWorkout.startedAt ?? '',
        }
      : null;

  const workoutsCompletedToday = sanitizeNonNegativeInt(
    input.workoutsCompletedToday ?? aggregate?.workoutCount,
  );

  const caloriesConsumed = roundMetric(
    sanitizeNonNegative(
      input.nutrition?.caloriesConsumed ?? aggregate?.calories,
    ),
  );
  const caloriesGoal = sanitizePositiveOptional(
    input.nutrition?.caloriesGoal !== undefined
      ? input.nutrition.caloriesGoal
      : computedGoal?.effectiveCalories,
  );
  const caloriesRemaining =
    input.nutrition?.caloriesRemaining !== undefined &&
    Number.isFinite(input.nutrition.caloriesRemaining)
      ? roundMetric(input.nutrition.caloriesRemaining)
      : caloriesGoal !== undefined
        ? roundMetric(caloriesGoal - caloriesConsumed)
        : undefined;

  const proteinG = roundMetric(
    sanitizeNonNegative(input.nutrition?.proteinG ?? aggregate?.proteinG),
  );
  const proteinGoalG = sanitizePositiveOptional(
    input.nutrition?.proteinGoalG !== undefined
      ? input.nutrition.proteinGoalG
      : computedGoal?.proteinG,
  );

  const carbsG = roundMetric(
    sanitizeNonNegative(input.nutrition?.carbsG ?? aggregate?.carbsG),
  );
  const carbsGoalG = sanitizePositiveOptional(
    input.nutrition?.carbsGoalG !== undefined
      ? input.nutrition.carbsGoalG
      : computedGoal?.carbsG,
  );

  const fatG = roundMetric(
    sanitizeNonNegative(input.nutrition?.fatG ?? aggregate?.fatG),
  );
  const fatGoalG = sanitizePositiveOptional(
    input.nutrition?.fatGoalG !== undefined
      ? input.nutrition.fatGoalG
      : computedGoal?.fatG,
  );

  const dayType = resolveDayType(
    input.nutrition?.dayType ?? computedGoal?.dayType,
    activeWorkout !== null,
    workoutsCompletedToday,
  );
  const entryCount = sanitizeNonNegativeInt(
    input.nutrition?.entryCount ?? aggregate?.entryCount,
  );

  const waterTotalMl = roundMetric(
    sanitizeNonNegative(input.water?.totalMl ?? aggregate?.waterMl),
    0,
  );
  const waterGoalMl = sanitizePositiveOptional(input.water?.goalMl);
  const waterPercent =
    waterGoalMl !== undefined
      ? Math.max(0, Math.round((waterTotalMl / waterGoalMl) * 100))
      : undefined;

  const steps = sanitizeNonNegativeInt(
    input.activity?.steps ?? aggregate?.steps,
  );
  const deduplicatedExerciseCalories = roundMetric(
    sanitizeNonNegative(
      input.activity?.deduplicatedExerciseCalories ??
        aggregate?.deduplicatedExerciseCalories,
    ),
    0,
  );
  const activityCount = sanitizeNonNegativeInt(input.activity?.activityCount);

  const fasting = buildFastingSummary(input.fasting);

  const streaks: TodayStreaksSummary = input.streaks
    ? isStreakSummary(input.streaks)
      ? {
          nutritionCurrent: sanitizeNonNegativeInt(
            input.streaks.logging.currentDays,
          ),
          trainingCurrent: sanitizeNonNegativeInt(
            input.streaks.training.currentDays,
          ),
          waterCurrent: sanitizeNonNegativeInt(input.streaks.water.currentDays),
          completionCurrent: sanitizeNonNegativeInt(
            input.streaks.completion.currentDays,
          ),
        }
      : {
          nutritionCurrent: sanitizeNonNegativeInt(
            input.streaks.nutritionCurrent,
          ),
          trainingCurrent: sanitizeNonNegativeInt(
            input.streaks.trainingCurrent,
          ),
          waterCurrent: sanitizeNonNegativeInt(input.streaks.waterCurrent),
          completionCurrent: sanitizeNonNegativeInt(
            input.streaks.completionCurrent,
          ),
        }
    : {
        nutritionCurrent: 0,
        trainingCurrent: 0,
        waterCurrent: 0,
        completionCurrent: 0,
      };

  const dayCompleted = Boolean(
    input.dayCompleted ?? aggregate?.dayCompleted ?? false,
  );
  const latestWeightKg = sanitizePositiveOptional(
    input.latestWeightKg !== undefined
      ? input.latestWeightKg
      : aggregate?.latestWeightKg,
  );

  return {
    diaryDate: input.diaryDate,
    activeWorkout,
    workoutsCompletedToday,
    nutrition: {
      caloriesConsumed,
      ...(caloriesGoal !== undefined ? { caloriesGoal } : {}),
      ...(caloriesRemaining !== undefined ? { caloriesRemaining } : {}),
      proteinG,
      ...(proteinGoalG !== undefined ? { proteinGoalG } : {}),
      carbsG,
      ...(carbsGoalG !== undefined ? { carbsGoalG } : {}),
      fatG,
      ...(fatGoalG !== undefined ? { fatGoalG } : {}),
      dayType,
      entryCount,
    },
    water: {
      totalMl: waterTotalMl,
      ...(waterGoalMl !== undefined ? { goalMl: waterGoalMl } : {}),
      ...(waterPercent !== undefined ? { percent: waterPercent } : {}),
    },
    activity: {
      steps,
      ...(input.activity?.usesGarmin ? { usesGarmin: true } : {}),
      ...(input.activity?.phoneSource
        ? { phoneSource: input.activity.phoneSource }
        : {}),
      deduplicatedExerciseCalories,
      activityCount,
    },
    fasting,
    streaks,
    dayCompleted,
    ...(latestWeightKg !== undefined ? { latestWeightKg } : {}),
    ...(input.isOffline !== undefined ? { isOffline: input.isOffline } : {}),
  };
}

/**
 * Adapter from flat `src/types/healthProgress.ts` `TodayDashboardSummary` into the
 * rich Today UI `TodayDashboardSummary`.
 */
export function fromHealthTodaySummary(
  source: HealthTodayDashboardSummary,
  extra?: {
    activeWorkout?: TodayActiveWorkout | null;
    activityCount?: number;
    entryCount?: number;
    fastingProtocol?: FastingProtocol;
    isOffline?: boolean;
  },
): TodayDashboardSummary {
  const activeWorkout: TodayActiveWorkout | null =
    extra?.activeWorkout !== undefined
      ? extra.activeWorkout
      : source.hasActiveWorkout && source.activeWorkoutTitle
        ? {
            title: source.activeWorkoutTitle,
            exerciseCount: 0,
            completedSets: 0,
            startedAt: '',
          }
        : null;

  return buildTodayDashboardSummary({
    diaryDate: source.diaryDate,
    activeWorkout,
    workoutsCompletedToday: source.workoutsToday,
    nutrition: {
      caloriesConsumed: source.caloriesConsumed,
      caloriesGoal: source.caloriesGoal,
      caloriesRemaining: source.caloriesRemaining,
      proteinG: source.proteinG,
      proteinGoalG: source.proteinGoalG,
      carbsG: source.carbsG,
      carbsGoalG: source.carbsGoalG,
      fatG: source.fatG,
      fatGoalG: source.fatGoalG,
      dayType: source.dayType,
      entryCount: extra?.entryCount ?? 0,
    },
    water: {
      totalMl: source.waterMl,
      goalMl: source.waterGoalMl,
    },
    activity: {
      steps: source.steps,
      deduplicatedExerciseCalories: source.deduplicatedExerciseCalories,
      activityCount: extra?.activityCount ?? 0,
    },
    fasting: source.activeFast
      ? {
          active: true,
          protocol: extra?.fastingProtocol,
          startedAt: source.activeFast.startedAt,
          targetEndAt: source.activeFast.targetEndAt,
          elapsedMinutes: source.activeFast.elapsedMinutes,
          remainingMinutes: source.activeFast.remainingMinutes,
        }
      : { active: false },
    streaks: source.streaks,
    dayCompleted: source.dayCompleted,
    latestWeightKg: source.latestWeightKg,
    isOffline: extra?.isOffline,
  });
}

/**
 * Build contextual `+` quick actions (§9) ordered by priority for the current day state.
 * Prioritizes `RESUME_WORKOUT` when a workout is active (else `START_WORKOUT`), and switches
 * `COMPLETE_DAY` to `REOPEN_DAY` when the day is already completed.
 */
export function buildContextualQuickActions(
  summary: TodayDashboardSummary,
  interest: TrainingInterest = 'strength',
): TodayQuickAction[] {
  const workoutAction: TodayQuickAction = summary.activeWorkout
    ? {
        id: 'RESUME_WORKOUT',
        labelKey: 'today.quickAction.RESUME_WORKOUT.label',
        subtitleKey: 'today.quickAction.RESUME_WORKOUT.subtitle',
        priority: 1,
        emphasized: true,
        params: {
          title: summary.activeWorkout.title,
          sets: summary.activeWorkout.completedSets,
        },
      }
    : {
        id: 'START_WORKOUT',
        labelKey: 'today.quickAction.START_WORKOUT.label',
        subtitleKey: 'today.quickAction.START_WORKOUT.subtitle',
        priority: 1,
        emphasized: true,
      };

  const dayAction: TodayQuickAction = summary.dayCompleted
    ? {
        id: 'REOPEN_DAY',
        labelKey: 'today.quickAction.REOPEN_DAY.label',
        subtitleKey: 'today.quickAction.REOPEN_DAY.subtitle',
        priority: 7,
      }
    : {
        id: 'COMPLETE_DAY',
        labelKey: 'today.quickAction.COMPLETE_DAY.label',
        subtitleKey: 'today.quickAction.COMPLETE_DAY.subtitle',
        priority: 7,
      };

  const sports: TodayQuickAction[] = [];
  if (summary.activeWorkout || interest !== 'running')
    sports.push(workoutAction);
  if (interest !== 'strength')
    sports.push({
      id: 'PLAN_RUN',
      labelKey: 'today.quickAction.PLAN_RUN.label',
      subtitleKey: 'today.quickAction.PLAN_RUN.subtitle',
      priority: 1,
      emphasized: !sports.length,
    });

  return [
    ...sports,
    {
      id: 'LOG_FOOD',
      labelKey: 'today.quickAction.LOG_FOOD.label',
      subtitleKey: 'today.quickAction.LOG_FOOD.subtitle',
      priority: 2,
    },
    {
      id: 'QUICK_ADD',
      labelKey: 'today.quickAction.QUICK_ADD.label',
      subtitleKey: 'today.quickAction.QUICK_ADD.subtitle',
      priority: 3,
    },
    {
      id: 'LOG_WATER',
      labelKey: 'today.quickAction.LOG_WATER.label',
      subtitleKey: 'today.quickAction.LOG_WATER.subtitle',
      priority: 4,
    },
    {
      id: 'LOG_WEIGHT',
      labelKey: 'today.quickAction.LOG_WEIGHT.label',
      subtitleKey: 'today.quickAction.LOG_WEIGHT.subtitle',
      priority: 5,
    },
    {
      id: 'LOG_ACTIVITY',
      labelKey: 'today.quickAction.LOG_ACTIVITY.label',
      subtitleKey: 'today.quickAction.LOG_ACTIVITY.subtitle',
      priority: 6,
    },
    dayAction,
  ];
}

/** Format a numeric metric cleanly without redundant `.0`. */
export function formatTodayNumber(value: number, maxDecimals = 0): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = roundMetric(value, maxDecimals);
  return Number.isInteger(rounded)
    ? String(rounded)
    : rounded.toFixed(maxDecimals).replace(/\.?0+$/, '');
}

/** Format minutes into a compact human-readable duration (e.g. `12h 30m`, `45m`). */
export function formatDurationMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(minutes) ? minutes : 0));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours === 0) return `${mins}m`;
  return `${hours}h ${String(mins).padStart(2, '0')}m`;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Format a `YYYY-MM-DD` diary date cleanly in FR or EN without timezone drift. */
export function formatTodayDate(
  diaryDate: string,
  locale: 'fr' | 'en',
): string {
  const match = ISO_DATE_RE.exec(diaryDate);
  if (!match) return diaryDate;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (Number.isNaN(date.getTime())) return diaryDate;

  try {
    const formatted = new Intl.DateTimeFormat(
      locale === 'fr' ? 'fr-FR' : 'en-US',
      {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      },
    ).format(date);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  } catch {
    return diaryDate;
  }
}
