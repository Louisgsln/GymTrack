import compressedData from '../../../data/off-fr.json';
import type { CanonicalFoodItem } from '../../../types/nutrition';
import { decodeDeflatedJson } from '../../../utils/compressedData';
import {
  boundedDamerauLevenshtein,
  buildFoodQuery,
  foodMatchScore,
  indexFoodText,
  inferFrenchHouseholdServings,
  isOffFrCalorieAnomaly,
  maxFuzzyDistanceForToken,
} from './matching';
import { mapOpenFoodFactsProduct } from './openFoodFacts';

interface OffFrPayload {
  source: string;
  date: string;
  count: number;
  rowsAscii: string;
}

// Keep the ODbL extract separate. Inflate and split rows lazily on first query,
// and build the normalized text index lazily only on the first non-barcode text query.
let decodedData: OffFrPayload | undefined;
let index: string[] | undefined;
let products: string[] | undefined;

function getOffFrData(): OffFrPayload {
  decodedData ??= decodeDeflatedJson<OffFrPayload>(compressedData.d);
  return decodedData;
}

const NON_ALNUM_RE = /[^0-9a-z]+/g;

// Fast Latin-1 UTF-8 (%C3%80..%C3%BF) diacritic fold table (0x80..0xBF).
const C3_FOLD: readonly string[] = [
  'a',
  'a',
  'a',
  'a',
  'a',
  'a',
  'ae',
  'c',
  'e',
  'e',
  'e',
  'e',
  'i',
  'i',
  'i',
  'i',
  ' ',
  'n',
  'o',
  'o',
  'o',
  'o',
  'o',
  ' ',
  ' ',
  'u',
  'u',
  'u',
  'u',
  'y',
  ' ',
  ' ',
  'a',
  'a',
  'a',
  'a',
  'a',
  'a',
  'ae',
  'c',
  'e',
  'e',
  'e',
  'e',
  'i',
  'i',
  'i',
  'i',
  ' ',
  'n',
  'o',
  'o',
  'o',
  'o',
  'o',
  ' ',
  ' ',
  'u',
  'u',
  'u',
  'u',
  'y',
  ' ',
  'y',
];

function hexVal(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 70) return code - 55;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
}

function normalizeAsciiField(raw: string): string {
  if (!raw.includes('%')) {
    return raw.toLowerCase().replace(NON_ALNUM_RE, ' ').trim();
  }
  let out = '';
  let prevSpace = true;
  const len = raw.length;
  for (let i = 0; i < len; i++) {
    const c = raw.charCodeAt(i);
    if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) {
      out += raw[i]!;
      prevSpace = false;
      continue;
    }
    if (c >= 65 && c <= 90) {
      out += String.fromCharCode(c + 32);
      prevSpace = false;
      continue;
    }
    if (c === 37 /* % */) {
      if (i + 2 < len) {
        const h1 = hexVal(raw.charCodeAt(i + 1));
        const h2 = hexVal(raw.charCodeAt(i + 2));
        if (h1 >= 0 && h2 >= 0) {
          const b1 = (h1 << 4) | h2;
          if (b1 === 0x25) {
            if (!prevSpace) {
              out += ' ';
              prevSpace = true;
            }
            i += 2;
            continue;
          }
          if (b1 === 0xc3 && i + 5 < len && raw.charCodeAt(i + 3) === 37) {
            const h3 = hexVal(raw.charCodeAt(i + 4));
            const h4 = hexVal(raw.charCodeAt(i + 5));
            const b2 = h3 >= 0 && h4 >= 0 ? (h3 << 4) | h4 : -1;
            if (b2 >= 0x80 && b2 <= 0xbf) {
              const folded = C3_FOLD[b2 - 0x80]!;
              if (folded === ' ') {
                if (!prevSpace) {
                  out += ' ';
                  prevSpace = true;
                }
              } else {
                out += folded;
                prevSpace = false;
              }
              i += 5;
              continue;
            }
          }
          if (b1 === 0xc5 && i + 5 < len && raw.charCodeAt(i + 3) === 37) {
            const h3 = hexVal(raw.charCodeAt(i + 4));
            const h4 = hexVal(raw.charCodeAt(i + 5));
            const b2 = h3 >= 0 && h4 >= 0 ? (h3 << 4) | h4 : -1;
            if (b2 === 0x92 || b2 === 0x93) {
              out += 'oe';
              prevSpace = false;
              i += 5;
              continue;
            }
          }
          if (b1 === 0xc2 && i + 5 < len && raw.charCodeAt(i + 3) === 37) {
            if (!prevSpace) {
              out += ' ';
              prevSpace = true;
            }
            i += 5;
            continue;
          }
        }
      }
      // Fallback for rare non-Latin-1 percent-encoded UTF-8 sequences.
      return decodeURIComponent(raw)
        .toLowerCase()
        .replace(/œ/g, 'oe')
        .replace(/æ/g, 'ae')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(NON_ALNUM_RE, ' ')
        .trim();
    }
    if (!prevSpace) {
      out += ' ';
      prevSpace = true;
    }
  }
  return prevSpace && out.length > 0 ? out.slice(0, -1) : out;
}

