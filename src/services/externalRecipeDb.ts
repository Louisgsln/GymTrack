import { getInternalFoodCatalogRef } from '../features/nutrition/providers/internal';
import { getCachedFoodTextIndex } from '../features/nutrition/providers/matching';
import {
  normalizeFoodSearchText,
  type FetchLike,
} from '../features/nutrition/providers/types';
import { scaleNutrients } from '../features/nutrition/diaryOperations';
import { sumItemNutrients } from '../features/nutrition/recipes';
import {
  nutrientValuesToNutrients,
  type CanonicalFoodItem,
  type Nutrients,
} from '../types/nutrition';
import {
  recipeLibraryItemSchema,
  type GroceryCategory,
  type GroceryUnit,
  type RecipeLibraryIngredient,
  type RecipeLibraryItem,
} from '../types/planningPhotos';

export const THEMEALDB_BASE_URL = 'https://www.themealdb.com/api/json/v1/1';
export const DEFAULT_THEMEALDB_TIMEOUT_MS = 5000;
export const DEFAULT_THEMEALDB_USER_AGENT =
  'GymTrack/1.0 (https://gymtrack.app; open-recipe-client)';

export interface TheMealDbMealRaw {
  idMeal?: string | null;
  strMeal?: string | null;
  strCategory?: string | null;
  strArea?: string | null;
  strInstructions?: string | null;
  strMealThumb?: string | null;
  strTags?: string | null;
  strSource?: string | null;
  strYoutube?: string | null;
  [key: string]: string | null | undefined;
}

export interface ExternalRecipeLibraryItem extends RecipeLibraryItem {
  externalSource: 'THEMEALDB';
  externalId: string;
  sourceLanguage: 'en';
  macrosEstimated: true;
  sourceUrl?: string;
  thumbnailUrl?: string;
  area?: string;
  category?: string;
}

export type ExternalRecipeStatus = 'OK' | 'OFFLINE' | 'UNAVAILABLE';

export interface ExternalRecipeSearchResult {
  provider: 'THEMEALDB';
  status: ExternalRecipeStatus;
  recipes: ExternalRecipeLibraryItem[];
  sourceLanguage?: 'en';
  macrosEstimated?: boolean;
  translatedQuery?: string;
  message?: string;
}

const FR_PHRASE_TO_EN: readonly [string, string][] = [
  ['pommes de terre', 'potato'],
  ['pomme de terre', 'potato'],
  ['patate douce', 'sweet potato'],
  ['patates douces', 'sweet potato'],
  ['pois chiches', 'chickpea'],
  ['pois chiche', 'chickpea'],
  ['fruits de mer', 'seafood'],
  ['petit dejeuner', 'breakfast'],
  ['blanc de poulet', 'chicken'],
  ['filet de poulet', 'chicken'],
  ['filet de saumon', 'salmon'],
  ['haricots verts', 'green beans'],
  ['haricot vert', 'green beans'],
  ['lentilles corail', 'lentil'],
  ['lentilles vertes', 'lentil'],
];

const FR_TOKEN_TO_EN: Readonly<Record<string, string>> = {
  poulet: 'chicken',
  dinde: 'turkey',
  boeuf: 'beef',
  porc: 'pork',
  agneau: 'lamb',
  veau: 'veal',
  canard: 'duck',
  jambon: 'ham',
  saumon: 'salmon',
  thon: 'tuna',
  cabillaud: 'cod',
  crevette: 'shrimp',
  crevettes: 'shrimp',
  poisson: 'fish',
  truite: 'trout',
  pates: 'pasta',
  pate: 'pasta',
  riz: 'rice',
  nouilles: 'noodles',
  nouille: 'noodles',
  pain: 'bread',
  avoine: 'oats',
  lentilles: 'lentil',
  lentille: 'lentil',
  haricots: 'bean',
  haricot: 'bean',
  oeuf: 'egg',
  oeufs: 'egg',
  fromage: 'cheese',
  lait: 'milk',
  yaourt: 'yogurt',
  beurre: 'butter',
  creme: 'cream',
  salade: 'salad',
  soupe: 'soup',
  veloute: 'soup',
  gratin: 'casserole',
  tarte: 'tart',
  gateau: 'cake',
  crepe: 'pancake',
  crepes: 'pancake',
  ragout: 'stew',
  brochette: 'skewer',
  brochettes: 'skewer',
  tomate: 'tomato',
  tomates: 'tomato',
  carotte: 'carrot',
  carottes: 'carrot',
  brocoli: 'broccoli',
  brocolis: 'broccoli',
  epinard: 'spinach',
  epinards: 'spinach',
  champignon: 'mushroom',
  champignons: 'mushroom',
  oignon: 'onion',
  oignons: 'onion',
  ail: 'garlic',
  avocat: 'avocado',
  avocats: 'avocado',
  courgette: 'zucchini',
  courgettes: 'zucchini',
  aubergine: 'eggplant',
  aubergines: 'eggplant',
  poivron: 'pepper',
  poivrons: 'pepper',
  citron: 'lemon',
  pomme: 'apple',
  pommes: 'apple',
  banane: 'banana',
  bananes: 'banana',
  fraise: 'strawberry',
  fraises: 'strawberry',
  chocolat: 'chocolate',
  miel: 'honey',
  vegetarien: 'vegetarian',
  vegetalien: 'vegan',
};

