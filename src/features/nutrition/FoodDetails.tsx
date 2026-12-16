import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { CircleAction } from '../../components/mobile';
import { tToday } from '../../i18n/today';
import { FoodPortionEditor } from './FoodPortionEditor';
import { mealIcon } from './mealIcon';
import { resolveServingScale, scaleNutrients } from './diaryOperations';
import { DomainError } from '../../utils/errors';
import {
  nutrientLabelKey,
  tNutrientAnalytics,
} from '../../i18n/nutrientAnalytics';
import { tNutrition, type NutritionCoreKey } from '../../i18n/nutritionCore';
import { tUiPolish, uiPolishFr, type UiPolishKey } from '../../i18n/uiPolish';
import { evaluateAllergenWarnings } from '../../services/personalization';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { panel } from '../../theme/surfaces';
import {
  defaultMealSlotKeys,
  type CanonicalFoodItem,
  type MealSlot,
  type Nutrients,
} from '../../types/nutrition';

export interface FoodDetailsLogInput {
  food: CanonicalFoodItem;
  mealSlotId: string | null;
  meal: string;
  servingId: string | null;
  servings: number;
  grams: number | null;
  ml?: number;
  servingDescription: string;
  nutrients: Nutrients;
  logDates: string[];
  note?: string;
}

export interface FoodDetailsProps {
  food: CanonicalFoodItem;
  isFocused?: boolean;
  diaryDate: string;
  mealSlots?: MealSlot[];
  initialMealSlotId?: string;
  isFavorite?: boolean;
  qualityWarnings?: string[];
  userAllergens?: string[];
  locale?: 'fr' | 'en';
  onToggleFavorite?: (food: CanonicalFoodItem) => Promise<void> | void;
  onEditFood?: (food: CanonicalFoodItem) => void;
  onLog: (input: FoodDetailsLogInput) => Promise<void> | void;
  onClose?: () => void;
}

const CUSTOM_SERVING_ID = '__custom__';
const macroRows = [
  ['protein', 'protein'],
  ['carbohydrates', 'carbs'],
  ['fat', 'fat'],
] as const;

const MICRO_DISPLAY_KEYS: readonly {
  key: string;
  labelKey: NutritionCoreKey;
}[] = [
  { key: 'fiber', labelKey: 'nutrition.fiber' },
  { key: 'sugars', labelKey: 'nutrition.sugars' },
  { key: 'saturated_fat', labelKey: 'nutrition.saturatedFat' },
  { key: 'sugar_alcohols', labelKey: 'nutrition.sugarAlcohols' },
  { key: 'sodium', labelKey: 'nutrition.sodium' },
  { key: 'salt', labelKey: 'nutrition.salt' },
  { key: 'potassium', labelKey: 'nutrition.potassium' },
  { key: 'calcium', labelKey: 'nutrition.calcium' },
  { key: 'iron', labelKey: 'nutrition.iron' },
  { key: 'vitamin_c', labelKey: 'nutrition.vitaminC' },
  { key: 'vitamin_d', labelKey: 'nutrition.vitaminD' },
] as const;

interface SlotOption {
  kind: string;
  id: string | null;
  key: string;
  label: string;
}

function parsePositiveDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !/^\d+([.,]\d+)?$/.test(trimmed)) return null;
  const parsed = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function formatNumber(value: number): string {
  return String(Number(value.toFixed(1)));
}

function formatAllergenTag(tag: string, locale: 'fr' | 'en'): string {
  const key = `uiPolish.allergen.tag.${tag}`;
  return Object.prototype.hasOwnProperty.call(uiPolishFr, key)
    ? tUiPolish(locale, key as UiPolishKey)
    : tag;
}

function formatMicroLabel(key: string, locale: 'fr' | 'en'): string {
  const analyticsKey = nutrientLabelKey(key);
  if (analyticsKey) {
    return tNutrientAnalytics(locale, analyticsKey);
  }
  const cleaned = key.replace(/_/g, ' ').trim();
  return cleaned.length > 0
    ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
    : key;
}

