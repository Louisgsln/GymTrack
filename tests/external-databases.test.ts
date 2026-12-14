import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  INTERNAL_FOOD_CATALOG,
  InternalFoodProvider,
} from '../src/features/nutrition/providers/internal';
import {
  DEFAULT_OFF_TIMEOUT_MS,
  DEFAULT_OFF_USER_AGENT,
  OPEN_FOOD_FACTS_SEARCH_URL,
  OpenFoodFactsProvider,
} from '../src/features/nutrition/providers/openFoodFacts';
import { computeFoodQuality } from '../src/features/nutrition/quality';
import { normalizeBarcode } from '../src/features/nutrition/providers/types';
import { RECIPE_LIBRARY_ITEMS } from '../src/data/recipeLibrary';
import { RecipeLibraryView } from '../src/features/planning/RecipeLibraryView';
import {
  DEFAULT_THEMEALDB_TIMEOUT_MS,
  mapTheMealDbMealToRecipe,
  searchExternalRecipes,
  TheMealDbRecipeClient,
  translateFrenchRecipeQuery,
} from '../src/services/externalRecipeDb';
import { setup } from './helpers/database';
import { renderedText } from './helpers/renderedText';

vi.mock('react-native', () => ({
  Text: 'Text',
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

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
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

describe('Extended Offline Food Catalog (120+ foods) & Hardened Open Food Facts', () => {
  it('contains 120+ verified foods with realistic macros, zero quality warnings, and valid EAN-13 barcodes', async () => {
    expect(INTERNAL_FOOD_CATALOG.length).toBeGreaterThanOrEqual(120);

    const ids = new Set<string>();
    const categories = new Set<string>();
    const barcodedItems = [];

    for (const food of INTERNAL_FOOD_CATALOG) {
      expect(ids.has(food.id)).toBe(false);
      ids.add(food.id);
      if (food.category) categories.add(food.category);

      const assessment = computeFoodQuality(food);
      expect(assessment.warnings, `Quality warnings for ${food.id}`).toEqual(
        [],
      );
      expect(assessment.score).toBeGreaterThanOrEqual(85);
      expect(food.servings.length).toBeGreaterThanOrEqual(2);

      if (food.barcode) {
        expect(() => normalizeBarcode(food.barcode!)).not.toThrow();
        barcodedItems.push(food);
      }
    }

    expect(categories.size).toBeGreaterThanOrEqual(10);
    expect(barcodedItems.length).toBeGreaterThanOrEqual(10);

    // Verify InternalFoodProvider resolves French everyday queries & barcodes
    const provider = new InternalFoodProvider();
    expect(
      (await provider.search('baguette')).data.some(
        (f) => f.externalId === 'french-baguette-tradition',
      ),
    ).toBe(true);
    expect(
      (await provider.search('fromage blanc 0')).data.some(
        (f) => f.externalId === 'fromage-blanc-0',
      ),
    ).toBe(true);
    expect(
      (await provider.search('cabillaud')).data.some(
        (f) => f.externalId === 'cod-fillet-cooked',
      ),
    ).toBe(true);

    const barcodeHit = await provider.lookupBarcode('3228857000166');
    expect(barcodeHit.status).toBe('OK');
    expect(barcodeHit.data?.externalId).toBe('sliced-whole-wheat-bread');
  });

  it.each([
    ['fromage-blanc-0', '3270190207924'],
    ['soy-drink-unsweetened', '3029330003533'],
    ['almond-drink-unsweetened', '3229820794532'],
    ['dark-chocolate-85', '3046920028004'],
    ['quaker-oats-ref', '3168930010265'],
  ])(
    'keeps %s and its portions without claiming another product’s EAN',
    async (id, code) => {
      const provider = new InternalFoodProvider();
      const { data: food } = await provider.getById(id);
      expect(food?.servings.length).toBeGreaterThanOrEqual(2);
      expect(food?.barcode).toBeUndefined();
      expect((await provider.lookupBarcode(code)).data).toBeNull();
    },
  );

  it('identifies Orbit, searches in French with a 5s timeout and falls back to cached OFF foods offline', async () => {
    expect(DEFAULT_OFF_USER_AGENT).toContain('Orbit/1.0');
    expect(DEFAULT_OFF_TIMEOUT_MS).toBe(5000);

    const env = await setup();
    try {
      const seenUrls: string[] = [];
      const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
        seenUrls.push(url);
        const headers = init?.headers as Record<string, string>;
        expect(headers['User-Agent']).toBe(DEFAULT_OFF_USER_AGENT);
        if (url.startsWith(OPEN_FOOD_FACTS_SEARCH_URL)) {
          return jsonResponse({
            hits: [
              {
                code: '3033491276606',
                product_name_fr: 'Skyr Nature Bio',
                brands: ['xx:danone'],
                nutriments: {
                  'energy-kcal_100g': 62,
                  proteins_100g: 10.5,
                  carbohydrates_100g: 4,
                  fat_100g: 0.2,
                },
              },
            ],
          });
        }
        return jsonResponse({ hits: [] });
      });

      const off = new OpenFoodFactsProvider({
        fetchFn,
        cacheDb: env.db,
        now: () => env.clock.value,
      });

      const frRes = await off.search('skyr', { language: 'fr' });
      expect(frRes.status).toBe('OK');
      expect(frRes.data).toHaveLength(1);
      expect(seenUrls[0]).toContain(OPEN_FOOD_FACTS_SEARCH_URL);
      expect(new URL(seenUrls[0]!).searchParams.get('langs')).toEqual('fr');

      // Now simulate offline -> falls back to local SQLite food_cache cleanly
      const offlineOff = new OpenFoodFactsProvider({
        fetchFn: vi.fn(),
        isOnline: () => false,
        cacheDb: env.db,
        now: () => env.clock.value,
      });
      const cachedFallback = await offlineOff.search('skyr');
      expect(cachedFallback.status).toBe('OFFLINE');
      expect(cachedFallback.data).toHaveLength(1);
      expect(cachedFallback.data[0]?.barcode).toBe('3033491276606');
    } finally {
      env.close();
    }
  });
});

describe('Extended Recipe Library (60+ FR/EN recipes) & Live TheMealDB Connector', () => {
  it('provides 60+ bilingual FR/EN sport/health recipes across all slots and dietary profiles', () => {
    expect(RECIPE_LIBRARY_ITEMS.length).toBeGreaterThanOrEqual(60);
    expect(
      RECIPE_LIBRARY_ITEMS.filter((r) => r.mealSlots.includes('BREAKFAST'))
        .length,
    ).toBeGreaterThanOrEqual(12);
    expect(
      RECIPE_LIBRARY_ITEMS.filter((r) => r.mealSlots.includes('LUNCH')).length,
    ).toBeGreaterThanOrEqual(15);
    expect(
      RECIPE_LIBRARY_ITEMS.filter((r) => r.mealSlots.includes('DINNER')).length,
    ).toBeGreaterThanOrEqual(15);
    expect(
      RECIPE_LIBRARY_ITEMS.filter((r) => r.mealSlots.includes('SNACKS')).length,
    ).toBeGreaterThanOrEqual(10);
    expect(
      RECIPE_LIBRARY_ITEMS.filter((r) => r.dietaryTags.includes('vegan'))
        .length,
    ).toBeGreaterThanOrEqual(10);
    expect(
      RECIPE_LIBRARY_ITEMS.filter((r) => r.prepMinutes <= 15).length,
    ).toBeGreaterThanOrEqual(30);
  });

  it('maps TheMealDB v1 payloads with real estimated macros, allergens, timeout 5s, and offline fallback', async () => {
    expect(DEFAULT_THEMEALDB_TIMEOUT_MS).toBe(5000);

    const sampleMeal = {
      idMeal: '52772',
      strMeal: 'Teriyaki Chicken Casserole',
      strCategory: 'Chicken',
      strArea: 'Japanese',
      strInstructions:
        'Preheat oven to 180C.\nCook chicken breast with soy sauce and rice.\nServe hot with steamed broccoli.',
      strMealThumb:
        'https://www.themealdb.com/images/media/meals/wvpsxx1468256321.jpg',
      strSource: 'https://example.com/teriyaki',
      strIngredient1: 'Chicken Breast',
      strMeasure1: '300g',
      strIngredient2: 'White Rice',
      strMeasure2: '200g',
      strIngredient3: 'Broccoli',
      strMeasure3: '150g',
      strIngredient4: 'Soy Sauce',
      strMeasure4: '2 tbsp',
    };

    const mapped = mapTheMealDbMealToRecipe(sampleMeal);
    expect(mapped).not.toBeNull();
    expect(mapped!.id).toBe('themealdb:52772');
    expect(mapped!.externalSource).toBe('THEMEALDB');
    expect(mapped!.ingredients).toHaveLength(4);
    expect(mapped!.allergens).toContain('soy');
    expect(mapped!.allergens).toContain('gluten');
    expect(mapped!.nutrientsPerServing.energy_kcal?.value).toBeGreaterThan(250);
    expect(mapped!.nutrientsPerServing.protein?.value).toBeGreaterThan(35);

    const fetchFn = vi.fn(async (url: string) => {
      expect(url).toContain('/search.php?s=teriyaki');
      return jsonResponse({ meals: [sampleMeal] });
    });

    const liveRes = await searchExternalRecipes('teriyaki', { fetchFn });
    expect(liveRes.status).toBe('OK');
    expect(liveRes.recipes).toHaveLength(1);
    expect(liveRes.recipes[0]?.title).toBe('Teriyaki Chicken Casserole');

    // Offline fallback never hits fetch
    const offlineFetch = vi.fn();
    const offlineClient = new TheMealDbRecipeClient({
      fetchFn: offlineFetch,
      isOnline: () => false,
    });
    const offlineRes = await offlineClient.search('chicken');
    expect(offlineRes.status).toBe('OFFLINE');
    expect(offlineRes.recipes).toEqual([]);
    expect(offlineFetch).not.toHaveBeenCalled();

    // Network failure degrades cleanly to UNAVAILABLE
    const brokenRes = await searchExternalRecipes('chicken', {
      fetchFn: async () => {
        throw new Error('Network error');
      },
    });
    expect(brokenRes.status).toBe('UNAVAILABLE');
    expect(brokenRes.recipes).toEqual([]);
  });

  it('wires online TheMealDB search & import button in RecipeLibraryView', async () => {
    const sample = mapTheMealDbMealToRecipe({
      idMeal: '52800',
      strMeal: 'Mediterranean Salmon Bowl',
      strCategory: 'Seafood',
      strArea: 'Greek',
      strInstructions: 'Bake salmon.\nServe over rice with olive oil.',
      strIngredient1: 'Salmon',
      strMeasure1: '200g',
      strIngredient2: 'White Rice',
      strMeasure2: '150g',
    })!;
    const onSearchExternalRecipes = vi.fn(async () => ({
      provider: 'THEMEALDB' as const,
      status: 'OK' as const,
      recipes: [sample],
    }));
    const onImportExternalRecipe = vi.fn();

    await act(async () => {
      root = create(
        React.createElement(RecipeLibraryView, {
          recipes: RECIPE_LIBRARY_ITEMS,
          locale: 'fr',
          onSearchExternalRecipes,
          onImportExternalRecipe,
        }),
      );
    });

    const nodes = (type: string) =>
      root!.root.findAll((n) => String(n.type) === type);
    const searchInput = nodes('TextInput').find(
      (n) =>
        n.props.accessibilityLabel ===
        'Rechercher une recette ou un ingrédient',
    );
    expect(searchInput).toBeDefined();
    await act(async () => {
      searchInput!.props.onChangeText('salmon');
    });

    const onlineBtn = nodes('Pressable').find(
      (n) => n.props.accessibilityLabel === 'Rechercher en ligne (TheMealDB)',
    );
    expect(onlineBtn).toBeDefined();
    await act(async () => {
      await onlineBtn!.props.onPress();
    });

    expect(onSearchExternalRecipes).toHaveBeenCalledWith('salmon');
    const visibleText = nodes('Text')
      .map((n) => renderedText(n))
      .join('\n');
    expect(visibleText).toContain('Mediterranean Salmon Bowl');
    expect(visibleText).toContain('TheMealDB');

    const importBtn = nodes('Pressable').find(
      (n) =>
        n.props.accessibilityLabel ===
        'Importer la recette — Mediterranean Salmon Bowl',
    );
    expect(importBtn).toBeDefined();
    await act(async () => {
      await importBtn!.props.onPress();
    });
    expect(onImportExternalRecipe).toHaveBeenCalledWith(sample);
  });

  it('translates French queries for TheMealDB and surfaces honest English/estimated-macros metadata (P1-10)', async () => {
    expect(translateFrenchRecipeQuery('poulet')).toEqual({
      query: 'poulet',
      translatedQuery: 'chicken',
      wasTranslated: true,
    });
    expect(translateFrenchRecipeQuery('saumon')).toEqual({
      query: 'saumon',
      translatedQuery: 'salmon',
      wasTranslated: true,
    });
    expect(translateFrenchRecipeQuery('pâtes')).toEqual({
      query: 'pâtes',
      translatedQuery: 'pasta',
      wasTranslated: true,
    });
    expect(translateFrenchRecipeQuery('bœuf')).toEqual({
      query: 'bœuf',
      translatedQuery: 'beef',
      wasTranslated: true,
    });
    expect(translateFrenchRecipeQuery('riz')).toEqual({
      query: 'riz',
      translatedQuery: 'rice',
      wasTranslated: true,
    });
    expect(translateFrenchRecipeQuery('teriyaki')).toEqual({
      query: 'teriyaki',
      translatedQuery: 'teriyaki',
      wasTranslated: false,
    });

    const requestedUrls: string[] = [];
    const fetchFn = vi.fn(async (url: string) => {
      requestedUrls.push(url);
      return jsonResponse({
        meals: [
          {
            idMeal: '52999',
            strMeal: 'Lemon Herb Chicken',
            strCategory: 'Chicken',
            strArea: 'French',
            strInstructions: 'Season chicken.\nRoast until cooked.',
            strIngredient1: 'Chicken Breast',
            strMeasure1: '300g',
          },
        ],
      });
    });

    const res = await searchExternalRecipes('poulet', { fetchFn });
    expect(requestedUrls[0]).toContain('/search.php?s=chicken');
    expect(res.status).toBe('OK');
    expect(res.translatedQuery).toBe('chicken');
    expect(res.sourceLanguage).toBe('en');
    expect(res.macrosEstimated).toBe(true);
    expect(res.recipes[0]?.sourceLanguage).toBe('en');
    expect(res.recipes[0]?.macrosEstimated).toBe(true);
    expect(res.recipes[0]?.descriptionFr).toContain('macros estimées');

    // UI shows honest external EN + estimated macros notice and translated query
    const onSearchExternalRecipes = vi.fn(async () => res);
    await act(async () => {
      root = create(
        React.createElement(RecipeLibraryView, {
          recipes: RECIPE_LIBRARY_ITEMS,
          locale: 'fr',
          onSearchExternalRecipes,
        }),
      );
    });
    const nodes = (type: string) =>
      root!.root.findAll((n) => String(n.type) === type);
    const searchInput = nodes('TextInput').find(
      (n) =>
        n.props.accessibilityLabel ===
        'Rechercher une recette ou un ingrédient',
    );
    await act(async () => {
      searchInput!.props.onChangeText('poulet');
    });
    const onlineBtn = nodes('Pressable').find(
      (n) => n.props.accessibilityLabel === 'Rechercher en ligne (TheMealDB)',
    );
    await act(async () => {
      await onlineBtn!.props.onPress();
    });

    const visibleText = nodes('Text')
      .map((n) => renderedText(n))
      .join('\n');
    expect(visibleText).toContain('Source externe anglophone (TheMealDB)');
    expect(visibleText).toContain('Macros estimées');
    expect(visibleText).toContain('« poulet » → « chicken »');
  });
});
