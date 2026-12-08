import { AppState, Pressable, View } from 'react-native';
import { CircleAction, Sheet } from '../../components/mobile';
import { AppText } from '../../components/AppText';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { fontFace } from '../../theme/typography';
import { Icon, IconButton } from '../../components/Icon';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Field, Label, Page, Row } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import type { ActionQueryKeys } from '../../hooks/useAction';
import { remainingSeconds } from './calculations';
import { restPresets, type RestCommand } from '../../services/restTimer';
import type { Workout } from '../../types/entities';
import { triggerHaptic } from '../../utils/haptics';

const REST_TIMER_KEYS: ActionQueryKeys = [['training']];
const REST_SETTINGS_KEYS: ActionQueryKeys = [['training'], ['restSettings']];

function CompactRestAction({
  label,
  accessibilityLabel,
  disabled,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minWidth: 44,
        minHeight: 44,
        paddingHorizontal: 8,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? c.soft : c.raised,
        opacity: disabled ? 0.45 : 1,
      })}
    >
      <AppText
        numberOfLines={1}
        style={{
          color: c.text,
          fontSize: 13,
          fontWeight: '600',
        }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}

export function RestTimer({
  children,
  workout,
  now: nowProp,
  run,
  pending,
}: {
  children?: ReactNode;
  workout: Workout;
  now?: string;
  run(
    action: () => Promise<unknown>,
    key?: string,
    queryKeys?: ActionQueryKeys,
  ): Promise<boolean>;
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
  const [internalNow, setInternalNow] = useState(() =>
    new Date().toISOString(),
  );
  const hasActiveRest = Boolean(workout.restEndsAt);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setInternalNow(new Date().toISOString());
    });
    const id = hasActiveRest
      ? setInterval(() => setInternalNow(new Date().toISOString()), 1000)
      : null;
    return () => {
      if (id !== null) clearInterval(id);
      subscription.remove();
    };
  }, [hasActiveRest]);

  const busy = useRef(false);
  const mounted = useRef(true);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingSeconds = useRef<number | null>(null);
  const runRef = useRef(run);
  useEffect(() => {
    runRef.current = run;
  }, [run]);

  const cancelPendingSave = useCallback(() => {
    if (saveTimer.current !== null) {
      clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    pendingSeconds.current = null;
  }, []);

  const persistDefaultSeconds = useCallback(
    (value: number) => {
      cancelPendingSave();
      void runRef.current(
        () => training.saveDefaultRestSeconds(value),
        'rest-default-seconds',
        REST_SETTINGS_KEYS,
      );
    },
    [cancelPendingSave, training],
  );

  const flushPendingSave = useCallback(() => {
    if (pendingSeconds.current !== null) {
      persistDefaultSeconds(pendingSeconds.current);
    }
  }, [persistDefaultSeconds]);

  useEffect(
    () => () => {
      mounted.current = false;
      flushPendingSave();
    },
    [flushPendingSave],
  );

  const [submitted, setSubmitted] = useState(false);
  const locked = pending || submitted;
  const execute = (
    action: () => Promise<unknown>,
    queryKeys: ActionQueryKeys = REST_TIMER_KEYS,
  ) => {
    if (busy.current || locked) return;
    setSubmitted(true);
    void run(
      async () => {
        if (busy.current) return;
        busy.current = true;
        try {
          await action();
        } finally {
          busy.current = false;
          if (mounted.current) setSubmitted(false);
        }
      },
      undefined,
      queryKeys,
    );
  };
  const [draft, setDraft] = useState<string | null>(null);
  const seconds = draft ?? String(query.data?.seconds ?? 90);
  const valid =
    /^\d+$/.test(seconds) && Number(seconds) > 0 && Number(seconds) <= 3600;
  const currentNow = nowProp ?? internalNow;
  const remaining = remainingSeconds(workout.restEndsAt, currentNow);
  const wasRestingRef = useRef(false);
  const notifiedDeadlineRef = useRef<string | null>(null);
  useEffect(() => {
    if (workout.restEndsAt && remaining > 0) {
      wasRestingRef.current = true;
    } else if (
      workout.restEndsAt &&
      remaining === 0 &&
      wasRestingRef.current &&
      notifiedDeadlineRef.current !== workout.restEndsAt
    ) {
      wasRestingRef.current = false;
      notifiedDeadlineRef.current = workout.restEndsAt;
      triggerHaptic('success');
    } else if (!workout.restEndsAt) {
      wasRestingRef.current = false;
      notifiedDeadlineRef.current = null;
    }
  }, [workout.restEndsAt, remaining]);
  const formattedRemaining = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')}`;
  const command = (action: RestCommand['action']) => {
    if (action.type === 'ADJUST') triggerHaptic('light');
    if (action.type === 'START') cancelPendingSave();
    const request = {
      requestId: training.newExerciseId(),
      workoutId: workout.id,
      action,
    };
    execute(
      () => restTimer.command(request),
      action.type === 'START' ? REST_SETTINGS_KEYS : REST_TIMER_KEYS,
    );
  };
  const handleCustomSecondsChange = (text: string) => {
    setDraft(text);
    cancelPendingSave();
    if (/^\d+$/.test(text)) {
      const value = Number(text);
      if (value > 0 && value <= 3600) {
        pendingSeconds.current = value;
        saveTimer.current = setTimeout(() => {
          flushPendingSave();
        }, 300);
      }
    }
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
      testID="rest-timer-footer"
      style={{
        backgroundColor: c.surface,
        borderTopWidth: 1,
        borderColor: c.border,
        paddingHorizontal: 10,
        paddingVertical: 6,
      }}
    >
      <View
        style={{
          maxWidth: 690,
          width: '100%',
          alignSelf: 'center',
          flexDirection: 'row',
          flexWrap: 'nowrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 4,
        }}
      >
        <View
          style={{
            flex: 1,
            minWidth: 0,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Icon
            name="timer"
            size={18}
            color={workout.restEndsAt ? c.accent : c.muted}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText
              numberOfLines={1}
              style={{
                color: c.text,
                fontSize: 14,
                fontWeight: '700',
                fontFamily: fontFace('700', Boolean(workout.restEndsAt)),
              }}
            >
              {workout.restEndsAt
                ? `${t('rest')} · ${formattedRemaining}`
                : t('rest')}
            </AppText>
            {workout.restEndsAt && remaining === 0 && (
              <AppText
                numberOfLines={1}
                style={{ color: c.success, fontSize: 11, fontWeight: '600' }}
              >
                {t('restComplete')}
              </AppText>
            )}
          </View>
        </View>
        {!settingsOpen &&
          (workout.restEndsAt ? (
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'nowrap',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <CompactRestAction
                label="−15"
                accessibilityLabel={t('minus15')}
                disabled={locked || remaining === 0}
                onPress={() => command({ type: 'ADJUST', seconds: -15 })}
              />
              <CompactRestAction
                label="+15"
                accessibilityLabel={t('plus15')}
                disabled={locked || remaining >= 3600}
                onPress={() => command({ type: 'ADJUST', seconds: 15 })}
              />
              <CompactRestAction
                label={t('skip')}
                accessibilityLabel={t('skip')}
                disabled={locked || !workout.restEndsAt}
                onPress={() => command({ type: 'SKIP' })}
              />
            </View>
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
        onClose={() => {
          flushPendingSave();
          setSettingsOpen(false);
        }}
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
                onPress={() => {
                  setDraft(String(value));
                  persistDefaultSeconds(value);
                }}
              />
            ))}
          </Row>
          <Field
            label={t('customRestSeconds')}
            value={seconds}
            editable={!locked}
            onChangeText={handleCustomSecondsChange}
            onBlur={flushPendingSave}
            onSubmitEditing={flushPendingSave}
            returnKeyType="done"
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
              execute(
                () =>
                  query.data?.notifications
                    ? restNotifications.disable()
                    : restNotifications.enable(),
                REST_SETTINGS_KEYS,
              );
            }}
          />
          {(status === 'denied' || status === 'error') && (
            <Button
              title={t('retryRestNotifications')}
              secondary
              disabled={locked}
              onPress={() => {
                execute(
                  () => restNotifications.reconcile(),
                  REST_SETTINGS_KEYS,
                );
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
