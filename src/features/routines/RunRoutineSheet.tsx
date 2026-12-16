import { RunDetail } from '../running/RunDetail';
import { RunEditor } from '../running/RunEditor';
import { RunWeekPicker } from '../running/RunWeekPicker';
import type { Locale, RunTemplate } from '../running/runPlan';
import type { RunUnit } from '../running/runStats';
import type { useRunSessions } from '../running/useRuns';

export type RunRoutinePanel =
  | { kind: 'edit'; template?: RunTemplate }
  | { kind: 'week' | 'options'; template: RunTemplate };

export function RunRoutineSheet({
  panel,
  planning,
  locale,
  unit,
  today,
  onChange,
  onCreated,
}: {
  panel: RunRoutinePanel;
  planning: ReturnType<typeof useRunSessions>;
  locale: Locale;
  unit: RunUnit;
  today: string;
  onChange: (panel: RunRoutinePanel | null) => void;
  onCreated: (template: RunTemplate) => void;
}) {
  const { schedule, strength, days, save, assign } = planning;
  const close = () => onChange(null);
  if (!schedule.data) return null;
  if (panel.kind === 'edit') {
    const item = panel.template;
    return (
      <RunEditor
        locale={locale}
        unit={unit}
        today={today}
        schedule={schedule.data}
        strength={strength}
        draft={{ template: true, date: today, id: item?.id, workout: item }}
        onSave={async (change) => {
          const created = await save(change);
          if (created) onCreated(created);
        }}
        onClose={close}
      />
    );
  }
  const { template } = panel;
  if (panel.kind === 'week') {
    return (
      <RunWeekPicker
        locale={locale}
        unit={unit}
        days={days}
        template={template}
        onAssign={assign}
        onClose={close}
      />
    );
  }
  return (
    <RunDetail
      item={template}
      locale={locale}
      unit={unit}
      today={today}
      onClose={close}
      onEdit={() => onChange({ kind: 'edit', template })}
      onCopy={() => onChange({ kind: 'week', template })}
      onRemove={async () => {
        await save({ action: 'removeTemplate', id: template.id });
        close();
      }}
    />
  );
}
