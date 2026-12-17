import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import {
  QueryClientProvider,
  onlineManager,
  type QueryClient,
} from '@tanstack/react-query';
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import Train from '../app/(tabs)/train';

import { exerciseInput, setup } from './helpers/database';

import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import { fr, en } from '../src/i18n/messages';
import { installExerciseCatalog } from '../src/services/exerciseCatalog';
import { exerciseCatalog } from '../src/features/training/catalog';
import { ExerciseDetails } from '../src/features/training/ExerciseDetails';
import { ExercisePhoto } from '../src/features/training/ExercisePhoto';
import { ExerciseDemo } from '../src/features/training/ExerciseDemo';
import { HistoryWorkout } from '../src/features/history/HistoryWorkout';
import { palettes } from '../src/theme/colors';
import { exerciseDemo } from '../src/features/training/exerciseSearch';
import { exerciseClips } from '../src/data/exerciseClips';
let services: Awaited<ReturnType<typeof setup>>;
let root: ReactTestRenderer | undefined;
let client: QueryClient;
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => services,
}));
vi.mock('../src/features/media/MediaViewer', () => ({
  MediaViewer: () => null,
}));
function createDemoPlayer(source: number) {
  type Listener = (event: { status: string }) => void;
  const listeners = new Set<Listener>();
  return {
    source,
    status: 'readyToPlay',
    muted: false,
    loop: false,
    audioMixingMode: 'auto',
    play: vi.fn(),
    pause: vi.fn(),
    addListener(event: string, callback: Listener) {
      if (event === 'statusChange') listeners.add(callback);
      return { remove: () => listeners.delete(callback) };
    },
    fail() {
      this.status = 'error';
      for (const listener of listeners) listener({ status: this.status });
    },
  };
}
vi.mock('expo-video', () => ({
  VideoView: 'VideoView',
  useVideoPlayer(
    source: number,
    init: (player: ReturnType<typeof createDemoPlayer>) => void,
  ) {
    const [player] = React.useState(() => {
      const instance = createDemoPlayer(source);
      init(instance);
      return instance;
    });
    return player;
  },
}));
vi.mock('expo-router', () => ({ router: { navigate: vi.fn() } }));
vi.mock('react-native', () => ({
  Image: 'Image',
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  FlatList: ({
    data,
    renderItem,
    keyExtractor,
  }: {
    data: unknown[];
    renderItem: (info: { item: unknown; index: number }) => React.ReactNode;
    keyExtractor?: (item: unknown, index: number) => string;
  }) =>
    React.createElement(
      'FlatList',
      null,
      data.map((item, index) =>
        React.createElement(
          React.Fragment,
          { key: keyExtractor ? keyExtractor(item, index) : String(index) },
          renderItem({ item, index }),
        ),
      ),
    ),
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
beforeEach(async () => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  services = await setup();
  client = createLocalQueryClient();
  client.setDefaultOptions({
    queries: { retry: false, networkMode: 'always' },
  });
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg', effort: 'OFF' });
  onlineManager.setOnline(false);
});
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = undefined;
  client.clear();
  services.close();
  onlineManager.setOnline(true);
  vi.restoreAllMocks();
});
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}
async function mount(element = <Train />) {
  await act(async () => {
    root = create(
      <QueryClientProvider client={client}>{element}</QueryClientProvider>,
    );
  });
  await settle();
}
const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);
const button = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label)!;
const field = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label)!;
const text = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');
async function tap(label: string) {
  expect(button(label)?.props.disabled).toBe(false);
  await act(async () => button(label).props.onPress());
  await settle();
}
async function type(label: string, value: string) {
  await act(async () => field(label).props.onChangeText(value));
  await settle();
}
async function openForm() {
  await services.training.start('Create exercise');
  await mount();
  await tap(fr.addExercise);
}

const details = () => root!.root.findByType(ExerciseDetails);
const detailNodes = (type: string) =>
  details().findAll((n) => String(n.type) === type);
const detailLines = () => detailNodes('Text').map(renderedText);
const demoButton = () =>
  details().findByProps({ testID: 'exercise-demo-play' });
