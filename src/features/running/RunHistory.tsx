import { memo, useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type ListRenderItemInfo,
} from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { CircleAction, Sheet } from '../../components/mobile';
import { VirtualList } from '../../components/VirtualList';
import { iconTile, inset, panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { ActivityEntry } from '../../types/healthProgress';
import { formatActivitySource } from '../health/ActivitySummary';
import { displayDay } from '../history/dates';
import { useServices } from '../../providers/AppProvider';
import { useRunRecord } from './useRuns';
import { GarminRunMetrics } from './GarminRunMetrics';
import { RunRecap } from './RunRecap';
import { BrandPhoto } from '../../components/BrandArt';
import {
  formatDistance,
  formatDuration,
  formatPace,
  paceFor,
  runStats,
  type RunTotals,
  type RunUnit,
} from './runStats';

type Display = { locale: 'fr' | 'en'; unit: RunUnit };
type Props = Display & {
  entries: readonly ActivityEntry[];
  today: string;
  onAdd(): void;
  onDelete(id: string): Promise<void>;
};

const pageSize = 10;
const runKeyExtractor = (run: ActivityEntry) => run.id;

function paceLabel(pace: number | null, unit: RunUnit) {
  return pace === null ? '—' : `${formatPace(pace, unit)} /${unit}`;
}

const Metrics = memo(function Metrics({
  locale,
  unit,
  meters,
  seconds,
  pace,
}: Display & Pick<RunTotals, 'meters' | 'seconds' | 'pace'>) {
  const c = useTheme();
  const fr = locale === 'fr';
  const metrics = [
    [
      'Distance',
      meters > 0 ? `${formatDistance(meters, unit, locale)} ${unit}` : '—',
    ],
    [fr ? 'Durée' : 'Duration', formatDuration(seconds)],
    [fr ? 'Allure moy.' : 'Avg. pace', paceLabel(pace, unit)],
  ] as const;
  return (
    <View style={s.row}>
      {metrics.map(([label, value]) => (
        <View key={label} style={s.flex}>
          <Text style={[s.small, { color: c.muted }]}>{label}</Text>
          <Text
            adjustsFontSizeToFit
            numberOfLines={1}
            style={[s.value, { color: c.text }]}
          >
            {value}
          </Text>
        </View>
      ))}
    </View>
  );
});

const WeekChart = memo(function WeekChart({
  weeks,
  unit,
  locale,
}: Display & {
  weeks: (RunTotals & { start: string })[];
}) {
  const c = useTheme();
  const max = Math.max(...weeks.map((week) => week.meters));
  return (
    <View style={[s.chart, { borderColor: c.border }]}>
      <Text style={[s.label, { color: c.text }]}>
        {locale === 'fr' ? 'Distance sur 6 semaines' : 'Distance over 6 weeks'}{' '}
        · {unit}
      </Text>
      <View style={s.columns}>
        {weeks.map(({ start, meters, count }, index) => {
          const current = index === weeks.length - 1;
          const color = current ? c.accent : c.muted;
          const amount = meters
            ? formatDistance(meters, unit, locale, 1)
            : count
              ? '—'
              : '0';
          const date = displayDay(start, locale, {
            day: '2-digit',
            month: '2-digit',
          });
          return (
            <View
              key={start}
              accessible
              accessibilityLabel={`${locale === 'fr' ? 'Semaine du' : 'Week of'} ${date}, ${amount} ${unit}`}
              style={s.column}
            >
              <Text
                style={[s.tick, { color }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {amount}
              </Text>
              <View style={[s.track, { backgroundColor: c.background }]}>
                {meters > 0 && (
                  <View
                    style={[
                      s.bar,
                      {
                        height: Math.max(3, (meters / max) * 62),
                        backgroundColor: c.accent,
                        opacity: current ? 1 : 0.48,
                      },
                    ]}
                  />
                )}
              </View>
              <Text
                style={[s.tick, { color }]}
                numberOfLines={1}
                adjustsFontSizeToFit
              >
                {date}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
});

const RunHistoryRow = memo(function RunHistoryRow({
  run,
  todayYear,
  showDivider,
  locale,
  unit,
  onSelect,
}: Display & {
  run: ActivityEntry;
  todayYear: string;
  showDivider: boolean;
  onSelect: (id: string) => void;
}) {
  const c = useTheme();
  const muted = [s.small, { color: c.muted }];
  const date = displayDay(run.diaryDate, locale, {
    day: 'numeric',
    month: 'short',
    ...(todayYear !== run.diaryDate.slice(0, 4) ? { year: 'numeric' } : {}),
  });
  const duration = formatDuration(run.durationMinutes * 60);
  const pace = paceLabel(paceFor(run), unit);
  const length = run.distanceMeters
    ? `${formatDistance(run.distanceMeters, unit, locale)} ${unit}`
    : '—';
  return (
    <Pressable
      testID={`run-history-entry-${run.id}`}
      accessibilityRole="button"
      accessibilityLabel={[run.label, date, duration, length, pace].join(', ')}
      onPress={() => onSelect(run.id)}
      style={({ pressed }) => [
        s.row,
        s.entry,
        showDivider && s.divider,
        { borderColor: c.border, opacity: pressed ? 0.65 : 1 },
      ]}
    >
      <View style={iconTile(c)}>
        <Icon name="runner" size={22} color={c.accent} />
      </View>
      <View style={s.flex}>
        <Text style={[s.label, { color: c.text }]} numberOfLines={1}>
          {run.label}
        </Text>
        <Text style={muted}>
          {date} · {duration}
        </Text>
      </View>
      {!!run.distanceMeters && (
        <View style={s.trailing}>
          <Text style={[s.label, { color: c.text }]}>{length}</Text>
          <Text style={muted}>{pace}</Text>
        </View>
      )}
      <Icon name="chevron-right" size={16} color={c.muted} />
    </Pressable>
  );
});

export function RunHistory({
  entries,
  today,
  locale,
  unit,
  onAdd,
  onDelete,
}: Props) {
  const c = useTheme();
  const fr = locale === 'fr';
  const { runs, weeks, month, longest, fastest } = useMemo(
    () => runStats(entries, today),
    [entries, today],
  );
  const [limit, setLimit] = useState(pageSize);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const todayYear = today.slice(0, 4);
  const visibleRuns = useMemo(() => runs.slice(0, limit), [runs, limit]);
  const renderRunItem = useCallback(
    ({ item, index }: ListRenderItemInfo<ActivityEntry>) => (
      <RunHistoryRow
        run={item}
        todayYear={todayYear}
        showDivider={index > 0}
        locale={locale}
        unit={unit}
        onSelect={setSelectedId}
      />
    ),
    [locale, todayYear, unit],
  );
  const selected = selectedId
    ? runs.find((run) => run.id === selectedId)
    : null;
  const addLabel = fr ? 'Ajouter une sortie' : 'Add a run';
  const card = [s.card, panel(c)];
  const title = [s.title, { color: c.text }];
  const muted = [s.small, { color: c.muted }];
  const distance = (entry: ActivityEntry) =>
    entry.distanceMeters
      ? `${formatDistance(entry.distanceMeters, unit, locale)} ${unit}`
      : '—';

  if (!runs.length)
    return (
      <View style={[...card, s.empty]}>
        <View style={s.art}>
          <BrandPhoto
            scene="run"
            width="100%"
            style={{ height: '100%', aspectRatio: undefined }}
          />
        </View>
        <Text style={[...title, s.center]}>
          {fr ? 'Aucune sortie enregistrée' : 'No runs yet'}
        </Text>
        <Text style={[...muted, s.center]}>
          {fr
            ? 'Ajoutez une sortie pour suivre vos distances et votre allure.'
            : 'Add a run to track your distance and pace.'}
        </Text>
        <Pressable
          testID="run-history-add"
          accessibilityLabel={addLabel}
          accessibilityRole="button"
          onPress={onAdd}
          style={({ pressed }) => [
            s.action,
            { backgroundColor: c.primary, opacity: pressed ? 0.7 : 1 },
          ]}
        >
          <Icon name="plus" color={c.onPrimary} size={19} />
          <Text style={[s.label, { color: c.onPrimary }]}>{addLabel}</Text>
        </Pressable>
      </View>
    );

  const records = [
    {
      label: fr ? 'Plus longue sortie' : 'Longest run',
      entry: longest,
      value: longest ? distance(longest) : '—',
    },
    {
      label: fr ? 'Meilleure allure moyenne' : 'Best average pace',
      hint: fr ? 'Sorties de 1 km et plus' : 'Runs of at least 1 km',
      entry: fastest,
      value: fastest ? paceLabel(paceFor(fastest), unit) : '—',
    },
  ];
  return (
    <View style={[s.root, { backgroundColor: c.background }]}>
      <View style={card}>
        <View style={s.row}>
          <Text accessibilityRole="header" style={title}>
            {fr ? 'Ce mois-ci' : 'This month'}
          </Text>
          <Text style={[s.badge, { backgroundColor: c.soft, color: c.accent }]}>
            {month.count}{' '}
            {fr
              ? month.count > 1
                ? 'sorties'
                : 'sortie'
              : month.count === 1
                ? 'run'
                : 'runs'}
          </Text>
          <View style={s.flex} />
          <CircleAction
            icon="plus"
            testID="run-history-add"
            label={addLabel}
            onPress={onAdd}
            primary
          />
        </View>
        <Metrics {...month} unit={unit} locale={locale} />
        <WeekChart weeks={weeks} unit={unit} locale={locale} />
      </View>

      {longest && (
        <View style={card}>
          <View style={s.row}>
            <Icon name="trophy" size={20} color={c.accent} />
            <Text accessibilityRole="header" style={title}>
              {fr ? 'Records' : 'Personal bests'}
            </Text>
          </View>
          {records.map(({ label, hint, entry, value }) => (
            <Pressable
              key={label}
              accessibilityRole={entry ? 'button' : 'text'}
              accessibilityLabel={[label, value, hint]
                .filter(Boolean)
                .join(', ')}
              disabled={!entry}
              onPress={() => entry && setSelectedId(entry.id)}
              style={({ pressed }) => [
                s.row,
                s.record,
                { opacity: pressed ? 0.65 : 1 },
              ]}
            >
              <View style={s.flex}>
                <Text style={[s.label, { color: c.text }]}>{label}</Text>
                {hint && <Text style={muted}>{hint}</Text>}
              </View>
              <Text style={[s.label, { color: c.accent }]}>{value}</Text>
              {entry && <Icon name="chevron-right" color={c.muted} size={16} />}
            </Pressable>
          ))}
        </View>
      )}

      <View style={card}>
        <View style={s.row}>
          <Text accessibilityRole="header" style={title}>
            {fr ? 'Mes sorties' : 'My runs'}
          </Text>
          <Text style={[s.badge, { backgroundColor: c.soft, color: c.accent }]}>
            {runs.length}
          </Text>
        </View>
        <VirtualList
          testID="run-history-list"
          data={visibleRuns}
          keyExtractor={runKeyExtractor}
          renderItem={renderRunItem}
          ListFooterComponent={
            runs.length > limit ? (
              <Pressable
                accessibilityRole="button"
                testID="run-history-more"
                accessibilityLabel={fr ? 'Voir plus' : 'Show more'}
                onPress={() => setLimit((count) => count + pageSize)}
                style={s.action}
              >
                <Text style={[s.label, { color: c.accent }]}>
                  {fr ? 'Voir plus' : 'Show more'}
                </Text>
                <Icon name="chevron-down" size={16} color={c.accent} />
              </Pressable>
            ) : null
          }
          initialNumToRender={10}
          maxToRenderPerBatch={10}
          windowSize={5}
        />
      </View>

      {selected && (
        <RunHistoryDetail
          entry={selected}
          entries={runs}
          unit={unit}
          locale={locale}
          onDelete={onDelete}
          onClose={() => setSelectedId(null)}
        />
      )}
    </View>
  );
}

export function RunHistoryDetail({
  entry,
  entries,
  locale,
  unit,
  onDelete,
  onClose,
}: Display & {
  entry: ActivityEntry;
  entries?: readonly ActivityEntry[];
  onDelete?: Props['onDelete'];
  onClose(): void;
}) {
  const c = useTheme();
  const fr = locale === 'fr';
  const record = useRunRecord(useServices().healthProgress, entry);
  const previousRuns = useMemo(
    () =>
      entries?.filter(
        (r) =>
          r.diaryDate < entry.diaryDate ||
          (r.diaryDate === entry.diaryDate &&
            (r.startedAt ?? r.createdAt) <
              (entry.startedAt ?? entry.createdAt)),
      ),
    [entries, entry.diaryDate, entry.startedAt, entry.createdAt],
  );
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);
  const remove = async () => {
    if (!onDelete || pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      await onDelete(entry.id);
      onClose();
    } catch {
      pending.current = false;
      setBusy(false);
      setFailed(true);
    }
  };
  const cancel = fr ? 'Annuler' : 'Cancel';
  const deleteLabel = fr ? 'Supprimer la sortie' : 'Delete run';
  const confirmLabel = fr ? 'Supprimer' : 'Delete';
  return (
    <Sheet
      visible
      title={fr ? 'Détail de la sortie' : 'Run details'}
      onClose={onClose}
      closeDisabled={busy}
    >
      <View style={s.details}>
        <Text style={[s.title, { color: c.text }]}>{entry.label}</Text>
        <Text style={[s.small, { color: c.muted }]}>
          {displayDay(entry.diaryDate, locale, { dateStyle: 'long' })} ·{' '}
          {record?.track && entry.source !== 'GARMIN'
            ? 'GPS'
            : formatActivitySource(entry.source, locale)}
        </Text>
      </View>
      {record?.track ? (
        <RunRecap
          track={record.track}
          plan={record.plan}
          elapsedSeconds={Math.round(entry.durationMinutes * 60)}
          locale={locale}
          unit={unit}
          previousRuns={previousRuns}
        />
      ) : (
        <Metrics
          unit={unit}
          locale={locale}
          meters={entry.distanceMeters ?? 0}
          seconds={entry.durationMinutes * 60}
          pace={paceFor(entry)}
        />
      )}
      {record?.garmin && (
        <GarminRunMetrics
          metrics={record.garmin}
          withRoute={!!record.track}
          locale={locale}
          unit={unit}
        />
      )}
      {entry.caloriesEstimated > 0 && (
        <Text style={[s.small, { color: c.muted }]}>
          {fr ? 'Dépense estimée' : 'Estimated energy'} ·{' '}
          {Math.round(entry.caloriesEstimated).toLocaleString(locale)} kcal
        </Text>
      )}
      {!!entry.note?.trim() && (
        <Text style={[s.note, inset(c), { color: c.text }]}>
          {entry.note.trim()}
        </Text>
      )}
      {!onDelete ? null : confirm ? (
        <>
          <Text style={[s.label, { color: c.text }]}>
            {fr ? 'Supprimer cette sortie ?' : 'Delete this run?'}
          </Text>
          {failed && (
            <Text accessibilityRole="alert" style={{ color: c.danger }}>
              {fr
                ? 'Suppression impossible. Réessayez.'
                : 'Could not delete the run. Try again.'}
            </Text>
          )}
          <View style={s.row}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={cancel}
              testID="run-history-cancel"
              disabled={busy}
              onPress={() => {
                setConfirm(false);
                setFailed(false);
              }}
              style={[s.flex, s.action, { backgroundColor: c.raised }]}
            >
              <Text style={[s.label, { color: c.text }]}>{cancel}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              testID="run-history-confirm"
              disabled={busy}
              onPress={remove}
              style={[
                s.flex,
                s.action,
                { backgroundColor: c.dangerFill, opacity: busy ? 0.55 : 1 },
              ]}
            >
              <Text style={[s.label, { color: c.onPrimary }]}>
                {confirmLabel}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={deleteLabel}
          testID="run-history-delete"
          onPress={() => setConfirm(true)}
          style={s.action}
        >
          <Icon name="trash" color={c.danger} size={17} />
          <Text style={[s.label, { color: c.danger }]}>{deleteLabel}</Text>
        </Pressable>
      )}
    </Sheet>
  );
}

const s = StyleSheet.create({
  root: { gap: 14 },
  card: { padding: 16, gap: 14 },
  empty: { alignItems: 'center', paddingVertical: 28 },
  art: { width: 150, height: 94 },
  center: { textAlign: 'center' },
  flex: { flex: 1, minWidth: 0, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  badge: {
    fontSize: 13,
    fontWeight: '700',
    borderRadius: radius.sm,
    paddingHorizontal: 9,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.6 },
  value: { fontSize: 19, fontWeight: '800', letterSpacing: -0.6 },
  label: { fontSize: 15, fontWeight: '700', letterSpacing: -0.3 },
  small: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
  chart: { gap: 12, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 14 },
  columns: { flexDirection: 'row', gap: 4 },
  column: { flex: 1, alignItems: 'center', gap: 6 },
  tick: { fontSize: 12, fontWeight: '600', letterSpacing: -0.4 },
  track: {
    width: '56%',
    maxWidth: 36,
    height: 62,
    borderRadius: 8,
    justifyContent: 'flex-end',
  },
  bar: { width: '100%', borderRadius: 8 },
  record: { minHeight: 44 },
  entry: { paddingVertical: 12 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
  trailing: { alignItems: 'flex-end', gap: 4 },
  details: { gap: 4 },
  note: { fontSize: 15, lineHeight: 21, padding: 14 },
  action: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.md,
    paddingHorizontal: 16,
    minHeight: 46,
    gap: 7,
  },
});
