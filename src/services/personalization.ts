import { APP_NAME } from '../constants/brand';
import { cimeLogo } from '../theme/cimeLogo';
import {
  getSystemColorScheme,
  setSystemColorSchemeResolver,
  type SystemColorScheme,
} from '../theme/systemScheme';
import { palettes } from '../theme/colors';
import { usePreferences } from '../store/preferences';
import { z } from 'zod';
import type { Database } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  createDefaultHomePreferencesValues,
  DEEP_LINK_ROUTES,
  deepLinkRouteSchema,
  HOME_CARD_IDS,
  homeCardIdSchema,
  homePreferencesSchema,
  type DeepLinkRoute,
  type HomeCardId,
  type HomePreferences,
} from '../types/ecosystemPlatform';
import { DomainError } from '../utils/errors';

// ---------------------------------------------------------------------------
// Home Preferences Persistence (`home_preferences`, §235)
// ---------------------------------------------------------------------------

export interface HomePreferencesPatch {
  cardOrder?: readonly HomeCardId[];
  hiddenCards?: readonly HomeCardId[];
  compactMode?: boolean;
  dismissedDiscoveryTips?: readonly string[];
}

const uuidSchema = z.uuid();
const tipIdSchema = z.string().trim().min(1).max(80);

function assertOwner(repo: EntityRepository, ownerId: string): string {
  const validOwnerId = uuidSchema.parse(ownerId);
  if (repo.ownerId !== validOwnerId) {
    throw new DomainError('NOT_FOUND');
  }
  return validOwnerId;
}

function normalizeCardOrder(order: readonly HomeCardId[]): HomeCardId[] {
  const seen = new Set<HomeCardId>();
  const normalized: HomeCardId[] = [];
  for (const id of order) {
    const valid = homeCardIdSchema.parse(id);
    if (!seen.has(valid)) {
      seen.add(valid);
      normalized.push(valid);
    }
  }
  for (const fallback of HOME_CARD_IDS) {
    if (!seen.has(fallback)) {
      seen.add(fallback);
      normalized.push(fallback);
    }
  }
  return normalized;
}

function normalizeHiddenCards(hidden: readonly HomeCardId[]): HomeCardId[] {
  const seen = new Set<HomeCardId>();
  const result: HomeCardId[] = [];
  for (const id of hidden) {
    const valid = homeCardIdSchema.parse(id);
    if (!seen.has(valid)) {
      seen.add(valid);
      result.push(valid);
    }
  }
  return result;
}

function normalizeTipIds(tips: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tips) {
    const parsed = tipIdSchema.parse(raw);
    if (!seen.has(parsed)) {
      seen.add(parsed);
      result.push(parsed);
    }
  }
  return result.slice(0, 50);
}

/**
 * Load active `HomePreferences` for `ownerId`, falling back to defaults if not yet persisted (§235).
 */
export async function getHomePreferences(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
): Promise<HomePreferences> {
  assertOwner(repo, ownerId);
  const all = await repo.list('home_preferences', db);
  const active = all.find((row) => !row.deletedAt);
  if (active) {
    return active;
  }

  return homePreferencesSchema.parse({
    ...repo.base(),
    ...createDefaultHomePreferencesValues(),
    deletedAt: null,
  });
}

/**
 * Create or update the singleton `home_preferences` record for `ownerId` inside a transaction (§235).
 */
export async function saveHomePreferences(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  patch: HomePreferencesPatch,
): Promise<HomePreferences> {
  assertOwner(repo, ownerId);

  return db.transaction(async (tx) => {
    const existing = (await repo.list('home_preferences', tx)).find(
      (row) => !row.deletedAt,
    );
    const defaults = createDefaultHomePreferencesValues();

    const nextCardOrder =
      patch.cardOrder !== undefined
        ? normalizeCardOrder(patch.cardOrder)
        : existing
          ? normalizeCardOrder(existing.cardOrder)
          : defaults.cardOrder;
    const nextHiddenCards =
      patch.hiddenCards !== undefined
        ? normalizeHiddenCards(patch.hiddenCards)
        : existing
          ? normalizeHiddenCards(existing.hiddenCards)
          : defaults.hiddenCards;
    const nextCompactMode =
      patch.compactMode !== undefined
        ? Boolean(patch.compactMode)
        : (existing?.compactMode ?? defaults.compactMode);
    const nextDismissedTips =
      patch.dismissedDiscoveryTips !== undefined
        ? normalizeTipIds(patch.dismissedDiscoveryTips)
        : existing
          ? normalizeTipIds(existing.dismissedDiscoveryTips)
          : defaults.dismissedDiscoveryTips;

    const entity = existing
      ? {
          ...existing,
          cardOrder: nextCardOrder,
          hiddenCards: nextHiddenCards,
          compactMode: nextCompactMode,
          dismissedDiscoveryTips: nextDismissedTips,
        }
      : {
          ...repo.base(),
          cardOrder: nextCardOrder,
          hiddenCards: nextHiddenCards,
          compactMode: nextCompactMode,
          dismissedDiscoveryTips: nextDismissedTips,
          deletedAt: null,
        };

    return repo.save('home_preferences', entity, tx);
  });
}

