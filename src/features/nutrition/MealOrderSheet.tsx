import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { ReorderList } from '../../components/ReorderList';
import { Sheet } from '../../components/mobile';
import { Button } from '../../components/ui';
import { tNutrition } from '../../i18n/nutritionCore';
import { useTheme } from '../../theme/useTheme';
import type { MealSlot } from '../../types/nutrition';
import { mealIcon } from './mealIcon';

type MealRow = Pick<MealSlot, 'id' | 'key' | 'label'> & { count: number };

export function MealOrderSheet({
  slots,
  locale,
  onClose,
  onSave,
}: {
  slots: MealRow[];
  locale: 'fr' | 'en';
  onClose(): void;
  onSave(ids: string[]): Promise<void> | void;
}) {
  const c = useTheme();
  const [rows, setRows] = useState(slots);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  const saving = useRef(false);
  const changed = rows.some((row, index) => row.id !== slots[index]?.id);
  const save = async () => {
    if (!changed || saving.current) return;
    saving.current = true;
    setPending(true);
    setError(false);
    try {
      await onSave(rows.map((row) => row.id));
      onClose();
    } catch {
      setError(true);
    } finally {
      saving.current = false;
      setPending(false);
    }
  };

  return (
    <Sheet
      visible
      fixedBody="fit"
      title={tNutrition(locale, 'nutrition.diary.organizeMeals')}
      onClose={() => {
        if (!saving.current) onClose();
      }}
    >
      <AppText style={[s.hint, { color: c.muted }]}>
        {tNutrition(locale, 'nutrition.diary.orderHint')}
      </AppText>
      <ReorderList
        prefix="meal"
        rows={rows}
        disabled={pending}
        rowId={(slot) => slot.id}
        rowName={(slot) => slot.label}
        renderContent={(slot, name) => (
          <>
            <View style={[s.icon, { backgroundColor: c.surface }]}>
              <Icon name={mealIcon(slot.key)} size={21} color={c.accent} />
            </View>
            <View style={s.label}>
              <AppText style={[s.name, { color: c.text }]} numberOfLines={2}>
                {name}
              </AppText>
              {slot.count > 0 && (
                <AppText style={[s.meta, { color: c.muted }]} numberOfLines={1}>
                  {tNutrition(
                    locale,
                    slot.count === 1
                      ? 'nutrition.diary.foodCount.one'
                      : 'nutrition.diary.foodCount',
                    { count: slot.count },
                  )}
                </AppText>
              )}
            </View>
          </>
        )}
        onOrder={(next) => {
          setError(false);
          setRows(next);
        }}
      />
      {error && (
        <AppText accessibilityRole="alert" style={{ color: c.danger }}>
          {tNutrition(locale, 'nutrition.errorGeneric')}
        </AppText>
      )}
      <Button
        testID="meal-order-save"
        disabled={pending || !changed}
        onPress={save}
        title={tNutrition(
          locale,
          pending
            ? 'nutrition.saving'
            : error
              ? 'nutrition.retry'
              : 'nutrition.diary.saveOrder',
        )}
      />
    </Sheet>
  );
}

const s = StyleSheet.create({
  hint: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    paddingHorizontal: 2,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1, minWidth: 0, gap: 2 },
  name: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  meta: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
});
