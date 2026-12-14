import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { tNutrition, type NutritionCoreKey } from '../../i18n/nutritionCore';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  foodBaseUnits,
  type CanonicalFoodItem,
  type FoodBaseUnit,
  type FoodServingOption,
  type Nutrients,
  type UserFood,
} from '../../types/nutrition';

export interface FoodCreatorSubmitInput {
  id?: string;
  name: string;
  brand?: string;
  barcode?: string;
  baseQuantity: number;
  baseUnit: FoodBaseUnit;
  nutrients: Nutrients;
  servings: FoodServingOption[];
  visibility: 'PRIVATE';
}

export interface FoodCreatorProps {
  initialFood?: UserFood | CanonicalFoodItem;
  initialBarcode?: string;
  locale?: 'fr' | 'en';
  onSubmit: (input: FoodCreatorSubmitInput) => Promise<void> | void;
  onCancel?: () => void;
}

function parseNonNegative(raw: string): { valid: boolean; value?: number } {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: undefined };
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) return { valid: false };
  const parsed = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0) return { valid: false };
  return { valid: true, value: parsed };
}

function parsePositive(raw: string): { valid: boolean; value?: number } {
  const result = parseNonNegative(raw);
  if (!result.valid) return { valid: false };
  if (result.value === undefined || result.value <= 0) return { valid: false };
  return result;
}

const CORE_FIELDS = [
  { key: 'energy_kcal', labelKey: 'nutrition.calories', unit: 'kcal' },
  { key: 'protein', labelKey: 'nutrition.protein', unit: 'g' },
  { key: 'carbohydrates', labelKey: 'nutrition.carbs', unit: 'g' },
  { key: 'fat', labelKey: 'nutrition.fat', unit: 'g' },
] as const;

const OPTIONAL_FIELDS = [
  { key: 'fiber', labelKey: 'nutrition.fiber', unit: 'g' },
  { key: 'sugars', labelKey: 'nutrition.sugars', unit: 'g' },
  { key: 'saturated_fat', labelKey: 'nutrition.saturatedFat', unit: 'g' },
  { key: 'sodium', labelKey: 'nutrition.sodium', unit: 'mg' },
  { key: 'sugar_alcohols', labelKey: 'nutrition.sugarAlcohols', unit: 'g' },
] as const;

const ALL_NUTRIENT_FIELDS = [...CORE_FIELDS, ...OPTIONAL_FIELDS] as const;
type CreatorNutrientKey = (typeof ALL_NUTRIENT_FIELDS)[number]['key'];

function buildInitialNutrients(
  food?: UserFood | CanonicalFoodItem,
): Record<CreatorNutrientKey, string> {
  const next = {} as Record<CreatorNutrientKey, string>;
  for (const field of ALL_NUTRIENT_FIELDS) {
    const existing = food?.nutrients[field.key];
    next[field.key] = existing !== undefined ? String(existing.value) : '';
  }
  return next;
}

function findInitialCustomServing(food?: UserFood | CanonicalFoodItem): {
  label: string;
  grams: string;
} {
  const custom = food?.servings.find(
    (s) =>
      s.id !== 'base' && s.id !== 'serving-base' && s.gramWeight !== undefined,
  );
  if (!custom) return { label: '', grams: '' };
  return {
    label: custom.label,
    grams: custom.gramWeight !== undefined ? String(custom.gramWeight) : '',
  };
}

