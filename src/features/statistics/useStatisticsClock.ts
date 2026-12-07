import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

export function useStatisticsClock() {
  const [now, setNow] = useState(() => new Date());
  const update = useCallback(() => setNow(new Date()), []);
  useEffect(() => {
    const timer = setInterval(update, 60000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [update]);
  return { now, update };
}
