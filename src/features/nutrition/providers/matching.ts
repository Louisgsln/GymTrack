import type { FoodBaseUnit, FoodServingOption } from '../../../types/nutrition';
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
  primaryWords?: string[];
  secondaryWords?: string[];
  servingUnits?: string[];
}

export interface ParsedQuantityPrefix {
  quantity: number;
  unit?: string;
  foodText: string;
}

export interface FoodQuery {
  text: string;
  tokens: string[];
  digits: string;
  parsedQuantity?: number;
  parsedUnit?: string;
  rawText?: string;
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

const LEADING_NUMBER_WORDS: Readonly<Record<string, number>> = {
  un: 1,
  une: 1,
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

const MULTI_WORD_PREFIX_UNITS: readonly (readonly [RegExp, string])[] = [
  [/^cuill[èe]res?\s+[àa]\s+soupe(?=$|\s)/i, 'tbsp'],
  [/^c\.?\s*[àa]\s*s\.?(?=$|\s)/i, 'tbsp'],
  [/^cuill[èe]res?\s+[àa]\s+caf[ée](?=$|\s)/i, 'tsp'],
  [/^c\.?\s*[àa]\s*c\.?(?=$|\s)/i, 'tsp'],
];

const SINGLE_WORD_PREFIX_UNITS: Readonly<Record<string, string>> = {
  g: 'g',
  gr: 'g',
  gramme: 'g',
  grammes: 'g',
  gram: 'g',
  grams: 'g',
  kg: 'kg',
  kilo: 'kg',
  kilos: 'kg',
  ml: 'ml',
  millilitre: 'ml',
  millilitres: 'ml',
  cl: 'cl',
  dl: 'dl',
  l: 'l',
  litre: 'l',
  litres: 'l',
  tranche: 'slice',
  tranches: 'slice',
  slice: 'slice',
  slices: 'slice',
  pot: 'pot',
  pots: 'pot',
  bol: 'bowl',
  bols: 'bowl',
  bowl: 'bowl',
  bowls: 'bowl',
  verre: 'cup',
  verres: 'cup',
  glass: 'cup',
  glasses: 'cup',
  tasse: 'cup',
  tasses: 'cup',
  cup: 'cup',
  cups: 'cup',
  cas: 'tbsp',
  cs: 'tbsp',
  tbsp: 'tbsp',
  cac: 'tsp',
  cc: 'tsp',
  tsp: 'tsp',
  portion: 'serving',
  portions: 'serving',
  serving: 'serving',
  servings: 'serving',
  dose: 'serving',
  doses: 'serving',
  scoop: 'serving',
  scoops: 'serving',
  boite: 'package',
  boites: 'package',
  gourde: 'serving',
  gourdes: 'serving',
  sachet: 'package',
  sachets: 'package',
  piece: 'piece',
  pieces: 'piece',
  filet: 'piece',
  filets: 'piece',
  pave: 'piece',
  paves: 'piece',
  poignee: 'serving',
  poignees: 'serving',
  carre: 'serving',
  carres: 'serving',
};

const PREPOSITION_RE =
  /^(?:de\s+la\s+|de\s+l['’]\s*|du\s+|des\s+|de\s+|d['’]\s*|of\s+)/i;

function parsePrefixNumber(raw: string): number | null {
  const cleaned = raw.trim().toLowerCase().replace(',', '.');
  if (!cleaned) return null;
  const frac = /^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/.exec(cleaned);
  if (frac) {
    const num = Number(frac[1]);
    const den = Number(frac[2]);
    if (Number.isFinite(num) && Number.isFinite(den) && num > 0 && den > 0) {
      return num / den;
    }
    return null;
  }
  const word = LEADING_NUMBER_WORDS[cleaned];
  if (word !== undefined) return word;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

/**
 * Parse a leading quantity and optional French/English household or metric unit
 * from a search query (e.g. "1 yaourt", "2 tranches pain complet", "1 pot skyr",
 * "1 cuillère à soupe huile"). Never strips barcodes or percentages ("0%", "5%").
 */
export function parseQuantityPrefix(
  input: string,
): ParsedQuantityPrefix | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  // Never strip pure barcode digits.
  if (/^[0-9\s-]+$/.test(trimmed)) return null;

  const numMatch =
    /^(\d+(?:[.,]\d+)?(?:\s*\/\s*\d+)?|un|une|one|demi|demie|half|deux|two|trois|three|quatre|four|cinq|five|six|sept|seven|huit|eight|neuf|nine|dix|ten)(?=$|\s|[a-zA-Zéèêëàâäîïôöùûüç%])(.*)$/i.exec(
      trimmed,
    );
  if (!numMatch) return null;
  const rawNum = numMatch[1]!;
  const afterNum = numMatch[2] ?? '';

  // Do not treat percentages ("0% yaourt", "5% MG", "70% chocolat") as quantities.
  if (/^\s*%/.test(afterNum)) return null;

  // Number words must be followed by whitespace (not inside a word like "orange" or "unique").
  if (/^[a-z]/i.test(rawNum) && afterNum.length > 0 && !/^\s/.test(afterNum)) {
    return null;
  }

  const quantity = parsePrefixNumber(rawNum);
  if (quantity === null) return null;

  const rest = afterNum.trim();
  if (!rest) return null;

  // 1. Multi-word French units ("cuillère à soupe", "c. à s.", "cuillère à café", "c. à c.")
  for (const [pattern, canonical] of MULTI_WORD_PREFIX_UNITS) {
    const mw = pattern.exec(rest);
    if (mw) {
      const foodText = rest
        .slice(mw[0].length)
        .trim()
        .replace(PREPOSITION_RE, '')
        .trim();
      return { quantity, unit: canonical, foodText };
    }
  }

  // 2. Single-word unit token ("tranches", "pot", "verre", "g", "ml", "c.a.s", etc.)
  // When compact (e.g. "150g poulet" or "200ml lait"), only accept metric/short unit tokens.
  const isCompact = afterNum.length > 0 && !/^\s/.test(afterNum);
  const tokenMatch = /^([a-zA-Zéèêëàâäîïôöùûüç.]+)(?=$|\s)(.*)$/.exec(rest);
  if (tokenMatch) {
    const rawUnit = normalize(tokenMatch[1]!).replace(/\./g, '');
    const canonical = SINGLE_WORD_PREFIX_UNITS[rawUnit];
    const compactAllowed =
      !isCompact ||
      rawUnit === 'g' ||
      rawUnit === 'gr' ||
      rawUnit === 'kg' ||
      rawUnit === 'ml' ||
      rawUnit === 'cl' ||
      rawUnit === 'dl' ||
      rawUnit === 'l';
    if (canonical && compactAllowed) {
      const foodText = (tokenMatch[2] ?? '')
        .trim()
        .replace(PREPOSITION_RE, '')
        .trim();
      return { quantity, unit: canonical, foodText };
    }
  }

  // If digits were immediately glued to letters that aren't a unit (e.g. "100%"), do not strip.
  if (isCompact) return null;

  // 3. Bare quantity + food name (e.g. "1 yaourt", "2 oeufs", "1/2 avocat")
  const foodText = rest.replace(PREPOSITION_RE, '').trim();
  if (!foodText) return null;
  return { quantity, foodText };
}

function singularizeToken(word: string): string {
  return word.length >= 5 && word.endsWith('s') ? word.slice(0, -1) : word;
}

export function buildFoodQuery(input: string): FoodQuery {
  const rawText = normalize(input);
  const digits = /^[0-9 ]+$/.test(rawText) ? rawText.replaceAll(' ', '') : '';
  const parsed = digits ? null : parseQuantityPrefix(input);

  const effectiveSource =
    parsed && parsed.foodText ? parsed.foodText : parsed ? '' : input;
  const text = parsed
    ? parsed.foodText
      ? normalize(parsed.foodText)
      : rawText
    : rawText;

  if (parsed && !parsed.foodText) {
    return {
      text,
      tokens: [],
      digits: '',
      parsedQuantity: parsed.quantity,
      ...(parsed.unit ? { parsedUnit: parsed.unit } : {}),
      rawText,
    };
  }

  const words = normalize(effectiveSource).split(' ').filter(Boolean);
  const terms = words.filter((word) => !CONNECTORS.has(word));
  // Keep the original text for exact matches. Only relax the word search.
  const tokens = (terms.length ? terms : words).map(singularizeToken);
  return {
    text,
    tokens,
    digits,
    ...(parsed
      ? {
          parsedQuantity: parsed.quantity,
          ...(parsed.unit ? { parsedUnit: parsed.unit } : {}),
          rawText,
        }
      : {}),
  };
}

function extractWords(text: string): string[] {
  if (!text) return [];
  const raw = text.split(' ').filter(Boolean);
  const out: string[] = [];
  for (const w of raw) {
    if (w.length >= 3) out.push(w);
  }
  return out;
}

function extractServingUnits(
  servings?: readonly { unit: string; label?: string }[],
): string[] {
  if (!servings?.length) return [];
  const units = new Set<string>();
  for (const s of servings) {
    if (s.unit) units.add(s.unit.toLowerCase());
    if (s.label) {
      const norm = normalize(s.label);
      if (/\bpot\b/.test(norm)) units.add('pot');
      if (/\bbol\b/.test(norm)) units.add('bowl');
      if (/\btranche\b/.test(norm)) units.add('slice');
      if (/\bverre\b|\btasse\b/.test(norm)) units.add('cup');
      if (/\bcuillere a soupe\b|\bc a s\b/.test(norm)) units.add('tbsp');
      if (/\bcuillere a cafe\b|\bc a c\b/.test(norm)) units.add('tsp');
    }
  }
  return [...units];
}

let dlPrevPrev = new Int32Array(64);
let dlPrev = new Int32Array(64);
let dlCurr = new Int32Array(64);

function ensureDlBuffers(size: number): void {
  if (dlPrev.length >= size) return;
  let nextSize = dlPrev.length;
  while (nextSize < size) nextSize *= 2;
  dlPrevPrev = new Int32Array(nextSize);
  dlPrev = new Int32Array(nextSize);
  dlCurr = new Int32Array(nextSize);
}

/**
 * Bounded Optimal String Alignment (Damerau-Levenshtein) distance with early abort.
 * Returns `maxDist + 1` as soon as the minimum possible distance exceeds `maxDist`.
 */
export function boundedDamerauLevenshtein(
  a: string,
  b: string,
  maxDist: number,
): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  if (la === 0) return lb <= maxDist ? lb : maxDist + 1;
  if (lb === 0) return la <= maxDist ? la : maxDist + 1;

  ensureDlBuffers(lb + 1);
  let prevPrev = dlPrevPrev;
  let prev = dlPrev;
  let curr = dlCurr;
  for (let j = 0; j <= lb; j++) {
    prevPrev[j] = 0;
    prev[j] = j;
  }

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = prev[j]! + 1;
      const ins = curr[j - 1]! + 1;
      const sub = prev[j - 1]! + cost;
      if (ins < val) val = ins;
      if (sub < val) val = sub;
      if (
        i > 1 &&
        j > 1 &&
        ca === b.charCodeAt(j - 2) &&
        a.charCodeAt(i - 2) === cb
      ) {
        const trans = prevPrev[j - 2]! + 1;
        if (trans < val) val = trans;
      }
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prevPrev;
    prevPrev = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[lb]!;
}

/** Maximum tolerated typo edit distance for a search token. */
export function maxFuzzyDistanceForToken(token: string): number {
  if (token.length < 4) return 0;
  if (token.length <= 5) return 1;
  return 2;
}

/** Fast check whether `token` fuzzy-matches any word in `words`. Returns best edit distance or 0 (no match). */
export function bestWordFuzzyDistance(
  words: readonly string[],
  token: string,
): number {
  const maxDist = maxFuzzyDistanceForToken(token);
  if (maxDist === 0 || words.length === 0) return 0;
  const tLen = token.length;
  const t0 = token.charCodeAt(0);
  const t1 = tLen > 1 ? token.charCodeAt(1) : -1;
  let best = maxDist + 1;

  for (let i = 0; i < words.length; i++) {
    const rawWord = words[i]!;
    const word = singularizeToken(rawWord);
    const wLen = word.length;
    if (wLen < 4) continue;
    const allowed = best - 1;
    if (Math.abs(wLen - tLen) > allowed) continue;
    // Anchor first character (or transposition of first two characters) to avoid noisy false positives.
    const w0 = word.charCodeAt(0);
    const w1 = wLen > 1 ? word.charCodeAt(1) : -1;
    if (t0 !== w0 && t0 !== w1 && t1 !== w0) continue;
    const dist = boundedDamerauLevenshtein(token, word, allowed);
    if (dist <= allowed) {
      best = dist;
      if (best === 1) return 1;
    }
  }

  return best <= maxDist ? best : 0;
}

/** Reusable, pre-normalized fields for the bundled catalog and the SQLite shortlist. */
export function indexFoodText(food: {
  name: string;
  brand?: string | null;
  barcode?: string | null;
  aliases?: readonly string[];
  category?: string | null;
  servings?: readonly { unit: string; label?: string }[];
}): FoodTextIndex {
  const name = normalize(food.name);
  const brand = food.brand ? normalize(food.brand) : '';
  const aliases = food.aliases?.map(normalize) ?? [];
  const primary = ` ${name} ${brand} `;
  const secondary = ` ${aliases.join(' ')} `;
  return {
    name,
    brand,
    barcode: food.barcode?.replace(/[\s-]+/g, '') ?? '',
    aliases,
    // Spaces delimit words, so a word prefix is cheaper than splitting on every keystroke.
    primary,
    secondary,
    category: food.category ? normalize(food.category) : '',
    primaryWords: extractWords(primary),
    secondaryWords: extractWords(secondary),
    servingUnits: extractServingUnits(food.servings),
  };
}

const FOOD_TEXT_INDEX_CACHE_MAX = 4096;
const foodTextIndexCache = new Map<string, FoodTextIndex>();

/**
 * Memoized `FoodTextIndex` keyed by food ID & core text metadata so repeated
 * searches and recipe ingredient matching do not re-normalize the same items.
 */
export function getCachedFoodTextIndex(food: {
  id?: string;
  updatedAt?: string;
  name: string;
  brand?: string | null;
  barcode?: string | null;
  aliases?: readonly string[];
  category?: string | null;
  servings?: readonly { unit: string; label?: string }[];
}): FoodTextIndex {
  const key = food.id
    ? `${food.id}\0${food.updatedAt ?? ''}\0${food.name}\0${food.brand ?? ''}\0${food.barcode ?? ''}`
    : null;
  if (key) {
    const cached = foodTextIndexCache.get(key);
    if (cached) return cached;
  }
  const indexed = indexFoodText(food);
  if (key) {
    if (foodTextIndexCache.size >= FOOD_TEXT_INDEX_CACHE_MAX) {
      const oldestKey = foodTextIndexCache.keys().next().value;
      if (oldestKey !== undefined) foodTextIndexCache.delete(oldestKey);
    }
    foodTextIndexCache.set(key, indexed);
  }
  return indexed;
}

/** Zero means no local match. Word order and name/brand field order are immaterial. */
export function foodMatchScore(index: FoodTextIndex, query: FoodQuery): number {
  const { text, tokens, digits, parsedUnit } = query;
  if (!text) return 100;
  if (digits && index.barcode === digits) return 2600;
  if (index.name === text) return 2300;
  // Keep the generic food (e.g. Skyr nature) visible among many exact brand hits.
  if (index.aliases.includes(text)) return index.brand ? 2050 : 2150;
  if (index.brand === text) return 2000;
  if (digits && digits.length >= 4 && index.barcode.startsWith(digits))
    return 1900;

  // Unit-only query (e.g. "1 cuillère à soupe"): surface foods with a matching serving unit.
  if (tokens.length === 0) {
    if (parsedUnit && index.servingUnits?.includes(parsedUnit)) {
      return 600 - Math.min(index.name.length, 100);
    }
    return 0;
  }

  let score = 1450;
  let exactWords = 0;
  let usedFuzzy = false;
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
      const pWords = index.primaryWords ?? extractWords(index.primary);
      const pDist = bestWordFuzzyDistance(pWords, token);
      if (pDist > 0) {
        usedFuzzy = true;
        score = Math.min(score, pDist === 1 ? 700 : 450);
      } else {
        const sWords = index.secondaryWords ?? extractWords(index.secondary);
        const sDist = bestWordFuzzyDistance(sWords, token);
        if (sDist > 0) {
          usedFuzzy = true;
          score = Math.min(score, sDist === 1 ? 500 : 350);
        } else {
          return 0;
        }
      }
    }
  }
  if (
    !usedFuzzy &&
    index.brand &&
    (`${index.name} ${index.brand}` === text ||
      `${index.brand} ${index.name}` === text)
  )
    return 2250;
  if (!usedFuzzy && index.name.startsWith(text)) score += 150;
  else if (!usedFuzzy && index.brand.startsWith(text)) score += 120;
  if (parsedUnit && index.servingUnits?.includes(parsedUnit)) score += 80;
  // Prefer a short everyday food over a long recipe containing the same word.
  return (
    score +
    Math.round((100 * exactWords) / tokens.length) -
    Math.min(index.name.length, 100)
  );
}

