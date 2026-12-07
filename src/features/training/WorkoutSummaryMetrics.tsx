import { Card, Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { fromKg } from './calculations';
import type { workoutSummary } from './summary';
import { muscles, taxonomyLabel } from './taxonomy';

export function WorkoutSummaryMetrics({
  summary,
}: {
  summary: ReturnType<typeof workoutSummary>;
}) {
  const t = useTranslation();
  const unit = usePreferences((s) => s.weightUnit);
  const locale = usePreferences((s) => s.locale);
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  return (
    <Card>
      <Label>{`${t('elapsed')} · ${Math.floor(summary.seconds / 60)}:${String(summary.seconds % 60).padStart(2, '0')}`}</Label>
      <Label>{`${t('completedSets')} · ${summary.completedSets}`}</Label>
      <Label>{`${t('summaryExercises')} · ${summary.exercises}`}</Label>
      <Label>{`${t('volume')} · ${number(fromKg(summary.volumeKg, unit))} ${unit} × ${t('reps')}`}</Label>
      {summary.volumePartial && (
        <Label muted>{t('summaryPartialVolume')}</Label>
      )}
      <Label>{`${t('summaryMuscles')} · ${summary.muscles.map((muscle) => taxonomyLabel(muscles, muscle, locale)).join(', ') || '—'}`}</Label>
      <Label muted>{t('summaryCounting')}</Label>
    </Card>
  );
}
