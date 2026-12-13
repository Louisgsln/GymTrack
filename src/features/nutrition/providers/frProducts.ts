import data from '../../../data/off-fr.json';
import type { CanonicalFoodItem } from '../../../types/nutrition';
import { buildFoodQuery, foodMatchScore, indexFoodText } from './matching';
import { mapOpenFoodFactsProduct } from './openFoodFacts';

// Keep the ODbL extract separate. Only split it on the first French query,
// then hydrate the matching page, not thousands of complete food objects.
let index: string[] | undefined;
let products: string[] | undefined;

function productAt(key: string, row: string, query: string) {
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
  return mapOpenFoodFactsProduct(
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
}

export function searchFrProducts(
  query: string,
  limit: number,
): CanonicalFoodItem[] {
  const request = buildFoodQuery(query);
  const { tokens, digits } = request;
  if (!tokens.length || limit <= 0) return [];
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
    const split = key.indexOf(' | ');
    const end = key.lastIndexOf(' ');
    const name = key.slice(1, split);
    const barcode = key.slice(end + 1);
    const brands = products[i]!.split('|', 2)[1]!;
    let score;
    if (brands.includes(',')) {
      const [brand, ...aliases] = decodeURIComponent(brands).split(',');
      score = foodMatchScore(
        indexFoodText({ barcode, name, brand, aliases }),
        request,
      );
    } else {
      // A single brand needs no further normalization in the hot path.
      score = foodMatchScore(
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
    ranked.push({ position: i, score });
  }
  ranked.sort((a, b) => b.score - a.score);
  const matches: CanonicalFoodItem[] = [];
  for (const { position } of ranked) {
    const product = productAt(index[position]!, products[position]!, query);
    if (product) matches.push(product);
    if (matches.length >= limit) break;
  }
  return matches;
}
