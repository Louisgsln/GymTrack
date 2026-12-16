import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import {
  assertValidDiaryDate,
  buildFoodSnapshot,
  cloneNutrients,
  scaleNutrients,
  shiftDiaryDate,
} from '../features/nutrition/diaryOperations';
import { normalizeFoodSearchText } from '../features/nutrition/providers/types';
import {
  computeRecipeNutrition,
  sumItemNutrients,
} from '../features/nutrition/recipes';
import { invalidateDailyAggregateTx } from './dailyAggregates';
import { EntityRepository } from '../repositories/entities';
import {
  nutrientsToNutrientValues,
  type DiaryEntry,
  type MealSlot,
  type Nutrients,
} from '../types/nutrition';
import {
  recipeIngredientSchema,
  recipeSchema,
  type Recipe,
  type RecipeIngredient,
} from '../types/nutritionAdvanced';
import {
  getCanonicalIngredientKey,
  localizeIngredientName,
  normalizeIngredientLookupKey,
} from '../data/recipeLibrary';
import {
  mealPlanBudgetLevelSchema,
  mealPlanDaySchema,
  mealPlanIngredientSchema,
  mealPlanMealSchema,
  mealPlanSchema,
  mealPlanStatusSchema,
  pantryItemSchema,
  type GroceryCategory,
  type MealPlan,
  type MealPlanBudgetLevel,
  type MealPlanDay,
  type MealPlanIngredient,
  type MealPlanMeal,
  type MealPlanSourceType,
  type MealPlanStatus,
  type RecipeLibraryItem,
} from '../types/planningPhotos';
import { DomainError } from '../utils/errors';
import {
  filterRecipeLibrary,
  getRecipeLibraryItem,
  normalizeAllergenTag,
  normalizeDietaryTag,
  normalizeMealSlotKey,
} from './recipeLibrary';

const SERVING_STEPS = [
  0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3,
] as const;

const SLOT_LAYOUTS: Record<
  number,
  readonly { slotKey: string; share: number }[]
> = {
  1: [{ slotKey: 'LUNCH', share: 1 }],
  2: [
    { slotKey: 'LUNCH', share: 0.5 },
    { slotKey: 'DINNER', share: 0.5 },
  ],
  3: [
    { slotKey: 'BREAKFAST', share: 0.28 },
    { slotKey: 'LUNCH', share: 0.36 },
    { slotKey: 'DINNER', share: 0.36 },
  ],
  4: [
    { slotKey: 'BREAKFAST', share: 0.25 },
    { slotKey: 'LUNCH', share: 0.33 },
    { slotKey: 'DINNER', share: 0.3 },
    { slotKey: 'SNACKS', share: 0.12 },
  ],
  5: [
    { slotKey: 'BREAKFAST', share: 0.22 },
    { slotKey: 'SNACKS', share: 0.1 },
    { slotKey: 'LUNCH', share: 0.3 },
    { slotKey: 'SNACKS', share: 0.1 },
    { slotKey: 'DINNER', share: 0.28 },
  ],
  6: [
    { slotKey: 'BREAKFAST', share: 0.2 },
    { slotKey: 'SNACKS', share: 0.09 },
    { slotKey: 'LUNCH', share: 0.26 },
    { slotKey: 'SNACKS', share: 0.09 },
    { slotKey: 'DINNER', share: 0.26 },
    { slotKey: 'SNACKS', share: 0.1 },
  ],
};

const SLOT_LABELS: Record<string, string> = {
  BREAKFAST: 'Breakfast',
  LUNCH: 'Lunch',
  DINNER: 'Dinner',
  SNACKS: 'Snacks',
};

const ALLERGEN_KEYWORDS: Record<string, readonly string[]> = {
  gluten: ['wheat', 'oat', 'barley', 'rye', 'pasta', 'bread', 'flour', 'soba'],
  dairy: [
    'milk',
    'yogurt',
    'skyr',
    'cheese',
    'whey',
    'butter',
    'cream',
    'lait',
    'yaourt',
    'fromage',
  ],
  eggs: ['egg', 'oeuf'],
  fish: ['salmon', 'tuna', 'cod', 'saumon', 'thon', 'cabillaud', 'fish'],
  shellfish: ['shrimp', 'prawn', 'crab', 'lobster', 'crevette'],
  soy: ['tofu', 'tempeh', 'edamame', 'soy', 'soja'],
  tree_nuts: ['almond', 'walnut', 'cashew', 'hazelnut', 'pecan', 'pesto'],
  peanuts: ['peanut', 'cacahuete', 'arachide'],
  sesame: ['sesame', 'tahini', 'hummus', 'houmous'],
};

const generateMealPlanInputSchema = z.object({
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
  trainingDates: z.array(z.iso.date()).max(60).optional(),
  trainingDayCalorieDelta: z.number().finite().min(-2000).max(5000).optional(),
  status: mealPlanStatusSchema.optional(),
  includeUserRecipes: z.boolean().optional(),
  locale: z.enum(['fr', 'en']).optional(),
});

const planLogReceiptSchema = z.object({
  entryId: z.uuid(),
  mealId: z.uuid(),
});

export interface GenerateMealPlanInput {
  name: string;
  startDate: string;
  daysCount: number;
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatG: number;
  mealsPerDay: number;
  budgetLevel?: MealPlanBudgetLevel;
  maxPrepMinutes?: number;
  dietaryPreferences?: string[];
  allergensExcluded?: string[];
  trainingDates?: string[];
  trainingDayCalorieDelta?: number;
  status?: MealPlanStatus;
  includeUserRecipes?: boolean;
  locale?: 'fr' | 'en';
}

export interface MealPlanMacroTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  nutrients: Nutrients;
}

export interface MealPlanDayDetails {
  day: MealPlanDay;
  meals: MealPlanMeal[];
  totals: MealPlanMacroTotals;
}

export interface MealPlanDetails {
  plan: MealPlan;
  days: MealPlanDayDetails[];
  totals: MealPlanMacroTotals;
  averageDailyTotals: MealPlanMacroTotals;
}

export interface ListMealPlansOptions {
  includeArchived?: boolean;
  status?: MealPlanStatus;
}

export interface SwapMealPlanMealInput {
  mealId: string;
  replacementRecipeId?: string;
  locale?: 'fr' | 'en';
}

export interface SwapMealPlanMealResult {
  meal: MealPlanMeal;
  day: MealPlanDayDetails;
  plan: MealPlanDetails;
}

export interface AssignRecipeToMealPlanInput {
  planId: string;
  dayId: string;
  slotKey: string;
  recipe: RecipeLibraryItem;
  mealIdToReplace?: string;
  servings?: number;
  locale?: 'fr' | 'en';
}

export interface LogMealFromPlanInput {
  mealId: string;
  diaryDate?: string;
  mealSlotId?: string | null;
  requestId?: string;
}

