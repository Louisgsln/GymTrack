import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import type { HealthProgressServices } from '../../services/healthProgress';
import { useRunHistory } from '../running/useRuns';
import { useTheme } from '../../theme/useTheme';
import { displayDay } from '../history/dates';
import { shiftDiaryDate } from '../nutrition/diaryOperations';
import {
  formatDistance,
  formatDuration,
  formatPace,
  runTotals,
} from '../running/runStats';

type Locale = 'fr' | 'en';

export function useProgressRuns(
  health: HealthProgressServices,
  enabled: boolean,
) {
  const { runs, unit } = useRunHistory(health, enabled);
  return { entries: runs.data, failed: runs.isError, unit: unit.data ?? 'km' };
}

export type ProgressRuns = ReturnType<typeof useProgressRuns>;

const countLabel = (count: number, locale: Locale) =>
  `${count} ${locale === 'fr' ? 'sortie' : 'run'}${count > 1 ? 's' : ''}`;

export function weeklyRuns(
  runs: ProgressRuns,
  locale: Locale,
  start: string,
  end: string,
) {
  if (!runs.entries) return null;
  const { count, meters, seconds } = runTotals(
    runs.entries,
    start,
    shiftDiaryDate(end, 1),
  );
  if (!count) return null;
  return [
    countLabel(count, locale),
    meters && formatDistance(meters, runs.unit, locale) + ' ' + runs.unit,
    formatDuration(seconds),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function RunProgressCard({
  runs,
  locale,
  start,
  end,
  onOpen,
  compact = false,
}: {
  runs: ProgressRuns;
  locale: Locale;
  start?: string;
  end: string;
  onOpen?: () => void;
  compact?: boolean;
}) {
  const c = useTheme();
  const fr = locale === 'fr';
  const { entries, failed, unit } = runs;
  const { count, meters, seconds, pace } = runTotals(
    entries ?? [],
    start,
    shiftDiaryDate(end, 1),
  );
  if (compact && !count) return null;
  let status = countLabel(count, locale);
  if (!entries && failed)
    status = fr ? 'Données indisponibles' : 'Data unavailable';
  else if (!entries) status = fr ? 'Chargement…' : 'Loading…';
  else if (!count && start)
    status = fr ? 'Aucune sortie sur cette période' : 'No runs in this period';
  else if (!count)
    status = fr ? 'Aucune sortie enregistrée' : 'No runs logged yet';
  else if (!start) status += fr ? ' au total' : ' total';
  const metrics = [
    [
      'Distance',
      meters ? formatDistance(meters, unit, locale) + ' ' + unit : '—',
    ],
    [fr ? 'Durée' : 'Duration', formatDuration(seconds)],
    [
      fr ? 'Allure moy.' : 'Avg. pace',
      pace ? formatPace(pace, unit) + ' /' + unit : '—',
    ],
  ] as const;
  return (
    <Pressable
      testID="progress-run-history"
      accessibilityRole={onOpen ? 'button' : undefined}
      accessibilityLabel={fr ? 'Historique de course' : 'Running history'}
      accessibilityValue={{
        text: [
          status,
          ...(count
            ? metrics.map(([label, value]) => label + ' ' + value)
            : []),
        ].join(', '),
      }}
      onPress={onOpen}
      disabled={!onOpen}
      style={({ pressed }) => [
        s.card,
        { backgroundColor: c.surface, opacity: pressed ? 0.72 : 1 },
      ]}
    >
      <View style={s.row}>
        <View style={[s.badge, { backgroundColor: c.soft }]}>
          <Icon name="runner" size={22} color={c.accent} />
        </View>
        <View style={s.grow}>
          <Text style={[s.title, { color: c.text }]}>
            {fr ? 'Course à pied' : 'Running'}
          </Text>
          <Text style={[s.caption, { color: c.muted }]}>{status}</Text>
        </View>
        {onOpen && <Icon name="chevron-right" size={19} color={c.muted} />}
      </View>
      {count > 0 && (
        <View style={s.row}>
          {metrics.map(([label, value]) => (
            <View key={label} style={s.grow}>
              <Text style={[s.caption, { color: c.muted }]}>{label}</Text>
              <Text
                style={[s.value, { color: c.text }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {value}
              </Text>
            </View>
          ))}
        </View>
      )}
      {!start &&
        !compact &&
        entries
          ?.filter((entry) => entry.diaryDate <= end)
          .slice(0, 3)
          .map((entry) => (
            <View
              key={entry.id}
              style={[s.row, s.recent, { borderTopColor: c.border }]}
            >
              <View style={s.grow}>
                <Text style={[s.runName, { color: c.text }]} numberOfLines={1}>
                  {entry.label}
                </Text>
                <Text style={[s.caption, { color: c.muted }]}>
                  {displayDay(entry.diaryDate, locale, { dateStyle: 'medium' })}
                </Text>
              </View>
              <Text style={[s.runName, { color: c.accent }]}>
                {entry.distanceMeters
                  ? formatDistance(entry.distanceMeters, unit, locale) +
                    ' ' +
                    unit
                  : formatDuration(entry.durationMinutes * 60)}
              </Text>
            </View>
          ))}
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 24, padding: 18, gap: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  badge: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontSize: 19, fontWeight: '800', letterSpacing: -0.6 },
  value: { fontSize: 18, fontWeight: '800', letterSpacing: -0.5 },
  caption: { fontSize: 13, fontWeight: '500' },
  recent: { borderTopWidth: 1, paddingTop: 12 },
  runName: { fontSize: 15, fontWeight: '700' },
});
