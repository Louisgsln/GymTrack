import { beforeEach, expect, it } from 'vitest';
import { preset, runEventId } from '../src/features/running/runPlan';
import { EntityRepository } from '../src/repositories/entities';
import { logActivity, type LogActivityInput } from '../src/services/activity';
import {
  consumePendingDatabaseDeletion,
  requestAccountDeletion,
} from '../src/services/gdpr';
import { readRunRecord, type RunRecord } from '../src/services/runRecord';
import { pullRemoteChanges } from '../src/sync/pull';
import { setup } from './helpers/database';

const plan = {
  ...preset('easy', 'fr'),
  id: '43920a61-7ff6-4bf8-ad25-e7b8356c7d39',
  date: '2026-09-05',
  note: 'Private training plan',
};
const track = {
  meters: 83.54821,
  gain: 4.5,
  points: [
    { latitude: 46.78643, longitude: 2, meters: 0, elapsedMs: 100 },
    { latitude: 46.78681, longitude: 2, meters: 42, elapsedMs: 12_500 },
    {
      latitude: 46.78681,
      longitude: 3,
      meters: 42,
      elapsedMs: 12_600,
      breakBefore: true,
    },
    { latitude: 46.78718, longitude: 3, meters: 83.54821, elapsedMs: 25_285 },
  ],
};
const input: LogActivityInput = {
  activityType: 'RUNNING',
  diaryDate: plan.date,
  durationMinutes: 25 / 60,
  distanceMeters: track.meters,
  externalEventId: runEventId(plan.id),
  label: 'Morning run',
  requestId: 'run:one',
  localRun: { track, plan },
};

let system: Awaited<ReturnType<typeof setup>>;
beforeEach(async () => {
  system = await setup();
  return () => system.close();
});

function traces() {
  return system.db.all<{ key: string; value: string }>(
    "SELECT key, value FROM local_settings WHERE key LIKE 'run-track:%'",
  );
}

it('keeps exact GPS metrics and the plan local to the account, without leaking either to sync', async () => {
  const { db, healthProgress, repo } = system;
  const entry = await healthProgress.logActivity({
    ...input,
    localRun: {
      plan,
      track: { ...track, lastTimestamp: 1_800_000_000_000, lastAccuracy: 5 },
    },
  });
  expect(entry.distanceMeters).toBe(track.meters);
  expect(await readRunRecord(repo, entry)).toEqual({ track, plan });
  const other = new EntityRepository(db, repo.runtime.id(), repo.runtime);
  expect(await readRunRecord(other, entry)).toBeNull();
  expect(
    await readRunRecord(other, { ...entry, ownerId: other.ownerId }),
  ).toBeNull();
  const rows = await traces();
  expect(rows).toHaveLength(1);
  expect(rows[0]!.key).toBe(`run-track:${repo.ownerId}:${entry.id}`);
  expect(JSON.parse(rows[0]!.value)).toEqual({ track, plan, seconds: 25 });

  const queued = await db.all<{ payload: string }>(
    'SELECT payload FROM sync_queue WHERE entity_id = ?',
    [entry.id],
  );
  expect(queued).toHaveLength(1);
  expect(JSON.parse(queued[0]!.payload)).toEqual(entry);
  expect(entry).not.toHaveProperty('localRun');
  expect(JSON.stringify(queued)).not.toMatch(
    /latitude|longitude|46\.78643|Private training plan/,
  );
});

it('treats a retry as a read without attaching GPS data to a manual log or overwriting a route', async () => {
  const { repo, healthProgress } = system;
  const manual = await healthProgress.logActivity({
    ...input,
    localRun: undefined,
  });
  expect(await healthProgress.logActivity(input)).toEqual(manual);
  expect(await readRunRecord(repo, manual)).toBeNull();
  expect(await traces()).toHaveLength(0);

  const data = { ...input, requestId: 'run:two', externalEventId: undefined };
  const [first, retry] = await Promise.all([
    healthProgress.logActivity({ ...data, localRun: { track } }),
    healthProgress.logActivity(data),
  ]);
  expect(retry.id).toBe(first.id);
  expect(await readRunRecord(repo, first)).toEqual({ track });
  expect(await traces()).toHaveLength(1);
});