/**
 * Translate common French recipe keywords to English before querying TheMealDB
 * (an English-only external API) while leaving English queries untouched (P1-10).
 */
export function translateFrenchRecipeQuery(rawQuery: string): {
  query: string;
  translatedQuery: string;
  wasTranslated: boolean;
} {
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    return { query: '', translatedQuery: '', wasTranslated: false };
  }

  let normalized = normalizeFoodSearchText(
    trimmed.replace(/œ/gi, 'oe').replace(/æ/gi, 'ae'),
  );
  let changed = false;

  for (const [frPhrase, enPhrase] of FR_PHRASE_TO_EN) {
    const pattern = new RegExp(`\\b${frPhrase}\\b`, 'g');
    if (pattern.test(normalized)) {
      normalized = normalized.replace(pattern, enPhrase);
      changed = true;
    }
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const translatedTokens = tokens.map((token) => {
    const mapped = FR_TOKEN_TO_EN[token];
    if (mapped) {
      changed = true;
      return mapped;
    }
    return token;
  });

  if (!changed) {
    return { query: trimmed, translatedQuery: trimmed, wasTranslated: false };
  }

  const translatedQuery = translatedTokens.join(' ').trim();
  return {
    query: trimmed,
    translatedQuery: translatedQuery || trimmed,
    wasTranslated: translatedQuery.toLowerCase() !== trimmed.toLowerCase(),
  };
}

export interface ExternalRecipeSearchOptions {
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: FetchLike;
  isOnline?: () => boolean;
  limit?: number;
  signal?: AbortSignal;
}

function parseMeasureQuantityAndUnit(rawMeasure: string): {
  quantity: number;
  unit: GroceryUnit;
  gramWeight: number;
} {
  const cleaned = rawMeasure.trim().toLowerCase();
  if (!cleaned) {
    return { quantity: 100, unit: 'g', gramWeight: 100 };
  }

  let qty = 1;
  const mixedMatch = cleaned.match(/^(\d+)\s+(\d+)\/(\d+)/);
  const fracMatch = cleaned.match(/^(\d+)\/(\d+)/);
  const numMatch = cleaned.match(/^(\d+(?:[.,]\d+)?)/);

  if (mixedMatch) {
    qty =
      Number(mixedMatch[1]) +
      Number(mixedMatch[2]) / Math.max(1, Number(mixedMatch[3]));
  } else if (fracMatch) {
    qty = Number(fracMatch[1]) / Math.max(1, Number(fracMatch[2]));
  } else if (numMatch) {
    qty = Number(numMatch[1]!.replace(',', '.'));
  }

  if (!Number.isFinite(qty) || qty <= 0) {
    qty = 1;
  }

  if (/\bkg\b/.test(cleaned)) {
    return { quantity: qty, unit: 'kg', gramWeight: qty * 1000 };
  }
  if (/\b(?:g|gr|grams?|grammes?)\b/.test(cleaned) || /^\d+g\b/.test(cleaned)) {
    return { quantity: qty, unit: 'g', gramWeight: qty };
  }
  if (/\bml\b/.test(cleaned) || /^\d+ml\b/.test(cleaned)) {
    return { quantity: qty, unit: 'ml', gramWeight: qty };
  }
  if (/\b(?:l|liters?|litres?)\b/.test(cleaned)) {
    return { quantity: qty, unit: 'l', gramWeight: qty * 1000 };
  }
  if (/\boz\b/.test(cleaned)) {
    return { quantity: qty, unit: 'oz', gramWeight: qty * 28.35 };
  }
  if (/\b(?:tbsp|tbs|tablespoons?)\b/.test(cleaned)) {
    return { quantity: qty, unit: 'tbsp', gramWeight: qty * 15 };
  }
  if (/\b(?:tsp|teaspoons?)\b/.test(cleaned)) {
    return { quantity: qty, unit: 'tsp', gramWeight: qty * 5 };
  }
  if (/\bcups?\b/.test(cleaned)) {
    return { quantity: qty, unit: 'cup', gramWeight: qty * 150 };
  }
  if (/\b(?:pinch|dash|to taste|handful)\b/.test(cleaned)) {
    return { quantity: 5, unit: 'g', gramWeight: 5 };
  }

  return {
    quantity: qty,
    unit: 'piece',
    gramWeight: Math.min(500, Math.max(20, qty * 80)),
  };
}

