import {
  cloneNutrients,
  scaleNutrients,
} from '../features/nutrition/diaryOperations';
import { InternalFoodProvider } from '../features/nutrition/providers/internal';
import { normalizeFoodSearchText } from '../features/nutrition/providers/types';
import type { FoodCatalogService } from '../services/foodCatalog';
import {
  smartLogParsedItemSchema,
  type SmartLogConfidenceLabel,
  type SmartLogParsedItem,
} from '../types/aiSmartHealth';
import type { CanonicalFoodItem, Nutrients } from '../types/nutrition';

/** Honest provider status shared across Smart Logging vision, speech, and parsing adapters (§78, §81). */
export type SmartLoggingProviderStatus =
  'OK' | 'CONFIG_REQUIRED' | 'OFFLINE' | 'UNAVAILABLE';

/** Parsed food item enriched with an explicit estimate marker for Smart Logging review UIs. */
export interface SmartLogReviewItem extends SmartLogParsedItem {
  isEstimate: boolean;
}

export interface MealVisionImageInput {
  localUri: string;
  mimeType: string;
  byteSize: number;
  locale?: 'fr' | 'en';
}

export interface MealVisionDetectedItem {
  rawLabel: string;
  foodName: string;
  quantity: number;
  unit: string;
  estimatedGrams?: number;
  confidence: number;
  confidenceLabel?: SmartLogConfidenceLabel;
  estimatedNutrients?: Nutrients;
}

export interface MealVisionResult {
  status: SmartLoggingProviderStatus;
  providerId: string;
  items: MealVisionDetectedItem[];
  isEstimate: true;
  message?: string;
}

/** Pluggable meal photo vision provider interface (§78). Never stores client secrets. */
export interface MealVisionProvider {
  readonly id: string;
  readonly name: string;
  isConfigured(): boolean;
  analyzeMealPhoto(input: MealVisionImageInput): Promise<MealVisionResult>;
}

export interface SpeechTranscriptionInput {
  audioUri: string;
  locale?: 'fr' | 'en';
  mimeType?: string;
}

export interface SpeechTranscriptionResult {
  status: SmartLoggingProviderStatus;
  providerId: string;
  transcript: string;
  confidence?: number;
  message?: string;
}

/** Pluggable speech-to-text provider interface (§81). Never stores client secrets. */
export interface SpeechProvider {
  readonly id: string;
  readonly name: string;
  isConfigured(): boolean;
  transcribeAudio(
    input: SpeechTranscriptionInput,
  ): Promise<SpeechTranscriptionResult>;
}

export interface FoodParsingInput {
  text: string;
  locale?: 'fr' | 'en';
  catalogService?: FoodCatalogService;
  ownerId?: string;
}

export interface FoodParsingResult {
  status: SmartLoggingProviderStatus;
  providerId: string;
  items: SmartLogReviewItem[];
  isEstimate: boolean;
  message?: string;
}

/** Pluggable natural-language meal text parsing provider interface (§80–§81). */
export interface FoodParsingProvider {
  readonly id: string;
  readonly name: string;
  isConfigured(): boolean;
  parseMealText(input: FoodParsingInput): Promise<FoodParsingResult>;
}

/**
 * Honest default meal vision provider used when no cloud vision backend is configured (§78).
 * Zero client-side API secrets, zero fabricated detections.
 */
export class UnconfiguredMealVisionProvider implements MealVisionProvider {
  readonly id: string;
  readonly name: string;

  constructor(options: { id?: string; name?: string } = {}) {
    this.id = options.id?.trim() || 'unconfigured-meal-vision';
    this.name = options.name?.trim() || 'Unconfigured Meal Vision Provider';
  }

  isConfigured(): boolean {
    return false;
  }

  async analyzeMealPhoto(
    _input: MealVisionImageInput,
  ): Promise<MealVisionResult> {
    return {
      status: 'CONFIG_REQUIRED',
      providerId: this.id,
      items: [],
      isEstimate: true,
      message:
        'No cloud meal vision provider is configured. Connect a backend vision provider or log foods manually.',
    };
  }
}

/**
 * Honest default speech-to-text provider used when no cloud STT backend is configured (§81).
 * Zero client-side API secrets, zero fabricated transcriptions.
 */
export class UnconfiguredSpeechProvider implements SpeechProvider {
  readonly id: string;
  readonly name: string;

  constructor(options: { id?: string; name?: string } = {}) {
    this.id = options.id?.trim() || 'unconfigured-speech';
    this.name = options.name?.trim() || 'Unconfigured Speech Provider';
  }

