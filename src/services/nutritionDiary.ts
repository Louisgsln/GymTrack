import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import { EntityRepository } from '../repositories/entities';
import {
  diaryEntrySchema,
  foodFavoriteRefSchema,
  foodNoteSchema,
  nutrientsSchema,
  nutritionPrefsSchema,
  type CanonicalFoodItem,
  type DiaryEntry,
  type FoodFavoriteRef,
  type FoodNote,
  type MealSlot,
  type Nutrients,
  type NutritionPrefs,
} from '../types/nutrition';
import { DomainError } from '../utils/errors';
import {
  assertValidDiaryDate,
  buildFoodKeyFromFavoriteRef,
  buildFoodSnapshot,
  cloneFoodSnapshot,
  cloneNutrients,
  computeEntryFromCanonicalFood,
  enumerateDateRange,
  getWeekDates,
  projectFrequentFoods,
  projectRecentFoods,
  scaleNutrients,
  shiftDiaryDate,
  summarizeDiaryEntries,
  type NutrientSummaryTotals,
  type ProjectedFoodHistoryItem,
} from '../features/nutrition/diaryOperations';
import { localDiaryDate } from '../features/nutrition/calculations';
import { invalidateDailyAggregateTx } from './dailyAggregates';
import { compareDiaryEntries, queryEntriesForDate } from './diaryEntries';
import { listMealSlots, mealSlotsForDate } from './mealSlots';

const noteContentSchema = z.string().max(2000);
const mealNameSchema = z.string().trim().min(1).max(100);
const entryNameSchema = z.string().trim().min(1).max(160);
const requestIdSchema = z.string().trim().min(1).max(160);

const singleReceiptSchema = z.object({
  kind: z.literal('single'),
  entryId: z.uuid(),
});

const manyReceiptSchema = z.object({
  kind: z.literal('many'),
  entryIds: z.array(z.uuid()),
});

const copyPreviousReceiptSchema = z.object({
  kind: z.literal('copy_previous'),
  sourceDate: z.iso.date().nullable(),
  entryIds: z.array(z.uuid()),
});

const DEFAULT_NUTRITION_PREFS: NutritionPrefs = {
  timestampsEnabled: true,
};

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function assertNonNegativeFinite(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new DomainError('INVALID_NUTRIENT');
  }
  return value;
}

export function nutritionOpReceiptKey(
  ownerId: string,
  requestId: string,
): string {
  const validId = requestIdSchema.parse(requestId);
  return `nutrition-op:${ownerId}:${validId}`;
}

export function foodFavoritesSettingKey(ownerId: string): string {
  return `food-favorites:${ownerId}`;
}

export function nutritionPrefsSettingKey(ownerId: string): string {
  return `nutrition-prefs:${ownerId}`;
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

async function getLiveDiaryEntry(
  repo: EntityRepository,
  entryId: string,
  tx: SqlConnection,
): Promise<DiaryEntry> {
  const entry = await repo.get('food_diary_entries', entryId, tx);
  if (entry.deletedAt) throw new DomainError('NOT_FOUND');
  return entry;
}

async function loadEntriesByIds(
  repo: EntityRepository,
  ids: readonly string[],
  tx: SqlConnection,
): Promise<DiaryEntry[]> {
  const entries: DiaryEntry[] = [];
  for (const id of ids) {
    entries.push(await repo.get('food_diary_entries', id, tx));
  }
  return entries;
}

async function queryEntriesInDateRange(
  repo: EntityRepository,
  startDate: string,
  endDate: string,
  tx: SqlConnection,
): Promise<DiaryEntry[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM food_diary_entries WHERE owner_id = ? AND diary_date >= ? AND diary_date <= ? ORDER BY diary_date, rowid',
    [repo.ownerId, startDate, endDate],
  );
  return rows
    .map((row) => diaryEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt);
}

async function queryNotesForDate(
  repo: EntityRepository,
  diaryDate: string,
  tx: SqlConnection,
): Promise<FoodNote[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM food_notes WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [repo.ownerId, diaryDate],
  );
  return rows
    .map((row) => foodNoteSchema.parse(JSON.parse(row.payload)))
    .filter((note) => !note.deletedAt)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function resolveMealLabel(
  mealName: string | undefined,
  slot: MealSlot | null,
  fallback = 'Meal',
): string {
  if (mealName !== undefined) {
    return mealNameSchema.parse(mealName);
  }
  if (slot) return slot.label;
  return fallback;
}

function cloneEntryForTarget(
  repo: EntityRepository,
  source: DiaryEntry,
  targetDate: string,
  targetMealSlotId: string | null | undefined,
  targetMeal: string,
): DiaryEntry {
  const base = repo.base();
  const nutrients = cloneNutrients(source.nutrients);
  const snapshot =
    cloneFoodSnapshot(source.foodSnapshot) ??
    buildFoodSnapshot(source.name, nutrients, source.foodBrand ?? null);

  return {
    ...base,
    diaryDate: targetDate,
    meal: targetMeal,
    name: source.name,
    grams: source.grams,
    source: source.source,
    foodId: source.foodId,
    nutrients,
    loggedAt: base.createdAt,
    deletedAt: null,
    mealSlotId:
      targetMealSlotId !== undefined
        ? targetMealSlotId
        : (source.mealSlotId ?? null),
    servingId: source.servingId ?? null,
    servings: source.servings ?? null,
    servingDescription: source.servingDescription ?? null,
    ...(source.timestampHidden !== undefined
      ? { timestampHidden: source.timestampHidden }
      : {}),
    note: source.note ?? null,
    foodProvider: source.foodProvider ?? null,
    foodExternalId: source.foodExternalId ?? null,
    foodQualityLabel: source.foodQualityLabel ?? null,
    foodBarcode: source.foodBarcode ?? null,
    foodBrand: source.foodBrand ?? null,
    foodSnapshot: snapshot,
  };
}

