import { APP_NAME } from '../../src/constants/brand';
import { summarizeSets } from '../../src/features/training/calculations';
import type { PersonalRecord } from '../../src/features/training/performance';
import type { DayWaterSummary } from '../../src/features/health/water';
import type { NutrientSummaryTotals } from '../../src/features/nutrition/diaryOperations';
import type { ProgressOverviewReport } from '../../src/features/progress/overview';
import type { AuthSyncServices } from '../../src/services/authSync';
import {
  serializeUserDataExportJson,
  type ExportUserDataJsonOptions,
} from '../../src/services/dataExport';
import type { EcosystemPlatformServices } from '../../src/services/ecosystemPlatform';
import type { HealthProgressServices } from '../../src/services/healthProgress';
import type { NutritionAdvancedServices } from '../../src/services/nutritionAdvanced';
import type { NutritionCoreServices } from '../../src/services/nutritionCore';
import type { PlanningPhotosServices } from '../../src/services/planningPhotos';
import type { RecipeWithDetails } from '../../src/services/recipes';
import type { RoutineFolderService } from '../../src/services/routineFolders';
import type { RoutineService } from '../../src/services/routines';
import type { TrainingService } from '../../src/services/training';
import {
  WEB_COMPANION_ROUTES,
  type WebCompanionRoute,
} from '../../src/types/adminAudit';
import type {
  AuthProviderKind,
  AuthStatus,
  UserProfile,
} from '../../src/types/authSync';
import type { ConsentRecord } from '../../src/types/ecosystemPlatform';
import type {
  DiaryEntry,
  MealSlot,
  Routine,
  RoutineFolder,
} from '../../src/types/entities';
import type {
  StreakSummary,
  WeightEntry,
} from '../../src/types/healthProgress';
import type { ComputedDailyGoal } from '../../src/types/nutritionAdvanced';
import type { RecipeLibraryItem } from '../../src/types/planningPhotos';
import { DomainError } from '../../src/utils/errors';

export type WebCompanionLocale = 'fr' | 'en';

export const DEFAULT_COMPANION_ROUTE: WebCompanionRoute = 'diary';

export type CompanionExport = 'json' | 'diary.csv' | 'workouts.csv';

export function companionExportFilename(name: CompanionExport): string {
  const file = name === 'json' ? 'export.json' : name;
  return `${APP_NAME.toLowerCase()}-${file}`;
}

export const CLEAN_COMPANION_ROUTE_PATHS: Readonly<
  Record<string, WebCompanionRoute>
> = {
  '/login': 'login',
  '/diary': 'diary',
  '/dashboard': 'diary',
  '/history': 'history',
  '/progress': 'progress',
  '/reports': 'reports',
  '/recipes': 'recipes',
  '/routines': 'routines',
  '/profile': 'profile',
  '/export': 'profile',
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Resolve a clean companion URL pathname (e.g. `/diary`, `/export`) to a route, or `null`. */
export function resolveCompanionPathRoute(
  pathname: string,
): WebCompanionRoute | null {
  const normalized =
    pathname.length > 1 && pathname.endsWith('/')
      ? pathname.slice(0, -1)
      : pathname;
  if (Object.hasOwn(CLEAN_COMPANION_ROUTE_PATHS, normalized)) {
    return CLEAN_COMPANION_ROUTE_PATHS[normalized] ?? null;
  }
  return null;
}

/** Resolve an explicit `?route=` query parameter to a valid companion route, or `null` if unknown. */
export function resolveCompanionQueryRoute(
  raw: string | null,
): WebCompanionRoute | null {
  if (!raw) return null;
  if ((WEB_COMPANION_ROUTES as readonly string[]).includes(raw)) {
    return raw as WebCompanionRoute;
  }
  if (raw === 'dashboard') return 'diary';
  if (raw === 'export') return 'profile';
  return null;
}

/** Shift a `YYYY-MM-DD` UTC date string by `deltaDays`. */
export function shiftCompanionIsoDate(
  isoDate: string,
  deltaDays: number,
): string {
  if (!ISO_DATE_RE.test(isoDate) || !Number.isInteger(deltaDays)) {
    return isoDate;
  }
  const [yearStr, monthStr, dayStr] = isoDate.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const date = new Date(Date.UTC(year, month - 1, day + deltaDays));
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }
  return date.toISOString().slice(0, 10);
}

