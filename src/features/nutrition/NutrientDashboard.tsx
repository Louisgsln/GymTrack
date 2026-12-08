import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Card, Label, Row } from '../../components/ui';
import {
  nutrientLabelKey,
  tNutrientAnalytics,
  type NutrientAnalyticsKey,
} from '../../i18n/nutrientAnalytics';
import { tNutrition } from '../../i18n/nutritionCore';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { DiaryEntry } from '../../types/nutrition';
import {
  nutritionDashboardModes,
  type ComputedDailyGoal,
  type NutritionDashboardMode,
  type NutritionGoal,
} from '../../types/nutritionAdvanced';
import {
  buildNutrientDashboard,
  formatAnalyticsAmount,
  formatAnalyticsNumber,
  type AnalyticsNutrientKey,
  type DashboardMetricDetail,
} from './analytics';

export interface NutrientDashboardProps {
  entries: readonly DiaryEntry[];
  goal?: NutritionGoal | null;
  computedGoal?: ComputedDailyGoal | null;
  mode?: NutritionDashboardMode;
  initialMode?: NutritionDashboardMode;
  customNutrients?: readonly AnalyticsNutrientKey[];
  nutrientTargets?: Partial<Record<AnalyticsNutrientKey, number>>;
  diaryDate?: string;
  locale?: 'fr' | 'en';
  onModeChange?: (mode: NutritionDashboardMode) => void;
  onCustomNutrientsChange?: (nutrients: AnalyticsNutrientKey[]) => void;
}

const DEFAULT_CUSTOM_NUTRIENTS: readonly AnalyticsNutrientKey[] = [
  'energy_kcal',
  'protein',
  'carbohydrates',
  'fat',
  'fiber',
];

const SELECTABLE_CUSTOM_NUTRIENTS: readonly AnalyticsNutrientKey[] = [
  'energy_kcal',
  'protein',
  'carbohydrates',
  'net_carbs',
  'fat',
  'fiber',
  'sugars',
  'saturated_fat',
  'cholesterol',
  'sodium',
  'potassium',
  'calcium',
  'iron',
  'magnesium',
  'zinc',
  'vitamin_a',
  'vitamin_b12',
  'vitamin_c',
  'vitamin_d',
  'vitamin_e',
  'vitamin_k',
];

const MODE_LABEL_KEYS: Record<NutritionDashboardMode, NutrientAnalyticsKey> = {
  MACROS: 'nutrientAnalytics.mode.MACROS',
  BALANCED: 'nutrientAnalytics.mode.BALANCED',
  HEART: 'nutrientAnalytics.mode.HEART',
  LOW_CARB: 'nutrientAnalytics.mode.LOW_CARB',
  CUSTOM: 'nutrientAnalytics.mode.CUSTOM',
};

function labelForNutrient(
  locale: 'fr' | 'en',
  key: AnalyticsNutrientKey,
): string {
  const i18nKey = nutrientLabelKey(key);
  return i18nKey ? tNutrientAnalytics(locale, i18nKey) : key;
}

