import { AppState, View } from 'react-native';
import { type RestClock, RestTimerBar } from './RestTimerControls';
import {
  type MutableRefObject,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Label } from '../../components/ui';
import { WorkoutPage } from './WorkoutPage';
import { useServices } from '../../providers/AppProvider';
import { useTranslation } from '../../i18n/useTranslation';
import { useAction } from '../../hooks/useAction';
import { remainingSeconds } from './calculations';
import { restFraction, type RestInterval } from './restProgress';
import type { RestCommand } from '../../services/restTimer';
import type { TrainingService } from '../../services/training';
import type { Workout } from '../../types/entities';
import { triggerHaptic, triggerRestFinishedCue } from '../../utils/haptics';

type TrainingState = Awaited<ReturnType<TrainingService['state']>>;

function RestTimerFooter({
  workout,
  lastCompletedAt,
  nowProp,
  locked,
  onCommand,
  onAdjustedRef,
}: {
  workout: Workout;
  lastCompletedAt: string;
  nowProp?: string;
  locked: boolean;
  onCommand(action: RestCommand['action']): void;
  onAdjustedRef: MutableRefObject<((nextEndMs: number) => void) | null>;
}) {
  const [internalNow, setInternalNow] = useState(() =>
    new Date().toISOString(),
  );
  // Automatic rests are stored locally without revising the workout timestamp.
  const startedAt =
    lastCompletedAt > workout.updatedAt ? lastCompletedAt : workout.updatedAt;
  const currentNow =
    nowProp ?? (internalNow < startedAt ? startedAt : internalNow);
  const deadline = workout.status === 'ACTIVE' ? workout.restEndsAt : null;
  const remaining = remainingSeconds(deadline, currentNow);
  const [completion, setCompletion] = useState<{
    deadline: string;
    until: number;
  } | null>(null);
  const visible =
    remaining > 0 ||
    (completion?.deadline === deadline &&
      Date.parse(currentNow) < completion.until);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setInternalNow(new Date().toISOString());
    });
    const id = visible
      ? setInterval(() => setInternalNow(new Date().toISOString()), 1000)
      : null;
    return () => {
      if (id !== null) clearInterval(id);
      subscription.remove();
    };
  }, [visible]);

  const runningDeadline = useRef<string | null>(null);
  useEffect(() => {
    if (deadline && remaining === 0 && runningDeadline.current === deadline) {
      setCompletion({ deadline, until: Date.parse(currentNow) + 2000 });
      triggerRestFinishedCue();
    }
    runningDeadline.current = remaining > 0 ? deadline : null;
  }, [deadline, remaining, currentNow]);

  // A set edit updates the workout timestamp but must not reset the ring.
  const endMs = deadline ? Date.parse(deadline) : 0;
  const [interval, setRestInterval] = useState<
    RestInterval & { adjustedTo?: number }
  >(() => ({
    endMs,
    startMs: Date.parse(startedAt),
  }));
  if (interval.endMs !== endMs) {
    setRestInterval({
      endMs,
      startMs:
        interval.adjustedTo === endMs
          ? interval.startMs
          : Date.parse(startedAt),
    });
  }

  useEffect(() => {
    onAdjustedRef.current = (nextEndMs: number) => {
      setRestInterval((current) => ({
        ...current,
        adjustedTo: nextEndMs,
      }));
    };
    return () => {
      onAdjustedRef.current = null;
    };
  }, [onAdjustedRef]);

  if (!visible) return null;

  const animateRing =
    remaining > 0 &&
    nowProp === undefined &&
    typeof requestAnimationFrame === 'function';
  const clock: RestClock = {
    remaining,
    progress: animateRing
      ? interval
      : restFraction(interval, Date.parse(currentNow)),
    locked,
    onAdjust: (delta) => onCommand({ type: 'ADJUST', seconds: delta }),
    onSkip: () => onCommand({ type: 'SKIP' }),
  };

  return <RestTimerBar clock={clock} />;
}

export function RestTimer({
  children,
  toolbar,
  onMinimize,
  workout,
  lastCompletedAt = '',
  now: nowProp,
  pending,
}: {
  children?: ReactNode;
  toolbar: ReactNode;
  onMinimize(): void;
  workout: Workout;
  lastCompletedAt?: string;
  now?: string;
  pending: boolean;
}) {
  const t = useTranslation();
  const queryClient = useQueryClient();
  // Keep the timer's write lock local so the set grid stays interactive.
  const { run, pending: timerPending, error, retry } = useAction(null);
  const { restTimer, training } = useServices();
  const busy = useRef(false);
  const onAdjustedRef = useRef<((nextEndMs: number) => void) | null>(null);
  const locked = pending || timerPending;
  const command = useCallback(
    (action: RestCommand['action']) => {
      if (busy.current || locked) return;
      busy.current = true;
      if (action.type === 'ADJUST') triggerHaptic('light');
      const request = {
        requestId: training.newExerciseId(),
        workoutId: workout.id,
        action,
      };
      const endMs =
        workout.status === 'ACTIVE' && workout.restEndsAt
          ? Date.parse(workout.restEndsAt)
          : 0;
      void run(async () => {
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
          onAdjustedRef.current?.(Date.parse(saved.restEndsAt));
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
      }, 'rest-timer').finally(() => {
        busy.current = false;
      });
    },
    [locked, queryClient, restTimer, run, training, workout],
  );

  return (
    <WorkoutPage
      toolbar={toolbar}
      onMinimize={onMinimize}
      footer={
        <RestTimerFooter
          workout={workout}
          lastCompletedAt={lastCompletedAt}
          nowProp={nowProp}
          locked={locked}
          onCommand={command}
          onAdjustedRef={onAdjustedRef}
        />
      }
    >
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
    </WorkoutPage>
  );
}
