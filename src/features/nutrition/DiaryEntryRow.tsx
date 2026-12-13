import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tNutrition } from '../../i18n/nutritionCore';
import { tToday } from '../../i18n/today';
import { useTheme } from '../../theme/useTheme';
import type { DiaryEntry } from '../../types/nutrition';

const macros = [
  ['protein', 'protein', 'nutrition.shortProtein'],
  ['carbs', 'carbohydrates', 'nutrition.shortCarbs'],
  ['fat', 'fat', 'nutrition.shortFat'],
] as const;

interface DiaryEntryRowProps {
  entry: DiaryEntry;
  locale: 'fr' | 'en';
  disabled: boolean;
  selected?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  onDelete?: () => void;
}

export function DiaryEntryRow({
  entry,
  locale,
  disabled,
  selected,
  onPress,
  onLongPress,
  onDelete,
}: DiaryEntryRowProps) {
  const c = useTheme();
  const selecting = selected !== undefined;
  const dash = tNutrition(locale, 'nutrition.dash');
  const kcal = entry.nutrients.energy_kcal?.value;
  const energy = kcal === undefined ? dash : Math.round(kcal) + ' kcal';
  const portion =
    entry.servingDescription?.trim() ||
    (entry.grams != null ? entry.grams.toLocaleString(locale) + ' g' : '');
  const values = macros.map(([key, nutrient, label]) => {
    const grams = entry.nutrients[nutrient]?.value;
    const value =
      grams === undefined
        ? dash
        : grams.toLocaleString(locale, {
            maximumFractionDigits: 1,
          }) + ' g';
    return { key, label: tNutrition(locale, label), value };
  });
  const content = (
    <>
      <View style={styles.head}>
        <AppText style={[styles.name, { color: c.text }]}>{entry.name}</AppText>
        <AppText style={[styles.energy, { color: c.text }]}>{energy}</AppText>
      </View>
      {portion ? (
        <AppText style={[styles.portion, { color: c.muted }]}>
          {portion}
        </AppText>
      ) : null}
      <View style={styles.bottom}>
        <View style={styles.macros}>
          {values.map(({ key, label, value }) => (
            <View key={key} style={styles.macro}>
              <View style={[styles.dot, { backgroundColor: c[key] }]} />
              <AppText style={[styles.macroLabel, { color: c.muted }]}>
                {label}
              </AppText>
              <AppText style={[styles.macroValue, { color: c.text }]}>
                {value}
              </AppText>
            </View>
          ))}
        </View>
        {selecting ? (
          <View
            style={[
              styles.check,
              {
                borderColor: selected ? c.primary : c.muted,
                backgroundColor: selected ? c.primary : 'transparent',
              },
            ]}
          >
            {selected && <Icon name="check" size={14} color={c.onPrimary} />}
          </View>
        ) : onPress ? (
          <Icon name="ellipsis" size={18} color={c.muted} />
        ) : null}
      </View>
    </>
  );

  if (!onPress && !onLongPress)
    return <View style={styles.row}>{content}</View>;
  const action =
    selecting || !onPress
      ? tNutrition(
          locale,
          selected
            ? 'nutrition.diary.entryDeselect'
            : 'nutrition.diary.entrySelect',
        )
      : 'Options';
  return (
    <Pressable
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityLabel={`${action} · ${entry.name}`}
      accessibilityValue={{
        text: [
          energy,
          portion,
          ...values.map(
            ({ key, value }) =>
              `${tToday(locale, `today.nutrition.${key}`)} ${value}`,
          ),
        ]
          .filter(Boolean)
          .join(', '),
      }}
      accessibilityState={{ checked: selected, selected, disabled }}
      accessibilityActions={[
        ...(onLongPress && onPress
          ? [
              {
                name: 'select',
                label: tNutrition(locale, 'nutrition.diary.entrySelect'),
              },
            ]
          : []),
        ...(onDelete
          ? [
              {
                name: 'delete',
                label: tNutrition(locale, 'nutrition.diary.entryDelete'),
              },
            ]
          : []),
      ]}
      onAccessibilityAction={({ nativeEvent }) => {
        if (disabled) return;
        if (nativeEvent.actionName === 'select') onLongPress?.();
        if (nativeEvent.actionName === 'delete') onDelete?.();
      }}
      disabled={disabled}
      onPress={onPress ?? onLongPress}
      // Keep a long-press handler through release so the initial selection
      // doesn't also fire the checkbox press after the row re-renders.
      onLongPress={selecting ? onPress : onLongPress}
      style={({ pressed }) => [
        styles.row,
        { opacity: disabled ? 0.55 : pressed ? 0.7 : 1 },
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 12, paddingHorizontal: 13, minHeight: 48 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  name: { flex: 1, fontSize: 15, fontWeight: '700', letterSpacing: -0.3 },
  energy: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.25,
    textAlign: 'right',
    maxWidth: '46%',
  },
  portion: { fontSize: 12, fontWeight: '500', marginTop: 2 },
  bottom: { flexDirection: 'row', alignItems: 'center', marginTop: 8, gap: 8 },
  macros: {
    flex: 1,
    flexDirection: 'row',
    columnGap: 14,
    rowGap: 5,
    flexWrap: 'wrap',
  },
  macro: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  macroLabel: { fontSize: 12, fontWeight: '700' },
  macroValue: { fontSize: 13, fontWeight: '600', letterSpacing: -0.2 },
  check: {
    width: 20,
    height: 20,
    borderWidth: 1.5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
