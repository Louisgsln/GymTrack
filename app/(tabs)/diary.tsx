import { router, useLocalSearchParams } from 'expo-router';
import { isValidDiaryDate } from '../../src/features/nutrition/diaryOperations';
import { Page, Button } from '../../src/components/ui';
import { ConnectedDiaryView } from '../../src/features/nutrition/ConnectedDiaryView';
import { useTranslation } from '../../src/i18n/useTranslation';

export default function Diary() {
  const { section, action, date } = useLocalSearchParams<{
    section?: string;
    action?: string;
    date?: string;
  }>();
  const initialAction =
    action === 'quick-add' || action === 'barcode' ? action : undefined;
  const initialDate = date && isValidDiaryDate(date) ? date : undefined;
  const t = useTranslation();
  const initialSection = section === 'analytics' ? 'ANALYTICS' : 'DIARY';
  return (
    <Page>
      <ConnectedDiaryView
        key={[initialSection, initialDate, initialAction].join(':')}
        {...{ initialSection, initialDate, initialAction }}
      />
      <Button
        title={t('planTabMealPlan')}
        secondary
        onPress={() => router.navigate('/meal-plan')}
      />
    </Page>
  );
}
