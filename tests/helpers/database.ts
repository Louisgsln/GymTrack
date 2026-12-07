import { RestTimerService } from '../../src/services/restTimer';
import {
  RestNotifications,
  type RestNotification,
} from '../../src/services/restNotifications';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type {
  Database,
  SqlConnection,
  SqlValue,
} from '../../src/database/connection';
import { WriteQueue } from '../../src/database/connection';
import { migrate } from '../../src/database/migrations';
import { EntityRepository } from '../../src/repositories/entities';
import { TrainingService } from '../../src/services/training';
import { NutritionService } from '../../src/services/nutrition';
import { createNutritionCoreServices } from '../../src/services/nutritionCore';
import { createNutritionAdvancedServices } from '../../src/services/nutritionAdvanced';
import { createHealthProgressServices } from '../../src/services/healthProgress';
import { createAuthSyncServices } from '../../src/services/authSync';
import { createPlanningPhotosServices } from '../../src/services/planningPhotos';
import { createAiSmartHealthServices } from '../../src/services/aiSmartHealth';
import { createSocialServices } from '../../src/services/social';
import { createEcosystemPlatformServices } from '../../src/services/ecosystemPlatform';
import {
  detectProgressPhoto,
  type ProgressPhotoExtension,
  type ProgressPhotoFileStore,
  type ProgressPhotoPicker,
  type ProgressPhotoSource,
} from '../../src/services/progressPhotos';
import { createMemorySessionStore } from '../../src/providers/supabaseAuth';
import { RoutineService } from '../../src/services/routines';
import { RoutineSharingService } from '../../src/services/routineSharing';
import { WorkoutTemplateService } from '../../src/services/workoutTemplates';
import { SupersetService } from '../../src/services/supersets';
import { RoutineFolderService } from '../../src/services/routineFolders';
import { ProgramService } from '../../src/services/programs';
import { WorkoutSharingService } from '../../src/services/workoutSharing';
import {
  WorkoutMediaService,
  ExerciseMediaService,
} from '../../src/services/workoutMedia';
import { memoryMedia } from './media';
import { PlateCalculatorService } from '../../src/services/plateCalculator';
import { WarmupCalculatorService } from '../../src/services/warmupCalculator';
import { WorkoutSummaryService } from '../../src/services/workoutSummary';
import type {
  CanonicalFoodItem,
  MealSlot,
  UserFood,
} from '../../src/types/nutrition';
import type {
  DailyNutritionOverride,
  NutritionGoal,
  Recipe,
  RecipeIngredient,
  SavedMeal,
  SavedMealItem,
} from '../../src/types/nutritionAdvanced';
import type {
  ActivityEntry,
  DailyCompletion,
  FastingLog,
  FastingPlan,
  MeasurementEntry,
  MeasurementType,
  StepEntry,
  WaterLog,
  WeightEntry,
} from '../../src/types/healthProgress';
import type { UserProfile } from '../../src/types/authSync';
import type {
  GroceryItem,
  GroceryList,
  MealPlan,
  MealPlanDay,
  MealPlanMeal,
  PantryItem,
  ProgressPhoto,
} from '../../src/types/planningPhotos';
import type {
  OptionalMedicationLog,
  OptionalSideEffectLog,
} from '../../src/types/aiSmartHealth';
import type {
  Block,
  Comment,
  CommunityGroup,
  DiarySharePermission,
  Follow,
  FollowRequest,
  GroupComment,
  GroupMember,
  GroupPost,
  Like,
  Post,
  Report,
  ShareLink,
  SocialNotification,
  WorkoutPost,
} from '../../src/types/social';
import {
  createDefaultHomePreferencesValues,
  type ActivityAdjustment,
  type ConsentRecord,
  type Entitlement,
  type HealthConnection,
  type HomePreferences,
  type Subscription,
} from '../../src/types/ecosystemPlatform';

