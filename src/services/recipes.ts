import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import { EntityRepository } from '../repositories/entities';
import type {
  DiaryEntry,
  FoodProviderId,
  FoodSnapshot,
  MealSlot,
  Nutrients,
} from '../types/nutrition';
import {
  recipeIngredientSchema,
  recipeSchema,
  type Recipe,
  type RecipeIngredient,
  type RecipeSourceType,
} from '../types/nutritionAdvanced';
import { DomainError } from '../utils/errors';
import {
  assertValidDiaryDate,
  buildFoodSnapshot,
  cloneFoodSnapshot,
  cloneNutrients,
  scaleNutrients,
} from '../features/nutrition/diaryOperations';
import { normalizeFoodSearchText } from '../features/nutrition/providers/types';
import {
  computeRecipeNutrition,
  parseBulkIngredientLines,
  type ParsedIngredientProposal,
  type RecipeNutritionSummary,
} from '../features/nutrition/recipes';
import { invalidateDailyAggregateTx } from './dailyAggregates';
import type { FoodCatalogService } from './foodCatalog';
import { nutritionOpReceiptKey } from './nutritionDiary';

const mealNameSchema = z.string().trim().min(1).max(100);
const noteContentSchema = z.string().max(2000);

const singleReceiptSchema = z.object({
  kind: z.literal('single'),
  entryId: z.uuid(),
});

export interface RecipeIngredientDraft {
  position?: number;
  rawText?: string;
  foodProvider?: FoodProviderId;
  foodExternalId?: string;
  foodBarcode?: string;
  foodName: string;
  foodBrand?: string;
  servingId?: string;
  servingDescription: string;
  servings: number;
  gramWeight?: number;
  nutrients: Nutrients;
  foodSnapshot?: FoodSnapshot;
}

export interface CreateRecipeInput {
  name: string;
  description?: string;
  totalServings: number;
  totalYieldGrams?: number;
  prepMinutes?: number;
  cookMinutes?: number;
  instructions?: string[];
  sourceUrl?: string;
  sourceType?: RecipeSourceType;
  tags?: string[];
  ingredients: readonly RecipeIngredientDraft[];
}

export interface UpdateRecipePatch {
  name?: string;
  description?: string | null;
  totalServings?: number;
  totalYieldGrams?: number | null;
  prepMinutes?: number | null;
  cookMinutes?: number | null;
  instructions?: string[];
  sourceUrl?: string | null;
  tags?: string[];
  archived?: boolean;
  ingredients?: readonly RecipeIngredientDraft[];
}

export interface RecipeWithDetails {
  recipe: Recipe;
  ingredients: RecipeIngredient[];
  nutrition: RecipeNutritionSummary;
}

export interface LogRecipeServingInput {
  recipeId: string;
  servings: number;
  diaryDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  note?: string | null;
  timestampHidden?: boolean;
  requestId?: string;
}

export interface ConfirmedImportedRecipeInput extends CreateRecipeInput {
  confirmed: boolean;
  sourceType: Exclude<RecipeSourceType, 'MANUAL'>;
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function assertPositiveFinite(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new DomainError('INVALID_SERVING');
  }
  return value;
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

async function resolveActiveMealSlot(
  repo: EntityRepository,
  slotId: string | null | undefined,
  tx: SqlConnection,
): Promise<MealSlot | null> {
  if (!slotId) return null;
  try {
    const slot = await repo.get('meal_slots', slotId, tx);
    if (slot.deletedAt) throw new DomainError('MEAL_SLOT_NOT_FOUND');
    return slot;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('MEAL_SLOT_NOT_FOUND');
    }
    throw error;
  }
}

async function getLiveRecipe(
  repo: EntityRepository,
  recipeId: string,
  tx: SqlConnection,
): Promise<Recipe> {
  try {
    const recipe = await repo.get('recipes', recipeId, tx);
    if (recipe.deletedAt) throw new DomainError('RECIPE_NOT_FOUND');
    return recipe;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('RECIPE_NOT_FOUND');
    }
    throw error;
  }
}

