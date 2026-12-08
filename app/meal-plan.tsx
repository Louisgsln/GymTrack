import { Page } from '../src/components/ui';
import { ConnectedPlanningView } from '../src/features/planning/ConnectedPlanningView';
export default function MealPlan() {
  return (
    <Page insetTop={false}>
      <ConnectedPlanningView />
    </Page>
  );
}
