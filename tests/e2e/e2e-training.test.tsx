import { renderedText } from '../helpers/renderedText';
import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import History from '../../app/history';
import { buildStatistics } from '../../src/features/statistics/model';
import { buildMuscleStatistics } from '../../src/features/statistics/muscles';
import { createLocalQueryClient } from '../../src/providers/localQueryClient';
import { usePreferences } from '../../src/store/preferences';
import { setup } from '../helpers/database';

let activeServices: Awaited<ReturnType<typeof setup>> | undefined;
let root: ReactTestRenderer | undefined;
let client: QueryClient | undefined;

vi.mock('../../src/providers/AppProvider', () => ({
  useServices: () => {
    if (!activeServices) throw new Error('ACTIVE_SERVICES_NOT_READY');
    return activeServices;
  },
}));

vi.mock('../../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));

vi.mock('expo-router', () => ({
  useIsFocused: () => true,
  router: { navigate: vi.fn() },
}));

vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
  Alert: { alert: vi.fn() },
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg', effort: 'RPE' });
  onlineManager.setOnline(false);
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  client?.clear();
  client = undefined;
  activeServices = undefined;
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function flush(turns = 5) {
  for (let i = 0; i < turns; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

async function waitFor(predicate: () => boolean, label: string) {
  for (let i = 0; i < 40; i++) {
    if (predicate()) return;
    await flush(1);
  }
  throw new Error(
    `Timed out waiting for: ${label}\nVisible text:\n${allText()}`,
  );
}

describe('§206 E2E Training — routine -> workout -> sets/superset/rest -> PR -> summary -> stats -> restart', () => {
  it('runs the full training lifecycle end-to-end on real on-disk SQLite v18 with UI history verification and reopen persistence', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-training-'));
    const dbPath = join(dir, 'training.db');
    const ownerId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-05T08:00:00.000Z';

      // Verify schema is at SQLite v21
      const migrationRow = await s.db.first<{ maxVersion: number }>(
        'SELECT MAX(version) AS maxVersion FROM schema_migrations',
      );
      expect(migrationRow?.maxVersion).toBe(21);

      // 1. Seed baseline workout on previous day so PR improvements are clearly measurable
      const bench = await s.training.createExercise({
        name: 'Développé couché barre',
        primaryMuscle: 'chest',
        secondaryMuscles: ['triceps', 'shoulders'],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Contrôle excentrique 2s',
        defaultRestSeconds: 120,
      });
      const row = await s.training.createExercise({
        name: 'Rowing barre pronation',
        primaryMuscle: 'back',
        secondaryMuscles: ['biceps'],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Buste incliné 45°',
        defaultRestSeconds: 90,
      });

      const baselineWorkout = await s.training.start('Baseline Upper');
      const baseBenchItem = await s.training.addExercise(
        baselineWorkout.id,
        bench.id,
      );
      const baseState = await s.training.state();
      const baseSet = baseState.sets.find(
        (x) => x.workoutExerciseId === baseBenchItem.id,
      )!;
      await s.training.updateSet(baseSet.id, {
        type: 'NORMAL',
        weightKg: 80,
        reps: 8,
        rpe: 8,
      });
      s.clock.value = '2026-09-05T08:15:00.000Z';
      await s.training.completeSet(baseSet.id, true);
      s.clock.value = '2026-09-05T08:30:00.000Z';
      await s.training.finish(baselineWorkout.id);

      // 2. Create Routine with bench + row and target sets
      s.clock.value = '2026-09-06T09:00:00.000Z';
      const routine = await s.routines.create('Upper Force A');
      await s.routines.update(routine.id, {
        notes: 'Routine force haut du corps',
      });
      const rBench = await s.routines.addExercise(routine.id, bench.id);
      const rRow = await s.routines.addExercise(routine.id, row.id);
      const rDetailInitial = await s.routines.detail(routine.id);
      const rBenchSet0 = rDetailInitial.exercises.find(
        (e) => e.item.id === rBench.id,
      )!.sets[0]!;
      await s.routines.updateSet(rBenchSet0.id, {
        type: 'WARMUP',
        weightKg: 50,
        reps: 10,
      });
      const rBenchSet1 = await s.routines.addSet(rBench.id);
      await s.routines.updateSet(rBenchSet1.id, {
        type: 'NORMAL',
        weightKg: 90,
        reps: 8,
        rpe: 8.5,
      });
      const rRowSet0 = rDetailInitial.exercises.find(
        (e) => e.item.id === rRow.id,
      )!.sets[0]!;
      await s.routines.updateSet(rRowSet0.id, {
        type: 'NORMAL',
        weightKg: 70,
        reps: 10,
        rpe: 8,
      });

      // 3. Start active workout from Routine
      s.clock.value = '2026-09-06T09:05:00.000Z';
      const activeWorkout = await s.workoutTemplates.startRoutine(routine.id);
      expect(activeWorkout.routineId).toBe(routine.id);
      expect(activeWorkout.status).toBe('ACTIVE');

      // 4. Create custom exercise mid-workout & add to active workout
      const customFly = await s.training.createExercise({
        name: 'Écarté poulie unilatéral custom',
        primaryMuscle: 'chest',
        secondaryMuscles: ['shoulders'],
        equipment: 'cable',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Tension continue',
        defaultRestSeconds: 60,
      });
      const flyItem = await s.training.addExercise(
        activeWorkout.id,
        customFly.id,
      );

      let st = await s.training.state();
      const benchItem = st.workoutExercises.find(
        (we) => we.workoutId === activeWorkout.id && we.exerciseId === bench.id,
      )!;
      const rowItem = st.workoutExercises.find(
        (we) => we.workoutId === activeWorkout.id && we.exerciseId === row.id,
      )!;

      // 5. Log WARMUP + NORMAL (with RPE) + DROPSET sets on Bench
      const benchSets = st.sets
        .filter((set) => set.workoutExerciseId === benchItem.id)
        .sort((a, b) => a.position - b.position);
      expect(benchSets).toHaveLength(2);
      const warmupSet = benchSets[0]!;
      const topWorkingSet = benchSets[1]!;

      // Add a dropset to Bench
      const dropSet = await s.training.addSet(benchItem.id);
      await s.training.updateSet(dropSet.id, {
        type: 'DROP_SET',
        weightKg: 65,
        reps: 12,
        rpe: 9.5,
      });

      // 6. Group Row + Custom Fly as a Superset (90s rest between rounds)
      const supersetGroup = await s.supersets.create(
        { workoutId: activeWorkout.id },
        [rowItem.id, flyItem.id],
        90,
      );
      expect(supersetGroup.restSeconds).toBe(90);

      // Complete Bench sets -> warmup, then PR-breaking top set (90kg x 8 > 80kg x 8), then dropset
      s.clock.value = '2026-09-06T09:10:00.000Z';
      await s.training.completeSet(warmupSet.id, true);

      s.clock.value = '2026-09-06T09:15:00.000Z';
      await s.training.completeSet(topWorkingSet.id, true);

      // Rest timer active from Bench default rest (120s) -> adjust +15s -> verify deadline & reconcile notification -> skip
      let afterTopSet = await s.training.state();
      expect(afterTopSet.active?.restEndsAt).toBe('2026-09-06T09:17:00.000Z');

      await s.restTimer.notifications(true);
      await s.restTimer.command({
        requestId: randomUUID(),
        workoutId: activeWorkout.id,
        action: { type: 'ADJUST', seconds: 15 },
      });
      afterTopSet = await s.training.state();
      expect(afterTopSet.active?.restEndsAt).toBe('2026-09-06T09:17:15.000Z');

      await s.restNotifications.reconcile();
      expect(s.scheduledRest.size).toBe(1);

      await s.restTimer.command({
        requestId: randomUUID(),
        workoutId: activeWorkout.id,
        action: { type: 'SKIP' },
      });
      afterTopSet = await s.training.state();
      expect(afterTopSet.active?.restEndsAt).toBeNull();
      await s.restNotifications.reconcile();
      expect(s.scheduledRest.size).toBe(0);

      s.clock.value = '2026-09-06T09:20:00.000Z';
      await s.training.completeSet(dropSet.id, true);

      // Complete Superset round: Row set (mid-round -> no rest) -> Fly set (end of round -> 90s superset rest!)
      st = await s.training.state();
      const rowSet = st.sets.find((x) => x.workoutExerciseId === rowItem.id)!;
      const flySet = st.sets.find((x) => x.workoutExerciseId === flyItem.id)!;
      await s.training.updateSet(flySet.id, {
        type: 'NORMAL',
        weightKg: 20,
        reps: 15,
        rpe: 8,
      });

      s.clock.value = '2026-09-06T09:25:00.000Z';
      await s.training.completeSet(rowSet.id, true);
      expect((await s.training.state()).active?.restEndsAt).toBeNull();

      s.clock.value = '2026-09-06T09:26:00.000Z';
      await s.training.completeSet(flySet.id, true);
      expect((await s.training.state()).active?.restEndsAt).toBe(
        '2026-09-06T09:27:30.000Z',
      );

      // 7. Review workout summary -> verify PR detection & working volume (excluding WARMUP 50x10!)
      s.clock.value = '2026-09-06T09:50:00.000Z';
      const review = await s.workoutSummary.review(activeWorkout.id);
      // Working volume = bench normal (90*8=720) + bench dropset (65*12=780) + row (70*10=700) + fly (20*15=300) = 2500 kg
      expect(review.summary.volumeKg).toBe(2500);
      expect(review.summary.completedSets).toBe(5);
      expect(review.summary.unfinishedSets).toBe(0);
      expect(review.summary.exercises).toBe(3);
      // PRs detected on Bench (90kg > 80kg max weight, higher 1RM, higher session volume)
      const benchPrs = review.records.filter((r) => r.exerciseId === bench.id);
      expect(benchPrs.length).toBeGreaterThanOrEqual(2);
      expect(benchPrs.some((r) => r.type === 'MAX_WEIGHT')).toBe(true);
      expect(benchPrs.some((r) => r.type === 'MAX_ESTIMATED_1RM')).toBe(true);

      // 8. Finalize workout with metadata
      const finalized = await s.workoutSummary.finalize({
        review: review.review,
        metadata: {
          title: 'Upper Force A — PR Session',
          notes: 'Excellent sensations sur le couché et le superset',
          privacy: 'PRIVATE',
          caloriesKcal: 420,
        },
      });
      expect(finalized.status).toBe('FINISHED');
      expect(finalized.title).toBe('Upper Force A — PR Session');

      // 9. History & Muscle Statistics verification
      const finalState = await s.training.state();
      expect(finalState.active).toBeNull();
      expect(finalState.history).toHaveLength(2);

      const refDate = new Date('2026-09-06T12:00:00.000Z');
      const stats = buildStatistics(finalState, 'ALL', refDate, bench.id);
      expect(stats.totals.workouts).toBe(2);
      // Total completed sets across both workouts: 1 (baseline) + 5 (PR session including warmup) = 6
      expect(stats.totals.sets).toBe(6);
      expect(stats.exercise.maxWeightKg).toBe(90);

      const muscleStats = buildMuscleStatistics(finalState, '7D', refDate);
      const chestRow = muscleStats.rows.find((r) => r.muscle === 'chest');
      const backRow = muscleStats.rows.find((r) => r.muscle === 'back');
      const tricepsRow = muscleStats.rows.find((r) => r.muscle === 'triceps');
      expect(chestRow?.primary.sets).toBe(4); // 1 baseline bench + 2 working bench + 1 fly (warmup excluded!)
      expect(backRow?.primary.sets).toBe(1);
      expect(tricepsRow?.secondary.sets).toBe(3); // 1 baseline bench + 2 working bench

      // 10. Mount History screen UI against real SQLite v17 services to confirm end-to-end UI rendering
      activeServices = s;
      client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client!}>
            <History />
          </QueryClientProvider>,
        );
      });
      await waitFor(
        () =>
          allText().includes('Upper Force A — PR Session') &&
          allText().includes('Baseline Upper'),
        'History UI rendered both finished workouts',
      );

      // 11. Unmount UI, close on-disk SQLite, reopen fresh handle -> verify complete persistence + outbox
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      client.clear();
      client = undefined;
      activeServices = undefined;
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);
      const reopenedState = await s.training.state();
      expect(reopenedState.history).toHaveLength(2);
      expect(reopenedState.history[0]?.title).toBe(
        'Upper Force A — PR Session',
      );
      expect(
        reopenedState.exercises.some(
          (e) => e.name === 'Écarté poulie unilatéral custom',
        ),
      ).toBe(true);
      expect(reopenedState.groups).toHaveLength(1);
      expect(
        reopenedState.performance.recordsByWorkoutId[finalized.id]?.some(
          (r) => r.exerciseId === bench.id && r.type === 'MAX_WEIGHT',
        ),
      ).toBe(true);

      const routinesAfter = await s.routines.list();
      expect(routinesAfter.map((r) => r.name)).toContain('Upper Force A');

      const outboxRows = await s.db.all<{ operation_id: string }>(
        'SELECT operation_id FROM sync_queue WHERE owner_id = ?',
        [ownerId],
      );
      expect(outboxRows.length).toBeGreaterThanOrEqual(20);
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
        root = undefined;
      }
      client?.clear();
      client = undefined;
      activeServices = undefined;
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