it('keeps the trace for edits to a label and note, then erases it on deletion, even after retry', async () => {
  const { repo, healthProgress } = system;
  const entry = await healthProgress.logActivity(input);
  const updated = await healthProgress.updateActivity(entry.id, {
    label: 'Track session',
    note: 'Easy effort',
  });
  expect(await readRunRecord(repo, updated)).toEqual({ track, plan });
  await healthProgress.deleteActivity(entry.id);
  await healthProgress.logActivity(input);
  expect(await readRunRecord(repo, entry)).toBeNull();
  expect(await traces()).toHaveLength(0);
});

it('erases incompatible GPS data when the run becomes another activity or its totals change', async () => {
  const { repo, healthProgress } = system;
  for (const patch of [
    { activityType: 'WALKING' as const },
    { distanceMeters: 80 },
    { distanceMeters: null },
    { durationMinutes: 10 },
  ]) {
    const entry = await healthProgress.logActivity({
      ...input,
      requestId: undefined,
    });
    const updated = await healthProgress.updateActivity(entry.id, patch);
    expect(await readRunRecord(repo, updated)).toBeNull();
    expect(await traces()).toHaveLength(0);
  }
});

it('rolls back the activity, receipt and outbox together when the GPS record is invalid', async () => {
  const { db, repo, healthProgress } = system;
  const invalid: RunRecord[] = [
    { track: { ...track, meters: 90 } },
    { track: { ...track, gain: -1 } },
    { track: { ...track, points: [] } },
    {
      track: {
        ...track,
        points: [
          { ...track.points[0]!, latitude: 92 },
          ...track.points.slice(1),
        ],
      },
    },
    { track: { ...track, points: [...track.points].reverse() } },
    {
      track: {
        ...track,
        points: [
          ...track.points,
          { ...track.points.at(-1)!, elapsedMs: 34_000 },
        ],
      },
    },
  ];
  for (const localRun of invalid) {
    await expect(
      healthProgress.logActivity({ ...input, localRun }),
    ).rejects.toMatchObject({
      code: 'INVALID_ACTIVITY',
    });
  }
  expect(await repo.list('activity_entries')).toHaveLength(0);
  expect(
    await db.all(
      "SELECT 1 FROM sync_queue WHERE entity_type='activity_entries'",
    ),
  ).toHaveLength(0);
  expect(await traces()).toHaveLength(0);
  const saved = await healthProgress.logActivity(input);
  expect(await readRunRecord(repo, saved)).toEqual({ track, plan });
});

it('ignores malformed local JSON and removes it on hard deletion', async () => {
  const { db, repo, healthProgress } = system;
  const entry = await healthProgress.logActivity(input);
  const [row] = await traces();
  await db.run('UPDATE local_settings SET value=? WHERE key=?', [
    '{',
    row!.key,
  ]);
  expect(await readRunRecord(repo, entry)).toBeNull();
  await db.run('DELETE FROM activity_entries WHERE id=?', [entry.id]);
  expect(await traces()).toHaveLength(0);
});

it('physically removes a route when sync applies a remote tombstone', async () => {
  const { db, repo, healthProgress, ownerId } = system;
  const entry = await healthProgress.logActivity(input);
  await db.run("UPDATE sync_queue SET status='SYNCED' WHERE entity_id=?", [
    entry.id,
  ]);
  const updatedAt = '2026-09-06T09:00:00.000Z';
  const payload = { ...entry, updatedAt, deletedAt: updatedAt, revision: 2 };
  const result = await pullRemoteChanges(
    db,
    ownerId,
    {
      pullOwnerChanges: async () => ({
        rows: [{ id: entry.id, ownerId, revision: 2, updatedAt, payload }],
        hasMore: false,
      }),
    },
    { entityTypes: ['activity_entries'] },
  );
  expect(result.rowsApplied).toBe(1);
  expect(await traces()).toHaveLength(0);
  expect(await readRunRecord(repo, entry)).toBeNull();
});

it('purges all routes for the deleted account and preserves another owner on the same database', async () => {
  const { db, ownerId, repo, healthProgress } = system;
  const entry = await healthProgress.logActivity(input);
  const other = new EntityRepository(db, repo.runtime.id(), repo.runtime);
  const preserved = await logActivity(db, other, other.ownerId, input);
  expect(await traces()).toHaveLength(2);
  await requestAccountDeletion(db, ownerId, {
    confirmed: true,
    confirmationPhrase: 'DELETE',
  });
  expect(consumePendingDatabaseDeletion(ownerId)).toBe(true);
  expect(await traces()).toHaveLength(1);
  expect(await readRunRecord(repo, entry)).toBeNull();
  expect(await readRunRecord(other, preserved)).toEqual({ track, plan });
});