async function toggleDemo() {
  await act(async () => demoButton().props.onPress());
}

async function openDemo(name: string) {
  await installExerciseCatalog(services.repo);
  await openForm();
  await type(fr.search, name);
  await tap(`${fr.exerciseDetails} · ${name}`);
  expect(detailNodes('VideoView')).toHaveLength(0);
  expect(demoButton().props.accessibilityLabel).toContain(name);
  await toggleDemo();
  expect(detailNodes('VideoView')).toHaveLength(1);
  return detailNodes('VideoView')[0]!.props.player as ReturnType<
    typeof createDemoPlayer
  >;
}

const originals = [
  ['Dumbbell Bicep Curl', 'Curl biceps aux haltères', 'dumbbell-curl'],
  ['Dumbbell Lateral Raise', 'Élévations latérales haltères', 'lateral-raise'],
  [
    'Standing Dumbbell Press',
    'Développé debout aux haltères',
    'shoulder-press',
  ],
  ['Dumbbell Hammer Curl', 'Curl marteau haltères', 'hammer-curl'],
  ['Alternate Hammer Curl', 'Curl marteau alterné', 'alternating-hammer-curl'],
  [
    'Front Dumbbell Raise',
    'Élévations frontales alternées aux haltères',
    'front-raise',
  ],
  [
    'Standing Dumbbell Reverse Curl',
    'Curl inversé debout aux haltères',
    'reverse-curl',
  ],
  [
    'Standing Palms-In Dumbbell Press',
    'Développé debout aux haltères, prise neutre',
    'neutral-press',
  ],
  ['Zottman Curl', 'Curl Zottman', 'zottman-curl'],
] as const;

it('ships a dedicated Cime clip for every built-in movement and variant', () => {
  expect(exerciseClips.size).toBe(924);
  expect(exerciseClips.size).toBe(exerciseCatalog.length);
  const videos = new Set<number>();
  const studio = new Set<string>(originals.map(([name]) => name));
  for (const [id, { name }] of exerciseCatalog.entries()) {
    const clip = exerciseDemo({ source: 'GYMTRACK', name });
    expect(clip?.provider).toBe('Cime');
    expect(clip?.thumbnail).toBeTruthy();
    expect(clip?.poster).toBeTruthy();
    if (!studio.has(name)) {
      expect(clip?.video).toContain(
        '/orbit_' + String(id).padStart(3, '0') + '.mp4',
      );
    }
    if (clip) videos.add(clip.video);
    expect(exerciseDemo({ source: 'CUSTOM', name })).toBeUndefined();
    expect(exerciseDemo({ source: 'IMPORTED', name })).toBeUndefined();
  }
  expect(videos.size).toBe(exerciseCatalog.length);
  expect(
    exerciseDemo({ source: 'GYMTRACK', name: 'Unknown variant' }),
  ).toBeUndefined();
});

it('preserves one selection, one favorite and one 3D demo when switching machine brands offline', async () => {
  await installExerciseCatalog(services.repo);
  await openForm();
  await tap('Marques');
  await tap('gym80');
  await type(fr.search, 'belt squat');
  expect(text()).toContain('4360 · Pure Kraft Belt Squat');
  const name = 'Squat à la ceinture';
  await tap(fr.addExerciseFavorite + ' · ' + name);
  await tap(fr.selectMultipleExercises);
  await tap(fr.selectExercise + ' · ' + name);
  await tap('Hammer Strength');
  expect(text()).toContain('Plate Loaded Belt Squat');
  expect(button(fr.removeExerciseFavorite + ' · ' + name)).toBeDefined();
  expect(
    button(fr.selectExercise + ' · ' + name).props.accessibilityState.selected,
  ).toBe(true);
  await tap(fr.selectMultipleExercises);
  await tap('Technogym');
  await tap(fr.exerciseDetails + ' · ' + name);
  expect(text()).toContain('Technogym · Pure Strength Belt Squat');
  expect(detailLines().at(-1)).toContain('ceinture');
  await toggleDemo();
  expect(detailNodes('VideoView')).toHaveLength(1);
  const add = detailNodes('Pressable').find(
    (n) => n.props.accessibilityLabel === fr.addExercise,
  )!;
  await act(async () => add.props.onPress());
  await settle();
  const added = (await services.training.state()).workoutExercises;
  expect(added).toHaveLength(1);
  expect((await services.training.library.state()).favorites).toEqual([
    added[0]!.exerciseId,
  ]);
});

