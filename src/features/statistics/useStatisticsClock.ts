import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function useStatisticsClock() {
  const [now, setNow] = useState(() => new Date());
  const update = useCallback(() => setNow(new Date()), []);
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
