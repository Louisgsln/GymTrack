import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setup, startWithSet } from './helpers/database';
import { photoSource, pngHeader } from './helpers/media';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr } from '../src/i18n/messages';
import { expoDatabase, type ExpoConnection } from '../src/database/expo';
import type { SqlValue } from '../src/database/connection';
import { migrate } from '../src/database/migrations';
import { EntityRepository } from '../src/repositories/entities';
import { TrainingService } from '../src/services/training';
import { RoutineService } from '../src/services/routines';
import { activeProgramSettingKey } from '../src/services/programs';
import { WorkoutTemplateService } from '../src/services/workoutTemplates';
import { WarmupCalculatorService } from '../src/services/warmupCalculator';
import { RoutineSharingService } from '../src/services/routineSharing';
import { WorkoutMediaService } from '../src/services/workoutMedia';
import { sanitizeAndValidateImageBytes } from '../src/features/media/native';
import type { MediaFiles } from '../src/features/media/model';
import { localDay } from '../src/features/history/dates';
import {
  getDailyAggregate,
  recomputeDailyAggregate,
} from '../src/services/dailyAggregates';
import {
  getExerciseTrainingAggregate,
  getUserTrainingAggregate,
  recomputeTrainingAggregates,
} from '../src/services/trainingAggregates';
import {
  pullRemoteChanges,
  type BidirectionalSyncTransport,
} from '../src/sync/pull';
import { syncBidirectional } from '../src/sync/coordinator';
import type { SyncOperation } from '../src/sync/engine';
import type { RemoteEntityRow } from '../src/types/authSync';
import type { EntityType } from '../src/types/entities';
import { DomainError } from '../src/utils/errors';
import { WorkoutSummary } from '../src/features/training/WorkoutSummary';
import { ActiveWorkout } from '../src/features/training/ActiveWorkout';
import Plan from '../app/plan';

const routerState = vi.hoisted(() => ({
  params: { sport: 'strength' } as { sport?: string },
  navigate: vi.fn(),
  back: vi.fn(),
}));

let activeServices: Awaited<ReturnType<typeof setup>> | undefined;
let root: ReactTestRenderer | undefined;
let client: QueryClient | undefined;

vi.mock('expo-file-system', () => ({
  File: class {},
  FileMode: { ReadOnly: 'read-only' },
  Paths: { document: 'file:///documents' },
  Directory: class {},
}));
vi.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: vi.fn(),
  getPendingResultAsync: vi.fn(),
}));
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => activeServices,
}));
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
vi.mock('expo-router', () => ({
  router: { navigate: routerState.navigate, back: routerState.back },
  useIsFocused: () => true,
  useLocalSearchParams: () => routerState.params,
}));
vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  Keyboard: { dismiss: vi.fn() },
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  FlatList: ({
    data,
    renderItem,
    ListFooterComponent,
  }: {
    data: unknown[];
    renderItem: (info: { item: unknown; index: number }) => React.ReactNode;
    ListFooterComponent?: React.ReactNode;
  }) =>
    React.createElement(
      'FlatList',
      null,
      data.map((item, index) => renderItem({ item, index })),
      ListFooterComponent ?? null,
    ),
  Animated: {
    ScrollView: 'ScrollView',
    View: 'View',
    divide: (value: number, divisor: number) => value / divisor,
    event: () => undefined,
  },
  useAnimatedValue: (value: number) => value,
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v, hairlineWidth: 1 },
  useColorScheme: () => 'dark',
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
  Alert: { alert: vi.fn() },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

