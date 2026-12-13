import { memo, useEffect, useState } from 'react';
import { AppState, type StyleProp, type TextStyle } from 'react-native';
import { AppText } from '../../components/AppText';
import { formatWorkoutTime } from './calculations';

/** Only the elapsed time ticks, never the editable rows. */
export const ElapsedClock = memo(function ElapsedClock({
  startedAt,
  style,
}: {
  startedAt: string;
  style: StyleProp<TextStyle>;
}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(Date.now());
    });
    return () => {
      clearInterval(id);
      subscription.remove();
    };
  }, []);
  const elapsed = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  return (
    <AppText adjustsFontSizeToFit numberOfLines={1} style={style}>
      {formatWorkoutTime(elapsed)}
    </AppText>
  );
});