it('keeps one favorite and the same demo across three references for the high row', async () => {
  await installExerciseCatalog(services.repo);
  await openForm();
  const name = 'Tirage haut à la machine à leviers';
  await type(fr.search, 'gym80 high row');
  expect(text()).toContain('4340 · Pure Kraft High Row Dual');
  expect(text()).toContain('4382 · Pure Kraft High Row Dual');
  await tap(fr.addExerciseFavorite + ' · ' + name);
  for (const [query, label, hidden] of [
    ['4382', 'gym80 · 4382', '4340'],
    ['IL HR', 'Hammer Strength · IL-HR', '4382'],
  ] as const) {
    await type(fr.search, query);
    expect(text()).toContain(label);
    expect(text()).not.toContain(hidden);
    expect(button(fr.removeExerciseFavorite + ' · ' + name)).toBeDefined();
    await tap(fr.exerciseDetails + ' · ' + name);
    expect(detailLines().join(' ')).toContain(label);
    await toggleDemo();
    expect(detailNodes('VideoView')[0]!.props.player.source).toBe(
      exerciseClips.get('Leverage High Row')?.video,
    );
    await tap(fr.closeExerciseDetails);
  }
});

it('finds all Cime demos and filters by muscle in the offline library', async () => {
  await installExerciseCatalog(services.repo);
  await openForm();
  await type(fr.search, '3D');
  expect(text()).toContain(exerciseClips.size + ' exercices');
  await type(fr.search, '3D tractions pronation');
  expect(button(`${fr.exerciseDetails} · Tractions pronation`)).toBeDefined();
  await type(fr.search, '3D écarté couché haltères');
  expect(
    button(`${fr.exerciseDetails} · Écarté couché haltères`),
  ).toBeDefined();
  await type(fr.search, 'Cime');
  expect(text()).toContain(exerciseCatalog.length + ' exercices');
  for (const [canonical, name, slug] of originals) {
    await type(fr.search, 'Cime ' + name);
    expect(button(fr.exerciseDetails + ' · ' + name)).toBeDefined();
    const thumbnail = nodes('Image').find(
      (n) => n.props.accessibilityLabel === fr.exerciseThumbnail + ' · ' + name,
    );
    expect(thumbnail?.props.source).toBe(
      exerciseClips.get(canonical)?.thumbnail,
    );
    expect(thumbnail?.props.source).toContain('/' + slug + '-thumb.webp');
  }
  await type(fr.search, 'Cime pectoraux écarté');
  expect(
    button(`${fr.exerciseDetails} · Écarté couché haltères`),
  ).toBeDefined();
  expect(button(`${fr.exerciseDetails} · Tractions pronation`)).toBeUndefined();
});

it.each(originals)(
  'plays the matching Cime animation for %s',
  async (canonical, name, slug) => {
    const player = await openDemo(name);
    expect(exerciseClips.get(canonical)?.poster).toContain(
      '/' + slug + '.webp',
    );
    expect(detailNodes('Image').map((n) => n.props.source)).toEqual([
      exerciseClips.get(canonical)?.poster,
    ]);
    expect(player.source).toContain('/' + slug + '.mp4');
    expect(player).toMatchObject({
      loop: true,
      muted: true,
      audioMixingMode: 'mixWithOthers',
    });
    await act(async () =>
      detailNodes('VideoView')[0]!.props.onFirstFrameRender(),
    );
    expect(detailNodes('Image')).toHaveLength(0);
  },
);