function classifyIngredientCategory(normalizedName: string): GroceryCategory {
  if (
    /\b(chicken|turkey|beef|pork|lamb|salmon|tuna|cod|shrimp|prawn|egg|tofu|tempeh|fish|duck|veal|bacon|ham|steak|meat)\b/.test(
      normalizedName,
    )
  ) {
    return 'PROTEIN';
  }
  if (
    /\b(milk|yogurt|cheese|butter|cream|feta|mozzarella|parmesan|cheddar|skyr|curd)\b/.test(
      normalizedName,
    )
  ) {
    return 'DAIRY';
  }
  if (
    /\b(rice|pasta|bread|flour|oats|quinoa|noodle|couscous|bulgur|tortilla|potato|spaghetti|macaroni)\b/.test(
      normalizedName,
    )
  ) {
    return 'GRAINS';
  }
  if (
    /\b(salt|pepper|cumin|paprika|cinnamon|garlic|ginger|oregano|basil|thyme|curry|soy sauce|vinegar|mustard|chili|turmeric|coriander|parsley)\b/.test(
      normalizedName,
    )
  ) {
    return 'SPICES_CONDIMENTS';
  }
  if (/\b(water|broth|stock|juice|wine|coffee|tea)\b/.test(normalizedName)) {
    return 'BEVERAGES';
  }
  if (
    /\b(oil|lentil|bean|chickpea|nut|almond|walnut|peanut|seed|honey|sugar|chocolate|cocoa|tahini|hummus)\b/.test(
      normalizedName,
    )
  ) {
    return 'PANTRY_STAPLES';
  }
  return 'PRODUCE';
}

function findMatchingInternalFood(
  normalizedName: string,
): CanonicalFoodItem | null {
  if (!normalizedName) return null;
  const tokens = normalizedName.split(' ').filter((t) => t.length >= 3);
  if (tokens.length === 0) return null;

  let best: { item: CanonicalFoodItem; score: number } | null = null;
  for (const item of getInternalFoodCatalogRef()) {
    const indexed = getCachedFoodTextIndex(item);
    const candidates = [indexed.name, ...indexed.aliases];
    for (const candidate of candidates) {
      if (!candidate) continue;
      if (candidate === normalizedName) {
        return item;
      }
      if (
        candidate.includes(normalizedName) ||
        normalizedName.includes(candidate)
      ) {
        const score = 100 + candidate.length;
        if (!best || score > best.score) best = { item, score };
        continue;
      }
      let matchedCount = 0;
      for (const token of tokens) {
        if (candidate.includes(token)) matchedCount++;
      }
      if (matchedCount > 0) {
        const score = matchedCount * 20;
        if (!best || score > best.score) best = { item, score };
      }
    }
  }
  return best && best.score >= 20 ? best.item : null;
}

