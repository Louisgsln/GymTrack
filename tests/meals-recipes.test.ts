import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  computeRecipeNutrition,
  parseBulkIngredientLines,
  parseWebRecipeJsonLd,
  sumItemNutrients,
} from '../src/features/nutrition/recipes';
import { RestaurantFoodProvider } from '../src/features/nutrition/providers/restaurant';
import { ensureDefaultMealSlots } from '../src/services/mealSlots';
import { getDayDiary, quickAddNutrition } from '../src/services/nutritionDiary';
import {
  confirmAndCreateImportedRecipe,
  createRecipe,
  deleteRecipe,
  getRecipeWithIngredients,
  listRecipes,
  logRecipeServing,
  matchBulkIngredients,
  updateRecipe,
} from '../src/services/recipes';
import {
  createSavedMeal,
  deleteSavedMeal,
  getSavedMealWithItems,
  listSavedMeals,
  logSavedMeal,
  saveDiarySlotAsSavedMeal,
  updateSavedMeal,
} from '../src/services/savedMeals';
import type { Nutrients } from '../src/types/nutrition';
import type { RestaurantDatasetItem } from '../src/types/nutritionAdvanced';
import { DomainError } from '../src/utils/errors';
import { setup } from './helpers/database';

const tempDirs: string[] = [];

function tempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'gymtrack-meals-recipes-'));
  tempDirs.push(dir);
  return join(dir, 'gymtrack.sqlite');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

async function expectDomainError(
  work: Promise<unknown> | (() => unknown),
  code: DomainError['code'],
): Promise<void> {
  try {
    if (typeof work === 'function') {
      await work();
    } else {
      await work;
    }
    throw new Error(`Expected DomainError(${code}) but succeeded`);
  } catch (error) {
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe(code);
  }
}

