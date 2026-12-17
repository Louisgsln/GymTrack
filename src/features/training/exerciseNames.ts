import type { Exercise } from '../../types/entities';
import { machineLabelsFr } from '../../data/machineModels';

export const normalizeExerciseSearch = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');

export function exerciseDisplayName(
  exercise: Pick<Exercise, 'name' | 'aliases' | 'source'>,
  locale: 'fr' | 'en',
) {
  return locale === 'fr' && exercise.source === 'GYMTRACK'
    ? machineLabelsFr[exercise.name] || exercise.aliases?.[0] || exercise.name
    : exercise.name;
}
