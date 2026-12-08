import {
  authenticateBearerRequest,
  corsPreflightResponse,
  enforceRateLimit,
  errorResponse,
  InMemoryRateLimiter,
  jsonResponse,
  registerEdgeHandler,
  type EnvRecord,
  type TokenVerifier,
} from '../_shared/http';

export const USDA_FDC_BASE_URL = 'https://api.nal.usda.gov/fdc/v1';
const DEFAULT_PAGE_SIZE = 10;
const MIN_PAGE_SIZE = 1;
const MAX_PAGE_SIZE = 25;
const MAX_QUERY_LENGTH = 120;
const DEFAULT_TIMEOUT_MS = 8_000;

const defaultUsdaProxyRateLimiter = new InMemoryRateLimiter({
  maxRequests: 60,
  windowMs: 60_000,
});

export function resetUsdaProxyRateLimiter(): void {
  defaultUsdaProxyRateLimiter.reset();
}

interface UsdaRawNutrient {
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

interface UsdaRawFood {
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
  foodNutrients?: UsdaRawNutrient[];
}

interface UsdaSearchResponse {
  totalHits?: number;
  foods?: UsdaRawFood[];
}

export interface NormalizedNutrientValue {
  amount: number;
  unit: string;
}

export interface NormalizedUsdaFood {
  provider: 'usda_fdc';
  fdcId: number;
  name: string;
  brand: string | null;
  gtinUpc: string | null;
  dataType: string | null;
  category: string | null;
  servingSize: number | null;
  servingSizeUnit: string | null;
  householdServing: string | null;
  nutrients: Record<string, NormalizedNutrientValue>;
}

export interface UsdaProxyDeps {
  fetchFn?: typeof fetch;
  authFetchFn?: typeof fetch;
  verifyToken?: TokenVerifier;
  rateLimiter?: InMemoryRateLimiter;
  timeoutMs?: number;
}

const NUTRIENT_BY_ID: Readonly<
  Record<number, readonly [key: string, defaultUnit: string]>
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
  1106: ['vitamin_a', 'µg'],
  1162: ['vitamin_c', 'mg'],
  1114: ['vitamin_d', 'µg'],
  1178: ['vitamin_b12', 'µg'],
};

const NUTRIENT_BY_NUMBER: Readonly<
  Record<string, readonly [key: string, defaultUnit: string]>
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
  '320': ['vitamin_a', 'µg'],
  '401': ['vitamin_c', 'mg'],
  '328': ['vitamin_d', 'µg'],
  '418': ['vitamin_b12', 'µg'],
};

function normalizeUnit(raw: string | undefined, fallback: string): string {
  const upper = raw?.trim().toUpperCase();
  if (upper === 'KCAL') return 'kcal';
  if (upper === 'KJ') return 'kJ';
  if (upper === 'G') return 'g';
  if (upper === 'MG') return 'mg';
  if (upper === 'UG' || upper === 'MCG' || upper === 'µG' || upper === 'ΜG') {
    return 'µg';
  }
  return fallback;
}