export interface LoadWebCompanionOptions {
  diaryDate: string;
  startDate: string;
  endDate: string;
  locale: WebCompanionLocale;
  periodDays?: number;
}

/**
 * Minimal service facade required by the Web Companion (§184).
 * Structurally compatible with both `bootstrap()` `Services` and test SQLite setups.
 */
export interface WebCompanionServices {
  training: Pick<TrainingService, 'state'>;
  routines: Pick<RoutineService, 'list' | 'detail'> & {
    repository?: Pick<RoutineService['repository'], 'summaries'>;
  };
  routineFolders: Pick<RoutineFolderService, 'library'>;
  nutritionCore: Pick<NutritionCoreServices, 'getDayDiary'>;
  nutritionAdvanced: Pick<
    NutritionAdvancedServices,
    'resolveDailyNutritionGoal' | 'listRecipes'
  >;
  healthProgress: Pick<
    HealthProgressServices,
    | 'getDayWater'
    | 'buildProgressOverview'
    | 'computeUserStreaks'
    | 'listWeightHistory'
  >;
  authSync: Pick<
    AuthSyncServices,
    'auth' | 'isCloudConfigured' | 'getUserProfile' | 'getSyncStatusSummary'
  >;
  planningPhotos: {
    recipeLibrary: Pick<PlanningPhotosServices['recipeLibrary'], 'list'>;
  };
  ecosystemPlatform: {
    gdpr: Pick<EcosystemPlatformServices['gdpr'], 'listActiveConsents'>;
    dataExport: Pick<
      EcosystemPlatformServices['dataExport'],
      | 'generatePrintableReportHtml'
      | 'exportJson'
      | 'exportDiaryCsv'
      | 'exportWorkoutsCsv'
    >;
  };
}

export interface CompanionLoginSlice {
  authStatus: AuthStatus;
  cloudConfigured: boolean;
  cloudNoticeCode: 'CONFIG_REQUIRED' | null;
  activeOwnerId: string;
  databaseName: string;
  sessionEmail: string | null;
  sessionProvider: AuthProviderKind | null;
  hasUnmigratedLocalData: boolean;
  syncPendingCount: number;
  syncConflictCount: number;
}

