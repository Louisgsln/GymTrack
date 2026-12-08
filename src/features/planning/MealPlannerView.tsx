import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { EmptyArtwork } from '../../components/EmptyArtwork';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { localDiaryDate } from '../nutrition/calculations';
import {
  RECIPE_LIBRARY_ALLERGENS,
  RECIPE_LIBRARY_DIETARY_TAGS,
  RECIPE_LIBRARY_ITEMS,
  type RecipeLibraryAllergen,
  type RecipeLibraryDietaryTag,
} from '../../data/recipeLibrary';
import {
  mealPlannerFr,
  tMealPlanner,
  type MealPlannerKey,
} from '../../i18n/mealPlanner';
import { tUiPolish, uiPolishFr, type UiPolishKey } from '../../i18n/uiPolish';
import type {
  GenerateMealPlanInput,
  MealPlanDetails,
} from '../../services/mealPlanner';
import { evaluateAllergenWarnings } from '../../services/personalization';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { nutrientsToNutrientValues } from '../../types/nutrition';
import type {
  MealPlan,
  MealPlanBudgetLevel,
  MealPlanMeal,
} from '../../types/planningPhotos';
import { DomainError } from '../../utils/errors';

const MEALS_PER_DAY_OPTIONS = [1, 2, 3, 4, 5, 6] as const;
const BUDGET_OPTIONS: readonly MealPlanBudgetLevel[] = [
  'LOW',
  'MEDIUM',
  'FLEXIBLE',
] as const;

