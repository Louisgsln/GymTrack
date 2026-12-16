import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import { EntityRepository } from '../repositories/entities';
import {
  diaryEntrySchema,
  nutrientsToNutrientValues,
  type DiaryEntry,
  type FoodProviderId,
  type FoodSnapshot,
  type MealSlot,
  type Nutrients,
  type NutrientValues,
} from '../types/nutrition';
import {
  savedMealItemSchema,
  savedMealSchema,
  type SavedMeal,
  type SavedMealItem,
} from '../types/nutritionAdvanced';
import { DomainError } from '../utils/errors';
import {
  assertValidDiaryDate,
  buildFoodSnapshot,
  cloneFoodSnapshot,
  cloneNutrients,
  scaleNutrients,
} from '../features/nutrition/diaryOperations';
import { normalizeFoodSearchText } from '../features/nutrition/providers/types';
import { sumItemNutrients } from '../features/nutrition/recipes';
import { invalidateDailyAggregateTx } from './dailyAggregates';
import { nutritionOpReceiptKey } from './nutritionDiary';

const mealNameSchema = z.string().trim().min(1).max(100);
const noteContentSchema = z.string().max(2000);

const manyReceiptSchema = z.object({
  kind: z.literal('many'),
  entryIds: z.array(z.uuid()),
});

export interface SavedMealItemDraft {
  position?: number;
  foodProvider?: FoodProviderId;
  foodExternalId?: string;
  foodBarcode?: string;
  foodName: string;
  foodBrand?: string;
  servingId?: string;
  servingDescription: string;
  servings: number;
  nutrients: Nutrients;
  foodSnapshot?: FoodSnapshot;
}

export interface CreateSavedMealInput {
  name: string;
  description?: string;
  defaultMealSlotId?: string | null;
  tags?: string[];
  items: readonly SavedMealItemDraft[];
}

export interface UpdateSavedMealPatch {
  name?: string;
  description?: string | null;
  defaultMealSlotId?: string | null;
  tags?: string[];
  archived?: boolean;
  items?: readonly SavedMealItemDraft[];
}

export interface SavedMealWithItems {
  meal: SavedMeal;
  items: SavedMealItem[];
  totalNutrients: Nutrients;
  totalValues: NutrientValues;
  itemCount: number;
}

export interface SaveDiarySlotAsSavedMealInput {
  diaryDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  entryIds?: readonly string[];
  name: string;
  description?: string;
  tags?: string[];
}

export interface LogSavedMealInput {
  savedMealId: string;
  diaryDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  scale?: number;
  note?: string | null;
  timestampHidden?: boolean;
  requestId?: string;
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function assertPositiveFinite(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new DomainError('INVALID_SERVING');
  }
  return value;
}

async function readSetting(
  tx: SqlConnection,
  key: string,
): Promise<string | null> {
  const row = await tx.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [key],
  );
  return row ? row.value : null;
}

async function upsertSetting(
  tx: SqlConnection,
  key: string,
  value: string,
): Promise<void> {
  await tx.run(
    'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

async function resolveActiveMealSlot(
  repo: EntityRepository,
  slotId: string | null | undefined,
  tx: SqlConnection,
): Promise<MealSlot | null> {
  if (!slotId) return null;
  try {
    const slot = await repo.get('meal_slots', slotId, tx);
    if (slot.deletedAt) throw new DomainError('MEAL_SLOT_NOT_FOUND');
    return slot;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('MEAL_SLOT_NOT_FOUND');
    }
    throw error;
  }
}

async function getLiveSavedMeal(
  repo: EntityRepository,
  savedMealId: string,
  tx: SqlConnection,
): Promise<SavedMeal> {
  try {
    const meal = await repo.get('saved_meals', savedMealId, tx);
    if (meal.deletedAt) throw new DomainError('SAVED_MEAL_NOT_FOUND');
    return meal;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('SAVED_MEAL_NOT_FOUND');
    }
    throw error;
  }
}

