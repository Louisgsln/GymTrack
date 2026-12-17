import { memo, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tNutrition } from '../../i18n/nutritionCore';
import { useTheme } from '../../theme/useTheme';
import { iconTile } from '../../theme/surfaces';
import type { CanonicalFoodItem } from '../../types/nutrition';
import { computeEntryFromCanonicalFood } from './diaryOperations';

type FoodResultProps = {
  food: CanonicalFoodItem;
  locale: 'fr' | 'en';
  favorite: boolean;
  busy: boolean;
  divider: boolean;
  onSelect: (food: CanonicalFoodItem) => void;
  onFavorite?: (food: CanonicalFoodItem) => void;
  onAdd?: (food: CanonicalFoodItem) => void;
};

function preview(food: CanonicalFoodItem) {
  try {
    // Match the exact default portion logged by +, including piece and ml units.
    return computeEntryFromCanonicalFood(food);
  } catch {
    // A provider can return an incomplete serving. Keep its details accessible.
    return null;
  }
}

export const FoodResult = memo(function FoodResult({
  food,
  locale,
  favorite,
  busy,
  divider,
  onSelect,
  onFavorite,
  onAdd,
}: FoodResultProps) {
  const c = useTheme();
  const entry = useMemo(() => preview(food), [food]);
  const nutrients = entry?.nutrients ?? food.nutrients;
  const portion =
    entry?.servingDescription ?? `${food.baseQuantity} ${food.baseUnit}`;
  const format = (value?: number, decimals = 1) => {
    if (value === undefined) return '—';
    const number = String(Number(value.toFixed(decimals)));
    return locale === 'fr' ? number.replace('.', ',') : number;
  };
  const calories = format(nutrients.energy_kcal?.value, 0) + ' kcal';
  const macros = [
    ['protein', 'shortProtein', 'protein'],
    ['carbohydrates', 'shortCarbs', 'carbs'],
    ['fat', 'shortFat', 'fat'],
  ] as const;
  const details = [food.brand, portion].filter(Boolean).join(' · ');
  return (
    <View
      testID="food-row-list"
      style={[
        styles.row,
        {
          borderTopWidth: divider ? StyleSheet.hairlineWidth : 0,
          borderColor: c.border,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={food.name}
        accessibilityHint={`${details}, ${calories}`}
        onPress={() => onSelect(food)}
        style={({ pressed }) => [styles.main, { opacity: pressed ? 0.65 : 1 }]}
      >
        <View style={styles.line}>
          <Text style={[styles.name, { color: c.text }]}>{food.name}</Text>
          <Text style={[styles.calories, { color: c.text }]}>{calories}</Text>
        </View>
        <Text style={[styles.meta, { color: c.muted }]}>{details}</Text>
        <View style={styles.macros}>
          {macros.map(([key, shortLabel, color]) => {
            const value = nutrients[key]?.value;
            const grams = value === undefined ? '—' : format(value) + ' g';
            return (
              <View key={key} style={styles.inline}>
                <View style={[styles.dot, { backgroundColor: c[color] }]} />
                <Text style={[styles.small, { color: c.muted }]}>
                  {tNutrition(locale, `nutrition.${shortLabel}`)}{' '}
                  <Text style={{ color: c.text, fontWeight: '600' }}>
                    {grams}
                  </Text>
                </Text>
              </View>
            );
          })}
        </View>
      </Pressable>
      {onFavorite && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${tNutrition(locale, favorite ? 'nutrition.details.favoriteRemove' : 'nutrition.details.favoriteAdd')} · ${food.name}`}
          accessibilityState={{ selected: favorite }}
          onPress={() => onFavorite(food)}
          style={styles.action}
        >
          <Icon name="star" size={18} color={favorite ? c.accent : c.muted} />
        </Pressable>
      )}
      {onAdd && entry && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${tNutrition(locale, 'nutrition.search.quickLogLabel')} · ${food.name}`}
          accessibilityHint={`${portion}, ${calories}`}
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => onAdd(food)}
          style={({ pressed }) => [
            styles.action,
            { opacity: busy || pressed ? 0.5 : 1 },
          ]}
        >
          <View style={iconTile(c, 34)}>
            <Icon name="plus" size={20} color={c.accent} />
          </View>
        </Pressable>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 15,
    paddingRight: 6,
    paddingVertical: 13,
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  main: {
    flex: 1,
    minWidth: 0,
    gap: 3,
    justifyContent: 'center',
    minHeight: 44,
  },
  name: { flex: 1, fontSize: 15, fontWeight: '700', letterSpacing: -0.28 },
  calories: {
    fontSize: 13,
    fontWeight: '700',
    alignSelf: 'flex-start',
    paddingTop: 1,
  },
  meta: { fontSize: 13, fontWeight: '500' },
  macros: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
    marginTop: 4,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  small: { fontSize: 12, fontWeight: '500' },
  action: {
    width: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
