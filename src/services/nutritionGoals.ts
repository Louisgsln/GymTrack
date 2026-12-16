import type { Database, SqlConnection } from '../database/connection';
import { localDiaryDate } from '../features/nutrition/calculations';
import { shiftDiaryDate } from '../features/nutrition/diaryOperations';
import {
  getDayOfWeekFromDate,
  macrosFromPercentages,
  percentagesFromMacros,
  resolveDailyGoal,
  validateGoalTargets,
} from '../features/nutrition/goals';
import { weekdayForDate } from '../features/programs/week';
import { EntityRepository } from '../repositories/entities';
import { workoutSchema } from '../types/entities';
import { activityEntrySchema } from '../types/healthProgress';
import type { CanonicalNutrientKey } from '../types/nutrition';
import {
  dailyNutritionOverrideSchema,
  nutritionGoalSchema,
  type ActivitySource,
  type CarbDisplayMode,
  type ComputedDailyGoal,
  type DailyNutritionOverride,
  type DailyOverrideType,
  type DayMacroTarget,
  type DayOfWeek,
  type EnergyProfile,
  type ExerciseCalorieEntry,
  type ExerciseCalorieMode,
  type MealGoalTarget,
  type NetCarbsRegion,
  type NutritionDashboardMode,
  type NutritionGoal,
  type NutritionGoalMode,
} from '../types/nutritionAdvanced';
import { DomainError } from '../utils/errors';
import { ProgramService } from './programs';

export interface SaveNutritionGoalInput {
  id?: string;
  mode: NutritionGoalMode;
  targetCalories: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  proteinPct?: number;
  carbsPct?: number;
  fatPct?: number;
  fiberG?: number;
  sodiumMg?: number;
  sugarG?: number;
  saturatedFatG?: number;
  carbDisplayMode?: CarbDisplayMode;
  netCarbsRegion?: NetCarbsRegion;
  dashboardMode?: NutritionDashboardMode;
  customDashboardNutrients?: CanonicalNutrientKey[];
  exerciseCalorieMode?: ExerciseCalorieMode;
  exerciseCaloriePercent?: number;
  trainingDayCaloriesDelta?: number;
  trainingDayCarbsDeltaG?: number;
  trainingDayProteinDeltaG?: number;
  restDayCaloriesDelta?: number;
  restDayCarbsDeltaG?: number;
  dayOfWeekTargets?: Partial<Record<DayOfWeek, DayMacroTarget>>;
  mealGoals?: Record<string, MealGoalTarget>;
  energyProfile?: EnergyProfile;
}

export interface SetDailyNutritionOverrideInput {
  diaryDate: string;
  dayType: DailyOverrideType;
  customCalories?: number;
  customProteinG?: number;
  customCarbsG?: number;
  customFatG?: number;
  note?: string;
}

