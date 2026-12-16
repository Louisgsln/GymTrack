import { renderedText } from '../helpers/renderedText';
import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoundDiaryView } from '../../src/features/nutrition/ConnectedDiaryView';
import type {
  FoodProvider,
  ProviderResult,
} from '../../src/features/nutrition/providers/types';
import { nutritionCoreFr } from '../../src/i18n/nutritionCore';
import { createLocalQueryClient } from '../../src/providers/localQueryClient';
import { createNutritionCoreServices } from '../../src/services/nutritionCore';
import type { DayDiaryView } from '../../src/services/nutritionDiary';
import { usePreferences } from '../../src/store/preferences';
import type { CanonicalFoodItem } from '../../src/types/nutrition';
import { setup } from '../helpers/database';

const allDiaryEntries = (diary: DayDiaryView) => [
  ...Object.values(diary.entriesBySlot).flat(),
  ...diary.unassignedEntries,
];

vi.mock('react-native', async () => ({
  ...(await import('../helpers/nativeSwipe')),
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

vi.mock('../../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_DIARY_VIEW');
  },
}));

let root: ReactTestRenderer | undefined;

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

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
  await flush(3);
}

async function typeText(label: string, value: string) {
  const input = findField(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
  await flush(2);
}

const KNOWN_EAN13 = '3017620422003';
const UNKNOWN_EAN13 = '3228857000166';

function createMockOpenFoodFactsProvider(
  itemsByBarcode: Record<string, CanonicalFoodItem>,
): { provider: FoodProvider; getLookupCount: () => number } {
  let lookups = 0;
  const provider: FoodProvider = {
    id: 'OPEN_FOOD_FACTS',
    supportsBarcode: true,
    async search(): Promise<ProviderResult<CanonicalFoodItem[]>> {
      return {
        provider: 'OPEN_FOOD_FACTS',
        status: 'OK',
        data: Object.values(itemsByBarcode),
      };
    },
    async lookupBarcode(
      barcode: string,
    ): Promise<ProviderResult<CanonicalFoodItem | null>> {
      lookups += 1;
      const found = itemsByBarcode[barcode] ?? null;
      return {
        provider: 'OPEN_FOOD_FACTS',
        status: 'OK',
        data: found,
      };
    },
    async getById(
      externalId: string,
    ): Promise<ProviderResult<CanonicalFoodItem | null>> {
      const found = itemsByBarcode[externalId] ?? null;
      return {
        provider: 'OPEN_FOOD_FACTS',
        status: 'OK',
        data: found,
      };
    },
  };
  return { provider, getLookupCount: () => lookups };
}

describe('§207–§209 & §212 E2E Nutrition — Manual, Barcode Lookup, Unknown Barcode -> Custom Food, Recipe Snapshot Immutability', () => {
  it('§207 Manual Search & Logging through BoundDiaryView on real on-disk SQLite v17 with reopen persistence', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-nutri-manual-'));
    const dbPath = join(dir, 'nutrition-manual.db');
    const ownerId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-05T10:00:00.000Z';
      await s.nutritionCore.ensureDefaultMealSlots('fr');

      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundDiaryView
              nutritionCore={s!.nutritionCore}
              nutritionAdvanced={s!.nutritionAdvanced}
              initialDate="2026-09-05"
              todayDate="2026-09-05"
              searchDebounceMs={0}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () => allText().includes('Déjeuner'),
        'default FR meal slots rendered',
      );

      // Search & log chicken breast to Déjeuner via real UI
      await tap(`${nutritionCoreFr['nutrition.diary.slotAddFood']} · Déjeuner`);
      await typeText(nutritionCoreFr['nutrition.search.placeholder'], 'poulet');
      await waitFor(
        () => allText().toLowerCase().includes('blanc de poulet'),
        'chicken breast search result rendered',
      );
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

      await waitFor(
        () =>
          findButton('Déjeuner')?.props.accessibilityState.expanded === false,
        'lunch collapsed after logging',
      );
      await tap('Déjeuner');
      await waitFor(
        () =>
          Boolean(findButton(nutritionCoreFr['nutrition.diary.nextWeek'])) &&
          allText().toLowerCase().includes('blanc de poulet'),
        'chicken breast logged in Déjeuner diary',
      );

      // Verify SQLite diary totals before restart
      const diaryBefore = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(allDiaryEntries(diaryBefore)).toHaveLength(1);
      expect(diaryBefore.dayTotals.calories).toBeGreaterThan(100);
      expect(diaryBefore.dayTotals.protein).toBeGreaterThan(20);

      // Unmount, close on-disk SQLite, reopen and confirm persistence
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      client.clear();
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);
      const diaryAfter = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(allDiaryEntries(diaryAfter)).toHaveLength(1);
      expect(diaryAfter.dayTotals.calories).toBe(
        diaryBefore.dayTotals.calories,
      );
      expect(
        (
          await s.db.all(
            'SELECT operation_id FROM sync_queue WHERE owner_id = ?',
            [ownerId],
          )
        ).length,
      ).toBeGreaterThanOrEqual(5);
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
        root = undefined;
      }
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('§208–§209 Barcode Lookup (known EAN-13 hit -> cache -> offline hit -> log) AND Unknown Barcode (miss -> create private custom food -> lookup hit -> log)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-nutri-barcode-'));
    const dbPath = join(dir, 'nutrition-barcode.db');
    const ownerId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-05T11:00:00.000Z';
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const breakfast = slots[0]!;

      let online = true;
      const knownProduct: CanonicalFoodItem = {
        id: 'off-3017620422003',
        provider: 'OPEN_FOOD_FACTS',
        externalId: KNOWN_EAN13,
        barcode: KNOWN_EAN13,
        name: 'Pâte à tartiner noisette test',
        brand: 'TestBrand',
        baseQuantity: 100,
        baseUnit: 'g',
        nutrients: {
          energy_kcal: { value: 539, unit: 'kcal' },
          protein: { value: 6.3, unit: 'g' },
          carbohydrates: { value: 57.5, unit: 'g' },
          fat: { value: 30.9, unit: 'g' },
        },
        servings: [
          {
            id: 'srv-15g',
            label: '15 g (1 c. à soupe)',
            unit: 'g',
            amount: 15,
            gramWeight: 15,
            isDefault: true,
          },
          {
            id: 'srv-100g',
            label: '100 g',
            unit: 'g',
            amount: 100,
            gramWeight: 100,
          },
        ],
        qualityScore: 82,
        qualityLabel: 'TRUSTED',
        createdAt: s.clock.value,
        updatedAt: s.clock.value,
      };

      const { provider: mockOff, getLookupCount } =
        createMockOpenFoodFactsProvider({
          [KNOWN_EAN13]: knownProduct,
        });

      const coreOnline = createNutritionCoreServices(s.repo, {
        remoteProviders: [mockOff],
        isOnline: () => online,
      });

      // §208 Step 1: Online lookup for known EAN-13 -> hits OPEN_FOOD_FACTS & populates SQLite food_cache
      const firstHit = await coreOnline.lookupBarcode(KNOWN_EAN13);
      expect(firstHit.notFound).toBe(false);
      expect(firstHit.source).toBe('OPEN_FOOD_FACTS');
      expect(firstHit.food?.name).toBe('Pâte à tartiner noisette test');
      expect(getLookupCount()).toBe(1);

      // §208 Step 2: Switch offline -> second lookup hits SQLite CACHE without calling remote provider
      online = false;
      const cachedHit = await coreOnline.lookupBarcode(KNOWN_EAN13);
      expect(cachedHit.notFound).toBe(false);
      expect(cachedHit.source).toBe('CACHE');
      expect(cachedHit.stale).toBe(false);
      expect(cachedHit.food?.barcode).toBe(KNOWN_EAN13);
      expect(getLookupCount()).toBe(1);

      // §208 Step 3: Log the scanned food (1 × 15g serving -> ~80.85 kcal)
      const loggedKnown = await coreOnline.quickLogFood({
        food: cachedHit.food!,
        diaryDate: '2026-09-05',
        mealSlotId: breakfast.id,
        servingId: 'srv-15g',
        servings: 1,
      });
      expect(loggedKnown.foodBarcode).toBe(KNOWN_EAN13);
      expect(loggedKnown.nutrients.energy_kcal?.value).toBeCloseTo(80.85, 1);

      // §209 Step 1: Online lookup for unknown valid EAN-13 -> returns notFound: true
      online = true;
      const miss = await coreOnline.lookupBarcode(UNKNOWN_EAN13);
      expect(miss.notFound).toBe(true);
      expect(miss.food).toBeNull();
      expect(miss.providerStatuses.OPEN_FOOD_FACTS).toBe('OK');

      // §209 Step 2: Create private custom food bound to that unknown EAN-13 barcode
      const customFood = await coreOnline.createUserFood({
        name: 'Barre protéinée artisanale',
        brand: 'Maison',
        barcode: UNKNOWN_EAN13,
        baseQuantity: 60,
        baseUnit: 'g',
        nutrients: {
          energy_kcal: { value: 240, unit: 'kcal' },
          protein: { value: 22, unit: 'g' },
          carbohydrates: { value: 20, unit: 'g' },
          fat: { value: 8, unit: 'g' },
        },
        servings: [
          {
            id: 'bar-1',
            label: '1 barre (60 g)',
            unit: 'serving',
            amount: 1,
            gramWeight: 60,
            isDefault: true,
          },
        ],
      });
      expect(customFood.visibility).toBe('PRIVATE');
      expect(customFood.barcode).toBe(UNKNOWN_EAN13);

      // §209 Step 3: Re-lookup offline -> hits CUSTOM immediately -> log to diary
      online = false;
      const customHit = await coreOnline.lookupBarcode(UNKNOWN_EAN13);
      expect(customHit.notFound).toBe(false);
      expect(customHit.source).toBe('CUSTOM');
      expect(customHit.food?.name).toBe('Barre protéinée artisanale');

      const loggedCustom = await coreOnline.quickLogFood({
        food: customHit.food!,
        diaryDate: '2026-09-05',
        mealSlotId: breakfast.id,
        servingId: 'bar-1',
        servings: 1,
      });
      expect(loggedCustom.nutrients.energy_kcal?.value).toBe(240);
      expect(loggedCustom.nutrients.protein?.value).toBe(22);

      // Close & reopen on-disk SQLite v17 -> verify cache + custom food + diary entries survive restart
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);
      const persistedKnownCache =
        await s.nutritionCore.lookupBarcode(KNOWN_EAN13);
      expect(persistedKnownCache.source).toBe('CACHE');
      expect(persistedKnownCache.food?.name).toBe(
        'Pâte à tartiner noisette test',
      );

      const persistedCustom =
        await s.nutritionCore.lookupBarcode(UNKNOWN_EAN13);
      expect(persistedCustom.source).toBe('CUSTOM');
      expect(persistedCustom.food?.name).toBe('Barre protéinée artisanale');

      const diaryAfter = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(allDiaryEntries(diaryAfter)).toHaveLength(2);
      expect(diaryAfter.dayTotals.calories).toBeCloseTo(320.85, 1);
    } finally {
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('§212 Multi-ingredient Recipe -> 0.5× fractional serving log -> edit recipe later -> logged diary snapshot stays 100% immutable', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-nutri-recipe-'));
    const dbPath = join(dir, 'nutrition-recipe.db');
    const ownerId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-05T12:00:00.000Z';
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const breakfast = slots[0]!;

      // 1. Create a 2-serving multi-ingredient recipe (total: 800 kcal, 60g P, 100g C, 16g F, 12g fiber)
      //    Per serving: 400 kcal, 30g P, 50g C, 8g F, 6g fiber
      const created = await s.nutritionAdvanced.createRecipe({
        name: 'Pancakes protéinés avoine-banane',
        totalServings: 2,
        totalYieldGrams: 360,
        prepMinutes: 10,
        cookMinutes: 10,
        ingredients: [
          {
            foodProvider: 'INTERNAL',
            foodExternalId: 'oats',
            foodName: 'Flocons d’avoine',
            servingDescription: '100 g',
            servings: 1,
            gramWeight: 100,
            nutrients: {
              energy_kcal: { value: 380, unit: 'kcal' },
              protein: { value: 14, unit: 'g' },
              carbohydrates: { value: 64, unit: 'g' },
              fat: { value: 7, unit: 'g' },
              fiber: { value: 10, unit: 'g' },
            },
          },
          {
            foodProvider: 'INTERNAL',
            foodExternalId: 'whey-isolate',
            foodName: 'Whey isolat vanille',
            servingDescription: '50 g',
            servings: 1,
            gramWeight: 50,
            nutrients: {
              energy_kcal: { value: 200, unit: 'kcal' },
              protein: { value: 42, unit: 'g' },
              carbohydrates: { value: 4, unit: 'g' },
              fat: { value: 1, unit: 'g' },
              fiber: { value: 0, unit: 'g' },
            },
          },
          {
            foodProvider: 'INTERNAL',
            foodExternalId: 'banana-egg',
            foodName: 'Banane + œuf entier',
            servingDescription: '210 g',
            servings: 1,
            gramWeight: 210,
            nutrients: {
              energy_kcal: { value: 220, unit: 'kcal' },
              protein: { value: 4, unit: 'g' },
              carbohydrates: { value: 32, unit: 'g' },
              fat: { value: 8, unit: 'g' },
              fiber: { value: 2, unit: 'g' },
            },
          },
        ],
      });
      expect(created.nutrition.perServingValues.calories).toBe(400);
      expect(created.nutrition.perServingValues.proteinG).toBe(30);

      // 2. Log 0.5× fractional serving -> 200 kcal, 15g P, 25g C, 4g F, 3g fiber
      const loggedHalf = await s.nutritionAdvanced.logRecipeServing({
        recipeId: created.recipe.id,
        servings: 0.5,
        diaryDate: '2026-09-05',
        mealSlotId: breakfast.id,
      });
      expect(loggedHalf.servings).toBe(0.5);
      expect(loggedHalf.nutrients.energy_kcal?.value).toBe(200);
      expect(loggedHalf.nutrients.protein?.value).toBe(15);
      expect(loggedHalf.nutrients.carbohydrates?.value).toBe(25);
      expect(loggedHalf.nutrients.fat?.value).toBe(4);
      expect(loggedHalf.nutrients.fiber?.value).toBe(3);

      // 3. Edit the recipe later (rename + dramatically increase calories/ingredients)
      s.clock.value = '2026-09-05T15:00:00.000Z';
      const updated = await s.nutritionAdvanced.updateRecipe(
        created.recipe.id,
        {
          name: 'Pancakes protéinés XXL',
          totalServings: 2,
          ingredients: [
            {
              foodProvider: 'INTERNAL',
              foodExternalId: 'oats',
              foodName: 'Flocons d’avoine',
              servingDescription: '200 g',
              servings: 1,
              gramWeight: 200,
              nutrients: {
                energy_kcal: { value: 1200, unit: 'kcal' },
                protein: { value: 80, unit: 'g' },
                carbohydrates: { value: 160, unit: 'g' },
                fat: { value: 24, unit: 'g' },
                fiber: { value: 20, unit: 'g' },
              },
            },
          ],
        },
      );
      expect(updated.nutrition.perServingValues.calories).toBe(600);

      // 4. Assert the previously logged 0.5× diary snapshot is 100% IMMUTABLE
      const diaryOnDay1 = await s.nutritionCore.getDayDiary('2026-09-05');
      const day1Entries = allDiaryEntries(diaryOnDay1);
      expect(day1Entries).toHaveLength(1);
      const originalSnapshot = day1Entries[0]!;
      expect(originalSnapshot.id).toBe(loggedHalf.id);
      expect(originalSnapshot.name).toBe('Pancakes protéinés avoine-banane');
      expect(originalSnapshot.nutrients.energy_kcal?.value).toBe(200);
      expect(originalSnapshot.nutrients.protein?.value).toBe(15);
      expect(originalSnapshot.foodSnapshot?.calories).toBe(200);

      // 5. Logging 0.5× on the next day uses the updated recipe (300 kcal)
      const loggedUpdatedHalf = await s.nutritionAdvanced.logRecipeServing({
        recipeId: created.recipe.id,
        servings: 0.5,
        diaryDate: '2026-09-06',
        mealSlotId: breakfast.id,
      });
      expect(loggedUpdatedHalf.nutrients.energy_kcal?.value).toBe(300);

      // 6. Close & reopen on-disk SQLite v17 -> verify immutability persisted on disk
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);
      const day1After = await s.nutritionCore.getDayDiary('2026-09-05');
      const day2After = await s.nutritionCore.getDayDiary('2026-09-06');
      expect(allDiaryEntries(day1After)[0]?.name).toBe(
        'Pancakes protéinés avoine-banane',
      );
      expect(day1After.dayTotals.calories).toBe(200);
      expect(allDiaryEntries(day2After)[0]?.name).toBe(
        'Pancakes protéinés XXL',
      );
      expect(day2After.dayTotals.calories).toBe(300);
    } finally {
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
