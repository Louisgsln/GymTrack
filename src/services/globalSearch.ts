import { z } from 'zod';
import type { Database } from '../database/connection';
import { searchFrProducts } from '../features/nutrition/providers/frProducts';
import { InternalFoodProvider } from '../features/nutrition/providers/internal';
import { exerciseDisplayName } from '../features/training/exerciseSearch';
import type { EntityRepository } from '../repositories/entities';
import type { Exercise } from '../types/entities';
import {
  searchHistoryRecordSchema,
  searchHistoryScopeSchema,
  type DeepLinkRoute,
  type SearchHistoryRecord,
  type SearchHistoryScope,
} from '../types/ecosystemPlatform';
import { DomainError } from '../utils/errors';
import { RECIPE_LIBRARY_ITEMS } from '../data/recipeLibrary';

// ---------------------------------------------------------------------------
// Global Search Contracts (§176, §192, §222, §241)
// ---------------------------------------------------------------------------

export const GLOBAL_SEARCH_DOMAINS = [
  'EXERCISES',
  'ROUTINES',
  'WORKOUTS',
  'FOODS',
  'RECIPES',
  'SAVED_MEALS',
  'MEAL_PLANS',
] as const;

export type GlobalSearchDomain = (typeof GLOBAL_SEARCH_DOMAINS)[number];

export type GlobalSearchRoute =
  DeepLinkRoute | '/meal-plan' | '/history' | 'meal-plan' | 'history';

export interface GlobalSearchResultItem {
  id: string;
  domain: GlobalSearchDomain;
  title: string;
  subtitle?: string;
  badge?: string;
  route: GlobalSearchRoute;
  params?: Record<string, string>;
  score: number;
}

export interface GlobalSearchResultGroup {
  domain: GlobalSearchDomain;
  items: GlobalSearchResultItem[];
  totalCount: number;
}

export interface GlobalSearchQuery {
  query: string;
  domains?: readonly GlobalSearchDomain[];
  limitPerDomain?: number;
  locale?: 'fr' | 'en';
  signal?: AbortSignal;
}

/** Pluggable search engine abstraction allowing SQLite FTS/local or future Meilisearch/Typesense backends (§176). */
export interface SearchEngineProvider {
  readonly id: string;
  search(params: GlobalSearchQuery): Promise<GlobalSearchResultGroup[]>;
}

export interface SqliteGlobalSearchOptions {
  internalFoodProvider?: InternalFoodProvider;
  includeCuratedRecipes?: boolean;
}

export interface RecordSearchHistoryInput {
  scope: SearchHistoryScope;
  query: string;
  nowIso?: string;
  maxEntries?: number;
  id?: string;
}

export interface ListSearchHistoryOptions {
  scope?: SearchHistoryScope;
  limit?: number;
}

export type DebouncedSearchOutcome<TResult> =
  | { status: 'COMPLETED'; aborted: false; data: TResult }
  | { status: 'ABORTED'; aborted: true; data: null };

export interface DebouncedAbortableSearch<TQuery, TResult> {
  search(query: TQuery): Promise<DebouncedSearchOutcome<TResult>>;
  cancel(): void;
  isPending(): boolean;
}

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.iso.datetime();
const rawQuerySchema = z.string().trim().min(1).max(200);

function generateUuid(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Normalize a search query for accent-insensitive, case-insensitive matching and history deduplication. */
export function normalizeSearchQuery(raw: string): string {
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function createAbortError(): Error {
  const error = new Error('SEARCH_ABORTED');
  error.name = 'AbortError';
  return error;
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === 'AbortError' || error.message === 'SEARCH_ABORTED')
  );
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

function scoreMatch(
  normalizedQuery: string,
  tokens: readonly string[],
  primaryText: string,
  secondaryTexts: readonly (string | undefined | null)[] = [],
): number {
  const primary = normalizeSearchQuery(primaryText);
  const allFields = [
    primary,
    ...secondaryTexts
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map(normalizeSearchQuery),
  ];

  const everyTokenMatched = tokens.every((token) =>
    allFields.some((field) => field.includes(token)),
  );
  if (!everyTokenMatched) return 0;

  if (primary === normalizedQuery) return 100;
  if (primary.startsWith(normalizedQuery)) return 90;
  if (primary.includes(normalizedQuery)) return 75;
  if (tokens.every((token) => primary.includes(token))) return 65;
  return 50;
}

function sortAndSlice(
  items: GlobalSearchResultItem[],
  limit: number,
): GlobalSearchResultItem[] {
  return items
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title))
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Local SQLite Global Search Provider (§176, §241)
// ---------------------------------------------------------------------------

