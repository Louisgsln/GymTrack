import { normalizeFoodSearchText } from './types';

/** Everyday foods with handy portion sizes take precedence over similar variants. */
export const STARTER_BONUS = 185;

export interface FoodTextIndex {
  name: string;
  brand: string;
  barcode: string;
  aliases: string[];
  primary: string;
  secondary: string;
  category: string;
}

export interface FoodQuery {
  text: string;
  tokens: string[];
  digits: string;
}

// NFD strips accents but doesn't expand the French ligatures in œuf or bœuf.
function normalize(text: string): string {
  return normalizeFoodSearchText(text).replace(/œ/g, 'oe').replace(/æ/g, 'ae');
}

const CONNECTORS = new Set([
  'a',
  'au',
  'aux',
  'd',
  'de',
  'des',
  'du',
  'l',
  'la',
  'le',
  'les',
]);

export function buildFoodQuery(input: string): FoodQuery {
  const text = normalize(input);
  const words = text.split(' ').filter(Boolean);
  const terms = words.filter((word) => !CONNECTORS.has(word));
  // Keep the original text for exact matches. Only relax the word search.
  const tokens = (terms.length ? terms : words).map((word) =>
    word.length >= 5 && word.endsWith('s') ? word.slice(0, -1) : word,
  );
  return {
    text,
    tokens,
    digits: /^[0-9 ]+$/.test(text) ? text.replaceAll(' ', '') : '',
  };
}

/** Reusable, pre-normalized fields for the bundled catalog and the SQLite shortlist. */
export function indexFoodText(food: {
  name: string;
  brand?: string | null;
  barcode?: string | null;
  aliases?: readonly string[];
  category?: string | null;
}): FoodTextIndex {
  const name = normalize(food.name);
  const brand = food.brand ? normalize(food.brand) : '';
  const aliases = food.aliases?.map(normalize) ?? [];
  return {
    name,
    brand,
    barcode: food.barcode?.replace(/[\s-]+/g, '') ?? '',
    aliases,
    // Spaces delimit words, so a word prefix is cheaper than splitting on every keystroke.
    primary: ` ${name} ${brand} `,
    secondary: ` ${aliases.join(' ')} `,
    category: food.category ? normalize(food.category) : '',
  };
}

/** Zero means no local match. Word order and name/brand field order are immaterial. */
export function foodMatchScore(index: FoodTextIndex, query: FoodQuery): number {
  const { text, tokens, digits } = query;
  if (!text) return 100;
  if (digits && index.barcode === digits) return 2600;
  if (index.name === text) return 2300;
  // Keep the generic food (e.g. Skyr nature) visible among many exact brand hits.
  if (index.aliases.includes(text)) return index.brand ? 2050 : 2150;
  if (index.brand === text) return 2000;
  if (digits && digits.length >= 4 && index.barcode.startsWith(digits))
    return 1900;

  let score = 1450;
  let exactWords = 0;
  for (const token of tokens) {
    const prefix = ' ' + token;
    if (index.primary.includes(prefix)) {
      if (index.primary.includes(prefix + ' ')) exactWords++;
    } else if (index.secondary.includes(prefix)) {
      score = Math.min(score, 1000);
    } else if (
      token.length >= 3 &&
      (index.primary.includes(token) || index.secondary.includes(token))
    ) {
      score = Math.min(score, 550);
    } else if (token.length >= 3 && index.category.includes(token)) {
      score = Math.min(score, 250);
    } else {
      return 0;
    }
  }
  if (
    index.brand &&
    (`${index.name} ${index.brand}` === text ||
      `${index.brand} ${index.name}` === text)
  )
    return 2250;
  if (index.name.startsWith(text)) score += 150;
  else if (index.brand.startsWith(text)) score += 120;
  // Prefer a short everyday food over a long recipe containing the same word.
  return (
    score +
    Math.round((100 * exactWords) / tokens.length) -
    Math.min(index.name.length, 100)
  );
}
