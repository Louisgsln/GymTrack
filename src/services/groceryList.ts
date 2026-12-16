import { z } from 'zod';
import {
  getCanonicalIngredientKey,
  localizeIngredientName,
} from '../data/recipeLibrary';
import type { Database, SqlConnection } from '../database/connection';
import { localDiaryDate } from '../features/nutrition/calculations';
import { tGrocery } from '../i18n/grocery';
import { EntityRepository } from '../repositories/entities';
import {
  groceryCategories,
  groceryCategorySchema,
  groceryItemSchema,
  groceryListSchema,
  groceryUnitSchema,
  mealPlanDaySchema,
  mealPlanMealSchema,
  pantryItemSchema,
  type GroceryCategory,
  type GroceryItem,
  type GroceryList,
  type GroceryListStatus,
  type GroceryUnit,
  type MealPlan,
  type MealPlanDay,
  type MealPlanMeal,
  type PantryItem,
} from '../types/planningPhotos';
import { DomainError } from '../utils/errors';

export const GROCERY_SHARE_SCHEMA_VERSION = 1 as const;
const MAX_GROCERY_SHARE_BYTES = 256 * 1024;
const EPSILON = 1e-9;

export type GroceryUnitDimension = 'MASS' | 'VOLUME' | 'PIECE' | 'SERVING';

export interface QuantityWithUnit {
  quantity: number;
  unit: GroceryUnit;
}

export type MergeQuantityResult =
  | {
      compatible: true;
      merged: QuantityWithUnit;
    }
  | {
      compatible: false;
      items: [QuantityWithUnit, QuantityWithUnit];
    };

export interface SubtractQuantityResult {
  compatible: boolean;
  remaining: QuantityWithUnit | null;
  coveredCompletely: boolean;
  consumedAvailable: QuantityWithUnit | null;
}

export interface GroceryCategoryGroup {
  category: GroceryCategory;
  items: GroceryItem[];
}

export interface GroceryListWithItems {
  list: GroceryList;
  items: GroceryItem[];
  grouped: GroceryCategoryGroup[];
}

export interface GenerateGroceryListInput {
  mealPlanId: string;
  name?: string;
  excludePantry?: boolean;
  locale?: 'fr' | 'en';
}

export interface TransferCheckedToPantryResult {
  transferredCount: number;
  pantryItems: PantryItem[];
  removedItemIds: string[];
}

export interface AddGroceryItemInput {
  name: string;
  quantity: number;
  unit: GroceryUnit;
  category?: GroceryCategory;
  checked?: boolean;
  alreadyInPantry?: boolean;
  sourceMealIds?: string[];
  note?: string;
}

export interface CreateGroceryListInput {
  name: string;
  mealPlanId?: string | null;
  startDate?: string;
  endDate?: string;
  status?: GroceryListStatus;
  items?: readonly AddGroceryItemInput[];
}

export interface ListGroceryListsOptions {
  status?: GroceryListStatus;
  includeArchived?: boolean;
}

export interface UpsertPantryItemInput {
  id?: string;
  name: string;
  quantity: number;
  unit: GroceryUnit;
  category?: GroceryCategory;
  expiresOn?: string | null;
  lowStockThreshold?: number | null;
  note?: string | null;
}

export interface ListPantryItemsOptions {
  category?: GroceryCategory;
  search?: string;
}

export type PantryExpiryStatus = 'NONE' | 'OK' | 'EXPIRING_SOON' | 'EXPIRED';

export const portableGroceryShareItemSchema = z
  .object({
    name: z.string().trim().min(1).max(160),
    quantity: z.number().finite().positive().max(100000),
    unit: groceryUnitSchema,
    category: groceryCategorySchema,
    checked: z.boolean().optional(),
    alreadyInPantry: z.boolean().optional(),
    note: z.string().max(1000).optional(),
  })
  .strict();

export const portableGroceryShareSchema = z
  .object({
    schemaVersion: z.literal(GROCERY_SHARE_SCHEMA_VERSION),
    kind: z.literal('gymtrack.grocery_list'),
    exportedAt: z.iso.datetime(),
    list: z
      .object({
        name: z.string().trim().min(1).max(160),
        startDate: z.iso.date().optional(),
        endDate: z.iso.date().optional(),
      })
      .strict(),
    items: z.array(portableGroceryShareItemSchema).max(500),
  })
  .strict();

export type PortableGrocerySharePayload = z.infer<
  typeof portableGroceryShareSchema
>;

// ---------------------------------------------------------------------------
// Normalization & Unit Merging (§120)
// ---------------------------------------------------------------------------

const MASS_TO_GRAMS: Readonly<Record<'g' | 'kg' | 'oz', number>> = {
  g: 1,
  kg: 1000,
  oz: 28.349523125,
};

const VOLUME_TO_ML: Readonly<
  Record<'ml' | 'l' | 'tsp' | 'tbsp' | 'cup', number>
> = {
  ml: 1,
  l: 1000,
  tsp: 5,
  tbsp: 15,
  cup: 240,
};

const SINGULAR_INVARIANT_WORDS = new Set<string>([
  'ananas',
  'asparagus',
  'bass',
  'chia',
  'citrus',
  'cocoa',
  'couscous',
  'cress',
  'feta',
  'frais',
  'glass',
  'grass',
  'houmous',
  'hummus',
  'jus',
  'mais',
  'milk',
  'noix',
  'oats',
  'pasta',
  'pois',
  'quinoa',
  'radis',
  'rice',
  'riz',
  'salsa',
  'soda',
  'swiss',
  'tofu',
  'tuna',
]);

