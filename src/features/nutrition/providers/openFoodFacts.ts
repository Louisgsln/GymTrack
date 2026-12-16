import type { Database } from '../../../database/connection';
import {
  DEFAULT_FOOD_CACHE_TTL_MS,
  findCachedByBarcode,
  searchFoodCache,
  upsertFoodCache,
  upsertFoodCachePage,
} from '../../../services/foodCache';
import {
  canonicalFoodItemSchema,
  type CanonicalFoodItem,
  type FoodBaseUnit,
  type FoodServingOption,
  type Nutrients,
  type NutrientUnit,
} from '../../../types/nutrition';
import { kjToKcal } from '../nutrients';
import { computeFoodQuality } from '../quality';
import {
  normalizeFoodSearchText,
  type FetchLike,
  type FoodProvider,
  type ProviderLookupOptions,
  type ProviderResult,
  type ProviderSearchOptions,
} from './types';

export const OPEN_FOOD_FACTS_BASE_URL = 'https://world.openfoodfacts.org';
export const OPEN_FOOD_FACTS_FR_BASE_URL = 'https://fr.openfoodfacts.org';
export const OPEN_FOOD_FACTS_SEARCH_URL =
  'https://search.openfoodfacts.org/search';
export const DEFAULT_OFF_TIMEOUT_MS = 5000;
export const DEFAULT_OFF_USER_AGENT =
  'Cime/1.0 (GymTrack/1.0; offline-first-nutrition-client)';

const OFF_COMMON_FIELDS = [
  'code',
  'product_name',
  'product_name_fr',
  'product_name_en',
  'brands',
  'generic_name',
  'generic_name_fr',
  'categories',
  'lang',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'nutrition_data_per',
  'nutriments',
];
const OFF_REQUEST_FIELDS = [
  ...OFF_COMMON_FIELDS,
  'countries_tags',
  'allergens_tags',
  'labels_tags',
].join(',');
const OFF_SEARCH_FIELDS = [
  ...OFF_COMMON_FIELDS,
  'countries',
  'allergens',
  'labels',
  'obsolete',
].join(',');
const OFF_SEARCH_LIMIT = 10;
const OFF_SEARCH_WINDOW_MS = 60_000;

export interface OpenFoodFactsNutriments {
  [key: string]: number | string | null | undefined;
}

export interface OpenFoodFactsProduct {
  code?: string;
  product_name?: string;
  product_name_fr?: string;
  product_name_en?: string;
  brands?: string | string[];
  generic_name?: string;
  generic_name_fr?: string;
  categories?: string | string[];
  countries?: string[];
  allergens?: string[];
  labels?: string[];
  obsolete?: boolean;
  countries_tags?: string[];
  lang?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  serving_quantity_unit?: string;
  nutrition_data_per?: string;
  nutriments?: OpenFoodFactsNutriments;
  allergens_tags?: string[];
  labels_tags?: string[];
}

export interface OpenFoodFactsProviderConfig {
  baseUrl?: string;
  frBaseUrl?: string;
  searchUrl?: string;
  userAgent?: string;
  timeoutMs?: number;
  fetchFn?: FetchLike;
  isOnline?: () => boolean;
  now?: () => string;
  cacheDb?: Database;
  cacheTtlMs?: number;
}

function readFiniteNonNegative(
  nutriments: OpenFoodFactsNutriments,
  key: string,
): number | undefined {
  const raw = nutriments[key];
  if (typeof raw !== 'number' && (typeof raw !== 'string' || !raw.trim())) {
    return undefined;
  }
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num < 0) return undefined;
  return num;
}

