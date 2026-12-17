import { memo } from 'react';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import type { RoutineSummary } from '../../repositories/routines';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import type { Exercise, Routine } from '../../types/entities';
import { ExercisePhoto } from '../training/ExercisePhoto';
import { PlannerArt } from './PlannerArt';
import { SessionCard, type SessionCardProps } from './SessionCard';

function summaryText(summary: RoutineSummary, fr: boolean) {
  const count = summary.exerciseIds.length;
  const sets = summary.setCount;
  if (!count) return fr ? 'Ajouter des exercices' : 'Add exercises';
  return fr
    ? `${count} exercice${count > 1 ? 's' : ''} · ${sets} série${sets > 1 ? 's' : ''}`
    : `${count} exercise${count === 1 ? '' : 's'} · ${sets} set${sets === 1 ? '' : 's'}`;
}

function formatEstimate(seconds: number, french: boolean) {
  const minutes = Math.round(seconds / 60);
  if (Math.round(seconds) < 60) return `${Math.max(1, Math.round(seconds))} s`;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (minutes % 60 === 0) return `${hours} h`;
  const remainder = String(minutes % 60).padStart(2, '0');
  return french ? `${hours} h ${remainder}` : `${hours}h ${remainder}m`;
}

export const RoutineCard = memo(function RoutineCard({
  routine,
  summary,
  cover,
  canStart,
  onStart,
  ...card
}: SessionCardProps & {
  routine: Routine;
  summary?: RoutineSummary;
  cover?: Exercise;
  canStart: boolean;
  onStart(): void;
}) {
  const t = useTranslation();
  const c = useTheme();
  const french = usePreferences((s) => s.locale) === 'fr';
  const empty = summary?.exerciseIds.length === 0;
  const duration = summary?.estimatedSeconds
    ? formatEstimate(summary.estimatedSeconds, french)
    : undefined;
  return (
    <SessionCard
      {...card}
      cardId={`routine-card-${routine.id}`}
      title={routine.name}
      caption={summary && summaryText(summary, french)}
      duration={duration}
      estimate={
        duration &&
        (french ? `Durée estimée ${duration}` : `Estimated time ${duration}`)
      }
      notes={routine.notes}
      photo={!!cover}
      artwork={(size) =>
        cover ? (
          <ExercisePhoto exercise={cover} size={size} showBadge={false} />
        ) : empty ? (
          <PlannerArt size={size} />
        ) : (
          <Icon name="dumbbell" color={c.accent} size={23} />
        )
      }
      action={{
        icon: empty ? 'plus' : 'play',
        label: empty ? t('addExercise') : t('startRoutine'),
        disabled: !empty && !canStart,
        onPress: empty ? card.onEdit : onStart,
      }}
    />
  );
});