export interface LogMealFromPlanResult {
  diaryEntry: DiaryEntry;
  meal: MealPlanMeal;
  deduplicated: boolean;
}

interface PlannerCandidate {
  id: string;
  sourceType: MealPlanSourceType;
  sourceId: string;
  title: string;
  prepMinutes?: number;
  totalServings: number;
  mealSlots: string[];
  nutrientsPerServing: Nutrients;
  caloriesPerServing: number;
  proteinPerServing: number;
  carbsPerServing: number;
  fatPerServing: number;
  ingredients: MealPlanIngredient[];
}

export function mealPlanLogReceiptKey(
  ownerId: string,
  requestId: string,
): string {
  return `plan-log:${ownerId}:${requestId}`;
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

async function readSetting(
  tx: SqlConnection,
  key: string,
): Promise<string | null> {
  const row = await tx.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [key],
  );
  return row ? row.value : null;
}

async function upsertSetting(
  tx: SqlConnection,
  key: string,
  value: string,
): Promise<void> {
  await tx.run(
    'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

function roundQuantity(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return rounded > 0 ? rounded : 0.001;
}

function summarizeNutrients(nutrients: Nutrients): MealPlanMacroTotals {
  const values = nutrientsToNutrientValues(nutrients);
  return {
    calories: values.calories ?? 0,
    proteinG: values.proteinG ?? 0,
    carbsG: values.carbsG ?? 0,
    fatG: values.fatG ?? 0,
    ...(values.fiberG !== undefined ? { fiberG: values.fiberG } : {}),
    nutrients,
  };
}

function sumMealTotals(meals: readonly MealPlanMeal[]): MealPlanMacroTotals {
  const active = meals.filter((meal) => !meal.deletedAt);
  const summed = sumItemNutrients(
    active.map((meal) => ({ nutrients: meal.nutrients })),
  );
  return summarizeNutrients(summed);
}

function inferGroceryCategory(foodName: string): GroceryCategory {
  const norm = normalizeFoodSearchText(foodName);
  if (
    /(chicken|turkey|beef|salmon|tuna|cod|shrimp|egg|tofu|tempeh|poulet|dinde|boeuf|saumon|thon|oeuf)/.test(
      norm,
    )
  ) {
    return 'PROTEIN';
  }
  if (/(milk|yogurt|skyr|cheese|whey|lait|yaourt|fromage)/.test(norm)) {
    return 'DAIRY';
  }
  if (
    /(rice|oat|quinoa|pasta|bread|buckwheat|soba|riz|avoine|pates)/.test(norm)
  ) {
    return 'GRAINS';
  }
  if (
    /(spinach|broccoli|tomato|pepper|potato|carrot|cucumber|avocado|banana|apple|berry|berries|mango|asparagus|zucchini|onion|pineapple|epinard|brocoli|tomate|carotte|banane|pomme)/.test(
      norm,
    )
  ) {
    return 'PRODUCE';
  }
  if (/(frozen|edamame|surgele)/.test(norm)) {
    return 'FROZEN';
  }
  if (/(pesto|spice|salt|pepper|sauce|curry|cumin|paprika)/.test(norm)) {
    return 'SPICES_CONDIMENTS';
  }
  if (/(water|juice|coffee|tea|boisson)/.test(norm)) {
    return 'BEVERAGES';
  }
  if (
    /(oil|lentil|chickpea|bean|chia|almond|peanut|honey|hummus|coconut|cocoa|huil|lentill|pois|haricot|miel)/.test(
      norm,
    )
  ) {
    return 'PANTRY_STAPLES';
  }
  return 'OTHER';
}

function recipeLibraryItemToCandidate(
  item: RecipeLibraryItem,
  locale: 'fr' | 'en',
): PlannerCandidate {
  const values = nutrientsToNutrientValues(item.nutrientsPerServing);
  return {
    id: `lib:${item.id}`,
    sourceType: 'RECIPE_LIBRARY',
    sourceId: item.id,
    title: locale === 'fr' ? item.titleFr : item.titleEn,
    prepMinutes: item.prepMinutes,
    totalServings: item.totalServings,
    mealSlots: item.mealSlots.map(normalizeMealSlotKey),
    nutrientsPerServing: cloneNutrients(item.nutrientsPerServing),
    caloriesPerServing: values.calories ?? 0,
    proteinPerServing: values.proteinG ?? 0,
    carbsPerServing: values.carbsG ?? 0,
    fatPerServing: values.fatG ?? 0,
    ingredients: item.ingredients.map((ingredient) => {
      const localizedName = localizeIngredientName(ingredient.name, locale);
      const normalizedName =
        locale === 'fr'
          ? normalizeIngredientLookupKey(localizedName) ||
            ingredient.normalizedName
          : ingredient.normalizedName;
      return mealPlanIngredientSchema.parse({
        name: localizedName,
        normalizedName,
        quantity: ingredient.quantity,
        unit: ingredient.unit,
        category: ingredient.category,
        ...(ingredient.foodId ? { foodId: ingredient.foodId } : {}),
      });
    }),
  };
}

function userRecipeViolatesAllergens(
  recipe: Recipe,
  ingredients: readonly RecipeIngredient[],
  excludedAllergens: ReadonlySet<string>,
): boolean {
  if (excludedAllergens.size === 0) return false;

  const normalizedTags = (recipe.tags ?? []).map(normalizeAllergenTag);
  for (const tag of normalizedTags) {
    if (excludedAllergens.has(tag)) return true;
  }

  const text = normalizeFoodSearchText(
    [recipe.name, ...ingredients.map((item) => item.foodName)].join(' '),
  );
  // Avoid false positive on coconut milk when excluding dairy.
  const sanitizedText = text.replace(/\bcoconut milk\b/g, 'coconut beverage');

  for (const allergen of excludedAllergens) {
    const keywords = ALLERGEN_KEYWORDS[allergen] ?? [allergen];
    for (const keyword of keywords) {
      if (sanitizedText.includes(keyword)) {
        return true;
      }
    }
  }
  return false;
}

function inferUserRecipeSlots(recipe: Recipe): string[] {
  const detected = new Set<string>();
  for (const tag of recipe.tags ?? []) {
    const normalized = normalizeMealSlotKey(tag);
    if (
      normalized === 'BREAKFAST' ||
      normalized === 'LUNCH' ||
      normalized === 'DINNER' ||
      normalized === 'SNACKS'
    ) {
      detected.add(normalized);
    }
  }
  if (detected.size > 0) return [...detected];
  return ['LUNCH', 'DINNER'];
}

function userRecipeToCandidate(
  recipe: Recipe,
  ingredients: readonly RecipeIngredient[],
): PlannerCandidate | null {
  if (ingredients.length === 0) return null;
  const nutrition = computeRecipeNutrition(recipe, ingredients);
  const perServingValues = nutrition.perServingValues;
  const caloriesPerServing = perServingValues.calories ?? 0;
  if (!Number.isFinite(caloriesPerServing) || caloriesPerServing <= 0) {
    return null;
  }

  const mappedIngredients: MealPlanIngredient[] = ingredients.map((item) => {
    const useGrams = item.gramWeight !== undefined && item.gramWeight > 0;
    const quantity = useGrams ? item.gramWeight! : item.servings;
    const normalizedName =
      normalizeFoodSearchText(item.foodName) || item.foodName.toLowerCase();
    return mealPlanIngredientSchema.parse({
      name: item.foodName.slice(0, 160),
      normalizedName: normalizedName.slice(0, 160),
      quantity: roundQuantity(quantity),
      unit: useGrams ? 'g' : 'serving',
      category: inferGroceryCategory(item.foodName),
      ...(item.foodExternalId ? { foodId: item.foodExternalId } : {}),
    });
  });

  return {
    id: `user:${recipe.id}`,
    sourceType: 'USER_RECIPE',
    sourceId: recipe.id,
    title: recipe.name,
    ...(recipe.prepMinutes !== undefined
      ? { prepMinutes: recipe.prepMinutes }
      : {}),
    totalServings: recipe.totalServings,
    mealSlots: inferUserRecipeSlots(recipe),
    nutrientsPerServing: cloneNutrients(nutrition.perServingNutrients),
    caloriesPerServing,
    proteinPerServing: perServingValues.proteinG ?? 0,
    carbsPerServing: perServingValues.carbsG ?? 0,
    fatPerServing: perServingValues.fatG ?? 0,
    ingredients: mappedIngredients,
  };
}

async function loadOwnerRecipes(
  tx: SqlConnection,
  ownerId: string,
): Promise<{ recipe: Recipe; ingredients: RecipeIngredient[] }[]> {
  const [recipeRows, ingredientRows] = await Promise.all([
    tx.all<{ payload: string }>(
      'SELECT payload FROM recipes WHERE owner_id = ? ORDER BY name, rowid',
      [ownerId],
    ),
    tx.all<{ payload: string }>(
      'SELECT payload FROM recipe_ingredients WHERE owner_id = ? ORDER BY position, rowid',
      [ownerId],
    ),
  ]);

  const ingredientsByRecipe = new Map<string, RecipeIngredient[]>();
  for (const row of ingredientRows) {
    const parsed = recipeIngredientSchema.parse(JSON.parse(row.payload));
    if (parsed.deletedAt) continue;
    const bucket = ingredientsByRecipe.get(parsed.recipeId);
    if (bucket) {
      bucket.push(parsed);
    } else {
      ingredientsByRecipe.set(parsed.recipeId, [parsed]);
    }
  }

  const results: { recipe: Recipe; ingredients: RecipeIngredient[] }[] = [];
  for (const row of recipeRows) {
    const recipe = recipeSchema.parse(JSON.parse(row.payload));
    if (recipe.deletedAt || recipe.archived) continue;
    const ingredients = (ingredientsByRecipe.get(recipe.id) ?? []).sort(
      (a, b) =>
        a.position - b.position || a.createdAt.localeCompare(b.createdAt),
    );
    results.push({ recipe, ingredients });
  }
  return results;
}

async function loadEligibleCandidates(
  tx: SqlConnection,
  ownerId: string,
  constraints: {
    budgetLevel?: MealPlanBudgetLevel;
    maxPrepMinutes?: number;
    dietaryPreferences?: readonly string[];
    allergensExcluded?: readonly string[];
    includeUserRecipes: boolean;
    locale: 'fr' | 'en';
  },
): Promise<PlannerCandidate[]> {
  const libraryMatches = filterRecipeLibrary({
    budgetLevel: constraints.budgetLevel,
    maxPrepMinutes: constraints.maxPrepMinutes,
    dietaryPreferences: constraints.dietaryPreferences,
    allergensExcluded: constraints.allergensExcluded,
  });

  const candidates: PlannerCandidate[] = libraryMatches.map((item) =>
    recipeLibraryItemToCandidate(item, constraints.locale),
  );

  if (constraints.includeUserRecipes) {
    const excludedAllergens = new Set(
      (constraints.allergensExcluded ?? [])
        .map(normalizeAllergenTag)
        .filter((tag) => tag.length > 0),
    );
    const requiredDietary = (constraints.dietaryPreferences ?? [])
      .map(normalizeDietaryTag)
      .filter((tag) => tag.length > 0);

    const ownerRecipes = await loadOwnerRecipes(tx, ownerId);
    for (const { recipe, ingredients } of ownerRecipes) {
      if (
        constraints.maxPrepMinutes !== undefined &&
        recipe.prepMinutes !== undefined &&
        recipe.prepMinutes > constraints.maxPrepMinutes
      ) {
        continue;
      }

      if (userRecipeViolatesAllergens(recipe, ingredients, excludedAllergens)) {
        continue;
      }

      if (requiredDietary.length > 0) {
        const tagSet = new Set((recipe.tags ?? []).map(normalizeDietaryTag));
        if (!requiredDietary.every((req) => tagSet.has(req))) {
          continue;
        }
      }

      const candidate = userRecipeToCandidate(recipe, ingredients);
      if (candidate) {
        candidates.push(candidate);
      }
    }
  }

  return candidates.sort((a, b) => a.id.localeCompare(b.id));
}

function scaleCandidateIngredients(
  candidate: PlannerCandidate,
  servings: number,
): MealPlanIngredient[] {
  const factor = servings / candidate.totalServings;
  return candidate.ingredients.map((ingredient) => ({
    ...ingredient,
    quantity: roundQuantity(ingredient.quantity * factor),
  }));
}

function pickBestServingForSlot(
  candidate: PlannerCandidate,
  targetCalories: number,
  targetProteinG: number,
): { servings: number; error: number } {
  let bestServings: number = SERVING_STEPS[0];
  let bestError = Number.POSITIVE_INFINITY;

  const calDenom = Math.max(targetCalories, 1);
  const protDenom = Math.max(targetProteinG, 1);

  for (const step of SERVING_STEPS) {
    const kcal = candidate.caloriesPerServing * step;
    const prot = candidate.proteinPerServing * step;
    const calErr = Math.abs(kcal - targetCalories) / calDenom;
    const protErr =
      targetProteinG > 0 ? Math.abs(prot - targetProteinG) / protDenom : 0;
    const totalError = calErr + 0.35 * protErr;

    if (totalError < bestError - 1e-9) {
      bestError = totalError;
      bestServings = step;
    }
  }

  return { servings: bestServings, error: bestError };
}

function computeDayMacroObjective(
  meals: readonly { candidate: PlannerCandidate; servings: number }[],
  targets: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  },
): number {
  let calories = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;

  for (const item of meals) {
    calories += item.candidate.caloriesPerServing * item.servings;
    proteinG += item.candidate.proteinPerServing * item.servings;
    carbsG += item.candidate.carbsPerServing * item.servings;
    fatG += item.candidate.fatPerServing * item.servings;
  }

  const calErr =
    Math.abs(calories - targets.calories) / Math.max(targets.calories, 1);
  const protErr =
    targets.proteinG > 0
      ? Math.abs(proteinG - targets.proteinG) / Math.max(targets.proteinG, 1)
      : 0;
  const carbErr =
    targets.carbsG > 0
      ? Math.abs(carbsG - targets.carbsG) / Math.max(targets.carbsG, 1)
      : 0;
  const fatErr =
    targets.fatG > 0
      ? Math.abs(fatG - targets.fatG) / Math.max(targets.fatG, 1)
      : 0;

  return calErr + 0.35 * protErr + 0.1 * carbErr + 0.1 * fatErr;
}

function refineDayServings(
  meals: { slotKey: string; candidate: PlannerCandidate; servings: number }[],
  targets: {
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  },
): void {
  for (let pass = 0; pass < 3; pass += 1) {
    let improved = false;
    for (let i = 0; i < meals.length; i += 1) {
      const current = meals[i]!;
      let bestStep = current.servings;
      let bestScore = computeDayMacroObjective(meals, targets);

      for (const step of SERVING_STEPS) {
        if (step === current.servings) continue;
        current.servings = step;
        const score = computeDayMacroObjective(meals, targets);
        if (score < bestScore - 1e-9) {
          bestScore = score;
          bestStep = step;
          improved = true;
        }
      }
      current.servings = bestStep;
    }
    if (!improved) break;
  }
}

async function getLiveMealPlan(
  repo: EntityRepository,
  planId: string,
  tx: SqlConnection,
): Promise<MealPlan> {
  try {
    const plan = await repo.get('meal_plans', planId, tx);
    if (plan.deletedAt) throw new DomainError('MEAL_PLAN_NOT_FOUND');
    return plan;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('MEAL_PLAN_NOT_FOUND');
    }
    throw error;
  }
}