function buildJpegWithExif(): Uint8Array {
  // Minimal valid JPEG SOI + APP1(EXIF) + SOF0 + SOS + EOI
  const app1Payload = new TextEncoder().encode(
    'Exif\0\0MM\0*\0\0\0\x08GPS_TEST_METADATA_12345',
  );
  const app1Len = app1Payload.length + 2;
  const app1 = new Uint8Array(2 + app1Len);
  app1[0] = 0xff;
  app1[1] = 0xe1;
  app1[2] = (app1Len >> 8) & 0xff;
  app1[3] = app1Len & 0xff;
  app1.set(app1Payload, 4);

  const soi = Uint8Array.from([0xff, 0xd8]);
  // Minimal APP0 (JFIF) + SOS + scan data + EOI
  const jfif = Uint8Array.from([
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00,
    0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
  ]);
  const sosAndEoi = Uint8Array.from([
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x11, 0x22,
    0xff, 0xd9,
  ]);

  const out = new Uint8Array(
    soi.length + app1.length + jfif.length + sosAndEoi.length,
  );
  let offset = 0;
  for (const part of [soi, app1, jfif, sosAndEoi]) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

class InMemoryCloudSync implements BidirectionalSyncTransport {
  private readonly rows = new Map<EntityType, Map<string, RemoteEntityRow>>();
  private tick = 0;

  private table(type: EntityType) {
    let map = this.rows.get(type);
    if (!map) {
      map = new Map();
      this.rows.set(type, map);
    }
    return map;
  }

  async applyOperation(op: SyncOperation) {
    const parsed = JSON.parse(op.payload) as {
      id: string;
      ownerId: string;
      revision: number;
      updatedAt: string;
    };
    const updatedAt = new Date(
      Date.parse('2026-09-05T12:00:00.000Z') + ++this.tick * 1000,
    ).toISOString();
    this.table(op.entity_type).set(op.entity_id, {
      id: op.entity_id,
      ownerId: op.owner_id,
      revision: parsed.revision,
      payload: parsed,
      updatedAt,
    });
    return 'APPLIED' as const;
  }

  async pullOwnerChanges(request: {
    ownerId: string;
    entityType: EntityType;
    sinceUpdatedAt: string | null;
    sinceId: string | null;
    limit: number;
  }) {
    const all = [...this.table(request.entityType).values()]
      .filter((row) => row.ownerId === request.ownerId)
      .sort(
        (a, b) =>
          a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id),
      );
    const filtered = all.filter((row) => {
      if (!request.sinceUpdatedAt) return true;
      if (row.updatedAt > request.sinceUpdatedAt) return true;
      if (row.updatedAt === request.sinceUpdatedAt && request.sinceId) {
        return row.id > request.sinceId;
      }
      return false;
    });
    const slice = filtered.slice(0, request.limit);
    return {
      rows: slice,
      hasMore: filtered.length > request.limit,
    };
  }

  async getRemoteEntity(params: {
    ownerId: string;
    entityType: EntityType;
    entityId: string;
  }) {
    const row = this.table(params.entityType).get(params.entityId);
    return row && row.ownerId === params.ownerId ? row : null;
  }
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg', effort: 'RPE' });
  onlineManager.setOnline(false);
  routerState.params = { sport: 'strength' };
  routerState.navigate.mockReset();
  routerState.back.mockReset();
});

afterEach(async () => {
  if (root) {
    await act(async () => root!.unmount());
    root = undefined;
  }
  client?.clear();
  client = undefined;
  activeServices?.close();
  activeServices = undefined;
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});

