import { router, useLocalSearchParams } from 'expo-router';
import { isValidDiaryDate } from '../../src/features/nutrition/diaryOperations';
import { Page } from '../../src/components/ui';
import { ConnectedDiaryView } from '../../src/features/nutrition/ConnectedDiaryView';

export default function Diary() {
  const { section, action, date } = useLocalSearchParams<{
    section?: string;
    action?: string;
    date?: string;
  }>();
  const initialAction =
    action === 'quick-add' || action === 'barcode' || action === 'search'
      ? action
      : undefined;
  const initialDate = date && isValidDiaryDate(date) ? date : undefined;
  const initialSection = section === 'analytics' ? 'ANALYTICS' : 'DIARY';
  return (
    <Page>
      <ConnectedDiaryView
        key={[initialSection, initialDate, initialAction].join(':')}
        onOpenPlan={() => router.navigate('/meal-plan')}
        includeRemoteSearch={true}
        {...{ initialSection, initialDate, initialAction }}
      />
    </Page>
  );
}