async function queryActiveRecipeIngredients(
  repo: EntityRepository,
  recipeId: string,
  tx: SqlConnection,
): Promise<RecipeIngredient[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM recipe_ingredients WHERE owner_id = ? AND recipe_id = ? ORDER BY position, rowid',
    [repo.ownerId, recipeId],
  );
  return rows
    .map((row) => recipeIngredientSchema.parse(JSON.parse(row.payload)))
    .filter((item) => !item.deletedAt)
    .sort(
      (a, b) =>
        a.position - b.position || a.createdAt.localeCompare(b.createdAt),
    );
}

function buildRecipeIngredientEntity(
  repo: EntityRepository,
  recipeId: string,
  draft: RecipeIngredientDraft,
  index: number,
): RecipeIngredient {
  assertPositiveFinite(draft.servings);
  if (draft.gramWeight !== undefined) {
    assertPositiveFinite(draft.gramWeight);
  }
  const clonedNutrients = cloneNutrients(draft.nutrients);
  const snapshot =
    cloneFoodSnapshot(draft.foodSnapshot) ??
    buildFoodSnapshot(draft.foodName, clonedNutrients, draft.foodBrand ?? null);

  return recipeIngredientSchema.parse({
    ...repo.base(),
    recipeId,
    position: draft.position ?? index,
    ...(draft.rawText ? { rawText: draft.rawText } : {}),
    foodProvider: draft.foodProvider ?? 'CUSTOM',
    ...(draft.foodExternalId ? { foodExternalId: draft.foodExternalId } : {}),
    ...(draft.foodBarcode ? { foodBarcode: draft.foodBarcode } : {}),
    foodName: draft.foodName,
    ...(draft.foodBrand ? { foodBrand: draft.foodBrand } : {}),
    ...(draft.servingId ? { servingId: draft.servingId } : {}),
    servingDescription: draft.servingDescription,
    servings: draft.servings,
    ...(draft.gramWeight !== undefined ? { gramWeight: draft.gramWeight } : {}),
    nutrients: clonedNutrients,
    foodSnapshot: snapshot,
    deletedAt: null,
  });
}

function buildRecipeDetails(
  recipe: Recipe,
  ingredients: RecipeIngredient[],
): RecipeWithDetails {
  return {
    recipe,
    ingredients,
    nutrition: computeRecipeNutrition(recipe, ingredients),
  };
}

/** Create a recipe and its ingredients atomically (§71). */
export async function createRecipe(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CreateRecipeInput,
): Promise<RecipeWithDetails> {
  assertOwner(repo, ownerId);
  assertPositiveFinite(input.totalServings);
  if (input.totalYieldGrams !== undefined) {
    assertPositiveFinite(input.totalYieldGrams);
  }
  if (!input.ingredients || input.ingredients.length === 0) {
    throw new DomainError('EMPTY_RECIPE_INGREDIENTS');
  }
  for (const ingredient of input.ingredients) {
    assertPositiveFinite(ingredient.servings);
  }

  return db.transaction(async (tx) => {
    const recipeEntity = recipeSchema.parse({
      ...repo.base(),
      name: input.name,
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      totalServings: input.totalServings,
      ...(input.totalYieldGrams !== undefined
        ? { totalYieldGrams: input.totalYieldGrams }
        : {}),
      ...(input.prepMinutes !== undefined
        ? { prepMinutes: input.prepMinutes }
        : {}),
      ...(input.cookMinutes !== undefined
        ? { cookMinutes: input.cookMinutes }
        : {}),
      ...(input.instructions !== undefined
        ? { instructions: input.instructions }
        : {}),
      ...(input.sourceUrl !== undefined ? { sourceUrl: input.sourceUrl } : {}),
      sourceType: input.sourceType ?? 'MANUAL',
      ...(input.tags ? { tags: input.tags } : {}),
      archived: false,
      deletedAt: null,
    });

    const savedRecipe = await repo.save('recipes', recipeEntity, tx);
    const savedIngredients: RecipeIngredient[] = [];
    for (let i = 0; i < input.ingredients.length; i += 1) {
      const ingredientEntity = buildRecipeIngredientEntity(
        repo,
        savedRecipe.id,
        input.ingredients[i]!,
        i,
      );
      savedIngredients.push(
        await repo.save('recipe_ingredients', ingredientEntity, tx),
      );
    }

    return buildRecipeDetails(savedRecipe, savedIngredients);
  });
}

