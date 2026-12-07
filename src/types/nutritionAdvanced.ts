import { z } from 'zod';
import {
  CANONICAL_NUTRIENT_UNITS,
  foodProviderIdSchema,
  foodSnapshotSchema,
  nutrientsSchema,
  type CanonicalNutrientKey,
  type FoodServingOption,
  type Nutrients,
} from './nutrition';

const advancedBase = {
  id: z.uuid(),
  ownerId: z.uuid(),
  revision: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

export const canonicalNutrientKeys = Object.keys(CANONICAL_NUTRIENT_UNITS) as [
  CanonicalNutrientKey,
  ...CanonicalNutrientKey[],
];
export const canonicalNutrientKeySchema = z.enum(canonicalNutrientKeys);

export const recipeSourceTypes = [
  'MANUAL',
  'BULK_IMPORT',
  'WEB_JSONLD',
] as const;
export const recipeSourceTypeSchema = z.enum(recipeSourceTypes);
export type RecipeSourceType = (typeof recipeSourceTypes)[number];

export const nutritionGoalModes = ['GRAMS', 'PERCENTAGE'] as const;
export const nutritionGoalModeSchema = z.enum(nutritionGoalModes);
export type NutritionGoalMode = (typeof nutritionGoalModes)[number];

export const carbDisplayModes = ['TOTAL_CARBS', 'NET_CARBS'] as const;
export const carbDisplayModeSchema = z.enum(carbDisplayModes);
export type CarbDisplayMode = (typeof carbDisplayModes)[number];

export const netCarbsRegions = ['US', 'EU'] as const;
export const netCarbsRegionSchema = z.enum(netCarbsRegions);
export type NetCarbsRegion = (typeof netCarbsRegions)[number];

export const nutritionDashboardModes = [
  'MACROS',
  'BALANCED',
  'HEART',
  'LOW_CARB',
  'CUSTOM',
] as const;
export const nutritionDashboardModeSchema = z.enum(nutritionDashboardModes);
export type NutritionDashboardMode = (typeof nutritionDashboardModes)[number];

export const exerciseCalorieModes = [
  'OFF',
  'ADD_TO_GOAL',
  'PERCENTAGE',
] as const;
export const exerciseCalorieModeSchema = z.enum(exerciseCalorieModes);
export type ExerciseCalorieMode = (typeof exerciseCalorieModes)[number];

export const daysOfWeek = [
  'MON',
  'TUE',
  'WED',
  'THU',
  'FRI',
  'SAT',
  'SUN',
] as const;
export const dayOfWeekSchema = z.enum(daysOfWeek);
export type DayOfWeek = (typeof daysOfWeek)[number];

export const dailyOverrideTypes = [
  'AUTO',
  'TRAINING',
  'REST',
  'CUSTOM',
] as const;
export const dailyOverrideTypeSchema = z.enum(dailyOverrideTypes);
export type DailyOverrideType = (typeof dailyOverrideTypes)[number];

export const biologicalSexValues = ['MALE', 'FEMALE', 'UNSPECIFIED'] as const;
export const biologicalSexSchema = z.enum(biologicalSexValues);
export type BiologicalSex = (typeof biologicalSexValues)[number];

export const energyGoalTypes = ['CUT', 'MAINTAIN', 'BULK'] as const;
export const energyGoalTypeSchema = z.enum(energyGoalTypes);
export type EnergyGoalType = (typeof energyGoalTypes)[number];

export const activitySources = [
  'WORKOUT_LOG',
  'MANUAL_CARDIO',
  'APPLE_HEALTH',
  'HEALTH_CONNECT',
  'STRAVA',
  'GARMIN',
  'FITBIT',
  'WATCH',
] as const;
export const activitySourceSchema = z.enum(activitySources);
export type ActivitySource = (typeof activitySources)[number];

/** Syncable saved meal template (table `saved_meals`, §70). */
export const savedMealSchema = z.object({
  ...advancedBase,
  name: z.string().trim().min(1).max(160),
  description: z.string().max(2000).optional(),
  defaultMealSlotId: z.uuid().nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  archived: z.boolean().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type SavedMeal = z.infer<typeof savedMealSchema>;

/** Syncable saved meal item (table `saved_meal_items`, §70). */
export const savedMealItemSchema = z.object({
  ...advancedBase,
  savedMealId: z.uuid(),
  position: z.number().int().nonnegative(),
  foodProvider: foodProviderIdSchema,
  foodExternalId: z.string().trim().min(1).max(160).optional(),
  foodBarcode: z.string().trim().min(4).max(32).optional(),
  foodName: z.string().trim().min(1).max(160),
  foodBrand: z.string().trim().min(1).max(120).optional(),
  servingId: z.string().trim().min(1).max(80).optional(),
  servingDescription: z.string().trim().min(1).max(120),
  servings: z.number().finite().positive(),
  nutrients: nutrientsSchema,
  foodSnapshot: foodSnapshotSchema,
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type SavedMealItem = z.infer<typeof savedMealItemSchema>;

/** Syncable recipe entity (table `recipes`, §71–§72). */
export const recipeSchema = z.object({
  ...advancedBase,
  name: z.string().trim().min(1).max(160),
  description: z.string().max(4000).optional(),
  totalServings: z.number().finite().positive(),
  totalYieldGrams: z.number().finite().positive().optional(),
  prepMinutes: z.number().int().nonnegative().max(10080).optional(),
  cookMinutes: z.number().int().nonnegative().max(10080).optional(),
  instructions: z.array(z.string().trim().min(1).max(2000)).max(100).optional(),
  sourceUrl: z.string().trim().min(1).max(2000).optional(),
  sourceType: recipeSourceTypeSchema.optional(),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  archived: z.boolean().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type Recipe = z.infer<typeof recipeSchema>;

/** Syncable recipe ingredient entity (table `recipe_ingredients`, §71–§73). */
export const recipeIngredientSchema = z.object({
  ...advancedBase,
  recipeId: z.uuid(),
  position: z.number().int().nonnegative(),
  rawText: z.string().trim().min(1).max(500).optional(),
  foodProvider: foodProviderIdSchema,
  foodExternalId: z.string().trim().min(1).max(160).optional(),
  foodBarcode: z.string().trim().min(4).max(32).optional(),
  foodName: z.string().trim().min(1).max(160),
  foodBrand: z.string().trim().min(1).max(120).optional(),
  servingId: z.string().trim().min(1).max(80).optional(),
  servingDescription: z.string().trim().min(1).max(120),
  servings: z.number().finite().positive(),
  gramWeight: z.number().finite().positive().optional(),
  nutrients: nutrientsSchema,
  foodSnapshot: foodSnapshotSchema,
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type RecipeIngredient = z.infer<typeof recipeIngredientSchema>;

export const dayMacroTargetSchema = z.object({
  calories: z.number().finite().positive(),
  proteinG: z.number().finite().nonnegative(),
  carbsG: z.number().finite().nonnegative(),
  fatG: z.number().finite().nonnegative(),
});
export type DayMacroTarget = z.infer<typeof dayMacroTargetSchema>;

export const mealGoalTargetSchema = z.object({
  calories: z.number().finite().positive().optional(),
  proteinG: z.number().finite().nonnegative().optional(),
  carbsG: z.number().finite().nonnegative().optional(),
  fatG: z.number().finite().nonnegative().optional(),
});
export type MealGoalTarget = z.infer<typeof mealGoalTargetSchema>;

export const energyProfileSchema = z.object({
  sex: biologicalSexSchema.optional(),
  ageYears: z.number().finite().min(10).max(120).optional(),
  heightCm: z.number().finite().min(50).max(300).optional(),
  weightKg: z.number().finite().min(20).max(500).optional(),
  activityFactor: z.number().finite().min(1.0).max(3.0).optional(),
  goalType: energyGoalTypeSchema.optional(),
  weeklyRateKg: z.number().finite().min(-2).max(2).optional(),
  customBmrOverride: z.number().finite().positive().max(10000).optional(),
  customTdeeOverride: z.number().finite().positive().max(15000).optional(),
});
export type EnergyProfile = z.infer<typeof energyProfileSchema>;

/** Syncable nutrition goal configuration (table `nutrition_goals`, §82–§87, §89, §91–§92). */
export const nutritionGoalSchema = z
  .object({
    ...advancedBase,
    mode: nutritionGoalModeSchema,
    targetCalories: z.number().finite().positive().max(25000),
    proteinG: z.number().finite().nonnegative().max(2000),
    carbsG: z.number().finite().nonnegative().max(4000),
    fatG: z.number().finite().nonnegative().max(1000),
    proteinPct: z.number().finite().min(0).max(100).optional(),
    carbsPct: z.number().finite().min(0).max(100).optional(),
    fatPct: z.number().finite().min(0).max(100).optional(),
    fiberG: z.number().finite().nonnegative().max(500).optional(),
    sodiumMg: z.number().finite().nonnegative().max(50000).optional(),
    sugarG: z.number().finite().nonnegative().max(1000).optional(),
    saturatedFatG: z.number().finite().nonnegative().max(500).optional(),
    carbDisplayMode: carbDisplayModeSchema,
    netCarbsRegion: netCarbsRegionSchema,
    dashboardMode: nutritionDashboardModeSchema,
    customDashboardNutrients: z
      .array(canonicalNutrientKeySchema)
      .max(20)
      .optional(),
    exerciseCalorieMode: exerciseCalorieModeSchema,
    exerciseCaloriePercent: z.number().finite().min(0).max(100).optional(),
    trainingDayCaloriesDelta: z
      .number()
      .finite()
      .min(-5000)
      .max(5000)
      .optional(),
    trainingDayCarbsDeltaG: z.number().finite().min(-1000).max(1000).optional(),
    trainingDayProteinDeltaG: z.number().finite().min(-500).max(500).optional(),
    restDayCaloriesDelta: z.number().finite().min(-5000).max(5000).optional(),
    restDayCarbsDeltaG: z.number().finite().min(-1000).max(1000).optional(),
    dayOfWeekTargets: z
      .partialRecord(dayOfWeekSchema, dayMacroTargetSchema)
      .optional(),
    mealGoals: z
      .record(z.string().min(1).max(80), mealGoalTargetSchema)
      .optional(),
    energyProfile: energyProfileSchema.optional(),
    active: z.boolean(),
    deletedAt: z.iso.datetime().nullable().optional(),
  })
  .refine(
    (goal) => {
      if (goal.mode !== 'PERCENTAGE') return true;
      if (
        goal.proteinPct === undefined ||
        goal.carbsPct === undefined ||
        goal.fatPct === undefined
      ) {
        return false;
      }
      return (
        Math.abs(goal.proteinPct + goal.carbsPct + goal.fatPct - 100) <= 0.01
      );
    },
    { message: 'INVALID_MACRO_PERCENTAGES' },
  );
export type NutritionGoal = z.infer<typeof nutritionGoalSchema>;

/** Syncable per-date training/rest/custom nutrition target override (table `daily_nutrition_overrides`, §85–§86). */
export const dailyNutritionOverrideSchema = z.object({
  ...advancedBase,
  diaryDate: z.iso.date(),
  dayType: dailyOverrideTypeSchema,
  customCalories: z.number().finite().positive().max(25000).optional(),
  customProteinG: z.number().finite().nonnegative().max(2000).optional(),
  customCarbsG: z.number().finite().nonnegative().max(4000).optional(),
  customFatG: z.number().finite().nonnegative().max(1000).optional(),
  note: z.string().max(2000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type DailyNutritionOverride = z.infer<
  typeof dailyNutritionOverrideSchema
>;

// ---------------------------------------------------------------------------
// Wave 2 Domain Value Objects (non-entity contracts shared across Stage B)
// ---------------------------------------------------------------------------

/** Exercise / activity energy entry for §89–§90 anti-double-counting deduplication. */
export const exerciseCalorieEntrySchema = z.object({
  id: z.string().trim().min(1).max(160),
  source: activitySourceSchema,
  externalEventId: z.string().trim().min(1).max(160).optional(),
  diaryDate: z.iso.date(),
  calories: z.number().finite().nonnegative().max(25000),
  startedAt: z.iso.datetime().optional(),
  endedAt: z.iso.datetime().optional(),
  label: z.string().trim().min(1).max(160).optional(),
});
export type ExerciseCalorieEntry = z.infer<typeof exerciseCalorieEntrySchema>;

/** Parsed single-line ingredient proposal awaiting explicit user confirmation (§73). */
export interface BulkIngredientProposal {
  rawLine: string;
  parsedQuantity: number | null;
  parsedUnit: string | null;
  parsedName: string;
  matchedFoodId?: string;
  matchedFoodName?: string;
  confidence: 'HIGH' | 'MEDIUM' | 'LOW' | 'UNMATCHED';
  warnings?: string[];
}

/** Parsed JSON-LD `schema.org/Recipe` draft awaiting explicit user confirmation (§74). */
export interface WebRecipeDraft {
  name: string;
  description?: string;
  sourceUrl?: string;
  totalServings: number;
  prepMinutes?: number;
  cookMinutes?: number;
  instructions: string[];
  rawIngredients: string[];
  proposals: BulkIngredientProposal[];
}

/** Authorized restaurant food dataset record (§75, zero scraping). */
export interface RestaurantDatasetItem {
  id: string;
  restaurantName: string;
  menuCategory?: string;
  itemName: string;
  description?: string;
  country?: string;
  language?: string;
  servingDescription: string;
  servingGrams?: number;
  nutrients: Nutrients;
  servings?: FoodServingOption[];
  allergens?: string[];
  dietaryTags?: string[];
  sourceLicense: string;
  verifiedSource: boolean;
  updatedAt: string;
}

/** Resolved effective nutrition target for a specific calendar date (§82–§91). */
export interface ComputedDailyGoal {
  diaryDate: string;
  dayType: 'TRAINING' | 'REST' | 'CUSTOM' | 'STANDARD';
  dayTypeSource: 'OVERRIDE' | 'WORKOUT_HISTORY' | 'PROGRAM' | 'DEFAULT';
  baseCalories: number;
  exerciseCaloriesAdded: number;
  effectiveCalories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  sodiumMg?: number;
  sugarG?: number;
  saturatedFatG?: number;
  carbDisplayMode: CarbDisplayMode;
  netCarbsRegion: NetCarbsRegion;
  mealGoals: Record<string, MealGoalTarget>;
}

/** Single nutrient row in the daily nutrient dashboard / detail view (§92–§93). */
export interface NutrientDashboardMetric {
  key: CanonicalNutrientKey | 'net_carbs';
  unit: 'kcal' | 'kJ' | 'g' | 'mg' | 'µg';
  consumed?: number;
  goal?: number;
  remaining?: number;
  percentOfGoal?: number;
  partial: boolean;
  entriesWithData: number;
  totalEntries: number;
}

/** Daily nutrition dashboard summary (§92–§93). */
export interface NutrientDashboardSummary {
  diaryDate: string;
  mode: NutritionDashboardMode;
  carbDisplayMode: CarbDisplayMode;
  entryCount: number;
  metrics: NutrientDashboardMetric[];
  hasPartialData: boolean;
}

/** Top contributing foods for a given nutrient (neutral, informative, §94). */
export interface FoodAnalysisContributor {
  entryId: string;
  foodId: string | null;
  name: string;
  meal: string;
  mealSlotId: string | null;
  amount: number;
  unit: 'kcal' | 'kJ' | 'g' | 'mg' | 'µg';
  sharePercent: number;
}

/** Neutral food analysis report for a date/nutrient (§94). */
export interface FoodAnalysisReport {
  diaryDate: string;
  nutrientKey: CanonicalNutrientKey | 'net_carbs';
  totalAmount?: number;
  unit: 'kcal' | 'kJ' | 'g' | 'mg' | 'µg';
  partial: boolean;
  contributors: FoodAnalysisContributor[];
}

/** Per-meal macro & calorie breakdown (§95). */
export interface MealMacroBreakdownItem {
  mealSlotId: string | null;
  mealLabel: string;
  entryCount: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  netCarbsG?: number;
  calorieSharePercent: number;
  proteinSharePercent: number;
  carbsSharePercent: number;
  fatSharePercent: number;
  goal?: MealGoalTarget;
  partial: boolean;
}

export interface MealMacroBreakdown {
  diaryDate: string;
  totalCalories: number;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  meals: MealMacroBreakdownItem[];
}
