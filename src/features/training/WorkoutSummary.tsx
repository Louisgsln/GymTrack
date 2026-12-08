import { useRef, useState } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAction } from '../../components/mobile';
import { Button, Field, Label, Page, Row } from '../../components/ui';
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
  const content = (
    <>
      <View style={styles.header}>
        <CircleAction
          icon="arrow-left"
          label={t('summaryBack')}
          disabled={pending || mediaPending}
          onPress={close}
        />
        <View style={styles.grow}>
          <Label large>{t('summaryTitle')}</Label>
        </View>
      </View>
      {query.isPending && <Label>{t('loading')}</Label>}
      {query.isError && (
        <>
          <Label>{t('error')}</Label>
          <Button
            title={t('retry')}
            onPress={() => {
              void query.refetch();
            }}
          />
        </>
      )}
      {query.data && (
        <Editor
          initial={query.data}
          pending={pending}
          setPending={setPending}
          busyRef={busyRef}
          mediaBusyRef={mediaBusyRef}
          mediaPending={mediaPending}
          onClose={onClose}
        />
      )}
      {query.data && (
        <WorkoutMedia
          workoutId={workoutId}
          disabled={pending}
          onPendingChange={(value) => {
            mediaBusyRef.current = value;
            setMediaPending(value);
          }}
        />
      )}
    </>
  );
  if (inline) return <View style={{ gap: 10 }}>{content}</View>;
  return (
    <Modal visible animationType="slide" onRequestClose={close}>
      <Page>{content}</Page>
    </Modal>
  );
}
function Editor({
  initial,
  pending,
  setPending,
  busyRef,
  mediaBusyRef,
  mediaPending,
  onClose,
}: {
  initial: WorkoutReview;
  pending: boolean;
  setPending(value: boolean): void;
  busyRef: { current: boolean };
  mediaBusyRef: { current: boolean };
  mediaPending: boolean;
  onClose(): void;
}) {
  const t = useTranslation();
  const { workoutSummary } = useServices();
  const client = useQueryClient();
  const [data, setData] = useState(initial);
  const [title, setTitle] = useState(initial.workout.title);
  const [notes, setNotes] = useState(initial.workout.notes);
  const [privacy, setPrivacy] = useState(initial.workout.privacy);
  const [calories, setCalories] = useState(
    initial.workout.caloriesKcal == null
      ? ''
      : String(initial.workout.caloriesKcal),
  );
  const [error, setError] = useState(false);
  const [stale, setStale] = useState(false);
  const [submission, setSubmission] = useState<SummarySubmission | null>(null);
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
  return (
    <>
      <Label muted>{t('summaryHelp')}</Label>
      <WorkoutSummaryMetrics summary={data.summary} />
      {data.summary.unfinishedSets > 0 && (
        <Label>{`${t('summaryUnfinished')} · ${data.summary.unfinishedSets}`}</Label>
      )}
      {data.records.length === 0 && <Label>{t('summaryNoRecords')}</Label>}
      <WorkoutRecords
        records={data.records}
        exercises={data.exercises}
        provisional
      />
      <Field
        label={t('summaryWorkoutTitle')}
        value={title}
        maxLength={160}
        editable={!locked}
        onChangeText={setTitle}
      />
      <Field
        label={t('summaryNotes')}
        value={notes}
        maxLength={10000}
        multiline
        editable={!locked}
        onChangeText={setNotes}
      />
      <Label>{t('summaryPrivacy')}</Label>
      <Row>
        {(['PRIVATE', 'FRIENDS', 'PUBLIC'] as const).map((value) => (
          <Button
            key={value}
            title={t(value)}
            selected={privacy === value}
            secondary={privacy !== value}
            disabled={locked}
            onPress={() => setPrivacy(value)}
          />
        ))}
      </Row>
      <Label muted>{t('summaryPrivacyHelp')}</Label>
      <Field
        label={t('summaryCalories')}
        value={calories}
        maxLength={12}
        keyboardType="decimal-pad"
        editable={!locked}
        onChangeText={setCalories}
      />
      <Label muted>{t('summaryCaloriesHelp')}</Label>
      {!valid && <Label>{t('validation')}</Label>}
      {error && <Label>{t(stale ? 'summaryStale' : 'summaryError')}</Label>}
      {stale && (
        <Button
          title={t('summaryRefresh')}
          disabled={pending || mediaPending}
          onPress={() => {
            void perform(true);
          }}
        />
      )}
      <Button
        title={t('summarySave')}
        disabled={pending || mediaPending || !valid || stale}
        onPress={() => {
          void perform(false);
        }}
      />
      {pending && <Label>{t('saving')}</Label>}
    </>
  );
}
const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  grow: { flex: 1, minWidth: 0 },
});