function roundQuantity(value: number): number {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function singularizeWord(word: string): string {
  if (word.length <= 3 || SINGULAR_INVARIANT_WORDS.has(word)) {
    return word;
  }
  if (word.endsWith('ies') && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.endsWith('eaux') && word.length > 4) {
    return word.slice(0, -1);
  }
  if (word === 'choux' || word === 'cailloux' || word === 'hiboux') {
    return word.slice(0, -1);
  }
  if (word.endsWith('oes') && word.length > 4) {
    return word.slice(0, -2);
  }
  if (
    (word.endsWith('ches') ||
      word.endsWith('shes') ||
      word.endsWith('xes') ||
      word.endsWith('zes')) &&
    word.length > 4
  ) {
    return word.slice(0, -2);
  }
  if (
    word.endsWith('s') &&
    !word.endsWith('ss') &&
    !word.endsWith('us') &&
    !word.endsWith('is')
  ) {
    return word.slice(0, -1);
  }
  return word;
}

/**
 * Normalize an ingredient name for matching and deduplication across FR & EN (§120):
 * - folds ligatures (`œ -> oe`, `æ -> ae`) and strips diacritics
 * - lowercases, trims, removes non-alphanumeric separators
 * - applies conservative FR & EN plural normalization
 */
export function normalizeIngredientName(raw: string): string {
  const folded = raw
    .trim()
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

  if (!folded) {
    return '';
  }

  return folded
    .split(/\s+/)
    .map((word) => singularizeWord(word))
    .join(' ');
}

export function getUnitDimension(unit: GroceryUnit): GroceryUnitDimension {
  if (unit === 'g' || unit === 'kg' || unit === 'oz') {
    return 'MASS';
  }
  if (
    unit === 'ml' ||
    unit === 'l' ||
    unit === 'tsp' ||
    unit === 'tbsp' ||
    unit === 'cup'
  ) {
    return 'VOLUME';
  }
  if (unit === 'piece') {
    return 'PIECE';
  }
  return 'SERVING';
}

export function areUnitsCompatible(a: GroceryUnit, b: GroceryUnit): boolean {
  return getUnitDimension(a) === getUnitDimension(b);
}

function toBaseAmount(input: QuantityWithUnit): number {
  const dim = getUnitDimension(input.unit);
  if (dim === 'MASS') {
    return input.quantity * MASS_TO_GRAMS[input.unit as 'g' | 'kg' | 'oz'];
  }
  if (dim === 'VOLUME') {
    return (
      input.quantity *
      VOLUME_TO_ML[input.unit as 'ml' | 'l' | 'tsp' | 'tbsp' | 'cup']
    );
  }
  return input.quantity;
}

function fromBaseAmount(
  dimension: GroceryUnitDimension,
  baseAmount: number,
): QuantityWithUnit {
  const cleanBase = roundQuantity(baseAmount);
  if (dimension === 'MASS') {
    if (cleanBase >= 1000) {
      return { quantity: roundQuantity(cleanBase / 1000), unit: 'kg' };
    }
    return { quantity: cleanBase, unit: 'g' };
  }
  if (dimension === 'VOLUME') {
    if (cleanBase >= 1000) {
      return { quantity: roundQuantity(cleanBase / 1000), unit: 'l' };
    }
    return { quantity: cleanBase, unit: 'ml' };
  }
  if (dimension === 'PIECE') {
    return { quantity: cleanBase, unit: 'piece' };
  }
  return { quantity: cleanBase, unit: 'serving' };
}

/**
 * Canonicalize a quantity within its unit dimension (§120):
 * - MASS (`g`, `kg`, `oz`) -> `g` (< 1000g) or `kg` (>= 1000g)
 * - VOLUME (`ml`, `l`, `tsp`, `tbsp`, `cup`) -> `ml` (< 1000ml) or `l` (>= 1000ml)
 * - COUNT (`piece`, `serving`) -> kept in exact unit
 */
export function canonicalizeQuantity(
  input: QuantityWithUnit,
): QuantityWithUnit {
  const dim = getUnitDimension(input.unit);
  return fromBaseAmount(dim, toBaseAmount(input));
}

/**
 * Merge two quantities when their units share a compatible physical dimension (§120).
 * Keeps incompatible dimensions (e.g. `piece` vs `g`, `g` vs `ml`, `piece` vs `serving`)
 * as distinct items without inventing fake conversions.
 */
export function mergeCompatibleQuantities(
  a: QuantityWithUnit,
  b: QuantityWithUnit,
): MergeQuantityResult {
  const dimA = getUnitDimension(a.unit);
  const dimB = getUnitDimension(b.unit);
  if (dimA !== dimB) {
    return {
      compatible: false,
      items: [{ ...a }, { ...b }],
    };
  }
  const merged = fromBaseAmount(dimA, toBaseAmount(a) + toBaseAmount(b));
  return {
    compatible: true,
    merged,
  };
}

/**
 * Subtract an available pantry quantity from a needed grocery quantity when compatible (§121).
 */
export function subtractCompatibleQuantity(
  needed: QuantityWithUnit,
  available: QuantityWithUnit,
): SubtractQuantityResult {
  const dimNeeded = getUnitDimension(needed.unit);
  const dimAvailable = getUnitDimension(available.unit);
  if (dimNeeded !== dimAvailable) {
    return {
      compatible: false,
      remaining: canonicalizeQuantity(needed),
      coveredCompletely: false,
      consumedAvailable: null,
    };
  }

  const neededBase = toBaseAmount(needed);
  const availableBase = Math.max(0, toBaseAmount(available));
  if (availableBase <= EPSILON) {
    return {
      compatible: true,
      remaining: fromBaseAmount(dimNeeded, neededBase),
      coveredCompletely: false,
      consumedAvailable: null,
    };
  }
  if (availableBase + EPSILON >= neededBase) {
    return {
      compatible: true,
      remaining: null,
      coveredCompletely: true,
      consumedAvailable: fromBaseAmount(dimNeeded, neededBase),
    };
  }
  return {
    compatible: true,
    remaining: fromBaseAmount(dimNeeded, neededBase - availableBase),
    coveredCompletely: false,
    consumedAvailable: fromBaseAmount(dimNeeded, availableBase),
  };
}

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function resolveNormalizedName(rawName: string, provided?: string): string {
  const candidate = normalizeIngredientName(provided ?? rawName);
  if (candidate) return candidate;
  const fallback = normalizeIngredientName(rawName);
  if (fallback) return fallback;
  return rawName.trim().toLowerCase();
}

function parseIsoDateUtcMs(isoDate: string): number {
  const parsed = z.iso.date().safeParse(isoDate);
  if (!parsed.success) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const [y, m, d] = parsed.data.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!);
}