const OFF_NUTRIENT_MAPPINGS: readonly (readonly [
  offKey: string,
  canonicalKey: string,
  unit: NutrientUnit,
  multiplier: number,
])[] = [
  ['energy-kcal_100g', 'energy_kcal', 'kcal', 1],
  ['energy-kj_100g', 'energy_kj', 'kJ', 1],
  ['proteins_100g', 'protein', 'g', 1],
  ['carbohydrates_100g', 'carbohydrates', 'g', 1],
  ['fat_100g', 'fat', 'g', 1],
  ['fiber_100g', 'fiber', 'g', 1],
  ['sugars_100g', 'sugars', 'g', 1],
  ['added-sugars_100g', 'added_sugars', 'g', 1],
  ['saturated-fat_100g', 'saturated_fat', 'g', 1],
  ['monounsaturated-fat_100g', 'monounsaturated_fat', 'g', 1],
  ['polyunsaturated-fat_100g', 'polyunsaturated_fat', 'g', 1],
  ['trans-fat_100g', 'trans_fat', 'g', 1],
  ['polyols_100g', 'sugar_alcohols', 'g', 1],
  ['cholesterol_100g', 'cholesterol', 'mg', 1000],
  ['sodium_100g', 'sodium', 'mg', 1000],
  ['salt_100g', 'salt', 'g', 1],
  ['potassium_100g', 'potassium', 'mg', 1000],
  ['calcium_100g', 'calcium', 'mg', 1000],
  ['iron_100g', 'iron', 'mg', 1000],
  ['magnesium_100g', 'magnesium', 'mg', 1000],
  ['zinc_100g', 'zinc', 'mg', 1000],
  ['phosphorus_100g', 'phosphorus', 'mg', 1000],
  ['vitamin-a_100g', 'vitamin_a', 'µg', 1_000_000],
  ['vitamin-b1_100g', 'vitamin_b1', 'mg', 1000],
  ['vitamin-b2_100g', 'vitamin_b2', 'mg', 1000],
  ['vitamin-pp_100g', 'vitamin_b3', 'mg', 1000],
  ['vitamin-b6_100g', 'vitamin_b6', 'mg', 1000],
  ['vitamin-b9_100g', 'vitamin_b9', 'µg', 1_000_000],
  ['vitamin-b12_100g', 'vitamin_b12', 'µg', 1_000_000],
  ['vitamin-c_100g', 'vitamin_c', 'mg', 1000],
  ['vitamin-d_100g', 'vitamin_d', 'µg', 1_000_000],
  ['vitamin-e_100g', 'vitamin_e', 'mg', 1000],
  ['vitamin-k_100g', 'vitamin_k', 'µg', 1_000_000],
];

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

// Search-a-licious exposes taxonomy IDs ("xx:danone", "en:france"),
// while the v2 barcode endpoint still sends comma-separated display names.
function values(value: string | string[] | undefined): string[] {
  if (!Array.isArray(value))
    return text(value).split(',').map(text).filter(Boolean);
  return value
    .map((tag) =>
      text(tag)
        .replace(/^[a-z]{2}:/i, '')
        .trim(),
    )
    .filter(Boolean);
}

function brandDisplayName(brand: string): string {
  if (brand !== brand.toLowerCase()) return brand;
  return brand.charAt(0).toUpperCase() + brand.slice(1).replace(/-/g, ' ');
}

/**
 * Map a search hit or v2 barcode payload. A search query prioritizes the
 * requested brand and filters out incomplete or inconsistent nutrition data.
 * Exact barcode lookups can still show partial data without filling gaps.
 */
