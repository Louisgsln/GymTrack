import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { HistoryScreen } from '../../src/features/history/HistoryScreen';
import { isValidDiaryDate } from '../../src/features/nutrition/diaryOperations';
export default function Progress() {
  const isFocused = useIsFocused();
  const { section, date } = useLocalSearchParams<{
    section?: string;
    date?: string;
  }>();
  const progressTab =
    section === 'water'
      ? 'WATER'
      : section === 'activity'
        ? 'ACTIVITY'
        : section === 'body'
          ? 'BODY'
          : 'OVERVIEW';
  const referenceDate = date && isValidDiaryDate(date) ? date : undefined;
  return (
    <HistoryScreen
      isFocused={isFocused}
      key={[progressTab, referenceDate].join(':')}
      initialView="PROGRESS"
      {...{ progressTab, referenceDate }}
    />
  );
}