describe('Recipes nutrition math & parsers (§71–§74)', () => {
  it('sums item nutrients losslessly and preserves unknown micros as undefined (never implicit 0)', () => {
    const totaled = sumItemNutrients([
      {
        nutrients: {
          energy_kcal: { value: 200, unit: 'kcal' },
          protein: { value: 20, unit: 'g' },
          sodium: { value: 500, unit: 'mg' },
        },
      },
      {
        nutrients: {
          energy_kcal: { value: 150, unit: 'kcal' },
          protein: { value: 10000, unit: 'mg' }, // 10 g converted cleanly
          sodium: { value: 0.25, unit: 'g' }, // 250 mg converted cleanly
          iron: { value: 2.4, unit: 'mg' },
        },
      },
      {
        deletedAt: '2026-09-05T12:00:00.000Z',
        nutrients: {
          energy_kcal: { value: 999, unit: 'kcal' },
        },
      },
    ]);

    expect(totaled.energy_kcal).toEqual({ value: 350, unit: 'kcal' });
    expect(totaled.protein?.value).toBeCloseTo(30, 8);
    expect(totaled.protein?.unit).toBe('g');
    expect(totaled.sodium?.value).toBeCloseTo(750, 8);
    expect(totaled.sodium?.unit).toBe('mg');
    expect(totaled.iron).toEqual({ value: 2.4, unit: 'mg' });
    expect(totaled.vitamin_d).toBeUndefined();
    expect(totaled.fiber).toBeUndefined();
  });

  it('computes total, per-serving, and per-100g recipe nutrition and rejects totalServings <= 0', () => {
    const ingredients: { nutrients: Nutrients }[] = [
      {
        nutrients: {
          energy_kcal: { value: 400, unit: 'kcal' as const },
          protein: { value: 40, unit: 'g' as const },
          carbohydrates: { value: 50, unit: 'g' as const },
          fat: { value: 10, unit: 'g' as const },
          fiber: { value: 8, unit: 'g' as const },
        },
      },
      {
        nutrients: {
          energy_kcal: { value: 200, unit: 'kcal' as const },
          protein: { value: 20, unit: 'g' as const },
          carbohydrates: { value: 10, unit: 'g' as const },
          fat: { value: 8, unit: 'g' as const },
        },
      },
    ];

    const summary = computeRecipeNutrition(
      { totalServings: 4, totalYieldGrams: 600 },
      ingredients,
    );

    expect(summary.totalNutrients.energy_kcal?.value).toBe(600);
    expect(summary.perServingNutrients.energy_kcal?.value).toBe(150);
    expect(summary.perServingNutrients.protein?.value).toBe(15);
    expect(summary.perServingNutrients.fiber?.value).toBe(2);
    expect(summary.perServingNutrients.vitamin_c).toBeUndefined();
    expect(summary.per100gNutrients?.energy_kcal?.value).toBe(100);
    expect(summary.per100gNutrients?.protein?.value).toBe(10);
    expect(summary.partialNutrientKeys).toEqual(['fiber']);

    expect(() =>
      computeRecipeNutrition({ totalServings: 0 }, ingredients),
    ).toThrow(DomainError);
    try {
      computeRecipeNutrition({ totalServings: -2 }, ingredients);
    } catch (error) {
      expect((error as DomainError).code).toBe('INVALID_SERVING');
    }
  });

  it('parses FR and EN bulk ingredient lines with units, fractions, and decimals', () => {
    const proposals = parseBulkIngredientLines(`
      - 200g blanc de poulet
      1.5 kg pommes de terre
      250 ml lait entier
      25 cl crème fraîche
      0,5 l bouillon de légumes
      4 oz salmon fillet
      1/2 cup rolled oats
      1 1/2 tbsp olive oil
      2 c. à s. d'huile d'olive
      1 c. à c. de miel
      2,5 cc cannelle
      3 cs yaourt grec
      2 pièces oeufs entiers
      ½ avocat
      sel et poivre
    `);

    expect(proposals).toHaveLength(15);
    for (const proposal of proposals) {
      expect(proposal.requiresConfirmation).toBe(true);
    }

    expect(proposals[0]).toMatchObject({
      parsedQuantity: 200,
      parsedUnit: 'g',
      queryText: 'blanc de poulet',
      confidence: 'HIGH',
    });
    expect(proposals[1]).toMatchObject({
      parsedQuantity: 1.5,
      parsedUnit: 'kg',
      queryText: 'pommes de terre',
    });
    expect(proposals[2]).toMatchObject({
      parsedQuantity: 250,
      parsedUnit: 'ml',
      queryText: 'lait entier',
    });
    expect(proposals[3]).toMatchObject({
      parsedQuantity: 25,
      parsedUnit: 'cl',
      queryText: 'crème fraîche',
    });
    expect(proposals[4]).toMatchObject({
      parsedQuantity: 0.5,
      parsedUnit: 'l',
      queryText: 'bouillon de légumes',
    });
    expect(proposals[5]).toMatchObject({
      parsedQuantity: 4,
      parsedUnit: 'oz',
      queryText: 'salmon fillet',
    });
    expect(proposals[6]).toMatchObject({
      parsedQuantity: 0.5,
      parsedUnit: 'cup',
      queryText: 'rolled oats',
    });
    expect(proposals[7]).toMatchObject({
      parsedQuantity: 1.5,
      parsedUnit: 'tbsp',
      queryText: 'olive oil',
    });
    expect(proposals[8]).toMatchObject({
      parsedQuantity: 2,
      parsedUnit: 'tbsp',
      queryText: "huile d'olive",
    });
    expect(proposals[9]).toMatchObject({
      parsedQuantity: 1,
      parsedUnit: 'tsp',
      queryText: 'miel',
    });
    expect(proposals[10]).toMatchObject({
      parsedQuantity: 2.5,
      parsedUnit: 'tsp',
      queryText: 'cannelle',
    });
    expect(proposals[11]).toMatchObject({
      parsedQuantity: 3,
      parsedUnit: 'tbsp',
      queryText: 'yaourt grec',
    });
    expect(proposals[12]).toMatchObject({
      parsedQuantity: 2,
      parsedUnit: 'piece',
      queryText: 'oeufs entiers',
    });
    expect(proposals[13]).toMatchObject({
      parsedQuantity: 0.5,
      parsedUnit: null,
      queryText: 'avocat',
      confidence: 'MEDIUM',
    });
    expect(proposals[14]).toMatchObject({
      parsedQuantity: null,
      parsedUnit: null,
      queryText: 'sel et poivre',
      confidence: 'LOW',
    });
  });

  it('parses schema.org/Recipe JSON-LD from raw JSON, HTML script tags, and @graph arrays', () => {
    const html = `
      <!doctype html>
      <html>
        <head>
          <script type="application/ld+json">
            {
              "@context": "https://schema.org",
              "@graph": [
                { "@type": "WebPage", "name": "Blog" },
                {
                  "@type": ["CreativeWork", "Recipe"],
                  "name": "Bowl Poulet Riz",
                  "description": "High-protein lunch bowl",
                  "recipeYield": "3 portions",
                  "prepTime": "PT15M",
                  "cookTime": "PT1H10M",
                  "recipeIngredient": [
                    "300 g blanc de poulet cuit",
                    "250 g riz blanc cuit"
                  ],
                  "recipeInstructions": [
                    { "@type": "HowToStep", "text": "Cook the rice." },
                    {
                      "@type": "HowToSection",
                      "itemListElement": [
                        { "@type": "HowToStep", "text": "Slice and assemble." }
                      ]
                    }
                  ]
                }
              ]
            }
          </script>
        </head>
      </html>
    `;

    const draft = parseWebRecipeJsonLd(html, 'https://example.com/bowl-poulet');
    expect(draft.requiresConfirmation).toBe(true);
    expect(draft.name).toBe('Bowl Poulet Riz');
    expect(draft.description).toBe('High-protein lunch bowl');
    expect(draft.totalServings).toBe(3);
    expect(draft.prepMinutes).toBe(15);
    expect(draft.cookMinutes).toBe(70);
    expect(draft.sourceUrl).toBe('https://example.com/bowl-poulet');
    expect(draft.instructions).toEqual([
      'Cook the rice.',
      'Slice and assemble.',
    ]);
    expect(draft.rawIngredients).toHaveLength(2);
    expect(draft.proposals).toHaveLength(2);
    expect(draft.proposals[0]?.parsedQuantity).toBe(300);
    expect(draft.proposals[0]?.requiresConfirmation).toBe(true);
  });

  it('rejects unsupported schemas and malformed JSON-LD imports cleanly', async () => {
    await expectDomainError(
      () =>
        parseWebRecipeJsonLd(
          JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Article',
            name: 'Not a recipe',
          }),
        ),
      'UNSUPPORTED_RECIPE_SCHEMA',
    );

    await expectDomainError(
      () => parseWebRecipeJsonLd('<html><body>No ld+json here</body></html>'),
      'UNSUPPORTED_RECIPE_SCHEMA',
    );

    await expectDomainError(
      () => parseWebRecipeJsonLd('{not valid json'),
      'INVALID_RECIPE_IMPORT',
    );

    await expectDomainError(
      () =>
        parseWebRecipeJsonLd(
          JSON.stringify({
            '@type': 'Recipe',
            name: 'Empty Recipe',
            recipeIngredient: [],
          }),
        ),
      'INVALID_RECIPE_IMPORT',
    );

    await expectDomainError(
      () =>
        parseWebRecipeJsonLd(
          JSON.stringify({
            '@type': 'Recipe',
            name: 'Valid Recipe',
            recipeIngredient: ['100g oats'],
          }),
          'javascript:alert(1)',
        ),
      'INVALID_RECIPE_IMPORT',
    );
  });
});

