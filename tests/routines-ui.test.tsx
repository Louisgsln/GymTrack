import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClient,
  QueryClientProvider,
  onlineManager,
} from '@tanstack/react-query';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { setup, exerciseInput } from './helpers/database';
import Plan from '../app/plan';
import ProgramsPage from '../app/plan/programs';
import { tMineral } from '../src/i18n/mineralCopy';
import Train from '../app/(tabs)/train';
import History from '../app/history';
import { usePreferences } from '../src/store/preferences';
import { fr } from '../src/i18n/messages';
import { circuitSequence } from '../src/features/training/supersets';
import { Card } from '../src/components/ui';
import { RoutineEditor } from '../src/features/routines/RoutineEditor';
import { ProgramEditor } from '../src/features/programs/ProgramEditor';
import { readSchedule } from '../src/services/running';
let services: Awaited<ReturnType<typeof setup>>;
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
let root: ReactTestRenderer;
let client: QueryClient;
it('composes and reorders a program offline, starts its routine, then duplicates and safely deletes the program', async () => {
  const push = await services.routines.create('Push');
  const pull = await services.routines.create('Pull');
  const exercise = await services.training.createExercise(exerciseInput);
  await services.routines.addExercise(push.id, exercise.id);
  const set = (await services.routines.detail(push.id)).exercises[0]!.sets[0]!;
  await services.routines.updateSet(set.id, { weightKg: 50, reps: 8 });
  onlineManager.setOnline(false);
  await mount();
  await tap(fr.programs);
  expect(native.navigate).toHaveBeenCalledWith('/plan/programs');
  await act(async () => root.unmount());
  await mount(<ProgramsPage />);
  await tap(fr.createProgram);
  await type(fr.programName, 'Strength');
  await tap(tMineral('fr', 'mineral.train.create'));
  await type(fr.programNotes, 'Three sessions');
  await tap(`${fr.addProgramRoutine} · Push`);
  await tap(`${fr.addProgramRoutine} · Pull`);
  await tap(`${fr.addProgramRoutine} · Push`);
  const program = (await services.programs.list())[0]!;
  expect(
    (await services.programs.detail(program.id)).entries.map(
      (e) => e.routine.id,
    ),
  ).toEqual([push.id, pull.id, push.id]);
  await tap(`${fr.routineActions} · Push`);
  await tap(fr.moveDown);
  await tap(`${fr.routineActions} · Push`, 1);
  await tap(fr.removeProgramRoutine);
  expect(
    (await services.programs.detail(program.id)).entries.map(
      (e) => e.routine.id,
    ),
  ).toEqual([pull.id, push.id]);
  await tap(`${fr.startRoutine} · Push`);
  expect(native.navigate).toHaveBeenCalledWith('/train');
  expect((await services.training.state()).sets[0]).toMatchObject({
    weightKg: 50,
    reps: 8,
    completedAt: null,
  });
  expect(button(`${fr.startRoutine} · Pull`).props.disabled).toBe(true);
  await tap(fr.close);
  await tap(fr.programActions + ' · Strength');
  await tap(fr.duplicate);
  expect(await services.programs.list()).toHaveLength(2);
  await tap(fr.programActions + ' · Strength');
  await tap(`${fr.deleteProgram} · Strength`);
  expect(await services.programs.list()).toHaveLength(2);
  const confirmation = native.alert.mock.calls.at(-1)![2] as {
    style?: string;
    onPress?: () => void;
  }[];
  await act(async () =>
    confirmation.find((b) => b.style === 'destructive')?.onPress?.(),
  );
  await settle();
  expect(await services.programs.list()).toHaveLength(1);
  expect(await services.routines.list()).toHaveLength(2);
  expect((await services.training.state()).active?.title).toBe('Push');
});

it('blocks invalid program names and reports an empty routine without creating a workout', async () => {
  const routine = await services.routines.create('Empty');
  const program = await services.programs.create('Draft');
  await services.programs.addRoutine(program.id, routine.id);
  await mount(<ProgramsPage />);
  await tap(`${fr.openProgram} · Draft`);
  await type(fr.programName, '');
  expect(button(fr.close).props.disabled).toBe(true);
  expect(button(tMineral('fr', 'mineral.common.back')).props.disabled).toBe(
    true,
  );
  await type(fr.programName, 'Fixed');
  expect((await services.programs.detail(program.id)).program.name).toBe(
    'Fixed',
  );
  await tap(`${fr.startRoutine} · Empty`);
  expect(native.alert).toHaveBeenCalledWith(fr.routineEmpty);
  expect((await services.training.state()).active).toBeNull();
  await tap(fr.close);
  expect(button(`${fr.openProgram} · Fixed`)).toBeDefined();
});
it('drags routines between folders and before another routine, and reorders folders through native responders offline', async () => {
  const a = await services.routineFolders.create('PPL');
  const b = await services.routineFolders.create('Travel');
  const push = await services.routines.create('Push');
  const pull = await services.routines.create('Pull');
  onlineManager.setOnline(false);
  await mount();
  await tap(fr.organizeFolders);
  native.bounds.set(`drop-folder-${a.id}`, {
    x: 0,
    y: 100,
    width: 300,
    height: 50,
  });
  native.bounds.set(`drop-routine-${push.id}`, {
    x: 0,
    y: 200,
    width: 300,
    height: 50,
  });
  const handle = (key: string) =>
    root.root.find(
      (node) =>
        String(node.type) === 'View' && node.props.nativeID === `drag-${key}`,
    );
  const event = (y: number) => ({ nativeEvent: { pageX: 20, pageY: y } });
  await act(async () =>
    handle(`routine-${push.id}`).props.onResponderGrant(event(20)),
  );
  await act(async () =>
    handle(`routine-${push.id}`).props.onResponderMove(event(125)),
  );
  expect((await services.routines.detail(push.id)).routine.folderId).toBeNull();
  await act(async () =>
    handle(`routine-${push.id}`).props.onResponderRelease(event(125)),
  );
  await settle();
  expect((await services.routines.detail(push.id)).routine.folderId).toBe(a.id);
  await act(async () =>
    handle(`routine-${pull.id}`).props.onResponderGrant(event(20)),
  );
  await act(async () =>
    handle(`routine-${pull.id}`).props.onResponderRelease(event(225)),
  );
  await settle();
  expect(
    (await services.routineFolders.library()).routines
      .filter((r) => r.folderId === a.id)
      .map((r) => r.id),
  ).toEqual([pull.id, push.id]);
  await act(async () =>
    handle(`folder-${b.id}`).props.onResponderGrant(event(20)),
  );
  await act(async () =>
    handle(`folder-${b.id}`).props.onResponderRelease(event(125)),
  );
  await settle();
  expect((await services.routineFolders.list()).map((f) => f.id)).toEqual([
    b.id,
    a.id,
  ]);
});

it('cancels terminated and out-of-bounds drags without touching the outbox', async () => {
  const folder = await services.routineFolders.create('PPL');
  const routine = await services.routines.create('Push');
  await mount();
  await tap(fr.organizeFolders);
  native.bounds.set(`drop-folder-${folder.id}`, {
    x: 0,
    y: 100,
    width: 300,
    height: 50,
  });
  const handle = () =>
    root.root.find(
      (node) =>
        String(node.type) === 'View' &&
        node.props.nativeID === `drag-routine-${routine.id}`,
    );
  const event = (y: number) => ({ nativeEvent: { pageX: 20, pageY: y } });
  const queue = await services.db.all('SELECT * FROM sync_queue');
  await act(async () => handle().props.onResponderGrant(event(20)));
  await act(async () => handle().props.onResponderTerminate());
  await act(async () => handle().props.onResponderRelease(event(125)));
  await settle();
  await act(async () => handle().props.onResponderGrant(event(20)));
  await act(async () => handle().props.onResponderRelease(event(999)));
  await settle();
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(queue);
});

