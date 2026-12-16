import { useLocalSearchParams } from 'expo-router';
import { Page } from '../../src/components/ui';
import { Programs } from '../../src/features/programs/Programs';
import { backFromPlan } from '../../src/features/routines/PlanningHeader';

export default function ProgramsPage() {
  const { weekday } = useLocalSearchParams<{ weekday?: string }>();
  const day =
    typeof weekday === 'string' && /^[1-7]$/.test(weekday)
      ? Number(weekday)
      : undefined;
  return (
    <Page>
      <Programs onClose={backFromPlan} initialDay={day} />
    </Page>
  );
}