/**
 * Mark a contextual feature discovery tip as dismissed inside `home_preferences` (§237).
 */
export async function dismissFeatureDiscoveryTip(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  tipId: string,
): Promise<HomePreferences> {
  const validTipId = tipIdSchema.parse(tipId);
  const current = await getHomePreferences(db, repo, ownerId);
  const updatedTips = current.dismissedDiscoveryTips.includes(validTipId)
    ? current.dismissedDiscoveryTips
    : [...current.dismissedDiscoveryTips, validTipId];
  return saveHomePreferences(db, repo, ownerId, {
    dismissedDiscoveryTips: updatedTips,
  });
}

// ---------------------------------------------------------------------------
// Feature Discovery Tips (§237)
// ---------------------------------------------------------------------------

export interface FeatureDiscoveryTip {
  id: string;
  title: string;
  description: string;
  targetRoute: DeepLinkRoute;
}

const DISCOVERY_TIP_CATALOG: readonly {
  id: string;
  titleEn: string;
  titleFr: string;
  descriptionEn: string;
  descriptionFr: string;
  targetRoute: DeepLinkRoute;
}[] = [
  {
    id: 'global_search',
    titleEn: 'Find anything fast',
    titleFr: 'Tout retrouver rapidement',
    descriptionEn:
      'Use Global Search to jump directly to exercises, routines, foods, or meal plans.',
    descriptionFr:
      'Utilisez la recherche globale pour accéder vite à vos exercices, routines, aliments ou plans.',
    targetRoute: 'today',
  },
  {
    id: 'home_customization',
    titleEn: 'Customize your Today dashboard',
    titleFr: 'Personnalisez l’écran Aujourd’hui',
    descriptionEn:
      'Reorder or hide Today cards to tailor your daily view anytime.',
    descriptionFr:
      'Réorganisez ou masquez vos cartes Aujourd’hui à tout moment.',
    targetRoute: 'today',
  },
  {
    id: 'meal_planner',
    titleEn: 'Plan meals & grocery lists',
    titleFr: 'Planifiez repas et courses',
    descriptionEn:
      'Generate a multi-day meal plan and turn ingredients into a pantry-aware grocery list.',
    descriptionFr:
      'Générez un plan repas sur plusieurs jours et créez automatiquement votre liste de courses.',
    targetRoute: 'plan',
  },
  {
    id: 'share_cards',
    titleEn: 'Privacy-first share cards',
    titleFr: 'Cartes de partage respectueuses',
    descriptionEn:
      'Share workout or PR cards without revealing body weight or calories unless you opt in.',
    descriptionFr:
      'Partagez vos séances ou PR sans exposer poids ni calories sauf choix explicite.',
    targetRoute: 'workout',
  },
];

export function getPendingFeatureDiscoveryTips(
  homePrefs: Pick<HomePreferences, 'dismissedDiscoveryTips'> | null | undefined,
  locale: 'fr' | 'en' = 'en',
): FeatureDiscoveryTip[] {
  const dismissed = new Set(homePrefs?.dismissedDiscoveryTips ?? []);
  return DISCOVERY_TIP_CATALOG.filter((tip) => !dismissed.has(tip.id)).map(
    (tip) => ({
      id: tip.id,
      title: locale === 'fr' ? tip.titleFr : tip.titleEn,
      description: locale === 'fr' ? tip.descriptionFr : tip.descriptionEn,
      targetRoute: tip.targetRoute,
    }),
  );
}

