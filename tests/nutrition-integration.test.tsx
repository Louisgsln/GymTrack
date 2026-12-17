import { renderedText } from './helpers/renderedText';
import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import {
  BoundDiaryView,
  type BoundDiaryViewProps,
  computeDiaryEntryEditPreview,
  computeProposalIngredientDraft,
  parseEntryVolumeMl,
  type NutritionSectionTab,
} from '../src/features/nutrition/ConnectedDiaryView';
import { createAiSmartHealthServices } from '../src/services/aiSmartHealth';
import { applyOnboarding } from '../src/services/applyOnboarding';
import { buildEnergyGoalPreviewFromProfile } from '../src/features/onboarding/model';
import { fr } from '../src/i18n/messages';
import { mealsRecipesFr } from '../src/i18n/mealsRecipes';
import { nutritionCoreFr, tNutrition } from '../src/i18n/nutritionCore';
import { smartLoggingFr } from '../src/i18n/smartLogging';
import { usePreferences } from '../src/store/preferences';
import { setup } from './helpers/database';

vi.mock('react-native', async () => ({
  ...(await import('./helpers/nativeSwipe')),
  BackHandler: {
    addEventListener: backListener,
  },
  Text: 'Text',
  ActivityIndicator: 'ActivityIndicator',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_DIARY_VIEW');
  },
}));

let root: ReactTestRenderer | undefined;
const backListener = vi.hoisted(() => vi.fn(() => ({ remove: vi.fn() })));

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  usePreferences.setState({ locale: 'fr' });
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findField = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const selectedDate = () =>
  root!.root.findByProps({ testID: 'diary-selected-date' });

async function flush(turns = 6) {
  for (let i = 0; i < turns; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  label: string,
) {
  for (let i = 0; i < 40; i++) {
    if (await predicate()) return;
    await flush(1);
  }
  throw new Error(
    `Timed out waiting for: ${label}\nVisible text:\n${allText()}`,
  );
}

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
  await flush(3);
}

async function openMeal(label: string) {
  await waitFor(
    () => findButton(label)?.props.disabled === false,
    `meal loaded: ${label}`,
  );
  expect(findButton(label)?.props.accessibilityState.expanded).toBe(false);
  await tap(label);
}