function addDaysIsoDate(isoDate: string, days: number): string {
  const ms = parseIsoDateUtcMs(isoDate) + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function daysUntilDate(
  targetDate: string,
  referenceDate: string,
): number {
  const refIso = referenceDate.slice(0, 10);
  const diffMs = parseIsoDateUtcMs(targetDate) - parseIsoDateUtcMs(refIso);
  return Math.round(diffMs / 86_400_000);
}

export function getPantryExpiryStatus(
  expiresOn: string | undefined,
  referenceDate: string,
  withinDays = 7,
): PantryExpiryStatus {
  if (!expiresOn) return 'NONE';
  const days = daysUntilDate(expiresOn, referenceDate);
  if (days < 0) return 'EXPIRED';
  if (days <= withinDays) return 'EXPIRING_SOON';
  return 'OK';
}

async function getLiveMealPlan(
  repo: EntityRepository,
  mealPlanId: string,
  tx: SqlConnection,
): Promise<MealPlan> {
  try {
    const plan = await repo.get('meal_plans', mealPlanId, tx);
    if (plan.deletedAt) throw new DomainError('MEAL_PLAN_NOT_FOUND');
    return plan;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('MEAL_PLAN_NOT_FOUND');
    }
    throw error;
  }
}

async function getLiveGroceryList(
  repo: EntityRepository,
  groceryListId: string,
  tx: SqlConnection,
): Promise<GroceryList> {
  try {
    const list = await repo.get('grocery_lists', groceryListId, tx);
    if (list.deletedAt) throw new DomainError('GROCERY_LIST_NOT_FOUND');
    return list;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('GROCERY_LIST_NOT_FOUND');
    }
    throw error;
  }
}

async function getLiveGroceryItem(
  repo: EntityRepository,
  groceryItemId: string,
  tx: SqlConnection,
): Promise<GroceryItem> {
  try {
    const item = await repo.get('grocery_items', groceryItemId, tx);
    if (item.deletedAt) throw new DomainError('GROCERY_ITEM_NOT_FOUND');
    return item;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('GROCERY_ITEM_NOT_FOUND');
    }
    throw error;
  }
}

async function getLivePantryItem(
  repo: EntityRepository,
  pantryItemId: string,
  tx: SqlConnection,
): Promise<PantryItem> {
  try {
    const item = await repo.get('pantry_items', pantryItemId, tx);
    if (item.deletedAt) throw new DomainError('PANTRY_ITEM_NOT_FOUND');
    return item;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('PANTRY_ITEM_NOT_FOUND');
    }
    throw error;
  }
}

async function queryActiveGroceryItems(
  repo: EntityRepository,
  groceryListId: string,
  tx: SqlConnection,
): Promise<GroceryItem[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM grocery_items WHERE owner_id = ? AND grocery_list_id = ? ORDER BY rowid',
    [repo.ownerId, groceryListId],
  );
  return rows
    .map((row) => groceryItemSchema.parse(JSON.parse(row.payload)))
    .filter((item) => !item.deletedAt);
}

async function queryActivePantryItems(
  repo: EntityRepository,
  tx: SqlConnection,
): Promise<PantryItem[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM pantry_items WHERE owner_id = ? ORDER BY rowid',
    [repo.ownerId],
  );
  return rows
    .map((row) => pantryItemSchema.parse(JSON.parse(row.payload)))
    .filter((item) => !item.deletedAt);
}

// ---------------------------------------------------------------------------
// Category Grouping (§122)
// ---------------------------------------------------------------------------

/**
 * Group active grocery items across the 9 canonical `GroceryCategory` buckets (§122).
 * Includes all 9 categories by default (`includeEmpty = true`).
 */