// ---------------------------------------------------------------------------
// Allergen Evaluation & Mandatory Non-Guarantee Disclaimer (§191)
// ---------------------------------------------------------------------------

export const ALLERGEN_DISCLAIMER_EN =
  'Allergen information is indicative only; always verify product labels.';

export const ALLERGEN_DISCLAIMER_FR =
  'Les informations sur les allergènes sont fournies à titre indicatif uniquement ; vérifiez toujours les étiquettes des produits.';

const ALLERGEN_SYNONYMS: Record<string, string> = {
  milk: 'dairy',
  lait: 'dairy',
  lactose: 'dairy',
  dairy: 'dairy',
  egg: 'eggs',
  eggs: 'eggs',
  oeuf: 'eggs',
  oeufs: 'eggs',
  wheat: 'gluten',
  ble: 'gluten',
  gluten: 'gluten',
  peanut: 'peanuts',
  peanuts: 'peanuts',
  arachide: 'peanuts',
  arachides: 'peanuts',
  nuts: 'tree_nuts',
  treenut: 'tree_nuts',
  treenuts: 'tree_nuts',
  tree_nuts: 'tree_nuts',
  noix: 'tree_nuts',
  soy: 'soy',
  soya: 'soy',
  soja: 'soy',
  fish: 'fish',
  poisson: 'fish',
  shellfish: 'shellfish',
  crustacean: 'shellfish',
  crustaceans: 'shellfish',
  crustaces: 'shellfish',
  sesame: 'sesame',
};

function canonicalizeAllergen(raw: string): string {
  const cleaned = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return ALLERGEN_SYNONYMS[cleaned] ?? cleaned;
}

export interface AllergenEvaluationResult {
  matchedAllergens: string[];
  hasWarning: boolean;
  disclaimer: string;
}

/**
 * Evaluate item allergens against user allergens and ALWAYS return the mandatory
 * non-guarantee disclaimer (§191).
 */
export function evaluateAllergenWarnings(
  itemAllergens: readonly string[] | null | undefined,
  userAllergens: readonly string[] | null | undefined,
  locale: 'fr' | 'en' = 'en',
): AllergenEvaluationResult {
  const normalizedItem = new Set(
    (itemAllergens ?? [])
      .map(canonicalizeAllergen)
      .filter((tag) => tag.length > 0),
  );
  const matched: string[] = [];
  const seen = new Set<string>();

  for (const rawUserAllergen of userAllergens ?? []) {
    const canonical = canonicalizeAllergen(rawUserAllergen);
    if (canonical && normalizedItem.has(canonical) && !seen.has(canonical)) {
      seen.add(canonical);
      matched.push(canonical);
    }
  }

  return {
    matchedAllergens: matched,
    hasWarning: matched.length > 0,
    disclaimer:
      locale === 'fr' ? ALLERGEN_DISCLAIMER_FR : ALLERGEN_DISCLAIMER_EN,
  };
}

// ---------------------------------------------------------------------------
// Share Cards Builder & SVG Renderer (§239 — STRICT weight/calories opt-in)
// ---------------------------------------------------------------------------

export type ShareCardKind = 'WORKOUT' | 'STREAK' | 'PR';

export interface ShareCardStat {
  key: string;
  label: string;
  value: string;
}

export interface BuildShareCardInput {
  kind: ShareCardKind;
  title: string;
  subtitle?: string;
  date?: string;
  durationMinutes?: number;
  totalSets?: number;
  totalVolumeKg?: number;
  streakDays?: number;
  prExercise?: string;
  prWeightKg?: number;
  prReps?: number;
  /** Strictly excluded unless `includeWeight === true`. */
  bodyWeightKg?: number;
  /** Strictly excluded unless `includeCalories === true`. */
  caloriesKcal?: number;
  /** Defaults strictly to `false` (§239). */
  includeWeight?: boolean;
  /** Defaults strictly to `false` (§239). */
  includeCalories?: boolean;
  locale?: 'fr' | 'en';
}

export interface ShareCardData {
  kind: ShareCardKind;
  badge: string;
  title: string;
  subtitle: string | null;
  date: string | null;
  stats: ShareCardStat[];
  includedWeightKg: number | null;
  includedCaloriesKcal: number | null;
  footer: string;
}

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Build a structured share card for workout, streak, or PR sharing (§239).
 * Body weight and calories are STRICTLY EXCLUDED unless explicitly opted in.
 */
