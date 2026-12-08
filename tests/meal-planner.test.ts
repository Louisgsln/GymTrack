import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  RECIPE_LIBRARY_DIETARY_TAGS,
  RECIPE_LIBRARY_ITEMS,
} from '../src/data/recipeLibrary';
import { sumItemNutrients } from '../src/features/nutrition/recipes';
import { scaleNutrients } from '../src/features/nutrition/diaryOperations';
import {
  deleteMealPlan,
  generateMealPlan,
  getMealPlanDetails,
  listMealPlans,
  logMealFromPlan,
  mealPlanLogReceiptKey,
  swapMealPlanMeal,
} from '../src/services/mealPlanner';
import { ensureDefaultMealSlots } from '../src/services/mealSlots';
import {
  filterRecipeLibrary,
  getRecipeLibraryItem,
  listRecipeLibrary,
  normalizeAllergenTag,
} from '../src/services/recipeLibrary';
import { createRecipe } from '../src/services/recipes';
import { nutrientsToNutrientValues } from '../src/types/nutrition';
import { recipeLibraryItemSchema } from '../src/types/planningPhotos';
import { DomainError } from '../src/utils/errors';
import { setup } from './helpers/database';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Curated Recipe Library (§118)', () => {
  it('contains 60+ valid FR/EN recipes with ingredient-recalculated macros and full coverage', () => {
    expect(RECIPE_LIBRARY_ITEMS.length).toBeGreaterThanOrEqual(60);
    expect(listRecipeLibrary().length).toBeGreaterThanOrEqual(60);

    const ids = new Set<string>();
    const slots = new Set<string>();
    const budgets = new Set<string>();
    const dietary = new Set<string>();
    let minPrep = Number.POSITIVE_INFINITY;
    let maxPrep = 0;

    for (const item of RECIPE_LIBRARY_ITEMS) {
      expect(() => recipeLibraryItemSchema.parse(item)).not.toThrow();
      expect(ids.has(item.id)).toBe(false);
      ids.add(item.id);

      expect(item.titleFr.trim().length).toBeGreaterThan(0);
      expect(item.titleEn.trim().length).toBeGreaterThan(0);
      expect(item.descriptionFr.trim().length).toBeGreaterThan(0);
      expect(item.descriptionEn.trim().length).toBeGreaterThan(0);
      expect(item.instructionsFr.length).toBeGreaterThanOrEqual(2);
      expect(item.instructionsEn.length).toBeGreaterThanOrEqual(2);

      minPrep = Math.min(minPrep, item.prepMinutes);
      maxPrep = Math.max(maxPrep, item.prepMinutes);
      budgets.add(item.budgetLevel);
      for (const slot of item.mealSlots) slots.add(slot);
      for (const tag of item.dietaryTags) dietary.add(tag);

      // Verify dietary tag vs allergen consistency
      if (item.dietaryTags.includes('gluten_free')) {
        expect(item.allergens).not.toContain('gluten');
      }
      if (item.dietaryTags.includes('dairy_free')) {
        expect(item.allergens).not.toContain('dairy');
      }
      if (item.dietaryTags.includes('vegan')) {
        expect(item.allergens).not.toContain('dairy');
        expect(item.allergens).not.toContain('eggs');
        expect(item.allergens).not.toContain('fish');
        expect(item.allergens).not.toContain('shellfish');
      }

      // Verify nutrientsPerServing strictly equals sum(ingredients.nutrients) / totalServings
      const summed = sumItemNutrients(
        item.ingredients.map((ing) => ({ nutrients: ing.nutrients ?? {} })),
      );
      const expectedPerServing = scaleNutrients(summed, 1 / item.totalServings);
      const actualValues = nutrientsToNutrientValues(item.nutrientsPerServing);
      const expectedValues = nutrientsToNutrientValues(expectedPerServing);

      expect(actualValues.calories).toBeCloseTo(expectedValues.calories!, 6);
      expect(actualValues.proteinG).toBeCloseTo(expectedValues.proteinG!, 6);
      expect(actualValues.carbsG).toBeCloseTo(expectedValues.carbsG!, 6);
      expect(actualValues.fatG).toBeCloseTo(expectedValues.fatG!, 6);
      expect(actualValues.fiberG).toBeCloseTo(expectedValues.fiberG!, 6);
      expect(actualValues.calories!).toBeGreaterThan(100);
    }

    expect(slots).toEqual(new Set(['BREAKFAST', 'LUNCH', 'DINNER', 'SNACKS']));
    expect(budgets).toEqual(new Set(['LOW', 'MEDIUM', 'FLEXIBLE']));
    for (const tag of RECIPE_LIBRARY_DIETARY_TAGS) {
      expect(dietary.has(tag)).toBe(true);
    }
    expect(minPrep).toBe(5);
    expect(maxPrep).toBe(45);

    expect(getRecipeLibraryItem('lib-chicken-quinoa-bowl')?.id).toBe(
      'lib-chicken-quinoa-bowl',
    );
    expect(getRecipeLibraryItem('does-not-exist')).toBeNull();
  });

  it('enforces strict allergen exclusion and multi-criteria filtering', () => {
    const noDairyOrGluten = filterRecipeLibrary({
      allergensExcluded: ['milk', 'wheat'],
    });
    expect(noDairyOrGluten.length).toBeGreaterThan(0);
    for (const recipe of noDairyOrGluten) {
      const normalized = recipe.allergens.map(normalizeAllergenTag);
      expect(normalized).not.toContain('dairy');
      expect(normalized).not.toContain('gluten');
    }

    const lowBudgetQuickVegan = filterRecipeLibrary({
      budgetLevel: 'LOW',
      maxPrepMinutes: 15,
      dietaryPreferences: ['vegan', 'gluten_free'],
      allergensExcluded: ['peanuts', 'sesame', 'soy'],
    });
    expect(lowBudgetQuickVegan.length).toBeGreaterThan(0);
    for (const recipe of lowBudgetQuickVegan) {
      expect(recipe.budgetLevel).toBe('LOW');
      expect(recipe.prepMinutes).toBeLessThanOrEqual(15);
      expect(recipe.dietaryTags).toContain('vegan');
      expect(recipe.dietaryTags).toContain('gluten_free');
      expect(recipe.allergens).not.toContain('peanuts');
      expect(recipe.allergens).not.toContain('sesame');
      expect(recipe.allergens).not.toContain('soy');
    }

    const breakfastQuinoa = filterRecipeLibrary({
      mealSlot: 'LUNCH',
      query: 'quinoa',
    });
    expect(breakfastQuinoa.length).toBeGreaterThanOrEqual(2);
    expect(
      breakfastQuinoa.every((recipe) => recipe.mealSlots.includes('LUNCH')),
    ).toBe(true);
  });
});

