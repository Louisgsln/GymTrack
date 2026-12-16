import {
  canonicalFoodItemSchema,
  nutrientsSchema,
  nutrientsToNutrientValues,
  type CanonicalFoodItem,
  type DiaryEntry,
  type FoodFavoriteRef,
  type FoodProviderId,
  type FoodQualityLabel,
  type FoodServingOption,
  type FoodSnapshot,
  type MealSlot,
  type Nutrients,
  type NutrientUnit,
} from '../../types/nutrition';
import { DomainError } from '../../utils/errors';
import { nutrientTotals } from './calculations';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const OUNCE_TO_GRAMS = 28.349523125;

const MASS_TO_GRAMS: Partial<Record<NutrientUnit, number>> = {
  g: 1,
  mg: 0.001,
  µg: 0.000001,
};

function parseUtcDate(date: string): Date {
  const match = ISO_DATE_RE.exec(date);
  if (!match) throw new DomainError('INVALID_DATE_RANGE');
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  return parsed;
}

function formatUtcDate(date: Date): string {
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function isValidDiaryDate(value: string): boolean {
  try {
    parseUtcDate(value);
    return true;
  } catch {
    return false;
  }
}

/** Validate a local diary date (`YYYY-MM-DD`) and throw `INVALID_DATE_RANGE` if malformed. */
export function assertValidDiaryDate(date: string): string {
  parseUtcDate(date);
  return date;
}

/** Shift a `YYYY-MM-DD` local diary date by `deltaDays` without timezone or DST drift. */
export function shiftDiaryDate(date: string, deltaDays: number): string {
  if (!Number.isInteger(deltaDays)) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const parsed = parseUtcDate(date);
  parsed.setUTCDate(parsed.getUTCDate() + deltaDays);
  return formatUtcDate(parsed);
}

/** Return the 7 `YYYY-MM-DD` dates for the week containing `anchorDate`. `weekStartDay`: 0=Sun..6=Sat (default 1=Mon). */
export function getWeekDates(
  anchorDate: string,
  weekStartDay: 0 | 1 | 2 | 3 | 4 | 5 | 6 = 1,
): string[] {
  if (!Number.isInteger(weekStartDay) || weekStartDay < 0 || weekStartDay > 6) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const anchor = parseUtcDate(anchorDate);
  const currentDay = anchor.getUTCDay();
  const offset = (currentDay - weekStartDay + 7) % 7;
  const start = new Date(anchor.getTime());
  start.setUTCDate(start.getUTCDate() - offset);
  const result: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const day = new Date(start.getTime());
    day.setUTCDate(start.getUTCDate() + i);
    result.push(formatUtcDate(day));
  }
  return result;
}

/** Return every `YYYY-MM-DD` date in the given 1-indexed calendar month (`month`: 1..12). */
export function getMonthCalendarDates(year: number, month: number): string[] {
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    year > 9999 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dates: string[] = [];
  for (let day = 1; day <= daysInMonth; day += 1) {
    dates.push(formatUtcDate(new Date(Date.UTC(year, month - 1, day))));
  }
  return dates;
}

/** Enumerate an inclusive `YYYY-MM-DD` date range, enforcing `maxDays` (default 31). */
export function enumerateDateRange(
  startDate: string,
  endDate: string,
  maxDays = 31,
): string[] {
  if (!Number.isInteger(maxDays) || maxDays <= 0) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const start = parseUtcDate(startDate);
  const end = parseUtcDate(endDate);
  if (start.getTime() > end.getTime()) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const totalDays =
    Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1;
  if (totalDays > maxDays) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const dates: string[] = [];
  for (let i = 0; i < totalDays; i += 1) {
    const current = new Date(start.getTime());
    current.setUTCDate(start.getUTCDate() + i);
    dates.push(formatUtcDate(current));
  }
  return dates;
}

export interface NutrientSummaryTotals {
  entryCount: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugars?: number;
  sugarAlcohols?: number;
  sodium?: number;
  nutrients: Nutrients;
}

export interface DiarySummaryResult {
  dayTotals: NutrientSummaryTotals;
  slotTotals: Record<string, NutrientSummaryTotals>;
  unassignedTotals: NutrientSummaryTotals;
}

