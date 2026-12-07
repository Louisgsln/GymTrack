import { localDay } from '../features/history/dates';
import {
  aggregateEntryTotals,
  assertValidDiaryDate,
  getWeekDates,
} from '../features/nutrition/diaryOperations';
import { computeUserStreaks } from '../features/progress/overview';
import { EntityRepository } from '../repositories/entities';
import { getDayActivitySummary } from './activity';
import { resolveDailyNutritionGoal } from './nutritionGoals';
import { getDayWater, getWaterPrefs } from './water';
import type { DeepLinkRoute } from '../types/ecosystemPlatform';
import { diaryEntrySchema, type DiaryEntry } from '../types/nutrition';
import { DomainError } from '../utils/errors';

export interface WatchRestTimerSnapshot {
  active: boolean;
  endsAt: string | null;
  remainingSeconds: number;
}

export interface WatchActiveWorkoutSnapshot {
  workoutId: string;
  title: string;
  startedAt: string;
  completedSets: number;
  totalSets: number;
  currentExerciseName: string | null;
  restTimer: WatchRestTimerSnapshot;
}

export interface WatchNutritionSnapshot {
  consumedCalories: number;
  targetCalories: number | null;
  remainingCalories: number | null;
  consumedProteinG: number;
  targetProteinG: number | null;
  remainingProteinG: number | null;
}

export interface WatchHydrationSnapshot {
  consumedMl: number;
  goalMl: number;
  remainingMl: number;
}

export interface WatchActivitySnapshot {
  steps: number;
  activeMinutes: number;
  deduplicatedExerciseCalories: number;
}

/** Compact companion sync payload for Apple Watch / Wear OS (§155–§156). */
export interface WatchSyncSnapshot {
  schemaVersion: 1;
  generatedAt: string;
  diaryDate: string;
  activeWorkout: WatchActiveWorkoutSnapshot | null;
  nutrition: WatchNutritionSnapshot;
  hydration: WatchHydrationSnapshot;
  activity: WatchActivitySnapshot;
}

export const WIDGET_SNAPSHOT_KINDS = [
  'CALORIES_MACROS',
  'HYDRATION',
  'WORKOUT_STREAK',
  'QUICK_LOG_ACTIONS',
] as const;
export type WidgetSnapshotKind = (typeof WIDGET_SNAPSHOT_KINDS)[number];

export interface CaloriesMacrosWidgetSnapshot {
  kind: 'CALORIES_MACROS';
  diaryDate: string;
  consumedCalories: number;
  targetCalories: number | null;
  remainingCalories: number | null;
  proteinG: number;
  targetProteinG: number | null;
  remainingProteinG: number | null;
  carbsG: number;
  targetCarbsG: number | null;
  fatG: number;
  targetFatG: number | null;
  progressRatio: number | null;
}

export interface HydrationWidgetSnapshot {
  kind: 'HYDRATION';
  diaryDate: string;
  consumedMl: number;
  goalMl: number;
  remainingMl: number;
  progressRatio: number;
  quickAddPresetsMl: number[];
}

export interface WorkoutStreakWidgetSnapshot {
  kind: 'WORKOUT_STREAK';
  diaryDate: string;
  currentTrainingStreakDays: number;
  longestTrainingStreakDays: number;
  currentLoggingStreakDays: number;
  longestLoggingStreakDays: number;
  lastWorkoutDate: string | null;
  hasActiveWorkout: boolean;
  workoutsThisWeek: number;
}

export type WidgetQuickActionId =
  | 'LOG_FOOD'
  | 'LOG_WATER'
  | 'START_WORKOUT'
  | 'RESUME_WORKOUT'
  | 'SCAN_BARCODE';

export interface WidgetQuickActionItem {
  id: WidgetQuickActionId;
  route: DeepLinkRoute;
  deepLink: string;
}

export interface QuickLogActionsWidgetSnapshot {
  kind: 'QUICK_LOG_ACTIONS';
  diaryDate: string;
  actions: WidgetQuickActionItem[];
}

export type WidgetSnapshot =
  | CaloriesMacrosWidgetSnapshot
  | HydrationWidgetSnapshot
  | WorkoutStreakWidgetSnapshot
  | QuickLogActionsWidgetSnapshot;