interface ExerciseCatalogCache {
  count: number;
  maxUpdatedAt: string | null;
  revisionSum: number;
  exercises: readonly Exercise[];
}

export class SqliteGlobalSearchProvider implements SearchEngineProvider {
  readonly id = 'sqlite-local';
  private readonly internalFoodProvider: InternalFoodProvider;
  private readonly includeCuratedRecipes: boolean;
  private exerciseCache: ExerciseCatalogCache | null = null;

  constructor(
    private readonly db: Database,
    private readonly repo: EntityRepository,
    private readonly ownerId: string,
    options: SqliteGlobalSearchOptions = {},
  ) {
    if (repo.ownerId !== ownerId) {
      throw new DomainError('NOT_FOUND');
    }
    this.internalFoodProvider =
      options.internalFoodProvider ?? new InternalFoodProvider();
    this.includeCuratedRecipes = options.includeCuratedRecipes ?? true;
  }

  private async loadExercises(): Promise<readonly Exercise[]> {
    const fingerprint = await this.db.first<{
      count: number;
      maxUpdatedAt: string | null;
      revisionSum: number;
    }>(
      `SELECT COUNT(*) AS count,
              MAX(updated_at) AS maxUpdatedAt,
              COALESCE(SUM(revision), 0) AS revisionSum
       FROM exercises
       WHERE owner_id = ?`,
      [this.ownerId],
    );
    const count = Number(fingerprint?.count ?? 0);
    const maxUpdatedAt = fingerprint?.maxUpdatedAt ?? null;
    const revisionSum = Number(fingerprint?.revisionSum ?? 0);
    if (
      this.exerciseCache &&
      this.exerciseCache.count === count &&
      this.exerciseCache.maxUpdatedAt === maxUpdatedAt &&
      this.exerciseCache.revisionSum === revisionSum
    ) {
      return this.exerciseCache.exercises;
    }
    const exercises = await this.repo.list('exercises', this.db);
    this.exerciseCache = { count, maxUpdatedAt, revisionSum, exercises };
    return exercises;
  }

