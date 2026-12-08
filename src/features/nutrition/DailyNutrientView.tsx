import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Card, Label, Row } from '../../components/ui';
import {
  nutrientLabelKey,
  tNutrientAnalytics,
  type NutrientAnalyticsKey,
} from '../../i18n/nutrientAnalytics';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { CanonicalNutrientKey, DiaryEntry } from '../../types/nutrition';
import type {
  ComputedDailyGoal,
  NutritionGoal,
} from '../../types/nutritionAdvanced';
import {
  buildDailyNutrientView,
  formatAnalyticsAmount,
  formatAnalyticsNumber,
  NUTRIENT_CATEGORY_ORDER,
  type DailyNutrientRow,
} from './analytics';
import type { NutrientCategory } from './nutrients';

export type DailyNutrientCategoryFilter = NutrientCategory | 'ALL';

export interface DailyNutrientViewProps {
  entries: readonly DiaryEntry[];
  goal?: NutritionGoal | null;
  computedGoal?: ComputedDailyGoal | null;
  nutrientTargets?: Partial<Record<CanonicalNutrientKey, number>>;
  diaryDate?: string;
  initialCategory?: DailyNutrientCategoryFilter;
  locale?: 'fr' | 'en';
}

const CATEGORY_LABEL_KEYS: Record<
  DailyNutrientCategoryFilter,
  NutrientAnalyticsKey
> = {
  ALL: 'nutrientAnalytics.category.ALL',
  energy: 'nutrientAnalytics.category.energy',
  macro: 'nutrientAnalytics.category.macro',
  fat_breakdown: 'nutrientAnalytics.category.fat_breakdown',
  mineral: 'nutrientAnalytics.category.mineral',
  vitamin: 'nutrientAnalytics.category.vitamin',
};

const CATEGORY_FILTERS: readonly DailyNutrientCategoryFilter[] = [
  'ALL',
  ...NUTRIENT_CATEGORY_ORDER,
];

function labelForNutrient(
  locale: 'fr' | 'en',
  key: CanonicalNutrientKey,
): string {
  const i18nKey = nutrientLabelKey(key);
  return i18nKey ? tNutrientAnalytics(locale, i18nKey) : key;
}