export interface ResolveDailyNutritionGoalOptions {
  exerciseEntries?: readonly ExerciseCalorieEntry[];
  hasPlannedProgramWorkout?: boolean;
  activitySourcePriority?: readonly ActivitySource[];
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

async function listLiveGoals(
  repo: EntityRepository,
  tx: SqlConnection,
): Promise<NutritionGoal[]> {
  const all = await repo.list('nutrition_goals', tx);
  return all.filter((goal) => !goal.deletedAt);
}

async function listLiveOverrides(
  repo: EntityRepository,
  tx: SqlConnection,
): Promise<DailyNutritionOverride[]> {
  const all = await repo.list('daily_nutrition_overrides', tx);
  return all.filter((override) => !override.deletedAt);
}

/**
 * Retrieve the currently active nutrition goal for `ownerId`, or `null` if none exists.
 */
export async function getActiveNutritionGoal(
  repo: EntityRepository,
  ownerId: string,
): Promise<NutritionGoal | null> {
  assertOwner(repo, ownerId);
  const live = await listLiveGoals(repo, repo.db);
  const active = live
    .filter((goal) => goal.active)
    .sort(
      (a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) ||
        b.revision - a.revision ||
        b.id.localeCompare(a.id),
    );
  return active[0] ?? null;
}

/**
 * Atomically save a nutrition goal for `ownerId`, deactivating any prior active goal
 * so at most one active goal exists per owner.
 */
export async function saveNutritionGoal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: SaveNutritionGoalInput,
): Promise<NutritionGoal> {
  assertOwner(repo, ownerId);

  let proteinG: number;
  let carbsG: number;
  let fatG: number;
  let proteinPct: number | undefined;
  let carbsPct: number | undefined;
  let fatPct: number | undefined;

  if (input.mode === 'PERCENTAGE') {
    if (
      input.proteinPct === undefined ||
      input.carbsPct === undefined ||
      input.fatPct === undefined
    ) {
      throw new DomainError('INVALID_MACRO_PERCENTAGES');
    }
    const grams = macrosFromPercentages(input.targetCalories, {
      proteinPct: input.proteinPct,
      carbsPct: input.carbsPct,
      fatPct: input.fatPct,
    });
    proteinG = grams.proteinG;
    carbsG = grams.carbsG;
    fatG = grams.fatG;
    proteinPct = input.proteinPct;
    carbsPct = input.carbsPct;
    fatPct = input.fatPct;
  } else {
    if (
      input.proteinG === undefined ||
      input.carbsG === undefined ||
      input.fatG === undefined
    ) {
      throw new DomainError('INVALID_GOAL');
    }
    proteinG = input.proteinG;
    carbsG = input.carbsG;
    fatG = input.fatG;
    const computedPct = percentagesFromMacros({ proteinG, carbsG, fatG });
    if (
      computedPct.proteinPct + computedPct.carbsPct + computedPct.fatPct >
      0
    ) {
      proteinPct = computedPct.proteinPct;
      carbsPct = computedPct.carbsPct;
      fatPct = computedPct.fatPct;
    }
  }

  validateGoalTargets({
    mode: input.mode,
    targetCalories: input.targetCalories,
    proteinG,
    carbsG,
    fatG,
    proteinPct,
    carbsPct,
    fatPct,
    fiberG: input.fiberG,
    sodiumMg: input.sodiumMg,
    sugarG: input.sugarG,
    saturatedFatG: input.saturatedFatG,
    exerciseCalorieMode: input.exerciseCalorieMode ?? 'OFF',
    exerciseCaloriePercent: input.exerciseCaloriePercent,
    dayOfWeekTargets: input.dayOfWeekTargets,
    mealGoals: input.mealGoals,
  });

  return db.transaction(async (tx) => {
    const existingGoals = await listLiveGoals(repo, tx);
    let targetBase = repo.base();
    let existing: NutritionGoal | undefined;

    if (input.id !== undefined) {
      existing = existingGoals.find((goal) => goal.id === input.id);
      if (!existing) {
        throw new DomainError('GOAL_NOT_FOUND');
      }
      targetBase = {
        id: existing.id,
        ownerId: existing.ownerId,
        revision: existing.revision,
        createdAt: existing.createdAt,
        updatedAt: existing.updatedAt,
      };
    }

    const resolved = <
      K extends keyof SaveNutritionGoalInput & keyof NutritionGoal,
    >(
      key: K,
    ): NutritionGoal[K] | undefined =>
      key in input
        ? (input[key] as NutritionGoal[K] | undefined)
        : (existing?.[key] as NutritionGoal[K] | undefined);

    const fiberG = resolved('fiberG');
    const sodiumMg = resolved('sodiumMg');
    const sugarG = resolved('sugarG');
    const saturatedFatG = resolved('saturatedFatG');
    const customDashboardNutrients = resolved('customDashboardNutrients');
    const exerciseCaloriePercent = resolved('exerciseCaloriePercent');
    const trainingDayCaloriesDelta = resolved('trainingDayCaloriesDelta');
    const trainingDayCarbsDeltaG = resolved('trainingDayCarbsDeltaG');
    const trainingDayProteinDeltaG = resolved('trainingDayProteinDeltaG');
    const restDayCaloriesDelta = resolved('restDayCaloriesDelta');
    const restDayCarbsDeltaG = resolved('restDayCarbsDeltaG');
    const dayOfWeekTargets = resolved('dayOfWeekTargets');
    const mealGoals = resolved('mealGoals');
    const energyProfile = resolved('energyProfile');

    const candidate: NutritionGoal = {
      ...targetBase,
      mode: input.mode,
      targetCalories: input.targetCalories,
      proteinG,
      carbsG,
      fatG,
      ...(proteinPct !== undefined ? { proteinPct } : {}),
      ...(carbsPct !== undefined ? { carbsPct } : {}),
      ...(fatPct !== undefined ? { fatPct } : {}),
      ...(fiberG !== undefined ? { fiberG } : {}),
      ...(sodiumMg !== undefined ? { sodiumMg } : {}),
      ...(sugarG !== undefined ? { sugarG } : {}),
      ...(saturatedFatG !== undefined ? { saturatedFatG } : {}),
      carbDisplayMode:
        input.carbDisplayMode ?? existing?.carbDisplayMode ?? 'TOTAL_CARBS',
      netCarbsRegion: input.netCarbsRegion ?? existing?.netCarbsRegion ?? 'EU',
      dashboardMode: input.dashboardMode ?? existing?.dashboardMode ?? 'MACROS',
      ...(customDashboardNutrients !== undefined
        ? { customDashboardNutrients }
        : {}),
      exerciseCalorieMode:
        input.exerciseCalorieMode ?? existing?.exerciseCalorieMode ?? 'OFF',
      ...(exerciseCaloriePercent !== undefined
        ? { exerciseCaloriePercent }
        : {}),
      ...(trainingDayCaloriesDelta !== undefined
        ? { trainingDayCaloriesDelta }
        : {}),
      ...(trainingDayCarbsDeltaG !== undefined
        ? { trainingDayCarbsDeltaG }
        : {}),
      ...(trainingDayProteinDeltaG !== undefined
        ? { trainingDayProteinDeltaG }
        : {}),
      ...(restDayCaloriesDelta !== undefined ? { restDayCaloriesDelta } : {}),
      ...(restDayCarbsDeltaG !== undefined ? { restDayCarbsDeltaG } : {}),
      ...(dayOfWeekTargets !== undefined ? { dayOfWeekTargets } : {}),
      ...(mealGoals !== undefined ? { mealGoals } : {}),
      ...(energyProfile !== undefined ? { energyProfile } : {}),
      active: true,
      deletedAt: null,
    };

    const parsed = nutritionGoalSchema.safeParse(candidate);
    if (!parsed.success) {
      const hasPctIssue = parsed.error.issues.some(
        (issue) => issue.message === 'INVALID_MACRO_PERCENTAGES',
      );
      throw new DomainError(
        hasPctIssue ? 'INVALID_MACRO_PERCENTAGES' : 'INVALID_GOAL',
      );
    }

    for (const existing of existingGoals) {
      if (existing.active && existing.id !== parsed.data.id) {
        await repo.save(
          'nutrition_goals',
          {
            ...existing,
            active: false,
          },
          tx,
        );
      }
    }

    return repo.save('nutrition_goals', parsed.data, tx);
  });
}

