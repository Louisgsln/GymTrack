import { useCallback, useMemo, useState } from 'react';
import { Share, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Label, Row } from '../../components/ui';
import { APP_NAME } from '../../constants/brand';
import {
  mealPlannerFr,
  tMealPlanner,
  type MealPlannerKey,
} from '../../i18n/mealPlanner';
import { tGrocery } from '../../i18n/grocery';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import {
  restoreGroceryItem,
  transferCheckedToPantry,
  type AddGroceryItemInput,
  type UpsertPantryItemInput,
} from '../../services/groceryList';
import type { AuthSyncServices } from '../../services/authSync';
import {
  assignRecipeToMealPlanSlot,
  type GenerateMealPlanInput,
} from '../../services/mealPlanner';
import { getActiveNutritionGoal } from '../../services/nutritionGoals';
import type { PlanningPhotosServices } from '../../services/planningPhotos';
import { createRecipe } from '../../services/recipes';
import {
  searchExternalRecipes,
  type ExternalRecipeLibraryItem,
} from '../../services/externalRecipeDb';
import type {
  GroceryItem,
  RecipeLibraryItem,
} from '../../types/planningPhotos';
import { usePreferences } from '../../store/preferences';
import { reportError } from '../../utils/errors';
import { localDiaryDate } from '../nutrition/calculations';
import { GroceryListView } from './GroceryListView';
import { MealPlannerView } from './MealPlannerView';
import { PantryView } from './PantryView';
import {
  RecipeLibraryView,
  type InsertRecipeInPlanSelection,
} from './RecipeLibraryView';

export type PlanningSubTab = 'PLANNER' | 'RECIPES' | 'GROCERY' | 'PANTRY';

export interface BoundPlanningViewProps {
  planningPhotos: PlanningPhotosServices;
  authSync?: AuthSyncServices;
  userAllergens?: string[];
  initialSubTab?: PlanningSubTab;
  initialPlanId?: string;
  initialRecipeQuery?: string;
  referenceDate?: string;
}

export type ConnectedPlanningViewProps = Omit<
  BoundPlanningViewProps,
  'planningPhotos' | 'authSync'
>;

export function ConnectedPlanningView(props: ConnectedPlanningViewProps) {
  const { planningPhotos, authSync } = useServices();
  return (
    <BoundPlanningView
      {...props}
      planningPhotos={planningPhotos}
      authSync={authSync}
    />
  );
}

