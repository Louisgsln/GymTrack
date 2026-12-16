import { z } from 'zod';

const nutritionBase = {
  id: z.uuid(),
  ownerId: z.uuid(),
  revision: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

export const nutrientUnits = ['kcal', 'kJ', 'g', 'mg', 'µg'] as const;
export type NutrientUnit = (typeof nutrientUnits)[number];

export const nutrientAmountSchema = z.object({
  value: z.number().finite().nonnegative(),
  unit: z.enum(nutrientUnits),
});
export type NutrientAmount = z.infer<typeof nutrientAmountSchema>;

/** Extensible nutrient map preserving unknown nutrients as absent (never implicit zero). */
export const nutrientsSchema = z.record(
  z.string().min(1),
  nutrientAmountSchema,
);
export type Nutrients = z.infer<typeof nutrientsSchema>;

export const CANONICAL_NUTRIENT_UNITS = {
  energy_kcal: 'kcal',
  energy_kj: 'kJ',
  protein: 'g',
  carbohydrates: 'g',
  fat: 'g',
  fiber: 'g',
  sugars: 'g',
  added_sugars: 'g',
  saturated_fat: 'g',
  monounsaturated_fat: 'g',
  polyunsaturated_fat: 'g',
  trans_fat: 'g',
  sugar_alcohols: 'g',
  cholesterol: 'mg',
  sodium: 'mg',
  salt: 'g',
  potassium: 'mg',
  calcium: 'mg',
  iron: 'mg',
  magnesium: 'mg',
  zinc: 'mg',
  phosphorus: 'mg',
  vitamin_a: 'µg',
  vitamin_b1: 'mg',
  vitamin_b2: 'mg',
  vitamin_b3: 'mg',
  vitamin_b5: 'mg',
  vitamin_b6: 'mg',
  vitamin_b7: 'µg',
  vitamin_b9: 'µg',
  vitamin_b12: 'µg',
  vitamin_c: 'mg',
  vitamin_d: 'µg',
  vitamin_e: 'mg',
  vitamin_k: 'µg',
} as const satisfies Record<string, NutrientUnit>;

export type CanonicalNutrientKey = keyof typeof CANONICAL_NUTRIENT_UNITS;

const nonNegativeOptional = z.number().finite().nonnegative().optional();

/**
 * Strongly-typed structured nutrient view for forms, providers, and UI summaries.
 * Every field is optional so unknown nutrients remain `undefined` (never silently 0).
 */
export const nutrientValuesSchema = z.object({
  calories: nonNegativeOptional,
  energyKj: nonNegativeOptional,
  proteinG: nonNegativeOptional,
  carbsG: nonNegativeOptional,
  fatG: nonNegativeOptional,
  fiberG: nonNegativeOptional,
  sugarG: nonNegativeOptional,
  addedSugarG: nonNegativeOptional,
  saturatedFatG: nonNegativeOptional,
  monounsaturatedFatG: nonNegativeOptional,
  polyunsaturatedFatG: nonNegativeOptional,
  transFatG: nonNegativeOptional,
  sugarAlcoholsG: nonNegativeOptional,
  cholesterolMg: nonNegativeOptional,
  sodiumMg: nonNegativeOptional,
  saltG: nonNegativeOptional,
  potassiumMg: nonNegativeOptional,
  calciumMg: nonNegativeOptional,
  ironMg: nonNegativeOptional,
  magnesiumMg: nonNegativeOptional,
  zincMg: nonNegativeOptional,
  phosphorusMg: nonNegativeOptional,
  vitaminAMcg: nonNegativeOptional,
  vitaminB1Mg: nonNegativeOptional,
  vitaminB2Mg: nonNegativeOptional,
  vitaminB3Mg: nonNegativeOptional,
  vitaminB5Mg: nonNegativeOptional,
  vitaminB6Mg: nonNegativeOptional,
  vitaminB7Mcg: nonNegativeOptional,
  vitaminB9Mcg: nonNegativeOptional,
  vitaminB12Mcg: nonNegativeOptional,
  vitaminCMg: nonNegativeOptional,
  vitaminDMcg: nonNegativeOptional,
  vitaminEMg: nonNegativeOptional,
  vitaminKMcg: nonNegativeOptional,
  extraMicros: z
    .record(z.string().min(1), z.number().finite().nonnegative())
    .optional(),
});
export type NutrientValues = z.infer<typeof nutrientValuesSchema>;

type NamedNutrientField = Exclude<keyof NutrientValues, 'extraMicros'>;

const NUTRIENT_FIELD_BINDINGS: readonly (readonly [
  NamedNutrientField,
  CanonicalNutrientKey,
  NutrientUnit,
])[] = [
  ['calories', 'energy_kcal', 'kcal'],
  ['energyKj', 'energy_kj', 'kJ'],
  ['proteinG', 'protein', 'g'],
  ['carbsG', 'carbohydrates', 'g'],
  ['fatG', 'fat', 'g'],
  ['fiberG', 'fiber', 'g'],
  ['sugarG', 'sugars', 'g'],
  ['addedSugarG', 'added_sugars', 'g'],
  ['saturatedFatG', 'saturated_fat', 'g'],
  ['monounsaturatedFatG', 'monounsaturated_fat', 'g'],
  ['polyunsaturatedFatG', 'polyunsaturated_fat', 'g'],
  ['transFatG', 'trans_fat', 'g'],
  ['sugarAlcoholsG', 'sugar_alcohols', 'g'],
  ['cholesterolMg', 'cholesterol', 'mg'],
  ['sodiumMg', 'sodium', 'mg'],
  ['saltG', 'salt', 'g'],
  ['potassiumMg', 'potassium', 'mg'],
  ['calciumMg', 'calcium', 'mg'],
  ['ironMg', 'iron', 'mg'],
  ['magnesiumMg', 'magnesium', 'mg'],
  ['zincMg', 'zinc', 'mg'],
  ['phosphorusMg', 'phosphorus', 'mg'],
  ['vitaminAMcg', 'vitamin_a', 'µg'],
  ['vitaminB1Mg', 'vitamin_b1', 'mg'],
  ['vitaminB2Mg', 'vitamin_b2', 'mg'],
  ['vitaminB3Mg', 'vitamin_b3', 'mg'],
  ['vitaminB5Mg', 'vitamin_b5', 'mg'],
  ['vitaminB6Mg', 'vitamin_b6', 'mg'],
  ['vitaminB7Mcg', 'vitamin_b7', 'µg'],
  ['vitaminB9Mcg', 'vitamin_b9', 'µg'],
  ['vitaminB12Mcg', 'vitamin_b12', 'µg'],
  ['vitaminCMg', 'vitamin_c', 'mg'],
  ['vitaminDMcg', 'vitamin_d', 'µg'],
  ['vitaminEMg', 'vitamin_e', 'mg'],
  ['vitaminKMcg', 'vitamin_k', 'µg'],
] as const;

const MASS_FACTORS_TO_GRAMS: Partial<Record<NutrientUnit, number>> = {
  g: 1,
  mg: 0.001,
  µg: 0.000001,
};

const KEY_TO_BINDING = new Map<
  string,
  readonly [NamedNutrientField, NutrientUnit]
>(NUTRIENT_FIELD_BINDINGS.map(([field, key, unit]) => [key, [field, unit]]));

/** Convert structured `NutrientValues` into canonical extensible `Nutrients` without rounding. */
export function nutrientValuesToNutrients(values: NutrientValues): Nutrients {
  const parsed = nutrientValuesSchema.parse(values);
  const result: Nutrients = {};
  for (const [field, key, unit] of NUTRIENT_FIELD_BINDINGS) {
    const amount = parsed[field];
    if (amount !== undefined) {
      result[key] = { value: amount, unit };
    }
  }
  if (parsed.extraMicros) {
    for (const [key, amount] of Object.entries(parsed.extraMicros)) {
      if (result[key] !== undefined) continue;
      const canonicalUnit = (
        CANONICAL_NUTRIENT_UNITS as Record<string, NutrientUnit | undefined>
      )[key];
      result[key] = { value: amount, unit: canonicalUnit ?? 'mg' };
    }
  }
  return result;
}

/** Convert extensible `Nutrients` into structured `NutrientValues` without rounding or inventing zeros. */
export function nutrientsToNutrientValues(
  nutrients: Nutrients,
): NutrientValues {
  const parsed = nutrientsSchema.parse(nutrients);
  const result: NutrientValues = {};
  let extraMicros: Record<string, number> | undefined;
  for (const [key, entry] of Object.entries(parsed)) {
    const binding = KEY_TO_BINDING.get(key);
    if (!binding) {
      extraMicros ??= {};
      extraMicros[key] = entry.value;
      continue;
    }
    const [field, targetUnit] = binding;
    if (entry.unit === targetUnit) {
      result[field] = entry.value;
    } else {
      const fromFactor = MASS_FACTORS_TO_GRAMS[entry.unit];
      const toFactor = MASS_FACTORS_TO_GRAMS[targetUnit];
      if (fromFactor !== undefined && toFactor !== undefined) {
        result[field] = (entry.value * fromFactor) / toFactor;
      } else {
        extraMicros ??= {};
        extraMicros[key] = entry.value;
      }
    }
  }
  if (extraMicros) result.extraMicros = extraMicros;
  return result;
}

export const foodQualityLabels = [
  'VERIFIED',
  'TRUSTED',
  'COMMUNITY',
  'PERSONAL',
] as const;
export const foodQualityLabelSchema = z.enum(foodQualityLabels);
export type FoodQualityLabel = (typeof foodQualityLabels)[number];

export const foodProviderIds = [
  'INTERNAL',
  'CUSTOM',
  'OPEN_FOOD_FACTS',
  'USDA',
  'RESTAURANT',
] as const;
export const foodProviderIdSchema = z.enum(foodProviderIds);
export type FoodProviderId = (typeof foodProviderIds)[number];

export const foodServingUnits = [
  'g',
  'ml',
  'piece',
  'serving',
  'cup',
  'tbsp',
  'tsp',
  'oz',
  'slice',
  'package',
] as const;
export const foodServingUnitSchema = z.enum(foodServingUnits);
export type FoodServingUnit = (typeof foodServingUnits)[number];

export const foodBaseUnits = ['g', 'ml', 'serving'] as const;
export const foodBaseUnitSchema = z.enum(foodBaseUnits);
export type FoodBaseUnit = (typeof foodBaseUnits)[number];

export const foodVisibilityModes = ['PRIVATE', 'COMMUNITY_CANDIDATE'] as const;
export const foodVisibilitySchema = z.enum(foodVisibilityModes);
export type FoodVisibility = (typeof foodVisibilityModes)[number];

export const barcodeFormats = [
  'EAN_8',
  'EAN_13',
  'UPC_A',
  'UPC_E',
  'OTHER',
] as const;
export const barcodeFormatSchema = z.enum(barcodeFormats);
export type BarcodeFormat = (typeof barcodeFormats)[number];

export const defaultMealSlotKeys = [
  'BREAKFAST',
  'LUNCH',
  'DINNER',
  'SNACKS',
] as const;
export type DefaultMealSlotKey = (typeof defaultMealSlotKeys)[number];

export const foodReportReasons = [
  'INCORRECT_CALORIES',
  'INCORRECT_MACROS',
  'WRONG_SERVING',
  'WRONG_BARCODE',
  'WRONG_BRAND',
  'DUPLICATE',
  'OTHER',
] as const;
export const foodReportReasonSchema = z.enum(foodReportReasons);
export type FoodReportReason = (typeof foodReportReasons)[number];

export const foodReportStatuses = ['PENDING', 'SUBMITTED', 'RESOLVED'] as const;
export const foodReportStatusSchema = z.enum(foodReportStatuses);
export type FoodReportStatus = (typeof foodReportStatuses)[number];

export const foodServingOptionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(120),
  unit: foodServingUnitSchema,
  amount: z.number().finite().positive(),
  gramWeight: z.number().finite().positive().optional(),
  mlVolume: z.number().finite().positive().optional(),
  isDefault: z.boolean().optional(),
});
export type FoodServingOption = z.infer<typeof foodServingOptionSchema>;

