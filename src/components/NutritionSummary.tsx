import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { tToday } from '../i18n/today';
import { useTheme } from '../theme/useTheme';
import { AppText } from './AppText';
import { MetricRing } from './MetricRing';

interface NutritionSummaryProps {
  variant?: 'today' | 'diary';
  heading: ReactNode;
  emptyArtwork?: ReactNode;
  locale: 'fr' | 'en';
  caloriesConsumed?: number;
  caloriesGoal?: number;
  caloriesRemaining?: number;
  proteinG?: number;
  proteinGoalG?: number;
  carbsG?: number;
  carbsGoalG?: number;
  fatG?: number;
  fatGoalG?: number;
}

const macros = ['protein', 'carbs', 'fat'] as const;

const known = (value: number | undefined): value is number =>
  value !== undefined && Number.isFinite(value);

function validGoal(value: number | undefined): value is number {
  return known(value) && value > 0;
}

/** The diary can have partial totals. Unknown values never produce a progress bar. */
export function NutritionSummary(props: NutritionSummaryProps) {
  const { locale, heading, caloriesConsumed, caloriesGoal, caloriesRemaining } =
    props;
  const c = useTheme();
  const diary = props.variant === 'diary';
  const goal = validGoal(caloriesGoal) ? caloriesGoal : undefined;
  const remaining = known(caloriesRemaining)
    ? caloriesRemaining
    : known(caloriesConsumed) && goal !== undefined
      ? goal - caloriesConsumed
      : undefined;
  const number = (value: number | undefined, digits = 0) => {
    if (!known(value)) return '—';
    return value
      .toLocaleString(locale, {
        maximumFractionDigits: digits,
        useGrouping: locale === 'fr',
      })
      .replaceAll('\u202f', '\u00a0');
  };
  return (
    <View style={[styles.summary, diary && styles.diarySummary]}>
      <View style={[styles.top, diary && styles.diaryTop]}>
        <View style={styles.energy}>
          {heading}
          <AppText
            adjustsFontSizeToFit={diary}
            numberOfLines={diary ? 1 : undefined}
            style={[
              styles.amount,
              diary && styles.diaryAmount,
              { color: c.text },
            ]}
          >
            {number(caloriesConsumed)}
            <AppText style={[styles.goal, { color: c.muted }]}>
              {goal !== undefined ? ' / ' + number(goal) : ''} kcal
            </AppText>
          </AppText>
          {remaining !== undefined ? (
            <AppText style={[styles.caption, { color: c.muted }]}>
              {tToday(
                locale,
                remaining >= 0
                  ? 'today.nutrition.remaining'
                  : 'today.nutrition.overGoal',
                { value: number(Math.abs(remaining)) },
              )}
            </AppText>
          ) : goal === undefined ? (
            <AppText style={[styles.caption, { color: c.muted }]}>
              {tToday(locale, 'today.nutrition.noGoal')}
            </AppText>
          ) : null}
        </View>
        {known(caloriesConsumed) && goal !== undefined ? (
          <MetricRing percent={(100 * caloriesConsumed) / goal} />
        ) : (
          props.emptyArtwork
        )}
      </View>
      <View
        style={[
          styles.macros,
          diary && styles.diaryMacros,
          diary && { borderTopColor: c.border },
        ]}
      >
        {macros.map((key) => {
          const consumed = props[`${key}G`],
            target = props[`${key}GoalG`];
          return (
            <View key={key} style={styles.macro}>
              <View style={diary && styles.macroLabel}>
                {diary && (
                  <View style={[styles.dot, { backgroundColor: c[key] }]} />
                )}
                <AppText
                  style={[
                    styles.caption,
                    diary && styles.diaryCaption,
                    { color: c.muted },
                  ]}
                >
                  {tToday(locale, `today.nutrition.${key}`)}
                </AppText>
              </View>
              <AppText
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[
                  styles.value,
                  diary && styles.diaryValue,
                  { color: c.text },
                ]}
              >
                {number(consumed, 1)}
                <AppText
                  style={[
                    styles.caption,
                    diary && styles.diaryCaption,
                    { color: c.muted },
                  ]}
                >
                  {validGoal(target) ? ' / ' + number(target) : ''} g
                </AppText>
              </AppText>
              {known(consumed) && validGoal(target) && (
                <View style={[styles.track, { backgroundColor: c.border }]}>
                  <View
                    style={{
                      backgroundColor: c[key],
                      width: `${Math.max(0, Math.min(100, (100 * consumed) / target))}%`,
                      height: '100%',
                      borderRadius: 3,
                    }}
                  />
                </View>
              )}
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  summary: { gap: 18 },
  diarySummary: { gap: 13 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  diaryTop: { flexDirection: 'row-reverse', gap: 15 },
  energy: { flexGrow: 1, flexShrink: 1, flexBasis: 150, gap: 3 },
  amount: { fontSize: 32, fontWeight: '800', letterSpacing: -1.3 },
  diaryAmount: { fontSize: 36 },
  goal: { fontSize: 14, fontWeight: '600', letterSpacing: -0.35 },
  macros: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  diaryMacros: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  macro: { flexBasis: 76, flexGrow: 1, gap: 3 },
  macroLabel: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  value: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  caption: { fontSize: 13, fontWeight: '500', letterSpacing: -0.25 },
  diaryCaption: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  diaryValue: { fontSize: 19, lineHeight: 24, fontWeight: '800' },
  track: { height: 5, borderRadius: 3, marginTop: 5 },
});
