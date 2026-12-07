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

export const USDA_FDC_BASE_URL = 'https://api.nal.usda.gov/fdc/v1';

export interface UsdaFoodNutrient {
  nutrientId?: number;
  nutrientNumber?: string;
  nutrientName?: string;
  unitName?: string;
  value?: number;
  amount?: number;
  nutrient?: {
    id?: number;
    number?: string;
    name?: string;
    unitName?: string;
  };
}

export interface UsdaFoodPortion {
  id?: number;
  portionDescription?: string;
  modifier?: string;
  gramWeight?: number;
  amount?: number;
}

export interface UsdaFoodPayload {
  fdcId?: number;
  description?: string;
  dataType?: string;
  brandOwner?: string;
  brandName?: string;
  gtinUpc?: string;
  foodCategory?: string | { description?: string };
  servingSize?: number;
  servingSizeUnit?: string;
  householdServingFullText?: string;
  foodNutrients?: UsdaFoodNutrient[];
  foodPortions?: UsdaFoodPortion[];
}

export interface UsdaProviderConfig {
  apiKey?: string;
  baseUrl?: string;
  timeoutMs?: number;
  fetchFn?: FetchLike;
  isOnline?: () => boolean;
  now?: () => string;
}

const USDA_NUTRIENT_BY_ID: Readonly<
  Record<number, readonly [canonicalKey: string, defaultUnit: NutrientUnit]>
> = {
  1008: ['energy_kcal', 'kcal'],
  1062: ['energy_kj', 'kJ'],
  1003: ['protein', 'g'],
  1005: ['carbohydrates', 'g'],
  1004: ['fat', 'g'],
  1079: ['fiber', 'g'],
  2000: ['sugars', 'g'],
  1235: ['added_sugars', 'g'],
  1258: ['saturated_fat', 'g'],
  1292: ['monounsaturated_fat', 'g'],
  1293: ['polyunsaturated_fat', 'g'],
  1257: ['trans_fat', 'g'],
  1253: ['cholesterol', 'mg'],
  1093: ['sodium', 'mg'],
  1092: ['potassium', 'mg'],
  1087: ['calcium', 'mg'],
  1089: ['iron', 'mg'],
  1090: ['magnesium', 'mg'],
  1095: ['zinc', 'mg'],
  1091: ['phosphorus', 'mg'],
  1106: ['vitamin_a', 'µg'],
  1165: ['vitamin_b1', 'mg'],
  1166: ['vitamin_b2', 'mg'],
  1167: ['vitamin_b3', 'mg'],
  1170: ['vitamin_b5', 'mg'],
  1175: ['vitamin_b6', 'mg'],
  1177: ['vitamin_b9', 'µg'],
  1178: ['vitamin_b12', 'µg'],
  1162: ['vitamin_c', 'mg'],
  1114: ['vitamin_d', 'µg'],
  1109: ['vitamin_e', 'mg'],
  1185: ['vitamin_k', 'µg'],
};

const USDA_NUTRIENT_BY_NUMBER: Readonly<
  Record<string, readonly [canonicalKey: string, defaultUnit: NutrientUnit]>
> = {
  '208': ['energy_kcal', 'kcal'],
  '268': ['energy_kj', 'kJ'],
  '203': ['protein', 'g'],
  '205': ['carbohydrates', 'g'],
  '204': ['fat', 'g'],
  '291': ['fiber', 'g'],
  '269': ['sugars', 'g'],
  '539': ['added_sugars', 'g'],
  '606': ['saturated_fat', 'g'],
  '645': ['monounsaturated_fat', 'g'],
  '646': ['polyunsaturated_fat', 'g'],
  '605': ['trans_fat', 'g'],
  '601': ['cholesterol', 'mg'],
  '307': ['sodium', 'mg'],
  '306': ['potassium', 'mg'],
  '301': ['calcium', 'mg'],
  '303': ['iron', 'mg'],
  '304': ['magnesium', 'mg'],
  '309': ['zinc', 'mg'],
  '305': ['phosphorus', 'mg'],
  '320': ['vitamin_a', 'µg'],
  '404': ['vitamin_b1', 'mg'],
  '405': ['vitamin_b2', 'mg'],
  '406': ['vitamin_b3', 'mg'],
  '410': ['vitamin_b5', 'mg'],
  '415': ['vitamin_b6', 'mg'],
  '417': ['vitamin_b9', 'µg'],
  '418': ['vitamin_b12', 'µg'],
  '401': ['vitamin_c', 'mg'],
  '328': ['vitamin_d', 'µg'],
  '323': ['vitamin_e', 'mg'],
  '430': ['vitamin_k', 'µg'],
};

function normalizeUsdaUnit(
  rawUnit: string | undefined,
  fallback: NutrientUnit,
): NutrientUnit {
  const upper = rawUnit?.trim().toUpperCase();
  if (upper === 'KCAL') return 'kcal';
  if (upper === 'KJ') return 'kJ';
  if (upper === 'G') return 'g';
  if (upper === 'MG') return 'mg';
  if (upper === 'UG' || upper === 'MCG' || upper === 'µG' || upper === 'ΜG') {
    return 'µg';
  }
  return fallback;
}