function estimateIngredientNutrients(
  normalizedName: string,
  category: GroceryCategory,
  gramWeight: number,
): Nutrients {
  const matched = findMatchingInternalFood(normalizedName);
  if (matched) {
    const base = matched.baseQuantity > 0 ? matched.baseQuantity : 100;
    return scaleNutrients(matched.nutrients, gramWeight / base);
  }

  const per100 = (() => {
    switch (category) {
      case 'PROTEIN':
        return { calories: 165, proteinG: 24, carbsG: 1, fatG: 7, fiberG: 0 };
      case 'DAIRY':
        return { calories: 120, proteinG: 7, carbsG: 5, fatG: 8, fiberG: 0 };
      case 'GRAINS':
        return {
          calories: 150,
          proteinG: 4.5,
          carbsG: 30,
          fatG: 1,
          fiberG: 2.5,
        };
      case 'PANTRY_STAPLES':
        return { calories: 260, proteinG: 7, carbsG: 22, fatG: 16, fiberG: 4 };
      case 'SPICES_CONDIMENTS':
        return { calories: 40, proteinG: 1, carbsG: 6, fatG: 1, fiberG: 1 };
      case 'BEVERAGES':
        return { calories: 15, proteinG: 0.5, carbsG: 2.5, fatG: 0, fiberG: 0 };
      default:
        return {
          calories: 35,
          proteinG: 1.5,
          carbsG: 7,
          fatG: 0.3,
          fiberG: 2.2,
        };
    }
  })();

  const factor = gramWeight / 100;
  return nutrientValuesToNutrients({
    calories: Number((per100.calories * factor).toFixed(1)),
    proteinG: Number((per100.proteinG * factor).toFixed(1)),
    carbsG: Number((per100.carbsG * factor).toFixed(1)),
    fatG: Number((per100.fatG * factor).toFixed(1)),
    fiberG: Number((per100.fiberG * factor).toFixed(1)),
  });
}

function inferAllergens(ingredientNames: readonly string[]): string[] {
  const joined = ingredientNames.join(' ').toLowerCase();
  const found = new Set<string>();
  if (
    /\b(wheat|flour|pasta|bread|noodle|barley|couscous|bulgur|tortilla|spaghetti|macaroni|soy sauce)\b/.test(
      joined,
    )
  ) {
    found.add('gluten');
  }
  if (
    /\b(milk|butter|cheese|cream|yogurt|feta|mozzarella|parmesan|cheddar|skyr)\b/.test(
      joined,
    )
  ) {
    found.add('dairy');
  }
  if (/\b(egg|eggs|mayonnaise)\b/.test(joined)) {
    found.add('eggs');
  }
  if (
    /\b(salmon|tuna|cod|fish|mackerel|sardine|trout|haddock|anchov)\b/.test(
      joined,
    )
  ) {
    found.add('fish');
  }
  if (/\b(shrimp|prawn|crab|lobster|mussel|clam|oyster|squid)\b/.test(joined)) {
    found.add('shellfish');
  }
  if (/\b(soy|tofu|tempeh|edamame|miso)\b/.test(joined)) {
    found.add('soy');
  }
  if (
    /\b(almond|walnut|cashew|hazelnut|pistachio|pecan|pine nut)\b/.test(joined)
  ) {
    found.add('tree_nuts');
  }
  if (/\b(peanut|peanuts)\b/.test(joined)) {
    found.add('peanuts');
  }
  if (/\b(sesame|tahini)\b/.test(joined)) {
    found.add('sesame');
  }
  return [...found];
}

function inferMealSlots(
  category: string | undefined,
): ('BREAKFAST' | 'LUNCH' | 'DINNER' | 'SNACKS')[] {
  const lower = (category ?? '').toLowerCase();
  if (lower.includes('breakfast')) return ['BREAKFAST'];
  if (
    lower.includes('dessert') ||
    lower.includes('starter') ||
    lower.includes('side')
  ) {
    return ['SNACKS', 'LUNCH'];
  }
  return ['LUNCH', 'DINNER'];
}

function splitInstructions(raw: string | null | undefined): string[] {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) {
    return [
      'Prepare and measure all ingredients.',
      'Cook according to the recipe method and serve warm.',
    ];
  }
  const bound = (step: string) => step.slice(0, 1000).trim();
  const lines = cleaned
    .split(/\r?\n+/)
    .map((line) => bound(line.replace(/^\d+[.)]\s*/, '').trim()))
    .filter((line) => line.length >= 4);
  if (lines.length >= 2) return lines.slice(0, 20);
  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => bound(s.trim()))
    .filter((s) => s.length >= 4);
  if (sentences.length >= 2) return sentences.slice(0, 20);
  return [bound(cleaned) || 'Prepare and cook.', 'Adjust seasoning and serve.'];
}

/**
 * Map a raw TheMealDB API v1 meal payload to a validated GymTrack `ExternalRecipeLibraryItem`.
 */
