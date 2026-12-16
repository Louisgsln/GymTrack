import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { Exercise } from '../../types/entities';
import { fromKg } from './calculations';
import { ExercisePhoto } from './ExercisePhoto';
import { exerciseDisplayName } from './exerciseSearch';
import type { PersonalRecord, PreviousPerformance } from './performance';
import { SummaryRecords } from './SummaryRecords';

export function PreviousSet({
  previous,
  trackingType,
}: {
  previous: PreviousPerformance;
  trackingType: Exercise['trackingType'];
}) {
  const t = useTranslation();
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  const effort = usePreferences((s) => s.effort);
  const number = (n: number) =>
    n.toLocaleString(locale, { maximumFractionDigits: 2 });
  const set = previous.set;
  const values: string[] = [];
  if (
    ['WEIGHT_REPS', 'ASSISTED_BODYWEIGHT', 'WEIGHT_DURATION'].includes(
      trackingType,
    )
  )
    values.push(
      `${trackingType === 'ASSISTED_BODYWEIGHT' ? `${t('assistance')} ` : ''}${number(fromKg(set.weightKg, unit))} ${unit}`,
    );
  if (
    ['WEIGHT_REPS', 'BODYWEIGHT_REPS', 'ASSISTED_BODYWEIGHT'].includes(
      trackingType,
    )
  )
    values.push(`${set.reps} ${t('reps')}`);
  if (
    ['WEIGHT_DURATION', 'DURATION', 'DISTANCE_DURATION'].includes(trackingType)
  )
    values.push(`${number(set.durationSeconds ?? 0)} s`);
  if (['DISTANCE', 'DISTANCE_DURATION'].includes(trackingType))
    values.push(`${number(set.distanceMeters ?? 0)} m`);
  if (effort !== 'OFF')
    values.push(`${effort} ${(effort === 'RPE' ? set.rpe : set.rir) ?? '—'}`);
  return (
    <Label
      muted
    >{`${t('previousPerformance')} · ${new Date(previous.startedAt).toLocaleDateString(locale)} · ${values.join(' · ')}`}</Label>
  );
}

export function WorkoutRecords({
  records,
  exercises,
  provisional = false,
  inSheet = false,
}: {
  records: PersonalRecord[];
  exercises: Exercise[];
  provisional?: boolean;
  inSheet?: boolean;
}) {
  const t = useTranslation();
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  if (!records.length) return null;
  const value = (record: PersonalRecord, amount: number, compact = false) => {
    const numeric = record.type === 'MAX_REPS' ? amount : fromKg(amount, unit);
    const formatted = numeric.toLocaleString(locale, {
      maximumFractionDigits: 2,
    });
    if (compact)
      return record.type === 'MAX_REPS' ? formatted : formatted + ' ' + unit;
    const suffix =
      record.type === 'MAX_REPS'
        ? t('reps')
        : ['MAX_SET_VOLUME', 'MAX_WORKOUT_VOLUME'].includes(record.type)
          ? `${unit} × ${t('reps')}`
          : unit;
    return `${formatted} ${suffix}`;
  };
  const groups = new Map<string, PersonalRecord[]>();
  for (const record of records) {
    const list = groups.get(record.exerciseId) ?? [];
    list.push(record);
    groups.set(record.exerciseId, list);
  }
  for (const list of groups.values()) {
    list.sort(
      (a, b) => previewOrder.indexOf(a.type) - previewOrder.indexOf(b.type),
    );
  }
  const labels = {
    MAX_WEIGHT: t('weight'),
    MAX_REPS: t('reps'),
    MAX_ESTIMATED_1RM: t('recordEstimatedMax'),
    MAX_SET_VOLUME: t('recordSetVolume'),
    MAX_WORKOUT_VOLUME: t('recordWorkoutVolume'),
  };
  const props = { groups, exercises, labels, format: value };
  if (!provisional) return <RecordGrid {...props} />;
  if (inSheet) return <ProvisionalRecords {...props} />;
  return <SummaryRecords {...props} count={records.length} />;
}

const previewOrder: PersonalRecord['type'][] = [
  'MAX_WEIGHT',
  'MAX_ESTIMATED_1RM',
  'MAX_REPS',
  'MAX_SET_VOLUME',
  'MAX_WORKOUT_VOLUME',
];

export type RecordGroups = {
  groups: Map<string, PersonalRecord[]>;
  exercises: Exercise[];
  labels: Record<PersonalRecord['type'], string>;
  format(record: PersonalRecord, amount: number, compact?: boolean): string;
};

