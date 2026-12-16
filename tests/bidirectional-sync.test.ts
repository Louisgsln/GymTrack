import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { observeDatabase } from '../src/database/observed';
import {
  createAccountSyncTransport,
  SyncRpcError,
} from '../src/providers/accountSync';
import type { AuthService } from '../src/services/auth';
import {
  diffConflictPayloads,
  getSyncConflict,
  listOpenSyncConflicts,
  resolveSyncConflict,
} from '../src/sync/conflicts';
import {
  compactSyncedOperations,
  deriveSyncDisplayStatus,
  getSharedSyncEngine,
  getSyncStatusSummary,
  pushProfileChanges,
  retryFailedOperations,
  syncBidirectional,
} from '../src/sync/coordinator';
import { installExerciseCatalog } from '../src/services/exerciseCatalog';
import { exerciseCatalog } from '../src/features/training/catalog';
import { DEFAULT_MEASUREMENT_TYPES } from '../src/features/progress/body';
import { defaultMealSlotKeys } from '../src/types/nutrition';
import {
  computeBackoffDelayMs,
  SyncEngine,
  type SyncOperation,
} from '../src/sync/engine';
import {
  getSyncCursor,
  listSyncCursors,
  pullRemoteChanges,
  resetSyncCursors,
  type BidirectionalSyncTransport,
  type PushOperationResult,
} from '../src/sync/pull';
import type { RemoteEntityRow } from '../src/types/authSync';
import type { EntityType } from '../src/types/entities';
import { DomainError } from '../src/utils/errors';
import {
  setup,
  startWithSet,
  userFoodInput,
  userProfileInput,
  waterLogInput,
} from './helpers/database';

/**
 * In-memory multi-device reference sync server matching PostgreSQL's
 * apply_local_operation + pull_owner_changes + get_remote_entity contracts:
 * - Optimistic concurrency check on base_revision
 * - Idempotent operation_id receipt deduplication
 * - Deterministic keyset pagination ordered by (updatedAt ASC, id ASC)
 */
class ReferenceSyncServer implements BidirectionalSyncTransport {
  private readonly tables = new Map<EntityType, Map<string, RemoteEntityRow>>();
  private readonly receipts = new Map<
    string,
    {
      ownerId: string;
      entityType: EntityType;
      entityId: string;
      baseRevision: number;
      payload: string;
    }
  >();
  private tick = 0;
  public permanentErrorIds = new Set<string>();

  private nextServerTimestamp(): string {
    this.tick += 1;
    const baseMs = Date.parse('2026-09-05T12:00:00.000Z');
    return new Date(baseMs + this.tick * 1000).toISOString();
  }

  private table(entityType: EntityType): Map<string, RemoteEntityRow> {
    let map = this.tables.get(entityType);
    if (!map) {
      map = new Map<string, RemoteEntityRow>();
      this.tables.set(entityType, map);
    }
    return map;
  }

  async applyOperation(operation: SyncOperation): Promise<PushOperationResult> {
    if (this.permanentErrorIds.has(operation.operation_id)) {
      return 'PERMANENT_ERROR';
    }

    const existingReceipt = this.receipts.get(operation.operation_id);
    if (existingReceipt) {
      if (
        existingReceipt.ownerId === operation.owner_id &&
        existingReceipt.entityType === operation.entity_type &&
        existingReceipt.entityId === operation.entity_id &&
        existingReceipt.baseRevision === operation.base_revision &&
        existingReceipt.payload === operation.payload
      ) {
        return 'DUPLICATE';
      }
      return 'PERMANENT_ERROR';
    }

    const parsed = JSON.parse(operation.payload) as Record<string, unknown>;
    if (
      parsed.id !== operation.entity_id ||
      parsed.ownerId !== operation.owner_id ||
      parsed.revision !== operation.base_revision + 1
    ) {
      return 'PERMANENT_ERROR';
    }

    const store = this.table(operation.entity_type);
    const current = store.get(operation.entity_id);
    if (current && current.ownerId !== operation.owner_id) {
      return 'PERMANENT_ERROR';
    }
    const currentRevision = current?.revision ?? 0;
    if (currentRevision !== operation.base_revision) {
      return 'CONFLICT';
    }

    const row: RemoteEntityRow = {
      id: operation.entity_id,
      ownerId: operation.owner_id,
      revision: operation.base_revision + 1,
      payload: structuredClone(parsed),
      updatedAt: this.nextServerTimestamp(),
    };
    store.set(operation.entity_id, row);
    this.receipts.set(operation.operation_id, {
      ownerId: operation.owner_id,
      entityType: operation.entity_type,
      entityId: operation.entity_id,
      baseRevision: operation.base_revision,
      payload: operation.payload,
    });
    return 'APPLIED';
  }

  async pullOwnerChanges(params: {
    ownerId: string;
    entityType: EntityType;
    sinceUpdatedAt: string | null;
    sinceId: string | null;
    limit: number;
  }): Promise<{ rows: RemoteEntityRow[]; hasMore: boolean }> {
    const store = this.table(params.entityType);
    const ownerRows = [...store.values()]
      .filter((r) => r.ownerId === params.ownerId)
      .sort((a, b) => {
        if (a.updatedAt !== b.updatedAt) {
          return a.updatedAt < b.updatedAt ? -1 : 1;
        }
        return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
      });

    const filtered = ownerRows.filter((row) => {
      if (!params.sinceUpdatedAt || !params.sinceId) return true;
      if (row.updatedAt > params.sinceUpdatedAt) return true;
      if (row.updatedAt === params.sinceUpdatedAt && row.id > params.sinceId) {
        return true;
      }
      return false;
    });

    const page = filtered.slice(0, params.limit).map((row) => ({
      ...row,
      payload: structuredClone(row.payload),
    }));
    return {
      rows: page,
      hasMore: filtered.length > params.limit,
    };
  }

  async getRemoteEntity(params: {
    ownerId: string;
    entityType: EntityType;
    entityId: string;
  }): Promise<RemoteEntityRow | null> {
    const row = this.table(params.entityType).get(params.entityId);
    if (!row || row.ownerId !== params.ownerId) return null;
    return {
      ...row,
      payload: structuredClone(row.payload),
    };
  }
}