export function mapTheMealDbMealToRecipe(
  raw: TheMealDbMealRaw,
): ExternalRecipeLibraryItem | null {
  const idMeal = raw.idMeal?.trim();
  const title = raw.strMeal?.trim();
  if (!idMeal || !title) return null;

  const ingredients: RecipeLibraryIngredient[] = [];
  const rawNames: string[] = [];

  for (let i = 1; i <= 20; i += 1) {
    const ingName = raw[`strIngredient${i}`]?.trim();
    if (!ingName) continue;
    const rawMeasure = raw[`strMeasure${i}`]?.trim() ?? '';
    const normalized =
      normalizeFoodSearchText(ingName) || ingName.toLowerCase();
    const { quantity, unit, gramWeight } =
      parseMeasureQuantityAndUnit(rawMeasure);
    const category = classifyIngredientCategory(normalized);
    const nutrients = estimateIngredientNutrients(
      normalized,
      category,
      gramWeight,
    );
    rawNames.push(normalized);
    const boundedQty = Math.max(
      0.01,
      Math.min(
        100000,
        Number.isFinite(quantity) ? Number(quantity.toFixed(2)) : 1,
      ),
    );
    const boundedGrams = Math.max(
      0.1,
      Math.min(
        100000,
        Number.isFinite(gramWeight) ? Number(gramWeight.toFixed(1)) : 50,
      ),
    );
    ingredients.push({
      name: ingName.slice(0, 160),
      normalizedName: (
        normalized.slice(0, 160) || ingName.slice(0, 160)
      ).trim(),
      quantity: boundedQty,
      unit,
      category,
      gramWeight: boundedGrams,
      nutrients,
    });
  }

  if (ingredients.length === 0) return null;

  const totalServings = 2;
  const totalNutrients = sumItemNutrients(
    ingredients.map((item) => ({ nutrients: item.nutrients ?? {} })),
  );
  const nutrientsPerServing = scaleNutrients(totalNutrients, 1 / totalServings);

  const allergens = inferAllergens(rawNames);
  const category = raw.strCategory?.trim() || undefined;
  const area = raw.strArea?.trim() || undefined;
  const lowerCategory = (category ?? '').toLowerCase();

  const dietaryTags = new Set<string>(['balanced']);
  const proteinPerServing = nutrientsPerServing.protein?.value ?? 0;
  if (proteinPerServing >= 25) dietaryTags.add('high_protein');
  if (lowerCategory === 'vegan') {
    dietaryTags.add('vegan');
    dietaryTags.add('vegetarian');
  } else if (lowerCategory === 'vegetarian') {
    dietaryTags.add('vegetarian');
  }
  if (!allergens.includes('gluten')) dietaryTags.add('gluten_free');
  if (!allergens.includes('dairy')) dietaryTags.add('dairy_free');

  const instructions = splitInstructions(raw.strInstructions);
  const metaParts = [category, area].filter(Boolean).join(' · ');
  const descriptionEn = metaParts
    ? `External TheMealDB recipe (EN · ${metaParts}, estimated macros) — ${ingredients.length} ingredients.`
    : `External TheMealDB recipe (EN, estimated macros) — ${ingredients.length} ingredients.`;
  const descriptionFr = metaParts
    ? `Recette externe TheMealDB (EN · ${metaParts}, macros estimées) — ${ingredients.length} ingrédients.`
    : `Recette externe TheMealDB (EN, macros estimées) — ${ingredients.length} ingrédients.`;

  const parsed = recipeLibraryItemSchema.safeParse({
    id: `themealdb:${idMeal}`.slice(0, 120),
    title: title.slice(0, 200),
    titleFr: title.slice(0, 200),
    titleEn: title.slice(0, 200),
    descriptionFr: descriptionFr.slice(0, 1000),
    descriptionEn: descriptionEn.slice(0, 1000),
    prepMinutes: 15,
    cookMinutes: 25,
    totalServings,
    budgetLevel: 'MEDIUM',
    dietaryTags: [...dietaryTags].map((t) => t.slice(0, 60)).slice(0, 20),
    allergens: allergens.map((a) => a.slice(0, 60)).slice(0, 20),
    mealSlots: inferMealSlots(category),
    ingredients,
    instructionsFr: instructions,
    instructionsEn: instructions,
    nutrientsPerServing,
  });
  if (!parsed.success) return null;
  const baseItem = parsed.data;

  return {
    ...baseItem,
    externalSource: 'THEMEALDB',
    externalId: idMeal,
    sourceLanguage: 'en',
    macrosEstimated: true,
    ...(raw.strSource?.trim() ? { sourceUrl: raw.strSource.trim() } : {}),
    ...(raw.strMealThumb?.trim()
      ? { thumbnailUrl: raw.strMealThumb.trim() }
      : {}),
    ...(area ? { area } : {}),
    ...(category ? { category } : {}),
  };
}