function normalizeFood(raw: UsdaRawFood): NormalizedUsdaFood | null {
  if (
    typeof raw.fdcId !== 'number' ||
    !Number.isInteger(raw.fdcId) ||
    raw.fdcId <= 0
  ) {
    return null;
  }
  const name =
    typeof raw.description === 'string' ? raw.description.trim() : '';
  if (name.length === 0) {
    return null;
  }

  const nutrients: Record<string, NormalizedNutrientValue> = {};
  if (Array.isArray(raw.foodNutrients)) {
    for (const entry of raw.foodNutrients) {
      const id = entry.nutrientId ?? entry.nutrient?.id;
      const num = entry.nutrientNumber ?? entry.nutrient?.number;
      const mapping =
        (typeof id === 'number' ? NUTRIENT_BY_ID[id] : undefined) ??
        (typeof num === 'string' ? NUTRIENT_BY_NUMBER[num.trim()] : undefined);
      if (!mapping) {
        continue;
      }
      const rawValue = entry.value ?? entry.amount;
      if (
        typeof rawValue !== 'number' ||
        !Number.isFinite(rawValue) ||
        rawValue < 0
      ) {
        continue;
      }
      const [key, defaultUnit] = mapping;
      const unit = normalizeUnit(
        entry.unitName ?? entry.nutrient?.unitName,
        defaultUnit,
      );
      nutrients[key] = {
        amount: Math.round(rawValue * 100) / 100,
        unit,
      };
    }
  }

  const category =
    typeof raw.foodCategory === 'string'
      ? raw.foodCategory.trim() || null
      : typeof raw.foodCategory?.description === 'string'
        ? raw.foodCategory.description.trim() || null
        : null;

  const brand =
    (typeof raw.brandName === 'string' && raw.brandName.trim()) ||
    (typeof raw.brandOwner === 'string' && raw.brandOwner.trim()) ||
    null;

  return {
    provider: 'usda_fdc',
    fdcId: raw.fdcId,
    name,
    brand,
    gtinUpc:
      typeof raw.gtinUpc === 'string' && raw.gtinUpc.trim()
        ? raw.gtinUpc.trim()
        : null,
    dataType:
      typeof raw.dataType === 'string' && raw.dataType.trim()
        ? raw.dataType.trim()
        : null,
    category,
    servingSize:
      typeof raw.servingSize === 'number' &&
      Number.isFinite(raw.servingSize) &&
      raw.servingSize > 0
        ? raw.servingSize
        : null,
    servingSizeUnit:
      typeof raw.servingSizeUnit === 'string' && raw.servingSizeUnit.trim()
        ? raw.servingSizeUnit.trim()
        : null,
    householdServing:
      typeof raw.householdServingFullText === 'string' &&
      raw.householdServingFullText.trim()
        ? raw.householdServingFullText.trim()
        : null,
    nutrients,
  };
}

function parsePageSize(raw: string | null): number | null {
  if (raw === null || raw.trim() === '') {
    return DEFAULT_PAGE_SIZE;
  }
  if (!/^\d+$/.test(raw.trim())) {
    return null;
  }
  const value = Number(raw.trim());
  if (
    !Number.isInteger(value) ||
    value < MIN_PAGE_SIZE ||
    value > MAX_PAGE_SIZE
  ) {
    return null;
  }
  return value;
}

