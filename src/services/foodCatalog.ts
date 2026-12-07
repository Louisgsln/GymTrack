import { z } from 'zod';
import type { Database } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  foodProviderIdSchema,
  foodReportReasonSchema,
  foodReportSchema,
  nutrientsSchema,
  type CanonicalFoodItem,
  type FoodProviderId,
  type FoodReport,
  type FoodReportStatus,
} from '../types/nutrition';
import { DomainError } from '../utils/errors';
import { CustomFoodService } from '../features/nutrition/providers/custom';
import { InternalFoodProvider } from '../features/nutrition/providers/internal';
import {
  detectBarcodeFormat,
  expandUpcEToUpcA,
  normalizeBarcode,
  normalizeFoodSearchText,
  parseBarcode,
  type FoodProvider,
  type ParsedBarcode,
  type ProviderStatus,
} from '../features/nutrition/providers/types';
import {
  DEFAULT_FOOD_CACHE_TTL_MS,
  findCachedByBarcode,
  searchFoodCache,
  upsertFoodCache,
} from './foodCache';

export {
  detectBarcodeFormat,
  expandUpcEToUpcA,
  normalizeBarcode,
  normalizeFoodSearchText,
  parseBarcode,
  type ParsedBarcode,
};

export function getFoodKey(
  food: Pick<CanonicalFoodItem, 'provider' | 'externalId' | 'id'>,
): string {
  return `${food.provider}:${food.externalId ?? food.id}`;
}

export interface SearchFoodsParams {
  query: string;
  limit?: number;
  offset?: number;
  customFoods?: CustomFoodService;
  internalProvider?: InternalFoodProvider;
  cacheDb?: Database;
  remoteProviders?: FoodProvider[];
  includeRemote?: boolean;
  isOnline?: () => boolean;
  now?: () => string;
  cacheTtlMs?: number;
  favoriteKeys?: Iterable<string>;
  recentKeys?: Iterable<string> | Record<string, string>;
  country?: string;
  language?: string;
  signal?: AbortSignal;
}

export interface FoodSearchItem {
  food: CanonicalFoodItem;
  foodKey: string;
  fromCache: boolean;
  isStale: boolean;
  score: number;
}