export function NutrientDashboard({
  entries,
  goal,
  computedGoal,
  mode,
  initialMode,
  customNutrients,
  nutrientTargets,
  diaryDate,
  locale = 'fr',
  onModeChange,
  onCustomNutrientsChange,
}: NutrientDashboardProps) {
  const c = useTheme();
  const [internalMode, setInternalMode] = useState<NutritionDashboardMode>(
    initialMode ?? goal?.dashboardMode ?? 'MACROS',
  );
  const [internalCustomNutrients, setInternalCustomNutrients] = useState<
    AnalyticsNutrientKey[]
  >(() =>
    goal?.customDashboardNutrients && goal.customDashboardNutrients.length > 0
      ? [...goal.customDashboardNutrients]
      : [...DEFAULT_CUSTOM_NUTRIENTS],
  );

  const activeMode = mode ?? internalMode;
  const effectiveCustomNutrients = customNutrients ?? internalCustomNutrients;

  const handleToggleCustomNutrient = (key: AnalyticsNutrientKey) => {
    const exists = effectiveCustomNutrients.includes(key);
    if (exists && effectiveCustomNutrients.length <= 1) {
      return;
    }
    const next: AnalyticsNutrientKey[] = exists
      ? effectiveCustomNutrients.filter((item) => item !== key)
      : [...effectiveCustomNutrients, key];
    if (customNutrients === undefined) {
      setInternalCustomNutrients(next);
    }
    onCustomNutrientsChange?.(next);
  };

  const summary = useMemo(
    () =>
      buildNutrientDashboard(entries, {
        goal,
        computedGoal,
        mode: activeMode,
        customNutrients: effectiveCustomNutrients,
        nutrientTargets,
        diaryDate,
      }),
    [
      entries,
      goal,
      computedGoal,
      activeMode,
      effectiveCustomNutrients,
      nutrientTargets,
      diaryDate,
    ],
  );

  const handleSelectMode = (nextMode: NutritionDashboardMode) => {
    if (mode === undefined) {
      setInternalMode(nextMode);
    }
    onModeChange?.(nextMode);
  };

  const renderMetricCard = (metric: DashboardMetricDetail) => {
    const label = labelForNutrient(locale, metric.key);
    const dash = tNutrientAnalytics(locale, 'nutrientAnalytics.common.dash');
    const notProvided = tNutrientAnalytics(
      locale,
      'nutrientAnalytics.common.notProvided',
    );
    const consumedText = metric.isUnknown
      ? `${dash} (${notProvided})`
      : formatAnalyticsAmount(metric.consumed ?? 0, metric.unit);

    const targetText =
      metric.target !== undefined
        ? formatAnalyticsAmount(metric.target, metric.unit)
        : undefined;

    const remainingText =
      metric.remaining !== undefined
        ? metric.remaining >= 0
          ? tNutrientAnalytics(
              locale,
              'nutrientAnalytics.dashboard.remaining',
              {
                value: formatAnalyticsAmount(metric.remaining, metric.unit),
              },
            )
          : tNutrientAnalytics(
              locale,
              'nutrientAnalytics.dashboard.overTarget',
              {
                value: formatAnalyticsAmount(
                  Math.abs(metric.remaining),
                  metric.unit,
                ),
              },
            )
        : undefined;

    const clampedPercent =
      metric.percent !== undefined
        ? Math.max(0, Math.min(100, metric.percent))
        : 0;

    return (
      <View
        key={metric.key}
        style={[
          styles.metricCard,
          { backgroundColor: c.raised, borderColor: c.border },
        ]}
      >
        <View style={styles.metricHeader}>
          <Text style={[styles.metricName, { color: c.text }]}>{label}</Text>
          {metric.isPartial ? (
            <Text style={[styles.partialPill, { color: c.muted }]}>
              {tNutrientAnalytics(
                locale,
                'nutrientAnalytics.common.partialCoverage',
                {
                  known: metric.knownEntryCount,
                  total: metric.totalEntryCount,
                },
              )}
            </Text>
          ) : null}
        </View>

        <View style={styles.metricValuesRow}>
          <Text
            style={[
              styles.metricConsumed,
              { color: metric.isUnknown ? c.muted : c.text },
            ]}
          >
            {consumedText}
          </Text>
          {targetText ? (
            <Text style={[styles.metricTarget, { color: c.muted }]}>
              {tNutrientAnalytics(locale, 'nutrientAnalytics.dashboard.target')}
              : {targetText}
            </Text>
          ) : null}
        </View>

        {metric.target !== undefined ? (
          <View style={styles.progressBlock}>
            <View
              style={[styles.progressTrack, { backgroundColor: c.surface }]}
            >
              <View
                style={[
                  styles.progressFill,
                  {
                    backgroundColor: c.accent,
                    width: `${clampedPercent}%`,
                  },
                ]}
              />
            </View>
            <View style={styles.progressFooter}>
              {remainingText ? (
                <Text style={[styles.metaText, { color: c.muted }]}>
                  {remainingText}
                </Text>
              ) : (
                <Text style={[styles.metaText, { color: c.muted }]}>
                  {dash}
                </Text>
              )}
              {metric.percent !== undefined ? (
                <Text style={[styles.metaText, { color: c.text }]}>
                  {tNutrientAnalytics(
                    locale,
                    'nutrientAnalytics.dashboard.percentOfGoal',
                    { percent: formatAnalyticsNumber(metric.percent, 0) },
                  )}
                </Text>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  return (
    <Card>
      <View style={styles.headerRow}>
        <Label large>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.dashboard.title')}
        </Label>
        <Text style={[styles.metaText, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.common.entriesCount', {
            count: summary.entryCount,
          })}
        </Text>
      </View>

      <Row>
        {nutritionDashboardModes.map((modeOption) => {
          const selected = activeMode === modeOption;
          const chipLabel = tNutrientAnalytics(
            locale,
            MODE_LABEL_KEYS[modeOption],
          );
          return (
            <Pressable
              key={modeOption}
              accessibilityRole="button"
              accessibilityLabel={chipLabel}
              accessibilityState={{ selected }}
              onPress={() => handleSelectMode(modeOption)}
              style={[
                styles.modeChip,
                {
                  backgroundColor: selected ? c.accent : c.raised,
                  borderColor: selected ? c.accent : c.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.modeChipText,
                  { color: selected ? c.accentText : c.text },
                ]}
              >
                {chipLabel}
              </Text>
            </Pressable>
          );
        })}
      </Row>

      {activeMode === 'CUSTOM' ? (
        <View
          style={[
            styles.customPickerBox,
            { backgroundColor: c.raised, borderColor: c.border },
          ]}
        >
          <Label>
            {tNutrition(locale, 'nutrition.analytics.customPickerTitle')}
          </Label>
          <Label muted>
            {tNutrition(locale, 'nutrition.analytics.customPickerHelp')}
          </Label>
          <Row>
            {SELECTABLE_CUSTOM_NUTRIENTS.map((nutrientKey) => {
              const selected = effectiveCustomNutrients.includes(nutrientKey);
              const chipLabel = labelForNutrient(locale, nutrientKey);
              return (
                <Pressable
                  key={nutrientKey}
                  accessibilityRole="button"
                  accessibilityLabel={chipLabel}
                  accessibilityState={{ selected }}
                  onPress={() => handleToggleCustomNutrient(nutrientKey)}
                  style={[
                    styles.modeChip,
                    {
                      backgroundColor: selected ? c.accent : c.surface,
                      borderColor: selected ? c.accent : c.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modeChipText,
                      { color: selected ? c.accentText : c.text },
                    ]}
                  >
                    {chipLabel}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
        </View>
      ) : null}

      {summary.entryCount === 0 ? (
        <Text style={[styles.noticeText, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.dashboard.emptyDay')}
        </Text>
      ) : null}

      <View style={styles.metricsList}>
        {summary.metrics.map(renderMetricCard)}
      </View>

      {summary.hasPartialData ? (
        <Text style={[styles.noticeText, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.common.partialNotice')}
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  modeChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
  },
  modeChipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  metricsList: {
    gap: spacing.sm,
  },
  metricCard: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  metricHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  metricName: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  partialPill: {
    fontSize: typography.caption,
    fontWeight: '500',
  },
  metricValuesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  metricConsumed: {
    fontSize: typography.heading,
    fontWeight: '700',
  },
  metricTarget: {
    fontSize: typography.caption,
  },
  progressBlock: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  progressTrack: {
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  progressFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  metaText: {
    fontSize: typography.caption,
  },
  noticeText: {
    fontSize: typography.caption,
  },
  customPickerBox: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
});