export function nodeDatabase(path = ':memory:') {
  const sqlite = new DatabaseSync(path);
  const writes = new WriteQueue();
  const connection: SqlConnection = {
    exec: async (sql) => {
      sqlite.exec(sql);
    },
    run: async (sql, params: SqlValue[] = []) => {
      sqlite.prepare(sql).run(...params);
    },
    all: async <T>(sql: string, params: SqlValue[] = []) =>
      sqlite.prepare(sql).all(...params) as T[],
    first: async <T>(sql: string, params: SqlValue[] = []) =>
      (sqlite.prepare(sql).get(...params) as T | undefined) ?? null,
  };
  const db: Database = {
    ...connection,
    transaction: <T>(work: (tx: SqlConnection) => Promise<T>) =>
      writes.run(async () => {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const value = await work(connection);
          sqlite.exec('COMMIT');
          return value;
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        }
      }),
  };
  return { db, close: () => sqlite.close() };
}
export async function setup(path = ':memory:', ownerId = randomUUID()) {
  const connection = nodeDatabase(path);
  await migrate(connection.db);
  const clock = { value: '2026-09-05T12:00:00.000Z' };
  const repo = new EntityRepository(connection.db, ownerId, {
    id: randomUUID,
    now: () => clock.value,
  });
  const scheduledRest = new Map<string, RestNotification>();
  const notificationPermission = { granted: true };
  const restAdapter = {
    permission: async (request: boolean) => {
      void request;
      return notificationPermission.granted;
    },
    scheduled: async () => [...scheduledRest.keys()],
    schedule: async (notification: RestNotification) => {
      scheduledRest.set(notification.id, notification);
    },
    cancel: async (id: string) => {
      scheduledRest.delete(id);
    },
  };
  const media = memoryMedia();
  const exerciseFiles = memoryMedia('exercise');
  const mediaQueue = new WriteQueue();
  const nutritionCore = createNutritionCoreServices(repo, {
    isOnline: () => false,
  });
  const nutritionAdvanced = createNutritionAdvancedServices(
    repo,
    nutritionCore.catalog,
  );
  const healthProgress = createHealthProgressServices(repo);
  const authSync = createAuthSyncServices(repo, {
    authConfig: { url: undefined, anonKey: undefined },
    sessionStore: createMemorySessionStore(),
  });
  const photoFiles = new Map<string, Uint8Array>();
  const photoFileStore: ProgressPhotoFileStore = {
    inspect: async (uri: string) => {
      const bytes = photoFiles.get(uri);
      if (!bytes) throw new Error('MEDIA_MISSING');
      return {
        size: bytes.byteLength,
        header: bytes.subarray(0, 32),
      };
    },
    uri: (owner: string, photoId: string, ext: ProgressPhotoExtension) =>
      `file:///memory/progress-photos/${owner}/${photoId}.${ext}`,
    copy: async (
      sourceUri: string,
      owner: string,
      photoId: string,
      ext: ProgressPhotoExtension,
    ) => {
      const bytes = photoFiles.get(sourceUri);
      if (!bytes) throw new Error('MEDIA_MISSING');
      const detected = detectProgressPhoto(bytes, bytes.byteLength);
      const dest = `file:///memory/progress-photos/${owner}/${photoId}.${ext}`;
      photoFiles.set(dest, bytes.slice());
      return {
        localUri: dest,
        mimeType: detected.mimeType,
        byteSize: bytes.byteLength,
      };
    },
    get: async (
      owner: string,
      photoId: string,
      ext: ProgressPhotoExtension,
    ) => {
      const dest = `file:///memory/progress-photos/${owner}/${photoId}.${ext}`;
      const bytes = photoFiles.get(dest);
      return bytes ? { uri: dest, size: bytes.byteLength } : null;
    },
    remove: async (
      owner: string,
      photoId: string,
      ext: ProgressPhotoExtension,
    ) => {
      photoFiles.delete(
        `file:///memory/progress-photos/${owner}/${photoId}.${ext}`,
      );
    },
  };
  let nextPickedPhoto: ProgressPhotoSource | null = null;
  const photoPicker: ProgressPhotoPicker = {
    pick: async () => {
      const picked = nextPickedPhoto;
      nextPickedPhoto = null;
      return picked;
    },
    pending: async () => null,
  };
  const planningPhotos = createPlanningPhotosServices(repo, {
    photoFileStore,
    photoPicker,
    photoQueue: mediaQueue,
  });
  const aiSmartHealth = createAiSmartHealthServices(
    repo,
    nutritionCore.catalog,
  );
  const social = createSocialServices(repo);
  const ecosystemPlatform = createEcosystemPlatformServices(repo);
  return {
    ...connection,
    restTimer: new RestTimerService(repo),
    restNotifications: new RestNotifications(repo, restAdapter, () => 'fr'),
    scheduledRest,
    notificationPermission,
    restAdapter,
    ownerId,
    repo,
    media,
    exerciseFiles,
    workoutMedia: new WorkoutMediaService(
      repo,
      media.files,
      media.picker,
      mediaQueue,
    ),
    exerciseMedia: new ExerciseMediaService(
      repo,
      exerciseFiles.files,
      media.picker,
      mediaQueue,
    ),
    plateCalculator: new PlateCalculatorService(repo),
    warmupCalculator: new WarmupCalculatorService(repo),
    workoutSummary: new WorkoutSummaryService(repo),
    clock,
    training: new TrainingService(repo),
    supersets: new SupersetService(repo),
    routineFolders: new RoutineFolderService(repo),
    programs: new ProgramService(repo),
    workoutSharing: new WorkoutSharingService(repo),
    nutrition: new NutritionService(repo),
    nutritionCore,
    nutritionAdvanced,
    healthProgress,
    authSync,
    planningPhotos,
    aiSmartHealth,
    social,
    ecosystemPlatform,
    photoFiles,
    setNextPickedPhoto: (source: ProgressPhotoSource | null) => {
      nextPickedPhoto = source;
    },
    routines: new RoutineService(repo),
    routineSharing: new RoutineSharingService(repo),
    workoutTemplates: new WorkoutTemplateService(repo),
  };
}
export const exerciseInput = {
  name: 'Test press',
  primaryMuscle: 'chest',
  secondaryMuscles: ['triceps'],
  equipment: 'barbell',
  trackingType: 'WEIGHT_REPS',
  instructions: '',
  defaultRestSeconds: 90,
};
export async function startWithSet(system: Awaited<ReturnType<typeof setup>>) {
  const exercise = await system.training.createExercise(exerciseInput);
  const workout = await system.training.start('Test workout');
  const item = await system.training.addExercise(workout.id, exercise.id);
  const set = (await system.training.state()).sets[0];
  if (!set) throw new Error('SET_MISSING');
  return { exercise, workout, item, set };
}

