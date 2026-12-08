import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { setup, exerciseInput } from './helpers/database';
import { installExerciseCatalog } from '../src/services/exerciseCatalog';
import {
  coreExerciseCatalog,
  exerciseCatalog,
} from '../src/features/training/catalog';
import { exerciseCatalogExtended } from '../src/data/exerciseCatalogExtended';
import { exerciseSchema, exerciseTypes } from '../src/types/entities';
import { EntityRepository } from '../src/repositories/entities';
import { parseExerciseAliases } from '../src/features/training/aliases';
import {
  filterExercises,
  emptyExerciseFilters,
} from '../src/features/training/exerciseSearch';
import { muscles, equipment } from '../src/features/training/taxonomy';

it('ships original definitions covering every tracking type, all 19 muscles and 13 equipment types with searchable French aliases', () => {
  expect(coreExerciseCatalog).toHaveLength(11);
  expect(exerciseCatalogExtended.length).toBeGreaterThanOrEqual(100);
  expect(exerciseCatalog).toHaveLength(
    coreExerciseCatalog.length + exerciseCatalogExtended.length,
  );
  // Preserves all 11 historical exercises verbatim at the front of the catalog
  expect(exerciseCatalog.slice(0, 11)).toEqual(coreExerciseCatalog);
  expect(new Set(exerciseCatalog.map((e) => e.name)).size).toBe(
    exerciseCatalog.length,
  );
  expect(new Set(exerciseCatalogExtended.map((e) => e.id)).size).toBe(
    exerciseCatalogExtended.length,
  );
  expect(new Set(exerciseCatalog.map((e) => e.trackingType))).toEqual(
    new Set(exerciseTypes),
  );
  expect(new Set(exerciseCatalog.map((e) => e.primaryMuscle))).toEqual(
    new Set(muscles.map((m) => m.id)),
  );
  expect(new Set(exerciseCatalog.map((e) => e.equipment))).toEqual(
    new Set(equipment.map((e) => e.id)),
  );
  for (const entry of exerciseCatalog) {
    expect(entry.source).toBe('GYMTRACK');
    expect(entry.aliases?.length).toBeGreaterThan(0);
    expect(entry.instructions).toContain(' / ');
    expect(entry.secondaryMuscles).not.toContain(entry.primaryMuscle);
    for (const id of [entry.primaryMuscle, ...entry.secondaryMuscles])
      expect(muscles.some((m) => m.id === id)).toBe(true);
    expect(equipment.some((e) => e.id === entry.equipment)).toBe(true);
  }
});

it('installs atomically once per owner, survives reopen and preserves existing same-name exercises and history', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'gymtrack-catalog-'));
  const path = join(directory, 'data.db');
  const owner = randomUUID();
  let s = await setup(path, owner);
  try {
    const custom = await s.training.createExercise({
      ...exerciseInput,
      name: 'Barbell Bench Press',
    });
    const workout = await s.training.start('Existing session');
    await s.training.addExercise(workout.id, custom.id);
    const before = await s.training.state();
    const [ids, again] = await Promise.all([
      installExerciseCatalog(s.repo),
      installExerciseCatalog(s.repo),
    ]);
    expect(ids).toEqual(again);
    expect(await s.repo.list('exercises')).toHaveLength(
      exerciseCatalog.length + 1,
    );
    expect(await s.repo.get('exercises', custom.id)).toEqual(custom);
    expect((await s.training.state()).sets).toEqual(before.sets);
    const queue = await s.db.all('SELECT * FROM sync_queue');
    s.close();
    s = await setup(path, owner);
    expect(await installExerciseCatalog(s.repo)).toEqual(ids);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    const other = new EntityRepository(s.db, randomUUID(), s.repo.runtime);
    const otherIds = await installExerciseCatalog(other);
    expect(otherIds.some((id) => ids.includes(id))).toBe(false);
    expect(await other.list('exercises')).toHaveLength(exerciseCatalog.length);
    expect(await s.repo.list('exercises')).toHaveLength(
      exerciseCatalog.length + 1,
    );
  } finally {
    s.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('rolls back every definition and outbox operation when the installation receipt fails, then retries', async () => {
  const s = await setup();
  try {
    await s.db.exec(
      "CREATE TRIGGER reject_catalog BEFORE INSERT ON local_settings WHEN NEW.key LIKE 'exercise_catalog:%' BEGIN SELECT RAISE(ABORT,'DISK_FULL'); END;",
    );
    await expect(installExerciseCatalog(s.repo)).rejects.toThrow('DISK_FULL');
    expect(await s.repo.list('exercises')).toEqual([]);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual([]);
    await s.db.exec('DROP TRIGGER reject_catalog');
    expect(await installExerciseCatalog(s.repo)).toHaveLength(
      exerciseCatalog.length,
    );
  } finally {
    s.close();
  }
});

it('does not overwrite a corrupted installation receipt or silently reinstall duplicates', async () => {
  const s = await setup();
  try {
    const key = `exercise_catalog:${s.ownerId}:v1`;
    await s.db.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
      key,
      '{broken',
    ]);
    await expect(installExerciseCatalog(s.repo)).rejects.toThrow();
    expect(await s.repo.list('exercises')).toEqual([]);
    expect(
      await s.db.first('SELECT value FROM local_settings WHERE key=?', [key]),
    ).toEqual({ value: '{broken' });
  } finally {
    s.close();
  }
});