/**
 * Infer practical French household serving options for unportioned Ciqual / OFF-FR foods
 * (yaourt 125 g, skyr 150 g, tranche de pain 35 g, œuf 50 g, verre 250 ml, c. à s. 15 g).
 */
export function inferFrenchHouseholdServings(params: {
  name: string;
  category?: string | null;
  baseUnit: FoodBaseUnit;
}): FoodServingOption[] {
  const { baseUnit } = params;
  const normName = normalize(params.name);
  const normCat = params.category ? normalize(params.category) : '';
  const combined = `${normName} ${normCat}`.trim();
  if (!combined) return [];

  const massOrVol = (amount: number) =>
    baseUnit === 'ml' ? { mlVolume: amount } : { gramWeight: amount };

  // 1. Skyr (150 g)
  if (/\bskyr\b/.test(normName)) {
    return [
      {
        id: 'household-skyr-pot',
        label: '1 pot (150 g)',
        unit: 'serving',
        amount: 1,
        ...massOrVol(150),
      },
    ];
  }

  // 2. Petit-suisse (60 g)
  if (/\bpetit\s+suisse\b/.test(normName)) {
    return [
      {
        id: 'household-petit-suisse',
        label: '1 pot (60 g)',
        unit: 'serving',
        amount: 1,
        ...massOrVol(60),
      },
    ];
  }

  // 3. Yaourt / yoghourt (125 g)
  if (
    /\b(yaourt|yoghourt|yogurt|yaourts|yoghourts)\b/.test(normName) &&
    !/\b(a boire|boisson|glace|gateau|biscuit|sauce)\b/.test(normName)
  ) {
    return [
      {
        id: 'household-yaourt-pot',
        label: '1 pot (125 g)',
        unit: 'serving',
        amount: 1,
        ...massOrVol(125),
      },
    ];
  }

  // 4. Fromage blanc / faisselle (150 g)
  if (/\b(fromage blanc|faisselle)\b/.test(normName)) {
    return [
      {
        id: 'household-fromage-blanc',
        label: '1 bol (150 g)',
        unit: 'serving',
        amount: 1,
        ...massOrVol(150),
      },
    ];
  }

  // 5. Œuf (50 g) — exclude composite dishes containing egg
  if (
    /\b(oeuf|oeufs)\b/.test(normName) &&
    !/\b(salade|sandwich|pate|pates|nouille|nouilles|brioche|gateau|biscuit|kinder|mayonnaise|creme|flan|quiche|tarte|gaufre|crepe|pizza|surimi|ravioli|lasagne|chocolat|liqueur|blanc d oeuf|jaune d oeuf)\b/.test(
      normName,
    )
  ) {
    return [
      {
        id: 'household-oeuf',
        label: '1 œuf moyen (50 g)',
        unit: 'piece',
        amount: 1,
        ...massOrVol(50),
      },
    ];
  }

  // 6. Pain / baguette / pain de mie / pain complet (35 g per slice)
  if (
    /\b(pain|baguette|toast|toasts|brioche)\b/.test(normName) &&
    !/\b(pain d epice|pain d epices|pain au chocolat|pain aux raisins|chapelure|sandwich|panini|burger|hamburger|hot dog|croque|pizza|pate|farine)\b/.test(
      normName,
    )
  ) {
    return [
      {
        id: 'household-pain-tranche',
        label: '1 tranche (35 g)',
        unit: 'slice',
        amount: 1,
        ...massOrVol(35),
      },
    ];
  }

  // 7. Huiles, miel, confiture, pâte à tartiner, sauces, condiments (c. à s. 15 g / 15 ml)
  if (
    /\b(huile|miel|confiture|marmelade|pate a tartiner|nutella|beurre de cacahuete|puree d amande|puree de noisette|mayonnaise|ketchup|moutarde|vinaigrette|creme fraiche|sirop|sauce soja|sauce tomate|pesto|houmous|tapenade|beurre|margarine)\b/.test(
      normName,
    ) &&
    !/\b(biscuit|gateau|brioche|pain|croissant|chips|poulet|saumon|thon|sardine|maquereau|haricot|pomme de terre|pate|pates|riz|plat|pizza|quiche|sandwich)\b/.test(
      normName,
    )
  ) {
    return [
      {
        id: 'household-tbsp',
        label: baseUnit === 'ml' ? '1 c. à s. (15 ml)' : '1 c. à s. (15 g)',
        unit: 'tbsp',
        amount: 1,
        ...massOrVol(15),
      },
    ];
  }

  // 8. Jambon / volaille tranchée (40 g)
  if (
    /\bjambon\b/.test(normName) &&
    !/\b(pizza|quiche|sandwich|salade|croque|pate|pates|gratin|crepe|galette|cake|feuillet|panini|wrap|bagel|beurre)\b/.test(
      normName,
    )
  ) {
    return [
      {
        id: 'household-jambon-tranche',
        label: '1 tranche (40 g)',
        unit: 'slice',
        amount: 1,
        ...massOrVol(40),
      },
    ];
  }

  // 9. Liquides & boissons (verre 250 ml)
  if (
    baseUnit === 'ml' ||
    /\b(boisson|boissons|jus|lait|eau|soda|limonade|nectar|smoothie|the glace|infusion|cafe|kefir|kombucha)\b/.test(
      combined,
    )
  ) {
    if (
      !/\b(chocolat au lait|poudre|concentre|confiture|gateau|biscuit|yaourt|fromage|creme|beurre|glace|pain|brioche|riz au lait|caramel|flan|mousse)\b/.test(
        normName,
      )
    ) {
      return [
        {
          id: 'household-verre',
          label: '1 verre (250 ml)',
          unit: 'cup',
          amount: 1,
          ...massOrVol(250),
        },
      ];
    }
  }

  return [];
}