async function typeText(label: string, value: string) {
  const input = findField(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
  await flush(2);
}

async function mountSection(
  {
    nutritionCore,
    nutritionAdvanced,
    aiSmartHealth,
  }: Pick<
    BoundDiaryViewProps,
    'nutritionCore' | 'nutritionAdvanced' | 'aiSmartHealth'
  >,
  initialSection: NutritionSectionTab,
  pickMealPhoto?: BoundDiaryViewProps['pickMealPhoto'],
) {
  const client = createLocalQueryClient();
  await act(async () => {
    root?.unmount();
    root = create(
      <QueryClientProvider client={client}>
        <BoundDiaryView
          nutritionCore={nutritionCore}
          nutritionAdvanced={nutritionAdvanced}
          aiSmartHealth={aiSmartHealth}
          initialSection={initialSection}
          initialDate="2026-09-05"
          todayDate="2026-09-05"
          searchDebounceMs={0}
          pickMealPhoto={pickMealPhoto}
        />
      </QueryClientProvider>,
    );
  });
  await waitFor(
    () => root!.root.findAllByProps({ testID: 'diary-screen' }).length > 0,
    `${initialSection} loaded`,
  );
  return client;
}

describe('Nutrition Core end-to-end offline integration', () => {
  it('only captures the Android back button while the diary tab is visible', async () => {
    const s = await setup();
    const client = createLocalQueryClient();
    const tree = (isFocused: boolean) => (
      <QueryClientProvider client={client}>
        <BoundDiaryView
          nutritionCore={s.nutritionCore}
          nutritionAdvanced={s.nutritionAdvanced}
          initialSection="MEALS_RECIPES"
          isFocused={isFocused}
        />
      </QueryClientProvider>
    );
    try {
      backListener.mockClear();
      await act(async () => {
        root = create(tree(false));
      });
      expect(backListener).not.toHaveBeenCalled();
      await act(async () => {
        root!.update(tree(true));
      });
      expect(backListener).toHaveBeenCalledOnce();
      const listener = backListener.mock.results[0]!.value;
      await act(async () => {
        root!.update(tree(false));
      });
      expect(listener.remove).toHaveBeenCalledOnce();
    } finally {
      await act(async () => root?.unmount());
      root = undefined;
      client.clear();
      s.close();
    }
  });
  it('only expands a query deliberately and ignores a late reply after the next keystrokes', async () => {
    const s = await setup();
    try {
      await s.nutritionCore.ensureDefaultMealSlots('fr');
      const localSearch = s.nutritionCore.searchFoods;
      const oldPage = await localSearch({
        query: 'skyr danone',
        country: 'fr',
        includeRemote: false,
      });
      let finish!: (value: typeof oldPage) => void;
      const delayed = new Promise<typeof oldPage>((resolve) => {
        finish = resolve;
      });
      const search = vi
        .spyOn(s.nutritionCore, 'searchFoods')
        .mockImplementation((params) =>
          params.includeRemote
            ? delayed
            : localSearch({ ...params, isOnline: () => true }),
        );
      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              initialAction="search"
              searchDebounceMs={0}
              includeRemoteSearch
            />
          </QueryClientProvider>,
        );
      });
      const field = nutritionCoreFr['nutrition.search.placeholder'];
      await waitFor(() => !!findField(field), 'search field');
      await typeText(field, 'skyr danone');
      await waitFor(
        () => allText().includes('Danone'),
        'local branded results',
      );
      expect(search.mock.calls.every(([call]) => !call.includeRemote)).toBe(
        true,
      );
      await tap('Rechercher en ligne');
      const remote = search.mock.calls.find(
        ([call]) => call.includeRemote,
      )?.[0];
      expect(remote).toMatchObject({
        query: 'skyr danone',
        country: 'fr',
        language: 'fr',
      });
      expect(allText()).toContain('Danone');
      await typeText(field, 'Noisettes');
      await waitFor(
        () => allText().toLowerCase().includes('noisette'),
        'later search',
      );
      expect(remote?.signal?.aborted).toBe(true);
      await act(async () => {
        finish(oldPage);
        await delayed;
      });
      expect(findField(field)?.props.value).toBe('Noisettes');
      expect(allText().toLowerCase()).toContain('noisette');
      expect(allText()).not.toContain('Skyr nature');
    } finally {
      s.close();
    }
  });

  it('ignores a legacy Compact preference and keeps a branded favorite in Essential after reopening', async () => {
    const s = await setup();
    try {
      await s.db.run(
        "INSERT INTO local_settings(key,value) VALUES ('food_layout','compact')",
      );
      const [meal] = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const add = `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${meal!.label}`;
      await mountSection(s, 'DIARY');
      await tap(add);
      expect(findButton('Affichage')).toBeUndefined();
      await typeText(
        nutritionCoreFr['nutrition.search.placeholder'],
        'skyr Danone',
      );
      await waitFor(
        () => allText().includes('Danone'),
        'branded offline results',
      );
      const favorite = nodes('Pressable').find((n) =>
        String(n.props.accessibilityLabel).startsWith(
          nutritionCoreFr['nutrition.details.favoriteAdd'],
        ),
      );
      expect(favorite).toBeDefined();
      await act(async () => {
        await favorite!.props.onPress();
      });
      await flush();
      await mountSection(s, 'DIARY');
      await tap(add);
      await tap(nutritionCoreFr['nutrition.search.tab.FAVORITES']);
      expect(allText()).toContain('Danone');
      expect(findButton('Affichage')).toBeUndefined();
      expect(
        root!.root.findAllByProps({ testID: 'food-row-list' }),
      ).toHaveLength(1);
      expect(
        (await s.nutritionCore.getDayDiary('2026-09-05')).dayTotals.entryCount,
      ).toBe(0);
    } finally {
      s.close();
    }
  });

  it('persists the selected volume for custom milk portions instead of the default glass', async () => {
    const s = await setup();
    try {
      const [meal] = await s.nutritionCore.ensureDefaultMealSlots('fr');
      await mountSection(s, 'DIARY');
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${meal!.label}`,
      );
      await typeText(
        nutritionCoreFr['nutrition.search.placeholder'],
        'lait entier',
      );
      await waitFor(() => Boolean(findButton('Lait entier')), 'whole milk');
      await tap('Lait entier');
      await tap(
        tNutrition('fr', 'nutrition.details.customOption', { unit: 'ml' }),
      );
      await typeText(
        tNutrition('fr', 'nutrition.details.customAmount', { unit: 'ml' }),
        '150',
      );
      await typeText(nutritionCoreFr['nutrition.details.quantity'], '2');
      expect(allText()).toContain('183 kcal');
      await tap(nutritionCoreFr['nutrition.details.log']);
      await waitFor(
        () => Boolean(findButton(nutritionCoreFr['nutrition.diary.nextWeek'])),
        'custom volume logged',
      );
      const day = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(day.entriesBySlot[meal!.id]).toHaveLength(1);
      expect(day.entriesBySlot[meal!.id]?.[0]).toMatchObject({
        grams: null,
        servingDescription: '300 ml',
        nutrients: { energy_kcal: { value: 183, unit: 'kcal' } },
      });
    } finally {
      s.close();
    }
  });

  it('creates a meal slot in the diary while keeping legacy notes private and intact', async () => {
    const s = await setup();
    try {
      const [breakfast] = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const diaryDate = '2026-09-05';
      const dailyNote = await s.nutritionCore.saveFoodNote({
        diaryDate,
        content: 'Confidentiel du jour',
      });
      const mealNote = await s.nutritionCore.saveFoodNote({
        diaryDate,
        mealSlotId: breakfast!.id,
        content: 'Confidentiel du repas',
      });

      await mountSection(s, 'DIARY');
      expect(
        findButton(nutritionCoreFr['nutrition.diary.openGoals']),
      ).toBeDefined();
      expect(allText()).not.toContain('Note privée du jour');
      expect(allText()).not.toContain(dailyNote.content);
      expect(allText()).not.toContain(mealNote.content);

      await tap('Ajouter un repas');
      await typeText(
        nutritionCoreFr['nutrition.diary.newSlotLabel'],
        'Après séance',
      );
      await tap(nutritionCoreFr['nutrition.diary.createSlot']);
      await waitFor(
        () =>
          Boolean(
            findButton(
              `${nutritionCoreFr['nutrition.diary.slotAddFood']} · Après séance`,
            ),
          ),
        'custom meal is available for logging',
      );
      const diary = await s.nutritionCore.getDayDiary(diaryDate);
      expect(diary.slots.at(-1)?.label).toBe('Après séance');
      expect(diary.notes).toEqual(
        expect.arrayContaining([dailyNote, mealNote]),
      );
    } finally {
      s.close();
    }
  });

  it('shows four empty default meals on a new profile across days and weeks', async () => {
    const s = await setup();
    try {
      expect(await s.repo.list('meal_slots')).toEqual([]);
      await mountSection(s, 'DIARY');
      const slots = await s.nutritionCore.listMealSlots();
      expect(slots).toHaveLength(4);
      expect(slots.every((slot) => slot.isDefault)).toBe(true);
      const meals = ['Petit-déjeuner', 'Déjeuner', 'Dîner', 'Collations'];
      const addFood = nutritionCoreFr['nutrition.diary.slotAddFood'];
      const checkDay = async (date: string) => {
        await waitFor(
          () => Boolean(findButton(`${addFood} · Petit-déjeuner`)),
          `meal list on ${date}`,
        );
        expect(findButton(date)?.props.accessibilityState.selected).toBe(true);
        const rows = nodes('View').filter((node) =>
          node.props.testID?.startsWith('diary-meal-'),
        );
        expect(rows.map((node) => node.props.testID)).toEqual(
          slots.map((slot) => 'diary-meal-' + slot.id),
        );
        for (const meal of meals) {
          expect(findButton(`${addFood} · ${meal}`)?.props.disabled).toBe(
            false,
          );
        }
      };

      await checkDay('2026-09-05');
      await tap('2026-09-06');
      await checkDay('2026-09-06');
      await tap(nutritionCoreFr['nutrition.diary.nextWeek']);
      await checkDay('2026-09-13');
      expect(await s.repo.list('food_diary_entries')).toEqual([]);
    } finally {
      s.close();
    }
  });

  it('switches days in the current week with one read and no loading gap', async () => {
    const s = await setup();
    try {
      const core = s.nutritionCore;
      await core.ensureDefaultMealSlots('fr');
      const snack = await core.createMealSlot({
        label: 'Goûter',
        diaryDate: '2026-09-03',
      });
      await core.deleteMealSlot(snack.id, {
        diaryDate: '2026-09-04',
        entryIds: [],
      });
      const read = vi.spyOn(core, 'getDiaryWeek');
      const readGoals = vi.spyOn(s.nutritionAdvanced, 'resolveDiaryWeekGoals');
      await mountSection(s, 'DIARY');
      const calendar = selectedDate();
      for (const date of ['2026-09-02', '2026-09-03']) {
        const day = findButton(date)!;
        await act(async () => day.props.onPressIn());
        expect(day.props.accessibilityState.selected).toBe(false);
        await act(async () => day.props.onPress());
        expect(selectedDate()).toBe(calendar);
        expect(findButton(date)?.props.accessibilityState.selected).toBe(true);
        expect(findButton('Ajouter un repas')).toBeDefined();
        expect(allText().includes(snack.label)).toBe(date === '2026-09-03');
      }
      expect(read).toHaveBeenCalledExactlyOnceWith('2026-08-31');
      expect(readGoals).toHaveBeenCalledOnce();
    } finally {
      s.close();
    }
  });

  it('keeps the calendar usable when week reads finish out of order', async () => {
    const s = await setup();
    try {
      const core = s.nutritionCore;
      await core.ensureDefaultMealSlots('fr');
      const firstWeek = '2026-08-24';
      const lastWeek = '2026-09-07';
      const snack = await core.createMealSlot({
        label: 'Goûter',
        diaryDate: lastWeek,
      });
      const load = core.getDiaryWeek;
      type Week = Awaited<ReturnType<typeof load>>;
      const first = Promise.withResolvers<Week>();
      const last = Promise.withResolvers<Week>();
      const read = vi.spyOn(core, 'getDiaryWeek').mockImplementation((week) => {
        if (week === firstWeek) return first.promise;
        if (week === lastWeek) return last.promise;
        return load(week);
      });
      const previous = nutritionCoreFr['nutrition.diary.prevWeek'];
      const next = nutritionCoreFr['nutrition.diary.nextWeek'];
      await mountSection(s, 'DIARY');
      const calendar = selectedDate();
      await tap('2026-08-31');
      // Touch starts an uncached read without changing the day until release.
      await act(async () => findButton(previous)!.props.onPressIn());
      expect(read).toHaveBeenCalledWith(firstWeek);
      expect(findButton('2026-08-31')?.props.accessibilityState.selected).toBe(
        true,
      );
      expect(findButton('Ajouter un repas')).toBeDefined();
      await tap(previous);
      expect(read).toHaveBeenCalledTimes(2);
      expect(findButton(firstWeek)?.props.accessibilityState.selected).toBe(
        true,
      );
      expect(selectedDate()).toBe(calendar);
      expect(findButton('Ajouter un repas')).toBeUndefined();

      // Cross back through the cached week, then select another without prefetch.
      await tap(next);
      expect(findButton('2026-08-31')?.props.accessibilityState.selected).toBe(
        true,
      );
      await tap('2026-09-06');
      await tap(next);
      expect(read.mock.calls.map(([week]) => week)).toEqual([
        '2026-08-31',
        firstWeek,
        lastWeek,
      ]);
      expect(selectedDate()).toBe(calendar);
      expect(findButton('2026-09-13')?.props.accessibilityState.selected).toBe(
        true,
      );
      expect(findButton('Ajouter un repas')).toBeUndefined();

      await act(async () => last.resolve(await load(lastWeek)));
      await waitFor(
        () => allText().includes(snack.label),
        'last selected meals',
      );
      await act(async () => first.resolve(await load(firstWeek)));
      await flush();
      expect(selectedDate()).toBe(calendar);
      expect(findButton('2026-09-13')?.props.accessibilityState.selected).toBe(
        true,
      );
      expect(allText()).toContain(snack.label);
    } finally {
      s.close();
    }
  });

  it('retries a failed week without replacing the calendar or losing the selected date', async () => {
    const s = await setup();
    try {
      const core = s.nutritionCore;
      await core.ensureDefaultMealSlots('fr');
      const date = '2026-09-12';
      const client = await mountSection(s, 'DIARY');
      client.setQueryDefaults(['nutrition', 'day'], { retry: false });
      const calendar = selectedDate();
      const read = vi
        .spyOn(core, 'getDiaryWeek')
        .mockRejectedValueOnce(new Error('Read failed'));
      await tap(nutritionCoreFr['nutrition.diary.nextWeek']);
      await waitFor(() => !!findButton(fr.retry), 'retry day');
      expect(selectedDate()).toBe(calendar);
      expect(findButton(date)?.props.accessibilityState.selected).toBe(true);
      await tap(fr.retry);
      await waitFor(
        () => !findButton(fr.retry) && !!findButton('Ajouter un repas'),
        'retried day',
      );
      expect(
        read.mock.calls.filter(([week]) => week === '2026-09-07'),
      ).toHaveLength(2);
      expect(selectedDate()).toBe(calendar);
      expect(findButton(date)?.props.accessibilityState.selected).toBe(true);
    } finally {
      s.close();
    }
  });

  it('brings default meals back tomorrow and keeps custom meals only between adding and removing them', async () => {
    const s = await setup();
    try {
      const [breakfast] = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const custom = 'Après séance';
      const hasMeal = (label: string) =>
        Boolean(
          findButton(
            `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${label}`,
          ),
        );
      const checkDay = async (
        date: string,
        defaultVisible: boolean,
        customVisible: boolean,
      ) => {
        await waitFor(
          () =>
            findButton(date)?.props.accessibilityState.selected &&
            hasMeal(breakfast!.label) === defaultVisible &&
            hasMeal(custom) === customVisible,
          `${date} breakfast: ${defaultVisible}, custom: ${customVisible}`,
        );
      };

      await mountSection(s, 'DIARY');
      await tap('2026-09-04');
      await checkDay('2026-09-04', true, false);
      await tap(`Options · ${breakfast!.label}`);
      await tap('Supprimer pour ce jour');
      await checkDay('2026-09-04', false, false);
      await tap('Ajouter un repas');
      await typeText(nutritionCoreFr['nutrition.diary.newSlotLabel'], custom);
      await tap(nutritionCoreFr['nutrition.diary.createSlot']);
      await checkDay('2026-09-04', false, true);
      await tap('2026-09-03');
      await checkDay('2026-09-03', true, false);
      await tap('2026-09-04');
      await checkDay('2026-09-04', false, true);
      await tap('2026-09-05');
      await checkDay('2026-09-05', true, true);
      await tap(`Options · ${custom}`);
      await tap('Supprimer dès ce jour');
      await checkDay('2026-09-05', true, false);
      await tap('2026-09-06');
      await checkDay('2026-09-06', true, false);
      await tap('2026-09-04');
      await checkDay('2026-09-04', false, true);
    } finally {
      s.close();
    }
  });

  it('saves an accessible meal move and refreshes the diary across dates', async () => {
    const s = await setup();
    try {
      const [first, second, ...rest] =
        await s.nutritionCore.ensureDefaultMealSlots('fr');
      const fromTomorrow = await s.nutritionCore.createMealSlot({
        label: 'Goûter',
        diaryDate: '2026-09-06',
      });
      const order = () =>
        nodes('View')
          .filter((node) => node.props.testID?.startsWith('diary-meal-'))
          .map((node) => node.props.testID.slice('diary-meal-'.length));
      const expected = [second!, first!, ...rest].map((slot) => slot.id);
      await mountSection(s, 'DIARY');
      await tap(nutritionCoreFr['nutrition.diary.organizeMeals']);
      const handle = root!.root.findByProps({
        testID: 'meal-drag-' + second!.id,
      });
      await act(async () =>
        handle.props.onAccessibilityAction({
          nativeEvent: { actionName: 'decrement' },
        }),
      );
      expect(order()[0]).toBe(first!.id);
      await tap(nutritionCoreFr['nutrition.diary.saveOrder']);
      await waitFor(
        () => order()[0] === second!.id,
        'saved order on current day',
      );
      expect(order()).toEqual(expected);
      await tap('2026-09-04');
      await waitFor(
        () => order().length === expected.length,
        'previous day loaded',
      );
      expect(order()).toEqual(expected);
      await tap('2026-09-06');
      await waitFor(
        () => order().includes(fromTomorrow.id),
        'future meal loaded',
      );
      expect(order()).toEqual([...expected, fromTomorrow.id]);
    } finally {
      s.close();
    }
  });

  it('deletes a meal on a full left swipe and only removes foods for the selected date, even after restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-meal-delete-'));
    const dbPath = join(dir, 'nutrition.db');
    const ownerId = randomUUID();
    let s = await setup(dbPath, ownerId);
    try {
      const [breakfast, ...others] =
        await s.nutritionCore.ensureDefaultMealSlots('fr');
      const today = '2026-09-05';
      const diaryDate = '2026-09-04';
      const almonds = {
        mealSlotId: breakfast!.id,
        label: 'Amandes nature',
        calories: 174,
        protein: 6.4,
        carbs: 6.5,
        fat: 15,
      };
      const todayFood = await s.nutritionCore.quickAddNutrition({
        ...almonds,
        diaryDate: today,
      });
      const todayBefore = await s.nutritionCore.getDayDiary(today);
      await s.nutritionCore.quickAddNutrition({ ...almonds, diaryDate });
      await s.nutritionCore.quickAddNutrition({
        diaryDate,
        mealSlotId: breakfast!.id,
        label: 'Avocat',
        calories: 120,
        protein: 1.5,
        carbs: 6.4,
        fat: 11,
      });
      const lunch = await s.nutritionCore.quickAddNutrition({
        diaryDate,
        mealSlotId: others[0]!.id,
        label: 'Poulet grillé',
        calories: 165,
        protein: 31,
        carbs: 0,
        fat: 3.6,
      });
      const before = await s.nutritionCore.getDayDiary(diaryDate);
      expect(before.dayTotals.calories).toBe(459);
      await mountSection(s, 'DIARY');
      await tap(
        `${diaryDate} · ${nutritionCoreFr['nutrition.diary.dayHasEntries']}`,
      );
      await openMeal(breakfast!.label);
      await openMeal(others[0]!.label);
      await waitFor(() => allText().includes('Avocat'), 'previous day loaded');
      const meal = root!.root.findByProps({
        testID: 'meal-toggle-' + breakfast!.id,
      });
      expect(meal.props.accessibilityActions).toContainEqual(
        expect.objectContaining({ name: 'delete' }),
      );
      const swipe = async (dx: number) => {
        const { props } = root!.root.findByProps({
          testID: 'meal-swipe-' + breakfast!.id,
        });
        const gesture = { dx, dy: 0, vx: 0, vy: 0, numberActiveTouches: 1 };
        expect(props.onMoveShouldSetPanResponderCapture({}, gesture)).toBe(
          true,
        );
        await act(async () => {
          props.onPanResponderGrant({}, gesture);
          props.onPanResponderMove({}, gesture);
        });
        expect(await s.nutritionCore.getDayDiary(diaryDate)).toEqual(before);
        await act(async () => {
          props.onPanResponderRelease({}, gesture);
        });
        expect(nodes('Modal')).toHaveLength(0);
      };
      const deleteVisible = () =>
        nodes('Pressable').some(
          (node) =>
            node.props.testID === 'meal-delete-' + breakfast!.id &&
            !node.props.disabled,
        );
      await swipe(-75);
      expect(deleteVisible()).toBe(true);
      await swipe(75);
      expect(deleteVisible()).toBe(false);
      expect(await s.nutritionCore.getDayDiary(diaryDate)).toEqual(before);
      await swipe(-275);
      await waitFor(
        () => !allText().includes('Avocat') && allText().includes(lunch.name),
        'only lunch remains on the selected day',
      );
      expect(
        root!.root.findAllByProps({ testID: 'diary-meal-' + breakfast!.id }),
      ).toHaveLength(0);
      expect(allText()).not.toContain(almonds.label);
      expect(allText()).not.toContain('Aliments sans repas');
      expect(findButton('Déjeuner')?.props.accessibilityValue.text).toBe(
        '165 kcal',
      );
      const after = await s.nutritionCore.getDayDiary(diaryDate);
      expect(after.unassignedEntries).toEqual([]);
      expect(after.entriesBySlot[others[0]!.id]).toEqual([lunch]);
      expect(after.dayTotals).toEqual(before.slotTotals[others[0]!.id]);

      await act(async () => root!.unmount());
      root = undefined;
      s.close();
      s = await setup(dbPath, ownerId);
      const defaults = await s.nutritionCore.ensureDefaultMealSlots('fr');
      expect(defaults.map((slot) => slot.id)).toEqual([
        breakfast!.id,
        ...others.map((slot) => slot.id),
      ]);
      expect(await s.nutritionCore.getDayDiary(diaryDate)).toEqual(after);
      const todayAfter = await s.nutritionCore.getDayDiary(today);
      expect(todayAfter.unassignedEntries).toEqual([]);
      expect(todayAfter.entriesBySlot[breakfast!.id]).toEqual([todayFood]);
      expect(todayAfter.dayTotals).toEqual(todayBefore.dayTotals);
      await mountSection(s, 'DIARY');
      expect(allText()).not.toContain('Aliments sans repas');
      await openMeal(breakfast!.label);
      expect(allText()).toContain(todayFood.name);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('only copies yesterday, silently skipping older meals without refreshing the week', async () => {
    const s = await setup();
    try {
      const core = s.nutritionCore;
      const [, lunch] = await core.ensureDefaultMealSlots('fr');
      await core.quickAddNutrition({
        diaryDate: '2026-09-03',
        mealSlotId: lunch!.id,
        label: 'Poulet grillé',
        calories: 165,
        protein: 31,
        carbs: 0,
        fat: 3.6,
      });
      await mountSection(s, 'DIARY');
      const readWeek = vi.spyOn(core, 'getDiaryWeek');
      const before = allText();
      await tap('Copier hier · Déjeuner');
      expect((await core.getDayDiary('2026-09-05')).dayTotals.entryCount).toBe(
        0,
      );
      expect(allText()).toBe(before);
      expect(readWeek).not.toHaveBeenCalled();

      await tap('2026-09-04');
      await tap('Copier hier · Déjeuner');
      await openMeal('Déjeuner');
      expect(allText()).toContain('Poulet grillé');
      expect((await core.getDayDiary('2026-09-04')).dayTotals.entryCount).toBe(
        1,
      );
    } finally {
      s.close();
    }
  });

  it('wires DiaryView to real SQLite v9 services offline across search, log, copy yesterday, custom food, and restart', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-nutrition-e2e-'));
    const dbPath = join(dir, 'nutrition.db');
    const ownerId = randomUUID();
    let s = await setup(dbPath, ownerId);

    try {
      await s.nutritionCore.ensureDefaultMealSlots('fr');
      const client = createLocalQueryClient();

      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              initialDate="2026-09-05"
              todayDate="2026-09-05"
              searchDebounceMs={0}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () => allText().includes('Petit-déjeuner'),
        'default meal slots rendered',
      );

      // 1. Open Food Search for Petit-déjeuner
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotAddFood']} · Petit-déjeuner`,
      );

      // 2. Search internal catalog for Poulet -> Blanc de poulet cuit
      await typeText(nutritionCoreFr['nutrition.search.placeholder'], 'poulet');
      await waitFor(
        () => allText().toLowerCase().includes('blanc de poulet'),
        'internal chicken breast search result',
      );

      // 3. Select the food -> opens FoodDetails -> log to 2026-09-05
      const chickenBtn = nodes('Pressable').find((n) =>
        String(n.props.accessibilityLabel ?? '')
          .toLowerCase()
          .includes('blanc de poulet'),
      );
      expect(chickenBtn).toBeDefined();
      await act(async () => {
        await chickenBtn!.props.onPress();
      });
      await flush(3);
      await tap(nutritionCoreFr['nutrition.details.log']);

      await openMeal('Petit-déjeuner');
      await waitFor(
        () =>
          Boolean(findButton(nutritionCoreFr['nutrition.diary.nextWeek'])) &&
          allText().toLowerCase().includes('blanc de poulet'),
        'logged chicken breast visible in 2026-09-05 diary',
      );

      // 4. Switch to next day (2026-09-06) and copy yesterday's Petit-déjeuner
      await tap('2026-09-06');
      await waitFor(
        () =>
          findButton('2026-09-06')?.props.accessibilityState?.selected === true,
        'switched to 2026-09-06',
      );
      expect(allText().toLowerCase()).not.toContain('blanc de poulet');

      await tap('Options · Petit-déjeuner');
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotSameAsYesterday']} · Petit-déjeuner`,
      );

      await openMeal('Petit-déjeuner');
      await waitFor(
        () => allText().toLowerCase().includes('blanc de poulet'),
        'copied entry visible on 2026-09-06',
      );

      // 5. Open Food Search -> Create private custom food -> persists to SQLite user_foods
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotAddFood']} · Petit-déjeuner`,
      );

      await tap(nutritionCoreFr['nutrition.search.createCta']);
      await typeText(
        nutritionCoreFr['nutrition.creator.name'],
        'Yaourt grec maison',
      );
      await typeText(nutritionCoreFr['nutrition.calories'], '120');
      await typeText(nutritionCoreFr['nutrition.protein'], '10');
      await typeText(nutritionCoreFr['nutrition.carbs'], '6');
      await typeText(nutritionCoreFr['nutrition.fat'], '5');
      await tap(nutritionCoreFr['nutrition.creator.submitCreate']);

      await waitFor(
        () => allText().includes('Yaourt grec maison'),
        'created custom food opened in details',
      );
      await tap(nutritionCoreFr['nutrition.details.log']);
      await openMeal('Petit-déjeuner');
      await waitFor(
        () => allText().includes('Yaourt grec maison'),
        'custom food logged on 2026-09-06',
      );

      // Verify durable SQLite state & outbox before closing
      const persistedFoods = await s.nutritionCore.listUserFoods();
      expect(persistedFoods).toHaveLength(1);
      expect(persistedFoods[0]?.name).toBe('Yaourt grec maison');
      expect(persistedFoods[0]?.visibility).toBe('PRIVATE');

      // 6. Unmount, close on-disk SQLite, reopen, remount -> verify full offline persistence
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      s.close();

      s = await setup(dbPath, ownerId);
      const clientAfterRestart = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={clientAfterRestart}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              initialDate="2026-09-06"
              todayDate="2026-09-06"
              searchDebounceMs={0}
            />
          </QueryClientProvider>,
        );
      });

      await openMeal('Petit-déjeuner');
      await waitFor(
        () =>
          allText().includes('Yaourt grec maison') &&
          allText().toLowerCase().includes('blanc de poulet'),
        'persisted diary entries visible after full DB restart',
      );
      expect(
        (await s.nutritionCore.listUserFoods()).map((f) => f.name),
      ).toEqual(['Yaourt grec maison']);
      expect(
        (await s.db.all('SELECT * FROM sync_queue')).length,
      ).toBeGreaterThanOrEqual(8);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('integrates saved meals, recipes, training-aware goals, and analytics end-to-end on real SQLite v10', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-nutrition-w2-e2e-'));
    const dbPath = join(dir, 'nutrition-w2.db');
    const ownerId = randomUUID();
    let s = await setup(dbPath, ownerId);

    try {
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const breakfast = slots[0]!;

      // Create a finished workout on 2026-09-05 so training-aware goal detects TRAINING day
      const workout = await s.training.start('Leg Day');
      await s.training.finish(workout.id);

      // Save active goal with +300 kcal training day delta
      await s.nutritionAdvanced.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2200,
        proteinG: 160,
        carbsG: 240,
        fatG: 65,
        carbDisplayMode: 'TOTAL_CARBS',
        netCarbsRegion: 'EU',
        dashboardMode: 'MACROS',
        exerciseCalorieMode: 'OFF',
        trainingDayCaloriesDelta: 300,
        trainingDayCarbsDeltaG: 50,
      });

      // Seed a saved meal and a recipe in SQLite v10
      await s.nutritionAdvanced.createSavedMeal({
        name: 'Bol protéiné',
        defaultMealSlotId: breakfast.id,
        items: [
          {
            foodProvider: 'INTERNAL',
            foodExternalId: 'chicken-breast',
            foodName: 'Blanc de poulet cuit',
            servingDescription: '100 g',
            servings: 1,
            nutrients: {
              energy_kcal: { value: 200, unit: 'kcal' },
              protein: { value: 30, unit: 'g' },
              carbohydrates: { value: 10, unit: 'g' },
              fat: { value: 4, unit: 'g' },
            },
          },
        ],
      });

      await s.nutritionAdvanced.createRecipe({
        name: 'Avoine express',
        totalServings: 2,
        totalYieldGrams: 400,
        ingredients: [
          {
            foodProvider: 'INTERNAL',
            foodExternalId: 'oats',
            foodName: 'Flocons d’avoine',
            servingDescription: '100 g',
            servings: 1,
            gramWeight: 100,
            nutrients: {
              energy_kcal: { value: 400, unit: 'kcal' },
              protein: { value: 20, unit: 'g' },
              carbohydrates: { value: 60, unit: 'g' },
              fat: { value: 8, unit: 'g' },
              fiber: { value: 10, unit: 'g' },
            },
          },
        ],
      });

      // 1. Diary displays training-aware goal (2200 + 300 = 2500 kcal, TRAINING)
      await mountSection(s, 'DIARY');
      await waitFor(
        () =>
          allText().includes('Énergie du jour') &&
          /\/ 2\s?500 kcal/.test(allText()),
        'training-aware daily goal displayed on Diary',
      );

      // 2. Switch to Meals & Recipes -> log Saved Meal (1× = 200 kcal) and Recipe (0.5× = 100 kcal)
      await mountSection(s, 'MEALS_RECIPES');
      await waitFor(
        () =>
          allText().includes('Bol protéiné') &&
          allText().includes('Avoine express'),
        'saved meal and recipe visible',
      );
      await tap(
        `${mealsRecipesFr['mealsRecipes.savedMeals.log']} — Bol protéiné`,
      );
      await tap(`${fr.log} 0.5×`);

      // 3. Switch to Analytics -> verify Dashboard (300 kcal consumed / 2500 target) & Macros by Meal
      await mountSection(s, 'ANALYTICS');
      await waitFor(
        () => allText().includes('300') && allText().includes('2500'),
        'nutrient dashboard shows combined 300 kcal against 2500 kcal goal',
      );

      await tap(fr.nutritionAnalyticsByMeal);
      await waitFor(
        () => allText().includes('Petit-déjeuner') && allText().includes('300'),
        'macros by meal shows Petit-déjeuner breakdown',
      );

      // 4. Close and reopen DB on disk -> verify persistence
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      s.close();

      s = await setup(dbPath, ownerId);
      const dayAfter = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(dayAfter.dayTotals.calories).toBe(300);
      expect(dayAfter.dayTotals.fiber).toBe(2.5);
      const resolvedGoalAfter =
        await s.nutritionAdvanced.resolveDailyNutritionGoal('2026-09-05');
      expect(resolvedGoalAfter?.dayType).toBe('TRAINING');
      expect(resolvedGoalAfter?.effectiveCalories).toBe(2500);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('scales matched nutrients accurately on bulk recipe import (never 0 kcal)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-p0-import-'));
    const dbPath = join(dir, 'p0.db');
    const ownerId = randomUUID();
    const s = await setup(dbPath, ownerId);

    try {
      await s.nutritionCore.ensureDefaultMealSlots('fr');

      // 1. Verify computeProposalIngredientDraft scales nutrients from matchedFood & handles UNMATCHED cleanly
      const proposals = await s.nutritionAdvanced.matchBulkIngredients(
        '200 g blanc de poulet\n150 g riz blanc cuit\n50 g poudre mystere inconnue',
      );
      expect(proposals).toHaveLength(3);
      const chickenDraft = computeProposalIngredientDraft(proposals[0]!, 0);
      expect(chickenDraft.unmatched).toBe(false);
      expect(chickenDraft.draft.nutrients.energy_kcal?.value).toBeCloseTo(
        330,
        1,
      );
      expect(chickenDraft.draft.nutrients.protein?.value).toBeCloseTo(62, 1);

      const riceDraft = computeProposalIngredientDraft(proposals[1]!, 1);
      expect(riceDraft.unmatched).toBe(false);
      expect(riceDraft.draft.nutrients.energy_kcal?.value).toBeCloseTo(195, 1);

      const unknownDraft = computeProposalIngredientDraft(proposals[2]!, 2);
      expect(unknownDraft.unmatched).toBe(true);
      expect(unknownDraft.draft.nutrients).toEqual({});

      // 2. End-to-end UI bulk import in BoundDiaryView -> persists real scaled kcal (> 0)
      await mountSection(s, 'MEALS_RECIPES');
      await tap(fr.nutritionImportRecipe);
      await typeText(
        mealsRecipesFr['mealsRecipes.import.bulkInput'],
        '200 g blanc de poulet\n150 g riz blanc cuit',
      );
      await tap(mealsRecipesFr['mealsRecipes.import.parseAction']);
      await waitFor(
        () =>
          Boolean(
            findButton(mealsRecipesFr['mealsRecipes.import.confirmToggle']),
          ),
        'bulk proposals parsed',
      );
      await typeText(
        mealsRecipesFr['mealsRecipes.import.recipeName'],
        'Bol poulet riz importé',
      );
      await tap(mealsRecipesFr['mealsRecipes.import.confirmToggle']);
      await tap(mealsRecipesFr['mealsRecipes.import.confirmAction']);

      await waitFor(
        () => allText().includes('Bol poulet riz importé'),
        'imported recipe rendered in list',
      );
      const savedRecipes = await s.nutritionAdvanced.listRecipes();
      expect(savedRecipes).toHaveLength(1);
      expect(
        savedRecipes[0]!.nutrition.perServingNutrients.energy_kcal?.value,
      ).toBeCloseTo(525, 1);
      expect(
        savedRecipes[0]!.nutrition.perServingNutrients.protein?.value,
      ).toBeCloseTo(66.05, 1);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  const mealPhoto = {
    uri: 'file:///cache/meal.jpg',
    mimeType: 'image/jpeg',
    byteSize: 4096,
  };

  it('opens Scan IA from food search and preserves the query on return when analysis is unavailable', async () => {
    const s = await setup();
    try {
      const [meal] = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const scan = vi.spyOn(s.aiSmartHealth.smartLogging, 'scanMealPhoto');
      const dispose = vi.fn(async () => {});
      await mountSection(s, 'DIARY', async () => ({ ...mealPhoto, dispose }));
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${meal!.label}`,
      );
      const field = nutritionCoreFr['nutrition.search.placeholder'];
      await typeText(field, 'poulet');
      await tap('Scan IA');
      expect(allText()).toContain('Scan IA');
      expect(allText()).toContain(
        smartLoggingFr['smartLogging.mealScan.accountRequired'],
      );
      expect(findButton(fr.smartLogVoiceAction)).toBeUndefined();
      expect(
        findButton(smartLoggingFr['smartLogging.voiceLog.recordButton']),
      ).toBeUndefined();
      await tap(smartLoggingFr['smartLogging.mealScan.gallery']);
      expect(
        findButton(smartLoggingFr['smartLogging.mealScan.scanButton'])?.props
          .disabled,
      ).toBe(true);
      await tap(smartLoggingFr['smartLogging.mealScan.back']);
      expect(dispose).toHaveBeenCalledOnce();
      expect(findField(field)?.props.value).toBe('poulet');
      expect(scan).not.toHaveBeenCalled();
    } finally {
      s.close();
    }
  });

  it('logs a confirmed photo to another meal and offers quick log without editing the estimate in Recents', async () => {
    const s = await setup();
    try {
      const core = s.nutritionCore;
      const [, lunch] = await core.ensureDefaultMealSlots('fr');
      const diaryDate = '2026-09-04';
      const snack = await core.createMealSlot({ label: 'Goûter', diaryDate });
      await core.createMealSlot({
        label: 'Après le sport',
        diaryDate: '2026-09-05',
      });
      const estimate = 'Azuriacake';
      const personal = await core.createUserFood({
        name: 'Granola azurine',
        nutrients: { energy_kcal: { value: 320, unit: 'kcal' } },
      });
      const aiSmartHealth = createAiSmartHealthServices(s.repo, core.catalog, {
        mealVisionProvider: {
          id: 'mock-meal',
          name: 'Mock Meal',
          isConfigured: () => true,
          analyzeMealPhoto: async () => ({
            status: 'OK',
            providerId: 'mock-meal',
            isEstimate: true,
            items: [
              {
                rawLabel: 'banane',
                foodName: 'Banane',
                quantity: 100,
                unit: 'g',
                confidence: 0.94,
              },
              {
                rawLabel: estimate,
                foodName: estimate,
                quantity: 75,
                unit: 'g',
                confidence: 0.8,
                estimatedNutrients: {
                  energy_kcal: { value: 180, unit: 'kcal' },
                },
              },
              {
                rawLabel: personal.name,
                foodName: personal.name,
                quantity: 50,
                unit: 'g',
                confidence: 0.96,
              },
            ],
          }),
        },
      });
      const scan = vi.spyOn(aiSmartHealth.smartLogging, 'scanMealPhoto');
      const pickMealPhoto = vi
        .fn<NonNullable<BoundDiaryViewProps['pickMealPhoto']>>()
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(mealPhoto);
      await mountSection({ ...s, aiSmartHealth }, 'DIARY', pickMealPhoto);
      await tap(diaryDate);
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${lunch!.label}`,
      );
      await tap('Scan IA');
      await tap(smartLoggingFr['smartLogging.mealScan.camera']);
      expect(pickMealPhoto).toHaveBeenNthCalledWith(1, 'CAMERA');
      await tap(smartLoggingFr['smartLogging.mealScan.gallery']);
      expect(pickMealPhoto).toHaveBeenNthCalledWith(2, 'GALLERY');
      expect(
        nodes('Image').some((node) => node.props.source?.uri === mealPhoto.uri),
      ).toBe(true);
      expect(scan).not.toHaveBeenCalled();
      await tap(smartLoggingFr['smartLogging.mealScan.scanButton']);
      const chooseMeal = smartLoggingFr['smartLogging.mealScan.choose'];
      await waitFor(() => Boolean(findButton(chooseMeal)), 'scan results');
      expect(scan).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          diaryDate,
          mealSlotId: lunch!.id,
        }),
      );
      expect(allText()).toContain(lunch!.label);
      await tap(chooseMeal);
      expect(findButton('Après le sport')).toBeUndefined();
      await tap(snack.label);
      expect((await core.getDayDiary(diaryDate)).dayTotals.entryCount).toBe(0);
      await tap(smartLoggingFr['smartLogging.mealScan.add']);
      const loggedDay = `${diaryDate} · ${nutritionCoreFr['nutrition.diary.dayHasEntries']}`;
      await waitFor(
        () => findButton(loggedDay)?.props.accessibilityState.selected === true,
        'return to the selected day with its new entry',
      );
      const diary = await core.getDayDiary(diaryDate);
      expect(diary.dayTotals.entryCount).toBe(3);
      expect(diary.entriesBySlot[snack.id]).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            meal: snack.label,
            mealSlotId: snack.id,
            grams: 100,
          }),
          expect.objectContaining({ name: estimate, foodId: null, grams: 75 }),
          expect.objectContaining({
            foodId: personal.id,
            foodProvider: 'CUSTOM',
          }),
        ]),
      );

      await tap(
        `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${lunch!.label}`,
      );
      await tap(nutritionCoreFr['nutrition.search.tab.RECENT']);
      const quickLog = `${nutritionCoreFr['nutrition.search.quickLogLabel']} · ${estimate}`;
      await waitFor(
        () => Boolean(findButton(quickLog)),
        'photo estimate available in Recents',
      );
      expect(findButton(quickLog)?.props.disabled).not.toBe(true);
      expect(
        findButton(
          `${nutritionCoreFr['nutrition.search.quickLogLabel']} · ${personal.name}`,
        ),
      ).toBeDefined();
      const editPersonal = `${nutritionCoreFr['nutrition.search.editCustomFood']} · ${personal.name}`;
      expect(findButton(editPersonal)).toBeUndefined();
      await tap(nutritionCoreFr['nutrition.search.tab.MY_FOODS']);
      expect(findButton(editPersonal)).toBeDefined();
      await tap(nutritionCoreFr['nutrition.search.tab.RECENT']);
      expect(
        findButton(
          `${nutritionCoreFr['nutrition.search.editCustomFood']} · ${estimate}`,
        ),
      ).toBeUndefined();
      await tap(estimate);
      expect(
        root!.root.findAllByProps({ testID: 'food-details-edit' }),
      ).toHaveLength(0);
    } finally {
      s.close();
    }
  });

  it('supports editing an existing entry, creating/editing saved meals, and logging to chosen non-default meal slots', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-s1-p1-e2e-'));
    const dbPath = join(dir, 's1-p1.db');
    const ownerId = randomUUID();
    const s = await setup(dbPath, ownerId);

    try {
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const breakfast = slots[0]!;
      const lunch = slots[1]!;
      const dinner = slots[2]!;

      // Seed an entry in Petit-déjeuner (100g chicken = 165 kcal)
      await s.nutritionCore.quickAddNutrition({
        diaryDate: '2026-09-05',
        mealSlotId: breakfast.id,
        mealName: breakfast.label,
        label: 'Poulet grillé',
        calories: 165,
        protein: 31,
        carbs: 0,
        fat: 3.6,
      });

      await mountSection(s, 'DIARY');
      await openMeal(breakfast.label);
      await waitFor(
        () => allText().includes('Poulet grillé'),
        'seeded entry visible',
      );

      // 1. P1 #6: Edit existing entry (2x quantity + move to Déjeuner)
      await tap('Options · Poulet grillé');
      await tap(nutritionCoreFr['nutrition.diary.entryEdit']);
      await typeText(nutritionCoreFr['nutrition.diary.editQuantity'], '2');
      await tap('Déjeuner');
      await tap(nutritionCoreFr['nutrition.diary.editSave']);

      await waitFor(
        () => allText().includes('330 kcal'),
        'entry updated in diary totals',
      );
      const dayAfterEdit = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(dayAfterEdit.entriesBySlot[lunch.id]?.length).toBe(1);
      expect(
        dayAfterEdit.entriesBySlot[lunch.id]?.[0]?.nutrients.energy_kcal?.value,
      ).toBeCloseTo(330, 1);

      // 2. P1 #7: Save the updated lunch through its meal menu.
      await tap('Options · Déjeuner');
      await tap(`${nutritionCoreFr['nutrition.diary.saveAsMeal']} · Déjeuner`);
      await typeText(
        nutritionCoreFr['nutrition.diary.saveAsMealName'],
        'Déjeuner Poulet',
      );
      await tap(nutritionCoreFr['nutrition.diary.saveAsMealConfirm']);

      await waitFor(async () => {
        const list = await s.nutritionAdvanced.listSavedMeals();
        return list.some((m) => m.meal.name === 'Déjeuner Poulet');
      }, 'slot saved as meal persisted');
      const savedMealsAfterSlot = await s.nutritionAdvanced.listSavedMeals();
      expect(savedMealsAfterSlot.map((m) => m.meal.name)).toContain(
        'Déjeuner Poulet',
      );

      // 3. P1 #7 & #8: Open Meals & Recipes -> edit saved meal + log to Dîner (not slot 0)
      await mountSection(s, 'MEALS_RECIPES');
      await waitFor(
        () => allText().includes('Déjeuner Poulet'),
        'saved meal listed',
      );
      await tap(
        `${mealsRecipesFr['mealsRecipes.savedMeals.edit']} — Déjeuner Poulet`,
      );
      await typeText(
        nutritionCoreFr['nutrition.savedMealEditor.name'],
        'Assiette Poulet',
      );
      await tap(nutritionCoreFr['nutrition.save']);

      await waitFor(
        () => allText().includes('Assiette Poulet'),
        'edited saved meal listed',
      );

      // Choose Dîner slot and log saved meal
      await tap('Dîner (Assiette Poulet)');
      await tap(
        `${mealsRecipesFr['mealsRecipes.savedMeals.log']} — Assiette Poulet`,
      );
      await waitFor(async () => {
        const day = await s.nutritionCore.getDayDiary('2026-09-05');
        return (day.entriesBySlot[dinner.id]?.length ?? 0) === 1;
      }, 'saved meal logged to Dîner persisted');

      const dayAfterSavedMeal = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(dayAfterSavedMeal.entriesBySlot[dinner.id]?.length).toBe(1);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('opens search without the keyboard and returns to the diary after a single quick log', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-diary-action-search-'));
    const dbPath = join(dir, 'diary-action-search.db');
    const ownerId = randomUUID();
    const s = await setup(dbPath, ownerId);

    try {
      await s.nutritionCore.ensureDefaultMealSlots('fr');
      const client = createLocalQueryClient();

      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              initialAction="search"
              initialDate="2026-09-05"
              todayDate="2026-09-05"
              searchDebounceMs={0}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () =>
          Boolean(findField(nutritionCoreFr['nutrition.search.placeholder'])),
        'FoodSearch input immediately rendered for initialAction="search"',
      );
      expect(
        findField(nutritionCoreFr['nutrition.search.placeholder'])?.props
          .autoFocus,
      ).toBe(false);

      await typeText(nutritionCoreFr['nutrition.search.placeholder'], 'poulet');
      await waitFor(
        () => allText().toLowerCase().includes('blanc de poulet'),
        'search result rendered',
      );
      const quickLogBtn = nodes('Pressable').find((n) =>
        String(n.props.accessibilityLabel ?? '')
          .toLowerCase()
          .includes(
            `${nutritionCoreFr['nutrition.search.quickLogLabel'].toLowerCase()} · blanc de poulet`,
          ),
      );
      expect(quickLogBtn).toBeDefined();
      await act(async () => {
        await quickLogBtn!.props.onPress();
      });
      await waitFor(
        () => Boolean(findButton(nutritionCoreFr['nutrition.diary.nextWeek'])),
        'diary visible after tapping +',
      );

      const day = await s.nutritionCore.getDayDiary('2026-09-05');
      const totalLogged = Object.values(day.entriesBySlot).reduce(
        (sum, list) => sum + list.length,
        0,
      );
      expect(totalLogged).toBe(1);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('opens Goals directly from daily energy, waits for the saved target, and returns to the selected date after saving', async () => {
    const s = await setup();
    try {
      await s.nutritionCore.ensureDefaultMealSlots('fr');
      await s.nutritionAdvanced.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2200,
        proteinG: 160,
        carbsG: 210,
        fatG: 80,
        carbDisplayMode: 'TOTAL_CARBS',
        netCarbsRegion: 'EU',
        dashboardMode: 'MACROS',
        exerciseCalorieMode: 'OFF',
      });
      const readGoals = s.nutritionAdvanced.resolveDiaryWeekGoals;
      const ready = Promise.withResolvers<void>();
      vi.spyOn(
        s.nutritionAdvanced,
        'resolveDiaryWeekGoals',
      ).mockImplementationOnce(async (days) => {
        await ready.promise;
        return readGoals(days);
      });
      const onResetScroll = vi.fn();
      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              initialDate="2026-09-05"
              todayDate="2026-09-05"
              initialSection="DIARY"
              searchDebounceMs={0}
              onResetScroll={onResetScroll}
            />
          </QueryClientProvider>,
        );
      });
      await waitFor(
        () => Boolean(findButton(nutritionCoreFr['nutrition.diary.openGoals'])),
        'nutrition goals shortcut visible',
      );

      await tap('2026-09-04');
      onResetScroll.mockClear();
      await tap(nutritionCoreFr['nutrition.diary.openGoals']);
      expect(nodes('Modal').some((m) => m.props.visible)).toBe(false);
      expect(allText()).toContain(fr.nutritionTabGoals);
      expect(findButton(fr.nutritionTabGoals)).toBeUndefined();
      expect(onResetScroll).toHaveBeenCalledOnce();
      expect(findButton('Retour au journal')).toBeDefined();
      expect(
        findButton(nutritionCoreFr['nutrition.diary.openGoals']),
      ).toBeUndefined();
      expect(findField(fr['nutritionGoals.targetCalories'])).toBeUndefined();
      ready.resolve();
      await waitFor(
        () =>
          findField(fr['nutritionGoals.targetCalories'])?.props.value ===
          '2200',
        'goals prefilled with the saved target',
      );
      await typeText(fr['nutritionGoals.targetCalories'], '2300');
      await tap(fr['nutritionGoals.save']);
      await waitFor(
        () =>
          findButton('2026-09-04')?.props.accessibilityState.selected === true,
        'return to the selected journal date',
      );
      expect(
        (await s.nutritionAdvanced.getActiveNutritionGoal())?.targetCalories,
      ).toBe(2300);
      expect(allText().replace(/\s/g, '')).toContain('2300kcal');
      expect(onResetScroll).toHaveBeenCalledTimes(2);
      await tap(nutritionCoreFr['nutrition.diary.openGoals']);
      expect(findField(fr['nutritionGoals.targetCalories'])?.props.value).toBe(
        '2300',
      );
      await tap('Retour au journal');
      expect(findButton('2026-09-04')?.props.accessibilityState.selected).toBe(
        true,
      );
    } finally {
      s.close();
    }
  });

  it.each([
    ['GOALS', fr.nutritionTabGoals],
    ['MEALS_RECIPES', fr.nutritionRecipesSection],
    ['ANALYTICS', fr.nutritionAnalyticsDashboard],
    ['SHARING', fr.diarySharingAction],
  ] as const)(
    'supports opening %s directly and returning to the daily energy card',
    async (section, heading) => {
      const s = await setup();
      try {
        await mountSection(s, section);
        await waitFor(() => allText().includes(heading), section);
        expect(
          findButton(nutritionCoreFr['nutrition.diary.openGoals']),
        ).toBeUndefined();
        await tap('Retour au journal');
        expect(
          findButton(nutritionCoreFr['nutrition.diary.openGoals']),
        ).toBeDefined();
      } finally {
        s.close();
      }
    },
  );

  it('P0-02: recalculates nutrition_goals in applyOnboarding when an onboarded user changes weight or fitnessGoal', async () => {
    const s = await setup();
    try {
      const initialDraft = {
        displayName: 'Camille',
        birthDate: '1994-05-10',
        biologicalSex: 'FEMALE' as const,
        heightCm: 168,
        weightKg: 68,
        targetWeightKg: 64,
        fitnessGoal: 'FAT_LOSS' as const,
        activityLevel: 'MODERATE' as const,
        liftingExperience: 'INTERMEDIATE' as const,
        weeklySessions: 4,
      };
      await applyOnboarding(s, initialDraft, { applyNutritionGoal: true });
      const initialGoal = await s.nutritionAdvanced.getActiveNutritionGoal();
      expect(initialGoal).not.toBeNull();
      expect(initialGoal!.energyProfile?.goalType).toBe('CUT');
      expect(initialGoal!.energyProfile?.weightKg).toBe(68);

      // Month 2 (-4 kg): switch from FAT_LOSS (68 kg) to MAINTENANCE (64 kg)
      const updatedProfile = await applyOnboarding(
        s,
        { weightKg: 64, fitnessGoal: 'MAINTENANCE' },
        { applyNutritionGoal: true },
      );
      expect(updatedProfile.weightKg).toBe(64);
      expect(updatedProfile.fitnessGoal).toBe('MAINTENANCE');

      const recalculatedGoal =
        await s.nutritionAdvanced.getActiveNutritionGoal();
      const expectedPreview = buildEnergyGoalPreviewFromProfile(
        { ...initialDraft, weightKg: 64, fitnessGoal: 'MAINTENANCE' },
        s.clock.value,
      )!;
      expect(recalculatedGoal).not.toBeNull();
      expect(recalculatedGoal!.id).toBe(initialGoal!.id);
      expect(recalculatedGoal!.energyProfile?.goalType).toBe('MAINTAIN');
      expect(recalculatedGoal!.energyProfile?.weightKg).toBe(64);
      expect(recalculatedGoal!.targetCalories).toBe(
        Math.round(expectedPreview.recommendedCalories),
      );
      expect(recalculatedGoal!.targetCalories).not.toBe(
        initialGoal!.targetCalories,
      );

      // Explicit forceRecalculate also works when activityLevel changes
      await applyOnboarding(
        s,
        { activityLevel: 'VERY_ACTIVE' },
        { forceRecalculate: true },
      );
      const forcedGoal = await s.nutritionAdvanced.getActiveNutritionGoal();
      expect(forcedGoal!.targetCalories).toBeGreaterThan(
        recalculatedGoal!.targetCalories,
      );
    } finally {
      s.close();
    }
  });

  it('P0-04: edits liquid ml entry with grams === null (250 ml -> 200 ml -> 100 ml) giving 122 kcal then 61 kcal', async () => {
    const s = await setup();
    try {
      const [breakfast] = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const milkEntry = await s.nutritionCore.quickLogFood({
        food: {
          id: 'milk-whole',
          provider: 'INTERNAL',
          externalId: 'milk-whole',
          name: 'Lait entier',
          baseQuantity: 100,
          baseUnit: 'ml',
          nutrients: {
            energy_kcal: { value: 61, unit: 'kcal' },
            protein: { value: 3.3, unit: 'g' },
            carbohydrates: { value: 4.8, unit: 'g' },
            fat: { value: 3.6, unit: 'g' },
          },
          servings: [
            {
              id: 'glass-250ml',
              label: '1 verre (250 ml)',
              unit: 'ml',
              amount: 250,
              mlVolume: 250,
              isDefault: true,
            },
          ],
          qualityScore: 95,
          qualityLabel: 'VERIFIED',
          createdAt: s.clock.value,
          updatedAt: s.clock.value,
        },
        diaryDate: '2026-09-05',
        mealSlotId: breakfast!.id,
        mealName: breakfast!.label,
        servingId: 'glass-250ml',
        servings: 1,
      });

      expect(milkEntry.grams).toBeNull();
      expect(milkEntry.servingDescription).toBe('1 verre (250 ml)');
      expect(milkEntry.nutrients.energy_kcal?.value).toBeCloseTo(152.5, 2);
      expect(parseEntryVolumeMl(milkEntry)).toBe(250);
      expect(
        computeDiaryEntryEditPreview(milkEntry, '200', 'ml', 'fr')?.nutrients
          .energy_kcal?.value,
      ).toBeCloseTo(122, 2);

      await mountSection(s, 'DIARY');
      await openMeal(breakfast!.label);
      await waitFor(
        () => allText().includes('Lait entier'),
        'milk entry visible in diary',
      );

      // Edit 1: 1 verre (250 ml) [152.5 kcal] -> 200 ml [122 kcal]
      await tap('Options · Lait entier');
      await tap(nutritionCoreFr['nutrition.diary.entryEdit']);
      await tap(nutritionCoreFr['nutrition.diary.editUnit.ml']);
      expect(
        findField(nutritionCoreFr['nutrition.diary.editQuantity'])?.props.value,
      ).toBe('250');
      await typeText(nutritionCoreFr['nutrition.diary.editQuantity'], '200');
      await tap(nutritionCoreFr['nutrition.diary.editSave']);

      await waitFor(() => {
        const text = allText();
        return text.includes('200 ml') && text.includes('122 kcal');
      }, 'first ml edit saved');

      const afterFirstEdit = await s.nutritionCore.getDayDiary('2026-09-05');
      const entryAfter200 = afterFirstEdit.entriesBySlot[breakfast!.id]?.[0];
      expect(entryAfter200).toBeDefined();
      expect(entryAfter200!.grams).toBeNull();
      expect(entryAfter200!.servingDescription).toBe('200 ml');
      expect(entryAfter200!.nutrients.energy_kcal?.value).toBeCloseTo(122, 2);
      expect(entryAfter200!.nutrients.protein?.value).toBeCloseTo(6.6, 2);

      // Edit 2: 200 ml [122 kcal] -> 100 ml [61 kcal]
      await tap('Options · Lait entier');
      await tap(nutritionCoreFr['nutrition.diary.entryEdit']);
      expect(
        findField(nutritionCoreFr['nutrition.diary.editQuantity'])?.props.value,
      ).toBe('200');
      await typeText(nutritionCoreFr['nutrition.diary.editQuantity'], '100');
      await tap(nutritionCoreFr['nutrition.diary.editSave']);

      await waitFor(() => {
        const text = allText();
        return text.includes('100 ml') && text.includes('61 kcal');
      }, 'second ml edit updated to 100 ml / 61 kcal');

      const afterSecondEdit = await s.nutritionCore.getDayDiary('2026-09-05');
      const entryAfter100 = afterSecondEdit.entriesBySlot[breakfast!.id]?.[0];
      expect(entryAfter100).toBeDefined();
      expect(entryAfter100!.grams).toBeNull();
      expect(entryAfter100!.servingDescription).toBe('100 ml');
      expect(entryAfter100!.nutrients.energy_kcal?.value).toBeCloseTo(61, 2);
      expect(entryAfter100!.nutrients.protein?.value).toBeCloseTo(3.3, 2);
    } finally {
      s.close();
    }
  });

  it('P1-11 & P3-07: wires activity_entries budget, NET_CARBS display, and editing a CUSTOM food end-to-end', async () => {
    const s = await setup();
    try {
      const [breakfast] = await s.nutritionCore.ensureDefaultMealSlots('fr');

      // 1. P1-11: Active goal with ADD_TO_GOAL + NET_CARBS (US) + 400 kcal activity entry + 30g carbs / 6g fiber food
      await s.nutritionAdvanced.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2000,
        proteinG: 150,
        carbsG: 200,
        fatG: 65,
        exerciseCalorieMode: 'ADD_TO_GOAL',
        carbDisplayMode: 'NET_CARBS',
        netCarbsRegion: 'US',
      });
      await s.repo.save(
        'activity_entries',
        {
          ...s.repo.base(),
          diaryDate: '2026-09-05',
          activityType: 'RUNNING',
          label: 'Footing 45 min',
          durationMinutes: 45,
          caloriesEstimated: 400,
          source: 'MANUAL_CARDIO',
          deletedAt: null,
        },
        s.db,
      );
      await s.nutritionCore.quickAddNutrition({
        diaryDate: '2026-09-05',
        mealSlotId: breakfast!.id,
        mealName: breakfast!.label,
        label: 'Avoine fibre',
        calories: 200,
        protein: 8,
        carbs: 30,
        fat: 4,
        fiberG: 6,
      });

      await mountSection(s, 'DIARY');
      await waitFor(
        () =>
          allText().includes('Base 2000 + Activité 400 = 2400 kcal') &&
          allText().includes('24 / 200 g') &&
          allText().includes('Glucides nets (US)'),
        'activity budget and US net carbs rendered in BoundDiaryView',
      );

      // 2. P3-07: Create custom food -> edit it from Mes aliments -> verify updated in SQLite without duplication
      const customFood = await s.nutritionCore.createUserFood({
        name: 'Muffin Protéiné',
        nutrients: {
          energy_kcal: { value: 250, unit: 'kcal' },
          protein: { value: 18, unit: 'g' },
          carbohydrates: { value: 25, unit: 'g' },
          fat: { value: 8, unit: 'g' },
        },
      });
      await mountSection(s, 'DIARY');
      await tap(
        `${nutritionCoreFr['nutrition.diary.slotAddFood']} · ${breakfast!.label}`,
      );
      await tap(nutritionCoreFr['nutrition.search.tab.MY_FOODS']);
      await waitFor(
        () => allText().includes('Muffin Protéiné'),
        'custom food visible in My Foods tab',
      );
      await tap(
        `${nutritionCoreFr['nutrition.search.editCustomFood']} · Muffin Protéiné`,
      );
      await typeText(
        nutritionCoreFr['nutrition.creator.name'],
        'Muffin Protéiné Choco',
      );
      await tap(nutritionCoreFr['nutrition.creator.submitEdit']);
      await waitFor(
        () => allText().includes('Muffin Protéiné Choco'),
        'updated custom food shown in details',
      );

      const userFoods = await s.nutritionCore.listUserFoods();
      expect(userFoods).toHaveLength(1);
      expect(userFoods[0]?.id).toBe(customFood.id);
      expect(userFoods[0]?.name).toBe('Muffin Protéiné Choco');
    } finally {
      s.close();
    }
  });
});
