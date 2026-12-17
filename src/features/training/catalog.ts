import { machineMovements } from '../../data/machineMovements';
import type { Exercise } from '../../types/entities';
import { exerciseCatalogExtended } from '../../data/exerciseCatalogExtended';
import compressedExercises from '../../data/freeExercises.json';
import compressedTranslations from '../../data/exerciseNamesFr.json';
import { decodeDeflatedJson } from '../../utils/compressedData';

interface FreeExerciseRecord {
  id: string;
  name: string;
  primaryMuscle: string;
  secondaryMuscles: string[];
  equipment: string;
  trackingType: string;
  defaultRestSeconds: number;
  instructions: string;
}

let freeExercisesCache: FreeExerciseRecord[] | undefined;
let exerciseNamesFrCache: Readonly<Record<string, string>> | undefined;

function getFreeExercises(): FreeExerciseRecord[] {
  freeExercisesCache ??= decodeDeflatedJson<FreeExerciseRecord[]>(
    compressedExercises.d,
  );
  return freeExercisesCache;
}

function getExerciseNamesFr(): Readonly<Record<string, string>> {
  exerciseNamesFrCache ??= decodeDeflatedJson<Record<string, string>>(
    compressedTranslations.d,
  );
  return exerciseNamesFrCache;
}

// Original GymTrack definitions, authored for this repository. No external dataset or media.
// Names are English; French names and common variants are searchable aliases.
const entries = [
  [
    'Barbell Bench Press',
    ['Développé couché à la barre', 'Bench press'],
    'chest',
    ['triceps', 'front_delts'],
    'barbell',
    'WEIGHT_REPS',
    'Allongez-vous sur un banc, pieds en appui. Abaissez la barre de façon contrôlée puis poussez pour revenir. / Lie on a bench with feet supported. Lower the bar under control, then press it back up.',
  ],
  [
    'Barbell Squat',
    ['Squat à la barre', 'Back squat'],
    'quadriceps',
    ['glutes'],
    'barbell',
    'WEIGHT_REPS',
    'Debout, barre stabilisée sur le haut du dos, fléchissez hanches et genoux puis redressez-vous. / Stand with the bar supported on your upper back. Bend hips and knees, then stand back up.',
  ],
  [
    'Dumbbell Row',
    ['Rowing haltère', 'Tirage haltère'],
    'lats',
    ['biceps', 'rear_delts'],
    'dumbbell',
    'WEIGHT_REPS',
    'Avec un appui stable, tirez l’haltère vers la hanche puis redescendez lentement. / With stable support, pull the dumbbell toward your hip, then lower it slowly.',
  ],
  [
    'Dumbbell Shoulder Press',
    ['Développé épaules haltères', 'Overhead press'],
    'front_delts',
    ['triceps', 'side_delts'],
    'dumbbell',
    'WEIGHT_REPS',
    'Depuis la hauteur des épaules, poussez les haltères vers le haut puis revenez avec contrôle. / Press the dumbbells upward from shoulder height, then return under control.',
  ],
  [
    'Cable Curl',
    ['Curl poulie', 'Flexion des biceps à la poulie'],
    'biceps',
    ['forearms'],
    'cable',
    'WEIGHT_REPS',
    'Gardez les coudes près du corps. Fléchissez les bras pour tirer la poignée puis contrôlez le retour. / Keep elbows near your body. Bend your arms to pull the handle, then control the return.',
  ],
  [
    'Push-up',
    ['Pompes', 'Push up'],
    'chest',
    ['triceps', 'front_delts'],
    'bodyweight',
    'BODYWEIGHT_REPS',
    'En appui sur les mains et les pieds, abaissez le corps puis poussez pour revenir, en gardant le tronc stable. / Supported on hands and feet, lower your body then press back up while keeping your trunk steady.',
  ],
  [
    'Assisted Pull-up',
    ['Tractions assistées', 'Assisted chin-up'],
    'lats',
    ['biceps'],
    'assisted',
    'ASSISTED_BODYWEIGHT',
    'Réglez l’assistance, prenez appui sur la machine et tirez le corps vers les poignées avant de redescendre avec contrôle. Saisissez la charge d’assistance. / Set the assistance, use the machine support and pull toward the handles before lowering under control. Log the assistance weight.',
  ],
  [
    'Dumbbell Static Hold',
    ['Maintien statique haltères', 'Farmer hold'],
    'forearms',
    ['traps'],
    'dumbbell',
    'WEIGHT_DURATION',
    'Debout, tenez les haltères le long du corps pendant la durée choisie, puis reposez-les avec contrôle. Saisissez la charge totale tenue. / Stand holding dumbbells by your sides for the chosen duration, then set them down under control. Log the total weight held.',
  ],
  [
    'Forearm Plank',
    ['Gainage sur les avant-bras', 'Planche'],
    'abs',
    ['obliques'],
    'bodyweight',
    'DURATION',
    'En appui sur les avant-bras et les pieds, maintenez le tronc stable et respirez régulièrement pendant la durée suivie. / Supported on forearms and feet, keep your trunk steady and breathe regularly for the tracked duration.',
  ],
  [
    'Walking Distance',
    ['Distance de marche', 'Marche'],
    'quadriceps',
    ['glutes', 'calves'],
    'bodyweight',
    'DISTANCE',
    'Marchez sur le parcours choisi et enregistrez la distance réellement parcourue. / Walk your chosen route and log the distance actually covered.',
  ],
  [
    'Running',
    ['Course à pied', 'Jogging'],
    'quadriceps',
    ['glutes', 'hamstrings', 'calves'],
    'bodyweight',
    'DISTANCE_DURATION',
    'Courez sur le parcours choisi et enregistrez la distance et la durée réellement réalisées. / Run your chosen route and log the actual distance and duration.',
  ],
] as const;

