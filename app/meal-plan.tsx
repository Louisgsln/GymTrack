import { useLocalSearchParams } from 'expo-router';
import { Page } from '../src/components/ui';
import { isValidDiaryDate } from '../src/features/nutrition/diaryOperations';
import {
  ConnectedPlanningView,
  type PlanningSubTab,
} from '../src/features/planning/ConnectedPlanningView';

function parsePlanningTab(section?: string): PlanningSubTab {
  switch (section) {
    case 'recipes':
      return 'RECIPES';
    case 'grocery':
      return 'GROCERY';
    case 'pantry':
      return 'PANTRY';
    default:
      return 'PLANNER';
  }
}

export default function MealPlan() {
  const { section, date, mealPlanId, query } = useLocalSearchParams<{
    section?: string;
    date?: string;
    mealPlanId?: string;
    query?: string;
  }>();
  const initialSubTab = parsePlanningTab(section);
  const referenceDate = date && isValidDiaryDate(date) ? date : undefined;
  return (
    <Page insetTop={false}>
      <ConnectedPlanningView
        key={[initialSubTab, referenceDate, mealPlanId, query].join(':')}
        initialSubTab={initialSubTab}
        initialPlanId={mealPlanId}
        initialRecipeQuery={query}
        referenceDate={referenceDate}
      />
    </Page>
  );
}
