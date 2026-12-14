import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createDefaultGroceryProviderRegistry,
  UnconfiguredGroceryProvider,
  type GroceryProvider,
} from '../src/providers/groceryProvider';
import {
  addGroceryItem,
  adjustPantryQuantity,
  createGroceryList,
  deleteGroceryItem,
  deleteGroceryList,
  deletePantryItem,
  exportGroceryListPortable,
  exportGroceryListText,
  formatStructuredChecklist,
  generateGroceryListFromMealPlan,
  getGroceryListWithItems,
  groupGroceryItemsByCategory,
  importGroceryListPortable,
  listExpiringPantryItems,
  listGroceryLists,
  listPantryItems,
  mergeCompatibleQuantities,
  mergeManualItem,
  normalizeIngredientName,
  restoreGroceryItem,
  toggleGroceryItemChecked,
  toggleGroceryItemInPantry,
  transferCheckedToPantry,
  upsertPantryItem,
} from '../src/services/groceryList';
import {
  assignRecipeToMealPlanSlot,
  generateMealPlan,
} from '../src/services/mealPlanner';
import { getRecipeLibraryItem } from '../src/services/recipeLibrary';
import {
  groceryCategories,
  type GroceryCategory,
} from '../src/types/planningPhotos';
import { DomainError } from '../src/utils/errors';
import {
  mealPlanDayInput,
  mealPlanInput,
  mealPlanMealInput,
  setup,
} from './helpers/database';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    rmSync(dir, { recursive: true, force: true });
  }
});

describe('Ingredient normalization & compatible unit merging (§120)', () => {
  it('normalizes diacritics, ligatures, casing, trimming, and FR/EN plurals', () => {
    expect(normalizeIngredientName('  Tomates Cerises  ')).toBe(
      'tomate cerise',
    );
    expect(normalizeIngredientName('Tomatoes')).toBe('tomato');
    expect(normalizeIngredientName('Tomato')).toBe('tomato');
    expect(normalizeIngredientName('Œufs')).toBe('oeuf');
    expect(normalizeIngredientName('oeuf')).toBe('oeuf');
    expect(normalizeIngredientName('Strawberries')).toBe('strawberry');
    expect(normalizeIngredientName('Chicken Breasts')).toBe('chicken breast');
    expect(normalizeIngredientName('Crème fraîche')).toBe('creme fraiche');
    expect(normalizeIngredientName('Poireaux')).toBe('poireau');
    expect(normalizeIngredientName('Rolled Oats')).toBe('rolled oats');
    expect(normalizeIngredientName('Hummus')).toBe('hummus');
  });

  it('merges compatible mass, volume, and count units and canonicalizes thresholds', () => {
    const massMerge = mergeCompatibleQuantities(
      { quantity: 500, unit: 'g' },
      { quantity: 1, unit: 'kg' },
    );
    expect(massMerge).toEqual({
      compatible: true,
      merged: { quantity: 1.5, unit: 'kg' },
    });

    const volumeMerge = mergeCompatibleQuantities(
      { quantity: 250, unit: 'ml' },
      { quantity: 1, unit: 'l' },
    );
    expect(volumeMerge).toEqual({
      compatible: true,
      merged: { quantity: 1.25, unit: 'l' },
    });

    const spoonMerge = mergeCompatibleQuantities(
      { quantity: 2, unit: 'tbsp' },
      { quantity: 100, unit: 'ml' },
    );
    expect(spoonMerge).toEqual({
      compatible: true,
      merged: { quantity: 130, unit: 'ml' },
    });

    const ozMerge = mergeCompatibleQuantities(
      { quantity: 1, unit: 'oz' },
      { quantity: 100, unit: 'g' },
    );
    expect(ozMerge.compatible).toBe(true);
    if (ozMerge.compatible) {
      expect(ozMerge.merged.unit).toBe('g');
      expect(ozMerge.merged.quantity).toBeCloseTo(128.35, 2);
    }

    const pieceMerge = mergeCompatibleQuantities(
      { quantity: 2, unit: 'piece' },
      { quantity: 3, unit: 'piece' },
    );
    expect(pieceMerge).toEqual({
      compatible: true,
      merged: { quantity: 5, unit: 'piece' },
    });

    const servingMerge = mergeCompatibleQuantities(
      { quantity: 1, unit: 'serving' },
      { quantity: 2.5, unit: 'serving' },
    );
    expect(servingMerge).toEqual({
      compatible: true,
      merged: { quantity: 3.5, unit: 'serving' },
    });
  });

  it('preserves incompatible unit dimensions as distinct items without fake conversions', () => {
    expect(
      mergeCompatibleQuantities(
        { quantity: 2, unit: 'piece' },
        { quantity: 250, unit: 'g' },
      ),
    ).toEqual({
      compatible: false,
      items: [
        { quantity: 2, unit: 'piece' },
        { quantity: 250, unit: 'g' },
      ],
    });

    expect(
      mergeCompatibleQuantities(
        { quantity: 200, unit: 'g' },
        { quantity: 200, unit: 'ml' },
      ).compatible,
    ).toBe(false);

    expect(
      mergeCompatibleQuantities(
        { quantity: 2, unit: 'piece' },
        { quantity: 2, unit: 'serving' },
      ).compatible,
    ).toBe(false);
  });
});