export interface FoodSearchResponse {
  items: FoodSearchItem[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  providerStatuses: Partial<Record<FoodProviderId, ProviderStatus>>;
  offline: boolean;
}

interface CandidateEntry {
  food: CanonicalFoodItem;
  foodKey: string;
  fromCache: boolean;
  isStale: boolean;
}

function toKeySet(
  input: Iterable<string> | Record<string, string> | undefined,
): Set<string> {
  if (!input) return new Set();
  const keys = Symbol.iterator in input ? input : Object.keys(input);
  const normalized = new Set<string>();
  for (const key of keys) {
    normalized.add(key.trim().toLowerCase());
  }
  return normalized;
}

function matchesKeySet(set: Set<string>, food: CanonicalFoodItem): boolean {
  if (set.size === 0) return false;
  if (set.has(getFoodKey(food).toLowerCase())) return true;
  if (set.has(food.id.toLowerCase())) return true;
  if (food.externalId && set.has(food.externalId.toLowerCase())) return true;
  return false;
}

function computeMatchScore(
  food: CanonicalFoodItem,
  normalizedQuery: string,
  queryTokens: string[],
  favorites: Set<string>,
  recents: Set<string>,
): number {
  let matchTier = 0;

  if (!normalizedQuery) {
    matchTier = 100;
  } else {
    const normalizedName = normalizeFoodSearchText(food.name);
    const nameWords = normalizedName.split(' ').filter(Boolean);
    const normalizedAliases = (food.aliases ?? []).map(normalizeFoodSearchText);
    const normalizedBrand = food.brand
      ? normalizeFoodSearchText(food.brand)
      : '';
    const cleanedBarcode = food.barcode?.replace(/[\s-]+/g, '') ?? '';

    if (normalizedName === normalizedQuery) {
      matchTier = 1000;
    } else if (
      cleanedBarcode &&
      cleanedBarcode === normalizedQuery.replace(/\s+/g, '')
    ) {
      matchTier = 950;
    } else if (normalizedName.startsWith(normalizedQuery)) {
      matchTier = 800;
    } else if (
      queryTokens.length > 0 &&
      queryTokens.every((token) =>
        nameWords.some((word) => word === token || word.startsWith(token)),
      )
    ) {
      matchTier = 650;
    } else if (normalizedName.includes(normalizedQuery)) {
      matchTier = 500;
    } else if (normalizedAliases.some((a) => a === normalizedQuery)) {
      matchTier = 480;
    } else if (normalizedAliases.some((a) => a.startsWith(normalizedQuery))) {
      matchTier = 420;
    } else if (
      queryTokens.length > 0 &&
      queryTokens.every((token) =>
        normalizedAliases.some((alias) =>
          alias
            .split(' ')
            .some((word) => word === token || word.startsWith(token)),
        ),
      )
    ) {
      matchTier = 380;
    } else if (
      normalizedBrand &&
      (normalizedBrand === normalizedQuery ||
        normalizedBrand.startsWith(normalizedQuery))
    ) {
      matchTier = 320;
    } else {
      const combined = [
        normalizedName,
        ...normalizedAliases,
        normalizedBrand,
        cleanedBarcode,
      ]
        .filter(Boolean)
        .join(' ');
      if (queryTokens.every((token) => combined.includes(token))) {
        matchTier = 240;
      } else {
        matchTier = 120;
      }
    }
  }

  let boost = 0;
  if (matchesKeySet(favorites, food)) boost += 250;
  if (matchesKeySet(recents, food)) boost += 150;
  if (food.provider === 'CUSTOM') boost += 40;
  boost += food.qualityScore * 0.5;

  return matchTier + boost;
}

function deduplicateCandidates(candidates: CandidateEntry[]): CandidateEntry[] {
  const byFoodKey = new Map<string, CandidateEntry>();
  for (const candidate of candidates) {
    const existing = byFoodKey.get(candidate.foodKey);
    if (!existing) {
      byFoodKey.set(candidate.foodKey, candidate);
      continue;
    }
    // Prefer fresh non-cache result over cached copy, then higher qualityScore.
    const preferNew =
      (existing.fromCache && !candidate.fromCache) ||
      (existing.isStale && !candidate.isStale) ||
      (existing.fromCache === candidate.fromCache &&
        candidate.food.qualityScore > existing.food.qualityScore);
    if (preferNew) {
      byFoodKey.set(candidate.foodKey, candidate);
    }
  }

  // Secondary dedup across external providers sharing the exact same barcode
  // (keep user's CUSTOM foods untouched alongside external records).
  const byExternalBarcode = new Map<string, CandidateEntry>();
  const result: CandidateEntry[] = [];

  for (const candidate of byFoodKey.values()) {
    const barcode = candidate.food.barcode;
    if (!barcode || candidate.food.provider === 'CUSTOM') {
      result.push(candidate);
      continue;
    }
    const existing = byExternalBarcode.get(barcode);
    if (!existing) {
      byExternalBarcode.set(barcode, candidate);
      continue;
    }
    const preferNew =
      (existing.isStale && !candidate.isStale) ||
      candidate.food.qualityScore > existing.food.qualityScore;
    if (preferNew) {
      byExternalBarcode.set(barcode, candidate);
    }
  }

  result.push(...byExternalBarcode.values());
  return result;
}

/**
 * Unified offline-first food search combining Custom (`user_foods`), Internal catalog,
 * SQLite `food_cache`, and optional online remote providers with deterministic ranking,
 * deduplication, and pagination.
 */
export async function searchFoods(
  params: SearchFoodsParams,
): Promise<FoodSearchResponse> {
  const limit = Math.max(1, params.limit ?? 20);
  const offset = Math.max(0, params.offset ?? 0);
  const online = params.isOnline ? params.isOnline() : true;
  const now = params.now ? params.now() : new Date().toISOString();
  const internal = params.internalProvider ?? new InternalFoodProvider();
  const providerStatuses: Partial<Record<FoodProviderId, ProviderStatus>> = {};
  const candidates: CandidateEntry[] = [];
  const fetchWindow = Math.max(50, limit + offset);

  // 1. Custom user foods (always local)
  if (params.customFoods) {
    const customRes = await params.customFoods.search(params.query, {
      limit: fetchWindow,
    });
    providerStatuses.CUSTOM = customRes.status;
    for (const food of customRes.data) {
      candidates.push({
        food,
        foodKey: getFoodKey(food),
        fromCache: false,
        isStale: false,
      });
    }
  }

  // 2. Internal starter catalog (always local)
  const internalRes = await internal.search(params.query, {
    limit: fetchWindow,
  });
  providerStatuses.INTERNAL = internalRes.status;
  for (const food of internalRes.data) {
    candidates.push({
      food,
      foodKey: getFoodKey(food),
      fromCache: false,
      isStale: false,
    });
  }

  // 3. SQLite food_cache (allow stale rows when offline)
  if (params.cacheDb) {
    const cachedRows = await searchFoodCache(
      params.cacheDb,
      params.query,
      fetchWindow,
      { now, allowStale: !online },
    );
    for (const item of cachedRows) {
      candidates.push({
        food: item.food,
        foodKey: getFoodKey(item.food),
        fromCache: true,
        isStale: item.isStale,
      });
    }
  }

  // 4. Optional online remote providers
  const remoteProviders = params.remoteProviders ?? [];
  const shouldQueryRemote =
    params.includeRemote !== false &&
    remoteProviders.length > 0 &&
    params.query.trim().length > 0;

  if (shouldQueryRemote) {
    if (!online) {
      for (const provider of remoteProviders) {
        providerStatuses[provider.id] = 'OFFLINE';
      }
    } else {
      const results = await Promise.all(
        remoteProviders.map((provider) =>
          provider.search(params.query, {
            limit: Math.min(30, limit + offset),
            country: params.country,
            language: params.language,
            signal: params.signal,
          }),
        ),
      );
      for (const res of results) {
        providerStatuses[res.provider] = res.status;
        if (res.status === 'OK') {
          for (const food of res.data) {
            candidates.push({
              food,
              foodKey: getFoodKey(food),
              fromCache: false,
              isStale: false,
            });
            if (params.cacheDb) {
              await upsertFoodCache(params.cacheDb, food, {
                now,
                ttlMs: params.cacheTtlMs ?? DEFAULT_FOOD_CACHE_TTL_MS,
              });
            }
          }
        }
      }
    }
  }

  const normalizedQuery = normalizeFoodSearchText(params.query);
  const queryTokens = normalizedQuery
    ? normalizedQuery.split(' ').filter(Boolean)
    : [];
  const favorites = toKeySet(params.favoriteKeys);
  const recents = toKeySet(params.recentKeys);

  const deduped = deduplicateCandidates(candidates);
  const ranked: FoodSearchItem[] = deduped
    .map((entry) => ({
      ...entry,
      score: computeMatchScore(
        entry.food,
        normalizedQuery,
        queryTokens,
        favorites,
        recents,
      ),
    }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        normalizeFoodSearchText(a.food.name).localeCompare(
          normalizeFoodSearchText(b.food.name),
        ) ||
        a.foodKey.localeCompare(b.foodKey),
    );

  const page = ranked.slice(offset, offset + limit);
  return {
    items: page,
    total: ranked.length,
    limit,
    offset,
    hasMore: offset + page.length < ranked.length,
    providerStatuses,
    offline: !online,
  };
}

export interface BarcodeLookupOptions {
  customFoods?: CustomFoodService;
  cacheDb?: Database;
  remoteProviders?: FoodProvider[];
  isOnline?: () => boolean;
  now?: () => string;
  cacheTtlMs?: number;
  country?: string;
  language?: string;
  signal?: AbortSignal;
}

export interface BarcodeLookupResult {
  barcode: string;
  food: CanonicalFoodItem | null;
  source: FoodProviderId | 'CACHE' | null;
  stale: boolean;
  providerStatuses: Partial<Record<FoodProviderId, ProviderStatus>>;
  notFound: boolean;
}

/**
 * Unified barcode lookup flow: validates checksum, then checks Custom → SQLite cache →
 * Remote providers (caching remote hits in `food_cache`), with stale-cache fallback offline.
 */
export async function lookupBarcode(
  barcode: string,
  options: BarcodeLookupOptions = {},
): Promise<BarcodeLookupResult> {
  const normalized = normalizeBarcode(barcode);
  const online = options.isOnline ? options.isOnline() : true;
  const now = options.now ? options.now() : new Date().toISOString();
  const providerStatuses: Partial<Record<FoodProviderId, ProviderStatus>> = {};

  // 1. User custom foods first (private & offline-first)
  if (options.customFoods) {
    const customRes = await options.customFoods.lookupBarcode(normalized);
    providerStatuses.CUSTOM = customRes.status;
    if (customRes.data) {
      return {
        barcode: normalized,
        food: customRes.data,
        source: 'CUSTOM',
        stale: false,
        providerStatuses,
        notFound: false,
      };
    }
  }

  // 2. Local SQLite food_cache
  let staleCached: CanonicalFoodItem | null = null;
  if (options.cacheDb) {
    const cached = await findCachedByBarcode(options.cacheDb, normalized, {
      now,
      allowStale: true,
    });
    if (cached && !cached.isStale) {
      return {
        barcode: normalized,
        food: cached.food,
        source: 'CACHE',
        stale: false,
        providerStatuses,
        notFound: false,
      };
    }
    if (cached && cached.isStale) {
      staleCached = cached.food;
    }
  }

  // 3. Online remote providers (barcode-capable only)
  const barcodeProviders = (options.remoteProviders ?? []).filter(
    (p) => p.supportsBarcode,
  );
  if (barcodeProviders.length > 0) {
    if (!online) {
      for (const provider of barcodeProviders) {
        providerStatuses[provider.id] = 'OFFLINE';
      }
    } else {
      for (const provider of barcodeProviders) {
        const res = await provider.lookupBarcode(normalized, {
          country: options.country,
          language: options.language,
          signal: options.signal,
        });
        providerStatuses[provider.id] = res.status;
        if (res.status === 'OK' && res.data) {
          if (options.cacheDb) {
            await upsertFoodCache(options.cacheDb, res.data, {
              now,
              ttlMs: options.cacheTtlMs ?? DEFAULT_FOOD_CACHE_TTL_MS,
            });
          }
          return {
            barcode: normalized,
            food: res.data,
            source: provider.id,
            stale: false,
            providerStatuses,
            notFound: false,
          };
        }
      }
    }
  }

  // 4. Stale cache fallback when offline or remote unavailable/missing
  if (staleCached) {
    return {
      barcode: normalized,
      food: staleCached,
      source: 'CACHE',
      stale: true,
      providerStatuses,
      notFound: false,
    };
  }

  return {
    barcode: normalized,
    food: null,
    source: null,
    stale: false,
    providerStatuses,
    notFound: true,
  };
}

const submitFoodReportInputSchema = z.object({
  provider: foodProviderIdSchema,
  externalId: z.string().trim().min(1).max(160),
  barcode: z.string().trim().min(1).max(40).optional(),
  foodName: z.string().trim().min(1).max(160),
  reason: foodReportReasonSchema,
  suggestedNutrients: nutrientsSchema.optional(),
  comment: z.string().trim().max(2000).optional(),
});

export type SubmitFoodReportInput = z.input<typeof submitFoodReportInputSchema>;

/** Submit a food data correction report (§60) persisted atomically to `food_reports`. */
export async function submitFoodReport(
  repo: EntityRepository,
  ownerId: string,
  input: SubmitFoodReportInput,
): Promise<FoodReport> {
  if (ownerId !== repo.ownerId) {
    throw new DomainError('NOT_FOUND');
  }
  const parsed = submitFoodReportInputSchema.parse(input);
  const normalizedCode = parsed.barcode
    ? normalizeBarcode(parsed.barcode)
    : undefined;

  return repo.db.transaction((tx) => {
    const report = foodReportSchema.parse({
      ...repo.base(),
      provider: parsed.provider,
      externalId: parsed.externalId,
      barcode: normalizedCode,
      foodName: parsed.foodName,
      reason: parsed.reason,
      suggestedNutrients: parsed.suggestedNutrients,
      comment: parsed.comment,
      status: 'PENDING',
    });
    return repo.save('food_reports', report, tx);
  });
}

/** List food correction reports owned by `ownerId`, newest first. */
export async function listFoodReports(
  repo: EntityRepository,
  ownerId: string,
  options?: { status?: FoodReportStatus; provider?: FoodProviderId },
): Promise<FoodReport[]> {
  if (ownerId !== repo.ownerId) {
    throw new DomainError('NOT_FOUND');
  }
  const all = await repo.list('food_reports');
  return all
    .filter(
      (report) =>
        (!options?.status || report.status === options.status) &&
        (!options?.provider || report.provider === options.provider),
    )
    .sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
    );
}

export interface FoodCatalogServiceConfig {
  repo: EntityRepository;
  customFoods?: CustomFoodService;
  internalProvider?: InternalFoodProvider;
  remoteProviders?: FoodProvider[];
  isOnline?: () => boolean;
  cacheTtlMs?: number;
}

export class FoodCatalogService {
  readonly customFoods: CustomFoodService;
  readonly internalProvider: InternalFoodProvider;
  private readonly repo: EntityRepository;
  private readonly remoteProviders: FoodProvider[];
  private readonly isOnline: () => boolean;
  private readonly cacheTtlMs: number;