const PROCESSED_PRODUCE_RE =
  /\b(seche|sechee|seches|sechees|deshydrate|chips|croustillant|compote|confiture|marmelade|gelee|sirop|tarte|gateau|cake|biscuit|sable|cookie|bonbon|confiserie|pate|barre|muesli|cereale|granola|glace|sorbet|beignet|chausson|clafoutis|crumble|chocolat|caramel|sucre|miel|sauce|huile|beurre|puree|farine|frite|frites|gratin|flocon)\b/;

const FRESH_LOW_CAL_FRUITS = new Set([
  'pomme',
  'poire',
  'fraise',
  'framboise',
  'myrtille',
  'orange',
  'mandarine',
  'clementine',
  'peche',
  'nectarine',
  'abricot',
  'prune',
  'cerise',
  'kiwi',
  'melon',
  'pasteque',
  'ananas',
  'mangue',
  'pamplemousse',
  'citron',
  'raisin',
  'figue',
]);

const FRESH_LOW_CAL_VEGS = new Set([
  'tomate',
  'carotte',
  'concombre',
  'courgette',
  'salade',
  'laitue',
  'brocoli',
  'epinard',
  'poivron',
  'oignon',
  'champignon',
  'aubergine',
  'celeri',
  'radis',
  'poireau',
  'asperge',
  'endive',
]);