async function getLiveMealPlanMeal(
  repo: EntityRepository,
  mealId: string,
  tx: SqlConnection,
): Promise<MealPlanMeal> {
  try {
    const meal = await repo.get('meal_plan_meals', mealId, tx);
    if (meal.deletedAt) throw new DomainError('MEAL_PLAN_MEAL_NOT_FOUND');
    return meal;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('MEAL_PLAN_MEAL_NOT_FOUND');
    }
    throw error;
  }
}

async function loadPlanDetailsInTx(
  repo: EntityRepository,
  planId: string,
  tx: SqlConnection,
): Promise<MealPlanDetails> {
  const plan = await getLiveMealPlan(repo, planId, tx);
  const [dayRows, mealRows] = await Promise.all([
    tx.all<{ payload: string }>(
      'SELECT payload FROM meal_plan_days WHERE owner_id = ? AND meal_plan_id = ? ORDER BY day_index, rowid',
      [repo.ownerId, plan.id],
    ),
    tx.all<{ payload: string }>(
      'SELECT payload FROM meal_plan_meals WHERE owner_id = ? AND meal_plan_id = ? ORDER BY position, rowid',
      [repo.ownerId, plan.id],
    ),
  ]);

  const activeDays = dayRows
    .map((row) => mealPlanDaySchema.parse(JSON.parse(row.payload)))
    .filter((day) => !day.deletedAt)
    .sort((a, b) => a.dayIndex - b.dayIndex || a.id.localeCompare(b.id));

  const mealsByDay = new Map<string, MealPlanMeal[]>();
  const allActiveMeals: MealPlanMeal[] = [];
  for (const row of mealRows) {
    const meal = mealPlanMealSchema.parse(JSON.parse(row.payload));
    if (meal.deletedAt) continue;
    allActiveMeals.push(meal);
    const bucket = mealsByDay.get(meal.mealPlanDayId);
    if (bucket) {
      bucket.push(meal);
    } else {
      mealsByDay.set(meal.mealPlanDayId, [meal]);
    }
  }

  const days: MealPlanDayDetails[] = activeDays.map((day) => {
    const dayMeals = (mealsByDay.get(day.id) ?? []).sort(
      (a, b) => a.position - b.position || a.id.localeCompare(b.id),
    );
    return {
      day,
      meals: dayMeals,
      totals: sumMealTotals(dayMeals),
    };
  });

  const totals = sumMealTotals(allActiveMeals);
  const divisor = Math.max(days.length, 1);
  const averageNutrients = scaleNutrients(totals.nutrients, 1 / divisor);

  return {
    plan,
    days,
    totals,
    averageDailyTotals: summarizeNutrients(averageNutrients),
  };
}

