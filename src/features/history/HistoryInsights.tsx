import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type { Exercise } from '../../types/entities';
import anatomy from '../statistics/anatomy.json';
import { MuscleFigure } from '../training/ExercisePhoto';
import { WorkoutRecords } from '../training/PerformanceView';
import type { PersonalRecord } from '../training/performance';
import { muscles, taxonomyLabel } from '../training/taxonomy';
import { RecordTrophy } from './RecordTrophy';

function InsightTile({
  label,
  title,
  count,
  art,
  children,
  testID,
}: {
  label: string;
  title: string;
  count: number;
  art: ReactNode;
  children: ReactNode;
  testID: string;
}) {
  const c = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        accessibilityValue={{ text: String(count) }}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          s.tile,
          inset(c),
          { opacity: pressed ? 0.7 : 1 },
        ]}
      >
        <View style={s.text}>
          <AppText style={[s.count, { color: c.text }]}>{count}</AppText>
          <View style={s.caption}>
            <AppText
              numberOfLines={1}
              adjustsFontSizeToFit
              style={[s.label, { color: c.muted }]}
            >
              {label}
            </AppText>
            <Icon name="chevron-right" size={14} color={c.muted} />
          </View>
        </View>
        {art}
      </Pressable>
      {open && (
        <Sheet visible title={title} onClose={() => setOpen(false)}>
          {children}
        </Sheet>
      )}
    </>
  );
}

function Figures({ names, size }: { names: string[]; size: number }) {
  return (
    <View style={s.figures}>
      <MuscleFigure figure={anatomy.front} active={names} size={size} />
      <MuscleFigure figure={anatomy.back} active={names} size={size} />
    </View>
  );
}

export function HistoryInsights({
  names,
  records,
  exercises,
}: {
  names: string[];
  records: PersonalRecord[];
  exercises: Exercise[];
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const [narrow, setNarrow] = useState(false);
  if (!names.length && !records.length) return null;
  const mapped = [anatomy.front, anatomy.back].some((figure) =>
    figure.muscles.some(({ id }) => names.includes(id)),
  );
  return (
    <View
      style={s.row}
      onLayout={({ nativeEvent }) => setNarrow(nativeEvent.layout.width < 300)}
    >
      {names.length > 0 && (
        <InsightTile
          testID="history-muscles-toggle"
          label={names.length === 1 ? 'Muscle' : t('historyMuscles')}
          title={t('summaryMuscles')}
          count={names.length}
          art={
            mapped ? (
              <Figures names={names} size={narrow ? 42 : 54} />
            ) : (
              <Icon name="activity" size={32} color={c.accent} />
            )
          }
        >
          {mapped && <Figures names={names} size={212} />}
          <View style={s.names}>
            {names.map((name) => (
              <AppText
                key={name}
                style={[s.chip, { backgroundColor: c.soft, color: c.accent }]}
              >
                {taxonomyLabel(muscles, name, locale)}
              </AppText>
            ))}
          </View>
        </InsightTile>
      )}
      {records.length > 0 && (
        <InsightTile
          testID="history-records-toggle"
          label={records.length === 1 ? 'Record' : t('historyRecords')}
          title={t('personalRecords')}
          count={records.length}
          art={<RecordTrophy size={narrow ? 42 : 52} />}
        >
          <WorkoutRecords records={records} exercises={exercises} />
        </InsightTile>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 8 },
  tile: {
    flexDirection: 'row',
    flexGrow: 1,
    flexBasis: 116,
    alignItems: 'center',
    minHeight: 78,
    paddingLeft: 12,
    paddingRight: 8,
    paddingVertical: 10,
  },
  text: { flex: 1, gap: 2 },
  count: {
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '800',
    letterSpacing: -0.75,
  },
  caption: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  label: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  figures: { flexDirection: 'row', justifyContent: 'center', gap: 2 },
  names: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 8,
  },
  chip: {
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 7,
    paddingHorizontal: 11,
    borderRadius: radius.sm,
  },
});