export function FoodCreator({
  initialFood,
  initialBarcode,
  locale = 'fr',
  onSubmit,
  onCancel,
}: FoodCreatorProps) {
  const c = useTheme();
  const t = (key: NutritionCoreKey, params?: Record<string, string | number>) =>
    tNutrition(locale, key, params);

  const initialCustomServing = useMemo(
    () => findInitialCustomServing(initialFood),
    [initialFood],
  );

  const [name, setName] = useState(initialFood?.name ?? '');
  const [brand, setBrand] = useState(initialFood?.brand ?? '');
  const [barcode, setBarcode] = useState(
    initialFood?.barcode ?? initialBarcode ?? '',
  );
  const [baseQuantity, setBaseQuantity] = useState(
    initialFood ? String(initialFood.baseQuantity) : '100',
  );
  const [baseUnit, setBaseUnit] = useState<FoodBaseUnit>(
    initialFood?.baseUnit ?? 'g',
  );
  const [nutrientsInput, setNutrientsInput] = useState<
    Record<CreatorNutrientKey, string>
  >(() => buildInitialNutrients(initialFood));
  const [servingLabel, setServingLabel] = useState(initialCustomServing.label);
  const [servingGrams, setServingGrams] = useState(initialCustomServing.grams);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const isEdit = Boolean(initialFood);

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    setSubmitError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setValidationError(t('nutrition.creator.validationName'));
      return;
    }

    const parsedBase = parsePositive(baseQuantity);
    if (!parsedBase.valid || parsedBase.value === undefined) {
      setValidationError(t('nutrition.creator.validationBaseQuantity'));
      return;
    }

    const nutrients: Nutrients = {};
    for (const field of ALL_NUTRIENT_FIELDS) {
      const parsed = parseNonNegative(nutrientsInput[field.key]);
      if (!parsed.valid) {
        setValidationError(t('nutrition.creator.validationMacros'));
        return;
      }
      if (parsed.value !== undefined) {
        nutrients[field.key] = { value: parsed.value, unit: field.unit };
      }
    }

    if (nutrients.energy_kcal === undefined) {
      setValidationError(t('nutrition.creator.validationMacros'));
      return;
    }

    const trimmedServingLabel = servingLabel.trim();
    const trimmedServingGrams = servingGrams.trim();
    let customServing: FoodServingOption | null = null;
    if (trimmedServingLabel || trimmedServingGrams) {
      const parsedGrams = parsePositive(trimmedServingGrams);
      if (
        !trimmedServingLabel ||
        !parsedGrams.valid ||
        parsedGrams.value === undefined
      ) {
        setValidationError(t('nutrition.creator.validationServing'));
        return;
      }
      customServing = {
        id: 'custom-serving',
        label: trimmedServingLabel,
        unit: 'serving',
        amount: 1,
        gramWeight: parsedGrams.value,
        isDefault: true,
      };
    }

    setValidationError(null);

    const baseServing: FoodServingOption = {
      id: 'base',
      label: `${parsedBase.value} ${t(`nutrition.creator.unit.${baseUnit}`)}`,
      unit: baseUnit,
      amount: parsedBase.value,
      ...(baseUnit === 'g' ? { gramWeight: parsedBase.value } : {}),
      ...(baseUnit === 'ml' ? { mlVolume: parsedBase.value } : {}),
      isDefault: !customServing,
    };

    const servings: FoodServingOption[] = customServing
      ? [customServing, baseServing]
      : [baseServing];

    const trimmedBrand = brand.trim();
    const trimmedBarcode = barcode.trim();

    const payload: FoodCreatorSubmitInput = {
      ...(initialFood ? { id: initialFood.id } : {}),
      name: trimmedName,
      ...(trimmedBrand ? { brand: trimmedBrand } : {}),
      ...(trimmedBarcode ? { barcode: trimmedBarcode } : {}),
      baseQuantity: parsedBase.value,
      baseUnit,
      nutrients,
      servings,
      visibility: 'PRIVATE',
    };

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(payload);
    } catch {
      setSubmitError(t('nutrition.errorGeneric'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <Label large>
        {isEdit
          ? t('nutrition.creator.titleEdit')
          : t('nutrition.creator.titleCreate')}
      </Label>

      <View
        style={[
          styles.badge,
          { backgroundColor: c.raised, borderColor: c.border },
        ]}
      >
        <Text style={[styles.badgeText, { color: c.muted }]}>
          {t('nutrition.creator.privateBadge')}
        </Text>
      </View>

      <Field
        label={t('nutrition.creator.name')}
        value={name}
        editable={!submitting}
        onChangeText={(next) => {
          setName(next);
          setValidationError(null);
        }}
        maxLength={160}
      />

      <Field
        label={t('nutrition.creator.brand')}
        value={brand}
        editable={!submitting}
        onChangeText={setBrand}
        maxLength={120}
      />

      <Field
        label={t('nutrition.creator.barcode')}
        value={barcode}
        editable={!submitting}
        onChangeText={setBarcode}
        maxLength={32}
      />

      <Field
        label={t('nutrition.creator.baseQuantity')}
        value={baseQuantity}
        editable={!submitting}
        keyboardType="decimal-pad"
        onChangeText={(next) => {
          setBaseQuantity(next);
          setValidationError(null);
        }}
      />

      <View style={styles.section}>
        <Label muted>{t('nutrition.creator.baseUnit')}</Label>
        <Row>
          {foodBaseUnits.map((unit) => (
            <Button
              key={unit}
              title={t(`nutrition.creator.unit.${unit}`)}
              selected={baseUnit === unit}
              secondary={baseUnit !== unit}
              disabled={submitting}
              onPress={() => setBaseUnit(unit)}
            />
          ))}
        </Row>
      </View>

      {CORE_FIELDS.map((field) => (
        <Field
          key={field.key}
          label={t(field.labelKey)}
          value={nutrientsInput[field.key]}
          editable={!submitting}
          keyboardType="decimal-pad"
          onChangeText={(next) => {
            setNutrientsInput((prev) => ({ ...prev, [field.key]: next }));
            setValidationError(null);
          }}
        />
      ))}

      <Label muted>{t('nutrition.creator.optionalMicros')}</Label>
      {OPTIONAL_FIELDS.map((field) => (
        <Field
          key={field.key}
          label={t(field.labelKey)}
          value={nutrientsInput[field.key]}
          editable={!submitting}
          keyboardType="decimal-pad"
          onChangeText={(next) => {
            setNutrientsInput((prev) => ({ ...prev, [field.key]: next }));
            setValidationError(null);
          }}
        />
      ))}

      <Field
        label={t('nutrition.creator.servingLabel')}
        value={servingLabel}
        editable={!submitting}
        onChangeText={(next) => {
          setServingLabel(next);
          setValidationError(null);
        }}
        maxLength={120}
      />

      <Field
        label={t('nutrition.creator.servingGrams')}
        value={servingGrams}
        editable={!submitting}
        keyboardType="decimal-pad"
        onChangeText={(next) => {
          setServingGrams(next);
          setValidationError(null);
        }}
      />

      {validationError && (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            { borderColor: c.danger, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.bannerText, { color: c.danger }]}>
            {validationError}
          </Text>
        </View>
      )}

      {submitError && (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            { borderColor: c.danger, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.bannerText, { color: c.danger }]}>
            {submitError}
          </Text>
        </View>
      )}

      <Row>
        <Button
          title={
            submitting
              ? t('nutrition.saving')
              : isEdit
                ? t('nutrition.creator.submitEdit')
                : t('nutrition.creator.submitCreate')
          }
          disabled={submitting}
          onPress={() => {
            void handleSubmit();
          }}
        />
        {onCancel && (
          <Button
            title={t('nutrition.cancel')}
            secondary
            disabled={submitting}
            onPress={onCancel}
          />
        )}
      </Row>
    </Card>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: spacing.xs,
  },
  badge: {
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badgeText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  banner: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  bannerText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
