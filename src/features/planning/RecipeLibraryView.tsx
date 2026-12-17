import { memo, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { StyleSheet, View, type ListRenderItemInfo } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { VirtualList } from '../../components/VirtualList';
import {
  localizeIngredientName,
  RECIPE_LIBRARY_ALLERGENS,
  RECIPE_LIBRARY_DIETARY_TAGS,
  type RecipeLibraryAllergen,
  type RecipeLibraryDietaryTag,
} from '../../data/recipeLibrary';
import { tGrocery } from '../../i18n/grocery';
import {
  mealPlannerFr,
  tMealPlanner,
  type MealPlannerKey,
} from '../../i18n/mealPlanner';
import { tUiPolish, uiPolishFr, type UiPolishKey } from '../../i18n/uiPolish';
import { normalizeFoodSearchText } from '../nutrition/providers/types';
import type { MealPlanDetails } from '../../services/mealPlanner';
import { evaluateAllergenWarnings } from '../../services/personalization';
import {
  filterRecipeLibrary,
  normalizeMealSlotKey,
  type RecipeLibraryFilter,
} from '../../services/recipeLibrary';
import {
  searchExternalRecipes,
  type ExternalRecipeLibraryItem,
  type ExternalRecipeSearchResult,
} from '../../services/externalRecipeDb';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { nutrientsToNutrientValues } from '../../types/nutrition';
import type {
  MealPlanBudgetLevel,
  RecipeLibraryItem,
} from '../../types/planningPhotos';

const SLOT_OPTIONS = ['ALL', 'BREAKFAST', 'LUNCH', 'DINNER', 'SNACKS'] as const;
const BUDGET_OPTIONS: readonly ('ALL' | MealPlanBudgetLevel)[] = [
  'ALL',
  'LOW',
  'MEDIUM',
  'FLEXIBLE',
] as const;
const PICKER_SLOTS = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACKS'] as const;

const recipeKeyExtractor = (recipe: RecipeLibraryItem) => recipe.id;

function RecipeListSeparator() {
  return <View style={styles.recipeSeparator} />;
}

export interface InsertRecipeInPlanSelection {
  recipe: RecipeLibraryItem;
  dayId: string;
  slotKey: string;
  mealId?: string;
}

export interface RecipeLibraryViewProps {
  recipes: readonly RecipeLibraryItem[];
  locale?: 'fr' | 'en';
  userAllergens?: string[];
  activePlan?: MealPlanDetails | null;
  initialFilter?: RecipeLibraryFilter;
  onSelectRecipe?: (recipe: RecipeLibraryItem) => void;
  onUseInPlan?: (recipe: RecipeLibraryItem) => void;
  onInsertRecipeInPlan?: (
    selection: InsertRecipeInPlanSelection,
  ) => Promise<void> | void;
  onSearchExternalRecipes?: (
    query: string,
  ) => Promise<ExternalRecipeSearchResult>;
  onImportExternalRecipe?: (
    recipe: ExternalRecipeLibraryItem,
  ) => Promise<void> | void;
}

function formatMetric(value: number | undefined, dash: string): string {
  if (value === undefined || !Number.isFinite(value)) return dash;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function toggleListValue(list: readonly string[], value: string): string[] {
  return list.includes(value)
    ? list.filter((item) => item !== value)
    : [...list, value];
}

function formatAllergenTag(tag: string, locale: 'fr' | 'en'): string {
  const key = `uiPolish.allergen.tag.${tag}`;
  return Object.prototype.hasOwnProperty.call(uiPolishFr, key)
    ? tUiPolish(locale, key as UiPolishKey)
    : tag;
}

function formatIngredientCategory(
  category: string,
  locale: 'fr' | 'en',
): string {
  const key = `mealPlanner.library.category.${category}`;
  if (Object.prototype.hasOwnProperty.call(mealPlannerFr, key)) {
    return tMealPlanner(locale, key as MealPlannerKey);
  }
  const cleaned = category.toLowerCase().replace(/_/g, ' ').trim();
  return cleaned.length > 0
    ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
    : category;
}

interface RecipePlanPickerBoxProps {
  recipe: RecipeLibraryItem;
  displayTitle: string;
  locale: 'fr' | 'en';
  activePlan: MealPlanDetails;
  selectedDayId: string | null;
  selectedSlotKey: string;
  insertingToPlan: boolean;
  onSelectDay: (dayId: string) => void;
  onSelectSlot: (slotKey: string) => void;
  onConfirm: (recipe: RecipeLibraryItem) => void;
  onCancel: () => void;
}

function RecipePlanPickerBox({
  recipe,
  displayTitle,
  locale,
  activePlan,
  selectedDayId,
  selectedSlotKey,
  insertingToPlan,
  onSelectDay,
  onSelectSlot,
  onConfirm,
  onCancel,
}: RecipePlanPickerBoxProps) {
  const c = useTheme();
  const t = (key: MealPlannerKey, params?: Record<string, string | number>) =>
    tMealPlanner(locale, key, params);
  return (
    <View
      testID={`recipe-plan-picker-${recipe.id}`}
      style={[
        styles.detailsBox,
        { backgroundColor: c.background, borderColor: c.accent },
      ]}
    >
      <Label large>
        {t('mealPlanner.library.pickSlotTitle', { title: displayTitle })}
      </Label>
      <Label muted>{t('mealPlanner.library.pickDayLabel')}</Label>
      <Row>
        {activePlan.days.map((dayEntry) => {
          const isSelected = selectedDayId === dayEntry.day.id;
          return (
            <Button
              key={dayEntry.day.id}
              testID={`recipe-pick-day-${dayEntry.day.dayIndex}`}
              title={`${t('mealPlanner.plan.dayLabel', {
                day: dayEntry.day.dayIndex + 1,
              })} · ${dayEntry.day.diaryDate}`}
              secondary={!isSelected}
              selected={isSelected}
              disabled={insertingToPlan}
              onPress={() => onSelectDay(dayEntry.day.id)}
            />
          );
        })}
      </Row>
      <Label muted>{t('mealPlanner.library.pickSlotLabel')}</Label>
      <Row>
        {PICKER_SLOTS.map((slot) => {
          const isSelected = selectedSlotKey === slot;
          return (
            <Button
              key={slot}
              testID={`recipe-pick-slot-${slot}`}
              title={t(`mealPlanner.slot.${slot}` as MealPlannerKey)}
              secondary={!isSelected}
              selected={isSelected}
              disabled={insertingToPlan}
              onPress={() => onSelectSlot(slot)}
            />
          );
        })}
      </Row>
      <Row>
        <Button
          testID="recipe-confirm-insert-in-plan"
          title={t('mealPlanner.library.confirmInsertInPlan')}
          disabled={insertingToPlan}
          onPress={() => onConfirm(recipe)}
        />
        <Button
          title={t('mealPlanner.library.cancelInsertInPlan')}
          secondary
          disabled={insertingToPlan}
          onPress={onCancel}
        />
      </Row>
    </View>
  );
}

interface RecipeLibraryCardProps {
  recipe: RecipeLibraryItem;
  locale: 'fr' | 'en';
  dash: string;
  userAllergens?: string[];
  isExpanded: boolean;
  canUseInPlan: boolean;
  showPlanPicker: boolean;
  activePlan: MealPlanDetails | null;
  selectedDayId: string | null;
  selectedSlotKey: string;
  insertingToPlan: boolean;
  onToggleExpand: (recipe: RecipeLibraryItem, isExpanded: boolean) => void;
  onOpenPlanPicker: (recipe: RecipeLibraryItem) => void;
  onSelectDay: (dayId: string) => void;
  onSelectSlot: (slotKey: string) => void;
  onConfirmPlanInsert: (recipe: RecipeLibraryItem) => void;
  onCancelPlanPicker: () => void;
}

const RecipeLibraryCard = memo(function RecipeLibraryCard({
  recipe,
  locale,
  dash,
  userAllergens,
  isExpanded,
  canUseInPlan,
  showPlanPicker,
  activePlan,
  selectedDayId,
  selectedSlotKey,
  insertingToPlan,
  onToggleExpand,
  onOpenPlanPicker,
  onSelectDay,
  onSelectSlot,
  onConfirmPlanInsert,
  onCancelPlanPicker,
}: RecipeLibraryCardProps) {
  const c = useTheme();
  const t = (key: MealPlannerKey, params?: Record<string, string | number>) =>
    tMealPlanner(locale, key, params);

  const title = locale === 'fr' ? recipe.titleFr : recipe.titleEn;
  const description =
    locale === 'fr' ? recipe.descriptionFr : recipe.descriptionEn;
  const instructions =
    locale === 'fr' ? recipe.instructionsFr : recipe.instructionsEn;
  const perServing = nutrientsToNutrientValues(recipe.nutrientsPerServing);
  const allergenEval = evaluateAllergenWarnings(
    recipe.allergens,
    userAllergens,
    locale,
  );
  const allergenList =
    recipe.allergens.length > 0
      ? recipe.allergens
          .map((a) => {
            const key = `mealPlanner.allergen.${a}`;
            return Object.prototype.hasOwnProperty.call(mealPlannerFr, key)
              ? t(key as MealPlannerKey)
              : a;
          })
          .join(', ')
      : '';

  return (
    <Card>
      <View style={styles.headerBlock}>
        <Label large>{title}</Label>
        <Label muted>{description}</Label>
        <Label muted>
          {t('mealPlanner.library.prepAndCook', {
            prep: recipe.prepMinutes,
            cook: recipe.cookMinutes,
          })}{' '}
          ·{' '}
          {t('mealPlanner.library.servings', {
            count: recipe.totalServings,
          })}{' '}
          · {t(`mealPlanner.budget.${recipe.budgetLevel}` as MealPlannerKey)}
        </Label>
        <Label muted>
          {recipe.allergens.length === 0
            ? t('mealPlanner.library.allergenFree')
            : t('mealPlanner.library.allergensLabel', {
                list: allergenList,
              })}
        </Label>
      </View>

      {allergenEval.hasWarning ? (
        <View
          testID={`recipe-allergen-warning-${recipe.id}`}
          accessibilityRole="alert"
          style={[
            styles.allergenWarningBox,
            { backgroundColor: c.raised, borderColor: c.danger },
          ]}
        >
          <Text style={[styles.allergenWarningTitle, { color: c.danger }]}>
            {tUiPolish(locale, 'uiPolish.allergen.warningTitle')}
          </Text>
          <Text style={[styles.detailLine, { color: c.text }]}>
            {tUiPolish(locale, 'uiPolish.allergen.matchedLabel', {
              list: allergenEval.matchedAllergens
                .map((tag) => formatAllergenTag(tag, locale))
                .join(', '),
            })}
          </Text>
          <Text style={[styles.detailLine, { color: c.muted }]}>
            {allergenEval.disclaimer}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.macroBox,
          { backgroundColor: c.background, borderColor: c.border },
        ]}
      >
        <Text style={[styles.macroTitle, { color: c.muted }]}>
          {t('mealPlanner.library.perServing')}
        </Text>
        <Text style={[styles.macroPrimary, { color: c.text }]}>
          {formatMetric(perServing.calories, dash)} {t('mealPlanner.kcal')}
        </Text>
        <Text style={[styles.macroSecondary, { color: c.muted }]}>
          {t('mealPlanner.shortProtein')}{' '}
          {formatMetric(perServing.proteinG, dash)}g ·{' '}
          {t('mealPlanner.shortCarbs')} {formatMetric(perServing.carbsG, dash)}g
          · {t('mealPlanner.shortFat')} {formatMetric(perServing.fatG, dash)}g
          {perServing.fiberG !== undefined
            ? ` · ${t('mealPlanner.shortFiber')} ${formatMetric(perServing.fiberG, dash)}g`
            : ''}
        </Text>
      </View>

      <Row>
        <Button
          title={`${
            isExpanded
              ? t('mealPlanner.library.hideDetails')
              : t('mealPlanner.library.viewDetails')
          } — ${title}`}
          secondary
          onPress={() => onToggleExpand(recipe, isExpanded)}
        />
        {canUseInPlan ? (
          <Button
            title={`${t('mealPlanner.library.useInPlan')} — ${title}`}
            onPress={() => onOpenPlanPicker(recipe)}
          />
        ) : null}
      </Row>

      {showPlanPicker && activePlan && activePlan.days.length > 0 ? (
        <RecipePlanPickerBox
          recipe={recipe}
          displayTitle={title}
          locale={locale}
          activePlan={activePlan}
          selectedDayId={selectedDayId}
          selectedSlotKey={selectedSlotKey}
          insertingToPlan={insertingToPlan}
          onSelectDay={onSelectDay}
          onSelectSlot={onSelectSlot}
          onConfirm={onConfirmPlanInsert}
          onCancel={onCancelPlanPicker}
        />
      ) : null}

      {isExpanded ? (
        <View
          style={[
            styles.detailsBox,
            { backgroundColor: c.background, borderColor: c.border },
          ]}
        >
          <Label large>{t('mealPlanner.library.ingredientsTitle')}</Label>
          {recipe.ingredients.map((ingredient, idx) => (
            <Text
              key={`${recipe.id}-ing-${idx}`}
              style={[styles.detailLine, { color: c.text }]}
            >
              • {localizeIngredientName(ingredient.name, locale)}:{' '}
              {ingredient.quantity}{' '}
              {tGrocery(locale, `grocery.unit.${ingredient.unit}`)} (
              {formatIngredientCategory(ingredient.category, locale)})
            </Text>
          ))}

          <Label large>{t('mealPlanner.library.instructionsTitle')}</Label>
          {instructions.map((step, idx) => (
            <Text
              key={`${recipe.id}-step-${idx}`}
              style={[styles.detailLine, { color: c.muted }]}
            >
              {idx + 1}. {step}
            </Text>
          ))}
        </View>
      ) : null}
    </Card>
  );
});

export function RecipeLibraryView({
  recipes,
  locale = 'fr',
  userAllergens,
  activePlan = null,
  initialFilter,
  onSelectRecipe,
  onUseInPlan,
  onInsertRecipeInPlan,
  onSearchExternalRecipes,
  onImportExternalRecipe,
}: RecipeLibraryViewProps) {
  const c = useTheme();
  const t = (key: MealPlannerKey, params?: Record<string, string | number>) =>
    tMealPlanner(locale, key, params);

  const [query, setQuery] = useState(initialFilter?.query ?? '');
  const deferredQuery = useDeferredValue(query);
  const [prevInitialQuery, setPrevInitialQuery] = useState(
    initialFilter?.query,
  );
  if (prevInitialQuery !== initialFilter?.query) {
    setPrevInitialQuery(initialFilter?.query);
    if (initialFilter?.query !== undefined) {
      setQuery(initialFilter.query);
    }
  }
  const [mealSlot, setMealSlot] = useState<string>(
    initialFilter?.mealSlot ?? 'ALL',
  );
  const [budgetLevel, setBudgetLevel] = useState<'ALL' | MealPlanBudgetLevel>(
    initialFilter?.budgetLevel ?? 'ALL',
  );
  const [maxPrepText, setMaxPrepText] = useState(
    initialFilter?.maxPrepMinutes !== undefined
      ? String(initialFilter.maxPrepMinutes)
      : '',
  );
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>([
    ...(initialFilter?.dietaryPreferences ?? []),
  ]);
  const [allergensExcluded, setAllergensExcluded] = useState<string[]>([
    ...(initialFilter?.allergensExcluded ?? []),
  ]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [onlineRecipes, setOnlineRecipes] = useState<
    ExternalRecipeLibraryItem[]
  >([]);
  const [onlineLoading, setOnlineLoading] = useState(false);
  const [onlineNotice, setOnlineNotice] = useState<string | null>(null);
  const [onlineTranslatedInfo, setOnlineTranslatedInfo] = useState<{
    from: string;
    to: string;
  } | null>(null);
  const [importedIds, setImportedIds] = useState<Record<string, boolean>>({});
  const [pickingRecipeId, setPickingRecipeId] = useState<string | null>(null);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);
  const [selectedSlotKey, setSelectedSlotKey] = useState<string>('LUNCH');
  const [insertingToPlan, setInsertingToPlan] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const openPlanPicker = useCallback(
    (recipe: RecipeLibraryItem) => {
      setActionError(null);
      if (!onInsertRecipeInPlan) {
        onUseInPlan?.(recipe);
        return;
      }
      if (!activePlan || activePlan.days.length === 0) {
        onUseInPlan?.(recipe);
        return;
      }
      const defaultDay = activePlan.days[0]!;
      const defaultSlot =
        recipe.mealSlots[0] !== undefined
          ? normalizeMealSlotKey(recipe.mealSlots[0])
          : 'LUNCH';
      setPickingRecipeId(recipe.id);
      setSelectedDayId(defaultDay.day.id);
      setSelectedSlotKey(defaultSlot);
    },
    [activePlan, onInsertRecipeInPlan, onUseInPlan],
  );

  const confirmPlanInsert = useCallback(
    async (recipe: RecipeLibraryItem) => {
      if (!onInsertRecipeInPlan || !activePlan || insertingToPlan) return;
      const resolvedDay =
        activePlan.days.find((entry) => entry.day.id === selectedDayId) ??
        activePlan.days[0];
      if (!resolvedDay) return;
      const matchingMeal = resolvedDay.meals.find(
        (meal) =>
          normalizeMealSlotKey(meal.slotKey) ===
          normalizeMealSlotKey(selectedSlotKey),
      );
      setActionError(null);
      setInsertingToPlan(true);
      try {
        await onInsertRecipeInPlan({
          recipe,
          dayId: resolvedDay.day.id,
          slotKey: selectedSlotKey,
          ...(matchingMeal ? { mealId: matchingMeal.id } : {}),
        });
        setPickingRecipeId(null);
      } catch {
        setActionError(tMealPlanner(locale, 'mealPlanner.errorGeneric'));
      } finally {
        setInsertingToPlan(false);
      }
    },
    [
      activePlan,
      insertingToPlan,
      locale,
      onInsertRecipeInPlan,
      selectedDayId,
      selectedSlotKey,
    ],
  );

  const handleConfirmPlanInsert = useCallback(
    (recipe: RecipeLibraryItem) => {
      void confirmPlanInsert(recipe);
    },
    [confirmPlanInsert],
  );

  const handleCancelPlanPicker = useCallback(() => {
    setPickingRecipeId(null);
  }, []);

  const handleToggleExpand = useCallback(
    (recipe: RecipeLibraryItem, isExpanded: boolean) => {
      const next = isExpanded ? null : recipe.id;
      setExpandedId(next);
      if (next && onSelectRecipe) {
        onSelectRecipe(recipe);
      }
    },
    [onSelectRecipe],
  );

  const handleOnlineSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) {
      setOnlineNotice(t('mealPlanner.library.onlineQueryRequired'));
      return;
    }
    setOnlineLoading(true);
    setOnlineNotice(null);
    setOnlineTranslatedInfo(null);
    try {
      const result = onSearchExternalRecipes
        ? await onSearchExternalRecipes(trimmed)
        : await searchExternalRecipes(trimmed);
      setOnlineRecipes(result.recipes);
      if (result.translatedQuery) {
        setOnlineTranslatedInfo({ from: trimmed, to: result.translatedQuery });
      }
      if (result.status === 'OFFLINE') {
        setOnlineNotice(t('mealPlanner.library.onlineOffline'));
      } else if (result.status === 'UNAVAILABLE') {
        setOnlineNotice(t('mealPlanner.library.onlineUnavailable'));
      } else if (result.recipes.length === 0) {
        setOnlineNotice(t('mealPlanner.library.onlineEmpty'));
      }
    } catch {
      setOnlineRecipes([]);
      setOnlineNotice(t('mealPlanner.library.onlineUnavailable'));
    } finally {
      setOnlineLoading(false);
    }
  };

  const handleImportOnline = async (recipe: ExternalRecipeLibraryItem) => {
    setActionError(null);
    try {
      if (onImportExternalRecipe) {
        await onImportExternalRecipe(recipe);
      }
      setImportedIds((prev) => ({ ...prev, [recipe.id]: true }));
    } catch {
      setActionError(t('mealPlanner.errorGeneric'));
    }
  };

  const parsedMaxPrep = useMemo(() => {
    const trimmed = maxPrepText.trim();
    if (!trimmed) return undefined;
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) && numeric >= 0 ? numeric : undefined;
  }, [maxPrepText]);

  const recipeHaystackById = useMemo(() => {
    const map = new Map<string, string>();
    for (const recipe of recipes) {
      map.set(
        recipe.id,
        normalizeFoodSearchText(
          [
            recipe.title,
            recipe.titleFr,
            recipe.titleEn,
            recipe.descriptionFr,
            recipe.descriptionEn,
            ...recipe.dietaryTags,
            ...recipe.ingredients.flatMap((ingredient) => [
              ingredient.name,
              ingredient.normalizedName,
              localizeIngredientName(ingredient.name, 'fr'),
            ]),
          ].join(' '),
        ),
      );
    }
    return map;
  }, [recipes]);

  const filteredRecipes = useMemo(() => {
    const baseFiltered = filterRecipeLibrary(
      {
        ...(mealSlot !== 'ALL' ? { mealSlot } : {}),
        ...(budgetLevel !== 'ALL' ? { budgetLevel } : {}),
        ...(parsedMaxPrep !== undefined
          ? { maxPrepMinutes: parsedMaxPrep }
          : {}),
        ...(dietaryPreferences.length > 0 ? { dietaryPreferences } : {}),
        ...(allergensExcluded.length > 0 ? { allergensExcluded } : {}),
      },
      recipes,
    );
    const normalizedQuery = deferredQuery.trim()
      ? normalizeFoodSearchText(deferredQuery.trim())
      : '';
    if (!normalizedQuery) return baseFiltered;
    return baseFiltered.filter((recipe) =>
      (recipeHaystackById.get(recipe.id) ?? '').includes(normalizedQuery),
    );
  }, [
    recipes,
    recipeHaystackById,
    deferredQuery,
    mealSlot,
    budgetLevel,
    parsedMaxPrep,
    dietaryPreferences,
    allergensExcluded,
  ]);

  const resetFilters = () => {
    setQuery('');
    setMealSlot('ALL');
    setBudgetLevel('ALL');
    setMaxPrepText('');
    setDietaryPreferences([]);
    setAllergensExcluded([]);
    setOnlineRecipes([]);
    setOnlineNotice(null);
    setOnlineTranslatedInfo(null);
    setActionError(null);
  };

  const renderPlanPicker = (
    recipe: RecipeLibraryItem,
    displayTitle: string,
  ) => {
    if (
      pickingRecipeId !== recipe.id ||
      !onInsertRecipeInPlan ||
      !activePlan ||
      activePlan.days.length === 0
    ) {
      return null;
    }
    return (
      <RecipePlanPickerBox
        recipe={recipe}
        displayTitle={displayTitle}
        locale={locale}
        activePlan={activePlan}
        selectedDayId={selectedDayId}
        selectedSlotKey={selectedSlotKey}
        insertingToPlan={insertingToPlan}
        onSelectDay={setSelectedDayId}
        onSelectSlot={setSelectedSlotKey}
        onConfirm={handleConfirmPlanInsert}
        onCancel={handleCancelPlanPicker}
      />
    );
  };

  const dash = t('mealPlanner.dash');
  const canUseInPlan = Boolean(onInsertRecipeInPlan || onUseInPlan);

  const renderRecipeItem = useCallback(
    ({ item: recipe }: ListRenderItemInfo<RecipeLibraryItem>) => {
      const isPicking =
        pickingRecipeId === recipe.id &&
        Boolean(onInsertRecipeInPlan) &&
        Boolean(activePlan && activePlan.days.length > 0);
      return (
        <RecipeLibraryCard
          recipe={recipe}
          locale={locale}
          dash={dash}
          userAllergens={userAllergens}
          isExpanded={expandedId === recipe.id}
          canUseInPlan={canUseInPlan}
          showPlanPicker={isPicking}
          activePlan={isPicking ? activePlan : null}
          selectedDayId={isPicking ? selectedDayId : null}
          selectedSlotKey={isPicking ? selectedSlotKey : 'LUNCH'}
          insertingToPlan={isPicking ? insertingToPlan : false}
          onToggleExpand={handleToggleExpand}
          onOpenPlanPicker={openPlanPicker}
          onSelectDay={setSelectedDayId}
          onSelectSlot={setSelectedSlotKey}
          onConfirmPlanInsert={handleConfirmPlanInsert}
          onCancelPlanPicker={handleCancelPlanPicker}
        />
      );
    },
    [
      activePlan,
      canUseInPlan,
      dash,
      expandedId,
      handleCancelPlanPicker,
      handleConfirmPlanInsert,
      handleToggleExpand,
      insertingToPlan,
      locale,
      onInsertRecipeInPlan,
      openPlanPicker,
      pickingRecipeId,
      selectedDayId,
      selectedSlotKey,
      userAllergens,
    ],
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerBlock}>
        <Label large>{t('mealPlanner.library.title')}</Label>
        <Label muted>{t('mealPlanner.library.subtitle')}</Label>
        {userAllergens && userAllergens.length > 0 ? (
          <Text style={[styles.detailLine, { color: c.muted }]}>
            {evaluateAllergenWarnings([], userAllergens, locale).disclaimer}
          </Text>
        ) : null}
      </View>

      <Card>
        <Field
          label={t('mealPlanner.library.search')}
          placeholder={t('mealPlanner.library.searchPlaceholder')}
          value={query}
          onChangeText={setQuery}
        />

        <Field
          label={t('mealPlanner.form.maxPrep')}
          keyboardType="numeric"
          value={maxPrepText}
          onChangeText={setMaxPrepText}
        />

        <View style={styles.section}>
          <Label muted>{t('mealPlanner.library.slotFilterLabel')}</Label>
          <Row>
            {SLOT_OPTIONS.map((slot) => {
              const selected = mealSlot === slot;
              return (
                <Button
                  key={slot}
                  title={t(`mealPlanner.slot.${slot}` as MealPlannerKey)}
                  secondary={!selected}
                  selected={selected}
                  onPress={() => setMealSlot(slot)}
                />
              );
            })}
          </Row>
        </View>

        <View style={styles.section}>
          <Label muted>{t('mealPlanner.form.budget')}</Label>
          <Row>
            {BUDGET_OPTIONS.map((budget) => {
              const selected = budgetLevel === budget;
              return (
                <Button
                  key={budget}
                  title={t(`mealPlanner.budget.${budget}` as MealPlannerKey)}
                  secondary={!selected}
                  selected={selected}
                  onPress={() => setBudgetLevel(budget)}
                />
              );
            })}
          </Row>
        </View>

        <View style={styles.section}>
          <Label muted>{t('mealPlanner.form.dietaryPreferences')}</Label>
          <Row>
            {RECIPE_LIBRARY_DIETARY_TAGS.map((tag: RecipeLibraryDietaryTag) => {
              const selected = dietaryPreferences.includes(tag);
              return (
                <Button
                  key={tag}
                  title={t(`mealPlanner.diet.${tag}` as MealPlannerKey)}
                  secondary={!selected}
                  selected={selected}
                  onPress={() =>
                    setDietaryPreferences((prev) => toggleListValue(prev, tag))
                  }
                />
              );
            })}
          </Row>
        </View>

        <View style={styles.section}>
          <Label muted>{t('mealPlanner.form.allergensExcluded')}</Label>
          <Row>
            {RECIPE_LIBRARY_ALLERGENS.map((allergen: RecipeLibraryAllergen) => {
              const selected = allergensExcluded.includes(allergen);
              return (
                <Button
                  key={allergen}
                  title={t(
                    `mealPlanner.allergen.${allergen}` as MealPlannerKey,
                  )}
                  secondary={!selected}
                  selected={selected}
                  onPress={() =>
                    setAllergensExcluded((prev) =>
                      toggleListValue(prev, allergen),
                    )
                  }
                />
              );
            })}
          </Row>
        </View>

        <Row>
          <Label muted>
            {t('mealPlanner.library.resultsCount', {
              count: filteredRecipes.length,
            })}
          </Label>
          <Button
            title={
              onlineLoading
                ? t('mealPlanner.library.onlineSearching')
                : t('mealPlanner.library.onlineSearchButton')
            }
            disabled={onlineLoading}
            onPress={() => {
              void handleOnlineSearch();
            }}
          />
          <Button
            title={t('mealPlanner.library.resetFilters')}
            secondary
            onPress={resetFilters}
          />
        </Row>
        {onlineNotice ? <Label muted>{onlineNotice}</Label> : null}
      </Card>

      {actionError ? (
        <Card>
          <Text
            testID="recipe-library-action-error"
            accessibilityRole="alert"
            style={[styles.detailLine, { color: c.danger }]}
          >
            {actionError}
          </Text>
        </Card>
      ) : null}

      {onlineRecipes.length > 0 ? (
        <View style={styles.section}>
          <Label large>
            {t('mealPlanner.library.onlineResultsTitle', {
              count: onlineRecipes.length,
            })}
          </Label>
          <Label muted>{t('mealPlanner.library.onlineDisclaimer')}</Label>
          {onlineTranslatedInfo ? (
            <Label muted>
              {t('mealPlanner.library.onlineTranslatedQuery', {
                from: onlineTranslatedInfo.from,
                to: onlineTranslatedInfo.to,
              })}
            </Label>
          ) : null}
          {onlineRecipes.map((recipe) => {
            const perServing = nutrientsToNutrientValues(
              recipe.nutrientsPerServing,
            );
            const isImported = Boolean(importedIds[recipe.id]);
            return (
              <Card key={recipe.id}>
                <View style={styles.headerBlock}>
                  <Label muted>{t('mealPlanner.library.onlineBadge')}</Label>
                  <Label large>{recipe.title}</Label>
                  <Label muted>
                    {locale === 'fr'
                      ? recipe.descriptionFr
                      : recipe.descriptionEn}
                  </Label>
                  <Label muted>
                    {formatMetric(perServing.calories, dash)}{' '}
                    {t('mealPlanner.kcal')} · {t('mealPlanner.shortProtein')}{' '}
                    {formatMetric(perServing.proteinG, dash)}g ·{' '}
                    {t('mealPlanner.shortCarbs')}{' '}
                    {formatMetric(perServing.carbsG, dash)}g ·{' '}
                    {t('mealPlanner.shortFat')}{' '}
                    {formatMetric(perServing.fatG, dash)}g
                  </Label>
                </View>
                <Row>
                  <Button
                    title={
                      isImported
                        ? t('mealPlanner.library.onlineImportedBadge')
                        : `${t('mealPlanner.library.onlineImportButton')} — ${recipe.title}`
                    }
                    disabled={isImported}
                    onPress={() => {
                      void handleImportOnline(recipe);
                    }}
                  />
                  {onInsertRecipeInPlan || onUseInPlan ? (
                    <Button
                      title={`${t('mealPlanner.library.useInPlan')} — ${recipe.title}`}
                      secondary
                      onPress={() => openPlanPicker(recipe)}
                    />
                  ) : null}
                </Row>
                {renderPlanPicker(recipe, recipe.title)}
              </Card>
            );
          })}
        </View>
      ) : null}

      <VirtualList
        testID="recipe-library-list"
        data={filteredRecipes}
        keyExtractor={recipeKeyExtractor}
        renderItem={renderRecipeItem}
        ItemSeparatorComponent={RecipeListSeparator}
        ListEmptyComponent={
          <Card>
            <Label muted>{t('mealPlanner.library.empty')}</Label>
          </Card>
        }
        initialNumToRender={8}
        maxToRenderPerBatch={8}
        windowSize={5}
        keyboardShouldPersistTaps="handled"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  recipeSeparator: {
    height: spacing.md,
  },
  headerBlock: {
    gap: spacing.xs,
  },
  section: {
    gap: spacing.xs,
  },
  macroBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  macroTitle: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  macroPrimary: {
    fontSize: typography.title,
    fontWeight: '700',
  },
  macroSecondary: {
    fontSize: typography.caption,
  },
  detailsBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  detailLine: {
    fontSize: typography.caption,
  },
  allergenWarningBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  allergenWarningTitle: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
});