describe('Bidirectional Sync Engine (§163–§165)', () => {
  it('retries a profile independently of unrelated conflicts and leaves other in-flight rows alone', async () => {
    const ownerId = randomUUID();
    const device = await setup(':memory:', ownerId);
    try {
      await device.db.transaction(async (tx) => {
        await device.repo.save('water_logs', waterLogInput(device.repo), tx);
        await tx.run(
          "UPDATE sync_queue SET status='ERROR', error_code='CONFLICT' WHERE entity_type='water_logs'",
        );
        await device.repo.save('water_logs', waterLogInput(device.repo), tx);
        await tx.run(
          "UPDATE sync_queue SET status='SYNCING' WHERE entity_type='water_logs' AND status='PENDING'",
        );
        await device.repo.save(
          'user_profiles',
          userProfileInput(device.repo),
          tx,
        );
      });
      const server = new ReferenceSyncServer();
      const push = vi
        .spyOn(server, 'applyOperation')
        .mockRejectedValueOnce(new DomainError('SYNC_TRANSPORT'));
      const backup = () =>
        pushProfileChanges(
          device.db,
          ownerId,
          server,
          () => device.clock.value,
        );
      await backup();
      await backup();
      expect(push).toHaveBeenCalledOnce();
      device.clock.value = '2026-09-05T12:10:00.000Z';
      await backup();
      expect(push).toHaveBeenCalledTimes(2);
      expect(push.mock.calls[1]![0]).toMatchObject({
        operation_id: push.mock.calls[0]![0].operation_id,
        entity_type: 'user_profiles',
        retry_count: 1,
      });
      expect(await getSyncStatusSummary(device.db, ownerId)).toMatchObject({
        conflict: 1,
        syncing: 1,
        synced: 1,
        openConflicts: 0,
        lastSyncedAt: null,
      });
    } finally {
      device.close();
    }
  });

  it('serializes a manual sync behind profile backup without dropping other operations', async () => {
    const ownerId = randomUUID();
    const device = await setup(':memory:', ownerId);
    try {
      await device.db.transaction(async (tx) => {
        await device.repo.save('water_logs', waterLogInput(device.repo), tx);
        await device.repo.save(
          'user_profiles',
          userProfileInput(device.repo),
          tx,
        );
      });
      const server = new ReferenceSyncServer();
      const push = vi.spyOn(server, 'applyOperation');
      const now = () => device.clock.value;
      const [, full] = await Promise.all([
        pushProfileChanges(device.db, ownerId, server, now),
        syncBidirectional(device.db, ownerId, server, {
          now,
          entityTypes: ['water_logs'],
        }),
      ]);
      expect(push.mock.calls.map(([op]) => op.entity_type)).toEqual([
        'user_profiles',
        'water_logs',
      ]);
      expect(full.pushedApplied).toBe(1);
      expect(full.pendingCount).toBe(0);
    } finally {
      device.close();
    }
  });

  it('pushes multi-entity graph from Device A and pulls in FK-safe order into Device B with 0 new outbox ops', async () => {
    const ownerId = randomUUID();
    const server = new ReferenceSyncServer();
    const deviceA = await setup(':memory:', ownerId);
    const deviceB = await setup(':memory:', ownerId);
    try {
      // Create workout + exercise + workout_exercise + workout_set
      const { exercise, workout, item, set } = await startWithSet(deviceA);

      // Create custom food, diary entry, water log, and user profile
      const customFood = await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save('user_foods', userFoodInput(deviceA.repo), tx),
      );
      const diaryEntry = await deviceA.nutrition.quickAdd({
        name: 'Post-workout shake',
        diaryDate: '2026-09-05',
        meal: 'Lunch',
        nutrients: {
          energy_kcal: { value: 320, unit: 'kcal' },
          protein: { value: 40, unit: 'g' },
          carbohydrates: { value: 25, unit: 'g' },
          fat: { value: 6, unit: 'g' },
        },
      });
      const waterLog = await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save(
          'water_logs',
          waterLogInput(deviceA.repo, { amountMl: 500 }),
          tx,
        ),
      );
      const profile = await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save(
          'user_profiles',
          userProfileInput(deviceA.repo, {
            displayName: 'Sam Lifter',
            onboardingCompleted: true,
            onboardingStep: 6,
          }),
          tx,
        ),
      );

      // Device A pushes everything to server
      const pushSummary = await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });
      expect(pushSummary.pushedApplied).toBe(8);
      expect(pushSummary.pushedConflicts).toBe(0);
      expect(pushSummary.pushedPermanentErrors).toBe(0);
      expect(pushSummary.pendingCount).toBe(0);
      expect(pushSummary.unresolvedConflictCount).toBe(0);

      // Device B pulls through observeDatabase with small pageSize=1 to exercise pagination
      const observedB = observeDatabase(deviceB.db);
      let observerCalls = 0;
      observedB.subscribe(() => {
        observerCalls++;
      });
      const appliedBatches: {
        entityType: EntityType;
        entityIds: string[];
      }[] = [];

      const pullSummary = await syncBidirectional(
        observedB.db,
        ownerId,
        server,
        {
          now: () => deviceB.clock.value,
          pageSize: 1,
          onApplied: (batch) => {
            appliedBatches.push(batch);
          },
        },
      );

      expect(pullSummary.pushedApplied).toBe(0);
      expect(pullSummary.pull.entityTypesPulled).toBe(64);
      expect(pullSummary.pull.rowsFetched).toBe(8);
      expect(pullSummary.pull.rowsApplied).toBe(8);
      expect(pullSummary.pull.conflictsDetected).toBe(0);
      expect(observerCalls).toBeGreaterThanOrEqual(8);
      expect(appliedBatches.map((b) => b.entityType)).toEqual([
        'user_profiles',
        'exercises',
        'workouts',
        'workout_exercises',
        'workout_sets',
        'user_foods',
        'food_diary_entries',
        'water_logs',
      ]);

      // Verify exact entity parity in Device B
      expect(await deviceB.repo.get('user_profiles', profile.id)).toEqual(
        profile,
      );
      expect(await deviceB.repo.get('exercises', exercise.id)).toEqual(
        exercise,
      );
      expect(await deviceB.repo.get('workouts', workout.id)).toEqual(workout);
      expect(await deviceB.repo.get('workout_exercises', item.id)).toEqual(
        item,
      );
      expect(await deviceB.repo.get('workout_sets', set.id)).toEqual(set);
      expect(await deviceB.repo.get('user_foods', customFood.id)).toEqual(
        customFood,
      );
      expect(
        await deviceB.repo.get('food_diary_entries', diaryEntry.id),
      ).toEqual(diaryEntry);
      expect(await deviceB.repo.get('water_logs', waterLog.id)).toEqual(
        waterLog,
      );

      // CRITICAL: Pulling remote entities MUST NOT insert any new outbox ops in Device B
      const bQueue = await deviceB.db.all('SELECT * FROM sync_queue');
      expect(bQueue).toHaveLength(0);

      // Re-pulling with persisted cursors fetches 0 rows
      const secondPull = await pullRemoteChanges(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });
      expect(secondPull.rowsFetched).toBe(0);
      expect(secondPull.rowsApplied).toBe(0);
    } finally {
      deviceA.close();
      deviceB.close();
    }
  });

  it('captures offline edit conflicts in sync_conflicts without silently overwriting local state', async () => {
    const ownerId = randomUUID();
    const server = new ReferenceSyncServer();
    const deviceA = await setup(':memory:', ownerId);
    const deviceB = await setup(':memory:', ownerId);
    try {
      // Seed v1 on Device A, sync to server and Device B
      const workout = await deviceA.training.start('Baseline Workout');
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });
      await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });

      // Both devices edit the same workout offline
      deviceA.clock.value = '2026-09-05T12:05:00.000Z';
      await deviceA.training.editWorkout(workout.id, {
        title: 'Device A Title',
        notes: 'Notes from A',
      });

      deviceB.clock.value = '2026-09-05T12:06:00.000Z';
      await deviceB.training.editWorkout(workout.id, {
        title: 'Device B Local Title',
        notes: 'Notes from B',
      });

      // Device A pushes v2 first
      const resA = await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });
      expect(resA.pushedApplied).toBe(1);

      // Device B syncs: push gets CONFLICT, pull sees dirty local op -> ZERO silent overwrite
      const resB = await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });
      expect(resB.pushedConflicts).toBe(1);
      expect(resB.unresolvedConflictCount).toBe(1);

      // Device B's local entity MUST remain untouched!
      const localWorkoutB = await deviceB.repo.get('workouts', workout.id);
      expect(localWorkoutB.title).toBe('Device B Local Title');
      expect(localWorkoutB.notes).toBe('Notes from B');
      expect(localWorkoutB.revision).toBe(2);

      // Explicit conflict record captured with both localPayload and remotePayload
      const conflicts = await listOpenSyncConflicts(deviceB.db, ownerId);
      expect(conflicts).toHaveLength(1);
      const conflict = conflicts[0]!;
      expect(conflict).toMatchObject({
        ownerId,
        entityType: 'workouts',
        entityId: workout.id,
        localRevision: 2,
        remoteRevision: 2,
        resolvedAt: null,
        resolution: null,
      });
      expect(conflict.localPayload.title).toBe('Device B Local Title');
      expect(conflict.remotePayload?.title).toBe('Device A Title');

      const diffs = diffConflictPayloads(
        conflict.localPayload,
        conflict.remotePayload,
      );
      expect(diffs.map((d) => d.field)).toEqual(['notes', 'title']);

      // Status summary reflects CONFLICT honestly
      const status = await getSyncStatusSummary(deviceB.db, ownerId);
      expect(status.conflict).toBe(1);
      expect(status.openConflicts).toBe(1);
      expect(
        deriveSyncDisplayStatus({
          summary: status,
          isConfigured: true,
          isOnline: true,
        }),
      ).toBe('CONFLICT');
    } finally {
      deviceA.close();
      deviceB.close();
    }
  });

  it('prevents silent overwrite during pull-only when local entity has a PENDING op', async () => {
    const ownerId = randomUUID();
    const server = new ReferenceSyncServer();
    const deviceA = await setup(':memory:', ownerId);
    const deviceB = await setup(':memory:', ownerId);
    try {
      const profile = await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save(
          'user_profiles',
          userProfileInput(deviceA.repo, { displayName: 'Initial Name' }),
          tx,
        ),
      );
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });
      await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });

      // Device A edits and pushes v2
      deviceA.clock.value = '2026-09-05T12:10:00.000Z';
      const profA = await deviceA.repo.get('user_profiles', profile.id);
      await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save(
          'user_profiles',
          { ...profA, displayName: 'Remote Name' },
          tx,
        ),
      );
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });

      // Device B edits offline (op is PENDING, not pushed yet)
      deviceB.clock.value = '2026-09-05T12:11:00.000Z';
      const profB = await deviceB.repo.get('user_profiles', profile.id);
      await deviceB.repo.db.transaction((tx) =>
        deviceB.repo.save(
          'user_profiles',
          { ...profB, displayName: 'Local Unpushed Name' },
          tx,
        ),
      );

      // Run pullRemoteChanges directly on Device B
      const pull = await pullRemoteChanges(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });
      expect(pull.conflictsDetected).toBe(1);
      expect(pull.rowsApplied).toBe(0);

      // Local edit preserved; conflict explicitly recorded
      expect(
        (await deviceB.repo.get('user_profiles', profile.id)).displayName,
      ).toBe('Local Unpushed Name');
      const open = await listOpenSyncConflicts(deviceB.db, ownerId);
      expect(open).toHaveLength(1);
      expect(open[0]!.localPayload.displayName).toBe('Local Unpushed Name');
      expect(open[0]!.remotePayload?.displayName).toBe('Remote Name');
    } finally {
      deviceA.close();
      deviceB.close();
    }
  });

  it('converges both devices after all 3 explicit conflict resolutions (KEEP_LOCAL, KEEP_REMOTE, MERGED)', async () => {
    const ownerId = randomUUID();
    const server = new ReferenceSyncServer();
    const deviceA = await setup(':memory:', ownerId);
    const deviceB = await setup(':memory:', ownerId);
    try {
      // Seed 3 independent entities (1 per resolution mode)
      const foodLocal = await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save(
          'user_foods',
          userFoodInput(deviceA.repo, { name: 'Oats v1' }),
          tx,
        ),
      );
      const foodRemote = await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save(
          'user_foods',
          userFoodInput(deviceA.repo, { name: 'Rice v1' }),
          tx,
        ),
      );
      const workoutMerged = await deviceA.training.start('Push Day v1');

      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });
      await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });

      // --- 1) KEEP_LOCAL ---
      deviceA.clock.value = '2026-09-05T13:00:00.000Z';
      const a1 = await deviceA.repo.get('user_foods', foodLocal.id);
      await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save('user_foods', { ...a1, name: 'Oats Remote A' }, tx),
      );
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });

      deviceB.clock.value = '2026-09-05T13:01:00.000Z';
      const b1 = await deviceB.repo.get('user_foods', foodLocal.id);
      await deviceB.repo.db.transaction((tx) =>
        deviceB.repo.save('user_foods', { ...b1, name: 'Oats Local B' }, tx),
      );
      await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });

      const openC1 = await listOpenSyncConflicts(deviceB.db, ownerId);
      expect(openC1).toHaveLength(1);
      const c1 = openC1[0]!;
      const resolvedLocal = await resolveSyncConflict(deviceB.db, ownerId, {
        operationId: c1.operationId,
        resolution: 'KEEP_LOCAL',
        now: '2026-09-05T13:02:00.000Z',
      });
      expect(resolvedLocal.nextRevision).toBe(3);
      expect(resolvedLocal.conflict.resolution).toBe('KEEP_LOCAL');

      // Double resolution throws SYNC_CONFLICT_ALREADY_RESOLVED
      await expect(
        resolveSyncConflict(deviceB.db, ownerId, {
          operationId: c1.operationId,
          resolution: 'KEEP_LOCAL',
        }),
      ).rejects.toThrow(new DomainError('SYNC_CONFLICT_ALREADY_RESOLVED'));

      // Missing conflict throws SYNC_CONFLICT_NOT_FOUND
      await expect(
        resolveSyncConflict(deviceB.db, ownerId, {
          operationId: randomUUID(),
          resolution: 'KEEP_LOCAL',
        }),
      ).rejects.toThrow(new DomainError('SYNC_CONFLICT_NOT_FOUND'));

      // Push B v3 and pull into A -> exact convergence
      deviceB.clock.value = '2026-09-05T13:03:00.000Z';
      await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });
      expect(await deviceA.repo.get('user_foods', foodLocal.id)).toEqual(
        await deviceB.repo.get('user_foods', foodLocal.id),
      );
      expect((await deviceA.repo.get('user_foods', foodLocal.id)).name).toBe(
        'Oats Local B',
      );
      expect(
        (await deviceA.repo.get('user_foods', foodLocal.id)).revision,
      ).toBe(3);

      // --- 2) KEEP_REMOTE ---
      deviceA.clock.value = '2026-09-05T13:10:00.000Z';
      const a2 = await deviceA.repo.get('user_foods', foodRemote.id);
      await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save('user_foods', { ...a2, name: 'Jasmine Rice A' }, tx),
      );
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });

      deviceB.clock.value = '2026-09-05T13:11:00.000Z';
      const b2 = await deviceB.repo.get('user_foods', foodRemote.id);
      await deviceB.repo.db.transaction((tx) =>
        deviceB.repo.save('user_foods', { ...b2, name: 'Basmati Rice B' }, tx),
      );
      await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });

      const openC2 = await listOpenSyncConflicts(deviceB.db, ownerId);
      expect(openC2).toHaveLength(1);
      const c2 = openC2[0]!;
      const resolvedRemote = await resolveSyncConflict(deviceB.db, ownerId, {
        operationId: c2.operationId,
        resolution: 'KEEP_REMOTE',
        now: '2026-09-05T13:12:00.000Z',
      });
      expect(resolvedRemote.nextRevision).toBe(2);
      expect(resolvedRemote.conflict.resolution).toBe('KEEP_REMOTE');

      const syncAfterRemote = await syncBidirectional(
        deviceB.db,
        ownerId,
        server,
        { now: () => deviceB.clock.value },
      );
      expect(syncAfterRemote.pushedApplied).toBe(0);
      expect(syncAfterRemote.unresolvedConflictCount).toBe(0);
      expect(await deviceB.repo.get('user_foods', foodRemote.id)).toEqual(
        await deviceA.repo.get('user_foods', foodRemote.id),
      );
      expect((await deviceB.repo.get('user_foods', foodRemote.id)).name).toBe(
        'Jasmine Rice A',
      );

      // --- 3) MERGED ---
      deviceA.clock.value = '2026-09-05T13:20:00.000Z';
      await deviceA.training.editWorkout(workoutMerged.id, {
        title: 'Upper Body Push',
      });
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });

      deviceB.clock.value = '2026-09-05T13:21:00.000Z';
      await deviceB.training.editWorkout(workoutMerged.id, {
        notes: 'Felt strong on bench press',
      });
      await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });

      const openC3 = await listOpenSyncConflicts(deviceB.db, ownerId);
      expect(openC3).toHaveLength(1);
      const c3 = openC3[0]!;

      // Invalid merge payloads MUST be rejected with INVALID_CONFLICT_MERGE
      await expect(
        resolveSyncConflict(deviceB.db, ownerId, {
          operationId: c3.operationId,
          resolution: 'MERGED',
          mergedPayload: {
            ...c3.localPayload,
            id: randomUUID(),
            revision: c3.remoteRevision + 1,
          },
        }),
      ).rejects.toThrow(new DomainError('INVALID_CONFLICT_MERGE'));

      await expect(
        resolveSyncConflict(deviceB.db, ownerId, {
          operationId: c3.operationId,
          resolution: 'MERGED',
          mergedPayload: {
            ...c3.localPayload,
            revision: 99,
          },
        }),
      ).rejects.toThrow(new DomainError('INVALID_CONFLICT_MERGE'));

      await expect(
        resolveSyncConflict(deviceB.db, ownerId, {
          operationId: c3.operationId,
          resolution: 'MERGED',
          mergedPayload: {
            ...c3.localPayload,
            title: '',
            revision: c3.remoteRevision + 1,
          },
        }),
      ).rejects.toThrow(new DomainError('INVALID_CONFLICT_MERGE'));

      // Valid merge combines A's title and B's notes at remoteRevision + 1
      const resolvedMerged = await resolveSyncConflict(deviceB.db, ownerId, {
        operationId: c3.operationId,
        resolution: 'MERGED',
        mergedPayload: {
          ...c3.localPayload,
          title: c3.remotePayload?.title,
          notes: c3.localPayload.notes,
          revision: c3.remoteRevision + 1,
        },
        now: '2026-09-05T13:22:00.000Z',
      });
      expect(resolvedMerged.nextRevision).toBe(3);

      deviceB.clock.value = '2026-09-05T13:23:00.000Z';
      await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });

      const finalA = await deviceA.repo.get('workouts', workoutMerged.id);
      const finalB = await deviceB.repo.get('workouts', workoutMerged.id);
      expect(finalA).toEqual(finalB);
      expect(finalA.title).toBe('Upper Body Push');
      expect(finalA.notes).toBe('Felt strong on bench press');
      expect(finalA.revision).toBe(3);
      expect(await listOpenSyncConflicts(deviceB.db, ownerId)).toHaveLength(0);
      expect(
        (await getSyncConflict(deviceB.db, ownerId, c3.operationId))
          ?.resolution,
      ).toBe('MERGED');
    } finally {
      deviceA.close();
      deviceB.close();
    }
  });

  it('safely compacts only SYNCED outbox ops while preserving PENDING, SYNCING, CONFLICT, and PERMANENT_ERROR ops', async () => {
    const ownerId = randomUUID();
    const server = new ReferenceSyncServer();
    const device = await setup(':memory:', ownerId);
    try {
      // Create 4 water logs and sync them -> 4 SYNCED ops
      for (let i = 0; i < 4; i++) {
        await device.repo.db.transaction((tx) =>
          device.repo.save(
            'water_logs',
            waterLogInput(device.repo, { amountMl: 200 + i * 50 }),
            tx,
          ),
        );
      }
      await syncBidirectional(device.db, ownerId, server, {
        now: () => device.clock.value,
      });

      // Create 4 more ops and put them in PENDING, SYNCING, CONFLICT, and PERMANENT_ERROR states
      const pendingLog = await device.repo.db.transaction((tx) =>
        device.repo.save('water_logs', waterLogInput(device.repo), tx),
      );
      const syncingLog = await device.repo.db.transaction((tx) =>
        device.repo.save('water_logs', waterLogInput(device.repo), tx),
      );
      const conflictLog = await device.repo.db.transaction((tx) =>
        device.repo.save('water_logs', waterLogInput(device.repo), tx),
      );
      const permErrorLog = await device.repo.db.transaction((tx) =>
        device.repo.save('water_logs', waterLogInput(device.repo), tx),
      );

      await device.db.run(
        "UPDATE sync_queue SET status='SYNCING' WHERE entity_id=?",
        [syncingLog.id],
      );
      await device.db.run(
        "UPDATE sync_queue SET status='ERROR', error_code='CONFLICT' WHERE entity_id=?",
        [conflictLog.id],
      );
      await device.db.run(
        "UPDATE sync_queue SET status='ERROR', error_code='PERMANENT_ERROR' WHERE entity_id=?",
        [permErrorLog.id],
      );

      // Compact retaining latest 1 SYNCED op -> deletes 3 SYNCED ops
      const deleted1 = await compactSyncedOperations(device.db, ownerId, {
        retainLatest: 1,
      });
      expect(deleted1).toBe(3);

      const summaryAfter1 = await getSyncStatusSummary(device.db, ownerId);
      expect(summaryAfter1).toMatchObject({
        synced: 1,
        pending: 1,
        syncing: 1,
        conflict: 1,
        permanentError: 1,
      });

      // Compact with retainLatest: 0 -> deletes final SYNCED op only
      const deleted2 = await compactSyncedOperations(device.db, ownerId);
      expect(deleted2).toBe(1);

      const remaining = await device.db.all<{
        entity_id: string;
        status: string;
        error_code: string | null;
      }>(
        'SELECT entity_id, status, error_code FROM sync_queue ORDER BY rowid ASC',
      );
      expect(remaining).toEqual([
        { entity_id: pendingLog.id, status: 'PENDING', error_code: null },
        { entity_id: syncingLog.id, status: 'SYNCING', error_code: null },
        {
          entity_id: conflictLog.id,
          status: 'ERROR',
          error_code: 'CONFLICT',
        },
        {
          entity_id: permErrorLog.id,
          status: 'ERROR',
          error_code: 'PERMANENT_ERROR',
        },
      ]);
    } finally {
      device.close();
    }
  });

  it('handles PERMANENT_ERROR from transport without creating fake conflicts and does not block subsequent operations', async () => {
    const ownerId = randomUUID();
    const server = new ReferenceSyncServer();
    const device = await setup(':memory:', ownerId);
    try {
      await device.repo.db.transaction((tx) =>
        device.repo.save('water_logs', waterLogInput(device.repo), tx),
      );
      await device.repo.db.transaction((tx) =>
        device.repo.save('water_logs', waterLogInput(device.repo), tx),
      );

      const firstOp = await device.db.first<{ operation_id: string }>(
        'SELECT operation_id FROM sync_queue ORDER BY rowid LIMIT 1',
      );
      server.permanentErrorIds.add(firstOp!.operation_id);

      const res = await syncBidirectional(device.db, ownerId, server, {
        now: () => device.clock.value,
      });
      expect(res.pushedPermanentErrors).toBe(1);
      expect(res.pushedApplied).toBe(1);
      expect(res.pushedConflicts).toBe(0);
      expect(res.unresolvedConflictCount).toBe(0);
      expect(res.pendingCount).toBe(0);

      const summary = await getSyncStatusSummary(device.db, ownerId);
      expect(summary.permanentError).toBe(1);
      expect(summary.synced).toBe(1);
      expect(summary.pending).toBe(0);
      expect(summary.conflict).toBe(0);
      expect(await listOpenSyncConflicts(device.db, ownerId)).toHaveLength(0);
    } finally {
      device.close();
    }
  });

  it('maps HTTP 400/403/422 and permanent PG codes to PERMANENT_ERROR while preserving 401 AUTH_SESSION_EXPIRED and 5xx SYNC_TRANSPORT', async () => {
    const ownerId = randomUUID();
    const fakeAuth = {
      getState: () => ({
        session: {
          accountId: ownerId,
          accessToken: 'jwt-valid',
          refreshToken: 'ref',
          expiresAt: '2099-01-01T00:00:00.000Z',
        },
      }),
      refreshSession: async () => fakeAuth.getState(),
    } as unknown as AuthService;

    const sampleOp: SyncOperation = {
      operation_id: randomUUID(),
      owner_id: ownerId,
      entity_type: 'water_logs',
      entity_id: randomUUID(),
      payload: JSON.stringify({ id: randomUUID(), ownerId, revision: 1 }),
      base_revision: 0,
      retry_count: 0,
    };

    const permanentResponses: {
      status: number;
      body: Record<string, unknown>;
    }[] = [
      {
        status: 400,
        body: { code: '23514', message: 'check constraint failed' },
      },
      { status: 403, body: { code: '42501', message: 'PULL_ONLY_ENTITY' } },
      { status: 403, body: { code: '42501', message: 'INVALID_PAYLOAD' } },
      { status: 403, body: { code: '42501', message: 'OPERATION_ID_REUSED' } },
      { status: 422, body: { code: 'P0001', message: 'Unprocessable' } },
    ];

    for (const fixture of permanentResponses) {
      const transport = createAccountSyncTransport(
        fakeAuth,
        'https://proj.supabase.co',
        'anon-key',
        async () =>
          new Response(JSON.stringify(fixture.body), {
            status: fixture.status,
          }),
      );
      expect(await transport.applyOperation(sampleOp)).toBe('PERMANENT_ERROR');
    }

    // 401 and PG AUTH_REQUIRED MUST map to AUTH_SESSION_EXPIRED (never PERMANENT_ERROR)
    for (const authFixture of [
      { status: 401, body: { message: 'JWT expired' } },
      { status: 403, body: { code: '42501', message: 'AUTH_REQUIRED' } },
    ]) {
      const transport = createAccountSyncTransport(
        fakeAuth,
        'https://proj.supabase.co',
        'anon-key',
        async () =>
          new Response(JSON.stringify(authFixture.body), {
            status: authFixture.status,
          }),
      );
      await expect(transport.applyOperation(sampleOp)).rejects.toMatchObject({
        code: 'AUTH_SESSION_EXPIRED',
        httpStatus: authFixture.status,
      });
    }

    // 503 MUST throw SyncRpcError('SYNC_TRANSPORT') preserving HTTP status & server code
    const serverErrTransport = createAccountSyncTransport(
      fakeAuth,
      'https://proj.supabase.co',
      'anon-key',
      async () =>
        new Response(
          JSON.stringify({ code: '57P03', message: 'service unavailable' }),
          { status: 503 },
        ),
    );
    try {
      await serverErrTransport.applyOperation(sampleOp);
      expect.unreachable('expected SYNC_TRANSPORT error');
    } catch (err) {
      expect(err).toBeInstanceOf(SyncRpcError);
      expect((err as SyncRpcError).code).toBe('SYNC_TRANSPORT');
      expect((err as SyncRpcError).httpStatus).toBe(503);
      expect((err as SyncRpcError).serverCode).toBe('57P03');
    }
  });

  it('stops cleanly on AUTH_SESSION_EXPIRED without incrementing retry_count or advancing lastSyncedAt, and caps retries with jittered backoff', async () => {
    const ownerId = randomUUID();
    const device = await setup(':memory:', ownerId);
    try {
      await device.repo.db.transaction((tx) =>
        device.repo.save('water_logs', waterLogInput(device.repo), tx),
      );

      // 1. AUTH_SESSION_EXPIRED leaves op PENDING with retry_count=0 and does not advance lastSyncedAt
      const expiredTransport: BidirectionalSyncTransport = {
        applyOperation: async () => {
          throw new DomainError('AUTH_SESSION_EXPIRED');
        },
        pullOwnerChanges: async () => ({ rows: [], hasMore: false }),
        getRemoteEntity: async () => null,
      };
      await expect(
        syncBidirectional(device.db, ownerId, expiredTransport, {
          now: () => device.clock.value,
        }),
      ).rejects.toThrow(new DomainError('AUTH_SESSION_EXPIRED'));

      const rowAfterAuth = await device.db.first<{
        status: string;
        retry_count: number;
        error_code: string | null;
      }>('SELECT status, retry_count, error_code FROM sync_queue LIMIT 1');
      expect(rowAfterAuth).toEqual({
        status: 'PENDING',
        retry_count: 0,
        error_code: 'AUTH_SESSION_EXPIRED',
      });
      expect(
        (await getSyncStatusSummary(device.db, ownerId)).lastSyncedAt,
      ).toBeNull();

      // 2. Bounded backoff with jitter never exceeds maxBackoffMs
      const low = computeBackoffDelayMs(8, {
        baseBackoffMs: 1000,
        maxBackoffMs: 60_000,
        jitterRatio: 0.25,
        random: () => 0,
      });
      const high = computeBackoffDelayMs(8, {
        baseBackoffMs: 1000,
        maxBackoffMs: 60_000,
        jitterRatio: 0.25,
        random: () => 1,
      });
      expect(low).toBe(45_000);
      expect(high).toBe(60_000);

      // 3. Max retries cap transitions clearly to ERROR / MAX_RETRIES_EXCEEDED without blocking next ops
      await device.repo.db.transaction((tx) =>
        device.repo.save('water_logs', waterLogInput(device.repo), tx),
      );
      let failFirstOnly = true;
      const ops = await device.db.all<SyncOperation>(
        'SELECT * FROM sync_queue ORDER BY rowid ASC',
      );
      const firstId = ops[0]!.operation_id;
      const engine = new SyncEngine(
        device.db,
        {
          push: async (op) => {
            if (op.operation_id === firstId && failFirstOnly) {
              throw new DomainError('SYNC_TRANSPORT');
            }
            return 'APPLIED';
          },
        },
        ownerId,
        () => device.clock.value,
        {
          maxRetries: 2,
          baseBackoffMs: 1000,
          maxBackoffMs: 5000,
          random: () => 1,
        },
      );

      // Attempt 1 -> PENDING retry_count=1
      const r1 = await engine.flushWithReport();
      expect(r1.transportErrors).toBe(1);
      expect(r1.maxRetriesExceeded).toBe(0);

      // Attempt 2 after backoff -> ERROR MAX_RETRIES_EXCEEDED
      device.clock.value = '2026-09-05T12:01:00.000Z';
      const r2 = await engine.flushWithReport();
      expect(r2.maxRetriesExceeded).toBe(1);

      // Attempt 3 -> second op is NOT blocked by first op's MAX_RETRIES_EXCEEDED!
      failFirstOnly = false;
      const r3 = await engine.flushWithReport();
      expect(r3.applied).toBe(1);

      const finalRows = await device.db.all<{
        operation_id: string;
        status: string;
        error_code: string | null;
      }>(
        'SELECT operation_id, status, error_code FROM sync_queue ORDER BY rowid ASC',
      );
      expect(finalRows).toEqual([
        {
          operation_id: firstId,
          status: 'ERROR',
          error_code: 'MAX_RETRIES_EXCEEDED',
        },
        {
          operation_id: ops[1]!.operation_id,
          status: 'SYNCED',
          error_code: null,
        },
      ]);
    } finally {
      device.close();
    }
  });

  it('shares a singleton SyncEngine mutex per account, coalesces concurrent syncs, and does not advance lastSyncedAt on transport error', async () => {
    const ownerId = randomUUID();
    const device = await setup(':memory:', ownerId);
    try {
      await device.repo.db.transaction((tx) =>
        device.repo.save('water_logs', waterLogInput(device.repo), tx),
      );

      // Transport error during push MUST NOT advance lastSyncedAt
      const failingPushTransport: BidirectionalSyncTransport = {
        applyOperation: async () => {
          throw new DomainError('SYNC_TRANSPORT');
        },
        pullOwnerChanges: async () => ({ rows: [], hasMore: false }),
        getRemoteEntity: async () => null,
      };
      await syncBidirectional(device.db, ownerId, failingPushTransport, {
        now: () => device.clock.value,
      });
      const engineRef1 = getSharedSyncEngine(device.db, ownerId);
      expect(engineRef1).not.toBeNull();
      expect(
        (await getSyncStatusSummary(device.db, ownerId)).lastSyncedAt,
      ).toBeNull();

      // Concurrent syncBidirectional calls coalesce onto the shared mutex/engine
      device.clock.value = '2026-09-05T12:10:00.000Z';
      const applySpy = vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        return 'APPLIED' as const;
      });
      const slowOkTransport: BidirectionalSyncTransport = {
        applyOperation: applySpy,
        pullOwnerChanges: async () => ({ rows: [], hasMore: false }),
        getRemoteEntity: async () => null,
      };

      const [res1, res2] = await Promise.all([
        syncBidirectional(device.db, ownerId, slowOkTransport, {
          now: () => device.clock.value,
        }),
        syncBidirectional(device.db, ownerId, slowOkTransport, {
          now: () => device.clock.value,
        }),
      ]);

      expect(applySpy).toHaveBeenCalledTimes(1);
      expect(res1.pushedApplied).toBe(1);
      expect(res2.pushedApplied).toBe(1);
      expect(getSharedSyncEngine(device.db, ownerId)).toBe(engineRef1);
      expect(
        (await getSyncStatusSummary(device.db, ownerId)).lastSyncedAt,
      ).toBe('2026-09-05T12:10:00.000Z');
    } finally {
      device.close();
    }
  });

  it('persists keyset cursors across SQLite close/reopen and supports resetSyncCursors', async () => {
    const ownerId = randomUUID();
    const server = new ReferenceSyncServer();
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-sync-cursor-'));
    const dbPath = join(dir, 'deviceB.sqlite');
    const deviceA = await setup(':memory:', ownerId);
    let deviceB: Awaited<ReturnType<typeof setup>> | null = null;
    try {
      const log1 = await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save(
          'water_logs',
          waterLogInput(deviceA.repo, { amountMl: 300 }),
          tx,
        ),
      );
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });

      // First session on disk-backed SQLite
      deviceB = await setup(dbPath, ownerId);
      const firstPull = await pullRemoteChanges(deviceB.db, ownerId, server, {
        entityTypes: ['water_logs'],
        now: () => deviceB!.clock.value,
      });
      expect(firstPull.rowsApplied).toBe(1);
      const cursorBeforeClose = await getSyncCursor(
        deviceB.db,
        ownerId,
        'water_logs',
      );
      expect(cursorBeforeClose).not.toBeNull();
      expect(cursorBeforeClose?.lastId).toBe(log1.id);

      // Close and reopen the same SQLite database file
      deviceB.close();
      deviceB = await setup(dbPath, ownerId);

      const cursorAfterReopen = await getSyncCursor(
        deviceB.db,
        ownerId,
        'water_logs',
      );
      expect(cursorAfterReopen).toEqual(cursorBeforeClose);
      expect(await listSyncCursors(deviceB.db, ownerId)).toEqual([
        cursorBeforeClose,
      ]);

      // Pulling again fetches 0 rows because cursor persisted on disk
      const incrementalEmpty = await pullRemoteChanges(
        deviceB.db,
        ownerId,
        server,
        {
          entityTypes: ['water_logs'],
          now: () => deviceB!.clock.value,
        },
      );
      expect(incrementalEmpty.rowsFetched).toBe(0);

      // New write on Device A is fetched incrementally after reopen
      deviceA.clock.value = '2026-09-05T14:00:00.000Z';
      const log2 = await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save(
          'water_logs',
          waterLogInput(deviceA.repo, { amountMl: 450 }),
          tx,
        ),
      );
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });

      const incrementalNext = await pullRemoteChanges(
        deviceB.db,
        ownerId,
        server,
        {
          entityTypes: ['water_logs'],
          now: () => deviceB!.clock.value,
        },
      );
      expect(incrementalNext.rowsFetched).toBe(1);
      expect(incrementalNext.rowsApplied).toBe(1);
      expect((await deviceB.repo.get('water_logs', log2.id)).amountMl).toBe(
        450,
      );

      // Resetting cursors replays cleanly and skips already-matching rows
      await resetSyncCursors(deviceB.db, ownerId, ['water_logs']);
      expect(await getSyncCursor(deviceB.db, ownerId, 'water_logs')).toBeNull();

      const replay = await pullRemoteChanges(deviceB.db, ownerId, server, {
        entityTypes: ['water_logs'],
        now: () => deviceB!.clock.value,
      });
      expect(replay.rowsFetched).toBe(2);
      expect(replay.rowsApplied).toBe(0);
      expect(replay.rowsSkippedSameOrOlder).toBe(2);
    } finally {
      deviceB?.close();
      deviceA.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('syncs one-day default meal removals and custom meal start and end dates between devices', async () => {
    const owner = randomUUID();
    const server = new ReferenceSyncServer();
    const phone = await setup(':memory:', owner);
    const tablet = await setup(':memory:', owner);
    const sync = async (device: typeof phone) => {
      const result = await syncBidirectional(device.db, owner, server, {
        now: () => device.clock.value,
      });
      expect(result.unresolvedConflictCount).toBe(0);
    };
    try {
      const [breakfast] =
        await phone.nutritionCore.ensureDefaultMealSlots('fr');
      await sync(phone);
      await sync(tablet);
      const diaryDate = '2026-12-16';
      const extra = await phone.nutritionCore.createMealSlot({
        label: 'Goûter',
        diaryDate,
      });
      await phone.nutritionCore.deleteMealSlot(breakfast!.id, {
        diaryDate,
        entryIds: [],
      });
      await sync(phone);
      await sync(tablet);
      const firstDay = await tablet.nutritionCore.getDayDiary(diaryDate);
      expect(firstDay.entriesBySlot[extra.id]).toEqual([]);
      expect(firstDay.entriesBySlot[breakfast!.id]).toBeUndefined();
      await tablet.nutritionCore.deleteMealSlot(extra.id, {
        diaryDate: '2026-12-17',
        entryIds: [],
      });
      await sync(tablet);
      await sync(phone);
      for (const { nutritionCore } of [phone, tablet]) {
        expect(
          (await nutritionCore.getDayDiary('2026-12-15')).entriesBySlot[
            extra.id
          ],
        ).toBeUndefined();
        expect(
          (await nutritionCore.getDayDiary(diaryDate)).entriesBySlot[extra.id],
        ).toEqual([]);
        const next = await nutritionCore.getDayDiary('2026-12-17');
        expect(next.entriesBySlot[breakfast!.id]).toEqual([]);
        expect(next.entriesBySlot[extra.id]).toBeUndefined();
      }
    } finally {
      phone.close();
      tablet.close();
    }
  });

  it('converges 2 devices on the same ownerId to exact catalog, meal slots, and measurement types with 0 duplicates (P0-05)', async () => {
    const ownerId = randomUUID();
    const server = new ReferenceSyncServer();
    const deviceA = await setup(':memory:', ownerId);
    const deviceB = await setup(':memory:', ownerId);
    const deviceC = await setup(':memory:', ownerId);
    try {
      // Both Device A and Device B seed independently offline before syncing
      const exIdsA = await installExerciseCatalog(deviceA.repo);
      const slotsA = await deviceA.nutritionCore.ensureDefaultMealSlots('fr');
      const typesA =
        await deviceA.healthProgress.ensureDefaultMeasurementTypes('fr');

      const exIdsB = await installExerciseCatalog(deviceB.repo);
      const slotsB = await deviceB.nutritionCore.ensureDefaultMealSlots('fr');
      const typesB =
        await deviceB.healthProgress.ensureDefaultMeasurementTypes('fr');

      // Deterministic UUIDv5 parity across devices before any sync
      expect(exIdsA).toEqual(exIdsB);
      expect(slotsA.map((s) => s.id)).toEqual(slotsB.map((s) => s.id));
      expect(typesA.map((t) => t.id)).toEqual(typesB.map((t) => t.id));

      // Device A logs a workout using a static GYMTRACK catalog exercise
      const workout = await deviceA.training.start('Bench Session');
      await deviceA.training.addExercise(workout.id, exIdsA[0]!);
      await deviceA.training.finish(workout.id);

      const syncA1 = await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });
      expect(syncA1.unresolvedConflictCount).toBe(0);

      // Device B syncs: adopts default seed collisions cleanly without fake conflicts
      const syncB1 = await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });
      expect(syncB1.pushedConflicts).toBe(0);
      expect(syncB1.unresolvedConflictCount).toBe(0);

      // Device A syncs again
      const syncA2 = await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });
      expect(syncA2.unresolvedConflictCount).toBe(0);

      // Exact counts with zero duplicates on both devices
      expect(await deviceA.repo.list('exercises')).toHaveLength(
        exerciseCatalog.length,
      );
      expect(await deviceB.repo.list('exercises')).toHaveLength(
        exerciseCatalog.length,
      );
      expect(await deviceA.nutritionCore.listMealSlots()).toHaveLength(
        defaultMealSlotKeys.length,
      );
      expect(await deviceB.nutritionCore.listMealSlots()).toHaveLength(
        defaultMealSlotKeys.length,
      );
      expect(await deviceA.healthProgress.listMeasurementTypes()).toHaveLength(
        DEFAULT_MEASUREMENT_TYPES.length,
      );
      expect(await deviceB.healthProgress.listMeasurementTypes()).toHaveLength(
        DEFAULT_MEASUREMENT_TYPES.length,
      );
      expect((await deviceB.repo.get('workouts', workout.id)).title).toBe(
        'Bench Session',
      );

      // Fresh Device C pulls from cloud BEFORE seeding -> 0 duplicates, 0 new outbox ops
      await pullRemoteChanges(deviceC.db, ownerId, server, {
        now: () => deviceC.clock.value,
      });
      await installExerciseCatalog(deviceC.repo);
      await deviceC.nutritionCore.ensureDefaultMealSlots('fr');
      await deviceC.healthProgress.ensureDefaultMeasurementTypes('fr');
      expect(await deviceC.repo.list('exercises')).toHaveLength(
        exerciseCatalog.length,
      );
      expect(await deviceC.nutritionCore.listMealSlots()).toHaveLength(
        defaultMealSlotKeys.length,
      );
      expect(await deviceC.healthProgress.listMeasurementTypes()).toHaveLength(
        DEFAULT_MEASUREMENT_TYPES.length,
      );
      expect(await deviceC.db.all('SELECT * FROM sync_queue')).toHaveLength(0);
    } finally {
      deviceA.close();
      deviceB.close();
      deviceC.close();
    }
  });

  it('isolates conflicts per (entity_type, entity_id) without blocking other entities and retries MAX_RETRIES_EXCEEDED via retryFailedOperations (P0-08)', async () => {
    const ownerId = randomUUID();
    const server = new ReferenceSyncServer();
    const deviceA = await setup(':memory:', ownerId);
    const deviceB = await setup(':memory:', ownerId);
    try {
      // Seed food v1 on A and pull to B
      const food = await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save(
          'user_foods',
          userFoodInput(deviceA.repo, { name: 'Oats v1' }),
          tx,
        ),
      );
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });
      await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });

      // Device A edits food to v2 and pushes
      deviceA.clock.value = '2026-09-05T15:00:00.000Z';
      const foodA = await deviceA.repo.get('user_foods', food.id);
      await deviceA.repo.db.transaction((tx) =>
        deviceA.repo.save('user_foods', { ...foodA, name: 'Oats A v2' }, tx),
      );
      await syncBidirectional(deviceA.db, ownerId, server, {
        now: () => deviceA.clock.value,
      });

      // Device B edits the same food offline (causing a CONFLICT on op1),
      // THEN logs an unrelated workout and an unrelated water log after it in the outbox.
      deviceB.clock.value = '2026-09-05T15:01:00.000Z';
      const foodB1 = await deviceB.repo.get('user_foods', food.id);
      await deviceB.repo.db.transaction((tx) =>
        deviceB.repo.save('user_foods', { ...foodB1, name: 'Oats B v2' }, tx),
      );

      const workoutB = await deviceB.training.start('Unblocked Session');
      const waterB = await deviceB.repo.db.transaction((tx) =>
        deviceB.repo.save(
          'water_logs',
          waterLogInput(deviceB.repo, { amountMl: 600 }),
          tx,
        ),
      );

      // Sync Device B: food op1 conflicts, while workoutB and waterB MUST still sync cleanly!
      const syncB = await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });
      expect(syncB.pushedConflicts).toBe(1);
      expect(syncB.pushedApplied).toBe(2);
      expect(syncB.unresolvedConflictCount).toBe(1);

      expect(
        await server.getRemoteEntity({
          ownerId,
          entityType: 'workouts',
          entityId: workoutB.id,
        }),
      ).not.toBeNull();
      expect(
        await server.getRemoteEntity({
          ownerId,
          entityType: 'water_logs',
          entityId: waterB.id,
        }),
      ).not.toBeNull();

      // A subsequent edit on the conflicted food queues a new PENDING op (cannot coalesce
      // into ERROR/CONFLICT) that remains held behind its own conflict on the next sync.
      const foodB2 = await deviceB.repo.get('user_foods', food.id);
      await deviceB.repo.db.transaction((tx) =>
        deviceB.repo.save('user_foods', { ...foodB2, name: 'Oats B v3' }, tx),
      );
      const syncB2 = await syncBidirectional(deviceB.db, ownerId, server, {
        now: () => deviceB.clock.value,
      });
      expect(syncB2.pushedApplied).toBe(0);
      expect(syncB2.unresolvedConflictCount).toBe(1);

      // Food's second op remains PENDING behind its own CONFLICT (per-entity FIFO preserved)
      const foodOps = await deviceB.db.all<{
        status: string;
        error_code: string | null;
      }>(
        "SELECT status, error_code FROM sync_queue WHERE entity_type='user_foods' AND entity_id=? ORDER BY rowid ASC",
        [food.id],
      );
      expect(foodOps).toEqual([
        { status: 'ERROR', error_code: 'CONFLICT' },
        { status: 'PENDING', error_code: null },
      ]);

      // Test retryFailedOperations() on MAX_RETRIES_EXCEEDED without touching PERMANENT_ERROR
      const failedLog = await deviceB.repo.db.transaction((tx) =>
        deviceB.repo.save(
          'water_logs',
          waterLogInput(deviceB.repo, { amountMl: 350 }),
          tx,
        ),
      );
      const permLog = await deviceB.repo.db.transaction((tx) =>
        deviceB.repo.save(
          'water_logs',
          waterLogInput(deviceB.repo, { amountMl: 150 }),
          tx,
        ),
      );
      await deviceB.db.run(
        "UPDATE sync_queue SET status='ERROR', retry_count=10, error_code='MAX_RETRIES_EXCEEDED', next_attempt_at='2099-01-01T00:00:00.000Z' WHERE entity_id=?",
        [failedLog.id],
      );
      await deviceB.db.run(
        "UPDATE sync_queue SET status='ERROR', retry_count=1, error_code='PERMANENT_ERROR' WHERE entity_id=?",
        [permLog.id],
      );

      const beforeSummary = await getSyncStatusSummary(deviceB.db, ownerId);
      expect(beforeSummary.failedCount).toBe(1);

      const resetCount = await retryFailedOperations(deviceB.db, ownerId, {
        now: () => '2026-09-05T15:05:00.000Z',
      });
      expect(resetCount).toBe(1);

      const resetRow = await deviceB.db.first<{
        status: string;
        retry_count: number;
        error_code: string | null;
        next_attempt_at: string;
      }>(
        'SELECT status, retry_count, error_code, next_attempt_at FROM sync_queue WHERE entity_id=?',
        [failedLog.id],
      );
      expect(resetRow).toEqual({
        status: 'PENDING',
        retry_count: 0,
        error_code: null,
        next_attempt_at: '2026-09-05T15:05:00.000Z',
      });

      const permRow = await deviceB.db.first<{
        status: string;
        error_code: string | null;
      }>('SELECT status, error_code FROM sync_queue WHERE entity_id=?', [
        permLog.id,
      ]);
      expect(permRow).toEqual({
        status: 'ERROR',
        error_code: 'PERMANENT_ERROR',
      });

      deviceB.clock.value = '2026-09-05T15:06:00.000Z';
      const syncAfterRetry = await syncBidirectional(
        deviceB.db,
        ownerId,
        server,
        { now: () => deviceB.clock.value },
      );
      expect(syncAfterRetry.pushedApplied).toBe(1);
      expect(
        (await getSyncStatusSummary(deviceB.db, ownerId)).failedCount,
      ).toBe(0);
    } finally {
      deviceA.close();
      deviceB.close();
    }
  });
});
