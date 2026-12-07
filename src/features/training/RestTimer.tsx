import { useRef, useState, useSyncExternalStore } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { remainingSeconds } from './calculations';
import { restPresets, type RestCommand } from '../../services/restTimer';
import type { Workout } from '../../types/entities';

export function RestTimer({
  workout,
  now,
  run,
  pending,
}: {
  workout: Workout;
  now: string;
  run(action: () => Promise<unknown>): Promise<boolean>;
  pending: boolean;
}) {
  const t = useTranslation();
  const { restTimer, restNotifications, training } = useServices();
  const status = useSyncExternalStore(
    restNotifications.subscribe,
    restNotifications.getSnapshot,
  );
  const query = useQuery({
    queryKey: ['restSettings', workout.ownerId],
    queryFn: () => restTimer.settings(),
  });
  const busy = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  const locked = pending || submitted;
  const execute = (action: () => Promise<unknown>) => {
    if (busy.current || locked) return;
    setSubmitted(true);
    void run(async () => {
      if (busy.current) return;
      busy.current = true;
      try {
        await action();
        setSubmitted(false);
      } finally {
        busy.current = false;
      }
    });
  };
  const [draft, setDraft] = useState<string | null>(null);
  const seconds = draft ?? String(query.data?.seconds ?? 90);
  const valid =
    /^\d+$/.test(seconds) && Number(seconds) > 0 && Number(seconds) <= 3600;
  const remaining = remainingSeconds(workout.restEndsAt, now);
  const command = (action: RestCommand['action']) => {
    const request = {
      requestId: training.newExerciseId(),
      workoutId: workout.id,
      action,
    };
    execute(() => restTimer.command(request));
  };
  return (
    <Card>
      <Label
        large
      >{`${t('rest')} · ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`}</Label>
      {workout.restEndsAt && remaining === 0 && (
        <Label>{t('restComplete')}</Label>
      )}
      <Row>
        {restPresets.map((value) => (
          <Button
            key={value}
            title={`${value} ${t('restSecondsShort')}`}
            secondary
            selected={Number(seconds) === value}
            disabled={locked}
            onPress={() => setDraft(String(value))}
          />
        ))}
      </Row>
      <Field
        label={t('customRestSeconds')}
        value={seconds}
        editable={!locked}
        onChangeText={setDraft}
        keyboardType="number-pad"
        maxLength={4}
      />
      {!valid && <Label>{t('validation')}</Label>}
      <Button
        title={t('startRest')}
        disabled={locked || !valid || !query.data || query.isError}
        onPress={() => command({ type: 'START', seconds: Number(seconds) })}
      />
      <Row>
        <Button
          title={t('minus15')}
          secondary
          disabled={locked || remaining === 0}
          onPress={() => command({ type: 'ADJUST', seconds: -15 })}
        />
        <Button
          title={t('plus15')}
          secondary
          disabled={locked || remaining >= 3600}
          onPress={() => command({ type: 'ADJUST', seconds: 15 })}
        />
        <Button
          title={t('skip')}
          secondary
          disabled={locked || !workout.restEndsAt}
          onPress={() => command({ type: 'SKIP' })}
        />
      </Row>
      <Label muted>{t('restTimerHelp')}</Label>
      <Label>
        {t(
          status === 'off'
            ? 'restNotificationsOff'
            : status === 'denied'
              ? 'restNotificationsDenied'
              : status === 'error'
                ? 'restNotificationsError'
                : status === 'scheduled'
                  ? 'restNotificationsScheduled'
                  : 'restNotificationsReady',
        )}
      </Label>
      <Button
        title={t(
          query.data?.notifications
            ? 'disableRestNotifications'
            : 'enableRestNotifications',
        )}
        secondary
        disabled={locked || !query.data || query.isError}
        onPress={() => {
          execute(() =>
            query.data?.notifications
              ? restNotifications.disable()
              : restNotifications.enable(),
          );
        }}
      />
      {(status === 'denied' || status === 'error') && (
        <Button
          title={t('retryRestNotifications')}
          secondary
          disabled={locked}
          onPress={() => {
            execute(() => restNotifications.reconcile());
          }}
        />
      )}
      {query.isError && (
        <>
          <Label>{t('error')}</Label>
          <Button
            title={t('retryRestSettings')}
            secondary
            onPress={() => {
              void query.refetch();
            }}
          />
        </>
      )}
    </Card>
  );
}
