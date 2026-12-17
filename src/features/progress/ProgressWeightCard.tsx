import { memo, useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { BrandPhoto } from '../../components/BrandArt';
import { tToday } from '../../i18n/today';
import { radius } from '../../theme/radius';
import { panel, iconTile } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import { QuickWeightSheet } from '../today/QuickWeightSheet';
import { weightForDisplay } from './body';
import type { ProgressOverviewReport } from './overview';
import { WeightChart } from './WeightChart';

interface Props {
  overview: ProgressOverviewReport;
  locale: 'fr' | 'en';
  unit: 'kg' | 'lb';
  onOpen?: () => void;
  onSave?: (weightKg: number, diaryDate: string) => Promise<void>;
}

const light = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 218" preserveAspectRatio="none">
  <defs><radialGradient id="wash">
    <stop stop-color="#007FC9" stop-opacity=".24"/>
    <stop offset="1" stop-color="#007FC9" stop-opacity="0"/>
  </radialGradient></defs>
  <ellipse cx="317" cy="0" rx="249" ry="206" fill="url(#wash)"/>
</svg>`;

export const ProgressWeightCard = memo(function ProgressWeightCard({
  overview,
  locale,
  unit,
  onOpen,
  onSave,
}: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const [adding, setAdding] = useState(false);
  const [selection, setSelection] = useState<{
    period: number;
    date: string;
  } | null>(null);
  const select = useCallback(
    (date: string | null) =>
      setSelection(date ? { period: overview.periodDays, date } : null),
    [overview.periodDays],
  );
  const selectedDate =
    selection?.period === overview.periodDays ? selection.date : null;
  const { weightTrend: trend, latestWeightKg } = overview;
  const { points, latestKg } = trend;
  const last = points[points.length - 1];
  const chart = !!last && points[0]?.diaryDate !== last.diaryDate;
  // Trend points are chronological, so later entries replace earlier readings.
  const readings = new Map(points.map((p) => [p.diaryDate, p]));
  const selected = selectedDate ? readings.get(selectedDate) : undefined;
  const reading = selected ?? last;
  const kg = selected?.weightKg ?? latestKg;
  const num = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
    .format;
  const weight = (kg: number) => num(weightForDisplay(kg, unit));
  const compact =
    trend.maxKg !== null && weightForDisplay(trend.maxKg, unit) >= 100;
  // Match the endpoints of the visible line even when day one has several entries.
  const start = points[0] && readings.get(points[0].diaryDate);
  const delta =
    start && last
      ? weightForDisplay(last.weightKg - start.weightKg, unit)
      : null;
  const change =
    delta === null || !chart || selected
      ? null
      : Math.abs(delta) < 0.05
        ? '0'
        : (delta > 0 ? '+' : '−') + num(Math.abs(delta));
  const shortDate =
    reading &&
    new Date(reading.diaryDate + 'T12:00:00').toLocaleDateString(locale, {
      day: 'numeric',
      month: 'short',
    });
  const mean = selected?.movingAverage7dKg ?? trend.latestMovingAverage7dKg;
  const add = onSave ? () => setAdding(true) : onOpen;
  const title = fr ? 'Poids' : 'Weight';
  const addLabel = tToday(locale, 'today.progress.add');
  const empty =
    latestWeightKg === undefined
      ? fr
        ? 'Votre première pesée'
        : 'Your first weigh-in'
      : fr
        ? 'Aucune pesée sur la période'
        : 'No weigh-ins this period';
  return (
    <View style={[s.card, panel(c)]} testID="progress-weight-card">
      <View pointerEvents="none" style={s.glow}>
        <SvgXml xml={light} width="100%" height="100%" accessible={false} />
      </View>
      <View style={s.header}>
        <Pressable
          accessibilityRole={onOpen ? 'button' : 'header'}
          accessibilityLabel={title}
          disabled={!onOpen}
          onPress={onOpen}
          style={({ pressed }) => [s.link, { opacity: pressed ? 0.65 : 1 }]}
        >
          <View style={iconTile(c)}>
            <Icon name="scale" color={c.accent} size={22} />
          </View>
          <Text style={[s.label, { color: c.text }]}>{title}</Text>
          {onOpen && <Icon name="chevron-right" color={c.muted} size={16} />}
        </Pressable>
        {add && kg !== null && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={addLabel}
            onPress={add}
            style={({ pressed }) => [
              s.action,
              { backgroundColor: c.primary, opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <Icon name="plus" size={18} color={c.onPrimary} />
            <Text style={[s.actionText, { color: c.onPrimary }]}>
              {fr ? 'Pesée' : 'Log weight'}
            </Text>
          </Pressable>
        )}
      </View>
      <View style={s.intro}>
        <View style={s.measure}>
          {kg === null ? (
            <Text style={[s.empty, { color: c.text }]}>{empty}</Text>
          ) : (
            <>
              <View style={s.row}>
                <View style={s.number} testID="progress-weight-value">
                  <Text style={[s.weight, { color: c.text }]}>
                    {weight(kg)}
                  </Text>
                  <Text style={[s.unit, { color: c.muted }]}>{unit}</Text>
                </View>
                {change !== null && (
                  <View
                    style={[s.badge, { backgroundColor: c.soft }]}
                    accessible
                    accessibilityLabel={
                      (fr
                        ? 'Variation sur la période, '
                        : 'Change over period, ') +
                      change +
                      ' ' +
                      unit
                    }
                  >
                    {change !== '0' && (
                      <View
                        style={{
                          transform: [
                            {
                              rotate: change.startsWith('+')
                                ? '-40deg'
                                : '40deg',
                            },
                          ],
                        }}
                      >
                        <Icon name="arrow-right" color={c.accent} size={16} />
                      </View>
                    )}
                    <Text style={[s.delta, { color: c.accent }]}>
                      {change} {unit}
                    </Text>
                  </View>
                )}
              </View>
              <Text style={[s.date, { color: c.muted }]}>
                {selected
                  ? fr
                    ? 'Pesée'
                    : 'Weigh-in'
                  : fr
                    ? 'Dernière pesée'
                    : 'Last weigh-in'}
                {shortDate ? ' · ' + shortDate : ''}
              </Text>
            </>
          )}
        </View>
        {!chart && <BrandPhoto scene="lake" width="31%" maxWidth={112} />}
      </View>
      {chart && (
        <WeightChart
          points={points}
          unit={unit}
          locale={locale}
          selectedDate={selected?.diaryDate}
          onSelect={select}
        />
      )}
      {kg === null && add && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={addLabel}
          onPress={add}
          style={({ pressed }) => [
            s.action,
            {
              backgroundColor: c.primary,
              opacity: pressed ? 0.7 : 1,
              minHeight: 48,
              marginTop: 8,
            },
          ]}
        >
          <Icon name="plus" size={18} color={c.onPrimary} />
          <Text style={[s.actionText, { color: c.onPrimary }]}>{addLabel}</Text>
        </Pressable>
      )}
      {points.length > 1 && (
        <View style={[s.stats, { borderTopColor: c.border }]}>
          {(
            [
              ['Min.', trend.minKg],
              ['Max.', trend.maxKg],
              [fr ? 'Moy. 7 j' : '7d avg', mean],
            ] as const
          ).map(([label, value], i) => (
            <View
              key={label}
              style={[
                s.stat,
                i > 0 && {
                  borderLeftWidth: 1,
                  borderColor: c.border,
                  paddingLeft: 8,
                },
                i === 2 && { flex: 1.12 },
              ]}
            >
              <View style={s.key}>
                {i === 2 && chart && (
                  <View style={{ flexDirection: 'row', gap: 2 }}>
                    {[0, 1, 2].map((n) => (
                      <View
                        key={n}
                        style={[s.dash, { backgroundColor: c.carbs }]}
                      />
                    ))}
                  </View>
                )}
                <Text
                  style={[
                    s.statLabel,
                    { color: i === 2 && chart ? c.carbs : c.muted },
                  ]}
                >
                  {label}
                </Text>
              </View>
              <Text
                testID={
                  [
                    'progress-weight-min',
                    'progress-weight-max',
                    'progress-weight-mean',
                  ][i]
                }
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[
                  s.statValue,
                  { color: c.text },
                  compact && { fontSize: 15 },
                ]}
              >
                {value === null ? '—' : weight(value) + ' ' + unit}
              </Text>
            </View>
          ))}
        </View>
      )}
      {adding && onSave && (
        <QuickWeightSheet
          unit={unit}
          locale={locale}
          diaryDate={overview.asOfDate}
          lastWeight={
            latestWeightKg === undefined ? undefined : weight(latestWeightKg)
          }
          onSave={onSave}
          onClose={() => {
            setAdding(false);
            select(null);
          }}
        />
      )}
    </View>
  );
});

const s = StyleSheet.create({
  card: {
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 18,
    gap: 10,
  },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 218 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  link: {
    flexDirection: 'row',
    gap: 10,
    minHeight: 44,
    alignItems: 'center',
    flexShrink: 1,
  },
  label: {
    fontSize: 19,
    letterSpacing: -0.55,
    fontWeight: '700',
    flexShrink: 1,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.md,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  actionText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.22,
    flexShrink: 1,
  },
  intro: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  measure: { flex: 1, gap: 3 },
  empty: {
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.75,
    lineHeight: 29,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  number: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  weight: {
    fontSize: 42,
    lineHeight: 50,
    letterSpacing: -1.9,
    fontWeight: '800',
  },
  unit: { fontSize: 21, fontWeight: '600', letterSpacing: -0.6 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.sm,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  delta: { fontSize: 14, fontWeight: '700', letterSpacing: -0.25 },
  date: { fontSize: 13, fontWeight: '500' },
  stats: {
    marginTop: 4,
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 13,
  },
  stat: { flex: 1, gap: 4, paddingRight: 3 },
  statLabel: { fontSize: 13, fontWeight: '500', flexShrink: 1 },
  statValue: { fontSize: 17, fontWeight: '700', letterSpacing: -0.44 },
  key: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dash: { width: 4, height: 2, borderRadius: 1 },
});
