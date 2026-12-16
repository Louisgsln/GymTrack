import { localDay } from '../features/history/dates';
import {
  aggregateEntryTotals,
  assertValidDiaryDate,
  getWeekDates,
  shiftDiaryDate,
} from '../features/nutrition/diaryOperations';
import { computeUserStreaks } from '../features/progress/overview';
import { EntityRepository } from '../repositories/entities';
import { getDayActivitySummary } from './activity';
import { resolveDailyNutritionGoal } from './nutritionGoals';
import { getDayWater, getWaterPrefs } from './water';
import type { DeepLinkRoute } from '../types/ecosystemPlatform';
import {
  exerciseSchema,
  workoutExerciseSchema,
  workoutSchema,
  workoutSetSchema,
} from '../types/entities';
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
  previousDayDate?: string;
  activeWorkout: WatchActiveWorkoutSnapshot | null;
  nutrition: WatchNutritionSnapshot;
  hydration: WatchHydrationSnapshot;
  activity: WatchActivitySnapshot;
  quickActions?: {
    addWater250DeepLink: string;
    restTimerDeepLink: string;
    trainDeepLink: string;
  };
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
  validThroughDate?: string;
  currentTrainingStreakDays: number;
  currentTrainingStreakWeeks?: number;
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
  const activeRow = await repo.db.first<{ payload: string }>(
    "SELECT payload FROM workouts WHERE owner_id = ? AND status = 'ACTIVE' ORDER BY started_at DESC LIMIT 1",
    [repo.ownerId],
  );
  if (!activeRow) {
    return null;
  }
  const active = workoutSchema.parse(JSON.parse(activeRow.payload));
  if (active.status !== 'ACTIVE') {
    return null;
  }

  const weRows = await repo.db.all<{ payload: string }>(
    `SELECT payload FROM workout_exercises WHERE owner_id = ? AND workout_id = ? AND json_extract(payload, '$.deletedAt') IS NULL ORDER BY rowid`,
    [repo.ownerId, active.id],
  );
  const workoutExercises = weRows
    .map((row) => workoutExerciseSchema.parse(JSON.parse(row.payload)))
    .filter((item) => !item.deletedAt)
    .sort((a, b) => a.position - b.position);

  const workoutExerciseIds = workoutExercises.map((item) => item.id);
  const uniqueExerciseIds = [
    ...new Set(workoutExercises.map((item) => item.exerciseId)),
  ];

  const [liveSets, matchingExercises] = await Promise.all([
    workoutExerciseIds.length > 0
      ? repo.db
          .all<{ payload: string }>(
            `SELECT payload FROM workout_sets WHERE owner_id = ? AND workout_exercise_id IN (${workoutExerciseIds.map(() => '?').join(',')}) ORDER BY rowid`,
            [repo.ownerId, ...workoutExerciseIds],
          )
          .then((rows) =>
            rows
              .map((row) => workoutSetSchema.parse(JSON.parse(row.payload)))
              .filter((set) => !set.deletedAt),
          )
      : Promise.resolve([]),
    uniqueExerciseIds.length > 0
      ? repo.db
          .all<{ payload: string }>(
            `SELECT payload FROM exercises WHERE owner_id = ? AND id IN (${uniqueExerciseIds.map(() => '?').join(',')})`,
            [repo.ownerId, ...uniqueExerciseIds],
          )
          .then((rows) =>
            rows.map((row) => exerciseSchema.parse(JSON.parse(row.payload))),
          )
      : Promise.resolve([]),
  ]);

  const completedSets = liveSets.filter(
    (set) => set.completedAt !== null,
  ).length;
  const totalSets = liveSets.length;

  const exerciseById = new Map(matchingExercises.map((ex) => [ex.id, ex]));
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

interface SharedDailyCompanionData {
  diaryEntries: DiaryEntry[];
  waterSummary: Awaited<ReturnType<typeof getDayWater>>;
  activitySummary: Awaited<ReturnType<typeof getDayActivitySummary>>;
  dailyGoal: Awaited<ReturnType<typeof resolveDailyNutritionGoal>>;
}

interface WeeklyWorkoutActivitySummary {
  hasActiveWorkout: boolean;
  workoutsThisWeek: number;
}

