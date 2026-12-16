import { useLocalSearchParams } from 'expo-router';
import { RunningScreen } from '../src/features/running/RunningScreen';
import { isValidDiaryDate } from '../src/features/nutrition/diaryOperations';

export default function Running() {
  const { date, tab, action, planId } = useLocalSearchParams<{
    date?: string;
    tab?: string;
    action?: string;
    planId?: string;
  }>();
  const initialDate =
    typeof date === 'string' && isValidDiaryDate(date) ? date : undefined;
  const start =
    action === 'start' &&
    initialDate !== undefined &&
    (planId === undefined ||
      (typeof planId === 'string' && planId.trim().length > 0));
  return (
    <RunningScreen
      key={JSON.stringify([date, tab, action, planId])}
      initialDate={initialDate}
      initialTab={tab === 'history' || tab === 'library' ? tab : 'plan'}
      add={action === 'add'}
      start={start}
      planId={typeof planId === 'string' ? planId : undefined}
    />
  );
}