it('creates and renames a folder, retains it after routine editing, and requires confirmation to delete it', async () => {
  await mount();
  await tap(fr.organizeFolders);
  await type(fr.folderName, 'PPL');
  await tap(fr.createFolder);
  await tap(`${fr.renameFolder} · PPL`);
  await type(fr.folderName, 'Training');
  await tap(fr.renameFolder);
  await tap(fr.close);
  await tap('Training');
  await chooseCreationSport('strength');
  await type(fr.routineName, 'Push');
  await tap(tMineral('fr', 'mineral.train.create'));
  const routine = (await services.routines.list())[0]!;
  expect(routine.folderId).toBe((await services.routineFolders.list())[0]?.id);
  await tap(fr.close);
  expect(button(fr.editRoutine)).toBeDefined();
  await tap(fr.organizeFolders);
  await tap(`${fr.deleteFolder} · Training`);
  expect(await services.routineFolders.list()).toHaveLength(1);
  const confirmation = native.alert.mock.calls.at(-1)![2] as {
    style?: string;
    onPress?: () => void;
  }[];
  await act(async () =>
    confirmation.find((button) => button.style === 'destructive')?.onPress?.(),
  );
  await settle();
  expect(await services.routineFolders.list()).toEqual([]);
  expect(
    (await services.routines.detail(routine.id)).routine.folderId,
  ).toBeNull();
  expect(button(fr.editRoutine)).toBeDefined();
});

it('offers button-based routine movement as an alternative to dragging', async () => {
  const folder = await services.routineFolders.create('PPL');
  const routine = await services.routines.create('Push');
  await mount();
  await tap(fr.organizeFolders);
  await tap(`${fr.moveRoutine} · Push`);
  await tap(`${fr.moveToFolder} · PPL`);
  expect((await services.routines.detail(routine.id)).routine.folderId).toBe(
    folder.id,
  );
  await tap(`${fr.moveRoutine} · Push`);
  await tap(`${fr.moveToFolder} · ${fr.unfiledRoutines}`);
  expect(
    (await services.routines.detail(routine.id)).routine.folderId,
  ).toBeNull();
});
it('creates a tri-set offline in the UI, guides round navigation, then confirms dissolution', async () => {
  const workout = await services.training.start('Guided');
  for (const name of ['Press', 'Fly', 'Row']) {
    const exercise = await services.training.createExercise({
      ...exerciseInput,
      name,
    });
    const item = await services.training.addExercise(workout.id, exercise.id);
    await services.training.addSet(item.id);
  }
  for (const set of (await services.training.state()).sets)
    await services.training.updateSet(set.id, { weightKg: 20, reps: 8 });
  onlineManager.setOnline(false);
  await mount(<Train />);
  await tap('Options de la séance');
  await tap(fr.organizeExercises);
  for (const name of ['Press', 'Fly', 'Row'])
    await tap(`${fr.selectGroup} · ${name}`);
  await type(fr.groupRest, '120');
  await tap(`${fr.createGroup} (3)`);
  const text = () =>
    root.root
      .findAll((node) => String(node.type) === 'Text')
      .map((node) => renderedText(node))
      .join('\n');
  expect(text()).toContain('A3 · Row');
  expect(text()).toContain(fr.triSet);
  await tap('Fermer');
  expect(text()).not.toContain(fr.nextExercise);
  expect(text()).not.toContain(fr.followCircuit);
  await tap('Options de la séance');
  await tap(fr.followCircuit);
  expect(
    root.root.findAll(
      (node) =>
        String(node.type) === 'TextInput' &&
        node.props.accessibilityLabel === `${fr.weight} (kg)`,
    ),
  ).toHaveLength(1);
  await tap(fr.complete);
  expect(text()).not.toContain(fr.nextExercise);
  expect(text()).toContain('A2 · Fly');
  expect((await services.training.state()).active?.restEndsAt).toBeNull();
  await tap(fr.complete);
  expect(text()).toContain('A3 · Row');
  await tap(fr.complete);
  expect(text()).toContain('A1 · Press');
  expect((await services.training.state()).active?.restEndsAt).toBe(
    '2026-09-05T12:02:00.000Z',
  );
  await tap('Options de la séance');
  await tap(fr.showAllSets);
  expect(text()).toContain('A2 · Fly');
  await tap('Options de la séance');
  await tap(fr.organizeExercises);
  await tap(fr.dissolveGroup);
  expect((await services.training.state()).groups).toHaveLength(1);
  const buttons = native.alert.mock.calls.at(-1)![2] as {
    text: string;
    onPress?: () => void;
  }[];
  await act(async () =>
    buttons.find((b) => b.text === fr.confirm)?.onPress?.(),
  );
  await settle();
  expect((await services.training.state()).groups).toEqual([]);
  expect((await services.training.state()).sets).toHaveLength(6);
});

it('keeps Add exercise below all cards and scrolls there once after each single or multiple addition', async () => {
  const routine = await services.routines.create('Legs');
  for (const name of ['Curl', 'Squat', 'Deadlift']) {
    await services.training.createExercise({ ...exerciseInput, name });
  }
  const scroll = vi.fn();
  await mount(
    <RoutineEditor id={routine.id} onClose={() => {}} onAppended={scroll} />,
  );
  const layout = () =>
    root.root
      .findByProps({ testID: 'routine-exercise-actions' })
      .props.onLayout();
  const actions = () =>
    root.root
      .findAll((node) => String(node.type) === 'Pressable')
      .map((node) => node.props.accessibilityLabel)
      .filter((label) => label === fr.addSet || label === fr.addExercise);
  expect(actions()).toEqual([fr.addExercise]);
  await tap(fr.addExercise);
  await tap(fr.addExercise + ' · Curl');
  expect(actions()).toEqual([fr.addSet, fr.addExercise]);
  layout();
  layout();
  expect(scroll).toHaveBeenCalledTimes(1);
  await tap(fr.addExercise);
  await tap(fr.selectMultipleExercises);
  await tap(fr.selectExercise + ' · Squat');
  await tap(fr.selectExercise + ' · Deadlift');
  await tap(fr.addSelectedExercises + ' · 2');
  expect(actions()).toEqual([fr.addSet, fr.addSet, fr.addSet, fr.addExercise]);
  layout();
  expect(scroll).toHaveBeenCalledTimes(2);
  const saved = await services.routines.detail(routine.id);
  expect(saved.exercises.map(({ exercise }) => exercise.name)).toEqual([
    'Curl',
    'Squat',
    'Deadlift',
  ]);
  expect(button(fr.organizeExercises)).toBeDefined();
});

function exerciseHandles() {
  return root.root.findAll(
    (node) =>
      String(node.type) === 'View' &&
      String(node.props.testID).startsWith('exercise-drag-'),
  );
}

function draftOrder() {
  return exerciseHandles().map((h) =>
    h.props.testID.slice('exercise-drag-'.length),
  );
}

async function dragExercise(index: number, distance: number, cancel = false) {
  const handle = exerciseHandles()[index]!;
  const start = 130 + index * 76;
  const event = (pageY: number) => ({ nativeEvent: { pageY, pageX: 275 } });
  await act(async () => handle.props.onResponderGrant(event(start)));
  await act(async () => handle.props.onResponderMove(event(start + distance)));
  await act(async () => {
    if (cancel) handle.props.onResponderTerminate();
    else handle.props.onResponderRelease(event(start + distance));
  });
}

it('previews drag order offline, cancels cleanly and saves each occurrence with its own notes and sets', async () => {
  const routine = await services.routines.create('Legs');
  const curl = await services.training.createExercise(exerciseInput);
  const squat = await services.training.createExercise({
    ...exerciseInput,
    name: 'Squat',
  });
  for (const exercise of [curl, squat, curl])
    await services.routines.addExercise(routine.id, exercise.id);
  const entries = async () =>
    (await services.routines.detail(routine.id)).exercises;
  const first = (await entries())[0]!;
  await services.routines.updateExercise(first.item.id, {
    notes: 'Slow',
    restSeconds: 75,
  });
  await services.routines.updateSet(first.sets[0]!.id, {
    reps: 12,
    weightKg: 45,
  });
  const before = await entries();
  const ids = before.map(({ item }) => item.id);
  const expected = [...ids.slice(1), ids[0]];
  onlineManager.setOnline(false);
  await mount();
  await tap(fr.editRoutine);
  await tap(fr.organizeExercises);
  expect(draftOrder()).toEqual(ids);
  await dragExercise(0, 160, true);
  expect(draftOrder()).toEqual(ids);
  await dragExercise(0, 160);
  expect(draftOrder()).toEqual(expected);
  expect(await entries()).toEqual(before);
  await act(async () =>
    root.root.findByProps({ testID: 'sheet-close' }).props.onPress(),
  );
  await settle();
  await tap(fr.organizeExercises);
  expect(draftOrder()).toEqual(ids);
  await dragExercise(0, 160);
  await tap('Enregistrer l’ordre');
  expect(exerciseHandles()).toHaveLength(0);
  const saved = await entries();
  expect(saved.map(({ item }) => item.id)).toEqual(expected);
  expect(saved[2]!.item).toMatchObject({ notes: 'Slow', restSeconds: 75 });
  expect(saved[2]!.sets).toEqual(before[0]!.sets);
  expect(saved[1]!.sets).toEqual(before[2]!.sets);
  await tap(fr.organizeExercises);
  expect(draftOrder()).toEqual(expected);
});