export function mapOpenFoodFactsProduct(
  raw: OpenFoodFactsProduct,
  now = new Date().toISOString(),
  query = '',
): CanonicalFoodItem | null {
  const code = text(raw?.code);
  if (!code || raw.obsolete) return null;
  const frName = text(raw.product_name_fr);
  const name = frName || text(raw.product_name) || text(raw.product_name_en);
  if (!name) return null;

  const nutriments = raw.nutriments ?? {};
  const nutrients: Nutrients = {};
  for (const [
    offKey,
    canonicalKey,
    unit,
    multiplier,
  ] of OFF_NUTRIENT_MAPPINGS) {
    const val = readFiniteNonNegative(nutriments, offKey);
    if (val !== undefined && Number.isFinite(val * multiplier)) {
      nutrients[canonicalKey] = { value: val * multiplier, unit };
    }
  }

  if (!nutrients.energy_kcal && nutrients.energy_kj) {
    nutrients.energy_kcal = {
      value: kjToKcal(nutrients.energy_kj.value),
      unit: 'kcal',
    };
  }

  const unitHint = text(raw.serving_quantity_unit).toLowerCase();
  const baseUnit: FoodBaseUnit =
    text(raw.nutrition_data_per).toLowerCase().includes('ml') ||
    unitHint === 'ml'
      ? 'ml'
      : 'g';

  const servings: FoodServingOption[] = [
    baseUnit === 'ml'
      ? {
          id: '100ml',
          label: '100 ml',
          unit: 'ml',
          amount: 100,
          mlVolume: 100,
          isDefault: true,
        }
      : {
          id: '100g',
          label: '100 g',
          unit: 'g',
          amount: 100,
          gramWeight: 100,
          isDefault: true,
        },
  ];

  const servingQty =
    raw.serving_quantity !== undefined && raw.serving_quantity !== ''
      ? Number(raw.serving_quantity)
      : Number.NaN;
  if (Number.isFinite(servingQty) && servingQty > 0) {
    servings.unshift({
      id: 'off-serving',
      label:
        text(raw.serving_size).slice(0, 120) ||
        `1 portion (${servingQty} ${baseUnit})`,
      unit: 'serving',
      amount: 1,
      ...(baseUnit === 'ml'
        ? { mlVolume: servingQty }
        : { gramWeight: servingQty }),
      isDefault: true,
    });
    if (servings[1]) servings[1].isDefault = false;
  }

  const brands = values(raw.brands).map(brandDisplayName);
  const normalizedQuery = ` ${normalizeFoodSearchText(query)} `;
  const matchedBrand = brands.find((b) =>
    normalizedQuery.includes(` ${normalizeFoodSearchText(b)} `),
  );
  const brand = (matchedBrand ?? brands[0])?.slice(0, 120);
  const aliases = [
    ...new Set([...brands, text(raw.product_name), text(raw.product_name_en)]),
  ]
    .filter(
      (alias) =>
        alias && alias !== name && alias !== brand && alias.length <= 120,
    )
    .slice(0, 20);
  const category = values(raw.categories)[0]?.slice(0, 100);
  const countries = values(raw.countries ?? raw.countries_tags);
  const countryTag = countries.includes('france')
    ? 'france'
    : countries[0]?.slice(0, 10);
  const language = frName ? 'fr' : text(raw.lang).slice(0, 10);
  const allergens = values(raw.allergens ?? raw.allergens_tags)
    .filter((tag) => tag.length > 0 && tag.length <= 80)
    .slice(0, 40);
  const dietaryTags = values(raw.labels ?? raw.labels_tags)
    .filter((tag) => tag.length > 0 && tag.length <= 80)
    .slice(0, 40);

  const quality = computeFoodQuality({
    provider: 'OPEN_FOOD_FACTS',
    verifiedSource: false,
    baseQuantity: 100,
    baseUnit,
    nutrients,
    servings,
    brand,
    category,
    barcode: code,
  });
  if (
    query &&
    quality.warnings.some(
      (warning) =>
        warning === 'MISSING_ENERGY' ||
        warning === 'MISSING_MACROS' ||
        warning === 'MACROS_EXCEED_BASE_QUANTITY' ||
        warning === 'ATWATER_ENERGY_MISMATCH',
    )
  ) {
    return null;
  }

  const candidate = {
    id: `off:${code}`,
    externalId: code,
    provider: 'OPEN_FOOD_FACTS' as const,
    barcode: code.length >= 4 && code.length <= 32 ? code : undefined,
    name: name.slice(0, 160),
    aliases: aliases.length ? aliases : undefined,
    brand,
    description:
      (text(raw.generic_name_fr) || text(raw.generic_name)).slice(0, 2000) ||
      undefined,
    category,
    country: countryTag && countryTag.length >= 2 ? countryTag : undefined,
    language: language && language.length >= 2 ? language : undefined,
    baseQuantity: 100,
    baseUnit,
    nutrients,
    servings,
    qualityScore: quality.score,
    qualityLabel: quality.label,
    verifiedSource: false,
    allergens: allergens.length > 0 ? allergens : undefined,
    dietaryTags: dietaryTags.length > 0 ? dietaryTags : undefined,
    createdAt: now,
    updatedAt: now,
  };

  const parsed = canonicalFoodItemSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

// OFF stores both slug IDs (xx:la-laitiere) and case-sensitive display
// names (xx:La Laitière). Bare text terms don't search these brand IDs.
function brandClause(words: string[]): string {
  const slug = normalizeFoodSearchText(words.join(' ')).replace(/ /g, '-');
  const title = words.map(brandDisplayName).join(' ');
  return `(brands:"xx:${slug}" OR brands:"xx:${title}")`;
}

function searchQuery(query: string, country?: string): string | null {
  // Only letters and digits enter Lucene expressions. Operators, quotes and
  // field names supplied by a user must never change the request structure.
  const words = query
    .normalize('NFC')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu)
    ?.slice(0, 8);
  if (!words?.length || words.join('').length < 2) return null;
  // The French text analyzer drops articles, so requiring a standalone
  // "de" or "d" with AND gives no hits for "flocons d'avoine". Keep
  // articles in brand IDs such as "La Laitière".
  const isTerm = (word: string) =>
    !/^(?:a|à|au|aux|d|de|des|du|et|l|la|le|les)$/.test(word);
  const terms = words.filter(isTerm);
  if (!terms.length) return null;
  const clauses = [
    terms.map((word) => `(${word} OR ${brandClause([word])})`).join(' AND '),
  ];
  // Also recognize multi-word brands before or after the food name.
  for (let size = 2; size <= Math.min(words.length, 3); size++) {
    for (const start of new Set([0, words.length - size])) {
      const remainder = [...words];
      const brand = remainder.splice(start, size);
      clauses.push(
        [brandClause(brand), ...remainder.filter(isTerm)].join(' AND '),
      );
    }
  }
  const filters = [
    `((${clauses.join(') OR (')}))`,
    'NOT obsolete:true',
    '(nutriments.energy-kcal_100g:* OR nutriments.energy-kj_100g:*)',
    'nutriments.proteins_100g:*',
    'nutriments.carbohydrates_100g:*',
    'nutriments.fat_100g:*',
  ];
  const region = normalizeFoodSearchText(country ?? '').replace(/ /g, '-');
  if (region) {
    const tag = region === 'fr' ? 'france' : region;
    filters.push(`countries:"en:${tag}"`);
  }
  return filters.join(' AND ');
}

