import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tMealsRecipes, type MealsRecipesKey } from '../../i18n/mealsRecipes';
import type {
  CreateRecipeInput,
  RecipeIngredientDraft,
  RecipeWithDetails,
} from '../../services/recipes';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { Nutrients, NutrientValues } from '../../types/nutrition';
import { computeRecipeNutrition } from './recipes';

export interface RecipeEditorProps {
  initialRecipe?: RecipeWithDetails;
  locale?: 'fr' | 'en';
  onSave?: (input: CreateRecipeInput) => Promise<void> | void;
  onLogServing?: (servings: number) => Promise<void> | void;
  onCancel?: () => void;
}

function parsePositiveDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+([.,]\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed.replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function parseOptionalNonNegativeDecimal(raw: string): {
  valid: boolean;
  value?: number;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: undefined };
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) return { valid: false };
  const value = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(value) || value < 0) return { valid: false };
  return { valid: true, value };
}

function formatMetric(value: number | undefined, dash: string): string {
  if (value === undefined || !Number.isFinite(value)) return dash;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function toInitialDrafts(initial?: RecipeWithDetails): RecipeIngredientDraft[] {
  if (!initial) return [];
  return initial.ingredients.map((item) => ({
    position: item.position,
    rawText: item.rawText,
    foodProvider: item.foodProvider,
    foodExternalId: item.foodExternalId,
    foodBarcode: item.foodBarcode,
    foodName: item.foodName,
    foodBrand: item.foodBrand,
    servingId: item.servingId,
    servingDescription: item.servingDescription,
    servings: item.servings,
    gramWeight: item.gramWeight,
    nutrients: item.nutrients,
    foodSnapshot: item.foodSnapshot,
  }));
}

export function RecipeEditor({
  initialRecipe,
  locale = 'fr',
  onSave,
  onLogServing,
  onCancel,
}: RecipeEditorProps) {
  const c = useTheme();
  const t = (key: MealsRecipesKey, params?: Record<string, string | number>) =>
    tMealsRecipes(locale, key, params);

  const [name, setName] = useState(initialRecipe?.recipe.name ?? '');
  const [description, setDescription] = useState(
    initialRecipe?.recipe.description ?? '',
  );
  const [totalServingsText, setTotalServingsText] = useState(
    String(initialRecipe?.recipe.totalServings ?? 2),
  );
  const [totalYieldGramsText, setTotalYieldGramsText] = useState(
    initialRecipe?.recipe.totalYieldGrams !== undefined
      ? String(initialRecipe.recipe.totalYieldGrams)
      : '',
  );
  const [instructionsText, setInstructionsText] = useState(
    (initialRecipe?.recipe.instructions ?? []).join('\n'),
  );
  const [ingredients, setIngredients] = useState<RecipeIngredientDraft[]>(() =>
    toInitialDrafts(initialRecipe),
  );

  // Add-ingredient mini form state
  const [ingName, setIngName] = useState('');
  const [ingServing, setIngServing] = useState('100 g');
  const [ingQty, setIngQty] = useState('1');
  const [ingCalories, setIngCalories] = useState('');
  const [ingProtein, setIngProtein] = useState('');
  const [ingCarbs, setIngCarbs] = useState('');
  const [ingFat, setIngFat] = useState('');
  const [ingFiber, setIngFiber] = useState('');

  // Log serving state
  const [logServingsText, setLogServingsText] = useState('1');

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [logging, setLogging] = useState(false);
  const lockRef = useRef(false);

  const parsedServings = parsePositiveDecimal(totalServingsText);
  const parsedYield =
    totalYieldGramsText.trim().length > 0
      ? parsePositiveDecimal(totalYieldGramsText)
      : undefined;

  const liveNutrition = useMemo(() => {
    if (!parsedServings) return null;
    if (totalYieldGramsText.trim().length > 0 && parsedYield === null) {
      return null;
    }
    try {
      return computeRecipeNutrition(
        {
          totalServings: parsedServings,
          ...(parsedYield !== undefined && parsedYield !== null
            ? { totalYieldGrams: parsedYield }
            : {}),
        },
        ingredients,
      );
    } catch {
      return null;
    }
  }, [ingredients, parsedServings, parsedYield, totalYieldGramsText]);

  const handleAddIngredient = () => {
    setErrorMessage(null);
    const trimmedName = ingName.trim();
    const qty = parsePositiveDecimal(ingQty);
    const cal = parseOptionalNonNegativeDecimal(ingCalories);
    const pro = parseOptionalNonNegativeDecimal(ingProtein);
    const carb = parseOptionalNonNegativeDecimal(ingCarbs);
    const fat = parseOptionalNonNegativeDecimal(ingFat);
    const fib = parseOptionalNonNegativeDecimal(ingFiber);

    if (
      !trimmedName ||
      qty === null ||
      !cal.valid ||
      !pro.valid ||
      !carb.valid ||
      !fat.valid ||
      !fib.valid ||
      (cal.value === undefined &&
        pro.value === undefined &&
        carb.value === undefined &&
        fat.value === undefined)
    ) {
      setErrorMessage(t('mealsRecipes.recipeEditor.validationIngredientForm'));
      return;
    }

    const nutrients: Nutrients = {
      ...(cal.value !== undefined
        ? { energy_kcal: { value: cal.value * qty, unit: 'kcal' } }
        : {}),
      ...(pro.value !== undefined
        ? { protein: { value: pro.value * qty, unit: 'g' } }
        : {}),
      ...(carb.value !== undefined
        ? { carbohydrates: { value: carb.value * qty, unit: 'g' } }
        : {}),
      ...(fat.value !== undefined
        ? { fat: { value: fat.value * qty, unit: 'g' } }
        : {}),
      ...(fib.value !== undefined
        ? { fiber: { value: fib.value * qty, unit: 'g' } }
        : {}),
    };

    const nextDraft: RecipeIngredientDraft = {
      position: ingredients.length,
      foodProvider: 'CUSTOM',
      foodName: trimmedName,
      servingDescription: ingServing.trim() || '1 serving',
      servings: qty,
      nutrients,
    };

    setIngredients((prev) => [...prev, nextDraft]);
    setIngName('');
    setIngQty('1');
    setIngCalories('');
    setIngProtein('');
    setIngCarbs('');
    setIngFat('');
    setIngFiber('');
  };

  const handleRemoveIngredient = (index: number) => {
    setIngredients((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((item, idx) => ({ ...item, position: idx })),
    );
  };

  const handleSave = async () => {
    if (!onSave || lockRef.current) return;
    setErrorMessage(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage(t('mealsRecipes.recipeEditor.validationName'));
      return;
    }
    if (parsedServings === null) {
      setErrorMessage(t('mealsRecipes.recipeEditor.validationServings'));
      return;
    }
    if (totalYieldGramsText.trim().length > 0 && parsedYield === null) {
      setErrorMessage(t('mealsRecipes.recipeEditor.validationYield'));
      return;
    }
    if (ingredients.length === 0) {
      setErrorMessage(t('mealsRecipes.recipeEditor.validationIngredients'));
      return;
    }

    const instructions = instructionsText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    lockRef.current = true;
    setSaving(true);
    try {
      await onSave({
        name: trimmedName,
        ...(description.trim() ? { description: description.trim() } : {}),
        totalServings: parsedServings,
        ...(parsedYield !== undefined && parsedYield !== null
          ? { totalYieldGrams: parsedYield }
          : {}),
        ...(instructions.length > 0 ? { instructions } : {}),
        ingredients,
      });
    } catch {
      setErrorMessage(t('mealsRecipes.errorGeneric'));
    } finally {
      lockRef.current = false;
      setSaving(false);
    }
  };

  const handleLog = async () => {
    if (!onLogServing || lockRef.current) return;
    setErrorMessage(null);
    const servings = parsePositiveDecimal(logServingsText);
    if (servings === null) {
      setErrorMessage(t('mealsRecipes.recipeEditor.validationLogServings'));
      return;
    }
    lockRef.current = true;
    setLogging(true);
    try {
      await onLogServing(servings);
    } catch {
      setErrorMessage(t('mealsRecipes.errorGeneric'));
    } finally {
      lockRef.current = false;
      setLogging(false);
    }
  };

  const dash = t('mealsRecipes.dash');

  const renderMacroLine = (title: string, values: NutrientValues) => (
    <View
      style={[
        styles.previewRow,
        { backgroundColor: c.background, borderColor: c.border },
      ]}
    >
      <Label muted>{title}</Label>
      <Text style={[styles.previewValue, { color: c.text }]}>
        {formatMetric(values.calories, dash)} {t('mealsRecipes.kcal')} ·{' '}
        {t('mealsRecipes.shortProtein')} {formatMetric(values.proteinG, dash)}g
        · {t('mealsRecipes.shortCarbs')} {formatMetric(values.carbsG, dash)}g ·{' '}
        {t('mealsRecipes.shortFat')} {formatMetric(values.fatG, dash)}g ·{' '}
        {t('mealsRecipes.shortFiber')} {formatMetric(values.fiberG, dash)}g
      </Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <Card>
        <Label large>
          {initialRecipe
            ? t('mealsRecipes.recipeEditor.titleEdit')
            : t('mealsRecipes.recipeEditor.titleCreate')}
        </Label>

        <Field
          label={t('mealsRecipes.recipeEditor.name')}
          value={name}
          onChangeText={setName}
        />

        <Field
          label={t('mealsRecipes.recipeEditor.description')}
          value={description}
          onChangeText={setDescription}
        />

        <Row>
          <Field
            label={t('mealsRecipes.recipeEditor.totalServings')}
            value={totalServingsText}
            onChangeText={setTotalServingsText}
            keyboardType="decimal-pad"
          />
          <Field
            label={t('mealsRecipes.recipeEditor.totalYieldGrams')}
            value={totalYieldGramsText}
            onChangeText={setTotalYieldGramsText}
            keyboardType="decimal-pad"
          />
        </Row>

        {liveNutrition ? (
          <View style={styles.previewGroup}>
            {renderMacroLine(
              t('mealsRecipes.recipeEditor.previewTotal'),
              liveNutrition.totalValues,
            )}
            {renderMacroLine(
              t('mealsRecipes.recipeEditor.previewPerServing'),
              liveNutrition.perServingValues,
            )}
            {liveNutrition.per100gValues
              ? renderMacroLine(
                  t('mealsRecipes.recipeEditor.previewPer100g'),
                  liveNutrition.per100gValues,
                )
              : null}
            {liveNutrition.partialNutrientKeys.length > 0 ? (
              <Label muted>
                {t('mealsRecipes.recipeEditor.partialMicros')}
              </Label>
            ) : null}
          </View>
        ) : null}
      </Card>

      <Card>
        <Label large>{t('mealsRecipes.recipeEditor.ingredientsTitle')}</Label>
        {ingredients.length === 0 ? (
          <Label muted>{t('mealsRecipes.recipeEditor.noIngredients')}</Label>
        ) : (
          ingredients.map((item, idx) => (
            <View
              key={`${item.foodName}-${idx}`}
              style={[
                styles.ingredientRow,
                { backgroundColor: c.background, borderColor: c.border },
              ]}
            >
              <View style={styles.ingredientInfo}>
                <Label>{item.foodName}</Label>
                <Label muted>
                  {item.servings} × {item.servingDescription} ·{' '}
                  {formatMetric(item.nutrients.energy_kcal?.value, dash)}{' '}
                  {t('mealsRecipes.kcal')}
                </Label>
              </View>
              <Button
                title={`${t('mealsRecipes.recipeEditor.removeIngredient')} ${item.foodName}`}
                secondary
                onPress={() => handleRemoveIngredient(idx)}
              />
            </View>
          ))
        )}

        <Field
          label={t('mealsRecipes.recipeEditor.ingredientName')}
          value={ingName}
          onChangeText={setIngName}
        />
        <Row>
          <Field
            label={t('mealsRecipes.recipeEditor.ingredientServing')}
            value={ingServing}
            onChangeText={setIngServing}
          />
          <Field
            label={t('mealsRecipes.recipeEditor.ingredientServingsCount')}
            value={ingQty}
            onChangeText={setIngQty}
            keyboardType="decimal-pad"
          />
        </Row>
        <Row>
          <Field
            label={t('mealsRecipes.recipeEditor.ingredientCalories')}
            value={ingCalories}
            onChangeText={setIngCalories}
            keyboardType="decimal-pad"
          />
          <Field
            label={t('mealsRecipes.recipeEditor.ingredientProtein')}
            value={ingProtein}
            onChangeText={setIngProtein}
            keyboardType="decimal-pad"
          />
        </Row>
        <Row>
          <Field
            label={t('mealsRecipes.recipeEditor.ingredientCarbs')}
            value={ingCarbs}
            onChangeText={setIngCarbs}
            keyboardType="decimal-pad"
          />
          <Field
            label={t('mealsRecipes.recipeEditor.ingredientFat')}
            value={ingFat}
            onChangeText={setIngFat}
            keyboardType="decimal-pad"
          />
          <Field
            label={t('mealsRecipes.recipeEditor.ingredientFiber')}
            value={ingFiber}
            onChangeText={setIngFiber}
            keyboardType="decimal-pad"
          />
        </Row>

        <Button
          title={t('mealsRecipes.recipeEditor.addIngredient')}
          secondary
          onPress={handleAddIngredient}
        />
      </Card>

      <Card>
        <Field
          label={t('mealsRecipes.recipeEditor.instructions')}
          value={instructionsText}
          onChangeText={setInstructionsText}
          multiline
        />

        {errorMessage ? (
          <Text style={[styles.errorText, { color: c.danger }]}>
            {errorMessage}
          </Text>
        ) : null}

        <Row>
          {onSave ? (
            <Button
              title={
                saving
                  ? t('mealsRecipes.saving')
                  : t('mealsRecipes.recipeEditor.save')
              }
              disabled={saving || logging}
              onPress={() => void handleSave()}
            />
          ) : null}
          {onCancel ? (
            <Button
              title={t('mealsRecipes.cancel')}
              secondary
              disabled={saving || logging}
              onPress={onCancel}
            />
          ) : null}
        </Row>
      </Card>

      {onLogServing ? (
        <Card>
          <Label large>{t('mealsRecipes.recipeEditor.logSection')}</Label>
          <Row>
            <Field
              label={t('mealsRecipes.recipeEditor.logServings')}
              value={logServingsText}
              onChangeText={setLogServingsText}
              keyboardType="decimal-pad"
            />
            <Button
              title={t('mealsRecipes.recipeEditor.logAction')}
              disabled={saving || logging}
              onPress={() => void handleLog()}
            />
          </Row>
        </Card>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  previewGroup: {
    gap: spacing.sm,
  },
  previewRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  previewValue: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  ingredientRow: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  ingredientInfo: {
    flex: 1,
    gap: spacing.xs,
  },
  errorText: {
    fontSize: typography.body,
    fontWeight: '600',
  },
});