describe('Grocery list generation from meal_plan_meals, pantry subtraction & 9 categories (§119–§122)', () => {
  it('aggregates active meal_plan_meals, merges compatible units, preserves incompatible units, and subtracts pantry stock', async () => {
    const sys = await setup();
    try {
      // Seed a real meal plan with 2 days and 3 meals (1 soft-deleted meal to verify exclusion)
      const plan = await sys.db.transaction((tx) =>
        sys.repo.save('meal_plans', mealPlanInput(sys.repo), tx),
      );
      const day0 = await sys.db.transaction((tx) =>
        sys.repo.save(
          'meal_plan_days',
          mealPlanDayInput(sys.repo, plan.id, {
            dayIndex: 0,
            diaryDate: '2026-09-05',
          }),
          tx,
        ),
      );
      const day1 = await sys.db.transaction((tx) =>
        sys.repo.save(
          'meal_plan_days',
          mealPlanDayInput(sys.repo, plan.id, {
            dayIndex: 1,
            diaryDate: '2026-09-06',
          }),
          tx,
        ),
      );

      const meal1 = await sys.db.transaction((tx) =>
        sys.repo.save(
          'meal_plan_meals',
          mealPlanMealInput(sys.repo, plan.id, day0.id, {
            position: 0,
            ingredients: [
              {
                name: 'Chicken Breasts',
                normalizedName: 'chicken breasts',
                quantity: 500,
                unit: 'g',
                category: 'PROTEIN',
              },
              {
                name: 'Oat Milk',
                normalizedName: 'oat milk',
                quantity: 250,
                unit: 'ml',
                category: 'BEVERAGES',
              },
              {
                name: 'Tomatoes',
                normalizedName: 'tomatoes',
                quantity: 2,
                unit: 'piece',
                category: 'PRODUCE',
              },
              {
                name: 'Basmati Rice',
                normalizedName: 'basmati rice',
                quantity: 300,
                unit: 'g',
                category: 'GRAINS',
              },
            ],
          }),
          tx,
        ),
      );

      const meal2 = await sys.db.transaction((tx) =>
        sys.repo.save(
          'meal_plan_meals',
          mealPlanMealInput(sys.repo, plan.id, day1.id, {
            position: 0,
            ingredients: [
              {
                name: 'Chicken Breast',
                normalizedName: 'chicken breast',
                quantity: 1,
                unit: 'kg',
                category: 'PROTEIN',
              },
              {
                name: 'Oat Milk',
                normalizedName: 'oat milk',
                quantity: 1,
                unit: 'l',
                category: 'BEVERAGES',
              },
              {
                name: 'Tomato',
                normalizedName: 'tomato',
                quantity: 400,
                unit: 'g',
                category: 'PRODUCE',
              },
            ],
          }),
          tx,
        ),
      );

      // Soft-deleted meal must NEVER be included in aggregation
      await sys.db.transaction((tx) =>
        sys.repo.save(
          'meal_plan_meals',
          mealPlanMealInput(sys.repo, plan.id, day1.id, {
            position: 1,
            deletedAt: '2026-09-05T13:00:00.000Z',
            ingredients: [
              {
                name: 'Deleted Truffle',
                normalizedName: 'deleted truffle',
                quantity: 500,
                unit: 'g',
                category: 'OTHER',
              },
            ],
          }),
          tx,
        ),
      );

      // Pantry has 500g chicken breast (partial subtraction from 1.5kg -> 1kg)
      // and 1.5kg basmati rice (full coverage >= 300g -> alreadyInPantry: true)
      await upsertPantryItem(sys.db, sys.repo, sys.ownerId, {
        name: 'Chicken Breast',
        quantity: 500,
        unit: 'g',
        category: 'PROTEIN',
      });
      await upsertPantryItem(sys.db, sys.repo, sys.ownerId, {
        name: 'Basmati Rice',
        quantity: 1.5,
        unit: 'kg',
        category: 'GRAINS',
      });

      // Generate keeping already-in-pantry items flagged
      const generated = await generateGroceryListFromMealPlan(
        sys.db,
        sys.repo,
        sys.ownerId,
        { mealPlanId: plan.id, excludePantry: false },
      );

      expect(generated.list.mealPlanId).toBe(plan.id);
      expect(generated.grouped).toHaveLength(9);
      expect(generated.grouped.map((g) => g.category)).toEqual([
        ...groceryCategories,
      ]);

      // Deleted meal ingredient excluded
      expect(
        generated.items.find((i) => i.normalizedName === 'deleted truffle'),
      ).toBeUndefined();

      // 500g + 1kg = 1.5kg, minus 500g pantry = 1kg
      const chicken = generated.items.find(
        (i) => i.normalizedName === 'chicken breast',
      );
      expect(chicken).toBeDefined();
      expect(chicken!.quantity).toBe(1);
      expect(chicken!.unit).toBe('kg');
      expect(chicken!.alreadyInPantry).toBe(false);
      expect(chicken!.sourceMealIds).toEqual(
        expect.arrayContaining([meal1.id, meal2.id]),
      );

      // 250ml + 1l = 1.25l
      const milk = generated.items.find((i) => i.normalizedName === 'oat milk');
      expect(milk).toBeDefined();
      expect(milk!.quantity).toBe(1.25);
      expect(milk!.unit).toBe('l');
      expect(milk!.alreadyInPantry).toBe(false);

      // 300g basmati rice covered by 1.5kg pantry -> flagged alreadyInPantry: true
      const rice = generated.items.find(
        (i) => i.normalizedName === 'basmati rice',
      );
      expect(rice).toBeDefined();
      expect(rice!.alreadyInPantry).toBe(true);
      expect(rice!.quantity).toBe(300);
      expect(rice!.unit).toBe('g');

      // Incompatible tomato units (2 piece vs 400 g) preserved as 2 distinct items
      const tomatoes = generated.items.filter(
        (i) => i.normalizedName === 'tomato',
      );
      expect(tomatoes).toHaveLength(2);
      expect(tomatoes.map((t) => `${t.quantity} ${t.unit}`).sort()).toEqual([
        '2 piece',
        '400 g',
      ]);

      // Generate with excludePantry: true -> fully covered rice is omitted
      const excluded = await generateGroceryListFromMealPlan(
        sys.db,
        sys.repo,
        sys.ownerId,
        { mealPlanId: plan.id, name: 'No Pantry Needed', excludePantry: true },
      );
      expect(
        excluded.items.find((i) => i.normalizedName === 'basmati rice'),
      ).toBeUndefined();
      expect(
        excluded.items.find((i) => i.normalizedName === 'chicken breast')
          ?.quantity,
      ).toBe(1);
    } finally {
      sys.close();
    }
  });

  it('groups items cleanly across all 9 canonical GroceryCategory buckets and supports full CRUD', async () => {
    const sys = await setup();
    try {
      const initialItems = groceryCategories.map(
        (category: GroceryCategory) => ({
          name: `Item ${category}`,
          quantity: 2,
          unit: 'piece' as const,
          category,
        }),
      );
      const created = await createGroceryList(sys.db, sys.repo, sys.ownerId, {
        name: 'All Categories List',
        items: initialItems,
      });

      expect(created.grouped).toHaveLength(9);
      for (const group of created.grouped) {
        expect(group.items).toHaveLength(1);
        expect(group.items[0]!.category).toBe(group.category);
      }

      const added = await addGroceryItem(
        sys.db,
        sys.repo,
        sys.ownerId,
        created.list.id,
        {
          name: 'Greek Yogurt',
          quantity: 500,
          unit: 'g',
          category: 'DAIRY',
          note: '0% fat',
        },
      );
      expect(added.normalizedName).toBe('greek yogurt');

      const checked = await toggleGroceryItemChecked(
        sys.db,
        sys.repo,
        sys.ownerId,
        added.id,
      );
      expect(checked.checked).toBe(true);

      const inPantry = await toggleGroceryItemInPantry(
        sys.db,
        sys.repo,
        sys.ownerId,
        added.id,
      );
      expect(inPantry.alreadyInPantry).toBe(true);

      await deleteGroceryItem(sys.db, sys.repo, sys.ownerId, added.id);
      const fetched = await getGroceryListWithItems(
        sys.repo,
        sys.ownerId,
        created.list.id,
      );
      expect(fetched.items.find((i) => i.id === added.id)).toBeUndefined();
      expect(groupGroceryItemsByCategory(fetched.items)).toHaveLength(9);

      const listsBeforeDelete = await listGroceryLists(sys.repo, sys.ownerId);
      expect(listsBeforeDelete).toHaveLength(1);

      await deleteGroceryList(sys.db, sys.repo, sys.ownerId, created.list.id);
      expect(await listGroceryLists(sys.repo, sys.ownerId)).toHaveLength(0);
      await expect(
        getGroceryListWithItems(sys.repo, sys.ownerId, created.list.id),
      ).rejects.toMatchObject({ code: 'GROCERY_LIST_NOT_FOUND' });
    } finally {
      sys.close();
    }
  });
});

