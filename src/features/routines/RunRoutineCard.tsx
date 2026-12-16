import { usePreferences } from '../../store/preferences';
import { RunningArt } from '../running/RunningArt';
import { planSummary, type RunTemplate } from '../running/runPlan';
import type { RunUnit } from '../running/runStats';
import { SessionCard, type SessionCardProps } from './SessionCard';

export function RunRoutineCard({
  template,
  unit,
  onPlan,
  ...card
}: SessionCardProps & {
  template: RunTemplate;
  unit: RunUnit;
  onPlan(): void;
}) {
  const locale = usePreferences((s) => s.locale);
  return (
    <SessionCard
      {...card}
      cardId={`routine-card-run-${template.id}`}
      title={template.title}
      caption={planSummary(template, unit, locale)}
      artwork={() => <RunningArt />}
      buttons={{
        edit: `routine-run-${template.id}`,
        options: `routine-run-options-${template.id}`,
        action: `routine-run-week-${template.id}`,
      }}
      action={{
        icon: 'calendar-days',
        label: locale === 'fr' ? 'Planifier cette sortie' : 'Schedule this run',
        onPress: onPlan,
      }}
    />
  );
}
