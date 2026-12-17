import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setup, startWithSet } from './helpers/database';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr } from '../src/i18n/messages';
import { exerciseSchema } from '../src/types/entities';
import {
  coreExerciseCatalog,
  exerciseCatalog,
  legacyExerciseCatalog,
} from '../src/features/training/catalog';
import compressedFreeExercises from '../src/data/freeExercises.json';
import compressedFrenchCues from '../src/data/exerciseCuesFr.json';
import { decodeDeflatedJson } from '../src/utils/compressedData';
import {
  exerciseDisplayName as displayNameDirect,
  normalizeExerciseSearch as normalizeDirect,
} from '../src/features/training/exerciseNames';
import {
  buildExerciseIndex,
  emptyExerciseFilters,
  exerciseDisplayName as displayNameReexport,
  matchExerciseIndex,
  normalizeExerciseSearch as normalizeReexport,
} from '../src/features/training/exerciseSearch';
import { resolveStatisticsNow } from '../src/features/statistics/useStatisticsClock';
import { WorkoutStatistics } from '../src/features/statistics/WorkoutStatistics';
import { MuscleStatistics } from '../src/features/statistics/MuscleStatistics';
import { ActiveWorkout } from '../src/features/training/ActiveWorkout';
import { SetTargetFields } from '../src/features/training/SetTargetFields';
import { ExerciseDetails } from '../src/features/training/ExerciseDetails';
import { Programs } from '../src/features/programs/Programs';
import { ProgramEditor } from '../src/features/programs/ProgramEditor';
import { RoutineEditor } from '../src/features/routines/RoutineEditor';
import { HistoryRoutineActions } from '../src/features/routines/HistoryRoutineActions';
import { workoutStickerData } from '../src/features/history/workoutStickerData';
import { storyDescription } from '../src/features/history/workoutStickers';
import { WorkoutSticker } from '../src/features/history/WorkoutSticker';
import { workoutSummary } from '../src/features/training/summary';
import { triggerRestFinishedCue } from '../src/utils/haptics';
import { expoMediaPicker } from '../src/features/media/native';
import { exportWorkoutStory } from '../src/features/history/workoutStoryFile';
import { DomainError } from '../src/utils/errors';

const mocks = vi.hoisted(() => ({
  alert: vi.fn(),
  vibrate: vi.fn(),
  navigate: vi.fn(),
  back: vi.fn(),
  pick: vi.fn(),
  pending: vi.fn(),
  platform: { OS: 'ios', Version: 18 } as {
    OS: string;
    Version?: number;
  },
  sharingAvailable: vi.fn().mockResolvedValue(true),
  sharingShare: vi.fn(),
  mediaPerm: vi.fn().mockResolvedValue({ granted: true }),
  mediaCreate: vi.fn(),
}));

let activeServices: Awaited<ReturnType<typeof setup>> | undefined;
let root: ReactTestRenderer | undefined;
let client: QueryClient | undefined;