export type CatalogExerciseDefinition = Omit<
  Exercise,
  'id' | 'ownerId' | 'revision' | 'createdAt' | 'updatedAt'
>;

export const coreExerciseCatalog: CatalogExerciseDefinition[] = entries.map(
  ([
    name,
    aliases,
    primaryMuscle,
    secondaryMuscles,
    equipment,
    trackingType,
    instructions,
  ]): CatalogExerciseDefinition => ({
    name,
    aliases: [...aliases],
    primaryMuscle,
    secondaryMuscles: [...secondaryMuscles],
    equipment,
    trackingType,
    instructions,
    source: 'GYMTRACK',
    defaultRestSeconds: 90,
  }),
);

// Keep this prefix immutable. Both local installation and account migration
// match an existing exercise's UUID by its original position.
export const legacyExerciseCatalog: CatalogExerciseDefinition[] = [
  ...coreExerciseCatalog,
  ...exerciseCatalogExtended.map(
    ({
      name,
      aliases,
      primaryMuscle,
      secondaryMuscles,
      equipment,
      trackingType,
      instructions,
      defaultRestSeconds,
    }): CatalogExerciseDefinition => ({
      name,
      aliases: [...aliases],
      primaryMuscle,
      secondaryMuscles: [...secondaryMuscles],
      equipment,
      trackingType,
      instructions,
      source: 'GYMTRACK',
      defaultRestSeconds,
    }),
  ),
];

// Free Exercise DB (yuhonas, public domain). See scripts/import-exercise-db.mjs
// for the revision, duplicate mapping, equipment and muscle classifications.
const frenchNames: Readonly<Record<string, string>> = getExerciseNamesFr();
export const exerciseCatalog: CatalogExerciseDefinition[] = [
  ...legacyExerciseCatalog,
  ...getFreeExercises().map(({ id, ...entry }): CatalogExerciseDefinition => {
    const frenchName = frenchNames[id];
    return {
      ...entry,
      trackingType: entry.trackingType as Exercise['trackingType'],
      source: 'GYMTRACK',
      aliases: frenchName ? [frenchName] : [],
    };
  }),
  ...machineMovements.map((entry): CatalogExerciseDefinition => ({
    ...entry,
    aliases: [...entry.aliases],
    secondaryMuscles: [...entry.secondaryMuscles],
    source: 'GYMTRACK',
    equipment: 'machine',
    trackingType: 'WEIGHT_REPS',
    defaultRestSeconds: 90,
  })),
];
