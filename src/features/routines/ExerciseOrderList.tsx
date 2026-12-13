import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { ReorderList } from '../../components/ReorderList';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { ExercisePhoto } from '../training/ExercisePhoto';
import { exerciseDisplayName } from '../training/exerciseSearch';
import { groupLabels } from '../training/supersets';
import { reorderExercises } from './exerciseOrder';
import type { RoutineDetail } from './model';

type Entries = RoutineDetail['exercises'];
const RowLabel = memo(function RowLabel({
  entry,
  name,
}: {
  entry: Entries[number];
  name: string;
}) {
  const c = useTheme();
  const french = usePreferences((s) => s.locale) === 'fr';
  const count = entry.sets.length;
  return (
    <>
      <ExercisePhoto exercise={entry.exercise} size={42} />
      <View style={s.label}>
        <AppText style={[s.name, { color: c.text }]} numberOfLines={2}>
          {name}
        </AppText>
        <AppText style={[s.meta, { color: c.muted }]} numberOfLines={1}>
          {count}{' '}
          {french
            ? count > 1
              ? 'séries'
              : 'série'
            : count === 1
              ? 'set'
              : 'sets'}
        </AppText>
      </View>
    </>
  );
});

export function ExerciseOrderList({
  rows,
  disabled,
  onOrder,
}: {
  rows: Entries;
  disabled: boolean;
  onOrder(rows: Entries): void;
}) {
  const locale = usePreferences((s) => s.locale);
  return (
    <ReorderList
      prefix="exercise"
      rows={rows}
      disabled={disabled}
      rowId={({ item }) => item.id}
      rowName={({ exercise }) => exerciseDisplayName(exercise, locale)}
      renderContent={(entry, name) => <RowLabel entry={entry} name={name} />}
      numbers={(preview) =>
        groupLabels(
          preview.map(({ item }, position) => ({ ...item, position })),
        )
      }
      reorder={reorderExercises}
      onOrder={onOrder}
    />
  );
}
const s = StyleSheet.create({
  label: { flex: 1, minWidth: 0, gap: 2 },
  name: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  meta: { fontSize: 12, lineHeight: 16, fontWeight: '500' },
});