function buildKeyForRow(row: string): string {
  const p0 = row.indexOf('|');
  const p1 = row.indexOf('|', p0 + 1);
  const p2 = row.indexOf('|', p1 + 1);
  const name = normalizeAsciiField(row.slice(p0 + 1, p1));
  const brand = normalizeAsciiField(row.slice(p1 + 1, p2));
  return ' ' + name + ' | ' + brand + ' ';
}

function getProducts(): string[] {
  // Only decode accents and literal percent signs of the selected rows.
  products ??= getOffFrData().rowsAscii.split('\n');
  return products;
}

function getIndex(): string[] {
  if (index) return index;
  const rows = getProducts();
  const built = new Array<string>(rows.length);
  for (let i = 0; i < rows.length; i++) {
    built[i] = buildKeyForRow(rows[i]!);
  }
  index = built;
  return built;
}

function productAt(
  row: string,
  query: string,
  isBarcodeLookup: boolean,
): CanonicalFoodItem | null {
  const [
    code,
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
    getOffFrData().date + 'T00:00:00.000Z',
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
  const p0 = row.indexOf('|');
  const p1 = row.indexOf('|', p0 + 1);
  const p2 = row.indexOf('|', p1 + 1);
  const barcode = row.slice(0, p0);
  const brands = row.slice(p1 + 1, p2);
  const split = key.indexOf(' | ');
  const name = key.slice(1, split);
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
      brand: key.slice(split + 3, key.length - 1),
      primary: key,
      secondary: '',
      category: '',
      aliases: [],
    },
    request,
  );
}

interface FuzzyTokenSpec {
  token: string;
  prefix: string;
  maxDist: number;
  minLen: number;
  maxLen: number;
  t0: number;
  t1: number;
}

/**
 * Scan words in `key` without allocating a split array, skipping Levenshtein
 * whenever a word's length cannot match `token.length ± maxDist` or fails the
 * first-character anchor check.
 */
function hasFuzzyWordMatch(key: string, spec: FuzzyTokenSpec): boolean {
  const { token, maxDist, minLen, maxLen, t0, t1 } = spec;
  const end = key.length - 1;
  let ws = 1; // key always starts and ends with ' '
  while (ws < end) {
    let we = key.indexOf(' ', ws);
    if (we === -1 || we > end) we = end;
    const rawLen = we - ws;
    if (rawLen >= minLen && rawLen <= maxLen) {
      // Match singularizeToken behavior: strip trailing 's' (115) when len >= 5.
      const effEnd =
        rawLen >= 5 && key.charCodeAt(we - 1) === 115 ? we - 1 : we;
      const wLen = effEnd - ws;
      if (wLen >= 4 && Math.abs(wLen - token.length) <= maxDist) {
        const w0 = key.charCodeAt(ws);
        const w1 = wLen > 1 ? key.charCodeAt(ws + 1) : -1;
        if (t0 === w0 || t0 === w1 || t1 === w0) {
          const word = key.slice(ws, effEnd);
          if (boundedDamerauLevenshtein(token, word, maxDist) <= maxDist) {
            return true;
          }
        }
      }
    }
    ws = we + 1;
  }
  return false;
}

