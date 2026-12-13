import { useCallback, useState, useSyncExternalStore } from 'react';
import * as RN from 'react-native';
import { localDiaryDate } from './calculations';

function subscribeToLocalDay(notify: () => void) {
  let timer: ReturnType<typeof setTimeout>;
  function scheduleMidnight() {
    const now = new Date();
    const midnight = new Date(now);
    // Local days can be shorter or longer than 24 hours.
    midnight.setHours(24, 0, 0, 0);
    timer = setTimeout(refresh, midnight.getTime() - now.getTime());
  }
  function refresh() {
    clearTimeout(timer);
    scheduleMidnight();
    notify();
  }

  scheduleMidnight();
  const appState = 'AppState' in RN ? RN.AppState : undefined;
  const subscription = appState?.addEventListener?.('change', (state) => {
    if (state === 'active') refresh();
    else clearTimeout(timer);
  });
  return () => {
    clearTimeout(timer);
    subscription?.remove();
  };
}

const fixedDay = () => () => {};

export function useDiaryDates(initialDate?: string, todayDate?: string) {
  const readToday = () => todayDate ?? localDiaryDate(new Date());
  const resolvedToday = useSyncExternalStore(
    todayDate === undefined ? subscribeToLocalDay : fixedDay,
    readToday,
    readToday,
  );
  // An unset selection follows the clock. Other days remain pinned.
  const [selectedDate, select] = useState(
    initialDate === resolvedToday ? undefined : initialDate,
  );
  const setDate = useCallback(
    (day: string) => select(day === resolvedToday ? undefined : day),
    [resolvedToday],
  );
  return { date: selectedDate ?? resolvedToday, setDate, resolvedToday };
}
