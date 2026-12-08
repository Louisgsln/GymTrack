import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Card, Label } from '../../components/ui';
import { tNutrientAnalytics } from '../../i18n/nutrientAnalytics';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { DiaryEntry, MealSlot } from '../../types/nutrition';
import type {
  ComputedDailyGoal,
  MealGoalTarget,
  NetCarbsRegion,
  NutritionGoal,
} from '../../types/nutritionAdvanced';
import {
  buildMacrosByMeal,
  formatAnalyticsAmount,
  formatAnalyticsNumber,
  type MealMacroBreakdownDetailItem,
} from './analytics';

export interface MacrosByMealProps {
  entries: readonly DiaryEntry[];
  slots: readonly MealSlot[];
  mealGoals?: Record<string, MealGoalTarget>;
  goal?: NutritionGoal | null;
  computedGoal?: ComputedDailyGoal | null;
  diaryDate?: string;
  netCarbsRegion?: NetCarbsRegion;
  locale?: 'fr' | 'en';
}

export function MacrosByMeal({
  entries,
  slots,
  mealGoals,
  goal,
  computedGoal,
  diaryDate,
  netCarbsRegion,
  locale = 'fr',
}: MacrosByMealProps) {
  const c = useTheme();

  const breakdown = useMemo(
    () =>
      buildMacrosByMeal(entries, slots, {
        mealGoals,
        goal,
        computedGoal,
        diaryDate,
        netCarbsRegion,
        unassignedLabel: tNutrientAnalytics(
          locale,
          'nutrientAnalytics.meals.unassigned',
        ),
      }),
    [
      entries,
      slots,
      mealGoals,
      goal,
      computedGoal,
      diaryDate,
      netCarbsRegion,
      locale,
    ],
  );

  const shortP = tNutrientAnalytics(
    locale,
    'nutrientAnalytics.meals.shortProtein',
  );
  const shortC = tNutrientAnalytics(
    locale,
    'nutrientAnalytics.meals.shortCarbs',
  );
  const shortF = tNutrientAnalytics(locale, 'nutrientAnalytics.meals.shortFat');
  const shortFib = tNutrientAnalytics(
    locale,
    'nutrientAnalytics.meals.shortFiber',
  );

  const hasAnyEntries = breakdown.meals.some((meal) => meal.entryCount > 0);

  const renderMealCard = (meal: MealMacroBreakdownDetailItem) => {
    const shareWidth = Math.max(0, Math.min(100, meal.calorieSharePercent));
    const goalCalorieWidth =
      meal.caloriesPercentOfGoal !== undefined
        ? Math.max(0, Math.min(100, meal.caloriesPercentOfGoal))
        : 0;

    return (
      <View
        key={meal.mealSlotId ?? '__unassigned__'}
        style={[
          styles.mealCard,
          { backgroundColor: c.raised, borderColor: c.border },
        ]}
      >
        <View style={styles.mealHeader}>
          <Text style={[styles.mealTitle, { color: c.text }]}>
            {meal.mealLabel}
          </Text>
          <Text style={[styles.metaText, { color: c.muted }]}>
            {tNutrientAnalytics(locale, 'nutrientAnalytics.meals.dailyShare', {
              percent: formatAnalyticsNumber(meal.calorieSharePercent, 0),
            })}
          </Text>
        </View>

        <View style={styles.mealMainRow}>
          <Text style={[styles.caloriesText, { color: c.text }]}>
            {formatAnalyticsAmount(meal.calories, 'kcal')}
          </Text>
          <Text style={[styles.metaText, { color: c.muted }]}>
            {meal.entryCount === 0
              ? tNutrientAnalytics(locale, 'nutrientAnalytics.meals.emptyMeal')
              : tNutrientAnalytics(
                  locale,
                  'nutrientAnalytics.common.entriesCount',
                  { count: meal.entryCount },
                )}
          </Text>
        </View>

        <View style={styles.macrosRow}>
          <Text style={[styles.macroItem, { color: c.text }]}>
            {shortP} {formatAnalyticsNumber(meal.proteinG, 1)}g
          </Text>
          <Text style={[styles.macroItem, { color: c.text }]}>
            {shortC} {formatAnalyticsNumber(meal.carbsG, 1)}g
          </Text>
          <Text style={[styles.macroItem, { color: c.text }]}>
            {shortF} {formatAnalyticsNumber(meal.fatG, 1)}g
          </Text>
          {meal.fiberG !== undefined ? (
            <Text style={[styles.macroItem, { color: c.muted }]}>
              {shortFib} {formatAnalyticsNumber(meal.fiberG, 1)}g
            </Text>
          ) : null}
        </View>

        <View style={[styles.barTrack, { backgroundColor: c.surface }]}>
          <View
            style={[
              styles.barFill,
              { backgroundColor: c.accent, width: `${shareWidth}%` },
            ]}
          />
        </View>

        {meal.target?.calories !== undefined ? (
          <View style={styles.goalSection}>
            <View style={styles.goalHeader}>
              <Text style={[styles.metaText, { color: c.text }]}>
                {tNutrientAnalytics(
                  locale,
                  'nutrientAnalytics.meals.goalProgress',
                  {
                    consumed: formatAnalyticsAmount(meal.calories, 'kcal'),
                    target: formatAnalyticsAmount(meal.target.calories, 'kcal'),
                  },
                )}
              </Text>
              {meal.remaining?.calories !== undefined ? (
                <Text style={[styles.metaText, { color: c.muted }]}>
                  {meal.remaining.calories >= 0
                    ? tNutrientAnalytics(
                        locale,
                        'nutrientAnalytics.meals.goalRemaining',
                        {
                          value: formatAnalyticsAmount(
                            meal.remaining.calories,
                            'kcal',
                          ),
                        },
                      )
                    : tNutrientAnalytics(
                        locale,
                        'nutrientAnalytics.meals.goalOver',
                        {
                          value: formatAnalyticsAmount(
                            Math.abs(meal.remaining.calories),
                            'kcal',
                          ),
                        },
                      )}
                </Text>
              ) : null}
            </View>
            <View style={[styles.barTrack, { backgroundColor: c.surface }]}>
              <View
                style={[
                  styles.barFill,
                  { backgroundColor: c.accent, width: `${goalCalorieWidth}%` },
                ]}
              />
            </View>
          </View>
        ) : null}

        {meal.partial ? (
          <Text style={[styles.metaText, { color: c.muted }]}>
            {tNutrientAnalytics(
              locale,
              'nutrientAnalytics.common.partialNotice',
            )}
          </Text>
        ) : null}
      </View>
    );
  };

  return (
    <Card>
      <View style={styles.header}>
        <Label large>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.meals.title')}
        </Label>
        <Text style={[styles.subtitle, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.meals.subtitle')}
        </Text>
      </View>

      <View
        style={[
          styles.summaryBox,
          { backgroundColor: c.raised, borderColor: c.border },
        ]}
      >
        <Text style={[styles.summaryLabel, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.meals.dailyTotal')}
        </Text>
        <Text style={[styles.summaryKcal, { color: c.text }]}>
          {formatAnalyticsAmount(breakdown.totalCalories, 'kcal')}
        </Text>
        <View style={styles.macrosRow}>
          <Text style={[styles.macroItem, { color: c.text }]}>
            {shortP} {formatAnalyticsNumber(breakdown.totalProteinG, 1)}g
          </Text>
          <Text style={[styles.macroItem, { color: c.text }]}>
            {shortC} {formatAnalyticsNumber(breakdown.totalCarbsG, 1)}g
          </Text>
          <Text style={[styles.macroItem, { color: c.text }]}>
            {shortF} {formatAnalyticsNumber(breakdown.totalFatG, 1)}g
          </Text>
          {breakdown.totalFiberG !== undefined ? (
            <Text style={[styles.macroItem, { color: c.muted }]}>
              {shortFib} {formatAnalyticsNumber(breakdown.totalFiberG, 1)}g
            </Text>
          ) : null}
        </View>
      </View>

      {!hasAnyEntries && breakdown.meals.length === 0 ? (
        <Text style={[styles.emptyText, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.meals.emptyDay')}
        </Text>
      ) : (
        <View style={styles.mealList}>
          {breakdown.meals.map(renderMealCard)}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: spacing.xs,
  },
  subtitle: {
    fontSize: typography.caption,
  },
  summaryBox: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  summaryLabel: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  summaryKcal: {
    fontSize: typography.heading,
    fontWeight: '700',
  },
  mealList: {
    gap: spacing.sm,
  },
  mealCard: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  mealHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  mealTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  mealMainRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    gap: spacing.sm,
  },
  caloriesText: {
    fontSize: typography.heading,
    fontWeight: '700',
  },
  macrosRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
  },
  macroItem: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  barTrack: {
    height: 6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginTop: spacing.xs,
  },
  barFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  goalSection: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  goalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  metaText: {
    fontSize: typography.caption,
  },
  emptyText: {
    fontSize: typography.body,
  },
});
