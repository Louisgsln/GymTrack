import data from '../../../data/off-fr.json';
import type { CanonicalFoodItem } from '../../../types/nutrition';
import {
  bestWordFuzzyDistance,
  buildFoodQuery,
  foodMatchScore,
  indexFoodText,
  inferFrenchHouseholdServings,
  isOffFrCalorieAnomaly,
  maxFuzzyDistanceForToken,
} from './matching';
import { mapOpenFoodFactsProduct } from './openFoodFacts';

// Keep the ODbL extract separate. Only split it on the first French query,
// then hydrate the matching page, not thousands of complete food objects.
let index: string[] | undefined;
let products: string[] | undefined;

function productAt(
  key: string,
  row: string,
  query: string,
  isBarcodeLookup: boolean,
): CanonicalFoodItem | null {
  const code = key.slice(key.lastIndexOf(' ') + 1);
  const [
    name,
    brands,
    unit,
    allergens,
    kcal,
    protein,
    carbs,
    fat,
    fiber,
    sugars,
    saturated,
    salt,
  ] = decodeURIComponent(row).split('|');
  const product = mapOpenFoodFactsProduct(
    {
      code,
      product_name_fr: name,
      brands,
      serving_quantity_unit: unit,
      countries: ['france'],
      allergens: allergens?.split(','),
      nutriments: {
        'energy-kcal_100g': kcal,
        proteins_100g: protein,
        carbohydrates_100g: carbs,
        fat_100g: fat,
        fiber_100g: fiber || undefined,
        sugars_100g: sugars || undefined,
        'saturated-fat_100g': saturated || undefined,
        salt_100g: salt || undefined,
      },
    },
    data.date + 'T00:00:00.000Z',
    query,
  );
  if (!product) return null;

  // Filter out blatantly mislabeled or physically impossible OFF-FR calorie values during text search.
  if (
    !isBarcodeLookup &&
    isOffFrCalorieAnomaly(product.name, product.nutrients.energy_kcal?.value)
  ) {
    return null;
  }

  // Inject practical French household portions when the compact OFF-FR row only provides 100 g / 100 ml.
  if (product.servings.length === 1) {
    const household = inferFrenchHouseholdServings({
      name: product.name,
      category: product.category,
      baseUnit: product.baseUnit,
    });
    if (household.length > 0) {
      const base = product.servings[0]!;
      return {
        ...product,
        servings: [
          { ...base, isDefault: false },
          ...household.map((serving, idx) => ({
            ...serving,
            ...(idx === 0 ? { isDefault: true } : {}),
          })),
        ],
      };
    }
  }

  return product;
}

function scoreIndexEntry(
  key: string,
  row: string,
  request: ReturnType<typeof buildFoodQuery>,
): number {
  const split = key.indexOf(' | ');
  const end = key.lastIndexOf(' ');
  const name = key.slice(1, split);
  const barcode = key.slice(end + 1);
  const brands = row.split('|', 2)[1]!;
  if (brands.includes(',')) {
    const [brand, ...aliases] = decodeURIComponent(brands).split(',');
    return foodMatchScore(
      indexFoodText({ barcode, name, brand, aliases }),
      request,
    );
  }
  // A single brand needs no further normalization in the hot path.
  return foodMatchScore(
    {
      name,
      barcode,
      brand: key.slice(split + 3, end),
      primary: key.slice(0, end + 1),
      secondary: '',
      category: '',
      aliases: [],
    },
    request,
  );
}

export function searchFrProducts(
  query: string,
  limit: number,
): CanonicalFoodItem[] {
  const request = buildFoodQuery(query);
  const { tokens, digits } = request;
  if ((!tokens.length && !digits) || limit <= 0) return [];
  const prefixes = tokens.map((token) => ' ' + token);
  index ??= data.index.split('\n');
  // Only decode the accents and literal percent signs of the selected rows.
  products ??= data.rowsAscii.split('\n');
  const ranked: { position: number; score: number }[] = [];
  // Filter on the compact index first. Avoid parsing nutrients for candidates
  // outside the window. Ties keep the export's popularity order.
  for (let i = 0; i < index.length; i++) {
    const key = index[i]!;
    if (
      digits
        ? !key.slice(key.lastIndexOf(' ') + 1).startsWith(digits)
        : !prefixes.every((prefix) => key.includes(prefix))
    )
      continue;
    const score = scoreIndexEntry(key, products[i]!, request);
    if (score > 0) ranked.push({ position: i, score });
  }

  // Fuzzy fallback pass (Levenshtein 1–2 chars) only when exact/prefix search finds nothing.
  if (
    !digits &&
    ranked.length === 0 &&
    tokens.some((token) => maxFuzzyDistanceForToken(token) > 0)
  ) {
    for (let i = 0; i < index.length; i++) {
      const key = index[i]!;
      const end = key.lastIndexOf(' ');
      const searchable = key.slice(0, end + 1);
      let candidateOk = true;
      let words: string[] | null = null;
      for (let t = 0; t < tokens.length; t++) {
        if (searchable.includes(prefixes[t]!)) continue;
        const token = tokens[t]!;
        if (maxFuzzyDistanceForToken(token) === 0) {
          candidateOk = false;
          break;
        }
        if (words === null) {
          words = searchable.split(' ').filter((w) => w.length >= 4);
        }
        if (bestWordFuzzyDistance(words, token) === 0) {
          candidateOk = false;
          break;
        }
      }
      if (!candidateOk) continue;
      const score = scoreIndexEntry(key, products[i]!, request);
      if (score > 0) ranked.push({ position: i, score });
    }
  }

  ranked.sort((a, b) => b.score - a.score);
  const matches: CanonicalFoodItem[] = [];
  const isBarcodeLookup = Boolean(digits);
  for (const { position } of ranked) {
    const product = productAt(
      index[position]!,
      products[position]!,
      request.text || query,
      isBarcodeLookup,
    );
    if (product) matches.push(product);
    if (matches.length >= limit) break;
  }
  return matches;
}