describe('Saved Meals service on SQLite v10 (§70)', () => {
  it('supports CRUD, save-from-diary, atomic scaled logging, snapshot immutability, and idempotent receipt', async () => {
    const sys = await setup();
    const slots = await ensureDefaultMealSlots(sys.db, sys.repo, sys.ownerId);
    const lunchSlot = slots.find((s) => s.key === 'LUNCH')!;

    await expectDomainError(
      createSavedMeal(sys.db, sys.repo, sys.ownerId, {
        name: 'Empty',
        items: [],
      }),
      'EMPTY_SAVED_MEAL',
    );

    const created = await createSavedMeal(sys.db, sys.repo, sys.ownerId, {
      name: 'Post-Workout Plate',
      description: 'Chicken & rice',
      defaultMealSlotId: lunchSlot.id,
      tags: ['high-protein'],
      items: [
        {
          foodProvider: 'INTERNAL',
          foodExternalId: 'chicken-breast-cooked',
          foodName: 'Blanc de poulet cuit',
          servingDescription: '150 g',
          servings: 1.5,
          nutrients: {
            energy_kcal: { value: 247.5, unit: 'kcal' },
            protein: { value: 46.5, unit: 'g' },
            carbohydrates: { value: 0, unit: 'g' },
            fat: { value: 5.4, unit: 'g' },
          },
        },
        {
          foodProvider: 'INTERNAL',
          foodExternalId: 'white-rice-cooked',
          foodName: 'Riz blanc cuit',
          servingDescription: '200 g',
          servings: 2,
          nutrients: {
            energy_kcal: { value: 260, unit: 'kcal' },
            protein: { value: 5.4, unit: 'g' },
            carbohydrates: { value: 56.4, unit: 'g' },
            fat: { value: 0.6, unit: 'g' },
            fiber: { value: 0.8, unit: 'g' },
          },
        },
      ],
    });

    expect(created.itemCount).toBe(2);
    expect(created.totalValues.calories).toBeCloseTo(507.5, 5);
    expect(created.totalValues.proteinG).toBeCloseTo(51.9, 5);
    expect(created.totalValues.vitaminDMcg).toBeUndefined();

    const listed = await listSavedMeals(sys.db, sys.repo, sys.ownerId, {
      search: 'post-workout',
    });
    expect(listed).toHaveLength(1);
    expect(listed[0]?.meal.id).toBe(created.meal.id);

    // Log at 1.5× scale with idempotency requestId
    const loggedFirst = await logSavedMeal(sys.db, sys.repo, sys.ownerId, {
      savedMealId: created.meal.id,
      diaryDate: '2026-09-05',
      scale: 1.5,
      requestId: 'req-saved-meal-1',
    });
    expect(loggedFirst).toHaveLength(2);
    expect(loggedFirst[0]?.mealSlotId).toBe(lunchSlot.id);
    expect(loggedFirst[0]?.nutrients.energy_kcal?.value).toBeCloseTo(
      247.5 * 1.5,
      5,
    );
    expect(loggedFirst[0]?.foodSnapshot?.calories).toBeCloseTo(247.5 * 1.5, 5);
    expect(loggedFirst[1]?.nutrients.carbohydrates?.value).toBeCloseTo(
      56.4 * 1.5,
      5,
    );

    // Replaying with the same requestId returns the exact same entries without duplicating
    const loggedReplay = await logSavedMeal(sys.db, sys.repo, sys.ownerId, {
      savedMealId: created.meal.id,
      diaryDate: '2026-09-05',
      scale: 1.5,
      requestId: 'req-saved-meal-1',
    });
    expect(loggedReplay.map((e) => e.id)).toEqual(loggedFirst.map((e) => e.id));

    const diaryBeforeEdit = await getDayDiary(
      sys.db,
      sys.repo,
      sys.ownerId,
      '2026-09-05',
    );
    expect(diaryBeforeEdit.dayTotals.entryCount).toBe(2);

    // Update and then delete the saved meal: logged diary entries MUST remain immutable!
    const updated = await updateSavedMeal(
      sys.db,
      sys.repo,
      sys.ownerId,
      created.meal.id,
      {
        name: 'Updated Plate',
        items: [
          {
            foodProvider: 'CUSTOM',
            foodName: 'Completely Different Item',
            servingDescription: '50 g',
            servings: 1,
            nutrients: {
              energy_kcal: { value: 999, unit: 'kcal' },
              protein: { value: 1, unit: 'g' },
            },
          },
        ],
      },
    );
    expect(updated.meal.name).toBe('Updated Plate');
    expect(updated.itemCount).toBe(1);

    await deleteSavedMeal(sys.db, sys.repo, sys.ownerId, created.meal.id);
    await expectDomainError(
      getSavedMealWithItems(sys.db, sys.repo, sys.ownerId, created.meal.id),
      'SAVED_MEAL_NOT_FOUND',
    );

    const diaryAfterDelete = await getDayDiary(
      sys.db,
      sys.repo,
      sys.ownerId,
      '2026-09-05',
    );
    expect(diaryAfterDelete.dayTotals.entryCount).toBe(2);
    expect(diaryAfterDelete.dayTotals.calories).toBeCloseTo(507.5 * 1.5, 5);

    // Save diary slot as a new saved meal
    await quickAddNutrition(sys.db, sys.repo, sys.ownerId, {
      diaryDate: '2026-09-06',
      mealSlotId: lunchSlot.id,
      label: 'Skyr Bowl',
      calories: 180,
      protein: 22,
      carbs: 15,
      fat: 2,
    });
    const fromSlot = await saveDiarySlotAsSavedMeal(
      sys.db,
      sys.repo,
      sys.ownerId,
      {
        diaryDate: '2026-09-06',
        mealSlotId: lunchSlot.id,
        name: 'Snapshot Lunch',
      },
    );
    expect(fromSlot.itemCount).toBe(1);
    expect(fromSlot.totalValues.calories).toBe(180);

    // Verify sync_queue recorded saved_meals & saved_meal_items
    const queueKinds = await sys.db.all<{ entity_type: string }>(
      'SELECT DISTINCT entity_type FROM sync_queue WHERE owner_id = ?',
      [sys.ownerId],
    );
    const kindSet = new Set(queueKinds.map((row) => row.entity_type));
    expect(kindSet.has('saved_meals')).toBe(true);
    expect(kindSet.has('saved_meal_items')).toBe(true);
    expect(kindSet.has('food_diary_entries')).toBe(true);

    sys.close();
  });
});

