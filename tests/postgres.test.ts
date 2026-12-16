import { readFileSync, readdirSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, afterAll, it, expect } from 'vitest';
import { schemas } from '../src/types/entities';
import { setup, startWithSet, exerciseInput } from './helpers/database';
import type { SyncOperation } from '../src/sync/engine';
import { SyncEngine } from '../src/sync/engine';
import {
  syncBidirectional,
  getSyncStatusSummary,
} from '../src/sync/coordinator';
import {
  listOpenSyncConflicts,
  resolveSyncConflict,
} from '../src/sync/conflicts';
import type {
  BidirectionalSyncTransport,
  PushOperationResult,
} from '../src/sync/pull';
import { photoSource, pngHeader } from './helpers/media';
import { defaultWarmupConfiguration } from '../src/features/calculators/warmups';
import { installExerciseCatalog } from '../src/services/exerciseCatalog';
import { exerciseCatalog } from '../src/features/training/catalog';

it('syncs catalog metadata, accepts legacy payloads and rejects invalid aliases/source through the owner RPC', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    await installExerciseCatalog(s.repo, { enqueueSync: true });
    await s.training.createExercise(exerciseInput);
    const ops = await s.db.all<SyncOperation>(
      'SELECT * FROM sync_queue ORDER BY rowid',
    );
    await pg.exec('set role authenticated');
    for (const op of ops)
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    expect((await push(ops[0]!, owner)).rows[0]?.result).toBe('DUPLICATE');
    const rows = await pg.query<{
      payload: { aliases?: string[]; source?: string };
    }>('SELECT payload FROM public.exercises');
    expect(rows.rows).toHaveLength(exerciseCatalog.length + 1);
    expect(
      rows.rows.filter((row) => row.payload.source === 'GYMTRACK'),
    ).toHaveLength(exerciseCatalog.length);
    for (const metadata of [
      { aliases: null },
      { aliases: [1] },
      { aliases: [''] },
      { aliases: ['x'.repeat(121)] },
      { aliases: Array(21).fill('alias') },
      { source: null },
      { source: 'UNKNOWN' },
    ]) {
      const id = randomUUID();
      const payload = { ...JSON.parse(ops[0]!.payload), ...metadata, id };
      await expect(
        push(
          {
            ...ops[0]!,
            operation_id: randomUUID(),
            entity_id: id,
            payload: JSON.stringify(payload),
          },
          owner,
        ),
      ).rejects.toThrow();
    }
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (await pg.query('SELECT * FROM public.exercises')).rows,
    ).toHaveLength(0);
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});

it('syncs rest deadlines and skip with existing workout constraints while device notification settings remain local', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const workout = await s.training.start('Rest');
    await s.restTimer.notifications(true);
    await s.restTimer.command({
      requestId: randomUUID(),
      workoutId: workout.id,
      action: { type: 'START', seconds: 37 },
    });
    // Mark synced between commands to exercise each distinct rest deadline transition
    // against Postgres constraints (offline consecutive commands coalesce under P1-23).
    await s.db.run("UPDATE sync_queue SET status = 'SYNCED'");
    await s.restTimer.command({
      requestId: randomUUID(),
      workoutId: workout.id,
      action: { type: 'ADJUST', seconds: 15 },
    });
    await s.db.run("UPDATE sync_queue SET status = 'SYNCED'");
    await s.restTimer.command({
      requestId: randomUUID(),
      workoutId: workout.id,
      action: { type: 'SKIP' },
    });
    const ops = await s.db.all<SyncOperation>(
      'SELECT * FROM sync_queue ORDER BY rowid',
    );
    expect(ops.map((op) => JSON.parse(op.payload).restEndsAt)).toEqual([
      null,
      '2026-09-05T12:00:37.000Z',
      '2026-09-05T12:00:52.000Z',
      null,
    ]);
    await pg.exec('set role authenticated');
    for (const op of ops)
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    for (const op of ops)
      expect((await push(op, owner)).rows[0]?.result).toBe('DUPLICATE');
    expect(ops.every((op) => op.entity_type === 'workouts')).toBe(true);
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect((await pg.query('select * from public.workouts')).rows).toHaveLength(
      0,
    );
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});

it('replays ordered workout and routine selections through the existing RPC while favorites and receipts stay local', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const a = await s.training.createExercise({ ...exerciseInput, name: 'A' });
    const b = await s.training.createExercise({
      ...exerciseInput,
      name: 'B',
      trackingType: 'DURATION',
    });
    const workout = await s.training.start('Batch');
    const routine = await s.routines.create('Batch');
    await s.training.library.setFavorite(a.id, true);
    await s.training.addExercises(workout.id, [b.id, a.id], randomUUID());
    await s.routines.addExercises(routine.id, [a.id, b.id], randomUUID());
    const ops = await s.db.all<SyncOperation>(
      'SELECT * FROM sync_queue ORDER BY rowid',
    );
    await pg.exec('set role authenticated');
    for (const op of ops)
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    for (const op of ops)
      expect((await push(op, owner)).rows[0]?.result).toBe('DUPLICATE');
    for (const [table, ids] of [
      ['workout_exercises', [b.id, a.id]],
      ['routine_exercises', [a.id, b.id]],
    ] as const) {
      const rows = await pg.query<{
        payload: { exerciseId: string; position: number };
      }>(
        `SELECT payload FROM public.${table} ORDER BY (payload->>'position')::integer`,
      );
      expect(rows.rows.map((row) => row.payload.exerciseId)).toEqual(ids);
      expect(rows.rows.map((row) => row.payload.position)).toEqual([0, 1]);
    }
    expect(
      ops.some(
        (op) =>
          op.payload.includes('exercise-selection:') ||
          op.payload.includes('exercise-favorites:'),
      ),
    ).toBe(false);
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (await pg.query('select * from public.workout_exercises')).rows,
    ).toHaveLength(0);
    expect(
      (await pg.query('select * from public.routine_exercises')).rows,
    ).toHaveLength(0);
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});

it('syncs custom exercise metadata and media with parent constraints, idempotent tombstones and private RLS', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const exercise = await s.training.createExercise({
      ...exerciseInput,
      trackingType: 'DISTANCE_DURATION',
      instructions: 'Steady pace',
      defaultRestSeconds: 45,
    });
    s.exerciseFiles.objects.set(photoSource.uri, {
      size: 100,
      header: pngHeader,
    });
    const media = await s.exerciseMedia.add(exercise.id, photoSource);
    await s.exerciseMedia.caption(media.id, 'Technique');
    await s.exerciseMedia.remove(media.id);
    const ops = await s.db.all<SyncOperation>(
      'SELECT * FROM sync_queue ORDER BY rowid',
    );
    await pg.exec('set role authenticated');
    expect((await push(ops[0]!, owner)).rows[0]?.result).toBe('APPLIED');
    const first = ops[1]!;
    for (const patch of [
      { exerciseId: randomUUID() },
      { sizeBytes: 0 },
      { kind: 'VIDEO' },
      { uri: 'file:///private/photo.png' },
      { workoutId: randomUUID() },
    ])
      await expect(
        push(
          {
            ...first,
            payload: JSON.stringify({ ...JSON.parse(first.payload), ...patch }),
          },
          owner,
        ),
      ).rejects.toThrow();
    for (const op of ops.slice(1))
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    expect((await push(ops.at(-1)!, owner)).rows[0]?.result).toBe('DUPLICATE');
    expect(
      (
        await pg.query<{ payload: unknown }>(
          'select payload from public.exercise_media where id=$1',
          [media.id],
        )
      ).rows[0]?.payload,
    ).toMatchObject({
      exerciseId: exercise.id,
      caption: 'Technique',
      deletedAt: s.clock.value,
    });
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (await pg.query('select * from public.exercise_media')).rows,
    ).toHaveLength(0);
    await expect(pg.query('delete from public.exercise_media')).rejects.toThrow(
      'permission denied',
    );
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});

it('syncs a finalized summary including manual calories and privacy with legacy payload compatibility and RLS', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const { workout } = await startWithSet(s);
    const review = await s.workoutSummary.review(workout.id);
    await s.workoutSummary.finalize({
      review: review.review,
      metadata: {
        title: 'Final',
        notes: 'Private note',
        privacy: 'PUBLIC',
        caloriesKcal: 123.5,
      },
    });
    const ops = await s.db.all<SyncOperation>(
      'SELECT * FROM sync_queue ORDER BY rowid',
    );
    const final = ops.at(-1)!;
    await pg.exec('set role authenticated');
    for (const op of ops.slice(0, -1))
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    for (const caloriesKcal of [-1, 100001, '12', true])
      await expect(
        push(
          {
            ...final,
            payload: JSON.stringify({
              ...JSON.parse(final.payload),
              caloriesKcal,
            }),
          },
          owner,
        ),
      ).rejects.toThrow();
    expect((await push(final, owner)).rows[0]?.result).toBe('APPLIED');
    expect((await push(final, owner)).rows[0]?.result).toBe('DUPLICATE');
    expect(
      (
        await pg.query<{ payload: unknown }>(
          'select payload from public.workouts where id=$1',
          [workout.id],
        )
      ).rows[0]?.payload,
    ).toMatchObject({
      status: 'FINISHED',
      privacy: 'PUBLIC',
      caloriesKcal: 123.5,
      title: 'Final',
      notes: 'Private note',
    });
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (
        await pg.query('select * from public.workouts where id=$1', [
          workout.id,
        ])
      ).rows,
    ).toHaveLength(0);
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});

it('replays generated warmups and reordered working sets through PostgreSQL RPC without new entity types', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const { set } = await startWithSet(s);
    await s.training.updateSet(set.id, { weightKg: 100, reps: 10 });
    const preview = await s.warmupCalculator.preview(
      set.id,
      defaultWarmupConfiguration('kg'),
    );
    const ids = await s.warmupCalculator.apply(preview.request);
    const ops = await s.db.all<SyncOperation>(
      'SELECT * FROM sync_queue ORDER BY rowid',
    );
    await pg.exec('set role authenticated');
    for (const op of ops)
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    expect((await push(ops.at(-1)!, owner)).rows[0]?.result).toBe('DUPLICATE');
    const remote = await pg.query<{
      payload: {
        id: string;
        type: string;
        completedAt: string | null;
        weightKg: number;
        position: number;
      };
    }>(
      "select payload from public.workout_sets order by (payload->>'position')::int",
    );
    expect(remote.rows.map((r) => r.payload.id)).toEqual([...ids, set.id]);
    expect(remote.rows.map((r) => r.payload.weightKg)).toEqual([
      40, 60, 80, 100,
    ]);
    expect(
      remote.rows
        .slice(0, 3)
        .every(
          (r) => r.payload.type === 'WARMUP' && r.payload.completedAt === null,
        ),
    ).toBe(true);
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (await pg.query('select * from public.workout_sets')).rows,
    ).toHaveLength(0);
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});

it('syncs media metadata and tombstones idempotently with strict payloads and owner isolation', async () => {
  const owner = randomUUID();
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const w = await s.training.start('Private media');
    await s.training.finish(w.id);
    s.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
    const media = await s.workoutMedia.add(w.id, photoSource);
    await s.workoutMedia.caption(media.id, 'Technique');
    await s.workoutMedia.remove(media.id);
    const ops = await s.db.all<SyncOperation>(
      'SELECT * FROM sync_queue ORDER BY rowid',
    );
    await pg.exec('set role authenticated');
    for (const op of ops.filter((op) => op.entity_type !== 'workout_media'))
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    const first = ops.find((op) => op.entity_type === 'workout_media')!;
    for (const invalid of [
      { uri: 'file:///private/photo.png' },
      { sizeBytes: 0 },
      { sizeBytes: 21 * 1024 * 1024 },
      { kind: 'VIDEO' },
    ])
      await expect(
        push(
          {
            ...first,
            payload: JSON.stringify({
              ...JSON.parse(first.payload),
              ...invalid,
            }),
          },
          owner,
        ),
      ).rejects.toThrow();
    await expect(
      push(
        {
          ...first,
          payload: JSON.stringify({
            ...JSON.parse(first.payload),
            workoutId: randomUUID(),
          }),
        },
        owner,
      ),
    ).rejects.toThrow('foreign key');
    for (const op of ops.filter((op) => op.entity_type === 'workout_media'))
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    expect((await push(ops.at(-1)!, owner)).rows[0]?.result).toBe('DUPLICATE');
    const remote = await pg.query<{
      payload: { caption: string; deletedAt: string };
    }>('select payload from public.workout_media where id=$1', [media.id]);
    expect(remote.rows[0]?.payload).toMatchObject({
      caption: 'Technique',
      deletedAt: s.clock.value,
    });
    expect(JSON.stringify(remote.rows)).not.toContain('file://');
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (await pg.query('select * from public.workout_media')).rows,
    ).toHaveLength(0);
    await expect(pg.query('delete from public.workout_media')).rejects.toThrow(
      'permission denied',
    );
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});