describe('Sharing, portable JSON export/import & retailer provider (§123–§124)', () => {
  it('exports grouped checklist text and portable JSON v1 without personal owner IDs, and imports atomically with fresh UUIDs', async () => {
    const sysA = await setup();
    const sysB = await setup();
    try {
      const created = await createGroceryList(
        sysA.db,
        sysA.repo,
        sysA.ownerId,
        {
          name: 'Week 36 Groceries',
          startDate: '2026-09-05',
          endDate: '2026-09-11',
          items: [
            {
              name: 'Chicken Breast',
              quantity: 1.5,
              unit: 'kg',
              category: 'PROTEIN',
              checked: true,
            },
            {
              name: 'Spinach',
              quantity: 300,
              unit: 'g',
              category: 'PRODUCE',
              alreadyInPantry: true,
              note: 'Fresh baby spinach',
            },
          ],
        },
      );

      const textEn = exportGroceryListText(created.list, created.items, 'en');
      expect(textEn).toContain('Week 36 Groceries (2026-09-05 -> 2026-09-11)');
      expect(textEn).toContain('## Produce');
      expect(textEn).toContain(
        '- [ ] Spinach — 300 g (Already in pantry) · Fresh baby spinach',
      );
      expect(textEn).toContain('## Protein');
      expect(textEn).toContain('- [x] Chicken Breast — 1.5 kg');

      const textFr = exportGroceryListText(created.list, created.items, 'fr');
      expect(textFr).toContain('## Fruits & légumes');
      expect(textFr).toContain('(Déjà en stock)');

      const portable = exportGroceryListPortable(created.list, created.items);
      expect(portable).not.toContain(sysA.ownerId);
      expect(portable).not.toContain(created.list.id);
      for (const item of created.items) {
        expect(portable).not.toContain(item.id);
      }

      const imported = await importGroceryListPortable(
        sysB.db,
        sysB.repo,
        sysB.ownerId,
        portable,
      );
      expect(imported.list.ownerId).toBe(sysB.ownerId);
      expect(imported.list.id).not.toBe(created.list.id);
      expect(imported.list.name).toBe('Week 36 Groceries');
      expect(imported.items).toHaveLength(2);
      expect(imported.items.every((i) => i.ownerId === sysB.ownerId)).toBe(
        true,
      );
      expect(
        imported.items.every((i) => i.groceryListId === imported.list.id),
      ).toBe(true);

      // Strict Zod rejection on malformed/invalid payloads
      await expect(
        importGroceryListPortable(sysB.db, sysB.repo, sysB.ownerId, 'not-json'),
      ).rejects.toMatchObject({ code: 'INVALID_GROCERY_SHARE' });

      await expect(
        importGroceryListPortable(
          sysB.db,
          sysB.repo,
          sysB.ownerId,
          JSON.stringify({
            schemaVersion: 2,
            kind: 'gymtrack.grocery_list',
            exportedAt: '2026-09-05T12:00:00.000Z',
            list: { name: 'Bad Version' },
            items: [],
          }),
        ),
      ).rejects.toMatchObject({ code: 'INVALID_GROCERY_SHARE' });

      await expect(
        importGroceryListPortable(
          sysB.db,
          sysB.repo,
          sysB.ownerId,
          JSON.stringify({
            schemaVersion: 1,
            kind: 'gymtrack.grocery_list',
            exportedAt: '2026-09-05T12:00:00.000Z',
            ownerId: randomUUID(),
            list: { name: 'Leaked Owner Field' },
            items: [],
          }),
        ),
      ).rejects.toMatchObject({ code: 'INVALID_GROCERY_SHARE' });

      await expect(
        importGroceryListPortable(
          sysB.db,
          sysB.repo,
          sysB.ownerId,
          JSON.stringify({
            schemaVersion: 1,
            kind: 'gymtrack.grocery_list',
            exportedAt: '2026-09-05T12:00:00.000Z',
            list: { name: 'Negative Qty' },
            items: [
              {
                name: 'Milk',
                quantity: -1,
                unit: 'l',
                category: 'DAIRY',
              },
            ],
          }),
        ),
      ).rejects.toMatchObject({ code: 'INVALID_GROCERY_SHARE' });
    } finally {
      sysA.close();
      sysB.close();
    }
  });

  it('returns CONFIG_REQUIRED from UnconfiguredGroceryProvider and supports authorized registry adapters (§124)', async () => {
    const sys = await setup();
    try {
      const created = await createGroceryList(sys.db, sys.repo, sys.ownerId, {
        name: 'Retailer Test',
        items: [
          { name: 'Eggs', quantity: 12, unit: 'piece', category: 'PROTEIN' },
          {
            name: 'Salt',
            quantity: 100,
            unit: 'g',
            category: 'SPICES_CONDIMENTS',
            alreadyInPantry: true,
          },
        ],
      });

      const unconfigured = new UnconfiguredGroceryProvider();
      expect(unconfigured.isConfigured()).toBe(false);
      const res = await unconfigured.exportCart(created.list, created.items);
      expect(res.status).toBe('CONFIG_REQUIRED');
      expect(res.checkoutUrl).toBeUndefined();
      expect(res.unmatchedItems).toEqual(['Eggs']);

      const registry = createDefaultGroceryProviderRegistry();
      expect(registry.getActiveProvider().isConfigured()).toBe(false);

      const mockAuthorizedProvider: GroceryProvider = {
        id: 'partner-grocery-api',
        name: 'Authorized Partner API',
        isConfigured: () => true,
        exportCart: async (_list, items) => ({
          status: 'OK',
          checkoutUrl: 'https://partner.example/cart/123',
          unmatchedItems: [],
          message: `Exported ${items.length} item(s).`,
        }),
      };

      registry.register(mockAuthorizedProvider, { setAsDefault: true });
      expect(registry.getActiveProvider().id).toBe('partner-grocery-api');
      const partnerRes = await registry
        .getActiveProvider()
        .exportCart(created.list, created.items);
      expect(partnerRes.status).toBe('OK');
      expect(partnerRes.checkoutUrl).toBe('https://partner.example/cart/123');

      registry.unregister('partner-grocery-api');
      expect(registry.getActiveProvider().isConfigured()).toBe(false);
    } finally {
      sys.close();
    }
  });
});