describe('Recipes service & import confirmation gate on SQLite v10 (§71–§74)', () => {
  it('supports recipe CRUD, recalculation, fractional serving logging, immutability, and idempotency', async () => {
    const sys = await setup();
    const slots = await ensureDefaultMealSlots(sys.db, sys.repo, sys.ownerId);
    const dinnerSlot = slots.find((s) => s.key === 'DINNER')!;

    await expectDomainError(
      createRecipe(sys.db, sys.repo, sys.ownerId, {
        name: 'No Ingredients',
        totalServings: 2,
        ingredients: [],
      }),
      'EMPTY_RECIPE_INGREDIENTS',
    );

    const created = await createRecipe(sys.db, sys.repo, sys.ownerId, {
      name: 'Protein Pancakes',
      totalServings: 4,
      totalYieldGrams: 400,
      instructions: ['Whisk ingredients', 'Cook on medium heat'],
      ingredients: [
        {
          foodProvider: 'INTERNAL',
          foodExternalId: 'rolled-oats',
          foodName: "Flocons d'avoine",
          servingDescription: '100 g',
          servings: 1,
          gramWeight: 100,
          nutrients: {
            energy_kcal: { value: 380, unit: 'kcal' },
            protein: { value: 13, unit: 'g' },
            carbohydrates: { value: 68, unit: 'g' },
            fat: { value: 7, unit: 'g' },
            fiber: { value: 10, unit: 'g' },
          },
        },
        {
          foodProvider: 'INTERNAL',
          foodExternalId: 'whole-egg',
          foodName: 'Oeuf entier',
          servingDescription: '2 oeufs',
          servings: 2,
          gramWeight: 100,
          nutrients: {
            energy_kcal: { value: 140, unit: 'kcal' },
            protein: { value: 13, unit: 'g' },
            carbohydrates: { value: 1, unit: 'g' },
            fat: { value: 9, unit: 'g' },
          },
        },
      ],
    });

    expect(created.nutrition.totalValues.calories).toBe(520);
    expect(created.nutrition.perServingValues.calories).toBe(130);
    expect(created.nutrition.per100gValues?.calories).toBe(130);
    expect(created.nutrition.perServingValues.fiberG).toBe(2.5);
    expect(created.nutrition.perServingValues.vitaminCMg).toBeUndefined();

    // Log 0.5 serving with idempotency receipt
    const loggedHalf = await logRecipeServing(sys.db, sys.repo, sys.ownerId, {
      recipeId: created.recipe.id,
      servings: 0.5,
      diaryDate: '2026-09-05',
      mealSlotId: dinnerSlot.id,
      note: 'Light dinner snack',
      requestId: 'req-recipe-half',
    });
    expect(loggedHalf.nutrients.energy_kcal?.value).toBe(65);
    expect(loggedHalf.nutrients.protein?.value).toBe(3.25);
    expect(loggedHalf.nutrients.vitamin_c).toBeUndefined();
    expect(loggedHalf.grams).toBe(50);
    expect(loggedHalf.servings).toBe(0.5);
    expect(loggedHalf.foodSnapshot?.calories).toBe(65);

    // Replay returns same entry id, no duplicate
    const replayed = await logRecipeServing(sys.db, sys.repo, sys.ownerId, {
      recipeId: created.recipe.id,
      servings: 0.5,
      diaryDate: '2026-09-05',
      mealSlotId: dinnerSlot.id,
      requestId: 'req-recipe-half',
    });
    expect(replayed.id).toBe(loggedHalf.id);

    // Log 1.5 servings
    const loggedOneAndHalf = await logRecipeServing(
      sys.db,
      sys.repo,
      sys.ownerId,
      {
        recipeId: created.recipe.id,
        servings: 1.5,
        diaryDate: '2026-09-05',
        mealSlotId: dinnerSlot.id,
      },
    );
    expect(loggedOneAndHalf.nutrients.energy_kcal?.value).toBe(195);
    expect(loggedOneAndHalf.grams).toBe(150);

    // Update recipe totalServings from 4 -> 2: recipe nutrition recalculates, but past diary entries stay immutable
    const recalculated = await updateRecipe(
      sys.db,
      sys.repo,
      sys.ownerId,
      created.recipe.id,
      { totalServings: 2 },
    );
    expect(recalculated.nutrition.perServingValues.calories).toBe(260);

    const storedHalfEntry = await sys.repo.get(
      'food_diary_entries',
      loggedHalf.id,
    );
    expect(storedHalfEntry.nutrients.energy_kcal?.value).toBe(65);

    const listed = await listRecipes(sys.db, sys.repo, sys.ownerId);
    expect(listed).toHaveLength(1);

    await deleteRecipe(sys.db, sys.repo, sys.ownerId, created.recipe.id);
    await expectDomainError(
      getRecipeWithIngredients(
        sys.db,
        sys.repo,
        sys.ownerId,
        created.recipe.id,
      ),
      'RECIPE_NOT_FOUND',
    );

    sys.close();
  });

  it('matches bulk ingredients against FoodCatalogService without auto-saving and enforces confirmation gate', async () => {
    const sys = await setup();

    const proposals = await matchBulkIngredients(
      sys.nutritionCore.catalog,
      sys.ownerId,
      '200g blanc de poulet cuit\n100 g flocons d avoine\n1 pincée épice secrète zzzzz',
    );

    expect(proposals).toHaveLength(3);
    expect(proposals[0]?.matchedFood?.externalId).toBe('chicken-breast-cooked');
    expect(proposals[0]?.confidence).toBe('HIGH');
    expect(proposals[0]?.requiresConfirmation).toBe(true);
    expect(proposals[1]?.matchedFood?.externalId).toBe('rolled-oats');
    expect(proposals[2]?.confidence).toBe('UNMATCHED');
    expect(proposals[2]?.matchedFood).toBeUndefined();

    // Matching MUST NOT write anything to recipes or recipe_ingredients
    const beforeConfirm = await listRecipes(sys.db, sys.repo, sys.ownerId);
    expect(beforeConfirm).toHaveLength(0);

    // Reject unconfirmed import
    await expectDomainError(
      confirmAndCreateImportedRecipe(sys.db, sys.repo, sys.ownerId, {
        confirmed: false,
        sourceType: 'BULK_IMPORT',
        name: 'Should Not Save',
        totalServings: 2,
        ingredients: [
          {
            foodName: 'Chicken',
            servingDescription: '200 g',
            servings: 2,
            nutrients: { energy_kcal: { value: 330, unit: 'kcal' } },
          },
        ],
      }),
      'INVALID_RECIPE_IMPORT',
    );
    expect(await listRecipes(sys.db, sys.repo, sys.ownerId)).toHaveLength(0);

    // Persist once explicitly confirmed
    const imported = await confirmAndCreateImportedRecipe(
      sys.db,
      sys.repo,
      sys.ownerId,
      {
        confirmed: true,
        sourceType: 'BULK_IMPORT',
        name: 'Bulk Imported Bowl',
        totalServings: 2,
        ingredients: [
          {
            rawText: proposals[0]!.rawLine,
            foodProvider: proposals[0]!.matchedFood!.provider,
            foodExternalId: proposals[0]!.matchedFood!.externalId,
            foodName: proposals[0]!.matchedFood!.name,
            servingDescription: '200 g',
            servings: 2,
            nutrients: {
              energy_kcal: { value: 330, unit: 'kcal' },
              protein: { value: 62, unit: 'g' },
            },
          },
        ],
      },
    );

    expect(imported.recipe.sourceType).toBe('BULK_IMPORT');
    expect(imported.nutrition.perServingValues.calories).toBe(165);
    expect(imported.nutrition.perServingValues.proteinG).toBe(31);

    sys.close();
  });
});