let pg: PGlite;
const ownerA = randomUUID();
const ownerB = randomUUID();
it('syncs programs, repeated routine occurrences, starts and tombstones with owner constraints', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const routine = await s.routines.create('Push');
    const exercise = await s.training.createExercise(exerciseInput);
    await s.routines.addExercise(routine.id, exercise.id);
    const program = await s.programs.create('PPL');
    const entry = await s.programs.addRoutine(program.id, routine.id);
    await s.programs.addRoutine(program.id, routine.id);
    const copy = await s.programs.duplicate(program.id, 'Copy');
    const workout = await s.programs.startEntry(entry.id);
    await s.programs.remove(program.id);
    const ops = await s.db.all<SyncOperation>(
      'SELECT * FROM sync_queue ORDER BY rowid',
    );
    await pg.exec('set role authenticated');
    for (const op of ops)
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    expect((await push(ops.at(-1)!, owner)).rows[0]?.result).toBe('DUPLICATE');
    expect(
      (
        await pg.query(
          "select id from public.program_routines where program_id=$1 and payload->>'deletedAt' is null",
          [copy.id],
        )
      ).rows,
    ).toHaveLength(2);
    expect(
      (
        await pg.query('select id from public.workouts where id=$1', [
          workout.id,
        ])
      ).rows,
    ).toHaveLength(1);
    const parentOp = ops.find((op) => op.entity_type === 'programs')!;
    const foreignId = randomUUID();
    await push(
      {
        ...parentOp,
        operation_id: randomUUID(),
        entity_id: foreignId,
        base_revision: 0,
        payload: JSON.stringify({
          ...JSON.parse(parentOp.payload),
          id: foreignId,
          ownerId: ownerB,
          revision: 1,
        }),
      },
      ownerB,
    );
    const childOp = ops.find((op) => op.entity_type === 'program_routines')!;
    const fakeId = randomUUID();
    await expect(
      push(
        {
          ...childOp,
          operation_id: randomUUID(),
          entity_id: fakeId,
          base_revision: 0,
          payload: JSON.stringify({
            ...JSON.parse(childOp.payload),
            id: fakeId,
            programId: foreignId,
            revision: 1,
          }),
        },
        owner,
      ),
    ).rejects.toThrow('foreign key');
    await s.routines.remove(routine.id);
    for (const op of (
      await s.db.all<SyncOperation>('SELECT * FROM sync_queue ORDER BY rowid')
    ).slice(ops.length))
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    expect(
      (
        await pg.query(
          "select id from public.program_routines where program_id=$1 and payload->>'deletedAt' is null",
          [copy.id],
        )
      ).rows,
    ).toHaveLength(0);
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (await pg.query('select * from public.programs where id=$1', [copy.id]))
        .rows,
    ).toHaveLength(0);
    await expect(
      pg.query('delete from public.program_routines'),
    ).rejects.toThrow('permission denied');
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});
it('syncs folder membership and safe deletion, and enforces owner-only folder references', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const folder = await s.routineFolders.create('PPL');
    const other = await s.routineFolders.create('Travel');
    const routine = await s.routines.create('Push', folder.id);
    const exercise = await s.training.createExercise(exerciseInput);
    await s.routines.addExercise(routine.id, exercise.id);
    const workout = await s.workoutTemplates.startRoutine(routine.id);
    await s.routineFolders.rename(folder.id, 'Training');
    await s.routineFolders.moveRoutine(routine.id, other.id);
    await s.routineFolders.remove(other.id);
    const ops = await s.db.all<SyncOperation>(
      'SELECT * FROM sync_queue ORDER BY rowid',
    );
    await pg.exec('set role authenticated');
    for (const op of ops)
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    expect((await push(ops.at(-1)!, owner)).rows[0]?.result).toBe('DUPLICATE');
    expect(
      (
        await pg.query<{ folder_id: string | null }>(
          'select folder_id from public.routines where id=$1',
          [routine.id],
        )
      ).rows[0]?.folder_id,
    ).toBeNull();
    expect(
      (
        await pg.query('select id from public.workouts where id=$1', [
          workout.id,
        ])
      ).rows,
    ).toHaveLength(1);
    const folderOp = ops.find((op) => op.entity_type === 'routine_folders')!;
    const foreignId = randomUUID();
    await push(
      {
        ...folderOp,
        operation_id: randomUUID(),
        entity_id: foreignId,
        base_revision: 0,
        payload: JSON.stringify({
          ...JSON.parse(folderOp.payload),
          id: foreignId,
          ownerId: ownerB,
          revision: 1,
        }),
      },
      ownerB,
    );
    const routineOp = ops.find((op) => op.entity_type === 'routines')!;
    const fakeId = randomUUID();
    await expect(
      push(
        {
          ...routineOp,
          operation_id: randomUUID(),
          entity_id: fakeId,
          base_revision: 0,
          payload: JSON.stringify({
            ...JSON.parse(routineOp.payload),
            id: fakeId,
            folderId: foreignId,
            revision: 1,
          }),
        },
        owner,
      ),
    ).rejects.toThrow('foreign key');
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (
        await pg.query('select * from public.routine_folders where id=$1', [
          folder.id,
        ])
      ).rows,
    ).toHaveLength(0);
    await expect(
      pg.query('delete from public.routine_folders'),
    ).rejects.toThrow('permission denied');
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});
it('syncs group creation, copies and tombstones with owner and parent constraints', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const w = await s.training.start('Superset');
    const members = [];
    for (const name of ['Press', 'Fly', 'Row']) {
      const exercise = await s.training.createExercise({
        ...exerciseInput,
        name,
      });
      members.push(await s.training.addExercise(w.id, exercise.id));
    }
    const original = await s.supersets.create(
      { workoutId: w.id },
      members.map((e) => e.id),
      90,
    );
    await s.supersets.updateRest(original.id, 120);
    await s.training.finish(w.id);
    const routine = await s.workoutTemplates.saveAsRoutine(w.id, 'Model');
    const active = await s.workoutTemplates.startRoutine(routine.id);
    const copied = (await s.training.state()).groups.find(
      (g) => g.workoutId === active.id,
    )!;
    await s.routines.remove(routine.id);
    const operations = await s.db.all<SyncOperation>(
      'select * from sync_queue order by rowid',
    );
    await pg.exec('set role authenticated');
    for (const op of operations)
      expect((await push(op, owner)).rows[0]?.result).toBe('APPLIED');
    expect((await push(operations.at(-1)!, owner)).rows[0]?.result).toBe(
      'DUPLICATE',
    );
    expect(
      (
        await pg.query(
          'select id from public.workout_exercises where superset_group_id=$1',
          [copied.id],
        )
      ).rows,
    ).toHaveLength(3);
    const templateGroups = await pg.query<{ payload: { deletedAt: string } }>(
      'select payload from public.superset_groups where routine_id=$1',
      [routine.id],
    );
    expect(templateGroups.rows[0]?.payload.deletedAt).toBeTruthy();
    const fakeId = randomUUID();
    const base = operations.find((op) => op.entity_type === 'superset_groups')!;
    await expect(
      push(
        {
          ...base,
          operation_id: randomUUID(),
          entity_id: fakeId,
          base_revision: 0,
          payload: JSON.stringify({
            ...JSON.parse(base.payload),
            id: fakeId,
            revision: 1,
            restSeconds: -1,
          }),
        },
        owner,
      ),
    ).rejects.toThrow();
    const childOp = operations.find(
      (op) => op.entity_type === 'workout_exercises',
    )!;
    const childId = randomUUID();
    await expect(
      push(
        {
          ...childOp,
          operation_id: randomUUID(),
          entity_id: childId,
          base_revision: 0,
          payload: JSON.stringify({
            ...JSON.parse(childOp.payload),
            id: childId,
            revision: 1,
            supersetGroupId: copied.id,
          }),
        },
        owner,
      ),
    ).rejects.toThrow('foreign key');
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (
        await pg.query('select * from public.superset_groups where id=$1', [
          copied.id,
        ])
      ).rows,
    ).toHaveLength(0);
    await expect(
      pg.query('delete from public.superset_groups'),
    ).rejects.toThrow('permission denied');
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});
beforeAll(async () => {
  pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth, public to authenticated, anon;
    grant execute on function auth.uid() to authenticated, anon;
    alter default privileges in schema public grant truncate, references, trigger on tables to anon, authenticated;
  `);
  for (const file of readdirSync('supabase/migrations')
    .filter((name) => name.endsWith('.sql'))
    .sort())
    await pg.exec(readFileSync(`supabase/migrations/${file}`, 'utf8'));
  await pg.query('insert into auth.users(id) values ($1),($2)', [
    ownerA,
    ownerB,
  ]);
}, 30000);
afterAll(async () => {
  await pg.close();
});
it('keeps internal helpers off the API while retaining authenticated policy checks', async () => {
  const { rows } = await pg.query(`
    select
      has_table_privilege('anon', 'public.profiles', 'truncate') as anon_truncate,
      has_table_privilege('authenticated', 'public.profiles', 'truncate') as user_truncate,
      has_function_privilege('authenticated', 'public.active_admin_role(uuid)', 'execute') as lookup_role,
      has_schema_privilege('authenticated', 'gymtrack_private', 'usage') as internal_access,
      to_regprocedure('public.is_blocked_between(uuid,uuid)') as social_rpc,
      to_regprocedure('public.is_following_active(uuid,uuid)') as follow_rpc,
      to_regprocedure('public.is_active_admin(uuid)') as admin_rpc,
      has_function_privilege('anon', 'public.pull_owner_changes(text,timestamptz,uuid,int)', 'execute') as anonymous_pull
  `);
  expect(rows[0]).toEqual({
    anon_truncate: false,
    user_truncate: false,
    lookup_role: false,
    internal_access: false,
    social_rpc: null,
    follow_rpc: null,
    admin_rpc: null,
    anonymous_pull: false,
  });
  try {
    await pg.exec('set role authenticated');
    await pg.query("select set_config('request.jwt.claim.sub', $1, false)", [
      randomUUID(),
    ]);
    expect((await pg.query('select 1 from public.admin_roles')).rows).toEqual(
      [],
    );
    await pg.query('select 1 from public.posts limit 1');
  } finally {
    await pg.exec('reset role');
  }
});
async function push(op: SyncOperation, userId: string = ownerA) {
  await pg.query("select set_config('request.jwt.claim.sub', $1, false)", [
    userId,
  ]);
  return pg.query<{ result: string }>(
    'select public.apply_local_operation($1,$2,$3,$4,$5::jsonb) as result',
    [
      op.operation_id,
      op.entity_type,
      op.entity_id,
      op.base_revision,
      op.payload,
    ],
  );
}
it('applies actual local outbox payloads to PostgreSQL and handles duplicate/conflicting writes', async () => {
  const s = await setup(':memory:', ownerA);
  try {
    const { set } = await startWithSet(s);
    await s.training.updateSet(set.id, { weightKg: 100, reps: 8, rpe: 8 });
    await s.training.completeSet(set.id, true);
    await s.nutrition.quickAdd({
      name: 'Meal',
      diaryDate: '2026-09-05',
      meal: 'Lunch',
      nutrients: { energy_kcal: { value: 99, unit: 'kcal' } },
    });
    const ops = await s.db.all<SyncOperation>(
      'select * from sync_queue order by rowid',
    );
    await pg.exec('set role authenticated');
    for (const op of ops)
      expect((await push(op)).rows[0]?.result).toBe('APPLIED');
    const last = ops.at(-1)!;
    expect((await push(last)).rows[0]?.result).toBe('DUPLICATE');
    expect(
      (await push({ ...last, operation_id: randomUUID() })).rows[0]?.result,
    ).toBe('CONFLICT');
    await expect(
      push({ ...last, operation_id: randomUUID() }, ownerB),
    ).rejects.toThrow('INVALID_PAYLOAD');
    await pg.query("select set_config('request.jwt.claim.sub', $1, false)", [
      ownerB,
    ]);
    expect((await pg.query('select * from public.workouts')).rows).toHaveLength(
      0,
    );
    await pg.query("select set_config('request.jwt.claim.sub', $1, false)", [
      ownerA,
    ]);
    expect((await pg.query('select * from public.workouts')).rows).toHaveLength(
      1,
    );
    await expect(
      pg.query("update public.workouts set payload='{}'"),
    ).rejects.toThrow('permission denied');
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});
it('refuses unauthenticated access and injected table names', async () => {
  const s = await setup(':memory:', ownerB);
  try {
    await s.training.start('B');
    const op = (await s.db.all<SyncOperation>('select * from sync_queue'))[0]!;
    await pg.exec('set role authenticated');
    await expect(push(op, '')).rejects.toThrow('AUTH_REQUIRED');
    await pg.query("select set_config('request.jwt.claim.sub', $1, false)", [
      ownerB,
    ]);
    await expect(
      pg.query(
        "select public.apply_local_operation($1,'workouts; drop table profiles',$2,0,$3)",
        [randomUUID(), op.entity_id, op.payload],
      ),
    ).rejects.toThrow('INVALID_ENTITY');
    const parent = await pg.query<{ id: string }>(
      'select id from public.workouts',
    );
    expect(parent.rows).toHaveLength(0);
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});
it('enforces composite ownership foreign keys and rejects invalid set values', async () => {
  const s = await setup(':memory:', ownerB);
  try {
    const { set, item } = await startWithSet(s);
    const ops = await s.db.all<SyncOperation>(
      'select * from sync_queue order by rowid',
    );
    const parentA = (
      await pg.query<{ id: string }>(
        'select id from public.workout_exercises where owner_id=$1 limit 1',
        [ownerA],
      )
    ).rows[0]!;
    await pg.exec('set role authenticated');
    for (const op of ops.filter((op) => op.entity_type !== 'workout_sets'))
      await push(op, ownerB);
    const setOp = ops.find((op) => op.entity_id === set.id)!;
    await expect(
      push(
        {
          ...setOp,
          payload: JSON.stringify({ ...set, workoutExerciseId: parentA.id }),
        },
        ownerB,
      ),
    ).rejects.toThrow('foreign key');
    await expect(
      push(
        {
          ...setOp,
          payload: JSON.stringify({
            ...set,
            workoutExerciseId: item.id,
            reps: -1,
          }),
        },
        ownerB,
      ),
    ).rejects.toThrow('set_values');
    await expect(
      push(
        { ...setOp, payload: JSON.stringify({ ...set, reps: null }) },
        ownerB,
      ),
    ).rejects.toThrow();
    await expect(
      push(
        { ...setOp, payload: JSON.stringify({ ...set, reps: '8' }) },
        ownerB,
      ),
    ).rejects.toThrow();
    expect((await push(setOp, ownerB)).rows[0]?.result).toBe('APPLIED');
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});
it('syncs routines, copied workouts and tombstones through the migrated RPC with ownership isolation', async () => {
  const owner = randomUUID();
  await pg.query('insert into auth.users(id) values ($1)', [owner]);
  const s = await setup(':memory:', owner);
  try {
    const { exercise } = await startWithSet(s);
    const active = (await s.training.state()).active!;
    await s.training.finish(active.id);
    const routine = await s.routines.create('Remote routine');
    const item = await s.routines.addExercise(routine.id, exercise.id);
    const template = (await s.routines.detail(routine.id)).exercises[0]!
      .sets[0]!;
    await s.routines.updateSet(template.id, { reps: 8, weightKg: 100 });
    await s.routines.updateExercise(item.id, { restSeconds: 180 });
    const workout = await s.workoutTemplates.startRoutine(routine.id);
    await s.routines.remove(routine.id);
    await pg.exec('set role authenticated');
    const engine = new SyncEngine(
      s.db,
      {
        push: async (op) =>
          (await push(op, owner)).rows[0]!.result as
            'APPLIED' | 'DUPLICATE' | 'CONFLICT',
      },
      owner,
      () => s.clock.value,
    );
    await engine.flush();
    expect(
      await s.db.all("SELECT * FROM sync_queue WHERE status!='SYNCED'"),
    ).toHaveLength(0);
    const remote = await pg.query<{ payload: { deletedAt: string | null } }>(
      'select payload from public.routines where id=$1',
      [routine.id],
    );
    expect(remote.rows[0]?.payload.deletedAt).toBe(s.clock.value);
    expect(
      (
        await pg.query<{ routine_id: string }>(
          'select routine_id from public.workouts where id=$1',
          [workout.id],
        )
      ).rows[0]?.routine_id,
    ).toBe(routine.id);
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerB,
    ]);
    expect(
      (
        await pg.query('select * from public.routines where id=$1', [
          routine.id,
        ])
      ).rows,
    ).toHaveLength(0);
    await expect(pg.query('delete from public.routine_sets')).rejects.toThrow(
      'permission denied',
    );
  } finally {
    await pg.exec('reset role');
    s.close();
  }
});

it('syncs Wave 1 nutrition core entities (meal_slots, user_foods, food_notes, food_reports, enriched diary) with RLS and ownership FKs', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  await pg.query('insert into auth.users(id) values ($1),($2)', [owner, other]);
  const s = await setup(':memory:', owner);
  const sOther = await setup(':memory:', other);
  try {
    const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
    const breakfast = slots[0]!;
    const snack = await s.nutritionCore.createMealSlot({
      label: 'Goûter',
      diaryDate: '2026-09-04',
    });
    await s.nutritionCore.deleteMealSlot(snack.id, {
      diaryDate: '2026-09-07',
      entryIds: [],
    });
    await s.nutritionCore.deleteMealSlot(breakfast.id, {
      diaryDate: '2026-09-06',
      entryIds: [],
    });
    const customFood = await s.nutritionCore.createUserFood({
      name: 'Skyr maison',
      brand: 'Ferme locale',
      barcode: '3017620422003',
      baseQuantity: 100,
      baseUnit: 'g',
      nutrients: {
        energy_kcal: { value: 63, unit: 'kcal' },
        protein: { value: 11, unit: 'g' },
        carbohydrates: { value: 4, unit: 'g' },
        fat: { value: 0.2, unit: 'g' },
        calcium: { value: 110, unit: 'mg' },
      },
      servings: [
        {
          id: 'pot-150g',
          label: '1 pot (150 g)',
          unit: 'serving',
          amount: 1,
          gramWeight: 150,
          isDefault: true,
        },
      ],
    });
    const canonical = (
      await s.nutritionCore.searchFoods({ query: 'Skyr maison' })
    ).items[0]!.food;
    const entry = await s.nutritionCore.quickLogFood({
      food: canonical,
      diaryDate: '2026-09-05',
      mealSlotId: breakfast.id,
      servingId: 'pot-150g',
      servings: 1.5,
      note: 'Post-training',
    });
    const mealNote = await s.nutritionCore.saveFoodNote({
      diaryDate: '2026-09-05',
      mealSlotId: breakfast.id,
      content: 'Very filling',
    });
    const dailyNote = await s.nutritionCore.saveFoodNote({
      diaryDate: '2026-09-05',
      mealSlotId: null,
      content: 'Private daily note',
    });
    const report = await s.nutritionCore.submitFoodReport({
      provider: 'OPEN_FOOD_FACTS',
      externalId: '3017620422003',
      barcode: '3017620422003',
      foodName: 'Skyr maison',
      reason: 'INCORRECT_MACROS',
      suggestedNutrients: { protein: { value: 11.5, unit: 'g' } },
      comment: 'Updated packaging label',
    });

    await pg.exec('set role authenticated');
    const engine = new SyncEngine(
      s.db,
      {
        push: async (op) =>
          (await push(op, owner)).rows[0]!.result as
            'APPLIED' | 'DUPLICATE' | 'CONFLICT',
      },
      owner,
      () => s.clock.value,
    );
    await engine.flush();
    expect(
      await s.db.all("SELECT * FROM sync_queue WHERE status!='SYNCED'"),
    ).toHaveLength(0);

    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ]);
    expect(
      (await pg.query('select id from public.meal_slots')).rows,
    ).toHaveLength(5);
    const mealDates = await pg.query<{ id: string; payload: unknown }>(
      'select id, payload from public.meal_slots where id in ($1, $2)',
      [breakfast.id, snack.id],
    );
    expect(
      mealDates.rows.find((row) => row.id === breakfast.id)?.payload,
    ).toMatchObject({
      hiddenDates: ['2026-09-06'],
    });
    expect(
      mealDates.rows.find((row) => row.id === snack.id)?.payload,
    ).toMatchObject({
      visibleFrom: '2026-09-04',
      hiddenFrom: '2026-09-07',
    });
    expect(
      (
        await pg.query('select id from public.user_foods where id=$1', [
          customFood.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query('select id from public.food_notes where id in ($1,$2)', [
          mealNote.id,
          dailyNote.id,
        ])
      ).rows,
    ).toHaveLength(2);
    expect(
      (
        await pg.query('select id from public.food_reports where id=$1', [
          report.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query<{ meal_slot_id: string }>(
          'select meal_slot_id from public.food_diary_entries where id=$1',
          [entry.id],
        )
      ).rows[0]?.meal_slot_id,
    ).toBe(breakfast.id);

    // Cross-owner RLS isolation on all 4 new tables
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    for (const table of [
      'meal_slots',
      'user_foods',
      'food_notes',
      'food_reports',
    ]) {
      expect(
        (
          await pg.query(`select * from public.${table} where owner_id=$1`, [
            owner,
          ])
        ).rows,
      ).toHaveLength(0);
      await expect(pg.query(`delete from public.${table}`)).rejects.toThrow(
        'permission denied',
      );
    }

    // Cross-owner meal_slot FK rejected on food_notes and food_diary_entries
    const badNoteId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'food_notes',
          entity_id: badNoteId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badNoteId,
            ownerId: other,
            revision: 1,
            createdAt: sOther.clock.value,
            updatedAt: sOther.clock.value,
            diaryDate: '2026-09-05',
            mealSlotId: breakfast.id,
            content: 'Spoofed slot',
            isPrivate: true,
            deletedAt: null,
          }),
        },
        other,
      ),
    ).rejects.toThrow('foreign key');

    // Invalid servings / non-private note rejected by JSONB check constraints
    const badDiaryId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'food_diary_entries',
          entity_id: badDiaryId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badDiaryId,
            ownerId: other,
            revision: 1,
            createdAt: sOther.clock.value,
            updatedAt: sOther.clock.value,
            diaryDate: '2026-09-05',
            meal: 'Lunch',
            name: 'Invalid servings',
            grams: 100,
            source: 'CUSTOM',
            foodId: null,
            nutrients: { energy_kcal: { value: 100, unit: 'kcal' } },
            loggedAt: sOther.clock.value,
            deletedAt: null,
            servings: -2,
          }),
        },
        other,
      ),
    ).rejects.toThrow('diary_optional_wave1_values');
  } finally {
    await pg.exec('reset role');
    s.close();
    sOther.close();
  }
});

it('syncs Wave 2 entities (saved_meals, saved_meal_items, recipes, recipe_ingredients, nutrition_goals, daily_nutrition_overrides) with RLS, composite FKs and JSONB checks', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  await pg.query('insert into auth.users(id) values ($1),($2)', [owner, other]);
  const s = await setup(':memory:', owner);
  const sOther = await setup(':memory:', other);
  try {
    const slots = await s.nutritionCore.ensureDefaultMealSlots('en');
    const lunch = slots[1]!;

    const meal = await s.nutritionAdvanced.createSavedMeal({
      name: 'Chicken Rice Bowl',
      defaultMealSlotId: lunch.id,
      tags: ['high-protein'],
      items: [
        {
          foodProvider: 'INTERNAL',
          foodExternalId: 'chicken-breast',
          foodName: 'Chicken Breast',
          servingDescription: '150 g',
          servings: 1.5,
          nutrients: {
            energy_kcal: { value: 247.5, unit: 'kcal' },
            protein: { value: 46.5, unit: 'g' },
            carbohydrates: { value: 0, unit: 'g' },
            fat: { value: 5.4, unit: 'g' },
          },
        },
      ],
    });
    const recipe = await s.nutritionAdvanced.createRecipe({
      name: 'Protein Oats',
      totalServings: 2,
      totalYieldGrams: 400,
      prepMinutes: 5,
      instructions: ['Mix and chill'],
      sourceType: 'MANUAL',
      ingredients: [
        {
          foodProvider: 'INTERNAL',
          foodExternalId: 'oats',
          foodName: 'Rolled Oats',
          servingDescription: '100 g',
          servings: 1,
          gramWeight: 100,
          nutrients: {
            energy_kcal: { value: 389, unit: 'kcal' },
            protein: { value: 16.9, unit: 'g' },
            carbohydrates: { value: 66.3, unit: 'g' },
            fat: { value: 6.9, unit: 'g' },
          },
        },
      ],
    });
    const goal = await s.nutritionAdvanced.saveNutritionGoal({
      mode: 'PERCENTAGE',
      targetCalories: 2400,
      proteinPct: 30,
      carbsPct: 45,
      fatPct: 25,
      carbDisplayMode: 'NET_CARBS',
      netCarbsRegion: 'US',
      dashboardMode: 'BALANCED',
      exerciseCalorieMode: 'PERCENTAGE',
      exerciseCaloriePercent: 50,
    });
    const override = await s.nutritionAdvanced.setDailyNutritionOverride({
      diaryDate: '2026-09-14',
      dayType: 'TRAINING',
      note: 'Heavy squat day',
    });

    await pg.exec('set role authenticated');
    const engine = new SyncEngine(
      s.db,
      {
        push: async (op) =>
          (await push(op, owner)).rows[0]!.result as
            'APPLIED' | 'DUPLICATE' | 'CONFLICT',
      },
      owner,
      () => s.clock.value,
    );
    await engine.flush();
    expect(
      await s.db.all("SELECT * FROM sync_queue WHERE status!='SYNCED'"),
    ).toHaveLength(0);

    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ]);
    expect(
      (
        await pg.query('select id from public.saved_meals where id=$1', [
          meal.meal.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query(
          'select id from public.saved_meal_items where saved_meal_id=$1',
          [meal.meal.id],
        )
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query('select id from public.recipes where id=$1', [
          recipe.recipe.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query(
          'select id from public.recipe_ingredients where recipe_id=$1',
          [recipe.recipe.id],
        )
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query('select id from public.nutrition_goals where id=$1', [
          goal.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query(
          'select id from public.daily_nutrition_overrides where id=$1',
          [override.id],
        )
      ).rows,
    ).toHaveLength(1);

    // Cross-owner RLS isolation on all 6 Wave 2 tables
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    for (const table of [
      'saved_meals',
      'saved_meal_items',
      'recipes',
      'recipe_ingredients',
      'nutrition_goals',
      'daily_nutrition_overrides',
    ]) {
      expect(
        (
          await pg.query(`select * from public.${table} where owner_id=$1`, [
            owner,
          ])
        ).rows,
      ).toHaveLength(0);
      await expect(pg.query(`delete from public.${table}`)).rejects.toThrow(
        'permission denied',
      );
    }

    // Cross-owner composite FK rejected on recipe_ingredients
    const spoofedIngId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'recipe_ingredients',
          entity_id: spoofedIngId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: spoofedIngId,
            ownerId: other,
            revision: 1,
            createdAt: sOther.clock.value,
            updatedAt: sOther.clock.value,
            recipeId: recipe.recipe.id,
            position: 0,
            foodProvider: 'INTERNAL',
            foodName: 'Spoofed',
            servingDescription: '100 g',
            servings: 1,
            nutrients: { energy_kcal: { value: 100, unit: 'kcal' } },
            foodSnapshot: { name: 'Spoofed' },
          }),
        },
        other,
      ),
    ).rejects.toThrow('foreign key');

    // Invalid percentage macro sum (90% != 100%) rejected by nutrition_goals CHECK
    const badGoalId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'nutrition_goals',
          entity_id: badGoalId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badGoalId,
            ownerId: other,
            revision: 1,
            createdAt: sOther.clock.value,
            updatedAt: sOther.clock.value,
            mode: 'PERCENTAGE',
            targetCalories: 2000,
            proteinG: 150,
            carbsG: 200,
            fatG: 44,
            proteinPct: 30,
            carbsPct: 40,
            fatPct: 20,
            carbDisplayMode: 'TOTAL_CARBS',
            netCarbsRegion: 'EU',
            dashboardMode: 'MACROS',
            exerciseCalorieMode: 'OFF',
            active: true,
          }),
        },
        other,
      ),
    ).rejects.toThrow();
  } finally {
    await pg.exec('reset role');
    s.close();
    sOther.close();
  }
});

it('syncs Wave 3 entities (water, activity, steps, weight, measurements, completions, fasting) with RLS, composite FKs and JSONB checks', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  await pg.query('insert into auth.users(id) values ($1),($2)', [owner, other]);
  const s = await setup(':memory:', owner);
  const sOther = await setup(':memory:', other);
  try {
    const types = await s.healthProgress.ensureDefaultMeasurementTypes('en');
    const waist = types[0]!;

    const water = await s.healthProgress.logWater({
      diaryDate: '2026-09-15',
      amountMl: 500,
    });
    const activity = await s.healthProgress.logActivity({
      diaryDate: '2026-09-15',
      activityType: 'RUNNING',
      label: 'Morning 5K',
      durationMinutes: 28,
      distanceMeters: 5000,
      caloriesEstimated: 310,
      source: 'STRAVA',
      externalEventId: 'strava-999',
    });
    const steps = await s.healthProgress.logSteps({
      diaryDate: '2026-09-15',
      steps: 9200,
      source: 'MANUAL_CARDIO',
    });
    const weight = await s.healthProgress.logWeight({
      diaryDate: '2026-09-15',
      weightKg: 77.6,
      bodyFatPercent: 14.5,
    });
    const measurement = await s.healthProgress.logMeasurement({
      measurementTypeId: waist.id,
      diaryDate: '2026-09-15',
      valueCanonical: 81.5,
    });
    const completion = await s.healthProgress.completeDay({
      diaryDate: '2026-09-15',
      totalCalories: 2300,
      goalCalories: 2400,
    });
    const plan = await s.healthProgress.saveFastingPlan({
      protocol: '16_8',
      enabled: true,
      nonMedicalAcknowledged: true,
    });
    const fast = await s.healthProgress.startFast({ planId: plan.id });

    await pg.exec('set role authenticated');
    const engine = new SyncEngine(
      s.db,
      {
        push: async (op) =>
          (await push(op, owner)).rows[0]!.result as
            'APPLIED' | 'DUPLICATE' | 'CONFLICT',
      },
      owner,
      () => s.clock.value,
    );
    await engine.flush();
    expect(
      await s.db.all("SELECT * FROM sync_queue WHERE status!='SYNCED'"),
    ).toHaveLength(0);

    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ]);
    expect(
      (
        await pg.query('select id from public.water_logs where id=$1', [
          water.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query('select id from public.activity_entries where id=$1', [
          activity.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query('select id from public.step_entries where id=$1', [
          steps.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query('select id from public.weight_entries where id=$1', [
          weight.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query(
          'select id from public.measurement_entries where id=$1',
          [measurement.id],
        )
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query('select id from public.daily_completions where id=$1', [
          completion.completion.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query('select id from public.fasting_plans where id=$1', [
          plan.id,
        ])
      ).rows,
    ).toHaveLength(1);
    expect(
      (
        await pg.query('select id from public.fasting_logs where id=$1', [
          fast.id,
        ])
      ).rows,
    ).toHaveLength(1);

    // Cross-owner RLS isolation on all 9 Wave 3 tables
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    for (const table of [
      'water_logs',
      'activity_entries',
      'step_entries',
      'weight_entries',
      'measurement_types',
      'measurement_entries',
      'daily_completions',
      'fasting_plans',
      'fasting_logs',
    ]) {
      expect(
        (
          await pg.query(`select * from public.${table} where owner_id=$1`, [
            owner,
          ])
        ).rows,
      ).toHaveLength(0);
      await expect(pg.query(`delete from public.${table}`)).rejects.toThrow(
        'permission denied',
      );
    }

    // Cross-owner composite FK rejected on measurement_entries
    const spoofedEntryId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'measurement_entries',
          entity_id: spoofedEntryId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: spoofedEntryId,
            ownerId: other,
            revision: 1,
            createdAt: sOther.clock.value,
            updatedAt: sOther.clock.value,
            measurementTypeId: waist.id,
            diaryDate: '2026-09-15',
            valueCanonical: 80,
            unit: 'cm',
            loggedAt: sOther.clock.value,
          }),
        },
        other,
      ),
    ).rejects.toThrow('foreign key');

    // Invalid fasting_plans (fastingHours + eatingHours > 24) rejected by CHECK
    const badPlanId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'fasting_plans',
          entity_id: badPlanId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badPlanId,
            ownerId: other,
            revision: 1,
            createdAt: sOther.clock.value,
            updatedAt: sOther.clock.value,
            protocol: 'CUSTOM',
            fastingHours: 20,
            eatingHours: 10,
            enabled: true,
            nonMedicalAcknowledged: true,
          }),
        },
        other,
      ),
    ).rejects.toThrow();
  } finally {
    await pg.exec('reset role');
    s.close();
    sOther.close();
  }
});

it('runs 2-device bidirectional sync via PGlite RPCs (user_profiles, pull_owner_changes, get_remote_entity), enforces RLS, and converges after explicit conflict resolution', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1), ($2)', [
    owner,
    other,
  ]);
  const deviceA = await setup(':memory:', owner);
  const deviceB = await setup(':memory:', owner);

  const makePgliteTransport = (
    actingOwner: string,
  ): BidirectionalSyncTransport => ({
    applyOperation: async (op): Promise<PushOperationResult> => {
      try {
        const res = await push(op, actingOwner);
        const value = res.rows[0]?.result;
        if (
          value === 'APPLIED' ||
          value === 'DUPLICATE' ||
          value === 'CONFLICT'
        ) {
          return value;
        }
        return 'PERMANENT_ERROR';
      } catch {
        return 'PERMANENT_ERROR';
      }
    },
    pullOwnerChanges: async ({
      entityType,
      sinceUpdatedAt,
      sinceId,
      limit,
    }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        actingOwner,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.pull_owner_changes($1, $2::timestamptz, $3::uuid, $4::int)',
        [entityType, sinceUpdatedAt, sinceId, limit + 1],
      );
      const hasMore = res.rows.length > limit;
      const slice = hasMore ? res.rows.slice(0, limit) : res.rows;
      return {
        rows: slice.map((r) => ({
          id: r.id,
          ownerId: r.owner_id,
          revision: Number(r.revision),
          payload: r.payload,
          updatedAt:
            r.updated_at instanceof Date
              ? r.updated_at.toISOString()
              : new Date(r.updated_at).toISOString(),
        })),
        hasMore,
      };
    },
    getRemoteEntity: async ({ entityType, entityId }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        actingOwner,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.get_remote_entity($1, $2::uuid)',
        [entityType, entityId],
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        ownerId: row.owner_id,
        revision: Number(row.revision),
        payload: row.payload,
        updatedAt:
          row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : new Date(row.updated_at).toISOString(),
      };
    },
  });

  try {
    // Device A creates onboarding profile + workout + set offline
    await deviceA.authSync.saveOnboardingStep({
      step: 0,
      patch: {
        displayName: 'Jordan Sync',
        username: 'jordan_sync',
        trainingInterest: 'running',
      },
    });
    await deviceA.authSync.completeOnboarding({
      heightCm: 178,
      weightKg: 76,
      fitnessGoal: 'STRENGTH',
    });
    const { workout } = await startWithSet(deviceA);

    await pg.exec('set role authenticated');

    // Device A pushes to PGlite
    const transportA = makePgliteTransport(owner);
    const transportB = makePgliteTransport(owner);
    const pushA = await syncBidirectional(deviceA.db, owner, transportA, {
      now: () => deviceA.clock.value,
      compact: true,
    });
    expect(pushA.pushedApplied).toBeGreaterThanOrEqual(4);
    expect(pushA.pushedConflicts).toBe(0);
    expect(pushA.unresolvedConflictCount).toBe(0);

    // Device B pulls all changes cleanly into its real SQLite v12 DB without generating outbox ops
    const pullB = await syncBidirectional(deviceB.db, owner, transportB, {
      now: () => deviceB.clock.value,
    });
    expect(pullB.pull.rowsApplied).toBeGreaterThanOrEqual(4);
    expect(await deviceB.authSync.getUserProfile()).toMatchObject({
      displayName: 'Jordan Sync',
      trainingInterest: 'running',
    });
    expect((await deviceB.repo.get('workouts', workout.id)).title).toBe(
      'Test workout',
    );
    expect((await getSyncStatusSummary(deviceB.db, owner)).pending).toBe(0);

    // Cross-owner RLS isolation on user_profiles, pull_owner_changes, and get_remote_entity
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    expect(
      (await pg.query('select * from public.user_profiles')).rows,
    ).toHaveLength(0);
    await expect(pg.query('delete from public.user_profiles')).rejects.toThrow(
      'permission denied',
    );
    expect(
      (
        await pg.query(
          "select * from public.pull_owner_changes('user_profiles', null, null, 50)",
        )
      ).rows,
    ).toHaveLength(0);
    expect(
      (
        await pg.query(
          "select * from public.pull_owner_changes('workouts', null, null, 50)",
        )
      ).rows,
    ).toHaveLength(0);
    expect(
      (
        await pg.query(
          "select * from public.get_remote_entity('workouts', $1::uuid)",
          [workout.id],
        )
      ).rows,
    ).toHaveLength(0);
    // Reject invalid entity allowlist
    await expect(
      pg.query(
        "select * from public.pull_owner_changes('sync_receipts', null, null, 10)",
      ),
    ).rejects.toThrow('INVALID_ENTITY');

    // Concurrent offline edits on the same workout from Device A & Device B
    deviceA.clock.value = '2026-09-05T12:10:00.000Z';
    deviceB.clock.value = '2026-09-05T12:11:00.000Z';
    await deviceA.training.editWorkout(workout.id, { notes: 'Device A notes' });
    await deviceB.training.editWorkout(workout.id, { notes: 'Device B notes' });

    // Device A syncs first -> succeeds (revision 2 on PGlite)
    const syncA2 = await syncBidirectional(deviceA.db, owner, transportA, {
      now: () => deviceA.clock.value,
    });
    expect(syncA2.pushedApplied).toBe(1);
    expect(syncA2.pushedConflicts).toBe(0);

    // Device B syncs -> detects real conflict, does NOT silently overwrite local notes
    const syncB2 = await syncBidirectional(deviceB.db, owner, transportB, {
      now: () => deviceB.clock.value,
    });
    expect(syncB2.pushedConflicts).toBe(1);
    expect(syncB2.unresolvedConflictCount).toBe(1);
    expect((await deviceB.repo.get('workouts', workout.id)).notes).toBe(
      'Device B notes',
    );

    const openConflicts = await listOpenSyncConflicts(deviceB.db, owner);
    expect(openConflicts).toHaveLength(1);
    const conflict = openConflicts[0]!;
    expect(conflict.remotePayload?.notes).toBe('Device A notes');
    expect(conflict.localPayload.notes).toBe('Device B notes');

    // Device B explicitly resolves via MERGED and re-syncs
    deviceB.clock.value = '2026-09-05T12:15:00.000Z';
    await resolveSyncConflict(deviceB.db, owner, {
      operationId: conflict.operationId,
      resolution: 'MERGED',
      mergedPayload: {
        ...conflict.localPayload,
        revision: conflict.remoteRevision + 1,
        notes: 'Device A + Device B merged',
        updatedAt: deviceB.clock.value,
      },
      now: deviceB.clock.value,
    });

    const syncB3 = await syncBidirectional(deviceB.db, owner, transportB, {
      now: () => deviceB.clock.value,
    });
    expect(syncB3.pushedApplied).toBe(1);
    expect(syncB3.unresolvedConflictCount).toBe(0);

    // Device A pulls -> both SQLite v12 databases converge to exact same merged revision
    deviceA.clock.value = '2026-09-05T12:16:00.000Z';
    const syncA3 = await syncBidirectional(deviceA.db, owner, transportA, {
      now: () => deviceA.clock.value,
    });
    expect(syncA3.pull.rowsApplied).toBeGreaterThanOrEqual(1);
    const finalA = await deviceA.repo.get('workouts', workout.id);
    const finalB = await deviceB.repo.get('workouts', workout.id);
    expect(finalA.notes).toBe('Device A + Device B merged');
    expect(finalB.notes).toBe('Device A + Device B merged');
    expect(finalA.revision).toBe(finalB.revision);
  } finally {
    await pg.exec('reset role');
    deviceA.close();
    deviceB.close();
  }
});

it('syncs Wave 5 entities (progress_photos, meal_plans, meal_plan_days, meal_plan_meals, grocery_lists, grocery_items, pantry_items) with strict PRIVATE photo checks, composite FKs, and RLS', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  await pg.query('insert into auth.users(id) values ($1),($2)', [owner, other]);
  const deviceA = await setup(':memory:', owner);
  const deviceB = await setup(':memory:', owner);

  const makeTransport = (userId: string): BidirectionalSyncTransport => ({
    applyOperation: async (operation) => {
      try {
        const res = await push(operation, userId);
        const result = res.rows[0]?.result;
        if (
          result === 'APPLIED' ||
          result === 'DUPLICATE' ||
          result === 'CONFLICT'
        ) {
          return result as PushOperationResult;
        }
        return 'PERMANENT_ERROR';
      } catch {
        return 'PERMANENT_ERROR';
      }
    },
    pullOwnerChanges: async ({
      entityType,
      sinceUpdatedAt,
      sinceId,
      limit,
    }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        userId,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.pull_owner_changes($1, $2::timestamptz, $3::uuid, $4::int)',
        [entityType, sinceUpdatedAt, sinceId, limit + 1],
      );
      const hasMore = res.rows.length > limit;
      return {
        rows: res.rows.slice(0, limit).map((row) => ({
          id: row.id,
          ownerId: row.owner_id,
          revision: Number(row.revision),
          payload: row.payload,
          updatedAt:
            row.updated_at instanceof Date
              ? row.updated_at.toISOString()
              : new Date(row.updated_at).toISOString(),
        })),
        hasMore,
      };
    },
    getRemoteEntity: async ({ entityType, entityId }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        userId,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.get_remote_entity($1, $2::uuid)',
        [entityType, entityId],
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        ownerId: row.owner_id,
        revision: Number(row.revision),
        payload: row.payload,
        updatedAt:
          row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : new Date(row.updated_at).toISOString(),
      };
    },
  });

  try {
    // 1. Seed real Wave 5 entities through services on Device A
    deviceA.photoFiles.set('file:///source/front.png', pngHeader);
    const addedPhoto =
      await deviceA.planningPhotos.progressPhotos.addProgressPhoto({
        source: { uri: 'file:///source/front.png', width: 1080, height: 1440 },
        diaryDate: '2026-09-05',
        pose: 'FRONT',
        weightKgSnapshot: 78.5,
      });

    await deviceA.planningPhotos.pantry.upsert({
      name: 'Basmati Rice',
      quantity: 500,
      unit: 'g',
      category: 'GRAINS',
    });

    const planDetails = await deviceA.planningPhotos.mealPlanner.generate({
      name: 'Cut Plan W1',
      startDate: '2026-09-05',
      daysCount: 2,
      targetCalories: 2100,
      targetProteinG: 160,
      targetCarbsG: 200,
      targetFatG: 65,
      mealsPerDay: 3,
      budgetLevel: 'MEDIUM',
    });

    const grocery = await deviceA.planningPhotos.grocery.generateFromMealPlan({
      mealPlanId: planDetails.plan.id,
      name: 'Cut Groceries',
    });
    expect(grocery.items.length).toBeGreaterThan(0);

    await pg.exec('set role authenticated');

    // 2. Push from Device A & pull to Device B via real PGlite 41-table RPCs
    const transportA = makeTransport(owner);
    const transportB = makeTransport(owner);
    const pushRes = await syncBidirectional(deviceA.db, owner, transportA, {
      now: () => deviceA.clock.value,
    });
    expect(pushRes.pushedConflicts).toBe(0);
    expect(pushRes.pushedPermanentErrors).toBe(0);
    expect(pushRes.pushedApplied).toBeGreaterThanOrEqual(10);

    const pullRes = await syncBidirectional(deviceB.db, owner, transportB, {
      now: () => deviceB.clock.value,
    });
    expect(pullRes.pull.entityTypesPulled).toBe(64);
    expect(pullRes.pull.rowsApplied).toBe(pushRes.pushedApplied);
    expect((await deviceB.planningPhotos.mealPlanner.list()).length).toBe(1);
    expect((await deviceB.planningPhotos.grocery.listLists()).length).toBe(1);
    expect((await deviceB.planningPhotos.pantry.list()).length).toBe(1);
    expect(
      (await deviceB.repo.get('progress_photos', addedPhoto.photo.id))
        .visibility,
    ).toBe('PRIVATE');

    // 3. Reject non-PRIVATE progress photo payload at Postgres CHECK level
    const badPhotoId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: owner,
          entity_type: 'progress_photos',
          entity_id: badPhotoId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badPhotoId,
            ownerId: owner,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            diaryDate: '2026-09-05',
            pose: 'FRONT',
            visibility: 'PUBLIC',
            mimeType: 'image/png',
            byteSize: 1024,
            capturedAt: deviceA.clock.value,
            deletedAt: null,
          }),
        },
        owner,
      ),
    ).rejects.toThrow();

    // 4. Strict owner_read RLS + revoked writes on all 7 tables + cross-owner FK rejection
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    for (const table of [
      'progress_photos',
      'meal_plans',
      'meal_plan_days',
      'meal_plan_meals',
      'grocery_lists',
      'grocery_items',
      'pantry_items',
    ]) {
      expect(
        (await pg.query(`select * from public.${table}`)).rows,
      ).toHaveLength(0);
      await expect(pg.query(`delete from public.${table}`)).rejects.toThrow(
        'permission denied',
      );
    }

    // Cross-owner composite FK rejected on meal_plan_days & grocery_lists
    const spoofDayId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'meal_plan_days',
          entity_id: spoofDayId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: spoofDayId,
            ownerId: other,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            mealPlanId: planDetails.plan.id,
            dayIndex: 0,
            diaryDate: '2026-09-05',
            deletedAt: null,
          }),
        },
        other,
      ),
    ).rejects.toThrow('foreign key');

    const spoofGroceryId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'grocery_lists',
          entity_id: spoofGroceryId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: spoofGroceryId,
            ownerId: other,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            name: 'Spoofed Grocery',
            mealPlanId: planDetails.plan.id,
            status: 'ACTIVE',
            deletedAt: null,
          }),
        },
        other,
      ),
    ).rejects.toThrow('foreign key');

    // Local-only progress_photo_files is never accepted by sync RPCs
    await expect(
      pg.query(
        "select * from public.pull_owner_changes('progress_photo_files', null, null, 10)",
      ),
    ).rejects.toThrow('INVALID_ENTITY');
  } finally {
    await pg.exec('reset role');
    deviceA.close();
    deviceB.close();
  }
});

it('syncs Wave 6 optional health entities (optional_medication_logs, optional_side_effect_logs) with strict PRIVATE health checks and RLS while keeping temp_ai_images local-only', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  await pg.query('insert into auth.users(id) values ($1),($2)', [owner, other]);
  const deviceA = await setup(':memory:', owner);
  const deviceB = await setup(':memory:', owner);

  const makeTransport = (userId: string): BidirectionalSyncTransport => ({
    applyOperation: async (operation) => {
      try {
        const res = await push(operation, userId);
        const result = res.rows[0]?.result;
        if (
          result === 'APPLIED' ||
          result === 'DUPLICATE' ||
          result === 'CONFLICT'
        ) {
          return result as PushOperationResult;
        }
        return 'PERMANENT_ERROR';
      } catch {
        return 'PERMANENT_ERROR';
      }
    },
    pullOwnerChanges: async ({
      entityType,
      sinceUpdatedAt,
      sinceId,
      limit,
    }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        userId,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.pull_owner_changes($1, $2::timestamptz, $3::uuid, $4::int)',
        [entityType, sinceUpdatedAt, sinceId, limit + 1],
      );
      const hasMore = res.rows.length > limit;
      return {
        rows: res.rows.slice(0, limit).map((row) => ({
          id: row.id,
          ownerId: row.owner_id,
          revision: Number(row.revision),
          payload: row.payload,
          updatedAt:
            row.updated_at instanceof Date
              ? row.updated_at.toISOString()
              : new Date(row.updated_at).toISOString(),
        })),
        hasMore,
      };
    },
    getRemoteEntity: async ({ entityType, entityId }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        userId,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.get_remote_entity($1, $2::uuid)',
        [entityType, entityId],
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        ownerId: row.owner_id,
        revision: Number(row.revision),
        payload: row.payload,
        updatedAt:
          row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : new Date(row.updated_at).toISOString(),
      };
    },
  });

  try {
    // 1. Seed optional health entities via services on Device A
    await deviceA.aiSmartHealth.medication.savePrefs({
      enabled: true,
      nonMedicalAcknowledged: true,
      medicationLabel: 'Weekly GLP-1',
    });
    const medLog = await deviceA.aiSmartHealth.medication.logDose({
      medicationName: 'Weekly GLP-1',
      category: 'GLP1',
      doseValue: 0.5,
      doseUnit: 'mg',
      takenAt: deviceA.clock.value,
      diaryDate: '2026-09-05',
    });
    const seLog = await deviceA.aiSmartHealth.medication.logSideEffect({
      diaryDate: '2026-09-05',
      loggedAt: deviceA.clock.value,
      symptom: 'NAUSEA',
      severity: 2,
    });

    await pg.exec('set role authenticated');

    // 2. Push from Device A & pull into Device B via 64-table PGlite RPCs
    const transportA = makeTransport(owner);
    const transportB = makeTransport(owner);
    const pushRes = await syncBidirectional(deviceA.db, owner, transportA, {
      now: () => deviceA.clock.value,
    });
    expect(pushRes.pushedConflicts).toBe(0);
    expect(pushRes.pushedPermanentErrors).toBe(0);
    expect(pushRes.pushedApplied).toBe(2);

    const pullRes = await syncBidirectional(deviceB.db, owner, transportB, {
      now: () => deviceB.clock.value,
    });
    expect(pullRes.pull.entityTypesPulled).toBe(64);
    expect(pullRes.pull.rowsApplied).toBe(pushRes.pushedApplied);
    expect(
      (await deviceB.repo.get('optional_medication_logs', medLog.id))
        .visibility,
    ).toBe('PRIVATE');
    expect(
      (await deviceB.repo.get('optional_side_effect_logs', seLog.id)).severity,
    ).toBe(2);

    // 3. Reject visibility != 'PRIVATE' on both optional health tables
    const badMedId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: owner,
          entity_type: 'optional_medication_logs',
          entity_id: badMedId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badMedId,
            ownerId: owner,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            medicationName: 'Exposed',
            category: 'GLP1',
            doseValue: 0.5,
            doseUnit: 'mg',
            takenAt: deviceA.clock.value,
            diaryDate: '2026-09-05',
            visibility: 'PUBLIC',
            deletedAt: null,
          }),
        },
        owner,
      ),
    ).rejects.toThrow();

    const badSeId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: owner,
          entity_type: 'optional_side_effect_logs',
          entity_id: badSeId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badSeId,
            ownerId: owner,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            diaryDate: '2026-09-05',
            loggedAt: deviceA.clock.value,
            symptom: 'FATIGUE',
            severity: 3,
            visibility: 'FRIENDS',
            deletedAt: null,
          }),
        },
        owner,
      ),
    ).rejects.toThrow();

    // 4. Strict owner_read RLS + revoked writes on both private health tables
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    for (const table of [
      'optional_medication_logs',
      'optional_side_effect_logs',
    ]) {
      expect(
        (await pg.query(`select * from public.${table}`)).rows,
      ).toHaveLength(0);
      await expect(pg.query(`delete from public.${table}`)).rejects.toThrow(
        'permission denied',
      );
    }

    // Local-only temp_ai_images is never accepted by sync RPCs
    await expect(
      pg.query(
        "select * from public.pull_owner_changes('temp_ai_images', null, null, 10)",
      ),
    ).rejects.toThrow('INVALID_ENTITY');
  } finally {
    await pg.exec('reset role');
    deviceA.close();
    deviceB.close();
  }
});

it('syncs Wave 7 social/community/sharing/notifications entities across 62-table RPCs with block-aware visibility RLS, privacy checks, composite FKs, and server rate-limit RPC', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  const thirdUser = randomUUID();
  await pg.query('insert into auth.users(id) values ($1),($2),($3)', [
    owner,
    other,
    thirdUser,
  ]);
  const deviceA = await setup(':memory:', owner);
  const deviceB = await setup(':memory:', owner);

  const makeTransport = (userId: string): BidirectionalSyncTransport => ({
    applyOperation: async (operation) => {
      try {
        const res = await push(operation, userId);
        const result = res.rows[0]?.result;
        if (
          result === 'APPLIED' ||
          result === 'DUPLICATE' ||
          result === 'CONFLICT'
        ) {
          return result as PushOperationResult;
        }
        return 'PERMANENT_ERROR';
      } catch {
        return 'PERMANENT_ERROR';
      }
    },
    pullOwnerChanges: async ({
      entityType,
      sinceUpdatedAt,
      sinceId,
      limit,
    }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        userId,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.pull_owner_changes($1, $2::timestamptz, $3::uuid, $4::int)',
        [entityType, sinceUpdatedAt, sinceId, limit + 1],
      );
      const hasMore = res.rows.length > limit;
      return {
        rows: res.rows.slice(0, limit).map((row) => ({
          id: row.id,
          ownerId: row.owner_id,
          revision: Number(row.revision),
          payload: row.payload,
          updatedAt:
            row.updated_at instanceof Date
              ? row.updated_at.toISOString()
              : new Date(row.updated_at).toISOString(),
        })),
        hasMore,
      };
    },
    getRemoteEntity: async ({ entityType, entityId }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        userId,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.get_remote_entity($1, $2::uuid)',
        [entityType, entityId],
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        ownerId: row.owner_id,
        revision: Number(row.revision),
        payload: row.payload,
        updatedAt:
          row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : new Date(row.updated_at).toISOString(),
      };
    },
  });

  try {
    // 1. Seed real Wave 7 entities via services on Device A
    const follow = await deviceA.social.graph.follow({ followeeId: thirdUser });
    const req = await deviceA.social.graph.sendFollowRequest({
      targetId: other,
    });
    const publicPost = await deviceA.social.feed.createPost({
      visibility: 'PUBLIC',
      body: 'Wave 7 public post visible until blocked',
    });
    const privatePost = await deviceA.social.feed.createPost({
      visibility: 'PRIVATE',
      body: 'Wave 7 private post only visible to owner',
    });
    const ex = await deviceA.training.createExercise(exerciseInput);
    const started = await deviceA.training.start('Push PR Day');
    const wEx = await deviceA.training.addExercise(started.id, ex.id);
    const addedSet = await deviceA.training.addSet(wEx.id);
    await deviceA.training.updateSet(addedSet.id, {
      weightKg: 100,
      reps: 5,
    });
    await deviceA.training.completeSet(addedSet.id, true);
    await deviceA.training.finish(started.id);
    const workoutPost = await deviceA.social.feed.publishWorkoutPost({
      workoutId: started.id,
      visibility: 'PUBLIC',
      caption: 'Solid push day',
      hideWeights: false,
    });
    await deviceA.social.feed.toggleLike({
      targetType: 'POST',
      targetId: publicPost.id,
      reaction: 'FIRE',
    });
    await deviceA.social.feed.addComment({
      targetType: 'POST',
      targetId: publicPost.id,
      body: 'Great consistency!',
    });
    const report = await deviceA.social.feed.submitReport({
      targetType: 'USER',
      targetId: thirdUser,
      reason: 'SPAM',
      details: 'Test report',
    });
    const createdGroup = await deviceA.social.groups.create({
      name: 'Strength Crew',
      slug: 'strength-crew',
      visibility: 'PUBLIC',
      requiresPostModeration: false,
    });
    const groupPost = await deviceA.social.groups.createPost({
      groupId: createdGroup.group.id,
      authorId: owner,
      title: 'Welcome',
      body: 'Approved group post',
    });
    const groupComment = await deviceA.social.groups.addComment({
      groupPostId: groupPost.id,
      authorId: owner,
      body: 'First group comment',
    });
    const notif = await deviceA.social.notifications.deliver({
      type: 'STREAK_MILESTONE',
      title: '7-day streak',
      body: 'Keep going!',
    });
    const perm = await deviceA.social.diarySharing.createPermission({
      scope: 'ACCESS_LINK',
      shareCalories: true,
      shareMacros: true,
      shareFoods: true,
      shareWater: false,
    });
    const createdLink = await deviceA.social.diarySharing.createLink({
      permissionId: perm.id,
      label: 'Coach link',
    });

    await pg.exec('set role authenticated');

    // 2. Push from Device A & pull into Device B via 62-table PGlite RPCs
    const transportA = makeTransport(owner);
    const transportB = makeTransport(owner);
    const pushRes = await syncBidirectional(deviceA.db, owner, transportA, {
      now: () => deviceA.clock.value,
    });
    expect(pushRes.pushedConflicts).toBe(0);
    expect(pushRes.pushedPermanentErrors).toBe(0);
    expect(pushRes.pushedApplied).toBeGreaterThanOrEqual(15);

    const pullRes = await syncBidirectional(deviceB.db, owner, transportB, {
      now: () => deviceB.clock.value,
    });
    expect(pullRes.pull.entityTypesPulled).toBe(64);
    expect(pullRes.pull.rowsApplied).toBe(20);
    expect((await deviceB.repo.get('follows', follow.id)).status).toBe(
      'ACTIVE',
    );
    expect((await deviceB.repo.get('follow_requests', req.id)).status).toBe(
      'PENDING',
    );
    expect((await deviceB.repo.get('posts', publicPost.id)).visibility).toBe(
      'PUBLIC',
    );
    expect(
      (await deviceB.repo.get('workout_posts', workoutPost.id)).workoutId,
    ).toBe(started.id);
    expect(
      (await deviceB.repo.get('community_groups', createdGroup.group.id)).slug,
    ).toBe('strength-crew');
    expect(
      (await deviceB.repo.get('group_comments', groupComment.id)).groupPostId,
    ).toBe(groupPost.id);
    expect((await deviceB.repo.get('reports', report.id)).status).toBe('OPEN');
    expect((await deviceB.repo.get('notifications', notif!.id)).type).toBe(
      'STREAK_MILESTONE',
    );
    expect(
      (await deviceB.repo.get('diary_share_permissions', perm.id)).shareNotes,
    ).toBe(false);
    expect(
      (await deviceB.repo.get('share_links', createdLink.link.id)).permissionId,
    ).toBe(perm.id);

    // 3. Visibility-aware RLS + bidirectional block enforcement
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    // Before block: other sees owner's PUBLIC post & PUBLIC workout_post & PUBLIC group post, NOT PRIVATE post
    const visiblePostsBefore = await pg.query<{ id: string }>(
      'select id from public.posts',
    );
    expect(visiblePostsBefore.rows.map((r) => r.id)).toEqual([publicPost.id]);
    expect(
      (await pg.query('select id from public.workout_posts')).rows,
    ).toHaveLength(1);
    expect(
      (await pg.query('select id from public.group_posts')).rows,
    ).toHaveLength(1);
    // Strict owner_read tables remain invisible to other
    for (const privateTable of [
      'follows',
      'follow_requests',
      'blocks',
      'group_members',
      'reports',
      'notifications',
      'diary_share_permissions',
      'share_links',
    ]) {
      expect(
        (await pg.query(`select * from public.${privateTable}`)).rows,
      ).toHaveLength(0);
    }

    // Owner blocks `other` and syncs the block to PostgreSQL
    await deviceA.social.graph.block({ blockedId: other, reason: 'Privacy' });
    const blockPush = await syncBidirectional(deviceA.db, owner, transportA, {
      now: () => deviceA.clock.value,
    });
    expect(blockPush.pushedPermanentErrors).toBe(0);

    // After block: other sees 0 rows across posts, workout_posts, community_groups, group_posts, group_comments, likes, comments
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    for (const visibleTable of [
      'posts',
      'workout_posts',
      'community_groups',
      'group_posts',
      'group_comments',
      'likes',
      'comments',
    ]) {
      expect(
        (await pg.query(`select * from public.${visibleTable}`)).rows,
      ).toHaveLength(0);
    }

    // Direct writes revoked on all 15 syncable tables
    for (const table of [
      'follows',
      'follow_requests',
      'blocks',
      'posts',
      'workout_posts',
      'community_groups',
      'group_members',
      'group_posts',
      'group_comments',
      'likes',
      'comments',
      'reports',
      'notifications',
      'diary_share_permissions',
      'share_links',
    ]) {
      await expect(pg.query(`delete from public.${table}`)).rejects.toThrow(
        'permission denied',
      );
    }

    // 4. Strict CHECK constraints: shareNotes=true, shareMedication=true, self-follow, self-block rejected
    const badPermNotesId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: owner,
          entity_type: 'diary_share_permissions',
          entity_id: badPermNotesId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badPermNotesId,
            ownerId: owner,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            scope: 'FRIENDS',
            shareCalories: true,
            shareMacros: true,
            shareFoods: true,
            shareWater: false,
            shareNotes: true,
            shareMedication: false,
            deletedAt: null,
          }),
        },
        owner,
      ),
    ).rejects.toThrow();

    const badPermMedId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: owner,
          entity_type: 'diary_share_permissions',
          entity_id: badPermMedId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badPermMedId,
            ownerId: owner,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            scope: 'FRIENDS',
            shareCalories: true,
            shareMacros: true,
            shareFoods: true,
            shareWater: false,
            shareNotes: false,
            shareMedication: true,
            deletedAt: null,
          }),
        },
        owner,
      ),
    ).rejects.toThrow();

    const selfBlockId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: owner,
          entity_type: 'blocks',
          entity_id: selfBlockId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: selfBlockId,
            ownerId: owner,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            blockerId: owner,
            blockedId: owner,
            deletedAt: null,
          }),
        },
        owner,
      ),
    ).rejects.toThrow();

    // 5. Cross-owner composite FK rejection on group_members & share_links
    const spoofMemberId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'group_members',
          entity_id: spoofMemberId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: spoofMemberId,
            ownerId: other,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            groupId: createdGroup.group.id,
            userId: other,
            role: 'MEMBER',
            status: 'ACTIVE',
            joinedAt: deviceA.clock.value,
            deletedAt: null,
          }),
        },
        other,
      ),
    ).rejects.toThrow('foreign key');

    const spoofLinkId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: other,
          entity_type: 'share_links',
          entity_id: spoofLinkId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: spoofLinkId,
            ownerId: other,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            permissionId: perm.id,
            tokenHash: 'a'.repeat(64),
            accessCount: 0,
            deletedAt: null,
          }),
        },
        other,
      ),
    ).rejects.toThrow('foreign key');

    // 6. Server-side check_rate_limit RPC (§225) & non-synced table exclusion
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ]);
    const rl1 = await pg.query<{
      allowed: boolean;
      current_count: number;
      remaining: number;
    }>("select * from public.check_rate_limit('POST_CREATE', 2, 60)");
    expect(rl1.rows[0]?.allowed).toBe(true);
    expect(rl1.rows[0]?.current_count).toBe(1);
    expect(rl1.rows[0]?.remaining).toBe(1);

    const rl2 = await pg.query<{
      allowed: boolean;
      current_count: number;
      remaining: number;
    }>("select * from public.check_rate_limit('POST_CREATE', 2, 60)");
    expect(rl2.rows[0]?.allowed).toBe(true);
    expect(rl2.rows[0]?.current_count).toBe(2);
    expect(rl2.rows[0]?.remaining).toBe(0);

    const rl3 = await pg.query<{
      allowed: boolean;
      current_count: number;
      remaining: number;
    }>("select * from public.check_rate_limit('POST_CREATE', 2, 60)");
    expect(rl3.rows[0]?.allowed).toBe(false);
    expect(rl3.rows[0]?.current_count).toBe(2);
    expect(rl3.rows[0]?.remaining).toBe(0);

    // Direct access to server rate_limit_buckets is revoked
    await expect(
      pg.query('select * from public.rate_limit_buckets'),
    ).rejects.toThrow('permission denied');

    // Local-only tables are never accepted by sync RPCs
    await expect(
      pg.query(
        "select * from public.pull_owner_changes('notification_preferences', null, null, 10)",
      ),
    ).rejects.toThrow('INVALID_ENTITY');
    await expect(
      pg.query(
        "select * from public.pull_owner_changes('rate_limit_buckets', null, null, 10)",
      ),
    ).rejects.toThrow('INVALID_ENTITY');
    expect(privatePost.visibility).toBe('PRIVATE');
  } finally {
    await pg.exec('reset role');
    deviceA.close();
    deviceB.close();
  }
});

it('syncs Wave 8 ecosystem/GDPR/personalization entities across 62-push / 64-pull RPCs, rejects PULL_ONLY_ENTITY pushes, pulls server-verified subscriptions/entitlements, and enforces RLS & storage policies', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  await pg.query('insert into auth.users(id) values ($1),($2)', [owner, other]);
  const deviceA = await setup(':memory:', owner);
  const deviceB = await setup(':memory:', owner);

  const makeTransport = (userId: string): BidirectionalSyncTransport => ({
    applyOperation: async (operation) => {
      try {
        const res = await push(operation, userId);
        const result = res.rows[0]?.result;
        if (
          result === 'APPLIED' ||
          result === 'DUPLICATE' ||
          result === 'CONFLICT'
        ) {
          return result as PushOperationResult;
        }
        return 'PERMANENT_ERROR';
      } catch {
        return 'PERMANENT_ERROR';
      }
    },
    pullOwnerChanges: async ({
      entityType,
      sinceUpdatedAt,
      sinceId,
      limit,
    }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        userId,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.pull_owner_changes($1, $2::timestamptz, $3::uuid, $4::int)',
        [entityType, sinceUpdatedAt, sinceId, limit + 1],
      );
      const hasMore = res.rows.length > limit;
      return {
        rows: res.rows.slice(0, limit).map((row) => ({
          id: row.id,
          ownerId: row.owner_id,
          revision: Number(row.revision),
          payload: row.payload,
          updatedAt:
            row.updated_at instanceof Date
              ? row.updated_at.toISOString()
              : new Date(row.updated_at).toISOString(),
        })),
        hasMore,
      };
    },
    getRemoteEntity: async ({ entityType, entityId }) => {
      await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
        userId,
      ]);
      const res = await pg.query<{
        id: string;
        owner_id: string;
        revision: string | number;
        payload: Record<string, unknown>;
        updated_at: Date | string;
      }>(
        'select id, owner_id, revision, payload, updated_at from public.get_remote_entity($1, $2::uuid)',
        [entityType, entityId],
      );
      const row = res.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        ownerId: row.owner_id,
        revision: Number(row.revision),
        payload: row.payload,
        updatedAt:
          row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : new Date(row.updated_at).toISOString(),
      };
    },
  });

  try {
    // 1. Seed the 4 push+pull Wave 8 entities via services on Device A
    const conn = await deviceA.ecosystemPlatform.integrations.connect({
      provider: 'STRAVA',
      scopes: ['workouts'],
      externalAccountLabel: 'athlete-42',
    });
    const adj = await deviceA.repo.db.transaction((tx) =>
      deviceA.repo.save(
        'activity_adjustments',
        {
          ...deviceA.repo.base(),
          diaryDate: '2026-09-05',
          source: 'STRAVA',
          externalEventId: 'strava-run-99',
          rawCalories: 420,
          deduplicatedCalories: 320,
          appliedBonusCalories: 160,
          reason: '50% deduplicated bonus',
          deletedAt: null,
        },
        tx,
      ),
    );
    const consent = await deviceA.ecosystemPlatform.gdpr.recordConsent({
      consentType: 'ANALYTICS',
      version: '2026-09-v1',
      granted: true,
    });
    const homePrefs =
      await deviceA.ecosystemPlatform.personalization.saveHomePreferences({
        compactMode: true,
      });

    // 2. Server-side (superuser/service-role) inserts verified subscription & entitlement for `owner`
    const subId = randomUUID();
    const subPayload = {
      id: subId,
      ownerId: owner,
      revision: 1,
      createdAt: deviceA.clock.value,
      updatedAt: deviceA.clock.value,
      tier: 'PRO',
      status: 'ACTIVE',
      billingProvider: 'STRIPE',
      currentPeriodStart: '2026-09-01T00:00:00.000Z',
      currentPeriodEnd: '2026-10-01T00:00:00.000Z',
      cancelAtPeriodEnd: false,
      verifiedAt: deviceA.clock.value,
      deletedAt: null,
    };
    await pg.query(
      'insert into public.subscriptions(id, owner_id, revision, payload) values ($1, $2, 1, $3::jsonb)',
      [subId, owner, JSON.stringify(subPayload)],
    );

    const entId = randomUUID();
    const entPayload = {
      id: entId,
      ownerId: owner,
      revision: 1,
      createdAt: deviceA.clock.value,
      updatedAt: deviceA.clock.value,
      featureKey: 'MEAL_SCAN',
      enabled: true,
      sourceTier: 'PRO',
      expiresAt: '2026-10-01T00:00:00.000Z',
      verifiedAt: deviceA.clock.value,
      deletedAt: null,
    };
    await pg.query(
      'insert into public.entitlements(id, owner_id, revision, payload) values ($1, $2, 1, $3::jsonb)',
      [entId, owner, JSON.stringify(entPayload)],
    );

    await pg.exec('set role authenticated');

    // 3. Push 4 pushable entities from Device A & pull all 64 entity types into Device B
    const transportA = makeTransport(owner);
    const transportB = makeTransport(owner);
    const pushRes = await syncBidirectional(deviceA.db, owner, transportA, {
      now: () => deviceA.clock.value,
    });
    expect(pushRes.pushedConflicts).toBe(0);
    expect(pushRes.pushedPermanentErrors).toBe(0);
    expect(pushRes.pushedApplied).toBe(4);

    const pullRes = await syncBidirectional(deviceB.db, owner, transportB, {
      now: () => deviceB.clock.value,
    });
    expect(pullRes.pull.entityTypesPulled).toBe(64);
    expect(pullRes.pull.rowsApplied).toBe(6);
    expect(
      (await deviceB.repo.get('health_connections', conn.id))
        .shareNutritionDefault,
    ).toBe(false);
    expect(
      (await deviceB.repo.get('activity_adjustments', adj.id))
        .appliedBonusCalories,
    ).toBe(160);
    expect(
      (await deviceB.repo.get('consent_records', consent.id)).granted,
    ).toBe(true);
    expect(
      (await deviceB.repo.get('home_preferences', homePrefs.id)).compactMode,
    ).toBe(true);

    // Server-verified subscription & entitlement pulled cleanly into Device B
    const activeSubB =
      await deviceB.ecosystemPlatform.subscriptions.getActive();
    expect(activeSubB.tier).toBe('PRO');
    expect(activeSubB.status).toBe('ACTIVE');
    expect(
      await deviceB.ecosystemPlatform.subscriptions.isFeatureEnabled(
        'MEAL_SCAN',
        deviceB.clock.value,
      ),
    ).toBe(true);

    // 4. Client pushes to PULL-ONLY `subscriptions` and `entitlements` MUST be rejected with PULL_ONLY_ENTITY
    const forgedSubId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: owner,
          entity_type: 'subscriptions',
          entity_id: forgedSubId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: forgedSubId,
            ownerId: owner,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            tier: 'PRO_PLUS',
            status: 'ACTIVE',
            billingProvider: 'SERVER_GRANT',
            cancelAtPeriodEnd: false,
            verifiedAt: deviceA.clock.value,
            deletedAt: null,
          }),
        },
        owner,
      ),
    ).rejects.toThrow('PULL_ONLY_ENTITY');

    const forgedEntId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: owner,
          entity_type: 'entitlements',
          entity_id: forgedEntId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: forgedEntId,
            ownerId: owner,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            featureKey: 'GLP1_TRACKING',
            enabled: true,
            sourceTier: 'OVERRIDE',
            verifiedAt: deviceA.clock.value,
            deletedAt: null,
          }),
        },
        owner,
      ),
    ).rejects.toThrow('PULL_ONLY_ENTITY');

    // 5. Strict CHECK rejection: health_connections with shareNutritionDefault=true rejected
    const badConnId = randomUUID();
    await expect(
      push(
        {
          operation_id: randomUUID(),
          owner_id: owner,
          entity_type: 'health_connections',
          entity_id: badConnId,
          base_revision: 0,
          retry_count: 0,
          payload: JSON.stringify({
            id: badConnId,
            ownerId: owner,
            revision: 1,
            createdAt: deviceA.clock.value,
            updatedAt: deviceA.clock.value,
            provider: 'GARMIN',
            status: 'CONNECTED',
            scopes: ['workouts'],
            shareNutritionDefault: true,
            deletedAt: null,
          }),
        },
        owner,
      ),
    ).rejects.toThrow();

    // 6. Strict owner_read RLS & revoked direct writes on all 6 syncable tables + server-only tables
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      other,
    ]);
    for (const table of [
      'activity_adjustments',
      'health_connections',
      'consent_records',
      'home_preferences',
      'subscriptions',
      'entitlements',
    ]) {
      expect(
        (await pg.query(`select * from public.${table}`)).rows,
      ).toHaveLength(0);
      await expect(pg.query(`delete from public.${table}`)).rejects.toThrow(
        'permission denied',
      );
    }

    // Server-only subscription_events completely inaccessible to authenticated clients
    await expect(
      pg.query('select * from public.subscription_events'),
    ).rejects.toThrow('permission denied');

    // All 6 private storage bucket policies seeded & read-only
    const bucketPolicies = await pg.query<{
      bucket: string;
      is_public: boolean;
      require_owner_prefix: boolean;
    }>(
      'select bucket, is_public, require_owner_prefix from public.storage_bucket_policies order by bucket',
    );
    expect(bucketPolicies.rows).toHaveLength(6);
    expect(bucketPolicies.rows.every((r) => !r.is_public)).toBe(true);
    expect(bucketPolicies.rows.every((r) => r.require_owner_prefix)).toBe(true);
    await expect(
      pg.query('delete from public.storage_bucket_policies'),
    ).rejects.toThrow('permission denied');

    // Local-only Wave 8 tables strictly rejected by sync RPCs
    for (const localTable of [
      'search_history',
      'background_jobs',
      'feature_flags_cache',
      'subscription_events',
    ]) {
      await expect(
        pg.query(
          `select * from public.pull_owner_changes('${localTable}', null, null, 10)`,
        ),
      ).rejects.toThrow('INVALID_ENTITY');
    }
  } finally {
    await pg.exec('reset role');
    deviceA.close();
    deviceB.close();
  }
});

it('enforces Wave 9 admin RBAC, transactional admin RPCs, strictly immutable audit logs, RLS, and sync exclusion (PG #18)', async () => {
  const regularUser = randomUUID();
  const supportUser = randomUUID();
  const contentAdmin = randomUUID();
  const moderatorUser = randomUUID();
  const superAdmin = randomUUID();
  await pg.query('insert into auth.users(id) values ($1),($2),($3),($4),($5)', [
    regularUser,
    supportUser,
    contentAdmin,
    moderatorUser,
    superAdmin,
  ]);

  // Assign roles server-side (service role)
  await pg.query(
    `insert into public.admin_roles(user_id, role, granted_by) values
       ($1, 'SUPPORT', $4),
       ($2, 'CONTENT_ADMIN', $4),
       ($3, 'MODERATOR', $4),
       ($4, 'SUPER_ADMIN', null)`,
    [supportUser, contentAdmin, moderatorUser, superAdmin],
  );

  // Seed a food_report and an abuse report owned by regularUser via real push RPC
  const foodReportId = randomUUID();
  const abuseReportId = randomUUID();
  const now = '2026-09-21T12:00:00.000Z';

  try {
    await pg.exec('set role authenticated');

    await push(
      {
        operation_id: randomUUID(),
        owner_id: regularUser,
        entity_type: 'food_reports',
        entity_id: foodReportId,
        base_revision: 0,
        retry_count: 0,
        payload: JSON.stringify({
          id: foodReportId,
          ownerId: regularUser,
          revision: 1,
          createdAt: now,
          updatedAt: now,
          provider: 'INTERNAL',
          externalId: 'oats-1',
          foodName: 'Rolled Oats',
          reason: 'INCORRECT_CALORIES',
          comment: 'Calories mismatch on label',
          status: 'SUBMITTED',
        }),
      },
      regularUser,
    );

    await push(
      {
        operation_id: randomUUID(),
        owner_id: regularUser,
        entity_type: 'reports',
        entity_id: abuseReportId,
        base_revision: 0,
        retry_count: 0,
        payload: JSON.stringify({
          id: abuseReportId,
          ownerId: regularUser,
          revision: 1,
          createdAt: now,
          updatedAt: now,
          reporterId: regularUser,
          targetType: 'USER',
          targetId: supportUser,
          reason: 'SPAM',
          details: 'Spam links',
          status: 'OPEN',
          deletedAt: null,
        }),
      },
      regularUser,
    );

    // 1. Non-admin cannot read or write admin tables, and RPCs reject with ADMIN_ROLE_REQUIRED
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      regularUser,
    ]);
    for (const adminTable of [
      'admin_roles',
      'admin_audit_logs',
      'admin_food_overrides',
    ]) {
      expect(
        (await pg.query(`select * from public.${adminTable}`)).rows,
      ).toHaveLength(0);
      await expect(
        pg.query(`delete from public.${adminTable}`),
      ).rejects.toThrow('permission denied');
    }
    await expect(
      pg.query(
        "select public.admin_verify_food('oats-1', 'INTERNAL', 'Unauthorized attempt')",
      ),
    ).rejects.toThrow('ADMIN_ROLE_REQUIRED');

    // 2. Insufficient role rejected with ADMIN_PERMISSION_DENIED
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      supportUser,
    ]);
    await expect(
      pg.query(
        "select public.admin_verify_food('oats-1', 'INTERNAL', 'Support cannot verify')",
      ),
    ).rejects.toThrow('ADMIN_PERMISSION_DENIED');
    await expect(
      pg.query(
        "select public.admin_moderate_content($1::uuid, 'ACTIONED', 'Support cannot moderate')",
        [abuseReportId],
      ),
    ).rejects.toThrow('ADMIN_PERMISSION_DENIED');

    // 3. CONTENT_ADMIN executes food overrides & food report resolution with atomic audit logs
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      contentAdmin,
    ]);
    const verifyAudit = await pg.query<{ id: string }>(
      "select public.admin_verify_food('oats-1', 'INTERNAL', 'Verified against label') as id",
    );
    expect(verifyAudit.rows[0]?.id).toBeTruthy();

    await pg.query(
      "select public.admin_disable_food('bad-food', 'OPEN_FOOD_FACTS', 'Corrupted nutrition data')",
    );
    await pg.query(
      "select public.admin_merge_duplicate_foods('dup-oats', 'oats-1', 'INTERNAL', 'Merged duplicate entry')",
    );
    await pg.query(
      "select public.admin_resolve_food_report($1::uuid, 'RESOLVED', 'Fixed label calories')",
      [foodReportId],
    );
    await expect(
      pg.query(
        "select public.admin_moderate_content($1::uuid, 'ACTIONED', 'Content admin lacks moderation')",
        [abuseReportId],
      ),
    ).rejects.toThrow('ADMIN_PERMISSION_DENIED');

    // 4. MODERATOR moderates abuse report with atomic audit log
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      moderatorUser,
    ]);
    await pg.query(
      "select public.admin_moderate_content($1::uuid, 'ACTIONED', 'Confirmed spam')",
      [abuseReportId],
    );

    // Active admins can read audit logs (5 entries) & food overrides (3 entries)
    const auditRows = await pg.query<{ id: string; action: string }>(
      'select id, action from public.admin_audit_logs order by created_at asc',
    );
    expect(auditRows.rows.map((r) => r.action)).toEqual([
      'VERIFY_FOOD',
      'DISABLE_FOOD',
      'MERGE_DUPLICATE_FOODS',
      'RESOLVE_FOOD_REPORT',
      'MODERATE_REPORT',
    ]);
    const overrideRows = await pg.query<{ food_key: string; status: string }>(
      'select food_key, status from public.admin_food_overrides order by food_key asc',
    );
    expect(overrideRows.rows).toEqual([
      { food_key: 'INTERNAL:dup-oats', status: 'MERGED' },
      { food_key: 'INTERNAL:oats-1', status: 'VERIFIED' },
      { food_key: 'OPEN_FOOD_FACTS:bad-food', status: 'DISABLED' },
    ]);

    // 5. Client sync RPCs strictly reject admin tables with INVALID_ENTITY
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      superAdmin,
    ]);
    for (const adminTable of [
      'admin_roles',
      'admin_audit_logs',
      'admin_food_overrides',
    ]) {
      const dummyId = randomUUID();
      await expect(
        pg.query(
          'select public.apply_local_operation($1::uuid, $2, $3::uuid, 0, $4::jsonb)',
          [
            randomUUID(),
            adminTable,
            dummyId,
            JSON.stringify({
              id: dummyId,
              ownerId: superAdmin,
              revision: 1,
            }),
          ],
        ),
      ).rejects.toThrow('INVALID_ENTITY');
      await expect(
        pg.query(
          `select * from public.pull_owner_changes('${adminTable}', null, null, 10)`,
        ),
      ).rejects.toThrow('INVALID_ENTITY');
    }

    // 6. Strictly immutable admin_audit_logs: even superuser UPDATE & DELETE raise AUDIT_LOG_IMMUTABLE
    await pg.exec('reset role');
    const firstAuditId = auditRows.rows[0]!.id;
    await expect(
      pg.query(
        "update public.admin_audit_logs set reason = 'tampered' where id = $1::uuid",
        [firstAuditId],
      ),
    ).rejects.toThrow('AUDIT_LOG_IMMUTABLE');
    await expect(
      pg.query('delete from public.admin_audit_logs where id = $1::uuid', [
        firstAuditId,
      ]),
    ).rejects.toThrow('AUDIT_LOG_IMMUTABLE');
  } finally {
    await pg.exec('reset role');
  }
});

it('enforces Wave 10 AI Coach removal (PG #19): drops public.ai_* tables, rejects them with INVALID_ENTITY in sync RPCs, rejects AI_COACH flags, and preserves optional health tables', async () => {
  const owner = randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);

  try {
    // 1. Removed AI Coach tables MUST NOT exist in public schema
    const tablesRes = await pg.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema = 'public'`,
    );
    const tableNames = new Set(tablesRes.rows.map((r) => r.table_name));
    for (const removedTable of [
      'ai_conversations',
      'ai_messages',
      'ai_permissions',
      'ai_generated_drafts',
    ]) {
      expect(tableNames.has(removedTable)).toBe(false);
    }
    // Optional health tables MUST remain intact
    expect(tableNames.has('optional_medication_logs')).toBe(true);
    expect(tableNames.has('optional_side_effect_logs')).toBe(true);

    // 2. Removed AI_COACH feature flag / entitlement MUST be rejected by CHECK constraints
    await expect(
      pg.query(
        `insert into public.feature_flags(flag_key, enabled, min_tier, rollout_percent)
         values ('AI_COACH', true, 'PRO_PLUS', 100)`,
      ),
    ).rejects.toThrow();

    const badEntId = randomUUID();
    await expect(
      pg.query(
        `insert into public.entitlements(id, owner_id, revision, payload)
         values ($1, $2, 1, $3::jsonb)`,
        [
          badEntId,
          owner,
          JSON.stringify({
            id: badEntId,
            ownerId: owner,
            revision: 1,
            createdAt: '2026-09-05T12:00:00.000Z',
            updatedAt: '2026-09-05T12:00:00.000Z',
            featureKey: 'AI_COACH',
            enabled: true,
            sourceTier: 'PRO_PLUS',
            verifiedAt: '2026-09-05T12:00:00.000Z',
            deletedAt: null,
          }),
        ],
      ),
    ).rejects.toThrow();

    // 3. All 3 sync RPCs MUST reject the 4 removed ai_* entity types with INVALID_ENTITY
    await pg.exec('set role authenticated');
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ]);
    for (const removedEntity of [
      'ai_conversations',
      'ai_messages',
      'ai_permissions',
      'ai_generated_drafts',
    ]) {
      const dummyId = randomUUID();
      await expect(
        pg.query(
          'select public.apply_local_operation($1::uuid, $2, $3::uuid, 0, $4::jsonb)',
          [
            randomUUID(),
            removedEntity,
            dummyId,
            JSON.stringify({
              id: dummyId,
              ownerId: owner,
              revision: 1,
            }),
          ],
        ),
      ).rejects.toThrow('INVALID_ENTITY');

      await expect(
        pg.query(
          `select * from public.pull_owner_changes('${removedEntity}', null, null, 10)`,
        ),
      ).rejects.toThrow('INVALID_ENTITY');

      await expect(
        pg.query(
          `select * from public.get_remote_entity('${removedEntity}', $1::uuid)`,
          [dummyId],
        ),
      ).rejects.toThrow('INVALID_ENTITY');
    }
  } finally {
    await pg.exec('reset role');
  }
});

