import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { EmptyArtwork } from '../../components/EmptyArtwork';
import { Button, Card, Label, Row } from '../../components/ui';
import { tMealsRecipes, type MealsRecipesKey } from '../../i18n/mealsRecipes';
import { tNutrition } from '../../i18n/nutritionCore';
import type { SavedMealWithItems } from '../../services/savedMeals';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import { scaleNutrients } from './nutrients';
import {
  nutrientsToNutrientValues,
  type MealSlot,
} from '../../types/nutrition';

const SCALE_PRESETS = [0.5, 1, 1.5] as const;

export interface SavedMealsViewProps {
  savedMeals: readonly SavedMealWithItems[];
  mealSlots?: readonly MealSlot[];
  defaultMealSlotId?: string | null;
  locale?: 'fr' | 'en';
  onLogSavedMeal?: (
    savedMealId: string,
    scale: number,
    mealSlotId?: string | null,
  ) => Promise<void> | void;
  onDeleteSavedMeal?: (savedMealId: string) => Promise<void> | void;
  onEditSavedMeal?: (savedMeal: SavedMealWithItems) => void;
  onCreateSavedMeal?: () => void;
}

function formatMetric(value: number | undefined, dash: string): string {
  if (value === undefined || !Number.isFinite(value)) return dash;
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

export function SavedMealsView({
  savedMeals,
  mealSlots,
  defaultMealSlotId,
  locale = 'fr',
  onLogSavedMeal,
  onDeleteSavedMeal,
  onEditSavedMeal,
  onCreateSavedMeal,
}: SavedMealsViewProps) {
  const c = useTheme();
  const t = (key: MealsRecipesKey, params?: Record<string, string | number>) =>
    tMealsRecipes(locale, key, params);

  const activeSlots = (mealSlots ?? [])
    .filter((slot) => !slot.archived && !slot.deletedAt)
    .sort((a, b) => a.position - b.position);

  const [scalesById, setScalesById] = useState<Record<string, number>>({});
  const [slotsById, setSlotsById] = useState<Record<string, string>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const actionLockRef = useRef(false);

  const getScale = (id: string) => scalesById[id] ?? 1;

  const setScale = (id: string, scale: number) => {
    setScalesById((prev) => ({ ...prev, [id]: scale }));
  };

  const getSelectedSlotId = (entry: SavedMealWithItems): string | null => {
    if (activeSlots.length === 0) return null;
    const explicit = slotsById[entry.meal.id];
    if (explicit && activeSlots.some((s) => s.id === explicit)) {
      return explicit;
    }
    if (
      entry.meal.defaultMealSlotId &&
      activeSlots.some((s) => s.id === entry.meal.defaultMealSlotId)
    ) {
      return entry.meal.defaultMealSlotId;
    }
    if (
      defaultMealSlotId &&
      activeSlots.some((s) => s.id === defaultMealSlotId)
    ) {
      return defaultMealSlotId;
    }
    return activeSlots[0]?.id ?? null;
  };

  const handleLog = async (entry: SavedMealWithItems) => {
    const savedMealId = entry.meal.id;
    if (!onLogSavedMeal || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyId(savedMealId);
    setErrorMessage(null);
    setFeedback(null);
    try {
      const chosenSlotId = getSelectedSlotId(entry);
      if (activeSlots.length > 0) {
        await onLogSavedMeal(savedMealId, getScale(savedMealId), chosenSlotId);
        const slot = activeSlots.find((s) => s.id === chosenSlotId);
        setFeedback(
          slot
            ? tNutrition(locale, 'nutrition.diary.loggedToSlot', {
                name: entry.meal.name,
                slot: slot.label,
              })
            : t('mealsRecipes.savedMeals.logged'),
        );
      } else {
        await onLogSavedMeal(savedMealId, getScale(savedMealId));
        setFeedback(t('mealsRecipes.savedMeals.logged'));
      }
    } catch {
      setErrorMessage(t('mealsRecipes.errorGeneric'));
    } finally {
      actionLockRef.current = false;
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (savedMealId: string) => {
    if (!onDeleteSavedMeal || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyId(savedMealId);
    setErrorMessage(null);
    setFeedback(null);
    try {
      await onDeleteSavedMeal(savedMealId);
      setConfirmDeleteId(null);
    } catch {
      setErrorMessage(t('mealsRecipes.errorGeneric'));
    } finally {
      actionLockRef.current = false;
      setBusyId(null);
    }
  };

  const dash = t('mealsRecipes.dash');

  return (
    <View style={styles.container}>
      <Row>
        <Label large>{t('mealsRecipes.savedMeals.title')}</Label>
        {onCreateSavedMeal ? (
          <Button
            title={t('mealsRecipes.savedMeals.create')}
            onPress={onCreateSavedMeal}
            secondary
          />
        ) : null}
      </Row>

      {feedback ? (
        <Text style={[styles.feedback, { color: c.accent }]}>{feedback}</Text>
      ) : null}
      {errorMessage ? (
        <Text style={[styles.feedback, { color: c.danger }]}>
          {errorMessage}
        </Text>
      ) : null}

      {savedMeals.length === 0 ? (
        <Card>
          <EmptyArtwork kind="diary">
            <Label muted>{t('mealsRecipes.savedMeals.empty')}</Label>
          </EmptyArtwork>
        </Card>
      ) : (
        savedMeals.map((entry) => {
          const { meal } = entry;
          const scale = getScale(meal.id);
          const scaledNutrients = scaleNutrients(entry.totalNutrients, scale);
          const scaledValues = nutrientsToNutrientValues(scaledNutrients);
          const isBusy = busyId === meal.id;
          const isConfirmingDelete = confirmDeleteId === meal.id;

          return (
            <Card key={meal.id}>
              <View style={styles.header}>
                <Label large>{meal.name}</Label>
                <Label muted>
                  {t('mealsRecipes.savedMeals.itemCount', {
                    count: entry.itemCount,
                  })}
                </Label>
              </View>

              {meal.description ? (
                <Label muted>{meal.description}</Label>
              ) : null}

              <View
                style={[
                  styles.macroBox,
                  { backgroundColor: c.background, borderColor: c.border },
                ]}
              >
                <Text style={[styles.macroPrimary, { color: c.text }]}>
                  {formatMetric(scaledValues.calories, dash)}{' '}
                  {t('mealsRecipes.kcal')}
                </Text>
                <Text style={[styles.macroSecondary, { color: c.muted }]}>
                  {t('mealsRecipes.shortProtein')}{' '}
                  {formatMetric(scaledValues.proteinG, dash)}g ·{' '}
                  {t('mealsRecipes.shortCarbs')}{' '}
                  {formatMetric(scaledValues.carbsG, dash)}g ·{' '}
                  {t('mealsRecipes.shortFat')}{' '}
                  {formatMetric(scaledValues.fatG, dash)}g
                  {scaledValues.fiberG !== undefined
                    ? ` · ${t('mealsRecipes.shortFiber')} ${formatMetric(scaledValues.fiberG, dash)}g`
                    : ''}
                </Text>
              </View>

              <View style={styles.scaleSection}>
                <Label muted>{t('mealsRecipes.savedMeals.scale')}</Label>
                <Row>
                  {SCALE_PRESETS.map((preset) => {
                    const label = `${preset}×`;
                    const selected = scale === preset;
                    return (
                      <Button
                        key={preset}
                        title={`${label} (${meal.name})`}
                        secondary={!selected}
                        selected={selected}
                        disabled={isBusy}
                        onPress={() => setScale(meal.id, preset)}
                      />
                    );
                  })}
                </Row>
              </View>

              {activeSlots.length > 0 && onLogSavedMeal ? (
                <View style={styles.scaleSection}>
                  <Label muted>
                    {tNutrition(locale, 'nutrition.mealSlot')}
                  </Label>
                  <Row>
                    {activeSlots.map((slot) => {
                      const selected = getSelectedSlotId(entry) === slot.id;
                      return (
                        <Button
                          key={slot.id}
                          title={`${slot.label} (${meal.name})`}
                          secondary={!selected}
                          selected={selected}
                          disabled={isBusy}
                          onPress={() =>
                            setSlotsById((prev) => ({
                              ...prev,
                              [meal.id]: slot.id,
                            }))
                          }
                        />
                      );
                    })}
                  </Row>
                </View>
              ) : null}

              <Row>
                {onLogSavedMeal ? (
                  <Button
                    title={`${t('mealsRecipes.savedMeals.log')} — ${meal.name}`}
                    disabled={isBusy}
                    onPress={() => void handleLog(entry)}
                  />
                ) : null}
                {onEditSavedMeal ? (
                  <Button
                    title={`${t('mealsRecipes.savedMeals.edit')} — ${meal.name}`}
                    secondary
                    disabled={isBusy}
                    onPress={() => onEditSavedMeal(entry)}
                  />
                ) : null}
                {onDeleteSavedMeal && !isConfirmingDelete ? (
                  <Button
                    title={`${t('mealsRecipes.delete')} — ${meal.name}`}
                    secondary
                    disabled={isBusy}
                    onPress={() => setConfirmDeleteId(meal.id)}
                  />
                ) : null}
              </Row>

              {isConfirmingDelete ? (
                <View
                  style={[
                    styles.confirmBox,
                    { backgroundColor: c.background, borderColor: c.danger },
                  ]}
                >
                  <Label>{t('mealsRecipes.savedMeals.deletePrompt')}</Label>
                  <Row>
                    <Button
                      title={t('mealsRecipes.savedMeals.deleteConfirm')}
                      disabled={isBusy}
                      onPress={() => void handleConfirmDelete(meal.id)}
                    />
                    <Button
                      title={t('mealsRecipes.cancel')}
                      secondary
                      disabled={isBusy}
                      onPress={() => setConfirmDeleteId(null)}
                    />
                  </Row>
                </View>
              ) : null}
            </Card>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  header: {
    gap: spacing.xs,
  },
  macroBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  macroPrimary: {
    fontSize: typography.title,
    fontWeight: '700',
  },
  macroSecondary: {
    fontSize: typography.body,
  },
  scaleSection: {
    gap: spacing.xs,
  },
  confirmBox: {
    borderWidth: 1,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.sm,
  },
  feedback: {
    fontSize: typography.body,
    fontWeight: '600',
  },
});
