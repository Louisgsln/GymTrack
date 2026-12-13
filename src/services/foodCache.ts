import type { Database, SqlConnection } from '../database/connection';
import {
  buildFoodQuery,
  foodMatchScore,
  indexFoodText,
} from '../features/nutrition/providers/matching';
import {
  canonicalFoodItemSchema,
  foodCacheEntrySchema,
  type CanonicalFoodItem,
  type FoodCacheEntry,
  type FoodProviderId,
} from '../types/nutrition';
import { normalizeFoodSearchText } from '../features/nutrition/providers/types';

/** Default cache freshness window: 14 days. Stale rows remain usable offline. */
export const DEFAULT_FOOD_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export interface UpsertFoodCacheOptions {
  now?: string;
  ttlMs?: number;
  expiresAt?: string;
  providerRevision?: string | null;
}

export interface ReadFoodCacheOptions {
  now?: string;
  allowStale?: boolean;
}

export interface CachedFoodLookup {
  entry: FoodCacheEntry;
  food: CanonicalFoodItem;
  isStale: boolean;
}

export interface FoodCacheStats {
  totalCount: number;
  freshCount: number;
  staleCount: number;
  byProvider: Partial<Record<FoodProviderId, number>>;
}

interface FoodCacheRow {
  cache_key: string;
  provider: string;
  external_id: string;
  barcode: string | null;
  name: string;
  normalized_name: string;
  brand: string | null;
  country: string | null;
  language: string | null;
  quality_score: number;
  quality_label: string;
  payload: string;
  last_synced_at: string;
  provider_revision: string | null;
  expires_at: string;
}

export function makeFoodCacheKey(
  provider: FoodProviderId,
  externalId: string,
): string {
  return `${provider}:${externalId}`;
}

function rowToCachedLookup(row: FoodCacheRow, now: string): CachedFoodLookup {
  const payload = JSON.parse(row.payload);
  const entry = foodCacheEntrySchema.parse({
    cacheKey: row.cache_key,
    provider: row.provider,
    externalId: row.external_id,
    barcode: row.barcode,
    name: row.name,
    normalizedName: row.normalized_name,
    brand: row.brand,
    country: row.country,
    language: row.language,
    qualityScore: row.quality_score,
    qualityLabel: row.quality_label,
    payload,
    lastSyncedAt: row.last_synced_at,
    providerRevision: row.provider_revision,
    expiresAt: row.expires_at,
  });

  return {
    entry,
    food: entry.payload,
    isStale: entry.expiresAt <= now,
  };
}

function computeExpiresAt(nowIso: string, ttlMs: number): string {
  const baseMs = Date.parse(nowIso);
  const safeTtl = Math.max(1000, ttlMs);
  return new Date(
    (Number.isFinite(baseMs) ? baseMs : Date.now()) + safeTtl,
  ).toISOString();
}

export async function upsertFoodCache(
  db: Database,
  food: CanonicalFoodItem,
  options: UpsertFoodCacheOptions = {},
): Promise<FoodCacheEntry> {
  return db.transaction((tx) => writeFoodCache(tx, food, options));
}

/** A search result page needs only one commit on the device. */
export async function upsertFoodCachePage(
  db: Database,
  foods: CanonicalFoodItem[],
  options: UpsertFoodCacheOptions = {},
): Promise<void> {
  if (!foods.length) return;
  await db.transaction(async (tx) => {
    for (const food of foods) await writeFoodCache(tx, food, options);
  });
}