const canonicalFoodFields = {
  externalId: z.string().trim().min(1).max(160).optional(),
  provider: foodProviderIdSchema,
  barcode: z.string().trim().min(4).max(32).optional(),
  name: z.string().trim().min(1).max(160),
  aliases: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  brand: z.string().trim().min(1).max(120).optional(),
  description: z.string().max(2000).optional(),
  category: z.string().trim().min(1).max(100).optional(),
  country: z.string().trim().min(2).max(10).optional(),
  language: z.string().trim().min(2).max(10).optional(),
  baseQuantity: z.number().finite().positive(),
  baseUnit: foodBaseUnitSchema,
  nutrients: nutrientsSchema,
  servings: z.array(foodServingOptionSchema).min(1).max(30),
  qualityScore: z.number().finite().min(0).max(100),
  qualityLabel: foodQualityLabelSchema,
  verifiedSource: z.boolean().optional(),
  allergens: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  dietaryTags: z.array(z.string().trim().min(1).max(80)).max(40).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
};

/** Unified normalized food model returned by providers and stored in `food_cache`. */
export const canonicalFoodItemSchema = z.object({
  id: z.string().trim().min(1).max(160),
  ...canonicalFoodFields,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type CanonicalFoodItem = z.infer<typeof canonicalFoodItemSchema>;

/** Syncable private custom food entity (table `user_foods`). */
export const userFoodSchema = z.object({
  ...nutritionBase,
  ...canonicalFoodFields,
  visibility: foodVisibilitySchema.optional(),
  archived: z.boolean().optional(),
});
export type UserFood = z.infer<typeof userFoodSchema>;

/** Syncable meal slot entity (table `meal_slots`). Unlimited custom slots supported. */
export const mealSlotSchema = z
  .object({
    ...nutritionBase,
    key: z.string().trim().min(1).max(80),
    label: z.string().trim().min(1).max(100),
    position: z.number().int().nonnegative(),
    isDefault: z.boolean(),
    // Diary calendar dates, independent of the device clock and time zone.
    hiddenDates: z.array(z.iso.date()).optional(),
    visibleFrom: z.iso.date().optional(),
    hiddenFrom: z.iso.date().optional(),
    archived: z.boolean().optional(),
    deletedAt: z.iso.datetime().nullable().optional(),
  })
  .refine(
    (slot) =>
      !slot.visibleFrom ||
      !slot.hiddenFrom ||
      slot.visibleFrom <= slot.hiddenFrom,
    {
      path: ['hiddenFrom'],
      message: 'Meal end cannot precede its start',
    },
  );
export type MealSlot = z.infer<typeof mealSlotSchema>;

/** Syncable private daily or per-meal note (table `food_notes`). Never auto-sent to AI. */
export const foodNoteSchema = z.object({
  ...nutritionBase,
  diaryDate: z.iso.date(),
  mealSlotId: z.uuid().nullable().optional(),
  content: z.string().max(2000),
  isPrivate: z.literal(true),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type FoodNote = z.infer<typeof foodNoteSchema>;

/** Syncable food data correction report (table `food_reports`). */
export const foodReportSchema = z.object({
  ...nutritionBase,
  provider: foodProviderIdSchema,
  externalId: z.string().trim().min(1).max(160),
  barcode: z.string().trim().min(4).max(32).optional(),
  foodName: z.string().trim().min(1).max(160),
  reason: foodReportReasonSchema,
  suggestedNutrients: nutrientsSchema.optional(),
  comment: z.string().max(2000).optional(),
  status: foodReportStatusSchema,
});
export type FoodReport = z.infer<typeof foodReportSchema>;

/** Optional structured nutrient summary snapshot helper alongside canonical `DiaryEntry.nutrients`. */
export const foodSnapshotSchema = z.object({
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().min(1).max(120).optional(),
  calories: z.number().finite().nonnegative().optional(),
  protein: z.number().finite().nonnegative().optional(),
  carbs: z.number().finite().nonnegative().optional(),
  fat: z.number().finite().nonnegative().optional(),
  fiberG: nonNegativeOptional,
  sugarG: nonNegativeOptional,
  sodiumMg: nonNegativeOptional,
  sugarAlcoholsG: nonNegativeOptional,
  nutrientValues: nutrientValuesSchema.optional(),
  nutrients: nutrientsSchema.optional(),
});
export type FoodSnapshot = z.infer<typeof foodSnapshotSchema>;

/**
 * Syncable food diary entry (table `food_diary_entries`).
 * All Wave 1 fields are additive and optional for full backward compatibility with v1-v8 rows.
 */
export const diaryEntrySchema = z.object({
  ...nutritionBase,
  diaryDate: z.iso.date(),
  meal: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(160),
  grams: z.number().positive().nullable(),
  source: z.enum(['QUICK_ADD', 'CUSTOM', 'PROVIDER']),
  foodId: z.string().nullable(),
  nutrients: nutrientsSchema,
  loggedAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().nullable(),
  mealSlotId: z.uuid().nullable().optional(),
  servingId: z.string().trim().min(1).max(80).nullable().optional(),
  servings: z.number().finite().positive().nullable().optional(),
  servingDescription: z.string().trim().min(1).max(120).nullable().optional(),
  timestampHidden: z.boolean().optional(),
  note: z.string().max(2000).nullable().optional(),
  foodProvider: foodProviderIdSchema.nullable().optional(),
  foodExternalId: z.string().trim().min(1).max(160).nullable().optional(),
  foodQualityLabel: foodQualityLabelSchema.nullable().optional(),
  foodBarcode: z.string().trim().min(4).max(32).nullable().optional(),
  foodBrand: z.string().trim().min(1).max(120).nullable().optional(),
  foodSnapshot: foodSnapshotSchema.optional(),
});
export type DiaryEntry = z.infer<typeof diaryEntrySchema>;
export type FoodDiaryEntry = DiaryEntry;

/** Local-only `food_cache` record shape (never enqueued in `sync_queue`). */
export const foodCacheEntrySchema = z.object({
  cacheKey: z.string().trim().min(1).max(200),
  provider: foodProviderIdSchema,
  externalId: z.string().trim().min(1).max(160),
  barcode: z.string().trim().min(4).max(32).nullable(),
  name: z.string().trim().min(1).max(160),
  normalizedName: z.string().trim().min(1).max(200),
  brand: z.string().trim().min(1).max(120).nullable(),
  country: z.string().trim().min(2).max(10).nullable(),
  language: z.string().trim().min(2).max(10).nullable(),
  qualityScore: z.number().finite().min(0).max(100),
  qualityLabel: foodQualityLabelSchema,
  payload: canonicalFoodItemSchema,
  lastSyncedAt: z.iso.datetime(),
  providerRevision: z.string().trim().min(1).max(120).nullable(),
  expiresAt: z.iso.datetime(),
});
export type FoodCacheEntry = z.infer<typeof foodCacheEntrySchema>;

/** Local user nutrition preferences stored in `local_settings` (`nutrition-prefs:<ownerId>`). */
export const nutritionPrefsSchema = z.object({
  timestampsEnabled: z.boolean(),
});
export type NutritionPrefs = z.infer<typeof nutritionPrefsSchema>;

/** Local favorite food reference stored in `local_settings` (`food-favorites:<ownerId>`). */
export const foodFavoriteRefSchema = z.object({
  foodId: z.string().trim().min(1).max(160),
  provider: foodProviderIdSchema,
  externalId: z.string().trim().min(1).max(160).optional(),
  name: z.string().trim().min(1).max(160),
  brand: z.string().trim().min(1).max(120).optional(),
  addedAt: z.iso.datetime(),
});
export type FoodFavoriteRef = z.infer<typeof foodFavoriteRefSchema>;
