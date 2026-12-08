import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Button, Card, Field, Label, Row } from '../../components/ui';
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
import {
  defaultMealSlotKeys,
  foodReportReasons,
  type CanonicalFoodItem,
  type FoodReportReason,
  type FoodServingOption,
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
  servingDescription: string;
  nutrients: Nutrients;
  logDates: string[];
  note?: string;
}

export interface FoodDetailsProps {
  food: CanonicalFoodItem;
  diaryDate: string;
  mealSlots?: MealSlot[];
  initialMealSlotId?: string;
  isFavorite?: boolean;
  qualityWarnings?: string[];
  userAllergens?: string[];
  locale?: 'fr' | 'en';
  onToggleFavorite?: (food: CanonicalFoodItem) => Promise<void> | void;
  onLog: (input: FoodDetailsLogInput) => Promise<void> | void;
  onReportError?: (
    reason: FoodReportReason,
    comment?: string,
  ) => Promise<void> | void;
  onClose?: () => void;
}

const CUSTOM_SERVING_ID = '__custom__';
const QUICK_FRACTIONS = ['0.5', '1', '1.5', '2'] as const;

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

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(
    Number(match[1]),
    Number(match[2]) - 1,
    Number(match[3]) + deltaDays,
  );
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function computeScale(
  food: CanonicalFoodItem,
  selectedServing: FoodServingOption | null,
  customMode: boolean,
  customAmount: number | null,
  quantity: number | null,
): { ratio: number; grams: number | null } | null {
  if (quantity === null) return null;
  if (customMode) {
    if (customAmount === null) return null;
    const totalBase = customAmount * quantity;
    return {
      ratio: totalBase / food.baseQuantity,
      grams: food.baseUnit === 'ml' ? null : totalBase,
    };
  }
  if (!selectedServing) return null;

  if (food.baseUnit === 'g') {
    const basePerServing =
      selectedServing.gramWeight ??
      (selectedServing.unit === 'g'
        ? selectedServing.amount
        : food.baseQuantity);
    const totalGrams = basePerServing * quantity;
    return {
      ratio: totalGrams / food.baseQuantity,
      grams: totalGrams,
    };
  }

  if (food.baseUnit === 'ml') {
    const basePerServing =
      selectedServing.mlVolume ??
      (selectedServing.unit === 'ml'
        ? selectedServing.amount
        : (selectedServing.gramWeight ?? food.baseQuantity));
    return {
      ratio: (basePerServing * quantity) / food.baseQuantity,
      grams:
        selectedServing.gramWeight !== undefined
          ? selectedServing.gramWeight * quantity
          : null,
    };
  }

  const basePerServing =
    selectedServing.unit === 'serving' ? selectedServing.amount : 1;
  return {
    ratio: (basePerServing * quantity) / food.baseQuantity,
    grams:
      selectedServing.gramWeight !== undefined
        ? selectedServing.gramWeight * quantity
        : null,
  };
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
  diaryDate,
  mealSlots,
  initialMealSlotId,
  isFavorite = false,
  qualityWarnings,
  userAllergens,
  locale = 'fr',
  onToggleFavorite,
  onLog,
  onReportError,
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

  const [selectedServingId, setSelectedServingId] = useState<string>(
    defaultServing?.id ?? CUSTOM_SERVING_ID,
  );
  const [customAmountInput, setCustomAmountInput] = useState(
    String(food.baseQuantity),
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
        label: slot.label,
      }));
    }
    return defaultMealSlotKeys.map((slotKey) => ({
      id: null,
      key: slotKey,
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

  const [multiDayEnabled, setMultiDayEnabled] = useState(false);
  const multiDayOptions = useMemo(
    () =>
      [0, 1, 2, 3, 4, 5, 6].map((offset) => shiftIsoDate(diaryDate, offset)),
    [diaryDate],
  );
  const [selectedDates, setSelectedDates] = useState<string[]>([diaryDate]);
  const [note, setNote] = useState('');

  const [logging, setLogging] = useState(false);
  const loggingRef = useRef(false);
  const [logError, setLogError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [reportOpen, setReportOpen] = useState(false);
  const [microsExpanded, setMicrosExpanded] = useState(false);
  const [reportReason, setReportReason] =
    useState<FoodReportReason>('INCORRECT_CALORIES');
  const [reportComment, setReportComment] = useState('');
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportSent, setReportSent] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const customMode = selectedServingId === CUSTOM_SERVING_ID;
  const selectedServing = customMode
    ? null
    : (food.servings.find((s) => s.id === selectedServingId) ?? defaultServing);

  const parsedQuantity = parsePositiveDecimal(quantityInput);
  const parsedCustomAmount = parsePositiveDecimal(customAmountInput);

  const scale = useMemo(
    () =>
      computeScale(
        food,
        selectedServing,
        customMode,
        parsedCustomAmount,
        parsedQuantity,
      ),
    [food, selectedServing, customMode, parsedCustomAmount, parsedQuantity],
  );

  const scaledNutrients = useMemo<Nutrients>(() => {
    if (!scale) return {};
    const result: Nutrients = {};
    for (const [key, nutrient] of Object.entries(food.nutrients)) {
      result[key] = {
        unit: nutrient.unit,
        value: nutrient.value * scale.ratio,
      };
    }
    return result;
  }, [food.nutrients, scale]);

  const selectedSlot =
    slotOptions.find((slot) => slot.key === selectedSlotKey) ?? slotOptions[0];

  const activeDates = multiDayEnabled ? selectedDates : [diaryDate];

  const toggleDate = (targetDate: string) => {
    setSelectedDates((prev) =>
      prev.includes(targetDate)
        ? prev.filter((d) => d !== targetDate)
        : [...prev, targetDate].sort(),
    );
    setValidationError(null);
  };

  const handleLog = async () => {
    if (loggingRef.current) return;
    setLogError(null);

    if (!scale || parsedQuantity === null) {
      setValidationError(t('nutrition.details.validationQuantity'));
      return;
    }
    if (activeDates.length === 0) {
      setValidationError(t('nutrition.details.validationDates'));
      return;
    }

    setValidationError(null);
    const servingDescription = customMode
      ? `${formatNumber((parsedCustomAmount ?? food.baseQuantity) * parsedQuantity)} ${customUnit}`
      : `${formatNumber(parsedQuantity)} × ${selectedServing?.label ?? `${food.baseQuantity} ${food.baseUnit}`}`;

    const trimmedNote = note.trim();
    const payload: FoodDetailsLogInput = {
      food,
      mealSlotId: selectedSlot?.id ?? null,
      meal: selectedSlot?.label ?? t('nutrition.slot.LUNCH'),
      servingId: customMode ? null : (selectedServing?.id ?? null),
      servings: parsedQuantity,
      grams: scale.grams,
      servingDescription,
      nutrients: scaledNutrients,
      logDates: activeDates,
      ...(trimmedNote ? { note: trimmedNote } : {}),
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

  const handleReportSubmit = async () => {
    if (!onReportError || reportSubmitting) return;
    setReportError(null);
    setReportSubmitting(true);
    try {
      const trimmed = reportComment.trim();
      await onReportError(reportReason, trimmed || undefined);
      setReportSent(true);
      setReportComment('');
    } catch {
      setReportError(t('nutrition.errorGeneric'));
    } finally {
      setReportSubmitting(false);
    }
  };

  const macroRows: readonly {
    key: 'energy_kcal' | 'protein' | 'carbohydrates' | 'fat';
    labelKey: NutritionCoreKey;
    unit: string;
  }[] = [
    { key: 'energy_kcal', labelKey: 'nutrition.calories', unit: 'kcal' },
    { key: 'protein', labelKey: 'nutrition.protein', unit: 'g' },
    { key: 'carbohydrates', labelKey: 'nutrition.carbs', unit: 'g' },
    { key: 'fat', labelKey: 'nutrition.fat', unit: 'g' },
  ];

  const extraMicroKeys = useMemo(() => {
    const known = new Set<string>([
      'energy_kcal',
      'energy_kj',
      'protein',
      'carbohydrates',
      'fat',
      ...MICRO_DISPLAY_KEYS.map((m) => m.key),
    ]);
    return Object.keys(food.nutrients).filter((key) => !known.has(key));
  }, [food.nutrients]);

  const totalMicroCount = MICRO_DISPLAY_KEYS.length + extraMicroKeys.length;
  const knownMicroCount = useMemo(() => {
    let count = 0;
    for (const micro of MICRO_DISPLAY_KEYS) {
      if (scaledNutrients[micro.key] !== undefined) count += 1;
    }
    for (const key of extraMicroKeys) {
      if (scaledNutrients[key] !== undefined) count += 1;
    }
    return count;
  }, [extraMicroKeys, scaledNutrients]);

  const allergenEvaluation = useMemo(
    () => evaluateAllergenWarnings(food.allergens, userAllergens, locale),
    [food.allergens, userAllergens, locale],
  );

  return (
    <Card>
      <Row>
        <View style={styles.headerText}>
          <Label large>{food.name}</Label>
          {food.brand && (
            <Label
              muted
            >{`${t('nutrition.details.brand')}: ${food.brand}`}</Label>
          )}
          {food.barcode && (
            <Label
              muted
            >{`${t('nutrition.details.barcode')}: ${food.barcode}`}</Label>
          )}
        </View>
        {onClose && (
          <Button title={t('nutrition.close')} secondary onPress={onClose} />
        )}
      </Row>

      <Row>
        <View
          style={[
            styles.badge,
            { backgroundColor: c.raised, borderColor: c.border },
          ]}
        >
          <Text style={[styles.badgeText, { color: c.text }]}>
            {t(`nutrition.quality.${food.qualityLabel}`)}
          </Text>
        </View>
        {onToggleFavorite && (
          <Button
            title={
              isFavorite
                ? t('nutrition.details.favoriteRemove')
                : t('nutrition.details.favoriteAdd')
            }
            secondary={!isFavorite}
            selected={isFavorite}
            onPress={() => {
              void onToggleFavorite(food);
            }}
          />
        )}
      </Row>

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

      <View style={styles.section}>
        <Label muted>{t('nutrition.details.serving')}</Label>
        <Row>
          {food.servings.map((serving) => {
            const active = !customMode && selectedServing?.id === serving.id;
            return (
              <Button
                key={serving.id}
                title={serving.label}
                selected={active}
                secondary={!active}
                disabled={logging}
                onPress={() => {
                  setSelectedServingId(serving.id);
                  setValidationError(null);
                }}
              />
            );
          })}
          <Button
            title={t('nutrition.details.customOption', { unit: customUnit })}
            selected={customMode}
            secondary={!customMode}
            disabled={logging}
            onPress={() => {
              setSelectedServingId(CUSTOM_SERVING_ID);
              setValidationError(null);
            }}
          />
        </Row>
      </View>

      {customMode && (
        <Field
          label={t('nutrition.details.customAmount', { unit: customUnit })}
          value={customAmountInput}
          editable={!logging}
          keyboardType="decimal-pad"
          onChangeText={(next) => {
            setCustomAmountInput(next);
            setValidationError(null);
          }}
        />
      )}

      <Field
        label={t('nutrition.details.quantity')}
        value={quantityInput}
        editable={!logging}
        keyboardType="decimal-pad"
        onChangeText={(next) => {
          setQuantityInput(next);
          setValidationError(null);
        }}
      />

      <Row>
        {QUICK_FRACTIONS.map((fraction) => {
          const active = quantityInput.replace(',', '.') === fraction;
          return (
            <Button
              key={fraction}
              title={`${fraction}×`}
              selected={active}
              secondary={!active}
              disabled={logging}
              onPress={() => {
                setQuantityInput(fraction);
                setValidationError(null);
              }}
            />
          );
        })}
      </Row>

      <View
        style={[
          styles.panel,
          { backgroundColor: c.raised, borderColor: c.border },
        ]}
      >
        <Label>{t('nutrition.details.macros')}</Label>
        {macroRows.map((row) => {
          const scaled = scaledNutrients[row.key];
          const display =
            scaled !== undefined
              ? `${formatNumber(scaled.value)} ${scaled.unit}`
              : `${t('nutrition.dash')} (${t('nutrition.unknownValue')})`;
          return (
            <View key={row.key} style={styles.nutrientRow}>
              <Text style={[styles.nutrientLabel, { color: c.muted }]}>
                {t(row.labelKey)}
              </Text>
              <Text style={[styles.nutrientValue, { color: c.text }]}>
                {display}
              </Text>
            </View>
          );
        })}
      </View>

      <View style={styles.section}>
        <Label muted>{t('nutrition.mealSlot')}</Label>
        <Row>
          {slotOptions.map((slot) => {
            const active = selectedSlot?.key === slot.key;
            return (
              <Button
                key={slot.key}
                title={slot.label}
                selected={active}
                secondary={!active}
                disabled={logging}
                onPress={() => setSelectedSlotKey(slot.key)}
              />
            );
          })}
        </Row>
      </View>

      {validationError && (
        <View
          accessibilityRole="alert"
          style={[
            styles.warningBox,
            { borderColor: c.danger, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.warningTitle, { color: c.danger }]}>
            {validationError}
          </Text>
        </View>
      )}

      {logError && (
        <View
          accessibilityRole="alert"
          style={[
            styles.warningBox,
            { borderColor: c.danger, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.warningTitle, { color: c.danger }]}>
            {logError}
          </Text>
        </View>
      )}

      <Button
        title={
          logging
            ? t('nutrition.saving')
            : activeDates.length > 1
              ? t('nutrition.details.logMultiple', {
                  count: activeDates.length,
                })
              : t('nutrition.details.log')
        }
        disabled={logging}
        onPress={() => {
          void handleLog();
        }}
      />

      <View
        style={[
          styles.panel,
          { backgroundColor: c.raised, borderColor: c.border },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={
            microsExpanded
              ? t('nutrition.details.microsToggleHide')
              : t('nutrition.details.microsToggleShow', {
                  count: totalMicroCount,
                })
          }
          accessibilityState={{ expanded: microsExpanded }}
          onPress={() => setMicrosExpanded((prev) => !prev)}
          style={styles.accordionHeader}
        >
          <View style={styles.headerText}>
            <Label>{t('nutrition.details.micros')}</Label>
            <Label muted>
              {`${knownMicroCount}/${totalMicroCount} · ${
                microsExpanded
                  ? t('nutrition.details.microsToggleHide')
                  : t('nutrition.details.microsToggleShow', {
                      count: totalMicroCount,
                    })
              }`}
            </Label>
          </View>
          <Icon
            name={microsExpanded ? 'x' : 'chevron-right'}
            size={18}
            color={c.muted}
          />
        </Pressable>

        {microsExpanded && (
          <>
            {MICRO_DISPLAY_KEYS.map((micro) => {
              const scaled = scaledNutrients[micro.key];
              const display =
                scaled !== undefined
                  ? `${formatNumber(scaled.value)} ${scaled.unit}`
                  : `${t('nutrition.dash')} (${t('nutrition.unknownValue')})`;
              return (
                <View key={micro.key} style={styles.nutrientRow}>
                  <Text style={[styles.nutrientLabel, { color: c.muted }]}>
                    {t(micro.labelKey)}
                  </Text>
                  <Text style={[styles.nutrientValue, { color: c.text }]}>
                    {display}
                  </Text>
                </View>
              );
            })}
            {extraMicroKeys.map((key) => {
              const scaled = scaledNutrients[key];
              const display =
                scaled !== undefined
                  ? `${formatNumber(scaled.value)} ${scaled.unit}`
                  : `${t('nutrition.dash')} (${t('nutrition.unknownValue')})`;
              return (
                <View key={key} style={styles.nutrientRow}>
                  <Text style={[styles.nutrientLabel, { color: c.muted }]}>
                    {formatMicroLabel(key, locale)}
                  </Text>
                  <Text style={[styles.nutrientValue, { color: c.text }]}>
                    {display}
                  </Text>
                </View>
              );
            })}
          </>
        )}
      </View>

      <View style={styles.section}>
        <Button
          title={t('nutrition.details.multiDayToggle')}
          selected={multiDayEnabled}
          secondary={!multiDayEnabled}
          disabled={logging}
          onPress={() => setMultiDayEnabled((prev) => !prev)}
        />
        {multiDayEnabled && (
          <>
            <Label muted>{t('nutrition.details.multiDayHelp')}</Label>
            <Row>
              {multiDayOptions.map((targetDate) => {
                const selected = selectedDates.includes(targetDate);
                return (
                  <Button
                    key={targetDate}
                    title={targetDate}
                    selected={selected}
                    secondary={!selected}
                    disabled={logging}
                    onPress={() => toggleDate(targetDate)}
                  />
                );
              })}
            </Row>
          </>
        )}
      </View>

      <Field
        label={t('nutrition.details.note')}
        value={note}
        editable={!logging}
        onChangeText={setNote}
        multiline
        maxLength={2000}
      />

      {onReportError && (
        <View style={styles.section}>
          <Button
            title={t('nutrition.details.reportToggle')}
            secondary
            selected={reportOpen}
            disabled={reportSubmitting}
            onPress={() => {
              setReportOpen((prev) => !prev);
              setReportSent(false);
              setReportError(null);
            }}
          />
          {reportOpen && (
            <View
              style={[
                styles.panel,
                { backgroundColor: c.raised, borderColor: c.border },
              ]}
            >
              <Label muted>{t('nutrition.details.reportReason')}</Label>
              <Row>
                {foodReportReasons.map((reason) => (
                  <Button
                    key={reason}
                    title={t(`nutrition.reportReason.${reason}`)}
                    selected={reportReason === reason}
                    secondary={reportReason !== reason}
                    disabled={reportSubmitting}
                    onPress={() => setReportReason(reason)}
                  />
                ))}
              </Row>
              <Field
                label={t('nutrition.details.reportComment')}
                value={reportComment}
                editable={!reportSubmitting}
                onChangeText={setReportComment}
                multiline
                maxLength={2000}
              />
              {reportError && (
                <Text style={[styles.warningTitle, { color: c.danger }]}>
                  {reportError}
                </Text>
              )}
              {reportSent && <Label>{t('nutrition.details.reportSent')}</Label>}
              <Button
                title={
                  reportSubmitting
                    ? t('nutrition.saving')
                    : t('nutrition.details.reportSubmit')
                }
                disabled={reportSubmitting}
                onPress={() => {
                  void handleReportSubmit();
                }}
              />
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerText: {
    flex: 1,
    gap: spacing.xs,
  },
  section: {
    gap: spacing.xs,
  },
  badge: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  badgeText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  panel: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    minHeight: 40,
  },
  nutrientRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  nutrientLabel: {
    fontSize: typography.caption,
  },
  nutrientValue: {
    fontSize: typography.caption,
    fontWeight: '600',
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