export function buildShareCard(input: BuildShareCardInput): ShareCardData {
  const locale = input.locale ?? 'en';
  const includeWeight = input.includeWeight === true;
  const includeCalories = input.includeCalories === true;

  const badgeByKind: Record<ShareCardKind, string> =
    locale === 'fr'
      ? {
          WORKOUT: 'SÉANCE',
          STREAK: 'SÉRIE ACTIVE',
          PR: 'RECORD PERSONNEL',
        }
      : {
          WORKOUT: 'WORKOUT',
          STREAK: 'STREAK',
          PR: 'PERSONAL RECORD',
        };

  const stats: ShareCardStat[] = [];

  if (
    typeof input.durationMinutes === 'number' &&
    Number.isFinite(input.durationMinutes)
  ) {
    stats.push({
      key: 'duration',
      label: locale === 'fr' ? 'Durée' : 'Duration',
      value: `${Math.round(input.durationMinutes)} min`,
    });
  }
  if (typeof input.totalSets === 'number' && Number.isFinite(input.totalSets)) {
    stats.push({
      key: 'sets',
      label: locale === 'fr' ? 'Séries' : 'Sets',
      value: String(Math.round(input.totalSets)),
    });
  }
  if (
    typeof input.totalVolumeKg === 'number' &&
    Number.isFinite(input.totalVolumeKg)
  ) {
    stats.push({
      key: 'volume',
      label: locale === 'fr' ? 'Volume' : 'Volume',
      value: `${Math.round(input.totalVolumeKg)} kg`,
    });
  }
  if (
    typeof input.streakDays === 'number' &&
    Number.isFinite(input.streakDays)
  ) {
    stats.push({
      key: 'streak',
      label: locale === 'fr' ? 'Jours consécutifs' : 'Streak',
      value:
        locale === 'fr'
          ? `${Math.round(input.streakDays)} jours`
          : `${Math.round(input.streakDays)} days`,
    });
  }
  if (input.prExercise) {
    const prDetail =
      typeof input.prWeightKg === 'number' && typeof input.prReps === 'number'
        ? `${input.prWeightKg} kg × ${input.prReps}`
        : typeof input.prWeightKg === 'number'
          ? `${input.prWeightKg} kg`
          : input.prExercise;
    stats.push({
      key: 'pr',
      label: input.prExercise,
      value: prDetail,
    });
  }

  let includedWeightKg: number | null = null;
  if (
    includeWeight &&
    typeof input.bodyWeightKg === 'number' &&
    Number.isFinite(input.bodyWeightKg)
  ) {
    includedWeightKg = Number(input.bodyWeightKg.toFixed(1));
    stats.push({
      key: 'body_weight',
      label: locale === 'fr' ? 'Poids corporel' : 'Body weight',
      value: `${includedWeightKg} kg`,
    });
  }

  let includedCaloriesKcal: number | null = null;
  if (
    includeCalories &&
    typeof input.caloriesKcal === 'number' &&
    Number.isFinite(input.caloriesKcal)
  ) {
    includedCaloriesKcal = Math.round(input.caloriesKcal);
    stats.push({
      key: 'calories',
      label: 'Calories',
      value: `${includedCaloriesKcal} kcal`,
    });
  }

  return {
    kind: input.kind,
    badge: badgeByKind[input.kind],
    title: input.title.trim() || badgeByKind[input.kind],
    subtitle: input.subtitle?.trim() || null,
    date: input.date?.trim() || null,
    stats,
    includedWeightKg,
    includedCaloriesKcal,
    footer: APP_NAME,
  };
}

export type ShareCardThemeMode = SystemColorScheme;

export { setSystemColorSchemeResolver };

let cachedStandaloneWebFontFaces: string | null = null;
let loadingStandaloneWebFontFaces: Promise<string> | null = null;

/**
 * Lazily load standalone `@font-face` CSS (`webFonts.json`, 71 KB) on demand so
 * mobile startup never bundles or parses base64 WOFF2 fonts eagerly.
 */