describe('RestaurantFoodProvider (§75)', () => {
  const sampleDataset: RestaurantDatasetItem[] = [
    {
      id: 'bistro-grilled-chicken-salad',
      restaurantName: 'Green Bistro',
      menuCategory: 'Salads',
      itemName: 'Grilled Chicken Quinoa Salad',
      description: 'Chargrilled chicken breast over quinoa and greens',
      country: 'FR',
      language: 'en',
      servingDescription: '1 bowl (380 g)',
      servingGrams: 380,
      nutrients: {
        energy_kcal: { value: 490, unit: 'kcal' },
        protein: { value: 42, unit: 'g' },
        carbohydrates: { value: 38, unit: 'g' },
        fat: { value: 18, unit: 'g' },
        fiber: { value: 7, unit: 'g' },
        sodium: { value: 620, unit: 'mg' },
      },
      dietaryTags: ['high_protein', 'gluten_free'],
      sourceLicense: 'Authorized Partner License v1',
      verifiedSource: true,
      updatedAt: '2026-09-01T00:00:00.000Z',
    },
    {
      id: 'bistro-salmon-poke',
      restaurantName: 'Ocean Bowl',
      menuCategory: 'Bowls',
      itemName: 'Salmon Avocado Poke Bowl',
      country: 'US',
      language: 'en',
      servingDescription: '1 regular bowl (410 g)',
      servingGrams: 410,
      nutrients: {
        energy_kcal: { value: 620, unit: 'kcal' },
        protein: { value: 34, unit: 'g' },
        carbohydrates: { value: 58, unit: 'g' },
        fat: { value: 26, unit: 'g' },
      },
      allergens: ['fish', 'soy'],
      sourceLicense: 'Authorized Partner License v1',
      verifiedSource: true,
      updatedAt: '2026-09-01T00:00:00.000Z',
    },
  ];

  it('returns CONFIG_REQUIRED when no authorized dataset is loaded', async () => {
    const provider = new RestaurantFoodProvider();
    expect(provider.id).toBe('RESTAURANT');
    expect(provider.supportsBarcode).toBe(false);

    const searchRes = await provider.search('chicken');
    expect(searchRes.status).toBe('CONFIG_REQUIRED');
    expect(searchRes.data).toEqual([]);

    const barcodeRes = await provider.lookupBarcode('3017620422003');
    expect(barcodeRes.status).toBe('CONFIG_REQUIRED');
    expect(barcodeRes.data).toBeNull();

    const byIdRes = await provider.getById('bistro-grilled-chicken-salad');
    expect(byIdRes.status).toBe('CONFIG_REQUIRED');
    expect(byIdRes.data).toBeNull();
  });

  it('searches and retrieves authorized restaurant items with TRUSTED quality label', async () => {
    const provider = new RestaurantFoodProvider({ dataset: sampleDataset });

    const searchRes = await provider.search('chicken', { country: 'FR' });
    expect(searchRes.status).toBe('OK');
    expect(searchRes.data).toHaveLength(1);
    expect(searchRes.data[0]?.provider).toBe('RESTAURANT');
    expect(searchRes.data[0]?.qualityLabel).toBe('TRUSTED');
    expect(searchRes.data[0]?.brand).toBe('Green Bistro');
    expect(searchRes.data[0]?.nutrients.protein?.value).toBe(42);

    const byId = await provider.getById('bistro-salmon-poke');
    expect(byId.status).toBe('OK');
    expect(byId.data?.name).toBe('Salmon Avocado Poke Bowl');
    expect(byId.data?.qualityLabel).toBe('TRUSTED');

    const barcodeRes = await provider.lookupBarcode('3017620422003');
    expect(barcodeRes.status).toBe('OK');
    expect(barcodeRes.data).toBeNull();

    // Async loader support
    const asyncProvider = new RestaurantFoodProvider({
      loadDataset: async () => sampleDataset,
    });
    const asyncSearch = await asyncProvider.search('Ocean Bowl');
    expect(asyncSearch.status).toBe('OK');
    expect(asyncSearch.data).toHaveLength(1);
  });
});

