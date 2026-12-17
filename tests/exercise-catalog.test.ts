import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { setup, exerciseInput } from './helpers/database';
import {
  canonicalExerciseCatalogKey,
  deterministicExerciseId,
  installExerciseCatalog,
} from '../src/services/exerciseCatalog';
import {
  coreExerciseCatalog,
  legacyExerciseCatalog,
  exerciseCatalog,
} from '../src/features/training/catalog';
import { machineMovements } from '../src/data/machineMovements';
import {
  machineBrands,
  machineModels,
  modelsFor,
} from '../src/data/machineModels';
import compressedFreeExercises from '../src/data/freeExercises.json';
import { exercisePhotoIds } from '../src/data/exercisePhotoIds';
import compressedFrenchCues from '../src/data/exerciseCuesFr.json';
import { decodeDeflatedJson } from '../src/utils/compressedData';
import anatomy from '../src/features/statistics/anatomy.json';
import { exerciseCatalogExtended } from '../src/data/exerciseCatalogExtended';
import { exerciseSchema, exerciseTypes } from '../src/types/entities';
import { EntityRepository } from '../src/repositories/entities';
import { parseExerciseAliases } from '../src/features/training/aliases';
import {
  filterExercises,
  exerciseDemo,
  exerciseDisplayName,
  emptyExerciseFilters,
} from '../src/features/training/exerciseSearch';
import { muscles, equipment } from '../src/features/training/taxonomy';

const freeExercises = decodeDeflatedJson<{ id: string; name: string }[]>(
  compressedFreeExercises.d,
);
const frenchCues = decodeDeflatedJson<Record<string, string>>(
  compressedFrenchCues.d,
);

it('preserves the original bilingual definitions and covers every tracking type, muscle and equipment tag', () => {
  expect(coreExerciseCatalog).toHaveLength(11);
  expect(exerciseCatalogExtended.length).toBeGreaterThanOrEqual(100);
  expect(legacyExerciseCatalog).toHaveLength(
    coreExerciseCatalog.length + exerciseCatalogExtended.length,
  );
  expect(exerciseCatalog).toHaveLength(
    legacyExerciseCatalog.length +
      freeExercises.length +
      machineMovements.length,
  );
  for (const entry of legacyExerciseCatalog)
    expect(entry.instructions).toContain(' / ');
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
    expect(entry.instructions.trim().length).toBeGreaterThan(0);
    expect(entry.secondaryMuscles).not.toContain(entry.primaryMuscle);
    for (const id of [entry.primaryMuscle, ...entry.secondaryMuscles])
      expect(muscles.some((m) => m.id === id)).toBe(true);
    expect(equipment.some((e) => e.id === entry.equipment)).toBe(true);
  }
});

it('retains French cues and 3D Cime previews across the exercise catalog', () => {
  const cues: Record<string, string> = frenchCues;
  for (const { name } of freeExercises)
    expect(cues[name]?.length).toBeGreaterThan(15);
  const illustratedMuscles = new Set(
    [...anatomy.front.muscles, ...anatomy.back.muscles].map((m) => m.id),
  );
  for (const exercise of exerciseCatalog) {
    const id = exercisePhotoIds[exercise.name];
    if (machineMovements.some((m) => m.name === exercise.name)) {
      expect(id).toBeUndefined();
      expect(exerciseDemo(exercise)?.thumbnail, exercise.name).toBeTruthy();
      continue;
    }
    if (!id) {
      expect(
        illustratedMuscles.has(exercise.primaryMuscle),
        exercise.name,
      ).toBe(true);
      continue;
    }
    expect(exerciseDemo(exercise)?.thumbnail, exercise.name).toBeTruthy();
  }
});