  async search(params: GlobalSearchQuery): Promise<GlobalSearchResultGroup[]> {
    throwIfAborted(params.signal);
    const normalizedQuery = normalizeSearchQuery(params.query);
    if (!normalizedQuery) return [];

    const tokens = normalizedQuery.split(' ').filter(Boolean);
    const trimmedQuery = params.query.trim();
    const locale = params.locale ?? 'fr';
    const limit = Math.max(1, Math.min(50, params.limitPerDomain ?? 8));
    const domains = new Set<GlobalSearchDomain>(
      params.domains && params.domains.length > 0
        ? params.domains
        : GLOBAL_SEARCH_DOMAINS,
    );

    const searchDomain = async (
      domain: GlobalSearchDomain,
    ): Promise<GlobalSearchResultGroup | null> => {
      throwIfAborted(params.signal);
      switch (domain) {
        case 'EXERCISES': {
          const exercises = await this.loadExercises();
          throwIfAborted(params.signal);
          const matched: GlobalSearchResultItem[] = [];
          for (const ex of exercises) {
            const displayName = exerciseDisplayName(ex, locale);
            const score = scoreMatch(normalizedQuery, tokens, displayName, [
              ex.name,
              ex.primaryMuscle,
              ex.equipment,
              ...(ex.aliases ?? []),
            ]);
            if (score > 0) {
              matched.push({
                id: ex.id,
                domain: 'EXERCISES',
                title: displayName,
                subtitle: `${ex.primaryMuscle} · ${ex.equipment}`,
                badge: ex.trackingType,
                route: 'train',
                params: {
                  entityId: ex.id,
                  exerciseId: ex.id,
                  section: 'exercises',
                  query: trimmedQuery,
                },
                score,
              });
            }
          }
          return matched.length > 0
            ? {
                domain: 'EXERCISES',
                items: sortAndSlice(matched, limit),
                totalCount: matched.length,
              }
            : null;
        }
        case 'ROUTINES': {
          const routines = (await this.repo.list('routines', this.db)).filter(
            (r) => !r.deletedAt,
          );
          throwIfAborted(params.signal);
          const matched: GlobalSearchResultItem[] = [];
          for (const routine of routines) {
            const score = scoreMatch(normalizedQuery, tokens, routine.name, [
              routine.notes,
            ]);
            if (score > 0) {
              matched.push({
                id: routine.id,
                domain: 'ROUTINES',
                title: routine.name,
                subtitle: routine.notes || undefined,
                route: 'plan',
                params: {
                  entityId: routine.id,
                  routineId: routine.id,
                  section: 'routines',
                  query: trimmedQuery,
                },
                score,
              });
            }
          }
          return matched.length > 0
            ? {
                domain: 'ROUTINES',
                items: sortAndSlice(matched, limit),
                totalCount: matched.length,
              }
            : null;
        }
        case 'WORKOUTS': {
          const workouts = (await this.repo.list('workouts', this.db)).filter(
            (w) => w.status !== 'DISCARDED',
          );
          throwIfAborted(params.signal);
          const matched: GlobalSearchResultItem[] = [];
          for (const workout of workouts) {
            const score = scoreMatch(normalizedQuery, tokens, workout.title, [
              workout.notes,
              workout.startedAt.slice(0, 10),
            ]);
            if (score > 0) {
              matched.push({
                id: workout.id,
                domain: 'WORKOUTS',
                title: workout.title,
                subtitle: workout.startedAt.slice(0, 10),
                badge: workout.status,
                route: '/history',
                params: {
                  entityId: workout.id,
                  workoutId: workout.id,
                  section: 'history',
                  query: trimmedQuery,
                },
                score,
              });
            }
          }
          return matched.length > 0
            ? {
                domain: 'WORKOUTS',
                items: sortAndSlice(matched, limit),
                totalCount: matched.length,
              }
            : null;
        }
        case 'FOODS': {
          const [userFoods, internalResult] = await Promise.all([
            this.repo.list('user_foods', this.db),
            this.internalFoodProvider.search(params.query, {
              limit: limit * 2,
              signal: params.signal,
            }),
          ]);
          throwIfAborted(params.signal);
          const frProducts = searchFrProducts(params.query, limit * 2);
          throwIfAborted(params.signal);

          const matched: GlobalSearchResultItem[] = [];
          const seenFoodIds = new Set<string>();

          for (const food of userFoods) {
            if (food.deletedAt) continue;
            const score = scoreMatch(normalizedQuery, tokens, food.name, [
              food.brand,
              food.category,
              ...(food.aliases ?? []),
              food.barcode,
            ]);
            if (score > 0) {
              seenFoodIds.add(food.id);
              const kcal = food.nutrients.energy_kcal?.value;
              matched.push({
                id: food.id,
                domain: 'FOODS',
                title: food.name,
                subtitle:
                  kcal !== undefined
                    ? `${Math.round(kcal)} kcal / ${food.baseQuantity}${food.baseUnit}`
                    : food.brand,
                badge: 'CUSTOM',
                route: 'diary',
                params: {
                  entityId: food.id,
                  foodId: food.id,
                  action: 'search',
                  section: 'diary',
                  query: food.name,
                },
                score: score + 30,
              });
            }
          }

          for (const food of internalResult.data) {
            if (seenFoodIds.has(food.id)) continue;
            const rawScore = scoreMatch(normalizedQuery, tokens, food.name, [
              food.brand,
              food.category,
              ...(food.aliases ?? []),
            ]);
            const score = (rawScore > 0 ? rawScore : 45) + 25;
            seenFoodIds.add(food.id);
            const kcal = food.nutrients.energy_kcal?.value;
            matched.push({
              id: food.id,
              domain: 'FOODS',
              title: food.name,
              subtitle:
                kcal !== undefined
                  ? `${Math.round(kcal)} kcal / ${food.baseQuantity}${food.baseUnit}`
                  : food.category,
              badge: 'INTERNAL',
              route: 'diary',
              params: {
                entityId: food.id,
                foodId: food.id,
                action: 'search',
                section: 'diary',
                query: food.name,
              },
              score,
            });
          }

          for (const food of frProducts) {
            if (seenFoodIds.has(food.id)) continue;
            const rawScore = scoreMatch(normalizedQuery, tokens, food.name, [
              food.brand,
              food.category,
              ...(food.aliases ?? []),
              food.barcode,
            ]);
            const score = rawScore > 0 ? Math.min(rawScore, 74) : 44;
            seenFoodIds.add(food.id);
            const kcal = food.nutrients.energy_kcal?.value;
            const brandPrefix = food.brand ? `${food.brand} · ` : '';
            matched.push({
              id: food.id,
              domain: 'FOODS',
              title: food.name,
              subtitle:
                kcal !== undefined
                  ? `${brandPrefix}${Math.round(kcal)} kcal / ${food.baseQuantity}${food.baseUnit}`
                  : food.brand || food.category,
              badge: 'OFF_FR',
              route: 'diary',
              params: {
                entityId: food.id,
                foodId: food.id,
                action: 'search',
                section: 'diary',
                query: food.name,
              },
              score,
            });
          }

          return matched.length > 0
            ? {
                domain: 'FOODS',
                items: sortAndSlice(matched, limit),
                totalCount: matched.length,
              }
            : null;
        }
        case 'RECIPES': {
          const ownerRecipes = (
            await this.repo.list('recipes', this.db)
          ).filter((r) => !r.deletedAt && !r.archived);
          throwIfAborted(params.signal);
          const matched: GlobalSearchResultItem[] = [];
          const seenIds = new Set<string>();

          for (const recipe of ownerRecipes) {
            const score = scoreMatch(normalizedQuery, tokens, recipe.name, [
              recipe.description,
              ...(recipe.tags ?? []),
            ]);
            if (score > 0) {
              seenIds.add(recipe.id);
              matched.push({
                id: recipe.id,
                domain: 'RECIPES',
                title: recipe.name,
                subtitle:
                  recipe.description ||
                  (locale === 'fr'
                    ? `${recipe.totalServings} portion(s)`
                    : `${recipe.totalServings} servings`),
                badge: 'CUSTOM',
                route: '/meal-plan',
                params: {
                  entityId: recipe.id,
                  recipeId: recipe.id,
                  section: 'recipes',
                  query: trimmedQuery,
                },
                score: score + 5,
              });
            }
          }

          if (this.includeCuratedRecipes) {
            for (const item of RECIPE_LIBRARY_ITEMS) {
              if (seenIds.has(item.id)) continue;
              const primaryTitle =
                locale === 'fr' ? item.titleFr : item.titleEn;
              const secondaryTitle =
                locale === 'fr' ? item.titleEn : item.titleFr;
              const description =
                locale === 'fr' ? item.descriptionFr : item.descriptionEn;
              const score = scoreMatch(normalizedQuery, tokens, primaryTitle, [
                secondaryTitle,
                item.descriptionEn,
                item.descriptionFr,
                ...item.dietaryTags,
              ]);
              if (score > 0) {
                seenIds.add(item.id);
                matched.push({
                  id: item.id,
                  domain: 'RECIPES',
                  title: primaryTitle,
                  subtitle: description || secondaryTitle,
                  badge: 'LIBRARY',
                  route: '/meal-plan',
                  params: {
                    entityId: item.id,
                    libraryRecipeId: item.id,
                    section: 'recipes',
                    query: trimmedQuery,
                  },
                  score,
                });
              }
            }
          }

          return matched.length > 0
            ? {
                domain: 'RECIPES',
                items: sortAndSlice(matched, limit),
                totalCount: matched.length,
              }
            : null;
        }
        case 'SAVED_MEALS': {
          const savedMeals = (
            await this.repo.list('saved_meals', this.db)
          ).filter((m) => !m.deletedAt && !m.archived);
          throwIfAborted(params.signal);
          const matched: GlobalSearchResultItem[] = [];
          for (const meal of savedMeals) {
            const score = scoreMatch(normalizedQuery, tokens, meal.name, [
              meal.description,
              ...(meal.tags ?? []),
            ]);
            if (score > 0) {
              matched.push({
                id: meal.id,
                domain: 'SAVED_MEALS',
                title: meal.name,
                subtitle: meal.description || undefined,
                route: 'diary',
                params: {
                  entityId: meal.id,
                  savedMealId: meal.id,
                  section: 'meals',
                  query: trimmedQuery,
                },
                score,
              });
            }
          }
          return matched.length > 0
            ? {
                domain: 'SAVED_MEALS',
                items: sortAndSlice(matched, limit),
                totalCount: matched.length,
              }
            : null;
        }
        case 'MEAL_PLANS': {
          const mealPlans = (
            await this.repo.list('meal_plans', this.db)
          ).filter((p) => !p.deletedAt);
          throwIfAborted(params.signal);
          const matched: GlobalSearchResultItem[] = [];
          for (const plan of mealPlans) {
            const score = scoreMatch(normalizedQuery, tokens, plan.name, [
              plan.status,
              ...(plan.dietaryPreferences ?? []),
            ]);
            if (score > 0) {
              matched.push({
                id: plan.id,
                domain: 'MEAL_PLANS',
                title: plan.name,
                subtitle: `${plan.daysCount}${locale === 'fr' ? 'j' : 'd'} · ${plan.targetCalories} kcal`,
                badge: plan.status,
                route: '/meal-plan',
                params: {
                  entityId: plan.id,
                  mealPlanId: plan.id,
                  section: 'planner',
                  query: trimmedQuery,
                },
                score,
              });
            }
          }
          return matched.length > 0
            ? {
                domain: 'MEAL_PLANS',
                items: sortAndSlice(matched, limit),
                totalCount: matched.length,
              }
            : null;
        }
      }
    };

    const enabledDomains = GLOBAL_SEARCH_DOMAINS.filter((d) => domains.has(d));
    const results = await Promise.all(enabledDomains.map(searchDomain));
    throwIfAborted(params.signal);
    return results.filter(
      (group): group is GlobalSearchResultGroup => group !== null,
    );
  }
}