it('seamlessly upgrades an existing 11-exercise v1 receipt to the full expanded catalog without duplicating or losing history', async () => {
  const s = await setup();
  try {
    const key = `exercise_catalog:${s.ownerId}:v1`;
    const legacyIds = await s.db.transaction(async (tx) => {
      const ids: string[] = [];
      for (const entry of coreExerciseCatalog) {
        const saved = await s.repo.save(
          'exercises',
          {
            ...s.repo.base(),
            ...entry,
          },
          tx,
        );
        ids.push(saved.id);
      }
      await tx.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
        key,
        JSON.stringify(ids),
      ]);
      return ids;
    });

    const upgradedIds = await installExerciseCatalog(s.repo);
    expect(upgradedIds).toHaveLength(exerciseCatalog.length);
    expect(upgradedIds.slice(0, coreExerciseCatalog.length)).toEqual(legacyIds);
    expect(await s.repo.list('exercises')).toHaveLength(exerciseCatalog.length);
    // Second run is a pure no-op
    expect(await installExerciseCatalog(s.repo)).toEqual(upgradedIds);
    expect(await s.repo.list('exercises')).toHaveLength(exerciseCatalog.length);
  } finally {
    s.close();
  }
});

it('normalizes aliases, drops duplicate/name equivalents and rejects count, type and length violations', () => {
  expect(
    parseExerciseAliases(
      'developpe; Développé; Bench press\nBP, bp',
      'Bench Press',
    ).data,
  ).toEqual(['developpe', 'BP']);
  expect(parseExerciseAliases('x'.repeat(121), 'Press').success).toBe(false);
  expect(
    parseExerciseAliases(
      Array.from({ length: 21 }, (_, i) => `Alias${i}`).join(','),
      'Press',
    ).success,
  ).toBe(false);
  for (const invalid of [null, [1], [''], ['x'.repeat(121)]])
    expect(exerciseSchema.shape.aliases.safeParse(invalid).success).toBe(false);
  expect(exerciseSchema.shape.source.safeParse('UNKNOWN').success).toBe(false);
});

it('finds catalog entries through aliases and combines custom/source, muscle, equipment and type filters', async () => {
  const s = await setup();
  try {
    await installExerciseCatalog(s.repo);
    const custom = await s.training.createExercise({
      ...exerciseInput,
      aliases: ['Développé personnel'],
      source: 'CUSTOM',
    });
    const records = await s.repo.list('exercises');
    const state = { favorites: [], recent: {} };
    const filters = {
      ...emptyExerciseFilters,
      search: 'developpe',
      muscle: 'triceps',
      equipment: 'barbell',
      trackingType: 'WEIGHT_REPS' as const,
    };
    const matchedNames = filterExercises(records, filters, state).map(
      (e) => e.name,
    );
    expect(matchedNames).toContain('Barbell Bench Press');
    expect(matchedNames).toContain(custom.name);
    expect(
      filterExercises(records, { ...filters, custom: true }, state).map(
        (e) => e.id,
      ),
    ).toEqual([custom.id]);
  } finally {
    s.close();
  }
});

it('uses catalog exercises in workouts/routines and preserves aliases in v3 imports with explicit imported provenance', async () => {
  const s = await setup();
  try {
    const ids = await installExerciseCatalog(s.repo);
    const workout = await s.training.start('Catalog workout');
    await s.training.addExercise(workout.id, ids[0]!);
    await s.training.finish(workout.id);
    const routine = await s.workoutTemplates.saveAsRoutine(
      workout.id,
      'Catalog routine',
    );
    const text = await s.routineSharing.export(routine.id);
    expect(JSON.parse(text).version).toBe(3);
    const imported = await s.routineSharing.import(text);
    const exercise = (await s.routines.detail(imported.id)).exercises[0]!
      .exercise;
    expect(exercise.aliases).toEqual(exerciseCatalog[0]!.aliases);
    expect(exercise.source).toBe('IMPORTED');
    expect(exercise.id).not.toBe(ids[0]);
    for (const version of [1, 2]) {
      const legacy = JSON.parse(text);
      legacy.version = version;
      if (version === 1) delete legacy.groups;
      delete legacy.exercises[0].definition.aliases;
      delete legacy.exercises[0].definition.source;
      expect(s.routineSharing.preview(JSON.stringify(legacy)).version).toBe(
        version,
      );
      const copy = await s.routineSharing.import(JSON.stringify(legacy));
      expect(
        (await s.routines.detail(copy.id)).exercises[0]!.exercise.source,
      ).toBe('IMPORTED');
    }
    const wrongVersion = JSON.parse(text);
    wrongVersion.version = 2;
    expect(() =>
      s.routineSharing.preview(JSON.stringify(wrongVersion)),
    ).toThrow();
  } finally {
    s.close();
  }
});
