import type { EntityRepository } from '../repositories/entities';
import {
  RestaurantFoodProvider,
  type RestaurantProviderConfig,
} from '../features/nutrition/providers/restaurant';
import type { FoodCatalogService } from './foodCatalog';
import {
  clearDailyNutritionOverride,
  getActiveNutritionGoal,
  listDailyNutritionOverrides,
  resolveDailyNutritionGoal,
  resolveDiaryWeekGoals,
  saveNutritionGoal,
  setDailyNutritionOverride,
  type ResolveDailyNutritionGoalOptions,
  type SaveNutritionGoalInput,
  type SetDailyNutritionOverrideInput,
} from './nutritionGoals';
import {
  confirmAndCreateImportedRecipe,
  createRecipe,
  deleteRecipe,
  getRecipeWithIngredients,
  listRecipes,
  logRecipeServing,
  matchBulkIngredients,
  updateRecipe,
  type ConfirmedImportedRecipeInput,
  type CreateRecipeInput,
  type LogRecipeServingInput,
  type UpdateRecipePatch,
} from './recipes';
import {
  createSavedMeal,
  deleteSavedMeal,
  getSavedMealWithItems,
  listSavedMeals,
  logSavedMeal,
  saveDiarySlotAsSavedMeal,
  updateSavedMeal,
  type CreateSavedMealInput,
  type LogSavedMealInput,
  type SaveDiarySlotAsSavedMealInput,
  type UpdateSavedMealPatch,
} from './savedMeals';

export interface NutritionAdvancedOptions {
  restaurantConfig?: RestaurantProviderConfig;
}

export function createNutritionAdvancedServices(
  repo: EntityRepository,
  catalog: FoodCatalogService,
  options: NutritionAdvancedOptions = {},
) {
  const db = repo.db;
  const ownerId = repo.ownerId;
  const restaurantProvider = new RestaurantFoodProvider({
    now: () => repo.runtime.now(),
    ...options.restaurantConfig,
  });

  return {
    repo,
    ownerId,
    restaurantProvider,

    // Saved Meals (§70)
    createSavedMeal: (input: CreateSavedMealInput) =>
      createSavedMeal(db, repo, ownerId, input),
    updateSavedMeal: (savedMealId: string, patch: UpdateSavedMealPatch) =>
      updateSavedMeal(db, repo, ownerId, savedMealId, patch),
    deleteSavedMeal: (savedMealId: string) =>
      deleteSavedMeal(db, repo, ownerId, savedMealId),
    listSavedMeals: (opts?: { includeArchived?: boolean; search?: string }) =>
      listSavedMeals(db, repo, ownerId, opts),
    getSavedMealWithItems: (savedMealId: string) =>
      getSavedMealWithItems(db, repo, ownerId, savedMealId),
    saveDiarySlotAsSavedMeal: (input: SaveDiarySlotAsSavedMealInput) =>
      saveDiarySlotAsSavedMeal(db, repo, ownerId, input),
    logSavedMeal: (input: LogSavedMealInput) =>
      logSavedMeal(db, repo, ownerId, input),

    // Recipes & Imports (§71–§74)
    createRecipe: (input: CreateRecipeInput) =>
      createRecipe(db, repo, ownerId, input),
    updateRecipe: (recipeId: string, patch: UpdateRecipePatch) =>
      updateRecipe(db, repo, ownerId, recipeId, patch),
    deleteRecipe: (recipeId: string) =>
      deleteRecipe(db, repo, ownerId, recipeId),
    listRecipes: (opts?: { includeArchived?: boolean; search?: string }) =>
      listRecipes(db, repo, ownerId, opts),
    getRecipeWithIngredients: (recipeId: string) =>
      getRecipeWithIngredients(db, repo, ownerId, recipeId),
    logRecipeServing: (input: LogRecipeServingInput) =>
      logRecipeServing(db, repo, ownerId, input),
    matchBulkIngredients: (
      rawText: string,
      opts?: { includeRemote?: boolean },
    ) => matchBulkIngredients(catalog, ownerId, rawText, opts),
    confirmAndCreateImportedRecipe: (input: ConfirmedImportedRecipeInput) =>
      confirmAndCreateImportedRecipe(db, repo, ownerId, input),

    // Nutrition Goals & Daily Overrides (§82–§91)
    getActiveNutritionGoal: () => getActiveNutritionGoal(repo, ownerId),
    saveNutritionGoal: (input: SaveNutritionGoalInput) =>
      saveNutritionGoal(db, repo, ownerId, input),
    setDailyNutritionOverride: (input: SetDailyNutritionOverrideInput) =>
      setDailyNutritionOverride(db, repo, ownerId, input),
    clearDailyNutritionOverride: (diaryDate: string) =>
      clearDailyNutritionOverride(repo, ownerId, diaryDate),
    listDailyNutritionOverrides: () =>
      listDailyNutritionOverrides(repo, ownerId),
    resolveDailyNutritionGoal: (
      diaryDate: string,
      opts?: ResolveDailyNutritionGoalOptions,
    ) => resolveDailyNutritionGoal(repo, ownerId, diaryDate, opts),
    resolveDiaryWeekGoals: (dates: readonly string[]) =>
      resolveDiaryWeekGoals(repo, ownerId, dates),
  };
}

export type NutritionAdvancedServices = ReturnType<
  typeof createNutritionAdvancedServices
>;