// ---------------------------------------------------------------------------
// Local-Only Search History (§192 — NEVER enqueued in sync_queue)
// ---------------------------------------------------------------------------

export const DEFAULT_SEARCH_HISTORY_LIMIT = 20;

export async function recordSearchHistory(
  db: Database,
  ownerId: string,
  input: RecordSearchHistoryInput,
): Promise<SearchHistoryRecord> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const scope = searchHistoryScopeSchema.parse(input.scope);
  const query = rawQuerySchema.parse(input.query);
  const normalizedQuery = normalizeSearchQuery(query);
  if (!normalizedQuery) {
    throw new DomainError('NOT_FOUND');
  }
  const searchedAt = input.nowIso
    ? isoDatetimeSchema.parse(input.nowIso)
    : new Date().toISOString();
  const maxEntries = Math.max(
    1,
    Math.min(100, input.maxEntries ?? DEFAULT_SEARCH_HISTORY_LIMIT),
  );
  const id = input.id ? uuidSchema.parse(input.id) : generateUuid();

  return db.transaction(async (tx) => {
    const existing = await tx.first<{ id: string }>(
      `SELECT id FROM search_history
       WHERE owner_id = ? AND scope = ? AND normalized_query = ?`,
      [validOwnerId, scope, normalizedQuery],
    );

    const persistedId = existing ? existing.id : id;

    if (existing) {
      await tx.run(
        `UPDATE search_history
         SET query = ?, searched_at = ?
         WHERE id = ? AND owner_id = ?`,
        [query, searchedAt, persistedId, validOwnerId],
      );
    } else {
      await tx.run(
        `INSERT INTO search_history(id, owner_id, scope, query, normalized_query, searched_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [persistedId, validOwnerId, scope, query, normalizedQuery, searchedAt],
      );
    }

    const overflow = await tx.all<{ id: string }>(
      `SELECT id FROM search_history
       WHERE owner_id = ? AND scope = ?
       ORDER BY searched_at DESC, id DESC
       LIMIT -1 OFFSET ?`,
      [validOwnerId, scope, maxEntries],
    );

    for (const row of overflow) {
      await tx.run('DELETE FROM search_history WHERE id = ? AND owner_id = ?', [
        row.id,
        validOwnerId,
      ]);
    }

    return searchHistoryRecordSchema.parse({
      id: persistedId,
      owner_id: validOwnerId,
      scope,
      query,
      normalized_query: normalizedQuery,
      searched_at: searchedAt,
    });
  });
}

export async function listSearchHistory(
  db: Database,
  ownerId: string,
  options: ListSearchHistoryOptions = {},
): Promise<SearchHistoryRecord[]> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const limit = Math.max(
    1,
    Math.min(100, options.limit ?? DEFAULT_SEARCH_HISTORY_LIMIT),
  );

  const rows = options.scope
    ? await db.all<SearchHistoryRecord>(
        `SELECT id, owner_id, scope, query, normalized_query, searched_at
         FROM search_history
         WHERE owner_id = ? AND scope = ?
         ORDER BY searched_at DESC, id DESC
         LIMIT ?`,
        [validOwnerId, searchHistoryScopeSchema.parse(options.scope), limit],
      )
    : await db.all<SearchHistoryRecord>(
        `SELECT id, owner_id, scope, query, normalized_query, searched_at
         FROM search_history
         WHERE owner_id = ?
         ORDER BY searched_at DESC, id DESC
         LIMIT ?`,
        [validOwnerId, limit],
      );

  return rows.map((row) => searchHistoryRecordSchema.parse(row));
}

export async function clearSearchHistory(
  db: Database,
  ownerId: string,
  scope?: SearchHistoryScope,
): Promise<number> {
  const validOwnerId = uuidSchema.parse(ownerId);

  return db.transaction(async (tx) => {
    if (scope) {
      const validScope = searchHistoryScopeSchema.parse(scope);
      const countRow = await tx.first<{ cnt: number }>(
        'SELECT COUNT(*) AS cnt FROM search_history WHERE owner_id = ? AND scope = ?',
        [validOwnerId, validScope],
      );
      await tx.run(
        'DELETE FROM search_history WHERE owner_id = ? AND scope = ?',
        [validOwnerId, validScope],
      );
      return countRow?.cnt ?? 0;
    }

    const countRow = await tx.first<{ cnt: number }>(
      'SELECT COUNT(*) AS cnt FROM search_history WHERE owner_id = ?',
      [validOwnerId],
    );
    await tx.run('DELETE FROM search_history WHERE owner_id = ?', [
      validOwnerId,
    ]);
    return countRow?.cnt ?? 0;
  });
}

// ---------------------------------------------------------------------------
// Debounced & Abortable Search Controller (§222)
// ---------------------------------------------------------------------------

/**
 * Wraps an async search function with debounce (default 200ms) and automatic `AbortController`
 * cancellation whenever a newer search supersedes a queued or in-flight request (§222).
 */
export function createDebouncedAbortableSearch<TQuery, TResult>(
  fn: (query: TQuery, signal: AbortSignal) => Promise<TResult>,
  delayMs = 200,
): DebouncedAbortableSearch<TQuery, TResult> {
  const safeDelay = Math.max(0, Math.floor(delayMs));
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activeController: AbortController | null = null;
  let pendingResolve:
    ((outcome: DebouncedSearchOutcome<TResult>) => void) | null = null;
  let requestSeq = 0;

  const cancelCurrent = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (activeController !== null) {
      activeController.abort();
      activeController = null;
    }
    if (pendingResolve !== null) {
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve({ status: 'ABORTED', aborted: true, data: null });
    }
  };

  return {
    search(query: TQuery): Promise<DebouncedSearchOutcome<TResult>> {
      cancelCurrent();
      requestSeq += 1;
      const mySeq = requestSeq;

      return new Promise<DebouncedSearchOutcome<TResult>>((resolve, reject) => {
        pendingResolve = resolve;

        const execute = () => {
          timer = null;
          if (mySeq !== requestSeq) {
            resolve({ status: 'ABORTED', aborted: true, data: null });
            return;
          }

          const controller = new AbortController();
          activeController = controller;

          let invocation: Promise<TResult>;
          try {
            invocation = Promise.resolve(fn(query, controller.signal));
          } catch (error) {
            invocation = Promise.reject(error);
          }

          invocation
            .then((data) => {
              if (activeController === controller) {
                activeController = null;
              }
              if (pendingResolve === resolve) {
                pendingResolve = null;
              }
              if (controller.signal.aborted || mySeq !== requestSeq) {
                resolve({ status: 'ABORTED', aborted: true, data: null });
                return;
              }
              resolve({ status: 'COMPLETED', aborted: false, data });
            })
            .catch((error: unknown) => {
              if (activeController === controller) {
                activeController = null;
              }
              if (pendingResolve === resolve) {
                pendingResolve = null;
              }
              if (
                controller.signal.aborted ||
                mySeq !== requestSeq ||
                isAbortError(error)
              ) {
                resolve({ status: 'ABORTED', aborted: true, data: null });
                return;
              }
              reject(error);
            });
        };

        if (safeDelay === 0) {
          execute();
        } else {
          timer = setTimeout(execute, safeDelay);
        }
      });
    },

    cancel(): void {
      requestSeq += 1;
      cancelCurrent();
    },

    isPending(): boolean {
      return timer !== null || activeController !== null;
    },
  };
}