async function queryActiveSavedMealItems(
  repo: EntityRepository,
  savedMealId: string,
  tx: SqlConnection,
): Promise<SavedMealItem[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM saved_meal_items WHERE owner_id = ? AND saved_meal_id = ? ORDER BY position, rowid',
    [repo.ownerId, savedMealId],
  );
  return rows
    .map((row) => savedMealItemSchema.parse(JSON.parse(row.payload)))
    .filter((item) => !item.deletedAt)
    .sort(
      (a, b) =>
        a.position - b.position || a.createdAt.localeCompare(b.createdAt),
    );
}

function buildSavedMealSummary(
  meal: SavedMeal,
  items: SavedMealItem[],
): SavedMealWithItems {
  const totalNutrients = sumItemNutrients(items);
  return {
    meal,
    items,
    totalNutrients,
    totalValues: nutrientsToNutrientValues(totalNutrients),
    itemCount: items.length,
  };
}

function buildSavedMealItemEntity(
  repo: EntityRepository,
  savedMealId: string,
  draft: SavedMealItemDraft,
  index: number,
): SavedMealItem {
  assertPositiveFinite(draft.servings);
  const clonedNutrients = cloneNutrients(draft.nutrients);
  const snapshot =
    cloneFoodSnapshot(draft.foodSnapshot) ??
    buildFoodSnapshot(draft.foodName, clonedNutrients, draft.foodBrand ?? null);

  return savedMealItemSchema.parse({
    ...repo.base(),
    savedMealId,
    position: draft.position ?? index,
    foodProvider: draft.foodProvider ?? 'CUSTOM',
    ...(draft.foodExternalId ? { foodExternalId: draft.foodExternalId } : {}),
    ...(draft.foodBarcode ? { foodBarcode: draft.foodBarcode } : {}),
    foodName: draft.foodName,
    ...(draft.foodBrand ? { foodBrand: draft.foodBrand } : {}),
    ...(draft.servingId ? { servingId: draft.servingId } : {}),
    servingDescription: draft.servingDescription,
    servings: draft.servings,
    nutrients: clonedNutrients,
    foodSnapshot: snapshot,
    deletedAt: null,
  });
}

function formatScaledServingDescription(
  description: string,
  scale: number,
): string {
  const text = scale === 1 ? description : `${scale} × ${description}`;
  return text.slice(0, 120);
}

/** Create a reusable saved meal and its items atomically (§70). */
export async function createSavedMeal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CreateSavedMealInput,
): Promise<SavedMealWithItems> {
  assertOwner(repo, ownerId);
  if (!input.items || input.items.length === 0) {
    throw new DomainError('EMPTY_SAVED_MEAL');
  }
  for (const item of input.items) {
    assertPositiveFinite(item.servings);
  }

  return db.transaction(async (tx) => {
    const slot = await resolveActiveMealSlot(repo, input.defaultMealSlotId, tx);
    const mealEntity = savedMealSchema.parse({
      ...repo.base(),
      name: input.name,
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      defaultMealSlotId: slot ? slot.id : null,
      ...(input.tags ? { tags: input.tags } : {}),
      archived: false,
      deletedAt: null,
    });

    const savedMeal = await repo.save('saved_meals', mealEntity, tx);
    const savedItems: SavedMealItem[] = [];
    for (let i = 0; i < input.items.length; i += 1) {
      const itemEntity = buildSavedMealItemEntity(
        repo,
        savedMeal.id,
        input.items[i]!,
        i,
      );
      savedItems.push(await repo.save('saved_meal_items', itemEntity, tx));
    }

    return buildSavedMealSummary(savedMeal, savedItems);
  });
}