  constructor(config: FoodCatalogServiceConfig) {
    this.repo = config.repo;
    this.customFoods = config.customFoods ?? new CustomFoodService(config.repo);
    this.internalProvider =
      config.internalProvider ?? new InternalFoodProvider();
    this.remoteProviders = config.remoteProviders ?? [];
    this.isOnline = config.isOnline ?? (() => true);
    this.cacheTtlMs = config.cacheTtlMs ?? DEFAULT_FOOD_CACHE_TTL_MS;
  }

  searchFoods(
    params: Omit<
      SearchFoodsParams,
      | 'customFoods'
      | 'internalProvider'
      | 'cacheDb'
      | 'remoteProviders'
      | 'isOnline'
      | 'now'
      | 'cacheTtlMs'
    > &
      Partial<
        Pick<
          SearchFoodsParams,
          'remoteProviders' | 'isOnline' | 'cacheTtlMs' | 'includeRemote'
        >
      >,
  ): Promise<FoodSearchResponse> {
    return searchFoods({
      ...params,
      customFoods: this.customFoods,
      internalProvider: this.internalProvider,
      cacheDb: this.repo.db,
      remoteProviders: params.remoteProviders ?? this.remoteProviders,
      isOnline: params.isOnline ?? this.isOnline,
      now: () => this.repo.runtime.now(),
      cacheTtlMs: params.cacheTtlMs ?? this.cacheTtlMs,
    });
  }

  lookupBarcode(
    barcode: string,
    options?: Partial<BarcodeLookupOptions>,
  ): Promise<BarcodeLookupResult> {
    return lookupBarcode(barcode, {
      customFoods: this.customFoods,
      cacheDb: this.repo.db,
      remoteProviders: options?.remoteProviders ?? this.remoteProviders,
      isOnline: options?.isOnline ?? this.isOnline,
      now: options?.now ?? (() => this.repo.runtime.now()),
      cacheTtlMs: options?.cacheTtlMs ?? this.cacheTtlMs,
      country: options?.country,
      language: options?.language,
      signal: options?.signal,
    });
  }

  submitFoodReport(input: SubmitFoodReportInput): Promise<FoodReport> {
    return submitFoodReport(this.repo, this.repo.ownerId, input);
  }

  listFoodReports(options?: {
    status?: FoodReportStatus;
    provider?: FoodProviderId;
  }): Promise<FoodReport[]> {
    return listFoodReports(this.repo, this.repo.ownerId, options);
  }
}
