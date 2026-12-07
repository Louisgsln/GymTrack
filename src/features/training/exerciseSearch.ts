import { muscles, equipment, matchesTaxonomy } from './taxonomy';
import type { Exercise } from '../../types/entities';

export const normalizeExerciseSearch = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
export type ExerciseFilters = {
  search: string;
  muscle: string;
  equipment: string;
  favorites: boolean;
  recent: boolean;
  custom: boolean;
  trackingType: Exercise['trackingType'] | '';
};
export const emptyExerciseFilters: ExerciseFilters = {
  search: '',
  muscle: '',
  equipment: '',
  favorites: false,
  recent: false,
  custom: false,
  trackingType: '',
};
export function filterExercises(
  exercises: Exercise[],
  filters: ExerciseFilters,
  state: {
    favorites: string[];
    recent: Record<string, string>;
  },
) {
  const favorites = new Set(state.favorites);
  const match = (value: string, query: string) =>
    normalizeExerciseSearch(value).includes(normalizeExerciseSearch(query));
  return exercises
    .filter(
      (e) =>
        [e.name, ...(e.aliases ?? [])].some((name) =>
          match(name, filters.search),
        ) &&
        [e.primaryMuscle, ...e.secondaryMuscles].some((m) =>
          matchesTaxonomy(muscles, m, filters.muscle),
        ) &&
        matchesTaxonomy(equipment, e.equipment, filters.equipment) &&
        (!filters.favorites || favorites.has(e.id)) &&
        (!filters.recent || !!state.recent[e.id]) &&
        (!filters.custom || e.source !== 'GYMTRACK') &&
        (!filters.trackingType || e.trackingType === filters.trackingType),
    )
    .sort(
      (a, b) =>
        (filters.recent
          ? (state.recent[b.id] ?? '').localeCompare(state.recent[a.id] ?? '')
          : 0) ||
        normalizeExerciseSearch(a.name).localeCompare(
          normalizeExerciseSearch(b.name),
        ) ||
        a.id.localeCompare(b.id),
    );
}
