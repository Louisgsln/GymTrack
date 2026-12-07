import {
  CANONICAL_NUTRIENT_UNITS,
  nutrientsSchema,
  nutrientsToNutrientValues,
  type CanonicalFoodItem,
  type Nutrients,
  type NutrientValues,
} from '../../types/nutrition';
import type {
  BulkIngredientProposal,
  Recipe,
  RecipeIngredient,
  SavedMealItem,
  WebRecipeDraft,
} from '../../types/nutritionAdvanced';
import { DomainError } from '../../utils/errors';
import { convertNutrientAmount, scaleNutrients } from './nutrients';

export interface NutrientBearingItem {
  nutrients: Nutrients;
  deletedAt?: string | null;
}

export interface RecipeNutritionSummary {
  totalNutrients: Nutrients;
  perServingNutrients: Nutrients;
  per100gNutrients?: Nutrients;
  totalValues: NutrientValues;
  perServingValues: NutrientValues;
  per100gValues?: NutrientValues;
  totalServings: number;
  totalYieldGrams?: number;
  ingredientCount: number;
  partialNutrientKeys: string[];
}

export interface ParsedIngredientProposal extends BulkIngredientProposal {
  queryText: string;
  requiresConfirmation: true;
  matchedFood?: CanonicalFoodItem;
}

export interface ParsedWebRecipeDraft extends WebRecipeDraft {
  proposals: ParsedIngredientProposal[];
  requiresConfirmation: true;
}

function assertPositiveFiniteServing(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new DomainError('INVALID_SERVING');
  }
  return value;
}

/**
 * Sum nutrients across saved meal items or recipe ingredients without rounding
 * and without fabricating zeros for omitted/unknown micronutrients.
 * Compatible mass (`g`/`mg`/`µg`) and energy (`kcal`/`kJ`) units are converted
 * losslessly to the first seen (or canonical) unit. Soft-deleted items are skipped.
 */
export function sumItemNutrients(
  items: readonly (
    | Pick<SavedMealItem, 'nutrients' | 'deletedAt'>
    | Pick<RecipeIngredient, 'nutrients' | 'deletedAt'>
    | NutrientBearingItem
  )[],
): Nutrients {
  const totals: Nutrients = {};

  for (const item of items) {
    if (item.deletedAt) continue;
    const parsed = nutrientsSchema.safeParse(item.nutrients);
    if (!parsed.success) {
      throw new DomainError('INVALID_NUTRIENT');
    }

    for (const [key, amount] of Object.entries(parsed.data)) {
      const existing = totals[key];
      if (!existing) {
        const canonicalUnit = (
          CANONICAL_NUTRIENT_UNITS as Record<
            string,
            typeof amount.unit | undefined
          >
        )[key];
        if (canonicalUnit && canonicalUnit !== amount.unit) {
          totals[key] = convertNutrientAmount(amount, canonicalUnit);
        } else {
          totals[key] = { value: amount.value, unit: amount.unit };
        }
        continue;
      }

      if (existing.unit === amount.unit) {
        existing.value += amount.value;
      } else {
        const converted = convertNutrientAmount(amount, existing.unit);
        existing.value += converted.value;
      }
    }
  }

  return totals;
}

/**
 * Compute unrounded total, per-serving, and optional per-100g nutrition for a recipe.
 * Preserves `undefined`/absent keys for unknown micronutrients (never implicit 0).
 * Rejects `totalServings <= 0` or invalid `totalYieldGrams` with `DomainError('INVALID_SERVING')`.
 */
export function computeRecipeNutrition(
  recipe: Pick<Recipe, 'totalServings' | 'totalYieldGrams'>,
  ingredients: readonly (
    Pick<RecipeIngredient, 'nutrients' | 'deletedAt'> | NutrientBearingItem
  )[],
): RecipeNutritionSummary {
  const totalServings = assertPositiveFiniteServing(recipe.totalServings);
  const totalYieldGrams =
    recipe.totalYieldGrams !== undefined
      ? assertPositiveFiniteServing(recipe.totalYieldGrams)
      : undefined;

  const activeIngredients = ingredients.filter((item) => !item.deletedAt);
  const totalNutrients = sumItemNutrients(activeIngredients);
  const perServingNutrients = scaleNutrients(totalNutrients, 1 / totalServings);
  const per100gNutrients =
    totalYieldGrams !== undefined
      ? scaleNutrients(totalNutrients, 100 / totalYieldGrams)
      : undefined;

  const keyCounts = new Map<string, number>();
  for (const item of activeIngredients) {
    for (const key of Object.keys(item.nutrients)) {
      keyCounts.set(key, (keyCounts.get(key) ?? 0) + 1);
    }
  }
  const partialNutrientKeys: string[] = [];
  if (activeIngredients.length > 1) {
    for (const [key, count] of keyCounts.entries()) {
      if (count < activeIngredients.length) {
        partialNutrientKeys.push(key);
      }
    }
    partialNutrientKeys.sort();
  }

  return {
    totalNutrients,
    perServingNutrients,
    ...(per100gNutrients ? { per100gNutrients } : {}),
    totalValues: nutrientsToNutrientValues(totalNutrients),
    perServingValues: nutrientsToNutrientValues(perServingNutrients),
    ...(per100gNutrients
      ? { per100gValues: nutrientsToNutrientValues(per100gNutrients) }
      : {}),
    totalServings,
    ...(totalYieldGrams !== undefined ? { totalYieldGrams } : {}),
    ingredientCount: activeIngredients.length,
    partialNutrientKeys,
  };
}

