import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { ActivityEntry } from '../../types/healthProgress';
import { RunPaceChart, RunRoute } from './RunCharts';
import { RunLiveHeader, RunSplits } from './RunLive';
import {
  plannedTotals,
  targetLabel,
  type Locale,
  type RunPlan,
} from './runPlan';
import {
  formatDistance,
  formatDuration,
  formatPace,
  metersPerUnit,
  paceFor,
  type RunUnit,
} from './runStats';
import { splitsFor, type RunTrack } from './runTrack';

type Props = {
  track: RunTrack;
  elapsedSeconds: number;
  locale: Locale;
  unit: RunUnit;
  plan?: RunPlan;
  previousRuns?: readonly ActivityEntry[];
};

function records(
  previous: readonly ActivityEntry[],
  meters: number,
  pace: number,
  fr: boolean,
) {
  let longest = 0,
    fastest = Infinity;
  for (const run of previous) {
    if (run.activityType !== 'RUNNING' || run.deletedAt || !run.distanceMeters)
      continue;
    longest = Math.max(longest, run.distanceMeters);
    // Same minimum distance as the personal best on the running history page.
    if (run.distanceMeters >= 1000)
      fastest = Math.min(fastest, paceFor(run) ?? Infinity);
  }
  const titles = [];
  if (longest > 0 && meters > longest)
    titles.push(fr ? 'Plus longue sortie' : 'Longest run');
  if (fastest < Infinity && meters >= 1000 && pace > 0 && pace < fastest)
    titles.push(fr ? 'Meilleure allure moyenne' : 'Best average pace');
  return titles.join(' · ');
}

function comparison(
  plan: RunPlan,
  { track, elapsedSeconds, locale, unit }: Props,
  average: number,
) {
  const fr = locale === 'fr';
  const { meters, seconds } = plannedTotals(plan);
  const sign = (diff: number) => (diff < 0 ? '−' : '+');
  const distance = (m: number) => {
    if (unit === 'km' && m < 1000) return Math.round(m) + ' m';
    if (unit === 'mi' && m < metersPerUnit('mi') / 100)
      return Math.round(m / 0.3048) + ' ft';
    return formatDistance(m, unit, locale) + ' ' + unit;
  };
  let goal = fr ? 'Objectif ' : 'Goal ';
  if (meters && seconds) {
    // Recoveries and warm-up also contribute distance. Don't equate the
    // total GPS distance with effort distance for a mixed plan.
    goal += targetLabel(plan, unit, locale) + ' + ' + formatDuration(seconds);
  } else {
    const diff = Math.round(
      meters ? track.meters - meters : elapsedSeconds - seconds,
    );
    const amount = meters ? distance : formatDuration;
    goal +=
      amount(meters || seconds) +
      ' · ' +
      (diff ? sign(diff) + amount(Math.abs(diff)) : fr ? 'Atteint' : 'Reached');
  }
  if (!plan.pace) return goal;
  const factor = metersPerUnit(unit) / 1000;
  const delta = Math.round(average * factor) - Math.round(plan.pace * factor);
  const pace =
    (fr ? 'Cible ' : 'Target ') + formatPace(plan.pace, unit) + ' /' + unit;
  return (
    goal +
    '\n' +
    pace +
    ' · ' +
    (delta
      ? (fr ? 'Moy. ' : 'Avg. ') +
        sign(delta) +
        formatDuration(Math.abs(delta)) +
        ' /' +
        unit
      : fr
        ? 'Dans la cible'
        : 'On pace')
  );
}

export function RunRecap(props: Props) {
  const { track, elapsedSeconds, locale, unit, plan, previousRuns } = props;
  const c = useTheme();
  const fr = locale === 'fr';
  const [tab, setTab] = useState<'route' | 'pace' | 'splits'>('route');
  // The stopwatch displays whole seconds, but the last fix may already
  // include the next fraction of a second (and a new distance milestone).
  const elapsedMs = Math.max(
    elapsedSeconds * 1000,
    track.points.at(-1)?.elapsedMs ?? 0,
  );
  const splits = useMemo(
    () => splitsFor(track, elapsedMs, unit),
    [track, elapsedMs, unit],
  );
  const average = track.meters ? elapsedMs / track.meters : 0;
  const record = useMemo(
    () => records(previousRuns ?? [], track.meters, average, fr),
    [previousRuns, track.meters, average, fr],
  );
  if (!track.meters || !elapsedSeconds) return null;
  const tabs = [
    ['route', fr ? 'Parcours' : 'Route'],
    ['pace', fr ? 'Allure' : 'Pace'],
    ['splits', fr ? 'Passages' : 'Splits'],
  ] as const;
  return (
    <View testID="run-recap" style={s.stack}>
      <RunLiveHeader
        track={track}
        elapsedMs={elapsedMs}
        unit={unit}
        locale={locale}
        splits={splits}
        complete
        running={false}
        backgroundColor={c.background}
      />
      {!!record && (
        <View style={s.row}>
          <Icon name="trophy" size={18} color={c.success} />
          <Text style={[s.label, { color: c.success }]}>{record}</Text>
        </View>
      )}
      {plan && (
        <View style={s.row}>
          <Icon name="target" size={18} color={c.accent} />
          <Text style={[s.label, { color: c.text }]}>
            {comparison(plan, props, average)}
          </Text>
        </View>
      )}
      <View style={[s.chart, inset(c)]}>
        <View style={[s.switch, { backgroundColor: c.soft }]}>
          {tabs.map(([id, label]) => {
            const selected = id === tab;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected }}
                onPress={() => setTab(id)}
                style={({ pressed }) => [
                  s.tab,
                  selected && { backgroundColor: c.surface },
                  { opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[s.label, { color: selected ? c.accent : c.muted }]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {tab === 'route' ? (
          <RunRoute track={track} locale={locale} unit={unit} />
        ) : tab === 'pace' ? (
          <RunPaceChart
            track={track}
            locale={locale}
            unit={unit}
            elapsedSeconds={elapsedMs / 1000}
            target={plan?.pace}
          />
        ) : (
          <RunSplits splits={splits} locale={locale} unit={unit} />
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  label: { fontSize: 14, fontWeight: '700', lineHeight: 20, flexShrink: 1 },
  chart: { gap: 12, padding: 12 },
  switch: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 4,
    borderRadius: radius.md,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
});
