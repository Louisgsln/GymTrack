import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, afterEach, expect, it } from 'vitest';
import { setup, nodeDatabase, exerciseInput } from './helpers/database';
import { EntityRepository } from '../src/repositories/entities';
import { ProgramService } from '../src/services/programs';
import { weekdayForDate } from '../src/features/programs/week';
import { migrate, migrations } from '../src/database/migrations';
let s: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  s = await setup();
});
afterEach(() => s.close());
async function routine(name = 'Push') {
  const model = await s.routines.create(name);
  const exercise = await s.training.createExercise({
    ...exerciseInput,
    name: `${name} press`,
  });
  const item = await s.routines.addExercise(model.id, exercise.id);
  const set = (await s.routines.detail(model.id)).exercises[0]!.sets[0]!;
  await s.routines.updateSet(set.id, { weightKg: 50, reps: 8 });
  return { model, item, set };
}
it('uses ISO weekdays for local calendar dates across DST and year changes', () => {
  expect(weekdayForDate('2026-03-29')).toBe(7);
  expect(weekdayForDate('2026-03-30')).toBe(1);
  expect(weekdayForDate('2026-10-25')).toBe(7);
  expect(weekdayForDate('2027-01-01')).toBe(5);
  expect(() => weekdayForDate('2026-02-29')).toThrow('INVALID_DATE_RANGE');
});
it('plans by occurrence across programs, preserving other days and order on edits and copies', async () => {
  const a = await s.programs.create('A');
  const b = await s.programs.create('B');
  const routine = await s.routines.create('Push');
  const first = await s.programs.addRoutine(a.id, routine.id);
  const next = await s.programs.addRoutine(a.id, routine.id);
  const other = await s.programs.addRoutine(b.id, routine.id);
  expect(first.weekdays).toBeUndefined();
  await s.programs.assignDay(7, first.id);
  await s.programs.assignDay(1, first.id);
  await s.programs.assignDay(4, next.id);
  const copy = await s.programs.duplicate(a.id, 'Copy');
  await s.programs.reorder([b.id, a.id, copy.id]);
  await s.programs.reorderRoutines(a.id, [next.id, first.id]);
  await s.routines.update(routine.id, { name: 'Bench' });
  expect(await s.programs.week()).toMatchObject([
    { item: { id: other.id }, weekdays: [] },
    { item: { id: next.id }, weekdays: [4] },
    { item: { id: first.id }, routine: { name: 'Bench' }, weekdays: [1, 7] },
    { program: { id: copy.id }, weekdays: [] },
    { program: { id: copy.id }, weekdays: [] },
  ]);
  await s.programs.assignDay(1, other.id);
  await s.programs.assignDay(4, null);
  expect((await s.programs.week()).map((e) => e.weekdays)).toEqual([
    [1],
    [],
    [1, 7],
    [],
    [],
  ]);
  await s.programs.removeRoutine(first.id);
  await s.programs.remove(b.id);
  expect((await s.programs.week()).flatMap((e) => e.weekdays)).toEqual([]);
  await s.routines.remove(routine.id);
  expect(await s.programs.week()).toEqual([]);
});
it('adds and removes individual sessions without changing their other days or duplicating writes', async () => {
  const program = await s.programs.create('Weekly');
  const push = await s.routines.create('Push');
  const pull = await s.routines.create('Pull');
  const first = await s.programs.addRoutine(program.id, push.id);
  await s.programs.assignDay(3, first.id);
  await s.programs.assignDay(6, first.id);
  await s.programs.scheduleRoutine(3, pull.id, { programId: program.id });
  const week = await s.programs.week();
  expect(week).toMatchObject([
    { routine: { id: push.id }, weekdays: [3, 6] },
    { routine: { id: pull.id }, weekdays: [3] },
  ]);
  const second = week[1]!.item;
  await s.programs.assignDay(3, second.id);
  expect(await s.programs.week()).toEqual(week);
  await s.programs.removeFromDay(3, first.id);
  const updated = await s.programs.week();
  expect(updated[0]?.weekdays).toEqual([6]);
  expect(updated[1]).toEqual(week[1]);
  await s.programs.removeFromDay(3, first.id);
  expect(await s.programs.week()).toEqual(updated);
});
it('scopes additions and removals to the chosen program or the active program', async () => {
  const a = await s.programs.create('A');
  const b = await s.programs.create('B');
  const push = await s.routines.create('Push');
  const first = await s.programs.addRoutine(a.id, push.id);
  const second = await s.programs.addRoutine(b.id, push.id);
  await s.programs.assignDay(2, first.id);
  await s.programs.assignDay(2, second.id);
  await expect(s.programs.assignDay(3, first.id, b.id)).rejects.toThrow(
    'NOT_FOUND',
  );
  await expect(s.programs.removeFromDay(2, second.id, a.id)).rejects.toThrow(
    'NOT_FOUND',
  );
  await s.programs.assignDay(2, null, a.id);
  expect((await s.programs.week()).map((row) => row.weekdays)).toEqual([
    [],
    [2],
  ]);
  await s.programs.setActiveProgram(a.id);
  await s.programs.assignDay(2, first.id);
  await expect(s.programs.removeFromDay(2, second.id)).rejects.toThrow(
    'NOT_FOUND',
  );
  await s.programs.assignDay(2, null);
  await s.programs.setActiveProgram(null);
  expect((await s.programs.week()).map((row) => row.weekdays)).toEqual([
    [],
    [2],
  ]);
});
it('creates the first program once and queues the scheduled occurrence offline', async () => {
  const model = await s.routines.create('Push');
  const destination = { newProgramName: '  My week  ' };
  await Promise.all([
    s.programs.scheduleRoutine(7, model.id, destination),
    expect(
      s.programs.scheduleRoutine(1, model.id, destination),
    ).rejects.toThrow('CONFLICT'),
  ]);
  expect(await s.programs.list()).toMatchObject([
    { name: 'My week', position: 0 },
  ]);
  expect(await s.programs.week()).toMatchObject([
    { item: { routineId: model.id, position: 0, revision: 1 }, weekdays: [7] },
  ]);
  expect(
    await s.db
      .all(`SELECT entity_type, json_extract(payload,'$.weekdays') AS days
       FROM sync_queue WHERE entity_type IN ('programs','program_routines') ORDER BY rowid`),
  ).toEqual([
    { entity_type: 'programs', days: null },
    { entity_type: 'program_routines', days: '[7]' },
  ]);
});
it('links a routine once per program and reuses the first occurrence in display order', async () => {
  const a = await s.programs.create('A');
  const b = await s.programs.create('B');
  const push = await s.routines.create('Push');
  const pull = await s.routines.create('Pull');
  const original = await s.programs.addRoutine(a.id, push.id);
  const other = await s.programs.addRoutine(b.id, pull.id);
  await s.programs.assignDay(1, original.id);
  await s.programs.assignDay(3, original.id);
  const destination = { programId: b.id };
  await Promise.all([
    s.programs.scheduleRoutine(3, push.id, destination),
    s.programs.scheduleRoutine(7, push.id, destination),
  ]);
  const week = await s.programs.week();
  expect(week).toMatchObject([
    { item: { id: original.id }, weekdays: [1, 3] },
    { item: { id: other.id }, weekdays: [] },
    {
      item: { routineId: push.id, programId: b.id, position: 1 },
      weekdays: [3, 7],
    },
  ]);
  const linked = week[2]!.item;
  const first = await s.programs.addRoutine(b.id, push.id);
  await s.programs.reorderRoutines(b.id, [other.id, first.id, linked.id]);
  await s.programs.scheduleRoutine(7, push.id, destination);
  expect(await s.programs.week()).toMatchObject([
    { item: { id: original.id }, weekdays: [1, 3] },
    { item: { id: other.id }, weekdays: [] },
    { item: { id: first.id }, weekdays: [7] },
    { item: { id: linked.id }, weekdays: [3, 7] },
  ]);
});
it('rejects invalid days, names, deleted and foreign targets before changing the schedule', async () => {
  const model = await s.routines.create('Push');
  const deleted = await s.routines.create('Pull');
  await s.routines.remove(deleted.id);
  const removed = await s.programs.create('Deleted');
  await s.programs.remove(removed.id);
  const foreign = new ProgramService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  const other = await foreign.create('Other');
  const destination = { newProgramName: 'Weekly' };
  const queue = await s.db.all('SELECT * FROM sync_queue');
  for (const day of [0, 8, 1.5, NaN])
    await expect(
      s.programs.scheduleRoutine(day, model.id, destination),
    ).rejects.toThrow('INVALID_DATE_RANGE');
  await expect(
    s.programs.scheduleRoutine(1, model.id, { newProgramName: ' ' }),
  ).rejects.toThrow();
  await expect(
    s.programs.scheduleRoutine(1, deleted.id, destination),
  ).rejects.toThrow('NOT_FOUND');
  for (const programId of [removed.id, other.id])
    await expect(
      s.programs.scheduleRoutine(1, model.id, { programId }),
    ).rejects.toThrow('NOT_FOUND');
  await expect(
    foreign.scheduleRoutine(1, model.id, { programId: other.id }),
  ).rejects.toThrow('NOT_FOUND');
  expect(await s.programs.list()).toEqual([]);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await s.programs.scheduleRoutine(1, model.id, destination);
  expect(await s.programs.list()).toMatchObject([{ name: 'Weekly' }]);
});
it('rolls back both first-time creation and adding another session on a failed queue write', async () => {
  const push = await s.routines.create('Push');
  const pull = await s.routines.create('Pull');
  const queue = await s.db.all('SELECT * FROM sync_queue');
  const destination = { newProgramName: 'Weekly' };
  const rejectLink = `CREATE TRIGGER reject_link BEFORE INSERT ON sync_queue
     WHEN NEW.entity_type='program_routines' AND NEW.base_revision=0
     BEGIN SELECT RAISE(ABORT,'DISK_FULL'); END;`;
  await s.db.exec(rejectLink);
  await expect(
    s.programs.scheduleRoutine(1, push.id, destination),
  ).rejects.toThrow('DISK_FULL');
  expect(await s.repo.list('programs')).toEqual([]);
  expect(await s.repo.list('program_routines')).toEqual([]);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await s.db.exec('DROP TRIGGER reject_link');
  await s.programs.scheduleRoutine(1, push.id, destination);
  const before = await s.programs.week();
  const programId = before[0]!.program.id;
  const pending = await s.db.all('SELECT * FROM sync_queue');
  await s.db.exec(rejectLink);
  await expect(
    s.programs.scheduleRoutine(1, pull.id, { programId }),
  ).rejects.toThrow('DISK_FULL');
  expect(await s.programs.week()).toEqual(before);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(pending);
});
it('starts exactly the assigned routine and rejects stale or concurrent launches', async () => {
  const program = await s.programs.create('Weekly');
  const { model } = await routine();
  const pull = await routine('Pull');
  const first = await s.programs.addRoutine(program.id, pull.model.id);
  const second = await s.programs.addRoutine(program.id, model.id);
  await s.programs.assignDay(2, first.id);
  await s.programs.assignDay(2, second.id);
  await expect(s.programs.startScheduled(3, second.id)).rejects.toThrow(
    'CONFLICT',
  );
  expect((await s.training.state()).active).toBeNull();
  const [workout] = await Promise.all([
    s.programs.startScheduled(2, second.id),
    expect(s.programs.startScheduled(2, first.id)).rejects.toThrow(
      'WORKOUT_ACTIVE',
    ),
  ]);
  expect(workout).toMatchObject({ title: model.name, routineId: model.id });
  expect((await s.training.state()).sets[0]).toMatchObject({
    weightKg: 50,
    reps: 8,
  });
  await s.programs.removeFromDay(2, first.id);
  await expect(s.programs.startScheduled(2, first.id)).rejects.toThrow(
    'CONFLICT',
  );
  await s.programs.remove(program.id);
  await expect(s.programs.startScheduled(2, second.id)).rejects.toThrow(
    'CONFLICT',
  );
  expect((await s.training.state()).active?.id).toBe(workout.id);
});
it('isolates owners and commits schedule edits and sync operations together', async () => {
  const a = await s.programs.create('A');
  const model = await s.routines.create('Push');
  const first = await s.programs.addRoutine(a.id, model.id);
  const second = await s.programs.addRoutine(a.id, model.id);
  const foreign = new ProgramService(
    new EntityRepository(s.db, randomUUID(), s.repo.runtime),
  );
  await s.programs.assignDay(6, first.id);
  const before = await s.programs.week();
  const queue = await s.db.all('SELECT * FROM sync_queue');
  expect(await foreign.week()).toEqual([]);
  await foreign.assignDay(6, null);
  await expect(foreign.assignDay(6, first.id)).rejects.toThrow('NOT_FOUND');
  await expect(foreign.removeFromDay(6, first.id)).rejects.toThrow('NOT_FOUND');
  await expect(foreign.startScheduled(6, first.id)).rejects.toThrow('CONFLICT');
  for (const day of [0, 8, 1.5, NaN]) {
    await expect(s.programs.assignDay(day, null)).rejects.toThrow(
      'INVALID_DATE_RANGE',
    );
    await expect(s.programs.removeFromDay(day, first.id)).rejects.toThrow(
      'INVALID_DATE_RANGE',
    );
  }
  await expect(s.programs.assignDay(6, randomUUID())).rejects.toThrow(
    'NOT_FOUND',
  );
  await s.programs.assignDay(6, first.id);
  await s.db.exec(`CREATE TRIGGER reject_assigned BEFORE INSERT ON sync_queue
     WHEN NEW.entity_id='${second.id}' BEGIN SELECT RAISE(ABORT,'DISK_FULL'); END;`);
  await expect(s.programs.assignDay(6, second.id)).rejects.toThrow('DISK_FULL');
  expect(await s.programs.week()).toEqual(before);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);

  await s.db.exec('DROP TRIGGER reject_assigned');
  await s.programs.assignDay(6, second.id);
  const both = await s.programs.week();
  const pending = await s.db.all('SELECT * FROM sync_queue');
  await s.db.exec(`CREATE TRIGGER reject_clear BEFORE UPDATE ON sync_queue
     WHEN NEW.entity_id='${second.id}' BEGIN SELECT RAISE(ABORT,'DISK_FULL'); END;`);
  await expect(s.programs.assignDay(6, null)).rejects.toThrow('DISK_FULL');
  expect(await s.programs.week()).toEqual(both);
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(pending);
});
it('retains shared weekdays from sync in program order and clears all occurrences on request', async () => {
  const program = await s.programs.create('PPL');
  const model = await s.routines.create('Push');
  const first = await s.programs.addRoutine(program.id, model.id);
  const second = await s.programs.addRoutine(program.id, model.id);
  await s.db.transaction(async (tx) => {
    for (const item of [first, second])
      await s.repo.save('program_routines', { ...item, weekdays: [1] }, tx);
  });
  const scheduled = async () =>
    (await s.programs.week())
      .filter((e) => e.weekdays.includes(1))
      .map((e) => e.item.id);
  expect(await scheduled()).toEqual([first.id, second.id]);
  await s.programs.reorderRoutines(program.id, [second.id, first.id]);
  expect(await scheduled()).toEqual([second.id, first.id]);
  await s.programs.assignDay(1, null);
  expect(
    (await s.repo.list('program_routines')).every((e) => !e.weekdays?.length),
  ).toBe(true);
});
it('composes a six-entry PPL from three shared routines with independent occurrence IDs', async () => {
  const program = await s.programs.create('PPL 6 Days');
  const models = await Promise.all(
    ['Push', 'Pull', 'Legs'].map((name) => s.routines.create(name)),
  );
  const entries = [];
  for (let index = 0; index < 6; index++)
    entries.push(
      await s.programs.addRoutine(program.id, models[index % 3]!.id),
    );
  expect(new Set(entries.map((e) => e.id)).size).toBe(6);
  expect(
    (await s.programs.detail(program.id)).entries.map((e) => e.routine.name),
  ).toEqual(['Push', 'Pull', 'Legs', 'Push', 'Pull', 'Legs']);
  await s.programs.reorderRoutines(
    program.id,
    entries.map((e) => e.id).reverse(),
  );
  await s.programs.update(program.id, { name: 'PPL', notes: 'Six sessions' });
  expect((await s.programs.detail(program.id)).program).toMatchObject({
    name: 'PPL',
    notes: 'Six sessions',
  });
  await s.programs.removeRoutine(entries[0]!.id);
  expect((await s.programs.detail(program.id)).entries).toHaveLength(5);
  expect(await s.routines.list()).toHaveLength(3);
});
it('duplicates program and occurrence IDs while deliberately sharing live routine references', async () => {
  const program = await s.programs.create('Upper Lower');
  const { model } = await routine();
  const entry = await s.programs.addRoutine(program.id, model.id);
  const copy = await s.programs.duplicate(program.id, 'Copy');
  const detail = await s.programs.detail(copy.id);
  expect(copy.id).not.toBe(program.id);
  expect(detail.entries[0]!.item.id).not.toBe(entry.id);
  expect(detail.entries[0]!.item.routineId).toBe(model.id);
  await s.routines.update(model.id, { name: 'Updated Push' });
  expect((await s.programs.detail(copy.id)).entries[0]!.routine.name).toBe(
    'Updated Push',
  );
  await s.programs.reorder([copy.id, program.id]);
  expect((await s.programs.list()).map((p) => p.id)).toEqual([
    copy.id,
    program.id,
  ]);
});
it('starts a routine snapshot with groups and refuses to replace an active workout', async () => {
  const program = await s.programs.create('Strength');
  const { model, item, set } = await routine();
  const exercise = await s.training.createExercise({
    ...exerciseInput,
    name: 'Fly',
  });
  const second = await s.routines.addExercise(model.id, exercise.id);
  await s.supersets.create({ routineId: model.id }, [item.id, second.id], 120);
  const entry = await s.programs.addRoutine(program.id, model.id);
  const workout = await s.programs.startEntry(entry.id);
  let state = await s.training.state();
  expect(state.active?.id).toBe(workout.id);
  expect(
    state.groups.find((g) => g.workoutId === workout.id)?.restSeconds,
  ).toBe(120);
  expect(state.sets[0]).toMatchObject({
    weightKg: 50,
    reps: 8,
    completedAt: null,
  });
  await s.routines.updateSet(set.id, { weightKg: 80 });
  await expect(s.programs.startEntry(entry.id)).rejects.toThrow(
    'WORKOUT_ACTIVE',
  );
  state = await s.training.state();
  expect(state.sets[0]!.weightKg).toBe(50);
  await s.programs.remove(program.id);
  expect((await s.training.state()).active?.id).toBe(workout.id);
  expect((await s.routines.detail(model.id)).exercises).toHaveLength(2);
});
it('removes deleted routine occurrences from every program without losing existing workouts', async () => {
  const a = await s.programs.create('A');
  const b = await s.programs.create('B');
  const { model } = await routine();
  const first = await s.programs.addRoutine(a.id, model.id);
  await s.programs.addRoutine(a.id, model.id);
  await s.programs.addRoutine(b.id, model.id);
  const workout = await s.programs.startEntry(first.id);
  const before = await s.training.state();
  await s.routines.remove(model.id);
  expect((await s.programs.detail(a.id)).entries).toEqual([]);
  expect((await s.programs.detail(b.id)).entries).toEqual([]);
  expect(
    (await s.repo.list('program_routines')).every((e) => !!e.deletedAt),
  ).toBe(true);
  expect(await s.training.state()).toEqual(before);
  expect(workout.routineId).toBe(model.id);
  await expect(s.programs.startEntry(first.id)).rejects.toThrow('NOT_FOUND');
});
it('rejects foreign routines/programs, invalid permutations and deleted entries without partial changes', async () => {
  const program = await s.programs.create('A');
  const other = await s.programs.create('B');
  const { model } = await routine();
  const first = await s.programs.addRoutine(program.id, model.id);
  const second = await s.programs.addRoutine(other.id, model.id);
  const repo = new EntityRepository(s.db, randomUUID(), s.repo.runtime);
  const foreign = new ProgramService(repo);
  const foreignProgram = await foreign.create('Foreign');
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await expect(foreign.addRoutine(foreignProgram.id, model.id)).rejects.toThrow(
    'NOT_FOUND',
  );
  await expect(foreign.detail(program.id)).rejects.toThrow('NOT_FOUND');
  await expect(
    s.programs.reorderRoutines(program.id, [second.id]),
  ).rejects.toThrow('INVALID_ORDER');
  await expect(s.programs.reorder([program.id, program.id])).rejects.toThrow(
    'INVALID_ORDER',
  );
  await expect(s.programs.create(' ')).rejects.toThrow();
  await expect(
    s.db.transaction((tx) =>
      s.repo.save(
        'program_routines',
        {
          ...s.repo.base(),
          programId: foreignProgram.id,
          routineId: model.id,
          position: 0,
          deletedAt: null,
        },
        tx,
      ),
    ),
  ).rejects.toThrow('FOREIGN KEY');
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await s.programs.removeRoutine(first.id);
  await expect(s.programs.startEntry(first.id)).rejects.toThrow('NOT_FOUND');
});
it('rolls back program copies, deletion and linked routine removal on outbox failure', async () => {
  const program = await s.programs.create('A');
  const { model } = await routine();
  await s.programs.addRoutine(program.id, model.id);
  await s.programs.addRoutine(program.id, model.id);
  const before = await s.programs.detail(program.id);
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await s.db.exec(
    "CREATE TRIGGER reject_program_queue BEFORE INSERT ON sync_queue WHEN NEW.entity_type='program_routines' BEGIN SELECT RAISE(ABORT,'DISK_FULL'); END;",
  );
  await expect(s.programs.duplicate(program.id, 'Copy')).rejects.toThrow(
    'DISK_FULL',
  );
  await expect(s.programs.remove(program.id)).rejects.toThrow('DISK_FULL');
  await expect(s.routines.remove(model.id)).rejects.toThrow('DISK_FULL');
  expect(await s.programs.list()).toHaveLength(1);
  expect(await s.programs.detail(program.id)).toEqual(before);
  expect((await s.routines.detail(model.id)).routine.deletedAt).toBeNull();
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});
it('rejects empty routine starts, serializes concurrent starts and rolls back a failed snapshot', async () => {
  const program = await s.programs.create('A');
  const empty = await s.routines.create('Empty');
  const emptyEntry = await s.programs.addRoutine(program.id, empty.id);
  await expect(s.programs.startEntry(emptyEntry.id)).rejects.toThrow(
    'EMPTY_ROUTINE',
  );
  const { model } = await routine();
  const entry = await s.programs.addRoutine(program.id, model.id);
  const queue = await s.db.all('SELECT * FROM sync_queue');
  await s.db.exec(
    "CREATE TRIGGER reject_program_start BEFORE INSERT ON workout_sets BEGIN SELECT RAISE(ABORT,'DISK_FULL'); END;",
  );
  await expect(s.programs.startEntry(entry.id)).rejects.toThrow('DISK_FULL');
  expect((await s.training.state()).active).toBeNull();
  expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  await s.db.exec('DROP TRIGGER reject_program_start');
  const results = await Promise.allSettled([
    s.programs.startEntry(entry.id),
    s.programs.startEntry(entry.id),
  ]);
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
});
it('reopens program composition from SQLite without emitting new operations', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-programs-'));
  const path = join(dir, 'data.db');
  s.close();
  s = await setup(path);
  try {
    const program = await s.programs.create('PPL');
    const { model } = await routine();
    await s.programs.scheduleRoutine(5, model.id, { programId: program.id });
    const entry = (await s.programs.week())[0]!.item;
    await s.programs.assignDay(2, entry.id);
    const before = await s.programs.detail(program.id);
    const queue = await s.db.all('SELECT * FROM sync_queue');
    const owner = s.ownerId;
    s.close();
    s = await setup(path, owner);
    await s.programs.scheduleRoutine(5, model.id, { programId: program.id });
    expect(await s.programs.detail(program.id)).toEqual(before);
    expect(await s.programs.week()).toMatchObject([
      { item: { id: entry.id }, weekdays: [2, 5] },
    ]);
    expect(await s.db.all('SELECT * FROM sync_queue')).toEqual(queue);
  } finally {
    s.close();
    s = await setup();
    rmSync(dir, { recursive: true });
  }
});
it('upgrades a real v4 database without rewriting routine data or pending operations', async () => {
  const old = nodeDatabase();
  try {
    await old.db.exec(
      'PRAGMA foreign_keys=ON; CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY);',
    );
    for (const migration of migrations.slice(0, 4)) {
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
      folderId: null,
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
    const rows = await old.db.all('SELECT * FROM routines');
    const queue = await old.db.all('SELECT * FROM sync_queue');
    await migrate(old.db);
    await migrate(old.db);
    expect(await old.db.all('SELECT * FROM routines')).toEqual(rows);
    expect(await old.db.all('SELECT * FROM sync_queue')).toEqual(queue);
    expect(
      await new ProgramService(
        new EntityRepository(old.db, base.ownerId, s.repo.runtime),
      ).list(),
    ).toEqual([]);
  } finally {
    old.close();
  }
});

it('shifts weekly schedule by +1 / -1 day atomically with Sunday wrap-around and sync queue support (P3-06)', async () => {
  const program = await s.programs.create('PPL');
  const push = await routine('Push');
  const pull = await routine('Pull');
  const pushEntry = await s.programs.addRoutine(program.id, push.model.id);
  const pullEntry = await s.programs.addRoutine(program.id, pull.model.id);
  await s.programs.assignDay(2, pushEntry.id); // Tuesday
  await s.programs.assignDay(7, pushEntry.id); // Both on Sunday
  await s.programs.assignDay(7, pullEntry.id); // Sunday

  // +1 day shifts Tue->Wed (3) and Sun->Mon (1)
  const shifted = await s.programs.shiftWeeklySchedule(1, {
    programId: program.id,
  });
  expect(shifted.map((row) => [row.routine.name, row.weekdays])).toEqual([
    ['Push', [1, 3]],
    ['Pull', [1]],
  ]);

  // -1 day shifts back to Tue (2) and Sun (7)
  const reverted = await s.programs.shiftWeeklySchedule(-1, {
    programId: program.id,
  });
  expect(reverted.map((row) => [row.routine.name, row.weekdays])).toEqual([
    ['Push', [2, 7]],
    ['Pull', [7]],
  ]);

  // Invalid non-integer shift rejects before touching schedule
  await expect(s.programs.shiftWeeklySchedule(1.5)).rejects.toThrow(
    'INVALID_DATE_RANGE',
  );
});

it('supports flexible rotation order, deload week flag, atomic pointer advance and cleanup on deletion (P3-06)', async () => {
  const program = await s.programs.create('Flexible PPL');
  const push = await routine('Push');
  const pull = await routine('Pull');
  const legs = await routine('Legs');
  await s.programs.addRoutine(program.id, push.model.id);
  await s.programs.addRoutine(program.id, pull.model.id);
  await s.programs.addRoutine(program.id, legs.model.id);

  // Defaults to WEEKLY, deloadWeek=false, index=0
  expect(await s.programs.getScheduleSettings(program.id)).toEqual({
    mode: 'WEEKLY',
    deloadWeek: false,
    nextRotationIndex: 0,
  });

  // Enable ROTATION mode & deload week tag
  const updated = await s.programs.setScheduleSettings(program.id, {
    mode: 'ROTATION',
    deloadWeek: true,
  });
  expect(updated).toEqual({
    mode: 'ROTATION',
    deloadWeek: true,
    nextRotationIndex: 0,
  });

  // Start next rotation launches Push and advances pointer to Pull (1)
  const first = await s.programs.startNextRotation(program.id);
  expect(first.routine.name).toBe('Push');
  expect(first.nextIndex).toBe(1);
  expect(first.deloadWeek).toBe(true);
  expect((await s.programs.nextRotationEntry(program.id))?.routine.name).toBe(
    'Pull',
  );

  // Starting again while workout is active fails and does NOT advance pointer
  await expect(s.programs.startNextRotation(program.id)).rejects.toThrow(
    'WORKOUT_ACTIVE',
  );
  expect(
    (await s.programs.getScheduleSettings(program.id)).nextRotationIndex,
  ).toBe(1);

  // Finish workout, skip Pull -> next is Legs (2), then start Legs wraps pointer back to 0 (Push)
  await s.training.finish(first.workout.id);
  await s.programs.advanceRotation(program.id, 1);
  expect((await s.programs.nextRotationEntry(program.id))?.routine.name).toBe(
    'Legs',
  );
  const third = await s.programs.startNextRotation(program.id);
  expect(third.routine.name).toBe('Legs');
  expect(third.nextIndex).toBe(0);
  expect((await s.programs.nextRotationEntry(program.id))?.routine.name).toBe(
    'Push',
  );

  // Removing program cleans up schedule settings
  await s.training.finish(third.workout.id);
  await s.programs.remove(program.id);
  await expect(s.programs.getScheduleSettings(program.id)).rejects.toThrow(
    'NOT_FOUND',
  );
});