/** Update a saved meal's metadata and/or items atomically without altering already-logged diary entries (§70). */
export async function updateSavedMeal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  savedMealId: string,
  patch: UpdateSavedMealPatch,
): Promise<SavedMealWithItems> {
  assertOwner(repo, ownerId);
  if (patch.items !== undefined) {
    if (patch.items.length === 0) {
      throw new DomainError('EMPTY_SAVED_MEAL');
    }
    for (const item of patch.items) {
      assertPositiveFinite(item.servings);
    }
  }

  return db.transaction(async (tx) => {
    const existing = await getLiveSavedMeal(repo, savedMealId, tx);

    let nextSlotId = existing.defaultMealSlotId ?? null;
    if (patch.defaultMealSlotId !== undefined) {
      const slot = await resolveActiveMealSlot(
        repo,
        patch.defaultMealSlotId,
        tx,
      );
      nextSlotId = slot ? slot.id : null;
    }

    const updatedMeal = await repo.save(
      'saved_meals',
      savedMealSchema.parse({
        ...existing,
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.description !== undefined
          ? patch.description === null
            ? { description: undefined }
            : { description: patch.description }
          : {}),
        defaultMealSlotId: nextSlotId,
        ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
        ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
      }),
      tx,
    );

    let activeItems: SavedMealItem[];
    if (patch.items !== undefined) {
      const previousItems = await queryActiveSavedMealItems(
        repo,
        savedMealId,
        tx,
      );
      const deletedAt = repo.runtime.now();
      for (const prev of previousItems) {
        await repo.save('saved_meal_items', { ...prev, deletedAt }, tx);
      }

      activeItems = [];
      for (let i = 0; i < patch.items.length; i += 1) {
        const itemEntity = buildSavedMealItemEntity(
          repo,
          savedMealId,
          patch.items[i]!,
          i,
        );
        activeItems.push(await repo.save('saved_meal_items', itemEntity, tx));
      }
    } else {
      activeItems = await queryActiveSavedMealItems(repo, savedMealId, tx);
    }

    return buildSavedMealSummary(updatedMeal, activeItems);
  });
}

/** Soft-delete a saved meal and its items atomically while keeping diary history intact (§70). */
export async function deleteSavedMeal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  savedMealId: string,
): Promise<SavedMeal> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const existing = await getLiveSavedMeal(repo, savedMealId, tx);
    const activeItems = await queryActiveSavedMealItems(repo, savedMealId, tx);
    const deletedAt = repo.runtime.now();

    for (const item of activeItems) {
      await repo.save('saved_meal_items', { ...item, deletedAt }, tx);
    }

    return repo.save('saved_meals', { ...existing, deletedAt }, tx);
  });
}

/** List active saved meals with their items and summed nutrients (§70). */
export async function listSavedMeals(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: { includeArchived?: boolean; search?: string } = {},
): Promise<SavedMealWithItems[]> {
  assertOwner(repo, ownerId);

  const [mealRows, itemRows] = await Promise.all([
    db.all<{ payload: string }>(
      'SELECT payload FROM saved_meals WHERE owner_id = ? ORDER BY name, rowid',
      [ownerId],
    ),
    db.all<{ payload: string }>(
      'SELECT payload FROM saved_meal_items WHERE owner_id = ? ORDER BY position, rowid',
      [ownerId],
    ),
  ]);

  const normalizedQuery = options.search
    ? normalizeFoodSearchText(options.search)
    : '';

  const itemsByMeal = new Map<string, SavedMealItem[]>();
  for (const row of itemRows) {
    const item = savedMealItemSchema.parse(JSON.parse(row.payload));
    if (item.deletedAt) continue;
    const bucket = itemsByMeal.get(item.savedMealId);
    if (bucket) {
      bucket.push(item);
    } else {
      itemsByMeal.set(item.savedMealId, [item]);
    }
  }

  const results: SavedMealWithItems[] = [];
  for (const row of mealRows) {
    const meal = savedMealSchema.parse(JSON.parse(row.payload));
    if (meal.deletedAt) continue;
    if (!options.includeArchived && meal.archived) continue;

    if (normalizedQuery) {
      const haystack = normalizeFoodSearchText(
        [meal.name, meal.description ?? '', ...(meal.tags ?? [])].join(' '),
      );
      if (!haystack.includes(normalizedQuery)) continue;
    }

    const items = (itemsByMeal.get(meal.id) ?? []).sort(
      (a, b) =>
        a.position - b.position || a.createdAt.localeCompare(b.createdAt),
    );
    results.push(buildSavedMealSummary(meal, items));
  }

  return results.sort(
    (a, b) =>
      a.meal.name.localeCompare(b.meal.name) ||
      a.meal.id.localeCompare(b.meal.id),
  );
}