/** Update a recipe and/or its ingredients atomically without mutating past diary entries (§71–§72). */
export async function updateRecipe(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  recipeId: string,
  patch: UpdateRecipePatch,
): Promise<RecipeWithDetails> {
  assertOwner(repo, ownerId);
  if (patch.totalServings !== undefined) {
    assertPositiveFinite(patch.totalServings);
  }
  if (patch.totalYieldGrams !== undefined && patch.totalYieldGrams !== null) {
    assertPositiveFinite(patch.totalYieldGrams);
  }
  if (patch.ingredients !== undefined) {
    if (patch.ingredients.length === 0) {
      throw new DomainError('EMPTY_RECIPE_INGREDIENTS');
    }
    for (const ingredient of patch.ingredients) {
      assertPositiveFinite(ingredient.servings);
    }
  }

  return db.transaction(async (tx) => {
    const existing = await getLiveRecipe(repo, recipeId, tx);

    const updatedRecipe = await repo.save(
      'recipes',
      recipeSchema.parse({
        ...existing,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined
          ? patch.description === null
            ? { description: undefined }
            : { description: patch.description }
          : {}),
        ...(patch.totalServings !== undefined
          ? { totalServings: patch.totalServings }
          : {}),
        ...(patch.totalYieldGrams !== undefined
          ? patch.totalYieldGrams === null
            ? { totalYieldGrams: undefined }
            : { totalYieldGrams: patch.totalYieldGrams }
          : {}),
        ...(patch.prepMinutes !== undefined
          ? patch.prepMinutes === null
            ? { prepMinutes: undefined }
            : { prepMinutes: patch.prepMinutes }
          : {}),
        ...(patch.cookMinutes !== undefined
          ? patch.cookMinutes === null
            ? { cookMinutes: undefined }
            : { cookMinutes: patch.cookMinutes }
          : {}),
        ...(patch.instructions !== undefined
          ? { instructions: patch.instructions }
          : {}),
        ...(patch.sourceUrl !== undefined
          ? patch.sourceUrl === null
            ? { sourceUrl: undefined }
            : { sourceUrl: patch.sourceUrl }
          : {}),
        ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
        ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
      }),
      tx,
    );

    let activeIngredients: RecipeIngredient[];
    if (patch.ingredients !== undefined) {
      const previous = await queryActiveRecipeIngredients(repo, recipeId, tx);
      const deletedAt = repo.runtime.now();
      for (const prev of previous) {
        await repo.save('recipe_ingredients', { ...prev, deletedAt }, tx);
      }

      activeIngredients = [];
      for (let i = 0; i < patch.ingredients.length; i += 1) {
        const entity = buildRecipeIngredientEntity(
          repo,
          recipeId,
          patch.ingredients[i]!,
          i,
        );
        activeIngredients.push(
          await repo.save('recipe_ingredients', entity, tx),
        );
      }
    } else {
      activeIngredients = await queryActiveRecipeIngredients(
        repo,
        recipeId,
        tx,
      );
    }

    return buildRecipeDetails(updatedRecipe, activeIngredients);
  });
}

/** Soft-delete a recipe and its ingredients atomically while keeping logged diary entries intact (§71). */
export async function deleteRecipe(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  recipeId: string,
): Promise<Recipe> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const existing = await getLiveRecipe(repo, recipeId, tx);
    const activeIngredients = await queryActiveRecipeIngredients(
      repo,
      recipeId,
      tx,
    );
    const deletedAt = repo.runtime.now();

    for (const ingredient of activeIngredients) {
      await repo.save('recipe_ingredients', { ...ingredient, deletedAt }, tx);
    }

    return repo.save('recipes', { ...existing, deletedAt }, tx);
  });
}