export function DailyNutrientView({
  entries,
  goal,
  computedGoal,
  nutrientTargets,
  diaryDate,
  initialCategory = 'ALL',
  locale = 'fr',
}: DailyNutrientViewProps) {
  const c = useTheme();
  const [selectedCategory, setSelectedCategory] =
    useState<DailyNutrientCategoryFilter>(initialCategory);

  const view = useMemo(
    () =>
      buildDailyNutrientView(entries, {
        goal,
        computedGoal,
        nutrientTargets,
        diaryDate,
      }),
    [entries, goal, computedGoal, nutrientTargets, diaryDate],
  );

  const visibleCategories = useMemo(
    () =>
      selectedCategory === 'ALL'
        ? view.categories
        : view.categories.filter((cat) => cat.category === selectedCategory),
    [selectedCategory, view.categories],
  );

  const dash = tNutrientAnalytics(locale, 'nutrientAnalytics.common.dash');

  const renderRow = (row: DailyNutrientRow) => {
    const consumedText = row.isUnknown
      ? dash
      : formatAnalyticsAmount(row.consumed ?? 0, row.unit);
    const goalText =
      row.target !== undefined
        ? formatAnalyticsAmount(row.target, row.unit)
        : dash;
    const remainingText =
      row.remaining !== undefined
        ? row.remaining >= 0
          ? formatAnalyticsAmount(row.remaining, row.unit)
          : `+${formatAnalyticsAmount(Math.abs(row.remaining), row.unit)}`
        : dash;
    const percentText =
      row.percent !== undefined
        ? `${formatAnalyticsNumber(row.percent, 0)}%`
        : dash;

    return (
      <View
        key={row.key}
        style={[styles.tableRow, { borderTopColor: c.border }]}
      >
        <View style={styles.nameCell}>
          <Text
            style={[
              styles.cellText,
              { color: row.isUnknown ? c.muted : c.text },
            ]}
          >
            {labelForNutrient(locale, row.key)}
          </Text>
          {row.isPartial ? (
            <Text style={[styles.partialBadge, { color: c.muted }]}>
              {tNutrientAnalytics(
                locale,
                'nutrientAnalytics.common.partialCoverage',
                {
                  known: row.knownEntryCount,
                  total: row.totalEntryCount,
                },
              )}
            </Text>
          ) : null}
        </View>
        <Text
          style={[
            styles.valueCell,
            { color: row.isUnknown ? c.muted : c.text },
          ]}
        >
          {consumedText}
        </Text>
        <Text style={[styles.valueCell, { color: c.muted }]}>{goalText}</Text>
        <Text style={[styles.valueCell, { color: c.muted }]}>
          {remainingText}
        </Text>
        <Text style={[styles.percentCell, { color: c.text }]}>
          {percentText}
        </Text>
      </View>
    );
  };

  return (
    <Card>
      <View style={styles.headerRow}>
        <Label large>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.daily.title')}
        </Label>
        <Text style={[styles.metaText, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.common.entriesCount', {
            count: view.entryCount,
          })}
        </Text>
      </View>

      <Row>
        {CATEGORY_FILTERS.map((cat) => {
          const selected = selectedCategory === cat;
          const label = tNutrientAnalytics(locale, CATEGORY_LABEL_KEYS[cat]);
          return (
            <Pressable
              key={cat}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              onPress={() => setSelectedCategory(cat)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: selected ? c.accent : c.raised,
                  borderColor: selected ? c.accent : c.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  { color: selected ? c.accentText : c.text },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </Row>

      {view.entryCount === 0 ? (
        <Text style={[styles.noticeText, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.daily.emptyDay')}
        </Text>
      ) : null}

      {view.hasPartialData ? (
        <View
          style={[
            styles.partialBanner,
            { backgroundColor: c.raised, borderColor: c.border },
          ]}
        >
          <Text style={[styles.noticeText, { color: c.muted }]}>
            {tNutrientAnalytics(
              locale,
              'nutrientAnalytics.common.partialNotice',
            )}
          </Text>
        </View>
      ) : null}

      <View style={styles.categoryList}>
        {visibleCategories.map((group) => (
          <View
            key={group.category}
            style={[
              styles.categorySection,
              { backgroundColor: c.raised, borderColor: c.border },
            ]}
          >
            <View style={styles.categoryHeader}>
              <Text style={[styles.categoryTitle, { color: c.text }]}>
                {tNutrientAnalytics(
                  locale,
                  CATEGORY_LABEL_KEYS[group.category],
                )}
              </Text>
              <Text style={[styles.metaText, { color: c.muted }]}>
                {tNutrientAnalytics(
                  locale,
                  'nutrientAnalytics.daily.categoryCoverage',
                  {
                    known: group.knownNutrientCount,
                    total: group.totalNutrientCount,
                  },
                )}
              </Text>
            </View>

            <View style={styles.tableHeader}>
              <Text
                style={[styles.nameCell, styles.headerCell, { color: c.muted }]}
              >
                {tNutrientAnalytics(
                  locale,
                  'nutrientAnalytics.daily.colNutrient',
                )}
              </Text>
              <Text
                style={[
                  styles.valueCell,
                  styles.headerCell,
                  { color: c.muted },
                ]}
              >
                {tNutrientAnalytics(
                  locale,
                  'nutrientAnalytics.daily.colConsumed',
                )}
              </Text>
              <Text
                style={[
                  styles.valueCell,
                  styles.headerCell,
                  { color: c.muted },
                ]}
              >
                {tNutrientAnalytics(locale, 'nutrientAnalytics.daily.colGoal')}
              </Text>
              <Text
                style={[
                  styles.valueCell,
                  styles.headerCell,
                  { color: c.muted },
                ]}
              >
                {tNutrientAnalytics(
                  locale,
                  'nutrientAnalytics.daily.colRemaining',
                )}
              </Text>
              <Text
                style={[
                  styles.percentCell,
                  styles.headerCell,
                  { color: c.muted },
                ]}
              >
                {tNutrientAnalytics(
                  locale,
                  'nutrientAnalytics.daily.colPercent',
                )}
              </Text>
            </View>

            {group.nutrients.map(renderRow)}
          </View>
        ))}
      </View>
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
  filterChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
  },
  filterChipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  partialBanner: {
    padding: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  categoryList: {
    gap: spacing.md,
  },
  categorySection: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  categoryHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  categoryTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    gap: spacing.xs,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    borderTopWidth: 1,
    gap: spacing.xs,
  },
  headerCell: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  nameCell: {
    flex: 2,
  },
  valueCell: {
    flex: 1,
    fontSize: typography.caption,
    textAlign: 'right',
  },
  percentCell: {
    width: 44,
    fontSize: typography.caption,
    fontWeight: '600',
    textAlign: 'right',
  },
  cellText: {
    fontSize: typography.caption,
    fontWeight: '500',
  },
  partialBadge: {
    fontSize: 11,
  },
  metaText: {
    fontSize: typography.caption,
  },
  noticeText: {
    fontSize: typography.caption,
  },
});