/**
 * Upsert an active daily nutrition override for `(ownerId, diaryDate)`.
 */
export async function setDailyNutritionOverride(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: SetDailyNutritionOverrideInput,
): Promise<DailyNutritionOverride> {
  assertOwner(repo, ownerId);
  getDayOfWeekFromDate(input.diaryDate);

  return db.transaction(async (tx) => {
    const live = await listLiveOverrides(repo, tx);
    const existing = live.find((item) => item.diaryDate === input.diaryDate);

    const base = existing
      ? {
          id: existing.id,
          ownerId: existing.ownerId,
          revision: existing.revision,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        }
      : repo.base();

    const isCustom = input.dayType === 'CUSTOM';
    const candidate: DailyNutritionOverride = {
      ...base,
      diaryDate: input.diaryDate,
      dayType: input.dayType,
      ...(isCustom && input.customCalories !== undefined
        ? { customCalories: input.customCalories }
        : {}),
      ...(isCustom && input.customProteinG !== undefined
        ? { customProteinG: input.customProteinG }
        : {}),
      ...(isCustom && input.customCarbsG !== undefined
        ? { customCarbsG: input.customCarbsG }
        : {}),
      ...(isCustom && input.customFatG !== undefined
        ? { customFatG: input.customFatG }
        : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
      deletedAt: null,
    };

    const parsed = dailyNutritionOverrideSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new DomainError('INVALID_GOAL');
    }

    return repo.save('daily_nutrition_overrides', parsed.data, tx);
  });
}