async function writeFoodCache(
  tx: SqlConnection,
  food: CanonicalFoodItem,
  options: UpsertFoodCacheOptions,
): Promise<FoodCacheEntry> {
  const validated = canonicalFoodItemSchema.parse(food);
  const externalId = validated.externalId ?? validated.id;
  const cacheKey = makeFoodCacheKey(validated.provider, externalId);
  const now = options.now ?? new Date().toISOString();
  const expiresAt =
    options.expiresAt ??
    computeExpiresAt(now, options.ttlMs ?? DEFAULT_FOOD_CACHE_TTL_MS);
  const normalizedName =
    normalizeFoodSearchText(validated.name) || validated.name.toLowerCase();

  const entry = foodCacheEntrySchema.parse({
    cacheKey,
    provider: validated.provider,
    externalId,
    barcode: validated.barcode ?? null,
    name: validated.name,
    normalizedName,
    brand: validated.brand ?? null,
    country: validated.country ?? null,
    language: validated.language ?? null,
    qualityScore: validated.qualityScore,
    qualityLabel: validated.qualityLabel,
    payload: validated,
    lastSyncedAt: now,
    providerRevision: options.providerRevision ?? null,
    expiresAt,
  });

  await tx.run(
    `INSERT INTO food_cache (
        cache_key, provider, external_id, barcode, name, normalized_name,
        brand, country, language, quality_score, quality_label,
        payload, last_synced_at, provider_revision, expires_at
      ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(cache_key) DO UPDATE SET
        barcode = excluded.barcode,
        name = excluded.name,
        normalized_name = excluded.normalized_name,
        brand = excluded.brand,
        country = excluded.country,
        language = excluded.language,
        quality_score = excluded.quality_score,
        quality_label = excluded.quality_label,
        payload = excluded.payload,
        last_synced_at = excluded.last_synced_at,
        provider_revision = excluded.provider_revision,
        expires_at = excluded.expires_at`,
    [
      entry.cacheKey,
      entry.provider,
      entry.externalId,
      entry.barcode,
      entry.name,
      entry.normalizedName,
      entry.brand,
      entry.country,
      entry.language,
      entry.qualityScore,
      entry.qualityLabel,
      JSON.stringify(entry.payload),
      entry.lastSyncedAt,
      entry.providerRevision,
      entry.expiresAt,
    ],
  );

  return entry;
}

export async function getCachedFood(
  db: Database,
  provider: FoodProviderId,
  externalId: string,
  options: ReadFoodCacheOptions = {},
): Promise<CachedFoodLookup | null> {
  const now = options.now ?? new Date().toISOString();
  const row = await db.first<FoodCacheRow>(
    'SELECT * FROM food_cache WHERE provider = ? AND external_id = ?',
    [provider, externalId],
  );
  if (!row) return null;
  const lookup = rowToCachedLookup(row, now);
  if (lookup.isStale && !options.allowStale) {
    return null;
  }
  return lookup;
}

export async function findCachedByBarcode(
  db: Database,
  barcode: string,
  options: ReadFoodCacheOptions = {},
): Promise<CachedFoodLookup | null> {
  const now = options.now ?? new Date().toISOString();
  const rows = await db.all<FoodCacheRow>(
    `SELECT * FROM food_cache
     WHERE barcode = ?
     ORDER BY (expires_at > ?) DESC, quality_score DESC, last_synced_at DESC`,
    [barcode, now],
  );
  for (const row of rows) {
    const lookup = rowToCachedLookup(row, now);
    if (!lookup.isStale || options.allowStale) {
      return lookup;
    }
  }
  return null;
}