it('Sprint 0 GDPR & Billing hardening (PG #20): survives auth.users delete without FK 23503 and atomically persists billing webhook subscriptions + entitlements', async () => {
  const owner = randomUUID();
  const ownerHash = createHash('sha256').update(owner).digest('hex');
  const reqId = randomUUID();

  await pg.exec('reset role');
  await pg.query('insert into auth.users(id) values ($1)', [owner]);

  try {
    // 1. Transactional apply_billing_webhook_event creates subscription_events + subscriptions + all 10 entitlements
    const entitlementsProPlus = [
      'MEAL_SCAN',
      'VOICE_LOGGING',
      'MEAL_PLANNER',
      'ADVANCED_ANALYTICS',
      'UNLIMITED_ROUTINES',
      'DATA_EXPORT',
      'SOCIAL_LEADERBOARDS',
      'HEALTH_INTEGRATIONS',
      'GLP1_TRACKING',
      'WEB_COMPANION',
    ].map((featureKey) => ({
      featureKey,
      enabled: true,
      sourceTier: 'PRO_PLUS',
      expiresAt: '2027-06-01T00:00:00.000Z',
      verifiedAt: '2026-12-08T10:00:00.000Z',
    }));

    const res1 = await pg.query<{ outcome: string }>(
      `select public.apply_billing_webhook_event(
         $1::uuid, $2::uuid, 'STRIPE', 'BILLING_ACTIVE', 'evt_s0_001',
         $3::jsonb, 'PRO_PLUS', 'ACTIVE', '2027-06-01T00:00:00.000Z'::timestamptz,
         false, '2026-12-08T10:00:00.000Z'::timestamptz, $4::jsonb
       ) as outcome`,
      [
        randomUUID(),
        owner,
        JSON.stringify({ eventId: 'evt_s0_001', tier: 'PRO_PLUS' }),
        JSON.stringify(entitlementsProPlus),
      ],
    );
    expect(res1.rows[0]?.outcome).toBe('APPLIED');

    // Replay same external_event_id -> DUPLICATE without bumping revisions
    const resDup = await pg.query<{ outcome: string }>(
      `select public.apply_billing_webhook_event(
         $1::uuid, $2::uuid, 'STRIPE', 'BILLING_ACTIVE', 'evt_s0_001',
         $3::jsonb, 'PRO_PLUS', 'ACTIVE', '2027-06-01T00:00:00.000Z'::timestamptz,
         false, '2026-12-08T10:00:05.000Z'::timestamptz, $4::jsonb
       ) as outcome`,
      [
        randomUUID(),
        owner,
        JSON.stringify({ eventId: 'evt_s0_001', tier: 'PRO_PLUS' }),
        JSON.stringify(entitlementsProPlus),
      ],
    );
    expect(resDup.rows[0]?.outcome).toBe('DUPLICATE');

    // Second event (EXPIRED) increments revisions to 2 and disables paid entitlements
    const entitlementsFree = entitlementsProPlus.map((e) => ({
      ...e,
      enabled:
        e.featureKey === 'DATA_EXPORT' ||
        e.featureKey === 'SOCIAL_LEADERBOARDS' ||
        e.featureKey === 'HEALTH_INTEGRATIONS',
      sourceTier: 'FREE',
      expiresAt: null,
      verifiedAt: '2026-12-08T11:00:00.000Z',
    }));
    const res2 = await pg.query<{ outcome: string }>(
      `select public.apply_billing_webhook_event(
         $1::uuid, $2::uuid, 'STRIPE', 'BILLING_EXPIRED', 'evt_s0_002',
         $3::jsonb, 'PRO_PLUS', 'EXPIRED', '2026-12-08T11:00:00.000Z'::timestamptz,
         true, '2026-12-08T11:00:00.000Z'::timestamptz, $4::jsonb
       ) as outcome`,
      [
        randomUUID(),
        owner,
        JSON.stringify({ eventId: 'evt_s0_002', status: 'EXPIRED' }),
        JSON.stringify(entitlementsFree),
      ],
    );
    expect(res2.rows[0]?.outcome).toBe('APPLIED');

    // Authenticated client CANNOT invoke apply_billing_webhook_event directly
    await pg.exec('set role authenticated');
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ]);
    await expect(
      pg.query(
        `select public.apply_billing_webhook_event(
           $1::uuid, $2::uuid, 'STRIPE', 'HACK', 'evt_hack',
           '{}'::jsonb, 'PRO_PLUS', 'ACTIVE', null, false, now(), '[]'::jsonb
         )`,
        [randomUUID(), owner],
      ),
    ).rejects.toThrow('permission denied');

    // Authenticated client CAN pull valid server-verified subscriptions & entitlements
    const pulledSubs = await pg.query<{
      revision: string;
      payload: Record<string, unknown>;
    }>(
      "select revision, payload from public.pull_owner_changes('subscriptions', null, null, 10)",
    );
    expect(pulledSubs.rows).toHaveLength(1);
    expect(Number(pulledSubs.rows[0]?.revision)).toBe(2);
    const parsedSub = schemas.subscriptions.parse(pulledSubs.rows[0]?.payload);
    expect(parsedSub.status).toBe('EXPIRED');
    expect(parsedSub.cancelAtPeriodEnd).toBe(true);

    const pulledEnts = await pg.query<{
      revision: string;
      payload: Record<string, unknown>;
    }>(
      "select revision, payload from public.pull_owner_changes('entitlements', null, null, 20)",
    );
    expect(pulledEnts.rows).toHaveLength(10);
    for (const row of pulledEnts.rows) {
      expect(Number(row.revision)).toBe(2);
      const parsedEnt = schemas.entitlements.parse(row.payload);
      if (parsedEnt.featureKey === 'MEAL_SCAN') {
        expect(parsedEnt.enabled).toBe(false);
      }
      if (parsedEnt.featureKey === 'DATA_EXPORT') {
        expect(parsedEnt.enabled).toBe(true);
      }
    }

    // 2. GDPR account_deletion_requests survives auth.users deletion (ON DELETE SET NULL)
    //    and accepts COMPLETED upsert with owner_id = null + SHA-256 owner_id_hash without FK 23503!
    await pg.exec('reset role');
    await pg.query(
      `insert into public.account_deletion_requests(id, owner_id, owner_id_hash, status)
       values ($1::uuid, $2::uuid, $3, 'PROCESSING')`,
      [reqId, owner, ownerHash],
    );

    await pg.query('delete from auth.users where id = $1::uuid', [owner]);

    const afterDelete = await pg.query<{
      id: string;
      owner_id: string | null;
      owner_id_hash: string | null;
      status: string;
    }>(
      'select id, owner_id, owner_id_hash, status from public.account_deletion_requests where id = $1::uuid',
      [reqId],
    );
    expect(afterDelete.rows).toEqual([
      {
        id: reqId,
        owner_id: null,
        owner_id_hash: ownerHash,
        status: 'PROCESSING',
      },
    ]);

    // Upserting COMPLETED with owner_id = null succeeds without FK violation 23503
    await pg.query(
      `insert into public.account_deletion_requests(id, owner_id, owner_id_hash, status, completed_at)
       values ($1::uuid, null, $2, 'COMPLETED', now())
       on conflict (id) do update
         set owner_id = excluded.owner_id,
             owner_id_hash = excluded.owner_id_hash,
             status = excluded.status,
             completed_at = excluded.completed_at`,
      [reqId, ownerHash],
    );
    const completed = await pg.query<{
      owner_id: string | null;
      owner_id_hash: string | null;
      status: string;
      completed_at: string | null;
    }>(
      'select owner_id, owner_id_hash, status, completed_at from public.account_deletion_requests where id = $1::uuid',
      [reqId],
    );
    expect(completed.rows[0]?.owner_id).toBeNull();
    expect(completed.rows[0]?.owner_id_hash).toBe(ownerHash);
    expect(completed.rows[0]?.status).toBe('COMPLETED');
    expect(completed.rows[0]?.completed_at).not.toBeNull();

    // Authenticated users cannot read anonymized (owner_id IS NULL) deletion audit records
    await pg.exec('set role authenticated');
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ownerA,
    ]);
    const visibleToOther = await pg.query(
      'select * from public.account_deletion_requests where id = $1::uuid',
      [reqId],
    );
    expect(visibleToOther.rows).toHaveLength(0);
  } finally {
    await pg.exec('reset role');
  }
});