describe('SQLite close/reopen persistence for Saved Meals & Recipes', () => {
  it('persists saved meals, recipes, ingredients, and logged diary entries across DB reopen', async () => {
    const dbPath = tempDbPath();
    const ownerId = randomUUID();

    const first = await setup(dbPath, ownerId);
    const savedMeal = await createSavedMeal(first.db, first.repo, ownerId, {
      name: 'Morning Shake',
      items: [
        {
          foodProvider: 'INTERNAL',
          foodExternalId: 'whey-isolate',
          foodName: 'Whey proteine isolat',
          servingDescription: '30 g',
          servings: 1,
          nutrients: {
            energy_kcal: { value: 111.6, unit: 'kcal' },
            protein: { value: 25.5, unit: 'g' },
          },
        },
      ],
    });
    const recipe = await createRecipe(first.db, first.repo, ownerId, {
      name: 'Overnight Oats',
      totalServings: 2,
      totalYieldGrams: 300,
      ingredients: [
        {
          foodProvider: 'INTERNAL',
          foodExternalId: 'rolled-oats',
          foodName: "Flocons d'avoine",
          servingDescription: '100 g',
          servings: 1,
          nutrients: {
            energy_kcal: { value: 380, unit: 'kcal' },
            protein: { value: 14, unit: 'g' },
            carbohydrates: { value: 66, unit: 'g' },
            fat: { value: 7, unit: 'g' },
          },
        },
      ],
    });
    await logSavedMeal(first.db, first.repo, ownerId, {
      savedMealId: savedMeal.meal.id,
      diaryDate: '2026-09-05',
    });
    await logRecipeServing(first.db, first.repo, ownerId, {
      recipeId: recipe.recipe.id,
      servings: 1,
      diaryDate: '2026-09-05',
    });
    first.close();

    const reopened = await setup(dbPath, ownerId);
    const loadedMeals = await listSavedMeals(
      reopened.db,
      reopened.repo,
      ownerId,
    );
    expect(loadedMeals).toHaveLength(1);
    expect(loadedMeals[0]?.meal.name).toBe('Morning Shake');
    expect(loadedMeals[0]?.items).toHaveLength(1);

    const loadedRecipes = await listRecipes(
      reopened.db,
      reopened.repo,
      ownerId,
    );
    expect(loadedRecipes).toHaveLength(1);
    expect(loadedRecipes[0]?.recipe.name).toBe('Overnight Oats');
    expect(loadedRecipes[0]?.nutrition.perServingValues.calories).toBe(190);

    const dayDiary = await getDayDiary(
      reopened.db,
      reopened.repo,
      ownerId,
      '2026-09-05',
    );
    expect(dayDiary.dayTotals.entryCount).toBe(2);
    expect(dayDiary.dayTotals.calories).toBeCloseTo(301.6, 5);
    reopened.close();
  });
});