const ENERGY_TO_KJ: Partial<Record<NutrientUnit, number>> = {
  kJ: 1,
  kcal: 4.184,
};

function readNutrientInUnit(
  nutrients: Nutrients,
  key: string,
  targetUnit: NutrientUnit,
): number | undefined {
  const entry = nutrients[key];
  if (!entry) return undefined;
  if (entry.unit === targetUnit) return entry.value;
  const fromFactor = MASS_TO_GRAMS[entry.unit];
  const toFactor = MASS_TO_GRAMS[targetUnit];
  if (fromFactor !== undefined && toFactor !== undefined) {
    return (entry.value * fromFactor) / toFactor;
  }
  const fromEnergy = ENERGY_TO_KJ[entry.unit];
  const toEnergy = ENERGY_TO_KJ[targetUnit];
  if (fromEnergy !== undefined && toEnergy !== undefined) {
    return (entry.value * fromEnergy) / toEnergy;
  }
  return undefined;
}

/** Aggregate nutrient totals for a list of active diary entries without fabricating missing micronutrients. */
export function aggregateEntryTotals(
  entries: readonly DiaryEntry[],
): NutrientSummaryTotals {
  const active = entries.filter((entry) => !entry.deletedAt);
  const nutrients = nutrientTotals(active.map((entry) => entry.nutrients));
  const fiber = readNutrientInUnit(nutrients, 'fiber', 'g');
  const sugars = readNutrientInUnit(nutrients, 'sugars', 'g');
  const sugarAlcohols = readNutrientInUnit(nutrients, 'sugar_alcohols', 'g');
  const sodium = readNutrientInUnit(nutrients, 'sodium', 'mg');

  return {
    entryCount: active.length,
    calories: readNutrientInUnit(nutrients, 'energy_kcal', 'kcal') ?? 0,
    protein: readNutrientInUnit(nutrients, 'protein', 'g') ?? 0,
    carbs: readNutrientInUnit(nutrients, 'carbohydrates', 'g') ?? 0,
    fat: readNutrientInUnit(nutrients, 'fat', 'g') ?? 0,
    ...(fiber !== undefined ? { fiber } : {}),
    ...(sugars !== undefined ? { sugars } : {}),
    ...(sugarAlcohols !== undefined ? { sugarAlcohols } : {}),
    ...(sodium !== undefined ? { sodium } : {}),
    nutrients,
  };
}

/** Compute per-day and per-meal-slot nutrient totals, keeping unreported optional micronutrients `undefined`. */
export function summarizeDiaryEntries(
  entries: readonly DiaryEntry[],
  slots: readonly MealSlot[] = [],
): DiarySummaryResult {
  const activeEntries = entries.filter((entry) => !entry.deletedAt);
  const groupedBySlot = new Map<string, DiaryEntry[]>();
  const unassigned: DiaryEntry[] = [];

  for (const slot of slots) {
    if (!slot.deletedAt) {
      groupedBySlot.set(slot.id, []);
    }
  }

  for (const entry of activeEntries) {
    const slotId = entry.mealSlotId;
    if (slotId) {
      const bucket = groupedBySlot.get(slotId);
      if (bucket) {
        bucket.push(entry);
      } else {
        unassigned.push(entry);
      }
    } else {
      unassigned.push(entry);
    }
  }

  const slotTotals: Record<string, NutrientSummaryTotals> = {};
  for (const [slotId, slotEntries] of groupedBySlot.entries()) {
    slotTotals[slotId] = aggregateEntryTotals(slotEntries);
  }

  return {
    dayTotals: aggregateEntryTotals(activeEntries),
    slotTotals,
    unassignedTotals: aggregateEntryTotals(unassigned),
  };
}

/** Deep-clone a `Nutrients` map so saved entries never share object references with source foods. */
export function cloneNutrients(nutrients: Nutrients): Nutrients {
  const validated = nutrientsSchema.parse(nutrients);
  const copy: Nutrients = {};
  for (const [key, amount] of Object.entries(validated)) {
    copy[key] = { value: amount.value, unit: amount.unit };
  }
  return copy;
}