export class OpenFoodFactsProvider implements FoodProvider {
  readonly id = 'OPEN_FOOD_FACTS' as const;
  readonly supportsBarcode = true;

  private readonly baseUrl: string;
  private readonly frBaseUrl: string;
  private readonly searchUrl: string;
  private searchTimes: number[] = [];
  private searchBlockedUntil = 0;
  private readonly hasExplicitBaseUrl: boolean;
  private readonly userAgent: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;
  private readonly isOnline: () => boolean;
  private readonly now: () => string;
  private readonly cacheDb?: Database;
  private readonly cacheTtlMs: number;

  constructor(config: OpenFoodFactsProviderConfig = {}) {
    this.hasExplicitBaseUrl = Boolean(config.baseUrl);
    this.baseUrl = (config.baseUrl ?? OPEN_FOOD_FACTS_BASE_URL).replace(
      /\/+$/,
      '',
    );
    this.frBaseUrl = (config.frBaseUrl ?? OPEN_FOOD_FACTS_FR_BASE_URL).replace(
      /\/+$/,
      '',
    );
    this.searchUrl =
      config.searchUrl ??
      (this.hasExplicitBaseUrl
        ? `${this.baseUrl}/search`
        : OPEN_FOOD_FACTS_SEARCH_URL);
    this.userAgent = config.userAgent ?? DEFAULT_OFF_USER_AGENT;
    this.timeoutMs = config.timeoutMs ?? DEFAULT_OFF_TIMEOUT_MS;
    this.fetchFn =
      config.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.isOnline = config.isOnline ?? (() => true);
    this.now = config.now ?? (() => new Date().toISOString());
    this.cacheDb = config.cacheDb;
    this.cacheTtlMs = config.cacheTtlMs ?? DEFAULT_FOOD_CACHE_TTL_MS;
  }