export function groupGroceryItemsByCategory(
  items: readonly GroceryItem[],
  options: { includeEmpty?: boolean } = {},
): GroceryCategoryGroup[] {
  const includeEmpty = options.includeEmpty ?? true;
  const buckets = new Map<GroceryCategory, GroceryItem[]>();
  for (const category of groceryCategories) {
    buckets.set(category, []);
  }

  for (const item of items) {
    if (item.deletedAt) continue;
    buckets.get(item.category)!.push(item);
  }

  const groups: GroceryCategoryGroup[] = [];
  for (const category of groceryCategories) {
    const categoryItems = buckets
      .get(category)!
      .sort(
        (a, b) =>
          Number(a.checked) - Number(b.checked) ||
          a.name.localeCompare(b.name) ||
          a.id.localeCompare(b.id),
      );
    if (includeEmpty || categoryItems.length > 0) {
      groups.push({ category, items: categoryItems });
    }
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Grocery List Generation & Pantry Subtraction (§119, §121–§122)
// ---------------------------------------------------------------------------

interface AggregatedIngredientBucket {
  name: string;
  normalizedName: string;
  category: GroceryCategory;
  dimension: GroceryUnitDimension;
  quantity: QuantityWithUnit;
  sourceMealIds: Set<string>;
}

/**
 * Generate a categorized grocery list from all non-deleted `meal_plan_meals` of a meal plan,
 * normalizing names, merging compatible units, subtracting compatible pantry stock, and
 * persisting `grocery_lists` + `grocery_items` atomically (§119–§122).
 */
export async function generateGroceryListFromMealPlan(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: GenerateGroceryListInput,
): Promise<GroceryListWithItems> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const plan = await getLiveMealPlan(repo, input.mealPlanId, tx);

    const dayRows = await tx.all<{ payload: string }>(
      'SELECT payload FROM meal_plan_days WHERE owner_id = ? AND meal_plan_id = ? ORDER BY day_index, rowid',
      [ownerId, plan.id],
    );
    const activeDays: MealPlanDay[] = dayRows
      .map((row) => mealPlanDaySchema.parse(JSON.parse(row.payload)))
      .filter((day) => !day.deletedAt);
    const activeDayIds = new Set(activeDays.map((day) => day.id));

    const mealRows = await tx.all<{ payload: string }>(
      'SELECT payload FROM meal_plan_meals WHERE owner_id = ? AND meal_plan_id = ? ORDER BY rowid',
      [ownerId, plan.id],
    );
    const activeMeals: MealPlanMeal[] = mealRows
      .map((row) => mealPlanMealSchema.parse(JSON.parse(row.payload)))
      .filter(
        (meal) =>
          !meal.deletedAt &&
          (activeDayIds.size === 0 || activeDayIds.has(meal.mealPlanDayId)),
      );

    // 1. Aggregate ingredients across all active planned meals, merging only compatible units
    //    and matching bilingual EN↔FR canonical ingredient keys (P1-10)
    const buckets = new Map<string, AggregatedIngredientBucket>();
    for (const meal of activeMeals) {
      for (const ingredient of meal.ingredients) {
        const displayName = input.locale
          ? localizeIngredientName(ingredient.name.trim(), input.locale)
          : ingredient.name.trim();
        const normalizedName = resolveNormalizedName(
          displayName,
          input.locale === 'fr' ? undefined : ingredient.normalizedName,
        );
        const canonicalKey = getCanonicalIngredientKey(ingredient.name);
        const dimension = getUnitDimension(ingredient.unit);
        const key = `${canonicalKey}::${dimension}`;
        const existing = buckets.get(key);

        if (!existing) {
          buckets.set(key, {
            name: displayName,
            normalizedName,
            category: ingredient.category,
            dimension,
            quantity: canonicalizeQuantity({
              quantity: ingredient.quantity,
              unit: ingredient.unit,
            }),
            sourceMealIds: new Set([meal.id]),
          });
        } else {
          const merged = mergeCompatibleQuantities(existing.quantity, {
            quantity: ingredient.quantity,
            unit: ingredient.unit,
          });
          if (merged.compatible) {
            existing.quantity = merged.merged;
            existing.sourceMealIds.add(meal.id);
          }
        }
      }
    }

    // 2. Build compatible pantry stock pool keyed by `${canonicalKey}::${dimension}`
    const pantryItems = await queryActivePantryItems(repo, tx);
    const pantryPool = new Map<string, QuantityWithUnit>();
    for (const pantry of pantryItems) {
      if (pantry.quantity <= 0) continue;
      const canonicalKey = getCanonicalIngredientKey(pantry.name);
      const dimension = getUnitDimension(pantry.unit);
      const key = `${canonicalKey}::${dimension}`;
      const existing = pantryPool.get(key);
      if (!existing) {
        pantryPool.set(
          key,
          canonicalizeQuantity({
            quantity: pantry.quantity,
            unit: pantry.unit,
          }),
        );
      } else {
        const merged = mergeCompatibleQuantities(existing, {
          quantity: pantry.quantity,
          unit: pantry.unit,
        });
        if (merged.compatible) {
          pantryPool.set(key, merged.merged);
        }
      }
    }

    // 3. Create grocery_lists header + grocery_items atomically
    const endDate =
      activeDays.length > 0
        ? activeDays
            .map((day) => day.diaryDate)
            .sort()
            .at(-1)!
        : addDaysIsoDate(plan.startDate, Math.max(0, plan.daysCount - 1));

    const listEntity = groceryListSchema.parse({
      ...repo.base(),
      name: input.name?.trim() || plan.name,
      mealPlanId: plan.id,
      startDate: plan.startDate,
      endDate,
      status: 'ACTIVE',
      deletedAt: null,
    });
    const savedList = await repo.save('grocery_lists', listEntity, tx);

    const savedItems: GroceryItem[] = [];
    for (const [key, bucket] of buckets.entries()) {
      const available = pantryPool.get(key);
      let finalQty = bucket.quantity;
      let alreadyInPantry = false;

      if (available) {
        const sub = subtractCompatibleQuantity(bucket.quantity, available);
        if (sub.compatible) {
          if (sub.coveredCompletely) {
            if (input.excludePantry) {
              continue;
            }
            alreadyInPantry = true;
            finalQty = bucket.quantity;
          } else if (sub.remaining) {
            finalQty = sub.remaining;
          }
        }
      }

      const itemEntity = groceryItemSchema.parse({
        ...repo.base(),
        groceryListId: savedList.id,
        name: bucket.name,
        normalizedName: bucket.normalizedName,
        quantity: finalQty.quantity,
        unit: finalQty.unit,
        category: bucket.category,
        checked: false,
        alreadyInPantry,
        sourceMealIds: [...bucket.sourceMealIds],
        deletedAt: null,
      });
      savedItems.push(await repo.save('grocery_items', itemEntity, tx));
    }

    return {
      list: savedList,
      items: savedItems,
      grouped: groupGroceryItemsByCategory(savedItems),
    };
  });
}

// ---------------------------------------------------------------------------
// Grocery List & Item CRUD (§119, §122)
// ---------------------------------------------------------------------------