function dedupeSelection(entryIds: readonly string[]): string[] {
  if (entryIds.length === 0) {
    throw new DomainError('EMPTY_BULK_SELECTION');
  }
  const seen = new Set<string>();
  const unique: string[] = [];
  for (const id of entryIds) {
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(id);
    }
  }
  return unique;
}

// ---------------------------------------------------------------------------
// Diary Queries (§40-§41)
// ---------------------------------------------------------------------------

export interface DiaryMeals {
  diaryDate: string;
  slots: MealSlot[];
  entriesBySlot: Record<string, DiaryEntry[]>;
  unassignedEntries: DiaryEntry[];
  dayTotals: NutrientSummaryTotals;
  slotTotals: Record<string, NutrientSummaryTotals>;
}

export interface DayDiaryView extends DiaryMeals {
  notes: FoodNote[];
  prefs: NutritionPrefs;
}

/** Load a complete day diary including meal slots, grouped entries, totals, private notes, and preferences. */
export async function getDayDiary(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<DayDiaryView> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  const [allSlots, entries, notes, prefs] = await Promise.all([
    listMealSlots(repo, ownerId, { includeArchived: false }),
    queryEntriesForDate(repo, diaryDate, repo.db),
    queryNotesForDate(repo, diaryDate, repo.db),
    getNutritionPrefs(db, ownerId),
  ]);

  return { ...groupDayMeals(diaryDate, allSlots, entries), notes, prefs };
}

function groupDayMeals(
  diaryDate: string,
  allSlots: MealSlot[],
  entries: DiaryEntry[],
): DiaryMeals {
  const slots = mealSlotsForDate(allSlots, diaryDate, entries);
  const entriesBySlot: Record<string, DiaryEntry[]> = {};
  const visibleSlotIds = new Set<string>();
  for (const slot of slots) {
    entriesBySlot[slot.id] = [];
    visibleSlotIds.add(slot.id);
  }

  const unassignedEntries: DiaryEntry[] = [];
  for (const entry of entries) {
    if (entry.mealSlotId && visibleSlotIds.has(entry.mealSlotId)) {
      entriesBySlot[entry.mealSlotId]?.push(entry);
    } else {
      unassignedEntries.push(entry);
    }
  }

  const { dayTotals, slotTotals } = summarizeDiaryEntries(entries, slots);

  return {
    diaryDate,
    slots,
    entriesBySlot,
    unassignedEntries,
    dayTotals,
    slotTotals,
  };
}

/** Fetch the visible week with two reads. The calendar dots, totals and meals
 * all come from the same entries, including dated changes to meal visibility. */
export async function getDiaryWeek(
  repo: EntityRepository,
  ownerId: string,
  anchorDate: string,
): Promise<Record<string, DiaryMeals>> {
  assertOwner(repo, ownerId);
  const dates = getWeekDates(anchorDate);
  const [slots, byDate] = await Promise.all([
    listMealSlots(repo, ownerId),
    entriesByDiaryDate(repo, dates),
  ]);
  const week: Record<string, DiaryMeals> = {};
  for (const date of dates) {
    const entries = byDate.get(date) ?? [];
    entries.sort(compareDiaryEntries);
    week[date] = groupDayMeals(date, slots, entries);
  }
  return week;
}

async function entriesByDiaryDate(repo: EntityRepository, dates: string[]) {
  const entries = await queryEntriesInDateRange(
    repo,
    dates[0]!,
    dates[dates.length - 1]!,
    repo.db,
  );
  const byDate = new Map<string, DiaryEntry[]>();
  for (const entry of entries) {
    const day = byDate.get(entry.diaryDate);
    if (day) day.push(entry);
    else byDate.set(entry.diaryDate, [entry]);
  }
  return byDate;
}

export interface CalendarDaySummary {
  diaryDate: string;
  entryCount: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugars?: number;
  sugarAlcohols?: number;
  sodium?: number;
}

export const MAX_CALENDAR_SUMMARY_DAYS = 366;

/** Compute per-day calorie, macro, and entry-count summaries across an inclusive date range (max 366 days by default). */
export async function getDateRangeCalendarSummary(
  repo: EntityRepository,
  ownerId: string,
  startDate: string,
  endDate: string,
  maxDays = MAX_CALENDAR_SUMMARY_DAYS,
): Promise<CalendarDaySummary[]> {
  assertOwner(repo, ownerId);
  const dates = enumerateDateRange(startDate, endDate, maxDays);
  const entriesByDate = await entriesByDiaryDate(repo, dates);

  return dates.map((diaryDate) => {
    const dayEntries = entriesByDate.get(diaryDate) ?? [];
    const { dayTotals } = summarizeDiaryEntries(dayEntries, []);
    return {
      diaryDate,
      entryCount: dayTotals.entryCount,
      calories: dayTotals.calories,
      protein: dayTotals.protein,
      carbs: dayTotals.carbs,
      fat: dayTotals.fat,
      ...(dayTotals.fiber !== undefined ? { fiber: dayTotals.fiber } : {}),
      ...(dayTotals.sugars !== undefined ? { sugars: dayTotals.sugars } : {}),
      ...(dayTotals.sugarAlcohols !== undefined
        ? { sugarAlcohols: dayTotals.sugarAlcohols }
        : {}),
      ...(dayTotals.sodium !== undefined ? { sodium: dayTotals.sodium } : {}),
    };
  });
}