/** Scale every present nutrient linearly without rounding or inventing zeros for absent keys. */
export function scaleNutrients(
  nutrients: Nutrients,
  factor: number,
): Nutrients {
  if (!Number.isFinite(factor) || factor <= 0) {
    throw new DomainError('INVALID_SERVING');
  }
  const validated = nutrientsSchema.parse(nutrients);
  const scaled: Nutrients = {};
  for (const [key, amount] of Object.entries(validated)) {
    scaled[key] = {
      value: amount.value * factor,
      unit: amount.unit,
    };
  }
  return scaled;
}

/** Build an immutable `FoodSnapshot` from a name, optional brand, and already-scaled `Nutrients`. */
export function buildFoodSnapshot(
  name: string,
  nutrients: Nutrients,
  brand?: string | null,
): FoodSnapshot {
  const cloned = cloneNutrients(nutrients);
  const nutrientValues = nutrientsToNutrientValues(cloned);
  return {
    name,
    ...(brand ? { brand } : {}),
    ...(nutrientValues.calories !== undefined
      ? { calories: nutrientValues.calories }
      : {}),
    ...(nutrientValues.proteinG !== undefined
      ? { protein: nutrientValues.proteinG }
      : {}),
    ...(nutrientValues.carbsG !== undefined
      ? { carbs: nutrientValues.carbsG }
      : {}),
    ...(nutrientValues.fatG !== undefined ? { fat: nutrientValues.fatG } : {}),
    ...(nutrientValues.fiberG !== undefined
      ? { fiberG: nutrientValues.fiberG }
      : {}),
    ...(nutrientValues.sugarG !== undefined
      ? { sugarG: nutrientValues.sugarG }
      : {}),
    ...(nutrientValues.sodiumMg !== undefined
      ? { sodiumMg: nutrientValues.sodiumMg }
      : {}),
    ...(nutrientValues.sugarAlcoholsG !== undefined
      ? { sugarAlcoholsG: nutrientValues.sugarAlcoholsG }
      : {}),
    nutrientValues,
    nutrients: cloned,
  };
}

/** Deep-clone a `FoodSnapshot` so copied/duplicated entries never alias an earlier entry's snapshot. */
export function cloneFoodSnapshot(
  snapshot: FoodSnapshot | undefined,
): FoodSnapshot | undefined {
  if (!snapshot) return undefined;
  return {
    ...snapshot,
    ...(snapshot.nutrientValues
      ? {
          nutrientValues: {
            ...snapshot.nutrientValues,
            ...(snapshot.nutrientValues.extraMicros
              ? { extraMicros: { ...snapshot.nutrientValues.extraMicros } }
              : {}),
          },
        }
      : {}),
    ...(snapshot.nutrients
      ? { nutrients: cloneNutrients(snapshot.nutrients) }
      : {}),
  };
}

export interface ComputedFoodEntryPayload {
  name: string;
  grams: number | null;
  servingId: string;
  servings: number;
  servingDescription: string;
  nutrients: Nutrients;
  foodSnapshot: FoodSnapshot;
  foodId: string;
  source: 'CUSTOM' | 'PROVIDER';
  foodProvider: FoodProviderId;
  foodExternalId: string | null;
  foodQualityLabel: FoodQualityLabel;
  foodBarcode: string | null;
  foodBrand: string | null;
}

