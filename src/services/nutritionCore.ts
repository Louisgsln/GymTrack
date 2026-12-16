import type { EntityRepository } from '../repositories/entities';
import {
  CustomFoodService,
  type CreateUserFoodInput,
  type UpdateUserFoodInput,
} from '../features/nutrition/providers/custom';
import { InternalFoodProvider } from '../features/nutrition/providers/internal';
import { OpenFoodFactsProvider } from '../features/nutrition/providers/openFoodFacts';
import { UsdaFoodProvider } from '../features/nutrition/providers/usda';
import type { FoodProvider } from '../features/nutrition/providers/types';
import { FoodCacheService } from './foodCache';
import {
  FoodCatalogService,
  type BarcodeLookupOptions,
  type SubmitFoodReportInput,
} from './foodCatalog';
import {
  archiveMealSlot,
  createMealSlot,
  type CreateMealSlotInput,
  deleteMealSlot,
  ensureDefaultMealSlots,
  listMealSlots,
  type MealContents,
  renameMealSlot,
  reorderMealSlots,
} from './mealSlots';
import {
  bulkCopyEntries,
  bulkDeleteEntries,
  bulkDuplicateEntries,
  bulkMoveEntries,
  copyMeal,
  copyPreviousMeal,
  deleteDiaryEntry,
  getDateRangeCalendarSummary,
  getDayDiary,
  getDiaryWeek,
  getFrequentFoods,
  getNutritionPrefs,
  getRecentFoods,
  isFavoriteFood,
  listFavoriteFoods,
  listFoodNotes,
  logFoodAcrossDates,
  moveDiaryEntry,
  quickAddNutrition,
  quickLogFood,
  saveFoodNote,
  setNutritionPrefs,
  toggleFavoriteFood,
  updateDiaryEntry,
  deleteFoodNote,
  type BulkCopyEntriesInput,
  type BulkDuplicateEntriesInput,
  type BulkMoveEntriesInput,
  type CopyMealInput,
  type CopyPreviousMealInput,
  type LogFoodAcrossDatesInput,
  type MoveDiaryEntryInput,
  type QuickAddNutritionInput,
  type QuickLogFoodInput,
  type SaveFoodNoteInput,
  type UpdateDiaryEntryPatch,
} from './nutritionDiary';
import type {
  FoodFavoriteRef,
  FoodProviderId,
  FoodReportStatus,
  NutritionPrefs,
} from '../types/nutrition';

export interface NutritionCoreOptions {
  remoteProviders?: FoodProvider[];
  isOnline?: () => boolean;
  usdaApiKey?: string;
}