export function FoodDetails({
  food,
  isFocused = true,
  diaryDate,
  mealSlots,
  initialMealSlotId,
  isFavorite = false,
  qualityWarnings,
  userAllergens,
  locale = 'fr',
  onToggleFavorite,
  onEditFood,
  onLog,
  onClose,
}: FoodDetailsProps) {
  const c = useTheme();
  const t = (key: NutritionCoreKey, params?: Record<string, string | number>) =>
    tNutrition(locale, key, params);

  const defaultServing = useMemo(
    () => food.servings.find((s) => s.isDefault) ?? food.servings[0] ?? null,
    [food.servings],
  );

  const customUnit = food.baseUnit === 'ml' ? 'ml' : 'g';
  // Foods measured only in servings need a known reference weight to convert grams.
  const allowCustom =
    food.baseUnit !== 'serving' || defaultServing?.gramWeight !== undefined;

  const [selectedServingId, setSelectedServingId] = useState<string>(
    defaultServing?.id ?? CUSTOM_SERVING_ID,
  );
  const [customAmountInput, setCustomAmountInput] = useState(
    String(
      food.baseUnit === 'serving'
        ? (defaultServing?.gramWeight ?? 1)
        : food.baseQuantity,
    ),
  );
  const [quantityInput, setQuantityInput] = useState('1');

  const slotOptions = useMemo<SlotOption[]>(() => {
    const active = (mealSlots ?? [])
      .filter((slot) => !slot.archived && !slot.deletedAt)
      .sort((a, b) => a.position - b.position);
    if (active.length > 0) {
      return active.map((slot) => ({
        id: slot.id,
        key: slot.id,
        kind: slot.key,
        label: slot.label,
      }));
    }
    return defaultMealSlotKeys.map((slotKey) => ({
      id: null,
      key: slotKey,
      kind: slotKey,
      label: tNutrition(locale, `nutrition.slot.${slotKey}`),
    }));
  }, [mealSlots, locale]);

  const [selectedSlotKey, setSelectedSlotKey] = useState<string>(() => {
    if (
      initialMealSlotId &&
      slotOptions.some((slot) => slot.id === initialMealSlotId)
    ) {
      return initialMealSlotId;
    }
    return slotOptions[0]?.key ?? 'LUNCH';
  });

  const [mealExpanded, setMealExpanded] = useState(false);

  const [logging, setLogging] = useState(false);
  const loggingRef = useRef(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [microsExpanded, setMicrosExpanded] = useState(false);
  if (!isFocused) {
    if (mealExpanded) setMealExpanded(false);
    if (microsExpanded) setMicrosExpanded(false);
  }

  const customMode = selectedServingId === CUSTOM_SERVING_ID;
  const selectedServing = customMode
    ? null
    : (food.servings.find((s) => s.id === selectedServingId) ?? defaultServing);

  const parsedQuantity = parsePositiveDecimal(quantityInput);
  const parsedCustomAmount = parsePositiveDecimal(customAmountInput);

  const preview = useMemo(() => {
    if (parsedQuantity === null) return null;
    let serving: Parameters<typeof resolveServingScale>[1];
    if (selectedServing) {
      serving = selectedServing;
    } else {
      if (!allowCustom || parsedCustomAmount === null) return null;
      serving = {
        unit: customUnit,
        amount: parsedCustomAmount,
        ...(customUnit === 'ml'
          ? { mlVolume: parsedCustomAmount }
          : { gramWeight: parsedCustomAmount }),
      };
    }
    try {
      const { scale, grams } = resolveServingScale(
        food,
        serving,
        parsedQuantity,
      );
      const ml =
        food.baseUnit === 'ml'
          ? (serving.mlVolume ??
            (serving.unit === 'ml' ? serving.amount : null))
          : null;
      return {
        grams,
        ml: ml === null ? null : ml * parsedQuantity,
        nutrients: scaleNutrients(food.nutrients, scale),
      };
    } catch (error) {
      if (error instanceof DomainError) return null;
      throw error;
    }
  }, [
    food,
    selectedServing,
    parsedQuantity,
    parsedCustomAmount,
    allowCustom,
    customUnit,
  ]);
  const scaledNutrients: Nutrients = preview?.nutrients ?? {};

  const selectedSlot =
    slotOptions.find((slot) => slot.key === selectedSlotKey) ?? slotOptions[0];

  const handleLog = async () => {
    if (loggingRef.current) return;
    setLogError(null);

    if (!preview || parsedQuantity === null) {
      setValidationError(
        t(
          parsedQuantity === null || (customMode && parsedCustomAmount === null)
            ? 'nutrition.details.validationQuantity'
            : 'nutrition.details.invalidServing',
        ),
      );
      return;
    }

    setValidationError(null);
    const servingDescription = customMode
      ? `${formatNumber((parsedCustomAmount ?? food.baseQuantity) * parsedQuantity)} ${customUnit}`
      : `${formatNumber(parsedQuantity)} × ${selectedServing?.label ?? `${food.baseQuantity} ${food.baseUnit}`}`;

    const payload: FoodDetailsLogInput = {
      food,
      mealSlotId: selectedSlot?.id ?? null,
      meal: selectedSlot?.label ?? t('nutrition.slot.LUNCH'),
      servingId: customMode ? null : (selectedServing?.id ?? null),
      servings: parsedQuantity,
      grams: preview.grams,
      ...(customMode && preview.ml !== null ? { ml: preview.ml } : {}),
      servingDescription,
      nutrients: scaledNutrients,
      logDates: [diaryDate],
    };

    loggingRef.current = true;
    setLogging(true);
    try {
      await onLog(payload);
    } catch {
      setLogError(t('nutrition.errorGeneric'));
    } finally {
      loggingRef.current = false;
      setLogging(false);
    }
  };

  const micronutrients = useMemo(() => {
    const known = new Set<string>([
      'energy_kcal',
      'energy_kj',
      ...macroRows.map(([key]) => key),
      ...MICRO_DISPLAY_KEYS.map(({ key }) => key),
    ]);
    return [
      ...MICRO_DISPLAY_KEYS.map(({ key, labelKey }) => ({
        key,
        label: tNutrition(locale, labelKey),
      })),
      ...Object.keys(food.nutrients)
        .filter((key) => !known.has(key))
        .map((key) => ({ key, label: formatMicroLabel(key, locale) })),
    ];
  }, [food.nutrients, locale]);
  const totalMicroCount = micronutrients.length;
  const knownMicroCount = micronutrients.filter(
    ({ key }) => food.nutrients[key] !== undefined,
  ).length;

  const allergenEvaluation = useMemo(
    () => evaluateAllergenWarnings(food.allergens, userAllergens, locale),
    [food.allergens, userAllergens, locale],
  );

  const localNumber = (value: number) => {
    const formatted = formatNumber(value);
    return locale === 'fr' ? formatted.replace('.', ',') : formatted;
  };
  const calories = scaledNutrients.energy_kcal?.value;
  const totalMl = preview?.ml ?? null;
  const weight = totalMl ?? preview?.grams;
  const showError = validationError || logError;
  const action = t(logging ? 'nutrition.saving' : 'nutrition.details.log');
  const microsLabel = microsExpanded
    ? t('nutrition.details.microsToggleHide')
    : t('nutrition.details.microsToggleShow', { count: totalMicroCount });

  return (
    <View testID="food-details" style={styles.page}>
      <View style={styles.header}>
        {onClose ? (
          <CircleAction
            icon="arrow-left"
            label={t('nutrition.back')}
            onPress={onClose}
            disabled={logging}
          />
        ) : (
          <View style={styles.spacer} />
        )}
        <Text
          testID="diary-screen"
          accessibilityRole="header"
          style={[styles.title, { color: c.text }]}
        >
          {t('nutrition.search.title')}
        </Text>
        {onToggleFavorite ? (
          <CircleAction
            icon="star"
            label={t(
              isFavorite
                ? 'nutrition.details.favoriteRemove'
                : 'nutrition.details.favoriteAdd',
            )}
            selected={isFavorite}
            primary={isFavorite}
            onPress={() => {
              void onToggleFavorite(food);
            }}
          />
        ) : (
          <View style={styles.spacer} />
        )}
      </View>

      <View style={styles.identity}>
        <View style={styles.identityRow}>
          <View style={styles.identityText}>
            <Text style={[styles.name, { color: c.text }]}>{food.name}</Text>
            <Text style={[styles.subtitle, { color: c.muted }]}>
              {food.brand && (
                <Text style={{ color: c.accent, fontWeight: '700' }}>
                  {food.brand}
                </Text>
              )}
              {food.brand ? '  ·  ' : null}
              {t(`nutrition.quality.${food.qualityLabel}`)}
            </Text>
          </View>
          {onEditFood && food.provider === 'CUSTOM' && (
            <Pressable
              testID="food-details-edit"
              accessibilityRole="button"
              accessibilityLabel={`${t('nutrition.search.editCustomFood')} · ${food.name}`}
              disabled={logging}
              onPress={() => onEditFood(food)}
              style={({ pressed }) => [
                styles.editPill,
                { backgroundColor: c.soft },
                (logging || pressed) && styles.pressed,
              ]}
            >
              <Icon name="pencil" size={15} color={c.accent} />
              <Text style={[styles.editPillLabel, { color: c.accent }]}>
                {t('nutrition.search.editCustomFood')}
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {allergenEvaluation.hasWarning && (
        <View
          testID="food-allergen-warning"
          accessibilityRole="alert"
          style={[
            styles.warningBox,
            { backgroundColor: c.raised, borderColor: c.danger },
          ]}
        >
          <Text style={[styles.warningTitle, { color: c.danger }]}>
            {tUiPolish(locale, 'uiPolish.allergen.warningTitle')}
          </Text>
          <Text style={[styles.warningText, { color: c.text }]}>
            {tUiPolish(locale, 'uiPolish.allergen.matchedLabel', {
              list: allergenEvaluation.matchedAllergens
                .map((tag) => formatAllergenTag(tag, locale))
                .join(', '),
            })}
          </Text>
          <Text style={[styles.warningText, { color: c.muted }]}>
            {allergenEvaluation.disclaimer}
          </Text>
        </View>
      )}

      {!allergenEvaluation.hasWarning &&
        userAllergens &&
        userAllergens.length > 0 && (
          <View
            testID="food-allergen-disclaimer"
            style={[
              styles.panel,
              { backgroundColor: c.raised, borderColor: c.border },
            ]}
          >
            <Text style={[styles.warningText, { color: c.muted }]}>
              {allergenEvaluation.disclaimer}
            </Text>
          </View>
        )}

      {qualityWarnings && qualityWarnings.length > 0 && (
        <View
          style={[
            styles.warningBox,
            { backgroundColor: c.raised, borderColor: c.danger },
          ]}
        >
          <Text style={[styles.warningTitle, { color: c.danger }]}>
            {t('nutrition.qualityWarnings')}
          </Text>
          {qualityWarnings.map((warning) => (
            <Text key={warning} style={[styles.warningText, { color: c.text }]}>
              {warning}
            </Text>
          ))}
        </View>
      )}

      <View
        testID="food-nutrition-summary"
        accessibilityLiveRegion="polite"
        style={[panel(c), styles.summary]}
      >
        <View style={styles.energyLine}>
          <Text style={[styles.energy, { color: c.text }]}>
            {calories === undefined
              ? t('nutrition.dash')
              : localNumber(calories)}
            <Text style={[styles.kcal, { color: c.muted }]}> kcal</Text>
          </Text>
          {weight != null && (
            <View style={[styles.weight, { backgroundColor: c.soft }]}>
              <Icon
                name={totalMl !== null ? 'droplets' : 'scale'}
                size={16}
                color={c.accent}
              />
              <Text style={[styles.weightText, { color: c.accent }]}>
                {localNumber(weight)} {totalMl !== null ? 'ml' : 'g'}
              </Text>
            </View>
          )}
        </View>

        <View style={styles.macros}>
          {macroRows.map(([key, color]) => {
            const nutrient = scaledNutrients[key];
            return (
              <View key={key} style={styles.macro}>
                <View style={styles.macroLabel}>
                  <View style={[styles.dot, { backgroundColor: c[color] }]} />
                  <Text style={[styles.caption, { color: c.muted }]}>
                    {tToday(locale, `today.nutrition.${color}`)}
                  </Text>
                </View>
                <Text style={[styles.value, { color: c.text }]}>
                  {nutrient
                    ? `${localNumber(nutrient.value)} ${nutrient.unit}`
                    : t('nutrition.dash')}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={panel(c)}>
        <FoodPortionEditor
          locale={locale}
          servings={food.servings}
          selected={selectedServing}
          onSelect={(id) => {
            setSelectedServingId(id ?? CUSTOM_SERVING_ID);
            setValidationError(null);
          }}
          unit={customUnit}
          allowCustom={allowCustom}
          amount={customAmountInput}
          onAmountChange={(value) => {
            setCustomAmountInput(value);
            setValidationError(null);
          }}
          quantity={quantityInput}
          parsedQuantity={parsedQuantity}
          onQuantityChange={(value) => {
            setQuantityInput(value);
            setValidationError(null);
          }}
          disabled={logging}
        />
        <View style={[styles.rule, { backgroundColor: c.border }]} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('nutrition.details.chooseMeal')}
          accessibilityValue={{ text: selectedSlot?.label }}
          accessibilityState={{ expanded: mealExpanded, disabled: logging }}
          disabled={logging}
          onPress={() => setMealExpanded((prev) => !prev)}
          style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
        >
          <Text style={[styles.menuText, { color: c.text }]}>
            {t('nutrition.mealSlot')}
          </Text>
          <Icon
            name={mealIcon(selectedSlot?.kind ?? '')}
            size={19}
            color={c.accent}
          />
          <Text style={[styles.selection, { color: c.accent }]}>
            {selectedSlot?.label}
          </Text>
          <View style={mealExpanded && styles.rotated}>
            <Icon name="chevron-down" color={c.muted} size={18} />
          </View>
        </Pressable>
        {mealExpanded && (
          <View style={styles.meals}>
            {slotOptions.map((slot) => {
              const active = selectedSlot?.key === slot.key;
              return (
                <Pressable
                  key={slot.key}
                  accessibilityRole="button"
                  accessibilityLabel={slot.label}
                  accessibilityState={{ selected: active, disabled: logging }}
                  disabled={logging}
                  onPress={() => {
                    setSelectedSlotKey(slot.key);
                    setMealExpanded(false);
                  }}
                  style={({ pressed }) => [
                    styles.mealChoice,
                    (active || pressed) && { backgroundColor: c.soft },
                  ]}
                >
                  <Icon
                    name={mealIcon(slot.kind)}
                    size={18}
                    color={active ? c.accent : c.muted}
                  />
                  <Text
                    style={[
                      styles.menuText,
                      { color: active ? c.accent : c.text },
                    ]}
                  >
                    {slot.label}
                  </Text>
                  {active && <Icon name="check" size={18} color={c.accent} />}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {showError && (
        <Text
          accessibilityRole="alert"
          style={[styles.warningTitle, { color: c.danger }]}
        >
          {showError}
        </Text>
      )}
      <Pressable
        testID="food-details-log"
        accessibilityRole="button"
        accessibilityLabel={action}
        accessibilityState={{ disabled: logging, busy: logging }}
        disabled={logging}
        onPress={handleLog}
        style={({ pressed }) => [
          styles.log,
          { backgroundColor: c.primary },
          (logging || pressed) && styles.pressed,
        ]}
      >
        {!logging && <Icon name="plus" color={c.onPrimary} size={21} />}
        <Text style={[styles.logLabel, { color: c.onPrimary }]}>{action}</Text>
      </Pressable>

      <View style={panel(c)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={microsLabel}
          accessibilityState={{ expanded: microsExpanded }}
          onPress={() => setMicrosExpanded((prev) => !prev)}
          style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}
        >
          <Icon name="layers" size={19} color={c.accent} />
          <Text style={[styles.menuText, { color: c.text }]}>
            {t('nutrition.details.micros')}
          </Text>
          <Text style={[styles.caption, { color: c.muted }]}>
            {knownMicroCount}/{totalMicroCount}
          </Text>
          <Icon
            name={microsExpanded ? 'chevron-down' : 'chevron-right'}
            color={c.muted}
            size={18}
          />
        </Pressable>
        {microsExpanded && (
          <View style={styles.more}>
            {micronutrients.map(({ key, label }) => {
              const nutrient = scaledNutrients[key];
              return (
                <View key={key} style={styles.nutrientRow}>
                  <Text style={[styles.caption, { color: c.muted }]}>
                    {label}
                  </Text>
                  <Text style={[styles.microValue, { color: c.text }]}>
                    {nutrient
                      ? `${localNumber(nutrient.value)} ${nutrient.unit}`
                      : `${t('nutrition.dash')} (${t('nutrition.unknownValue')})`}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  spacer: { width: 44 },
  title: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  identity: { gap: 5, paddingHorizontal: 2 },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  identityText: { flex: 1, minWidth: 0, gap: 5 },
  editPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
  editPillLabel: { fontSize: 13, fontWeight: '700' },
  name: {
    fontWeight: '800',
    fontSize: 24,
    letterSpacing: -0.75,
    lineHeight: 30,
  },
  subtitle: { fontWeight: '500', fontSize: 14 },
  summary: {
    paddingHorizontal: 18,
    paddingVertical: 16,
    gap: 12,
  },
  energyLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  energy: {
    fontSize: 35,
    letterSpacing: -1.25,
    fontWeight: '800',
    flexShrink: 1,
  },
  kcal: { fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
  weight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
    flexShrink: 1,
  },
  weightText: { fontSize: 14, fontWeight: '700', flexShrink: 1 },
  macros: { flexDirection: 'row', gap: 6 },
  macro: { flex: 1, gap: 3 },
  macroLabel: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4 },
  caption: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: -0.15,
    flexShrink: 1,
  },
  value: { fontSize: 18, fontWeight: '800', letterSpacing: -0.4 },
  rule: { height: StyleSheet.hairlineWidth, marginHorizontal: 16 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 16,
    minHeight: 52,
    paddingVertical: 10,
  },
  menuText: { fontSize: 15, fontWeight: '700', letterSpacing: -0.25, flex: 1 },
  selection: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.35,
    maxWidth: '60%',
    textAlign: 'right',
  },
  rotated: { transform: [{ rotate: '180deg' }] },
  meals: { paddingHorizontal: 10, paddingBottom: 10, gap: 2 },
  mealChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.sm,
    minHeight: 44,
  },
  log: {
    minHeight: 52,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 12,
  },
  logLabel: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.15,
    textAlign: 'center',
    flexShrink: 1,
  },
  pressed: { opacity: 0.68 },
  more: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 16, gap: 12 },
  nutrientRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  microValue: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
    textAlign: 'right',
  },
  panel: {
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.sm,
    borderWidth: 1,
  },
  warningBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  warningTitle: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  warningText: {
    fontSize: typography.caption,
  },
});
