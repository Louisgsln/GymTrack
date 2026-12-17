import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { HistoryScreen } from '../../src/features/history/HistoryScreen';
import { isValidDiaryDate } from '../../src/features/nutrition/diaryOperations';
import type { ProgressSubTab } from '../../src/features/progress/ConnectedProgressView';
import { useServices } from '../../src/providers/AppProvider';

function parseProgressTab(section?: string): ProgressSubTab {
  switch (section) {
    case 'water':
      return 'WATER';
    case 'activity':
      return 'ACTIVITY';
    case 'body':
      return 'BODY';
    case 'fasting':
      return 'FASTING';
    case 'photos':
      return 'PHOTOS';
    case 'medication':
      return 'MEDICATION';
    default:
      return 'OVERVIEW';
  }
}

export default function Progress() {
  const isFocused = useIsFocused();
  const { aiSmartHealth } = useServices();
  const { section, date, request } = useLocalSearchParams<{
    section?: string;
    date?: string;
    request?: string;
  }>();
  const progressTab = parseProgressTab(section);
  const referenceDate = date && isValidDiaryDate(date) ? date : undefined;
  return (
    <HistoryScreen
      isFocused={isFocused}
      key={[progressTab, referenceDate, request].join(':')}
      initialView="PROGRESS"
      aiSmartHealth={aiSmartHealth}
      {...{ progressTab, referenceDate }}
    />
  );
}
