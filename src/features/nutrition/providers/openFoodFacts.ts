import type { Database } from '../../../database/connection';
import {
  DEFAULT_FOOD_CACHE_TTL_MS,
  findCachedByBarcode,
  searchFoodCache,
  upsertFoodCache,
} from '../../../services/foodCache';
import {
  canonicalFoodItemSchema,
  type CanonicalFoodItem,
  type FoodBaseUnit,
  type FoodServingOption,
  type Nutrients,
  type NutrientUnit,
} from '../../../types/nutrition';
import { computeFoodQuality } from '../quality';
import type {
  FetchLike,
  FoodProvider,
  ProviderLookupOptions,
  ProviderResult,
  ProviderSearchOptions,
} from './types';

export const OPEN_FOOD_FACTS_BASE_URL = 'https://world.openfoodfacts.org';
export const OPEN_FOOD_FACTS_FR_BASE_URL = 'https://fr.openfoodfacts.org';
export const DEFAULT_OFF_TIMEOUT_MS = 5000;
export const DEFAULT_OFF_USER_AGENT =
  'GymTrack/1.0 (https://gymtrack.app; offline-first-nutrition-client)';

const OFF_REQUEST_FIELDS = [
  'code',
  'product_name',
  'product_name_fr',
  'product_name_en',
  'brands',
  'generic_name',
  'categories',
  'countries_tags',
  'lang',
  'serving_size',
  'serving_quantity',
  'serving_quantity_unit',
  'nutrition_data_per',
  'nutriments',
  'allergens_tags',
  'labels_tags',
].join(',');

export interface OpenFoodFactsNutriments {
  [key: string]: number | string | null | undefined;
}

export interface OpenFoodFactsProduct {
  code?: string;
  product_name?: string;
  product_name_fr?: string;
  product_name_en?: string;
  brands?: string;
  generic_name?: string;
  categories?: string;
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
  if (raw === null || raw === undefined || raw === '') return undefined;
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

function stripOffTagPrefix(tag: string): string {
  const idx = tag.indexOf(':');
  return (idx >= 0 ? tag.slice(idx + 1) : tag).trim();
}

/**
 * Map an Open Food Facts API v2 product payload to a `CanonicalFoodItem`.
 * Preserves unknown nutrients as absent and always assigns honest `COMMUNITY` quality label.
 */
export function mapOpenFoodFactsProduct(
  raw: OpenFoodFactsProduct,
  now = new Date().toISOString(),
): CanonicalFoodItem | null {
  const code = raw.code?.trim();
  const name =
    raw.product_name?.trim() ||
    raw.product_name_fr?.trim() ||
    raw.product_name_en?.trim();
  if (!code || !name) return null;

  const nutriments = raw.nutriments ?? {};
  const nutrients: Nutrients = {};
  for (const [
    offKey,
    canonicalKey,
    unit,
    multiplier,
  ] of OFF_NUTRIENT_MAPPINGS) {
    const val = readFiniteNonNegative(nutriments, offKey);
    if (val !== undefined) {
      nutrients[canonicalKey] = { value: val * multiplier, unit };
    }
  }

  const baseUnit: FoodBaseUnit = raw.nutrition_data_per
    ?.toLowerCase()
    .includes('ml')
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
    const unitHint = raw.serving_quantity_unit?.toLowerCase();
    const isMl = unitHint === 'ml' || baseUnit === 'ml';
    servings.unshift({
      id: 'off-serving',
      label:
        raw.serving_size?.trim().slice(0, 120) ||
        `1 serving (${servingQty} ${isMl ? 'ml' : 'g'})`,
      unit: 'serving',
      amount: 1,
      ...(isMl ? { mlVolume: servingQty } : { gramWeight: servingQty }),
      isDefault: true,
    });
    if (servings[1]) servings[1].isDefault = false;
  }

  const brand = raw.brands?.split(',')[0]?.trim().slice(0, 120) || undefined;
  const category =
    raw.categories?.split(',')[0]?.trim().slice(0, 100) || undefined;
  const countryTag = raw.countries_tags?.[0]
    ? stripOffTagPrefix(raw.countries_tags[0]).slice(0, 10)
    : undefined;
  const language = raw.lang?.trim().slice(0, 10) || undefined;
  const allergens = raw.allergens_tags
    ?.map(stripOffTagPrefix)
    .filter((tag) => tag.length > 0 && tag.length <= 80)
    .slice(0, 40);
  const dietaryTags = raw.labels_tags
    ?.map(stripOffTagPrefix)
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

  const candidate = {
    id: `off:${code}`,
    externalId: code,
    provider: 'OPEN_FOOD_FACTS' as const,
    barcode: code.length >= 4 && code.length <= 32 ? code : undefined,
    name: name.slice(0, 160),
    brand,
    description: raw.generic_name?.trim().slice(0, 2000) || undefined,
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
    allergens: allergens && allergens.length > 0 ? allergens : undefined,
    dietaryTags:
      dietaryTags && dietaryTags.length > 0 ? dietaryTags : undefined,
    createdAt: now,
    updatedAt: now,
  };

  const parsed = canonicalFoodItemSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export class OpenFoodFactsProvider implements FoodProvider {
  readonly id = 'OPEN_FOOD_FACTS' as const;
  readonly supportsBarcode = true;

  private readonly baseUrl: string;
  private readonly frBaseUrl: string;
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
    const trimmed = query.trim();
    if (!trimmed) {
      return { provider: this.id, status: 'OK', data: [] };
    }
    const pageSize = Math.min(50, Math.max(1, options?.limit ?? 20));
    const page =
      options?.offset !== undefined
        ? Math.floor(Math.max(0, options.offset) / pageSize) + 1
        : 1;
    const params = new URLSearchParams({
      search_terms: trimmed,
      page_size: String(pageSize),
      page: String(page),
      fields: OFF_REQUEST_FIELDS,
    });
    if (options?.country) {
      params.set('countries_tags_en', options.country.toLowerCase());
    }

    const targetBaseUrl = this.resolveBaseUrl(options);
    const url = `${targetBaseUrl}/api/v2/search?${params.toString()}`;
    let res = await this.requestJson<{ products?: OpenFoodFactsProduct[] }>(
      url,
      options?.signal,
    );
    if (
      !res.ok &&
      res.status === 'UNAVAILABLE' &&
      targetBaseUrl !== this.baseUrl
    ) {
      res = await this.requestJson<{ products?: OpenFoodFactsProduct[] }>(
        `${this.baseUrl}/api/v2/search?${params.toString()}`,
        options?.signal,
      );
    }
    if (!res.ok) {
      if (this.cacheDb) {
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
            status: res.status,
            data: offCached,
            message: res.message,
          };
        }
      }
      return {
        provider: this.id,
        status: res.status,
        data: [],
        message: res.message,
      };
    }

    const now = this.now();
    const mapped = (res.json.products ?? [])
      .map((product) => mapOpenFoodFactsProduct(product, now))
      .filter((item): item is CanonicalFoodItem => item !== null);

    if (this.cacheDb && mapped.length > 0) {
      for (const item of mapped) {
        await upsertFoodCache(this.cacheDb, item, {
          now,
          ttlMs: this.cacheTtlMs,
        });
      }
    }

    return {
      provider: this.id,
      status: 'OK',
      data: mapped,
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
