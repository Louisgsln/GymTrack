import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tNutrition, type NutritionCoreKey } from '../../i18n/nutritionCore';
import { fontFace } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { radius } from '../../theme/radius';
import type { FoodServingOption } from '../../types/nutrition';

const fractions = [0.5, 1, 1.5, 2];

type PortionProps = {
  locale: 'fr' | 'en';
  servings: FoodServingOption[];
  selected: FoodServingOption | null;
  onSelect: (id: string | null) => void;
  unit: 'g' | 'ml';
  allowCustom: boolean;
  amount: string;
  onAmountChange: (value: string) => void;
  quantity: string;
  parsedQuantity: number | null;
  onQuantityChange: (value: string) => void;
  disabled: boolean;
};

export function FoodPortionEditor({
  locale,
  servings,
  selected,
  onSelect,
  unit,
  allowCustom,
  amount,
  onAmountChange,
  quantity,
  parsedQuantity,
  onQuantityChange,
  disabled,
}: PortionProps) {
  const c = useTheme();
  const t = (key: NutritionCoreKey) => tNutrition(locale, key, { unit });
  const local = (n: number) =>
    locale === 'fr' ? String(n).replace('.', ',') : String(n);
  const [focus, setFocus] = useState<'amount' | 'quantity' | null>(null);
  const step = (delta: number) => {
    const next = Math.max(0.5, (parsedQuantity ?? 0) + delta);
    onQuantityChange(local(Number(next.toFixed(8))));
  };

  function servingButton(id: string | null, label: string) {
    const active = (selected?.id ?? null) === id;
    return (
      <Pressable
        key={id ?? 'custom-serving'}
        accessibilityRole="button"
        accessibilityLabel={
          id === null ? t('nutrition.details.customOption') : label
        }
        accessibilityState={{ selected: active, disabled }}
        disabled={disabled}
        onPress={() => onSelect(id)}
        style={({ pressed }) => [
          s.choice,
          {
            backgroundColor: active ? c.soft : 'transparent',
            borderColor: active ? c.accent : 'transparent',
            opacity: pressed ? 0.6 : 1,
          },
        ]}
      >
        <Text style={[s.choiceText, { color: active ? c.accent : c.muted }]}>
          {label}
        </Text>
      </Pressable>
    );
  }

  function stepButton(delta: number) {
    const decrement = delta < 0;
    const locked = disabled || (decrement && (parsedQuantity ?? 0) <= 0.5);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(
          decrement
            ? 'nutrition.details.decrease'
            : 'nutrition.details.increase',
        )}
        accessibilityState={{ disabled: locked }}
        disabled={locked}
        onPress={() => step(delta)}
        style={({ pressed }) => [
          s.stepButton,
          { opacity: locked ? 0.35 : pressed ? 0.6 : 1 },
        ]}
      >
        <Icon name={decrement ? 'minus' : 'plus'} size={19} color={c.accent} />
      </Pressable>
    );
  }
  return (
    <View style={s.editor}>
      <View style={[s.row, servings.length > 1 && s.stacked]}>
        <Text style={[s.label, s.servingTitle, { color: c.text }]}>
          {t('nutrition.details.serving')}
        </Text>
        <View
          style={[
            s.segment,
            servings.length === 1 && s.inlineSegment,
            { backgroundColor: c.background },
          ]}
        >
          {servings.map((serving) => servingButton(serving.id, serving.label))}
          {allowCustom &&
            servingButton(null, t('nutrition.details.customShort'))}
        </View>
      </View>
      {!selected && (
        <View style={s.row}>
          <Text style={[s.label, { color: c.text }]}>
            {t(
              unit === 'ml'
                ? 'nutrition.details.volumePerServing'
                : 'nutrition.details.massPerServing',
            )}
          </Text>
          <View
            style={[
              s.amount,
              {
                backgroundColor: c.background,
                borderColor: focus === 'amount' ? c.accent : c.border,
              },
            ]}
          >
            <TextInput
              accessibilityLabel={t('nutrition.details.customAmount')}
              value={amount}
              selectTextOnFocus
              keyboardType="decimal-pad"
              editable={!disabled}
              onChangeText={onAmountChange}
              onFocus={() => setFocus('amount')}
              onBlur={() => setFocus(null)}
              style={[s.number, { color: c.text, flex: 1 }]}
            />
            <Text style={[s.choiceText, { color: c.muted }]}>{unit}</Text>
          </View>
        </View>
      )}
      <View style={s.row}>
        <Text style={[s.label, { color: c.text }]}>
          {t('nutrition.details.quantity')}
        </Text>
        <View
          style={[
            s.stepper,
            {
              backgroundColor: c.background,
              borderColor: focus === 'quantity' ? c.accent : 'transparent',
            },
          ]}
        >
          {stepButton(-0.5)}
          <TextInput
            accessibilityLabel={t('nutrition.details.quantity')}
            value={quantity}
            keyboardType="decimal-pad"
            selectTextOnFocus
            editable={!disabled}
            onChangeText={onQuantityChange}
            onFocus={() => setFocus('quantity')}
            onBlur={() => setFocus(null)}
            style={[s.number, { color: c.text }]}
          />
          {stepButton(0.5)}
        </View>
      </View>
      <View style={s.presets}>
        {fractions.map((fraction) => {
          const active = parsedQuantity === fraction;
          const label = local(fraction) + '×';
          return (
            <Pressable
              key={fraction}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected: active, disabled }}
              disabled={disabled}
              onPress={() => onQuantityChange(local(fraction))}
              style={({ pressed }) => [
                s.presetTouch,
                { opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <View
                style={[
                  s.preset,
                  { backgroundColor: active ? c.primary : c.soft },
                ]}
              >
                <Text
                  style={[
                    s.choiceText,
                    { color: active ? c.onPrimary : c.accent },
                  ]}
                >
                  {label}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  editor: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 9 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  stacked: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  servingTitle: { flexShrink: 0 },
  inlineSegment: { flex: 1, maxWidth: 276 },
  label: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.25,
    flexShrink: 1,
  },
  segment: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    flexShrink: 1,
    padding: 3,
    gap: 2,
    borderRadius: radius.md,
  },
  choice: {
    borderWidth: 1,
    minHeight: 40,
    flexGrow: 1,
    flexShrink: 1,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 5,
  },
  choiceText: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
  },
  stepButton: {
    height: 44,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: {
    fontFamily: fontFace('800'),
    fontVariant: ['tabular-nums'],
    fontSize: 18,
    textAlign: 'center',
    paddingHorizontal: 0,
    minHeight: 44,
    width: 52,
  },
  amount: {
    width: 142,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 6,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  presets: { flexDirection: 'row', gap: 8 },
  presetTouch: { flex: 1, minHeight: 44, justifyContent: 'center' },
  preset: {
    minHeight: 35,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 14,
    paddingVertical: 4,
  },
});
