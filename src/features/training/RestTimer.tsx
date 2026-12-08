import { View } from 'react-native';
import { CircleAction, Sheet } from '../../components/mobile';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { IconButton } from '../../components/Icon';
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Field, Label, Page, Row } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { remainingSeconds } from './calculations';
import { restPresets, type RestCommand } from '../../services/restTimer';
import type { Workout } from '../../types/entities';

export function RestTimer({
  children,
  workout,
  now,
  run,
  pending,
}: {
  children?: ReactNode;
  workout: Workout;
  now: string;
  run(action: () => Promise<unknown>): Promise<boolean>;
  pending: boolean;
}) {
  const t = useTranslation(),
    c = useTheme();
  const { restTimer, restNotifications, training } = useServices();
  const status = useSyncExternalStore(
    restNotifications.subscribe,
    restNotifications.getSnapshot,
  );
  const query = useQuery({
    queryKey: ['restSettings', workout.ownerId],
    queryFn: () => restTimer.settings(),
  });
  const fr = usePreferences((s) => s.locale) === 'fr',
    settingsTitle = fr ? 'Réglages du repos' : 'Rest settings';
  const [settingsOpen, setSettingsOpen] = useState(false);
  const busy = useRef(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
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
      } finally {
        busy.current = false;
        if (mounted.current) setSubmitted(false);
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
  const timerControls = (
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

      <IconButton
        name="play"
        label={t('startRest')}
        disabled={locked || !valid || !query.data || query.isError}
        onPress={() => command({ type: 'START', seconds: Number(seconds) })}
      />
    </Row>
  );
  const footer = (
    <View
      style={{
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderColor: c.border,
        paddingHorizontal: 14,
        paddingVertical: 6,
      }}
    >
      <View
        style={{
          maxWidth: 690,
          width: '100%',
          alignSelf: 'center',
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 4,
        }}
      >
        <View>
          <Label large>
            {workout.restEndsAt
              ? `${t('rest')} · ${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`
              : t('rest')}
          </Label>
          {workout.restEndsAt && remaining === 0 && (
            <Label>{t('restComplete')}</Label>
          )}
        </View>
        {!settingsOpen &&
          (workout.restEndsAt ? (
            timerControls
          ) : (
            <CircleAction
              icon="play"
              primary
              label={t('startRest')}
              disabled={locked || !valid || !query.data || query.isError}
              onPress={() =>
                command({ type: 'START', seconds: Number(seconds) })
              }
            />
          ))}
        <CircleAction
          icon="sliders-horizontal"
          label={settingsTitle}
          onPress={() => setSettingsOpen(true)}
        />
      </View>
    </View>
  );
  return (
    <Page footer={footer}>
      {children}
      <Sheet
        title={settingsTitle}
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      >
        <Card>
          {timerControls}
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
      </Sheet>
    </Page>
  );
}
