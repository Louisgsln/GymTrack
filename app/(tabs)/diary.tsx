import { useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, type ComponentRef } from 'react';
import type { ScrollView } from 'react-native';
import { isValidDiaryDate } from '../../src/features/nutrition/diaryOperations';
import { Page } from '../../src/components/ui';
import { ConnectedDiaryView } from '../../src/features/nutrition/ConnectedDiaryView';

export default function Diary() {
  const isFocused = useIsFocused();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const resetScroll = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []);
  const { section, action, date, scanRequest } = useLocalSearchParams<{
    section?: string;
    action?: string;
    scanRequest?: string;
    date?: string;
  }>();
  const initialAction =
    action === 'quick-add' || action === 'barcode' || action === 'search'
      ? action
      : undefined;
  const initialDate = date && isValidDiaryDate(date) ? date : undefined;
  const initialSection = section === 'analytics' ? 'ANALYTICS' : 'DIARY';
  return (
    <Page scrollRef={scrollRef}>
      <ConnectedDiaryView
        isFocused={isFocused}
        key={[
          initialSection,
          initialDate,
          initialAction,
          initialAction === 'barcode' ? scanRequest : '',
        ].join(':')}
        includeRemoteSearch={true}
        onOpenFoodPage={resetScroll}
        {...{ initialSection, initialDate, initialAction }}
      />
    </Page>
  );
}
