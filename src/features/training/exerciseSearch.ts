import {
  muscles,
  equipment,
  taxonomyEntry,
  type TaxonomyEntry,
} from './taxonomy';
import type { Exercise } from '../../types/entities';
import { exerciseClips } from '../../data/exerciseClips';
import {
  machineLabelsFr,
  modelSearchNames,
  modelsFor,
  type MachineBrand,
} from '../../data/machineModels';

export function exerciseDemo(exercise: Pick<Exercise, 'source' | 'name'>) {
  if (exercise.source !== 'GYMTRACK') return;
  return exerciseClips.get(exercise.name);
}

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

export type ExerciseFilters = {
  search: string;
  muscle: string;
  equipment: string;
  machineBrand?: MachineBrand | 'all' | '';
  favorites: boolean;
  recent: boolean;
  custom: boolean;
  trackingType: Exercise['trackingType'] | '';
};
export const emptyExerciseFilters: ExerciseFilters = {
  search: '',
  muscle: '',
  equipment: '',
  machineBrand: '',
  favorites: false,
  recent: false,
  custom: false,
  trackingType: '',
};

const commonLifts = new Map(
  [
    'Barbell Bench Press',
    'Barbell Squat',
    'Dumbbell Row',
    'Barbell Hip Thrust',
    'Dumbbell Shoulder Press',
    'Conventional Barbell Deadlift',
    'Cable Curl',
    'Pull-up',
    '45-Degree Leg Press',
    'Push-Up',
  ].map((name, index) => [name, index]),
);

function terms(value: string) {
  return normalizeExerciseSearch(value)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// Treat e.g. IL-IP, IL IP and ILIP as one code, never as two fragments
// matching unrelated words in a muscle or exercise name.
function referenceTerms(value: string) {
  return terms(value)
    .replace(/\bil\s+(hr|ip|pd|wc)\b/g, 'il$1')
    .replace(/\bpl\s+gld\b/g, 'plgld');
}

function machineTerms(value: string) {
  return referenceTerms(value)
    .replace(/\bgym\s*80\b/g, 'gym80')
    .replace(/\btech?ny?o?\s*gym\b/g, 'technogym')
    .replace(/\bhammer\s*streng(?:th|ht)\b/g, 'hammerstrength')
    .replace(/\b(?:fp|fitness\s*park)\b/g, 'fitnesspark')
    .replace(/\biso\s*lateral\b/g, 'isolateral');
}

function labelIndex(entries: readonly TaxonomyEntry[]) {
  const canonical = new Map(
    entries.map(({ id, fr, en }) => [id, terms([id, fr, en].join(' '))]),
  );
  return (value: string) => {
    const labels = canonical.get(value);
    if (labels) return labels;
    // Older personal exercises can contain a French or English label in place of the ID.
    const entry = taxonomyEntry(entries, value);
    return entry ? canonical.get(entry.id)! : terms(value);
  };
}

const muscleTerms = labelIndex(muscles);
const equipmentTerms = labelIndex(equipment);

export function buildExerciseIndex(exercises: Exercise[], locale: 'fr' | 'en') {
  return exercises.map((exercise) => {
    const names = [exercise.name, ...(exercise.aliases ?? [])].map(terms);
    const display = terms(exerciseDisplayName(exercise, 'fr'));
    if (!names.includes(display)) names.push(display);
    const muscleLabels = [
      exercise.primaryMuscle,
      ...exercise.secondaryMuscles,
    ].map(muscleTerms);
    const equipmentLabels = equipmentTerms(exercise.equipment);
    const clip = exerciseDemo(exercise);
    const models = modelsFor(exercise).map(({ brand, model }) => ({
      brand,
      model,
      terms: machineTerms(
        `Fitness Park ${brand} ${model} ${modelSearchNames(model)}`,
      ),
    }));
    const searchText = [
      ...names,
      ...muscleLabels,
      equipmentLabels,
      clip ? '3d ' + clip.provider.toLowerCase() : '',
    ].join(' ');
    const priority =
      exercise.source === 'GYMTRACK'
        ? (commonLifts.get(exercise.name) ?? 100)
        : 100;
    return {
      exercise,
      names,
      models,
      muscleLabels,
      equipmentLabels,
      searchText,
      priority,
      sortName: terms(exerciseDisplayName(exercise, locale)),
    };
  });
}

export function matchExerciseIndex(
  index: ReturnType<typeof buildExerciseIndex>,
  filters: ExerciseFilters,
  state: { favorites: string[]; recent: Record<string, string> },
) {
  const favorites = new Set(state.favorites);
  const query = referenceTerms(filters.search);
  const words = query.split(' ').filter(Boolean);
  const productWords = machineTerms(query).split(' ').filter(Boolean);
  const muscle = terms(filters.muscle);
  const gear = terms(filters.equipment);
  return index
    .filter(
      ({ exercise: e, muscleLabels, equipmentLabels }) =>
        (!filters.favorites || favorites.has(e.id)) &&
        (!filters.recent || !!state.recent[e.id]) &&
        (!filters.custom || e.source !== 'GYMTRACK') &&
        (!filters.trackingType || e.trackingType === filters.trackingType) &&
        (!gear || equipmentLabels.includes(gear)) &&
        (!muscle || muscleLabels.some((m) => m.includes(muscle))),
    )
    .flatMap((row) => {
      // All product-specific tokens must match the SAME model. A label shared
      // by two brands must not combine one brand's name with another's code.
      const missing = words.every((w) => row.searchText.includes(w))
        ? []
        : productWords.filter((w) => !row.searchText.includes(w));
      const brand = filters.machineBrand;
      const models = row.models.filter(
        (m) =>
          (!brand || brand === 'all' || brand === m.brand) &&
          missing.every((w) => m.terms.includes(w)),
      );
      if ((brand || missing.length) && !models.length) return [];
      // When a name is also an exercise alias (Glute Drive), show the exact
      // product. Different models of the same movement still share one row.
      const direct = query
        ? models.filter((m) => productWords.every((w) => m.terms.includes(w)))
        : [];
      const matches = direct.length
        ? direct
        : brand || missing.length
          ? models
          : [];
      const first = matches[0];
      const model =
        first && matches.every((m) => m.brand === first.brand)
          ? {
              brand: first.brand,
              model: matches.map((m) => m.model).join('\n'),
            }
          : undefined;
      const rank = !query
        ? 0
        : row.names.includes(query)
          ? 0
          : row.names.some((n) => n.startsWith(query))
            ? 1
            : row.names.some((n) => n.includes(query))
              ? 2
              : row.names.some((n) => words.every((w) => n.includes(w)))
                ? 3
                : 4;
      return [{ row, rank, model }];
    })
    .sort(
      ({ row: a, rank: ar }, { row: b, rank: br }) =>
        (filters.recent
          ? (state.recent[b.exercise.id] ?? '').localeCompare(
              state.recent[a.exercise.id] ?? '',
            )
          : 0) ||
        ar - br ||
        a.priority - b.priority ||
        a.sortName.localeCompare(b.sortName) ||
        a.exercise.id.localeCompare(b.exercise.id),
    )
    .map(({ row, model }) => ({ exercise: row.exercise, model }));
}

export function searchExerciseIndex(
  ...params: Parameters<typeof matchExerciseIndex>
) {
  return matchExerciseIndex(...params).map(({ exercise }) => exercise);
}

export function filterExercises(
  exercises: Exercise[],
  filters: ExerciseFilters,
  state: { favorites: string[]; recent: Record<string, string> },
) {
  return searchExerciseIndex(
    buildExerciseIndex(exercises, 'en'),
    filters,
    state,
  );
}
