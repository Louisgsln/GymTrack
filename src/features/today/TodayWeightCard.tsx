import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tToday } from '../../i18n/today';
import { tUiPolish } from '../../i18n/uiPolish';
import { useTheme } from '../../theme/useTheme';
import { iconTile, panel } from '../../theme/surfaces';
import { weightForDisplay } from '../progress/body';
import { QuickWeightSheet } from './QuickWeightSheet';
import type { TodayWeightProgress } from './weightProgress';

function WeightChart({ points }: Pick<TodayWeightProgress, 'points'>) {
  const c = useTheme();
  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last || first.day === last.day) return null;

  const values = points.map((p) => p.kg);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const middle = (low + high) / 2;
  const scale = 44 / Math.max(1, high - low);
  const y = (kg: number) => (32 - (kg - middle) * scale).toFixed(2);
  const path = points
    .map(({ day, kg }, index) => {
      const x = 5 + (137 * (day - first.day)) / (last.day - first.day);
      return `${index ? 'L' : 'M'}${x.toFixed(2)} ${y(kg)}`;
    })
    .join(' ');
  const xml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 66">
    <defs>
      <linearGradient id="weightFill" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="${c.accent}" stop-opacity="0.28" />
        <stop offset="100%" stop-color="${c.accent}" stop-opacity="0" />
      </linearGradient>
    </defs>
    <path d="M5 32 H142" stroke="${c.border}" stroke-dasharray="3 5"/>
    <path d="${path} L142 66 H5 Z" fill="url(#weightFill)"/>
    <path d="${path}" fill="none" stroke="${c.accent}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="142" cy="${y(last.kg)}" r="8" fill="${c.accent}" opacity=".18"/>
    <circle cx="142" cy="${y(last.kg)}" r="4" fill="${c.accent}" stroke="${c.surface}" stroke-width="1.5"/>
  </svg>`;
  return (
    <View testID="today-weight-chart" style={s.chart}>
      <SvgXml xml={xml} width="100%" height="100%" accessible={false} />
    </View>
  );
}

interface Props {
  locale: 'fr' | 'en';
  unit: 'kg' | 'lb';
  diaryDate: string;
  progress: TodayWeightProgress;
  onOpen?: () => void;
  onSave?: (kg: number, weighInDate: string) => Promise<void>;
  onAdd?: () => void;
}

export function TodayWeightCard({
  locale,
  unit,
  diaryDate,
  progress,
  onOpen,
  onSave,
  onAdd,
}: Props) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  const {
    latestKg,
    latestDate,
    deltaKg,
    spanDays,
    points,
    targetKg,
    fraction,
  } = progress;
  const numbers = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const format = (kg: number) => numbers.format(weightForDisplay(kg, unit));
  const weight = latestKg === undefined ? undefined : format(latestKg);
  const change =
    deltaKg !== undefined && spanDays
      ? (Math.abs(weightForDisplay(deltaKg, unit)) < 0.05
          ? '0'
          : (deltaKg > 0 ? '+' : '−') + format(Math.abs(deltaKg))) +
        ' ' +
        unit
      : undefined;
  const period = spanDays
    ? tToday(locale, 'today.progress.span', { count: spanDays })
    : undefined;
  const date =
    latestDate && (!change || latestDate !== diaryDate)
      ? tToday(locale, 'today.progress.date', {
          date: new Date(latestDate + 'T12:00:00').toLocaleDateString(locale, {
            day: 'numeric',
            month: 'short',
            ...(latestDate.slice(0, 4) !== diaryDate.slice(0, 4)
              ? { year: 'numeric' }
              : {}),
          }),
        })
      : undefined;
  const goal =
    targetKg === undefined ? undefined : format(targetKg) + ' ' + unit;
  const goalLabel = tToday(locale, 'today.progress.goal');
  const percent =
    fraction === undefined
      ? undefined
      : fraction === 1
        ? tToday(locale, 'today.progress.reached')
        : Math.min(99, Math.round(fraction * 100)) +
          (locale === 'fr' ? ' %' : '%');
  const empty = tToday(locale, 'today.progress.first');
  const description = [
    weight ? weight + ' ' + unit : empty,
    change,
    period,
    date,
    goal && goalLabel + ' ' + goal,
    percent,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tToday(locale, 'today.progress.viewProgressCta')}
        accessibilityValue={{ text: description }}
        onPress={() => onOpen?.()}
        style={({ pressed }) => [
          s.card,
          panel(c),
          { opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <View style={s.header}>
          <View style={iconTile(c, 34)}>
            <Icon name="scale" size={18} color={c.accent} />
          </View>
          <Text style={[s.title, { color: c.text }]}>
            {tUiPolish(locale, 'uiPolish.today.progressCard.title')}
          </Text>
          <Icon name="chevron-right" size={16} color={c.muted} />
        </View>
        {weight ? (
          <View style={s.stats}>
            <View style={s.reading}>
              <Text
                style={[s.number, { color: c.text }]}
                adjustsFontSizeToFit
                numberOfLines={1}
              >
                {weight}
                <Text style={[s.unit, { color: c.muted }]}> {unit}</Text>
              </Text>
              {change && (
                <View style={s.line}>
                  <View
                    style={[
                      s.deltaBadge,
                      {
                        backgroundColor: c.iconSurface,
                        borderColor: c.iconEdge,
                      },
                    ]}
                  >
                    <Text style={[s.delta, { color: c.accent }]}>{change}</Text>
                  </View>
                  <Text style={[s.detail, { color: c.muted }]}>{period}</Text>
                </View>
              )}
              {date && (
                <Text style={[s.detail, { color: c.muted }]}>{date}</Text>
              )}
            </View>
            <WeightChart points={points} />
          </View>
        ) : (
          <Text style={[s.detail, { color: c.muted }]}>{empty}</Text>
        )}
        {goal && (
          <View testID="today-weight-goal" style={s.goal}>
            <View style={s.line}>
              <Text style={[s.detail, { color: c.muted }]}>
                {goalLabel}{' '}
                <Text style={{ fontWeight: '700', color: c.text }}>{goal}</Text>
              </Text>
              {percent && (
                <Text style={[s.percent, { color: c.accent }]}>{percent}</Text>
              )}
            </View>
            {fraction !== undefined && (
              <View style={[s.track, { backgroundColor: `${c.accent}20` }]}>
                <View
                  style={[
                    s.fill,
                    { backgroundColor: c.accent, width: `${fraction * 100}%` },
                  ]}
                />
              </View>
            )}
          </View>
        )}
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tToday(locale, 'today.progress.add')}
        onPress={() => (onSave ? setOpen(true) : onAdd?.())}
        style={s.add}
      >
        {({ pressed }) => (
          <View style={[iconTile(c, 34), { opacity: pressed ? 0.7 : 1 }]}>
            <Icon name="plus" color={c.accent} size={21} />
          </View>
        )}
      </Pressable>
      {open && onSave && (
        <QuickWeightSheet
          locale={locale}
          unit={unit}
          diaryDate={diaryDate}
          lastWeight={weight}
          onSave={onSave}
          onClose={() => setOpen(false)}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 18, gap: 14 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingRight: 44,
    minHeight: 34,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.65,
    flexShrink: 1,
  },
  add: {
    position: 'absolute',
    top: 10,
    right: 12,
    height: 44,
    width: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reading: { flex: 1, gap: 4 },
  number: { fontSize: 36, fontWeight: '800', letterSpacing: -1.3 },
  unit: { fontSize: 16, fontWeight: '600', letterSpacing: 0 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    columnGap: 6,
    rowGap: 4,
  },
  deltaBadge: {
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  delta: { fontSize: 12, fontWeight: '800' },
  detail: { fontSize: 13, fontWeight: '500' },
  chart: { width: '43%', height: 68 },
  goal: { gap: 8, marginTop: 2 },
  percent: { fontSize: 13, fontWeight: '800', marginLeft: 'auto' },
  track: { height: 7, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
});