vi.mock('expo-image-picker', () => ({
  UIImagePickerPreferredAssetRepresentationMode: {
    Automatic: 'automatic',
    Current: 'current',
    Compatible: 'compatible',
  },
  launchImageLibraryAsync: mocks.pick,
  getPendingResultAsync: mocks.pending,
}));
vi.mock('expo-sharing', () => ({
  isAvailableAsync: mocks.sharingAvailable,
  shareAsync: mocks.sharingShare,
}));
vi.mock('expo-media-library', () => ({
  Asset: { create: mocks.mediaCreate },
  requestPermissionsAsync: mocks.mediaPerm,
}));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'story-test-uuid' }));
vi.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    exists = true;
    constructor(dir: { uri: string }, name: string) {
      this.uri = `${dir.uri}/${name}`;
    }
    async write() {}
    delete() {}
  },
  FileMode: { ReadOnly: 'read-only' },
  Paths: { document: 'file:///documents', cache: 'file:///cache' },
  Directory: class {
    uri: string;
    constructor(rootUri: string, path: string) {
      this.uri = `${rootUri}/${path}`;
    }
    create() {}
    list() {
      return [];
    }
  },
}));
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => activeServices,
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
vi.mock('expo-video', () => ({
  VideoView: 'VideoView',
  useVideoPlayer: () => ({
    play: vi.fn(),
    pause: vi.fn(),
    addListener: () => ({ remove: () => {} }),
  }),
}));
vi.mock('expo-haptics', () => ({
  impactAsync: vi.fn(),
  notificationAsync: vi.fn(),
  selectionAsync: vi.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: {
    Success: 'success',
    Warning: 'warning',
    Error: 'error',
  },
}));
vi.mock('expo-router', () => ({
  router: { navigate: mocks.navigate, back: mocks.back },
  useIsFocused: () => true,
  useLocalSearchParams: () => ({}),
}));
vi.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Svg: 'Svg',
  SvgXml: 'SvgXml',
  G: 'G',
  Path: 'Path',
  Circle: 'Circle',
  Rect: 'Rect',
  Line: 'Line',
  Text: 'SvgText',
  TSpan: 'TSpan',
  Defs: 'Defs',
  LinearGradient: 'LinearGradient',
  RadialGradient: 'RadialGradient',
  Stop: 'Stop',
  ClipPath: 'ClipPath',
}));
vi.mock('react-native', () => ({
  Platform: mocks.platform,
  Vibration: { vibrate: mocks.vibrate },
  Alert: { alert: mocks.alert },
  AppState: {
    currentState: 'active',
    addEventListener: () => ({ remove: () => {} }),
  },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  Keyboard: { dismiss: vi.fn() },
  useColorScheme: () => 'dark',
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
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
  Modal: ({
    visible = true,
    children,
  }: {
    visible?: boolean;
    children?: React.ReactNode;
  }) => (visible ? React.createElement('Modal', null, children) : null),
  StyleSheet: {
    create: <T>(v: T) => v,
    flatten: (v: unknown) => v,
    hairlineWidth: 1,
    absoluteFill: {},
  },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  InputAccessoryView: 'InputAccessoryView',
  SafeAreaView: 'SafeAreaView',
}));

function renderTree(element: React.ReactElement) {
  client = createLocalQueryClient();
  act(() => {
    root = create(
      React.createElement(QueryClientProvider, { client: client! }, element),
    );
  });
  return root!;
}

function allText(node: ReactTestRenderer): string {
  const parts: string[] = [];
  const walk = (item: unknown) => {
    if (typeof item === 'string' || typeof item === 'number') {
      parts.push(String(item));
      return;
    }
    if (Array.isArray(item)) {
      for (const child of item) walk(child);
      return;
    }
    if (item && typeof item === 'object' && 'children' in item) {
      walk((item as { children?: unknown[] }).children);
    }
  };
  walk(node.toJSON());
  return parts.join(' ');
}

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  mocks.platform.OS = 'ios';
  mocks.platform.Version = 18;
  mocks.sharingAvailable.mockResolvedValue(true);
  mocks.mediaPerm.mockResolvedValue({ granted: true });
  usePreferences.setState({
    locale: 'fr',
    weightUnit: 'kg',
    effort: 'RPE',
    hapticsEnabled: true,
  });
});

afterEach(async () => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = undefined;
  }
  client?.clear();
  client = undefined;
  if (activeServices) {
    await activeServices.close();
    activeServices = undefined;
  }
});