export function searchFrProducts(
  query: string,
  limit: number,
): CanonicalFoodItem[] {
  const request = buildFoodQuery(query);
  const { tokens, digits } = request;
  if ((!tokens.length && !digits) || limit <= 0) return [];
  const rows = getProducts();
  const ranked: { position: number; score: number }[] = [];
  const isBarcodeLookup = Boolean(digits);

  if (digits) {
    // Barcode queries scan row prefixes directly without building the text index.
    const dLen = digits.length;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      if (!row.startsWith(digits)) continue;
      const p0 = row.indexOf('|');
      if (p0 === dLen) {
        ranked.push({ position: i, score: 2600 });
        if (limit === 1) break;
      } else if (dLen >= 4) {
        ranked.push({ position: i, score: 1900 });
      } else {
        const score = scoreIndexEntry(buildKeyForRow(row), row, request);
        if (score > 0) ranked.push({ position: i, score });
      }
    }
  } else {
    const keys = getIndex();
    const prefixes = tokens.map((token) => ' ' + token);
    // Filter on the compact normalized index first. Avoid parsing nutrients for
    // candidates outside the window. Ties keep the export's popularity order.
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i]!;
      let allMatch = true;
      for (let t = 0; t < prefixes.length; t++) {
        if (!key.includes(prefixes[t]!)) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
      const score = scoreIndexEntry(key, rows[i]!, request);
      if (score > 0) ranked.push({ position: i, score });
    }

    // Fuzzy fallback pass (Levenshtein 1–2 chars) only when exact/prefix search finds nothing.
    if (
      ranked.length === 0 &&
      tokens.some((token) => maxFuzzyDistanceForToken(token) > 0)
    ) {
      const exactPrefixes: string[] = [];
      const fuzzySpecs: FuzzyTokenSpec[] = [];
      for (let t = 0; t < tokens.length; t++) {
        const token = tokens[t]!;
        const prefix = prefixes[t]!;
        const maxDist = maxFuzzyDistanceForToken(token);
        if (maxDist === 0) {
          exactPrefixes.push(prefix);
        } else {
          fuzzySpecs.push({
            token,
            prefix,
            maxDist,
            minLen: Math.max(4, token.length - maxDist),
            maxLen: token.length + maxDist + 1,
            t0: token.charCodeAt(0),
            t1: token.length > 1 ? token.charCodeAt(1) : -1,
          });
        }
      }

      const strongCap = Math.max(limit * 4, 60);
      const totalCap = Math.max(limit * 8, 160);
      let strongCount = 0;

      for (let i = 0; i < keys.length; i++) {
        const key = keys[i]!;
        let candidateOk = true;
        for (let e = 0; e < exactPrefixes.length; e++) {
          if (!key.includes(exactPrefixes[e]!)) {
            candidateOk = false;
            break;
          }
        }
        if (!candidateOk) continue;

        for (let f = 0; f < fuzzySpecs.length; f++) {
          const spec = fuzzySpecs[f]!;
          if (key.includes(spec.prefix)) continue;
          if (!hasFuzzyWordMatch(key, spec)) {
            candidateOk = false;
            break;
          }
        }
        if (!candidateOk) continue;

        const score = scoreIndexEntry(key, rows[i]!, request);
        if (score > 0) {
          ranked.push({ position: i, score });
          if (score >= 650) strongCount++;
          if (strongCount >= strongCap || ranked.length >= totalCap) break;
        }
      }
    }
  }

  ranked.sort((a, b) => b.score - a.score);
  const matches: CanonicalFoodItem[] = [];
  for (const { position } of ranked) {
    const product = productAt(
      rows[position]!,
      request.text || query,
      isBarcodeLookup,
    );
    if (product) matches.push(product);
    if (matches.length >= limit) break;
  }
  return matches;
}