// ---------------------------------------------------------------------------
// Recents, Frequents, Favorites (§52-§54)
// ---------------------------------------------------------------------------

/** Return deduplicated recent foods from the user's diary history (§52). */
export async function getRecentFoods(
  repo: EntityRepository,
  ownerId: string,
  limit = 20,
): Promise<ProjectedFoodHistoryItem[]> {
  assertOwner(repo, ownerId);
  const entries = await repo.list('food_diary_entries');
  return projectRecentFoods(entries, limit);
}

/** Return deduplicated frequent foods ordered by frequency then recency (§53). */
export async function getFrequentFoods(
  repo: EntityRepository,
  ownerId: string,
  options: {
    limit?: number;
    windowDays?: number;
    referenceDate?: string;
  } = {},
): Promise<ProjectedFoodHistoryItem[]> {
  assertOwner(repo, ownerId);
  const entries = await repo.list('food_diary_entries');
  const referenceDate =
    options.windowDays !== undefined
      ? (options.referenceDate ?? localDiaryDate(new Date(repo.runtime.now())))
      : options.referenceDate;
  return projectFrequentFoods(entries, {
    ...options,
    referenceDate,
  });
}

/**
 * Single-pass projection of both recent and frequent foods from one scan of
 * `food_diary_entries`, avoiding duplicate full-table reads.
 */
export async function getRecentAndFrequentFoods(
  repo: EntityRepository,
  ownerId: string,
  options: {
    recentLimit?: number;
    frequentLimit?: number;
    windowDays?: number;
    referenceDate?: string;
  } = {},
): Promise<{
  recents: ProjectedFoodHistoryItem[];
  frequents: ProjectedFoodHistoryItem[];
}> {
  assertOwner(repo, ownerId);
  const entries = await repo.list('food_diary_entries');
  const referenceDate =
    options.windowDays !== undefined
      ? (options.referenceDate ?? localDiaryDate(new Date(repo.runtime.now())))
      : options.referenceDate;
  return {
    recents: projectRecentFoods(entries, options.recentLimit ?? 20),
    frequents: projectFrequentFoods(entries, {
      limit: options.frequentLimit ?? 20,
      windowDays: options.windowDays,
      referenceDate,
    }),
  };
}

/** List persisted favorite foods from `local_settings` (`food-favorites:<ownerId>`), newest first (§54). */
export async function listFavoriteFoods(
  db: Database,
  ownerId: string,
): Promise<FoodFavoriteRef[]> {
  const raw = await readSetting(db, foodFavoritesSettingKey(ownerId));
  if (!raw) return [];
  const parsed = z.array(foodFavoriteRefSchema).parse(JSON.parse(raw));
  return [...parsed].sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export interface ToggleFavoriteResult {
  isFavorite: boolean;
  foodKey: string;
  favorites: FoodFavoriteRef[];
}

/** Toggle a food in `food-favorites:<ownerId>` atomically (§54). */
export async function toggleFavoriteFood(
  db: Database,
  ownerId: string,
  ref: FoodFavoriteRef,
): Promise<ToggleFavoriteResult> {
  const validated = foodFavoriteRefSchema.parse(ref);
  const targetKey = buildFoodKeyFromFavoriteRef(validated);
  const settingKey = foodFavoritesSettingKey(ownerId);

  return db.transaction(async (tx) => {
    const raw = await readSetting(tx, settingKey);
    const current = raw
      ? z.array(foodFavoriteRefSchema).parse(JSON.parse(raw))
      : [];
    const existingIndex = current.findIndex(
      (item) => buildFoodKeyFromFavoriteRef(item) === targetKey,
    );

    let isFavorite: boolean;
    let updated: FoodFavoriteRef[];
    if (existingIndex >= 0) {
      isFavorite = false;
      updated = current.filter((_, index) => index !== existingIndex);
    } else {
      isFavorite = true;
      updated = [validated, ...current];
    }

    const sorted = [...updated].sort((a, b) =>
      b.addedAt.localeCompare(a.addedAt),
    );
    await upsertSetting(tx, settingKey, JSON.stringify(sorted));

    return {
      isFavorite,
      foodKey: targetKey,
      favorites: sorted,
    };
  });
}

/** Check whether a food (by canonical `foodKey` or raw `foodId`) is favorited (§54). */
export async function isFavoriteFood(
  db: Database,
  ownerId: string,
  foodKey: string,
): Promise<boolean> {
  const favorites = await listFavoriteFoods(db, ownerId);
  return favorites.some(
    (item) =>
      buildFoodKeyFromFavoriteRef(item) === foodKey || item.foodId === foodKey,
  );
}

// ---------------------------------------------------------------------------
// Quick Log (§55) & Upgraded Quick Add (§61)
// ---------------------------------------------------------------------------

export interface QuickLogFoodInput {
  food: CanonicalFoodItem;
  diaryDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  servingId?: string | null;
  servings: number;
  note?: string | null;
  timestampHidden?: boolean;
  requestId?: string;
}

/** Log a canonical food with scaled fractional servings, an immutable snapshot, and optional idempotency receipt (§55). */
export async function quickLogFood(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: QuickLogFoodInput,
): Promise<DiaryEntry> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);
  const note =
    input.note !== undefined && input.note !== null
      ? noteContentSchema.parse(input.note)
      : (input.note ?? null);
  const computed = computeEntryFromCanonicalFood(
    input.food,
    input.servingId,
    input.servings,
  );
  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsed = singleReceiptSchema.parse(JSON.parse(existing));
        return repo.get('food_diary_entries', parsed.entryId, tx);
      }
    }

    const slot = await resolveActiveMealSlot(repo, input.mealSlotId, tx);
    const meal = resolveMealLabel(input.mealName, slot);
    const base = repo.base();

    const saved = await repo.save(
      'food_diary_entries',
      {
        ...base,
        diaryDate: input.diaryDate,
        meal,
        name: computed.name,
        grams: computed.grams,
        source: computed.source,
        foodId: computed.foodId,
        nutrients: cloneNutrients(computed.nutrients),
        loggedAt: base.createdAt,
        deletedAt: null,
        mealSlotId: slot ? slot.id : null,
        servingId: computed.servingId,
        servings: computed.servings,
        servingDescription: computed.servingDescription,
        ...(input.timestampHidden !== undefined
          ? { timestampHidden: input.timestampHidden }
          : {}),
        note,
        foodProvider: computed.foodProvider,
        foodExternalId: computed.foodExternalId,
        foodQualityLabel: computed.foodQualityLabel,
        foodBarcode: computed.foodBarcode,
        foodBrand: computed.foodBrand,
        foodSnapshot: cloneFoodSnapshot(computed.foodSnapshot),
      },
      tx,
    );

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({ kind: 'single', entryId: saved.id }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, input.diaryDate);
    return saved;
  });
}