/** Fetch a single saved meal with its active items and summed nutrients (§70). */
export async function getSavedMealWithItems(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  savedMealId: string,
): Promise<SavedMealWithItems> {
  assertOwner(repo, ownerId);
  const meal = await getLiveSavedMeal(repo, savedMealId, db);
  const items = await queryActiveSavedMealItems(repo, savedMealId, db);
  return buildSavedMealSummary(meal, items);
}

/** Snapshot entries from a diary date / meal slot into a reusable saved meal (§70). */
export async function saveDiarySlotAsSavedMeal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: SaveDiarySlotAsSavedMealInput,
): Promise<SavedMealWithItems> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);

  return db.transaction(async (tx) => {
    const rows = await tx.all<{ payload: string }>(
      'SELECT payload FROM food_diary_entries WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
      [ownerId, input.diaryDate],
    );
    const dayEntries = rows
      .map((row) => diaryEntrySchema.parse(JSON.parse(row.payload)))
      .filter((entry) => !entry.deletedAt);

    let selectedEntries: DiaryEntry[];
    if (input.entryIds && input.entryIds.length > 0) {
      const allowed = new Set(input.entryIds);
      selectedEntries = dayEntries.filter((entry) => allowed.has(entry.id));
    } else if (input.mealSlotId !== undefined && input.mealSlotId !== null) {
      selectedEntries = dayEntries.filter(
        (entry) => entry.mealSlotId === input.mealSlotId,
      );
    } else if (input.mealName !== undefined) {
      const targetMeal = normalizeFoodSearchText(input.mealName);
      selectedEntries = dayEntries.filter(
        (entry) => normalizeFoodSearchText(entry.meal) === targetMeal,
      );
    } else {
      selectedEntries = dayEntries;
    }

    if (selectedEntries.length === 0) {
      throw new DomainError('EMPTY_SAVED_MEAL');
    }

    const defaultSlotId =
      input.mealSlotId ?? selectedEntries[0]?.mealSlotId ?? null;
    const slot = await resolveActiveMealSlot(repo, defaultSlotId, tx);

    const mealEntity = savedMealSchema.parse({
      ...repo.base(),
      name: input.name,
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      defaultMealSlotId: slot ? slot.id : null,
      ...(input.tags ? { tags: input.tags } : {}),
      archived: false,
      deletedAt: null,
    });
    const savedMeal = await repo.save('saved_meals', mealEntity, tx);

    const savedItems: SavedMealItem[] = [];
    for (let i = 0; i < selectedEntries.length; i += 1) {
      const entry = selectedEntries[i]!;
      const clonedNutrients = cloneNutrients(entry.nutrients);
      const snapshot =
        cloneFoodSnapshot(entry.foodSnapshot) ??
        buildFoodSnapshot(entry.name, clonedNutrients, entry.foodBrand ?? null);

      const servingDescription =
        entry.servingDescription ??
        (entry.grams !== null ? `${entry.grams} g` : '1 serving');
      const servings =
        entry.servings !== null &&
        entry.servings !== undefined &&
        entry.servings > 0
          ? entry.servings
          : 1;

      const itemEntity = savedMealItemSchema.parse({
        ...repo.base(),
        savedMealId: savedMeal.id,
        position: i,
        foodProvider: entry.foodProvider ?? 'CUSTOM',
        ...(entry.foodExternalId
          ? { foodExternalId: entry.foodExternalId }
          : {}),
        ...(entry.foodBarcode ? { foodBarcode: entry.foodBarcode } : {}),
        foodName: entry.name,
        ...(entry.foodBrand ? { foodBrand: entry.foodBrand } : {}),
        ...(entry.servingId ? { servingId: entry.servingId } : {}),
        servingDescription,
        servings,
        nutrients: clonedNutrients,
        foodSnapshot: snapshot,
        deletedAt: null,
      });

      savedItems.push(await repo.save('saved_meal_items', itemEntity, tx));
    }

    return buildSavedMealSummary(savedMeal, savedItems);
  });
}