it('keeps stable positions across catalogue upgrades and assigns only matched photo pairs', () => {
  const namesHash = (from: number, to: number) =>
    createHash('sha256')
      .update(
        exerciseCatalog
          .slice(from, to)
          .map((e) => e.name)
          .join('\n'),
      )
      .digest('hex');
  // Receipt positions determine local UUIDs. Future imports append after these snapshots.
  expect(namesHash(0, 165)).toBe(
    '0c682a7031c2d1050aaaf6584e0f4470a8a01086ab96b0b7ab2e7f4381474e62',
  );
  expect(namesHash(165, 907)).toBe(
    'a80f03eaa34ec14b3410be678eddb370190784d25a7f794e813cad933341704b',
  );
  expect(namesHash(907, 919)).toBe(
    '188f6e789bbbe0485efc9708810d21fa2b5f4f4c35034952aa6d067d8c5e0b03',
  );
  expect(namesHash(919, 924)).toBe(
    '63a9fd8eebd9b10ed9f44c3a26cfeeb04392a37a9e97946d1278bd88c35d210e',
  );
  const names = new Set(exerciseCatalog.map((e) => e.name));
  expect(Object.keys(exercisePhotoIds).length).toBeGreaterThanOrEqual(861);
  expect(new Set(Object.values(exercisePhotoIds)).size).toBe(
    Object.keys(exercisePhotoIds).length,
  );
  for (const name of Object.keys(exercisePhotoIds))
    expect(names.has(name)).toBe(true);
  for (const { name, id } of freeExercises)
    expect(exercisePhotoIds[name]).toBe(id);
  expect(exercisePhotoIds['Barbell Bench Press']).toBe(
    'Barbell_Bench_Press_-_Medium_Grip',
  );
  expect(exercisePhotoIds['Bicycle Crunch']).toBe('Air_Bike');
  expect(exercisePhotoIds['Air Bike Sprint']).toBeUndefined();
  expect(names.has('Barbell Bench Press - Medium Grip')).toBe(false);
  expect(
    exerciseCatalog.find((e) => e.name === '3/4 Sit-Up')?.aliases?.[0],
  ).toMatch(/buste|relevé|sit.up|redressement/i);
});