export interface QuickAddNutritionInput {
  diaryDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  label?: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiberG?: number;
  sugarAlcoholsG?: number;
  note?: string | null;
  timestampHidden?: boolean;
  requestId?: string;
}

/** Upgraded Quick Add storing calories, macros, and optional fiber & sugar alcohols without fabricating omitted micros (§61). */
export async function quickAddNutrition(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: QuickAddNutritionInput,
): Promise<DiaryEntry> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);

  const calories = assertNonNegativeFinite(input.calories);
  const protein = assertNonNegativeFinite(input.protein);
  const carbs = assertNonNegativeFinite(input.carbs);
  const fat = assertNonNegativeFinite(input.fat);
  const fiberG =
    input.fiberG !== undefined
      ? assertNonNegativeFinite(input.fiberG)
      : undefined;
  const sugarAlcoholsG =
    input.sugarAlcoholsG !== undefined
      ? assertNonNegativeFinite(input.sugarAlcoholsG)
      : undefined;

  const label =
    input.label !== undefined && input.label.trim().length > 0
      ? entryNameSchema.parse(input.label)
      : 'Quick Add';
  const note =
    input.note !== undefined && input.note !== null
      ? noteContentSchema.parse(input.note)
      : (input.note ?? null);

  const nutrients: Nutrients = {
    energy_kcal: { value: calories, unit: 'kcal' },
    protein: { value: protein, unit: 'g' },
    carbohydrates: { value: carbs, unit: 'g' },
    fat: { value: fat, unit: 'g' },
    ...(fiberG !== undefined ? { fiber: { value: fiberG, unit: 'g' } } : {}),
    ...(sugarAlcoholsG !== undefined
      ? { sugar_alcohols: { value: sugarAlcoholsG, unit: 'g' } }
      : {}),
  };

  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsed = singleReceiptSchema.parse(JSON.parse(existing));
        return repo.get('food_diary_entries', parsed.entryId, tx);
      }
    }

    const slot = await resolveActiveMealSlot(repo, input.mealSlotId, tx);
    const meal = resolveMealLabel(input.mealName, slot);
    const base = repo.base();
    const clonedNutrients = cloneNutrients(nutrients);

    const saved = await repo.save(
      'food_diary_entries',
      {
        ...base,
        diaryDate: input.diaryDate,
        meal,
        name: label,
        grams: null,
        source: 'QUICK_ADD',
        foodId: null,
        nutrients: clonedNutrients,
        loggedAt: base.createdAt,
        deletedAt: null,
        mealSlotId: slot ? slot.id : null,
        servingId: null,
        servings: null,
        servingDescription: null,
        ...(input.timestampHidden !== undefined
          ? { timestampHidden: input.timestampHidden }
          : {}),
        note,
        foodSnapshot: buildFoodSnapshot(label, clonedNutrients, null),
      },
      tx,
    );

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({ kind: 'single', entryId: saved.id }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, input.diaryDate);
    return saved;
  });
}

export interface UpdateDiaryEntryPatch {
  servings?: number;
  servingId?: string | null;
  servingDescription?: string | null;
  grams?: number | null;
  nutrients?: Nutrients;
  note?: string | null;
  timestampHidden?: boolean;
  mealSlotId?: string | null;
  mealName?: string;
  name?: string;
  food?: CanonicalFoodItem;
}