it('keeps the poster until the first frame and the muscle cue outside the video in both themes', async () => {
  const clip = exerciseClips.get('Barbell Bench Press')!;
  await installExerciseCatalog(services.repo);
  const exercise = (await services.repo.list('exercises')).find(
    (e) => e.name === 'Barbell Bench Press',
  )!;
  await mount(<ExerciseDetails exercise={exercise} onClose={() => {}} />);
  const poster = detailNodes('Image')[0]!;
  expect(poster.props.source).toBe(clip.poster);
  expect(detailNodes('VideoView')).toHaveLength(0);
  expect(demoButton().props.accessibilityHint).toBe('Pectoraux · Barre');
  await toggleDemo();
  const video = detailNodes('VideoView')[0]!;
  expect(video.props.contentFit).toBe('contain');
  expect(detailNodes('Image')[0]).toBe(poster);
  const stage = poster.parent!;
  expect(stage.findByProps({ player: video.props.player })).toBe(video);
  expect(renderedText(stage)).toBe('');
  await act(async () => video.props.onFirstFrameRender());
  expect(detailNodes('Image')).toHaveLength(0);
  await act(async () =>
    usePreferences.setState({ theme: 'light', locale: 'en' }),
  );
  expect(renderedText(demoButton())).toBe('Chest · Barbell');
  expect(demoButton().props.accessibilityHint).toBe('Chest · Barbell');
  expect(detailNodes('VideoView')[0]!.props.player).toBe(video.props.player);
  await act(async () =>
    usePreferences.setState({ theme: 'dark', locale: 'fr' }),
  );
});

it('plays the pull-up demo on demand and pauses and resumes the same clip', async () => {
  const player = await openDemo('Tractions pronation');
  expect(player).toMatchObject({
    source: exerciseClips.get('Pull-up')?.video,
    loop: true,
    muted: true,
  });
  expect(player.play).toHaveBeenCalled();
  await toggleDemo();
  expect(player.pause).toHaveBeenCalled();
  player.play.mockClear();
  await toggleDemo();
  expect(detailNodes('VideoView')[0]!.props.player).toBe(player);
  expect(player.play).toHaveBeenCalled();
});

it.each([
  ['Écarté couché haltères', 'Dumbbell Chest Fly'],
  ['Tractions assistées', 'Assisted Pull-up'],
])(
  'retries the same 3D animation after a playback error for %s',
  async (name, canonical) => {
    const clip = exerciseClips.get(canonical)!;
    const player = await openDemo(name);
    expect(player.source).toBe(clip.video);
    await act(async () => player.fail());
    expect(demoButton().props.accessibilityRole).toBe('button');
    const message = 'Lecture impossible. Réessayer';
    expect(demoButton().props.accessibilityLabel).toBe(`${message} · ${name}`);
    expect(renderedText(demoButton())).toContain(message);
    expect(detailNodes('Image').map((n) => n.props.source)).toEqual([
      clip.poster,
    ]);
    await toggleDemo();
    expect(detailNodes('VideoView')).toHaveLength(1);
    const retry = detailNodes('VideoView')[0]!.props.player;
    expect(retry).not.toBe(player);
    expect(retry.source).toBe(clip.video);
    expect(retry.play).toHaveBeenCalled();
    expect(renderedText(demoButton())).not.toContain('Lecture impossible');
  },
);

it('keeps a personal exercise separate from a Cime exercise of the same name', async () => {
  await installExerciseCatalog(services.repo);
  await services.training.createExercise({ ...exerciseInput, name: 'Pull-up' });
  await openForm();
  await type(fr.search, 'Pull-up');
  expect(button(`${fr.exerciseDetails} · Tractions pronation`)).toBeDefined();
  await tap(`${fr.exerciseDetails} · Pull-up`);
  expect(detailLines()).toEqual([
    'Pull-up',
    'Pectoraux · Barre',
    fr.addExercise,
    'Exécution',
    fr.noExerciseInstructions,
  ]);
  expect(
    details().findAllByProps({ testID: 'exercise-demo-play' }),
  ).toHaveLength(0);
  expect(detailNodes('VideoView')).toHaveLength(0);
  expect(detailNodes('Image')).toHaveLength(0);
});

