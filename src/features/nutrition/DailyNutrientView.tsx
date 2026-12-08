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
        style={[
          styles.nutrientCard,
          { backgroundColor: c.surface, borderColor: c.border },
        ]}
      >
        <View style={styles.cardTopRow}>
          <View style={styles.cardTitleGroup}>
            <Text
              style={[
                styles.nutrientTitle,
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
          <View style={styles.cardPrimaryRight}>
            <Text
              style={[
                styles.consumedValue,
                { color: row.isUnknown ? c.muted : c.text },
              ]}
            >
              {consumedText}
            </Text>
            {row.percent !== undefined ? (
              <View
                style={[
                  styles.percentPill,
                  { backgroundColor: c.soft, borderColor: c.border },
                ]}
              >
                <Text style={[styles.percentPillText, { color: c.accent }]}>
                  {percentText}
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.cardBottomRow}>
          <Text style={[styles.secondaryMeta, { color: c.muted }]}>
            {tNutrientAnalytics(locale, 'nutrientAnalytics.daily.colGoal')}:{' '}
            {goalText}
          </Text>
          <Text style={[styles.secondaryMeta, { color: c.muted }]}>
            {tNutrientAnalytics(locale, 'nutrientAnalytics.daily.colRemaining')}
            : {remainingText}
          </Text>
        </View>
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
    minHeight: 44,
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
  nutrientCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.sm,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  cardTitleGroup: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  nutrientTitle: {
    fontSize: typography.body,
    fontWeight: '600',
  },
  cardPrimaryRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 0,
  },
  consumedValue: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  percentPill: {
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  percentPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  secondaryMeta: {
    fontSize: typography.caption,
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
