import { AppState, View } from 'react-native';
import { type RestClock, RestTimerBar, restTime } from './RestTimerControls';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Label, Page } from '../../components/ui';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { useAction, type ActionQueryKeys } from '../../hooks/useAction';
import { remainingSeconds } from './calculations';
import { restFraction, type RestInterval } from './restProgress';
import type { RestCommand } from '../../services/restTimer';
import type { TrainingService } from '../../services/training';
import type { Workout } from '../../types/entities';
import { triggerHaptic, triggerRestFinishedCue } from '../../utils/haptics';

type TrainingState = Awaited<ReturnType<TrainingService['state']>>;
const REST_SETTINGS_KEYS: ActionQueryKeys = [['restSettings']];

export function RestTimer({
  children,
  workout,
  now: nowProp,
  pending,
}: {
  children?: ReactNode;
  workout: Workout;
  now?: string;
  pending: boolean;
}) {
  const t = useTranslation();
  const queryClient = useQueryClient();
  // Keep the timer's write lock local so the set grid stays interactive.
  const { run, pending: timerPending, error, retry } = useAction(null);
  const { restTimer, training } = useServices();
  const query = useQuery({
    queryKey: ['restSettings', workout.ownerId],
    queryFn: () => restTimer.settings(),
  });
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
  const locked = pending || timerPending;
  const seconds = query.data?.seconds ?? 90;
  // An idle workout has no interval. A new rest can start long after the previous tick.
  const currentNow =
    nowProp ??
    (internalNow < workout.updatedAt ? workout.updatedAt : internalNow);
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
      triggerRestFinishedCue();
    } else if (!workout.restEndsAt) {
      wasRestingRef.current = false;
      notifiedDeadlineRef.current = null;
    }
  }, [workout.restEndsAt, remaining]);
  // A set edit updates the workout timestamp but must not reset the ring.
  const endMs = workout.restEndsAt ? Date.parse(workout.restEndsAt) : 0;
  const [interval, setRestInterval] = useState<
    RestInterval & { adjustedTo?: number }
  >(() => ({
    endMs,
    startMs: Date.parse(workout.updatedAt),
  }));
  if (interval.endMs !== endMs) {
    setRestInterval({
      endMs,
      startMs:
        interval.adjustedTo === endMs
          ? interval.startMs
          : Date.parse(workout.updatedAt),
    });
  }
  const command = (action: RestCommand['action']) => {
    if (busy.current || locked) return;
    busy.current = true;
    if (action.type === 'ADJUST') triggerHaptic('light');
    const request = {
      requestId: training.newExerciseId(),
      workoutId: workout.id,
      action,
    };
    void run(
      async () => {
        const saved = await restTimer.command(request);
        // An adjustment moves the deadline of this rest. Only a new rest starts a full ring.
        // Under P1-23 sync_queue coalescence, an offline adjustment may preserve `revision`.
        if (
          action.type === 'ADJUST' &&
          saved.restEndsAt &&
          saved.restEndsAt !== workout.restEndsAt &&
          (saved.revision === workout.revision ||
            saved.revision === workout.revision + 1) &&
          endMs > Date.parse(saved.updatedAt)
        ) {
          setRestInterval({
            ...interval,
            adjustedTo: Date.parse(saved.restEndsAt),
          });
        }
        queryClient.setQueryData<TrainingState>(['training'], (current) => {
          const active = current?.active;
          if (
            !active ||
            active.id !== saved.id ||
            active.ownerId !== saved.ownerId ||
            saved.status !== 'ACTIVE' ||
            saved.revision < active.revision ||
            (saved.revision === active.revision &&
              saved.updatedAt < active.updatedAt)
          )
            return current;
          return { ...current, active: saved };
        });
      },
      'rest-timer',
      action.type === 'START' ? REST_SETTINGS_KEYS : undefined,
    ).finally(() => {
      busy.current = false;
    });
  };
  const animateRing =
    remaining > 0 &&
    nowProp === undefined &&
    typeof requestAnimationFrame === 'function';
  const clock: RestClock = {
    active: hasActiveRest,
    remaining,
    defaultSeconds: seconds,
    duration: restTime(seconds),
    progress: !hasActiveRest
      ? 1
      : animateRing
        ? interval
        : restFraction(interval, Date.parse(currentNow)),
    locked,
    canStart: !!query.data && !query.isError,
    onAdjust: (delta) => command({ type: 'ADJUST', seconds: delta }),
    onSkip: () => command({ type: 'SKIP' }),
    onStart: () => command({ type: 'START', seconds }),
    onSelectPreset: (presetSeconds) =>
      command({ type: 'START', seconds: presetSeconds }),
  };

  return (
    <Page footer={<RestTimerBar clock={clock} />}>
      {children}
      {error && (
        <View>
          <Label>{t('error')}</Label>
          <Button
            title={t('retry')}
            secondary
            disabled={locked}
            onPress={() => void retry()}
          />
        </View>
      )}
      {query.isError && (
        <Button
          title={t('retryRestSettings')}
          secondary
          disabled={query.isFetching}
          onPress={() => void query.refetch()}
        />
      )}
    </Page>
  );
}