function isVerifiedUsdaDataType(dataType: string | undefined): boolean {
  if (!dataType) return false;
  const normalized = dataType.trim().toLowerCase();
  return (
    normalized === 'foundation' ||
    normalized === 'sr legacy' ||
    normalized === 'survey (fndds)'
  );
}

/**
 * Map a USDA FoodData Central JSON food object to `CanonicalFoodItem`.
 * Foundation & SR Legacy records are marked `VERIFIED`; Branded records are `TRUSTED`.
 */
export function mapUsdaFood(
  raw: UsdaFoodPayload,
  now = new Date().toISOString(),
): CanonicalFoodItem | null {
  if (raw.fdcId === undefined || !raw.description?.trim()) return null;

  const nutrients: Nutrients = {};
  for (const item of raw.foodNutrients ?? []) {
    const id = item.nutrientId ?? item.nutrient?.id;
    const num = item.nutrientNumber ?? item.nutrient?.number;
    const rawValue = item.value ?? item.amount;
    if (rawValue === undefined || !Number.isFinite(rawValue) || rawValue < 0) {
      continue;
    }
    const mapping =
      (id !== undefined ? USDA_NUTRIENT_BY_ID[id] : undefined) ??
      (num !== undefined ? USDA_NUTRIENT_BY_NUMBER[num] : undefined);
    if (!mapping) continue;
    const [canonicalKey, defaultUnit] = mapping;
    const unit = normalizeUsdaUnit(
      item.unitName ?? item.nutrient?.unitName,
      defaultUnit,
    );
    nutrients[canonicalKey] = { value: rawValue, unit };
  }

  const baseUnit: FoodBaseUnit =
    raw.servingSizeUnit?.trim().toLowerCase() === 'ml' ? 'ml' : 'g';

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

  if (
    raw.servingSize !== undefined &&
    Number.isFinite(raw.servingSize) &&
    raw.servingSize > 0
  ) {
    const isMl = raw.servingSizeUnit?.trim().toLowerCase() === 'ml';
    const label =
      raw.householdServingFullText?.trim().slice(0, 120) ||
      `1 serving (${raw.servingSize} ${isMl ? 'ml' : 'g'})`;
    servings.unshift({
      id: 'usda-serving',
      label,
      unit: 'serving',
      amount: 1,
      ...(isMl
        ? { mlVolume: raw.servingSize }
        : { gramWeight: raw.servingSize }),
      isDefault: true,
    });
    if (servings[1]) servings[1].isDefault = false;
  }

  for (const portion of (raw.foodPortions ?? []).slice(0, 10)) {
    if (
      portion.gramWeight === undefined ||
      !Number.isFinite(portion.gramWeight) ||
      portion.gramWeight <= 0
    ) {
      continue;
    }
    const label = (
      portion.portionDescription ||
      portion.modifier ||
      `${portion.gramWeight} g`
    )
      .trim()
      .slice(0, 120);
    if (!label) continue;
    const portionId = `usda-portion-${portion.id ?? servings.length}`;
    if (servings.some((s) => s.id === portionId)) continue;
    servings.push({
      id: portionId,
      label,
      unit: 'serving',
      amount: portion.amount && portion.amount > 0 ? portion.amount : 1,
      gramWeight: portion.gramWeight,
    });
  }

  const brand =
    raw.brandName?.trim().slice(0, 120) ||
    raw.brandOwner?.trim().slice(0, 120) ||
    undefined;
  const category =
    (typeof raw.foodCategory === 'string'
      ? raw.foodCategory
      : raw.foodCategory?.description
    )
      ?.trim()
      .slice(0, 100) || undefined;
  const barcode = raw.gtinUpc?.trim();
  const validBarcode =
    barcode && barcode.length >= 4 && barcode.length <= 32
      ? barcode
      : undefined;
  const verifiedSource = isVerifiedUsdaDataType(raw.dataType);

  const quality = computeFoodQuality({
    provider: 'USDA',
    verifiedSource,
    baseQuantity: 100,
    baseUnit,
    nutrients,
    servings,
    brand,
    category,
    barcode: validBarcode,
  });

  const externalId = String(raw.fdcId);
  const candidate = {
    id: `usda:${externalId}`,
    externalId,
    provider: 'USDA' as const,
    barcode: validBarcode,
    name: raw.description.trim().slice(0, 160),
    brand,
    category,
    country: 'US',
    language: 'en',
    baseQuantity: 100,
    baseUnit,
    nutrients,
    servings,
    qualityScore: quality.score,
    qualityLabel: quality.label,
    verifiedSource,
    createdAt: now,
    updatedAt: now,
  };

  const parsed = canonicalFoodItemSchema.safeParse(candidate);
  return parsed.success ? parsed.data : null;
}

export class UsdaFoodProvider implements FoodProvider {
  readonly id = 'USDA' as const;
  readonly supportsBarcode = true;

  private readonly apiKey: string | undefined;
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: FetchLike;
  private readonly isOnline: () => boolean;
  private readonly now: () => string;