const HISTORICAL_MEMORY_DAYS = 21;

function diffDiaryDays(laterIso: string, earlierIso: string): number {
  const [y1, m1, d1] = laterIso.split('-').map(Number);
  const [y2, m2, d2] = earlierIso.split('-').map(Number);
  const ms1 = Date.UTC(y1!, m1! - 1, d1!);
  const ms2 = Date.UTC(y2!, m2! - 1, d2!);
  return Math.round((ms1 - ms2) / 86_400_000);
}

/**
 * Load recency-weighted penalties for recipes used in active meal plans during
 * the 2–3 weeks strictly preceding `startDate` so consecutive weekly plans stay
 * varied instead of repeating Week 1 forever (P1-09).
 */
async function loadRecentHistoricalPenalties(
  tx: SqlConnection,
  ownerId: string,
  startDate: string,
): Promise<Map<string, number>> {
  const windowStart = shiftDiaryDate(startDate, -HISTORICAL_MEMORY_DAYS);
  const [planRows, dayRows, mealRows] = await Promise.all([
    tx.all<{ payload: string }>(
      'SELECT payload FROM meal_plans WHERE owner_id = ?',
      [ownerId],
    ),
    tx.all<{ payload: string }>(
      'SELECT payload FROM meal_plan_days WHERE owner_id = ?',
      [ownerId],
    ),
    tx.all<{ payload: string }>(
      'SELECT payload FROM meal_plan_meals WHERE owner_id = ?',
      [ownerId],
    ),
  ]);

  const activePlanIds = new Set<string>();
  for (const row of planRows) {
    const plan = mealPlanSchema.parse(JSON.parse(row.payload));
    if (!plan.deletedAt) {
      activePlanIds.add(plan.id);
    }
  }
  if (activePlanIds.size === 0) return new Map();

  const recentDayDates = new Map<string, string>();
  for (const row of dayRows) {
    const day = mealPlanDaySchema.parse(JSON.parse(row.payload));
    if (
      day.deletedAt ||
      !activePlanIds.has(day.mealPlanId) ||
      day.diaryDate < windowStart ||
      day.diaryDate >= startDate
    ) {
      continue;
    }
    recentDayDates.set(day.id, day.diaryDate);
  }
  if (recentDayDates.size === 0) return new Map();

  const penalties = new Map<string, number>();
  for (const row of mealRows) {
    const meal = mealPlanMealSchema.parse(JSON.parse(row.payload));
    if (meal.deletedAt) continue;
    const diaryDate = recentDayDates.get(meal.mealPlanDayId);
    if (!diaryDate) continue;

    const daysAgo = diffDiaryDays(startDate, diaryDate);
    if (daysAgo <= 0 || daysAgo > HISTORICAL_MEMORY_DAYS) continue;

    const weight = daysAgo <= 7 ? 0.85 : daysAgo <= 14 ? 0.48 : 0.24;
    const candidateKey =
      meal.sourceType === 'USER_RECIPE'
        ? `user:${meal.sourceId}`
        : `lib:${meal.sourceId}`;
    const prev = penalties.get(candidateKey) ?? 0;
    penalties.set(candidateKey, Math.min(3.0, prev + weight));
  }

  return penalties;
}