/** Update a diary entry (servings, serving, note, timestamp visibility, meal slot) without mutating any source food. */
export async function updateDiaryEntry(
  repo: EntityRepository,
  ownerId: string,
  entryId: string,
  patch: UpdateDiaryEntryPatch,
): Promise<DiaryEntry> {
  assertOwner(repo, ownerId);
  if (
    patch.servings !== undefined &&
    (!Number.isFinite(patch.servings) || patch.servings <= 0)
  ) {
    throw new DomainError('INVALID_SERVING');
  }
  if (
    patch.grams !== undefined &&
    patch.grams !== null &&
    (!Number.isFinite(patch.grams) || patch.grams <= 0)
  ) {
    throw new DomainError('INVALID_SERVING');
  }

  return repo.db.transaction(async (tx) => {
    const entry = await getLiveDiaryEntry(repo, entryId, tx);

    let nextMealSlotId = entry.mealSlotId;
    let nextMeal = entry.meal;
    if (patch.mealSlotId !== undefined) {
      if (patch.mealSlotId === null) {
        nextMealSlotId = null;
      } else {
        const slot = await resolveActiveMealSlot(repo, patch.mealSlotId, tx);
        nextMealSlotId = slot ? slot.id : null;
        if (slot && patch.mealName === undefined) {
          nextMeal = slot.label;
        }
      }
    }
    if (patch.mealName !== undefined) {
      nextMeal = mealNameSchema.parse(patch.mealName);
    }

    let nextName =
      patch.name !== undefined ? entryNameSchema.parse(patch.name) : entry.name;
    let nextGrams = entry.grams;
    let nextServingId = entry.servingId;
    let nextServings = entry.servings;
    let nextServingDescription = entry.servingDescription;
    let nextNutrients = cloneNutrients(entry.nutrients);
    let nextSnapshot = cloneFoodSnapshot(entry.foodSnapshot);

    if (patch.food) {
      const targetServings = patch.servings ?? entry.servings ?? 1;
      const targetServingId =
        patch.servingId !== undefined ? patch.servingId : entry.servingId;
      const computed = computeEntryFromCanonicalFood(
        patch.food,
        targetServingId,
        targetServings,
      );
      nextName = patch.name !== undefined ? nextName : computed.name;
      nextGrams = computed.grams;
      nextServingId = computed.servingId;
      nextServings = computed.servings;
      nextServingDescription = computed.servingDescription;
      nextNutrients = cloneNutrients(computed.nutrients);
      nextSnapshot = cloneFoodSnapshot(computed.foodSnapshot);
    } else {
      if (patch.nutrients !== undefined) {
        nextNutrients = cloneNutrients(nutrientsSchema.parse(patch.nutrients));
      } else if (patch.servings !== undefined) {
        if (entry.servings && entry.servings > 0) {
          const ratio = patch.servings / entry.servings;
          nextNutrients = scaleNutrients(entry.nutrients, ratio);
          if (entry.grams !== null) {
            nextGrams = entry.grams * ratio;
          }
        }
      }

      if (patch.servings !== undefined) {
        nextServings = patch.servings;
      }
      if (patch.servingId !== undefined) {
        nextServingId = patch.servingId;
      }
      if (patch.servingDescription !== undefined) {
        nextServingDescription = patch.servingDescription;
      }
      if (patch.grams !== undefined) {
        nextGrams = patch.grams;
      }
      if (
        patch.nutrients !== undefined ||
        patch.servings !== undefined ||
        patch.name !== undefined
      ) {
        nextSnapshot = buildFoodSnapshot(
          nextName,
          nextNutrients,
          entry.foodBrand ?? entry.foodSnapshot?.brand ?? null,
        );
      }
    }

    const nextNote =
      patch.note !== undefined
        ? patch.note === null
          ? null
          : noteContentSchema.parse(patch.note)
        : entry.note;

    const updated = await repo.save(
      'food_diary_entries',
      {
        ...entry,
        name: nextName,
        meal: nextMeal,
        mealSlotId: nextMealSlotId,
        grams: nextGrams,
        servingId: nextServingId,
        servings: nextServings,
        servingDescription: nextServingDescription,
        nutrients: nextNutrients,
        foodSnapshot: nextSnapshot,
        note: nextNote,
        ...(patch.timestampHidden !== undefined
          ? { timestampHidden: patch.timestampHidden }
          : {}),
      },
      tx,
    );
    await invalidateDailyAggregateTx(tx, ownerId, entry.diaryDate);
    return updated;
  });
}

/** Soft-delete a diary entry with a synced tombstone. */
export async function deleteDiaryEntry(
  repo: EntityRepository,
  ownerId: string,
  entryId: string,
): Promise<DiaryEntry> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const entry = await repo.get('food_diary_entries', entryId, tx);
    if (entry.deletedAt) return entry;
    const deleted = await repo.save(
      'food_diary_entries',
      {
        ...entry,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
    await invalidateDailyAggregateTx(tx, ownerId, entry.diaryDate);
    return deleted;
  });
}

// ---------------------------------------------------------------------------
// Multi-Day, Copy, Move, Bulk Operations (§62-§66)
// ---------------------------------------------------------------------------

export interface LogFoodAcrossDatesInput {
  food: CanonicalFoodItem;
  dates: string[];
  mealSlotId?: string | null;
  mealName?: string;
  servingId?: string | null;
  servings: number;
  note?: string | null;
  timestampHidden?: boolean;
  requestId?: string;
}

/** Log a canonical food across multiple dates inside one atomic transaction with rollback and idempotency receipt (§62). */
export async function logFoodAcrossDates(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogFoodAcrossDatesInput,
): Promise<DiaryEntry[]> {
  assertOwner(repo, ownerId);
  if (input.dates.length === 0) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  for (const date of input.dates) {
    assertValidDiaryDate(date);
  }
  const note =
    input.note !== undefined && input.note !== null
      ? noteContentSchema.parse(input.note)
      : (input.note ?? null);
  const computed = computeEntryFromCanonicalFood(
    input.food,
    input.servingId,
    input.servings,
  );
  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsed = manyReceiptSchema.parse(JSON.parse(existing));
        return loadEntriesByIds(repo, parsed.entryIds, tx);
      }
    }

    const slot = await resolveActiveMealSlot(repo, input.mealSlotId, tx);
    const meal = resolveMealLabel(input.mealName, slot);
    const created: DiaryEntry[] = [];

    for (const diaryDate of input.dates) {
      const base = repo.base();
      const saved = await repo.save(
        'food_diary_entries',
        {
          ...base,
          diaryDate,
          meal,
          name: computed.name,
          grams: computed.grams,
          source: computed.source,
          foodId: computed.foodId,
          nutrients: cloneNutrients(computed.nutrients),
          loggedAt: base.createdAt,
          deletedAt: null,
          mealSlotId: slot ? slot.id : null,
          servingId: computed.servingId,
          servings: computed.servings,
          servingDescription: computed.servingDescription,
          ...(input.timestampHidden !== undefined
            ? { timestampHidden: input.timestampHidden }
            : {}),
          note,
          foodProvider: computed.foodProvider,
          foodExternalId: computed.foodExternalId,
          foodQualityLabel: computed.foodQualityLabel,
          foodBarcode: computed.foodBarcode,
          foodBrand: computed.foodBrand,
          foodSnapshot: cloneFoodSnapshot(computed.foodSnapshot),
        },
        tx,
      );
      created.push(saved);
    }

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'many',
          entryIds: created.map((entry) => entry.id),
        }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, input.dates);
    return created;
  });
}