// ---------------------------------------------------------------------------
// Bulk Ingredient Free-Text Parser (§73)
// ---------------------------------------------------------------------------

const UNICODE_FRACTIONS: Readonly<Record<string, string>> = {
  '¼': '1/4',
  '½': '1/2',
  '¾': '3/4',
  '⅐': '1/7',
  '⅑': '1/9',
  '⅒': '1/10',
  '⅓': '1/3',
  '⅔': '2/3',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅗': '3/5',
  '⅘': '4/5',
  '⅙': '1/6',
  '⅚': '5/6',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};

const UNICODE_FRACTION_RE = new RegExp(
  `[${Object.keys(UNICODE_FRACTIONS).join('')}]`,
  'g',
);

interface UnitRule {
  canonical: string;
  pattern: RegExp;
}

// Ordered from longest/most-specific multi-word French/English expressions to single-letter tokens.
const UNIT_RULES: readonly UnitRule[] = [
  {
    canonical: 'tbsp',
    pattern:
      /^(?:cuill[eè]res?\s+[aà]\s+soupe|c\.\s*[aà]\.?\s*s\.?|c\s+[aà]\s+s|c\.s\.|cs|tablespoons?|tbsp\.?|tbs\.?)(?=$|[\s.,;:)'’-])/i,
  },
  {
    canonical: 'tsp',
    pattern:
      /^(?:cuill[eè]res?\s+[aà]\s+caf[eé]|c\.\s*[aà]\.?\s*c\.?|c\s+[aà]\s+c|c\.c\.|cc|teaspoons?|tsp\.?)(?=$|[\s.,;:)'’-])/i,
  },
  {
    canonical: 'kg',
    pattern: /^(?:kilogrammes?|kilograms?|kilos?|kg\.?)(?=$|[\s.,;:)'’-])/i,
  },
  {
    canonical: 'g',
    pattern: /^(?:grammes?|grams?|gr\.?|g\.?)(?=$|[\s.,;:)'’-])/i,
  },
  {
    canonical: 'ml',
    pattern: /^(?:millilitres?|milliliters?|ml\.?)(?=$|[\s.,;:)'’-])/i,
  },
  {
    canonical: 'cl',
    pattern: /^(?:centilitres?|centiliters?|cl\.?)(?=$|[\s.,;:)'’-])/i,
  },
  {
    canonical: 'l',
    pattern: /^(?:litres?|liters?|l\.?)(?=$|[\s.,;:)'’-])/i,
  },
  {
    canonical: 'oz',
    pattern: /^(?:ounces?|onces?|oz\.?)(?=$|[\s.,;:)'’-])/i,
  },
  {
    canonical: 'cup',
    pattern: /^(?:cups?|tasses?)(?=$|[\s.,;:)'’-])/i,
  },
  {
    canonical: 'piece',
    pattern:
      /^(?:pi[eè]ces?|pieces?|pcs\.?|pc\.?|unit[eé]s?|units?|tranches?|slices?|gousses?|cloves?)(?=$|[\s.,;:)'’-])/i,
  },
];

function expandUnicodeFractions(input: string): string {
  return input
    .replace(
      new RegExp(`(\\d)(${UNICODE_FRACTION_RE.source})`, 'g'),
      (_, whole: string, frac: string) =>
        `${whole} ${UNICODE_FRACTIONS[frac] ?? frac}`,
    )
    .replace(UNICODE_FRACTION_RE, (match) => UNICODE_FRACTIONS[match] ?? match);
}

function parseLeadingQuantity(input: string): {
  quantity: number | null;
  rest: string;
  warning?: string;
} {
  const trimmed = input.trim();

  // Mixed fraction: e.g. "1 1/2 cups"
  const mixedMatch = /^(\d+)\s+(\d+)\s*\/\s*(\d+)(.*)$/.exec(trimmed);
  if (mixedMatch) {
    const whole = Number(mixedMatch[1]);
    const num = Number(mixedMatch[2]);
    const den = Number(mixedMatch[3]);
    if (den > 0) {
      return {
        quantity: whole + num / den,
        rest: mixedMatch[4] ?? '',
      };
    }
  }

  // Range: e.g. "1-2 tbsp" or "100-150 g" -> take first value and attach warning
  const rangeMatch =
    /^(\d+(?:[.,]\d+)?)\s*(?:-|–|—|to|[aà])\s*(\d+(?:[.,]\d+)?)(?=\s|$|[a-zA-Zéèêà])(.*)$/i.exec(
      trimmed,
    );
  if (rangeMatch) {
    const first = Number(rangeMatch[1]!.replace(',', '.'));
    const second = Number(rangeMatch[2]!.replace(',', '.'));
    if (Number.isFinite(first) && first > 0 && Number.isFinite(second)) {
      return {
        quantity: first,
        rest: rangeMatch[3] ?? '',
        warning: 'QUANTITY_RANGE_APPROXIMATED',
      };
    }
  }

  // Simple fraction: e.g. "1/2 cup"
  const fractionMatch = /^(\d+)\s*\/\s*(\d+)(.*)$/.exec(trimmed);
  if (fractionMatch) {
    const num = Number(fractionMatch[1]);
    const den = Number(fractionMatch[2]);
    if (den > 0 && num > 0) {
      return {
        quantity: num / den,
        rest: fractionMatch[3] ?? '',
      };
    }
  }

  // Integer or decimal with dot/comma: e.g. "150g", "2,5 ml", "1.5 cup"
  const decimalMatch = /^(\d+(?:[.,]\d+)?)(.*)$/.exec(trimmed);
  if (decimalMatch) {
    const value = Number(decimalMatch[1]!.replace(',', '.'));
    if (Number.isFinite(value) && value > 0) {
      return {
        quantity: value,
        rest: decimalMatch[2] ?? '',
      };
    }
  }

  return { quantity: null, rest: trimmed };
}

function parseLeadingUnit(input: string): {
  unit: string | null;
  rest: string;
} {
  const trimmed = input.trimStart();
  for (const rule of UNIT_RULES) {
    const match = rule.pattern.exec(trimmed);
    if (match) {
      return {
        unit: rule.canonical,
        rest: trimmed.slice(match[0].length),
      };
    }
  }
  return { unit: null, rest: trimmed };
}

function cleanIngredientQuery(raw: string): string {
  let cleaned = raw.trim();
  // Remove leading punctuation separators like ":", "-", "x", "×"
  cleaned = cleaned.replace(/^[\s:,\-–—×]+/, '').trim();
  // Strip French/English quantity linkers ("de ", "d'", "d’", "of ")
  cleaned = cleaned.replace(/^(?:of\s+|de\s+|des\s+|du\s+|d['’])/i, '').trim();
  cleaned = cleaned.replace(/\s+/g, ' ');
  return cleaned;
}

/**
 * Parse multi-line free-text ingredients (FR & EN) into structured confirmation proposals.
 * Never mutates storage; every proposal requires explicit user confirmation before import.
 */
export function parseBulkIngredientLines(
  text: string,
): ParsedIngredientProposal[] {
  const lines = text.split(/\r?\n/);
  const proposals: ParsedIngredientProposal[] = [];

  for (const line of lines) {
    const rawLine = line.trim();
    if (!rawLine) continue;

    // Strip leading bullets or list numbering ("- ", "* ", "• ", "1. ", "2) ")
    const strippedBullet = rawLine
      .replace(/^(?:[-*•·▪︎–—]+|\d+[.)])\s+/, '')
      .trim();
    if (!strippedBullet) continue;

    const expanded = expandUnicodeFractions(strippedBullet);
    const warnings: string[] = [];

    const {
      quantity,
      rest: afterQty,
      warning: qtyWarning,
    } = parseLeadingQuantity(expanded);
    if (qtyWarning) warnings.push(qtyWarning);

    // Handle optional "x" multiplier after quantity (e.g. "2 x 100g poulet" -> keep quantity=2, rest="100g poulet" or clean)
    const afterMultiplier =
      quantity !== null
        ? afterQty.replace(/^\s*[x×]\s+/i, ' ').trimStart()
        : afterQty;

    let parsedUnit: string | null = null;
    let remainingText = afterMultiplier;

    if (quantity !== null) {
      const unitResult = parseLeadingUnit(afterMultiplier);
      parsedUnit = unitResult.unit;
      remainingText = unitResult.rest;
    }

    const queryText = cleanIngredientQuery(remainingText) || strippedBullet;

    let confidence: BulkIngredientProposal['confidence'];
    if (quantity !== null && parsedUnit !== null && queryText.length > 0) {
      confidence = 'HIGH';
    } else if (quantity !== null && queryText.length > 0) {
      confidence = 'MEDIUM';
    } else {
      confidence = 'LOW';
      warnings.push('MISSING_QUANTITY');
    }

    proposals.push({
      rawLine,
      parsedQuantity: quantity,
      parsedUnit,
      parsedName: queryText,
      queryText,
      confidence,
      ...(warnings.length > 0 ? { warnings } : {}),
      requiresConfirmation: true,
    });
  }

  return proposals;
}

// ---------------------------------------------------------------------------
// Web Recipe JSON-LD Parser (§74 — strictly offline, zero network scraping)
// ---------------------------------------------------------------------------

const JSON_LD_SCRIPT_RE =
  /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;

function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isRecipeType(typeValue: unknown): boolean {
  if (typeof typeValue === 'string') {
    const normalized = typeValue.trim().toLowerCase();
    return (
      normalized === 'recipe' ||
      normalized === 'schema:recipe' ||
      normalized === 'https://schema.org/recipe' ||
      normalized === 'http://schema.org/recipe'
    );
  }
  if (Array.isArray(typeValue)) {
    return typeValue.some((entry) => isRecipeType(entry));
  }
  return false;
}

function findRecipeNode(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object') return null;

  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findRecipeNode(item);
      if (found) return found;
    }
    return null;
  }

  const record = value as Record<string, unknown>;
  if (isRecipeType(record['@type'])) {
    return record;
  }

  if (record['@graph'] !== undefined) {
    const foundInGraph = findRecipeNode(record['@graph']);
    if (foundInGraph) return foundInGraph;
  }

  if (record.mainEntity !== undefined) {
    const foundInMain = findRecipeNode(record.mainEntity);
    if (foundInMain) return foundInMain;
  }

  return null;
}

function parseIsoDurationMinutes(value: unknown): number | undefined {
  if (typeof value === 'number') {
    if (Number.isFinite(value) && value >= 0) {
      return Math.round(value);
    }
    return undefined;
  }
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed);
  }

  const isoMatch =
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(trimmed);
  if (!isoMatch) return undefined;
  const days = isoMatch[1] ? Number(isoMatch[1]) : 0;
  const hours = isoMatch[2] ? Number(isoMatch[2]) : 0;
  const minutes = isoMatch[3] ? Number(isoMatch[3]) : 0;
  const seconds = isoMatch[4] ? Number(isoMatch[4]) : 0;

  if (
    isoMatch[1] === undefined &&
    isoMatch[2] === undefined &&
    isoMatch[3] === undefined &&
    isoMatch[4] === undefined
  ) {
    return undefined;
  }

  return days * 1440 + hours * 60 + minutes + Math.round(seconds / 60);
}

function parseRecipeYield(value: unknown): number {
  if (value === undefined || value === null) return 1;

  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value <= 0) {
      throw new DomainError('INVALID_RECIPE_IMPORT');
    }
    return value;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      if (typeof item === 'number' && Number.isFinite(item) && item > 0) {
        return item;
      }
      if (typeof item === 'string') {
        const match = /(\d+(?:[.,]\d+)?)/.exec(item);
        if (match) {
          const parsed = Number(match[1]!.replace(',', '.'));
          if (Number.isFinite(parsed) && parsed > 0) return parsed;
        }
      }
    }
    return 1;
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return 1;
    const match = /(-?\d+(?:[.,]\d+)?)/.exec(trimmed);
    if (!match) return 1;
    const parsed = Number(match[1]!.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      throw new DomainError('INVALID_RECIPE_IMPORT');
    }
    return parsed;
  }

  return 1;
}

function extractInstructions(value: unknown): string[] {
  if (!value) return [];
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) {
    const steps: string[] = [];
    for (const item of value) {
      if (typeof item === 'string') {
        const trimmed = item.trim();
        if (trimmed) steps.push(trimmed);
      } else if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        if (typeof record.text === 'string' && record.text.trim()) {
          steps.push(record.text.trim());
        } else if (record.itemListElement !== undefined) {
          steps.push(...extractInstructions(record.itemListElement));
        } else if (typeof record.name === 'string' && record.name.trim()) {
          steps.push(record.name.trim());
        }
      }
    }
    return steps;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.text === 'string' && record.text.trim()) {
      return [record.text.trim()];
    }
    if (record.itemListElement !== undefined) {
      return extractInstructions(record.itemListElement);
    }
  }
  return [];
}

function extractRawIngredients(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Extract and validate a `schema.org/Recipe` JSON-LD document from raw JSON or
 * HTML `<script type="application/ld+json">` blocks (supporting `@graph` and
 * single or array `@type`). Strictly offline — performs zero network requests.
 */
export function parseWebRecipeJsonLd(
  input: string,
  sourceUrl?: string,
): ParsedWebRecipeDraft {
  if (typeof input !== 'string' || !input.trim()) {
    throw new DomainError('INVALID_RECIPE_IMPORT');
  }

  let validatedSourceUrl: string | undefined;
  if (sourceUrl !== undefined && sourceUrl.trim().length > 0) {
    const trimmedUrl = sourceUrl.trim();
    if (!isValidHttpUrl(trimmedUrl)) {
      throw new DomainError('INVALID_RECIPE_IMPORT');
    }
    validatedSourceUrl = trimmedUrl;
  }

  const trimmedInput = input.trim();
  const candidateJsonStrings: string[] = [];

  if (/<script\b/i.test(trimmedInput)) {
    JSON_LD_SCRIPT_RE.lastIndex = 0;
    let match = JSON_LD_SCRIPT_RE.exec(trimmedInput);
    while (match !== null) {
      const content = match[1]?.trim();
      if (content) {
        candidateJsonStrings.push(content);
      }
      match = JSON_LD_SCRIPT_RE.exec(trimmedInput);
    }
    if (candidateJsonStrings.length === 0) {
      throw new DomainError('UNSUPPORTED_RECIPE_SCHEMA');
    }
  } else if (trimmedInput.startsWith('<')) {
    throw new DomainError('UNSUPPORTED_RECIPE_SCHEMA');
  } else {
    candidateJsonStrings.push(trimmedInput);
  }

  const parsedBlocks: unknown[] = [];
  for (const rawJson of candidateJsonStrings) {
    try {
      parsedBlocks.push(JSON.parse(rawJson));
    } catch {
      // Continue scanning other script blocks; fail below if none parsed.
    }
  }

  if (parsedBlocks.length === 0) {
    throw new DomainError('INVALID_RECIPE_IMPORT');
  }

  let recipeNode: Record<string, unknown> | null = null;
  for (const block of parsedBlocks) {
    recipeNode = findRecipeNode(block);
    if (recipeNode) break;
  }

  if (!recipeNode) {
    throw new DomainError('UNSUPPORTED_RECIPE_SCHEMA');
  }

  const rawName =
    typeof recipeNode.name === 'string' ? recipeNode.name.trim() : '';
  if (!rawName) {
    throw new DomainError('INVALID_RECIPE_IMPORT');
  }

  const description =
    typeof recipeNode.description === 'string' && recipeNode.description.trim()
      ? recipeNode.description.trim()
      : undefined;

  const totalServings = parseRecipeYield(recipeNode.recipeYield);
  const prepMinutes = parseIsoDurationMinutes(recipeNode.prepTime);
  const cookMinutes = parseIsoDurationMinutes(recipeNode.cookTime);
  const instructions = extractInstructions(recipeNode.recipeInstructions);
  const rawIngredients = extractRawIngredients(
    recipeNode.recipeIngredient ?? recipeNode.ingredients,
  );

  if (rawIngredients.length === 0) {
    throw new DomainError('INVALID_RECIPE_IMPORT');
  }

  let resolvedUrl = validatedSourceUrl;
  if (
    !resolvedUrl &&
    typeof recipeNode.url === 'string' &&
    isValidHttpUrl(recipeNode.url.trim())
  ) {
    resolvedUrl = recipeNode.url.trim();
  }

  const proposals = parseBulkIngredientLines(rawIngredients.join('\n'));

  return {
    name: rawName,
    ...(description ? { description } : {}),
    ...(resolvedUrl ? { sourceUrl: resolvedUrl } : {}),
    totalServings,
    ...(prepMinutes !== undefined ? { prepMinutes } : {}),
    ...(cookMinutes !== undefined ? { cookMinutes } : {}),
    instructions,
    rawIngredients,
    proposals,
    requiresConfirmation: true,
  };
}