export async function createGroceryList(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CreateGroceryListInput,
): Promise<GroceryListWithItems> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    if (input.mealPlanId) {
      await getLiveMealPlan(repo, input.mealPlanId, tx);
    }

    const listEntity = groceryListSchema.parse({
      ...repo.base(),
      name: input.name.trim(),
      mealPlanId: input.mealPlanId ?? null,
      ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
      ...(input.endDate !== undefined ? { endDate: input.endDate } : {}),
      status: input.status ?? 'ACTIVE',
      deletedAt: null,
    });
    const savedList = await repo.save('grocery_lists', listEntity, tx);

    const savedItems: GroceryItem[] = [];
    for (const draft of input.items ?? []) {
      const normalizedName = resolveNormalizedName(draft.name);
      const itemEntity = groceryItemSchema.parse({
        ...repo.base(),
        groceryListId: savedList.id,
        name: draft.name.trim(),
        normalizedName,
        quantity: roundQuantity(draft.quantity),
        unit: draft.unit,
        category: draft.category ?? 'OTHER',
        checked: draft.checked ?? false,
        alreadyInPantry: draft.alreadyInPantry ?? false,
        ...(draft.sourceMealIds ? { sourceMealIds: draft.sourceMealIds } : {}),
        ...(draft.note !== undefined ? { note: draft.note } : {}),
        deletedAt: null,
      });
      savedItems.push(await repo.save('grocery_items', itemEntity, tx));
    }

    return {
      list: savedList,
      items: savedItems,
      grouped: groupGroceryItemsByCategory(savedItems),
    };
  });
}

export async function listGroceryLists(
  repo: EntityRepository,
  ownerId: string,
  options: ListGroceryListsOptions = {},
): Promise<GroceryList[]> {
  assertOwner(repo, ownerId);
  const all = await repo.list('grocery_lists');
  return all
    .filter((list) => {
      if (list.deletedAt) return false;
      if (options.status && list.status !== options.status) return false;
      if (
        !options.includeArchived &&
        !options.status &&
        list.status === 'ARCHIVED'
      ) {
        return false;
      }
      return true;
    })
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
    );
}

export async function getGroceryListWithItems(
  repo: EntityRepository,
  ownerId: string,
  groceryListId: string,
): Promise<GroceryListWithItems> {
  assertOwner(repo, ownerId);
  const list = await getLiveGroceryList(repo, groceryListId, repo.db);
  const items = await queryActiveGroceryItems(repo, groceryListId, repo.db);
  return {
    list,
    items,
    grouped: groupGroceryItemsByCategory(items),
  };
}

/**
 * Add a manual grocery item, automatically merging its quantity into an existing
 * active item in the list when the bilingual canonical ingredient name and unit
 * dimension match (P2-12).
 */
export async function mergeManualItem(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  groceryListId: string,
  input: AddGroceryItemInput,
): Promise<GroceryItem> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    await getLiveGroceryList(repo, groceryListId, tx);
    const trimmedName = input.name.trim();
    const normalizedName = resolveNormalizedName(trimmedName);
    const incomingCanonical = getCanonicalIngredientKey(trimmedName);
    const incomingDimension = getUnitDimension(input.unit);

    const existingItems = await queryActiveGroceryItems(
      repo,
      groceryListId,
      tx,
    );
    const duplicate = existingItems.find(
      (item) =>
        getCanonicalIngredientKey(item.name) === incomingCanonical &&
        getUnitDimension(item.unit) === incomingDimension,
    );

    if (duplicate) {
      const mergedQty = mergeCompatibleQuantities(
        { quantity: duplicate.quantity, unit: duplicate.unit },
        { quantity: input.quantity, unit: input.unit },
      );
      if (mergedQty.compatible) {
        const incomingNote = input.note?.trim();
        let mergedNote = duplicate.note;
        if (incomingNote) {
          if (!mergedNote) {
            mergedNote = incomingNote;
          } else if (!mergedNote.includes(incomingNote)) {
            mergedNote = `${mergedNote} · ${incomingNote}`.slice(0, 1000);
          }
        }
        const mergedSourceMealIds =
          input.sourceMealIds && input.sourceMealIds.length > 0
            ? [
                ...new Set([
                  ...(duplicate.sourceMealIds ?? []),
                  ...input.sourceMealIds,
                ]),
              ]
            : duplicate.sourceMealIds;

        const updatedEntity = groceryItemSchema.parse({
          ...duplicate,
          quantity: mergedQty.merged.quantity,
          unit: mergedQty.merged.unit,
          checked: input.checked ?? false,
          alreadyInPantry: input.alreadyInPantry ?? false,
          ...(mergedSourceMealIds !== undefined
            ? { sourceMealIds: mergedSourceMealIds }
            : {}),
          ...(mergedNote !== undefined ? { note: mergedNote } : {}),
        });
        return repo.save('grocery_items', updatedEntity, tx);
      }
    }

    const entity = groceryItemSchema.parse({
      ...repo.base(),
      groceryListId,
      name: trimmedName,
      normalizedName,
      quantity: roundQuantity(input.quantity),
      unit: input.unit,
      category: input.category ?? 'OTHER',
      checked: input.checked ?? false,
      alreadyInPantry: input.alreadyInPantry ?? false,
      ...(input.sourceMealIds ? { sourceMealIds: input.sourceMealIds } : {}),
      ...(input.note !== undefined ? { note: input.note } : {}),
      deletedAt: null,
    });
    return repo.save('grocery_items', entity, tx);
  });
}

export async function addGroceryItem(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  groceryListId: string,
  input: AddGroceryItemInput,
): Promise<GroceryItem> {
  return mergeManualItem(db, repo, ownerId, groceryListId, input);
}