/**
 * Atomically log every item of a saved meal as independent diary entries with
 * immutable `foodSnapshot` copies, optional scale multiplier, and idempotency receipt (§70).
 */
export async function logSavedMeal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogSavedMealInput,
): Promise<DiaryEntry[]> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);

  const scale = assertPositiveFinite(input.scale ?? 1);
  const note =
    input.note !== undefined && input.note !== null
      ? noteContentSchema.parse(input.note)
      : (input.note ?? null);
  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existingReceipt = await readSetting(tx, receiptKey);
      if (existingReceipt) {
        const parsed = manyReceiptSchema.parse(JSON.parse(existingReceipt));
        const entries: DiaryEntry[] = [];
        for (const entryId of parsed.entryIds) {
          entries.push(await repo.get('food_diary_entries', entryId, tx));
        }
        return entries;
      }
    }

    const meal = await getLiveSavedMeal(repo, input.savedMealId, tx);
    const items = await queryActiveSavedMealItems(repo, meal.id, tx);
    if (items.length === 0) {
      throw new DomainError('EMPTY_SAVED_MEAL');
    }

    const targetSlotId =
      input.mealSlotId !== undefined
        ? input.mealSlotId
        : (meal.defaultMealSlotId ?? null);
    const slot = await resolveActiveMealSlot(repo, targetSlotId, tx);
    const resolvedMealName =
      input.mealName !== undefined
        ? mealNameSchema.parse(input.mealName)
        : slot
          ? slot.label
          : mealNameSchema.parse(meal.name.slice(0, 100));

    const loggedEntries: DiaryEntry[] = [];
    for (const item of items) {
      const scaledNutrients = scaleNutrients(item.nutrients, scale);
      const scaledServings = item.servings * scale;
      const immutableSnapshot = buildFoodSnapshot(
        item.foodName,
        scaledNutrients,
        item.foodBrand ?? null,
      );
      const base = repo.base();

      const saved = await repo.save(
        'food_diary_entries',
        {
          ...base,
          diaryDate: input.diaryDate,
          meal: resolvedMealName,
          name: item.foodName,
          grams: null,
          source: item.foodProvider === 'CUSTOM' ? 'CUSTOM' : 'PROVIDER',
          foodId: item.foodExternalId ?? item.id,
          nutrients: cloneNutrients(scaledNutrients),
          loggedAt: base.createdAt,
          deletedAt: null,
          mealSlotId: slot ? slot.id : null,
          servingId: item.servingId ?? null,
          servings: scaledServings,
          servingDescription: formatScaledServingDescription(
            item.servingDescription,
            scale,
          ),
          ...(input.timestampHidden !== undefined
            ? { timestampHidden: input.timestampHidden }
            : {}),
          note,
          foodProvider: item.foodProvider,
          foodExternalId: item.foodExternalId ?? null,
          foodQualityLabel:
            item.foodProvider === 'CUSTOM'
              ? 'PERSONAL'
              : item.foodProvider === 'OPEN_FOOD_FACTS'
                ? 'COMMUNITY'
                : 'TRUSTED',
          foodBarcode: item.foodBarcode ?? null,
          foodBrand: item.foodBrand ?? null,
          foodSnapshot: immutableSnapshot,
        },
        tx,
      );

      loggedEntries.push(saved);
    }

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'many',
          entryIds: loggedEntries.map((entry) => entry.id),
        }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, input.diaryDate);
    return loggedEntries;
  });
}