export interface CopyMealInput {
  sourceDate: string;
  sourceMealSlotId?: string | null;
  sourceMealName?: string;
  targetDate: string;
  targetMealSlotId?: string | null;
  targetMealName?: string;
  requestId?: string;
}

/** Copy all non-deleted entries from a source date/meal into a target date/meal atomically with new UUIDs and independent snapshots (§63). */
export async function copyMeal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CopyMealInput,
): Promise<DiaryEntry[]> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.sourceDate);
  assertValidDiaryDate(input.targetDate);
  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsed = manyReceiptSchema.parse(JSON.parse(existing));
        return loadEntriesByIds(repo, parsed.entryIds, tx);
      }
    }

    const targetSlot = await resolveActiveMealSlot(
      repo,
      input.targetMealSlotId,
      tx,
    );
    const sourceEntries = await queryEntriesForDate(repo, input.sourceDate, tx);
    const normalizedSourceName = input.sourceMealName?.trim().toLowerCase();

    const matching = sourceEntries.filter((entry) => {
      if (input.sourceMealSlotId) {
        return entry.mealSlotId === input.sourceMealSlotId;
      }
      if (normalizedSourceName) {
        return entry.meal.trim().toLowerCase() === normalizedSourceName;
      }
      return true;
    });

    const created: DiaryEntry[] = [];
    for (const source of matching) {
      const targetMeal =
        input.targetMealName !== undefined
          ? mealNameSchema.parse(input.targetMealName)
          : targetSlot
            ? targetSlot.label
            : source.meal;
      const cloned = cloneEntryForTarget(
        repo,
        source,
        input.targetDate,
        input.targetMealSlotId !== undefined
          ? targetSlot
            ? targetSlot.id
            : null
          : undefined,
        targetMeal,
      );
      created.push(await repo.save('food_diary_entries', cloned, tx));
    }

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'many',
          entryIds: created.map((entry) => entry.id),
        }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, input.targetDate);
    return created;
  });
}

export interface CopyPreviousMealInput {
  targetDate: string;
  mealSlotId?: string | null;
  mealName?: string;
  lookbackDays?: number;
  requestId?: string;
}

export interface CopyPreviousMealResult {
  sourceDate: string | null;
  entries: DiaryEntry[];
}

/** Find the most recent prior date (yesterday or latest within `lookbackDays`, default 14) with entries for that meal and copy atomically (§64). */
export async function copyPreviousMeal(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CopyPreviousMealInput,
): Promise<CopyPreviousMealResult> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.targetDate);
  const lookbackDays = input.lookbackDays ?? 14;
  if (
    !Number.isInteger(lookbackDays) ||
    lookbackDays < 1 ||
    lookbackDays > 365
  ) {
    throw new DomainError('INVALID_DATE_RANGE');
  }

  const earliestDate = shiftDiaryDate(input.targetDate, -lookbackDays);
  const latestPriorDate = shiftDiaryDate(input.targetDate, -1);
  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsed = copyPreviousReceiptSchema.parse(JSON.parse(existing));
        return {
          sourceDate: parsed.sourceDate,
          entries: await loadEntriesByIds(repo, parsed.entryIds, tx),
        };
      }
    }

    const targetSlot = await resolveActiveMealSlot(repo, input.mealSlotId, tx);
    const normalizedMealName = input.mealName?.trim().toLowerCase();

    const candidates = await queryEntriesInDateRange(
      repo,
      earliestDate,
      latestPriorDate,
      tx,
    );

    const matchingCandidates = candidates.filter((entry) => {
      if (input.mealSlotId) {
        return entry.mealSlotId === input.mealSlotId;
      }
      if (normalizedMealName) {
        return entry.meal.trim().toLowerCase() === normalizedMealName;
      }
      return true;
    });

    const sourceDate = matchingCandidates.reduce<string | null>(
      (latest, entry) =>
        latest === null || entry.diaryDate > latest ? entry.diaryDate : latest,
      null,
    );

    if (!sourceDate) {
      if (receiptKey) {
        await upsertSetting(
          tx,
          receiptKey,
          JSON.stringify({
            kind: 'copy_previous',
            sourceDate: null,
            entryIds: [],
          }),
        );
      }
      return { sourceDate: null, entries: [] };
    }

    const toCopy = matchingCandidates
      .filter((entry) => entry.diaryDate === sourceDate)
      .sort(
        (a, b) =>
          a.loggedAt.localeCompare(b.loggedAt) ||
          a.createdAt.localeCompare(b.createdAt) ||
          a.id.localeCompare(b.id),
      );

    const created: DiaryEntry[] = [];
    for (const source of toCopy) {
      const targetMeal =
        input.mealName !== undefined
          ? mealNameSchema.parse(input.mealName)
          : targetSlot
            ? targetSlot.label
            : source.meal;
      const cloned = cloneEntryForTarget(
        repo,
        source,
        input.targetDate,
        input.mealSlotId !== undefined
          ? targetSlot
            ? targetSlot.id
            : null
          : undefined,
        targetMeal,
      );
      created.push(await repo.save('food_diary_entries', cloned, tx));
    }

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'copy_previous',
          sourceDate,
          entryIds: created.map((entry) => entry.id),
        }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, input.targetDate);
    return { sourceDate, entries: created };
  });
}