/** Shared by the portion preview and the entry written to the diary. */
export function resolveServingScale(
  food: CanonicalFoodItem,
  serving: Pick<
    FoodServingOption,
    'unit' | 'amount' | 'gramWeight' | 'mlVolume'
  >,
  servingsCount: number,
): { scale: number; grams: number | null } {
  if (food.baseUnit === 'g') {
    const unitGrams =
      serving.gramWeight ??
      (serving.unit === 'g'
        ? serving.amount
        : serving.unit === 'oz'
          ? serving.amount * OUNCE_TO_GRAMS
          : undefined);
    if (
      unitGrams === undefined ||
      !Number.isFinite(unitGrams) ||
      unitGrams <= 0
    ) {
      throw new DomainError('INVALID_SERVING');
    }
    const totalGrams = unitGrams * servingsCount;
    return { scale: totalGrams / food.baseQuantity, grams: totalGrams };
  }

  if (food.baseUnit === 'ml') {
    const unitMl =
      serving.mlVolume ?? (serving.unit === 'ml' ? serving.amount : undefined);
    const totalGrams =
      serving.gramWeight !== undefined
        ? serving.gramWeight * servingsCount
        : null;
    if (unitMl !== undefined && Number.isFinite(unitMl) && unitMl > 0) {
      return {
        scale: (unitMl * servingsCount) / food.baseQuantity,
        grams: totalGrams,
      };
    }
    if (totalGrams !== null && totalGrams > 0) {
      return { scale: totalGrams / food.baseQuantity, grams: totalGrams };
    }
    throw new DomainError('INVALID_SERVING');
  }

  // baseUnit === 'serving'
  const unitGrams =
    serving.gramWeight ??
    (serving.unit === 'g'
      ? serving.amount
      : serving.unit === 'oz'
        ? serving.amount * 28.349523125
        : undefined);
  const unitMl =
    serving.mlVolume ?? (serving.unit === 'ml' ? serving.amount : undefined);
  const totalGrams = unitGrams !== undefined ? unitGrams * servingsCount : null;

  if (serving.unit === 'serving') {
    return {
      scale: (serving.amount * servingsCount) / food.baseQuantity,
      grams: totalGrams,
    };
  }

  const defaultServing =
    food.servings.find((option) => option.isDefault) ?? food.servings[0];
  if (
    unitGrams !== undefined &&
    defaultServing?.gramWeight !== undefined &&
    defaultServing.gramWeight > 0
  ) {
    return {
      scale:
        (unitGrams * servingsCount) /
        (defaultServing.gramWeight * food.baseQuantity),
      grams: totalGrams,
    };
  }
  if (
    unitMl !== undefined &&
    defaultServing?.mlVolume !== undefined &&
    defaultServing.mlVolume > 0
  ) {
    return {
      scale:
        (unitMl * servingsCount) /
        (defaultServing.mlVolume * food.baseQuantity),
      grams: totalGrams,
    };
  }

  return {
    scale: (serving.amount * servingsCount) / food.baseQuantity,
    grams: totalGrams,
  };
}

/**
 * Scale a catalog food item for Saved Meal / Recipe editors when the user enters
 * a numeric amount (defaulting to `'100'` in the UI). Properly converts `baseUnit === 'serving'`
 * via `defaultServing.gramWeight` / `mlVolume`, or treats it as serving count when none exists.
 */
export function scaleCatalogFoodForEditor(
  food: CanonicalFoodItem,
  parsedAmount: number | null,
  amountExplicitlyEdited = true,
): {
  nutrients: Nutrients;
  servingDescription: string;
  gramWeight?: number;
} {
  const defaultServing =
    food.servings.find((s) => s.isDefault) ?? food.servings[0];

  if (food.baseUnit === 'serving') {
    const baseQty = food.baseQuantity > 0 ? food.baseQuantity : 1;
    const refServings =
      defaultServing?.unit === 'serving' && defaultServing.amount > 0
        ? defaultServing.amount
        : 1;

    if (defaultServing?.gramWeight && defaultServing.gramWeight > 0) {
      const grams = parsedAmount ?? defaultServing.gramWeight;
      const factor =
        (grams / defaultServing.gramWeight) * (refServings / baseQty);
      return {
        nutrients: scaleNutrients(food.nutrients, factor),
        servingDescription: `${grams} g`,
        gramWeight: grams,
      };
    }

    if (defaultServing?.mlVolume && defaultServing.mlVolume > 0) {
      const ml = parsedAmount ?? defaultServing.mlVolume;
      const factor = (ml / defaultServing.mlVolume) * (refServings / baseQty);
      return {
        nutrients: scaleNutrients(food.nutrients, factor),
        servingDescription: `${ml} ml`,
      };
    }

    const servingsCount =
      amountExplicitlyEdited && parsedAmount !== null ? parsedAmount : baseQty;
    const factor = servingsCount / baseQty;
    return {
      nutrients: scaleNutrients(food.nutrients, factor),
      servingDescription: `${servingsCount} serving`,
    };
  }

  const fallbackAmount =
    defaultServing?.gramWeight ?? defaultServing?.mlVolume ?? food.baseQuantity;
  const amount = parsedAmount ?? (fallbackAmount > 0 ? fallbackAmount : 100);
  const baseQty = food.baseQuantity > 0 ? food.baseQuantity : 100;
  const factor = amount / baseQty;
  const unitLabel = food.baseUnit === 'ml' ? 'ml' : 'g';

  return {
    nutrients: scaleNutrients(food.nutrients, factor),
    servingDescription: `${amount} ${unitLabel}`,
    gramWeight: amount,
  };
}

