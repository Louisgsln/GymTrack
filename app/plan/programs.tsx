import { Page } from '../../src/components/ui';
import { Programs } from '../../src/features/programs/Programs';
import { backFromPlan } from '../../src/features/routines/PlanningHeader';

export default function ProgramsPage() {
  return (
    <Page>
      <Programs onClose={backFromPlan} />
    </Page>
  );
}