export async function handleUsdaProxyRequest(
  request: Request,
  env: EnvRecord,
  deps?: UsdaProxyDeps,
): Promise<Response> {
  const cors = { request, env };
  if (request.method === 'OPTIONS') {
    return corsPreflightResponse(request, env);
  }
  if (request.method !== 'GET') {
    return errorResponse(
      405,
      'METHOD_NOT_ALLOWED',
      'Only GET requests are supported.',
      undefined,
      cors,
    );
  }

  const auth = await authenticateBearerRequest(request, env, {
    verifyToken: deps?.verifyToken,
    authFetchFn: deps?.authFetchFn,
  });
  if (!auth.ok) {
    return auth.response;
  }

  const rateLimited = enforceRateLimit(
    deps?.rateLimiter ?? defaultUsdaProxyRateLimiter,
    request,
    env,
    auth.ownerId,
  );
  if (rateLimited) {
    return rateLimited;
  }

  const apiKey = env.USDA_API_KEY?.trim() ?? '';
  if (apiKey.length === 0) {
    return errorResponse(
      503,
      'CONFIG_REQUIRED',
      'USDA FoodData Central API key is not configured on the server.',
      undefined,
      cors,
    );
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(request.url);
  } catch {
    return errorResponse(
      400,
      'INVALID_URL',
      'Malformed request URL.',
      undefined,
      cors,
    );
  }

  const fdcIdParam = parsedUrl.searchParams.get('fdcId')?.trim() ?? '';
  const queryParam = parsedUrl.searchParams.get('q')?.trim() ?? '';
  const fetchFn = deps?.fetchFn ?? fetch;
  const timeoutMs = deps?.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (fdcIdParam.length > 0) {
    if (!/^\d{1,12}$/.test(fdcIdParam)) {
      return errorResponse(
        400,
        'INVALID_PARAMETER',
        'fdcId must be a positive integer.',
        undefined,
        cors,
      );
    }

    const upstreamUrl = new URL(`${USDA_FDC_BASE_URL}/food/${fdcIdParam}`);
    upstreamUrl.searchParams.set('api_key', apiKey);

    try {
      const upstreamResponse = await fetchFn(upstreamUrl.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (upstreamResponse.status === 404) {
        return errorResponse(
          404,
          'NOT_FOUND',
          'Food item not found in USDA FoodData Central.',
          undefined,
          cors,
        );
      }
      if (!upstreamResponse.ok) {
        return errorResponse(
          502,
          'UPSTREAM_ERROR',
          `USDA FoodData Central returned HTTP ${upstreamResponse.status}.`,
          undefined,
          cors,
        );
      }

      const rawFood = (await upstreamResponse.json()) as UsdaRawFood;
      const item = normalizeFood(rawFood);
      if (!item) {
        return errorResponse(
          502,
          'UPSTREAM_INVALID_PAYLOAD',
          'Unable to normalize USDA food item.',
          undefined,
          cors,
        );
      }

      return jsonResponse(
        200,
        {
          provider: 'usda_fdc',
          item,
        },
        undefined,
        cors,
      );
    } catch {
      return errorResponse(
        502,
        'UPSTREAM_UNAVAILABLE',
        'Unable to reach USDA FoodData Central.',
        undefined,
        cors,
      );
    }
  }

  if (queryParam.length === 0 || queryParam.length > MAX_QUERY_LENGTH) {
    return errorResponse(
      400,
      'INVALID_QUERY',
      `Provide either a non-empty "q" (max ${MAX_QUERY_LENGTH} chars) or "fdcId" parameter.`,
      undefined,
      cors,
    );
  }

  const pageSize = parsePageSize(parsedUrl.searchParams.get('pageSize'));
  if (pageSize === null) {
    return errorResponse(
      400,
      'INVALID_PARAMETER',
      `pageSize must be an integer between ${MIN_PAGE_SIZE} and ${MAX_PAGE_SIZE}.`,
      undefined,
      cors,
    );
  }

  const upstreamUrl = new URL(`${USDA_FDC_BASE_URL}/foods/search`);
  upstreamUrl.searchParams.set('query', queryParam);
  upstreamUrl.searchParams.set('pageSize', String(pageSize));
  upstreamUrl.searchParams.set('api_key', apiKey);

  try {
    const upstreamResponse = await fetchFn(upstreamUrl.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!upstreamResponse.ok) {
      return errorResponse(
        502,
        'UPSTREAM_ERROR',
        `USDA FoodData Central returned HTTP ${upstreamResponse.status}.`,
        undefined,
        cors,
      );
    }

    const payload = (await upstreamResponse.json()) as UsdaSearchResponse;
    const rawFoods = Array.isArray(payload.foods) ? payload.foods : [];
    const items: NormalizedUsdaFood[] = [];
    for (const rawFood of rawFoods) {
      const normalized = normalizeFood(rawFood);
      if (normalized) {
        items.push(normalized);
      }
    }

    return jsonResponse(
      200,
      {
        provider: 'usda_fdc',
        query: queryParam,
        pageSize,
        totalHits:
          typeof payload.totalHits === 'number'
            ? payload.totalHits
            : items.length,
        items,
      },
      undefined,
      cors,
    );
  } catch {
    return errorResponse(
      502,
      'UPSTREAM_UNAVAILABLE',
      'Unable to reach USDA FoodData Central.',
      undefined,
      cors,
    );
  }
}

registerEdgeHandler(handleUsdaProxyRequest);