export async function toggleGroceryItemChecked(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  groceryItemId: string,
  checked?: boolean,
): Promise<GroceryItem> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const existing = await getLiveGroceryItem(repo, groceryItemId, tx);
    return repo.save(
      'grocery_items',
      {
        ...existing,
        checked: checked ?? !existing.checked,
      },
      tx,
    );
  });
}

export async function toggleGroceryItemInPantry(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  groceryItemId: string,
  alreadyInPantry?: boolean,
): Promise<GroceryItem> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const existing = await getLiveGroceryItem(repo, groceryItemId, tx);
    return repo.save(
      'grocery_items',
      {
        ...existing,
        alreadyInPantry: alreadyInPantry ?? !existing.alreadyInPantry,
      },
      tx,
    );
  });
}

export async function deleteGroceryItem(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  groceryItemId: string,
): Promise<GroceryItem> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const existing = await getLiveGroceryItem(repo, groceryItemId, tx);
    return repo.save(
      'grocery_items',
      {
        ...existing,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

/** Restore a soft-deleted grocery item (Undo banner support, P2-12). */
export async function restoreGroceryItem(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  groceryItemId: string,
): Promise<GroceryItem> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    let existing: GroceryItem;
    try {
      existing = await repo.get('grocery_items', groceryItemId, tx);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') {
        throw new DomainError('GROCERY_ITEM_NOT_FOUND');
      }
      throw error;
    }
    return repo.save(
      'grocery_items',
      {
        ...existing,
        deletedAt: null,
      },
      tx,
    );
  });
}

/**
 * Move all checked grocery items from a grocery list into `pantry_items`,
 * merging compatible quantities into existing pantry stock (bilingual EN↔FR)
 * and removing the transferred items from the grocery list atomically (P2-12).
 */
export async function transferCheckedToPantry(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  groceryListId: string,
  options: { removeFromList?: boolean } = {},
): Promise<TransferCheckedToPantryResult> {
  assertOwner(repo, ownerId);
  const removeFromList = options.removeFromList ?? true;

  return db.transaction(async (tx) => {
    await getLiveGroceryList(repo, groceryListId, tx);
    const items = await queryActiveGroceryItems(repo, groceryListId, tx);
    const checkedItems = items.filter((item) => item.checked);

    if (checkedItems.length === 0) {
      return { transferredCount: 0, pantryItems: [], removedItemIds: [] };
    }

    const activePantry = await queryActivePantryItems(repo, tx);
    const pantryByKey = new Map<string, PantryItem>();
    for (const pantry of activePantry) {
      const key = `${getCanonicalIngredientKey(pantry.name)}::${getUnitDimension(pantry.unit)}`;
      pantryByKey.set(key, pantry);
    }

    const savedPantryById = new Map<string, PantryItem>();
    const removedItemIds: string[] = [];
    const deletedAt = repo.runtime.now();

    for (const item of checkedItems) {
      const canonicalKey = getCanonicalIngredientKey(item.name);
      const dimension = getUnitDimension(item.unit);
      const key = `${canonicalKey}::${dimension}`;
      const existingPantry = pantryByKey.get(key);

      let savedPantry: PantryItem;
      if (existingPantry) {
        const merged = mergeCompatibleQuantities(
          { quantity: existingPantry.quantity, unit: existingPantry.unit },
          { quantity: item.quantity, unit: item.unit },
        );
        const nextQty = merged.compatible
          ? merged.merged
          : { quantity: existingPantry.quantity, unit: existingPantry.unit };
        savedPantry = await repo.save(
          'pantry_items',
          pantryItemSchema.parse({
            ...existingPantry,
            quantity: nextQty.quantity,
            unit: nextQty.unit,
            deletedAt: null,
          }),
          tx,
        );
      } else {
        const canonicalQty = canonicalizeQuantity({
          quantity: item.quantity,
          unit: item.unit,
        });
        savedPantry = await repo.save(
          'pantry_items',
          pantryItemSchema.parse({
            ...repo.base(),
            name: item.name.trim(),
            normalizedName: resolveNormalizedName(item.name),
            quantity: canonicalQty.quantity,
            unit: canonicalQty.unit,
            category: item.category,
            deletedAt: null,
          }),
          tx,
        );
      }

      pantryByKey.set(key, savedPantry);
      savedPantryById.set(savedPantry.id, savedPantry);

      if (removeFromList) {
        await repo.save(
          'grocery_items',
          {
            ...item,
            deletedAt,
          },
          tx,
        );
        removedItemIds.push(item.id);
      } else {
        await repo.save(
          'grocery_items',
          {
            ...item,
            checked: false,
            alreadyInPantry: true,
          },
          tx,
        );
      }
    }

    return {
      transferredCount: checkedItems.length,
      pantryItems: [...savedPantryById.values()],
      removedItemIds,
    };
  });
}

export async function deleteGroceryList(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  groceryListId: string,
): Promise<GroceryList> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const existing = await getLiveGroceryList(repo, groceryListId, tx);
    const items = await queryActiveGroceryItems(repo, groceryListId, tx);
    const deletedAt = repo.runtime.now();

    for (const item of items) {
      await repo.save('grocery_items', { ...item, deletedAt }, tx);
    }

    return repo.save('grocery_lists', { ...existing, deletedAt }, tx);
  });
}

// ---------------------------------------------------------------------------
// Sharing & Portable JSON Export / Import (§123)
// ---------------------------------------------------------------------------

function formatQuantityForText(quantity: number): string {
  const clean = roundQuantity(quantity);
  return Number.isInteger(clean) ? String(clean) : String(clean);
}

/**
 * Format a grocery list as a structured Markdown/text checklist grouped by aisle,
 * merging compatible duplicate quantities and displaying checkboxes + progress (P3-10).
 */
