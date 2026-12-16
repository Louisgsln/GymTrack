import { muscles, equipment, taxonomyLabel } from './taxonomy';
import { usePreferences } from '../../store/preferences';
import { memo, useMemo, useState } from 'react';
import { Pressable, Modal, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { exerciseDemo, exerciseDisplayName } from './exerciseSearch';
import { ExercisePhoto } from './ExercisePhoto';
import { ExerciseDemo } from './ExerciseDemo';
import { modelsFor, type MachineModel } from '../../data/machineModels';
import { exercisePhotoIds } from '../../data/exercisePhotoIds';
import cues from '../../data/exerciseCuesFr.json';
import { CircleAction } from '../../components/mobile';
import { Button, Label, Page } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { inset, panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import type {
  Exercise,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../../types/entities';
import { fromKg } from './calculations';
import type { PersonalRecord, RecordType } from './performance';

export type ExerciseDetailsTrainingData = {
  history: Workout[];
  workoutExercises: WorkoutExercise[];
  sets: WorkoutSet[];
  performance: {
    recordsByWorkoutId: Record<string, PersonalRecord[]>;
  };
};

export const ExerciseDetailsButton = memo(function ExerciseDetailsButton({
  exercise,
  disabled = false,
  compact = false,
  onOpen,
}: {
  exercise: Exercise;
  disabled?: boolean;
  compact?: boolean;
  onOpen?(exercise: Exercise): void;
}) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const label = `${t('exerciseDetails')} · ${exerciseDisplayName(exercise, locale)}`;
  const [open, setOpen] = useState(false);
  const trigger = () => {
    if (onOpen) onOpen(exercise);
    else setOpen(true);
  };
  return (
    <>
      {compact && exercise.source === 'GYMTRACK' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          disabled={disabled}
          onPress={trigger}
          style={({ pressed }) => ({ opacity: pressed || disabled ? 0.6 : 1 })}
        >
          <ExercisePhoto exercise={exercise} size={48} />
        </Pressable>
      ) : compact ? (
        <CircleAction
          icon="ellipsis"
          label={label}
          disabled={disabled}
          onPress={trigger}
        />
      ) : (
        <Button title={label} secondary disabled={disabled} onPress={trigger} />
      )}
      {!onOpen && open && (
        <ExerciseDetails exercise={exercise} onClose={() => setOpen(false)} />
      )}
    </>
  );
});
export function ExerciseDetails({
  exercise,
  onClose,
  inline = false,
  machine,
  onAdd,
  disabled = false,
  trainingData,
}: {
  exercise: Exercise;
  onClose(): void;
  inline?: boolean;
  machine?: MachineModel;
  onAdd?: () => void;
  disabled?: boolean;
  trainingData?: ExerciseDetailsTrainingData;
}) {
  const t = useTranslation();
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const unit = usePreferences((s) => s.weightUnit);
  const effort = usePreferences((s) => s.effort);
  const [tab, setTab] = useState<'info' | 'history'>('info');
  const name = exerciseDisplayName(exercise, locale);
  const clip = exerciseDemo(exercise);
  const caption =
    taxonomyLabel(muscles, exercise.primaryMuscle, locale) +
    ' · ' +
    taxonomyLabel(equipment, exercise.equipment, locale);
  const modelLabel = machine
    ? machine.brand + ' · ' + machine.model
    : [...new Set(modelsFor(exercise).map((m) => m.brand))].join(' · ');
  const builtin = exercise.source === 'GYMTRACK';
  const pictureId = builtin ? exercisePhotoIds[exercise.name] : undefined;
  const frenchCue = pictureId
    ? (cues as Record<string, string>)[pictureId]
    : undefined;
  const steps = builtin
    ? exercise.instructions.split(' / ')
    : [exercise.instructions];
  const instructions =
    locale === 'fr' ? frenchCue || steps[0] : (steps[1] ?? steps[0]);

  const recentSessions = useMemo(() => {
    if (!trainingData) return [];
    const itemsByWorkout = new Map<string, WorkoutExercise[]>();
    const relevantItemIds = new Set<string>();
    for (const we of trainingData.workoutExercises) {
      if (we.exerciseId !== exercise.id) continue;
      relevantItemIds.add(we.id);
      const list = itemsByWorkout.get(we.workoutId) ?? [];
      list.push(we);
      itemsByWorkout.set(we.workoutId, list);
    }
    const setsByItem = new Map<string, WorkoutSet[]>();
    for (const set of trainingData.sets) {
      if (set.deletedAt || !set.completedAt) continue;
      if (!relevantItemIds.has(set.workoutExerciseId)) continue;
      const list = setsByItem.get(set.workoutExerciseId) ?? [];
      list.push(set);
      setsByItem.set(set.workoutExerciseId, list);
    }
    const sessions: {
      workout: Workout;
      sets: WorkoutSet[];
    }[] = [];
    const sorted = [...trainingData.history].sort((a, b) =>
      b.startedAt.localeCompare(a.startedAt),
    );
    for (const workout of sorted) {
      const items = itemsByWorkout.get(workout.id);
      if (!items?.length) continue;
      items.sort((a, b) => a.position - b.position);
      const completed: WorkoutSet[] = [];
      for (const item of items) {
        const itemSets = (setsByItem.get(item.id) ?? []).sort(
          (a, b) => a.position - b.position,
        );
        completed.push(...itemSets);
      }
      if (completed.length > 0) {
        sessions.push({ workout, sets: completed });
        if (sessions.length >= 5) break;
      }
    }
    return sessions;
  }, [exercise.id, trainingData]);

  const bestRecords = useMemo(() => {
    if (!trainingData) return [];
    const best = new Map<RecordType, PersonalRecord>();
    for (const workout of trainingData.history) {
      const records = trainingData.performance.recordsByWorkoutId[workout.id];
      if (!records) continue;
      for (const record of records) {
        if (record.exerciseId !== exercise.id) continue;
        const current = best.get(record.type);
        if (!current || record.value > current.value) {
          best.set(record.type, record);
        }
      }
    }
    const order: RecordType[] = [
      'MAX_WEIGHT',
      'MAX_ESTIMATED_1RM',
      'MAX_REPS',
      'MAX_SET_VOLUME',
      'MAX_WORKOUT_VOLUME',
    ];
    return order
      .map((type) => best.get(type))
      .filter((r): r is PersonalRecord => Boolean(r));
  }, [exercise.id, trainingData]);

  const formatNum = (n: number) =>
    n.toLocaleString(locale, { maximumFractionDigits: 2 });
  const formatRecord = (record: PersonalRecord) => {
    const numeric =
      record.type === 'MAX_REPS' ? record.value : fromKg(record.value, unit);
    const suffix =
      record.type === 'MAX_REPS'
        ? t('reps')
        : ['MAX_SET_VOLUME', 'MAX_WORKOUT_VOLUME'].includes(record.type)
          ? `${unit} × ${t('reps')}`
          : unit;
    return `${formatNum(numeric)} ${suffix}`;
  };
  const formatSet = (set: WorkoutSet) => {
    const parts: string[] = [];
    if (
      ['WEIGHT_REPS', 'ASSISTED_BODYWEIGHT', 'WEIGHT_DURATION'].includes(
        exercise.trackingType,
      )
    ) {
      parts.push(`${formatNum(fromKg(set.weightKg, unit))} ${unit}`);
    }
    if (
      ['WEIGHT_REPS', 'BODYWEIGHT_REPS', 'ASSISTED_BODYWEIGHT'].includes(
        exercise.trackingType,
      )
    ) {
      parts.push(`${set.reps} ${t('reps')}`);
    }
    if (
      ['WEIGHT_DURATION', 'DURATION', 'DISTANCE_DURATION'].includes(
        exercise.trackingType,
      ) &&
      set.durationSeconds
    ) {
      parts.push(`${formatNum(set.durationSeconds)} s`);
    }
    if (
      ['DISTANCE', 'DISTANCE_DURATION'].includes(exercise.trackingType) &&
      set.distanceMeters
    ) {
      parts.push(`${formatNum(set.distanceMeters)} m`);
    }
    if (effort === 'RPE' && set.rpe !== null) {
      parts.push(`RPE ${formatNum(set.rpe)}`);
    } else if (effort === 'RIR' && set.rir !== null) {
      parts.push(`RIR ${formatNum(set.rir)}`);
    }
    return parts.join(' × ');
  };

  const closeAction = (
    <CircleAction
      icon={inline ? 'arrow-left' : 'x'}
      label={t('closeExerciseDetails')}
      onPress={onClose}
    />
  );
  const body = (
    <>
      <View style={styles.header}>
        {inline && closeAction}
        <View style={styles.grow}>
          <Label large>{name}</Label>
          {!!modelLabel && (
            <AppText style={[styles.model, { color: c.accent }]}>
              {modelLabel}
            </AppText>
          )}
          {(!clip || tab === 'history') && (
            <AppText style={[styles.info, { color: c.muted }]}>
              {caption}
            </AppText>
          )}
        </View>
        {!inline && closeAction}
      </View>
      {trainingData && (
        <View style={[styles.tabs, panel(c)]}>
          {(
            [
              ['info', t('exerciseTabInfo')],
              ['history', t('exerciseTabHistory')],
            ] as const
          ).map(([key, label]) => {
            const active = tab === key;
            return (
              <Pressable
                key={key}
                testID={`exercise-details-tab-${key}`}
                accessibilityRole="button"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
                disabled={false}
                onPress={() => setTab(key)}
                style={({ pressed }) => [
                  styles.tab,
                  {
                    backgroundColor: active ? c.primary : 'transparent',
                    opacity: pressed ? 0.72 : 1,
                  },
                ]}
              >
                <AppText
                  style={[
                    styles.tabText,
                    { color: active ? c.onPrimary : c.muted },
                  ]}
                >
                  {label}
                </AppText>
              </Pressable>
            );
          })}
        </View>
      )}
      {tab === 'info' ? (
        <>
          {clip && (
            <ExerciseDemo
              key={exercise.id}
              clip={clip}
              name={name}
              caption={caption}
            />
          )}
          {onAdd && (
            <Button
              title={t('addExercise')}
              disabled={disabled}
              onPress={onAdd}
            />
          )}
          <View style={[styles.infoBox, inset(c)]}>
            <AppText style={[styles.heading, { color: c.text }]}>
              {t('exerciseTabInfo')}
            </AppText>
            <AppText style={[styles.steps, { color: c.text }]}>
              {instructions || t('noExerciseInstructions')}
            </AppText>
          </View>
        </>
      ) : (
        <View testID="exercise-details-history" style={styles.historyWrap}>
          {bestRecords.length > 0 && (
            <View style={[styles.infoBox, inset(c)]}>
              <View style={styles.sectionHeader}>
                <Icon name="trophy" size={17} color={c.accent} />
                <AppText style={[styles.heading, { color: c.text }]}>
                  {t('exerciseBestRecords')}
                </AppText>
              </View>
              <View style={styles.recordsGrid}>
                {bestRecords.map((record) => (
                  <View
                    key={record.type}
                    style={[styles.recordPill, { backgroundColor: c.surface }]}
                  >
                    <AppText style={[styles.recordLabel, { color: c.muted }]}>
                      {t(record.type)}
                    </AppText>
                    <AppText style={[styles.recordValue, { color: c.accent }]}>
                      {formatRecord(record)}
                    </AppText>
                  </View>
                ))}
              </View>
            </View>
          )}
          <View style={[styles.infoBox, inset(c)]}>
            <AppText style={[styles.heading, { color: c.text }]}>
              {t('exerciseHistoryRecent')}
            </AppText>
            {recentSessions.length === 0 ? (
              <AppText style={[styles.steps, { color: c.muted }]}>
                {t('exerciseHistoryEmpty')}
              </AppText>
            ) : (
              recentSessions.map(({ workout, sets }) => (
                <View
                  key={workout.id}
                  style={[styles.sessionRow, { borderTopColor: c.border }]}
                >
                  <View style={styles.sessionTop}>
                    <AppText style={[styles.sessionTitle, { color: c.text }]}>
                      {workout.title}
                    </AppText>
                    <AppText style={[styles.sessionDate, { color: c.muted }]}>
                      {new Date(workout.startedAt).toLocaleDateString(locale, {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </AppText>
                  </View>
                  {sets.map((set, idx) => (
                    <AppText
                      key={set.id}
                      style={[styles.sessionSet, { color: c.text }]}
                    >
                      {`${idx + 1}. ${formatSet(set)}`}
                    </AppText>
                  ))}
                </View>
              ))
            )}
          </View>
        </View>
      )}
    </>
  );
  if (inline) {
    return <View style={{ gap: 10 }}>{body}</View>;
  }
  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <Page>{body}</Page>
    </Modal>
  );
}
const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  grow: { flex: 1, minWidth: 0 },
  heading: { fontSize: 16, fontWeight: '700', letterSpacing: -0.25 },
  model: { fontSize: 13, lineHeight: 18, fontWeight: '600' },
  info: { fontSize: 14, fontWeight: '500', marginTop: 4 },
  steps: { fontSize: 14, lineHeight: 21, fontWeight: '500' },
  infoBox: {
    padding: 16,
    gap: 6,
  },
  tabs: {
    flexDirection: 'row',
    padding: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '700',
  },
  historyWrap: {
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  recordsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  recordPill: {
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 2,
    minWidth: 120,
  },
  recordLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  recordValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  sessionRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 6,
    gap: 3,
  },
  sessionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sessionTitle: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  sessionDate: {
    fontSize: 12,
    fontWeight: '600',
  },
  sessionSet: {
    fontSize: 13,
    fontWeight: '500',
  },
});
