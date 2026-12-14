import { type ReactNode, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTheme } from '../../theme/useTheme';
import { fontFace } from '../../theme/typography';
import { WorkoutFields } from './WorkoutFields';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAction } from '../../components/mobile';
import { Button, Label, Page } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { DomainError, reportError } from '../../utils/errors';
import {
  summaryMetadataSchema,
  type SummarySubmission,
  type WorkoutReview,
} from '../../services/workoutSummary';
import { WorkoutRecords } from './PerformanceView';
import { WorkoutSummaryMetrics } from './WorkoutSummaryMetrics';
import { setCompletionError } from './SetRow';
import { WorkoutMedia } from '../media/WorkoutMedia';
import { parseWarmupNumber } from '../calculators/warmups';

export function WorkoutSummary({
  workoutId,
  onClose,
  inline = false,
}: {
  workoutId: string;
  onClose(): void;
  inline?: boolean;
}) {
  const t = useTranslation();
  const { workoutSummary } = useServices();
  const client = useQueryClient();
  const [pending, setPending] = useState(false);
  const busyRef = useRef(false);
  const mediaBusyRef = useRef(false);
  const [mediaPending, setMediaPending] = useState(false);
  const close = () => {
    if (busyRef.current || mediaBusyRef.current) return;
    void client.invalidateQueries();
    onClose();
  };
  const query = useQuery({
    queryKey: ['workoutReview', workoutId],
    queryFn: () => workoutSummary.review(workoutId),
    retry: false,
    gcTime: 0,
    staleTime: Infinity,
  });
  const [info, setInfo] = useState(false);
  const c = useTheme();
  const header = (
    <>
      <View style={styles.header}>
        <CircleAction
          icon="arrow-left"
          label={t('summaryBack')}
          disabled={pending || mediaPending}
          onPress={close}
        />
        <AppText
          accessibilityRole="header"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={[styles.heading, { color: c.text }]}
        >
          {t('summaryTitle')}
        </AppText>
        <CircleAction
          testID="summary-info"
          icon="info"
          label={t('summaryInfo')}
          selected={info}
          onPress={() => setInfo((value) => !value)}
        />
      </View>
      {info && (
        <View style={[styles.info, { backgroundColor: c.surface }]}>
          <Label muted>{t('summaryHelp')}</Label>
          <Label muted>{t('summaryCounting')}</Label>
          {!!query.data?.records.length && (
            <Label muted>{t('recordsRule')}</Label>
          )}
          <Label muted>{t('summaryCaloriesHelp')}</Label>
          <Label muted>{t('summaryPrivacyHelp')}</Label>
          <Label muted>{t('mediaLocalHelp')}</Label>
        </View>
      )}
      {query.isPending && <Label>{t('loading')}</Label>}
      {query.isError && (
        <>
          <Label>{t('error')}</Label>
          <Button title={t('retry')} onPress={() => void query.refetch()} />
        </>
      )}
    </>
  );
  const content = query.data ? (
    <Editor
      header={header}
      inline={inline}
      initial={query.data}
      pending={pending}
      setPending={setPending}
      busyRef={busyRef}
      mediaBusyRef={mediaBusyRef}
      mediaPending={mediaPending}
      onMediaPending={(value) => {
        mediaBusyRef.current = value;
        setMediaPending(value);
      }}
      onClose={onClose}
    />
  ) : inline ? (
    header
  ) : (
    <Page insetTop>{header}</Page>
  );
  if (inline) return <View style={{ gap: 12 }}>{content}</View>;
  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      {content}
    </Modal>
  );
}

