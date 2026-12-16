import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { tProgress } from '../../i18n/progress';
import { useTheme } from '../../theme/useTheme';
import type {
  MeasurementEntry,
  MeasurementType,
  MeasurementUnit,
  WeightEntry,
} from '../../types/healthProgress';
import { displayDay } from '../history/dates';
import { measurementForDisplay, weightForDisplay } from './body';
import { BodyEntryHistory } from './BodyEntryHistory';
import { BodyEntrySheet } from './BodyEntrySheets';
import { MeasurementTrend, WeightTrend } from './BodyTrends';
import { ScaleArt } from './ScaleArt';
export {
  computeMeasurementSeries,
  MEASUREMENT_CHART_PERIODS,
  type MeasurementChartPeriod,
  type MeasurementSeriesPoint,
  type MeasurementSeriesSummary,
} from './measurementSeries';

export interface BodyMetricsViewProps {
  locale: 'fr' | 'en';
  weightUnit: 'kg' | 'lb';
  measurementSystem?: 'metric' | 'imperial';
  referenceDate: string;
  targetWeightKg?: number;
  weightEntries: readonly WeightEntry[];
  measurementTypes: readonly MeasurementType[];
  measurementEntries: readonly MeasurementEntry[];
  onLogWeight(input: {
    diaryDate: string;
    weightKg: number;
    bodyFatPercent?: number;
    note?: string;
  }): Promise<void> | void;
  onDeleteWeight(id: string): Promise<void> | void;
  onCreateMeasurementType(input: {
    label: string;
    unit: MeasurementUnit;
  }): Promise<void> | void;
  onLogMeasurement(input: {
    measurementTypeId: string;
    diaryDate: string;
    valueCanonical: number;
    note?: string;
  }): Promise<void> | void;
  onDeleteMeasurement?(id: string): Promise<void> | void;
}

type Tab = 'weight' | 'measurements';
type Editor =
  | { mode: 'weight' | 'custom'; type?: never }
  | { mode: 'measurement'; type: MeasurementType };