export function BoundPlanningView({
  planningPhotos,
  authSync,
  userAllergens: explicitUserAllergens,
  initialSubTab = 'PLANNER',
  initialPlanId,
  initialRecipeQuery,
  referenceDate,
}: BoundPlanningViewProps) {
  const t = useTranslation();
  const locale = usePreferences((state) => state.locale);
  const queryClient = useQueryClient();

  const todayDate = referenceDate ?? localDiaryDate(new Date());
  const [subTab, setSubTab] = useState<PlanningSubTab>(initialSubTab);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(
    initialPlanId ?? null,
  );
  const [prevInitialPlanId, setPrevInitialPlanId] = useState(initialPlanId);
  if (prevInitialPlanId !== initialPlanId) {
    setPrevInitialPlanId(initialPlanId);
    if (initialPlanId) {
      setSelectedPlanId(initialPlanId);
    }
  }
  const initialRecipeFilter = useMemo(
    () => (initialRecipeQuery ? { query: initialRecipeQuery } : undefined),
    [initialRecipeQuery],
  );
  const [selectedGroceryListId, setSelectedGroceryListId] = useState<
    string | null
  >(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [importedExternalRecipes, setImportedExternalRecipes] = useState<
    RecipeLibraryItem[]
  >([]);

  const recipes = useMemo(
    () => [...importedExternalRecipes, ...planningPhotos.recipeLibrary.list()],
    [importedExternalRecipes, planningPhotos],
  );

  const profileQuery = useQuery({
    queryKey: [
      'planning',
      'userAllergens',
      authSync?.ownerId ?? planningPhotos.ownerId,
    ],
    enabled: Boolean(authSync) && explicitUserAllergens === undefined,
    queryFn: () => authSync!.getUserProfile(),
  });
  const resolvedUserAllergens =
    explicitUserAllergens ?? profileQuery.data?.allergens ?? undefined;

  const goalQuery = useQuery({
    queryKey: ['planning', 'activeGoal', planningPhotos.ownerId],
    queryFn: () =>
      getActiveNutritionGoal(planningPhotos.repo, planningPhotos.ownerId),
  });

  const initialTargets = useMemo(() => {
    const goal = goalQuery.data;
    if (!goal) return undefined;
    return {
      targetCalories: Math.round(goal.targetCalories),
      targetProteinG: Math.round(goal.proteinG),
      targetCarbsG: Math.round(goal.carbsG),
      targetFatG: Math.round(goal.fatG),
    };
  }, [goalQuery.data]);

  const plansQuery = useQuery({
    queryKey: ['planning', 'plans', planningPhotos.ownerId, selectedPlanId],
    enabled:
      subTab === 'PLANNER' || subTab === 'RECIPES' || subTab === 'GROCERY',
    queryFn: async () => {
      const plans = await planningPhotos.mealPlanner.list();
      const activePlanId =
        selectedPlanId && plans.some((p) => p.id === selectedPlanId)
          ? selectedPlanId
          : (plans[0]?.id ?? null);
      const activePlanDetails = activePlanId
        ? await planningPhotos.mealPlanner.getDetails(activePlanId)
        : null;
      return { plans, activePlanDetails };
    },
  });

  const groceriesQuery = useQuery({
    queryKey: [
      'planning',
      'groceries',
      planningPhotos.ownerId,
      selectedGroceryListId,
    ],
    enabled: subTab === 'GROCERY',
    queryFn: async () => {
      const groceryLists = await planningPhotos.grocery.listLists();
      const activeGroceryId =
        selectedGroceryListId &&
        groceryLists.some((l) => l.id === selectedGroceryListId)
          ? selectedGroceryListId
          : (groceryLists[0]?.id ?? null);
      const activeGroceryDetails = activeGroceryId
        ? await planningPhotos.grocery.getListWithItems(activeGroceryId)
        : null;
      return { groceryLists, activeGroceryDetails };
    },
  });

  const pantryQuery = useQuery({
    queryKey: ['planning', 'pantry', planningPhotos.ownerId],
    enabled: subTab === 'PANTRY',
    queryFn: async () => planningPhotos.pantry.list(),
  });

  const invalidatePlans = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['planning', 'plans'] });
  }, [queryClient]);

  const invalidateGroceries = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ['planning', 'groceries'],
    });
  }, [queryClient]);

  const invalidatePantry = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['planning', 'pantry'] });
  }, [queryClient]);

  const handleGeneratePlan = useCallback(
    async (input: GenerateMealPlanInput) => {
      const generated = await planningPhotos.mealPlanner.generate(input);
      setSelectedPlanId(generated.plan.id);
      setBannerMessage(null);
      await invalidatePlans();
    },
    [invalidatePlans, planningPhotos],
  );

  const handleDeletePlan = useCallback(
    async (planId: string) => {
      await planningPhotos.mealPlanner.delete(planId);
      if (selectedPlanId === planId) {
        setSelectedPlanId(null);
      }
      await invalidatePlans();
    },
    [invalidatePlans, planningPhotos, selectedPlanId],
  );

  const handleSwapMeal = useCallback(
    async (mealId: string) => {
      await planningPhotos.mealPlanner.swapMeal({ mealId, locale });
      await invalidatePlans();
    },
    [invalidatePlans, locale, planningPhotos],
  );

  const handleLogMeal = useCallback(
    async (mealId: string, requestId: string) => {
      await planningPhotos.mealPlanner.logMeal({ mealId, requestId });
      await invalidatePlans();
      await queryClient.invalidateQueries({ queryKey: ['nutrition'] });
      await queryClient.invalidateQueries({ queryKey: ['today'] });
      await queryClient.invalidateQueries({ queryKey: ['progress'] });
    },
    [invalidatePlans, planningPhotos, queryClient],
  );

  const handleGenerateGroceryFromPlan = useCallback(
    async (planId: string, planName: string) => {
      const created = await planningPhotos.grocery.generateFromMealPlan({
        mealPlanId: planId,
        name: planName,
        locale,
      });
      setSelectedGroceryListId(created.list.id);
      setBannerMessage(t('planningGroceryGenerated'));
      setSubTab('GROCERY');
      await invalidateGroceries();
    },
    [invalidateGroceries, locale, planningPhotos, t],
  );

  const handleCreateEmptyGroceryList = useCallback(async () => {
    const created = await planningPhotos.grocery.createList({
      name: t('planningSubGrocery'),
    });
    setSelectedGroceryListId(created.list.id);
    setBannerMessage(null);
    await invalidateGroceries();
  }, [invalidateGroceries, planningPhotos, t]);

  const handleToggleChecked = useCallback(
    async (itemId: string, nextChecked: boolean) => {
      await planningPhotos.grocery.toggleChecked(itemId, nextChecked);
      await invalidateGroceries();
    },
    [invalidateGroceries, planningPhotos],
  );

  const handleToggleInPantry = useCallback(
    async (itemId: string, nextInPantry: boolean) => {
      await planningPhotos.grocery.toggleInPantry(itemId, nextInPantry);
      await invalidateGroceries();
    },
    [invalidateGroceries, planningPhotos],
  );

  const handleAddGroceryItem = useCallback(
    async (listId: string, input: AddGroceryItemInput) => {
      await planningPhotos.grocery.addItem(listId, input);
      await invalidateGroceries();
    },
    [invalidateGroceries, planningPhotos],
  );

  const handleDeleteGroceryItem = useCallback(
    async (itemId: string) => {
      await planningPhotos.grocery.deleteItem(itemId);
      await invalidateGroceries();
    },
    [invalidateGroceries, planningPhotos],
  );

  const handleUndoDeleteGroceryItem = useCallback(
    async (item: GroceryItem) => {
      await restoreGroceryItem(
        planningPhotos.db,
        planningPhotos.repo,
        planningPhotos.ownerId,
        item.id,
      );
      await invalidateGroceries();
    },
    [invalidateGroceries, planningPhotos],
  );

  const handleDeleteGroceryList = useCallback(
    async (listId: string) => {
      await planningPhotos.grocery.deleteList(listId);
      if (selectedGroceryListId === listId) {
        setSelectedGroceryListId(null);
      }
      setBannerMessage(null);
      await invalidateGroceries();
    },
    [invalidateGroceries, planningPhotos, selectedGroceryListId],
  );

  const handleTransferCheckedToPantry = useCallback(
    async (listId: string) => {
      const result = await transferCheckedToPantry(
        planningPhotos.db,
        planningPhotos.repo,
        planningPhotos.ownerId,
        listId,
      );
      if (result.transferredCount > 0) {
        setBannerMessage(
          tGrocery(locale, 'grocery.list.transferToPantrySuccess', {
            count: result.transferredCount,
          }),
        );
      }
      await Promise.all([invalidateGroceries(), invalidatePantry()]);
    },
    [invalidateGroceries, invalidatePantry, locale, planningPhotos],
  );

  const handleShareChecklist = useCallback(
    async (text: string, _portableJson: string) => {
      try {
        const Sharing = await import('expo-sharing');
        const fs = await import('expo-file-system');
        if (
          typeof Sharing.isAvailableAsync === 'function' &&
          (await Sharing.isAvailableAsync())
        ) {
          const tempFile = new fs.File(
            fs.Paths.cache,
            `${APP_NAME}-grocery-${todayDate}.txt`,
          );
          tempFile.write(text);
          await Sharing.shareAsync(tempFile.uri, {
            mimeType: 'text/plain',
            dialogTitle: t('planningSubGrocery'),
          });
          return;
        }
      } catch {
        // Fallback to native Share sheet or inline preview
      }

      try {
        if (Share && typeof Share.share === 'function') {
          await Share.share({ message: text });
          return;
        }
      } catch {
        // Fallback to inline shareable preview already shown by GroceryListView
      }

      setBannerMessage(
        locale === 'fr'
          ? 'Liste de courses prête à copier ci-dessous.'
          : 'Grocery checklist ready to copy below.',
      );
    },
    [locale, t, todayDate],
  );

  const handleUpsertPantryItem = useCallback(
    async (input: UpsertPantryItemInput) => {
      await planningPhotos.pantry.upsert(input);
      await invalidatePantry();
    },
    [invalidatePantry, planningPhotos],
  );

  const handleAdjustPantryQuantity = useCallback(
    async (itemId: string, delta: number) => {
      await planningPhotos.pantry.adjustQuantity(itemId, delta);
      await invalidatePantry();
    },
    [invalidatePantry, planningPhotos],
  );

  const handleDeletePantryItem = useCallback(
    async (itemId: string) => {
      await planningPhotos.pantry.delete(itemId);
      await invalidatePantry();
    },
    [invalidatePantry, planningPhotos],
  );

  const handleImportExternalRecipe = useCallback(
    async (recipe: ExternalRecipeLibraryItem) => {
      await createRecipe(
        planningPhotos.db,
        planningPhotos.repo,
        planningPhotos.ownerId,
        {
          name: recipe.title,
          description:
            locale === 'fr' ? recipe.descriptionFr : recipe.descriptionEn,
          totalServings: recipe.totalServings,
          prepMinutes: recipe.prepMinutes,
          cookMinutes: recipe.cookMinutes,
          instructions:
            locale === 'fr'
              ? [...recipe.instructionsFr]
              : [...recipe.instructionsEn],
          sourceUrl: recipe.sourceUrl,
          sourceType: 'WEB_JSONLD',
          tags: [
            ...recipe.dietaryTags,
            ...recipe.mealSlots.map((s) => s.toLowerCase()),
          ],
          ingredients: recipe.ingredients.map((ing, position) => ({
            position,
            foodProvider: 'INTERNAL' as const,
            foodName: ing.name,
            servingDescription: `${ing.quantity} ${ing.unit}`,
            servings: 1,
            gramWeight: ing.gramWeight,
            nutrients: ing.nutrients ?? {},
          })),
        },
      );
      setImportedExternalRecipes((prev) =>
        prev.some((r) => r.id === recipe.id) ? prev : [recipe, ...prev],
      );
      setBannerMessage(
        locale === 'fr'
          ? `Recette « ${recipe.title} » importée depuis TheMealDB.`
          : `Recipe "${recipe.title}" imported from TheMealDB.`,
      );
      await queryClient.invalidateQueries({ queryKey: ['nutrition'] });
    },
    [locale, planningPhotos, queryClient],
  );

  const handleUseRecipeInPlan = useCallback(
    (_recipe: RecipeLibraryItem) => {
      setBannerMessage(
        tMealPlanner(locale, 'mealPlanner.library.noActivePlanNotice'),
      );
      setSubTab('PLANNER');
    },
    [locale],
  );

  const handleInsertRecipeInPlan = useCallback(
    async (selection: InsertRecipeInPlanSelection) => {
      const activePlanId = plansQuery.data?.activePlanDetails?.plan.id;
      if (!activePlanId) {
        setBannerMessage(
          tMealPlanner(locale, 'mealPlanner.library.noActivePlanNotice'),
        );
        setSubTab('PLANNER');
        return;
      }
      const result = await assignRecipeToMealPlanSlot(
        planningPhotos.db,
        planningPhotos.repo,
        planningPhotos.ownerId,
        {
          planId: activePlanId,
          dayId: selection.dayId,
          slotKey: selection.slotKey,
          recipe: selection.recipe,
          mealIdToReplace: selection.mealId,
          locale,
        },
      );
      const title =
        locale === 'fr' ? selection.recipe.titleFr : selection.recipe.titleEn;
      const dayLabel = tMealPlanner(locale, 'mealPlanner.plan.dayLabel', {
        day: result.day.day.dayIndex + 1,
      });
      const slotI18nKey = `mealPlanner.slot.${result.meal.slotKey}`;
      const slotLabel = Object.prototype.hasOwnProperty.call(
        mealPlannerFr,
        slotI18nKey,
      )
        ? tMealPlanner(locale, slotI18nKey as MealPlannerKey)
        : result.meal.slotKey;
      setBannerMessage(
        tMealPlanner(locale, 'mealPlanner.library.insertedInPlan', {
          title,
          day: dayLabel,
          slot: slotLabel,
        }),
      );
      setSubTab('PLANNER');
      await invalidatePlans();
    },
    [invalidatePlans, locale, planningPhotos, plansQuery.data],
  );

  const activeQuery =
    subTab === 'GROCERY'
      ? groceriesQuery
      : subTab === 'PANTRY'
        ? pantryQuery
        : plansQuery;

  if (activeQuery.isPending && !activeQuery.data) {
    return <Label>{t('loading')}</Label>;
  }

  if (activeQuery.isError && !activeQuery.data) {
    return <Label>{t('error')}</Label>;
  }

  const plans = plansQuery.data?.plans ?? [];
  const activePlanDetails = plansQuery.data?.activePlanDetails ?? null;
  const activePlan = activePlanDetails?.plan ?? null;
  const groceryLists = groceriesQuery.data?.groceryLists ?? [];
  const activeGrocery = groceriesQuery.data?.activeGroceryDetails ?? null;
  const pantryItems = pantryQuery.data ?? [];

  const runFireAndForget = (scope: string, task: () => Promise<void>) => {
    void (async () => {
      try {
        await task();
      } catch (error) {
        reportError(scope, error);
        setBannerMessage(t('error'));
      }
    })();
  };

  return (
    <View style={{ gap: 12 }}>
      <Row>
        {(
          [
            { key: 'PLANNER', label: t('planningSubPlanner') },
            { key: 'RECIPES', label: t('planningSubRecipes') },
            { key: 'GROCERY', label: t('planningSubGrocery') },
            { key: 'PANTRY', label: t('planningSubPantry') },
          ] as const
        ).map((tab) => (
          <Button
            key={tab.key}
            title={tab.label}
            selected={subTab === tab.key}
            secondary={subTab !== tab.key}
            onPress={() => {
              setBannerMessage(null);
              setSubTab(tab.key);
            }}
          />
        ))}
      </Row>

      {bannerMessage ? (
        <Card>
          <Label>{bannerMessage}</Label>
        </Card>
      ) : null}

      {subTab === 'PLANNER' && (
        <View style={{ gap: 12 }}>
          {activePlan ? (
            <Button
              title={t('planningGenerateGroceryFromPlan')}
              onPress={() => {
                runFireAndForget('planning.generateGroceryFromPlan', () =>
                  handleGenerateGroceryFromPlan(activePlan.id, activePlan.name),
                );
              }}
            />
          ) : null}
          <MealPlannerView
            plan={activePlanDetails}
            plans={plans}
            userAllergens={resolvedUserAllergens}
            initialTargets={initialTargets}
            locale={locale}
            defaultStartDate={todayDate}
            onGeneratePlan={handleGeneratePlan}
            onSelectPlan={(planId) => setSelectedPlanId(planId)}
            onDeletePlan={handleDeletePlan}
            onSwapMeal={handleSwapMeal}
            onLogMeal={handleLogMeal}
          />
        </View>
      )}

      {subTab === 'RECIPES' && (
        <RecipeLibraryView
          recipes={recipes}
          userAllergens={resolvedUserAllergens}
          activePlan={activePlanDetails}
          initialFilter={initialRecipeFilter}
          locale={locale}
          onUseInPlan={handleUseRecipeInPlan}
          onInsertRecipeInPlan={handleInsertRecipeInPlan}
          onSearchExternalRecipes={(q) => searchExternalRecipes(q)}
          onImportExternalRecipe={handleImportExternalRecipe}
        />
      )}

      {subTab === 'GROCERY' && (
        <View style={{ gap: 12 }}>
          <Row>
            {activePlan ? (
              <Button
                title={t('planningGenerateGroceryFromPlan')}
                onPress={() => {
                  runFireAndForget('planning.generateGroceryFromPlan', () =>
                    handleGenerateGroceryFromPlan(
                      activePlan.id,
                      activePlan.name,
                    ),
                  );
                }}
              />
            ) : null}
            <Button
              title={t('planningCreateEmptyGrocery')}
              secondary
              onPress={() => {
                runFireAndForget('planning.createEmptyGroceryList', () =>
                  handleCreateEmptyGroceryList(),
                );
              }}
            />
          </Row>

          {groceryLists.length > 1 ? (
            <Row>
              {groceryLists.map((list) => (
                <Button
                  key={list.id}
                  title={list.name}
                  selected={activeGrocery?.list.id === list.id}
                  secondary={activeGrocery?.list.id !== list.id}
                  onPress={() => setSelectedGroceryListId(list.id)}
                />
              ))}
            </Row>
          ) : null}

          <GroceryListView
            list={activeGrocery?.list ?? null}
            items={activeGrocery?.items ?? []}
            locale={locale}
            provider={planningPhotos.groceryProviders.getDefault()}
            onToggleChecked={handleToggleChecked}
            onToggleInPantry={handleToggleInPantry}
            onAddItem={
              activeGrocery
                ? (input) => handleAddGroceryItem(activeGrocery.list.id, input)
                : undefined
            }
            onDeleteItem={handleDeleteGroceryItem}
            onUndoDeleteItem={handleUndoDeleteGroceryItem}
            onDeleteList={handleDeleteGroceryList}
            onTransferCheckedToPantry={handleTransferCheckedToPantry}
            onShareChecklist={handleShareChecklist}
          />
        </View>
      )}

      {subTab === 'PANTRY' && (
        <PantryView
          items={pantryItems}
          locale={locale}
          referenceDate={todayDate}
          onUpsertItem={handleUpsertPantryItem}
          onAdjustQuantity={handleAdjustPantryQuantity}
          onDeleteItem={handleDeletePantryItem}
        />
      )}
    </View>
  );
}