export async function loadStandaloneWebFontFaces(): Promise<string> {
  if (cachedStandaloneWebFontFaces !== null) {
    return cachedStandaloneWebFontFaces;
  }
  loadingStandaloneWebFontFaces ??= import('../theme/webTypography')
    .then(({ webFontFaces }) => {
      const css = webFontFaces(true);
      cachedStandaloneWebFontFaces = css;
      return css;
    })
    .catch((error: unknown) => {
      loadingStandaloneWebFontFaces = null;
      throw error;
    });
  return loadingStandaloneWebFontFaces;
}

export function resolveActiveShareCardTheme(
  override?: ShareCardThemeMode,
  systemScheme?: ShareCardThemeMode | null,
): ShareCardThemeMode {
  if (override === 'light' || override === 'dark') {
    return override;
  }
  const preference = usePreferences.getState().theme;
  if (preference === 'dark') return 'dark';
  if (preference === 'light') return 'light';
  if (systemScheme === 'dark' || systemScheme === 'light') {
    return systemScheme;
  }
  return getSystemColorScheme() ?? 'light';
}

/**
 * Render a clean, XML-safe SVG representation of a `ShareCardData` (§239).
 */
export function renderShareCardSvg(
  card: ShareCardData,
  themeMode?: ShareCardThemeMode,
  embeddedFontFaces?: string,
): string {
  const resolvedMode = resolveActiveShareCardTheme(themeMode);
  const palette = palettes[resolvedMode];
  const safeBadge = escapeXml(card.badge);
  const safeTitle = escapeXml(card.title);
  const safeSubtitle = card.subtitle ? escapeXml(card.subtitle) : '';
  const safeDate = card.date ? escapeXml(card.date) : '';
  const safeFooter = escapeXml(card.footer);
  const logo = cimeLogo('horizontal', resolvedMode === 'light');
  const fontFaceCss = embeddedFontFaces ?? cachedStandaloneWebFontFaces;
  if (fontFaceCss === null) {
    void loadStandaloneWebFontFaces().catch(() => {});
  }

  const statBlocks = card.stats
    .slice(0, 6)
    .map((stat, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const x = 36 + col * 180;
      const y = 165 + row * 78;
      return [
        `<rect x="${x}" y="${y}" width="164" height="64" rx="12" fill="${palette.surface}" stroke="${palette.border}" stroke-width="1" />`,
        `<text x="${x + 14}" y="${y + 24}" fill="${palette.muted}" font-family="DM Sans, sans-serif" font-size="12">${escapeXml(stat.label)}</text>`,
        `<text x="${x + 14}" y="${y + 48}" fill="${palette.text}" font-family="Manrope, sans-serif" font-size="18" font-weight="700">${escapeXml(stat.value)}</text>`,
      ].join('');
    })
    .join('');

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 360" width="600" height="360" role="img" aria-label="${safeTitle}" data-theme="${resolvedMode}">`,
    fontFaceCss ? '<defs><style>' + fontFaceCss + '</style></defs>' : '',
    `<rect width="600" height="360" rx="20" fill="${palette.background}" />`,
    `<rect x="36" y="30" width="162" height="28" rx="14" fill="${palette.primary}" />`,
    `<text x="50" y="49" fill="${palette.onPrimary}" font-family="Manrope, sans-serif" font-size="12" font-weight="700">${safeBadge}</text>`,
    safeDate
      ? `<text x="564" y="49" text-anchor="end" fill="${palette.muted}" font-family="DM Sans, sans-serif" font-size="13">${safeDate}</text>`
      : '',
    `<text x="36" y="100" fill="${palette.text}" font-family="Manrope, sans-serif" font-size="28" font-weight="700">${safeTitle}</text>`,
    safeSubtitle
      ? `<text x="36" y="130" fill="${palette.muted}" font-family="DM Sans, sans-serif" font-size="15">${safeSubtitle}</text>`
      : '',
    statBlocks,
    `<g transform="translate(36 319) scale(${120 / logo.width})" role="img"><title>${safeFooter}</title>${logo.art}</g>`,
    `</svg>`,
  ]
    .filter(Boolean)
    .join('');
}

/**
 * Async variant of `renderShareCardSvg` that guarantees standalone embedded
 * WOFF2 `@font-face` rules are loaded before rendering.
 */
export async function renderShareCardSvgAsync(
  card: ShareCardData,
  themeMode?: ShareCardThemeMode,
): Promise<string> {
  const fontFaces = await loadStandaloneWebFontFaces();
  return renderShareCardSvg(card, themeMode, fontFaces);
}