/**
 * Detect physically impossible or blatantly mislabeled OFF-FR calorie anomalies
 * (e.g., fresh "Pomme" at 352 kcal/100g or "Fraise" jam mislabeled as bare "Fraise" at 180 kcal/100g).
 */
export function isOffFrCalorieAnomaly(
  name: string,
  energyKcalPer100: number | undefined,
): boolean {
  if (energyKcalPer100 === undefined || !Number.isFinite(energyKcalPer100)) {
    return false;
  }
  // Physically impossible: pure fat is ~900 kcal/100g.
  if (energyKcalPer100 > 950) return true;

  const norm = normalize(name);
  if (!norm || PROCESSED_PRODUCE_RE.test(norm)) return false;

  const words = norm.split(' ').filter(Boolean);
  const firstWord = words[0] ? singularizeToken(words[0]) : '';

  // Bare fresh fruit label (1-2 words, e.g. "Pomme", "Pomme bio", "Fraise") should never exceed 120 kcal/100g.
  if (
    words.length <= 2 &&
    FRESH_LOW_CAL_FRUITS.has(firstWord) &&
    energyKcalPer100 > 120
  ) {
    return true;
  }

  // Bare fresh banana should never exceed 140 kcal/100g.
  if (words.length <= 2 && firstWord === 'banane' && energyKcalPer100 > 140) {
    return true;
  }

  // Bare fresh vegetable should never exceed 100 kcal/100g.
  if (
    words.length <= 2 &&
    FRESH_LOW_CAL_VEGS.has(firstWord) &&
    energyKcalPer100 > 100
  ) {
    return true;
  }

  return false;
}