it('retains the accessible reorder draft for retry after a failed save', async () => {
  const routine = await services.routines.create('Pull');
  for (const name of ['Row', 'Curl']) {
    const exercise = await services.training.createExercise({
      ...exerciseInput,
      name,
    });
    await services.routines.addExercise(routine.id, exercise.id);
  }
  const savedOrder = async () =>
    (await services.routines.detail(routine.id)).exercises.map(
      ({ item }) => item.id,
    );
  const before = await savedOrder();
  const expected = [...before].reverse();
  await mount();
  await tap(fr.editRoutine);
  await tap(fr.organizeExercises);
  expect(button('Enregistrer l’ordre').props.disabled).toBe(true);
  await act(async () =>
    exerciseHandles()[1]!.props.onAccessibilityAction({
      nativeEvent: { actionName: 'decrement' },
    }),
  );
  expect(draftOrder()).toEqual(expected);
  vi.spyOn(services.routines, 'reorderExercises').mockRejectedValueOnce(
    new Error('WRITE_FAIL'),
  );
  await tap('Enregistrer l’ordre');
  expect(await savedOrder()).toEqual(before);
  expect(draftOrder()).toEqual(expected);
  await tap(fr.retry);
  expect(await savedOrder()).toEqual(expected);
  expect(exerciseHandles()).toHaveLength(0);
});

it('reorders superset members, then moves the whole superset past another exercise', async () => {
  const routine = await services.routines.create('Push');
  for (const name of ['Bench', 'Fly', 'Dips']) {
    const exercise = await services.training.createExercise({
      ...exerciseInput,
      name,
    });
    await services.routines.addExercise(routine.id, exercise.id);
  }
  const ids = (await services.routines.detail(routine.id)).exercises.map(
    ({ item }) => item.id,
  );
  const group = await services.supersets.create(
    { routineId: routine.id },
    ids.slice(0, 2),
    120,
  );
  await mount();
  await tap(fr.editRoutine);
  await tap(fr.organizeExercises);
  await dragExercise(0, 76);
  expect(draftOrder()).toEqual([ids[1], ids[0], ids[2]]);
  await dragExercise(1, 76);
  expect(draftOrder()).toEqual([ids[2], ids[1], ids[0]]);
  await tap('Enregistrer l’ordre');
  const saved = await services.routines.detail(routine.id);
  expect(saved.groups).toEqual([group]);
  expect(
    saved.exercises.map(({ item }) => [item.id, item.supersetGroupId]),
  ).toEqual([
    [ids[2], null],
    [ids[1], group.id],
    [ids[0], group.id],
  ]);
});

it('groups a routine through its editor and starts an independent circuit', async () => {
  const routine = await services.routines.create('Grouped routine');
  for (const name of ['Bench', 'Fly']) {
    const exercise = await services.training.createExercise({
      ...exerciseInput,
      name,
    });
    await services.routines.addExercise(routine.id, exercise.id);
  }
  await mount();
  await tap(fr.editRoutine);
  await tap(fr.organizeExercises);
  await tap('Supersets');
  for (const name of ['Bench', 'Fly']) await tap(`${fr.selectGroup} · ${name}`);
  await tap(`${fr.createGroup} (2)`);
  const { groups, exercises } = await services.routines.detail(routine.id);
  const group = groups[0]!;
  const sheet = root.root.findByProps({ testID: 'sheet-surface' });
  await act(async () =>
    sheet.findByProps({ testID: 'sheet-close' }).props.onPress(),
  );
  expect(root.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(0);
  const firstRest = `exercise-rest-${exercises[0]!.item.id}`;
  expect(renderedText(control(firstRest))).toContain(fr.roundRest);
  await press(firstRest);
  await press('exercise-rest-preset-0');
  expect(root.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(0);
  const saved = await services.routines.detail(routine.id);
  expect(saved.groups[0]).toMatchObject({ id: group.id, restSeconds: 0 });
  expect(saved.exercises).toEqual(exercises);
  for (const { item } of exercises)
    expect(renderedText(control(`exercise-rest-${item.id}`))).toContain(
      fr.restOff,
    );
  await tap(fr.close);
  await tap(fr.startRoutine);
  const state = await services.training.state();
  expect(state.groups[0]?.id).not.toBe(group.id);
  expect(state.groups[0]?.restSeconds).toBe(0);
  expect(circuitSequence(state.workoutExercises, state.sets)).toHaveLength(2);
});
const native = vi.hoisted(() => ({
  bounds: new Map<
    string,
    { x: number; y: number; width: number; height: number }
  >(),
  share: vi.fn(),
  scrollTo: vi.fn(),
  offset: { addListener: vi.fn(), removeListener: vi.fn() },
  navigate: vi.fn(),
  alert: vi.fn(),
}));
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
let params: { weekday?: string; sport?: string } = {};
let isFocused = true;
vi.mock('expo-router', () => ({
  useIsFocused: () => isFocused,
  useLocalSearchParams: () => params,
  router: { navigate: native.navigate, canGoBack: () => false },
}));
// Only the OS host boundary is replaced. UI, hooks, services, repositories and SQLite are real.
vi.mock('react-native', () => ({
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  Animated: {
    ScrollView: 'ScrollView',
    View: 'View',
    divide: () => 0,
    event: () => undefined,
  },
  useAnimatedValue: () => native.offset,
  TextInput: 'TextInput',
  Modal: 'Modal',
  Platform: { OS: 'ios' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Pressable: 'Pressable',
  StyleSheet: { create: (value: unknown) => value },
  useColorScheme: () => 'dark',
  useWindowDimensions: () => ({ width: 393, height: 852, fontScale: 1 }),
  Share: { share: native.share },
  Alert: { alert: native.alert },
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  services = await setup();
  usePreferences.setState({
    locale: 'fr',
    weightUnit: 'kg',
    effort: 'RPE',
    trainingInterest: 'both',
  });
  client = createLocalQueryClient();
  native.share.mockReset();
  native.share.mockResolvedValue({ action: 'dismissedAction' });
  native.navigate.mockReset();
  native.scrollTo.mockReset();
  native.offset.addListener.mockClear();
  native.offset.removeListener.mockClear();
  native.alert.mockReset();
  native.bounds.clear();
  params = {};
  isFocused = true;
});
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  client.clear();
  onlineManager.setOnline(true);
  services.close();
});
async function mount(screen: React.ReactNode = <Plan />) {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>{screen}</QueryClientProvider>,
      {
        createNodeMock: (element) => {
          if (
            (element.props as { testID?: string }).testID ===
            'routine-sports-pager'
          )
            return { scrollTo: native.scrollTo };
          const id = (element.props as { nativeID?: string }).nativeID;
          return id?.startsWith('drop-')
            ? {
                measureInWindow: (
                  callback: (
                    x: number,
                    y: number,
                    width: number,
                    height: number,
                  ) => void,
                ) => {
                  const bounds = native.bounds.get(id) ?? {
                    x: 0,
                    y: 0,
                    width: 0,
                    height: 0,
                  };
                  callback(bounds.x, bounds.y, bounds.width, bounds.height);
                },
              }
            : null;
        },
      },
    );
  });
  await settle();
}
async function settle() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await services.repo.db.transaction(async () => undefined);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    if (client.isFetching() === 0 && client.isMutating() === 0) break;
  }
}
function button(title: string, index = 0) {
  return root.root.findAll(
    (node) =>
      String(node.type) === 'Pressable' &&
      node.props.accessibilityLabel === title,
  )[index]!;
}
async function tap(title: string, index = 0) {
  const node = button(title, index);
  expect(node, title).toBeDefined();
  expect(node.props.disabled, title).toBeFalsy();
  await act(async () => {
    node.props.onPress();
  });
  await settle();
}
const control = (id: string) => root.root.findByProps({ testID: id });
async function press(id: string) {
  const button = control(id);
  expect(button.props.disabled).toBeFalsy();
  await act(async () => {
    await button.props.onPress();
  });
  await settle();
}
async function chooseCreationSport(sport: 'strength' | 'running') {
  await tap(fr.createRoutine);
  expect(control('routine-create-strength').props.disabled).toBeFalsy();
  expect(control('routine-create-running').props.disabled).toBeFalsy();
  await press('routine-create-' + sport);
  // iOS must finish dismissing the picker before presenting another sheet.
  const closing = root.root.find(
    (node) =>
      String(node.type) === 'Modal' &&
      node.props.visible === false &&
      typeof node.props.onDismiss === 'function',
  );
  expect(
    root.root.findAll(
      (node) => String(node.type) === 'Modal' && node.props.visible,
    ),
  ).toHaveLength(0);
  await act(async () => closing.props.onDismiss());
}
async function type(label: string, value: string, index = 0) {
  const field = root.root.findAll(
    (node) =>
      String(node.type) === 'TextInput' &&
      node.props.accessibilityLabel === label,
  )[index]!;
  expect(field, label).toBeDefined();
  await act(async () => {
    field.props.onChangeText(value);
  });
  await act(async () => {
    field.props.onBlur?.();
  });
  await settle();
}
it('opens strength creation directly in a strength-only library and lets the user cancel without saving', async () => {
  usePreferences.setState({ trainingInterest: 'strength' });
  await mount();
  expect(button(fr.unfiledRoutines)).toBeUndefined();
  expect(button(fr.importRoutine)).toBeDefined();
  const inputs = () =>
    root.root.findAll(
      (node) =>
        String(node.type) === 'TextInput' &&
        node.props.accessibilityLabel === fr.routineName,
    );
  expect(inputs()).toHaveLength(0);
  await tap(fr.createRoutine);
  expect(
    root.root.findAllByProps({ testID: 'routine-create-running' }),
  ).toHaveLength(0);
  expect(inputs()).toHaveLength(1);
  await type(fr.routineName, '  ');
  expect(button(tMineral('fr', 'mineral.train.create')).props.disabled).toBe(
    true,
  );
  await type(fr.routineName, 'Draft');
  await tap(fr.close);
  expect(inputs()).toHaveLength(0);
  expect(await services.routines.list()).toHaveLength(0);
  await tap(fr.createRoutine);
  expect(inputs()[0]?.props.value).toBe('');
  await tap(fr.close);
  await tap(tMineral('fr', 'mineral.common.back'));
  expect(native.navigate).toHaveBeenCalledWith('/train');
});
function expectLibrarySport(active: 'strength' | 'running') {
  for (const sport of ['strength', 'running']) {
    expect(
      control('routine-tab-' + sport).props.accessibilityState.selected,
    ).toBe(sport === active);
    expect(
      control('routine-page-' + sport).props.accessibilityElementsHidden,
    ).toBe(sport !== active);
  }
  expect(button(fr.createRoutine).props.testID).toBe('routine-create-open');
  expect(button(fr.createRoutine, 1)).toBeUndefined();
  expect(button('Créer une séance de course')).toBeUndefined();
}

