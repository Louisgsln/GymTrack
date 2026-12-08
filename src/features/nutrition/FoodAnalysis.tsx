import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Card, Label, Row } from '../../components/ui';
import {
  nutrientLabelKey,
  tNutrientAnalytics,
} from '../../i18n/nutrientAnalytics';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import type { DiaryEntry } from '../../types/nutrition';
import type { NetCarbsRegion } from '../../types/nutritionAdvanced';
import {
  buildFoodAnalysisReport,
  FOOD_ANALYSIS_NUTRIENTS,
  formatAnalyticsAmount,
  formatAnalyticsNumber,
  type AnalyticsNutrientKey,
} from './analytics';

export interface FoodAnalysisProps {
  entries: readonly DiaryEntry[];
  nutrientKey?: AnalyticsNutrientKey;
  initialNutrient?: AnalyticsNutrientKey;
  nutrients?: readonly AnalyticsNutrientKey[];
  limit?: number;
  groupBy?: 'food' | 'entry';
  diaryDate?: string;
  netCarbsRegion?: NetCarbsRegion;
  locale?: 'fr' | 'en';
  onSelectNutrient?: (key: AnalyticsNutrientKey) => void;
}

function labelForNutrient(
  locale: 'fr' | 'en',
  key: AnalyticsNutrientKey,
): string {
  const i18nKey = nutrientLabelKey(key);
  return i18nKey ? tNutrientAnalytics(locale, i18nKey) : key;
}

export function FoodAnalysis({
  entries,
  nutrientKey,
  initialNutrient = 'energy_kcal',
  nutrients = FOOD_ANALYSIS_NUTRIENTS,
  limit = 10,
  groupBy = 'food',
  diaryDate,
  netCarbsRegion = 'EU',
  locale = 'fr',
  onSelectNutrient,
}: FoodAnalysisProps) {
  const c = useTheme();
  const [internalNutrient, setInternalNutrient] =
    useState<AnalyticsNutrientKey>(initialNutrient);

  const activeNutrient = nutrientKey ?? internalNutrient;

  const report = useMemo(
    () =>
      buildFoodAnalysisReport(entries, activeNutrient, {
        limit,
        groupBy,
        diaryDate,
        netCarbsRegion,
      }),
    [entries, activeNutrient, limit, groupBy, diaryDate, netCarbsRegion],
  );

  const handleSelectNutrient = (key: AnalyticsNutrientKey) => {
    if (nutrientKey === undefined) {
      setInternalNutrient(key);
    }
    onSelectNutrient?.(key);
  };

  const dash = tNutrientAnalytics(locale, 'nutrientAnalytics.common.dash');
  const totalDisplay = report.isUnknown
    ? dash
    : formatAnalyticsAmount(report.totalAmount ?? 0, report.unit);

  return (
    <Card>
      <View style={styles.header}>
        <Label large>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.analysis.title')}
        </Label>
        <Text style={[styles.subtitle, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.analysis.subtitle')}
        </Text>
      </View>

      <Row>
        {nutrients.map((key) => {
          const selected = activeNutrient === key;
          const label = labelForNutrient(locale, key);
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ selected }}
              onPress={() => handleSelectNutrient(key)}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? c.accent : c.raised,
                  borderColor: selected ? c.accent : c.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: selected ? c.accentText : c.text },
                ]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </Row>

      <View style={styles.summaryRow}>
        <Text style={[styles.summaryTotal, { color: c.text }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.analysis.total', {
            value: totalDisplay,
          })}
        </Text>
        {report.isPartial ? (
          <Text style={[styles.metaText, { color: c.muted }]}>
            {tNutrientAnalytics(
              locale,
              'nutrientAnalytics.common.partialCoverage',
              {
                known: report.knownEntryCount,
                total: report.totalEntryCount,
              },
            )}
          </Text>
        ) : null}
      </View>

      {report.totalEntryCount === 0 ? (
        <Text style={[styles.emptyText, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.analysis.emptyDay')}
        </Text>
      ) : report.isUnknown ? (
        <Text style={[styles.emptyText, { color: c.muted }]}>
          {tNutrientAnalytics(
            locale,
            'nutrientAnalytics.analysis.unknownNutrient',
          )}
        </Text>
      ) : report.contributors.length === 0 ? (
        <Text style={[styles.emptyText, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.analysis.zeroTotal')}
        </Text>
      ) : (
        <View style={styles.list}>
          {report.contributors.map((item, index) => {
            const shareWidth = Math.max(0, Math.min(100, item.sharePercent));
            return (
              <View
                key={`${item.entryId}-${index}`}
                style={[
                  styles.contributorRow,
                  { backgroundColor: c.raised, borderColor: c.border },
                ]}
              >
                <View style={styles.contributorTop}>
                  <View style={styles.contributorTitleRow}>
                    <Text style={[styles.rankText, { color: c.muted }]}>
                      {tNutrientAnalytics(
                        locale,
                        'nutrientAnalytics.analysis.rank',
                        { rank: index + 1 },
                      )}
                    </Text>
                    <Text style={[styles.foodName, { color: c.text }]}>
                      {item.name}
                    </Text>
                    {item.entryCount > 1 ? (
                      <Text style={[styles.metaText, { color: c.muted }]}>
                        {tNutrientAnalytics(
                          locale,
                          'nutrientAnalytics.analysis.occurrences',
                          { count: item.entryCount },
                        )}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.amountText, { color: c.text }]}>
                    {formatAnalyticsAmount(item.amount, item.unit)}
                  </Text>
                </View>

                <View style={styles.barRow}>
                  <View
                    style={[styles.barTrack, { backgroundColor: c.surface }]}
                  >
                    <View
                      style={[
                        styles.barFill,
                        { backgroundColor: c.accent, width: `${shareWidth}%` },
                      ]}
                    />
                  </View>
                  <Text style={[styles.shareText, { color: c.muted }]}>
                    {tNutrientAnalytics(
                      locale,
                      'nutrientAnalytics.analysis.share',
                      { percent: formatAnalyticsNumber(item.sharePercent, 1) },
                    )}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}

      {report.isPartial ? (
        <Text style={[styles.metaText, { color: c.muted }]}>
          {tNutrientAnalytics(locale, 'nutrientAnalytics.common.partialNotice')}
        </Text>
      ) : null}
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
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: 44,
    justifyContent: 'center',
  },
  chipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  summaryTotal: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  list: {
    gap: spacing.sm,
  },
  contributorRow: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  contributorTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  contributorTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexShrink: 1,
  },
  rankText: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  foodName: {
    fontSize: typography.body,
    fontWeight: '600',
    flexShrink: 1,
  },
  amountText: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  barRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  barTrack: {
    flex: 1,
    height: 8,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  shareText: {
    fontSize: typography.caption,
    fontWeight: '600',
    minWidth: 48,
    textAlign: 'right',
  },
  metaText: {
    fontSize: typography.caption,
  },
  emptyText: {
    fontSize: typography.body,
  },
});
