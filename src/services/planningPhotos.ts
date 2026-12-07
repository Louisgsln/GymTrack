import { WriteQueue } from '../database/connection';
import {
  createDefaultGroceryProviderRegistry,
  type GroceryProviderRegistry,
} from '../providers/groceryProvider';
import type { EntityRepository } from '../repositories/entities';
import {
  addGroceryItem,
  adjustPantryQuantity,
  createGroceryList,
  deleteGroceryItem,
  deleteGroceryList,
  deletePantryItem,
  exportGroceryListPortable,
  exportGroceryListText,
  generateGroceryListFromMealPlan,
  getGroceryListWithItems,
  groupGroceryItemsByCategory,
  importGroceryListPortable,
  listExpiringPantryItems,
  listGroceryLists,
  listPantryItems,
  toggleGroceryItemChecked,
  toggleGroceryItemInPantry,
  upsertPantryItem,
  type AddGroceryItemInput,
  type CreateGroceryListInput,
  type GenerateGroceryListInput,
  type ListGroceryListsOptions,
  type ListPantryItemsOptions,
  type UpsertPantryItemInput,
} from './groceryList';
import {
  deleteMealPlan,
  generateMealPlan,
  getMealPlanDetails,
  listMealPlans,
  logMealFromPlan,
  swapMealPlanMeal,
  type GenerateMealPlanInput,
  type ListMealPlansOptions,
  type LogMealFromPlanInput,
  type SwapMealPlanMealInput,
} from './mealPlanner';
import {
  ProgressPhotoService,
  type ProgressPhotoFileStore,
  type ProgressPhotoPicker,
} from './progressPhotos';
import {
  filterRecipeLibrary,
  getRecipeLibraryItem,
  listRecipeLibrary,
  type RecipeLibraryFilter,
} from './recipeLibrary';
import type { GroceryItem, GroceryList } from '../types/planningPhotos';

export interface PlanningPhotosServicesOptions {
  photoFileStore: ProgressPhotoFileStore;
  photoPicker?: ProgressPhotoPicker;
  photoQueue?: WriteQueue;
  groceryProviders?: GroceryProviderRegistry;
}

/**
 * Unified owner-bound Wave 5 facade for Progress Photos (§105–§106),
 * Recipe Library & Meal Planner (§113–§118), and Grocery List & Pantry (§119–§124).
 */
export function createPlanningPhotosServices(
  repo: EntityRepository,
  options: PlanningPhotosServicesOptions,
) {
  const db = repo.db;
  const ownerId = repo.ownerId;
  const progressPhotos = new ProgressPhotoService(
    repo,
    options.photoFileStore,
    options.photoPicker,
    options.photoQueue ?? new WriteQueue(),
  );
  const groceryProviders =
    options.groceryProviders ?? createDefaultGroceryProviderRegistry();

  return {
    repo,
    db,
    ownerId,
    progressPhotos,
    groceryProviders,

    recipeLibrary: {
      list: () => listRecipeLibrary(),
      get: (id: string) => getRecipeLibraryItem(id),
      filter: (filter?: RecipeLibraryFilter) => filterRecipeLibrary(filter),
    },

    mealPlanner: {
      generate: (input: GenerateMealPlanInput) =>
        generateMealPlan(db, repo, ownerId, input),
      list: (opts?: ListMealPlansOptions) => listMealPlans(repo, ownerId, opts),
      getDetails: (planId: string) => getMealPlanDetails(repo, ownerId, planId),
      delete: (planId: string) => deleteMealPlan(db, repo, ownerId, planId),
      swapMeal: (input: SwapMealPlanMealInput) =>
        swapMealPlanMeal(db, repo, ownerId, input),
      logMeal: (input: LogMealFromPlanInput) =>
        logMealFromPlan(db, repo, ownerId, input),
    },

    grocery: {
      generateFromMealPlan: (input: GenerateGroceryListInput) =>
        generateGroceryListFromMealPlan(db, repo, ownerId, input),
      createList: (input: CreateGroceryListInput) =>
        createGroceryList(db, repo, ownerId, input),
      listLists: (opts?: ListGroceryListsOptions) =>
        listGroceryLists(repo, ownerId, opts),
      getListWithItems: (groceryListId: string) =>
        getGroceryListWithItems(repo, ownerId, groceryListId),
      addItem: (groceryListId: string, input: AddGroceryItemInput) =>
        addGroceryItem(db, repo, ownerId, groceryListId, input),
      toggleChecked: (groceryItemId: string, checked?: boolean) =>
        toggleGroceryItemChecked(db, repo, ownerId, groceryItemId, checked),
      toggleInPantry: (groceryItemId: string, alreadyInPantry?: boolean) =>
        toggleGroceryItemInPantry(
          db,
          repo,
          ownerId,
          groceryItemId,
          alreadyInPantry,
        ),
      deleteItem: (groceryItemId: string) =>
        deleteGroceryItem(db, repo, ownerId, groceryItemId),
      deleteList: (groceryListId: string) =>
        deleteGroceryList(db, repo, ownerId, groceryListId),
      groupByCategory: (
        items: readonly GroceryItem[],
        opts?: { includeEmpty?: boolean },
      ) => groupGroceryItemsByCategory(items, opts),
      exportText: (
        list: GroceryList,
        items: readonly GroceryItem[],
        locale?: 'fr' | 'en',
      ) => exportGroceryListText(list, items, locale),
      exportPortable: (list: GroceryList, items: readonly GroceryItem[]) =>
        exportGroceryListPortable(list, items),
      importPortable: (rawJson: string) =>
        importGroceryListPortable(db, repo, ownerId, rawJson),
    },

    pantry: {
      list: (opts?: ListPantryItemsOptions) =>
        listPantryItems(repo, ownerId, opts),
      upsert: (input: UpsertPantryItemInput) =>
        upsertPantryItem(db, repo, ownerId, input),
      adjustQuantity: (pantryItemId: string, delta: number) =>
        adjustPantryQuantity(db, repo, ownerId, pantryItemId, delta),
      delete: (pantryItemId: string) =>
        deletePantryItem(db, repo, ownerId, pantryItemId),
      listExpiring: (withinDays = 7, referenceDate?: string | Date) =>
        listExpiringPantryItems(repo, ownerId, withinDays, referenceDate),
    },
  };
}

export type PlanningPhotosServices = ReturnType<
  typeof createPlanningPhotosServices
>;
