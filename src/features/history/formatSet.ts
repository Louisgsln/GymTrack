import type { Exercise, WorkoutSet } from '../../types/entities';
import { fr, en, type MessageKey } from '../../i18n/messages';
import { fromKg } from '../training/calculations';
import { trackingFields } from '../training/setInput';

export const setTypeLabels: Record<WorkoutSet['type'], MessageKey> = {
  NORMAL: 'normal',
  WARMUP: 'warmup',
  DROP_SET: 'drop',
  FAILURE: 'failure',
  AMRAP: 'amrap',
  BACKOFF: 'backoff',
  MYO_REP: 'myoRep',
  CUSTOM: 'customSet',
};
export function formatSetValues(
  set: WorkoutSet,
  tracking: Exercise['trackingType'],
  locale: 'fr' | 'en',
  unit: 'kg' | 'lb',
  includeLoads = true,
) {
  const messages = locale === 'fr' ? fr : en;
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const values = trackingFields(tracking).flatMap((field): string[] => {
    if (field === 'weightKg')
      return includeLoads
        ? [
            `${tracking === 'ASSISTED_BODYWEIGHT' ? `${messages.assistance} ` : ''}${number(fromKg(set.weightKg, unit))} ${unit}`,
          ]
        : [];
    if (field === 'reps') return [`${set.reps} ${messages.reps}`];
    if (field === 'durationSeconds')
      return [
        `${messages.durationSeconds} : ${set.durationSeconds === null ? '—' : number(set.durationSeconds)}`,
      ];
    if (field === 'distanceMeters')
      return [
        `${messages.distanceMeters} : ${set.distanceMeters === null ? '—' : number(set.distanceMeters)}`,
      ];
    return [];
  });
  if (set.rpe !== null) values.push(`RPE ${number(set.rpe)}`);
  if (set.rir !== null) values.push(`RIR ${set.rir}`);
  return values.join(' · ');
}