export function createNutritionCoreServices(
  repo: EntityRepository,
  options: NutritionCoreOptions = {},
) {
  const db = repo.db;
  const ownerId = repo.ownerId;
  const customFoods = new CustomFoodService(repo);
  const internalProvider = new InternalFoodProvider();
  const foodCache = new FoodCacheService(db);
  const isOnline = options.isOnline ?? (() => true);
  const remoteProviders = options.remoteProviders ?? [
    new OpenFoodFactsProvider({ isOnline }),
    new UsdaFoodProvider({
      apiKey: options.usdaApiKey,
      isOnline,
    }),
  ];
  const catalog = new FoodCatalogService({
    repo,
    customFoods,
    internalProvider,
    remoteProviders,
    isOnline,
  });

  return {
    repo,
    ownerId,
    customFoods,
    internalProvider,
    foodCache,
    catalog,
    ensureDefaultMealSlots: (locale?: string) =>
      ensureDefaultMealSlots(db, repo, ownerId, locale),
    listMealSlots: (opts?: { includeArchived?: boolean }) =>
      listMealSlots(repo, ownerId, opts),
    createMealSlot: (input: CreateMealSlotInput) =>
      createMealSlot(db, repo, ownerId, input),
    renameMealSlot: (slotId: string, label: string) =>
      renameMealSlot(repo, ownerId, slotId, label),
    reorderMealSlots: (orderedSlotIds: string[], diaryDate?: string) =>
      reorderMealSlots(db, repo, ownerId, orderedSlotIds, diaryDate),
    archiveMealSlot: (slotId: string) => archiveMealSlot(repo, ownerId, slotId),
    deleteMealSlot: (slotId: string, contents?: MealContents) =>
      deleteMealSlot(repo, ownerId, slotId, contents),

    getDayDiary: (diaryDate: string) =>
      getDayDiary(db, repo, ownerId, diaryDate),
    getDiaryWeek: (anchorDate: string) =>
      getDiaryWeek(repo, ownerId, anchorDate),
    getDateRangeCalendarSummary: (
      startDate: string,
      endDate: string,
      maxDays?: number,
    ) =>
      getDateRangeCalendarSummary(repo, ownerId, startDate, endDate, maxDays),
    getRecentFoods: (limit?: number) => getRecentFoods(repo, ownerId, limit),
    getFrequentFoods: (opts?: {
      limit?: number;
      windowDays?: number;
      referenceDate?: string;
    }) => getFrequentFoods(repo, ownerId, opts),
    listFavoriteFoods: () => listFavoriteFoods(db, ownerId),
    toggleFavoriteFood: (ref: FoodFavoriteRef) =>
      toggleFavoriteFood(db, ownerId, ref),
    isFavoriteFood: (foodKey: string) => isFavoriteFood(db, ownerId, foodKey),
    quickLogFood: (input: QuickLogFoodInput) =>
      quickLogFood(db, repo, ownerId, input),
    quickAddNutrition: (input: QuickAddNutritionInput) =>
      quickAddNutrition(db, repo, ownerId, input),
    updateDiaryEntry: (entryId: string, patch: UpdateDiaryEntryPatch) =>
      updateDiaryEntry(repo, ownerId, entryId, patch),
    deleteDiaryEntry: (entryId: string) =>
      deleteDiaryEntry(repo, ownerId, entryId),
    logFoodAcrossDates: (input: LogFoodAcrossDatesInput) =>
      logFoodAcrossDates(db, repo, ownerId, input),
    copyMeal: (input: CopyMealInput) => copyMeal(db, repo, ownerId, input),
    copyPreviousMeal: (input: CopyPreviousMealInput) =>
      copyPreviousMeal(db, repo, ownerId, input),
    moveDiaryEntry: (input: MoveDiaryEntryInput) =>
      moveDiaryEntry(repo, ownerId, input),
    bulkDeleteEntries: (entryIds: string[], requestId?: string) =>
      bulkDeleteEntries(db, repo, ownerId, entryIds, requestId),
    bulkMoveEntries: (input: BulkMoveEntriesInput) =>
      bulkMoveEntries(db, repo, ownerId, input),
    bulkCopyEntries: (input: BulkCopyEntriesInput) =>
      bulkCopyEntries(db, repo, ownerId, input),
    bulkDuplicateEntries: (input: BulkDuplicateEntriesInput) =>
      bulkDuplicateEntries(db, repo, ownerId, input),
    getNutritionPrefs: () => getNutritionPrefs(db, ownerId),
    setNutritionPrefs: (patch: Partial<NutritionPrefs>) =>
      setNutritionPrefs(db, ownerId, patch),
    saveFoodNote: (input: SaveFoodNoteInput) =>
      saveFoodNote(repo, ownerId, input),
    listFoodNotes: (diaryDate: string) =>
      listFoodNotes(repo, ownerId, diaryDate),
    deleteFoodNote: (noteId: string) => deleteFoodNote(repo, ownerId, noteId),

    createUserFood: (input: CreateUserFoodInput) =>
      customFoods.createUserFood(input),
    updateUserFood: (id: string, patch: UpdateUserFoodInput) =>
      customFoods.updateUserFood(id, patch),
    listUserFoods: (opts?: { includeArchived?: boolean }) =>
      customFoods.listUserFoods(opts),
    searchFoods: (params: Parameters<FoodCatalogService['searchFoods']>[0]) =>
      catalog.searchFoods(params),
    lookupBarcode: (barcode: string, opts?: Partial<BarcodeLookupOptions>) =>
      catalog.lookupBarcode(barcode, opts),
    submitFoodReport: (input: SubmitFoodReportInput) =>
      catalog.submitFoodReport(input),
    listFoodReports: (opts?: {
      status?: FoodReportStatus;
      provider?: FoodProviderId;
    }) => catalog.listFoodReports(opts),
  };
}

export type NutritionCoreServices = ReturnType<
  typeof createNutritionCoreServices
>;
