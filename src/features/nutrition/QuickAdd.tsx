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
  defaultMealSlotKeys,
  type MealSlot,
  type Nutrients,
} from '../../types/nutrition';

export interface QuickAddSubmitInput {
  diaryDate: string;
  mealSlotId: string | null;
  meal: string;
  name: string;
  nutrients: Nutrients;
  note?: string;
}

export interface QuickAddProps {
  date: string;
  mealSlots?: MealSlot[];
  initialMealSlotId?: string;
  locale?: 'fr' | 'en';
  onSubmit?: (input: QuickAddSubmitInput) => Promise<void> | void;
  onCancel?: () => void;
}

interface SlotOption {
  id: string | null;
  key: string;
  label: string;
}

function parseNonNegativeDecimal(raw: string): {
  valid: boolean;
  value?: number;
} {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: true, value: undefined };
  if (!/^\d+([.,]\d+)?$/.test(trimmed)) return { valid: false };
  const parsed = Number(trimmed.replace(',', '.'));
  if (!Number.isFinite(parsed) || parsed < 0) return { valid: false };
  return { valid: true, value: parsed };
}

const MACRO_FIELDS = [
  {
    key: 'energy_kcal',
    labelKey: 'nutrition.calories',
    unit: 'kcal',
  },
  {
    key: 'protein',
    labelKey: 'nutrition.protein',
    unit: 'g',
  },
  {
    key: 'carbohydrates',
    labelKey: 'nutrition.carbs',
    unit: 'g',
  },
  {
    key: 'fat',
    labelKey: 'nutrition.fat',
    unit: 'g',
  },
  {
    key: 'fiber',
    labelKey: 'nutrition.fiber',
    unit: 'g',
  },
  {
    key: 'sugar_alcohols',
    labelKey: 'nutrition.sugarAlcohols',
    unit: 'g',
  },
] as const;

type MacroFieldKey = (typeof MACRO_FIELDS)[number]['key'];

const INITIAL_VALUES: Record<MacroFieldKey, string> = {
  energy_kcal: '',
  protein: '',
  carbohydrates: '',
  fat: '',
  fiber: '',
  sugar_alcohols: '',
};

export function QuickAdd({
  date,
  mealSlots,
  initialMealSlotId,
  locale = 'fr',
  onSubmit,
  onCancel,
}: QuickAddProps) {
  const c = useTheme();
  const t = (key: NutritionCoreKey, params?: Record<string, string | number>) =>
    tNutrition(locale, key, params);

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

  const defaultSelectedKey = useMemo(() => {
    if (
      initialMealSlotId &&
      slotOptions.some((s) => s.id === initialMealSlotId)
    ) {
      return initialMealSlotId;
    }
    return slotOptions[0]?.key ?? 'LUNCH';
  }, [initialMealSlotId, slotOptions]);

  const [selectedSlotKey, setSelectedSlotKey] =
    useState<string>(defaultSelectedKey);
  const [label, setLabel] = useState('');
  const [values, setValues] =
    useState<Record<MacroFieldKey, string>>(INITIAL_VALUES);
  const [note, setNote] = useState('');
  const [validationError, setValidationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const selectedSlot =
    slotOptions.find((slot) => slot.key === selectedSlotKey) ?? slotOptions[0];

  const parsedFields = useMemo(() => {
    const result = {} as Record<
      MacroFieldKey,
      { valid: boolean; value?: number }
    >;
    for (const field of MACRO_FIELDS) {
      result[field.key] = parseNonNegativeDecimal(values[field.key]);
    }
    return result;
  }, [values]);

  const hasInvalidNumber = MACRO_FIELDS.some(
    (field) => !parsedFields[field.key].valid,
  );
  const hasAnyNutrient = MACRO_FIELDS.some(
    (field) => parsedFields[field.key].value !== undefined,
  );

  const handleSubmit = async () => {
    if (submittingRef.current) return;
    setSubmitError(null);

    if (hasInvalidNumber) {
      setValidationError(t('nutrition.quickAdd.validationInvalidNumber'));
      return;
    }
    if (!hasAnyNutrient) {
      setValidationError(t('nutrition.quickAdd.validationEmpty'));
      return;
    }

    setValidationError(null);

    const nutrients: Nutrients = {};
    for (const field of MACRO_FIELDS) {
      const parsed = parsedFields[field.key].value;
      if (parsed !== undefined) {
        nutrients[field.key] = {
          value: parsed,
          unit: field.unit,
        };
      }
    }

    const trimmedName = label.trim() || t('nutrition.quickAdd.defaultName');
    const trimmedNote = note.trim();
    const payload: QuickAddSubmitInput = {
      diaryDate: date,
      mealSlotId: selectedSlot?.id ?? null,
      meal: selectedSlot?.label ?? t('nutrition.slot.LUNCH'),
      name: trimmedName,
      nutrients,
      ...(trimmedNote ? { note: trimmedNote } : {}),
    };

    if (!onSubmit) return;

    submittingRef.current = true;
    setSubmitting(true);
    try {
      await onSubmit(payload);
      setLabel('');
      setValues(INITIAL_VALUES);
      setNote('');
      setValidationError(null);
    } catch {
      setSubmitError(t('nutrition.errorGeneric'));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <Label large>{t('nutrition.quickAdd.title')}</Label>
      <Label muted>{t('nutrition.quickAdd.help')}</Label>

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
                disabled={submitting}
                onPress={() => setSelectedSlotKey(slot.key)}
              />
            );
          })}
        </Row>
      </View>

      <Field
        label={t('nutrition.quickAdd.label')}
        value={label}
        editable={!submitting}
        onChangeText={setLabel}
        maxLength={160}
      />

      {MACRO_FIELDS.map((field) => (
        <Field
          key={field.key}
          label={t(field.labelKey)}
          value={values[field.key]}
          editable={!submitting}
          keyboardType="decimal-pad"
          onChangeText={(next) => {
            setValues((prev) => ({ ...prev, [field.key]: next }));
            setValidationError(null);
            setSubmitError(null);
          }}
        />
      ))}

      <Field
        label={t('nutrition.quickAdd.note')}
        value={note}
        editable={!submitting}
        onChangeText={setNote}
        multiline
        maxLength={2000}
      />

      {(hasInvalidNumber || validationError) && (
        <View
          accessibilityRole="alert"
          style={[
            styles.banner,
            { borderColor: c.danger, backgroundColor: c.raised },
          ]}
        >
          <Text style={[styles.bannerText, { color: c.danger }]}>
            {hasInvalidNumber
              ? t('nutrition.quickAdd.validationInvalidNumber')
              : validationError}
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
            submitting ? t('nutrition.saving') : t('nutrition.quickAdd.submit')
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