  constructor(config: UsdaProviderConfig = {}) {
    this.apiKey = config.apiKey?.trim() || undefined;
    this.baseUrl = (config.baseUrl ?? USDA_FDC_BASE_URL).replace(/\/+$/, '');
    this.timeoutMs = config.timeoutMs ?? 8000;
    this.fetchFn =
      config.fetchFn ?? ((input, init) => globalThis.fetch(input, init));
    this.isOnline = config.isOnline ?? (() => true);
    this.now = config.now ?? (() => new Date().toISOString());
  }

  private async requestJson<T>(
    url: string,
    externalSignal?: AbortSignal,
  ): Promise<
    | { ok: true; status: number; json: T }
    | {
        ok: false;
        status: 'CONFIG_REQUIRED' | 'OFFLINE' | 'RATE_LIMITED' | 'UNAVAILABLE';
        message: string;
      }
  > {
    if (!this.apiKey) {
      return {
        ok: false,
        status: 'CONFIG_REQUIRED',
        message: 'USDA FoodData Central API key is required',
      };
    }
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
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });

      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          status: 'CONFIG_REQUIRED',
          message: 'USDA API key rejected',
        };
      }
      if (response.status === 429) {
        return {
          ok: false,
          status: 'RATE_LIMITED',
          message: 'USDA API rate limit exceeded',
        };
      }
      if (response.status === 404) {
        return { ok: true, status: 404, json: {} as T };
      }
      if (!response.ok) {
        return {
          ok: false,
          status: 'UNAVAILABLE',
          message: `USDA API HTTP ${response.status}`,
        };
      }

      const json = (await response.json()) as T;
      return { ok: true, status: response.status, json };
    } catch {
      return {
        ok: false,
        status: 'UNAVAILABLE',
        message: 'USDA API request failed',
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
    if (!this.apiKey) {
      return {
        provider: this.id,
        status: 'CONFIG_REQUIRED',
        data: [],
        message: 'USDA FoodData Central API key is required',
      };
    }
    const trimmed = query.trim();
    if (!trimmed) {
      return { provider: this.id, status: 'OK', data: [] };
    }
    const pageSize = Math.min(50, Math.max(1, options?.limit ?? 20));
    const pageNumber =
      options?.offset !== undefined
        ? Math.floor(Math.max(0, options.offset) / pageSize) + 1
        : 1;
    const params = new URLSearchParams({
      api_key: this.apiKey,
      query: trimmed,
      pageSize: String(pageSize),
      pageNumber: String(pageNumber),
    });

    const url = `${this.baseUrl}/foods/search?${params.toString()}`;
    const res = await this.requestJson<{ foods?: UsdaFoodPayload[] }>(
      url,
      options?.signal,
    );
    if (!res.ok) {
      return {
        provider: this.id,
        status: res.status,
        data: [],
        message: res.message,
      };
    }

    const now = this.now();
    const mapped = (res.json.foods ?? [])
      .map((item) => mapUsdaFood(item, now))
      .filter((item): item is CanonicalFoodItem => item !== null);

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
    if (!this.apiKey) {
      return {
        provider: this.id,
        status: 'CONFIG_REQUIRED',
        data: null,
        message: 'USDA FoodData Central API key is required',
      };
    }
    const code = barcode.trim();
    if (!code) {
      return { provider: this.id, status: 'OK', data: null };
    }
    const params = new URLSearchParams({
      api_key: this.apiKey,
      query: code,
      dataType: 'Branded',
      pageSize: '5',
    });

    const url = `${this.baseUrl}/foods/search?${params.toString()}`;
    const res = await this.requestJson<{ foods?: UsdaFoodPayload[] }>(
      url,
      options?.signal,
    );
    if (!res.ok) {
      return {
        provider: this.id,
        status: res.status,
        data: null,
        message: res.message,
      };
    }

    const match = (res.json.foods ?? []).find(
      (f) => f.gtinUpc?.replace(/^0+/, '') === code.replace(/^0+/, ''),
    );
    return {
      provider: this.id,
      status: 'OK',
      data: match ? mapUsdaFood(match, this.now()) : null,
    };
  }

  async getById(
    externalId: string,
    options?: ProviderLookupOptions,
  ): Promise<ProviderResult<CanonicalFoodItem | null>> {
    if (!this.apiKey) {
      return {
        provider: this.id,
        status: 'CONFIG_REQUIRED',
        data: null,
        message: 'USDA FoodData Central API key is required',
      };
    }
    const id = externalId.trim();
    if (!id) {
      return { provider: this.id, status: 'OK', data: null };
    }
    const url = `${this.baseUrl}/food/${encodeURIComponent(id)}?api_key=${encodeURIComponent(this.apiKey)}`;
    const res = await this.requestJson<UsdaFoodPayload>(url, options?.signal);
    if (!res.ok) {
      return {
        provider: this.id,
        status: res.status,
        data: null,
        message: res.message,
      };
    }
    if (res.status === 404 || res.json.fdcId === undefined) {
      return { provider: this.id, status: 'OK', data: null };
    }
    return {
      provider: this.id,
      status: 'OK',
      data: mapUsdaFood(res.json, this.now()),
    };
  }
}