  isConfigured(): boolean {
    return false;
  }

  async transcribeAudio(
    _input: SpeechTranscriptionInput,
  ): Promise<SpeechTranscriptionResult> {
    return {
      status: 'CONFIG_REQUIRED',
      providerId: this.id,
      transcript: '',
      message:
        'No speech-to-text provider is configured. Enter your meal description manually to use offline parsing.',
    };
  }
}

export const unconfiguredMealVisionProvider =
  new UnconfiguredMealVisionProvider();
export const unconfiguredSpeechProvider = new UnconfiguredSpeechProvider();

// ---------------------------------------------------------------------------
// Deterministic Confidence, Catalog Matching & Unit Scaling Helpers
// ---------------------------------------------------------------------------

const OUNCE_TO_GRAMS = 28.349523125;
const POUND_TO_GRAMS = 453.59237;

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  un: 1,
  une: 1,
  a: 1,
  an: 1,
  one: 1,
  demi: 0.5,
  demie: 0.5,
  half: 0.5,
  deux: 2,
  two: 2,
  trois: 3,
  three: 3,
  quatre: 4,
  four: 4,
  cinq: 5,
  five: 5,
  six: 6,
  sept: 7,
  seven: 7,
  huit: 8,
  eight: 8,
  neuf: 9,
  nine: 9,
  dix: 10,
  ten: 10,
};

interface UnitCanonicalInfo {
  unit: string;
  multiplier: number;
}

const UNIT_ALIASES: Readonly<Record<string, UnitCanonicalInfo>> = {
  // Mass
  g: { unit: 'g', multiplier: 1 },
  gr: { unit: 'g', multiplier: 1 },
  gram: { unit: 'g', multiplier: 1 },
  grams: { unit: 'g', multiplier: 1 },
  gramme: { unit: 'g', multiplier: 1 },
  grammes: { unit: 'g', multiplier: 1 },
  kg: { unit: 'g', multiplier: 1000 },
  kilo: { unit: 'g', multiplier: 1000 },
  kilos: { unit: 'g', multiplier: 1000 },
  kilogram: { unit: 'g', multiplier: 1000 },
  kilograms: { unit: 'g', multiplier: 1000 },
  kilogramme: { unit: 'g', multiplier: 1000 },
  kilogrammes: { unit: 'g', multiplier: 1000 },
  oz: { unit: 'oz', multiplier: 1 },
  ounce: { unit: 'oz', multiplier: 1 },
  ounces: { unit: 'oz', multiplier: 1 },
  once: { unit: 'oz', multiplier: 1 },
  onces: { unit: 'oz', multiplier: 1 },
  lb: { unit: 'g', multiplier: POUND_TO_GRAMS },
  lbs: { unit: 'g', multiplier: POUND_TO_GRAMS },

  // Volume
  ml: { unit: 'ml', multiplier: 1 },
  milliliter: { unit: 'ml', multiplier: 1 },
  milliliters: { unit: 'ml', multiplier: 1 },
  millilitre: { unit: 'ml', multiplier: 1 },
  millilitres: { unit: 'ml', multiplier: 1 },
  cl: { unit: 'ml', multiplier: 10 },
  dl: { unit: 'ml', multiplier: 100 },
  l: { unit: 'ml', multiplier: 1000 },
  liter: { unit: 'ml', multiplier: 1000 },
  liters: { unit: 'ml', multiplier: 1000 },
  litre: { unit: 'ml', multiplier: 1000 },
  litres: { unit: 'ml', multiplier: 1000 },

  // Household & countable servings
  cup: { unit: 'cup', multiplier: 1 },
  cups: { unit: 'cup', multiplier: 1 },
  tasse: { unit: 'cup', multiplier: 1 },
  tasses: { unit: 'cup', multiplier: 1 },
  verre: { unit: 'cup', multiplier: 1 },
  verres: { unit: 'cup', multiplier: 1 },
  glass: { unit: 'cup', multiplier: 1 },
  glasses: { unit: 'cup', multiplier: 1 },
  tbsp: { unit: 'tbsp', multiplier: 1 },
  tablespoon: { unit: 'tbsp', multiplier: 1 },
  tablespoons: { unit: 'tbsp', multiplier: 1 },
  cas: { unit: 'tbsp', multiplier: 1 },
  tsp: { unit: 'tsp', multiplier: 1 },
  teaspoon: { unit: 'tsp', multiplier: 1 },
  teaspoons: { unit: 'tsp', multiplier: 1 },
  cac: { unit: 'tsp', multiplier: 1 },
  slice: { unit: 'slice', multiplier: 1 },
  slices: { unit: 'slice', multiplier: 1 },
  tranche: { unit: 'slice', multiplier: 1 },
  tranches: { unit: 'slice', multiplier: 1 },
  scoop: { unit: 'serving', multiplier: 1 },
  scoops: { unit: 'serving', multiplier: 1 },
  dose: { unit: 'serving', multiplier: 1 },
  doses: { unit: 'serving', multiplier: 1 },
  bowl: { unit: 'serving', multiplier: 1 },
  bowls: { unit: 'serving', multiplier: 1 },
  bol: { unit: 'serving', multiplier: 1 },
  bols: { unit: 'serving', multiplier: 1 },
  pot: { unit: 'serving', multiplier: 1 },
  pots: { unit: 'serving', multiplier: 1 },
  poignee: { unit: 'serving', multiplier: 1 },
  handful: { unit: 'serving', multiplier: 1 },
  can: { unit: 'package', multiplier: 1 },
  cans: { unit: 'package', multiplier: 1 },
  boite: { unit: 'package', multiplier: 1 },
  boites: { unit: 'package', multiplier: 1 },
  package: { unit: 'package', multiplier: 1 },
  pack: { unit: 'package', multiplier: 1 },
  piece: { unit: 'piece', multiplier: 1 },
  pieces: { unit: 'piece', multiplier: 1 },
  unit: { unit: 'piece', multiplier: 1 },
  units: { unit: 'piece', multiplier: 1 },
  filet: { unit: 'piece', multiplier: 1 },
  filets: { unit: 'piece', multiplier: 1 },
  fillet: { unit: 'piece', multiplier: 1 },
  fillets: { unit: 'piece', multiplier: 1 },
  pave: { unit: 'piece', multiplier: 1 },
  paves: { unit: 'piece', multiplier: 1 },
  serving: { unit: 'serving', multiplier: 1 },
  servings: { unit: 'serving', multiplier: 1 },
  portion: { unit: 'serving', multiplier: 1 },
  portions: { unit: 'serving', multiplier: 1 },
};

