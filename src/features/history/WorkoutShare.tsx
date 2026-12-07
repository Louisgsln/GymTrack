import { useEffect, useRef, useState } from 'react';
import { Share } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { DomainError, reportError } from '../../utils/errors';

export function WorkoutShare({ id, onClose }: { id: string; onClose(): void }) {
  const t = useTranslation();
  const { workoutSharing } = useServices();
  const locale = usePreferences((s) => s.locale);
  const weightUnit = usePreferences((s) => s.weightUnit);
  const [includeNotes, setIncludeNotes] = useState(false);
  const [includeLoads, setIncludeLoads] = useState(false);
  const [status, setStatus] = useState<
    'idle' | 'pending' | 'error' | 'dismissed'
  >('idle');
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const query = useQuery({
    queryKey: [
      'workoutShare',
      id,
      locale,
      weightUnit,
      includeNotes,
      includeLoads,
    ],
    queryFn: () =>
      workoutSharing.export(id, {
        locale,
        weightUnit,
        includeNotes,
        includeLoads,
      }),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const pending = status === 'pending';
  const share = async () => {
    if (busy.current || !query.data || query.isFetching || query.isError)
      return;
    // Send the exact reviewed snapshot; never regenerate it at confirmation time.
    const content = query.data;
    busy.current = true;
    setStatus('pending');
    try {
      const result = await Share.share(content);
      if (mounted.current)
        setStatus(
          result.action === Share.dismissedAction ? 'dismissed' : 'idle',
        );
    } catch (error) {
      reportError('workout-share', error);
      if (mounted.current) setStatus('error');
    } finally {
      busy.current = false;
    }
  };
  return (
    <Card>
      <Label large>{t('shareWorkout')}</Label>
      <Label>{t('workoutShareReview')}</Label>
      <Row>
        <Button
          title={t('shareIncludeNotes')}
          selected={includeNotes}
          secondary={!includeNotes}
          disabled={pending}
          onPress={() => {
            setIncludeNotes(!includeNotes);
            setStatus('idle');
          }}
        />
        <Button
          title={t('shareIncludeLoads')}
          selected={includeLoads}
          secondary={!includeLoads}
          disabled={pending}
          onPress={() => {
            setIncludeLoads(!includeLoads);
            setStatus('idle');
          }}
        />
      </Row>
      {query.isFetching && <Label>{t('loading')}</Label>}
      {query.isError && (
        <>
          <Label>
            {t(
              query.error instanceof DomainError &&
                query.error.code === 'SHARE_TOO_LARGE'
                ? 'workoutShareTooLarge'
                : 'error',
            )}
          </Label>
          <Button
            title={t('retry')}
            disabled={pending || query.isFetching}
            onPress={() => {
              void query.refetch();
            }}
          />
        </>
      )}
      {query.data && !query.isError && !query.isFetching && (
        <>
          <Field
            label={t('workoutShareContent')}
            value={query.data.message}
            multiline
            editable={false}
          />
          <Button
            title={t('shareSystem')}
            disabled={pending}
            onPress={() => {
              void share();
            }}
          />
        </>
      )}
      {pending && <Label>{t('workoutSharing')}</Label>}
      {status === 'error' && <Label>{t('workoutShareFailed')}</Label>}
      {status === 'dismissed' && <Label>{t('workoutShareDismissed')}</Label>}
      <Button
        title={t('closeWorkoutShare')}
        secondary
        disabled={pending}
        onPress={onClose}
      />
    </Card>
  );
}