function Editor({
  header,
  inline,
  onMediaPending,
  initial,
  pending,
  setPending,
  busyRef,
  mediaBusyRef,
  mediaPending,
  onClose,
}: {
  header: ReactNode;
  inline: boolean;
  onMediaPending(value: boolean): void;
  initial: WorkoutReview;
  pending: boolean;
  setPending(value: boolean): void;
  busyRef: { current: boolean };
  mediaBusyRef: { current: boolean };
  mediaPending: boolean;
  onClose(): void;
}) {
  const t = useTranslation();
  const { workoutSummary, training, workoutTemplates } = useServices();
  const client = useQueryClient();
  const c = useTheme();
  const [data, setData] = useState(initial);
  const [title, setTitle] = useState(initial.workout.title);
  const [notes, setNotes] = useState(initial.workout.notes);
  const [privacy, setPrivacy] = useState(initial.workout.privacy);
  const [calories, setCalories] = useState(
    initial.workout.caloriesKcal == null
      ? ''
      : String(initial.workout.caloriesKcal),
  );
  const [updateRoutine, setUpdateRoutine] = useState(false);
  const [error, setError] = useState(false);
  const [stale, setStale] = useState(false);
  const [submission, setSubmission] = useState<SummarySubmission | null>(null);
  const unfinishedQuery = useQuery({
    queryKey: ['workoutSummarySets', data.workout.id, data.review.snapshot],
    enabled: data.summary.unfinishedSets > 0,
    queryFn: async () => {
      const state = await training.state();
      const exercisesById = new Map(state.exercises.map((e) => [e.id, e]));
      const items = state.workoutExercises.filter(
        (we) => we.workoutId === data.workout.id,
      );
      const itemMap = new Map(items.map((we) => [we.id, we]));
      const filledIds: string[] = [];
      const emptyIds: string[] = [];
      for (const set of state.sets) {
        const we = itemMap.get(set.workoutExerciseId);
        if (!we || set.deletedAt || set.completedAt) continue;
        const trackingType =
          exercisesById.get(we.exerciseId)?.trackingType ?? 'WEIGHT_REPS';
        if (setCompletionError(set, trackingType) === null) {
          filledIds.push(set.id);
        } else {
          emptyIds.push(set.id);
        }
      }
      return { filledIds, emptyIds };
    },
  });
  const resolveUnfinished = async (mode: 'completeFilled' | 'discardEmpty') => {
    if (busyRef.current || mediaBusyRef.current || locked) return;
    const ids =
      mode === 'completeFilled'
        ? (unfinishedQuery.data?.filledIds ?? [])
        : (unfinishedQuery.data?.emptyIds ?? []);
    if (!ids.length) return;
    busyRef.current = true;
    setPending(true);
    setError(false);
    try {
      for (const id of ids) {
        if (mode === 'completeFilled') {
          await training.completeSet(id, true);
        } else {
          await training.deleteSet(id);
        }
      }
      setData(await workoutSummary.review(data.workout.id));
      setSubmission(null);
      setStale(false);
    } catch (cause) {
      reportError('workout-summary-unfinished', cause);
      setError(true);
    } finally {
      busyRef.current = false;
      setPending(false);
    }
  };
  const parsedCalories =
    calories.trim() === '' ? null : parseWarmupNumber(calories);
  const metadata = summaryMetadataSchema.safeParse({
    title,
    notes,
    privacy,
    caloriesKcal: parsedCalories,
  });
  const valid =
    metadata.success && (calories.trim() === '' || parsedCalories !== null);
  const locked = pending || submission !== null;
  const perform = async (refresh: boolean) => {
    if (
      busyRef.current ||
      mediaBusyRef.current ||
      (!refresh && (!valid || stale))
    )
      return;
    busyRef.current = true;
    setPending(true);
    setError(false);
    try {
      if (refresh) {
        setData(await workoutSummary.review(data.workout.id));
        setSubmission(null);
        setStale(false);
      } else if (metadata.success) {
        const request = submission ?? {
          review: data.review,
          metadata: metadata.data,
        };
        setSubmission(request);
        await workoutSummary.finalize(request);
        if (updateRoutine && data.workout.routineId) {
          await workoutTemplates.updateRoutineFromWorkout(data.workout.id);
        }
        await client.invalidateQueries();
        onClose();
      }
    } catch (cause) {
      reportError('workout-summary', cause);
      setError(true);
      if (
        cause instanceof DomainError &&
        ['CONFLICT', 'WORKOUT_CLOSED', 'NOT_FOUND'].includes(cause.code)
      )
        setStale(true);
    } finally {
      busyRef.current = false;
      setPending(false);
    }
  };
  const fields = (
    <View style={{ gap: 12 }}>
      {header}
      <WorkoutSummaryMetrics
        review
        summary={data.summary}
        filledUnfinishedCount={unfinishedQuery.data?.filledIds.length ?? 0}
        emptyUnfinishedCount={unfinishedQuery.data?.emptyIds.length ?? 0}
        actionsDisabled={locked || mediaPending}
        onCompleteFilledSets={() => void resolveUnfinished('completeFilled')}
        onDiscardEmptySets={() => void resolveUnfinished('discardEmpty')}
      />
      <WorkoutRecords
        records={data.records}
        exercises={data.exercises}
        provisional
      />
      <WorkoutFields
        invalidTitle={!title.trim()}
        title={{ value: title, editable: !locked, onChangeText: setTitle }}
        notes={{ value: notes, editable: !locked, onChangeText: setNotes }}
      />
      <View style={[styles.preferences, { backgroundColor: c.surface }]}>
        <AppText style={[styles.label, { color: c.text }]}>
          {t('summaryPrivacy')}
        </AppText>
        <View style={[styles.segments, { backgroundColor: c.background }]}>
          {(['PRIVATE', 'FRIENDS', 'PUBLIC'] as const).map((value) => {
            const selected = privacy === value;
            const color = selected ? c.onPrimary : c.muted;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityLabel={t(value)}
                accessibilityHint={t('summaryPrivacyHelp')}
                accessibilityState={{ checked: selected, disabled: locked }}
                aria-checked={selected}
                disabled={locked}
                onPress={() => setPrivacy(value)}
                style={({ pressed }) => [
                  styles.choice,
                  {
                    backgroundColor: selected ? c.primary : 'transparent',
                    opacity: pressed ? 0.65 : 1,
                  },
                ]}
              >
                <Icon
                  name={
                    value === 'PRIVATE'
                      ? 'lock'
                      : value === 'FRIENDS'
                        ? 'users'
                        : 'globe'
                  }
                  size={15}
                  color={color}
                />
                <AppText
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.choiceText, { color }]}
                >
                  {t(value)}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <View style={[styles.energy, { borderTopColor: c.border }]}>
          <Icon name="flame" size={19} color={c.accent} />
          <AppText style={[styles.label, styles.grow, { color: c.text }]}>
            {t('summaryEnergy')}
          </AppText>
          <View style={[styles.amount, { backgroundColor: c.raised }]}>
            <TextInput
              accessibilityLabel={t('summaryCalories')}
              placeholder="—"
              placeholderTextColor={c.muted}
              selectionColor={c.accent}
              value={calories}
              maxLength={12}
              keyboardType="decimal-pad"
              editable={!locked}
              selectTextOnFocus
              onChangeText={setCalories}
              style={[styles.kcal, { color: c.text }]}
            />
            <AppText style={[styles.unit, { color: c.muted }]}>kcal</AppText>
          </View>
        </View>
        {!valid && !!title.trim() && (
          <AppText
            accessibilityRole="alert"
            style={{ fontSize: 13, color: c.danger }}
          >
            {t('summaryCaloriesError')}
          </AppText>
        )}
        {data.workout.routineId && (
          <Pressable
            testID="summary-update-routine"
            accessibilityRole="switch"
            accessibilityLabel={t('updateRoutineLabel')}
            accessibilityState={{ checked: updateRoutine, disabled: locked }}
            aria-checked={updateRoutine}
            disabled={locked}
            onPress={() => setUpdateRoutine((v) => !v)}
            style={({ pressed }) => [
              styles.routineRow,
              {
                borderTopColor: c.border,
                opacity: locked ? 0.5 : pressed ? 0.72 : 1,
              },
            ]}
          >
            <Icon name="refresh-cw" size={18} color={c.accent} />
            <View style={styles.grow}>
              <AppText style={[styles.label, { color: c.text }]}>
                {t('updateRoutineLabel')}
              </AppText>
              <AppText style={[styles.routineHelp, { color: c.muted }]}>
                {t('updateRoutineHelp')}
              </AppText>
            </View>
            <View
              style={[
                styles.track,
                {
                  backgroundColor: updateRoutine ? c.primary : c.muted + '70',
                  alignItems: updateRoutine ? 'flex-end' : 'flex-start',
                },
              ]}
            >
              <View style={styles.thumb} />
            </View>
          </Pressable>
        )}
        <WorkoutMedia
          compact
          workoutId={initial.workout.id}
          disabled={pending}
          onPendingChange={onMediaPending}
        />
      </View>
    </View>
  );
  const disabled = pending || mediaPending || !valid || stale;
  const footer = (
    <>
      {error && (
        <AppText
          accessibilityRole="alert"
          style={[styles.error, { color: c.danger }]}
        >
          {t(stale ? 'summaryStale' : 'summaryError')}
        </AppText>
      )}
      {stale && (
        <Button
          title={t('summaryRefresh')}
          disabled={pending || mediaPending}
          onPress={() => void perform(true)}
        />
      )}
      <Pressable
        testID="summary-save"
        accessibilityRole="button"
        accessibilityLabel={t('summarySave')}
        accessibilityState={{ disabled, busy: pending }}
        disabled={disabled}
        onPress={() => void perform(false)}
        style={({ pressed }) => [
          styles.save,
          {
            backgroundColor: c.primary,
            opacity: disabled ? 0.5 : pressed ? 0.8 : 1,
          },
        ]}
      >
        {!pending && <Icon name="check" size={21} color={c.onPrimary} />}
        <AppText style={[styles.saveText, { color: c.onPrimary }]}>
          {pending ? t('saving') : t('summarySave')}
        </AppText>
      </Pressable>
    </>
  );
  if (inline)
    return (
      <>
        {fields}
        {footer}
      </>
    );
  return (
    <Page
      insetTop
      footer={
        <SafeAreaView
          edges={['bottom']}
          style={{ backgroundColor: c.background }}
        >
          <View style={styles.footer}>{footer}</View>
        </SafeAreaView>
      }
    >
      {fields}
    </Page>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heading: {
    flex: 1,
    minWidth: 0,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.8,
    textAlign: 'center',
  },
  grow: { flex: 1, minWidth: 0 },
  info: { padding: 16, borderRadius: 20, gap: 10 },
  preferences: {
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 22,
    gap: 9,
  },
  label: {
    fontSize: 15,
    lineHeight: 21,
    letterSpacing: -0.2,
    fontWeight: '700',
  },
  segments: { flexDirection: 'row', borderRadius: 17, padding: 3 },
  choice: {
    flexDirection: 'row',
    minHeight: 44,
    flex: 1,
    minWidth: 0,
    gap: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    paddingHorizontal: 3,
  },
  choiceText: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  energy: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 9,
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  amount: {
    paddingHorizontal: 11,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  kcal: {
    fontFamily: fontFace('700'),
    minHeight: 44,
    width: 64,
    fontSize: 16,
    textAlign: 'right',
    paddingHorizontal: 0,
  },
  unit: { fontSize: 13, fontWeight: '600' },
  footer: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 720,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 10,
  },
  save: {
    minHeight: 54,
    borderRadius: 27,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 15,
    paddingVertical: 10,
  },
  saveText: {
    fontSize: 16,
    fontWeight: '800',
    flexShrink: 1,
    textAlign: 'center',
  },
  error: { fontSize: 14, lineHeight: 19 },
  routineRow: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  routineHelp: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
  },
  track: { width: 46, height: 28, borderRadius: 14, padding: 3 },
  thumb: { backgroundColor: 'white', width: 22, height: 22, borderRadius: 11 },
});