export interface MoveDiaryEntryInput {
  entryId: string;
  targetDate: string;
  targetMealSlotId?: string | null;
  targetMealName?: string;
}

/** Move a single diary entry to another date and/or meal slot (§65). */
export async function moveDiaryEntry(
  repo: EntityRepository,
  ownerId: string,
  input: MoveDiaryEntryInput,
): Promise<DiaryEntry> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.targetDate);

  return repo.db.transaction(async (tx) => {
    const entry = await getLiveDiaryEntry(repo, input.entryId, tx);
    const targetSlot = await resolveActiveMealSlot(
      repo,
      input.targetMealSlotId,
      tx,
    );

    const nextMealSlotId =
      input.targetMealSlotId !== undefined
        ? targetSlot
          ? targetSlot.id
          : null
        : entry.mealSlotId;
    const nextMeal =
      input.targetMealName !== undefined
        ? mealNameSchema.parse(input.targetMealName)
        : targetSlot
          ? targetSlot.label
          : entry.meal;

    const moved = await repo.save(
      'food_diary_entries',
      {
        ...entry,
        diaryDate: input.targetDate,
        mealSlotId: nextMealSlotId,
        meal: nextMeal,
      },
      tx,
    );
    await invalidateDailyAggregateTx(tx, ownerId, [
      entry.diaryDate,
      input.targetDate,
    ]);
    return moved;
  });
}

/** Atomically soft-delete a selection of diary entries with rollback and optional idempotency receipt (§66). */
export async function bulkDeleteEntries(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  entryIds: string[],
  requestId?: string,
): Promise<DiaryEntry[]> {
  assertOwner(repo, ownerId);
  const uniqueIds = dedupeSelection(entryIds);
  const receiptKey = requestId
    ? nutritionOpReceiptKey(ownerId, requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsed = manyReceiptSchema.parse(JSON.parse(existing));
        return loadEntriesByIds(repo, parsed.entryIds, tx);
      }
    }

    const targets: DiaryEntry[] = [];
    for (const id of uniqueIds) {
      targets.push(await getLiveDiaryEntry(repo, id, tx));
    }

    const deletedAt = repo.runtime.now();
    const updated: DiaryEntry[] = [];
    for (const entry of targets) {
      updated.push(
        await repo.save('food_diary_entries', { ...entry, deletedAt }, tx),
      );
    }

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'many',
          entryIds: updated.map((entry) => entry.id),
        }),
      );
    }

    await invalidateDailyAggregateTx(
      tx,
      ownerId,
      targets.map((entry) => entry.diaryDate),
    );
    return updated;
  });
}

export interface BulkMoveEntriesInput {
  entryIds: string[];
  targetDate: string;
  targetMealSlotId?: string | null;
  targetMealName?: string;
  requestId?: string;
}

/** Atomically move a selection of diary entries to another date and/or meal slot (§66). */
export async function bulkMoveEntries(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: BulkMoveEntriesInput,
): Promise<DiaryEntry[]> {
  assertOwner(repo, ownerId);
  const uniqueIds = dedupeSelection(input.entryIds);
  assertValidDiaryDate(input.targetDate);
  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsed = manyReceiptSchema.parse(JSON.parse(existing));
        return loadEntriesByIds(repo, parsed.entryIds, tx);
      }
    }

    const targetSlot = await resolveActiveMealSlot(
      repo,
      input.targetMealSlotId,
      tx,
    );
    const targets: DiaryEntry[] = [];
    for (const id of uniqueIds) {
      targets.push(await getLiveDiaryEntry(repo, id, tx));
    }

    const moved: DiaryEntry[] = [];
    for (const entry of targets) {
      const nextMealSlotId =
        input.targetMealSlotId !== undefined
          ? targetSlot
            ? targetSlot.id
            : null
          : entry.mealSlotId;
      const nextMeal =
        input.targetMealName !== undefined
          ? mealNameSchema.parse(input.targetMealName)
          : targetSlot
            ? targetSlot.label
            : entry.meal;

      moved.push(
        await repo.save(
          'food_diary_entries',
          {
            ...entry,
            diaryDate: input.targetDate,
            mealSlotId: nextMealSlotId,
            meal: nextMeal,
          },
          tx,
        ),
      );
    }

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'many',
          entryIds: moved.map((entry) => entry.id),
        }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, [
      ...targets.map((entry) => entry.diaryDate),
      input.targetDate,
    ]);
    return moved;
  });
}

export interface BulkCopyEntriesInput {
  entryIds: string[];
  targetDate: string;
  targetMealSlotId?: string | null;
  targetMealName?: string;
  requestId?: string;
}

