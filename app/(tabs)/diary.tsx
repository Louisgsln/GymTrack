import { router, useIsFocused, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, type ComponentRef } from 'react';
import type { ScrollView } from 'react-native';
import { isValidDiaryDate } from '../../src/features/nutrition/diaryOperations';
import { Page } from '../../src/components/ui';
import {
  ConnectedDiaryView,
  type NutritionSectionTab,
} from '../../src/features/nutrition/ConnectedDiaryView';

function parseInitialSection(section?: string): NutritionSectionTab {
  switch (section) {
    case 'analytics':
      return 'ANALYTICS';
    case 'goals':
      return 'GOALS';
    case 'meals':
    case 'recipes':
    case 'meals-recipes':
      return 'MEALS_RECIPES';
    case 'sharing':
      return 'SHARING';
    default:
      return 'DIARY';
  }
}

export default function Diary() {
  const isFocused = useIsFocused();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const resetScroll = useCallback(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []);
  const openMealPlan = useCallback(() => {
    router.navigate('/meal-plan');
  }, []);
  const { section, action, date, scanRequest, actionRequest, query } =
    useLocalSearchParams<{
      section?: string;
      action?: string;
      scanRequest?: string;
      actionRequest?: string;
      date?: string;
      query?: string;
    }>();
  const initialAction =
    section === 'smart-log'
      ? 'smart-log'
      : action === 'quick-add' || action === 'barcode' || action === 'search'
        ? action
        : undefined;
  const initialDate = date && isValidDiaryDate(date) ? date : undefined;
  const initialSection = parseInitialSection(section);
  return (
    <Page scrollRef={scrollRef}>
      <ConnectedDiaryView
        isFocused={isFocused}
        key={[
          initialSection,
          initialDate,
          initialAction,
          initialAction === 'barcode' ? scanRequest : actionRequest,
          query,
        ].join(':')}
        includeRemoteSearch={true}
        onOpenFoodPage={resetScroll}
        onOpenPlan={openMealPlan}
        initialSearchQuery={query}
        {...{ initialSection, initialDate, initialAction }}
      />
    </Page>
  );
}