function formatServingDescription(
  label: string,
  servingsCount: number,
): string {
  const raw = servingsCount === 1 ? label : `${servingsCount} × ${label}`;
  return raw.slice(0, 120);
}

/**
 * Compute scaled nutrients and an immutable food snapshot from a canonical food item.
 * Fractional servings (`> 0`) stay unrounded and source references are never retained.
 */
export function computeEntryFromCanonicalFood(
  food: CanonicalFoodItem,
  servingId?: string | null,
  servingsCount = 1,
): ComputedFoodEntryPayload {
  if (!Number.isFinite(servingsCount) || servingsCount <= 0) {
    throw new DomainError('INVALID_SERVING');
  }
  const parsedFood = canonicalFoodItemSchema.parse(food);
  const serving = servingId
    ? parsedFood.servings.find((option) => option.id === servingId)
    : (parsedFood.servings.find((option) => option.isDefault) ??
      parsedFood.servings[0]);

  if (!serving) {
    throw new DomainError('INVALID_SERVING');
  }

  const { scale, grams } = resolveServingScale(
    parsedFood,
    serving,
    servingsCount,
  );
  const nutrients = scaleNutrients(parsedFood.nutrients, scale);
  const foodSnapshot = buildFoodSnapshot(
    parsedFood.name,
    nutrients,
    parsedFood.brand ?? null,
  );

  return {
    name: parsedFood.name,
    grams,
    servingId: serving.id,
    servings: servingsCount,
    servingDescription: formatServingDescription(serving.label, servingsCount),
    nutrients,
    foodSnapshot,
    foodId: parsedFood.id,
    source: parsedFood.provider === 'CUSTOM' ? 'CUSTOM' : 'PROVIDER',
    foodProvider: parsedFood.provider,
    foodExternalId: parsedFood.externalId ?? null,
    foodQualityLabel: parsedFood.qualityLabel,
    foodBarcode: parsedFood.barcode ?? null,
    foodBrand: parsedFood.brand ?? null,
  };
}

export function normalizeFoodNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Build a stable deduplication key (`provider:externalId`, `custom:id`, or normalized name). */
export function buildFoodKey(input: {
  provider?: FoodProviderId | null;
  externalId?: string | null;
  foodId?: string | null;
  source?: DiaryEntry['source'];
  name?: string;
}): string {
  if (input.provider === 'CUSTOM' && input.foodId) {
    return `custom:${input.foodId}`;
  }
  if (input.provider && input.externalId) {
    return `${input.provider.toLowerCase()}:${input.externalId}`;
  }
  if (input.provider && input.foodId) {
    return `${input.provider.toLowerCase()}:${input.foodId}`;
  }
  if (input.source === 'CUSTOM' && input.foodId) {
    return `custom:${input.foodId}`;
  }
  if (input.foodId) {
    return `food:${input.foodId}`;
  }
  return `name:${normalizeFoodNameKey(input.name ?? '')}`;
}

export function buildFoodKeyFromEntry(entry: DiaryEntry): string {
  return buildFoodKey({
    provider: entry.foodProvider ?? null,
    externalId: entry.foodExternalId ?? null,
    foodId: entry.foodId,
    source: entry.source,
    name: entry.name,
  });
}

export function buildFoodKeyFromFavoriteRef(
  ref: Pick<FoodFavoriteRef, 'provider' | 'externalId' | 'foodId' | 'name'>,
): string {
  return buildFoodKey({
    provider: ref.provider,
    externalId: ref.externalId ?? null,
    foodId: ref.foodId,
    name: ref.name,
  });
}

export interface ProjectedFoodHistoryItem {
  foodKey: string;
  foodId: string | null;
  name: string;
  brand: string | null;
  provider: FoodProviderId | null;
  externalId: string | null;
  barcode: string | null;
  qualityLabel: FoodQualityLabel | null;
  source: DiaryEntry['source'];
  lastLoggedAt: string;
  lastDiaryDate: string;
  lastServingId: string | null;
  lastServings: number | null;
  lastServingDescription: string | null;
  lastGrams: number | null;
  lastNutrients: Nutrients;
  frequency: number;
}

