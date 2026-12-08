import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import {
  mealsRecipesEn,
  mealsRecipesFr,
  tMealsRecipes,
} from '../src/i18n/mealsRecipes';
import { SavedMealsView } from '../src/features/nutrition/SavedMealsView';
import { RecipeEditor } from '../src/features/nutrition/RecipeEditor';
import { BulkIngredientImport } from '../src/features/nutrition/BulkIngredientImport';
import type { SavedMealWithItems } from '../src/services/savedMeals';

vi.mock('react-native', () => ({
  Text: 'Text',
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

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findField = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeText(label: string, value: string) {
  const input = findField(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const NOW = '2026-09-15T12:00:00.000Z';

const SAMPLE_SAVED_MEAL: SavedMealWithItems = {
  meal: {
    id: '00000000-0000-4000-8000-000000000201',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    name: 'Bowl Poulet',
    description: 'Déjeuner standard',
    defaultMealSlotId: null,
    archived: false,
    deletedAt: null,
  },
  items: [
    {
      id: '00000000-0000-4000-8000-000000000202',
      ownerId: OWNER_ID,
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
      savedMealId: '00000000-0000-4000-8000-000000000201',
      position: 0,
      foodProvider: 'INTERNAL',
      foodName: 'Blanc de poulet cuit',
      servingDescription: '200 g',
      servings: 2,
      nutrients: {
        energy_kcal: { value: 400, unit: 'kcal' },
        protein: { value: 50, unit: 'g' },
        carbohydrates: { value: 30, unit: 'g' },
        fat: { value: 8, unit: 'g' },
      },
      foodSnapshot: {
        name: 'Blanc de poulet cuit',
        calories: 400,
        protein: 50,
        carbs: 30,
        fat: 8,
      },
      deletedAt: null,
    },
  ],
  totalNutrients: {
    energy_kcal: { value: 400, unit: 'kcal' },
    protein: { value: 50, unit: 'g' },
    carbohydrates: { value: 30, unit: 'g' },
    fat: { value: 8, unit: 'g' },
  },
  totalValues: {
    calories: 400,
    proteinG: 50,
    carbsG: 30,
    fatG: 8,
  },
  itemCount: 1,
};

describe('mealsRecipes i18n parity & collision safety', () => {
  it('maintains 100% FR/EN parity, mealsRecipes.* prefix, and is integrated into messages.ts', () => {
    const frKeys = Object.keys(
      mealsRecipesFr,
    ).sort() as (keyof typeof mealsRecipesFr)[];
    const enKeys = Object.keys(mealsRecipesEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(20);

    for (const key of frKeys) {
      expect(key.startsWith('mealsRecipes.')).toBe(true);
      expect(baseFr[key]).toBe(mealsRecipesFr[key]);
      expect(baseEn[key]).toBe(mealsRecipesEn[key]);
      expect(mealsRecipesFr[key].trim().length).toBeGreaterThan(0);
      expect(mealsRecipesEn[key].trim().length).toBeGreaterThan(0);
    }

    expect(
      tMealsRecipes('en', 'mealsRecipes.savedMeals.itemCount', { count: 3 }),
    ).toBe('3 item(s)');
  });
});

describe('SavedMealsView UI', () => {
  it('displays macro summaries, updates scaled macros live, logs with chosen scale, and confirms delete', async () => {
    const onLogSavedMeal = vi.fn();
    const onDeleteSavedMeal = vi.fn();

    await mount(
      <SavedMealsView
        savedMeals={[SAMPLE_SAVED_MEAL]}
        locale="en"
        onLogSavedMeal={onLogSavedMeal}
        onDeleteSavedMeal={onDeleteSavedMeal}
      />,
    );

    expect(allText()).toContain('Bowl Poulet');
    expect(allText()).toContain('400 kcal');

    // Switch scale to 1.5× -> 600 kcal, 75g protein
    await tap('1.5× (Bowl Poulet)');
    expect(allText()).toContain('600 kcal');
    expect(allText()).toContain('P 75g');

    await tap('Log meal — Bowl Poulet');
    expect(onLogSavedMeal).toHaveBeenCalledWith(SAMPLE_SAVED_MEAL.meal.id, 1.5);

    // Two-step delete confirmation
    await tap('Delete — Bowl Poulet');
    expect(allText()).toContain('Delete this saved meal?');
    expect(onDeleteSavedMeal).not.toHaveBeenCalled();

    await tap('Cancel');
    expect(onDeleteSavedMeal).not.toHaveBeenCalled();

    await tap('Delete — Bowl Poulet');
    await tap('Confirm delete');
    expect(onDeleteSavedMeal).toHaveBeenCalledWith(SAMPLE_SAVED_MEAL.meal.id);
  });
});

describe('RecipeEditor UI', () => {
  it('computes live total, per-serving, and per-100g macros without fabricating unknown micros, saves, and logs servings', async () => {
    const onSave = vi.fn();
    const onLogServing = vi.fn();

    await mount(
      <RecipeEditor locale="en" onSave={onSave} onLogServing={onLogServing} />,
    );

    // Validation blocks saving without name
    await tap('Save recipe');
    expect(onSave).not.toHaveBeenCalled();
    expect(allText()).toContain('Recipe name is required.');

    await typeText('Recipe name', 'Oat Protein Bowl');
    await typeText('Total servings', '2');
    await typeText('Total cooked weight in g (optional)', '400');

    // Add ingredient (leave fiber blank to verify unknown micro displays —)
    await typeText('Ingredient name', 'Oats');
    await typeText('Calories (kcal)', '380');
    await typeText('Protein (g)', '14');
    await typeText('Carbs (g)', '66');
    await typeText('Fat (g)', '6');
    await tap('Add ingredient');

    const text = allText();
    expect(text).toContain('380 kcal');
    expect(text).toContain('190 kcal');
    expect(text).toContain('95 kcal');
    expect(text).toContain('Fib —g');

    await typeText(
      'Instructions (one step per line, optional)',
      'Mix oats\nServe warm',
    );
    await tap('Save recipe');

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0]?.[0]).toMatchObject({
      name: 'Oat Protein Bowl',
      totalServings: 2,
      totalYieldGrams: 400,
      instructions: ['Mix oats', 'Serve warm'],
    });
    expect(onSave.mock.calls[0]?.[0].ingredients).toHaveLength(1);

    // Log fractional serving
    await typeText('Servings to log', '0.5');
    await tap('Log to diary');
    expect(onLogServing).toHaveBeenCalledWith(0.5);
  });
});

describe('BulkIngredientImport UI', () => {
  it('parses bulk lines into editable preview and enforces explicit confirmation gate (never auto-saves)', async () => {
    const onConfirmImport = vi.fn();

    await mount(
      <BulkIngredientImport locale="en" onConfirmImport={onConfirmImport} />,
    );

    await typeText(
      'Paste ingredients (one per line)',
      '200g chicken breast\n1/2 cup oats',
    );
    await tap('Parse & preview');

    expect(onConfirmImport).not.toHaveBeenCalled();
    expect(allText()).toContain('Preview before confirmation (2)');

    // Confirm button MUST be disabled before toggling confirmation
    const confirmBtnBefore = findButton('Confirm & import');
    expect(confirmBtnBefore?.props.disabled).toBe(true);

    // Edit recipe name & first proposal quantity
    await typeText('Recipe name to create', 'Meal Prep Bowl');
    await typeText('Quantity #1', '250');

    await tap('I reviewed the quantities and ingredients');
    await tap('Confirm & import');

    expect(onConfirmImport).toHaveBeenCalledTimes(1);
    expect(onConfirmImport.mock.calls[0]?.[0]).toMatchObject({
      confirmed: true,
      sourceType: 'BULK_IMPORT',
      recipeName: 'Meal Prep Bowl',
    });
    expect(
      onConfirmImport.mock.calls[0]?.[0].proposals[0]?.parsedQuantity,
    ).toBe(250);
  });

  it('validates JSON-LD schema errors and imports valid HTML JSON-LD only after explicit confirmation', async () => {
    const onConfirmImport = vi.fn();

    await mount(
      <BulkIngredientImport
        locale="en"
        initialMode="WEB_JSONLD"
        onConfirmImport={onConfirmImport}
      />,
    );

    await typeText(
      'Paste a schema.org/Recipe JSON-LD block or HTML snippet',
      JSON.stringify({ '@type': 'BlogPosting', name: 'Not a recipe' }),
    );
    await tap('Parse & preview');
    expect(allText()).toContain('Unsupported schema');
    expect(onConfirmImport).not.toHaveBeenCalled();

    const validHtml = `<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Recipe',
      name: 'Greek Yogurt Parfait',
      recipeYield: '2 servings',
      recipeIngredient: ['200 g Greek yogurt', '50 g oats'],
      recipeInstructions: ['Layer yogurt and oats.'],
    })}</script>`;

    await typeText(
      'Paste a schema.org/Recipe JSON-LD block or HTML snippet',
      validHtml,
    );
    await typeText('Source URL (optional)', 'https://recipes.example/parfait');
    await tap('Parse & preview');

    expect(onConfirmImport).not.toHaveBeenCalled();
    expect(allText()).toContain('Preview before confirmation (2)');

    await tap('I reviewed the quantities and ingredients');
    await tap('Confirm & import');

    expect(onConfirmImport).toHaveBeenCalledTimes(1);
    expect(onConfirmImport.mock.calls[0]?.[0]).toMatchObject({
      confirmed: true,
      sourceType: 'WEB_JSONLD',
      recipeName: 'Greek Yogurt Parfait',
      totalServings: 2,
      sourceUrl: 'https://recipes.example/parfait',
      instructions: ['Layer yogurt and oats.'],
    });
  });
});
