import { z } from 'zod';
import { nutrientsSchema } from './nutrition';

const planningPhotosBase = {
  id: z.uuid(),
  ownerId: z.uuid(),
  revision: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

// ---------------------------------------------------------------------------
// Supporting Enums & Shared Contracts (Wave 5: §105–§106, §113–§124, §170)
// ---------------------------------------------------------------------------

export const progressPhotoPoses = ['FRONT', 'SIDE', 'BACK', 'CUSTOM'] as const;
export const progressPhotoPoseSchema = z.enum(progressPhotoPoses);
export type ProgressPhotoPose = (typeof progressPhotoPoses)[number];

export const progressPhotoMimeTypes = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export const progressPhotoMimeTypeSchema = z.enum(progressPhotoMimeTypes);
export type ProgressPhotoMimeType = (typeof progressPhotoMimeTypes)[number];

export const progressPhotoFileStatuses = [
  'PENDING',
  'COMMITTED',
  'CLEANUP_PENDING',
] as const;
export const progressPhotoFileStatusSchema = z.enum(progressPhotoFileStatuses);
export type ProgressPhotoFileStatus =
  (typeof progressPhotoFileStatuses)[number];

export const groceryCategories = [
  'PRODUCE',
  'PROTEIN',
  'DAIRY',
  'GRAINS',
  'PANTRY_STAPLES',
  'FROZEN',
  'BEVERAGES',
  'SPICES_CONDIMENTS',
  'OTHER',
] as const;
export const groceryCategorySchema = z.enum(groceryCategories);
export type GroceryCategory = (typeof groceryCategories)[number];

export const groceryUnits = [
  'g',
  'kg',
  'ml',
  'l',
  'piece',
  'tbsp',
  'tsp',
  'cup',
  'oz',
  'serving',
] as const;
export const groceryUnitSchema = z.enum(groceryUnits);
export type GroceryUnit = (typeof groceryUnits)[number];

export const mealPlanBudgetLevels = ['LOW', 'MEDIUM', 'FLEXIBLE'] as const;
export const mealPlanBudgetLevelSchema = z.enum(mealPlanBudgetLevels);
export type MealPlanBudgetLevel = (typeof mealPlanBudgetLevels)[number];

export const mealPlanStatuses = ['DRAFT', 'ACTIVE', 'ARCHIVED'] as const;
export const mealPlanStatusSchema = z.enum(mealPlanStatuses);
export type MealPlanStatus = (typeof mealPlanStatuses)[number];

export const mealPlanSourceTypes = [
  'RECIPE_LIBRARY',
  'USER_RECIPE',
  'SAVED_MEAL',
  'FOOD',
] as const;
export const mealPlanSourceTypeSchema = z.enum(mealPlanSourceTypes);
export type MealPlanSourceType = (typeof mealPlanSourceTypes)[number];

export const groceryListStatuses = ['ACTIVE', 'COMPLETED', 'ARCHIVED'] as const;
export const groceryListStatusSchema = z.enum(groceryListStatuses);
export type GroceryListStatus = (typeof groceryListStatuses)[number];

export const mealPlanIngredientSchema = z.object({
  name: z.string().trim().min(1).max(160),
  normalizedName: z.string().trim().min(1).max(160),
  quantity: z.number().finite().positive().max(100000),
  unit: groceryUnitSchema,
  category: groceryCategorySchema,
  foodId: z.string().trim().min(1).max(160).optional(),
});
export type MealPlanIngredient = z.infer<typeof mealPlanIngredientSchema>;

// ---------------------------------------------------------------------------
// 7 Syncable Wave 5 Entity Schemas (SQLite v13)
// ---------------------------------------------------------------------------

/** Syncable strictly-private progress photo metadata (table `progress_photos`, §105–§106). */
export const progressPhotoSchema = z.object({
  ...planningPhotosBase,
  diaryDate: z.iso.date(),
  pose: progressPhotoPoseSchema,
  customPoseLabel: z.string().trim().min(1).max(80).optional(),
  visibility: z.literal('PRIVATE'),
  weightKgSnapshot: z.number().finite().min(10).max(500).optional(),
  note: z.string().max(2000).optional(),
  mimeType: progressPhotoMimeTypeSchema,
  byteSize: z
    .number()
    .int()
    .positive()
    .max(25 * 1024 * 1024),
  width: z.number().int().positive().max(16384).optional(),
  height: z.number().int().positive().max(16384).optional(),
  sha256: z.string().trim().min(1).max(128).optional(),
  storagePath: z.string().trim().min(1).max(1000).optional(),
  localFileId: z.string().trim().min(1).max(160).optional(),
  capturedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type ProgressPhoto = z.infer<typeof progressPhotoSchema>;

/** Syncable multi-day meal plan header (table `meal_plans`, §113–§115). */
export const mealPlanSchema = z.object({
  ...planningPhotosBase,
  name: z.string().trim().min(1).max(160),
  startDate: z.iso.date(),
  daysCount: z.number().int().min(1).max(14),
  targetCalories: z.number().finite().positive().max(25000),
  targetProteinG: z.number().finite().nonnegative().max(1000),
  targetCarbsG: z.number().finite().nonnegative().max(2000),
  targetFatG: z.number().finite().nonnegative().max(1000),
  mealsPerDay: z.number().int().min(1).max(6),
  budgetLevel: mealPlanBudgetLevelSchema.optional(),
  maxPrepMinutes: z.number().int().positive().max(480).optional(),
  dietaryPreferences: z
    .array(z.string().trim().min(1).max(80))
    .max(30)
    .optional(),
  allergensExcluded: z
    .array(z.string().trim().min(1).max(80))
    .max(40)
    .optional(),
  status: mealPlanStatusSchema,
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type MealPlan = z.infer<typeof mealPlanSchema>;

/** Syncable day slot inside a meal plan (table `meal_plan_days`, §115). */
export const mealPlanDaySchema = z.object({
  ...planningPhotosBase,
  mealPlanId: z.uuid(),
  dayIndex: z.number().int().min(0).max(13),
  diaryDate: z.iso.date(),
  isTrainingDay: z.boolean().optional(),
  targetCalories: z.number().finite().positive().max(25000).optional(),
  notes: z.string().max(2000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type MealPlanDay = z.infer<typeof mealPlanDaySchema>;

/** Syncable planned meal with real ingredient list & nutrients (table `meal_plan_meals`, §115–§117). */
export const mealPlanMealSchema = z.object({
  ...planningPhotosBase,
  mealPlanDayId: z.uuid(),
  mealPlanId: z.uuid(),
  position: z.number().int().nonnegative(),
  slotKey: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(200),
  sourceType: mealPlanSourceTypeSchema,
  sourceId: z.string().trim().min(1).max(160),
  servings: z.number().finite().positive().max(100),
  prepMinutes: z.number().int().nonnegative().max(480).optional(),
  nutrients: nutrientsSchema,
  ingredients: z.array(mealPlanIngredientSchema).max(100),
  loggedDiaryEntryId: z.uuid().nullable().optional(),
  loggedAt: z.iso.datetime().nullable().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type MealPlanMeal = z.infer<typeof mealPlanMealSchema>;

/** Syncable grocery list optionally linked to a meal plan (table `grocery_lists`, §119–§123). */
export const groceryListSchema = z.object({
  ...planningPhotosBase,
  name: z.string().trim().min(1).max(160),
  mealPlanId: z.uuid().nullable().optional(),
  startDate: z.iso.date().optional(),
  endDate: z.iso.date().optional(),
  status: groceryListStatusSchema,
  shareCode: z.string().trim().min(1).max(120).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type GroceryList = z.infer<typeof groceryListSchema>;

/** Syncable grocery item aggregated from planned meals or manually added (table `grocery_items`, §119–§122). */
export const groceryItemSchema = z.object({
  ...planningPhotosBase,
  groceryListId: z.uuid(),
  name: z.string().trim().min(1).max(160),
  normalizedName: z.string().trim().min(1).max(160),
  quantity: z.number().finite().positive().max(100000),
  unit: groceryUnitSchema,
  category: groceryCategorySchema,
  checked: z.boolean(),
  alreadyInPantry: z.boolean(),
  sourceMealIds: z.array(z.string().trim().min(1).max(160)).max(200).optional(),
  note: z.string().max(1000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type GroceryItem = z.infer<typeof groceryItemSchema>;

/** Syncable home pantry inventory item (table `pantry_items`, §121). */
export const pantryItemSchema = z.object({
  ...planningPhotosBase,
  name: z.string().trim().min(1).max(160),
  normalizedName: z.string().trim().min(1).max(160),
  quantity: z.number().finite().nonnegative().max(100000),
  unit: groceryUnitSchema,
  category: groceryCategorySchema,
  expiresOn: z.iso.date().optional(),
  lowStockThreshold: z.number().finite().nonnegative().max(100000).optional(),
  note: z.string().max(1000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type PantryItem = z.infer<typeof pantryItemSchema>;

// ---------------------------------------------------------------------------
// Curated Recipe Library & Local Progress Photo File Journal Contracts
// ---------------------------------------------------------------------------

export const recipeLibraryIngredientSchema = mealPlanIngredientSchema.extend({
  gramWeight: z.number().finite().positive().max(100000).optional(),
  nutrients: nutrientsSchema.optional(),
});
export type RecipeLibraryIngredient = z.infer<
  typeof recipeLibraryIngredientSchema
>;

/** Curated original recipe item with bilingual FR/EN metadata & per-serving nutrients (§118). */
export const recipeLibraryItemSchema = z.object({
  id: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(200),
  titleFr: z.string().trim().min(1).max(200),
  titleEn: z.string().trim().min(1).max(200),
  descriptionFr: z.string().trim().min(1).max(1000),
  descriptionEn: z.string().trim().min(1).max(1000),
  prepMinutes: z.number().int().nonnegative().max(480),
  cookMinutes: z.number().int().nonnegative().max(480),
  totalServings: z.number().finite().positive().max(50),
  budgetLevel: mealPlanBudgetLevelSchema,
  dietaryTags: z.array(z.string().trim().min(1).max(60)).max(20),
  allergens: z.array(z.string().trim().min(1).max(60)).max(20),
  mealSlots: z.array(z.string().trim().min(1).max(40)).min(1).max(10),
  ingredients: z.array(recipeLibraryIngredientSchema).min(1).max(50),
  instructionsFr: z.array(z.string().trim().min(1).max(1000)).min(1).max(30),
  instructionsEn: z.array(z.string().trim().min(1).max(1000)).min(1).max(30),
  nutrientsPerServing: nutrientsSchema,
});
export type RecipeLibraryItem = z.infer<typeof recipeLibraryItemSchema>;

/** Local-only progress photo file tracking record (table `progress_photo_files`, §105–§106). */
export const progressPhotoFileRecordSchema = z.object({
  photo_id: z.uuid(),
  owner_id: z.uuid(),
  local_uri: z.string().min(1).max(2000),
  sha256: z.string().min(1).max(128).nullable(),
  byte_size: z.number().int().positive(),
  mime_type: progressPhotoMimeTypeSchema,
  status: progressPhotoFileStatusSchema,
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
});
export type ProgressPhotoFileRecord = z.infer<
  typeof progressPhotoFileRecordSchema
>;