/**
 * Load canonical ingredient keys currently stocked in `pantry_items` (quantity > 0)
 * so recipes reusing available pantry stock earn a score bonus (P1-09).
 */
async function loadActivePantryCanonicalKeys(
  tx: SqlConnection,
  ownerId: string,
): Promise<Set<string>> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM pantry_items WHERE owner_id = ?',
    [ownerId],
  );
  const keys = new Set<string>();
  for (const row of rows) {
    const item = pantryItemSchema.parse(JSON.parse(row.payload));
    if (item.deletedAt || item.quantity <= 0) continue;
    const byName = getCanonicalIngredientKey(item.name);
    if (byName) keys.add(byName);
    const byNorm = getCanonicalIngredientKey(item.normalizedName);
    if (byNorm) keys.add(byNorm);
  }
  return keys;
}

function computePantryBonus(
  candidate: PlannerCandidate,
  pantryKeys: ReadonlySet<string>,
): number {
  if (pantryKeys.size === 0 || candidate.ingredients.length === 0) {
    return 0;
  }
  const uniqueKeys = new Set<string>();
  for (const ingredient of candidate.ingredients) {
    const key = getCanonicalIngredientKey(ingredient.name);
    if (key) uniqueKeys.add(key);
  }
  if (uniqueKeys.size === 0) return 0;

  let matched = 0;
  for (const key of uniqueKeys) {
    if (pantryKeys.has(key)) matched += 1;
  }
  if (matched === 0) return 0;
  return (matched / uniqueKeys.size) * 0.32;
}

/**
 * Deterministically generate and persist a multi-day meal plan offline (§113–§115).
 * Selects eligible curated and owner recipes, scales servings (`0.5..3.0` in `0.25` steps)
 * to fit daily targets (with training-day calorie bump), penalizes recipes recently used
 * in the prior 2–3 weeks, boosts recipes reusing stocked pantry ingredients, recalculates
 * every meal's nutrients and ingredients proportionally, and writes plan + days + meals atomically.
 */