describe('Cime Train & Media regression fixes (TR-1..TR-12, CR-11)', () => {
  it('TR-1: imports real JPEG photos whose size shrinks after EXIF metadata stripping without throwing MEDIA_MISSING', async () => {
    const s = await setup();
    try {
      const w = await s.training.start('Photo Session');
      const rawJpeg = buildJpegWithExif();
      const expectedSanitized = sanitizeAndValidateImageBytes(
        rawJpeg,
        'image/jpeg',
        20 * 1024 * 1024,
      );
      expect(expectedSanitized.byteLength).toBeLessThan(rawJpeg.byteLength);

      const blobs = new Map<string, Uint8Array>([
        ['file:///camera/exif.jpg', rawJpeg],
      ]);
      const files: MediaFiles = {
        async inspect(uri) {
          const data = blobs.get(uri);
          if (!data) throw new DomainError('MEDIA_MISSING');
          return { size: data.byteLength, header: data.slice(0, 32) };
        },
        uri: (owner, id, ext) => `file:///private/${owner}/${id}.${ext}`,
        async copy(source, owner, id, ext) {
          const data = blobs.get(source);
          if (!data) throw new DomainError('MEDIA_MISSING');
          const sanitized = sanitizeAndValidateImageBytes(
            data,
            'image/jpeg',
            20 * 1024 * 1024,
          );
          blobs.set(this.uri(owner, id, ext), sanitized);
          return sanitized.byteLength;
        },
        async get(owner, id, ext) {
          const uri = this.uri(owner, id, ext);
          const data = blobs.get(uri);
          return data ? { uri, size: data.byteLength } : null;
        },
        async remove(owner, id, ext) {
          blobs.delete(this.uri(owner, id, ext));
        },
      };

      const mediaService = new WorkoutMediaService(
        s.repo,
        files,
        s.media.picker,
      );
      const saved = await mediaService.add(w.id, {
        uri: 'file:///camera/exif.jpg',
        width: 1200,
        height: 900,
        durationSeconds: null,
      });
      expect(saved.mimeType).toBe('image/jpeg');
      expect(saved.sizeBytes).toBe(expectedSanitized.byteLength);
      const listed = await mediaService.list(w.id);
      expect(listed.items).toHaveLength(1);
      expect(listed.items[0]!.uri).toContain(saved.id);

      // Unstripped partial copy still fails with MEDIA_MISSING
      s.media.objects.set(photoSource.uri, { size: 100, header: pngHeader });
      s.media.faults.partial = true;
      await expect(s.workoutMedia.add(w.id, photoSource)).rejects.toThrow(
        'MEDIA_MISSING',
      );
    } finally {
      s.close();
    }
  });

  it('TR-2: removed active-workout exercises stay tombstoned after push + pull sync on same and second device', async () => {
    const ownerId = randomUUID();
    const deviceA = await setup(':memory:', ownerId);
    const deviceB = await setup(':memory:', ownerId);
    try {
      const { workout, exercise, item: first } = await startWithSet(deviceA);
      const second = await deviceA.training.addExercise(
        workout.id,
        exercise.id,
      );
      const cloud = new InMemoryCloudSync();

      // Initial bidirectional sync pushes both exercises to cloud and pulls to device B
      await syncBidirectional(deviceA.db, ownerId, cloud, {
        now: () => '2026-09-05T13:00:00.000Z',
      });
      await syncBidirectional(deviceB.db, ownerId, cloud, {
        now: () => '2026-09-05T13:00:00.000Z',
      });
      expect((await deviceB.training.state()).workoutExercises).toHaveLength(2);

      // Remove first exercise on device A
      await deviceA.training.removeExercise(first.id);
      expect(
        (await deviceA.training.state()).workoutExercises.map((e) => e.id),
      ).toEqual([second.id]);

      // Push + pull on device A (reproduces 2s auto-sync on same device)
      await syncBidirectional(deviceA.db, ownerId, cloud, {
        now: () => '2026-09-05T13:00:00.000Z',
      });
      await pullRemoteChanges(deviceA.db, ownerId, cloud, {
        now: () => '2026-09-05T13:00:00.000Z',
      });
      const stateAfterSameDevicePull = await deviceA.training.state();
      expect(
        stateAfterSameDevicePull.workoutExercises.map((e) => e.id),
      ).toEqual([second.id]);
      expect(stateAfterSameDevicePull.workoutExercises[0]!.position).toBe(0);

      // Pull on device B: removed exercise does NOT resurrect
      await syncBidirectional(deviceB.db, ownerId, cloud, {
        now: () => '2026-09-05T13:00:00.000Z',
      });
      const stateB = await deviceB.training.state();
      expect(stateB.workoutExercises.map((e) => e.id)).toEqual([second.id]);
      expect(
        stateB.sets.some((set) => set.workoutExerciseId === first.id),
      ).toBe(false);

      // Summary review excludes tombstoned exercise
      const review = await deviceB.workoutSummary.review(workout.id);
      expect(review.summary.completedSets).toBe(0);
    } finally {
      deviceA.close();
      deviceB.close();
    }
  });

  it('TR-3: WorkoutSummaryService.finalize() and TrainingService.finish() refresh daily_aggregates and training_aggregates atomically', async () => {
    const s = await setup();
    try {
      // Pre-warm cached daily & training aggregates for today
      const today = localDay(s.clock.value);
      await recomputeDailyAggregate(s.db, s.repo, s.ownerId, today);
      await recomputeTrainingAggregates(s.db, s.repo, s.ownerId);

      // 1. Finalize via WorkoutSummaryService
      const { workout: w1, exercise, set: s1 } = await startWithSet(s);
      await s.training.updateSet(s1.id, { weightKg: 100, reps: 5 });
      await s.training.completeSet(s1.id, true);
      s.clock.value = '2026-09-05T12:30:00.000Z';
      const review = await s.workoutSummary.review(w1.id);
      await s.workoutSummary.finalize({
        review: review.review,
        metadata: {
          title: 'Finalized via Summary',
          notes: '',
          privacy: 'PRIVATE',
          caloriesKcal: 250,
        },
      });

      const dailyAfterSummary = await getDailyAggregate(
        s.db,
        s.repo,
        s.ownerId,
        today,
        { allowRecompute: false },
      );
      expect(dailyAfterSummary?.workoutCount).toBe(1);
      expect(dailyAfterSummary?.workoutVolumeKg).toBe(500);

      const userAgg1 = await getUserTrainingAggregate(s.db, s.repo, s.ownerId, {
        allowRecompute: false,
      });
      expect(userAgg1?.completedWorkouts).toBe(1);
      expect(userAgg1?.totalVolumeKg).toBe(500);
      const exAgg1 = await getExerciseTrainingAggregate(
        s.db,
        s.repo,
        s.ownerId,
        exercise.id,
        { allowRecompute: false },
      );
      expect(exAgg1?.bestWeightKg).toBe(100);

      // 2. Finish via TrainingService.finish()
      s.clock.value = '2026-09-05T15:00:00.000Z';
      const w2 = await s.training.start('Direct Finish');
      const item2 = await s.training.addExercise(w2.id, exercise.id);
      const set2 = (await s.training.state()).sets.find(
        (row) => row.workoutExerciseId === item2.id,
      )!;
      await s.training.updateSet(set2.id, { weightKg: 120, reps: 4 });
      await s.training.completeSet(set2.id, true);
      s.clock.value = '2026-09-05T15:40:00.000Z';
      await s.training.finish(w2.id);

      const dailyAfterFinish = await getDailyAggregate(
        s.db,
        s.repo,
        s.ownerId,
        today,
        { allowRecompute: false },
      );
      expect(dailyAfterFinish?.workoutCount).toBe(2);
      expect(dailyAfterFinish?.workoutVolumeKg).toBe(500 + 480);

      const userAgg2 = await getUserTrainingAggregate(s.db, s.repo, s.ownerId, {
        allowRecompute: false,
      });
      expect(userAgg2?.completedWorkouts).toBe(2);
      expect(userAgg2?.bestWeightKg).toBe(120);
    } finally {
      s.close();
    }
  });

  it('TR-4: WorkoutSummary closes cleanly and invalidates queries even if updateRoutineFromWorkout fails after finalize()', async () => {
    activeServices = await setup();
    client = createLocalQueryClient();
    const { exercise } = await startWithSet(activeServices);
    const activeW = (await activeServices.training.state()).active!;
    await activeServices.training.finish(activeW.id, true);

    const routine = await activeServices.routines.create('Push A');
    await activeServices.routines.addExercise(routine.id, exercise.id);
    const workout = await activeServices.workoutTemplates.startRoutine(
      routine.id,
    );
    const state = await activeServices.training.state();
    const activeItem = state.workoutExercises.find(
      (e) => e.workoutId === workout.id,
    )!;
    const set = state.sets.find((s) => s.workoutExerciseId === activeItem.id)!;
    await activeServices.training.updateSet(set.id, { weightKg: 60, reps: 8 });
    await activeServices.training.completeSet(set.id, true);

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(
      activeServices.workoutTemplates,
      'updateRoutineFromWorkout',
    ).mockRejectedValueOnce(new DomainError('NOT_FOUND'));
    const onClose = vi.fn();

    await act(async () => {
      root = create(
        React.createElement(
          QueryClientProvider,
          { client: client! },
          React.createElement(WorkoutSummary, {
            workoutId: workout.id,
            inline: true,
            onClose,
          }),
        ),
      );
    });
    await settle();

    // Enable "update routine" toggle
    const updateToggle = root!.root.findByProps({
      testID: 'summary-update-routine',
    });
    await act(async () => {
      updateToggle.props.onPress();
    });
    await settle();

    // Tap Finish/Save
    const finishBtn = root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.accessibilityLabel === fr.summarySave,
    );
    await act(async () => {
      finishBtn.props.onPress();
    });
    await settle();

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalled();
    const after = await activeServices.training.state();
    expect(after.active).toBeNull();
    expect(after.history.some((w) => w.id === workout.id)).toBe(true);
  });

  it('TR-5: ProgramService.remove() deletes active-program setting when removing the active program', async () => {
    const s = await setup();
    try {
      const program = await s.programs.create('PPL');
      await s.programs.setActiveProgram(program.id);
      const key = activeProgramSettingKey(s.ownerId);
      expect(
        await s.db.first('SELECT value FROM local_settings WHERE key = ?', [
          key,
        ]),
      ).toEqual({ value: program.id });

      await s.programs.remove(program.id);

      expect(
        await s.db.first('SELECT value FROM local_settings WHERE key = ?', [
          key,
        ]),
      ).toBeNull();
      expect(await s.programs.activeProgramId()).toBeNull();
    } finally {
      s.close();
    }
  });

  it('TR-6: TrainingService.saveFinishedWorkoutEdits() is atomic and does not duplicate sets on retry after rollback', async () => {
    const s = await setup();
    try {
      const { workout, item, set: set1 } = await startWithSet(s);
      await s.training.updateSet(set1.id, { weightKg: 80, reps: 8 });
      await s.training.completeSet(set1.id, true);
      const set2 = await s.training.addSet(item.id);
      await s.training.updateSet(set2.id, { weightKg: 85, reps: 6 });
      await s.training.completeSet(set2.id, true);
      await s.training.finish(workout.id);

      // Inject failure on inserting the new added set inside saveFinishedWorkoutEdits
      await s.db.exec(
        `CREATE TRIGGER fail_third_set BEFORE INSERT ON workout_sets
         WHEN (SELECT COUNT(*) FROM workout_sets WHERE workout_exercise_id = NEW.workout_exercise_id) >= 2
         BEGIN SELECT RAISE(ABORT, 'INJECTED_ADD_FAIL'); END;`,
      );

      const editPayload = {
        metadata: { title: 'Atomic Edited Title' },
        deleteSetIds: [set2.id],
        updateSets: [{ setId: set1.id, patch: { weightKg: 90, reps: 10 } }],
        addSets: [
          { workoutExerciseId: item.id, patch: { weightKg: 95, reps: 5 } },
        ],
      };

      await expect(
        s.training.saveFinishedWorkoutEdits(workout.id, editPayload),
      ).rejects.toThrow('INJECTED_ADD_FAIL');

      // Nothing was partially committed
      const afterRollback = await s.training.state();
      expect(afterRollback.history[0]!.title).toBe(workout.title);
      const setsAfterRollback = afterRollback.sets.filter(
        (row) => row.workoutExerciseId === item.id,
      );
      expect(setsAfterRollback).toHaveLength(2);
      expect(
        setsAfterRollback.find((row) => row.id === set1.id)!.weightKg,
      ).toBe(80);

      // Remove fault and retry: commits cleanly once without duplicating added sets
      await s.db.exec('DROP TRIGGER fail_third_set');
      await s.training.saveFinishedWorkoutEdits(workout.id, editPayload);

      const afterRetry = await s.training.state();
      expect(afterRetry.history[0]!.title).toBe('Atomic Edited Title');
      const liveSets = afterRetry.sets.filter(
        (row) => row.workoutExerciseId === item.id,
      );
      expect(liveSets).toHaveLength(2); // set1 updated + 1 new set (set2 deleted)
      expect(liveSets.map((row) => row.weightKg)).toEqual([90, 95]);
    } finally {
      s.close();
    }
  });

  it('TR-7: ActiveWorkout Replace Exercise modal disables multi-select and closes immediately after replacement', async () => {
    activeServices = await setup();
    client = createLocalQueryClient();
    const { workout, exercise: bench } = await startWithSet(activeServices);
    const incline = await activeServices.training.createExercise({
      name: 'Incline Dumbbell Press',
      primaryMuscle: 'chest',
      secondaryMuscles: ['triceps'],
      equipment: 'dumbbell',
      trackingType: 'WEIGHT_REPS',
      instructions: '',
      defaultRestSeconds: 90,
    });
    const state = await activeServices.training.state();

    await act(async () => {
      root = create(
        React.createElement(
          QueryClientProvider,
          { client: client! },
          React.createElement(ActiveWorkout, {
            workout,
            data: state,
            training: activeServices!.training,
            onMinimize: () => {},
          }),
        ),
      );
    });
    await settle();

    // Tap Replace Exercise directly on the active exercise card
    const replaceBtn = root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        typeof n.props.accessibilityLabel === 'string' &&
        n.props.accessibilityLabel.startsWith(fr.replaceExercise),
    );
    await act(async () => {
      replaceBtn.props.onPress();
    });
    await settle();

    // Multi-select button must NOT be present inside Replace Exercise modal
    const multiSelectBtns = root!.root.findAll(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.accessibilityLabel === fr.selectMultipleExercises,
    );
    expect(multiSelectBtns).toHaveLength(0);

    // Selecting replacement exercise replaces bench with incline and closes the modal
    const addInclineBtn = root!.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.accessibilityLabel === `${fr.addExercise} · ${incline.name}`,
    );
    await act(async () => {
      addInclineBtn.props.onPress();
    });
    await settle();

    const updated = await activeServices.training.state();
    expect(updated.workoutExercises[0]!.exerciseId).toBe(incline.id);
    expect(updated.workoutExercises[0]!.exerciseId).not.toBe(bench.id);
    // Replace modal is closed (no picker content rendered)
    expect(
      root!.root.findAll(
        (n) => n.props.testID === 'exercise-picker-modal-content',
      ),
    ).toHaveLength(0);
  });

  it('TR-8: WorkoutTemplateService.updateRoutineFromWorkout() drops orphaned <2-member superset_groups so routine export succeeds', async () => {
    const s = await setup();
    try {
      const exA = await s.training.createExercise({
        name: 'Row A',
        primaryMuscle: 'back',
        secondaryMuscles: [],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: '',
        defaultRestSeconds: 90,
      });
      const exB = await s.training.createExercise({
        name: 'Curl B',
        primaryMuscle: 'biceps',
        secondaryMuscles: [],
        equipment: 'dumbbell',
        trackingType: 'WEIGHT_REPS',
        instructions: '',
        defaultRestSeconds: 60,
      });
      const routine = await s.routines.create('Superset Routine');
      const reA = await s.routines.addExercise(routine.id, exA.id);
      const reB = await s.routines.addExercise(routine.id, exB.id);
      await s.supersets.create({ routineId: routine.id }, [reA.id, reB.id], 60);

      const workout = await s.workoutTemplates.startRoutine(routine.id);
      const state = await s.training.state();
      const weA = state.workoutExercises.find((e) => e.exerciseId === exA.id)!;
      const weB = state.workoutExercises.find((e) => e.exerciseId === exB.id)!;
      const setA = state.sets.find((row) => row.workoutExerciseId === weA.id)!;
      const setB = state.sets.find((row) => row.workoutExerciseId === weB.id)!;

      // Complete set for A, delete all sets for B so B is skipped during updateRoutineFromWorkout
      await s.training.updateSet(setA.id, { weightKg: 50, reps: 10 });
      await s.training.completeSet(setA.id, true);
      await s.training.deleteSet(setB.id);
      await s.training.finish(workout.id);

      await s.workoutTemplates.updateRoutineFromWorkout(workout.id);

      const detail = await s.routines.detail(routine.id);
      expect(detail.exercises).toHaveLength(1);
      expect(detail.exercises[0]!.item.supersetGroupId).toBeNull();
      expect(detail.groups).toHaveLength(0);

      // Exporting the routine must succeed (would previously throw due to 1-member group)
      const sharing = new RoutineSharingService(s.repo);
      const exported = await sharing.export(routine.id);
      expect(exported).toContain('Superset Routine');
    } finally {
      s.close();
    }
  });

  it('TR-9: RestTimerService.command() syncs restEndsAt via coalesced sync_queue ops and prunes stale receipts', async () => {
    const s = await setup();
    try {
      const workout = await s.training.start('Rest Sync');

      // Run 60 rest commands on this workout
      for (let i = 0; i < 60; i++) {
        await s.restTimer.command({
          requestId: randomUUID(),
          workoutId: workout.id,
          action:
            i === 0
              ? { type: 'START', seconds: 90 }
              : { type: 'ADJUST', seconds: 15 },
        });
      }

      const activeAfter = (await s.training.state()).active!;
      expect(activeAfter.restEndsAt).toBeTruthy();

      // Pending sync_queue entries coalesce: 1 initial start op + 1 coalesced rest update (not 61 rows)
      const queued = await s.db.all<{ payload: string }>(
        "SELECT payload FROM sync_queue WHERE entity_type = 'workouts' AND entity_id = ? AND status = 'PENDING' ORDER BY rowid",
        [workout.id],
      );
      expect(queued).toHaveLength(2);
      expect(JSON.parse(queued.at(-1)!.payload).restEndsAt).toBe(
        activeAfter.restEndsAt,
      );

      // Receipt table is bounded (<= 50)
      const receipts1 = await s.db.all(
        `SELECT key FROM local_settings WHERE key LIKE ?`,
        [`rest-command:${s.ownerId}:%`],
      );
      expect(receipts1.length).toBeLessThanOrEqual(50);

      await s.training.finish(workout.id);

      // Starting a rest command on a new workout prunes previous workout's receipts
      const w2 = await s.training.start('Next Workout');
      await s.restTimer.command({
        requestId: randomUUID(),
        workoutId: w2.id,
        action: { type: 'START', seconds: 60 },
      });
      const receipts2 = await s.db.all(
        `SELECT key FROM local_settings WHERE key LIKE ?`,
        [`rest-command:${s.ownerId}:%`],
      );
      expect(receipts2).toHaveLength(1);
    } finally {
      s.close();
    }
  });

  it('TR-10: app/plan.tsx syncs sport tab when params.sport changes after initial mount', async () => {
    activeServices = await setup();
    client = createLocalQueryClient();
    routerState.params = { sport: 'strength' };

    await act(async () => {
      root = create(
        React.createElement(
          QueryClientProvider,
          { client: client! },
          React.createElement(Plan),
        ),
      );
    });
    await settle();

    const isSelected = (
      tabId: 'routine-tab-strength' | 'routine-tab-running',
    ) =>
      root!.root.findByProps({ testID: tabId }).props.accessibilityState
        ?.selected === true;

    expect(isSelected('routine-tab-strength')).toBe(true);
    expect(isSelected('routine-tab-running')).toBe(false);

    routerState.params = { sport: 'running' };
    await act(async () => {
      root!.update(
        React.createElement(
          QueryClientProvider,
          { client: client! },
          React.createElement(Plan),
        ),
      );
    });
    await settle();

    expect(isSelected('routine-tab-running')).toBe(true);
    expect(isSelected('routine-tab-strength')).toBe(false);

    routerState.params = { sport: 'strength' };
    await act(async () => {
      root!.update(
        React.createElement(
          QueryClientProvider,
          { client: client! },
          React.createElement(Plan),
        ),
      );
    });
    await settle();

    expect(isSelected('routine-tab-strength')).toBe(true);
    expect(isSelected('routine-tab-running')).toBe(false);
  });

  it('TR-11: TrainingService tracks all mutations for table caching, keeps exercises reference stable, and preserves dual-connection safety', async () => {
    const s = await setup();
    try {
      const { workout, item, set } = await startWithSet(s);
      const state1 = await s.training.state();
      const listSpy = vi.spyOn(s.repo, 'list');

      // Mutate sets (update, complete, add, delete) — exercises table must NOT be re-read
      await s.training.updateSet(set.id, { weightKg: 100, reps: 5 });
      await s.training.completeSet(set.id, true);
      const added = await s.training.addSet(item.id);
      await s.training.deleteSet(added.id);

      const state2 = await s.training.state();
      expect(listSpy).not.toHaveBeenCalledWith('exercises');
      expect(listSpy).not.toHaveBeenCalledWith('workout_exercises');
      expect(state2.exercises).toBe(state1.exercises);
      expect(state2.active?.id).toBe(workout.id);
    } finally {
      s.close();
    }

    // Dual-connection expoDatabase(reader, writer) safety check
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-tr11-dual-'));
    const file = join(dir, 'dual.db');
    const readerRaw = new DatabaseSync(file);
    const writerRaw = new DatabaseSync(file);
    const wrap = (raw: DatabaseSync): ExpoConnection => ({
      execAsync: async (sql: string) => {
        raw.exec(sql);
      },
      runAsync: async (sql: string, ...args: unknown[]) => {
        const params = (args[0] ?? []) as SqlValue[];
        const res = raw.prepare(sql).run(...params);
        return {
          lastInsertRowId: Number(res.lastInsertRowid),
          changes: Number(res.changes),
        };
      },
      getAllAsync: async <T>(sql: string, ...args: unknown[]) => {
        const params = (args[0] ?? []) as SqlValue[];
        return raw.prepare(sql).all(...params) as T[];
      },
      getFirstAsync: async <T>(sql: string, ...args: unknown[]) => {
        const params = (args[0] ?? []) as SqlValue[];
        return (raw.prepare(sql).get(...params) as T | undefined) ?? null;
      },
    });
    try {
      const db = expoDatabase(wrap(readerRaw), wrap(writerRaw));
      await migrate(db);
      const ownerId = randomUUID();
      let tick = 0;
      const runtime = {
        id: () => randomUUID(),
        now: () =>
          new Date(
            Date.parse('2026-12-15T10:00:00.000Z') + ++tick * 1000,
          ).toISOString(),
      };
      const repo = new EntityRepository(db, ownerId, runtime);
      const training = new TrainingService(repo);
      const routines = new RoutineService(repo);
      const templates = new WorkoutTemplateService(repo);

      const ex = await training.createExercise({
        name: 'Squat',
        primaryMuscle: 'quadriceps',
        secondaryMuscles: [],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: '',
        defaultRestSeconds: 90,
      });
      const r = await routines.create('Legs');
      await routines.addExercise(r.id, ex.id);

      // Prime reader cache
      const before = await training.state();
      expect(before.active).toBeNull();

      // External write via WorkoutTemplateService on writer handle
      const started = await templates.startRoutine(r.id);
      const afterExternal = await training.state();
      expect(afterExternal.active?.id).toBe(started.id);
      expect(afterExternal.sets).toHaveLength(1);

      // Tracked TrainingService write on dual connection keeps exercises cached
      const listSpy = vi.spyOn(repo, 'list');
      const setId = afterExternal.sets[0]!.id;
      await training.updateSet(setId, { weightKg: 140, reps: 5 });
      const afterTracked = await training.state();
      expect(listSpy).not.toHaveBeenCalledWith('exercises');
      expect(afterTracked.exercises).toBe(afterExternal.exercises);
      expect(afterTracked.sets[0]!.weightKg).toBe(140);

      // Concurrent external write queued right behind a tracked write is never masked
      const [_, newEx] = await Promise.all([
        training.updateSet(setId, { weightKg: 145, reps: 5 }),
        repo.db.transaction((tx) =>
          repo.save(
            'exercises',
            {
              ...repo.base(),
              name: 'External Sync Exercise',
              primaryMuscle: 'chest',
              secondaryMuscles: [],
              equipment: 'barbell',
              trackingType: 'WEIGHT_REPS',
              instructions: '',
              defaultRestSeconds: 90,
            },
            tx,
          ),
        ),
      ]);
      const afterConcurrent = await training.state();
      expect(afterConcurrent.exercises.some((e) => e.id === newEx.id)).toBe(
        true,
      );
      expect(afterConcurrent.sets[0]!.weightKg).toBe(145);
    } finally {
      readerRaw.close();
      writerRaw.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('TR-12 & CR-11: read-only service queries bypass writer transactions and RoutineRepository.detail batches queries', async () => {
    const s = await setup();
    try {
      const { workout, exercise, set } = await startWithSet(s);
      await s.training.updateSet(set.id, { weightKg: 100, reps: 5 });
      const routine = await s.routines.create('Upper');
      for (let i = 0; i < 4; i++) {
        const re = await s.routines.addExercise(routine.id, exercise.id);
        await s.routines.addSet(re.id);
      }

      const txSpy = vi.spyOn(s.db, 'transaction');
      const listSpy = vi.spyOn(s.repo, 'list');

      await s.training.library.state();
      await s.restTimer.settings();
      await s.restTimer.exerciseDefault();
      await s.training.loadPlateCalculator();
      const warmups = new WarmupCalculatorService(s.repo);
      await warmups.load('kg');
      await warmups.preview(set.id, {
        unit: 'kg',
        increment: 2.5,
        stages: [
          { percent: 50, reps: 5 },
          { percent: 75, reps: 3 },
        ],
      });
      await s.workoutMedia.list(workout.id);
      const detail = await s.routines.detail(routine.id);
      expect(detail.exercises).toHaveLength(4);

      expect(txSpy).not.toHaveBeenCalled();
      expect(listSpy).not.toHaveBeenCalledWith('superset_groups');

      // Finish workout and verify WorkoutSharingService.export also avoids writer tx & full exercises scan
      await s.training.completeSet(set.id, true);
      await s.training.finish(workout.id);
      txSpy.mockClear();
      listSpy.mockClear();
      const exported = await s.workoutSharing.export(workout.id, {
        locale: 'en',
        weightUnit: 'kg',
        includeLoads: true,
      });
      expect(exported.message).toContain(workout.title);
      expect(txSpy).not.toHaveBeenCalled();
      expect(listSpy).not.toHaveBeenCalled();
    } finally {
      s.close();
    }
  });
});