it('opens on Running from the home shortcut and keeps the selected strength folder across sports', async () => {
  params = { sport: 'running' };
  await services.routineFolders.create('Force');
  await mount();
  expectLibrarySport('running');
  await press('routine-tab-strength');
  await tap('Force');
  await press('routine-tab-running');
  await chooseCreationSport('running');
  expect(control('run-editor-save')).toBeDefined();
  await press('sheet-close');
  await press('routine-tab-strength');
  expect(button('Force').props.accessibilityState.selected).toBe(true);
});

it('leaves the selected sport untouched when the creation sheet is closed without a choice', async () => {
  await mount();
  for (const sport of ['strength', 'running'] as const) {
    await press('routine-tab-' + sport);
    await tap(fr.createRoutine);
    expect(control('routine-create-strength')).toBeDefined();
    expect(control('routine-create-running')).toBeDefined();
    await press('sheet-close');
    expect(root.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(
      0,
    );
    expectLibrarySport(sport);
  }
});

it('swipes both ways and keeps the original tab when cancelling the other sport’s editor', async () => {
  await mount();
  const pager = () => control('routine-sports-pager');
  const swipeTo = async (x: number) => {
    await act(async () => {
      pager().props.onMomentumScrollEnd({
        nativeEvent: {
          contentOffset: { x },
          layoutMeasurement: { width: 320 },
        },
      });
    });
  };
  expect(pager().props).toMatchObject({
    horizontal: true,
    pagingEnabled: true,
  });
  expectLibrarySport('strength');
  await swipeTo(320);
  expectLibrarySport('running');
  expect(button(fr.importRoutine)).toBeUndefined();
  expect(button(fr.organizeFolders)).toBeUndefined();
  await chooseCreationSport('strength');
  expect(root.root.findAllByProps({ testID: 'run-editor-save' })).toHaveLength(
    0,
  );
  await type(fr.routineName, 'Squat');
  expect(button(tMineral('fr', 'mineral.train.create')).props.disabled).toBe(
    false,
  );
  await tap(fr.close);
  expect(await services.routines.list()).toHaveLength(0);
  expectLibrarySport('running');
  await swipeTo(0);
  expectLibrarySport('strength');
  expect(button(fr.importRoutine)).toBeDefined();
  expect(button(fr.organizeFolders)).toBeDefined();
  await chooseCreationSport('running');
  expect(renderedText(control('run-editor-save'))).toContain('Enregistrer');
  expect(root.root.findAllByProps({ testID: 'run-pick-date' })).toHaveLength(0);
  expect(root.root.findAllByProps({ testID: 'run-repeat' })).toHaveLength(0);
  await type('Nom de la séance', 'Brouillon');
  await press('sheet-close');
  expect(root.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(0);
  expect((await readSchedule(services.repo)).templates).toHaveLength(0);
  expectLibrarySport('strength');
  const releaseAt = async (x: number) => {
    await act(async () => {
      pager().props.onScrollEndDrag({
        nativeEvent: {
          contentOffset: { x },
          layoutMeasurement: { width: 320 },
        },
      });
    });
  };
  await releaseAt(80);
  expectLibrarySport('strength');
  await releaseAt(320);
  expectLibrarySport('running');
  await releaseAt(0);
  expectLibrarySport('strength');
  expect(native.navigate).not.toHaveBeenCalled();
});

it('keeps both sports at natural height during a swipe and snaps after a release without momentum', async () => {
  params = { sport: 'running' };
  await mount();
  const pager = () => control('routine-sports-pager').props;
  const height = () => pager().style.at(-1).height;
  const layout = (width: number, height: number) => ({
    nativeEvent: { layout: { width, height } },
  });
  act(() => control('routine-sports-layout').props.onLayout(layout(320, 320)));
  const width = control('routine-page-running').props.style.at(-1).width;
  const at = (fraction: number) => ({
    nativeEvent: {
      contentOffset: { x: fraction * width },
      layoutMeasurement: { width },
    },
  });
  act(() => {
    pager().onContentSizeChange(2 * width);
    control('routine-page-strength').props.onLayout(layout(width, 520));
    control('routine-page-running').props.onLayout(layout(width, 260));
  });
  expect(native.scrollTo).toHaveBeenLastCalledWith({
    x: width,
    animated: false,
  });
  expect(height()).toBe(260);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    act(() => pager().onScrollBeginDrag());
    act(() => {
      native.offset.addListener.mock.calls.at(-1)![0]({ value: 0.55 * width });
      vi.advanceTimersByTime(500);
    });
    expect(height()).toBeUndefined();
    expect(native.scrollTo).toHaveBeenCalledTimes(1);
    act(() => {
      pager().onScrollEndDrag(at(0.55));
      vi.advanceTimersByTime(500);
    });
    expectLibrarySport('running');
    expect(native.scrollTo).toHaveBeenLastCalledWith({
      x: width,
      animated: false,
    });
    expect(native.scrollTo).toHaveBeenCalledTimes(2);
    expect(height()).toBe(260);
    act(() => {
      pager().onScrollBeginDrag();
      pager().onScrollEndDrag(at(0.4));
      vi.advanceTimersByTime(500);
    });
    expectLibrarySport('strength');
    expect(native.scrollTo).toHaveBeenLastCalledWith({ x: 0, animated: false });
    expect(height()).toBe(520);

    act(() => control('routine-tab-running').props.onPress());
    expect(native.scrollTo).toHaveBeenLastCalledWith({
      x: width,
      animated: true,
    });
    expect(height()).toBeUndefined();
    act(() => {
      native.offset.addListener.mock.calls.at(-1)![0]({ value: 0.6 * width });
      pager().onScrollBeginDrag();
      vi.advanceTimersByTime(500);
    });
    expect(height()).toBeUndefined();
    act(() => {
      pager().onScrollEndDrag(at(0.55));
      pager().onMomentumScrollEnd(at(0));
      vi.advanceTimersByTime(500);
    });
    expectLibrarySport('strength');
    expect(height()).toBe(520);
    // A quick iOS flick can target the other page before the midpoint.
    act(() => pager().onScrollBeginDrag());
    act(() => {
      pager().onScrollEndDrag({
        nativeEvent: {
          ...at(0.25).nativeEvent,
          targetContentOffset: { x: width },
        },
      });
      vi.advanceTimersByTime(95);
      native.offset.addListener.mock.calls.at(-1)![0]({ value: 0.4 * width });
      vi.advanceTimersByTime(95);
    });
    expect(height()).toBeUndefined();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expectLibrarySport('running');
    expect(native.scrollTo).toHaveBeenLastCalledWith({
      x: width,
      animated: false,
    });
    expect(height()).toBe(260);
  } finally {
    vi.useRealTimers();
  }
});

it('creates a run from Strength, switches to Running on save and schedules and edits the run offline', async () => {
  const strength = await services.routines.create('Dos et bras');
  const program = await services.programs.create('Force');
  const entry = await services.programs.addRoutine(program.id, strength.id);
  await services.programs.assignDay(1, entry.id);
  onlineManager.setOnline(false);
  await mount();
  const planned = () => control('routine-week').props.accessibilityValue.text;
  const overview = () => renderedText(control('routine-week'));
  expect(planned()).toBe('Lun');
  expect(overview()).toContain('1 séance');
  expect(overview()).toMatch(/Lun.*Mar.*Mer.*Jeu.*Ven.*Sam.*Dim/);
  expectLibrarySport('strength');
  await chooseCreationSport('running');
  await type('Nom de la séance', 'Les quais');
  await press('run-mode-distance');
  await type('Distance (km)', '6,5');
  expectLibrarySport('strength');
  await press('run-editor-save');
  expectLibrarySport('running');
  const created = await readSchedule(services.repo);
  expect(created.plans).toHaveLength(0);
  expect(created.templates).toMatchObject([
    { title: 'Les quais', target: { meters: 6500 } },
  ]);
  const id = created.templates[0]!.id;
  const card = () =>
    renderedText(
      control('routine-page-running').findByProps({
        testID: 'routine-run-' + id,
      }),
    );
  expect(renderedText(control('run-week-day-1'))).toContain('Dos et bras');
  await press('run-week-day-1');
  await press('run-week-day-3');
  expect(control('run-week-day-1').props.accessibilityState.checked).toBe(true);
  expect(renderedText(control('run-week-day-1'))).toContain('Dos et bras');
  await press('run-week-done');
  expectLibrarySport('running');
  expect(card()).toContain('Les quais');
  expect(card()).toMatch(/Lun.*Mer/);
  expect(planned()).toBe('Lun, Mer');
  expect(overview()).toContain('3 séances');
  expect(renderedText(control('routine-page-running'))).not.toContain(
    'Dos et bras',
  );
  await press('routine-tab-strength');
  expectLibrarySport('strength');
  const strengthPage = control('routine-page-strength');
  expect(renderedText(strengthPage)).not.toContain('Les quais');
  expect(
    renderedText(
      strengthPage.findByProps({ testID: 'routine-card-' + strength.id }),
    ),
  ).toContain('Lun');

  await press('routine-tab-running');
  await press('routine-run-' + id);
  await type('Nom de la séance', 'Les quais du matin');
  await press('run-editor-save');
  expect(card()).toContain('Les quais du matin');
  expect(card()).toMatch(/Lun.*Mer/);
  await press('routine-run-week-' + id);
  expect(control('run-week-day-3').props.accessibilityState.checked).toBe(true);
  await press('run-week-day-1');
  await press('run-week-done');
  expect(card()).toContain('Mer');
  expect(card()).not.toContain('Lun');
  expect(planned()).toBe('Lun, Mer');
  expect(overview()).toContain('2 séances');
  const edited = await readSchedule(services.repo);
  expect(edited.templates).toMatchObject([
    { id, title: 'Les quais du matin', target: { meters: 6500 } },
  ]);
  expect(edited.weekly).toMatchObject([{ templateId: id, weekday: 3 }]);
  expect((await services.programs.week())[0]?.weekdays).toEqual([1]);

  await press('routine-run-options-' + id);
  expect(renderedText(control('run-detail-edit'))).toBe('Modifier');
  expect(renderedText(control('run-detail-copy'))).toBe('Planifier');
  expect(renderedText(control('run-detail-remove'))).toBe('Supprimer');
  await press('sheet-close');
  expect(native.navigate).not.toHaveBeenCalled();

  await act(async () => {
    usePreferences.setState({ trainingInterest: 'strength' });
  });
  expect(button(fr.createRoutine).props.testID).toBe('routine-create-open');
  expect(
    root.root.findAllByProps({ testID: 'routine-sports-pager' }),
  ).toHaveLength(0);
  expect(
    root.root.findAllByProps({ testID: 'routine-tab-running' }),
  ).toHaveLength(0);
  expect(
    root.root.findAllByProps({ testID: 'routine-run-' + id }),
  ).toHaveLength(0);
  expect(planned()).toBe('Lun');
  expect(await readSchedule(services.repo)).toEqual(edited);
});

it('shows scheduled days and live exercise and set counts on the correct library card offline', async () => {
  const empty = await services.routines.create('Legs');
  const push = await services.routines.create('Push');
  const press = await services.training.createExercise(exerciseInput);
  await services.routines.addExercise(push.id, press.id);
  const program = await services.programs.create('Strength');
  const entry = await services.programs.addRoutine(program.id, push.id);
  await services.programs.assignDay(5, entry.id);
  await services.programs.assignDay(1, entry.id);
  onlineManager.setOnline(false);
  await mount();

  const card = (id: string) =>
    root.root.findByProps({ testID: `routine-card-${id}` });
  // The summaries query only starts once the first render has the routine IDs.
  await vi.waitFor(async () => {
    await settle();
    expect(renderedText(card(push.id))).toContain('1 exercice · 1 série');
  });
  expect(button(fr.programs).props.accessibilityValue).toEqual({
    text: 'Lun, Ven',
  });
  expect(renderedText(card(push.id))).toContain('Lun · Ven');
  expect(renderedText(card(push.id))).toContain('≈ 40 s');
  expect(renderedText(card(empty.id))).not.toContain('≈');
  expect(renderedText(card(empty.id))).toContain('Ajouter des exercices');
  expect(
    card(empty.id).findAllByProps({ accessibilityLabel: fr.startRoutine }),
  ).toHaveLength(0);
  await tap(fr.addExercise);
  expect(root.root.findByType(RoutineEditor).props.id).toBe(empty.id);
  await tap(fr.close);

  const edit = card(push.id).findByProps({
    accessibilityLabel: fr.editRoutine,
  });
  await act(async () => edit.props.onPress());
  await settle();
  await tap(fr.addSet);
  await tap(fr.addExercise);
  await tap(`${fr.addExercise} · ${press.name}`);
  await tap(fr.close);
  await vi.waitFor(async () => {
    await settle();
    expect(renderedText(card(push.id))).toContain('2 exercices · 3 séries');
  });
  expect(renderedText(card(push.id))).toContain('≈ 5 min');
  expect(renderedText(card(empty.id))).toContain('Ajouter des exercices');
  await tap(fr.programs);
  expect(native.navigate).toHaveBeenLastCalledWith('/plan/programs');
});

it('resumes the active workout from the library without starting a second one', async () => {
  const push = await services.routines.create('Push');
  const press = await services.training.createExercise(exerciseInput);
  await services.routines.addExercise(push.id, press.id);
  const current = await services.training.start('Pull');
  const now = vi
    .spyOn(Date, 'now')
    .mockReturnValue(Date.parse(current.startedAt) + 754000);
  try {
    await mount();
    expect(renderedText(button(fr.resume))).toContain('12:34');
    expect(button(fr.startRoutine).props.disabled).toBe(true);
  } finally {
    now.mockRestore();
  }
  await tap(fr.resume);
  expect(native.navigate).toHaveBeenLastCalledWith('/train');
  expect((await services.training.state()).active?.id).toBe(current.id);
});

it('creates a strength routine from Running, returns to Strength and starts the saved workout', async () => {
  await services.training.createExercise(exerciseInput);
  await mount();
  await press('routine-tab-running');
  await chooseCreationSport('strength');
  await type(fr.routineName, 'UI push');
  expectLibrarySport('running');
  await tap(tMineral('fr', 'mineral.train.create'));
  expect(button(fr.organizeExercises)).toBeUndefined();
  expect(root.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(0);
  await tap(fr.addExercise);
  expect(root.root.findByProps({ testID: 'sheet-surface' })).toBeDefined();
  await tap(`${fr.addExercise} · ${exerciseInput.name}`);
  expect(root.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(0);
  expect(
    renderedText(root.root.findByProps({ testID: 'routine-summary' })),
  ).toContain('1 exercice');
  expect(
    renderedText(root.root.findByProps({ testID: 'routine-summary' })),
  ).toContain('1 série');
  expect(button(fr.organizeExercises)).toBeUndefined();
  await type(`${fr.weight} (kg)`, '100');
  await type(fr.reps, '8');
  const { id } = root.root.findByType(RoutineEditor).props;
  const { item } = (await services.routines.detail(id)).exercises[0]!;
  await services.routines.updateExercise(item.id, { notes: 'UI note' });
  expect(
    root.root.findAllByProps({ accessibilityLabel: fr.restSeconds }),
  ).toHaveLength(0);
  const rest = `exercise-rest-${item.id}`;
  expect(renderedText(control(rest))).toContain(fr.exerciseRest);
  await press(rest);
  for (const seconds of [0, 30, 60, 90, 120, 180])
    expect(control(`exercise-rest-preset-${seconds}`)).toBeDefined();
  await press('exercise-rest-preset-120');
  expect(root.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(0);
  expect(
    (await services.routines.detail(id)).exercises[0]!.item.restSeconds,
  ).toBe(120);
  await tap(tMineral('fr', 'mineral.common.back'));
  expectLibrarySport('strength');
  await tap(fr.startRoutine);
  const state = await services.training.state();
  expect(state.active?.title).toBe('UI push');
  expect(state.sets[0]).toMatchObject({
    weightKg: 100,
    reps: 8,
    completedAt: null,
  });
  expect(state.workoutExercises[0]).toMatchObject({
    notes: 'UI note',
    restSeconds: 120,
  });
  expect(native.navigate).toHaveBeenCalledWith('/train');
});
it('requires review before sharing or importing and treats share-sheet cancellation as no publication', async () => {
  await services.routines.create('Portable');
  await mount();
  await tap(`${fr.routineActions} · Portable`);
  await tap(fr.shareRoutine);
  expect(
    root.root.findAll(
      (node) =>
        String(node.type) === 'TextInput' &&
        node.props.accessibilityLabel === fr.exportContent,
    ),
  ).toHaveLength(1);
  expect(
    root.root.findAll(
      (node) =>
        String(node.type) === 'TextInput' &&
        node.props.accessibilityLabel === fr.importContent,
    ),
  ).toHaveLength(0);
  expect(native.share).not.toHaveBeenCalled();
  await tap(fr.shareSystem);
  const payload = native.share.mock.calls[0]![0] as { message: string };
  expect(payload.message).not.toContain(services.ownerId);
  await tap(fr.close);
  await tap(fr.importRoutine);
  await type(fr.importContent, payload.message);
  expect(button(fr.confirmImport)).toBeUndefined();
  await tap(fr.reviewImport);
  expect(await services.routines.list()).toHaveLength(1);
  await tap(fr.confirmImport);
  expect(await services.routines.list()).toHaveLength(2);
});
it('does not delete a routine until the destructive confirmation is accepted', async () => {
  await services.routines.create('Keep until confirmed');
  await mount();
  await tap(`${fr.routineActions} · Keep until confirmed`);
  await tap(fr.remove);
  expect(await services.routines.list()).toHaveLength(1);
  const buttons = native.alert.mock.calls[0]![2] as {
    style?: string;
    onPress?: () => void;
  }[];
  await act(async () => {
    buttons.find((b) => b.style === 'destructive')?.onPress?.();
  });
  await settle();
  expect(await services.routines.list()).toHaveLength(0);
});
it('cold-loads and edits the routine screen while the network manager is offline', async () => {
  onlineManager.setOnline(false);
  await services.routines.create('Offline routine');
  await mount();
  await tap(fr.editRoutine);
  await type(fr.routineName, 'Still offline');
  await tap(fr.close);
  expect((await services.routines.list())[0]?.name).toBe('Still offline');
  expect(client.isFetching()).toBe(0);
});

it('shows previous performance offline in kg/lb and updates records through completion, undo and finishing', async () => {
  const exercise = await services.training.createExercise(exerciseInput);
  const prior = await services.training.start('Earlier');
  const item = await services.training.addExercise(prior.id, exercise.id);
  const set = (await services.training.state()).sets.find(
    (s) => s.workoutExerciseId === item.id,
  )!;
  await services.training.updateSet(set.id, {
    weightKg: 100,
    reps: 8,
    rpe: 8.5,
  });
  await services.training.completeSet(set.id, true);
  await services.training.finish(prior.id);
  services.clock.value = '2026-09-06T12:00:00.000Z';
  await services.workoutTemplates.repeatWorkout(prior.id);
  onlineManager.setOnline(false);
  await mount(<Train />);
  const text = () =>
    root.root
      .findAll((node) => String(node.type) === 'Text')
      .map((node) => renderedText(node))
      .join('\n');
  expect(text()).toContain('100 × 8');
  expect(text()).not.toContain(fr.provisionalRecords);
  await tap(`${fr.setOptions} · 1`);
  expect(text()).toContain('100 kg · 8');
  expect(text()).toContain('RPE 8.5');
  const queueBeforeUnits = await services.db.all('SELECT * FROM sync_queue');
  await act(async () => usePreferences.setState({ weightUnit: 'lb' }));
  expect(text()).toContain('220,46 lb');
  expect(await services.db.all('SELECT * FROM sync_queue')).toEqual(
    queueBeforeUnits,
  );
  await tap(`${fr.setOptions} · 1`);
  await act(async () => usePreferences.setState({ weightUnit: 'kg' }));
  await type(`${fr.weight} (kg)`, '110');
  await type(fr.reps, '9');
  await tap(fr.complete);
  expect(text()).not.toContain(fr.provisionalRecords);
  await tap('Options de la séance');
  expect(text()).toContain(fr.provisionalRecords);
  expect(text()).toContain(fr.MAX_ESTIMATED_1RM);
  expect(text()).toContain(`${fr.previousRecord} 100 kg`);
  await tap('Fermer');
  await tap(`✓ ${fr.uncomplete}`);
  await tap('Options de la séance');
  expect(text()).not.toContain(fr.provisionalRecords);
  await tap('Fermer');
  await tap(fr.complete);
  await tap(fr.finish);
  await tap(fr.summarySave);
  await settle();
  expect((await services.training.state()).active).toBeNull();
  await act(async () => root.unmount());
  await mount(<History />);
  await tap(fr.details);
  expect(text()).toContain(fr.historyRecords);
  expect(text()).not.toContain(fr.MAX_WORKOUT_VOLUME);
  expect(text()).not.toContain(fr.recordsRule);
  await tap(fr.personalRecords);
  expect(text()).toContain(fr.recordWorkoutVolume);
  expect(text()).not.toContain(fr.recordsRule);
  await tap(fr.recordDetails);
  expect(text()).toContain(fr.MAX_WORKOUT_VOLUME);
  expect(text()).toContain(`${fr.previousRecord} 100 kg`);
  expect(text()).toContain(fr.recordsRule);
  expect(text()).not.toContain(fr.provisionalRecords);
  await act(async () =>
    root.root.findByProps({ testID: 'sheet-close' }).props.onPress(),
  );
  expect(text()).not.toContain(fr.recordWorkoutVolume);
  expect(text()).not.toContain(fr.MAX_WORKOUT_VOLUME);
  expect(text()).not.toContain(fr.recordsRule);
});

it('keeps missing history quiet on narrow and wide grids and labels the first benchmarks', async () => {
  const exercise = await services.training.createExercise(exerciseInput);
  const workout = await services.training.start('First');
  await services.training.addExercise(workout.id, exercise.id);
  await mount(<Train />);
  const text = () =>
    root.root
      .findAll((node) => String(node.type) === 'Text')
      .map((node) => renderedText(node))
      .join('\n');
  expect(text()).not.toContain(fr.noPreviousSet);
  const grid = root.root.find(
    (n) =>
      String(n.type) === 'View' &&
      String(n.props.testID).startsWith('set-grid-'),
  );
  await act(async () =>
    grid.props.onLayout({ nativeEvent: { layout: { width: 322 } } }),
  );
  expect(text()).not.toContain(fr.noPreviousSet);
  const emptyHistory = root.root.find(
    (n) =>
      String(n.type) === 'Text' &&
      n.props.accessibilityLabel === fr.noPreviousSet,
  );
  expect(renderedText(emptyHistory)).toBe('—');
  expect(button(`${fr.copyPreviousSet} · 1`)).toBeUndefined();
  await type(`${fr.weight} (kg)`, '20');
  await type(fr.reps, '1');
  await tap(fr.complete);
  await tap('Options de la séance');
  expect(text()).toContain(fr.firstRecord);
  expect(text()).toContain(`${fr.MAX_ESTIMATED_1RM} · 20 kg`);
});

it('flattens nested Cards in RoutineEditor, keeps FolderDragBoard responder on handle only, and hides retry while loading', async () => {
  const exercise = await services.training.createExercise(exerciseInput);
  const routine = await services.routines.create('Flat');
  await services.routines.addExercise(routine.id, exercise.id);
  const folder = await services.routineFolders.create('Upper');
  await mount();
  await tap(fr.organizeFolders);
  const dropRow = root.root.find(
    (node) =>
      String(node.type) === 'View' &&
      node.props.nativeID === `drop-folder-${folder.id}`,
  );
  expect(dropRow.props.onStartShouldSetResponder).toBeUndefined();
  const dragHandle = root.root.find(
    (node) =>
      String(node.type) === 'View' &&
      node.props.nativeID === `drag-folder-${folder.id}`,
  );
  expect(dragHandle.props.onStartShouldSetResponder()).toBe(true);
  await tap(fr.close);
  await tap(fr.editRoutine);
  const cards = root.root.findAllByType(Card);
  expect(cards.length).toBeGreaterThan(0);
  for (const card of cards) {
    const innerCards = card.findAllByType(Card).filter((c) => c !== card);
    expect(innerCards).toHaveLength(0);
  }
  await act(async () => root.unmount());
  const neverDetail = new Promise<never>(() => {});
  vi.spyOn(services.routines, 'detail').mockReturnValueOnce(neverDetail);
  await mount(<RoutineEditor id={routine.id} onClose={() => {}} />);
  expect(button(fr.retry)).toBeUndefined();
  await act(async () => root.unmount());
  const program = await services.programs.create('Pending');
  vi.spyOn(services.programs, 'detail').mockReturnValueOnce(
    new Promise<never>(() => {}),
  );
  await mount(<ProgramEditor id={program.id} onClose={() => {}} />);
  expect(button(fr.retry)).toBeUndefined();
});

it('points to My workouts when the schedule has no saved workout yet', async () => {
  await mount(<ProgramsPage />);
  expect(renderedText(root.root)).toContain(
    tMineral('fr', 'mineral.week.firstHint'),
  );
  await tap(fr.routines);
  expect(native.navigate).toHaveBeenLastCalledWith('/plan');
  expect(await services.programs.list()).toHaveLength(0);
});

it('opens the weekly strength picker on the weekday chosen in the mixed calendar', async () => {
  params = { weekday: '4' };
  await services.routines.create('Dos');
  await mount(<ProgramsPage />);
  expect(renderedText(root.root)).toContain('chaque semaine');
  await tap('Dos');
  expect((await services.programs.week())[0]?.weekdays).toEqual([4]);
});

it('schedules two unlinked workouts in one visit and shows the shared weekday on both cards offline', async () => {
  onlineManager.setOnline(false);
  const back = await services.routines.create('Dos');
  const legs = await services.routines.create('Jambes');
  await mount(<ProgramsPage />);
  const pickDay = async (id: number) => {
    const day = root.root.findByProps({ testID: 'program-day-' + id });
    await tap(day.props.accessibilityLabel);
  };
  await pickDay(5);
  expect(renderedText(root.root)).toContain(
    tMineral('fr', 'mineral.week.newGroup'),
  );
  expect(await services.programs.list()).toHaveLength(0);
  await tap('Dos');
  expect((await services.programs.list()).map((p) => p.name)).toEqual([
    'Ma semaine',
  ]);
  await tap('Jambes');
  await press('sheet-close');
  expect(renderedText(control('program-day-5'))).toContain('Dos');
  expect(renderedText(control('program-day-5'))).toContain('Jambes');
  await pickDay(1);
  await tap('Ma semaine · Dos');
  await press('sheet-close');
  await pickDay(3);
  await tap('Ma semaine · Jambes');
  await press('sheet-close');
  const week = await services.programs.week();
  expect(week.map((e) => [e.routine.name, e.weekdays])).toEqual([
    ['Dos', [1, 5]],
    ['Jambes', [3, 5]],
  ]);
  await act(async () => root.unmount());
  await mount();
  expect(renderedText(control('routine-card-' + back.id))).toContain(
    'Lun · Ven',
  );
  expect(renderedText(control('routine-card-' + legs.id))).toContain(
    'Mer · Ven',
  );
  expect(await services.programs.list()).toHaveLength(1);
});

it('lets the user choose a program before linking an unassigned workout to a weekday', async () => {
  const other = await services.programs.create('Force');
  const selected = await services.programs.create('Mobilité');
  await services.routines.create('Étirements');
  await mount(<ProgramsPage />);
  await tap(
    root.root.findByProps({ testID: 'program-day-2' }).props.accessibilityLabel,
  );
  await tap('Étirements');
  expect(await services.programs.week()).toHaveLength(0);
  await tap(tMineral('fr', 'mineral.week.change'));
  await tap('Étirements');
  await tap('Mobilité');
  expect((await services.programs.detail(other.id)).entries).toHaveLength(0);
  expect(await services.programs.week()).toMatchObject([
    {
      program: { id: selected.id },
      routine: { name: 'Étirements' },
      weekdays: [2],
    },
  ]);
});

it('keeps new workouts in the active program when another program uses the same day', async () => {
  const active = await services.programs.create('Force');
  const other = await services.programs.create('Mobilité');
  const first = await services.programs.addRoutine(
    active.id,
    (await services.routines.create('Dos')).id,
  );
  const hidden = await services.programs.addRoutine(
    other.id,
    (await services.routines.create('Étirements')).id,
  );
  await services.routines.create('Jambes');
  await services.programs.setActiveProgram(active.id);
  await services.programs.assignDay(3, first.id);
  await services.programs.assignDay(3, hidden.id, other.id);
  await mount(<ProgramsPage />);
  await press('program-day-3');
  await tap('Jambes');
  await press('sheet-close');
  const wed = renderedText(control('program-day-3'));
  expect(wed).toContain('Dos');
  expect(wed).toContain('Jambes');
  expect(wed).not.toContain('Étirements');
  await press('program-day-3');
  await press('program-choice-rest');
  expect((await services.programs.week()).map((e) => e.weekdays)).toEqual([
    [],
    [],
  ]);
  expect(
    await services.programs.week(undefined, { programId: other.id }),
  ).toMatchObject([{ item: { id: hidden.id }, weekdays: [3] }]);
});

it('toggles workouts independently, then clears only the edited program’s day offline', async () => {
  onlineManager.setOnline(false);
  const a = await services.programs.create('Force');
  const b = await services.programs.create('Mobilité');
  const push = await services.programs.addRoutine(
    a.id,
    (await services.routines.create('Push')).id,
  );
  const legs = await services.programs.addRoutine(
    b.id,
    (await services.routines.create('Jambes')).id,
  );
  await mount(<ProgramsPage />);
  expect(renderedText(control('program-day-7'))).toContain('Repos');
  await press('program-day-7');
  expect(control('program-choice-rest').props.disabled).toBe(true);
  expect(control('program-choice-' + push.id).props.accessibilityRole).toBe(
    'checkbox',
  );
  await press('program-choice-' + push.id);
  await press('program-choice-' + legs.id);
  expect(
    control('program-choice-' + push.id).props.accessibilityState.checked,
  ).toBe(true);
  expect(
    control('program-choice-' + legs.id).props.accessibilityState.checked,
  ).toBe(true);
  await press('sheet-close');
  expect(renderedText(control('program-day-7'))).toContain('Push');
  expect(renderedText(control('program-day-7'))).toContain('Jambes');
  await press('program-day-7');
  await press('program-choice-' + push.id);
  expect((await services.programs.week()).map((e) => e.weekdays)).toEqual([
    [],
    [7],
  ]);
  await press('sheet-close');
  await tap(fr.openProgram + ' · Force');
  const expanded = () =>
    control('program-week-toggle').props.accessibilityState.expanded;
  expect(expanded()).toBe(false);
  await press('program-week-toggle');
  expect(expanded()).toBe(true);
  for (const focused of [false, true]) {
    isFocused = focused;
    await act(async () =>
      root.update(
        <QueryClientProvider client={client}>
          <ProgramsPage />
        </QueryClientProvider>,
      ),
    );
  }
  expect(expanded()).toBe(false);
  await press('program-week-toggle');
  await press('program-day-7');
  await press('program-choice-' + push.id);
  await press('sheet-close');
  await press('program-day-1');
  await press('program-choice-' + push.id);
  await press('sheet-close');
  await press('program-day-7');
  await press('program-choice-rest');
  await press('sheet-close');
  expect(renderedText(control('program-day-7'))).toContain('Repos');
  await tap(fr.close);
  expect(renderedText(control('program-day-1'))).toContain('Push');
  expect(renderedText(control('program-day-7'))).toContain('Jambes');
  await press('program-day-7');
  await press('program-choice-' + push.id);
  await press('program-choice-rest');
  await press('sheet-close');
  expect(renderedText(control('program-day-7'))).toContain('Repos');
  expect((await services.programs.week()).map((e) => e.weekdays)).toEqual([
    [1],
    [],
  ]);
  expect((await services.training.state()).active).toBeNull();
});

it('keeps set and rest edits local, preserves existing notes and revalidates after removal', async () => {
  const routine = await services.routines.create('Dos');
  const exercise = await services.training.createExercise(exerciseInput);
  const item = await services.routines.addExercise(routine.id, exercise.id);
  await services.routines.updateExercise(item.id, { notes: 'Pause' });
  await mount(<RoutineEditor id={routine.id} onClose={() => {}} />);
  const fetchTraining = vi.spyOn(services.training, 'state');
  const summary = () =>
    renderedText(root.root.findByProps({ testID: 'routine-summary' }));
  expect(
    root.root.findAllByProps({ accessibilityLabel: fr.exerciseNotes }),
  ).toHaveLength(0);
  await press(`exercise-rest-${item.id}`);
  expect(
    root.root.findAllByProps({ accessibilityLabel: fr.restSeconds }),
  ).toHaveLength(0);
  expect(
    root.root.findAllByProps({ testID: 'exercise-rest-save' }),
  ).toHaveLength(0);
  await press('exercise-rest-custom');
  await type(fr.restSeconds, '3601');
  expect(control('exercise-rest-save').props.disabled).toBe(true);
  await type(fr.restSeconds, '75');
  expect(
    (await services.routines.detail(routine.id)).exercises[0]!.item.restSeconds,
  ).toBe(item.restSeconds);
  await press('exercise-rest-save');
  expect(root.root.findAllByProps({ testID: 'sheet-surface' })).toHaveLength(0);
  expect(
    (await services.routines.detail(routine.id)).exercises[0]!.item,
  ).toMatchObject({
    restSeconds: 75,
    notes: 'Pause',
  });
  await type(fr.reps, '12');
  await tap(fr.setOptions + ' · 1');
  await tap(fr.duplicate);
  expect(summary()).toContain('2 séries');
  expect(
    (await services.routines.detail(routine.id)).exercises[0]!.sets[1],
  ).toMatchObject({ reps: 12 });
  await type(fr.reps, 'bad');
  expect(button(fr.close).props.disabled).toBe(true);
  await tap(fr.remove);
  expect(button(fr.close).props.disabled).toBe(false);
  expect(summary()).toContain('1 série');
  expect(fetchTraining).not.toHaveBeenCalled();
  await tap(fr.removeExercise);
  const options = native.alert.mock.calls.at(-1)![2] as {
    style: string;
    onPress?(): void;
  }[];
  await act(async () =>
    options.find((o) => o.style === 'destructive')?.onPress?.(),
  );
  await settle();
  expect((await services.routines.detail(routine.id)).exercises).toHaveLength(
    0,
  );
  expect(button(fr.addExercise)).toBeDefined();
  expect(root.root.findAllByProps({ testID: 'routine-summary' })).toHaveLength(
    0,
  );
});

it('debounces rapid typing by 300ms and flushes immediately on blur in RoutineEditor, RoutineExerciseEditor and ProgramEditor (P2-01)', async () => {
  const routine = await services.routines.create('Upper');
  const exercise = await services.training.createExercise(exerciseInput);
  await services.routines.addExercise(routine.id, exercise.id);
  const program = await services.programs.create('Strength');

  const updateRoutineSpy = vi.spyOn(services.routines, 'update');
  const updateSetSpy = vi.spyOn(services.routines, 'updateSet');
  const updateProgramSpy = vi.spyOn(services.programs, 'update');

  await mount(<RoutineEditor id={routine.id} onClose={() => {}} />);

  const findInput = (label: string) =>
    root.root.findAll(
      (node) =>
        String(node.type) === 'TextInput' &&
        node.props.accessibilityLabel === label,
    )[0]!;

  // Rapid typing into routine name, routine notes, and reps without blur -> 0 immediate writes
  const nameField = findInput(fr.routineName);
  const notesField = findInput(fr.routineNotes);
  const repsField = findInput(fr.reps);

  await act(async () => {
    nameField.props.onChangeText('Upp');
    nameField.props.onChangeText('Upper B');
    notesField.props.onChangeText('Slo');
    notesField.props.onChangeText('Slow eccentric');
    repsField.props.onChangeText('1');
    repsField.props.onChangeText('10');
  });
  expect(updateRoutineSpy).not.toHaveBeenCalled();
  expect(updateSetSpy).not.toHaveBeenCalled();

  // Flush name immediately on blur without waiting 300ms
  await act(async () => {
    nameField.props.onBlur?.();
  });
  await settle();
  expect(updateRoutineSpy).toHaveBeenCalledTimes(1);
  expect(updateRoutineSpy).toHaveBeenCalledWith(routine.id, {
    name: 'Upper B',
  });

  // Remaining debounced routine note & reps flush once after 300ms
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 350));
  });
  await settle();
  expect(updateRoutineSpy).toHaveBeenCalledTimes(2);
  expect(updateRoutineSpy).toHaveBeenLastCalledWith(routine.id, {
    notes: 'Slow eccentric',
  });
  expect(updateSetSpy).toHaveBeenCalledTimes(1);

  // ProgramEditor also debounces rapid typing and flushes on blur
  await act(async () => root.unmount());
  await mount(<ProgramEditor id={program.id} onClose={() => {}} />);
  const programNameField = findInput(fr.programName);
  await act(async () => {
    programNameField.props.onChangeText('Power');
    programNameField.props.onChangeText('Powerbuilding');
  });
  expect(updateProgramSpy).not.toHaveBeenCalled();
  await act(async () => {
    programNameField.props.onBlur?.();
  });
  await settle();
  expect(updateProgramSpy).toHaveBeenCalledTimes(1);
  expect(updateProgramSpy).toHaveBeenCalledWith(program.id, {
    name: 'Powerbuilding',
  });
});