export function canonicalFoodInput(
  overrides: Partial<CanonicalFoodItem> = {},
): CanonicalFoodItem {
  const now = '2026-09-05T12:00:00.000Z';
  return {
    id: overrides.id ?? `internal-${randomUUID()}`,
    provider: 'INTERNAL',
    name: 'Test Chicken Breast',
    baseQuantity: 100,
    baseUnit: 'g',
    nutrients: {
      energy_kcal: { value: 165, unit: 'kcal' },
      protein: { value: 31, unit: 'g' },
      carbohydrates: { value: 0, unit: 'g' },
      fat: { value: 3.6, unit: 'g' },
    },
    servings: [
      {
        id: 'serving-100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
    ],
    qualityScore: 85,
    qualityLabel: 'TRUSTED',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

export function userFoodInput(
  repo: EntityRepository,
  overrides: Partial<UserFood> = {},
): UserFood {
  return {
    ...repo.base(),
    provider: 'CUSTOM',
    name: 'Homemade Oats',
    baseQuantity: 100,
    baseUnit: 'g',
    nutrients: {
      energy_kcal: { value: 389, unit: 'kcal' },
      protein: { value: 16.9, unit: 'g' },
      carbohydrates: { value: 66.3, unit: 'g' },
      fat: { value: 6.9, unit: 'g' },
      fiber: { value: 10.6, unit: 'g' },
    },
    servings: [
      {
        id: 'serving-100g',
        label: '100 g',
        unit: 'g',
        amount: 100,
        gramWeight: 100,
        isDefault: true,
      },
      {
        id: 'serving-bowl',
        label: '1 bowl (60 g)',
        unit: 'serving',
        amount: 1,
        gramWeight: 60,
      },
    ],
    qualityScore: 70,
    qualityLabel: 'PERSONAL',
    visibility: 'PRIVATE',
    deletedAt: null,
    ...overrides,
  };
}

export function mealSlotInput(
  repo: EntityRepository,
  overrides: Partial<MealSlot> = {},
): MealSlot {
  return {
    ...repo.base(),
    key: 'BREAKFAST',
    label: 'Breakfast',
    position: 0,
    isDefault: true,
    deletedAt: null,
    ...overrides,
  };
}

export function savedMealInput(
  repo: EntityRepository,
  overrides: Partial<SavedMeal> = {},
): SavedMeal {
  return {
    ...repo.base(),
    name: 'Post-Workout Bowl',
    description: 'Standard recovery meal',
    defaultMealSlotId: null,
    tags: ['high-protein'],
    archived: false,
    deletedAt: null,
    ...overrides,
  };
}

export function savedMealItemInput(
  repo: EntityRepository,
  savedMealId: string,
  overrides: Partial<SavedMealItem> = {},
): SavedMealItem {
  const nutrients = {
    energy_kcal: { value: 165, unit: 'kcal' as const },
    protein: { value: 31, unit: 'g' as const },
    carbohydrates: { value: 0, unit: 'g' as const },
    fat: { value: 3.6, unit: 'g' as const },
  };
  return {
    ...repo.base(),
    savedMealId,
    position: 0,
    foodProvider: 'INTERNAL',
    foodExternalId: 'chicken-breast',
    foodName: 'Chicken Breast',
    servingId: 'serving-100g',
    servingDescription: '100 g',
    servings: 1,
    nutrients,
    foodSnapshot: {
      name: 'Chicken Breast',
      calories: 165,
      protein: 31,
      carbs: 0,
      fat: 3.6,
      nutrients,
    },
    deletedAt: null,
    ...overrides,
  };
}

export function recipeInput(
  repo: EntityRepository,
  overrides: Partial<Recipe> = {},
): Recipe {
  return {
    ...repo.base(),
    name: 'Protein Overnight Oats',
    description: 'Simple 2-serving oats recipe',
    totalServings: 2,
    totalYieldGrams: 400,
    prepMinutes: 10,
    cookMinutes: 0,
    instructions: ['Mix oats and milk', 'Refrigerate overnight'],
    sourceType: 'MANUAL',
    tags: ['breakfast'],
    archived: false,
    deletedAt: null,
    ...overrides,
  };
}

export function recipeIngredientInput(
  repo: EntityRepository,
  recipeId: string,
  overrides: Partial<RecipeIngredient> = {},
): RecipeIngredient {
  const nutrients = {
    energy_kcal: { value: 389, unit: 'kcal' as const },
    protein: { value: 16.9, unit: 'g' as const },
    carbohydrates: { value: 66.3, unit: 'g' as const },
    fat: { value: 6.9, unit: 'g' as const },
    fiber: { value: 10.6, unit: 'g' as const },
  };
  return {
    ...repo.base(),
    recipeId,
    position: 0,
    rawText: '100g rolled oats',
    foodProvider: 'INTERNAL',
    foodExternalId: 'oats',
    foodName: 'Rolled Oats',
    servingId: 'serving-100g',
    servingDescription: '100 g',
    servings: 1,
    gramWeight: 100,
    nutrients,
    foodSnapshot: {
      name: 'Rolled Oats',
      calories: 389,
      protein: 16.9,
      carbs: 66.3,
      fat: 6.9,
      fiberG: 10.6,
      nutrients,
    },
    deletedAt: null,
    ...overrides,
  };
}

export function nutritionGoalInput(
  repo: EntityRepository,
  overrides: Partial<NutritionGoal> = {},
): NutritionGoal {
  return {
    ...repo.base(),
    mode: 'GRAMS',
    targetCalories: 2400,
    proteinG: 180,
    carbsG: 255,
    fatG: 73,
    fiberG: 32,
    sodiumMg: 2300,
    carbDisplayMode: 'TOTAL_CARBS',
    netCarbsRegion: 'EU',
    dashboardMode: 'MACROS',
    exerciseCalorieMode: 'OFF',
    active: true,
    deletedAt: null,
    ...overrides,
  };
}

export function dailyNutritionOverrideInput(
  repo: EntityRepository,
  overrides: Partial<DailyNutritionOverride> = {},
): DailyNutritionOverride {
  return {
    ...repo.base(),
    diaryDate: '2026-09-05',
    dayType: 'TRAINING',
    deletedAt: null,
    ...overrides,
  };
}

export function waterLogInput(
  repo: EntityRepository,
  overrides: Partial<WaterLog> = {},
): WaterLog {
  const base = repo.base();
  return {
    ...base,
    diaryDate: '2026-09-05',
    amountMl: 250,
    loggedAt: base.createdAt,
    deletedAt: null,
    ...overrides,
  };
}

export function activityEntryInput(
  repo: EntityRepository,
  overrides: Partial<ActivityEntry> = {},
): ActivityEntry {
  return {
    ...repo.base(),
    diaryDate: '2026-09-05',
    activityType: 'RUNNING',
    label: 'Easy 5K Run',
    durationMinutes: 30,
    distanceMeters: 5000,
    caloriesEstimated: 320,
    source: 'MANUAL_CARDIO',
    deletedAt: null,
    ...overrides,
  };
}

export function stepEntryInput(
  repo: EntityRepository,
  overrides: Partial<StepEntry> = {},
): StepEntry {
  return {
    ...repo.base(),
    diaryDate: '2026-09-05',
    steps: 8500,
    source: 'MANUAL_CARDIO',
    deletedAt: null,
    ...overrides,
  };
}

export function weightEntryInput(
  repo: EntityRepository,
  overrides: Partial<WeightEntry> = {},
): WeightEntry {
  const base = repo.base();
  return {
    ...base,
    diaryDate: '2026-09-05',
    weightKg: 78.4,
    loggedAt: base.createdAt,
    deletedAt: null,
    ...overrides,
  };
}

export function measurementTypeInput(
  repo: EntityRepository,
  overrides: Partial<MeasurementType> = {},
): MeasurementType {
  return {
    ...repo.base(),
    key: 'WAIST',
    label: 'Waist',
    unit: 'cm',
    isDefault: true,
    position: 0,
    archived: false,
    deletedAt: null,
    ...overrides,
  };
}

export function measurementEntryInput(
  repo: EntityRepository,
  measurementTypeId: string,
  overrides: Partial<MeasurementEntry> = {},
): MeasurementEntry {
  const base = repo.base();
  return {
    ...base,
    measurementTypeId,
    diaryDate: '2026-09-05',
    valueCanonical: 82.5,
    unit: 'cm',
    loggedAt: base.createdAt,
    deletedAt: null,
    ...overrides,
  };
}

export function dailyCompletionInput(
  repo: EntityRepository,
  overrides: Partial<DailyCompletion> = {},
): DailyCompletion {
  const base = repo.base();
  return {
    ...base,
    diaryDate: '2026-09-05',
    completedAt: base.createdAt,
    totalCalories: 2200,
    goalCalories: 2400,
    status: 'COMPLETED',
    deletedAt: null,
    ...overrides,
  };
}

export function fastingPlanInput(
  repo: EntityRepository,
  overrides: Partial<FastingPlan> = {},
): FastingPlan {
  return {
    ...repo.base(),
    protocol: '16_8',
    fastingHours: 16,
    eatingHours: 8,
    enabled: true,
    nonMedicalAcknowledged: true,
    deletedAt: null,
    ...overrides,
  };
}

export function fastingLogInput(
  repo: EntityRepository,
  overrides: Partial<FastingLog> = {},
): FastingLog {
  const base = repo.base();
  return {
    ...base,
    planId: null,
    startedAt: base.createdAt,
    targetEndAt: '2026-09-06T04:00:00.000Z',
    endedAt: null,
    status: 'ACTIVE',
    deletedAt: null,
    ...overrides,
  };
}

export function userProfileInput(
  repo: EntityRepository,
  overrides: Partial<UserProfile> = {},
): UserProfile {
  return {
    ...repo.base(),
    displayName: 'Alex Runner',
    biologicalSex: 'UNSPECIFIED',
    heightCm: 175,
    weightKg: 75,
    activityLevel: 'MODERATE',
    fitnessGoal: 'RECOMPOSITION',
    liftingExperience: 'INTERMEDIATE',
    weeklySessions: 4,
    weightUnit: 'kg',
    distanceUnit: 'km',
    measurementUnit: 'cm',
    locale: 'fr',
    onboardingCompleted: false,
    onboardingStep: 0,
    completedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

export function progressPhotoInput(
  repo: EntityRepository,
  overrides: Partial<ProgressPhoto> = {},
): ProgressPhoto {
  const base = repo.base();
  return {
    ...base,
    diaryDate: '2026-09-05',
    pose: 'FRONT',
    visibility: 'PRIVATE',
    weightKgSnapshot: 78.2,
    mimeType: 'image/jpeg',
    byteSize: 245760,
    width: 1080,
    height: 1440,
    capturedAt: base.createdAt,
    deletedAt: null,
    ...overrides,
  };
}

export function mealPlanInput(
  repo: EntityRepository,
  overrides: Partial<MealPlan> = {},
): MealPlan {
  return {
    ...repo.base(),
    name: 'Weekly High-Protein Plan',
    startDate: '2026-09-05',
    daysCount: 7,
    targetCalories: 2400,
    targetProteinG: 180,
    targetCarbsG: 255,
    targetFatG: 73,
    mealsPerDay: 4,
    budgetLevel: 'MEDIUM',
    maxPrepMinutes: 30,
    dietaryPreferences: [],
    allergensExcluded: [],
    status: 'ACTIVE',
    deletedAt: null,
    ...overrides,
  };
}

export function mealPlanDayInput(
  repo: EntityRepository,
  mealPlanId: string,
  overrides: Partial<MealPlanDay> = {},
): MealPlanDay {
  return {
    ...repo.base(),
    mealPlanId,
    dayIndex: 0,
    diaryDate: '2026-09-05',
    isTrainingDay: true,
    targetCalories: 2400,
    deletedAt: null,
    ...overrides,
  };
}

export function mealPlanMealInput(
  repo: EntityRepository,
  mealPlanId: string,
  mealPlanDayId: string,
  overrides: Partial<MealPlanMeal> = {},
): MealPlanMeal {
  return {
    ...repo.base(),
    mealPlanId,
    mealPlanDayId,
    position: 0,
    slotKey: 'LUNCH',
    title: 'Chicken Rice Bowl',
    sourceType: 'RECIPE_LIBRARY',
    sourceId: 'recipe-chicken-rice-bowl',
    servings: 1,
    prepMinutes: 20,
    nutrients: {
      energy_kcal: { value: 620, unit: 'kcal' },
      protein: { value: 52, unit: 'g' },
      carbohydrates: { value: 70, unit: 'g' },
      fat: { value: 14, unit: 'g' },
    },
    ingredients: [
      {
        name: 'Chicken Breast',
        normalizedName: 'chicken breast',
        quantity: 200,
        unit: 'g',
        category: 'PROTEIN',
      },
      {
        name: 'Basmati Rice',
        normalizedName: 'basmati rice',
        quantity: 100,
        unit: 'g',
        category: 'GRAINS',
      },
    ],
    loggedDiaryEntryId: null,
    loggedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

export function groceryListInput(
  repo: EntityRepository,
  overrides: Partial<GroceryList> = {},
): GroceryList {
  return {
    ...repo.base(),
    name: 'Weekly Groceries',
    mealPlanId: null,
    startDate: '2026-09-05',
    endDate: '2026-09-11',
    status: 'ACTIVE',
    deletedAt: null,
    ...overrides,
  };
}

export function groceryItemInput(
  repo: EntityRepository,
  groceryListId: string,
  overrides: Partial<GroceryItem> = {},
): GroceryItem {
  return {
    ...repo.base(),
    groceryListId,
    name: 'Chicken Breast',
    normalizedName: 'chicken breast',
    quantity: 1000,
    unit: 'g',
    category: 'PROTEIN',
    checked: false,
    alreadyInPantry: false,
    sourceMealIds: [],
    deletedAt: null,
    ...overrides,
  };
}

export function pantryItemInput(
  repo: EntityRepository,
  overrides: Partial<PantryItem> = {},
): PantryItem {
  return {
    ...repo.base(),
    name: 'Basmati Rice',
    normalizedName: 'basmati rice',
    quantity: 1500,
    unit: 'g',
    category: 'GRAINS',
    lowStockThreshold: 250,
    deletedAt: null,
    ...overrides,
  };
}

export function optionalMedicationLogInput(
  repo: EntityRepository,
  overrides: Partial<OptionalMedicationLog> = {},
): OptionalMedicationLog {
  const base = repo.base();
  return {
    ...base,
    medicationName: 'Weekly GLP-1',
    category: 'GLP1',
    doseValue: 0.5,
    doseUnit: 'mg',
    takenAt: base.createdAt,
    diaryDate: '2026-09-05',
    visibility: 'PRIVATE',
    deletedAt: null,
    ...overrides,
  };
}

export function optionalSideEffectLogInput(
  repo: EntityRepository,
  overrides: Partial<OptionalSideEffectLog> = {},
): OptionalSideEffectLog {
  const base = repo.base();
  return {
    ...base,
    diaryDate: '2026-09-05',
    loggedAt: base.createdAt,
    symptom: 'NAUSEA',
    severity: 2,
    visibility: 'PRIVATE',
    deletedAt: null,
    ...overrides,
  };
}

export function followInput(
  repo: EntityRepository,
  followeeId: string = randomUUID(),
  overrides: Partial<Follow> = {},
): Follow {
  return {
    ...repo.base(),
    followerId: repo.ownerId,
    followeeId,
    status: 'ACTIVE',
    deletedAt: null,
    ...overrides,
  };
}

export function followRequestInput(
  repo: EntityRepository,
  targetId: string = randomUUID(),
  overrides: Partial<FollowRequest> = {},
): FollowRequest {
  return {
    ...repo.base(),
    requesterId: repo.ownerId,
    targetId,
    status: 'PENDING',
    respondedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

export function blockInput(
  repo: EntityRepository,
  blockedId: string = randomUUID(),
  overrides: Partial<Block> = {},
): Block {
  return {
    ...repo.base(),
    blockerId: repo.ownerId,
    blockedId,
    deletedAt: null,
    ...overrides,
  };
}

export function postInput(
  repo: EntityRepository,
  overrides: Partial<Post> = {},
): Post {
  return {
    ...repo.base(),
    authorId: repo.ownerId,
    visibility: 'FRIENDS',
    body: 'Consistent training week complete!',
    deletedAt: null,
    ...overrides,
  };
}

export function workoutPostInput(
  repo: EntityRepository,
  workoutId: string,
  overrides: Partial<WorkoutPost> = {},
): WorkoutPost {
  return {
    ...repo.base(),
    postId: null,
    workoutId,
    authorId: repo.ownerId,
    visibility: 'FRIENDS',
    title: 'Upper Body Push',
    summary: {
      durationMinutes: 55,
      totalVolumeKg: 6400,
      totalSets: 16,
      exerciseCount: 5,
      prCount: 1,
    },
    hideWeights: false,
    deletedAt: null,
    ...overrides,
  };
}

export function likeInput(
  repo: EntityRepository,
  targetId: string,
  overrides: Partial<Like> = {},
): Like {
  return {
    ...repo.base(),
    targetType: 'POST',
    targetId,
    userId: repo.ownerId,
    reaction: 'LIKE',
    deletedAt: null,
    ...overrides,
  };
}

export function commentInput(
  repo: EntityRepository,
  targetId: string,
  overrides: Partial<Comment> = {},
): Comment {
  return {
    ...repo.base(),
    targetType: 'POST',
    targetId,
    authorId: repo.ownerId,
    body: 'Great session!',
    deletedAt: null,
    ...overrides,
  };
}

export function communityGroupInput(
  repo: EntityRepository,
  overrides: Partial<CommunityGroup> = {},
): CommunityGroup {
  return {
    ...repo.base(),
    name: 'Strength Athletes',
    slug: `strength-${randomUUID().slice(0, 8)}`,
    description: 'Evidence-based strength training community.',
    visibility: 'PUBLIC',
    requiresPostModeration: false,
    createdBy: repo.ownerId,
    archived: false,
    deletedAt: null,
    ...overrides,
  };
}

export function groupMemberInput(
  repo: EntityRepository,
  groupId: string,
  overrides: Partial<GroupMember> = {},
): GroupMember {
  const base = repo.base();
  return {
    ...base,
    groupId,
    userId: repo.ownerId,
    role: 'OWNER',
    status: 'ACTIVE',
    joinedAt: base.createdAt,
    deletedAt: null,
    ...overrides,
  };
}

export function groupPostInput(
  repo: EntityRepository,
  groupId: string,
  overrides: Partial<GroupPost> = {},
): GroupPost {
  return {
    ...repo.base(),
    groupId,
    authorId: repo.ownerId,
    title: 'Weekly Check-In',
    body: 'Share your training highlights for the week.',
    moderationStatus: 'APPROVED',
    moderatedBy: null,
    moderatedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

export function groupCommentInput(
  repo: EntityRepository,
  groupId: string,
  groupPostId: string,
  overrides: Partial<GroupComment> = {},
): GroupComment {
  return {
    ...repo.base(),
    groupId,
    groupPostId,
    authorId: repo.ownerId,
    body: 'Hit a new squat PR this week!',
    deletedAt: null,
    ...overrides,
  };
}

export function reportInput(
  repo: EntityRepository,
  targetId: string,
  overrides: Partial<Report> = {},
): Report {
  return {
    ...repo.base(),
    reporterId: repo.ownerId,
    targetType: 'POST',
    targetId,
    targetOwnerId: null,
    reason: 'SPAM',
    status: 'OPEN',
    deletedAt: null,
    ...overrides,
  };
}

export function socialNotificationInput(
  repo: EntityRepository,
  overrides: Partial<SocialNotification> = {},
): SocialNotification {
  return {
    ...repo.base(),
    recipientId: repo.ownerId,
    actorId: null,
    type: 'FOLLOW_NEW',
    title: 'New follower',
    body: 'Someone started following your training feed.',
    readAt: null,
    deletedAt: null,
    ...overrides,
  };
}

export function diarySharePermissionInput(
  repo: EntityRepository,
  overrides: Partial<DiarySharePermission> = {},
): DiarySharePermission {
  return {
    ...repo.base(),
    viewerId: null,
    scope: 'FRIENDS',
    shareCalories: true,
    shareMacros: true,
    shareFoods: false,
    shareWater: false,
    shareNotes: false,
    shareMedication: false,
    revokedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

export function shareLinkInput(
  repo: EntityRepository,
  permissionId: string,
  overrides: Partial<ShareLink> = {},
): ShareLink {
  return {
    ...repo.base(),
    permissionId,
    tokenHash: `sha256-${randomUUID().replace(/-/g, '')}`,
    label: 'Coach link',
    expiresAt: null,
    revokedAt: null,
    accessCount: 0,
    deletedAt: null,
    ...overrides,
  };
}

export function activityAdjustmentInput(
  repo: EntityRepository,
  overrides: Partial<ActivityAdjustment> = {},
): ActivityAdjustment {
  return {
    ...repo.base(),
    diaryDate: '2026-09-05',
    source: 'MANUAL_CARDIO',
    rawCalories: 350,
    deduplicatedCalories: 350,
    appliedBonusCalories: 175,
    reason: '50% activity bonus',
    deletedAt: null,
    ...overrides,
  };
}

export function healthConnectionInput(
  repo: EntityRepository,
  overrides: Partial<HealthConnection> = {},
): HealthConnection {
  return {
    ...repo.base(),
    provider: 'APPLE_HEALTH',
    status: 'DISCONNECTED',
    scopes: ['steps', 'workouts'],
    shareNutritionDefault: false,
    lastSyncedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

export function consentRecordInput(
  repo: EntityRepository,
  overrides: Partial<ConsentRecord> = {},
): ConsentRecord {
  const base = repo.base();
  return {
    ...base,
    consentType: 'PRIVACY',
    version: '2026-09',
    granted: true,
    grantedAt: base.createdAt,
    revokedAt: null,
    deletedAt: null,
    ...overrides,
  };
}

export function homePreferencesInput(
  repo: EntityRepository,
  overrides: Partial<HomePreferences> = {},
): HomePreferences {
  return {
    ...repo.base(),
    ...createDefaultHomePreferencesValues(),
    deletedAt: null,
    ...overrides,
  };
}

export function subscriptionInput(
  repo: EntityRepository,
  overrides: Partial<Subscription> = {},
): Subscription {
  const base = repo.base();
  return {
    ...base,
    tier: 'FREE',
    status: 'ACTIVE',
    billingProvider: 'NONE',
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    verifiedAt: base.createdAt,
    deletedAt: null,
    ...overrides,
  };
}

export function entitlementInput(
  repo: EntityRepository,
  overrides: Partial<Entitlement> = {},
): Entitlement {
  const base = repo.base();
  return {
    ...base,
    featureKey: 'DATA_EXPORT',
    enabled: true,
    sourceTier: 'FREE',
    expiresAt: null,
    verifiedAt: base.createdAt,
    deletedAt: null,
    ...overrides,
  };
}