/** Structured snapshot bundle for iOS WidgetKit / Android Glance Home & Lock Screen widgets (§157). */
export interface WidgetSnapshotsBundle {
  schemaVersion: 1;
  generatedAt: string;
  diaryDate: string;
  widgets: {
    CALORIES_MACROS: CaloriesMacrosWidgetSnapshot;
    HYDRATION: HydrationWidgetSnapshot;
    WORKOUT_STREAK: WorkoutStreakWidgetSnapshot;
    QUICK_LOG_ACTIONS: QuickLogActionsWidgetSnapshot;
  };
  list: [
    CaloriesMacrosWidgetSnapshot,
    HydrationWidgetSnapshot,
    WorkoutStreakWidgetSnapshot,
    QuickLogActionsWidgetSnapshot,
  ];
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function round1(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function round3(value: number): number {
  const rounded = Math.round((value + Number.EPSILON) * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

async function queryDiaryEntriesForDate(
  repo: EntityRepository,
  diaryDate: string,
): Promise<DiaryEntry[]> {
  const rows = await repo.db.all<{ payload: string }>(
    'SELECT payload FROM food_diary_entries WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [repo.ownerId, diaryDate],
  );
  return rows
    .map((row) => diaryEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt);
}

async function loadActiveWorkoutSnapshot(
  repo: EntityRepository,
): Promise<WatchActiveWorkoutSnapshot | null> {
  const workouts = await repo.list('workouts');
  const active = workouts
    .filter((workout) => workout.status === 'ACTIVE')
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];

  if (!active) {
    return null;
  }

  const [allWorkoutExercises, allSets, allExercises] = await Promise.all([
    repo.list('workout_exercises'),
    repo.list('workout_sets'),
    repo.list('exercises'),
  ]);

  const workoutExercises = allWorkoutExercises
    .filter((item) => item.workoutId === active.id)
    .sort((a, b) => a.position - b.position);

  const exerciseIdSet = new Set(workoutExercises.map((item) => item.id));
  const liveSets = allSets.filter(
    (set) => !set.deletedAt && exerciseIdSet.has(set.workoutExerciseId),
  );

  const completedSets = liveSets.filter(
    (set) => set.completedAt !== null,
  ).length;
  const totalSets = liveSets.length;

  const exerciseById = new Map(allExercises.map((ex) => [ex.id, ex]));
  let currentExerciseName: string | null = null;
  for (const we of workoutExercises) {
    const setsForWe = liveSets.filter((set) => set.workoutExerciseId === we.id);
    const hasPending = setsForWe.some((set) => set.completedAt === null);
    if (hasPending) {
      currentExerciseName = exerciseById.get(we.exerciseId)?.name ?? null;
      break;
    }
  }
  if (currentExerciseName === null && workoutExercises.length > 0) {
    const lastWe = workoutExercises[workoutExercises.length - 1]!;
    currentExerciseName = exerciseById.get(lastWe.exerciseId)?.name ?? null;
  }

  const nowMs = Date.parse(repo.runtime.now());
  const endsMs = active.restEndsAt ? Date.parse(active.restEndsAt) : NaN;
  const restActive = Number.isFinite(endsMs) && endsMs > nowMs;
  const remainingSeconds = restActive
    ? Math.max(0, Math.ceil((endsMs - nowMs) / 1000))
    : 0;

  return {
    workoutId: active.id,
    title: active.title,
    startedAt: active.startedAt,
    completedSets,
    totalSets,
    currentExerciseName,
    restTimer: {
      active: restActive,
      endsAt: restActive ? active.restEndsAt : null,
      remainingSeconds,
    },
  };
}

/**
 * Build compact structured payload for Apple Watch / Wear OS companion sync (§155–§156).
 * Includes active workout sets & rest timer, today's calories/protein remaining, hydration ml, and steps.
 */
export async function buildWatchSyncSnapshot(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<WatchSyncSnapshot> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  const [activeWorkout, diaryEntries, waterSummary, activitySummary] =
    await Promise.all([
      loadActiveWorkoutSnapshot(repo),
      queryDiaryEntriesForDate(repo, diaryDate),
      getDayWater(repo.db, repo, ownerId, diaryDate),
      getDayActivitySummary(repo, ownerId, diaryDate),
    ]);

  const dailyGoal = await resolveDailyNutritionGoal(repo, ownerId, diaryDate, {
    exerciseEntries: activitySummary.acceptedEntries,
  });

  const totals = aggregateEntryTotals(diaryEntries);
  const consumedCalories = round1(totals.calories);
  const consumedProteinG = round1(totals.protein);

  const targetCalories = dailyGoal ? round1(dailyGoal.effectiveCalories) : null;
  const targetProteinG = dailyGoal ? round1(dailyGoal.proteinG) : null;

  return {
    schemaVersion: 1,
    generatedAt: repo.runtime.now(),
    diaryDate,
    activeWorkout,
    nutrition: {
      consumedCalories,
      targetCalories,
      remainingCalories:
        targetCalories !== null
          ? round1(targetCalories - consumedCalories)
          : null,
      consumedProteinG,
      targetProteinG,
      remainingProteinG:
        targetProteinG !== null
          ? round1(targetProteinG - consumedProteinG)
          : null,
    },
    hydration: {
      consumedMl: waterSummary.totalMl,
      goalMl: waterSummary.goalMl,
      remainingMl: waterSummary.remainingMl,
    },
    activity: {
      steps: activitySummary.totalSteps,
      activeMinutes: activitySummary.activeMinutes,
      deduplicatedExerciseCalories:
        activitySummary.deduplicatedExerciseCalories,
    },
  };
}

/**
 * Build structured snapshot models for Home & Lock Screen widgets (§157):
 * `CALORIES_MACROS`, `HYDRATION`, `WORKOUT_STREAK`, and `QUICK_LOG_ACTIONS`.
 */
export async function buildWidgetSnapshots(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<WidgetSnapshotsBundle> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  const [
    diaryEntries,
    waterSummary,
    waterPrefs,
    activitySummary,
    streaks,
    workouts,
  ] = await Promise.all([
    queryDiaryEntriesForDate(repo, diaryDate),
    getDayWater(repo.db, repo, ownerId, diaryDate),
    getWaterPrefs(repo.db, ownerId),
    getDayActivitySummary(repo, ownerId, diaryDate),
    computeUserStreaks(repo, ownerId, diaryDate),
    repo.list('workouts'),
  ]);

  const dailyGoal = await resolveDailyNutritionGoal(repo, ownerId, diaryDate, {
    exerciseEntries: activitySummary.acceptedEntries,
  });

  const totals = aggregateEntryTotals(diaryEntries);
  const consumedCalories = round1(totals.calories);
  const proteinG = round1(totals.protein);
  const carbsG = round1(totals.carbs);
  const fatG = round1(totals.fat);

  const targetCalories = dailyGoal ? round1(dailyGoal.effectiveCalories) : null;
  const targetProteinG = dailyGoal ? round1(dailyGoal.proteinG) : null;
  const targetCarbsG = dailyGoal ? round1(dailyGoal.carbsG) : null;
  const targetFatG = dailyGoal ? round1(dailyGoal.fatG) : null;

  const caloriesMacros: CaloriesMacrosWidgetSnapshot = {
    kind: 'CALORIES_MACROS',
    diaryDate,
    consumedCalories,
    targetCalories,
    remainingCalories:
      targetCalories !== null
        ? round1(targetCalories - consumedCalories)
        : null,
    proteinG,
    targetProteinG,
    remainingProteinG:
      targetProteinG !== null ? round1(targetProteinG - proteinG) : null,
    carbsG,
    targetCarbsG,
    fatG,
    targetFatG,
    progressRatio:
      targetCalories !== null && targetCalories > 0
        ? round3(Math.min(1, Math.max(0, consumedCalories / targetCalories)))
        : null,
  };

  const hydration: HydrationWidgetSnapshot = {
    kind: 'HYDRATION',
    diaryDate,
    consumedMl: waterSummary.totalMl,
    goalMl: waterSummary.goalMl,
    remainingMl: waterSummary.remainingMl,
    progressRatio: round3(
      waterSummary.goalMl > 0
        ? Math.min(1, Math.max(0, waterSummary.totalMl / waterSummary.goalMl))
        : 0,
    ),
    quickAddPresetsMl: [...waterPrefs.quickPresetsMl],
  };

  const weekDates = new Set(getWeekDates(diaryDate, 1));
  const hasActiveWorkout = workouts.some(
    (workout) => workout.status === 'ACTIVE',
  );
  const workoutsThisWeek = workouts.filter(
    (workout) =>
      workout.status === 'FINISHED' &&
      weekDates.has(localDay(workout.startedAt)),
  ).length;

  const workoutStreak: WorkoutStreakWidgetSnapshot = {
    kind: 'WORKOUT_STREAK',
    diaryDate,
    currentTrainingStreakDays: streaks.training.currentDays,
    longestTrainingStreakDays: streaks.training.longestDays,
    currentLoggingStreakDays: streaks.logging.currentDays,
    longestLoggingStreakDays: streaks.logging.longestDays,
    lastWorkoutDate: streaks.training.lastActiveDate,
    hasActiveWorkout,
    workoutsThisWeek,
  };

  const quickLogActions: QuickLogActionsWidgetSnapshot = {
    kind: 'QUICK_LOG_ACTIONS',
    diaryDate,
    actions: [
      {
        id: hasActiveWorkout ? 'RESUME_WORKOUT' : 'START_WORKOUT',
        route: 'train',
        deepLink: hasActiveWorkout
          ? 'gymtrack://train?action=resume'
          : 'gymtrack://train?action=start',
      },
      {
        id: 'LOG_FOOD',
        route: 'diary',
        deepLink: `gymtrack://diary?date=${diaryDate}&action=quick-add`,
      },
      {
        id: 'SCAN_BARCODE',
        route: 'diary',
        deepLink: `gymtrack://diary?date=${diaryDate}&action=barcode`,
      },
      {
        id: 'LOG_WATER',
        route: 'today',
        deepLink: `gymtrack://today?date=${diaryDate}&action=log-water`,
      },
    ],
  };

  return {
    schemaVersion: 1,
    generatedAt: repo.runtime.now(),
    diaryDate,
    widgets: {
      CALORIES_MACROS: caloriesMacros,
      HYDRATION: hydration,
      WORKOUT_STREAK: workoutStreak,
      QUICK_LOG_ACTIONS: quickLogActions,
    },
    list: [caloriesMacros, hydration, workoutStreak, quickLogActions],
  };
}