describe('Pantry CRUD, expiring items & SQLite disk reopen persistence (§121)', () => {
  it('supports pantry CRUD, quantity clamping, expiring item queries, and survives SQLite reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-grocery-'));
    tempDirs.push(dir);
    const dbPath = join(dir, 'grocery.sqlite');
    const ownerId = randomUUID();

    const sys1 = await setup(dbPath, ownerId);
    let savedListId = '';
    let milkId = '';
    try {
      const milk = await upsertPantryItem(sys1.db, sys1.repo, ownerId, {
        name: 'Whole Milk',
        quantity: 1,
        unit: 'l',
        category: 'DAIRY',
        expiresOn: '2026-09-08',
        lowStockThreshold: 0.5,
      });
      milkId = milk.id;

      // Upsert same normalized name + compatible unit updates in place
      const updatedMilk = await upsertPantryItem(sys1.db, sys1.repo, ownerId, {
        name: 'whole milk',
        quantity: 2,
        unit: 'l',
        category: 'DAIRY',
        expiresOn: '2026-09-08',
      });
      expect(updatedMilk.id).toBe(milk.id);
      expect(updatedMilk.quantity).toBe(2);

      // Adjust quantity down and clamp at 0
      const adjusted = await adjustPantryQuantity(
        sys1.db,
        sys1.repo,
        ownerId,
        milk.id,
        -0.5,
      );
      expect(adjusted.quantity).toBe(1.5);
      const clamped = await adjustPantryQuantity(
        sys1.db,
        sys1.repo,
        ownerId,
        milk.id,
        -10,
      );
      expect(clamped.quantity).toBe(0);
      await adjustPantryQuantity(sys1.db, sys1.repo, ownerId, milk.id, 1);

      // Add expired, expiring soon, far future, and no-expiry pantry items
      const yogurt = await upsertPantryItem(sys1.db, sys1.repo, ownerId, {
        name: 'Greek Yogurt',
        quantity: 500,
        unit: 'g',
        category: 'DAIRY',
        expiresOn: '2026-09-04',
      });
      await upsertPantryItem(sys1.db, sys1.repo, ownerId, {
        name: 'Oats',
        quantity: 1,
        unit: 'kg',
        category: 'GRAINS',
        expiresOn: '2026-12-01',
      });
      const rice = await upsertPantryItem(sys1.db, sys1.repo, ownerId, {
        name: 'Basmati Rice',
        quantity: 2,
        unit: 'kg',
        category: 'GRAINS',
      });

      const expiring = await listExpiringPantryItems(
        sys1.repo,
        ownerId,
        5,
        '2026-09-05',
      );
      expect(expiring.map((i) => i.name)).toEqual([
        'Greek Yogurt',
        'whole milk',
      ]);

      await deletePantryItem(sys1.db, sys1.repo, ownerId, rice.id);
      expect(
        (await listPantryItems(sys1.repo, ownerId)).map((i) => i.id),
      ).not.toContain(rice.id);
      expect(
        await listPantryItems(sys1.repo, ownerId, { category: 'DAIRY' }),
      ).toHaveLength(2);
      await expect(
        deletePantryItem(sys1.db, sys1.repo, ownerId, rice.id),
      ).rejects.toThrow(DomainError);

      // Persist a grocery list on disk as well
      const list = await createGroceryList(sys1.db, sys1.repo, ownerId, {
        name: 'Persisted List',
        items: [
          {
            name: 'Avocados',
            quantity: 3,
            unit: 'piece',
            category: 'PRODUCE',
            checked: true,
          },
        ],
      });
      savedListId = list.list.id;
      expect(yogurt.id).toBeTruthy();
    } finally {
      sys1.close();
    }

    // Reopen from disk and verify full durability
    const sys2 = await setup(dbPath, ownerId);
    try {
      const reopenedList = await getGroceryListWithItems(
        sys2.repo,
        ownerId,
        savedListId,
      );
      expect(reopenedList.list.name).toBe('Persisted List');
      expect(reopenedList.items).toHaveLength(1);
      expect(reopenedList.items[0]!.checked).toBe(true);
      expect(reopenedList.items[0]!.normalizedName).toBe('avocado');

      const reopenedPantry = await listPantryItems(sys2.repo, ownerId);
      expect(reopenedPantry).toHaveLength(3);
      const reopenedMilk = reopenedPantry.find((i) => i.id === milkId);
      expect(reopenedMilk?.quantity).toBe(1);
      expect(reopenedMilk?.expiresOn).toBe('2026-09-08');
    } finally {
      sys2.close();
    }
  });

  it('subtracts FR pantry stock ("Flocons d\'avoine") from recipe-generated FR grocery list and outputs 100% French names (P1-10)', async () => {
    const sys = await setup();
    try {
      const plan = await generateMealPlan(sys.db, sys.repo, sys.ownerId, {
        name: 'Plan FR Courses',
        startDate: '2026-10-12',
        daysCount: 1,
        targetCalories: 2000,
        targetProteinG: 140,
        targetCarbsG: 200,
        targetFatG: 65,
        mealsPerDay: 3,
        locale: 'fr',
      });

      // Force Berry Protein Oatmeal (Rolled oats 70g) into Day 1 Breakfast
      const oatmeal = getRecipeLibraryItem('lib-protein-oatmeal-berries')!;
      const assigned = await assignRecipeToMealPlanSlot(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          planId: plan.plan.id,
          dayId: plan.days[0]!.day.id,
          slotKey: 'BREAKFAST',
          recipe: oatmeal,
          servings: 2,
          locale: 'fr',
        },
      );
      expect(assigned.meal.ingredients.map((i) => i.name)).toContain(
        'Flocons d’avoine',
      );

      // Put 50 g of "Flocons d'avoine" (straight ASCII apostrophe!) in FR pantry
      // Recipe needs 140 g -> remaining grocery quantity must be 90 g
      await upsertPantryItem(sys.db, sys.repo, sys.ownerId, {
        name: "Flocons d'avoine",
        quantity: 50,
        unit: 'g',
        category: 'GRAINS',
      });

      const list = await generateGroceryListFromMealPlan(
        sys.db,
        sys.repo,
        sys.ownerId,
        {
          mealPlanId: plan.plan.id,
          locale: 'fr',
        },
      );

      const oatsItem = list.items.find((i) => i.name === 'Flocons d’avoine');
      expect(oatsItem).toBeDefined();
      expect(oatsItem!.quantity).toBe(90);
      expect(oatsItem!.unit).toBe('g');
      expect(oatsItem!.alreadyInPantry).toBe(false);

      // Zero untranslated English recipe ingredient names
      expect(list.items.map((i) => i.name)).not.toContain('Rolled oats');
      expect(list.items.map((i) => i.name)).not.toContain('Semi-skimmed milk');
      expect(list.items.map((i) => i.name)).not.toContain('Chicken breast');
    } finally {
      sys.close();
    }
  });

  it('merges manual duplicate items (mergeManualItem), restores deleted items, transfers checked items to pantry, and exports structured checklist (P2-12, P3-10)', async () => {
    const sys = await setup();
    try {
      const list = await createGroceryList(sys.db, sys.repo, sys.ownerId, {
        name: 'Courses Samedi',
        startDate: '2026-10-17',
        endDate: '2026-10-23',
        items: [
          {
            name: 'Blanc de poulet',
            quantity: 400,
            unit: 'g',
            category: 'PROTEIN',
          },
          {
            name: 'Banane',
            quantity: 4,
            unit: 'piece',
            category: 'PRODUCE',
          },
        ],
      });

      // Adding duplicate (even in EN synonym or different compatible mass unit) merges cleanly
      const mergedChicken = await mergeManualItem(
        sys.db,
        sys.repo,
        sys.ownerId,
        list.list.id,
        {
          name: 'Chicken breast',
          quantity: 0.6,
          unit: 'kg',
          category: 'PROTEIN',
          note: 'Bio',
        },
      );
      expect(mergedChicken.quantity).toBe(1);
      expect(mergedChicken.unit).toBe('kg');
      expect(mergedChicken.note).toBe('Bio');

      const afterMerge = await getGroceryListWithItems(
        sys.repo,
        sys.ownerId,
        list.list.id,
      );
      expect(afterMerge.items).toHaveLength(2);

      // Soft-delete + restore (Undo)
      const banana = afterMerge.items.find((i) => i.name === 'Banane')!;
      await deleteGroceryItem(sys.db, sys.repo, sys.ownerId, banana.id);
      expect(
        (await getGroceryListWithItems(sys.repo, sys.ownerId, list.list.id))
          .items,
      ).toHaveLength(1);
      await restoreGroceryItem(sys.db, sys.repo, sys.ownerId, banana.id);
      expect(
        (await getGroceryListWithItems(sys.repo, sys.ownerId, list.list.id))
          .items,
      ).toHaveLength(2);

      // Check chicken, keep banana unchecked
      await toggleGroceryItemChecked(
        sys.db,
        sys.repo,
        sys.ownerId,
        mergedChicken.id,
        true,
      );

      // Structured Markdown checklist export (P3-10)
      const beforeTransfer = await getGroceryListWithItems(
        sys.repo,
        sys.ownerId,
        list.list.id,
      );
      const structuredMd = formatStructuredChecklist(
        beforeTransfer.list,
        beforeTransfer.items,
        'fr',
      );
      expect(structuredMd).toContain(
        '# Courses Samedi (2026-10-17 -> 2026-10-23)',
      );
      expect(structuredMd).toContain('Progression : 1/2 cochés');
      expect(structuredMd).toContain('## Protéines');
      expect(structuredMd).toContain('- [x] Blanc de poulet — 1 kg · Bio');
      expect(structuredMd).toContain('- [ ] Banane — 4 pièce(s)');

      // Pre-seed 500 g of Blanc de poulet in pantry, then transfer checked 1 kg -> 1.5 kg!
      await upsertPantryItem(sys.db, sys.repo, sys.ownerId, {
        name: 'Blanc de poulet',
        quantity: 500,
        unit: 'g',
        category: 'PROTEIN',
      });

      const transfer = await transferCheckedToPantry(
        sys.db,
        sys.repo,
        sys.ownerId,
        list.list.id,
      );
      expect(transfer.transferredCount).toBe(1);
      expect(transfer.removedItemIds).toEqual([mergedChicken.id]);

      const pantryAfter = await listPantryItems(sys.repo, sys.ownerId);
      const chickenPantry = pantryAfter.find(
        (p) => p.name === 'Blanc de poulet',
      );
      expect(chickenPantry).toBeDefined();
      expect(chickenPantry!.quantity).toBe(1.5);
      expect(chickenPantry!.unit).toBe('kg');

      // Checked item moved out of grocery list, unchecked Banane remains
      const listAfter = await getGroceryListWithItems(
        sys.repo,
        sys.ownerId,
        list.list.id,
      );
      expect(listAfter.items.map((i) => i.name)).toEqual(['Banane']);
    } finally {
      sys.close();
    }
  });
});