  private resolveBaseUrl(options?: {
    language?: string;
    country?: string;
  }): string {
    if (this.hasExplicitBaseUrl) return this.baseUrl;
    const lang = options?.language?.toLowerCase();
    const country = options?.country?.toLowerCase();
    if (lang === 'fr' || country === 'fr' || country === 'france') {
      return this.frBaseUrl;
    }
    return this.baseUrl;
  }

  private async requestJson<T>(
    url: string,
    externalSignal?: AbortSignal,
    isSearch = false,
  ): Promise<
    | { ok: true; status: number; json: T }
    | {
        ok: false;
        status: 'OFFLINE' | 'RATE_LIMITED' | 'UNAVAILABLE';
        message: string;
      }
  > {
    if (!this.isOnline()) {
      return {
        ok: false,
        status: 'OFFLINE',
        message: 'Device is offline',
      };
    }
    if (externalSignal?.aborted) {
      return { ok: false, status: 'UNAVAILABLE', message: 'Request cancelled' };
    }
    if (isSearch) {
      const now = Date.parse(this.now());
      this.searchTimes = this.searchTimes.filter(
        (t) => t > now - OFF_SEARCH_WINDOW_MS,
      );
      if (
        this.searchTimes.length >= OFF_SEARCH_LIMIT ||
        this.searchBlockedUntil > now
      ) {
        return {
          ok: false,
          status: 'RATE_LIMITED',
          message: 'Open Food Facts rate limit exceeded',
        };
      }
      this.searchTimes.push(now);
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
          'User-Agent': this.userAgent,
        },
        signal: controller.signal,
      });

      if (response.status === 429) {
        if (isSearch) {
          const retrySeconds = Number(response.headers.get('Retry-After'));
          this.searchBlockedUntil =
            Date.parse(this.now()) +
            (Number.isFinite(retrySeconds) && retrySeconds > 0
              ? retrySeconds * 1000
              : OFF_SEARCH_WINDOW_MS);
        }
        return {
          ok: false,
          status: 'RATE_LIMITED',
          message: 'Open Food Facts rate limit exceeded',
        };
      }
      if (response.status === 404) {
        return { ok: true, status: 404, json: {} as T };
      }
      if (!response.ok) {
        return {
          ok: false,
          status: 'UNAVAILABLE',
          message: `Open Food Facts HTTP ${response.status}`,
        };
      }

      const json = (await response.json()) as T;
      if (controller.signal.aborted || json == null) {
        return {
          ok: false,
          status: 'UNAVAILABLE',
          message: 'No Open Food Facts response',
        };
      }
      return { ok: true, status: response.status, json };
    } catch {
      return {
        ok: false,
        status: 'UNAVAILABLE',
        message: 'Open Food Facts request failed',
      };
    } finally {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }

  async search(
    query: string,
    options?: ProviderSearchOptions,
  ): Promise<ProviderResult<CanonicalFoodItem[]>> {
    const trimmed = query.trim().slice(0, 100);
    const q = searchQuery(trimmed, options?.country);
    if (!q) {
      return { provider: this.id, status: 'OK', data: [] };
    }
    const pageSize = Math.min(50, Math.max(1, options?.limit ?? 20));
    const page =
      options?.offset !== undefined
        ? Math.floor(Math.max(0, options.offset) / pageSize) + 1
        : 1;
    const params = new URLSearchParams({
      q,
      langs: options?.language?.toLowerCase().split('-')[0] || 'fr',
      sort_by: '-popularity_key',
      page_size: String(pageSize),
      page: String(page),
      fields: OFF_SEARCH_FIELDS,
    });
    // Product Opener v2 only handles structured searches, not full text.
    const res = await this.requestJson<{ hits?: OpenFoodFactsProduct[] }>(
      `${this.searchUrl}?${params.toString()}`,
      options?.signal,
      true,
    );
    if (!res.ok || !Array.isArray(res.json?.hits)) {
      const status = res.ok ? 'UNAVAILABLE' : res.status;
      const message = res.ok ? 'Invalid Open Food Facts response' : res.message;
      if (this.cacheDb && !options?.signal?.aborted) {
        const cached = await searchFoodCache(this.cacheDb, trimmed, pageSize, {
          now: this.now(),
          allowStale: true,
        });
        const offCached = cached
          .map((row) => row.food)
          .filter((food) => food.provider === 'OPEN_FOOD_FACTS');
        if (offCached.length > 0) {
          return {
            provider: this.id,
            status,
            data: offCached,
            fromCache: true,
            message,
          };
        }
      }
      return {
        provider: this.id,
        status,
        data: [],
        message,
      };
    }

    const now = this.now();
    const mapped = res.json.hits
      .slice(0, pageSize)
      .map((product) => mapOpenFoodFactsProduct(product, now, trimmed))
      .filter((item): item is CanonicalFoodItem => item !== null);

    if (this.cacheDb && mapped.length > 0 && !options?.signal?.aborted) {
      await upsertFoodCachePage(this.cacheDb, mapped, {
        now,
        ttlMs: this.cacheTtlMs,
      });
    }

    return {
      provider: this.id,
      status: 'OK',
      data: mapped,
      hasMore: res.json.hits.length >= pageSize,
    };
  }

  async lookupBarcode(
    barcode: string,
    options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>> {
    const code = barcode.trim();
    if (!code) {
      return { provider: this.id, status: 'OK', data: null };
    }
    const targetBaseUrl = this.resolveBaseUrl(options);
    const path = `/api/v2/product/${encodeURIComponent(code)}.json?fields=${encodeURIComponent(OFF_REQUEST_FIELDS)}`;
    let res = await this.requestJson<{
      status?: number;
      product?: OpenFoodFactsProduct;
    }>(`${targetBaseUrl}${path}`, options?.signal);

    if (
      targetBaseUrl !== this.baseUrl &&
      ((!res.ok && res.status === 'UNAVAILABLE') ||
        (res.ok &&
          (res.status === 404 || res.json.status === 0 || !res.json.product)))
    ) {
      res = await this.requestJson<{
        status?: number;
        product?: OpenFoodFactsProduct;
      }>(`${this.baseUrl}${path}`, options?.signal);
    }

    if (!res.ok) {
      if (this.cacheDb) {
        const cached = await findCachedByBarcode(this.cacheDb, code, {
          now: this.now(),
          allowStale: true,
        });
        if (cached) {
          return {
            provider: this.id,
            status: res.status,
            data: cached.food,
            message: res.message,
          };
        }
      }
      return {
        provider: this.id,
        status: res.status,
        data: null,
        message: res.message,
      };
    }

    if (res.status === 404 || res.json.status === 0 || !res.json.product) {
      return { provider: this.id, status: 'OK', data: null };
    }

    const now = this.now();
    const item = mapOpenFoodFactsProduct({ code, ...res.json.product }, now);
    if (item && this.cacheDb) {
      await upsertFoodCache(this.cacheDb, item, {
        now,
        ttlMs: this.cacheTtlMs,
      });
    }
    return {
      provider: this.id,
      status: 'OK',
      data: item,
    };
  }

  async getById(
    externalId: string,
    options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>> {
    return this.lookupBarcode(externalId, options);
  }
}
