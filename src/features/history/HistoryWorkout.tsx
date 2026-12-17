import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon, IconButton } from '../../components/Icon';
import { localDay } from './dates';
import { exerciseDisplayName } from '../training/exerciseNames';
import {
  Button,
  Card,
  Field,
  Label,
  Row,
  styles as uiStyles,
} from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { inset } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { useServices } from '../../providers/AppProvider';
import { useAction } from '../../hooks/useAction';
import type { TrainingService } from '../../services/training';
import type {
  Exercise,
  Workout,
  WorkoutExercise,
  WorkoutSet,
} from '../../types/entities';
import { fromKg } from '../training/calculations';
import { parseTargetInput, trackingFields } from '../training/setInput';
import { groupLabels, orderedSets } from '../training/supersets';
import { HistoryInsights } from './HistoryInsights';
import { HistoryRoutineActions } from '../routines/HistoryRoutineActions';
import { HistoryExercise } from './HistoryExercise';
import { HistorySummary } from './HistorySummary';
import { WorkoutShare } from './WorkoutShare';
import { workoutStickerData } from './workoutStickerData';
import { WorkoutMedia } from '../media/WorkoutMedia';
import { workoutSummary } from '../training/summary';

const EDIT_MUTATION_KEYS = [['training'], ['today'], ['progress']] as const;

type EditableSetDraft = {
  key: string;
  setId: string | null;
  weight: string;
  reps: string;
  durationSeconds: string;
  distanceMeters: string;
  type: WorkoutSet['type'];
};

type SetPatchPayload = {
  weightKg?: number;
  reps?: number;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
  type?: WorkoutSet['type'];
};