export interface CompanionMacroRemaining {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface CompanionDiarySlice {
  diaryDate: string;
  slots: MealSlot[];
  entriesBySlot: Record<string, DiaryEntry[]>;
  unassignedEntries: DiaryEntry[];
  entries: DiaryEntry[];
  dayTotals: NutrientSummaryTotals;
  slotTotals: Record<string, NutrientSummaryTotals>;
  dailyGoal: ComputedDailyGoal | null;
  remaining: CompanionMacroRemaining | null;
}

export interface CompanionWorkoutHistoryItem {
  id: string;
  title: string;
  startedAt: string;
  finishedAt: string | null;
  durationMinutes: number | null;
  exerciseCount: number;
  completedSets: number;
  workingVolumeKg: number;
  personalRecordsCount: number;
}

export interface CompanionPersonalRecordItem {
  workoutId: string;
  workoutTitle: string;
  exerciseId: string;
  exerciseName: string;
  type: PersonalRecord['type'];
  value: number;
  previousValue: number | null;
}

export interface CompanionHistorySlice {
  completedWorkouts: CompanionWorkoutHistoryItem[];
  totalCompletedWorkouts: number;
  totalCompletedSets: number;
  totalWorkingVolumeKg: number;
  totalPersonalRecords: number;
  recentPersonalRecords: CompanionPersonalRecordItem[];
}

export interface CompanionProgressSlice {
  asOfDate: string;
  overview: ProgressOverviewReport;
  weightTrend: ProgressOverviewReport['weightTrend'];
  weightHistory: WeightEntry[];
  water: DayWaterSummary;
  streaks: StreakSummary;
}

export interface CompanionReportsSlice {
  startDate: string;
  endDate: string;
  locale: WebCompanionLocale;
  printableHtml: string;
  excludesSensitiveHealth: true;
  excludesPrivateNotes: true;
}

export interface CompanionRecipesSlice {
  userRecipes: RecipeWithDetails[];
  curatedLibrary: RecipeLibraryItem[];
}

export interface CompanionRoutineSummary {
  routine: Routine;
  folderName: string | null;
  exerciseCount: number;
}

export interface CompanionRoutinesSlice {
  folders: RoutineFolder[];
  routines: CompanionRoutineSummary[];
}

export interface CompanionProfileSlice {
  ownerId: string;
  profile: UserProfile | null;
  activeConsents: ConsentRecord[];
  exportPrivacyDefaults: {
    includeSensitiveHealth: false;
    includePrivateNotes: false;
  };
}

export interface WebCompanionSnapshot {
  ownerId: string;
  locale: WebCompanionLocale;
  login: CompanionLoginSlice;
  diary: CompanionDiarySlice;
  history: CompanionHistorySlice;
  progress: CompanionProgressSlice;
  reports: CompanionReportsSlice;
  recipes: CompanionRecipesSlice;
  routines: CompanionRoutinesSlice;
  profile: CompanionProfileSlice;
}

function round1(value: number): number {
  const rounded = Math.round(value * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function stripEntryPrivateNote(entry: DiaryEntry): DiaryEntry {
  return {
    ...entry,
    note: null,
  };
}

function computeDurationMinutes(
  startedAt: string,
  finishedAt: string | null,
): number | null {
  if (!finishedAt) return null;
  const startMs = Date.parse(startedAt);
  const endMs = Date.parse(finishedAt);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
    return null;
  }
  return Math.round((endMs - startMs) / 60_000);
}

/**
 * Map keyboard digit shortcuts `'1'..'8'` to `WEB_COMPANION_ROUTES` (§184, §194).
 * Returns `null` for any other key.
 */
export function resolveCompanionShortcutKey(
  key: string,
): WebCompanionRoute | null {
  if (key.length !== 1) return null;
  const digit = Number(key);
  if (
    !Number.isInteger(digit) ||
    digit < 1 ||
    digit > WEB_COMPANION_ROUTES.length
  ) {
    return null;
  }
  return WEB_COMPANION_ROUTES[digit - 1] ?? null;
}

/**
 * Load a complete, owner-scoped Web Companion snapshot across all 8 contractual routes (§184).
 * Never exposes sensitive health logs (`optional_medication_logs`, `optional_side_effect_logs`)
 * or private diary notes (`food_notes` / entry notes).
 */
export async function loadWebCompanionSnapshot(
  services: WebCompanionServices,
  ownerId: string,
  options: LoadWebCompanionOptions,
): Promise<WebCompanionSnapshot> {
  if (!ownerId || ownerId.trim().length === 0) {
    throw new DomainError('NOT_FOUND');
  }

  const authState = services.authSync.auth.getState();
  const cloudConfigured = services.authSync.isCloudConfigured();

  const [
    syncSummary,
    dayDiary,
    dailyGoal,
    trainingState,
    overview,
    weightHistory,
    water,
    streaks,
    printableHtml,
    userRecipes,
    routineLibrary,
    userProfile,
    activeConsents,
  ] = await Promise.all([
    services.authSync.getSyncStatusSummary(ownerId),
    services.nutritionCore.getDayDiary(options.diaryDate),
    services.nutritionAdvanced.resolveDailyNutritionGoal(options.diaryDate),
    services.training.state(),
    services.healthProgress.buildProgressOverview({
      referenceDate: options.diaryDate,
      periodDays: options.periodDays ?? 30,
    }),
    services.healthProgress.listWeightHistory({
      startDate: options.startDate,
      endDate: options.endDate,
    }),
    services.healthProgress.getDayWater(options.diaryDate),
    services.healthProgress.computeUserStreaks(options.diaryDate),
    services.ecosystemPlatform.dataExport.generatePrintableReportHtml({
      startDate: options.startDate,
      endDate: options.endDate,
      locale: options.locale,
    }),
    services.nutritionAdvanced.listRecipes(),
    services.routineFolders.library(),
    services.authSync.getUserProfile(ownerId),
    services.ecosystemPlatform.gdpr.listActiveConsents(),
  ]);

  if (trainingState.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }

  // Sanitize diary entries so private notes never leak into the companion UI.
  const sanitizedEntriesBySlot: Record<string, DiaryEntry[]> = {};
  const flattenedEntries: DiaryEntry[] = [];
  for (const slot of dayDiary.slots) {
    const cleaned = (dayDiary.entriesBySlot[slot.id] ?? []).map(
      stripEntryPrivateNote,
    );
    sanitizedEntriesBySlot[slot.id] = cleaned;
    flattenedEntries.push(...cleaned);
  }
  const sanitizedUnassigned = dayDiary.unassignedEntries.map(
    stripEntryPrivateNote,
  );
  flattenedEntries.push(...sanitizedUnassigned);

  const remaining: CompanionMacroRemaining | null = dailyGoal
    ? {
        calories: round1(
          dailyGoal.effectiveCalories - dayDiary.dayTotals.calories,
        ),
        proteinG: round1(dailyGoal.proteinG - dayDiary.dayTotals.protein),
        carbsG: round1(dailyGoal.carbsG - dayDiary.dayTotals.carbs),
        fatG: round1(dailyGoal.fatG - dayDiary.dayTotals.fat),
      }
    : null;

  // Build workout history & PR summary from TrainingService.state()
  const exerciseNameById = new Map(
    trainingState.exercises.map((exercise) => [exercise.id, exercise.name]),
  );
  const workoutExercisesByWorkout = new Map<
    string,
    typeof trainingState.workoutExercises
  >();
  for (const item of trainingState.workoutExercises) {
    const bucket = workoutExercisesByWorkout.get(item.workoutId) ?? [];
    bucket.push(item);
    workoutExercisesByWorkout.set(item.workoutId, bucket);
  }
  const setsByWorkoutExercise = new Map<string, typeof trainingState.sets>();
  for (const set of trainingState.sets) {
    if (set.deletedAt) continue;
    const bucket = setsByWorkoutExercise.get(set.workoutExerciseId) ?? [];
    bucket.push(set);
    setsByWorkoutExercise.set(set.workoutExerciseId, bucket);
  }

  let totalCompletedSets = 0;
  let totalWorkingVolumeKg = 0;
  let totalPersonalRecords = 0;
  const recentPersonalRecords: CompanionPersonalRecordItem[] = [];

  const completedWorkouts: CompanionWorkoutHistoryItem[] =
    trainingState.history.map((workout) => {
      const items = workoutExercisesByWorkout.get(workout.id) ?? [];
      const workoutSets = items.flatMap(
        (item) => setsByWorkoutExercise.get(item.id) ?? [],
      );
      const summary = summarizeSets(workoutSets);
      const workoutRecords =
        trainingState.performance.recordsByWorkoutId[workout.id] ?? [];

      totalCompletedSets += summary.completedSets;
      totalWorkingVolumeKg += summary.volumeKg;
      totalPersonalRecords += workoutRecords.length;

      for (const record of workoutRecords) {
        recentPersonalRecords.push({
          workoutId: workout.id,
          workoutTitle: workout.title,
          exerciseId: record.exerciseId,
          exerciseName:
            exerciseNameById.get(record.exerciseId) ?? record.exerciseId,
          type: record.type,
          value: round1(record.value),
          previousValue:
            record.previousValue !== null ? round1(record.previousValue) : null,
        });
      }

      return {
        id: workout.id,
        title: workout.title,
        startedAt: workout.startedAt,
        finishedAt: workout.finishedAt,
        durationMinutes: computeDurationMinutes(
          workout.startedAt,
          workout.finishedAt,
        ),
        exerciseCount: items.length,
        completedSets: summary.completedSets,
        workingVolumeKg: round1(summary.volumeKg),
        personalRecordsCount: workoutRecords.length,
      };
    });

  // Enrich routines with folder names and exercise counts
  const folderNameById = new Map(
    routineLibrary.folders.map((folder) => [folder.id, folder.name]),
  );
  const routineSummaries: CompanionRoutineSummary[] = services.routines
    .repository
    ? await services.routines.repository
        .summaries(routineLibrary.routines.map((routine) => routine.id))
        .then((summariesById) =>
          routineLibrary.routines.map((routine) => ({
            routine,
            folderName: routine.folderId
              ? (folderNameById.get(routine.folderId) ?? null)
              : null,
            exerciseCount: summariesById[routine.id]?.exerciseIds.length ?? 0,
          })),
        )
    : await Promise.all(
        routineLibrary.routines.map(async (routine) => {
          const detail = await services.routines.detail(routine.id);
          return {
            routine,
            folderName: routine.folderId
              ? (folderNameById.get(routine.folderId) ?? null)
              : null,
            exerciseCount: detail.exercises.length,
          };
        }),
      );

  const curatedLibrary = services.planningPhotos.recipeLibrary.list();

  return {
    ownerId,
    locale: options.locale,
    login: {
      authStatus: authState.status,
      cloudConfigured,
      cloudNoticeCode: cloudConfigured ? null : 'CONFIG_REQUIRED',
      activeOwnerId: authState.activeOwnerId,
      databaseName: authState.databaseName,
      sessionEmail: authState.session?.email ?? null,
      sessionProvider: authState.session?.provider ?? null,
      hasUnmigratedLocalData: authState.hasUnmigratedLocalData,
      syncPendingCount: syncSummary.pending,
      syncConflictCount: syncSummary.openConflicts,
    },
    diary: {
      diaryDate: dayDiary.diaryDate,
      slots: dayDiary.slots,
      entriesBySlot: sanitizedEntriesBySlot,
      unassignedEntries: sanitizedUnassigned,
      entries: flattenedEntries,
      dayTotals: dayDiary.dayTotals,
      slotTotals: dayDiary.slotTotals,
      dailyGoal,
      remaining,
    },
    history: {
      completedWorkouts,
      totalCompletedWorkouts: completedWorkouts.length,
      totalCompletedSets,
      totalWorkingVolumeKg: round1(totalWorkingVolumeKg),
      totalPersonalRecords,
      recentPersonalRecords: recentPersonalRecords.slice(0, 20),
    },
    progress: {
      asOfDate: options.diaryDate,
      overview,
      weightTrend: overview.weightTrend,
      weightHistory,
      water,
      streaks,
    },
    reports: {
      startDate: options.startDate,
      endDate: options.endDate,
      locale: options.locale,
      printableHtml,
      excludesSensitiveHealth: true,
      excludesPrivateNotes: true,
    },
    recipes: {
      userRecipes,
      curatedLibrary,
    },
    routines: {
      folders: routineLibrary.folders,
      routines: routineSummaries,
    },
    profile: {
      ownerId,
      profile: userProfile,
      activeConsents,
      exportPrivacyDefaults: {
        includeSensitiveHealth: false,
        includePrivateNotes: false,
      },
    },
  };
}

/**
 * Trigger a privacy-safe GDPR JSON export from the Web Companion (§182, §184).
 * Always defaults `includeSensitiveHealth: false` and `includePrivateNotes: false`.
 */
export async function triggerCompanionGdprJsonExport(
  services: Pick<WebCompanionServices, 'ecosystemPlatform'>,
  options: ExportUserDataJsonOptions = {},
): Promise<string> {
  const payload = await services.ecosystemPlatform.dataExport.exportJson({
    includeSensitiveHealth: options.includeSensitiveHealth === true,
    includePrivateNotes: options.includePrivateNotes === true,
    ...(options.nowIso ? { nowIso: options.nowIso } : {}),
  });
  return serializeUserDataExportJson(payload);
}

/** Trigger RFC 4180 food diary CSV export (excludes private notes, §182). */
export async function triggerCompanionDiaryCsvExport(
  services: Pick<WebCompanionServices, 'ecosystemPlatform'>,
): Promise<string> {
  return services.ecosystemPlatform.dataExport.exportDiaryCsv();
}

/** Trigger RFC 4180 workouts CSV export (§182). */
export async function triggerCompanionWorkoutsCsvExport(
  services: Pick<WebCompanionServices, 'ecosystemPlatform'>,
): Promise<string> {
  return services.ecosystemPlatform.dataExport.exportWorkoutsCsv();
}