export async function searchFoodCache(
  db: Database,
  query: string,
  limit = 20,
  options: ReadFoodCacheOptions = {},
): Promise<CachedFoodLookup[]> {
  const now = options.now ?? new Date().toISOString();
  const safeLimit = Math.max(1, Math.floor(limit));
  const search = buildFoodQuery(query);
  const order = options.allowStale
    ? 'ORDER BY (expires_at > ?) DESC, quality_score DESC, last_synced_at DESC, cache_key'
    : 'WHERE expires_at > ? ORDER BY quality_score DESC, last_synced_at DESC, cache_key';

  if (!search.text) {
    const rows = await db.all<FoodCacheRow>(
      `SELECT * FROM food_cache ${order} LIMIT ?`,
      [now, safeLimit],
    );
    return rows.map((row) => rowToCachedLookup(row, now));
  }

  // Never send all nutrient payloads over the native bridge on every keystroke.
  // Rank lightweight metadata first, then hydrate only the requested window.
  const entries = await db.all<{
    cache_key: string;
    name: string;
    brand: string | null;
    barcode: string | null;
    aliases: string | null;
    category: string | null;
  }>(
    `SELECT cache_key, normalized_name AS name, brand, barcode,
            json_extract(payload, '$.aliases') AS aliases,
            json_extract(payload, '$.category') AS category
       FROM food_cache ${order}`,
    [now],
  );
  const matches: { key: string; score: number }[] = [];
  for (const entry of entries) {
    const index = indexFoodText({
      ...entry,
      aliases: entry.aliases ? JSON.parse(entry.aliases) : undefined,
    });
    const score = foodMatchScore(index, search);
    if (score > 0) matches.push({ key: entry.cache_key, score });
  }
  if (!matches.length) return [];
  const keys = matches
    .sort((a, b) => b.score - a.score)
    .slice(0, safeLimit)
    .map(({ key }) => key);
  const rows = await db.all<FoodCacheRow>(
    `SELECT f.* FROM json_each(?) hit
       JOIN food_cache f ON f.cache_key = hit.value
       ORDER BY hit.key`,
    [JSON.stringify(keys)],
  );
  return rows.map((row) => rowToCachedLookup(row, now));
}

export async function purgeExpiredCache(
  db: Database,
  now = new Date().toISOString(),
): Promise<number> {
  return db.transaction(async (tx) => {
    const countRow = await tx.first<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM food_cache WHERE expires_at <= ?',
      [now],
    );
    const expiredCount = countRow?.cnt ?? 0;
    if (expiredCount > 0) {
      await tx.run('DELETE FROM food_cache WHERE expires_at <= ?', [now]);
    }
    return expiredCount;
  });
}

export async function getCacheStats(
  db: Database,
  now = new Date().toISOString(),
): Promise<FoodCacheStats> {
  const rows = await db.all<{
    provider: FoodProviderId;
    is_fresh: number;
    cnt: number;
  }>(
    `SELECT provider, CASE WHEN expires_at > ? THEN 1 ELSE 0 END AS is_fresh, COUNT(*) AS cnt
     FROM food_cache
     GROUP BY provider, is_fresh`,
    [now],
  );

  let totalCount = 0;
  let freshCount = 0;
  let staleCount = 0;
  const byProvider: Partial<Record<FoodProviderId, number>> = {};

  for (const row of rows) {
    totalCount += row.cnt;
    if (row.is_fresh === 1) freshCount += row.cnt;
    else staleCount += row.cnt;
    byProvider[row.provider] = (byProvider[row.provider] ?? 0) + row.cnt;
  }

  return {
    totalCount,
    freshCount,
    staleCount,
    byProvider,
  };
}

export class FoodCacheService {
  constructor(
    private readonly db: Database,
    private readonly now: () => string = () => new Date().toISOString(),
  ) {}

  upsertFoodCache(
    food: CanonicalFoodItem,
    options: UpsertFoodCacheOptions = {},
  ): Promise<FoodCacheEntry> {
    return upsertFoodCache(this.db, food, {
      now: this.now(),
      ...options,
    });
  }

  getCachedFood(
    provider: FoodProviderId,
    externalId: string,
    options: ReadFoodCacheOptions = {},
  ): Promise<CachedFoodLookup | null> {
    return getCachedFood(this.db, provider, externalId, {
      now: this.now(),
      ...options,
    });
  }

  findCachedByBarcode(
    barcode: string,
    options: ReadFoodCacheOptions = {},
  ): Promise<CachedFoodLookup | null> {
    return findCachedByBarcode(this.db, barcode, {
      now: this.now(),
      ...options,
    });
  }

  searchFoodCache(
    query: string,
    limit = 20,
    options: ReadFoodCacheOptions = {},
  ): Promise<CachedFoodLookup[]> {
    return searchFoodCache(this.db, query, limit, {
      now: this.now(),
      ...options,
    });
  }

  purgeExpiredCache(now?: string): Promise<number> {
    return purgeExpiredCache(this.db, now ?? this.now());
  }

  getCacheStats(now?: string): Promise<FoodCacheStats> {
    return getCacheStats(this.db, now ?? this.now());
  }
}
