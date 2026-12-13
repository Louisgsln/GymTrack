import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { localDay } from './dates';
import { exerciseDisplayName } from '../training/exerciseSearch';
import { Card, Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { TrainingService } from '../../services/training';
import type { Workout } from '../../types/entities';
import { fromKg } from '../training/calculations';
import { groupLabels } from '../training/supersets';
import { WorkoutRecords } from '../training/PerformanceView';
import { HistoryRoutineActions } from '../routines/HistoryRoutineActions';
import { formatSetValues } from './formatSet';
import { WorkoutShare } from './WorkoutShare';
import { WorkoutMedia } from '../media/WorkoutMedia';
import { workoutSummary } from '../training/summary';
import { WorkoutSummaryMetrics } from '../training/WorkoutSummaryMetrics';
import { ExerciseDetailsButton } from '../training/ExerciseDetails';

export type HistoryData = Awaited<ReturnType<TrainingService['state']>>;
export function HistoryWorkout({
  workout,
  data,
  expanded,
  onToggle,
}: {
  workout: Workout;
  data: HistoryData;
  expanded: boolean;
  onToggle(): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const [sharing, setSharing] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const items = data.workoutExercises
    .filter((e) => e.workoutId === workout.id)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  const ids = new Set(items.map((e) => e.id));
  const sets = data.sets.filter(
    (s) => ids.has(s.workoutExerciseId) && !s.deletedAt,
  );
  const summary = workoutSummary(
    workout,
    data.exercises,
    items,
    sets,
    workout.finishedAt ?? workout.startedAt,
  );
  const labels = groupLabels(items);
  const fr = locale === 'fr';
  const date = new Date(workout.startedAt);
  const today = localDay(date) === localDay(new Date());
  const weekday = date
    .toLocaleDateString(locale, { weekday: 'short' })
    .replace('.', '')
    .toUpperCase();
  const start = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
  });
  const minutes = Math.floor(summary.seconds / 60);
  const duration =
    minutes >= 60
      ? `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
      : minutes > 0
        ? minutes + ' min'
        : summary.seconds + ' s';
  const exerciseCount =
    summary.exercises +
    ' ' +
    (fr ? 'exercice' : 'exercise') +
    (summary.exercises > 1 || (!fr && summary.exercises === 0) ? 's' : '');
  const setsLabel =
    summary.completedSets +
    ' ' +
    (fr ? 'série' : 'set') +
    (summary.completedSets > 1 || (!fr && summary.completedSets === 0)
      ? 's'
      : '');
  const volume = number(fromKg(summary.volumeKg, unit)) + ' ' + unit;
  return (
    <Card>
      <Pressable
        testID={`history-workout-${workout.id}`}
        accessibilityRole="button"
        accessibilityLabel={t(expanded ? 'close' : 'details')}
        accessibilityValue={{
          text: [
            workout.title,
            date.toLocaleDateString(locale, { dateStyle: 'long' }),
            start,
            exerciseCount,
            duration,
            setsLabel,
            volume,
          ].join(', '),
        }}
        accessibilityState={{ expanded, disabled: false }}
        disabled={false}
        onPress={onToggle}
        style={({ pressed }) => [
          styles.preview,
          { opacity: pressed ? 0.68 : 1 },
        ]}
      >
        <View style={styles.header}>
          <View
            style={[
              styles.date,
              { backgroundColor: today ? c.primary : c.soft },
            ]}
          >
            <AppText
              style={[
                styles.weekday,
                { color: today ? c.onPrimary : c.accent },
              ]}
            >
              {weekday}
            </AppText>
            <AppText
              style={[
                styles.dateNumber,
                { color: today ? c.onPrimary : c.text },
              ]}
            >
              {date.getDate()}
            </AppText>
          </View>
          <View style={styles.grow}>
            <AppText
              numberOfLines={expanded ? undefined : 2}
              style={[styles.title, { color: c.text }]}
            >
              {workout.title}
            </AppText>
            <AppText style={[styles.subtitle, { color: c.muted }]}>
              {start + '  ·  ' + exerciseCount}
            </AppText>
          </View>
          <View
            style={expanded ? { transform: [{ rotate: '180deg' }] } : undefined}
          >
            <Icon name="chevron-down" size={19} color={c.accent} />
          </View>
        </View>
        {!expanded && (
          <View style={[styles.metricStrip, { borderTopColor: c.border }]}>
            {(
              [
                ['timer', duration, t('elapsed')],
                ['layers', setsLabel, t('completedSets')],
                ['dumbbell', volume, t('volume')],
              ] as const
            ).map(([icon, value, label]) => (
              <View style={styles.metric} key={icon}>
                <Icon name={icon} size={16} color={c.accent} />
                <AppText
                  accessibilityLabel={label + ' · ' + value}
                  style={[styles.value, { color: c.text }]}
                >
                  {value}
                </AppText>
              </View>
            ))}
          </View>
        )}
      </Pressable>
      {expanded && (
        <View style={styles.details}>
          {!!workout.notes && <Label>{workout.notes}</Label>}
          <WorkoutSummaryMetrics review summary={summary} />
          <View style={[styles.metaRow, { borderColor: c.border }]}>
            <Label
              muted
            >{`${t('summaryPrivacy')} · ${t(workout.privacy)}`}</Label>
            <Label muted>
              {workout.caloriesKcal == null
                ? t('summaryUnknownCalories')
                : `${number(workout.caloriesKcal)} kcal`}
            </Label>
          </View>
          <View style={styles.actions}>
            {(
              [
                [
                  t('shareWorkout'),
                  fr ? 'Partager' : 'Share',
                  'share-2',
                  sharing,
                  setSharing,
                ],
                [
                  t('workoutActions'),
                  'Actions',
                  'ellipsis',
                  showActions,
                  setShowActions,
                ],
              ] as const
            ).map(([label, title, icon, open, toggle]) => (
              <Pressable
                key={icon}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ expanded: open, selected: open }}
                disabled={false}
                onPress={() => toggle(!open)}
                style={({ pressed }) => [
                  styles.action,
                  {
                    backgroundColor: open ? c.primary : c.soft,
                    opacity: pressed ? 0.68 : 1,
                  },
                ]}
              >
                <Icon
                  name={icon}
                  size={17}
                  color={open ? c.onPrimary : c.accent}
                />
                <AppText
                  style={[
                    styles.value,
                    { color: open ? c.onPrimary : c.accent, flexShrink: 1 },
                  ]}
                >
                  {title}
                </AppText>
              </Pressable>
            ))}
          </View>
          {showActions && <HistoryRoutineActions workout={workout} />}
          {sharing && (
            <WorkoutShare id={workout.id} onClose={() => setSharing(false)} />
          )}
          <WorkoutMedia workoutId={workout.id} />
          <WorkoutRecords
            records={data.performance.recordsByWorkoutId[workout.id] ?? []}
            exercises={data.exercises}
          />
          {items.map((item) => {
            const exercise = data.exercises.find(
              (e) => e.id === item.exerciseId,
            );
            const completed = sets
              .filter((s) => s.workoutExerciseId === item.id && s.completedAt)
              .sort(
                (a, b) => a.position - b.position || a.id.localeCompare(b.id),
              );
            return (
              <View
                key={item.id}
                style={[
                  styles.exerciseBox,
                  { backgroundColor: c.soft, borderColor: c.border },
                ]}
              >
                <View style={styles.header}>
                  <View style={styles.grow}>
                    <Label>{`${labels[item.id] ? `${labels[item.id]} · ` : ''}${exercise ? exerciseDisplayName(exercise, locale) : t('error')}`}</Label>
                    {!!item.notes && <Label muted>{item.notes}</Label>}
                  </View>
                  {exercise && (
                    <ExerciseDetailsButton exercise={exercise} compact />
                  )}
                </View>
                {completed.length === 0 && <Label muted>{t('noSets')}</Label>}
                {completed.map((set, index) => {
                  const values = exercise
                    ? formatSetValues(set, exercise.trackingType, locale, unit)
                    : t('error');
                  return (
                    <Label
                      key={set.id}
                    >{`${t('set')} ${index + 1} · ${values}`}</Label>
                  );
                })}
              </View>
            );
          })}
        </View>
      )}
    </Card>
  );
}
const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  grow: { flex: 1, minWidth: 0, gap: 2 },
  preview: { gap: 13 },
  date: {
    minWidth: 49,
    minHeight: 54,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 5,
  },
  weekday: { fontSize: 11, fontWeight: '700', letterSpacing: 0.65 },
  dateNumber: { fontSize: 21, fontWeight: '800', letterSpacing: -0.8 },
  title: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.5,
    lineHeight: 24,
  },
  subtitle: { fontSize: 13, fontWeight: '500', lineHeight: 19 },
  metricStrip: {
    borderTopWidth: 1,
    paddingTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 9,
  },
  metric: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  value: { fontSize: 14, fontWeight: '600', letterSpacing: -0.3 },
  details: { gap: 10 },
  actions: { flexDirection: 'row', gap: 9 },
  action: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: 23,
    paddingHorizontal: 7,
    paddingVertical: 8,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 4,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  exerciseBox: {
    borderRadius: 14,
    padding: 12,
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
  },
});
