import { View } from 'react-native';
import {
  Heading,
  CircleAction,
  Group,
  Sheet,
  MenuRow,
} from '../../components/mobile';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useServices } from '../../providers/AppProvider';
import { getWeekDates, type ProjectedFoodHistoryItem } from './diaryOperations';
import { localDiaryDate } from './calculations';
import { userFoodToCanonical } from './providers/custom';
import type { ProviderStatus } from './providers/types';
import { getFoodKey } from '../../services/foodCatalog';
import { mealSlotLabel } from '../../services/mealSlots';
import type { NutritionCoreServices } from '../../services/nutritionCore';
import {
  createNutritionAdvancedServices,
  type NutritionAdvancedServices,
} from '../../services/nutritionAdvanced';
import {
  createAiSmartHealthServices,
  type AiSmartHealthServices,
} from '../../services/aiSmartHealth';
import {
  createSocialServices,
  type SocialServices,
} from '../../services/social';
import type { AuthSyncServices } from '../../services/authSync';
import type {
  CreateRecipeInput,
  RecipeIngredientDraft,
  RecipeWithDetails,
} from '../../services/recipes';
import type { SaveNutritionGoalInput } from '../../services/nutritionGoals';
import type {
  CanonicalFoodItem,
  FoodFavoriteRef,
  FoodReportReason,
  FoodServingOption,
  MealSlot,
} from '../../types/nutrition';
import type { NutritionDashboardMode } from '../../types/nutritionAdvanced';
import {
  BulkIngredientImport,
  type ConfirmedBulkImportPayload,
} from './BulkIngredientImport';
import { DailyNutrientView } from './DailyNutrientView';
import { DiaryView } from './DiaryView';
import { FoodAnalysis } from './FoodAnalysis';
import type { FoodCreatorSubmitInput } from './FoodCreator';
import type { FoodDetailsLogInput } from './FoodDetails';
import type { FoodProviderBannerStatus } from './FoodSearch';
import { GoalSettings } from './GoalSettings';
import { MacrosByMeal } from './MacrosByMeal';
import { NutrientDashboard } from './NutrientDashboard';
import type { QuickAddSubmitInput } from './QuickAdd';
import { RecipeEditor } from './RecipeEditor';
import { SavedMealsView } from './SavedMealsView';
import {
  MealScanView,
  type MealScanConfirmPayload,
} from '../smartLogging/MealScanView';
import {
  VoiceLogView,
  type VoiceLogConfirmPayload,
} from '../smartLogging/VoiceLogView';
import {
  DiarySharingView,
  type DiaryShareLinkFormPayload,
  type DiarySharePermissionFormPayload,
} from '../social/DiarySharingView';

export type NutritionSectionTab =
  'DIARY' | 'SMART_LOG' | 'MEALS_RECIPES' | 'GOALS' | 'ANALYTICS' | 'SHARING';

type AnalyticsSubTab = 'DASHBOARD' | 'DAILY' | 'ANALYSIS' | 'MEALS';
type MealsSubView = 'LIST' | 'RECIPE_EDITOR' | 'IMPORT';
type SmartLogSubMode = 'VOICE' | 'SCAN';

export interface BoundDiaryViewProps {
  onOpenPlan?: () => void;
  nutritionCore: NutritionCoreServices;
  nutritionAdvanced?: NutritionAdvancedServices;
  aiSmartHealth?: AiSmartHealthServices;
  social?: SocialServices;
  authSync?: AuthSyncServices;
  userAllergens?: string[];
  initialAction?: 'quick-add' | 'barcode';
  initialDate?: string;
  todayDate?: string;
  initialSection?: NutritionSectionTab;
  searchDebounceMs?: number;
  includeRemoteSearch?: boolean;
}
export type ConnectedDiaryViewProps = Omit<
  BoundDiaryViewProps,
  | 'nutritionCore'
  | 'nutritionAdvanced'
  | 'aiSmartHealth'
  | 'social'
  | 'authSync'
>;

const PAGE_SIZE = 20;

function deriveBannerStatus(
  statuses: Partial<Record<string, ProviderStatus>>,
  offline: boolean,
): FoodProviderBannerStatus {
  if (offline) return 'OFFLINE';
  const values = Object.values(statuses);
  if (values.includes('OFFLINE')) return 'OFFLINE';
  if (values.includes('RATE_LIMITED') || values.includes('UNAVAILABLE')) {
    return 'DEGRADED';
  }
  if (values.includes('CONFIG_REQUIRED')) return 'CONFIG_REQUIRED';
  return 'ONLINE';
}

function historyItemToCanonical(
  item: ProjectedFoodHistoryItem,
  catalogMap: ReadonlyMap<string, CanonicalFoodItem>,
): CanonicalFoodItem {
  const existing = catalogMap.get(item.foodKey.toLowerCase());
  if (existing) return existing;
  const grams = item.lastGrams ?? 100;
  return {
    id: item.foodId ?? item.foodKey,
    externalId: item.externalId ?? undefined,
    provider: item.provider ?? 'CUSTOM',
    barcode: item.barcode ?? undefined,
    name: item.name,
    brand: item.brand ?? undefined,
    baseQuantity: grams,
    baseUnit: 'g',
    nutrients: item.lastNutrients,
    servings: [
      {
        id: item.lastServingId ?? 'serving-last',
        label: item.lastServingDescription ?? `${grams} g`,
        unit: 'g',
        amount: grams,
        gramWeight: grams,
        isDefault: true,
      },
    ],
    qualityScore: 70,
    qualityLabel: item.qualityLabel ?? 'PERSONAL',
    createdAt: item.lastLoggedAt,
    updatedAt: item.lastLoggedAt,
  };
}