export function formatStructuredChecklist(
  list: GroceryList,
  items: readonly GroceryItem[],
  locale: 'fr' | 'en' = 'fr',
): string {
  const headerRange =
    list.startDate && list.endDate
      ? ` (${list.startDate} -> ${list.endDate})`
      : list.startDate
        ? ` (${list.startDate})`
        : '';
  const lines: string[] = [`# ${list.name}${headerRange}`];

  // Merge duplicate items that share canonical ingredient, unit dimension, checked & pantry flags
  const mergedItems: GroceryItem[] = [];
  const mergedByKey = new Map<string, GroceryItem>();
  for (const item of items) {
    if (item.deletedAt) continue;
    const key = [
      item.category,
      getCanonicalIngredientKey(item.name),
      getUnitDimension(item.unit),
      item.checked ? '1' : '0',
      item.alreadyInPantry ? '1' : '0',
    ].join('::');
    const existing = mergedByKey.get(key);
    if (!existing) {
      const copy: GroceryItem = { ...item };
      mergedByKey.set(key, copy);
      mergedItems.push(copy);
    } else {
      const merged = mergeCompatibleQuantities(
        { quantity: existing.quantity, unit: existing.unit },
        { quantity: item.quantity, unit: item.unit },
      );
      if (merged.compatible) {
        existing.quantity = merged.merged.quantity;
        existing.unit = merged.merged.unit;
        if (item.note && existing.note !== item.note) {
          existing.note = existing.note
            ? `${existing.note} · ${item.note}`
            : item.note;
        }
      } else {
        mergedItems.push({ ...item });
      }
    }
  }

  const groups = groupGroceryItemsByCategory(mergedItems, {
    includeEmpty: false,
  });
  if (groups.length === 0) {
    lines.push('', tGrocery(locale, 'grocery.share.emptyChecklist'));
    return lines.join('\n');
  }

  const checkedCount = mergedItems.filter((i) => i.checked).length;
  lines.push(
    tGrocery(locale, 'grocery.share.progressLine', {
      checked: checkedCount,
      total: mergedItems.length,
    }),
  );

  for (const group of groups) {
    lines.push('');
    lines.push(`## ${tGrocery(locale, `grocery.category.${group.category}`)}`);
    for (const item of group.items) {
      const box = item.checked ? '[x]' : '[ ]';
      const unitLabel = tGrocery(locale, `grocery.unit.${item.unit}`);
      const qtyText = `${formatQuantityForText(item.quantity)} ${unitLabel}`;
      const pantrySuffix = item.alreadyInPantry
        ? ` (${tGrocery(locale, 'grocery.list.inPantryTag')})`
        : '';
      const noteSuffix = item.note ? ` · ${item.note}` : '';
      lines.push(
        `- ${box} ${item.name} — ${qtyText}${pantrySuffix}${noteSuffix}`,
      );
    }
  }

  return lines.join('\n');
}

/**
 * Format a grocery list as a clean grouped plain-text/Markdown checklist with `[ ]` / `[x]` checkboxes (§123, P3-10).
 */
export function exportGroceryListText(
  list: GroceryList,
  items: readonly GroceryItem[],
  locale: 'fr' | 'en' = 'fr',
): string {
  return formatStructuredChecklist(list, items, locale);
}

/**
 * Export a grocery list as a versioned portable JSON v1 payload stripped of all personal owner/entity IDs (§123).
 */
export function exportGroceryListPortable(
  list: GroceryList,
  items: readonly GroceryItem[],
): string {
  const payload: PortableGrocerySharePayload = portableGroceryShareSchema.parse(
    {
      schemaVersion: GROCERY_SHARE_SCHEMA_VERSION,
      kind: 'gymtrack.grocery_list',
      exportedAt: list.updatedAt,
      list: {
        name: list.name,
        ...(list.startDate !== undefined ? { startDate: list.startDate } : {}),
        ...(list.endDate !== undefined ? { endDate: list.endDate } : {}),
      },
      items: items
        .filter((item) => !item.deletedAt)
        .map((item) => ({
          name: item.name,
          quantity: item.quantity,
          unit: item.unit,
          category: item.category,
          checked: item.checked,
          alreadyInPantry: item.alreadyInPantry,
          ...(item.note !== undefined ? { note: item.note } : {}),
        })),
    },
  );

  return JSON.stringify(payload, null, 2);
}

/**
 * Strictly validate and atomically import a portable JSON v1 grocery list under the current owner with fresh UUIDs (§123).
 * Throws `DomainError('INVALID_GROCERY_SHARE')` on malformed or invalid payloads.
 */
export async function importGroceryListPortable(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  rawJson: string,
): Promise<GroceryListWithItems> {
  assertOwner(repo, ownerId);

  if (
    typeof rawJson !== 'string' ||
    rawJson.trim().length === 0 ||
    rawJson.length > MAX_GROCERY_SHARE_BYTES
  ) {
    throw new DomainError('INVALID_GROCERY_SHARE');
  }

  let parsedUnknown: unknown;
  try {
    parsedUnknown = JSON.parse(rawJson);
  } catch {
    throw new DomainError('INVALID_GROCERY_SHARE');
  }

  const validated = portableGroceryShareSchema.safeParse(parsedUnknown);
  if (!validated.success) {
    throw new DomainError('INVALID_GROCERY_SHARE');
  }

  const data = validated.data;
  return db.transaction(async (tx) => {
    const listEntity = groceryListSchema.parse({
      ...repo.base(),
      name: data.list.name,
      mealPlanId: null,
      ...(data.list.startDate !== undefined
        ? { startDate: data.list.startDate }
        : {}),
      ...(data.list.endDate !== undefined
        ? { endDate: data.list.endDate }
        : {}),
      status: 'ACTIVE',
      deletedAt: null,
    });
    const savedList = await repo.save('grocery_lists', listEntity, tx);

    const savedItems: GroceryItem[] = [];
    for (const item of data.items) {
      const normalizedName = resolveNormalizedName(item.name);
      const itemEntity = groceryItemSchema.parse({
        ...repo.base(),
        groceryListId: savedList.id,
        name: item.name,
        normalizedName,
        quantity: roundQuantity(item.quantity),
        unit: item.unit,
        category: item.category,
        checked: item.checked ?? false,
        alreadyInPantry: item.alreadyInPantry ?? false,
        sourceMealIds: [],
        ...(item.note !== undefined ? { note: item.note } : {}),
        deletedAt: null,
      });
      savedItems.push(await repo.save('grocery_items', itemEntity, tx));
    }

    return {
      list: savedList,
      items: savedItems,
      grouped: groupGroceryItemsByCategory(savedItems),
    };
  });
}

