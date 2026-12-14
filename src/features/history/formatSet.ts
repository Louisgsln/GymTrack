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
  return formatSetDetails(set, tracking, locale, unit, includeLoads).full;
}

export function formatSetDetails(
  set: WorkoutSet,
  tracking: Exercise['trackingType'],
  locale: 'fr' | 'en',
  unit: 'kg' | 'lb',
  includeLoads = true,
) {
  const messages = locale === 'fr' ? fr : en;
  const number = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
  const measurements = trackingFields(tracking).flatMap((field) => {
    if (field === 'weightKg') {
      if (!includeLoads) return [];
      const prefix =
        tracking === 'ASSISTED_BODYWEIGHT' ? messages.assistance + ' ' : '';
      const weight = prefix + number(fromKg(set.weightKg, unit)) + ' ' + unit;
      return [{ full: weight, short: weight }];
    }
    if (field === 'reps') {
      const reps = `${set.reps} ${messages.reps}`;
      return [{ full: reps, short: reps.toLowerCase() }];
    }
    if (field !== 'durationSeconds' && field !== 'distanceMeters') return [];
    const duration = field === 'durationSeconds';
    const value = set[field] === null ? '—' : number(set[field]);
    const label = duration ? messages.durationSeconds : messages.distanceMeters;
    return [
      { full: label + ' : ' + value, short: value + (duration ? ' s' : ' m') },
    ];
  });
  const effort = [];
  if (set.rpe !== null) effort.push(`RPE ${number(set.rpe)}`);
  if (set.rir !== null) effort.push(`RIR ${set.rir}`);
  return {
    full: [...measurements.map((m) => m.full), ...effort].join(' · '),
    short: measurements
      .map((m) => m.short)
      .join(tracking === 'WEIGHT_REPS' ? ' × ' : ' · '),
    effort: effort.join(' · '),
  };
}