type Reading = WeightEntry | MeasurementEntry;
function newestFirst(a: Reading, b: Reading) {
  return (
    b.diaryDate.localeCompare(a.diaryDate) ||
    b.loggedAt.localeCompare(a.loggedAt) ||
    b.id.localeCompare(a.id)
  );
}
const light = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" preserveAspectRatio="none">
<defs><radialGradient id="wash"><stop stop-color="#3066ff" stop-opacity=".24"/><stop offset="1" stop-color="#254cff" stop-opacity="0"/></radialGradient></defs>
<ellipse cx="273" cy="48" rx="178" ry="127" fill="url(#wash)"/></svg>`;

function WeightHero({
  latest,
  unit,
  locale,
  targetWeightKg,
  onAdd,
}: {
  latest?: WeightEntry;
  unit: 'kg' | 'lb';
  locale: 'fr' | 'en';
  targetWeightKg?: number;
  onAdd: () => void;
}) {
  const c = useTheme();
  const weight = (kg: number) =>
    weightForDisplay(kg, unit).toLocaleString(locale, {
      maximumFractionDigits: 1,
    });
  const difference =
    latest && targetWeightKg != null
      ? Math.abs(latest.weightKg - targetWeightKg)
      : undefined;
  const add = tProgress(locale, 'progress.body.weightAdd');
  return (
    <View style={[s.hero, { backgroundColor: c.surface }]}>
      <View pointerEvents="none" style={s.glow}>
        <SvgXml xml={light} accessible={false} width="100%" height="100%" />
      </View>
      <View style={s.summary}>
        <View style={s.intro}>
          {latest ? (
            <>
              <Text style={[s.label, { color: c.muted }]}>
                {tProgress(locale, 'progress.body.lastReading')}
              </Text>
              <Text
                testID="body-weight-latest"
                numberOfLines={1}
                adjustsFontSizeToFit
                style={[s.big, { color: c.text }]}
              >
                {weight(latest.weightKg)}
                <Text style={[s.unit, { color: c.muted }]}> {unit}</Text>
              </Text>
              <Text style={[s.date, { color: c.muted }]}>
                {displayDay(latest.diaryDate, locale, {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </Text>
            </>
          ) : (
            <Text style={[s.first, { color: c.text }]}>
              {tProgress(locale, 'progress.body.firstWeight')}
            </Text>
          )}
        </View>
        <View style={s.art} pointerEvents="none">
          <ScaleArt />
        </View>
      </View>
      {targetWeightKg != null && (
        <View
          style={[s.goal, { borderTopColor: c.border }]}
          testID="body-target"
        >
          <View style={s.inline}>
            <Icon name="target" size={18} color={c.accent} />
            <Text style={[s.label, { color: c.text }]}>
              {tProgress(locale, 'progress.body.target')}{' '}
              {weight(targetWeightKg)} {unit}
            </Text>
          </View>
          {difference !== undefined && (
            <Text style={[s.date, { color: c.muted }]}>
              {weightForDisplay(difference, unit) < 0.05
                ? tProgress(locale, 'progress.body.targetMet')
                : tProgress(locale, 'progress.body.targetGap', {
                    difference: weight(difference) + ' ' + unit,
                  })}
            </Text>
          )}
        </View>
      )}
      <Pressable
        testID="body-add-weight"
        accessibilityRole="button"
        accessibilityLabel={add}
        onPress={onAdd}
        style={({ pressed }) => [
          s.add,
          { backgroundColor: c.primary, opacity: pressed ? 0.75 : 1 },
        ]}
      >
        <Icon name="plus" color={c.onPrimary} size={20} />
        <Text style={[s.action, { color: c.onPrimary }]}>{add}</Text>
      </Pressable>
    </View>
  );
}

const region: Record<string, string> = {
  neck: 'M16 11H24',
  chest: 'M12 19H28',
  waist: 'M14 26H26',
  hips: 'M12 32H28',
  left_arm: 'M30 18L32 24',
  right_arm: 'M10 18L8 24',
  left_thigh: 'M22 37L28 36',
  right_thigh: 'M12 36L18 37',
};

function MeasurementIcon({ type }: { type: MeasurementType }) {
  const c = useTheme();
  const highlight = type.isDefault ? region[type.key] : undefined;
  return (
    <View style={[s.region, { backgroundColor: c.soft }]}>
      {highlight ? (
        <SvgXml
          width={32}
          height={38}
          accessible={false}
          xml={`<svg viewBox="0 0 40 48" xmlns="http://www.w3.org/2000/svg">
  <g stroke="${c.muted}" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" fill="none">
   <circle cx="20" cy="6" r="4.3"/>
   <path d="M17 10v2l-5 2q-2 .7-2.5 3.2L6 32q0 2 2.7 1L13 20l1.5 6L12 33l2 12h4.5L20 34l1.5 11H26l2-12-2.5-7 1.5-6 4.3 13Q34 34 34 32l-3.5-14.8Q30 14.7 28 14l-5-2v-2"/>
   <path d="${highlight}" stroke="${c.accent}" stroke-width="4.4"/>
  </g></svg>`}
        />
      ) : (
        <Icon
          name={type.unit === 'percent' ? 'droplets' : 'ruler'}
          size={21}
          color={c.accent}
        />
      )}
    </View>
  );
}

function Measurements({
  locale,
  measurementTypes,
  measurementEntries,
  referenceDate,
  measurementSystem = 'metric',
  weightUnit,
  onDeleteMeasurement,
  open,
}: Pick<
  BodyMetricsViewProps,
  | 'locale'
  | 'measurementTypes'
  | 'measurementEntries'
  | 'referenceDate'
  | 'measurementSystem'
  | 'weightUnit'
  | 'onDeleteMeasurement'
> & { open: (editor: Editor) => void }) {
  const c = useTheme();
  const [expanded, setExpanded] = useState<string | null>(null);
  const active = useMemo(
    () =>
      measurementTypes
        .filter((t) => !t.deletedAt && !t.archived)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)),
    [measurementTypes],
  );
  const history = useMemo(() => {
    const grouped = new Map<string, MeasurementEntry[]>();
    for (const entry of measurementEntries
      .filter((e) => !e.deletedAt)
      .sort(newestFirst)) {
      const group = grouped.get(entry.measurementTypeId);
      if (group) group.push(entry);
      else grouped.set(entry.measurementTypeId, [entry]);
    }
    return grouped;
  }, [measurementEntries]);
  const create = tProgress(locale, 'progress.body.newMeasurement');
  return (
    <View style={[s.list, { backgroundColor: c.surface }]}>
      <View style={s.listTitle}>
        <Text accessibilityRole="header" style={[s.heading, { color: c.text }]}>
          {tProgress(locale, 'progress.body.myMeasurements')}
        </Text>
        <Pressable
          accessibilityRole="button"
          testID="body-create-type"
          accessibilityLabel={create}
          onPress={() => open({ mode: 'custom' })}
          style={({ pressed }) => [s.create, { opacity: pressed ? 0.6 : 1 }]}
        >
          <Icon name="plus" size={17} color={c.accent} />
          <Text style={[s.label, { color: c.accent }]}>
            {locale === 'fr' ? 'Créer' : 'Create'}
          </Text>
        </Pressable>
      </View>
      {active.map((type) => {
        const entries = history.get(type.id) ?? [];
        const latest = entries.find((e) => e.diaryDate <= referenceDate);
        const display =
          latest &&
          measurementForDisplay(
            latest.valueCanonical,
            latest.unit,
            measurementSystem,
          );
        const show = expanded === type.id && entries.length > 0;
        const add = () => open({ mode: 'measurement', type });
        const value = display
          ? display.value.toLocaleString(locale, { maximumFractionDigits: 1 }) +
            ' ' +
            display.unitLabel
          : undefined;
        return (
          <View key={type.id} style={[s.item, { borderTopColor: c.border }]}>
            <View style={s.itemRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={type.label}
                accessibilityState={
                  entries.length ? { expanded: show } : undefined
                }
                accessibilityValue={value ? { text: value } : undefined}
                onPress={() =>
                  entries.length ? setExpanded(show ? null : type.id) : add()
                }
                style={({ pressed }) => [
                  s.description,
                  { opacity: pressed ? 0.6 : 1 },
                ]}
              >
                <MeasurementIcon type={type} />
                <View style={s.grow}>
                  <Text style={[s.itemLabel, { color: c.text }]}>
                    {type.label}
                  </Text>
                  {latest && (
                    <Text style={[s.date, { color: c.muted }]}>
                      {displayDay(latest.diaryDate, locale, {
                        day: 'numeric',
                        month: 'short',
                        year:
                          latest.diaryDate.slice(0, 4) !==
                          referenceDate.slice(0, 4)
                            ? 'numeric'
                            : undefined,
                      })}
                    </Text>
                  )}
                </View>
                {entries.length > 0 && (
                  <View style={s.value}>
                    <Text
                      testID={show ? 'measurement-chart-latest' : undefined}
                      style={[s.label, { color: c.text }]}
                    >
                      {value ?? '—'}
                    </Text>
                    <View
                      style={{
                        transform: [{ rotate: show ? '180deg' : '0deg' }],
                      }}
                    >
                      <Icon name="chevron-down" size={14} color={c.muted} />
                    </View>
                  </View>
                )}
              </Pressable>
              <IconButton
                name="plus"
                color={c.accent}
                testID={'body-add-' + type.id}
                label={tProgress(locale, 'progress.body.addToType', {
                  label: type.label,
                })}
                onPress={add}
              />
            </View>
            {show && (
              <View style={s.detail}>
                <MeasurementTrend
                  type={type}
                  entries={entries}
                  referenceDate={referenceDate}
                  measurementSystem={measurementSystem}
                  locale={locale}
                />
                <BodyEntryHistory
                  kind="measurement"
                  locale={locale}
                  referenceDate={referenceDate}
                  weightUnit={weightUnit}
                  measurementSystem={measurementSystem}
                  entries={entries}
                  onDelete={onDeleteMeasurement}
                />
              </View>
            )}
          </View>
        );
      })}
      {!active.length && (
        <Text style={[s.date, { color: c.muted }]}>
          {tProgress(locale, 'progress.body.customTypeTitle')}
        </Text>
      )}
    </View>
  );
}

export function BodyMetricsView(props: BodyMetricsViewProps) {
  const {
    locale,
    referenceDate,
    weightEntries,
    weightUnit,
    onDeleteWeight,
    targetWeightKg,
  } = props;
  const c = useTheme();
  const [tab, setTab] = useState<Tab>('weight');
  const [editor, setEditor] = useState<Editor | null>(null);
  const weights = useMemo(
    () => weightEntries.filter((entry) => !entry.deletedAt).sort(newestFirst),
    [weightEntries],
  );
  const latest = weights.find((entry) => entry.diaryDate <= referenceDate);
  const hasTrend =
    latest && weights.some((entry) => entry.diaryDate < latest.diaryDate);
  const lastValue =
    editor?.mode === 'weight' && latest
      ? weightForDisplay(latest.weightKg, weightUnit).toLocaleString(locale, {
          maximumFractionDigits: 1,
          useGrouping: false,
        })
      : undefined;
  return (
    <View style={s.stack}>
      <View
        style={[s.tabs, { backgroundColor: c.soft }]}
        accessibilityRole="tablist"
      >
        {(['weight', 'measurements'] as const).map((key) => {
          const title = tProgress(
            locale,
            key === 'weight'
              ? 'progress.body.weightTab'
              : 'progress.body.measurementsTab',
          );
          const selected = key === tab;
          const color = selected ? c.accent : c.muted;
          return (
            <Pressable
              key={key}
              testID={'body-tab-' + key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={title}
              onPress={() => setTab(key)}
              style={({ pressed }) => [
                s.tab,
                selected && [s.chosen, { backgroundColor: c.surface }],
                { opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <Icon
                name={key === 'weight' ? 'scale' : 'ruler'}
                color={color}
                size={17}
              />
              <Text
                adjustsFontSizeToFit
                numberOfLines={1}
                style={[s.tabLabel, { color }]}
              >
                {title}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {tab === 'weight' ? (
        <>
          <WeightHero
            latest={latest}
            targetWeightKg={targetWeightKg}
            unit={weightUnit}
            locale={locale}
            onAdd={() => setEditor({ mode: 'weight' })}
          />
          {hasTrend && (
            <WeightTrend
              entries={weights}
              locale={locale}
              referenceDate={referenceDate}
              unit={weightUnit}
            />
          )}
          <BodyEntryHistory
            kind="weight"
            entries={weights}
            locale={locale}
            referenceDate={referenceDate}
            weightUnit={weightUnit}
            onDelete={onDeleteWeight}
          />
          {!hasTrend && (
            <View style={s.tip}>
              <Icon name="activity" size={18} color={c.muted} />
              <Text style={[s.tipText, { color: c.muted }]}>
                {tProgress(locale, 'progress.body.weightNeedTwo')}
              </Text>
            </View>
          )}
        </>
      ) : (
        <Measurements {...props} open={setEditor} />
      )}
      {editor && (
        <BodyEntrySheet
          {...props}
          {...editor}
          lastValue={lastValue}
          onClose={() => setEditor(null)}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: 14 },
  tabs: { flexDirection: 'row', borderRadius: 18, padding: 4 },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    gap: 6,
  },
  chosen: { boxShadow: '0px 2px 6px rgba(10,32,89,0.08)' },
  tabLabel: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.35,
    flexShrink: 1,
  },
  hero: { borderRadius: 24, overflow: 'hidden', padding: 18, gap: 14 },
  glow: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 108,
  },
  intro: { flex: 1, minWidth: 0, gap: 2 },
  art: { width: '46%', maxWidth: 158, aspectRatio: 8 / 7 },
  label: { fontSize: 14, fontWeight: '700', letterSpacing: -0.25 },
  big: {
    fontSize: 45,
    fontWeight: '800',
    letterSpacing: -1.9,
    includeFontPadding: false,
  },
  unit: { fontSize: 20, fontWeight: '600', letterSpacing: -0.5 },
  date: { fontSize: 13, lineHeight: 19, fontWeight: '500' },
  first: {
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '800',
    letterSpacing: -0.85,
  },
  goal: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: 12,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  add: {
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    gap: 7,
    paddingHorizontal: 9,
  },
  action: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.35,
    flexShrink: 1,
  },
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 10,
  },
  tipText: { flex: 1, fontSize: 13, lineHeight: 19, fontWeight: '500' },
  list: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 6,
    borderRadius: 24,
  },
  heading: { flex: 1, fontSize: 18, fontWeight: '800', letterSpacing: -0.55 },
  listTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 5,
    gap: 8,
  },
  create: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 },
  item: { borderTopWidth: 1 },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    marginRight: -9,
  },
  description: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 10,
  },
  region: {
    borderRadius: 14,
    width: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  grow: { flex: 1, minWidth: 0 },
  itemLabel: { fontSize: 15, fontWeight: '700', letterSpacing: -0.4 },
  value: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  detail: { gap: 4, paddingBottom: 4 },
});