const LEAD_IN_PATTERNS: readonly RegExp[] = [
  /^(?:j['’]ai\s+mang[ée]|j['’]ai\s+pris|je\s+viens\s+de\s+manger|ajoute[rz]?|enregistre[rz]?|pour\s+le\s+(?:petit[- ]d[ée]jeuner|d[ée]jeuner|d[îi]ner|go[ûu]ter))\s*[:-]?\s*/i,
  /^(?:i\s+ate|i\s+had|just\s+ate|log|add|track|for\s+(?:breakfast|lunch|dinner|snack))\s*[:-]?\s*/i,
];

const PREPOSITION_LEAD_RE =
  /^(?:de\s+la\s+|de\s+l['’]\s*|du\s+|des\s+|de\s+|d['’]\s*|of\s+)/i;

const MULTI_WORD_UNIT_PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/^cuill[èe]res?\s+[àa]\s+soupe\b/i, 'tbsp'],
  [/^c\.?\s*[àa]\s*s\.?\b/i, 'tbsp'],
  [/^cuill[èe]res?\s+[àa]\s+caf[ée]\b/i, 'tsp'],
  [/^c\.?\s*[àa]\s*c\.?\b/i, 'tsp'],
];

const NUMBER_TOKEN_PATTERN = String.raw`(?:\d+(?:\.\d+)?(?:\s*\/\s*\d+)?|\b(?:un|une|a|an|one|demi|demie|half|deux|two|trois|three|quatre|four|cinq|five|six|sept|seven|huit|eight|neuf|nine|dix|ten)\b)`;

export function confidenceToLabel(confidence: number): SmartLogConfidenceLabel {
  if (confidence >= 0.8) return 'HIGH';
  if (confidence >= 0.5) return 'MEDIUM';
  return 'LOW';
}

