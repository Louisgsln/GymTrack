import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import type {
  AddGroceryItemInput,
  UpsertPantryItemInput,
} from '../../services/groceryList';
import type { AuthSyncServices } from '../../services/authSync';
import type { GenerateMealPlanInput } from '../../services/mealPlanner';
import type { PlanningPhotosServices } from '../../services/planningPhotos';
import { usePreferences } from '../../store/preferences';
import { localDiaryDate } from '../nutrition/calculations';
import { GroceryListView } from './GroceryListView';
import { MealPlannerView } from './MealPlannerView';
import { PantryView } from './PantryView';
import { RecipeLibraryView } from './RecipeLibraryView';

export type PlanningSubTab = 'PLANNER' | 'RECIPES' | 'GROCERY' | 'PANTRY';

export interface BoundPlanningViewProps {
  planningPhotos: PlanningPhotosServices;
  authSync?: AuthSyncServices;
  userAllergens?: string[];
  initialSubTab?: PlanningSubTab;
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
  referenceDate,
}: BoundPlanningViewProps) {
  const t = useTranslation();
  const locale = usePreferences((state) => state.locale);
  const queryClient = useQueryClient();

  const todayDate = referenceDate ?? localDiaryDate(new Date());
  const [subTab, setSubTab] = useState<PlanningSubTab>(initialSubTab);
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [selectedGroceryListId, setSelectedGroceryListId] = useState<
    string | null
  >(null);
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  const recipes = useMemo(
    () => planningPhotos.recipeLibrary.list(),
    [planningPhotos],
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

  const planningQuery = useQuery({
    queryKey: [
      'planning',
      planningPhotos.ownerId,
      selectedPlanId,
      selectedGroceryListId,
    ],
    queryFn: async () => {
      const [plans, groceryLists, pantryItems] = await Promise.all([
        planningPhotos.mealPlanner.list(),
        planningPhotos.grocery.listLists(),
        planningPhotos.pantry.list(),
      ]);

      const activePlanId =
        selectedPlanId && plans.some((p) => p.id === selectedPlanId)
          ? selectedPlanId
          : (plans[0]?.id ?? null);

      const activeGroceryId =
        selectedGroceryListId &&
        groceryLists.some((l) => l.id === selectedGroceryListId)
          ? selectedGroceryListId
          : (groceryLists[0]?.id ?? null);

      const [activePlanDetails, activeGroceryDetails] = await Promise.all([
        activePlanId
          ? planningPhotos.mealPlanner.getDetails(activePlanId)
          : Promise.resolve(null),
        activeGroceryId
          ? planningPhotos.grocery.getListWithItems(activeGroceryId)
          : Promise.resolve(null),
      ]);

      return {
        plans,
        activePlanDetails,
        groceryLists,
        activeGroceryDetails,
        pantryItems,
      };
    },
  });

  const invalidatePlanning = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['planning'] });
  }, [queryClient]);

  const handleGeneratePlan = useCallback(
    async (input: GenerateMealPlanInput) => {
      const generated = await planningPhotos.mealPlanner.generate(input);
      setSelectedPlanId(generated.plan.id);
      setBannerMessage(null);
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos],
  );

  const handleDeletePlan = useCallback(
    async (planId: string) => {
      await planningPhotos.mealPlanner.delete(planId);
      if (selectedPlanId === planId) {
        setSelectedPlanId(null);
      }
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos, selectedPlanId],
  );

  const handleSwapMeal = useCallback(
    async (mealId: string) => {
      await planningPhotos.mealPlanner.swapMeal({ mealId, locale });
      await invalidatePlanning();
    },
    [invalidatePlanning, locale, planningPhotos],
  );

  const handleLogMeal = useCallback(
    async (mealId: string, requestId: string) => {
      await planningPhotos.mealPlanner.logMeal({ mealId, requestId });
      await invalidatePlanning();
      await queryClient.invalidateQueries({ queryKey: ['nutrition'] });
      await queryClient.invalidateQueries({ queryKey: ['today'] });
      await queryClient.invalidateQueries({ queryKey: ['progress'] });
    },
    [invalidatePlanning, planningPhotos, queryClient],
  );

  const handleGenerateGroceryFromPlan = useCallback(
    async (planId: string, planName: string) => {
      const created = await planningPhotos.grocery.generateFromMealPlan({
        mealPlanId: planId,
        name: planName,
      });
      setSelectedGroceryListId(created.list.id);
      setBannerMessage(t('planningGroceryGenerated'));
      setSubTab('GROCERY');
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos, t],
  );

  const handleCreateEmptyGroceryList = useCallback(async () => {
    const created = await planningPhotos.grocery.createList({
      name: t('planningSubGrocery'),
    });
    setSelectedGroceryListId(created.list.id);
    setBannerMessage(null);
    await invalidatePlanning();
  }, [invalidatePlanning, planningPhotos, t]);

  const handleToggleChecked = useCallback(
    async (itemId: string, nextChecked: boolean) => {
      await planningPhotos.grocery.toggleChecked(itemId, nextChecked);
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos],
  );

  const handleToggleInPantry = useCallback(
    async (itemId: string, nextInPantry: boolean) => {
      await planningPhotos.grocery.toggleInPantry(itemId, nextInPantry);
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos],
  );

  const handleAddGroceryItem = useCallback(
    async (listId: string, input: AddGroceryItemInput) => {
      await planningPhotos.grocery.addItem(listId, input);
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos],
  );

  const handleDeleteGroceryItem = useCallback(
    async (itemId: string) => {
      await planningPhotos.grocery.deleteItem(itemId);
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos],
  );

  const handleUpsertPantryItem = useCallback(
    async (input: UpsertPantryItemInput) => {
      await planningPhotos.pantry.upsert(input);
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos],
  );

  const handleAdjustPantryQuantity = useCallback(
    async (itemId: string, delta: number) => {
      await planningPhotos.pantry.adjustQuantity(itemId, delta);
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos],
  );

  const handleDeletePantryItem = useCallback(
    async (itemId: string) => {
      await planningPhotos.pantry.delete(itemId);
      await invalidatePlanning();
    },
    [invalidatePlanning, planningPhotos],
  );

  if (planningQuery.isPending && !planningQuery.data) {
    return <Label>{t('loading')}</Label>;
  }

  const data = planningQuery.data;
  if (!data) {
    return <Label>{t('error')}</Label>;
  }

  const activePlan = data.activePlanDetails?.plan ?? null;
  const activeGrocery = data.activeGroceryDetails;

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
                void handleGenerateGroceryFromPlan(
                  activePlan.id,
                  activePlan.name,
                );
              }}
            />
          ) : null}
          <MealPlannerView
            plan={data.activePlanDetails}
            plans={data.plans}
            userAllergens={resolvedUserAllergens}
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
          locale={locale}
        />
      )}

      {subTab === 'GROCERY' && (
        <View style={{ gap: 12 }}>
          <Row>
            {activePlan ? (
              <Button
                title={t('planningGenerateGroceryFromPlan')}
                onPress={() => {
                  void handleGenerateGroceryFromPlan(
                    activePlan.id,
                    activePlan.name,
                  );
                }}
              />
            ) : null}
            <Button
              title={t('planningCreateEmptyGrocery')}
              secondary
              onPress={() => {
                void handleCreateEmptyGroceryList();
              }}
            />
          </Row>

          {data.groceryLists.length > 1 ? (
            <Row>
              {data.groceryLists.map((list) => (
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
          />
        </View>
      )}

      {subTab === 'PANTRY' && (
        <PantryView
          items={data.pantryItems}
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