// ---------------------------------------------------------------------------
// Pantry CRUD & Expiry Queries (§121)
// ---------------------------------------------------------------------------

export async function listPantryItems(
  repo: EntityRepository,
  ownerId: string,
  options: ListPantryItemsOptions = {},
): Promise<PantryItem[]> {
  assertOwner(repo, ownerId);
  const items = await queryActivePantryItems(repo, repo.db);
  const normalizedQuery = options.search
    ? normalizeIngredientName(options.search)
    : '';

  return items
    .filter((item) => {
      if (options.category && item.category !== options.category) return false;
      if (normalizedQuery) {
        const haystack = `${item.normalizedName} ${normalizeIngredientName(item.name)}`;
        if (!haystack.includes(normalizedQuery)) return false;
      }
      return true;
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

export async function upsertPantryItem(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: UpsertPantryItemInput,
): Promise<PantryItem> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const normalizedName = resolveNormalizedName(input.name);
    const inputDimension = getUnitDimension(input.unit);

    let existing: PantryItem | null = null;
    if (input.id) {
      existing = await getLivePantryItem(repo, input.id, tx);
    } else {
      const current = await queryActivePantryItems(repo, tx);
      const canonicalInput = getCanonicalIngredientKey(input.name);
      existing =
        current.find(
          (item) =>
            (item.normalizedName === normalizedName ||
              getCanonicalIngredientKey(item.name) === canonicalInput) &&
            getUnitDimension(item.unit) === inputDimension,
        ) ?? null;
    }

    const expiresOnPatch =
      input.expiresOn === undefined
        ? existing?.expiresOn !== undefined
          ? { expiresOn: existing.expiresOn }
          : {}
        : input.expiresOn === null
          ? {}
          : { expiresOn: input.expiresOn };

    const lowStockPatch =
      input.lowStockThreshold === undefined
        ? existing?.lowStockThreshold !== undefined
          ? { lowStockThreshold: existing.lowStockThreshold }
          : {}
        : input.lowStockThreshold === null
          ? {}
          : { lowStockThreshold: roundQuantity(input.lowStockThreshold) };

    const notePatch =
      input.note === undefined
        ? existing?.note !== undefined
          ? { note: existing.note }
          : {}
        : input.note === null
          ? {}
          : { note: input.note };

    const nextEntity = pantryItemSchema.parse({
      ...(existing ? existing : repo.base()),
      name: input.name.trim(),
      normalizedName,
      quantity: roundQuantity(input.quantity),
      unit: input.unit,
      category: input.category ?? existing?.category ?? 'OTHER',
      ...expiresOnPatch,
      ...lowStockPatch,
      ...notePatch,
      deletedAt: null,
    });

    if (input.expiresOn === null) {
      delete nextEntity.expiresOn;
    }
    if (input.lowStockThreshold === null) {
      delete nextEntity.lowStockThreshold;
    }
    if (input.note === null) {
      delete nextEntity.note;
    }

    return repo.save('pantry_items', nextEntity, tx);
  });
}

export async function adjustPantryQuantity(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  pantryItemId: string,
  delta: number,
): Promise<PantryItem> {
  assertOwner(repo, ownerId);
  if (!Number.isFinite(delta)) {
    throw new DomainError('INVALID_SERVING');
  }

  return db.transaction(async (tx) => {
    const existing = await getLivePantryItem(repo, pantryItemId, tx);
    const nextQuantity = Math.max(0, roundQuantity(existing.quantity + delta));
    return repo.save(
      'pantry_items',
      pantryItemSchema.parse({
        ...existing,
        quantity: nextQuantity,
      }),
      tx,
    );
  });
}

export async function deletePantryItem(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  pantryItemId: string,
): Promise<PantryItem> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const existing = await getLivePantryItem(repo, pantryItemId, tx);
    return repo.save(
      'pantry_items',
      {
        ...existing,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

/**
 * List active pantry items that are already expired or expiring within `withinDays` of `referenceDate` (§121).
 */
export async function listExpiringPantryItems(
  repo: EntityRepository,
  ownerId: string,
  withinDays = 7,
  referenceDate?: string | Date,
): Promise<PantryItem[]> {
  assertOwner(repo, ownerId);
  if (!Number.isFinite(withinDays) || withinDays < 0) {
    throw new DomainError('INVALID_DATE_RANGE');
  }

  const refIso =
    referenceDate instanceof Date
      ? localDiaryDate(referenceDate)
      : typeof referenceDate === 'string'
        ? /^\d{4}-\d{2}-\d{2}$/.test(referenceDate)
          ? referenceDate
          : localDiaryDate(new Date(referenceDate))
        : localDiaryDate(new Date(repo.runtime.now()));
  const cutoffIso = addDaysIsoDate(refIso, Math.floor(withinDays));

  const items = await queryActivePantryItems(repo, repo.db);
  return items
    .filter(
      (item) => item.expiresOn !== undefined && item.expiresOn <= cutoffIso,
    )
    .sort(
      (a, b) =>
        (a.expiresOn ?? '').localeCompare(b.expiresOn ?? '') ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id),
    );
}