describe('Cime User Strength Fixes & Training Perf Optimizations', () => {
  it('US-1: includes newly finished workouts immediately in WorkoutStatistics & MuscleStatistics without 60s wait', async () => {
    const s = await setup();
    activeServices = s;

    const nowBase = new Date(Date.now() - 10_000);
    const freshFinishedAt = new Date(Date.now() - 1_000).toISOString();
    const futureFinishedAt = new Date(Date.now() + 3_600_000).toISOString();

    const resolved = resolveStatisticsNow(nowBase, [
      { startedAt: freshFinishedAt, finishedAt: freshFinishedAt },
      { startedAt: futureFinishedAt, finishedAt: futureFinishedAt },
    ]);
    expect(resolved.getTime()).toBe(Date.parse(freshFinishedAt));
    expect(resolved.getTime()).toBeLessThan(Date.parse(futureFinishedAt));

    const { workout, set } = await startWithSet(s);
    await s.training.updateSet(set.id, { weightKg: 80, reps: 8 });
    await s.training.completeSet(set.id, true);
    await s.training.finish(workout.id);
    const rawState = await s.training.state();
    const recentIso = new Date(Date.now() - 1_000).toISOString();
    const state = {
      ...rawState,
      history: rawState.history.map((w) => ({
        ...w,
        startedAt: recentIso,
        finishedAt: recentIso,
      })),
      sets: rawState.sets.map((st) => ({
        ...st,
        completedAt: st.completedAt ? recentIso : null,
      })),
    };

    const emptyData = {
      ...state,
      history: [],
      workoutExercises: [],
      sets: [],
    };
    const tree = renderTree(
      React.createElement(WorkoutStatistics, {
        data: emptyData,
        refresh: () => {},
        isFocused: false,
      }),
    );
    expect(allText(tree)).not.toContain('640');

    // Tab regains focus and receives the newly finished workout within seconds
    act(() => {
      tree.update(
        React.createElement(
          QueryClientProvider,
          { client: client! },
          React.createElement(WorkoutStatistics, {
            data: state,
            refresh: () => {},
            isFocused: true,
          }),
        ),
      );
    });
    expect(allText(tree)).toContain('640');

    // Same for MuscleStatistics
    const muscleTree = renderTree(
      React.createElement(MuscleStatistics, {
        data: state,
        refresh: () => {},
        isFocused: true,
      }),
    );
    expect(allText(muscleTree)).toContain('Pectoraux');
  });

  it('US-2: ActiveWorkout header excludes ASSISTED_BODYWEIGHT assistance weight from live volume', async () => {
    const s = await setup();
    activeServices = s;
    const assisted = await s.training.createExercise({
      name: 'Assisted Pull-Up Test',
      primaryMuscle: 'lats',
      secondaryMuscles: ['biceps'],
      equipment: 'assisted',
      trackingType: 'ASSISTED_BODYWEIGHT',
      instructions: 'Pull up',
      defaultRestSeconds: 90,
    });
    const workout = await s.training.start('Assisted Session');
    const we = await s.training.addExercise(workout.id, assisted.id);
    const initialSets = (await s.training.state()).sets.filter(
      (st) => st.workoutExerciseId === we.id,
    );
    const set = initialSets[0]!;
    await s.training.updateSet(set.id, { weightKg: 30, reps: 10 });
    await s.training.completeSet(set.id, true);
    const state = await s.training.state();

    const tree = renderTree(
      React.createElement(ActiveWorkout, {
        workout: state.active!,
        data: state,
        training: s.training,
        onMinimize: () => {},
      }),
    );
    const rendered = allText(tree);
    expect(rendered).toMatch(/1\s+\/\s*1/);
    expect(rendered).not.toContain('300');
  });

  it('US-3: non-active programs keep WeeklyPlan, scheduled labels, program counts, and assignDay(day, entryId, programId)', async () => {
    const s = await setup();
    activeServices = s;
    const ex = await s.training.createExercise({
      name: 'Bench',
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      equipment: 'barbell',
      trackingType: 'WEIGHT_REPS',
      instructions: '',
      defaultRestSeconds: 90,
    });
    const rA = await s.routines.create('Push A');
    const reA = await s.routines.addExercise(rA.id, ex.id);
    await s.routines.addSet(reA.id);
    const rB = await s.routines.create('Pull B');
    const reB = await s.routines.addExercise(rB.id, ex.id);
    await s.routines.addSet(reB.id);

    const progA = await s.programs.create('Program A');
    const progB = await s.programs.create('Program B');
    const entryA = await s.programs.addRoutine(progA.id, rA.id);
    const entryB = await s.programs.addRoutine(progB.id, rB.id);
    await s.programs.setActiveProgram(progA.id);
    await s.programs.assignDay(1, entryA.id, progA.id);
    await s.programs.assignDay(3, entryB.id, progB.id);

    // Non-active Program B keeps its day assignment without touching Program A
    const weekA = await s.programs.week(undefined, { programId: progA.id });
    const weekB = await s.programs.week(undefined, { programId: progB.id });
    expect(weekA[0]?.weekdays).toEqual([1]);
    expect(weekB[0]?.weekdays).toEqual([3]);

    // Programs list shows non-active Program B count instead of "Programme vide"
    const listTree = renderTree(
      React.createElement(Programs, { onClose: () => {} }),
    );
    await vi.waitFor(() => {
      const txt = allText(listTree);
      expect(txt).toContain('Program B');
      expect(txt).not.toContain(fr.emptyProgram);
    });

    // ProgramEditor for non-active Program B renders WeeklyPlan toggle and planned weekday
    const editorTree = renderTree(
      React.createElement(ProgramEditor, { id: progB.id, onClose: () => {} }),
    );
    await vi.waitFor(() => {
      const toggle = editorTree.root.findAll(
        (n) => n.props.testID === 'program-week-toggle',
      );
      expect(toggle.length).toBeGreaterThan(0);
      expect(allText(editorTree)).not.toContain('Non planifiée');
    });
  });

  it('US-4: ActiveWorkout Options blocks Finish with 0 exercises and flushes debounced title/notes before review', async () => {
    const s = await setup();
    activeServices = s;

    // (A) Empty workout: workout-options-finish is disabled
    const emptyWorkout = await s.training.start('Empty');
    const emptyState = await s.training.state();
    const emptyTree = renderTree(
      React.createElement(ActiveWorkout, {
        workout: emptyWorkout,
        data: emptyState,
        training: s.training,
        onMinimize: () => {},
      }),
    );
    const optionsBtn = emptyTree.root.find(
      (n) => n.props.accessibilityLabel === 'Options de la séance',
    );
    act(() => {
      optionsBtn.props.onPress();
    });
    const finishBtn = emptyTree.root.find(
      (n) => n.props.testID === 'workout-options-finish',
    );
    expect(finishBtn.props.disabled).toBe(true);

    // (B) Non-empty workout: editing title and immediately pressing Finish awaits editWorkout before opening review
    await s.training.finish(emptyWorkout.id, true);
    const { workout } = await startWithSet(s);
    const state = await s.training.state();
    const editSpy = vi.spyOn(s.training, 'editWorkout');

    const tree = renderTree(
      React.createElement(ActiveWorkout, {
        workout: state.active!,
        data: state,
        training: s.training,
        onMinimize: () => {},
      }),
    );
    act(() => {
      tree.root
        .find((n) => n.props.accessibilityLabel === 'Options de la séance')
        .props.onPress();
    });
    const titleInput = tree.root.find(
      (n) => n.props.accessibilityLabel === fr.workoutTitle,
    );
    act(() => {
      titleInput.props.onChangeText('Séance Push Renommée');
    });
    const finishFromOptions = tree.root.find(
      (n) => n.props.testID === 'workout-options-finish',
    );
    expect(finishFromOptions.props.disabled).toBe(false);
    await act(async () => {
      finishFromOptions.props.onPress();
    });

    await vi.waitFor(async () => {
      expect(editSpy).toHaveBeenCalledWith(workout.id, {
        title: 'Séance Push Renommée',
      });
      const updated = await s.training.activeWorkout();
      expect(updated?.title).toBe('Séance Push Renommée');
    });
  });

  it('US-5 & US-13: 0-volume stickers use sets fallback (no "0 kg") and FR 0 PR uses singular "0 record"', async () => {
    const s = await setup();
    activeServices = s;
    const bw = await s.training.createExercise({
      name: 'Push-up',
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      equipment: 'bodyweight',
      trackingType: 'BODYWEIGHT_REPS',
      instructions: '',
      defaultRestSeconds: 60,
    });
    const workout = await s.training.start('Bodyweight');
    const we = await s.training.addExercise(workout.id, bw.id);
    const set = await s.training.addSet(we.id);
    await s.training.updateSet(set.id, { reps: 15 });
    await s.training.completeSet(set.id, true);
    await s.training.finish(workout.id);
    const state = await s.training.state();
    const finished = state.history[0]!;
    const items = state.workoutExercises.filter(
      (i) => i.workoutId === finished.id,
    );
    const sets = state.sets;
    const summary = workoutSummary(
      finished,
      state.exercises,
      items,
      sets,
      finished.finishedAt ?? finished.startedAt,
    );
    expect(summary.volumeKg).toBe(0);

    const story = workoutStickerData({
      workout: finished,
      summary,
      items,
      sets,
      exercises: state.exercises,
      records: [],
      locale: 'fr',
      unit: 'kg',
      labels: {
        weekday: 'Lun',
        exercises: '1 exercice',
        sets: '1 série',
        volume: summary.volumeKg > 0 ? '0 kg' : undefined,
      },
    });
    expect(story.volume).toBeUndefined();
    expect(storyDescription('volume', story)).not.toContain('0 kg');
    expect(storyDescription('volume', story)).toContain('1 série');

    // US-13: French 0 PR is singular "0 record", English 0 PR is plural "0 records"
    expect(storyDescription('records', story)).toContain('0 record');
    expect(storyDescription('records', story)).not.toContain('0 records');
    expect(storyDescription('records', { ...story, locale: 'en' })).toContain(
      '0 records',
    );
    expect(storyDescription('records', { ...story, recordCount: 2 })).toContain(
      '2 records',
    );

    const stickerTree = renderTree(
      React.createElement(WorkoutSticker, {
        variant: 'records',
        data: story,
        darkInk: false,
      }),
    );
    expect(allText(stickerTree)).toContain('0 record');
    expect(allText(stickerTree)).not.toContain('0 records');
  });

  it('US-7: SetTargetFields.adjustWeight retains optimistic draft across rapid taps without reverting', () => {
    const changes: Partial<{ weightKg: number }>[] = [];
    const targets = {
      weightKg: 60,
      reps: 10,
      durationSeconds: null,
      distanceMeters: null,
      rpe: null,
      rir: null,
      type: 'NORMAL' as const,
    };
    const tree = renderTree(
      React.createElement(SetTargetFields, {
        targets,
        trackingType: 'WEIGHT_REPS',
        disabled: false,
        saving: false,
        onChange: (patch) => changes.push(patch),
        onValidity: () => {},
      }),
    );

    const weightInput = () =>
      tree.root.find(
        (n) =>
          String(n.type) === 'TextInput' &&
          typeof n.props.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.includes('kg'),
      );
    const plusBtn = () =>
      tree.root.find(
        (n) =>
          String(n.type) === 'Pressable' &&
          typeof n.props.accessibilityLabel === 'string' &&
          n.props.accessibilityLabel.includes('+2'),
      );

    act(() => {
      weightInput().props.onFocus?.();
      weightInput().props.onChangeText('80');
    });
    // Rapidly tap +2.5 kg twice before targets.weightKg updates from SQLite
    act(() => {
      plusBtn().props.onPress();
    });
    expect(weightInput().props.value).toBe('82.5');
    act(() => {
      plusBtn().props.onPress();
    });
    expect(weightInput().props.value).toBe('85');
    expect(changes).toEqual([{ weightKg: 82.5 }, { weightKg: 85 }]);
  });

  it('US-8: exportWorkoutStory("save") returns "unavailable" on web and UnavailabilityError without static media-library import', async () => {
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=';
    mocks.platform.OS = 'web';
    mocks.platform.Version = undefined;
    await expect(exportWorkoutStory(png, 'save', '')).resolves.toBe(
      'unavailable',
    );
    expect(mocks.mediaPerm).not.toHaveBeenCalled();
    expect(mocks.mediaCreate).not.toHaveBeenCalled();

    // Runtime UnavailabilityError on native falls back to 'unavailable'
    mocks.platform.OS = 'android';
    mocks.platform.Version = 34;
    const unavail = Object.assign(new Error('not available'), {
      name: 'UnavailabilityError',
      code: 'ERR_UNAVAILABLE',
    });
    mocks.mediaCreate.mockRejectedValueOnce(unavail);
    await expect(exportWorkoutStory(png, 'save', '')).resolves.toBe(
      'unavailable',
    );

    // Source file must not statically import expo-media-library
    const src = readFileSync(
      join(process.cwd(), 'src/features/history/workoutStoryFile.ts'),
      'utf8',
    );
    expect(src).not.toMatch(/^import\s+.*from\s+['"]expo-media-library['"]/m);
  });

  it('US-9: RoutineEditor and ProgramEditor keep Back button enabled when save fails (error === true)', async () => {
    const s = await setup();
    activeServices = s;
    const routine = await s.routines.create('Push Day');
    const program = await s.programs.create('Hypertrophy');

    vi.spyOn(s.routines, 'update').mockRejectedValue(
      new Error('DB write fail'),
    );
    vi.spyOn(s.programs, 'update').mockRejectedValue(
      new Error('DB write fail'),
    );

    const onCloseRoutine = vi.fn();
    const routineTree = renderTree(
      React.createElement(RoutineEditor, {
        id: routine.id,
        onClose: onCloseRoutine,
      }),
    );
    await vi.waitFor(() => {
      expect(
        routineTree.root.findAll(
          (n) => n.props.accessibilityLabel === fr.routineName,
        ).length,
      ).toBeGreaterThan(0);
    });
    const rInput = routineTree.root.find(
      (n) => n.props.accessibilityLabel === fr.routineName,
    );
    await act(async () => {
      rInput.props.onChangeText('Push Updated');
      rInput.props.onBlur();
    });
    await vi.waitFor(() => {
      expect(allText(routineTree)).toContain(fr.retry);
    });
    const routineBack = routineTree.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.accessibilityLabel === 'Retour',
    );
    expect(routineBack.props.disabled).toBe(false);
    act(() => {
      routineBack.props.onPress();
    });
    expect(onCloseRoutine).toHaveBeenCalledTimes(1);

    const onCloseProgram = vi.fn();
    const programTree = renderTree(
      React.createElement(ProgramEditor, {
        id: program.id,
        onClose: onCloseProgram,
      }),
    );
    await vi.waitFor(() => {
      expect(
        programTree.root.findAll(
          (n) => n.props.accessibilityLabel === fr.programName,
        ).length,
      ).toBeGreaterThan(0);
    });
    const pInput = programTree.root.find(
      (n) => n.props.accessibilityLabel === fr.programName,
    );
    await act(async () => {
      pInput.props.onChangeText('Hypertrophy Updated');
      pInput.props.onBlur();
    });
    await vi.waitFor(() => {
      expect(allText(programTree)).toContain(fr.retry);
    });
    const programBack = programTree.root.find(
      (n) =>
        String(n.type) === 'Pressable' &&
        n.props.accessibilityLabel === 'Retour',
    );
    expect(programBack.props.disabled).toBe(false);
    act(() => {
      programBack.props.onPress();
    });
    expect(onCloseProgram).toHaveBeenCalledTimes(1);
  });

  it('US-10: fromWorkout skips 0-set exercises and HistoryRoutineActions alerts cleanly on EMPTY_ROUTINE', async () => {
    const s = await setup();
    activeServices = s;
    const ex1 = await s.training.createExercise({
      name: 'Squat',
      primaryMuscle: 'quadriceps',
      secondaryMuscles: [],
      equipment: 'barbell',
      trackingType: 'WEIGHT_REPS',
      instructions: '',
      defaultRestSeconds: 90,
    });
    const ex2 = await s.training.createExercise({
      name: 'Calf Raise',
      primaryMuscle: 'calves',
      secondaryMuscles: [],
      equipment: 'machine',
      trackingType: 'WEIGHT_REPS',
      instructions: '',
      defaultRestSeconds: 60,
    });

    // Workout with 1 exercise having sets and 1 exercise having 0 sets
    const wMixed = await s.training.start('Mixed');
    const we1 = await s.training.addExercise(wMixed.id, ex1.id);
    const set1 = (await s.training.state()).sets.find(
      (st) => st.workoutExerciseId === we1.id,
    )!;
    await s.training.updateSet(set1.id, { weightKg: 100, reps: 5 });
    await s.training.completeSet(set1.id, true);
    const we2 = await s.training.addExercise(wMixed.id, ex2.id);
    for (const st of (await s.training.state()).sets.filter(
      (x) => x.workoutExerciseId === we2.id,
    )) {
      await s.training.deleteSet(st.id);
    }
    await s.training.finish(wMixed.id);

    const repeated = await s.workoutTemplates.repeatWorkout(wMixed.id);
    expect(repeated.title).toBe('Mixed');
    const stateAfterRepeat = await s.training.state();
    const repeatedItems = stateAfterRepeat.workoutExercises.filter(
      (i) => i.workoutId === repeated.id,
    );
    expect(repeatedItems).toHaveLength(1);
    expect(repeatedItems[0]?.exerciseId).toBe(ex1.id);
    await s.training.finish(repeated.id, true);

    // Workout where ALL exercises have 0 sets -> EMPTY_ROUTINE handled with Alert.alert
    const wEmpty = await s.training.start('All Empty');
    const weEmpty = await s.training.addExercise(wEmpty.id, ex2.id);
    for (const st of (await s.training.state()).sets.filter(
      (x) => x.workoutExerciseId === weEmpty.id,
    )) {
      await s.training.deleteSet(st.id);
    }
    await s.training.finish(wEmpty.id);
    await expect(s.workoutTemplates.repeatWorkout(wEmpty.id)).rejects.toThrow(
      DomainError,
    );

    const finishedEmpty = (await s.training.state()).history.find(
      (w) => w.id === wEmpty.id,
    )!;
    const tree = renderTree(
      React.createElement(HistoryRoutineActions, {
        workout: finishedEmpty,
        onEdit: () => {},
        onClose: () => {},
      }),
    );
    await vi.waitFor(() => {
      const btn = tree.root.find(
        (n) => n.props.accessibilityLabel === fr.repeatWorkout,
      );
      expect(btn.props.disabled).toBe(false);
    });
    const repeatBtn = tree.root.find(
      (n) => n.props.accessibilityLabel === fr.repeatWorkout,
    );
    await act(async () => {
      repeatBtn.props.onPress();
    });
    await vi.waitFor(() => {
      expect(mocks.alert).toHaveBeenCalledWith(fr.routineEmpty);
    });
    expect(allText(tree)).not.toContain(fr.retry);
  });

  it('US-11 & OPT-4a: ExerciseDetails formats RPE/ASSISTED sets via formatSetDetails and reads French cues by exercise.name', async () => {
    const s = await setup();
    activeServices = s;

    // Verify ExerciseDetails.tsx does NOT import exercisePhotoIds
    const detailsSrc = readFileSync(
      join(process.cwd(), 'src/features/training/ExerciseDetails.tsx'),
      'utf8',
    );
    expect(detailsSrc).not.toContain('exercisePhotoIds');

    // Verify all 742 freeExercises cues are keyed directly by exercise.name
    const freeExercises = decodeDeflatedJson<{ id: string; name: string }[]>(
      compressedFreeExercises.d,
    );
    const cuesMap = decodeDeflatedJson<Record<string, string>>(
      compressedFrenchCues.d,
    );
    expect(Object.keys(cuesMap).length).toBe(freeExercises.length);
    for (const item of freeExercises) {
      expect(cuesMap[item.name]?.length).toBeGreaterThan(15);
    }

    // Assisted bodyweight exercise in History tab
    const assisted = await s.training.createExercise({
      name: 'Assisted Pull-Up Detail',
      primaryMuscle: 'lats',
      secondaryMuscles: ['biceps'],
      equipment: 'assisted',
      trackingType: 'ASSISTED_BODYWEIGHT',
      instructions: 'Pull up',
      defaultRestSeconds: 90,
    });
    const w = await s.training.start('Back');
    const we = await s.training.addExercise(w.id, assisted.id);
    const set = (await s.training.state()).sets.find(
      (st) => st.workoutExerciseId === we.id,
    )!;
    await s.training.updateSet(set.id, { weightKg: 20, reps: 10, rpe: 8.5 });
    await s.training.completeSet(set.id, true);
    await s.training.finish(w.id);
    const state = await s.training.state();

    const tree = renderTree(
      React.createElement(ExerciseDetails, {
        exercise: assisted,
        trainingData: state,
        inline: true,
        onClose: () => {},
      }),
    );
    const historyTab = tree.root.find(
      (n) => n.props.testID === 'exercise-details-tab-history',
    );
    act(() => {
      historyTab.props.onPress();
    });
    const rendered = allText(tree);
    expect(rendered).toContain('Assistance 20 kg · 10');
    expect(rendered).toContain('· RPE 8,5');
    expect(rendered).not.toContain('× RPE');
  });

  it('US-12: triggerRestFinishedCue still plays rest chime when hapticsEnabled is false', () => {
    const startMock = vi.fn();
    const stopMock = vi.fn();
    const connectMock = vi.fn();
    const fakeOsc = {
      type: 'sine',
      frequency: { setValueAtTime: vi.fn() },
      connect: connectMock,
      start: startMock,
      stop: stopMock,
    };
    const fakeGain = {
      gain: {
        setValueAtTime: vi.fn(),
        linearRampToValueAtTime: vi.fn(),
        exponentialRampToValueAtTime: vi.fn(),
      },
      connect: connectMock,
    };
    const origAudio = (globalThis as { AudioContext?: unknown }).AudioContext;
    (globalThis as { AudioContext?: unknown }).AudioContext = class {
      currentTime = 0;
      destination = {};
      createOscillator() {
        return fakeOsc;
      }
      createGain() {
        return fakeGain;
      }
      close() {
        return Promise.resolve();
      }
    };
    try {
      usePreferences.setState({
        hapticsEnabled: false,
      });
      const result = triggerRestFinishedCue();
      expect(result.vibrated).toBe(false);
      expect(result.chimed).toBe(true);
      expect(mocks.vibrate).not.toHaveBeenCalled();
      expect(startMock).toHaveBeenCalled();
    } finally {
      (globalThis as { AudioContext?: unknown }).AudioContext = origAudio;
    }
  });

  it('UR-1: expoMediaPicker.pick passes preferredAssetRepresentationMode: Compatible for iOS HEIC transcoding', async () => {
    mocks.pick.mockResolvedValueOnce({ canceled: true, assets: null });
    await expoMediaPicker.pick();
    expect(mocks.pick).toHaveBeenCalledWith(
      expect.objectContaining({
        preferredAssetRepresentationMode: 'compatible',
      }),
    );
  });

  it('OPT-7a: all 924 static catalog entries validate strictly against exerciseSchema', () => {
    const catalogDefinitionSchema = exerciseSchema.omit({
      id: true,
      ownerId: true,
      revision: true,
      createdAt: true,
      updatedAt: true,
    });
    expect(coreExerciseCatalog).toHaveLength(11);
    expect(legacyExerciseCatalog.length).toBeGreaterThan(100);
    expect(exerciseCatalog).toHaveLength(924);
    for (const entry of exerciseCatalog) {
      expect(catalogDefinitionSchema.parse(entry)).toEqual(entry);
    }
  });

  it('OPT-8 & OPT-12: exerciseNames has zero clip imports, exerciseSearch re-exports it, and ASCII sort is deterministic', async () => {
    const namesSrc = readFileSync(
      join(process.cwd(), 'src/features/training/exerciseNames.ts'),
      'utf8',
    );
    expect(namesSrc).not.toContain('exerciseClips');
    expect(namesSrc).not.toContain('orbitCatalogClips');

    expect(displayNameReexport).toBe(displayNameDirect);
    expect(normalizeReexport).toBe(normalizeDirect);
    expect(normalizeDirect('Développé Couché  Barre')).toBe(
      'developpe couche barre',
    );

    const s = await setup();
    activeServices = s;
    const ownerId = randomUUID();
    const now = new Date().toISOString();
    const makeEx = (id: string, name: string) => ({
      id,
      ownerId,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      name,
      aliases: [],
      source: 'CUSTOM' as const,
      primaryMuscle: 'chest',
      secondaryMuscles: [],
      equipment: 'barbell',
      trackingType: 'WEIGHT_REPS' as const,
      instructions: '',
      defaultRestSeconds: 90,
    });
    const list = [
      makeEx('00000000-0000-4000-8000-000000000003', 'Z Press'),
      makeEx('00000000-0000-4000-8000-000000000001', 'Écarté couché'),
      makeEx('00000000-0000-4000-8000-000000000002', 'Arnold Press'),
    ];
    const index = buildExerciseIndex(list, 'fr');
    const results = matchExerciseIndex(index, emptyExerciseFilters, {
      favorites: [],
      recent: {},
    });
    expect(results.map((r) => r.exercise.name)).toEqual([
      'Arnold Press',
      'Écarté couché',
      'Z Press',
    ]);

    // TrainingService.activeWorkout() lightweight helper
    expect(await s.training.activeWorkout()).toBeNull();
    const active = await s.training.start('Quick Session');
    expect((await s.training.activeWorkout())?.id).toBe(active.id);
  });
});