// ---------------------------------------------------------------------------
// Deep Link Parsing & Building (§240 — 6 Contractual Routes)
// ---------------------------------------------------------------------------

export const DEEP_LINK_SCHEME = 'gymtrack';
export const DEEP_LINK_UNIVERSAL_HOST = 'gymtrack.app';

export interface ParsedDeepLink {
  route: DeepLinkRoute;
  scheme: 'gymtrack' | 'https';
  entityId: string | null;
  params: Record<string, string>;
  rawUrl: string;
}

export interface BuildDeepLinkOptions {
  universal?: boolean;
  entityId?: string;
}

/**
 * Parse `gymtrack://<route>` and `https://gymtrack.app/<route>` across all 6 contractual
 * `DEEP_LINK_ROUTES` (`today`, `train`, `workout`, `diary`, `plan`, `profile`) (§240).
 * Throws `DomainError('INVALID_DEEP_LINK')` on any unknown route, host, scheme, or malformed URL.
 */
export function parseDeepLink(rawUrl: string): ParsedDeepLink {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw new DomainError('INVALID_DEEP_LINK');
  }
  const trimmed = rawUrl.trim();
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(trimmed);
  } catch {
    throw new DomainError('INVALID_DEEP_LINK');
  }

  let scheme: 'gymtrack' | 'https';
  let routeCandidate = '';
  let pathSegments: string[] = [];

  if (parsedUrl.protocol === `${DEEP_LINK_SCHEME}:`) {
    scheme = 'gymtrack';
    const rawHost = parsedUrl.hostname.toLowerCase();
    const rawPath = parsedUrl.pathname
      .split('/')
      .map((seg) => decodeURIComponent(seg))
      .filter((seg) => seg.length > 0);
    if (rawHost) {
      routeCandidate = rawHost;
      pathSegments = rawPath;
    } else if (rawPath[0]) {
      routeCandidate = rawPath[0].toLowerCase();
      pathSegments = rawPath.slice(1);
    }
  } else if (parsedUrl.protocol === 'https:') {
    scheme = 'https';
    if (parsedUrl.hostname.toLowerCase() !== DEEP_LINK_UNIVERSAL_HOST) {
      throw new DomainError('INVALID_DEEP_LINK');
    }
    const rawPath = parsedUrl.pathname
      .split('/')
      .map((seg) => decodeURIComponent(seg))
      .filter((seg) => seg.length > 0);
    routeCandidate = (rawPath[0] ?? '').toLowerCase();
    pathSegments = rawPath.slice(1);
  } else {
    throw new DomainError('INVALID_DEEP_LINK');
  }

  if (pathSegments.length > 1) {
    throw new DomainError('INVALID_DEEP_LINK');
  }

  const routeCheck = deepLinkRouteSchema.safeParse(routeCandidate);
  if (!routeCheck.success) {
    throw new DomainError('INVALID_DEEP_LINK');
  }

  const params: Record<string, string> = {};
  parsedUrl.searchParams.forEach((value, key) => {
    params[key] = value;
  });

  return {
    route: routeCheck.data,
    scheme,
    entityId: pathSegments[0] ?? null,
    params,
    rawUrl: trimmed,
  };
}

/**
 * Build a validated `gymtrack://<route>` or `https://gymtrack.app/<route>` deep link (§240).
 */
export function buildDeepLink(
  route: DeepLinkRoute,
  params?: Record<string, string | number | boolean | undefined>,
  options: BuildDeepLinkOptions = {},
): string {
  const validRoute = deepLinkRouteSchema.safeParse(route);
  if (!validRoute.success) {
    throw new DomainError('INVALID_DEEP_LINK');
  }

  const base = options.universal
    ? `https://${DEEP_LINK_UNIVERSAL_HOST}/${validRoute.data}`
    : `${DEEP_LINK_SCHEME}://${validRoute.data}`;

  const withEntity =
    options.entityId && options.entityId.trim().length > 0
      ? `${base}/${encodeURIComponent(options.entityId.trim())}`
      : base;

  if (!params) return withEntity;

  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) return withEntity;

  const search = new URLSearchParams();
  for (const [key, value] of entries) {
    search.set(key, String(value));
  }
  return `${withEntity}?${search.toString()}`;
}

export { DEEP_LINK_ROUTES };