it('links commercial references to one movement without cross-brand matches or custom exercise leakage', async () => {
  const s = await setup();
  try {
    await installExerciseCatalog(s.repo);
    const custom = await s.training.createExercise({
      ...exerciseInput,
      name: 'Machine Hip Thrust',
    });
    const records = await s.repo.list('exercises');
    const state = { favorites: [], recent: {} };
    const find = (search: string) =>
      filterExercises(records, { ...emptyExerciseFilters, search }, state);
    const references = new Set<string>();
    const movementNames = Object.keys(machineModels);
    expect(modelsFor(custom)).toEqual([]);
    const labels = records
      .filter((e) => e.source === 'GYMTRACK')
      .map((e) => exerciseDisplayName(e, 'fr'));
    expect(new Set(labels).size).toBe(exerciseCatalog.length);
    const key = (s: string) =>
      s
        .normalize('NFD')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '');
    const existing = new Set(
      exerciseCatalog
        .slice(0, 907)
        .flatMap((e) => [e.name, ...(e.aliases ?? [])].map(key)),
    );
    for (const movement of machineMovements) {
      const names = [movement.name, ...movement.aliases].map(key);
      for (const name of names) expect(existing.has(name), name).toBe(false);
      names.forEach((name) => existing.add(name));
    }
    const tagged = find('fitness park');
    expect(tagged.map((e) => e.name).sort()).toEqual(movementNames.sort());
    expect(find('FP').map((e) => e.id)).toEqual(tagged.map((e) => e.id));
    expect(new Set(tagged.map((e) => e.aliases?.[0])).size).toBe(tagged.length);
    for (const entry of tagged) {
      expect(entry.equipment).toBe('machine');
      for (const { brand, model } of modelsFor(entry)) {
        const key = brand + ' ' + model;
        expect(references.has(key), key).toBe(false);
        references.add(key);
      }
    }
    expect(tagged).toHaveLength(45);
    expect(references.size).toBe(101);
    for (const brand of machineBrands) {
      const expected = tagged
        .filter((e) => machineModels[e.name]?.[brand])
        .map((e) => e.id)
        .sort();
      expect(
        find(brand)
          .map((e) => e.id)
          .sort(),
      ).toEqual(expected);
      expect(
        filterExercises(
          records,
          { ...emptyExerciseFilters, machineBrand: brand },
          state,
        )
          .map((e) => e.id)
          .sort(),
      ).toEqual(expected);
    }
    for (const entry of machineMovements)
      expect(machineModels[entry.name]).toBeDefined();
    for (const [query, name] of [
      ['gym 80 4353n', 'Pendulum Squat'],
      ['TechnyGym MG80', 'Machine Hip Thrust'],
      ['fitness park belt squat', 'Belt Squat'],
      ['hammerstrength low row', 'Leverage Low Row'],
      ['hammer strength iso-lateral high row', 'Leverage High Row'],
      ['hammer strength pullover', 'Machine Pullover'],
      ['gym80 booty booster', 'Machine Hip Thrust'],
      ['techno gym rear kick', 'Standing Glute Kickback Machine'],
      ['gym80 3001', 'Seated Leg Extension'],
      ['3d technogym abduction debout', 'Standing Hip Abduction Machine'],
      ['IL-IP', 'Leverage Incline Chest Press'],
      ['ILIP', 'Leverage Incline Chest Press'],
      ['IL WC', 'Leverage Wide Chest Press'],
      ['Hammer Strength iso lateral wide chest', 'Leverage Wide Chest Press'],
      ['PL-GLD', 'Machine Hip Thrust'],
      ['PLGLD', 'Machine Hip Thrust'],
      ['IL-PD', 'Leverage Front Lat Pulldown'],
      ['IL-HR', 'Leverage High Row'],
      ['gym80 4382', 'Leverage High Row'],
      ['gym80 4340', 'Leverage High Row'],
      ['gym80 high row', 'Leverage High Row'],
      ['4383', 'Standing Linear Row Machine'],
      ['Pure Kraft Linear Rudermaschine', 'Standing Linear Row Machine'],
      ['4384', '3D Hip Abduction Machine'],
      ['Pure Kraft Abduktion 3D', '3D Hip Abduction Machine'],
      ['4385', 'Standing Lateral Raise Machine'],
      ['Seithebemaschine', 'Standing Lateral Raise Machine'],
      ['4341', 'Reclined Machine Chest Fly'],
      ['gym80 butterfly dual', 'Reclined Machine Chest Fly'],
      ['4352', 'Machine Hip Thrust'],
    ] as const) {
      const matches = find(query);
      expect(
        matches.map((e) => e.name),
        query,
      ).toEqual([name]);
      expect(matches[0]!.source).toBe('GYMTRACK');
    }
    expect(find('gym80 mg80')).toEqual([]);
    expect(find('hammer strength 4353n')).toEqual([]);
    expect(find('4340 poignées mobiles')).toEqual([]);
    expect(find('4382 IL-HR')).toEqual([]);
    expect(find('4382')[0]!.id).toBe(find('IL-HR')[0]!.id);
    expect(find('PL-GLD')[0]!.id).toBe(find('4352')[0]!.id);
    expect(find('gym80 belt squat')[0]!.id).toBe(
      find('technogym belt squat')[0]!.id,
    );
    expect(find('hammer strength glute drive')[0]!.id).toBe(
      find('gym80 4352')[0]!.id,
    );
  } finally {
    s.close();
  }
});