describe('Meal Planner Service — SQLite v13 (§113–§117)', () => {
  it('generates a deterministic multi-day meal plan matching targets with training day bump and proportional ingredients', async () => {
    const env = await setup();
    try {
      const input = {
        name: 'Lean Cut Week',
        startDate: '2026-09-14',
        daysCount: 4,
        targetCalories: 2100,
        targetProteinG: 150,
        targetCarbsG: 210,
        targetFatG: 65,
        mealsPerDay: 4,
        budgetLevel: 'MEDIUM' as const,
        maxPrepMinutes: 25,
        allergensExcluded: ['peanuts', 'shellfish'],
        trainingDates: ['2026-09-15', '2026-09-17'],
      };

      const first = await generateMealPlan(
        env.db,
        env.repo,
        env.ownerId,
        input,
      );
      const second = await generateMealPlan(
        env.db,
        env.repo,
        env.ownerId,
        input,
      );

      expect(first.days).toHaveLength(4);
      expect(first.days.map((d) => d.day.diaryDate)).toEqual([
        '2026-09-14',
        '2026-09-15',
        '2026-09-16',
        '2026-09-17',
      ]);

      // Deterministic slot recipe & serving selection
      for (let d = 0; d < 4; d += 1) {
        expect(
          first.days[d]!.meals.map((m) => [m.sourceId, m.servings]),
        ).toEqual(second.days[d]!.meals.map((m) => [m.sourceId, m.servings]));
      }

      // Check targets, serving bounds, allergen exclusion, and ingredient scaling
      for (const dayEntry of first.days) {
        expect(dayEntry.meals).toHaveLength(4);
        const isTraining =
          dayEntry.day.diaryDate === '2026-09-15' ||
          dayEntry.day.diaryDate === '2026-09-17';
        expect(dayEntry.day.isTrainingDay).toBe(isTraining);
        const expectedTarget = isTraining ? 2310 : 2100;
        expect(dayEntry.day.targetCalories).toBe(expectedTarget);
        expect(
          Math.abs(dayEntry.totals.calories - expectedTarget) / expectedTarget,
        ).toBeLessThan(0.1);

        for (const meal of dayEntry.meals) {
          expect(meal.servings).toBeGreaterThanOrEqual(0.5);
          expect(meal.servings).toBeLessThanOrEqual(3);
          expect(meal.servings * 4).toBe(Math.round(meal.servings * 4));

          const libRecipe = getRecipeLibraryItem(meal.sourceId)!;
          expect(libRecipe).not.toBeNull();
          expect(libRecipe.allergens).not.toContain('peanuts');
          expect(libRecipe.allergens).not.toContain('shellfish');
          expect(libRecipe.prepMinutes).toBeLessThanOrEqual(25);

          // Verify meal nutrients & ingredients scale proportionally
          const expectedKcal =
            (nutrientsToNutrientValues(libRecipe.nutrientsPerServing)
              .calories ?? 0) * meal.servings;
          const actualKcal =
            nutrientsToNutrientValues(meal.nutrients).calories ?? 0;
          expect(actualKcal).toBeCloseTo(expectedKcal, 5);

          expect(meal.ingredients).toHaveLength(libRecipe.ingredients.length);
          const factor = meal.servings / libRecipe.totalServings;
          for (let i = 0; i < libRecipe.ingredients.length; i += 1) {
            expect(meal.ingredients[i]!.quantity).toBeCloseTo(
              libRecipe.ingredients[i]!.quantity * factor,
              2,
            );
          }
        }
      }

      const listed = await listMealPlans(env.repo, env.ownerId);
      expect(listed).toHaveLength(2);
    } finally {
      env.close();
    }
  });

  it('includes eligible owner recipes and throws NO_ELIGIBLE_RECIPES cleanly without orphan writes', async () => {
    const env = await setup();
    try {
      const custom = await createRecipe(env.db, env.repo, env.ownerId, {
        name: 'Custom Ultra-Clean Bowl',
        totalServings: 1,
        prepMinutes: 5,
        tags: ['custom_only_tag', 'lunch'],
        ingredients: [
          {
            foodName: 'Grilled chicken breast',
            servingDescription: '200 g',
            servings: 1,
            gramWeight: 200,
            nutrients: {
              energy_kcal: { value: 330, unit: 'kcal' },
              protein: { value: 62, unit: 'g' },
              carbohydrates: { value: 0, unit: 'g' },
              fat: { value: 7.2, unit: 'g' },
            },
          },
          {
            foodName: 'Jasmine rice',
            servingDescription: '100 g',
            servings: 1,
            gramWeight: 100,
            nutrients: {
              energy_kcal: { value: 355, unit: 'kcal' },
              protein: { value: 7, unit: 'g' },
              carbohydrates: { value: 79, unit: 'g' },
              fat: { value: 0.6, unit: 'g' },
            },
          },
        ],
      });

      const details = await generateMealPlan(env.db, env.repo, env.ownerId, {
        name: 'Owner Recipe Plan',
        startDate: '2026-09-20',
        daysCount: 1,
        targetCalories: 1400,
        targetProteinG: 120,
        targetCarbsG: 140,
        targetFatG: 30,
        mealsPerDay: 2,
        dietaryPreferences: ['custom_only_tag'],
      });

      expect(details.days[0]!.meals[0]!.sourceType).toBe('USER_RECIPE');
      expect(details.days[0]!.meals[0]!.sourceId).toBe(custom.recipe.id);

      // Impossible filter throws NO_ELIGIBLE_RECIPES and writes nothing
      const plansBefore = await listMealPlans(env.repo, env.ownerId);
      await expect(
        generateMealPlan(env.db, env.repo, env.ownerId, {
          name: 'Impossible Plan',
          startDate: '2026-09-21',
          daysCount: 2,
          targetCalories: 2000,
          targetProteinG: 140,
          targetCarbsG: 200,
          targetFatG: 65,
          mealsPerDay: 3,
          maxPrepMinutes: 1,
        }),
      ).rejects.toThrowError(new DomainError('NO_ELIGIBLE_RECIPES'));

      const plansAfter = await listMealPlans(env.repo, env.ownerId);
      expect(plansAfter).toHaveLength(plansBefore.length);
    } finally {
      env.close();
    }
  });

  it('swaps a single meal atomically, recalculates totals, and rejects allergen-violating replacements', async () => {
    const env = await setup();
    try {
      const plan = await generateMealPlan(env.db, env.repo, env.ownerId, {
        name: 'Swap Test Plan',
        startDate: '2026-09-14',
        daysCount: 2,
        targetCalories: 2000,
        targetProteinG: 140,
        targetCarbsG: 200,
        targetFatG: 65,
        mealsPerDay: 4,
        allergensExcluded: ['fish', 'peanuts'],
      });

      const targetMeal = plan.days[0]!.meals[1]!;
      const swapped = await swapMealPlanMeal(env.db, env.repo, env.ownerId, {
        mealId: targetMeal.id,
      });

      expect(swapped.meal.id).toBe(targetMeal.id);
      expect(swapped.meal.sourceId).not.toBe(targetMeal.sourceId);
      expect(swapped.meal.revision).toBe(targetMeal.revision + 1);

      // Swapped recipe must still obey plan's allergen exclusions
      const replacementLib = getRecipeLibraryItem(swapped.meal.sourceId);
      expect(replacementLib).not.toBeNull();
      expect(replacementLib!.allergens).not.toContain('fish');
      expect(replacementLib!.allergens).not.toContain('peanuts');

      // Day totals equal the exact sum of the updated day's meals
      const recomputedCalories = swapped.day.meals.reduce(
        (sum, meal) =>
          sum + (nutrientsToNutrientValues(meal.nutrients).calories ?? 0),
        0,
      );
      expect(swapped.day.totals.calories).toBeCloseTo(recomputedCalories, 6);

      // Explicitly swapping to a fish recipe violates plan's allergen exclusion -> NO_ELIGIBLE_RECIPES
      await expect(
        swapMealPlanMeal(env.db, env.repo, env.ownerId, {
          mealId: targetMeal.id,
          replacementRecipeId: 'lib-baked-salmon-rice-asparagus',
        }),
      ).rejects.toThrowError(new DomainError('NO_ELIGIBLE_RECIPES'));

      // Unknown replacement ID -> RECIPE_NOT_FOUND
      await expect(
        swapMealPlanMeal(env.db, env.repo, env.ownerId, {
          mealId: targetMeal.id,
          replacementRecipeId: 'unknown-recipe-id',
        }),
      ).rejects.toThrowError(new DomainError('RECIPE_NOT_FOUND'));
    } finally {
      env.close();
    }
  });

  it('logs a planned meal into food_diary_entries immutably with idempotent retry receipt and preserves diary after plan delete', async () => {
    const env = await setup();
    try {
      const slots = await ensureDefaultMealSlots(
        env.db,
        env.repo,
        env.ownerId,
        'en',
      );
      const breakfastSlot = slots.find((s) => s.key === 'BREAKFAST')!;

      const plan = await generateMealPlan(env.db, env.repo, env.ownerId, {
        name: 'Log Test Plan',
        startDate: '2026-09-14',
        daysCount: 2,
        targetCalories: 2000,
        targetProteinG: 140,
        targetCarbsG: 200,
        targetFatG: 65,
        mealsPerDay: 4,
      });

      const breakfastMeal = plan.days[0]!.meals[0]!;
      const requestId = 'req-double-tap-001';

      const firstLog = await logMealFromPlan(env.db, env.repo, env.ownerId, {
        mealId: breakfastMeal.id,
        requestId,
      });
      expect(firstLog.deduplicated).toBe(false);
      expect(firstLog.meal.loggedDiaryEntryId).toBe(firstLog.diaryEntry.id);
      expect(firstLog.meal.loggedAt).toBe(firstLog.diaryEntry.loggedAt);
      expect(firstLog.diaryEntry.diaryDate).toBe('2026-09-14');
      expect(firstLog.diaryEntry.mealSlotId).toBe(breakfastSlot.id);
      expect(firstLog.diaryEntry.foodSnapshot?.name).toBe(breakfastMeal.title);
      expect(
        nutrientsToNutrientValues(firstLog.diaryEntry.nutrients).calories,
      ).toBeCloseTo(
        nutrientsToNutrientValues(breakfastMeal.nutrients).calories!,
        6,
      );

      // Receipt stored under plan-log:<ownerId>:<requestId>
      const receiptRow = await env.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [mealPlanLogReceiptKey(env.ownerId, requestId)],
      );
      expect(receiptRow).not.toBeNull();

      // Retry with same requestId is strictly idempotent
      const secondLog = await logMealFromPlan(env.db, env.repo, env.ownerId, {
        mealId: breakfastMeal.id,
        requestId,
      });
      expect(secondLog.deduplicated).toBe(true);
      expect(secondLog.diaryEntry.id).toBe(firstLog.diaryEntry.id);

      const diaryRows = await env.repo.list('food_diary_entries');
      expect(diaryRows).toHaveLength(1);

      // Soft-delete the plan: plan disappears from active list, diary entry stays intact
      await deleteMealPlan(env.db, env.repo, env.ownerId, plan.plan.id);
      expect(await listMealPlans(env.repo, env.ownerId)).toHaveLength(0);
      await expect(
        getMealPlanDetails(env.repo, env.ownerId, plan.plan.id),
      ).rejects.toThrowError(new DomainError('MEAL_PLAN_NOT_FOUND'));

      const persistedDiary = await env.repo.get(
        'food_diary_entries',
        firstLog.diaryEntry.id,
      );
      expect(persistedDiary.deletedAt).toBeNull();
      expect(persistedDiary.foodSnapshot?.calories).toBeCloseTo(
        nutrientsToNutrientValues(breakfastMeal.nutrients).calories!,
        6,
      );
    } finally {
      env.close();
    }
  });

  it('persists generated plans, swapped meals, and logged diary entries across SQLite disk reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-planner-'));
    tempDirs.push(dir);
    const dbPath = join(dir, 'planner.sqlite');
    const ownerId = randomUUID();

    let planId = '';
    let swappedMealId = '';
    let swappedSourceId = '';
    let loggedEntryId = '';

    const firstSession = await setup(dbPath, ownerId);
    try {
      const plan = await generateMealPlan(
        firstSession.db,
        firstSession.repo,
        ownerId,
        {
          name: 'Disk Persistence Plan',
          startDate: '2026-09-14',
          daysCount: 3,
          targetCalories: 2200,
          targetProteinG: 155,
          targetCarbsG: 220,
          targetFatG: 70,
          mealsPerDay: 3,
        },
      );
      planId = plan.plan.id;

      const swapRes = await swapMealPlanMeal(
        firstSession.db,
        firstSession.repo,
        ownerId,
        { mealId: plan.days[0]!.meals[1]!.id },
      );
      swappedMealId = swapRes.meal.id;
      swappedSourceId = swapRes.meal.sourceId;

      const logRes = await logMealFromPlan(
        firstSession.db,
        firstSession.repo,
        ownerId,
        {
          mealId: swappedMealId,
          requestId: 'disk-log-1',
        },
      );
      loggedEntryId = logRes.diaryEntry.id;
    } finally {
      firstSession.close();
    }

    const reopened = await setup(dbPath, ownerId);
    try {
      const details = await getMealPlanDetails(reopened.repo, ownerId, planId);
      expect(details.plan.name).toBe('Disk Persistence Plan');
      expect(details.days).toHaveLength(3);

      const persistedMeal = details.days[0]!.meals.find(
        (m) => m.id === swappedMealId,
      )!;
      expect(persistedMeal.sourceId).toBe(swappedSourceId);
      expect(persistedMeal.loggedDiaryEntryId).toBe(loggedEntryId);

      const persistedDiary = await reopened.repo.get(
        'food_diary_entries',
        loggedEntryId,
      );
      expect(persistedDiary.name).toBe(persistedMeal.title);
      expect(persistedDiary.foodSnapshot?.name).toBe(persistedMeal.title);
    } finally {
      reopened.close();
    }
  });
});