/** List active recipes with ingredients and computed total/per-serving/per-100g nutrition (§71–§72). */
export async function listRecipes(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: { includeArchived?: boolean; search?: string } = {},
): Promise<RecipeWithDetails[]> {
  assertOwner(repo, ownerId);

  const [recipeRows, ingredientRows] = await Promise.all([
    db.all<{ payload: string }>(
      'SELECT payload FROM recipes WHERE owner_id = ? ORDER BY name, rowid',
      [ownerId],
    ),
    db.all<{ payload: string }>(
      'SELECT payload FROM recipe_ingredients WHERE owner_id = ? ORDER BY position, rowid',
      [ownerId],
    ),
  ]);

  const normalizedQuery = options.search
    ? normalizeFoodSearchText(options.search)
    : '';

  const ingredientsByRecipe = new Map<string, RecipeIngredient[]>();
  for (const row of ingredientRows) {
    const ingredient = recipeIngredientSchema.parse(JSON.parse(row.payload));
    if (ingredient.deletedAt) continue;
    const bucket = ingredientsByRecipe.get(ingredient.recipeId);
    if (bucket) {
      bucket.push(ingredient);
    } else {
      ingredientsByRecipe.set(ingredient.recipeId, [ingredient]);
    }
  }

  const results: RecipeWithDetails[] = [];
  for (const row of recipeRows) {
    const recipe = recipeSchema.parse(JSON.parse(row.payload));
    if (recipe.deletedAt) continue;
    if (!options.includeArchived && recipe.archived) continue;

    if (normalizedQuery) {
      const haystack = normalizeFoodSearchText(
        [recipe.name, recipe.description ?? '', ...(recipe.tags ?? [])].join(
          ' ',
        ),
      );
      if (!haystack.includes(normalizedQuery)) continue;
    }

    const ingredients = (ingredientsByRecipe.get(recipe.id) ?? []).sort(
      (a, b) =>
        a.position - b.position || a.createdAt.localeCompare(b.createdAt),
    );
    results.push(buildRecipeDetails(recipe, ingredients));
  }

  return results.sort(
    (a, b) =>
      a.recipe.name.localeCompare(b.recipe.name) ||
      a.recipe.id.localeCompare(b.recipe.id),
  );
}

/** Fetch a single recipe with its active ingredients and computed nutrition (§71–§72). */
export async function getRecipeWithIngredients(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  recipeId: string,
): Promise<RecipeWithDetails> {
  assertOwner(repo, ownerId);
  const recipe = await getLiveRecipe(repo, recipeId, db);
  const ingredients = await queryActiveRecipeIngredients(repo, recipeId, db);
  return buildRecipeDetails(recipe, ingredients);
}

/**
 * Atomically log a fractional or whole serving of a recipe into the food diary
 * as an immutable snapshot with optional idempotency receipt (§72).
 */
export async function logRecipeServing(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogRecipeServingInput,
): Promise<DiaryEntry> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);

  const servings = assertPositiveFinite(input.servings);
  const note =
    input.note !== undefined && input.note !== null
      ? noteContentSchema.parse(input.note)
      : (input.note ?? null);
  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existingReceipt = await readSetting(tx, receiptKey);
      if (existingReceipt) {
        const parsed = singleReceiptSchema.parse(JSON.parse(existingReceipt));
        return repo.get('food_diary_entries', parsed.entryId, tx);
      }
    }

    const recipe = await getLiveRecipe(repo, input.recipeId, tx);
    const ingredients = await queryActiveRecipeIngredients(repo, recipe.id, tx);
    if (ingredients.length === 0) {
      throw new DomainError('EMPTY_RECIPE_INGREDIENTS');
    }

    const nutrition = computeRecipeNutrition(recipe, ingredients);
    const scaledNutrients = scaleNutrients(
      nutrition.perServingNutrients,
      servings,
    );
    const grams =
      recipe.totalYieldGrams !== undefined
        ? (recipe.totalYieldGrams / recipe.totalServings) * servings
        : null;

    const slot = await resolveActiveMealSlot(repo, input.mealSlotId, tx);
    const resolvedMealName =
      input.mealName !== undefined
        ? mealNameSchema.parse(input.mealName)
        : slot
          ? slot.label
          : 'Meal';

    const servingDescription = (
      servings === 1 ? '1 serving' : `${servings} servings`
    ).slice(0, 120);
    const immutableSnapshot = buildFoodSnapshot(
      recipe.name,
      scaledNutrients,
      null,
    );
    const base = repo.base();

    const saved = await repo.save(
      'food_diary_entries',
      {
        ...base,
        diaryDate: input.diaryDate,
        meal: resolvedMealName,
        name: recipe.name,
        grams,
        source: 'CUSTOM',
        foodId: recipe.id,
        nutrients: cloneNutrients(scaledNutrients),
        loggedAt: base.createdAt,
        deletedAt: null,
        mealSlotId: slot ? slot.id : null,
        servingId: 'recipe-serving',
        servings,
        servingDescription,
        ...(input.timestampHidden !== undefined
          ? { timestampHidden: input.timestampHidden }
          : {}),
        note,
        foodProvider: 'CUSTOM',
        foodExternalId: recipe.id,
        foodQualityLabel: 'PERSONAL',
        foodBarcode: null,
        foodBrand: null,
        foodSnapshot: immutableSnapshot,
      },
      tx,
    );

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({ kind: 'single', entryId: saved.id }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, input.diaryDate);
    return saved;
  });
}

