import { expect, it } from 'vitest';
import {
  muscles,
  equipment,
  taxonomyValue,
  taxonomyLabel,
  matchesTaxonomy,
} from '../src/features/training/taxonomy';
import {
  parseSecondaryMuscles,
  normalizeMuscle,
} from '../src/features/training/muscles';
import {
  emptyExerciseFilters,
  filterExercises,
} from '../src/features/training/exerciseSearch';
import { setup, exerciseInput } from './helpers/database';

it('covers every contractual muscle and equipment with stable, bilingual identifiers', () => {
  expect(muscles.map((entry) => entry.id)).toEqual(
    'chest upper_chest back lats traps rear_delts front_delts side_delts biceps triceps forearms abs obliques glutes quadriceps hamstrings calves adductors abductors neck lower_back'.split(
      ' ',
    ),
  );
  expect(equipment.map((entry) => entry.id)).toEqual(
    'barbell dumbbell cable machine smith_machine bodyweight assisted kettlebell resistance_band ez_bar trap_bar plate foam_roller medicine_ball exercise_ball sled suspension other'.split(
      ' ',
    ),
  );
  for (const entries of [muscles, equipment]) {
    for (const entry of entries) {
      for (const label of [entry.id, entry.fr, entry.en]) {
        expect(taxonomyValue(entries, ` ${label.toUpperCase()} `)).toBe(
          entry.id,
        );
        expect(matchesTaxonomy(entries, entry.id, label)).toBe(true);
      }
      expect(taxonomyLabel(entries, entry.id, 'fr')).toBe(entry.fr);
      expect(taxonomyLabel(entries, entry.id, 'en')).toBe(entry.en);
    }
  }
});

it('accepts accented names, excludes the primary role and deduplicates translations without losing extensions', () => {
  expect(taxonomyValue(equipment, ' HALTE\u0300RE ')).toBe('dumbbell');
  expect(
    parseSecondaryMuscles(
      'chest; Pectoraux; TRICEPS, Triceps\nFront delts, Deltoïdes antérieurs, Épaules',
      'PECTORAUX',
    ).data,
  ).toEqual(['triceps', 'front_delts', 'épaules']);
  expect(parseSecondaryMuscles('x'.repeat(81), 'chest').success).toBe(false);
  expect(taxonomyValue(muscles, ' Épaules ')).toBe('Épaules');
  expect(taxonomyValue(equipment, ' Mon appareil ')).toBe('Mon appareil');
  expect(taxonomyLabel(muscles, ' CHEST ', 'fr')).toBe(' CHEST ');
  expect(normalizeMuscle(' Pectoraux ')).toBe('pectoraux');
  expect(normalizeMuscle(' CHEST ')).toBe('chest');
});

it('combines bilingual primary/secondary and equipment filters while leaving SQLite records and outbox unchanged', async () => {
  const s = await setup();
  try {
    const canonical = await s.training.createExercise({
      ...exerciseInput,
      primaryMuscle: 'upper_chest',
      secondaryMuscles: ['front_delts'],
      equipment: 'dumbbell',
    });
    const legacy = await s.training.createExercise({
      ...exerciseInput,
      primaryMuscle: 'Haut des pectoraux',
      secondaryMuscles: ['Deltoïdes antérieurs'],
      equipment: 'Haltère',
    });
    const extension = await s.training.createExercise({
      ...exerciseInput,
      primaryMuscle: 'Épaules',
      equipment: 'Appareil personnel',
    });
    const records = await s.repo.list('exercises');
    const queue = await s.db.all('SELECT * FROM sync_queue');
    const filter = (muscle: string, equipment: string) =>
      filterExercises(
        records,
        { ...emptyExerciseFilters, muscle, equipment },
        { favorites: [], recent: {} },
      )
        .map((e) => e.id)
        .sort();
    expect(filter('deltoides anterieurs', 'dumbbell')).toEqual(
      [canonical.id, legacy.id].sort(),
    );
    expect(filter('Upper chest', 'haltere')).toEqual(
      [canonical.id, legacy.id].sort(),
    );
    expect(filter('epaules', 'personnel')).toEqual([extension.id]);
    expect(filter('triceps', 'haltere')).toEqual([]);
    expect(await s.repo.list('exercises')).toEqual(records);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  } finally {
    s.close();
  }
});

it('retains canonical and custom taxonomy values through routine sharing', async () => {
  const s = await setup();
  try {
    const workout = await s.training.start('Taxonomy');
    for (const input of [
      {
        ...exerciseInput,
        primaryMuscle: 'upper_chest',
        secondaryMuscles: ['front_delts'],
        equipment: 'smith_machine',
      },
      {
        ...exerciseInput,
        primaryMuscle: 'Zone personnelle',
        secondaryMuscles: ['Muscle personnel'],
        equipment: 'Appareil personnel',
      },
    ]) {
      const exercise = await s.training.createExercise(input);
      await s.training.addExercise(workout.id, exercise.id);
    }
    await s.training.finish(workout.id);
    const routine = await s.workoutTemplates.saveAsRoutine(
      workout.id,
      'Taxonomy',
    );
    const exported = await s.routineSharing.export(routine.id);
    const imported = await s.routineSharing.import(exported);
    const detail = await s.routines.detail(imported.id);
    expect(
      detail.exercises.map(({ exercise }) => [
        exercise.primaryMuscle,
        exercise.secondaryMuscles,
        exercise.equipment,
      ]),
    ).toEqual([
      ['upper_chest', ['front_delts'], 'smith_machine'],
      ['Zone personnelle', ['Muscle personnel'], 'Appareil personnel'],
    ]);
  } finally {
    s.close();
  }
});
