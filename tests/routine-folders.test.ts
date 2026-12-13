import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { setup, nodeDatabase, exerciseInput } from './helpers/database';
import { migrate, migrations } from '../src/database/migrations';
import { RoutineFolderService } from '../src/services/routineFolders';
import { EntityRepository } from '../src/repositories/entities';
import { dropTarget, folderRows } from '../src/features/routines/folderDrag';
let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});
afterEach(() => s.close());
it('summarizes only visible routines, keeping empty rows, repeated exercises and the saved order', async () => {
  const folder = await s.routineFolders.create('PPL');
  const routine = await s.routines.create('Push', folder.id);
  const empty = await s.routines.create('Blank', folder.id);
  await s.routines.create('Outside the page');
  const press = await s.training.createExercise(exerciseInput);
  const fly = await s.training.createExercise({
    ...exerciseInput,
    name: 'Fly',
  });
  const first = await s.routines.addExercise(routine.id, press.id);
  const second = await s.routines.addExercise(routine.id, fly.id);
  const last = await s.routines.addExercise(routine.id, press.id);
  const extra = await s.routines.addSet(first.id);
  await s.routines.reorderExercises(routine.id, [second.id, first.id, last.id]);
  const ids = [routine.id, empty.id];
  expect(await s.routineFolders.summaries(ids)).toEqual({
    [routine.id]: {
      exerciseIds: [fly.id, press.id, press.id],
      setCount: 4,
      estimatedSeconds: 4 * 40 + 3 * 90,
    },
    [empty.id]: { exerciseIds: [], setCount: 0, estimatedSeconds: 0 },
  });
  await s.routines.removeSet(extra.id);
  await s.routines.removeExercise(last.id);
  const soleSet = (await s.routines.detail(routine.id)).exercises[0]!.sets[0]!;
  await s.routines.removeSet(soleSet.id);
  await s.routines.remove(empty.id);
  expect(await s.routineFolders.summaries(ids)).toEqual({
    [routine.id]: {
      exerciseIds: [fly.id, press.id],
      setCount: 1,
      estimatedSeconds: 40,
    },
  });
  const stranger = new EntityRepository(s.db, randomUUID(), s.repo.runtime);
  expect(await new RoutineFolderService(stranger).summaries(ids)).toEqual({});
  expect(await s.routineFolders.summaries([])).toEqual({});
});
it('estimates timed and rep sets, skipping the final rest after reordering or removing sets', async () => {
  const { id } = await s.routines.create('Intervals');
  const press = await s.training.createExercise(exerciseInput);
  const a = await s.routines.addExercise(id, press.id);
  const b = await s.routines.addExercise(id, press.id);
  const [first, second] = (await s.routines.detail(id)).exercises.map(
    (entry) => entry.sets[0]!.id,
  );
  const estimate = async () =>
    (await s.routineFolders.summaries([id]))[id]!.estimatedSeconds;
  await s.routines.updateSet(first!, { reps: 12, durationSeconds: 0 });
  await s.routines.updateSet(second!, { reps: 6, durationSeconds: 50 });
  await s.routines.updateExercise(a.id, { restSeconds: 25 });
  expect(await estimate()).toBe(36 + 25 + 50);
  await s.routines.reorderExercises(id, [b.id, a.id]);
  expect(await estimate()).toBe(50 + 90 + 36);
  await s.routines.updateExercise(b.id, { restSeconds: 0 });
  expect(await estimate()).toBe(50 + 36);
  await s.routines.updateExercise(b.id, { restSeconds: 60 });
  await s.routines.removeSet(first!);
  expect(await estimate()).toBe(50);
  await s.routines.removeSet(second!);
  expect(await estimate()).toBe(0);
});
it('uses one shared rest per superset round even when members have different set counts', async () => {
  const { id } = await s.routines.create('Circuit');
  const press = await s.training.createExercise(exerciseInput);
  const a = await s.routines.addExercise(id, press.id);
  const b = await s.routines.addExercise(id, press.id);
  const c = await s.routines.addExercise(id, press.id);
  await s.routines.addSet(a.id);
  await s.routines.addSet(b.id);
  await s.routines.addSet(b.id);
  const group = await s.supersets.create({ routineId: id }, [a.id, b.id], 45);
  const estimate = async () =>
    (await s.routineFolders.summaries([id]))[id]!.estimatedSeconds;
  expect(await estimate()).toBe(6 * 40 + 3 * 45);
  await s.routines.reorderExercises(id, [c.id, a.id, b.id]);
  await s.supersets.updateRest(group.id, 30);
  expect(await estimate()).toBe(6 * 40 + 90 + 2 * 30);
  await s.supersets.dissolve(group.id);
  expect(await estimate()).toBe(6 * 40 + 5 * 90);
});
it('creates, renames and reorders folders; moves and inserts routines within isolated sibling lists', async () => {
  const a = await s.routineFolders.create('PPL');
  const b = await s.routineFolders.create('Travel');
  const push = await s.routines.create('Push', a.id);
  const pull = await s.routines.create('Pull', a.id);
  const legs = await s.routines.create('Legs');
  await s.routineFolders.rename(a.id, 'Push Pull Legs');
  await s.routineFolders.moveFolder(b.id, a.id);
  expect((await s.routineFolders.list()).map((f) => f.name)).toEqual([
    'Travel',
    'Push Pull Legs',
  ]);
  await s.routineFolders.moveRoutine(legs.id, a.id, pull.id);
  let library = await s.routineFolders.library();
  expect(
    library.routines.filter((r) => r.folderId === a.id).map((r) => r.name),
  ).toEqual(['Push', 'Legs', 'Pull']);
  await s.routines.reorder([pull.id, push.id, legs.id], a.id);
  await s.routineFolders.moveRoutine(push.id, b.id);
  library = await s.routineFolders.library();
  expect(
    library.routines
      .filter((r) => r.folderId === a.id)
      .map((r) => [r.name, r.position]),
  ).toEqual([
    ['Pull', 0],
    ['Legs', 1],
  ]);
  expect(library.routines.find((r) => r.id === push.id)).toMatchObject({
    folderId: b.id,
    position: 0,
  });
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await s.routineFolders.moveRoutine(push.id, b.id, push.id);
  await s.routineFolders.moveFolder(a.id, a.id);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('deletes only the folder, appending its routines to unfiled without changing their graph or existing workout', async () => {
  const folder = await s.routineFolders.create('PPL');
  const root = await s.routines.create('Unfiled');
  const routine = await s.routines.create('Push', folder.id);
  const exercise = await s.training.createExercise(exerciseInput);
  await s.routines.addExercise(routine.id, exercise.id);
  const graph = (await s.routines.detail(routine.id)).exercises;
  await s.workoutTemplates.startRoutine(routine.id);
  const training = await s.training.state();
  await s.routineFolders.remove(folder.id);
  expect(
    (await s.routineFolders.library()).routines.map((r) => [
      r.id,
      r.folderId,
      r.position,
    ]),
  ).toEqual([
    [root.id, null, 0],
    [routine.id, null, 1],
  ]);
  expect((await s.routines.detail(routine.id)).exercises).toEqual(graph);
  expect(await s.training.state()).toEqual(training);
  expect(
    (await s.repo.get('routine_folders', folder.id)).deletedAt,
  ).toBeTruthy();
  await expect(s.routines.create('Invalid', folder.id)).rejects.toThrow(
    'NOT_FOUND',
  );
});
it('duplicates in the source folder while portable imports and history conversions start unfiled', async () => {
  const folder = await s.routineFolders.create('Private organisation');
  const routine = await s.routines.create('Push', folder.id);
  const exercise = await s.training.createExercise(exerciseInput);
  await s.routines.addExercise(routine.id, exercise.id);
  const duplicate = await s.routines.duplicate(routine.id, 'Copy');
  expect(duplicate).toMatchObject({ folderId: folder.id, position: 1 });
  const text = await s.routineSharing.export(routine.id);
  expect(text).not.toContain(folder.id);
  expect(text).not.toContain(folder.name);
  const imported = await s.routineSharing.import(text);
  expect(imported.folderId).toBeNull();
  const workout = await s.workoutTemplates.startRoutine(routine.id);
  await s.training.finish(workout.id);
  expect(
    (await s.workoutTemplates.saveAsRoutine(workout.id, 'History')).folderId,
  ).toBeNull();
});
it('rejects foreign owners, deleted folders and stale destination anchors without partial writes', async () => {
  const folder = await s.routineFolders.create('A');
  const other = await s.routineFolders.create('B');
  const routine = await s.routines.create('One', folder.id);
  const anchor = await s.routines.create('Two', other.id);
  const stranger = new EntityRepository(s.db, randomUUID(), s.repo.runtime);
  const foreignFolder = await new RoutineFolderService(stranger).create(
    'Foreign',
  );
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await expect(
    s.routineFolders.moveRoutine(routine.id, foreignFolder.id),
  ).rejects.toThrow('NOT_FOUND');
  await expect(
    new RoutineFolderService(stranger).remove(folder.id),
  ).rejects.toThrow('NOT_FOUND');
  await expect(
    s.routineFolders.moveRoutine(routine.id, folder.id, anchor.id),
  ).rejects.toThrow('NOT_FOUND');
  await expect(
    s.routines.reorder([routine.id, anchor.id], folder.id),
  ).rejects.toThrow('INVALID_ORDER');
  await expect(
    s.routineFolders.reorder([folder.id, folder.id]),
  ).rejects.toThrow('INVALID_ORDER');
  await expect(s.routineFolders.rename(folder.id, '  ')).rejects.toThrow();
  await expect(
    s.db.transaction((tx) =>
      s.repo.save('routines', { ...routine, folderId: foreignFolder.id }, tx),
    ),
  ).rejects.toThrow('FOLDER_OWNER_MISMATCH');
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('rolls back folder deletion and cross-folder movement on an outbox failure after earlier changes', async () => {
  const folder = await s.routineFolders.create('A');
  const a = await s.routines.create('One', folder.id);
  const b = await s.routines.create('Two', folder.id);
  const before = await s.routineFolders.library();
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await s.db.exec(
    `CREATE TRIGGER reject_folder_queue BEFORE INSERT ON sync_queue WHEN NEW.entity_id='${b.id}' BEGIN SELECT RAISE(ABORT,'DISK_FULL'); END;`,
  );
  await expect(s.routineFolders.remove(folder.id)).rejects.toThrow('DISK_FULL');
  await expect(s.routineFolders.moveRoutine(a.id, null)).rejects.toThrow(
    'DISK_FULL',
  );
  expect(await s.routineFolders.library()).toEqual(before);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('serializes competing moves without duplicates or gaps and preserves final membership', async () => {
  const folder = await s.routineFolders.create('A');
  const a = await s.routines.create('One');
  const b = await s.routines.create('Two');
  await Promise.all([
    s.routineFolders.moveRoutine(a.id, folder.id),
    s.routineFolders.moveRoutine(b.id, folder.id),
  ]);
  expect(
    (await s.routineFolders.library()).routines.map((r) => r.position),
  ).toEqual([0, 1]);
  await Promise.all([
    s.routineFolders.moveRoutine(a.id, null),
    s.routineFolders.moveRoutine(a.id, folder.id),
  ]);
  const rows = (await s.routineFolders.library()).routines;
  expect(rows.map((r) => r.folderId)).toEqual([folder.id, folder.id]);
  expect(rows.map((r) => r.position)).toEqual([0, 1]);
});
it('reopens a real database with identical folder membership/order and no read-side outbox writes', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-folders-'));
  const path = join(dir, 'data.db');
  s.close();
  s = await setup(path);
  try {
    const folder = await s.routineFolders.create('PPL');
    await s.routines.create('Push', folder.id);
    const expected = await s.routineFolders.library();
    const queue = await s.db.all('SELECT * FROM sync_queue');
    const owner = s.ownerId;
    s.close();
    s = await setup(path, owner);
    expect(await s.routineFolders.library()).toEqual(expected);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    expect(
      await new RoutineFolderService(
        new EntityRepository(s.db, randomUUID(), s.repo.runtime),
      ).library(),
    ).toEqual({ folders: [], routines: [] });
  } finally {
    s.close();
    s = await setup();
    rmSync(dir, { recursive: true });
  }
});
it('upgrades v3 routines without rewriting old payloads or pending operations', async () => {
  const old = nodeDatabase();
  try {
    await old.db.exec(
      'PRAGMA foreign_keys=ON; CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY);',
    );
    for (const migration of migrations.slice(0, 3)) {
      await old.db.exec(migration.sql);
      await old.db.run('INSERT INTO schema_migrations VALUES (?)', [
        migration.version,
      ]);
    }
    const base = s.repo.base();
    const payload = JSON.stringify({
      ...base,
      name: 'Legacy',
      notes: '',
      position: 0,
      deletedAt: null,
    });
    await old.db.run(
      'INSERT INTO routines(id,owner_id,revision,payload,updated_at) VALUES (?,?,?,?,?)',
      [base.id, base.ownerId, 1, payload, base.updatedAt],
    );
    await old.db.run(
      "INSERT INTO sync_queue(operation_id,owner_id,entity_type,entity_id,operation,payload,base_revision,created_at,next_attempt_at) VALUES (?,?,'routines',?,'UPSERT',?,0,?,?)",
      [
        randomUUID(),
        base.ownerId,
        base.id,
        payload,
        base.updatedAt,
        base.updatedAt,
      ],
    );
    const queue = await old.db.all('SELECT * FROM sync_queue');
    await migrate(old.db);
    await migrate(old.db);
    expect(
      (await old.db.first<{ payload: string }>('SELECT payload FROM routines'))
        ?.payload,
    ).toBe(payload);
    expect(await old.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    const library = await new RoutineFolderService(
      new EntityRepository(old.db, base.ownerId, s.repo.runtime),
    ).library();
    expect(library.routines[0]?.folderId).toBeNull();
  } finally {
    old.close();
  }
});
it('resolves only eligible measured drop targets and cancels outside, self and invalid drops', async () => {
  const f = await s.routineFolders.create('A');
  const r = await s.routines.create('One');
  const rows = folderRows([f], [r], 'Root', 'End');
  const rects = rows.map((row, index) => ({
    row,
    x: 10,
    y: index * 60,
    width: 200,
    height: 50,
  }));
  const source = rows.find((row) => row.id === r.id)!;
  expect(dropTarget(source, rects, 20, 125)?.id).toBe(f.id);
  expect(dropTarget(source, rects, 500, 125)).toBeNull();
  expect(dropTarget(source, rects, 20, 65)).toBeNull();
  expect(dropTarget(source, rects, NaN, 125)).toBeNull();
  const folder = rows.find((row) => row.id === f.id)!;
  expect(dropTarget(folder, rects, 20, 65)).toBeNull();
  expect(dropTarget(folder, rects, 20, 185)?.kind).toBe('end');
});