export class TheMealDbRecipeClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;
  private readonly isOnline: () => boolean;

  constructor(options: ExternalRecipeSearchOptions = {}) {
    this.baseUrl = (options.baseUrl ?? THEMEALDB_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = options.timeoutMs ?? DEFAULT_THEMEALDB_TIMEOUT_MS;
    this.fetchFn =
      options.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.isOnline = options.isOnline ?? (() => true);
  }

  private async requestJson<T>(
    url: string,
    externalSignal?: AbortSignal,
  ): Promise<
    | { ok: true; json: T }
    | { ok: false; status: 'OFFLINE' | 'UNAVAILABLE'; message: string }
  > {
    if (!this.isOnline()) {
      return { ok: false, status: 'OFFLINE', message: 'Device is offline' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    const onExternalAbort = () => controller.abort();
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    try {
      const response = await this.fetchFn(url, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': DEFAULT_THEMEALDB_USER_AGENT,
        },
        signal: controller.signal,
      });
      if (!response.ok) {
        return {
          ok: false,
          status: 'UNAVAILABLE',
          message: `TheMealDB HTTP ${response.status}`,
        };
      }
      const json = (await response.json()) as T;
      return { ok: true, json };
    } catch {
      return {
        ok: false,
        status: 'UNAVAILABLE',
        message: 'TheMealDB request failed',
      };
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async search(
    query: string,
    options?: Pick<ExternalRecipeSearchOptions, 'limit' | 'signal'>,
  ): Promise<ExternalRecipeSearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      return {
        provider: 'THEMEALDB',
        status: 'OK',
        recipes: [],
        sourceLanguage: 'en',
        macrosEstimated: true,
      };
    }
    const { translatedQuery, wasTranslated } =
      translateFrenchRecipeQuery(trimmed);
    const url = `${this.baseUrl}/search.php?s=${encodeURIComponent(translatedQuery)}`;
    const res = await this.requestJson<{ meals?: TheMealDbMealRaw[] | null }>(
      url,
      options?.signal,
    );
    if (!res.ok) {
      return {
        provider: 'THEMEALDB',
        status: res.status,
        recipes: [],
        sourceLanguage: 'en',
        macrosEstimated: true,
        ...(wasTranslated ? { translatedQuery } : {}),
        message: res.message,
      };
    }

    const limit = Math.max(1, Math.min(30, options?.limit ?? 15));
    const mapped = (res.json.meals ?? [])
      .slice(0, limit)
      .map(mapTheMealDbMealToRecipe)
      .filter((item): item is ExternalRecipeLibraryItem => item !== null);

    return {
      provider: 'THEMEALDB',
      status: 'OK',
      recipes: mapped,
      sourceLanguage: 'en',
      macrosEstimated: true,
      ...(wasTranslated ? { translatedQuery } : {}),
    };
  }

  async lookupById(
    mealId: string,
    options?: Pick<ExternalRecipeSearchOptions, 'signal'>,
  ): Promise<ExternalRecipeSearchResult> {
    const trimmed = mealId.trim();
    if (!trimmed) {
      return { provider: 'THEMEALDB', status: 'OK', recipes: [] };
    }
    const url = `${this.baseUrl}/lookup.php?i=${encodeURIComponent(trimmed)}`;
    const res = await this.requestJson<{ meals?: TheMealDbMealRaw[] | null }>(
      url,
      options?.signal,
    );
    if (!res.ok) {
      return {
        provider: 'THEMEALDB',
        status: res.status,
        recipes: [],
        message: res.message,
      };
    }
    const mapped = (res.json.meals ?? [])
      .map(mapTheMealDbMealToRecipe)
      .filter((item): item is ExternalRecipeLibraryItem => item !== null);
    return { provider: 'THEMEALDB', status: 'OK', recipes: mapped };
  }
}

export async function searchExternalRecipes(
  query: string,
  options: ExternalRecipeSearchOptions = {},
): Promise<ExternalRecipeSearchResult> {
  const client = new TheMealDbRecipeClient(options);
  return client.search(query, {
    limit: options.limit,
    signal: options.signal,
  });
}

export async function lookupExternalRecipeById(
  mealId: string,
  options: ExternalRecipeSearchOptions = {},
): Promise<ExternalRecipeSearchResult> {
  const client = new TheMealDbRecipeClient(options);
  return client.lookupById(mealId, { signal: options.signal });
}
