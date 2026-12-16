import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { tToday } from '../i18n/today';
import { useTheme } from '../theme/useTheme';
import { AppText } from './AppText';
import { BrandPhoto } from './BrandArt';
import { MetricRing } from './MetricRing';

interface NutritionSummaryProps {
  heading: ReactNode;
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
    <View style={styles.summary}>
      <View style={styles.top}>
        <View style={styles.energy}>
          {heading}
          <AppText style={[styles.amount, { color: c.text }]}>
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
          <BrandPhoto scene="nutrition" width={76} />
        )}
      </View>
      <View style={styles.macros}>
        {macros.map((key) => {
          const consumed = props[`${key}G`],
            target = props[`${key}GoalG`];
          return (
            <View key={key} style={styles.macro}>
              <AppText style={[styles.caption, { color: c.muted }]}>
                {tToday(locale, `today.nutrition.${key}`)}
              </AppText>
              <AppText style={[styles.value, { color: c.text }]}>
                {number(consumed, 1)}
                <AppText style={[styles.caption, { color: c.muted }]}>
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
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  energy: { flexGrow: 1, flexShrink: 1, flexBasis: 150, gap: 3 },
  amount: { fontSize: 32, fontWeight: '800', letterSpacing: -1.3 },
  goal: { fontSize: 14, fontWeight: '600', letterSpacing: -0.35 },
  macros: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  macro: { flexBasis: 76, flexGrow: 1, gap: 3 },
  value: { fontSize: 17, fontWeight: '700', letterSpacing: -0.4 },
  caption: { fontSize: 13, fontWeight: '500', letterSpacing: -0.25 },
  track: { height: 5, borderRadius: 3, marginTop: 5 },
});