function RecordGrid({ groups, exercises, format, labels }: RecordGroups) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={s.section}>
      {[...groups].map(([id, entries]) => {
        const exercise = exercises.find((e) => e.id === id);
        const first = entries.every((record) => record.previousValue === null);
        return (
          <View key={id} style={s.section}>
            {exercise && (
              <View style={s.exercise}>
                <ExercisePhoto
                  exercise={exercise}
                  size={40}
                  showBadge={false}
                />
                <AppText style={[s.headingText, { color: c.text }]}>
                  {exerciseDisplayName(exercise, locale)}
                </AppText>
              </View>
            )}
            <View style={s.grid}>
              {entries.map((record) => {
                const previous =
                  record.previousValue === null
                    ? t('firstRecord')
                    : t('previousRecord') +
                      ' ' +
                      format(record, record.previousValue);
                return (
                  <View
                    key={record.type}
                    accessible
                    accessibilityLabel={[
                      t(record.type),
                      format(record, record.value),
                      previous,
                    ].join(', ')}
                    style={[
                      s.stat,
                      { backgroundColor: c.raised },
                      expanded && s.full,
                    ]}
                  >
                    <AppText style={[s.caption, { color: c.muted }]}>
                      {expanded ? t(record.type) : labels[record.type]}
                    </AppText>
                    <AppText style={[s.number, { color: c.text }]}>
                      {format(record, record.value, !expanded)}
                    </AppText>
                    {expanded && !first && (
                      <AppText style={[s.previous, { color: c.muted }]}>
                        {previous}
                      </AppText>
                    )}
                  </View>
                );
              })}
            </View>
            {expanded && first && (
              <AppText style={[s.previous, { color: c.muted }]}>
                {t('firstRecord')}
              </AppText>
            )}
          </View>
        );
      })}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('recordDetails')}
        accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)}
        style={({ pressed }) => [s.more, { opacity: pressed ? 0.7 : 1 }]}
      >
        <Icon name="info" size={16} color={c.accent} />
        <AppText style={[s.caption, { color: c.accent }]}>
          {t('recordDetails')}
        </AppText>
        <View style={expanded && s.flipped}>
          <Icon name="chevron-down" size={16} color={c.accent} />
        </View>
      </Pressable>
      {expanded && (
        <AppText style={[s.rule, { color: c.muted }]}>
          {t('recordsRule')}
        </AppText>
      )}
    </View>
  );
}

function ProvisionalRecords({ groups, exercises, format }: RecordGroups) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const [expanded, setExpanded] = useState(false);
  const title = t('provisionalRecords');
  const records = [...groups.values()].flat();
  const previewSize = 2;
  const collapsible = records.length > previewSize;
  const visible = expanded ? records : records.slice(0, previewSize);
  const heading = (
    <View style={s.heading}>
      <Icon name="trophy" size={19} color={c.accent} />
      <AppText style={[s.headingText, { color: c.text }]}>{title}</AppText>
      <AppText style={[s.count, { color: c.accent }]}>{records.length}</AppText>
      {collapsible && (
        <View style={expanded && s.flipped}>
          <Icon name="chevron-down" size={18} color={c.accent} />
        </View>
      )}
    </View>
  );
  return (
    <View style={[s.panel, inset(c)]}>
      {collapsible ? (
        <Pressable
          testID="provisional-records-toggle"
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded }}
          accessibilityValue={{ text: `${visible.length} / ${records.length}` }}
          disabled={false}
          onPress={() => setExpanded((open) => !open)}
          style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
        >
          {heading}
        </Pressable>
      ) : (
        heading
      )}
      {visible.map((record, i) => {
        const first = visible[i - 1]?.exerciseId !== record.exerciseId;
        const exercise =
          first && exercises.find((e) => e.id === record.exerciseId);
        const group = groups.get(record.exerciseId)!;
        const firstBenchmarks = group.every(
          (row) => row.previousValue === null,
        );
        const previous =
          record.previousValue === null
            ? t('firstRecord')
            : `${t('previousRecord')} ${format(record, record.previousValue)}`;
        return (
          <View
            key={`${record.exerciseId}-${record.type}`}
            style={first && [s.group, { borderColor: c.border }]}
          >
            {first && (
              <View style={s.line}>
                <AppText style={[s.name, { color: c.text }]}>
                  {exercise && exerciseDisplayName(exercise, locale)}
                </AppText>
                {(group.length === 1 || firstBenchmarks) && (
                  <AppText style={[s.previous, { color: c.muted }]}>
                    {previous}
                  </AppText>
                )}
              </View>
            )}
            <View style={s.line}>
              <AppText style={[s.metric, { color: c.muted }]}>
                {t(record.type)} ·{' '}
                <AppText style={[s.value, { color: c.accent }]}>
                  {format(record, record.value)}
                </AppText>
              </AppText>
              {group.length > 1 && !firstBenchmarks && (
                <AppText style={[s.previous, { color: c.muted }]}>
                  {previous}
                </AppText>
              )}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  panel: {
    paddingHorizontal: 16,
    paddingTop: 3,
    paddingBottom: 14,
  },
  heading: {
    minHeight: 46,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
  },
  headingText: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  section: { gap: 12 },
  exercise: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: {
    flexGrow: 1,
    flexBasis: '30%',
    minWidth: 96,
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: 9,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  full: { flexBasis: '46%' },
  number: {
    fontSize: 19,
    lineHeight: 25,
    letterSpacing: -0.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  caption: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    textAlign: 'center',
    flexShrink: 1,
  },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
  },
  rule: { fontSize: 13, lineHeight: 18 },
  count: { fontSize: 15, fontWeight: '800' },
  flipped: { transform: [{ rotate: '180deg' }] },
  group: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 9,
    marginTop: 5,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: 8,
    paddingVertical: 2,
  },
  name: { fontSize: 14, fontWeight: '700', lineHeight: 19, flexShrink: 1 },
  metric: { fontSize: 13, fontWeight: '500', lineHeight: 18, flexShrink: 1 },
  value: { fontWeight: '700' },
  previous: { fontSize: 12, fontWeight: '500', lineHeight: 17 },
});
