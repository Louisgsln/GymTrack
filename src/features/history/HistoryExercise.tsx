import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { inset } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import type { WorkoutExercise, WorkoutSet } from '../../types/entities';
import { ExerciseDetails } from '../training/ExerciseDetails';
import { ExercisePhoto } from '../training/ExercisePhoto';
import { exerciseDisplayName } from '../training/exerciseSearch';
import { formatSetDetails, setTypeLabels } from './formatSet';
import type { HistoryData } from './HistoryWorkout';

export function HistoryExercise({
  data,
  item,
  group,
  completed,
}: {
  data: HistoryData;
  item: WorkoutExercise;
  group?: string;
  completed: WorkoutSet[];
}) {
  const c = useTheme();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const unit = usePreferences((s) => s.weightUnit);
  const [open, setOpen] = useState(false);
  const exercise = data.exercises.find((e) => e.id === item.exerciseId);
  const name = exercise ? exerciseDisplayName(exercise, locale) : t('error');
  const title = group ? group + ' · ' + name : name;
  return (
    <View style={s.exercise}>
      {exercise ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('exerciseDetails') + ' · ' + name}
          onPress={() => setOpen(true)}
          style={({ pressed }) => [s.row, { opacity: pressed ? 0.65 : 1 }]}
        >
          <ExercisePhoto exercise={exercise} size={48} showBadge={false} />
          <AppText style={[s.name, { color: c.text }]}>{title}</AppText>
          <Icon name="chevron-right" color={c.muted} size={18} />
        </Pressable>
      ) : (
        <AppText style={[s.name, { color: c.text }]}>{title}</AppText>
      )}
      {!!item.notes && (
        <AppText style={[s.detail, { color: c.muted }]}>{item.notes}</AppText>
      )}
      {!completed.length ? (
        <AppText style={[s.detail, { color: c.muted }]}>{t('noSets')}</AppText>
      ) : (
        <View style={[s.sets, inset(c)]}>
          {completed.map((set, index) => {
            const values = exercise
              ? formatSetDetails(set, exercise.trackingType, locale, unit)
              : { full: t('error'), short: t('error'), effort: '' };
            const type =
              set.type === 'NORMAL' ? '' : t(setTypeLabels[set.type]);
            const label = t('set') + ' ' + (index + 1);
            return (
              <View
                key={set.id}
                testID={'history-set-' + set.id}
                accessible
                accessibilityLabel={[label, type, values.full]
                  .filter(Boolean)
                  .join(' · ')}
                style={[
                  s.set,
                  index > 0 && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderColor: c.border,
                  },
                ]}
              >
                <View style={s.setLabel}>
                  <AppText style={[s.detail, { color: c.muted }]}>
                    {label}
                  </AppText>
                  {!!type && (
                    <AppText style={[s.detail, { color: c.accent }]}>
                      {type}
                    </AppText>
                  )}
                </View>
                <View style={s.result}>
                  <AppText style={[s.values, { color: c.text }]}>
                    {values.short}
                  </AppText>
                  {!!values.effort && (
                    <AppText style={[s.detail, { color: c.muted }]}>
                      {values.effort}
                    </AppText>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      )}
      {open && exercise && (
        <ExerciseDetails
          exercise={exercise}
          trainingData={data}
          onClose={() => setOpen(false)}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  exercise: { gap: 10 },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  name: {
    flexShrink: 1,
    flexGrow: 1,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.35,
    lineHeight: 22,
  },
  sets: { paddingHorizontal: 13 },
  set: {
    minHeight: 44,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 3,
  },
  setLabel: { flexShrink: 1, gap: 2 },
  result: { marginLeft: 'auto', alignItems: 'flex-end', gap: 2, flexShrink: 1 },
  values: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    textAlign: 'right',
    letterSpacing: -0.3,
  },
  detail: { fontSize: 13, lineHeight: 19, fontWeight: '500' },
});