export async function generateMealPlan(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: GenerateMealPlanInput,
): Promise<MealPlanDetails> {
  assertOwner(repo, ownerId);
  const parsed = generateMealPlanInputSchema.parse(input);
  assertValidDiaryDate(parsed.startDate);
  for (const trainingDate of parsed.trainingDates ?? []) {
    assertValidDiaryDate(trainingDate);
  }

  const locale = parsed.locale ?? 'en';
  const includeUserRecipes = parsed.includeUserRecipes ?? true;
  const trainingDateSet = new Set(parsed.trainingDates ?? []);
  const layout = SLOT_LAYOUTS[parsed.mealsPerDay]!;

  return db.transaction(async (tx) => {
    const [candidates, historicalPenalties, pantryKeys] = await Promise.all([
      loadEligibleCandidates(tx, ownerId, {
        budgetLevel: parsed.budgetLevel,
        maxPrepMinutes: parsed.maxPrepMinutes,
        dietaryPreferences: parsed.dietaryPreferences,
        allergensExcluded: parsed.allergensExcluded,
        includeUserRecipes,
        locale,
      }),
      loadRecentHistoricalPenalties(tx, ownerId, parsed.startDate),
      loadActivePantryCanonicalKeys(tx, ownerId),
    ]);

    if (candidates.length === 0) {
      throw new DomainError('NO_ELIGIBLE_RECIPES');
    }

    const planEntity = mealPlanSchema.parse({
      ...repo.base(),
      name: parsed.name,
      startDate: parsed.startDate,
      daysCount: parsed.daysCount,
      targetCalories: parsed.targetCalories,
      targetProteinG: parsed.targetProteinG,
      targetCarbsG: parsed.targetCarbsG,
      targetFatG: parsed.targetFatG,
      mealsPerDay: parsed.mealsPerDay,
      ...(parsed.budgetLevel !== undefined
        ? { budgetLevel: parsed.budgetLevel }
        : {}),
      ...(parsed.maxPrepMinutes !== undefined
        ? { maxPrepMinutes: parsed.maxPrepMinutes }
        : {}),
      ...(parsed.dietaryPreferences !== undefined
        ? { dietaryPreferences: parsed.dietaryPreferences }
        : {}),
      ...(parsed.allergensExcluded !== undefined
        ? { allergensExcluded: parsed.allergensExcluded }
        : {}),
      status: parsed.status ?? 'ACTIVE',
      deletedAt: null,
    });

    const savedPlan = await repo.save('meal_plans', planEntity, tx);

    const usageCounts = new Map<string, number>();
    let previousDayBySlot = new Map<string, string>();
    const savedDays: MealPlanDayDetails[] = [];

    for (let dayIndex = 0; dayIndex < parsed.daysCount; dayIndex += 1) {
      const diaryDate = shiftDiaryDate(parsed.startDate, dayIndex);
      const isTrainingDay = trainingDateSet.has(diaryDate);
      const trainingBump =
        parsed.trainingDayCalorieDelta !== undefined
          ? parsed.trainingDayCalorieDelta
          : Math.round(parsed.targetCalories * 0.1);
      const dayTargetCalories = isTrainingDay
        ? Math.max(100, Math.min(25000, parsed.targetCalories + trainingBump))
        : parsed.targetCalories;

      const dayEntity = mealPlanDaySchema.parse({
        ...repo.base(),
        mealPlanId: savedPlan.id,
        dayIndex,
        diaryDate,
        isTrainingDay,
        targetCalories: dayTargetCalories,
        deletedAt: null,
      });
      const savedDay = await repo.save('meal_plan_days', dayEntity, tx);

      const usedToday = new Set<string>();
      const currentDayBySlot = new Map<string, string>();
      const plannedMeals: {
        slotKey: string;
        candidate: PlannerCandidate;
        servings: number;
      }[] = [];

      let remainingCalories = dayTargetCalories;
      let remainingProtein = parsed.targetProteinG;
      let remainingShare = 1;

      for (let slotIndex = 0; slotIndex < layout.length; slotIndex += 1) {
        const slot = layout[slotIndex]!;
        const slotPool = candidates.filter((cand) =>
          cand.mealSlots.includes(slot.slotKey),
        );
        const pool = slotPool.length > 0 ? slotPool : candidates;

        const shareRatio =
          remainingShare > 0 ? Math.min(1, slot.share / remainingShare) : 1;
        const slotTargetCalories = Math.max(80, remainingCalories * shareRatio);
        const slotTargetProtein = Math.max(0, remainingProtein * shareRatio);

        let chosenCandidate = pool[0]!;
        let chosenServings = 1;
        let bestScore = Number.POSITIVE_INFINITY;

        for (const candidate of pool) {
          const { servings, error } = pickBestServingForSlot(
            candidate,
            slotTargetCalories,
            slotTargetProtein,
          );
          const sameDayPenalty = usedToday.has(candidate.id) ? 0.85 : 0;
          const prevSlotPenalty =
            previousDayBySlot.get(`${slot.slotKey}:${slotIndex}`) ===
            candidate.id
              ? 0.45
              : 0;
          const repeatPenalty = (usageCounts.get(candidate.id) ?? 0) * 0.22;
          const historyPenalty = historicalPenalties.get(candidate.id) ?? 0;
          const pantryBonus = computePantryBonus(candidate, pantryKeys);
          const score =
            error +
            sameDayPenalty +
            prevSlotPenalty +
            repeatPenalty +
            historyPenalty -
            pantryBonus;

          if (
            score < bestScore - 1e-9 ||
            (Math.abs(score - bestScore) <= 1e-9 &&
              candidate.id.localeCompare(chosenCandidate.id) < 0)
          ) {
            bestScore = score;
            chosenCandidate = candidate;
            chosenServings = servings;
          }
        }

        usedToday.add(chosenCandidate.id);
        currentDayBySlot.set(
          `${slot.slotKey}:${slotIndex}`,
          chosenCandidate.id,
        );
        usageCounts.set(
          chosenCandidate.id,
          (usageCounts.get(chosenCandidate.id) ?? 0) + 1,
        );

        remainingCalories = Math.max(
          0,
          remainingCalories -
            chosenCandidate.caloriesPerServing * chosenServings,
        );
        remainingProtein = Math.max(
          0,
          remainingProtein - chosenCandidate.proteinPerServing * chosenServings,
        );
        remainingShare = Math.max(0, remainingShare - slot.share);

        plannedMeals.push({
          slotKey: slot.slotKey,
          candidate: chosenCandidate,
          servings: chosenServings,
        });
      }

      refineDayServings(plannedMeals, {
        calories: dayTargetCalories,
        proteinG: parsed.targetProteinG,
        carbsG: parsed.targetCarbsG,
        fatG: parsed.targetFatG,
      });

      const savedMeals: MealPlanMeal[] = [];
      for (let pos = 0; pos < plannedMeals.length; pos += 1) {
        const planned = plannedMeals[pos]!;
        const scaledNutrients = scaleNutrients(
          planned.candidate.nutrientsPerServing,
          planned.servings,
        );
        const scaledIngredients = scaleCandidateIngredients(
          planned.candidate,
          planned.servings,
        );

        const mealEntity = mealPlanMealSchema.parse({
          ...repo.base(),
          mealPlanDayId: savedDay.id,
          mealPlanId: savedPlan.id,
          position: pos,
          slotKey: planned.slotKey,
          title: planned.candidate.title,
          sourceType: planned.candidate.sourceType,
          sourceId: planned.candidate.sourceId,
          servings: planned.servings,
          ...(planned.candidate.prepMinutes !== undefined
            ? { prepMinutes: planned.candidate.prepMinutes }
            : {}),
          nutrients: scaledNutrients,
          ingredients: scaledIngredients,
          loggedDiaryEntryId: null,
          loggedAt: null,
          deletedAt: null,
        });

        savedMeals.push(await repo.save('meal_plan_meals', mealEntity, tx));
      }

      previousDayBySlot = currentDayBySlot;
      savedDays.push({
        day: savedDay,
        meals: savedMeals,
        totals: sumMealTotals(savedMeals),
      });
    }

    const allMeals = savedDays.flatMap((entry) => entry.meals);
    const totals = sumMealTotals(allMeals);
    const averageNutrients = scaleNutrients(
      totals.nutrients,
      1 / Math.max(savedDays.length, 1),
    );

    return {
      plan: savedPlan,
      days: savedDays,
      totals,
      averageDailyTotals: summarizeNutrients(averageNutrients),
    };
  });
}

/** List active meal plans for an owner, ordered by startDate descending then createdAt descending. */
export async function listMealPlans(
  repo: EntityRepository,
  ownerId: string,
  options: ListMealPlansOptions = {},
): Promise<MealPlan[]> {
  assertOwner(repo, ownerId);
  const all = await repo.list('meal_plans');
  return all
    .filter((plan) => {
      if (plan.deletedAt) return false;
      if (options.status !== undefined) {
        return plan.status === options.status;
      }
      if (!options.includeArchived && plan.status === 'ARCHIVED') {
        return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        b.startDate.localeCompare(a.startDate) ||
        b.createdAt.localeCompare(a.createdAt) ||
        a.id.localeCompare(b.id),
    );
}

/** Load a meal plan with all ordered days, ordered meals, and recalculated daily/plan totals. */
export async function getMealPlanDetails(
  repo: EntityRepository,
  ownerId: string,
  planId: string,
): Promise<MealPlanDetails> {
  assertOwner(repo, ownerId);
  return loadPlanDetailsInTx(repo, planId, repo.db);
}

/** Soft-delete a meal plan and all its days and meals atomically while keeping diary entries intact. */
export async function deleteMealPlan(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  planId: string,
): Promise<MealPlan> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const plan = await getLiveMealPlan(repo, planId, tx);
    const details = await loadPlanDetailsInTx(repo, plan.id, tx);
    const deletedAt = repo.runtime.now();

    for (const dayEntry of details.days) {
      for (const meal of dayEntry.meals) {
        await repo.save('meal_plan_meals', { ...meal, deletedAt }, tx);
      }
      await repo.save('meal_plan_days', { ...dayEntry.day, deletedAt }, tx);
    }

    return repo.save('meal_plans', { ...plan, deletedAt }, tx);
  });
}

/**
 * Swap a single planned meal slot to another eligible recipe (auto-selecting the next
 * best match if `replacementRecipeId` is omitted), rescaling servings and recalculating
 * nutrients and ingredients atomically (§116).
 */