it('finds an exercise by French alias, ends its detail with localized instructions and adds it offline', async () => {
  await installExerciseCatalog(services.repo);
  await openForm();
  await type(fr.search, 'developpe couche');
  await tap(`${fr.exerciseDetails} · Développé couché à la barre`);
  // P0 #2: ExerciseDetails renders inline inside the picker Sheet — never 2 nested Modals
  expect(nodes('Modal')).toHaveLength(1);
  expect(detailLines()).toEqual([
    'Développé couché à la barre',
    'Pectoraux · Barre',
    fr.addExercise,
    'Exécution',
    expect.stringContaining('Allongez-vous sur un banc'),
  ]);
  expect(
    detailNodes('Pressable').map((n) => n.props.accessibilityLabel),
  ).toEqual([
    fr.closeExerciseDetails,
    'Lire la démonstration 3D · Développé couché à la barre',
    fr.addExercise,
  ]);
  await act(async () => usePreferences.setState({ locale: 'en' }));
  expect(demoButton().props.accessibilityLabel).toBe(
    'Play 3D demo · Barbell Bench Press',
  );
  expect(detailLines()).toEqual([
    'Barbell Bench Press',
    'Chest · Barbell',
    en.addExercise,
    'How to perform',
    expect.stringContaining('Lie on a bench'),
  ]);
  await tap(en.closeExerciseDetails);
  expect(nodes('Modal')).toHaveLength(1);
  await tap(`${en.addExercise} · Barbell Bench Press`);
  // Single-mode add auto-closes the Sheet
  expect(nodes('Modal')).toHaveLength(0);
  expect((await services.training.state()).workoutExercises).toHaveLength(1);
  expect((await services.training.state()).sets).toHaveLength(1);
});

it('finds a catalog addition in either language and adds it from its 3D detail offline', async () => {
  await installExerciseCatalog(services.repo);
  await openForm();
  const name = 'Relevé de buste aux trois quarts';
  await type(fr.search, '3/4 sit-up');
  expect(button(`${fr.exerciseDetails} · ${name}`)).toBeDefined();
  await type(fr.search, 'quarts releve');
  await tap(`${fr.exerciseDetails} · ${name}`);
  expect(detailLines().at(-1)).toContain('trois quarts du mouvement');
  expect(detailNodes('Image').map((n) => n.props.source)).toEqual([
    exerciseClips.get('3/4 Sit-Up')?.poster,
  ]);
  await toggleDemo();
  expect(detailNodes('VideoView')[0]!.props.player.source).toBe(
    exerciseClips.get('3/4 Sit-Up')?.video,
  );
  const add = detailNodes('Pressable').find(
    (n) => n.props.accessibilityLabel === fr.addExercise,
  )!;
  await act(async () => add.props.onPress());
  await settle();
  const state = await services.training.state();
  expect(state.workoutExercises).toHaveLength(1);
  expect(state.workoutExercises[0]?.exerciseId).toBe(
    state.exercises.find((e) => e.name === '3/4 Sit-Up')?.id,
  );
  expect(nodes('Modal')).toHaveLength(0);
  expect(nodes('VideoView')).toHaveLength(0);
});

it('validates and stores custom aliases, clears the draft and excludes catalog entries from Custom', async () => {
  await installExerciseCatalog(services.repo);
  await openForm();
  await tap('Nouvel exercice');
  await type(fr.exerciseName, 'Personal press');
  await type(fr.muscle, 'chest');
  await type(fr.equipment, 'barbell');
  await type(fr.exerciseAliases, 'x'.repeat(121));
  expect(button(fr.createExercise).props.disabled).toBe(true);
  expect(await services.repo.list('exercises')).toHaveLength(
    exerciseCatalog.length,
  );
  await type(
    fr.exerciseAliases,
    'Développé maison; developpe maison; PERSONAL PRESS',
  );
  await tap(fr.createExercise);
  expect(nodes('Modal')).toHaveLength(1);
  expect(detailLines()).toEqual([
    'Personal press',
    'Pectoraux · Barre',
    'Exécution',
    fr.noExerciseInstructions,
  ]);
  await tap(fr.closeExerciseDetails);
  expect(field(fr.exerciseAliases).props.value).toBe('');
  const custom = (await services.repo.list('exercises')).find(
    (e) => e.name === 'Personal press',
  )!;
  expect(custom).toMatchObject({
    aliases: ['Développé maison'],
    source: 'CUSTOM',
  });
  await tap(fr.library);
  await type(fr.search, 'developpe');
  await tap(fr.exerciseFilters);
  await tap(fr.filterCustom);
  expect(button(`${fr.addExercise} · Personal press`)).toBeDefined();
  expect(
    button(`${fr.addExercise} · Développé couché à la barre`),
  ).toBeUndefined();
});

