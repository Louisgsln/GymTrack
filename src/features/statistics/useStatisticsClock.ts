import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

export function resolveStatisticsNow(
  now: Date,
  history: readonly { finishedAt?: string | null; startedAt: string }[],
): Date {
  const realNow = Date.now();
  let maxMs = now.getTime();
  for (const workout of history) {
    const raw = workout.finishedAt ?? workout.startedAt;
    if (!raw) continue;
    const ms = Date.parse(raw);
    if (Number.isFinite(ms) && ms <= realNow && ms > maxMs) {
      maxMs = ms;
    }
  }
  return maxMs > now.getTime() ? new Date(maxMs) : now;
}

export function useStatisticsClock(isFocused = true) {
  const [now, setNow] = useState(() => new Date());
  const update = useCallback(() => setNow(new Date()), []);
  const wasFocused = useRef(isFocused);
  useEffect(() => {
    if (isFocused && !wasFocused.current) {
      update();
    }
    wasFocused.current = isFocused;
  }, [isFocused, update]);
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer === null) timer = setInterval(update, 60000);
    };
    const stop = () => {
      if (timer !== null) {
        clearInterval(timer);
        timer = null;
      }
    };
    if (
      AppState.currentState === undefined ||
      AppState.currentState === 'active'
    ) {
      start();
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        update();
        start();
      } else {
        stop();
      }
    });
    return () => {
      stop();
      subscription.remove();
    };
  }, [update]);
  return { now, update };
}