export async function swapMealPlanMeal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: SwapMealPlanMealInput,
): Promise<SwapMealPlanMealResult> {
  assertOwner(repo, ownerId);
  const locale = input.locale ?? 'en';

  return db.transaction(async (tx) => {
    const existingMeal = await getLiveMealPlanMeal(repo, input.mealId, tx);
    const plan = await getLiveMealPlan(repo, existingMeal.mealPlanId, tx);
    const detailsBefore = await loadPlanDetailsInTx(repo, plan.id, tx);
    const dayEntry = detailsBefore.days.find(
      (entry) => entry.day.id === existingMeal.mealPlanDayId,
    );
    if (!dayEntry) {
      throw new DomainError('MEAL_PLAN_NOT_FOUND');
    }

    const candidates = await loadEligibleCandidates(tx, ownerId, {
      budgetLevel: plan.budgetLevel,
      maxPrepMinutes: plan.maxPrepMinutes,
      dietaryPreferences: plan.dietaryPreferences,
      allergensExcluded: plan.allergensExcluded,
      includeUserRecipes: true,
      locale,
    });

    const originalValues = nutrientsToNutrientValues(existingMeal.nutrients);
    const targetCalories =
      originalValues.calories && originalValues.calories > 0
        ? originalValues.calories
        : (dayEntry.day.targetCalories ?? plan.targetCalories) /
          Math.max(plan.mealsPerDay, 1);
    const targetProteinG =
      originalValues.proteinG !== undefined
        ? originalValues.proteinG
        : plan.targetProteinG / Math.max(plan.mealsPerDay, 1);

    let chosenCandidate: PlannerCandidate | undefined;
    let chosenServings = 1;

    if (input.replacementRecipeId !== undefined) {
      const requestedId = input.replacementRecipeId.trim();
      chosenCandidate = candidates.find(
        (cand) => cand.sourceId === requestedId || cand.id === requestedId,
      );
      if (!chosenCandidate) {
        const existsInLibrary = getRecipeLibraryItem(requestedId) !== null;
        let existsInOwnerRecipes = false;
        if (!existsInLibrary) {
          const ownerRecipes = await loadOwnerRecipes(tx, ownerId);
          existsInOwnerRecipes = ownerRecipes.some(
            ({ recipe }) => recipe.id === requestedId,
          );
        }
        if (existsInLibrary || existsInOwnerRecipes) {
          throw new DomainError('NO_ELIGIBLE_RECIPES');
        }
        throw new DomainError('RECIPE_NOT_FOUND');
      }
      chosenServings = pickBestServingForSlot(
        chosenCandidate,
        targetCalories,
        targetProteinG,
      ).servings;
    } else {
      const alternatives = candidates.filter(
        (cand) => cand.sourceId !== existingMeal.sourceId,
      );
      if (alternatives.length === 0) {
        throw new DomainError('NO_ELIGIBLE_RECIPES');
      }

      const normalizedSlot = normalizeMealSlotKey(existingMeal.slotKey);
      const slotMatches = alternatives.filter((cand) =>
        cand.mealSlots.includes(normalizedSlot),
      );
      const pool = slotMatches.length > 0 ? slotMatches : alternatives;
      const otherDaySourceIds = new Set(
        dayEntry.meals
          .filter((meal) => meal.id !== existingMeal.id)
          .map((meal) => meal.sourceId),
      );

      let bestScore = Number.POSITIVE_INFINITY;
      for (const candidate of pool) {
        const { servings, error } = pickBestServingForSlot(
          candidate,
          targetCalories,
          targetProteinG,
        );
        const duplicatePenalty = otherDaySourceIds.has(candidate.sourceId)
          ? 0.5
          : 0;
        const score = error + duplicatePenalty;
        if (
          score < bestScore - 1e-9 ||
          (Math.abs(score - bestScore) <= 1e-9 &&
            chosenCandidate &&
            candidate.id.localeCompare(chosenCandidate.id) < 0)
        ) {
          bestScore = score;
          chosenCandidate = candidate;
          chosenServings = servings;
        }
      }
    }

    if (!chosenCandidate) {
      throw new DomainError('NO_ELIGIBLE_RECIPES');
    }

    const scaledNutrients = scaleNutrients(
      chosenCandidate.nutrientsPerServing,
      chosenServings,
    );
    const scaledIngredients = scaleCandidateIngredients(
      chosenCandidate,
      chosenServings,
    );

    const updatedMeal = await repo.save(
      'meal_plan_meals',
      mealPlanMealSchema.parse({
        ...existingMeal,
        title: chosenCandidate.title,
        sourceType: chosenCandidate.sourceType,
        sourceId: chosenCandidate.sourceId,
        servings: chosenServings,
        ...(chosenCandidate.prepMinutes !== undefined
          ? { prepMinutes: chosenCandidate.prepMinutes }
          : { prepMinutes: undefined }),
        nutrients: scaledNutrients,
        ingredients: scaledIngredients,
        loggedDiaryEntryId: null,
        loggedAt: null,
      }),
      tx,
    );

    const updatedPlan = await loadPlanDetailsInTx(repo, plan.id, tx);
    const updatedDay = updatedPlan.days.find(
      (entry) => entry.day.id === updatedMeal.mealPlanDayId,
    )!;

    return {
      meal: updatedMeal,
      day: updatedDay,
      plan: updatedPlan,
    };
  });
}

/**
 * Insert or replace a curated/external recipe into a specific day & slot of an
 * active meal plan, rescaling servings and recalculating nutrients/ingredients
 * atomically (P1-09: real `handleUseRecipeInPlan` action).
 */
