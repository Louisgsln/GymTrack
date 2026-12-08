import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  RECIPE_LIBRARY_ALLERGENS,
  RECIPE_LIBRARY_DIETARY_TAGS,
  type RecipeLibraryAllergen,
  type RecipeLibraryDietaryTag,
} from '../../data/recipeLibrary';
import {
  mealPlannerFr,
  tMealPlanner,
  type MealPlannerKey,
} from '../../i18n/mealPlanner';
import { tUiPolish, uiPolishFr, type UiPolishKey } from '../../i18n/uiPolish';
import { evaluateAllergenWarnings } from '../../services/personalization';
import {
  filterRecipeLibrary,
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

export interface RecipeLibraryViewProps {
  recipes: readonly RecipeLibraryItem[];
  locale?: 'fr' | 'en';
  userAllergens?: string[];
  initialFilter?: RecipeLibraryFilter;
  onSelectRecipe?: (recipe: RecipeLibraryItem) => void;
  onUseInPlan?: (recipe: RecipeLibraryItem) => void;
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

export function RecipeLibraryView({
  recipes,
  locale = 'fr',
  userAllergens,
  initialFilter,
  onSelectRecipe,
  onUseInPlan,
  onSearchExternalRecipes,
  onImportExternalRecipe,
}: RecipeLibraryViewProps) {
  const c = useTheme();
  const t = (key: MealPlannerKey, params?: Record<string, string | number>) =>
    tMealPlanner(locale, key, params);

  const [query, setQuery] = useState(initialFilter?.query ?? '');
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
  const [importedIds, setImportedIds] = useState<Record<string, boolean>>({});

  const handleOnlineSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) {
      setOnlineNotice(t('mealPlanner.library.onlineQueryRequired'));
      return;
    }
    setOnlineLoading(true);
    setOnlineNotice(null);
    try {
      const result = onSearchExternalRecipes
        ? await onSearchExternalRecipes(trimmed)
        : await searchExternalRecipes(trimmed);
      setOnlineRecipes(result.recipes);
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
    if (onImportExternalRecipe) {
      await onImportExternalRecipe(recipe);
    }
    setImportedIds((prev) => ({ ...prev, [recipe.id]: true }));
  };

  const parsedMaxPrep = useMemo(() => {
    const trimmed = maxPrepText.trim();
    if (!trimmed) return undefined;
    const numeric = Number(trimmed);
    return Number.isFinite(numeric) && numeric >= 0 ? numeric : undefined;
  }, [maxPrepText]);

  const filteredRecipes = useMemo(
    () =>
      filterRecipeLibrary(
        {
          ...(query.trim() ? { query: query.trim() } : {}),
          ...(mealSlot !== 'ALL' ? { mealSlot } : {}),
          ...(budgetLevel !== 'ALL' ? { budgetLevel } : {}),
          ...(parsedMaxPrep !== undefined
            ? { maxPrepMinutes: parsedMaxPrep }
            : {}),
          ...(dietaryPreferences.length > 0 ? { dietaryPreferences } : {}),
          ...(allergensExcluded.length > 0 ? { allergensExcluded } : {}),
        },
        recipes,
      ),
    [
      recipes,
      query,
      mealSlot,
      budgetLevel,
      parsedMaxPrep,
      dietaryPreferences,
      allergensExcluded,
    ],
  );

  const resetFilters = () => {
    setQuery('');
    setMealSlot('ALL');
    setBudgetLevel('ALL');
    setMaxPrepText('');
    setDietaryPreferences([]);
    setAllergensExcluded([]);
    setOnlineRecipes([]);
    setOnlineNotice(null);
  };

  const dash = t('mealPlanner.dash');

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

      {onlineRecipes.length > 0 ? (
        <View style={styles.section}>
          <Label large>
            {t('mealPlanner.library.onlineResultsTitle', {
              count: onlineRecipes.length,
            })}
          </Label>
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
                  {onUseInPlan ? (
                    <Button
                      title={`${t('mealPlanner.library.useInPlan')} — ${recipe.title}`}
                      secondary
                      onPress={() => onUseInPlan(recipe)}
                    />
                  ) : null}
                </Row>
              </Card>
            );
          })}
        </View>
      ) : null}

      {filteredRecipes.length === 0 ? (
        <Card>
          <Label muted>{t('mealPlanner.library.empty')}</Label>
        </Card>
      ) : (
        filteredRecipes.map((recipe) => {
          const title = locale === 'fr' ? recipe.titleFr : recipe.titleEn;
          const description =
            locale === 'fr' ? recipe.descriptionFr : recipe.descriptionEn;
          const instructions =
            locale === 'fr' ? recipe.instructionsFr : recipe.instructionsEn;
          const perServing = nutrientsToNutrientValues(
            recipe.nutrientsPerServing,
          );
          const isExpanded = expandedId === recipe.id;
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
                    return Object.prototype.hasOwnProperty.call(
                      mealPlannerFr,
                      key,
                    )
                      ? t(key as MealPlannerKey)
                      : a;
                  })
                  .join(', ')
              : '';

          return (
            <Card key={recipe.id}>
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
                  ·{' '}
                  {t(
                    `mealPlanner.budget.${recipe.budgetLevel}` as MealPlannerKey,
                  )}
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
                  <Text
                    style={[styles.allergenWarningTitle, { color: c.danger }]}
                  >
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
                  {formatMetric(perServing.calories, dash)}{' '}
                  {t('mealPlanner.kcal')}
                </Text>
                <Text style={[styles.macroSecondary, { color: c.muted }]}>
                  {t('mealPlanner.shortProtein')}{' '}
                  {formatMetric(perServing.proteinG, dash)}g ·{' '}
                  {t('mealPlanner.shortCarbs')}{' '}
                  {formatMetric(perServing.carbsG, dash)}g ·{' '}
                  {t('mealPlanner.shortFat')}{' '}
                  {formatMetric(perServing.fatG, dash)}g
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
                  onPress={() => {
                    const next = isExpanded ? null : recipe.id;
                    setExpandedId(next);
                    if (next && onSelectRecipe) {
                      onSelectRecipe(recipe);
                    }
                  }}
                />
                {onUseInPlan ? (
                  <Button
                    title={`${t('mealPlanner.library.useInPlan')} — ${title}`}
                    onPress={() => onUseInPlan(recipe)}
                  />
                ) : null}
              </Row>

              {isExpanded ? (
                <View
                  style={[
                    styles.detailsBox,
                    { backgroundColor: c.background, borderColor: c.border },
                  ]}
                >
                  <Label large>
                    {t('mealPlanner.library.ingredientsTitle')}
                  </Label>
                  {recipe.ingredients.map((ingredient, idx) => (
                    <Text
                      key={`${recipe.id}-ing-${idx}`}
                      style={[styles.detailLine, { color: c.text }]}
                    >
                      • {ingredient.name}: {ingredient.quantity}{' '}
                      {ingredient.unit} (
                      {formatIngredientCategory(ingredient.category, locale)})
                    </Text>
                  ))}

                  <Label large>
                    {t('mealPlanner.library.instructionsTitle')}
                  </Label>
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
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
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
