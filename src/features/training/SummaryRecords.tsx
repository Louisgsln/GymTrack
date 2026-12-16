import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { RecordTrophy } from '../history/RecordTrophy';
import { exerciseDisplayName } from './exerciseSearch';
import type { PersonalRecord } from './performance';
import type { RecordGroups } from './PerformanceView';

// Keep both highlights under their own exercise name. A single set can
// establish two identical volumes, or a load equal to its estimated 1RM.
function highlights(entries: PersonalRecord[]) {
  const first = entries[0]!;
  const second = entries.slice(1).find((record) => {
    if (record.value !== first.value) return true;
    return !(
      (first.type === 'MAX_WEIGHT' && record.type === 'MAX_ESTIMATED_1RM') ||
      (first.type === 'MAX_SET_VOLUME' && record.type === 'MAX_WORKOUT_VOLUME')
    );
  });
  return second ? [first, second] : [first];
}

export function SummaryRecords({
  groups,
  exercises,
  labels,
  format,
  count,
}: RecordGroups & { count: number }) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<string>();
  const [id, entries] = groups.entries().next().value!;
  const preview = highlights(entries);
  const collapsible = preview.length < count;
  const selectedGroups = expanded ? [...groups] : [[id, preview] as const];
  const name = (exerciseId: string) => {
    const exercise = exercises.find((e) => e.id === exerciseId);
    return exercise && exerciseDisplayName(exercise, locale);
  };
  const title = t('provisionalRecords');
  const subtitle = expanded && groups.size > 1 ? undefined : name(id);
  const header = (
    <View style={s.header}>
      <RecordTrophy size={38} />
      <View style={s.identity}>
        <AppText style={[s.title, { color: c.text }]}>{title}</AppText>
        {subtitle && (
          <AppText
            numberOfLines={expanded || !collapsible ? undefined : 1}
            style={[s.subtitle, { color: c.muted }]}
          >
            {subtitle}
          </AppText>
        )}
      </View>
      <AppText style={[s.count, { color: c.accent, backgroundColor: c.soft }]}>
        {count}
      </AppText>
      {collapsible && (
        <View style={expanded && s.flipped}>
          <Icon name="chevron-down" size={18} color={c.accent} />
        </View>
      )}
    </View>
  );
  return (
    <View style={[s.panel, panel(c)]}>
      {collapsible ? (
        <Pressable
          testID="provisional-records-toggle"
          accessibilityRole="button"
          accessibilityLabel={title}
          accessibilityState={{ expanded }}
          accessibilityValue={{
            text: [String(count), subtitle].filter(Boolean).join(', '),
          }}
          disabled={false}
          onPress={() => {
            setExpanded(!expanded);
            setDetail(undefined);
          }}
          style={({ pressed }) => ({ opacity: pressed ? 0.65 : 1 })}
        >
          {header}
        </Pressable>
      ) : (
        header
      )}
      {selectedGroups.map(([exerciseId, records]) => (
        <View key={exerciseId} style={s.section}>
          {expanded && groups.size > 1 && (
            <AppText style={[s.exercise, { color: c.text }]}>
              {name(exerciseId)}
            </AppText>
          )}
          <View style={s.grid}>
            {records.map((record) => {
              const { type, value, previousValue } = record;
              const key = `summary-record-${type}-${exerciseId}`;
              const open = detail === key;
              const previous =
                previousValue === null
                  ? t('firstRecord')
                  : t('previousRecord') + ' ' + format(record, previousValue);
              const gain =
                previousValue === null
                  ? undefined
                  : format(record, value - previousValue, true);
              return (
                <Pressable
                  key={type}
                  testID={key}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open }}
                  accessibilityLabel={[
                    t(type),
                    format(record, value),
                    previous,
                  ].join(', ')}
                  disabled={false}
                  onPress={() => setDetail(open ? undefined : key)}
                  style={({ pressed }) => [
                    s.tile,
                    {
                      backgroundColor: open ? c.selected : c.raised,
                      opacity: pressed ? 0.65 : 1,
                    },
                  ]}
                >
                  <View style={s.line}>
                    <AppText style={[s.label, { color: c.muted }]}>
                      {open ? t(type) : labels[type]}
                    </AppText>
                    <Icon
                      name="info"
                      size={13}
                      color={open ? c.accent : c.muted}
                    />
                  </View>
                  <View style={s.line}>
                    <AppText style={[s.value, { color: c.text }]}>
                      {format(record, value, !open)}
                    </AppText>
                    {!open && gain && gain !== format(record, 0, true) && (
                      <AppText style={[s.gain, { color: c.accent }]}>
                        +{gain}
                      </AppText>
                    )}
                  </View>
                  {open && (
                    <AppText style={[s.subtitle, { color: c.muted }]}>
                      {previous}
                    </AppText>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  panel: {
    paddingHorizontal: 13,
    paddingTop: 4,
    paddingBottom: 10,
    gap: 4,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  identity: { flex: 1, minWidth: 0 },
  title: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '800',
    letterSpacing: -0.35,
  },
  subtitle: { fontSize: 12, lineHeight: 17, fontWeight: '500' },
  count: {
    minWidth: 28,
    textAlign: 'center',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.sm,
    fontWeight: '800',
    fontSize: 15,
  },
  flipped: { transform: [{ rotate: '180deg' }] },
  section: { gap: 6 },
  exercise: { fontSize: 14, lineHeight: 19, fontWeight: '700', marginTop: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tile: {
    flexGrow: 1,
    flexBasis: '46%',
    minWidth: 118,
    minHeight: 46,
    justifyContent: 'center',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radius.md,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    columnGap: 4,
  },
  label: { fontSize: 12, fontWeight: '600', lineHeight: 16, flexShrink: 1 },
  value: {
    fontSize: 17,
    fontWeight: '800',
    lineHeight: 21,
    letterSpacing: -0.4,
    flexShrink: 1,
  },
  gain: { fontSize: 12, fontWeight: '700', lineHeight: 16 },
});