/** Atomically copy a selection of diary entries to another date and/or meal slot with independent snapshots (§66). */
export async function bulkCopyEntries(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: BulkCopyEntriesInput,
): Promise<DiaryEntry[]> {
  assertOwner(repo, ownerId);
  const uniqueIds = dedupeSelection(input.entryIds);
  assertValidDiaryDate(input.targetDate);
  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsed = manyReceiptSchema.parse(JSON.parse(existing));
        return loadEntriesByIds(repo, parsed.entryIds, tx);
      }
    }

    const targetSlot = await resolveActiveMealSlot(
      repo,
      input.targetMealSlotId,
      tx,
    );
    const sources: DiaryEntry[] = [];
    for (const id of uniqueIds) {
      sources.push(await getLiveDiaryEntry(repo, id, tx));
    }

    const copies: DiaryEntry[] = [];
    for (const source of sources) {
      const targetMeal =
        input.targetMealName !== undefined
          ? mealNameSchema.parse(input.targetMealName)
          : targetSlot
            ? targetSlot.label
            : source.meal;
      const cloned = cloneEntryForTarget(
        repo,
        source,
        input.targetDate,
        input.targetMealSlotId !== undefined
          ? targetSlot
            ? targetSlot.id
            : null
          : undefined,
        targetMeal,
      );
      copies.push(await repo.save('food_diary_entries', cloned, tx));
    }

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'many',
          entryIds: copies.map((entry) => entry.id),
        }),
      );
    }

    await invalidateDailyAggregateTx(tx, ownerId, input.targetDate);
    return copies;
  });
}

export interface BulkDuplicateEntriesInput {
  entryIds: string[];
  requestId?: string;
}

/** Atomically duplicate a selection of diary entries in place (same date & meal slot) with new UUIDs and independent snapshots (§66). */
export async function bulkDuplicateEntries(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: BulkDuplicateEntriesInput,
): Promise<DiaryEntry[]> {
  assertOwner(repo, ownerId);
  const uniqueIds = dedupeSelection(input.entryIds);
  const receiptKey = input.requestId
    ? nutritionOpReceiptKey(ownerId, input.requestId)
    : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsed = manyReceiptSchema.parse(JSON.parse(existing));
        return loadEntriesByIds(repo, parsed.entryIds, tx);
      }
    }

    const sources: DiaryEntry[] = [];
    for (const id of uniqueIds) {
      sources.push(await getLiveDiaryEntry(repo, id, tx));
    }

    const duplicates: DiaryEntry[] = [];
    for (const source of sources) {
      const cloned = cloneEntryForTarget(
        repo,
        source,
        source.diaryDate,
        undefined,
        source.meal,
      );
      duplicates.push(await repo.save('food_diary_entries', cloned, tx));
    }

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({
          kind: 'many',
          entryIds: duplicates.map((entry) => entry.id),
        }),
      );
    }

    await invalidateDailyAggregateTx(
      tx,
      ownerId,
      sources.map((entry) => entry.diaryDate),
    );
    return duplicates;
  });
}

// ---------------------------------------------------------------------------
// Timestamps Preference (§67)
// ---------------------------------------------------------------------------

/** Load local nutrition preferences (`nutrition-prefs:<ownerId>`), defaulting `timestampsEnabled` to `true` (§67). */
export async function getNutritionPrefs(
  db: Database,
  ownerId: string,
): Promise<NutritionPrefs> {
  const raw = await readSetting(db, nutritionPrefsSettingKey(ownerId));
  if (!raw) return { ...DEFAULT_NUTRITION_PREFS };
  return nutritionPrefsSchema.parse(JSON.parse(raw));
}

/** Persist partial updates to local nutrition preferences (`nutrition-prefs:<ownerId>`) (§67). */
export async function setNutritionPrefs(
  db: Database,
  ownerId: string,
  patch: Partial<NutritionPrefs>,
): Promise<NutritionPrefs> {
  const key = nutritionPrefsSettingKey(ownerId);
  return db.transaction(async (tx) => {
    const raw = await readSetting(tx, key);
    const current = raw
      ? nutritionPrefsSchema.parse(JSON.parse(raw))
      : { ...DEFAULT_NUTRITION_PREFS };
    const next = nutritionPrefsSchema.parse({ ...current, ...patch });
    await upsertSetting(tx, key, JSON.stringify(next));
    return next;
  });
}

// ---------------------------------------------------------------------------
// Private Food Notes (§68)
// ---------------------------------------------------------------------------

export interface SaveFoodNoteInput {
  id?: string;
  diaryDate: string;
  mealSlotId?: string | null;
  content: string;
}

/** Create or update a private daily or per-meal food note (`isPrivate: true` enforced) (§68). */
export async function saveFoodNote(
  repo: EntityRepository,
  ownerId: string,
  input: SaveFoodNoteInput,
): Promise<FoodNote> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);
  const content = noteContentSchema.parse(input.content);

  return repo.db.transaction(async (tx) => {
    const slot = await resolveActiveMealSlot(repo, input.mealSlotId, tx);

    if (input.id) {
      const existing = await repo.get('food_notes', input.id, tx);
      if (existing.deletedAt) throw new DomainError('NOT_FOUND');
      return repo.save(
        'food_notes',
        {
          ...existing,
          diaryDate: input.diaryDate,
          mealSlotId:
            input.mealSlotId !== undefined
              ? slot
                ? slot.id
                : null
              : existing.mealSlotId,
          content,
          isPrivate: true,
        },
        tx,
      );
    }

    return repo.save(
      'food_notes',
      {
        ...repo.base(),
        diaryDate: input.diaryDate,
        mealSlotId: slot ? slot.id : null,
        content,
        isPrivate: true,
        deletedAt: null,
      },
      tx,
    );
  });
}

/** List active (non-deleted) private food notes for a given diary date (§68). */
export async function listFoodNotes(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<FoodNote[]> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);
  return queryNotesForDate(repo, diaryDate, repo.db);
}

/** Soft-delete a private food note (§68). */
export async function deleteFoodNote(
  repo: EntityRepository,
  ownerId: string,
  noteId: string,
): Promise<FoodNote> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const note = await repo.get('food_notes', noteId, tx);
    if (note.deletedAt) return note;
    return repo.save(
      'food_notes',
      {
        ...note,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}