/**
 * Soft-delete an active daily nutrition override for `(ownerId, diaryDate)`.
 * Returns the soft-deleted override, or `null` if no active override existed.
 */
export async function clearDailyNutritionOverride(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<DailyNutritionOverride | null> {
  assertOwner(repo, ownerId);
  getDayOfWeekFromDate(diaryDate);

  return repo.db.transaction(async (tx) => {
    const live = await listLiveOverrides(repo, tx);
    const existing = live.find((item) => item.diaryDate === diaryDate);
    if (!existing) return null;

    return repo.save(
      'daily_nutrition_overrides',
      {
        ...existing,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

/**
 * List active daily nutrition overrides for `ownerId`, optionally bounded by `[startDate, endDate]`.
 */
export async function listDailyNutritionOverrides(
  repo: EntityRepository,
  ownerId: string,
  startDate?: string,
  endDate?: string,
): Promise<DailyNutritionOverride[]> {
  assertOwner(repo, ownerId);
  if (startDate !== undefined) getDayOfWeekFromDate(startDate);
  if (endDate !== undefined) getDayOfWeekFromDate(endDate);
  if (startDate !== undefined && endDate !== undefined && startDate > endDate) {
    throw new DomainError('INVALID_DATE_RANGE');
  }

  const live = await listLiveOverrides(repo, repo.db);
  return live
    .filter((item) => {
      if (startDate !== undefined && item.diaryDate < startDate) return false;
      if (endDate !== undefined && item.diaryDate > endDate) return false;
      return true;
    })
    .sort((a, b) => a.diaryDate.localeCompare(b.diaryDate));
}

/**
 * Resolve the effective daily nutrition goal for `ownerId` on `diaryDate`.
 * Uses logged workouts and the current weekly plan (today onward) to classify
 * `TRAINING` vs `REST` unless manually overridden in `daily_nutrition_overrides`,
 * and combines `workouts` + `activity_entries` (deduplicated via `deduplicateExerciseCalories`)
 * when computing dynamic exercise calorie credits.
 */
export async function resolveDailyNutritionGoal(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
  options: ResolveDailyNutritionGoalOptions = {},
): Promise<ComputedDailyGoal | null> {
  const { byDate } = await resolveDiaryWeekGoals(
    repo,
    ownerId,
    [diaryDate],
    options,
  );
  return byDate[diaryDate] ?? null;
}

/** Read the shared sources only once, whether the diary requests one day or a week. */
export async function resolveDiaryWeekGoals(
  repo: EntityRepository,
  ownerId: string,
  dates: readonly string[],
  options: ResolveDailyNutritionGoalOptions = {},
): Promise<{
  activeGoal: NutritionGoal | null;
  byDate: Record<string, ComputedDailyGoal | null>;
}> {
  assertOwner(repo, ownerId);
  const days = new Set(dates);
  const byDate: Record<string, ComputedDailyGoal | null> = {};
  for (const day of days) {
    getDayOfWeekFromDate(day);
    byDate[day] = null;
  }
  const activeGoal = await getActiveNutritionGoal(repo, ownerId);
  if (!activeGoal || !days.size) return { activeGoal, byDate };

  const sortedDays = [...days].sort();
  const minDate = sortedDays[0]!;
  const maxDate = sortedDays[sortedDays.length - 1]!;
  const minWorkoutStart = `${shiftDiaryDate(minDate, -1)}T00:00:00`;
  const maxWorkoutStart = `${shiftDiaryDate(maxDate, 1)}T23:59:59.999Z`;

  const [overrideRows, workoutRows, activityRows] = await Promise.all([
    repo.db.all<{ payload: string }>(
      'SELECT payload FROM daily_nutrition_overrides WHERE owner_id = ? AND diary_date >= ? AND diary_date <= ? ORDER BY rowid',
      [ownerId, minDate, maxDate],
    ),
    repo.db.all<{ payload: string }>(
      'SELECT payload FROM workouts WHERE owner_id = ? AND started_at >= ? AND started_at <= ? ORDER BY rowid',
      [ownerId, minWorkoutStart, maxWorkoutStart],
    ),
    options.exerciseEntries === undefined
      ? repo.db.all<{ payload: string }>(
          'SELECT payload FROM activity_entries WHERE owner_id = ? AND diary_date >= ? AND diary_date <= ? ORDER BY rowid',
          [ownerId, minDate, maxDate],
        )
      : Promise.resolve([]),
  ]);
  const overrides = overrideRows
    .map((row) => dailyNutritionOverrideSchema.parse(JSON.parse(row.payload)))
    .filter((row) => !row.deletedAt);
  const workouts = workoutRows.map((row) =>
    workoutSchema.parse(JSON.parse(row.payload)),
  );
  const activities = activityRows.map((row) =>
    activityEntrySchema.parse(JSON.parse(row.payload)),
  );
  const workoutDays = new Set<string>();
  const entries: ExerciseCalorieEntry[] = [];
  for (const workout of workouts) {
    if (workout.status !== 'ACTIVE' && workout.status !== 'FINISHED') continue;
    const diaryDate = localDiaryDate(new Date(workout.startedAt));
    if (!days.has(diaryDate)) continue;
    workoutDays.add(diaryDate);
    const calories = workout.caloriesKcal;
    if (
      options.exerciseEntries !== undefined ||
      typeof calories !== 'number' ||
      !Number.isFinite(calories) ||
      calories <= 0
    )
      continue;
    entries.push({
      id: workout.id,
      source: 'WORKOUT_LOG',
      externalEventId: workout.id,
      diaryDate,
      calories,
      startedAt: workout.startedAt,
      ...(workout.finishedAt ? { endedAt: workout.finishedAt } : {}),
      label: workout.title,
    });
  }
  for (const activity of activities) {
    const calories = activity.caloriesEstimated;
    if (
      activity.deletedAt ||
      !days.has(activity.diaryDate) ||
      typeof calories !== 'number' ||
      !Number.isFinite(calories) ||
      calories <= 0
    )
      continue;
    entries.push({
      id: activity.id,
      source: activity.source,
      ...(activity.externalEventId
        ? { externalEventId: activity.externalEventId }
        : {}),
      diaryDate: activity.diaryDate,
      calories,
      ...(activity.startedAt ? { startedAt: activity.startedAt } : {}),
      ...(activity.endedAt ? { endedAt: activity.endedAt } : {}),
      label: activity.label,
    });
  }

  const today = localDiaryDate(new Date(repo.runtime.now()));
  let week: Awaited<ReturnType<ProgramService['week']>> | undefined;
  for (const diaryDate of days) {
    const override =
      overrides.find((item) => item.diaryDate === diaryDate) ?? null;
    const hasWorkoutOnDate = workoutDays.has(diaryDate);
    let hasPlannedProgramWorkout = options.hasPlannedProgramWorkout;
    if (
      hasPlannedProgramWorkout === undefined &&
      !hasWorkoutOnDate &&
      (!override || override.dayType === 'AUTO') &&
      diaryDate >= today
    ) {
      week ??= await new ProgramService(repo).week();
      const weekday = weekdayForDate(diaryDate);
      hasPlannedProgramWorkout = week.some((row) =>
        row.weekdays.includes(weekday),
      );
    }
    byDate[diaryDate] = resolveDailyGoal({
      goal: activeGoal,
      diaryDate,
      override,
      hasWorkoutOnDate,
      hasPlannedProgramWorkout,
      exerciseEntries: options.exerciseEntries ?? entries,
      activitySourcePriority: options.activitySourcePriority,
    });
  }
  return { activeGoal, byDate };
}