function favoriteRefToCanonical(
  fav: FoodFavoriteRef,
  catalogMap: ReadonlyMap<string, CanonicalFoodItem>,
  recentMap: ReadonlyMap<string, CanonicalFoodItem>,
): CanonicalFoodItem | null {
  const key = `${fav.provider}:${fav.externalId ?? fav.foodId}`.toLowerCase();
  return catalogMap.get(key) ?? recentMap.get(key) ?? null;
}

export function ConnectedDiaryView(props: ConnectedDiaryViewProps) {
  const { nutritionCore, nutritionAdvanced, aiSmartHealth, social, authSync } =
    useServices();
  return (
    <BoundDiaryView
      {...props}
      nutritionCore={nutritionCore}
      nutritionAdvanced={nutritionAdvanced}
      aiSmartHealth={aiSmartHealth}
      social={social}
      authSync={authSync}
    />
  );
}

export function BoundDiaryView({
  onOpenPlan,
  nutritionCore: core,
  nutritionAdvanced: explicitAdvanced,
  aiSmartHealth: explicitAiSmartHealth,
  social: explicitSocial,
  authSync,
  userAllergens: explicitUserAllergens,
  initialDate,
  initialAction,
  todayDate,
  initialSection = 'DIARY',
  searchDebounceMs = 200,
  includeRemoteSearch = false,
}: BoundDiaryViewProps) {
  const advanced = useMemo(
    () =>
      explicitAdvanced ??
      createNutritionAdvancedServices(core.repo, core.catalog),
    [core.catalog, core.repo, explicitAdvanced],
  );
  const smartHealth = useMemo(
    () =>
      explicitAiSmartHealth ??
      createAiSmartHealthServices(core.repo, core.catalog),
    [core.catalog, core.repo, explicitAiSmartHealth],
  );
  const social = useMemo(
    () => explicitSocial ?? createSocialServices(core.repo),
    [core.repo, explicitSocial],
  );
  const t = useTranslation();
  const locale = usePreferences((state) => state.locale);
  const queryClient = useQueryClient();

  const resolvedToday = todayDate ?? localDiaryDate(new Date());
  const [date, setDate] = useState(initialDate ?? resolvedToday);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [section, setSection] = useState<NutritionSectionTab>(initialSection);
  const [smartLogMode, setSmartLogMode] = useState<SmartLogSubMode>('VOICE');
  const [lastShareToken, setLastShareToken] = useState<{
    linkId: string;
    rawToken: string;
  } | null>(null);
  const [mealsSubView, setMealsSubView] = useState<MealsSubView>('LIST');
  const [editingRecipe, setEditingRecipe] = useState<
    RecipeWithDetails | undefined
  >(undefined);
  const [analyticsTab, setAnalyticsTab] =
    useState<AnalyticsSubTab>('DASHBOARD');
  const [dashboardModeOverride, setDashboardModeOverride] =
    useState<NutritionDashboardMode | null>(null);
  const [customSearch, setCustomSearch] = useState<{
    items: CanonicalFoodItem[];
    hasMore: boolean;
    providerStatus: FoodProviderBannerStatus;
  } | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchLoadingMore, setSearchLoadingMore] = useState(false);
  const activeQueryRef = useRef('');
  const offsetRef = useRef(0);

  const weekDates = useMemo(() => getWeekDates(date), [date]);

  const dayQuery = useQuery({
    queryKey: ['nutrition', 'day', core.ownerId, date],
    queryFn: () => core.getDayDiary(date),
  });

  const profileQuery = useQuery({
    queryKey: ['nutrition', 'userAllergens', authSync?.ownerId ?? core.ownerId],
    enabled: Boolean(authSync) && explicitUserAllergens === undefined,
    queryFn: () => authSync!.getUserProfile(),
  });
  const resolvedUserAllergens =
    explicitUserAllergens ?? profileQuery.data?.allergens ?? undefined;

  const weekSummaryQuery = useQuery({
    queryKey: [
      'nutrition',
      'week',
      core.ownerId,
      weekDates[0],
      weekDates[weekDates.length - 1],
    ],
    queryFn: () =>
      core.getDateRangeCalendarSummary(
        weekDates[0] ?? date,
        weekDates[weekDates.length - 1] ?? date,
      ),
  });

  const goalQuery = useQuery({
    queryKey: ['nutrition', 'goal', core.ownerId, date],
    queryFn: async () => {
      const [activeGoal, computedGoal] = await Promise.all([
        advanced.getActiveNutritionGoal(),
        advanced.resolveDailyNutritionGoal(date),
      ]);
      return { activeGoal, computedGoal };
    },
  });

  const mealsRecipesQuery = useQuery({
    queryKey: ['nutrition', 'mealsRecipes', core.ownerId],
    queryFn: async () => {
      const [savedMeals, recipes] = await Promise.all([
        advanced.listSavedMeals({ includeArchived: false }),
        advanced.listRecipes({ includeArchived: false }),
      ]);
      return { savedMeals, recipes };
    },
  });

  const listsQuery = useQuery({
    queryKey: ['nutrition', 'lists', core.ownerId],
    queryFn: async () => {
      const [userFoods, favorites, recents, frequents, internalRes] =
        await Promise.all([
          core.listUserFoods({ includeArchived: false }),
          core.listFavoriteFoods(),
          core.getRecentFoods(20),
          core.getFrequentFoods({ limit: 20 }),
          core.internalProvider.search('', { limit: 100 }),
        ]);

      const myFoods = userFoods.map(userFoodToCanonical);
      const catalogMap = new Map<string, CanonicalFoodItem>();
      for (const food of internalRes.data ?? []) {
        catalogMap.set(getFoodKey(food).toLowerCase(), food);
      }
      for (const food of myFoods) {
        catalogMap.set(getFoodKey(food).toLowerCase(), food);
      }

      const recentCanonical = recents.map((item) =>
        historyItemToCanonical(item, catalogMap),
      );
      const recentMap = new Map<string, CanonicalFoodItem>(
        recentCanonical.map((food) => [getFoodKey(food).toLowerCase(), food]),
      );
      const frequentCanonical = frequents.map((item) =>
        historyItemToCanonical(item, catalogMap),
      );

      const favoriteCanonical: CanonicalFoodItem[] = [];
      const favoriteIds = new Set<string>();
      for (const fav of favorites) {
        favoriteIds.add(fav.foodId);
        favoriteIds.add(`${fav.provider}:${fav.externalId ?? fav.foodId}`);
        const resolved = favoriteRefToCanonical(fav, catalogMap, recentMap);
        if (resolved) favoriteCanonical.push(resolved);
      }

      return {
        myFoods,
        recentFoods: recentCanonical,
        frequentFoods: frequentCanonical,
        favoriteFoods: favoriteCanonical,
        favoriteIds,
        favoriteKeys: favorites.map(
          (fav) => `${fav.provider}:${fav.externalId ?? fav.foodId}`,
        ),
        recentKeys: recents.map((item) => item.foodKey),
      };
    },
  });

  const defaultSearchQuery = useQuery({
    queryKey: [
      'nutrition',
      'defaultSearch',
      core.ownerId,
      locale,
      listsQuery.data?.favoriteKeys.length ?? 0,
      listsQuery.data?.recentKeys.length ?? 0,
    ],
    queryFn: () =>
      core.searchFoods({
        query: '',
        limit: PAGE_SIZE,
        offset: 0,
        includeRemote: false,
        favoriteKeys: listsQuery.data?.favoriteKeys,
        recentKeys: listsQuery.data?.recentKeys,
        language: locale,
      }),
  });

  const invalidateNutrition = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['nutrition'] });
    await queryClient.invalidateQueries({ queryKey: ['diary'] });
  }, [queryClient]);

  const runSearch = useCallback(
    async (query: string, append: boolean) => {
      const nextOffset = append ? offsetRef.current : 0;
      activeQueryRef.current = query;
      if (append) {
        setSearchLoadingMore(true);
      } else {
        setSearchLoading(true);
      }
      try {
        const res = await core.searchFoods({
          query,
          limit: PAGE_SIZE,
          offset: nextOffset,
          includeRemote: includeRemoteSearch && query.trim().length > 0,
          favoriteKeys: listsQuery.data?.favoriteKeys,
          recentKeys: listsQuery.data?.recentKeys,
          language: locale,
        });
        if (activeQueryRef.current !== query) return;
        const nextItems = res.items.map((item) => item.food);
        const status = deriveBannerStatus(res.providerStatuses, res.offline);
        setCustomSearch((prev) => ({
          items: append && prev ? [...prev.items, ...nextItems] : nextItems,
          hasMore: res.hasMore,
          providerStatus: status,
        }));
        offsetRef.current = nextOffset + nextItems.length;
      } finally {
        if (append) {
          setSearchLoadingMore(false);
        } else {
          setSearchLoading(false);
        }
      }
    },
    [
      core,
      includeRemoteSearch,
      listsQuery.data?.favoriteKeys,
      listsQuery.data?.recentKeys,
      locale,
    ],
  );

  const searchResults = useMemo(
    () =>
      customSearch?.items ??
      defaultSearchQuery.data?.items.map((item) => item.food) ??
      [],
    [customSearch?.items, defaultSearchQuery.data?.items],
  );
  const searchHasMore =
    customSearch?.hasMore ?? defaultSearchQuery.data?.hasMore ?? false;
  const providerStatus: FoodProviderBannerStatus =
    customSearch?.providerStatus ??
    (defaultSearchQuery.data
      ? deriveBannerStatus(
          defaultSearchQuery.data.providerStatuses,
          defaultSearchQuery.data.offline,
        )
      : 'ONLINE');

  const handleSearchFoods = useCallback(
    async (query: string) => {
      await runSearch(query, false);
    },
    [runSearch],
  );

  const handleSearchLoadMore = useCallback(async () => {
    if (!searchHasMore || searchLoadingMore) return;
    await runSearch(activeQueryRef.current, true);
  }, [runSearch, searchHasMore, searchLoadingMore]);

  const handleBarcodeLookup = useCallback(
    async (barcode: string): Promise<CanonicalFoodItem | null> => {
      const res = await core.lookupBarcode(barcode, { language: locale });
      const status = deriveBannerStatus(
        res.providerStatuses,
        Object.values(res.providerStatuses).includes('OFFLINE'),
      );
      setCustomSearch((prev) =>
        prev
          ? { ...prev, providerStatus: status }
          : {
              items:
                defaultSearchQuery.data?.items.map((item) => item.food) ?? [],
              hasMore: defaultSearchQuery.data?.hasMore ?? false,
              providerStatus: status,
            },
      );
      return res.food;
    },
    [core, defaultSearchQuery.data, locale],
  );

  const handleQuickLogFood = useCallback(
    async (food: CanonicalFoodItem, mealSlot: MealSlot | null) => {
      const defaultServing =
        food.servings.find((s) => s.isDefault) ?? food.servings[0];
      await core.quickLogFood({
        food,
        diaryDate: date,
        mealSlotId: mealSlot?.id ?? null,
        mealName: mealSlot?.label,
        servingId: defaultServing?.id ?? null,
        servings: 1,
      });
      await invalidateNutrition();
    },
    [core, date, invalidateNutrition],
  );

  const handleLogFood = useCallback(
    async (input: FoodDetailsLogInput) => {
      const dates = input.logDates.length > 0 ? input.logDates : [date];
      let targetFood = input.food;
      let targetServingId = input.servingId;
      let targetServings = input.servings;

      if (targetServingId === null && input.grams !== null && input.grams > 0) {
        const isMl = input.food.baseUnit === 'ml';
        const customServing: FoodServingOption = {
          id: '__custom_inline__',
          label: input.servingDescription,
          unit: isMl ? 'ml' : 'g',
          amount: input.grams,
          ...(isMl ? { mlVolume: input.grams } : { gramWeight: input.grams }),
        };
        targetFood = {
          ...input.food,
          servings: [...input.food.servings, customServing],
        };
        targetServingId = customServing.id;
        targetServings = 1;
      }

      if (dates.length === 1) {
        await core.quickLogFood({
          food: targetFood,
          diaryDate: dates[0] ?? date,
          mealSlotId: input.mealSlotId,
          mealName: input.meal,
          servingId: targetServingId,
          servings: targetServings,
          note: input.note,
        });
      } else {
        await core.logFoodAcrossDates({
          food: targetFood,
          dates,
          mealSlotId: input.mealSlotId,
          mealName: input.meal,
          servingId: targetServingId,
          servings: targetServings,
          note: input.note,
        });
      }
      await invalidateNutrition();
    },
    [core, date, invalidateNutrition],
  );

  const handleQuickAdd = useCallback(
    async (input: QuickAddSubmitInput) => {
      await core.quickAddNutrition({
        diaryDate: input.diaryDate,
        mealSlotId: input.mealSlotId,
        mealName: input.meal,
        label: input.name,
        calories: input.nutrients.energy_kcal?.value ?? 0,
        protein: input.nutrients.protein?.value ?? 0,
        carbs: input.nutrients.carbohydrates?.value ?? 0,
        fat: input.nutrients.fat?.value ?? 0,
        fiberG: input.nutrients.fiber?.value,
        sugarAlcoholsG: input.nutrients.sugar_alcohols?.value,
        note: input.note,
      });
      await invalidateNutrition();
    },
    [core, invalidateNutrition],
  );

  const handleDeleteEntry = useCallback(
    async (entryId: string) => {
      await core.deleteDiaryEntry(entryId);
      await invalidateNutrition();
    },
    [core, invalidateNutrition],
  );

  const handleMoveEntry = useCallback(
    async (entryId: string, targetMealSlotId: string) => {
      await core.moveDiaryEntry({
        entryId,
        targetDate: date,
        targetMealSlotId,
      });
      await invalidateNutrition();
    },
    [core, date, invalidateNutrition],
  );

  const handleCreateMealSlot = useCallback(
    async (label: string) => {
      await core.createMealSlot({ label });
      await invalidateNutrition();
    },
    [core, invalidateNutrition],
  );

  const handleCopyMeal = useCallback(
    async (mealSlotId: string, targetDate: string) => {
      await core.copyMeal({
        sourceDate: date,
        sourceMealSlotId: mealSlotId,
        targetDate,
        targetMealSlotId: mealSlotId,
      });
      await invalidateNutrition();
    },
    [core, date, invalidateNutrition],
  );

  const handleCopyFromYesterday = useCallback(
    async (mealSlotId: string) => {
      await core.copyPreviousMeal({
        targetDate: date,
        mealSlotId,
      });
      await invalidateNutrition();
    },
    [core, date, invalidateNutrition],
  );

  const handleBulkDelete = useCallback(
    async (entryIds: string[]) => {
      await core.bulkDeleteEntries(entryIds);
      await invalidateNutrition();
    },
    [core, invalidateNutrition],
  );

  const handleBulkMove = useCallback(
    async (entryIds: string[], targetMealSlotId: string) => {
      await core.bulkMoveEntries({
        entryIds,
        targetDate: date,
        targetMealSlotId,
      });
      await invalidateNutrition();
    },
    [core, date, invalidateNutrition],
  );

  const handleBulkCopy = useCallback(
    async (
      entryIds: string[],
      targetDate: string,
      targetMealSlotId?: string | null,
    ) => {
      await core.bulkCopyEntries({
        entryIds,
        targetDate,
        targetMealSlotId,
      });
      await invalidateNutrition();
    },
    [core, invalidateNutrition],
  );

  const handleBulkDuplicate = useCallback(
    async (entryIds: string[]) => {
      await core.bulkDuplicateEntries({ entryIds });
      await invalidateNutrition();
    },
    [core, invalidateNutrition],
  );

  const handleSaveNote = useCallback(
    async (content: string, mealSlotId: string | null) => {
      const existing = dayQuery.data?.notes.find(
        (n) => (n.mealSlotId ?? null) === mealSlotId,
      );
      await core.saveFoodNote({
        id: existing?.id,
        diaryDate: date,
        mealSlotId,
        content,
      });
      await invalidateNutrition();
    },
    [core, date, dayQuery.data?.notes, invalidateNutrition],
  );

  const handleToggleHideTimestamps = useCallback(
    async (hidden: boolean) => {
      await core.setNutritionPrefs({ timestampsEnabled: !hidden });
      await invalidateNutrition();
    },
    [core, invalidateNutrition],
  );

  const handleToggleFavorite = useCallback(
    async (food: CanonicalFoodItem) => {
      await core.toggleFavoriteFood({
        foodId: food.id,
        provider: food.provider,
        externalId: food.externalId,
        name: food.name,
        brand: food.brand,
        addedAt: core.repo.runtime.now(),
      });
      await invalidateNutrition();
    },
    [core, invalidateNutrition],
  );

  const handleCreateCustomFood = useCallback(
    async (input: FoodCreatorSubmitInput): Promise<CanonicalFoodItem> => {
      const created = input.id
        ? await core.updateUserFood(input.id, {
            name: input.name,
            brand: input.brand,
            barcode: input.barcode,
            baseQuantity: input.baseQuantity,
            baseUnit: input.baseUnit,
            nutrients: input.nutrients,
            servings: input.servings,
            visibility: input.visibility,
          })
        : await core.createUserFood({
            name: input.name,
            brand: input.brand,
            barcode: input.barcode,
            baseQuantity: input.baseQuantity,
            baseUnit: input.baseUnit,
            nutrients: input.nutrients,
            servings: input.servings,
            visibility: input.visibility,
          });
      await invalidateNutrition();
      await runSearch(activeQueryRef.current, false);
      return userFoodToCanonical(created);
    },
    [core, invalidateNutrition, runSearch],
  );

  const handleReportFoodError = useCallback(
    async (
      food: CanonicalFoodItem,
      reason: FoodReportReason,
      comment?: string,
    ) => {
      await core.submitFoodReport({
        provider: food.provider,
        externalId: food.externalId ?? food.id,
        barcode: food.barcode,
        foodName: food.name,
        reason,
        comment,
      });
    },
    [core],
  );

  // Wave 2 handlers: Saved Meals, Recipes, Goals
  const handleLogSavedMeal = useCallback(
    async (savedMealId: string, scale: number) => {
      const defaultSlot = dayQuery.data?.slots[0] ?? null;
      await advanced.logSavedMeal({
        savedMealId,
        diaryDate: date,
        mealSlotId: defaultSlot?.id ?? null,
        mealName: defaultSlot?.label,
        scale,
      });
      await invalidateNutrition();
    },
    [advanced, date, dayQuery.data?.slots, invalidateNutrition],
  );

  const handleDeleteSavedMeal = useCallback(
    async (savedMealId: string) => {
      await advanced.deleteSavedMeal(savedMealId);
      await invalidateNutrition();
    },
    [advanced, invalidateNutrition],
  );

  const handleSaveRecipe = useCallback(
    async (input: CreateRecipeInput) => {
      if (editingRecipe) {
        await advanced.updateRecipe(editingRecipe.recipe.id, input);
      } else {
        await advanced.createRecipe(input);
      }
      setEditingRecipe(undefined);
      setMealsSubView('LIST');
      await invalidateNutrition();
    },
    [advanced, editingRecipe, invalidateNutrition],
  );

  const handleLogRecipeServing = useCallback(
    async (recipeId: string, servings: number) => {
      const defaultSlot = dayQuery.data?.slots[0] ?? null;
      await advanced.logRecipeServing({
        recipeId,
        diaryDate: date,
        mealSlotId: defaultSlot?.id ?? null,
        mealName: defaultSlot?.label,
        servings,
      });
      await invalidateNutrition();
    },
    [advanced, date, dayQuery.data?.slots, invalidateNutrition],
  );

  const handleConfirmImportedRecipe = useCallback(
    async (payload: ConfirmedBulkImportPayload) => {
      const ingredients: RecipeIngredientDraft[] = payload.proposals.map(
        (proposal, position) => ({
          position,
          rawText: proposal.rawLine,
          foodProvider: 'INTERNAL',
          foodExternalId: proposal.matchedFoodId,
          foodName: proposal.matchedFoodName ?? proposal.parsedName,
          servingDescription:
            proposal.parsedQuantity !== null && proposal.parsedUnit
              ? `${proposal.parsedQuantity} ${proposal.parsedUnit}`
              : '100 g',
          servings: 1,
          gramWeight: proposal.parsedQuantity ?? undefined,
          nutrients: { energy_kcal: { value: 0, unit: 'kcal' } },
        }),
      );
      await advanced.confirmAndCreateImportedRecipe({
        confirmed: true,
        name: payload.recipeName,
        description: payload.description,
        totalServings: payload.totalServings,
        prepMinutes: payload.prepMinutes,
        cookMinutes: payload.cookMinutes,
        instructions: payload.instructions,
        sourceUrl: payload.sourceUrl,
        sourceType: payload.sourceType,
        ingredients,
      });
      setMealsSubView('LIST');
      await invalidateNutrition();
    },
    [advanced, invalidateNutrition],
  );

  const handleSaveGoal = useCallback(
    async (input: SaveNutritionGoalInput) => {
      await advanced.saveNutritionGoal(input);
      await invalidateNutrition();
    },
    [advanced, invalidateNutrition],
  );

  const handleConfirmMealScan = useCallback(
    async (payload: MealScanConfirmPayload) => {
      await smartHealth.smartLogging.confirmMealScan(payload);
      await invalidateNutrition();
      await queryClient.invalidateQueries({ queryKey: ['today'] });
      await queryClient.invalidateQueries({ queryKey: ['progress'] });
      setSection('DIARY');
    },
    [invalidateNutrition, queryClient, smartHealth],
  );

  const handleParseVoiceTranscript = useCallback(
    async (transcript: string) =>
      smartHealth.smartLogging.transcribeAndParseVoice({
        manualTranscript: transcript,
        locale,
        diaryDate: date,
      }),
    [date, locale, smartHealth],
  );

  const handleConfirmVoiceLog = useCallback(
    async (payload: VoiceLogConfirmPayload) => {
      await smartHealth.smartLogging.confirmVoiceLog(payload);
      await invalidateNutrition();
      await queryClient.invalidateQueries({ queryKey: ['today'] });
      await queryClient.invalidateQueries({ queryKey: ['progress'] });
      setSection('DIARY');
    },
    [invalidateNutrition, queryClient, smartHealth],
  );

  const diarySharingQuery = useQuery({
    queryKey: ['diary-sharing', social.ownerId],
    enabled: section === 'SHARING',
    queryFn: async () => {
      const [permissions, shareLinks] = await Promise.all([
        social.diarySharing.listPermissions(),
        social.diarySharing.listLinks(),
      ]);
      return { permissions, shareLinks };
    },
  });

  const handleCreateDiarySharePermission = useCallback(
    async (input: DiarySharePermissionFormPayload) => {
      await social.diarySharing.createPermission({
        scope: input.scope,
        shareCalories: input.shareCalories,
        shareMacros: input.shareMacros,
        shareFoods: input.shareFoods,
        shareWater: input.shareWater,
      });
      await queryClient.invalidateQueries({ queryKey: ['diary-sharing'] });
      await queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    [queryClient, social],
  );

  const handleRevokeDiarySharePermission = useCallback(
    async (permissionId: string) => {
      await social.diarySharing.revokePermission(permissionId);
      await queryClient.invalidateQueries({ queryKey: ['diary-sharing'] });
      await queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    [queryClient, social],
  );

  const handleCreateDiaryShareLink = useCallback(
    async (input: DiaryShareLinkFormPayload) => {
      const created = await social.diarySharing.createLink(input);
      setLastShareToken({
        linkId: created.link.id,
        rawToken: created.rawToken,
      });
      await queryClient.invalidateQueries({ queryKey: ['diary-sharing'] });
      await queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    [queryClient, social],
  );

  const handleRevokeDiaryShareLink = useCallback(
    async (linkId: string) => {
      await social.diarySharing.revokeLink(linkId);
      await queryClient.invalidateQueries({ queryKey: ['diary-sharing'] });
      await queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    [queryClient, social],
  );

  const dayData = dayQuery.data;
  const mealSlots = useMemo(
    () =>
      (dayData?.slots ?? []).map((slot) => ({
        ...slot,
        label: mealSlotLabel(slot, locale),
      })),
    [dayData?.slots, locale],
  );
  const dayEntries = useMemo(() => {
    if (!dayData) return [];
    const ordered: typeof dayData.unassignedEntries = [];
    for (const slot of dayData.slots) {
      ordered.push(...(dayData.entriesBySlot[slot.id] ?? []));
    }
    ordered.push(...dayData.unassignedEntries);
    return ordered;
  }, [dayData]);

  const loggedDates = useMemo(
    () =>
      new Set(
        (weekSummaryQuery.data ?? [])
          .filter((d) => d.entryCount > 0)
          .map((d) => d.diaryDate),
      ),
    [weekSummaryQuery.data],
  );

  if (dayQuery.isPending && !dayQuery.data) {
    return <Label>{t('loading')}</Label>;
  }

  if (dayQuery.isError && !dayQuery.data)
    return (
      <Button title={t('retry')} onPress={() => void dayQuery.refetch()} />
    );
  const activeGoal = goalQuery.data?.activeGoal ?? null;
  const computedGoal = goalQuery.data?.computedGoal ?? null;
  const fr = locale === 'fr';
  const sections: Record<NutritionSectionTab, string> = {
    DIARY: t('diaryNav'),
    SMART_LOG: t('nutritionTabSmartLog'),
    MEALS_RECIPES: t('nutritionTabMeals'),
    GOALS: t('nutritionTabGoals'),
    ANALYTICS: t('nutritionTabAnalytics'),
    SHARING: t('diarySharingAction'),
  };
  function open(next: NutritionSectionTab) {
    setToolsOpen(false);
    setSection(next);
    if (next === 'MEALS_RECIPES') {
      setMealsSubView('LIST');
      setEditingRecipe(undefined);
    }
  }
  const menuTitle = fr ? 'Outils du journal' : 'Journal tools';
  return (
    <View style={{ gap: 14 }}>
      {section !== 'DIARY' && (
        <CircleAction
          icon="arrow-left"
          label={fr ? 'Retour au journal' : 'Back to journal'}
          onPress={() => open('DIARY')}
        />
      )}
      <Heading
        testID="diary-screen"
        title={sections[section]}
        action={
          <CircleAction
            icon="ellipsis"
            label={menuTitle}
            testID="diary-tools"
            onPress={() => setToolsOpen(true)}
          />
        }
      />
      <Sheet
        title={menuTitle}
        visible={toolsOpen}
        onClose={() => setToolsOpen(false)}
      >
        <Group>
          <MenuRow
            label={t('smartLogScanAction')}
            icon="utensils"
            onPress={() => {
              setSmartLogMode('SCAN');
              open('SMART_LOG');
            }}
          />
          <MenuRow
            label={t('smartLogVoiceAction')}
            icon="notebook"
            onPress={() => {
              setSmartLogMode('VOICE');
              open('SMART_LOG');
            }}
          />
          <MenuRow
            label={sections.MEALS_RECIPES}
            icon="book-open"
            onPress={() => open('MEALS_RECIPES')}
          />
          {onOpenPlan && (
            <MenuRow
              label={t('planTabMealPlan')}
              icon="calendar-days"
              onPress={() => {
                setToolsOpen(false);
                onOpenPlan();
              }}
            />
          )}
          <MenuRow
            label={sections.GOALS}
            icon="activity"
            onPress={() => open('GOALS')}
          />
          <MenuRow
            label={sections.ANALYTICS}
            icon="chart-no-axes-column-increasing"
            onPress={() => open('ANALYTICS')}
          />
          <MenuRow
            label={sections.SHARING}
            icon="share-2"
            onPress={() => open('SHARING')}
          />
        </Group>
      </Sheet>

      {section === 'DIARY' && (
        <>
          <DiaryView
            initialAction={initialAction}
            calorieGoal={computedGoal?.effectiveCalories}
            date={date}
            todayDate={resolvedToday}
            mealSlots={mealSlots}
            entries={dayEntries}
            notes={dayData?.notes ?? []}
            loggedDates={loggedDates}
            dailyTotals={dayData?.dayTotals.nutrients}
            hideTimestamps={!(dayData?.prefs.timestampsEnabled ?? true)}
            userAllergens={resolvedUserAllergens}
            locale={locale}
            searchResults={searchResults}
            recentFoods={listsQuery.data?.recentFoods ?? []}
            frequentFoods={listsQuery.data?.frequentFoods ?? []}
            favoriteFoods={listsQuery.data?.favoriteFoods ?? []}
            myFoods={listsQuery.data?.myFoods ?? []}
            favoriteIds={listsQuery.data?.favoriteIds}
            providerStatus={providerStatus}
            searchLoading={searchLoading}
            searchHasMore={searchHasMore}
            searchLoadingMore={searchLoadingMore}
            searchDebounceMs={searchDebounceMs}
            onChangeDate={setDate}
            onToggleHideTimestamps={handleToggleHideTimestamps}
            onCreateMealSlot={handleCreateMealSlot}
            onCopyMeal={handleCopyMeal}
            onCopyFromYesterday={handleCopyFromYesterday}
            onQuickAdd={handleQuickAdd}
            onLogFood={handleLogFood}
            onQuickLogFood={handleQuickLogFood}
            onDeleteEntry={handleDeleteEntry}
            onMoveEntry={handleMoveEntry}
            onBulkDelete={handleBulkDelete}
            onBulkMove={handleBulkMove}
            onBulkCopy={handleBulkCopy}
            onBulkDuplicate={handleBulkDuplicate}
            onSaveNote={handleSaveNote}
            onSearchFoods={handleSearchFoods}
            onSearchLoadMore={handleSearchLoadMore}
            onBarcodeLookup={handleBarcodeLookup}
            onToggleFavorite={handleToggleFavorite}
            onCreateCustomFood={handleCreateCustomFood}
            onReportFoodError={handleReportFoodError}
          />
        </>
      )}

      {section === 'SMART_LOG' && (
        <View style={{ gap: 12 }}>
          <Row>
            <Button
              title={t('smartLogVoiceAction')}
              selected={smartLogMode === 'VOICE'}
              secondary={smartLogMode !== 'VOICE'}
              onPress={() => setSmartLogMode('VOICE')}
            />
            <Button
              title={t('smartLogScanAction')}
              selected={smartLogMode === 'SCAN'}
              secondary={smartLogMode !== 'SCAN'}
              onPress={() => setSmartLogMode('SCAN')}
            />
          </Row>
          {smartLogMode === 'SCAN' ? (
            <MealScanView
              locale={locale}
              diaryDate={date}
              provider={smartHealth.smartLogging.mealVisionProvider}
              onConfirmLog={handleConfirmMealScan}
              onCancel={() => setSection('DIARY')}
            />
          ) : (
            <VoiceLogView
              locale={locale}
              diaryDate={date}
              speechProvider={smartHealth.smartLogging.speechProvider}
              onParseTranscript={handleParseVoiceTranscript}
              onConfirmLog={handleConfirmVoiceLog}
              onCancel={() => setSection('DIARY')}
            />
          )}
        </View>
      )}

      {section === 'SHARING' && (
        <View style={{ gap: 12 }}>
          <Button
            title={t('close')}
            secondary
            onPress={() => setSection('DIARY')}
          />
          <DiarySharingView
            locale={locale}
            permissions={diarySharingQuery.data?.permissions ?? []}
            shareLinks={diarySharingQuery.data?.shareLinks ?? []}
            lastCreatedToken={lastShareToken}
            onCreatePermission={handleCreateDiarySharePermission}
            onRevokePermission={handleRevokeDiarySharePermission}
            onCreateLink={handleCreateDiaryShareLink}
            onRevokeLink={handleRevokeDiaryShareLink}
          />
        </View>
      )}

      {section === 'MEALS_RECIPES' && mealsSubView === 'LIST' && (
        <View style={{ gap: 12 }}>
          <SavedMealsView
            savedMeals={mealsRecipesQuery.data?.savedMeals ?? []}
            locale={locale}
            onLogSavedMeal={handleLogSavedMeal}
            onDeleteSavedMeal={handleDeleteSavedMeal}
          />
          <Card>
            <Label large>{t('nutritionRecipesSection')}</Label>
            <Row>
              <Button
                title={t('nutritionNewRecipe')}
                onPress={() => {
                  setEditingRecipe(undefined);
                  setMealsSubView('RECIPE_EDITOR');
                }}
              />
              <Button
                title={t('nutritionImportRecipe')}
                secondary
                onPress={() => setMealsSubView('IMPORT')}
              />
            </Row>
            {(mealsRecipesQuery.data?.recipes ?? []).map((item) => (
              <Card key={item.recipe.id}>
                <Label>{item.recipe.name}</Label>
                <Label muted>
                  {`${item.recipe.totalServings} × · ${Number((item.nutrition.perServingNutrients.energy_kcal?.value ?? 0).toFixed(1))} kcal`}
                </Label>
                <Row>
                  <Button
                    title={`${t('log')} 1×`}
                    onPress={() => {
                      void handleLogRecipeServing(item.recipe.id, 1);
                    }}
                  />
                  <Button
                    title={`${t('log')} 0.5×`}
                    secondary
                    onPress={() => {
                      void handleLogRecipeServing(item.recipe.id, 0.5);
                    }}
                  />
                  <Button
                    title={t('mealsRecipes.savedMeals.edit')}
                    secondary
                    onPress={() => {
                      setEditingRecipe(item);
                      setMealsSubView('RECIPE_EDITOR');
                    }}
                  />
                </Row>
              </Card>
            ))}
          </Card>
        </View>
      )}

      {section === 'MEALS_RECIPES' && mealsSubView === 'RECIPE_EDITOR' && (
        <RecipeEditor
          initialRecipe={editingRecipe}
          locale={locale}
          onSave={handleSaveRecipe}
          onLogServing={
            editingRecipe
              ? (servings) =>
                  handleLogRecipeServing(editingRecipe.recipe.id, servings)
              : undefined
          }
          onCancel={() => {
            setEditingRecipe(undefined);
            setMealsSubView('LIST');
          }}
        />
      )}

      {section === 'MEALS_RECIPES' && mealsSubView === 'IMPORT' && (
        <BulkIngredientImport
          locale={locale}
          onMatchIngredients={(text) => advanced.matchBulkIngredients(text)}
          onConfirmImport={handleConfirmImportedRecipe}
          onCancel={() => setMealsSubView('LIST')}
        />
      )}

      {section === 'GOALS' && (
        <GoalSettings
          initialGoal={activeGoal}
          locale={locale}
          onSave={handleSaveGoal}
        />
      )}

      {section === 'ANALYTICS' && (
        <View style={{ gap: 12 }}>
          <Row>
            {(
              [
                { key: 'DASHBOARD', label: t('nutritionAnalyticsDashboard') },
                { key: 'DAILY', label: t('nutritionAnalyticsNutrients') },
                { key: 'ANALYSIS', label: t('nutritionAnalyticsFoodAnalysis') },
                { key: 'MEALS', label: t('nutritionAnalyticsByMeal') },
              ] as const
            ).map((sub) => (
              <Button
                key={sub.key}
                title={sub.label}
                secondary={analyticsTab !== sub.key}
                onPress={() => setAnalyticsTab(sub.key)}
              />
            ))}
          </Row>

          {analyticsTab === 'DASHBOARD' && (
            <NutrientDashboard
              entries={dayEntries}
              goal={activeGoal}
              computedGoal={computedGoal}
              mode={dashboardModeOverride ?? activeGoal?.dashboardMode}
              diaryDate={date}
              locale={locale}
              onModeChange={setDashboardModeOverride}
            />
          )}

          {analyticsTab === 'DAILY' && (
            <DailyNutrientView
              entries={dayEntries}
              goal={activeGoal}
              computedGoal={computedGoal}
              diaryDate={date}
              locale={locale}
            />
          )}

          {analyticsTab === 'ANALYSIS' && (
            <FoodAnalysis
              entries={dayEntries}
              diaryDate={date}
              netCarbsRegion={activeGoal?.netCarbsRegion}
              locale={locale}
            />
          )}

          {analyticsTab === 'MEALS' && (
            <MacrosByMeal
              entries={dayEntries}
              slots={mealSlots}
              goal={activeGoal}
              computedGoal={computedGoal}
              diaryDate={date}
              netCarbsRegion={activeGoal?.netCarbsRegion}
              locale={locale}
            />
          )}
        </View>
      )}
    </View>
  );
}