it.each([165, 907, 919])(
  'upgrades a %i-exercise library with intact routines and favorites without polluting sync_queue with static catalog ops',
  async (size) => {
    const s = await setup();
    try {
      const key = 'exercise_catalog:' + s.ownerId + ':v1';
      const oldIds = await s.db.transaction(async (tx) => {
        const ids: string[] = [];
        for (const def of exerciseCatalog.slice(0, size))
          ids.push(
            (await s.repo.save('exercises', { ...s.repo.base(), ...def }, tx))
              .id,
          );
        await tx.run('INSERT INTO local_settings(key,value) VALUES (?,?)', [
          key,
          JSON.stringify(ids),
        ]);
        return ids;
      });
      const id = oldIds[size - 1]!;
      const routine = await s.routines.create('Dos');
      await s.routines.addExercise(routine.id, id);
      await s.training.library.setFavorite(id, true);
      await s.db.exec(
        "CREATE TRIGGER reject_upgrade BEFORE UPDATE ON local_settings WHEN NEW.key LIKE 'exercise_catalog:%' BEGIN SELECT RAISE(ABORT,'FAILED_UPGRADE'); END;",
      );
      await expect(installExerciseCatalog(s.repo)).rejects.toThrow(
        'FAILED_UPGRADE',
      );
      expect((await s.repo.list('exercises')).map((e) => e.id)).toEqual(oldIds);
      await s.db.exec('DROP TRIGGER reject_upgrade');
      const ids = await installExerciseCatalog(s.repo);
      expect(ids.slice(0, size)).toEqual(oldIds);
      expect((await s.repo.list('exercises')).map((e) => e.id)).toEqual(ids);
      expect(
        (await s.routines.detail(routine.id)).exercises[0]?.exercise.id,
      ).toBe(id);
      expect((await s.training.library.state()).favorites).toContain(id);
      expect(await installExerciseCatalog(s.repo)).toEqual(ids);
      // Only the legacy pre-existing rows were in sync_queue; newly installed
      // static GYMTRACK catalog rows do not pollute sync_queue on day 0.
      const rows = await s.db.all<{ id: string }>(
        `SELECT e.id FROM exercises e
      JOIN sync_queue q ON q.entity_id=e.id AND q.owner_id=e.owner_id
      WHERE e.owner_id=? AND e.revision=1 AND q.base_revision=0 AND q.operation='UPSERT'
      AND q.entity_type='exercises' AND q.status='PENDING' AND q.payload=e.payload
      AND q.created_at=e.updated_at AND q.next_attempt_at=e.updated_at ORDER BY e.rowid`,
        [s.ownerId],
      );
      expect(rows.map((r) => r.id)).toEqual(oldIds);
    } finally {
      s.close();
    }
  },
);

it('generates deterministic UUIDv5 catalog IDs across devices, upgrades by canonical key (P2-28), and keeps sync_queue clean by default', async () => {
  const ownerId = randomUUID();
  const deviceA = await setup(':memory:', ownerId);
  const deviceB = await setup(':memory:', ownerId);
  const otherOwner = await setup(':memory:', randomUUID());
  try {
    const idsA = await installExerciseCatalog(deviceA.repo);
    const idsB = await installExerciseCatalog(deviceB.repo);
    const idsOther = await installExerciseCatalog(otherOwner.repo);

    expect(idsA).toHaveLength(exerciseCatalog.length);
    expect(idsA).toEqual(idsB);
    expect(idsA[0]).toBe(
      deterministicExerciseId(ownerId, exerciseCatalog[0]!.name),
    );
    expect(idsA[0]).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    expect(idsOther.some((id) => idsA.includes(id))).toBe(false);

    // Default install does NOT enqueue 924 static catalog ops into sync_queue
    expect(await deviceA.db.all('SELECT * FROM sync_queue')).toHaveLength(0);
    expect(await deviceB.db.all('SELECT * FROM sync_queue')).toHaveLength(0);

    // P2-28: Deleting an exercise from the middle of the catalog is healed by
    // canonical key diffing without duplicating any existing exercise.
    const removedDef = exerciseCatalog[5]!;
    const removedId = idsA[5]!;
    await deviceA.db.run('DELETE FROM exercises WHERE id = ?', [removedId]);
    const repairedIds = await installExerciseCatalog(deviceA.repo);
    expect(repairedIds).toEqual(idsA);
    expect(await deviceA.repo.list('exercises')).toHaveLength(
      exerciseCatalog.length,
    );
    expect(
      canonicalExerciseCatalogKey(
        (await deviceA.repo.get('exercises', removedId)).name,
      ),
    ).toBe(canonicalExerciseCatalogKey(removedDef.name));

    // Explicit opt-in enqueueSync still works when requested
    const optInDevice = await setup(':memory:', ownerId);
    try {
      const optInIds = await installExerciseCatalog(optInDevice.repo, {
        enqueueSync: true,
      });
      expect(optInIds).toEqual(idsA);
      const queued = await optInDevice.db.all<{ entity_id: string }>(
        "SELECT entity_id FROM sync_queue WHERE entity_type='exercises'",
      );
      expect(queued).toHaveLength(exerciseCatalog.length);
    } finally {
      optInDevice.close();
    }
  } finally {
    deviceA.close();
    deviceB.close();
    otherOwner.close();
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