/**
 * Parse free-text ingredient lines and match them against `FoodCatalogService`
 * without ever writing to the database. Every returned proposal carries
 * `requiresConfirmation: true` (§73).
 */
export async function matchBulkIngredients(
  catalogService: FoodCatalogService,
  ownerId: string,
  text: string,
  options: { includeRemote?: boolean } = {},
): Promise<ParsedIngredientProposal[]> {
  if (!ownerId || !ownerId.trim()) {
    throw new DomainError('NOT_FOUND');
  }

  const parsed = parseBulkIngredientLines(text);
  const matchedProposals: ParsedIngredientProposal[] = [];

  for (const proposal of parsed) {
    const query = proposal.queryText.trim();
    const warnings = [...(proposal.warnings ?? [])];

    if (!query) {
      warnings.push('NO_CATALOG_MATCH');
      matchedProposals.push({
        ...proposal,
        confidence: 'UNMATCHED',
        warnings,
        requiresConfirmation: true,
      });
      continue;
    }

    const searchRes = await catalogService.searchFoods({
      query,
      limit: 3,
      includeRemote: options.includeRemote ?? false,
    });

    const best = searchRes.items[0];
    if (!best || best.score < 240) {
      warnings.push('NO_CATALOG_MATCH');
      matchedProposals.push({
        ...proposal,
        confidence: 'UNMATCHED',
        warnings,
        requiresConfirmation: true,
      });
      continue;
    }

    let confidence: ParsedIngredientProposal['confidence'];
    if (best.score >= 650 && proposal.parsedQuantity !== null) {
      confidence = 'HIGH';
    } else if (best.score >= 380) {
      confidence = 'MEDIUM';
    } else {
      confidence = 'LOW';
    }

    matchedProposals.push({
      ...proposal,
      matchedFood: best.food,
      matchedFoodId: best.food.id,
      matchedFoodName: best.food.name,
      confidence,
      ...(warnings.length > 0 ? { warnings } : {}),
      requiresConfirmation: true,
    });
  }

  return matchedProposals;
}

/**
 * Persist an imported recipe (from bulk ingredient text or JSON-LD) ONLY after
 * explicit user confirmation (`confirmed === true`) (§73–§74).
 */
export async function confirmAndCreateImportedRecipe(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  confirmedInput: ConfirmedImportedRecipeInput,
): Promise<RecipeWithDetails> {
  assertOwner(repo, ownerId);
  if (confirmedInput.confirmed !== true) {
    throw new DomainError('INVALID_RECIPE_IMPORT');
  }

  return createRecipe(db, repo, ownerId, {
    name: confirmedInput.name,
    description: confirmedInput.description,
    totalServings: confirmedInput.totalServings,
    totalYieldGrams: confirmedInput.totalYieldGrams,
    prepMinutes: confirmedInput.prepMinutes,
    cookMinutes: confirmedInput.cookMinutes,
    instructions: confirmedInput.instructions,
    sourceUrl: confirmedInput.sourceUrl,
    sourceType: confirmedInput.sourceType,
    tags: confirmedInput.tags,
    ingredients: confirmedInput.ingredients,
  });
}
