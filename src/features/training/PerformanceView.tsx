import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Card, Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { Exercise } from '../../types/entities';
import { fromKg } from './calculations';
import { exerciseDisplayName } from './exerciseSearch';
import type { PersonalRecord, PreviousPerformance } from './performance';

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
  const value = (record: PersonalRecord, amount: number) => {
    const numeric = record.type === 'MAX_REPS' ? amount : fromKg(amount, unit);
    const suffix =
      record.type === 'MAX_REPS'
        ? t('reps')
        : ['MAX_SET_VOLUME', 'MAX_WORKOUT_VOLUME'].includes(record.type)
          ? `${unit} × ${t('reps')}`
          : unit;
    return `${numeric.toLocaleString(locale, { maximumFractionDigits: 2 })} ${suffix}`;
  };
  if (provisional)
    return (
      <ProvisionalRecords
        records={records}
        exercises={exercises}
        inSheet={inSheet}
        format={value}
      />
    );
  return (
    <Card>
      <Label large>{t('personalRecords')}</Label>
      {records.map((record) => {
        const exercise = exercises.find((e) => e.id === record.exerciseId);
        const displayName = exercise
          ? exerciseDisplayName(exercise, locale)
          : '';
        return (
          <Label key={`${record.exerciseId}-${record.type}`}>
            {`${displayName} · ${t(record.type)} · ${value(record, record.value)} · ${record.previousValue === null ? t('firstRecord') : `${t('previousRecord')} ${value(record, record.previousValue)}`}`}
          </Label>
        );
      })}
      <Label muted>{t('recordsRule')}</Label>
    </Card>
  );
}

const previewOrder: PersonalRecord['type'][] = [
  'MAX_WEIGHT',
  'MAX_ESTIMATED_1RM',
  'MAX_REPS',
  'MAX_SET_VOLUME',
  'MAX_WORKOUT_VOLUME',
];

function ProvisionalRecords({
  records,
  exercises,
  inSheet,
  format,
}: {
  records: PersonalRecord[];
  exercises: Exercise[];
  inSheet: boolean;
  format(record: PersonalRecord, amount: number): string;
}) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const [expanded, setExpanded] = useState(false);
  const groups = new Map<string, PersonalRecord[]>();
  for (const record of records) {
    const list = groups.get(record.exerciseId) ?? [];
    list.push(record);
    groups.set(record.exerciseId, list);
  }
  const previewSize = 2;
  const collapsible = records.length > previewSize;
  const ordered = [...groups.values()].flatMap((list) =>
    list.sort(
      (a, b) => previewOrder.indexOf(a.type) - previewOrder.indexOf(b.type),
    ),
  );
  const visible = expanded ? ordered : ordered.slice(0, previewSize);
  const heading = (
    <View style={s.heading}>
      <Icon name="trophy" size={19} color={c.accent} />
      <AppText style={[s.headingText, { color: c.text }]}>
        {t('provisionalRecords')}
      </AppText>
      <AppText style={[s.count, { color: c.accent }]}>{records.length}</AppText>
      {collapsible && (
        <View style={expanded && s.flipped}>
          <Icon name="chevron-down" size={18} color={c.accent} />
        </View>
      )}
    </View>
  );
  return (
    <View
      style={[s.panel, { backgroundColor: inSheet ? c.raised : c.surface }]}
    >
      {collapsible ? (
        <Pressable
          testID="provisional-records-toggle"
          accessibilityRole="button"
          accessibilityLabel={t('provisionalRecords')}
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
    borderRadius: 22,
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