function isNewerEntry(candidate: DiaryEntry, current: DiaryEntry): boolean {
  if (candidate.loggedAt !== current.loggedAt) {
    return candidate.loggedAt > current.loggedAt;
  }
  if (candidate.diaryDate !== current.diaryDate) {
    return candidate.diaryDate > current.diaryDate;
  }
  if (candidate.updatedAt !== current.updatedAt) {
    return candidate.updatedAt > current.updatedAt;
  }
  return candidate.id > current.id;
}

function groupHistoryEntries(
  entries: readonly DiaryEntry[],
): ProjectedFoodHistoryItem[] {
  const buckets = new Map<string, { latest: DiaryEntry; frequency: number }>();

  for (const entry of entries) {
    if (entry.deletedAt) continue;
    const foodKey = buildFoodKeyFromEntry(entry);
    const existing = buckets.get(foodKey);
    if (!existing) {
      buckets.set(foodKey, { latest: entry, frequency: 1 });
    } else {
      existing.frequency += 1;
      if (isNewerEntry(entry, existing.latest)) {
        existing.latest = entry;
      }
    }
  }

  const items: ProjectedFoodHistoryItem[] = [];
  for (const [foodKey, { latest, frequency }] of buckets.entries()) {
    items.push({
      foodKey,
      foodId: latest.foodId,
      name: latest.name,
      brand: latest.foodBrand ?? latest.foodSnapshot?.brand ?? null,
      provider: latest.foodProvider ?? null,
      externalId: latest.foodExternalId ?? null,
      barcode: latest.foodBarcode ?? null,
      qualityLabel: latest.foodQualityLabel ?? null,
      source: latest.source,
      lastLoggedAt: latest.loggedAt,
      lastDiaryDate: latest.diaryDate,
      lastServingId: latest.servingId ?? null,
      lastServings: latest.servings ?? null,
      lastServingDescription: latest.servingDescription ?? null,
      lastGrams: latest.grams,
      lastNutrients: cloneNutrients(latest.nutrients),
      frequency,
    });
  }
  return items;
}

/** Project deduplicated recent foods ordered by most recent `loggedAt` descending (§52). */
export function projectRecentFoods(
  entries: readonly DiaryEntry[],
  limit = 20,
): ProjectedFoodHistoryItem[] {
  if (!Number.isFinite(limit) || limit <= 0) return [];
  return groupHistoryEntries(entries)
    .sort(
      (a, b) =>
        b.lastLoggedAt.localeCompare(a.lastLoggedAt) ||
        b.lastDiaryDate.localeCompare(a.lastDiaryDate) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, Math.floor(limit));
}

/** Project deduplicated frequent foods ordered by frequency descending then recency (§53). */
export function projectFrequentFoods(
  entries: readonly DiaryEntry[],
  options: {
    limit?: number;
    windowDays?: number;
    referenceDate?: string;
  } = {},
): ProjectedFoodHistoryItem[] {
  const limit = options.limit ?? 20;
  if (!Number.isFinite(limit) || limit <= 0) return [];

  let filtered = entries.filter((entry) => !entry.deletedAt);

  if (options.windowDays !== undefined) {
    if (!Number.isInteger(options.windowDays) || options.windowDays <= 0) {
      throw new DomainError('INVALID_DATE_RANGE');
    }
    const refDate =
      options.referenceDate ??
      filtered.reduce<string | null>(
        (max, entry) =>
          max === null || entry.diaryDate > max ? entry.diaryDate : max,
        null,
      );
    if (!refDate) return [];
    assertValidDiaryDate(refDate);
    const minDate = shiftDiaryDate(refDate, -(options.windowDays - 1));
    filtered = filtered.filter(
      (entry) => entry.diaryDate >= minDate && entry.diaryDate <= refDate,
    );
  }

  return groupHistoryEntries(filtered)
    .sort(
      (a, b) =>
        b.frequency - a.frequency ||
        b.lastLoggedAt.localeCompare(a.lastLoggedAt) ||
        a.name.localeCompare(b.name),
    )
    .slice(0, Math.floor(limit));
}