export function clampConfidence(value: number): number {
  if (!Number.isFinite(value)) return 0.3;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

function parseNumericToken(token: string): number | null {
  const cleaned = token.trim().toLowerCase();
  if (!cleaned) return null;

  const fractionMatch = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(
    cleaned,
  );
  if (fractionMatch) {
    const num = Number(fractionMatch[1]);
    const den = Number(fractionMatch[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
      return num / den;
    }
    return null;
  }

  const wordValue = NUMBER_WORDS[cleaned];
  if (wordValue !== undefined) {
    return wordValue;
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

function normalizeUnitToken(rawUnit: string): UnitCanonicalInfo | null {
  const cleaned = normalizeFoodSearchText(rawUnit).replace(/\./g, '');
  if (!cleaned) return null;
  return UNIT_ALIASES[cleaned] ?? null;
}

function capitalizeDisplayName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  if (!trimmed) return 'Food';
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Scale a canonical food item's nutrients for a requested quantity & unit.
 * Never invents missing micronutrients; preserves exact linear scaling.
 */
export function scaleFoodForQuantity(
  food: CanonicalFoodItem,
  quantity: number,
  unit: string,
  explicitEstimatedGrams?: number,
): {
  nutrients: Nutrients;
  estimatedGrams?: number;
  resolvedUnit: string;
} {
  const safeQuantity = Number.isFinite(quantity) && quantity > 0 ? quantity : 1;
  const canonicalUnit = normalizeUnitToken(unit);
  const resolvedUnit = canonicalUnit?.unit ?? (unit.trim() || 'serving');
  const effectiveQty = canonicalUnit
    ? safeQuantity * canonicalUnit.multiplier
    : safeQuantity;

  if (
    explicitEstimatedGrams !== undefined &&
    Number.isFinite(explicitEstimatedGrams) &&
    explicitEstimatedGrams > 0 &&
    food.baseUnit === 'g'
  ) {
    const factor = explicitEstimatedGrams / food.baseQuantity;
    return {
      nutrients: scaleNutrients(food.nutrients, factor),
      estimatedGrams: explicitEstimatedGrams,
      resolvedUnit,
    };
  }

  if (resolvedUnit === 'g') {
    if (food.baseUnit === 'serving') {
      const ref =
        food.servings.find(
          (s) => s.isDefault && s.gramWeight !== undefined && s.gramWeight > 0,
        ) ??
        food.servings.find(
          (s) => s.gramWeight !== undefined && s.gramWeight > 0,
        );
      const baseQty = food.baseQuantity > 0 ? food.baseQuantity : 1;
      const factor =
        ref && ref.gramWeight
          ? (effectiveQty / ref.gramWeight) *
            ((ref.unit === 'serving' && ref.amount > 0 ? ref.amount : 1) /
              baseQty)
          : 1;
      return {
        nutrients: scaleNutrients(food.nutrients, factor),
        estimatedGrams: effectiveQty,
        resolvedUnit: 'g',
      };
    }
    const factor = effectiveQty / food.baseQuantity;
    return {
      nutrients: scaleNutrients(food.nutrients, factor),
      estimatedGrams: effectiveQty,
      resolvedUnit: 'g',
    };
  }

  if (resolvedUnit === 'oz') {
    const grams = effectiveQty * OUNCE_TO_GRAMS;
    if (food.baseUnit === 'serving') {
      const ref =
        food.servings.find(
          (s) => s.isDefault && s.gramWeight !== undefined && s.gramWeight > 0,
        ) ??
        food.servings.find(
          (s) => s.gramWeight !== undefined && s.gramWeight > 0,
        );
      const baseQty = food.baseQuantity > 0 ? food.baseQuantity : 1;
      const factor =
        ref && ref.gramWeight
          ? (grams / ref.gramWeight) *
            ((ref.unit === 'serving' && ref.amount > 0 ? ref.amount : 1) /
              baseQty)
          : 1;
      return {
        nutrients: scaleNutrients(food.nutrients, factor),
        estimatedGrams: grams,
        resolvedUnit: 'oz',
      };
    }
    const factor = grams / food.baseQuantity;
    return {
      nutrients: scaleNutrients(food.nutrients, factor),
      estimatedGrams: grams,
      resolvedUnit: 'oz',
    };
  }

  if (resolvedUnit === 'ml') {
    if (food.baseUnit === 'ml') {
      const factor = effectiveQty / food.baseQuantity;
      return {
        nutrients: scaleNutrients(food.nutrients, factor),
        resolvedUnit: 'ml',
      };
    }
    if (food.baseUnit === 'serving') {
      const baseQty = food.baseQuantity > 0 ? food.baseQuantity : 1;
      const refMl =
        food.servings.find(
          (s) => s.isDefault && s.mlVolume !== undefined && s.mlVolume > 0,
        ) ??
        food.servings.find((s) => s.mlVolume !== undefined && s.mlVolume > 0);
      if (refMl && refMl.mlVolume) {
        const refServings =
          refMl.unit === 'serving' && refMl.amount > 0 ? refMl.amount : 1;
        return {
          nutrients: scaleNutrients(
            food.nutrients,
            (effectiveQty / refMl.mlVolume) * (refServings / baseQty),
          ),
          resolvedUnit: 'ml',
        };
      }
      const refG =
        food.servings.find(
          (s) => s.isDefault && s.gramWeight !== undefined && s.gramWeight > 0,
        ) ??
        food.servings.find(
          (s) => s.gramWeight !== undefined && s.gramWeight > 0,
        );
      if (refG && refG.gramWeight) {
        const refServings =
          refG.unit === 'serving' && refG.amount > 0 ? refG.amount : 1;
        return {
          nutrients: scaleNutrients(
            food.nutrients,
            (effectiveQty / refG.gramWeight) * (refServings / baseQty),
          ),
          estimatedGrams: effectiveQty,
          resolvedUnit: 'ml',
        };
      }
      return {
        nutrients: scaleNutrients(food.nutrients, 1),
        resolvedUnit: 'ml',
      };
    }
    const mlServing = food.servings.find(
      (s) => s.mlVolume !== undefined && s.mlVolume > 0,
    );
    if (mlServing && mlServing.mlVolume && mlServing.gramWeight) {
      const grams = (effectiveQty / mlServing.mlVolume) * mlServing.gramWeight;
      return {
        nutrients: scaleNutrients(food.nutrients, grams / food.baseQuantity),
        estimatedGrams: grams,
        resolvedUnit: 'ml',
      };
    }
    return {
      nutrients: scaleNutrients(
        food.nutrients,
        effectiveQty / food.baseQuantity,
      ),
      estimatedGrams: effectiveQty,
      resolvedUnit: 'ml',
    };
  }

  // Try matching a serving option by unit
  const matchingServing =
    food.servings.find((s) => s.unit === resolvedUnit) ??
    (resolvedUnit === 'piece'
      ? food.servings.find((s) => s.unit === 'piece' || s.unit === 'serving')
      : undefined) ??
    food.servings.find((s) => s.isDefault) ??
    food.servings[0];

  if (matchingServing) {
    const perUnitScale =
      matchingServing.amount > 0 ? effectiveQty / matchingServing.amount : 1;

    if (food.baseUnit === 'ml') {
      const unitMl =
        matchingServing.mlVolume ??
        (matchingServing.unit === 'ml' ? matchingServing.amount : 250);
      const totalMl = unitMl * perUnitScale;
      return {
        nutrients: scaleNutrients(food.nutrients, totalMl / food.baseQuantity),
        resolvedUnit,
      };
    }

    if (food.baseUnit === 'g') {
      const unitGrams =
        matchingServing.gramWeight ??
        (matchingServing.unit === 'g' ? matchingServing.amount : 100);
      const totalGrams = unitGrams * perUnitScale;
      return {
        nutrients: scaleNutrients(
          food.nutrients,
          totalGrams / food.baseQuantity,
        ),
        estimatedGrams: totalGrams,
        resolvedUnit,
      };
    }

    // baseUnit === 'serving'
    const totalGrams =
      matchingServing.gramWeight !== undefined
        ? matchingServing.gramWeight * perUnitScale
        : undefined;
    return {
      nutrients: scaleNutrients(
        food.nutrients,
        effectiveQty / food.baseQuantity,
      ),
      ...(totalGrams !== undefined ? { estimatedGrams: totalGrams } : {}),
      resolvedUnit,
    };
  }

  return {
    nutrients: cloneNutrients(food.nutrients),
    resolvedUnit,
  };
}

/**
 * Rescale an existing `SmartLogReviewItem` when the user edits its quantity/serving during review.
 * Linearly scales every present nutrient and `estimatedGrams`, marking `editedByUser: true`.
 */
export function rescaleSmartLogItemQuantity(
  item: SmartLogReviewItem,
  nextQuantity: number,
): SmartLogReviewItem {
  if (!Number.isFinite(nextQuantity) || nextQuantity <= 0) {
    return item;
  }
  const ratio = item.quantity > 0 ? nextQuantity / item.quantity : 1;
  const scaledNutrients =
    Object.keys(item.nutrients).length > 0
      ? scaleNutrients(item.nutrients, ratio)
      : {};
  const nextEstimatedGrams =
    item.estimatedGrams !== undefined
      ? item.estimatedGrams * ratio
      : item.unit === 'g'
        ? nextQuantity
        : undefined;

  const validated = smartLogParsedItemSchema.parse({
    ...item,
    quantity: nextQuantity,
    ...(nextEstimatedGrams !== undefined
      ? { estimatedGrams: nextEstimatedGrams }
      : {}),
    nutrients: scaledNutrients,
    editedByUser: true,
  });
  return {
    ...validated,
    isEstimate: item.isEstimate,
  };
}

const defaultInternalProvider = new InternalFoodProvider();

/** Build query candidates handling simple FR/EN singularization when full plural misses. */
function buildSearchCandidates(foodText: string): string[] {
  const trimmed = foodText.trim();
  if (!trimmed) return [];

  const candidates: string[] = [trimmed];
  const normalized = normalizeFoodSearchText(trimmed);
  if (normalized && normalized !== trimmed.toLowerCase()) {
    candidates.push(normalized);
  }

  const words = normalized.split(' ').filter(Boolean);
  if (words.length > 0) {
    const singularWords = words.map((word) => {
      if (word.length > 3 && word.endsWith('es') && !word.endsWith('tes')) {
        return word.slice(0, -1);
      }
      if (word.length > 3 && word.endsWith('s')) {
        return word.slice(0, -1);
      }
      return word;
    });
    const singularPhrase = singularWords.join(' ');
    if (singularPhrase && !candidates.includes(singularPhrase)) {
      candidates.push(singularPhrase);
    }
  }

  return candidates;
}

export interface CatalogMatchResult {
  food: CanonicalFoodItem | null;
  matchQuality: 'EXACT' | 'STRONG' | 'PARTIAL' | 'NONE';
}

/** Match a food phrase against `FoodCatalogService` (or fallback `InternalFoodProvider`). */
export async function matchFoodInCatalog(
  query: string,
  catalogService?: FoodCatalogService,
  options?: { locale?: 'fr' | 'en'; country?: string },
): Promise<CatalogMatchResult> {
  const candidates = buildSearchCandidates(query);
  const resolvedCountry =
    options?.country ?? (options?.locale === 'en' ? undefined : 'fr');
  for (const candidate of candidates) {
    let matches: CanonicalFoodItem[] = [];
    if (catalogService) {
      const response = await catalogService.searchFoods({
        query: candidate,
        limit: 5,
        includeRemote: false,
        language: options?.locale,
        country: resolvedCountry,
      });
      matches = response.items.map((item) => item.food);
    } else {
      const response = await defaultInternalProvider.search(candidate, {
        limit: 5,
      });
      matches = response.data;
    }

    if (matches.length === 0) continue;

    const normalizedCandidate = normalizeFoodSearchText(candidate);
    const best = pickBestMatch(matches, normalizedCandidate);
    if (!best) continue;
    const quality = classifyMatchQuality(best, normalizedCandidate);
    return { food: best, matchQuality: quality };
  }

  return { food: null, matchQuality: 'NONE' };
}

function pickBestMatch(
  foods: readonly CanonicalFoodItem[],
  normalizedQuery: string,
): CanonicalFoodItem | null {
  const first = foods[0];
  if (!first) return null;
  let best = first;
  let bestRank = scoreMatchRank(best, normalizedQuery);
  for (let i = 1; i < foods.length; i += 1) {
    const candidate = foods[i];
    if (!candidate) continue;
    const rank = scoreMatchRank(candidate, normalizedQuery);
    if (rank > bestRank) {
      best = candidate;
      bestRank = rank;
    }
  }
  return best;
}

function singularizeQuery(normalizedQuery: string): string {
  return normalizedQuery
    .split(' ')
    .filter(Boolean)
    .map((word) => {
      if (word.length > 3 && word.endsWith('es') && !word.endsWith('tes')) {
        return word.slice(0, -1);
      }
      if (word.length > 3 && word.endsWith('s')) {
        return word.slice(0, -1);
      }
      return word;
    })
    .join(' ');
}

function scoreSingleQueryRank(
  food: CanonicalFoodItem,
  normalizedQuery: string,
): number {
  const name = normalizeFoodSearchText(food.name);
  const aliases = (food.aliases ?? []).map(normalizeFoodSearchText);
  const internalBonus =
    food.provider === 'INTERNAL' && !food.externalId?.startsWith('ciqual-')
      ? 6
      : 0;
  if (name === normalizedQuery) return 100 + internalBonus;
  if (aliases.some((alias) => alias === normalizedQuery))
    return 95 + internalBonus;
  if (name.startsWith(normalizedQuery)) return 85 + internalBonus;
  if (aliases.some((alias) => alias.startsWith(normalizedQuery)))
    return 80 + internalBonus;
  if (name.includes(normalizedQuery)) return 70 + internalBonus;
  if (aliases.some((alias) => alias.includes(normalizedQuery)))
    return 65 + internalBonus;
  return 50;
}

function scoreMatchRank(
  food: CanonicalFoodItem,
  normalizedQuery: string,
): number {
  const direct = scoreSingleQueryRank(food, normalizedQuery);
  const singular = singularizeQuery(normalizedQuery);
  if (!singular || singular === normalizedQuery) return direct;
  return Math.max(direct, scoreSingleQueryRank(food, singular));
}

function classifyMatchQuality(
  food: CanonicalFoodItem,
  normalizedQuery: string,
): 'EXACT' | 'STRONG' | 'PARTIAL' {
  const rank = scoreMatchRank(food, normalizedQuery);
  if (rank >= 95) return 'EXACT';
  if (rank >= 70) return 'STRONG';
  return 'PARTIAL';
}

interface ExtractedSegment {
  rawText: string;
  foodQuery: string;
  quantity: number;
  unit: string;
  explicitQuantity: boolean;
  explicitUnit: boolean;
}

function stripLeadIn(text: string): string {
  let current = text.trim();
  for (const pattern of LEAD_IN_PATTERNS) {
    current = current.replace(pattern, '').trim();
  }
  return current;
}

function splitMealTextSegments(text: string): string[] {
  // Preserve decimal commas (e.g., "1,5 banane") before splitting on list commas.
  const normalizedDecimals = text.replace(/(\d),(\d)/g, '$1.$2');
  const withoutLead = stripLeadIn(normalizedDecimals);
  if (!withoutLead) return [];

  return withoutLead
    .split(/\r?\n|[;+&]|,|\s+(?:et|avec|puis|and|with|plus)\s+/i)
    .map((part) => stripLeadIn(part))
    .map((part) => part.replace(/^[•\-*\s]+/, '').trim())
    .filter((part) => part.length > 0);
}

function extractQuantityAndUnit(rawSegment: string): ExtractedSegment {
  const trimmed = rawSegment.trim();

  // Case 1: Leading quantity + compact or spaced unit (e.g., "200g poulet", "200 ml of milk", "2 eggs", "1 c.a.s d'huile d'olive")
  const leadingRe = new RegExp(`^(${NUMBER_TOKEN_PATTERN})\\s*(.*)$`, 'i');
  const leadingMatch = leadingRe.exec(trimmed);

  if (
    leadingMatch &&
    leadingMatch[1] !== undefined &&
    leadingMatch[2] !== undefined
  ) {
    const qty = parseNumericToken(leadingMatch[1]);
    const rest = leadingMatch[2].trim();
    if (qty !== null && rest.length > 0) {
      // Check multi-word French units first ("cuillere a soupe", "c.a.s", etc.)
      for (const [pattern, canonical] of MULTI_WORD_UNIT_PATTERNS) {
        const mwMatch = pattern.exec(rest);
        if (mwMatch) {
          const afterUnit = rest
            .slice(mwMatch[0].length)
            .trim()
            .replace(PREPOSITION_LEAD_RE, '')
            .trim();
          if (afterUnit.length > 0) {
            return {
              rawText: trimmed,
              foodQuery: afterUnit,
              quantity: qty,
              unit: canonical,
              explicitQuantity: true,
              explicitUnit: true,
            };
          }
        }
      }

      // Check single-word unit token immediately after number
      const unitAndFoodRe = /^([a-zA-Zéèêëàâäîïôöùûüç.]+)\b\s*(.*)$/;
      const unitMatch = unitAndFoodRe.exec(rest);
      if (
        unitMatch &&
        unitMatch[1] !== undefined &&
        unitMatch[2] !== undefined
      ) {
        const maybeUnit = normalizeUnitToken(unitMatch[1]);
        const remainder = unitMatch[2]
          .trim()
          .replace(PREPOSITION_LEAD_RE, '')
          .trim();
        if (maybeUnit && remainder.length > 0) {
          return {
            rawText: trimmed,
            foodQuery: remainder,
            quantity: qty * maybeUnit.multiplier,
            unit: maybeUnit.unit,
            explicitQuantity: true,
            explicitUnit: true,
          };
        }
      }

      // Quantity with implicit countable piece/serving (e.g., "2 eggs", "1 banane")
      const cleanedFood = rest.replace(PREPOSITION_LEAD_RE, '').trim();
      if (cleanedFood.length > 0) {
        return {
          rawText: trimmed,
          foodQuery: cleanedFood,
          quantity: qty,
          unit: 'piece',
          explicitQuantity: true,
          explicitUnit: false,
        };
      }
    }
  }

  // Case 2: Trailing quantity + unit (e.g., "poulet 200g", "rice 150 g")
  const trailingRe = new RegExp(
    `^(.+?)\\s+(${NUMBER_TOKEN_PATTERN})\\s*([a-zA-Zéèêëàâäîïôöùûüç.]+)?$`,
    'i',
  );
  const trailingMatch = trailingRe.exec(trimmed);
  if (
    trailingMatch &&
    trailingMatch[1] !== undefined &&
    trailingMatch[2] !== undefined
  ) {
    const foodPart = trailingMatch[1].trim();
    const qty = parseNumericToken(trailingMatch[2]);
    const unitToken = trailingMatch[3]
      ? normalizeUnitToken(trailingMatch[3])
      : null;
    if (foodPart.length > 0 && qty !== null) {
      return {
        rawText: trimmed,
        foodQuery: foodPart,
        quantity: unitToken ? qty * unitToken.multiplier : qty,
        unit: unitToken ? unitToken.unit : 'piece',
        explicitQuantity: true,
        explicitUnit: unitToken !== null,
      };
    }
  }

  // Case 3: Food name only (implicit 1 serving)
  return {
    rawText: trimmed,
    foodQuery: trimmed.replace(PREPOSITION_LEAD_RE, '').trim() || trimmed,
    quantity: 1,
    unit: 'serving',
    explicitQuantity: false,
    explicitUnit: false,
  };
}

/**
 * Deterministic offline FR/EN natural-language meal parser (§80–§81).
 * Splits multi-item descriptions, extracts quantities and units, matches against
 * `FoodCatalogService`, and flags every parsed item with `isEstimate: true` and confidence.
 */
export class LocalFoodTextParser implements FoodParsingProvider {
  readonly id = 'local-food-text-parser';
  readonly name = 'Local FR/EN Food Text Parser';

  isConfigured(): boolean {
    return true;
  }

  async parseMealText(input: FoodParsingInput): Promise<FoodParsingResult> {
    const rawText = input.text.trim();
    if (!rawText) {
      return {
        status: 'OK',
        providerId: this.id,
        items: [],
        isEstimate: true,
      };
    }

    const segments = splitMealTextSegments(rawText);
    const items: SmartLogReviewItem[] = [];

    for (let index = 0; index < segments.length; index += 1) {
      const segment = segments[index];
      if (!segment) continue;
      const extracted = extractQuantityAndUnit(segment);
      const match = await matchFoodInCatalog(
        extracted.foodQuery,
        input.catalogService,
        { locale: input.locale },
      );

      let confidence: number;
      let nutrients: Nutrients;
      let estimatedGrams: number | undefined;
      let resolvedUnit = extracted.unit;
      let foodName = capitalizeDisplayName(extracted.foodQuery);

      if (match.food) {
        foodName = match.food.name;
        const scaled = scaleFoodForQuantity(
          match.food,
          extracted.quantity,
          extracted.unit,
        );
        nutrients = scaled.nutrients;
        estimatedGrams = scaled.estimatedGrams;
        resolvedUnit = scaled.resolvedUnit;

        if (match.matchQuality === 'EXACT') {
          confidence = extracted.explicitQuantity ? 0.92 : 0.72;
        } else if (match.matchQuality === 'STRONG') {
          confidence = extracted.explicitQuantity ? 0.84 : 0.65;
        } else {
          confidence = extracted.explicitQuantity ? 0.64 : 0.5;
        }
      } else {
        nutrients = {};
        if (extracted.unit === 'g') {
          estimatedGrams = extracted.quantity;
        } else if (extracted.unit === 'oz') {
          estimatedGrams = extracted.quantity * OUNCE_TO_GRAMS;
        }
        confidence = extracted.explicitQuantity ? 0.35 : 0.25;
      }

      const clamped = clampConfidence(confidence);
      const parsedItem = smartLogParsedItemSchema.parse({
        itemId: `parsed-${index + 1}`,
        rawText: extracted.rawText.slice(0, 500),
        foodName: foodName.slice(0, 200),
        ...(match.food
          ? {
              matchedFoodId: match.food.id,
              matchedFoodProvider: match.food.provider,
            }
          : {}),
        quantity: extracted.quantity,
        unit: resolvedUnit.slice(0, 40),
        ...(estimatedGrams !== undefined ? { estimatedGrams } : {}),
        confidence: clamped,
        confidenceLabel: confidenceToLabel(clamped),
        nutrients,
        selected: true,
        editedByUser: false,
      });

      items.push({
        ...parsedItem,
        isEstimate: true,
      });
    }

    return {
      status: 'OK',
      providerId: this.id,
      items,
      isEstimate: true,
    };
  }
}

export const localFoodTextParser = new LocalFoodTextParser();