const pad2 = (value: number) => String(value).padStart(2, '0');
const formatLocalTime = (d: Date) =>
  `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
const formatDraftNumber = (value: number | null) =>
  value === null ? '' : String(Math.round(value * 100) / 100);

function parseLocalDateTime(dateText: string, timeText: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeText.trim());
  if (!dateMatch || !timeMatch) return null;
  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  if (hours > 23 || minutes > 59) return null;
  const result = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    result.getFullYear() !== year ||
    result.getMonth() !== month - 1 ||
    result.getDate() !== day
  ) {
    return null;
  }
  return result;
}

function parseDurationMinutes(text: string): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  if (!Number.isFinite(value) || value < 0 || value > 10080) return null;
  return value;
}

function createDraftFromSet(
  set: WorkoutSet,
  unit: 'kg' | 'lb',
): EditableSetDraft {
  return {
    key: set.id,
    setId: set.id,
    weight: formatDraftNumber(fromKg(set.weightKg, unit)),
    reps: String(set.reps),
    durationSeconds: formatDraftNumber(set.durationSeconds),
    distanceMeters: formatDraftNumber(set.distanceMeters),
    type: set.type,
  };
}

function createNewDraftSet(
  key: string,
  exercise: Exercise | undefined,
  previous: EditableSetDraft | undefined,
): EditableSetDraft {
  const tracking = exercise?.trackingType ?? 'WEIGHT_REPS';
  const needsReps = [
    'WEIGHT_REPS',
    'BODYWEIGHT_REPS',
    'ASSISTED_BODYWEIGHT',
  ].includes(tracking);
  const needsDuration = [
    'WEIGHT_DURATION',
    'DURATION',
    'DISTANCE_DURATION',
  ].includes(tracking);
  const needsDistance = ['DISTANCE', 'DISTANCE_DURATION'].includes(tracking);
  return {
    key,
    setId: null,
    weight: previous?.weight ?? '0',
    reps:
      previous?.reps && Number(previous.reps) > 0
        ? previous.reps
        : needsReps
          ? '1'
          : '0',
    durationSeconds:
      previous?.durationSeconds && Number(previous.durationSeconds) > 0
        ? previous.durationSeconds
        : needsDuration
          ? '30'
          : '',
    distanceMeters:
      previous?.distanceMeters && Number(previous.distanceMeters) > 0
        ? previous.distanceMeters
        : needsDistance
          ? '100'
          : '',
    type: previous?.type ?? 'NORMAL',
  };
}

export type HistoryData = Awaited<ReturnType<TrainingService['state']>>;
const EMPTY_ITEMS: WorkoutExercise[] = [];
const EMPTY_SETS: WorkoutSet[] = [];

export const HistoryWorkout = memo(function HistoryWorkout({
  workout,
  data,
  pregroupedItems,
  pregroupedSets,
  exercisesById: exercisesByIdProp,
  expanded,
  embedded = false,
  isFocused = true,
  onToggle,
}: {
  workout: Workout;
  data: HistoryData;
  pregroupedItems?: WorkoutExercise[];
  pregroupedSets?: WorkoutSet[];
  exercisesById?: ReadonlyMap<string, Exercise>;
  expanded: boolean;
  embedded?: boolean;
  isFocused?: boolean;
  onToggle(workoutId: string): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const { training } = useServices();
  const {
    run,
    pending,
    error: editError,
    retry,
    clearError,
  } = useAction(EDIT_MUTATION_KEYS);
  const [panel, setPanel] = useState<'share' | 'actions' | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!isFocused && expanded && !editing && !panel) onToggle(workout.id);
  }, [isFocused, expanded, editing, panel, onToggle, workout.id]);
  const [titleDraft, setTitleDraft] = useState(workout.title);
  const [notesDraft, setNotesDraft] = useState(workout.notes);
  const [dateDraft, setDateDraft] = useState('');
  const [startTimeDraft, setStartTimeDraft] = useState('');
  const [durationDraft, setDurationDraft] = useState('');
  const [initialSchedule, setInitialSchedule] = useState({
    date: '',
    time: '',
    duration: '',
  });
  const [draftSetsByExercise, setDraftSetsByExercise] = useState<
    Record<string, EditableSetDraft[]>
  >({});
  const [deletedSetIds, setDeletedSetIds] = useState<string[]>([]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const newDraftCounter = useRef(0);
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const items = useMemo(() => {
    if (pregroupedItems !== undefined) return pregroupedItems;
    if (exercisesByIdProp !== undefined) return EMPTY_ITEMS;
    return data.workoutExercises
      .filter((e) => e.workoutId === workout.id)
      .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  }, [pregroupedItems, exercisesByIdProp, data.workoutExercises, workout.id]);
  const sets = useMemo(() => {
    if (pregroupedSets !== undefined) return pregroupedSets;
    if (exercisesByIdProp !== undefined) return EMPTY_SETS;
    const ids = new Set(items.map((e) => e.id));
    return data.sets.filter(
      (s) => ids.has(s.workoutExerciseId) && !s.deletedAt,
    );
  }, [pregroupedSets, exercisesByIdProp, data.sets, items]);
  const summary = useMemo(
    () =>
      workoutSummary(
        workout,
        exercisesByIdProp ?? data.exercises,
        items,
        sets,
        workout.finishedAt ?? workout.startedAt,
      ),
    [workout, exercisesByIdProp, data.exercises, items, sets],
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
  const exerciseLabel =
    (fr ? 'exercice' : 'exercise') +
    (summary.exercises > 1 || (!fr && summary.exercises === 0) ? 's' : '');
  const exerciseCount = summary.exercises + ' ' + exerciseLabel;
  const records = data.performance.recordsByWorkoutId[workout.id] ?? [];
  const completedSets = (itemId: string) =>
    orderedSets(sets, itemId).filter((set) => set.completedAt);
  const setsLabel =
    summary.completedSets +
    ' ' +
    (fr ? 'série' : 'set') +
    (summary.completedSets > 1 || (!fr && summary.completedSets === 0)
      ? 's'
      : '');
  const volume = number(fromKg(summary.volumeKg, unit)) + ' ' + unit;
  const calories =
    workout.caloriesKcal ??
    (summary.completedSets ? workout.estimatedCaloriesKcal : undefined);

  const startEditing = () => {
    const startDate = localDay(date);
    const startTime = formatLocalTime(date);
    const durationMinutes = String(
      Math.max(0, Math.round(summary.seconds / 60)),
    );
    const nextDrafts: Record<string, EditableSetDraft[]> = {};
    for (const item of items) {
      const completed = completedSets(item.id);
      nextDrafts[item.id] = completed.map((s) => createDraftFromSet(s, unit));
    }
    setTitleDraft(workout.title);
    setNotesDraft(workout.notes);
    setDateDraft(startDate);
    setStartTimeDraft(startTime);
    setDurationDraft(durationMinutes);
    setInitialSchedule({
      date: startDate,
      time: startTime,
      duration: durationMinutes,
    });
    setDraftSetsByExercise(nextDrafts);
    setDeletedSetIds([]);
    setValidationError(null);
    clearError();
    setPanel(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setValidationError(null);
    clearError();
    setEditing(false);
  };

  const updateDraftField = (
    workoutExerciseId: string,
    draftKey: string,
    field: 'weight' | 'reps' | 'durationSeconds' | 'distanceMeters',
    value: string,
  ) => {
    setValidationError(null);
    setDraftSetsByExercise((current) => ({
      ...current,
      [workoutExerciseId]: (current[workoutExerciseId] ?? []).map((draft) =>
        draft.key === draftKey ? { ...draft, [field]: value } : draft,
      ),
    }));
  };

  const addDraftSet = (
    workoutExerciseId: string,
    exercise: Exercise | undefined,
  ) => {
    setValidationError(null);
    const key = `new-${++newDraftCounter.current}`;
    setDraftSetsByExercise((current) => {
      const list = current[workoutExerciseId] ?? [];
      return {
        ...current,
        [workoutExerciseId]: [
          ...list,
          createNewDraftSet(key, exercise, list.at(-1)),
        ],
      };
    });
  };

  const removeDraftSet = (
    workoutExerciseId: string,
    draft: EditableSetDraft,
  ) => {
    setValidationError(null);
    setDraftSetsByExercise((current) => ({
      ...current,
      [workoutExerciseId]: (current[workoutExerciseId] ?? []).filter(
        (entry) => entry.key !== draft.key,
      ),
    }));
    if (draft.setId !== null) {
      setDeletedSetIds((current) =>
        current.includes(draft.setId!) ? current : [...current, draft.setId!],
      );
    }
  };

  const handleSaveEdits = () => {
    const trimmedTitle = titleDraft.trim();
    if (!trimmedTitle || trimmedTitle.length > 160) {
      setValidationError(t('editWorkoutInvalidInput'));
      return;
    }
    const scheduleChanged =
      dateDraft.trim() !== initialSchedule.date ||
      startTimeDraft.trim() !== initialSchedule.time ||
      durationDraft.trim() !== initialSchedule.duration;
    let nextStartedAt: string | undefined;
    let nextFinishedAt: string | undefined;
    if (scheduleChanged) {
      const parsedStart = parseLocalDateTime(dateDraft, startTimeDraft);
      const parsedDuration = parseDurationMinutes(durationDraft);
      if (!parsedStart || parsedDuration === null) {
        setValidationError(t('editWorkoutInvalidInput'));
        return;
      }
      nextStartedAt = parsedStart.toISOString();
      nextFinishedAt = new Date(
        parsedStart.getTime() + Math.round(parsedDuration * 60) * 1000,
      ).toISOString();
    }

    const originalSetsById = new Map(sets.map((s) => [s.id, s]));
    const plannedSetWrites: (
      | { kind: 'update'; setId: string; patch: SetPatchPayload }
      | { kind: 'add'; workoutExerciseId: string; patch: SetPatchPayload }
    )[] = [];

    try {
      for (const item of items) {
        const exercise = data.exercises.find((e) => e.id === item.exerciseId);
        const tracking = exercise?.trackingType ?? 'WEIGHT_REPS';
        const fields = trackingFields(tracking);
        const drafts = draftSetsByExercise[item.id] ?? [];
        for (const draft of drafts) {
          const patch: SetPatchPayload = {};
          for (const field of fields) {
            const raw =
              field === 'weightKg'
                ? draft.weight
                : field === 'reps'
                  ? draft.reps
                  : field === 'durationSeconds'
                    ? draft.durationSeconds
                    : draft.distanceMeters;
            const parsed = parseTargetInput(field, raw.trim(), unit);
            if (field === 'weightKg') {
              if (parsed === null) throw new Error('INVALID_SET');
              patch.weightKg = parsed;
            } else if (field === 'reps') {
              if (parsed === null || parsed <= 0)
                throw new Error('INVALID_SET');
              patch.reps = parsed;
            } else if (field === 'durationSeconds') {
              if (parsed === null || parsed <= 0)
                throw new Error('INVALID_SET');
              patch.durationSeconds = parsed;
            } else if (field === 'distanceMeters') {
              if (parsed === null || parsed <= 0)
                throw new Error('INVALID_SET');
              patch.distanceMeters = parsed;
            }
          }
          if (draft.setId !== null) {
            const original = originalSetsById.get(draft.setId);
            const changed =
              !original ||
              (patch.weightKg !== undefined &&
                Math.abs(patch.weightKg - original.weightKg) > 1e-6) ||
              (patch.reps !== undefined && patch.reps !== original.reps) ||
              (patch.durationSeconds !== undefined &&
                patch.durationSeconds !== original.durationSeconds) ||
              (patch.distanceMeters !== undefined &&
                patch.distanceMeters !== original.distanceMeters);
            if (changed) {
              plannedSetWrites.push({
                kind: 'update',
                setId: draft.setId,
                patch,
              });
            }
          } else {
            plannedSetWrites.push({
              kind: 'add',
              workoutExerciseId: item.id,
              patch: { ...patch, type: draft.type },
            });
          }
        }
      }
    } catch {
      setValidationError(t('editWorkoutInvalidInput'));
      return;
    }

    const metadataPatch: {
      title?: string;
      notes?: string;
      startedAt?: string;
      finishedAt?: string;
    } = {};
    if (trimmedTitle !== workout.title) metadataPatch.title = trimmedTitle;
    if (notesDraft !== workout.notes) metadataPatch.notes = notesDraft;
    if (nextStartedAt !== undefined) metadataPatch.startedAt = nextStartedAt;
    if (nextFinishedAt !== undefined) metadataPatch.finishedAt = nextFinishedAt;
    const hasMetadataPatch = Object.keys(metadataPatch).length > 0;
    const deletesToRun = [...deletedSetIds];

    const updateSets = plannedSetWrites
      .filter(
        (
          write,
        ): write is { kind: 'update'; setId: string; patch: SetPatchPayload } =>
          write.kind === 'update',
      )
      .map(({ setId, patch }) => ({ setId, patch }));
    const addSets = plannedSetWrites
      .filter(
        (
          write,
        ): write is {
          kind: 'add';
          workoutExerciseId: string;
          patch: SetPatchPayload;
        } => write.kind === 'add',
      )
      .map(({ workoutExerciseId, patch }) => ({ workoutExerciseId, patch }));

    setValidationError(null);
    void run(
      async () => {
        if (
          hasMetadataPatch ||
          deletesToRun.length > 0 ||
          updateSets.length > 0 ||
          addSets.length > 0
        ) {
          await training.saveFinishedWorkoutEdits(workout.id, {
            ...(hasMetadataPatch ? { metadata: metadataPatch } : {}),
            ...(deletesToRun.length > 0 ? { deleteSetIds: deletesToRun } : {}),
            ...(updateSets.length > 0 ? { updateSets } : {}),
            ...(addSets.length > 0 ? { addSets } : {}),
          });
        }
        setEditing(false);
      },
      `edit-workout-${workout.id}`,
      EDIT_MUTATION_KEYS,
    );
  };

  const content = (
    <>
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
            ...(expanded
              ? [t('summaryPrivacy') + ' · ' + t(workout.privacy)]
              : []),
          ].join(', '),
        }}
        accessibilityState={{ expanded, disabled: false }}
        disabled={false}
        onPress={() => {
          if (expanded && editing) cancelEditing();
          onToggle(workout.id);
        }}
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
            <View style={styles.metaRow}>
              <AppText style={[styles.subtitle, { color: c.muted }]}>
                {start + '  ·  '}
                <AppText testID={expanded ? 'summary-exercises' : undefined}>
                  {summary.exercises}
                </AppText>
                {' ' + exerciseLabel}
              </AppText>
              {expanded && (
                <View style={styles.privacy}>
                  <Icon
                    name={
                      workout.privacy === 'PRIVATE'
                        ? 'lock'
                        : workout.privacy === 'FRIENDS'
                          ? 'users'
                          : 'globe'
                    }
                    size={13}
                    color={c.muted}
                  />
                  <AppText style={[styles.subtitle, { color: c.muted }]}>
                    {t(workout.privacy)}
                  </AppText>
                </View>
              )}
            </View>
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
          <HistorySummary summary={summary} volume={volume} />
          {editing ? (
            <View
              testID={`history-edit-form-${workout.id}`}
              style={[styles.editSection, inset(c)]}
            >
              <Label large>{t('editingWorkout')}</Label>
              <Field
                testID="history-edit-title"
                label={t('summaryWorkoutTitle')}
                value={titleDraft}
                onChangeText={(value) => {
                  setTitleDraft(value);
                  setValidationError(null);
                }}
                maxLength={160}
              />
              <Field
                testID="history-edit-notes"
                label={t('summaryNotes')}
                value={notesDraft}
                onChangeText={(value) => {
                  setNotesDraft(value);
                  setValidationError(null);
                }}
                maxLength={10000}
                multiline
              />
              <View style={styles.editRow}>
                <View style={styles.editField}>
                  <Field
                    testID="history-edit-date"
                    label={t('workoutStartDate')}
                    value={dateDraft}
                    onChangeText={(value) => {
                      setDateDraft(value);
                      setValidationError(null);
                    }}
                    maxLength={10}
                  />
                </View>
                <View style={styles.editField}>
                  <Field
                    testID="history-edit-start-time"
                    label={t('workoutStartTime')}
                    value={startTimeDraft}
                    onChangeText={(value) => {
                      setStartTimeDraft(value);
                      setValidationError(null);
                    }}
                    maxLength={5}
                  />
                </View>
                <View style={styles.editField}>
                  <Field
                    testID="history-edit-duration"
                    label={t('workoutDurationMinutes')}
                    value={durationDraft}
                    onChangeText={(value) => {
                      setDurationDraft(value);
                      setValidationError(null);
                    }}
                    keyboardType="numeric"
                    maxLength={5}
                  />
                </View>
              </View>
              {items.map((item) => {
                const exercise = data.exercises.find(
                  (e) => e.id === item.exerciseId,
                );
                const fields = exercise
                  ? trackingFields(exercise.trackingType)
                  : (['weightKg', 'reps'] as const);
                const drafts = draftSetsByExercise[item.id] ?? [];
                return (
                  <View
                    key={item.id}
                    style={[styles.exerciseBox, { backgroundColor: c.surface }]}
                  >
                    <Label>{`${labels[item.id] ? `${labels[item.id]} · ` : ''}${exercise ? exerciseDisplayName(exercise, locale) : t('error')}`}</Label>
                    {drafts.length === 0 && <Label muted>{t('noSets')}</Label>}
                    {drafts.map((draft, index) => (
                      <View
                        key={draft.key}
                        style={[
                          styles.editSetRow,
                          { borderTopColor: c.border },
                        ]}
                      >
                        <View style={styles.header}>
                          <Label muted>{`${t('set')} ${index + 1}`}</Label>
                          <IconButton
                            name="trash"
                            color={c.danger}
                            label={`${t('deleteSet')} ${index + 1}`}
                            testID={`history-edit-delete-set-${draft.key}`}
                            disabled={pending}
                            onPress={() => removeDraftSet(item.id, draft)}
                          />
                        </View>
                        <View style={styles.editRow}>
                          {fields.map((field) => {
                            if (field === 'weightKg') {
                              return (
                                <View style={styles.editField} key={field}>
                                  <Field
                                    testID={`history-edit-weight-${draft.key}`}
                                    label={`${t('weight')} (${unit})`}
                                    accessibilityLabel={`${t('set')} ${index + 1} · ${t('weight')} (${unit})`}
                                    value={draft.weight}
                                    onChangeText={(value) =>
                                      updateDraftField(
                                        item.id,
                                        draft.key,
                                        'weight',
                                        value,
                                      )
                                    }
                                    keyboardType="decimal-pad"
                                  />
                                </View>
                              );
                            }
                            if (field === 'reps') {
                              return (
                                <View style={styles.editField} key={field}>
                                  <Field
                                    testID={`history-edit-reps-${draft.key}`}
                                    label={t('reps')}
                                    accessibilityLabel={`${t('set')} ${index + 1} · ${t('reps')}`}
                                    value={draft.reps}
                                    onChangeText={(value) =>
                                      updateDraftField(
                                        item.id,
                                        draft.key,
                                        'reps',
                                        value,
                                      )
                                    }
                                    keyboardType="number-pad"
                                  />
                                </View>
                              );
                            }
                            if (field === 'durationSeconds') {
                              return (
                                <View style={styles.editField} key={field}>
                                  <Field
                                    testID={`history-edit-duration-${draft.key}`}
                                    label={t('durationSeconds')}
                                    accessibilityLabel={`${t('set')} ${index + 1} · ${t('durationSeconds')}`}
                                    value={draft.durationSeconds}
                                    onChangeText={(value) =>
                                      updateDraftField(
                                        item.id,
                                        draft.key,
                                        'durationSeconds',
                                        value,
                                      )
                                    }
                                    keyboardType="decimal-pad"
                                  />
                                </View>
                              );
                            }
                            if (field === 'distanceMeters') {
                              return (
                                <View style={styles.editField} key={field}>
                                  <Field
                                    testID={`history-edit-distance-${draft.key}`}
                                    label={t('distanceMeters')}
                                    accessibilityLabel={`${t('set')} ${index + 1} · ${t('distanceMeters')}`}
                                    value={draft.distanceMeters}
                                    onChangeText={(value) =>
                                      updateDraftField(
                                        item.id,
                                        draft.key,
                                        'distanceMeters',
                                        value,
                                      )
                                    }
                                    keyboardType="decimal-pad"
                                  />
                                </View>
                              );
                            }
                            return null;
                          })}
                        </View>
                      </View>
                    ))}
                    <Button
                      testID={`history-edit-add-set-${item.id}`}
                      title={t('addSet')}
                      secondary
                      disabled={pending}
                      onPress={() => addDraftSet(item.id, exercise)}
                    />
                  </View>
                );
              })}
              {validationError && (
                <AppText style={[styles.errorText, { color: c.danger }]}>
                  {validationError}
                </AppText>
              )}
              {editError && (
                <>
                  <Label>{t('error')}</Label>
                  <Button
                    title={t('retry')}
                    disabled={pending}
                    onPress={() => {
                      void retry();
                    }}
                  />
                </>
              )}
              <Row>
                <Button
                  testID={`history-cancel-edits-${workout.id}`}
                  title={t('cancel')}
                  secondary
                  disabled={pending}
                  onPress={cancelEditing}
                />
                <Button
                  testID={`history-save-edits-${workout.id}`}
                  title={pending ? t('saving') : t('saveWorkoutEdits')}
                  disabled={pending}
                  onPress={handleSaveEdits}
                />
              </Row>
            </View>
          ) : (
            <>
              {items.map((item) => (
                <HistoryExercise
                  key={item.id}
                  data={data}
                  item={item}
                  group={labels[item.id]}
                  completed={completedSets(item.id)}
                />
              ))}
              {!!workout.notes && (
                <View style={styles.note}>
                  <Icon name="notebook" size={17} color={c.muted} />
                  <AppText style={[styles.noteText, { color: c.text }]}>
                    {workout.notes}
                  </AppText>
                </View>
              )}
              <View>
                <HistoryInsights
                  names={summary.muscles}
                  records={records}
                  exercises={data.exercises}
                />
                {calories != null && (
                  <View style={[styles.calories, { borderColor: c.border }]}>
                    <Icon name="flame" color={c.accent} size={19} />
                    {workout.caloriesKcal == null && (
                      <AppText style={[styles.noteText, { color: c.muted }]}>
                        {t('summaryEstimate')}
                      </AppText>
                    )}
                    <AppText style={[styles.value, { color: c.text }]}>
                      {(workout.caloriesKcal == null ? '≈ ' : '') +
                        number(calories) +
                        ' kcal'}
                    </AppText>
                  </View>
                )}
                <View style={[styles.rule, { borderColor: c.border }]}>
                  <WorkoutMedia workoutId={workout.id} hideWhenEmpty />
                </View>
              </View>
              <View style={styles.actions}>
                {(
                  [
                    [
                      'share',
                      t('shareWorkout'),
                      fr ? 'Partager' : 'Share',
                      'share-2',
                    ],
                    ['actions', t('workoutActions'), 'Actions', 'ellipsis'],
                  ] as const
                ).map(([key, label, title, icon]) => (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ expanded: panel === key }}
                    onPress={() => setPanel(key)}
                    style={({ pressed }) => [
                      styles.action,
                      {
                        backgroundColor: key === 'share' ? c.primary : c.soft,
                        opacity: pressed ? 0.68 : 1,
                      },
                    ]}
                  >
                    <Icon
                      name={icon}
                      size={18}
                      color={key === 'share' ? c.onPrimary : c.accent}
                    />
                    <AppText
                      style={[
                        styles.actionText,
                        { color: key === 'share' ? c.onPrimary : c.accent },
                      ]}
                    >
                      {title}
                    </AppText>
                  </Pressable>
                ))}
              </View>
              {panel === 'actions' && (
                <HistoryRoutineActions
                  workout={workout}
                  onEdit={startEditing}
                  onClose={() => setPanel(null)}
                />
              )}
              {panel === 'share' && (
                <WorkoutShare
                  story={workoutStickerData({
                    workout,
                    summary,
                    items,
                    sets,
                    exercises: data.exercises,
                    records,
                    locale,
                    unit,
                    labels: {
                      weekday,
                      exercises: exerciseCount,
                      sets: setsLabel,
                      volume: summary.volumeKg > 0 ? volume : undefined,
                    },
                  })}
                  onClose={() => setPanel(null)}
                />
              )}
            </>
          )}
        </View>
      )}
    </>
  );
  return embedded ? (
    <View style={uiStyles.card}>{content}</View>
  ) : (
    <Card>{content}</Card>
  );
});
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
    borderRadius: radius.md,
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
  details: { gap: 14, paddingTop: 3 },
  actions: { flexDirection: 'row', gap: 10, marginTop: -5 },
  actionText: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  action: {
    flex: 1,
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: radius.md,
    paddingHorizontal: 7,
    paddingVertical: 8,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 12,
    rowGap: 2,
  },
  privacy: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  note: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  noteText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  rule: { borderTopWidth: StyleSheet.hairlineWidth },
  calories: {
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
  exerciseBox: {
    borderRadius: radius.sm,
    padding: 12,
    gap: 6,
  },
  editSection: {
    padding: 12,
    gap: 10,
  },
  editRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  editField: {
    flex: 1,
    minWidth: 92,
  },
  editSetRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 8,
    gap: 6,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