export interface MealPlannerViewProps {
  plan?: MealPlanDetails | null;
  plans?: readonly MealPlan[];
  locale?: 'fr' | 'en';
  userAllergens?: string[];
  defaultStartDate?: string;
  initialTargets?: {
    targetCalories?: number;
    targetProteinG?: number;
    targetCarbsG?: number;
    targetFatG?: number;
  };
  onGeneratePlan?: (input: GenerateMealPlanInput) => Promise<void> | void;
  onSelectPlan?: (planId: string) => void;
  onDeletePlan?: (planId: string) => Promise<void> | void;
  onSwapMeal?: (mealId: string) => Promise<void> | void;
  onLogMeal?: (mealId: string, requestId: string) => Promise<void> | void;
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

function shiftIsoDate(iso: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  date.setUTCDate(date.getUTCDate() + deltaDays);
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function nextMondayIso(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  const day = date.getUTCDay();
  const daysUntilMonday = day === 0 ? 1 : 8 - day;
  return shiftIsoDate(iso, daysUntilMonday);
}

const ALLERGEN_ALIAS_MAP: Record<string, RecipeLibraryAllergen> = {
  gluten: 'gluten',
  wheat: 'gluten',
  ble: 'gluten',
  blé: 'gluten',
  dairy: 'dairy',
  milk: 'dairy',
  lait: 'dairy',
  lactose: 'dairy',
  'produits laitiers': 'dairy',
  egg: 'eggs',
  eggs: 'eggs',
  oeuf: 'eggs',
  oeufs: 'eggs',
  œuf: 'eggs',
  œufs: 'eggs',
  fish: 'fish',
  poisson: 'fish',
  shellfish: 'shellfish',
  crustaces: 'shellfish',
  crustacés: 'shellfish',
  soy: 'soy',
  soya: 'soy',
  soja: 'soy',
  tree_nuts: 'tree_nuts',
  'tree nuts': 'tree_nuts',
  nuts: 'tree_nuts',
  noix: 'tree_nuts',
  'fruits a coque': 'tree_nuts',
  'fruits à coque': 'tree_nuts',
  peanut: 'peanuts',
  peanuts: 'peanuts',
  arachide: 'peanuts',
  arachides: 'peanuts',
  sesame: 'sesame',
  sésame: 'sesame',
};

function normalizeUserAllergens(
  raw?: readonly string[],
): RecipeLibraryAllergen[] {
  if (!raw || raw.length === 0) return [];
  const resolved = new Set<RecipeLibraryAllergen>();
  for (const tag of raw) {
    const normalized = tag.trim().toLowerCase();
    const mapped = ALLERGEN_ALIAS_MAP[normalized];
    if (mapped) {
      resolved.add(mapped);
    } else if (
      (RECIPE_LIBRARY_ALLERGENS as readonly string[]).includes(normalized)
    ) {
      resolved.add(normalized as RecipeLibraryAllergen);
    }
  }
  return [...resolved];
}

const RECIPE_ALLERGENS_BY_ID = new Map<string, readonly string[]>(
  RECIPE_LIBRARY_ITEMS.map((item) => [item.id, item.allergens]),
);

function formatAllergenTag(tag: string, locale: 'fr' | 'en'): string {
  const key = `uiPolish.allergen.tag.${tag}`;
  return Object.prototype.hasOwnProperty.call(uiPolishFr, key)
    ? tUiPolish(locale, key as UiPolishKey)
    : tag;
}

function resolveMealAllergens(meal: MealPlanMeal): string[] {
  const fromLibrary = RECIPE_ALLERGENS_BY_ID.get(meal.sourceId);
  if (fromLibrary && fromLibrary.length > 0) {
    return [...fromLibrary];
  }
  const inferred = new Set<string>();
  for (const ingredient of meal.ingredients) {
    if (ingredient.category === 'DAIRY') {
      inferred.add('dairy');
    }
    const lower = ingredient.normalizedName.toLowerCase();
    if (
      /\b(milk|lait|cheese|fromage|yogurt|yaourt|butter|cream|whey)\b/.test(
        lower,
      )
    ) {
      inferred.add('dairy');
    }
    if (/\b(egg|eggs|oeuf|oeufs)\b/.test(lower)) {
      inferred.add('eggs');
    }
    if (
      /\b(wheat|ble|gluten|bread|pain|pasta|pates|flour|farine)\b/.test(lower)
    ) {
      inferred.add('gluten');
    }
    if (/\b(peanut|peanuts|arachide|arachides)\b/.test(lower)) {
      inferred.add('peanuts');
    }
    if (
      /\b(almond|amande|walnut|noix|cashew|hazelnut|pistachio|pecan)\b/.test(
        lower,
      )
    ) {
      inferred.add('tree_nuts');
    }
    if (/\b(soy|soya|soja|tofu|edamame)\b/.test(lower)) {
      inferred.add('soy');
    }
    if (
      /\b(fish|poisson|salmon|saumon|tuna|thon|cod|cabillaud)\b/.test(lower)
    ) {
      inferred.add('fish');
    }
    if (/\b(shrimp|crevette|prawn|crab|lobster|shellfish)\b/.test(lower)) {
      inferred.add('shellfish');
    }
    if (/\b(sesame|tahini)\b/.test(lower)) {
      inferred.add('sesame');
    }
  }
  return [...inferred];
}

export function MealPlannerView({
  plan = null,
  plans = [],
  locale = 'fr',
  userAllergens,
  defaultStartDate,
  initialTargets,
  onGeneratePlan,
  onSelectPlan,
  onDeletePlan,
  onSwapMeal,
  onLogMeal,
}: MealPlannerViewProps) {
  const c = useTheme();
  const t = (key: MealPlannerKey, params?: Record<string, string | number>) =>
    tMealPlanner(locale, key, params);

  const resolvedStartDate = defaultStartDate ?? localDiaryDate(new Date());
  const [formExpanded, setFormExpanded] = useState(!plan);
  const [name, setName] = useState(t('mealPlanner.form.defaultName'));
  const [startDate, setStartDate] = useState(resolvedStartDate);
  const [daysCountText, setDaysCountText] = useState('7');
  const [mealsPerDay, setMealsPerDay] = useState<number>(4);
  const [caloriesOverride, setCaloriesOverride] = useState<string | null>(null);
  const [proteinOverride, setProteinOverride] = useState<string | null>(null);
  const [carbsOverride, setCarbsOverride] = useState<string | null>(null);
  const [fatOverride, setFatOverride] = useState<string | null>(null);
  const [budgetLevel, setBudgetLevel] = useState<MealPlanBudgetLevel>('MEDIUM');
  const [maxPrepText, setMaxPrepText] = useState('');
  const [dietaryPreferences, setDietaryPreferences] = useState<string[]>([]);
  const [allergensOverride, setAllergensOverride] = useState<string[] | null>(
    null,
  );
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(
    null,
  );
  const [selectedDayIndex, setSelectedDayIndex] = useState<number | 'ALL'>(
    'ALL',
  );

  const caloriesText =
    caloriesOverride ?? String(initialTargets?.targetCalories ?? 2200);
  const proteinText =
    proteinOverride ?? String(initialTargets?.targetProteinG ?? 150);
  const carbsText =
    carbsOverride ?? String(initialTargets?.targetCarbsG ?? 230);
  const fatText = fatOverride ?? String(initialTargets?.targetFatG ?? 70);
  const defaultAllergens = useMemo(
    () => normalizeUserAllergens(userAllergens),
    [userAllergens],
  );
  const allergensExcluded = allergensOverride ?? defaultAllergens;

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const actionLockRef = useRef(false);
  const logSeqRef = useRef(0);

  const handleGenerate = async () => {
    if (!onGeneratePlan || actionLockRef.current) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage(t('mealPlanner.form.validationName'));
      return;
    }

    const daysCount = Number(daysCountText);
    if (!Number.isInteger(daysCount) || daysCount < 1 || daysCount > 14) {
      setErrorMessage(t('mealPlanner.form.validationDays'));
      return;
    }

    const targetCalories = Number(caloriesText);
    const targetProteinG = Number(proteinText);
    const targetCarbsG = Number(carbsText);
    const targetFatG = Number(fatText);
    if (
      !Number.isFinite(targetCalories) ||
      targetCalories <= 0 ||
      !Number.isFinite(targetProteinG) ||
      targetProteinG < 0 ||
      !Number.isFinite(targetCarbsG) ||
      targetCarbsG < 0 ||
      !Number.isFinite(targetFatG) ||
      targetFatG < 0
    ) {
      setErrorMessage(t('mealPlanner.form.validationTargets'));
      return;
    }

    let maxPrepMinutes: number | undefined;
    if (maxPrepText.trim()) {
      const parsedPrep = Number(maxPrepText.trim());
      if (!Number.isInteger(parsedPrep) || parsedPrep <= 0) {
        setErrorMessage(t('mealPlanner.form.validationPrep'));
        return;
      }
      maxPrepMinutes = parsedPrep;
    }

    actionLockRef.current = true;
    setBusyKey('generate');
    setErrorMessage(null);
    setFeedback(null);
    try {
      await onGeneratePlan({
        name: trimmedName,
        startDate: startDate.trim(),
        daysCount,
        targetCalories,
        targetProteinG,
        targetCarbsG,
        targetFatG,
        mealsPerDay,
        budgetLevel,
        ...(maxPrepMinutes !== undefined ? { maxPrepMinutes } : {}),
        ...(dietaryPreferences.length > 0 ? { dietaryPreferences } : {}),
        ...(allergensExcluded.length > 0 ? { allergensExcluded } : {}),
        locale,
      });
      setSelectedDayIndex('ALL');
      setFormExpanded(false);
      setFeedback(t('mealPlanner.form.generated'));
    } catch (error) {
      if (
        error instanceof DomainError &&
        error.code === 'NO_ELIGIBLE_RECIPES'
      ) {
        setErrorMessage(t('mealPlanner.errorNoEligibleRecipes'));
      } else {
        setErrorMessage(t('mealPlanner.errorGeneric'));
      }
    } finally {
      actionLockRef.current = false;
      setBusyKey(null);
    }
  };

  const handleSwap = async (mealId: string) => {
    if (!onSwapMeal || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyKey(`swap:${mealId}`);
    setErrorMessage(null);
    setFeedback(null);
    try {
      await onSwapMeal(mealId);
      setFeedback(t('mealPlanner.plan.swapped'));
    } catch (error) {
      if (
        error instanceof DomainError &&
        error.code === 'NO_ELIGIBLE_RECIPES'
      ) {
        setErrorMessage(t('mealPlanner.errorNoEligibleRecipes'));
      } else {
        setErrorMessage(t('mealPlanner.errorGeneric'));
      }
    } finally {
      actionLockRef.current = false;
      setBusyKey(null);
    }
  };

  const handleLog = async (mealId: string) => {
    if (!onLogMeal || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyKey(`log:${mealId}`);
    setErrorMessage(null);
    setFeedback(null);
    logSeqRef.current += 1;
    const requestId = `meal-${mealId}-${logSeqRef.current}`;
    try {
      await onLogMeal(mealId, requestId);
      setFeedback(t('mealPlanner.plan.loggedSuccess'));
    } catch {
      setErrorMessage(t('mealPlanner.errorGeneric'));
    } finally {
      actionLockRef.current = false;
      setBusyKey(null);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    if (!onDeletePlan || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyKey(`delete:${planId}`);
    setErrorMessage(null);
    setFeedback(null);
    try {
      await onDeletePlan(planId);
      setConfirmDeletePlanId(null);
    } catch {
      setErrorMessage(t('mealPlanner.errorGeneric'));
    } finally {
      actionLockRef.current = false;
      setBusyKey(null);
    }
  };

  const dash = t('mealPlanner.dash');
  const visibleDays = plan
    ? selectedDayIndex === 'ALL'
      ? plan.days
      : plan.days.filter((entry) => entry.day.dayIndex === selectedDayIndex)
    : [];

  return (
    <View style={styles.container}>
      <View style={styles.headerBlock}>
        <Label large>{t('mealPlanner.title')}</Label>
        <Label muted>{t('mealPlanner.subtitle')}</Label>
      </View>

      {feedback ? (
        <Text style={[styles.feedback, { color: c.accent }]}>{feedback}</Text>
      ) : null}
      {errorMessage ? (
        <Text style={[styles.feedback, { color: c.danger }]}>
          {errorMessage}
        </Text>
      ) : null}

      <Card>
        <Row>
          <View style={styles.formHeaderText}>
            <Label large>{t('mealPlanner.form.title')}</Label>
          </View>
          <Button
            title={
              formExpanded
                ? t('mealPlanner.form.toggleHide')
                : t('mealPlanner.form.toggleShow')
            }
            secondary
            onPress={() => setFormExpanded((prev) => !prev)}
          />
        </Row>

        {formExpanded ? (
          <>
            <Field
              label={t('mealPlanner.form.name')}
              value={name}
              onChangeText={setName}
            />

            <Row>
              <Field
                label={t('mealPlanner.form.startDate')}
                value={startDate}
                onChangeText={setStartDate}
              />
              <Field
                label={t('mealPlanner.form.daysCount')}
                keyboardType="numeric"
                value={daysCountText}
                onChangeText={setDaysCountText}
              />
            </Row>

            <Row>
              {(
                [
                  {
                    id: 'today',
                    label: t('mealPlanner.form.quickDate.today'),
                    value: resolvedStartDate,
                  },
                  {
                    id: 'tomorrow',
                    label: t('mealPlanner.form.quickDate.tomorrow'),
                    value: shiftIsoDate(resolvedStartDate, 1),
                  },
                  {
                    id: 'next-monday',
                    label: t('mealPlanner.form.quickDate.nextMonday'),
                    value: nextMondayIso(resolvedStartDate),
                  },
                ] as const
              ).map((preset) => {
                const selected = startDate === preset.value;
                return (
                  <Pressable
                    key={preset.id}
                    testID={`meal-planner-date-${preset.id}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${t('mealPlanner.form.startDate')} · ${preset.label}`}
                    accessibilityState={{ selected }}
                    disabled={busyKey !== null}
                    onPress={() => setStartDate(preset.value)}
                    style={[
                      styles.quickChip,
                      {
                        backgroundColor: selected ? c.accent : c.raised,
                        borderColor: selected ? c.accent : c.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.quickChipText,
                        { color: selected ? c.accentText : c.text },
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </Row>

            <Row>
              <Field
                label={t('mealPlanner.form.targetCalories')}
                keyboardType="numeric"
                value={caloriesText}
                onChangeText={setCaloriesOverride}
              />
              <Field
                label={t('mealPlanner.form.targetProtein')}
                keyboardType="numeric"
                value={proteinText}
                onChangeText={setProteinOverride}
              />
            </Row>

            <Row>
              <Field
                label={t('mealPlanner.form.targetCarbs')}
                keyboardType="numeric"
                value={carbsText}
                onChangeText={setCarbsOverride}
              />
              <Field
                label={t('mealPlanner.form.targetFat')}
                keyboardType="numeric"
                value={fatText}
                onChangeText={setFatOverride}
              />
            </Row>

            <Field
              label={t('mealPlanner.form.maxPrep')}
              keyboardType="numeric"
              value={maxPrepText}
              onChangeText={setMaxPrepText}
            />

            <View style={styles.section}>
              <Label muted>{t('mealPlanner.form.mealsPerDay')}</Label>
              <Row>
                {MEALS_PER_DAY_OPTIONS.map((count) => {
                  const selected = mealsPerDay === count;
                  return (
                    <Button
                      key={count}
                      title={`${count}`}
                      secondary={!selected}
                      selected={selected}
                      disabled={busyKey !== null}
                      onPress={() => setMealsPerDay(count)}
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
                      title={t(
                        `mealPlanner.budget.${budget}` as MealPlannerKey,
                      )}
                      secondary={!selected}
                      selected={selected}
                      disabled={busyKey !== null}
                      onPress={() => setBudgetLevel(budget)}
                    />
                  );
                })}
              </Row>
            </View>

            <View style={styles.section}>
              <Label muted>{t('mealPlanner.form.dietaryPreferences')}</Label>
              <Row>
                {RECIPE_LIBRARY_DIETARY_TAGS.map(
                  (tag: RecipeLibraryDietaryTag) => {
                    const selected = dietaryPreferences.includes(tag);
                    return (
                      <Button
                        key={tag}
                        title={t(`mealPlanner.diet.${tag}` as MealPlannerKey)}
                        secondary={!selected}
                        selected={selected}
                        disabled={busyKey !== null}
                        onPress={() =>
                          setDietaryPreferences((prev) =>
                            toggleListValue(prev, tag),
                          )
                        }
                      />
                    );
                  },
                )}
              </Row>
            </View>

            <View style={styles.section}>
              <Label muted>{t('mealPlanner.form.allergensExcluded')}</Label>
              <Row>
                {RECIPE_LIBRARY_ALLERGENS.map(
                  (allergen: RecipeLibraryAllergen) => {
                    const selected = allergensExcluded.includes(allergen);
                    return (
                      <Button
                        key={allergen}
                        title={t(
                          `mealPlanner.allergen.${allergen}` as MealPlannerKey,
                        )}
                        secondary={!selected}
                        selected={selected}
                        disabled={busyKey !== null}
                        onPress={() =>
                          setAllergensOverride((prev) =>
                            toggleListValue(prev ?? defaultAllergens, allergen),
                          )
                        }
                      />
                    );
                  },
                )}
              </Row>
            </View>

            <Button
              title={
                busyKey === 'generate'
                  ? t('mealPlanner.form.generating')
                  : t('mealPlanner.form.generate')
              }
              disabled={busyKey !== null || !onGeneratePlan}
              onPress={() => void handleGenerate()}
            />
          </>
        ) : null}
      </Card>

      {plans.length > 0 ? (
        <Card>
          <Label large>{t('mealPlanner.savedPlans.title')}</Label>
          <Row>
            {plans.map((item) => {
              const isSelected = plan?.plan.id === item.id;
              return (
                <Button
                  key={item.id}
                  title={`${item.name} (${item.startDate})`}
                  secondary={!isSelected}
                  selected={isSelected}
                  disabled={busyKey !== null}
                  onPress={() => onSelectPlan?.(item.id)}
                />
              );
            })}
          </Row>
        </Card>
      ) : null}

      {!plan ? (
        <Card>
          <EmptyArtwork kind="history">
            <Label muted>{t('mealPlanner.plan.empty')}</Label>
          </EmptyArtwork>
        </Card>
      ) : (
        <View style={styles.container}>
          <Card>
            <View style={styles.headerBlock}>
              <Label large>{plan.plan.name}</Label>
              <Label muted>
                {t('mealPlanner.plan.summary', {
                  kcal: formatMetric(plan.averageDailyTotals.calories, dash),
                  p: formatMetric(plan.averageDailyTotals.proteinG, dash),
                  c: formatMetric(plan.averageDailyTotals.carbsG, dash),
                  f: formatMetric(plan.averageDailyTotals.fatG, dash),
                })}
              </Label>
              {userAllergens && userAllergens.length > 0 ? (
                <Text style={[styles.macroSecondary, { color: c.muted }]}>
                  {
                    evaluateAllergenWarnings([], userAllergens, locale)
                      .disclaimer
                  }
                </Text>
              ) : null}
            </View>

            <Row>
              <Button
                title={t('mealPlanner.plan.allDays')}
                secondary={selectedDayIndex !== 'ALL'}
                selected={selectedDayIndex === 'ALL'}
                onPress={() => setSelectedDayIndex('ALL')}
              />
              {plan.days.map((entry) => {
                const selected = selectedDayIndex === entry.day.dayIndex;
                return (
                  <Button
                    key={entry.day.id}
                    title={t('mealPlanner.plan.dayLabel', {
                      day: entry.day.dayIndex + 1,
                    })}
                    secondary={!selected}
                    selected={selected}
                    onPress={() => setSelectedDayIndex(entry.day.dayIndex)}
                  />
                );
              })}
              {onDeletePlan && confirmDeletePlanId !== plan.plan.id ? (
                <Button
                  title={t('mealPlanner.savedPlans.delete')}
                  secondary
                  disabled={busyKey !== null}
                  onPress={() => setConfirmDeletePlanId(plan.plan.id)}
                />
              ) : null}
            </Row>

            {onDeletePlan && confirmDeletePlanId === plan.plan.id ? (
              <View
                style={[
                  styles.allergenWarningBox,
                  { backgroundColor: c.background, borderColor: c.danger },
                ]}
              >
                <Label>{t('mealPlanner.savedPlans.deletePrompt')}</Label>
                <Row>
                  <Button
                    title={t('mealPlanner.savedPlans.deleteConfirm')}
                    disabled={busyKey !== null}
                    onPress={() => void handleDeletePlan(plan.plan.id)}
                  />
                  <Button
                    title={t('mealPlanner.savedPlans.deleteCancel')}
                    secondary
                    disabled={busyKey !== null}
                    onPress={() => setConfirmDeletePlanId(null)}
                  />
                </Row>
              </View>
            ) : null}
          </Card>

          {visibleDays.map((dayEntry) => (
            <Card key={dayEntry.day.id}>
              <View style={styles.headerBlock}>
                <Label large>
                  {t('mealPlanner.plan.dayLabel', {
                    day: dayEntry.day.dayIndex + 1,
                  })}{' '}
                  · {dayEntry.day.diaryDate}
                </Label>
                <Label muted>
                  {dayEntry.day.isTrainingDay
                    ? `${t('mealPlanner.plan.trainingDay')} · `
                    : ''}
                  {t('mealPlanner.plan.dayTarget', {
                    kcal: formatMetric(
                      dayEntry.day.targetCalories ?? plan.plan.targetCalories,
                      dash,
                    ),
                  })}
                </Label>
              </View>

              <View
                style={[
                  styles.macroBox,
                  { backgroundColor: c.background, borderColor: c.border },
                ]}
              >
                <Text style={[styles.macroTitle, { color: c.muted }]}>
                  {t('mealPlanner.plan.dayTotal')}
                </Text>
                <Text style={[styles.macroPrimary, { color: c.text }]}>
                  {formatMetric(dayEntry.totals.calories, dash)}{' '}
                  {t('mealPlanner.kcal')}
                </Text>
                <Text style={[styles.macroSecondary, { color: c.muted }]}>
                  {t('mealPlanner.shortProtein')}{' '}
                  {formatMetric(dayEntry.totals.proteinG, dash)}g ·{' '}
                  {t('mealPlanner.shortCarbs')}{' '}
                  {formatMetric(dayEntry.totals.carbsG, dash)}g ·{' '}
                  {t('mealPlanner.shortFat')}{' '}
                  {formatMetric(dayEntry.totals.fatG, dash)}g
                  {dayEntry.totals.fiberG !== undefined
                    ? ` · ${t('mealPlanner.shortFiber')} ${formatMetric(dayEntry.totals.fiberG, dash)}g`
                    : ''}
                </Text>
              </View>

              {dayEntry.meals.map((meal) => {
                const values = nutrientsToNutrientValues(meal.nutrients);
                const slotKey = `mealPlanner.slot.${meal.slotKey}`;
                const slotLabel = Object.prototype.hasOwnProperty.call(
                  mealPlannerFr,
                  slotKey,
                )
                  ? t(slotKey as MealPlannerKey)
                  : meal.slotKey;
                const isLogged = Boolean(meal.loggedDiaryEntryId);
                const mealAllergenEval = evaluateAllergenWarnings(
                  resolveMealAllergens(meal),
                  userAllergens,
                  locale,
                );

                return (
                  <View
                    key={meal.id}
                    style={[
                      styles.mealRow,
                      { backgroundColor: c.background, borderColor: c.border },
                    ]}
                  >
                    <View style={styles.headerBlock}>
                      <Text style={[styles.slotLabel, { color: c.muted }]}>
                        {slotLabel} ·{' '}
                        {t('mealPlanner.servingsLabel', {
                          count: meal.servings,
                        })}
                        {meal.prepMinutes !== undefined
                          ? ` · ${t('mealPlanner.minutesShort', { minutes: meal.prepMinutes })}`
                          : ''}
                        {isLogged
                          ? ` · ${t('mealPlanner.plan.loggedBadge')}`
                          : ''}
                      </Text>
                      <Label large>{meal.title}</Label>
                      <Text style={[styles.macroSecondary, { color: c.muted }]}>
                        {formatMetric(values.calories, dash)}{' '}
                        {t('mealPlanner.kcal')} ·{' '}
                        {t('mealPlanner.shortProtein')}{' '}
                        {formatMetric(values.proteinG, dash)}g ·{' '}
                        {t('mealPlanner.shortCarbs')}{' '}
                        {formatMetric(values.carbsG, dash)}g ·{' '}
                        {t('mealPlanner.shortFat')}{' '}
                        {formatMetric(values.fatG, dash)}g
                      </Text>
                    </View>

                    {mealAllergenEval.hasWarning ? (
                      <View
                        testID={`meal-allergen-warning-${meal.id}`}
                        accessibilityRole="alert"
                        style={[
                          styles.allergenWarningBox,
                          { backgroundColor: c.raised, borderColor: c.danger },
                        ]}
                      >
                        <Text
                          style={[
                            styles.allergenWarningTitle,
                            { color: c.danger },
                          ]}
                        >
                          {tUiPolish(locale, 'uiPolish.allergen.warningTitle')}
                        </Text>
                        <Text
                          style={[styles.macroSecondary, { color: c.text }]}
                        >
                          {tUiPolish(locale, 'uiPolish.allergen.matchedLabel', {
                            list: mealAllergenEval.matchedAllergens
                              .map((tag) => formatAllergenTag(tag, locale))
                              .join(', '),
                          })}
                        </Text>
                        <Text
                          style={[styles.macroSecondary, { color: c.muted }]}
                        >
                          {mealAllergenEval.disclaimer}
                        </Text>
                      </View>
                    ) : null}

                    <Row>
                      {onSwapMeal ? (
                        <Button
                          title={`${t('mealPlanner.plan.swap')} — ${meal.title}`}
                          secondary
                          disabled={busyKey !== null}
                          onPress={() => void handleSwap(meal.id)}
                        />
                      ) : null}
                      {onLogMeal ? (
                        <Button
                          title={`${
                            isLogged
                              ? t('mealPlanner.plan.loggedBadge')
                              : t('mealPlanner.plan.logToDiary')
                          } — ${meal.title}`}
                          disabled={busyKey !== null || isLogged}
                          onPress={() => void handleLog(meal.id)}
                        />
                      ) : null}
                    </Row>
                  </View>
                );
              })}
            </Card>
          ))}
        </View>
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
  formHeaderText: {
    flex: 1,
  },
  section: {
    gap: spacing.xs,
  },
  feedback: {
    fontSize: typography.caption,
    fontWeight: '600',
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
  mealRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  slotLabel: {
    fontSize: typography.caption,
    fontWeight: '600',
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
  quickChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  quickChipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