it('uses dark theme tokens in ExercisePhoto/ExerciseDemo, respects Light mode in Train, hides empty media card in HistoryWorkout, and filters ExerciseLibrary by onboarding availableEquipment (P2-07)', async () => {
  await installExerciseCatalog(services.repo);
  await services.authSync.updateUserProfile({
    availableEquipment: ['barbell'],
  });

  // 1. ExercisePhoto & ExerciseDemo use active Dark theme tokens (zero #e4edff / #e4ecff flash)
  const bench = (await services.repo.list('exercises')).find(
    (e) => e.name === 'Barbell Bench Press',
  )!;
  const clip = exerciseClips.get('Barbell Bench Press')!;
  usePreferences.setState({ theme: 'dark', locale: 'fr' });
  await mount(
    <>
      <ExercisePhoto exercise={bench} />
      <ExerciseDemo
        clip={clip}
        name="Développé couché"
        caption="Pectoraux · Barre"
      />
    </>,
  );
  const photoView = nodes('View').find(
    (n) =>
      Array.isArray(n.props.style) &&
      n.props.style.some(
        (entry: Record<string, unknown> | null) =>
          entry && entry.backgroundColor === palettes.dark.soft,
      ),
  );
  expect(photoView).toBeDefined();
  const demoFrame = root!.root.findByProps({ testID: 'exercise-demo-play' });
  const demoStyles = Array.isArray(demoFrame.props.style)
    ? Object.assign({}, ...demoFrame.props.style)
    : demoFrame.props.style;
  expect(demoStyles.backgroundColor).toBe(palettes.dark.raised);

  // 2. Train active workout respects user's Light theme (no forced dark override)
  await act(async () => {
    usePreferences.setState({ theme: 'light', locale: 'fr' });
  });
  const workout = await services.training.start('Light Mode Session');
  await mount(<Train />);
  const lightRoots = [...nodes('SafeAreaView'), ...nodes('View')].filter(
    (n) => {
      const st = Array.isArray(n.props.style)
        ? Object.assign({}, ...n.props.style.filter(Boolean))
        : n.props.style;
      return (
        st?.backgroundColor === palettes.light.background ||
        st?.backgroundColor === palettes.light.surface
      );
    },
  );
  expect(lightRoots.length).toBeGreaterThan(0);

  // 3. ExerciseLibrary exposes 1-tap "Mon matériel" filter consuming onboarding availableEquipment
  await tap(fr.addExercise);
  const myEquipmentBtn = root!.root.findByProps({
    testID: 'exercise-filter-my-equipment',
  });
  expect(myEquipmentBtn.props.accessibilityLabel).toBe('Mon matériel');
  await type(fr.search, 'curl');
  expect(
    button(`${fr.exerciseDetails} · Curl biceps aux haltères`),
  ).toBeDefined();
  await act(async () => myEquipmentBtn.props.onPress());
  await settle();
  // Dumbbell curl is filtered out when "Mon matériel" only contains barbell
  expect(
    button(`${fr.exerciseDetails} · Curl biceps aux haltères`),
  ).toBeUndefined();

  // 4. HistoryWorkout hides the empty "Aucun média" card when no media is attached
  await services.training.finish(workout.id);
  const state = await services.training.state();
  const finished = state.history.find((w) => w.id === workout.id)!;
  await mount(
    <HistoryWorkout
      workout={finished}
      data={state}
      expanded
      onToggle={() => {}}
    />,
  );
  expect(text()).not.toContain(fr.noWorkoutMedia);
  expect(
    root!.root.findByProps({
      testID: `workout-media-add-discreet-${finished.id}`,
    }),
  ).toBeDefined();
});