export async function assignRecipeToMealPlanSlot(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: AssignRecipeToMealPlanInput,
): Promise<SwapMealPlanMealResult> {
  assertOwner(repo, ownerId);
  const locale = input.locale ?? 'fr';

  return db.transaction(async (tx) => {
    const plan = await getLiveMealPlan(repo, input.planId, tx);
    const detailsBefore = await loadPlanDetailsInTx(repo, plan.id, tx);
    const dayEntry = detailsBefore.days.find(
      (entry) => entry.day.id === input.dayId,
    );
    if (!dayEntry) {
      throw new DomainError('MEAL_PLAN_NOT_FOUND');
    }

    const normalizedSlot = normalizeMealSlotKey(input.slotKey) || 'LUNCH';
    const candidate = recipeLibraryItemToCandidate(input.recipe, locale);

    const existingMeal =
      (input.mealIdToReplace
        ? dayEntry.meals.find((meal) => meal.id === input.mealIdToReplace)
        : undefined) ??
      dayEntry.meals.find(
        (meal) => normalizeMealSlotKey(meal.slotKey) === normalizedSlot,
      );

    let chosenServings = input.servings;
    if (
      chosenServings === undefined ||
      !Number.isFinite(chosenServings) ||
      chosenServings <= 0
    ) {
      const existingValues = existingMeal
        ? nutrientsToNutrientValues(existingMeal.nutrients)
        : undefined;
      const targetCalories =
        existingValues?.calories && existingValues.calories > 0
          ? existingValues.calories
          : (dayEntry.day.targetCalories ?? plan.targetCalories) /
            Math.max(plan.mealsPerDay, 1);
      const targetProteinG =
        existingValues?.proteinG !== undefined
          ? existingValues.proteinG
          : plan.targetProteinG / Math.max(plan.mealsPerDay, 1);
      chosenServings = pickBestServingForSlot(
        candidate,
        targetCalories,
        targetProteinG,
      ).servings;
    }

    const scaledNutrients = scaleNutrients(
      candidate.nutrientsPerServing,
      chosenServings,
    );
    const scaledIngredients = scaleCandidateIngredients(
      candidate,
      chosenServings,
    );

    const savedMeal = existingMeal
      ? await repo.save(
          'meal_plan_meals',
          mealPlanMealSchema.parse({
            ...existingMeal,
            slotKey: normalizedSlot,
            title: candidate.title,
            sourceType: candidate.sourceType,
            sourceId: candidate.sourceId,
            servings: chosenServings,
            ...(candidate.prepMinutes !== undefined
              ? { prepMinutes: candidate.prepMinutes }
              : { prepMinutes: undefined }),
            nutrients: scaledNutrients,
            ingredients: scaledIngredients,
            loggedDiaryEntryId: null,
            loggedAt: null,
          }),
          tx,
        )
      : await repo.save(
          'meal_plan_meals',
          mealPlanMealSchema.parse({
            ...repo.base(),
            mealPlanDayId: dayEntry.day.id,
            mealPlanId: plan.id,
            position: dayEntry.meals.length,
            slotKey: normalizedSlot,
            title: candidate.title,
            sourceType: candidate.sourceType,
            sourceId: candidate.sourceId,
            servings: chosenServings,
            ...(candidate.prepMinutes !== undefined
              ? { prepMinutes: candidate.prepMinutes }
              : {}),
            nutrients: scaledNutrients,
            ingredients: scaledIngredients,
            loggedDiaryEntryId: null,
            loggedAt: null,
            deletedAt: null,
          }),
          tx,
        );

    const updatedPlan = await loadPlanDetailsInTx(repo, plan.id, tx);
    const updatedDay = updatedPlan.days.find(
      (entry) => entry.day.id === dayEntry.day.id,
    )!;

    return {
      meal: savedMeal,
      day: updatedDay,
      plan: updatedPlan,
    };
  });
}

async function resolveMealSlotForLog(
  repo: EntityRepository,
  mealSlotId: string | null | undefined,
  slotKey: string,
  tx: SqlConnection,
): Promise<MealSlot | null> {
  if (mealSlotId !== undefined && mealSlotId !== null) {
    try {
      const slot = await repo.get('meal_slots', mealSlotId, tx);
      if (slot.deletedAt) throw new DomainError('MEAL_SLOT_NOT_FOUND');
      return slot;
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') {
        throw new DomainError('MEAL_SLOT_NOT_FOUND');
      }
      throw error;
    }
  }

  const normalizedKey = normalizeMealSlotKey(slotKey);
  const allSlots = await repo.list('meal_slots', tx);
  return (
    allSlots.find(
      (slot) =>
        !slot.deletedAt &&
        !slot.archived &&
        normalizeMealSlotKey(slot.key) === normalizedKey,
    ) ?? null
  );
}

/**
 * Atomically log a planned meal into `food_diary_entries` as an immutable snapshot
 * (`nutrients` + `foodSnapshot`) and mark `loggedDiaryEntryId` + `loggedAt` on the
 * planned meal, guarded by idempotency receipt `plan-log:<ownerId>:<requestId>` (§117).
 */
export async function logMealFromPlan(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogMealFromPlanInput,
): Promise<LogMealFromPlanResult> {
  assertOwner(repo, ownerId);
  if (input.diaryDate !== undefined) {
    assertValidDiaryDate(input.diaryDate);
  }
  const receiptKey = input.requestId?.trim()
    ? mealPlanLogReceiptKey(ownerId, input.requestId.trim())
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existingReceipt = await readSetting(tx, receiptKey);
      if (existingReceipt) {
        const parsed = planLogReceiptSchema.parse(JSON.parse(existingReceipt));
        const [diaryEntry, meal] = await Promise.all([
          repo.get('food_diary_entries', parsed.entryId, tx),
          repo.get('meal_plan_meals', parsed.mealId, tx),
        ]);
        return { diaryEntry, meal, deduplicated: true };
      }
    }

    const meal = await getLiveMealPlanMeal(repo, input.mealId, tx);
    let day: MealPlanDay;
    try {
      day = await repo.get('meal_plan_days', meal.mealPlanDayId, tx);
      if (day.deletedAt) throw new DomainError('MEAL_PLAN_NOT_FOUND');
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') {
        throw new DomainError('MEAL_PLAN_NOT_FOUND');
      }
      throw error;
    }

    const resolvedDiaryDate = input.diaryDate ?? day.diaryDate;
    assertValidDiaryDate(resolvedDiaryDate);

    const slot = await resolveMealSlotForLog(
      repo,
      input.mealSlotId,
      meal.slotKey,
      tx,
    );
    const resolvedMealName =
      slot?.label ??
      SLOT_LABELS[normalizeMealSlotKey(meal.slotKey)] ??
      meal.slotKey.slice(0, 100);

    const clonedNutrients = cloneNutrients(meal.nutrients);
    const entryName = meal.title.slice(0, 160);
    const immutableSnapshot = buildFoodSnapshot(
      entryName,
      clonedNutrients,
      null,
    );
    const servingDescription = (
      meal.servings === 1 ? '1 serving' : `${meal.servings} servings`
    ).slice(0, 120);
    const base = repo.base();

    const isUserRecipe = meal.sourceType === 'USER_RECIPE';
    const savedEntry = await repo.save(
      'food_diary_entries',
      {
        ...base,
        diaryDate: resolvedDiaryDate,
        meal: resolvedMealName,
        name: entryName,
        grams: null,
        source: isUserRecipe ? 'CUSTOM' : 'PROVIDER',
        foodId: meal.sourceId,
        nutrients: clonedNutrients,
        loggedAt: base.createdAt,
        deletedAt: null,
        mealSlotId: slot ? slot.id : null,
        servingId: 'meal-plan-serving',
        servings: meal.servings,
        servingDescription,
        note: null,
        foodProvider: isUserRecipe ? 'CUSTOM' : 'INTERNAL',
        foodExternalId: meal.sourceId,
        foodQualityLabel: isUserRecipe ? 'PERSONAL' : 'VERIFIED',
        foodBarcode: null,
        foodBrand: null,
        foodSnapshot: immutableSnapshot,
      },
      tx,
    );

    const updatedMeal = await repo.save(
      'meal_plan_meals',
      mealPlanMealSchema.parse({
        ...meal,
        loggedDiaryEntryId: savedEntry.id,
        loggedAt: savedEntry.loggedAt,
      }),
      tx,
    );

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({ entryId: savedEntry.id, mealId: updatedMeal.id }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, resolvedDiaryDate);
    return {
      diaryEntry: savedEntry,
      meal: updatedMeal,
      deduplicated: false,
    };
  });
}
