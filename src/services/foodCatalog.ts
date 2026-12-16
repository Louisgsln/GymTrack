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
import { searchFrProducts } from '../features/nutrition/providers/frProducts';
import {
  buildFoodQuery,
  foodMatchScore,
  getCachedFoodTextIndex,
  STARTER_BONUS,
  type FoodQuery,
} from '../features/nutrition/providers/matching';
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
  upsertFoodCachePage,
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
  /** Independent of local pagination. Only advanced on explicit online searches. */
  remoteOffset?: number;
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
  nextRemoteOffset?: number;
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

// A small, varied home shelf for new users. Personal favorites and recents outrank it.
const QUICK_PICKS = [
  'banana',
  'whole-egg',
  'chicken-breast-cooked',
  'skyr-plain',
  'rolled-oats',
  'white-rice-cooked',
  'avocado',
  'almonds',
  'whey-isolate',
  'salmon-cooked',
];

function computeMatchScore(
  food: CanonicalFoodItem,
  query: FoodQuery,
  favorites: Set<string>,
  recents: Set<string>,
): number {
  let boost = 0;
  if (matchesKeySet(favorites, food)) boost += 250;
  if (matchesKeySet(recents, food)) boost += 150;
  if (food.provider === 'CUSTOM') boost += 40;
  if (!query.text) {
    const pick =
      food.provider === 'INTERNAL'
        ? QUICK_PICKS.indexOf(food.externalId ?? '')
        : -1;
    return boost + 100 + (pick < 0 ? 0 : 100 - pick);
  }
  if (food.provider === 'INTERNAL' && !food.externalId?.startsWith('ciqual-')) {
    boost += STARTER_BONUS;
  }
  // Keep the text score consistent with every source's pre-pagination ranking.
  // Quality is used for duplicate records, not to reshuffle earlier pages.
  return foodMatchScore(getCachedFoodTextIndex(food), query) + boost;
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
  for (const candidate of byFoodKey.values()) {
    const barcode = candidate.food.barcode;
    if (!barcode || candidate.food.provider === 'CUSTOM') continue;
    const existing = byExternalBarcode.get(barcode);
    if (!existing) {
      byExternalBarcode.set(barcode, candidate);
      continue;
    }
    const preferNew =
      (existing.food.provider === 'INTERNAL' &&
        candidate.food.provider === 'OPEN_FOOD_FACTS') ||
      (existing.isStale && !candidate.isStale) ||
      candidate.food.qualityScore > existing.food.qualityScore;
    if (preferNew) {
      byExternalBarcode.set(barcode, candidate);
    }
  }

  // Keep source order so barcode products do not move to the end of every page.
  return [...byFoodKey.values()].filter(
    ({ food }) =>
      !food.barcode ||
      food.provider === 'CUSTOM' ||
      byExternalBarcode.get(food.barcode)?.food === food,
  );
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
  // Ask for one extra result so a full page does not hide the rest of the catalog.
  const fetchWindow = Math.max(50, limit + offset + 1);
  const query = buildFoodQuery(params.query);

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
  let nextRemoteOffset: number | undefined;
  const remotePageSize = 20;
  const shouldQueryRemote =
    params.includeRemote !== false &&
    remoteProviders.length > 0 &&
    query.text.length > 0;

  if (shouldQueryRemote) {
    if (!online) {
      for (const provider of remoteProviders) {
        providerStatuses[provider.id] = 'OFFLINE';
      }
    } else {
      const results = await Promise.all(
        remoteProviders.map((provider) =>
          provider.search(params.query, {
            limit: remotePageSize,
            offset: params.remoteOffset ?? 0,
            country: params.country,
            language: params.language,
            signal: params.signal,
          }),
        ),
      );
      for (const res of results) {
        providerStatuses[res.provider] = res.status;
        if (res.status === 'OK') {
          if (res.hasMore)
            nextRemoteOffset = (params.remoteOffset ?? 0) + remotePageSize;
          for (const food of res.data) {
            candidates.push({
              food,
              foodKey: getFoodKey(food),
              fromCache: false,
              isStale: false,
            });
          }
          if (params.cacheDb && !params.signal?.aborted) {
            await upsertFoodCachePage(params.cacheDb, res.data, {
              now,
              ttlMs: params.cacheTtlMs ?? DEFAULT_FOOD_CACHE_TTL_MS,
            });
          }
        }
      }
    }
  }

  // The bundled French selection is a fallback. Prefer barcode lookups, network
  // responses, and cached products which may carry more recent nutrition data.
  // The first letter already has fast suggestions from the staple foods and cache.
  if (params.country?.toLowerCase() === 'fr' && query.text.length >= 2) {
    const knownKeys = new Set(candidates.map((entry) => entry.foodKey));
    const knownBarcodes = new Set(
      candidates.flatMap(({ food }) =>
        food.barcode && food.provider === 'OPEN_FOOD_FACTS'
          ? [food.barcode]
          : [],
      ),
    );
    for (const food of searchFrProducts(params.query, fetchWindow)) {
      const foodKey = getFoodKey(food);
      if (
        knownKeys.has(foodKey) ||
        (food.barcode && knownBarcodes.has(food.barcode))
      )
        continue;
      candidates.push({ food, foodKey, fromCache: false, isStale: false });
    }
  }
  const favorites = toKeySet(params.favoriteKeys);
  const recents = toKeySet(params.recentKeys);

  const deduped = deduplicateCandidates(candidates);
  const ranked: FoodSearchItem[] = deduped
    .map((entry) => ({
      ...entry,
      score: computeMatchScore(entry.food, query, favorites, recents),
    }))
    .sort((a, b) => b.score - a.score);

  const page = ranked.slice(offset, offset + limit);
  return {
    items: page,
    nextRemoteOffset,
    total: ranked.length,
    limit,
    offset,
    hasMore:
      nextRemoteOffset !== undefined || offset + page.length < ranked.length,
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
 * Bundled products → Remote providers, with stale-cache fallback offline.
 */
export async function lookupBarcode(
  barcode: string,
  options: BarcodeLookupOptions = {},
): Promise<BarcodeLookupResult> {
  const normalized = normalizeBarcode(barcode);
  // The same retail code can be scanned as UPC-A or zero-prefixed EAN-13.
  // Prefer the exact scan within each source and preserve stored identifiers.
  const codes = [normalized];
  if (normalized.length === 12) codes.push('0' + normalized);
  else if (normalized.length === 13 && normalized.startsWith('0'))
    codes.push(normalized.slice(1));
  const online = options.isOnline ? options.isOnline() : true;
  const now = options.now ? options.now() : new Date().toISOString();
  const providerStatuses: Partial<Record<FoodProviderId, ProviderStatus>> = {};

  // 1. User custom foods first (private & offline-first)
  if (options.customFoods) {
    for (const code of codes) {
      const customRes = await options.customFoods.lookupBarcode(code);
      providerStatuses.CUSTOM = customRes.status;
      if (!customRes.data) continue;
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
    for (const code of codes) {
      const cached = await findCachedByBarcode(options.cacheDb, code, {
        now,
        allowStale: true,
      });
      if (!cached) continue;
      if (cached.isStale) {
        staleCached ??= cached.food;
        continue;
      }
      return {
        barcode: normalized,
        food: cached.food,
        source: 'CACHE',
        stale: false,
        providerStatuses,
        notFound: false,
      };
    }
  }

  // 3. The text search accepts partial barcodes, a scan must match every digit.
  if (options.country?.toLowerCase() === 'fr') {
    for (const code of codes) {
      const product = searchFrProducts(code, 1)[0];
      if (product?.barcode !== code) continue;
      return {
        barcode: normalized,
        food: product,
        source: product.provider,
        stale: false,
        providerStatuses,
        notFound: false,
      };
    }
  }

  // 4. Online remote providers (barcode-capable only)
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
        for (const code of codes) {
          const res = await provider.lookupBarcode(code, {
            country: options.country,
            language: options.language,
            signal: options.signal,
          });
          providerStatuses[provider.id] = res.status;
          if (res.status !== 'OK' || options.signal?.aborted) break;
          if (!res.data) continue;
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

  // 5. Stale cache fallback when offline or remote unavailable/missing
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