async function loadSharedDailyCompanionData(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<SharedDailyCompanionData> {
  const [diaryEntries, waterSummary, activitySummary] = await Promise.all([
    queryDiaryEntriesForDate(repo, diaryDate),
    getDayWater(repo.db, repo, ownerId, diaryDate),
    getDayActivitySummary(repo, ownerId, diaryDate),
  ]);

  const dailyGoal = await resolveDailyNutritionGoal(repo, ownerId, diaryDate, {
    exerciseEntries: activitySummary.acceptedEntries,
  });

  return { diaryEntries, waterSummary, activitySummary, dailyGoal };
}

async function loadWeeklyAndActiveWorkouts(
  repo: EntityRepository,
  diaryDate: string,
): Promise<WeeklyWorkoutActivitySummary> {
  const weekDates = getWeekDates(diaryDate, 1);
  const weekDateSet = new Set(weekDates);
  const minStartedAt = `${shiftDiaryDate(weekDates[0]!, -1)}T00:00:00.000Z`;
  const rows = await repo.db.all<{ status: string; started_at: string }>(
    `SELECT status, started_at
     FROM workouts
     WHERE owner_id = ?
       AND (status = 'ACTIVE' OR (status = 'FINISHED' AND started_at >= ?))`,
    [repo.ownerId, minStartedAt],
  );
  let hasActiveWorkout = false;
  let workoutsThisWeek = 0;
  for (const row of rows) {
    if (row.status === 'ACTIVE') {
      hasActiveWorkout = true;
    } else if (
      row.status === 'FINISHED' &&
      weekDateSet.has(localDay(row.started_at))
    ) {
      workoutsThisWeek += 1;
    }
  }
  return { hasActiveWorkout, workoutsThisWeek };
}

function composeWatchSyncSnapshot(
  generatedAt: string,
  diaryDate: string,
  activeWorkout: WatchActiveWorkoutSnapshot | null,
  shared: SharedDailyCompanionData,
): WatchSyncSnapshot {
  const { diaryEntries, waterSummary, activitySummary, dailyGoal } = shared;
  const totals = aggregateEntryTotals(diaryEntries);
  const consumedCalories = round1(totals.calories);
  const consumedProteinG = round1(totals.protein);

  const targetCalories = dailyGoal ? round1(dailyGoal.effectiveCalories) : null;
  const targetProteinG = dailyGoal ? round1(dailyGoal.proteinG) : null;

  return {
    schemaVersion: 1,
    generatedAt,
    diaryDate,
    previousDayDate: shiftDiaryDate(diaryDate, -1),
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
    quickActions: {
      addWater250DeepLink: 'gymtrack://water/add?ml=250',
      restTimerDeepLink: 'gymtrack://train?action=rest',
      trainDeepLink: 'gymtrack://train',
    },
  };
}

function composeWidgetSnapshots(
  generatedAt: string,
  diaryDate: string,
  shared: SharedDailyCompanionData,
  waterPrefs: Awaited<ReturnType<typeof getWaterPrefs>>,
  streaks: Awaited<ReturnType<typeof computeUserStreaks>>,
  workoutActivity: WeeklyWorkoutActivitySummary,
): WidgetSnapshotsBundle {
  const { diaryEntries, waterSummary, dailyGoal } = shared;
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

  const { hasActiveWorkout, workoutsThisWeek } = workoutActivity;

  const workoutStreak: WorkoutStreakWidgetSnapshot = {
    kind: 'WORKOUT_STREAK',
    diaryDate,
    validThroughDate: shiftDiaryDate(diaryDate, 1),
    currentTrainingStreakDays: streaks.training.currentDays,
    currentTrainingStreakWeeks: streaks.trainingWeekly.currentWeeks,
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
    generatedAt,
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

  const [activeWorkout, shared] = await Promise.all([
    loadActiveWorkoutSnapshot(repo),
    loadSharedDailyCompanionData(repo, ownerId, diaryDate),
  ]);

  return composeWatchSyncSnapshot(
    repo.runtime.now(),
    diaryDate,
    activeWorkout,
    shared,
  );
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

  const [shared, waterPrefs, streaks, workoutActivity] = await Promise.all([
    loadSharedDailyCompanionData(repo, ownerId, diaryDate),
    getWaterPrefs(repo.db, ownerId),
    computeUserStreaks(repo, ownerId, diaryDate),
    loadWeeklyAndActiveWorkouts(repo, diaryDate),
  ]);

  return composeWidgetSnapshots(
    repo.runtime.now(),
    diaryDate,
    shared,
    waterPrefs,
    streaks,
    workoutActivity,
  );
}

/**
 * Build both Watch and Widget companion snapshots in a single shared pass,
 * avoiding duplicate diary, water, activity, and goal queries.
 */
export async function buildCompanionSnapshots(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<{ watch: WatchSyncSnapshot; widgets: WidgetSnapshotsBundle }> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  const [activeWorkout, shared, waterPrefs, streaks, workoutActivity] =
    await Promise.all([
      loadActiveWorkoutSnapshot(repo),
      loadSharedDailyCompanionData(repo, ownerId, diaryDate),
      getWaterPrefs(repo.db, ownerId),
      computeUserStreaks(repo, ownerId, diaryDate),
      loadWeeklyAndActiveWorkouts(repo, diaryDate),
    ]);

  const generatedAt = repo.runtime.now();
  return {
    watch: composeWatchSyncSnapshot(
      generatedAt,
      diaryDate,
      activeWorkout,
      shared,
    ),
    widgets: composeWidgetSnapshots(
      generatedAt,
      diaryDate,
      shared,
      waterPrefs,
      streaks,
      workoutActivity,
    ),
  };
}

export const COMPANION_SYNC_DEBOUNCE_MS = 1500;

const COMPANION_RELEVANT_QUERY_ROOTS = new Set([
  'training',
  'today',
  'diary',
  'nutrition',
  'nutrition-core',
  'nutrition-goals',
  'water',
  'activity',
  'steps',
  'progress',
  'streaks',
  'health',
  'workouts',
  'ecosystem-platform',
  'share-streak',
]);

export function isCompanionRelevantQueryKey(
  queryKey: readonly unknown[],
): boolean {
  if (!Array.isArray(queryKey) || queryKey.length === 0) return false;
  const root = String(queryKey[0] ?? '');
  return COMPANION_RELEVANT_QUERY_ROOTS.has(root);
}

export interface CompanionDisplayState {
  freshness: 'TODAY' | 'YESTERDAY' | 'STALE';
  dayBadge: string | null;
  preservesStreak: boolean;
  preservesDailyMetrics: boolean;
  preservesActiveWorkout: boolean;
  streakDays: number;
  streakWeeks: number;
}

/**
 * Resolve how Watch / Widget surfaces render a persisted companion snapshot across midnight (P1-17):
 * - Same day -> live `TODAY` metrics.
 * - Next day (after 00:00) -> clean `YESTERDAY` ("Hier" / "Yesterday") state while preserving the streak
 *   and any active late-night workout instead of blanking to "— Ouvrir Cime".
 * - Older than yesterday -> daily counters go stale, while the workout streak remains preserved.
 */
export function resolveCompanionDisplayState(
  watch: WatchSyncSnapshot,
  streakWidget: WorkoutStreakWidgetSnapshot | null | undefined,
  referenceDate: string,
  locale: 'fr' | 'en' = 'fr',
): CompanionDisplayState {
  assertValidDiaryDate(referenceDate);
  const yesterday = shiftDiaryDate(referenceDate, -1);
  const freshness: CompanionDisplayState['freshness'] =
    watch.diaryDate === referenceDate
      ? 'TODAY'
      : watch.diaryDate === yesterday
        ? 'YESTERDAY'
        : 'STALE';

  return {
    freshness,
    dayBadge:
      freshness === 'YESTERDAY'
        ? locale === 'fr'
          ? 'Hier'
          : 'Yesterday'
        : null,
    preservesStreak: streakWidget != null,
    preservesDailyMetrics: freshness === 'TODAY' || freshness === 'YESTERDAY',
    preservesActiveWorkout: watch.activeWorkout !== null,
    streakDays: streakWidget?.currentTrainingStreakDays ?? 0,
    streakWeeks: streakWidget?.currentTrainingStreakWeeks ?? 0,
  };
}
