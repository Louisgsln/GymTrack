import {
  BRAND_MARK_URL,
  FAVICON_LINK,
  getBrandMark,
  getBrowserScript,
} from './browser-assets';
import { APP_NAME } from '../src/constants/brand';
import { webFontData } from '../src/theme/webTypography';
import {
  createHash,
  createHmac,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';
import { z } from 'zod';
import {
  WriteQueue,
  type Database,
  type SqlConnection,
  type SqlValue,
} from '../src/database/connection';
import { migrate, migrations } from '../src/database/migrations';
import { shiftDiaryDate } from '../src/features/nutrition/diaryOperations';
import { createMemorySessionStore } from '../src/providers/supabaseAuth';
import { EntityRepository } from '../src/repositories/entities';
import {
  assignAdminRole,
  contentCatalogActionSchema,
  disableFood,
  getActiveAdminRole,
  listAdminAuditLogs,
  listAdminFoodOverrides,
  listAdminRoles,
  mergeDuplicateFoods,
  moderateAbuseReport,
  recordContentCatalogAction,
  recordUserSuspension,
  resolveFoodReport,
  revokeAdminRole,
  verifyFood,
} from '../src/services/adminService';
import { createAuthSyncServices } from '../src/services/authSync';
import { serializeUserDataExportJson } from '../src/services/dataExport';
import { createEcosystemPlatformServices } from '../src/services/ecosystemPlatform';
import { createHealthProgressServices } from '../src/services/healthProgress';
import { createNutritionAdvancedServices } from '../src/services/nutritionAdvanced';
import { createNutritionCoreServices } from '../src/services/nutritionCore';
import { listRecipeLibrary } from '../src/services/recipeLibrary';
import { RoutineFolderService } from '../src/services/routineFolders';
import { RoutineService } from '../src/services/routines';
import { TrainingService } from '../src/services/training';
import {
  ADMIN_ACTION_TYPES,
  adminRoleSchema,
  roleHasAdminCapability,
  type AdminActionType,
  type AdminFoodOverride,
  type AdminRole,
  type WebCompanionRoute,
} from '../src/types/adminAudit';
import {
  foodProviderIdSchema,
  foodReportSchema,
  userFoodSchema,
  type FoodProviderId,
  type FoodReport,
} from '../src/types/nutrition';
import { reportSchema, type Report } from '../src/types/social';
import { DomainError } from '../src/utils/errors';
import {
  ADMIN_WEB_TABS,
  type AdminFoodItemRow,
  type AdminWebTab,
} from './admin/AdminWebApp';
import { renderAdminWebDocument, type AdminWebTheme } from './admin/render';
import {
  DEFAULT_COMPANION_ROUTE,
  companionExportFilename,
  loadWebCompanionSnapshot,
  resolveCompanionPathRoute,
  resolveCompanionQueryRoute,
  type WebCompanionLocale,
  type WebCompanionServices,
} from './companion/model';
import {
  renderWebCompanionDocument,
  type WebCompanionTheme,
} from './companion/render';

export type GymTrackWebServerMode = 'companion' | 'admin';

export interface GymTrackWebServerOptions {
  mode: GymTrackWebServerMode;
  dbPath?: string;
  ownerId?: string;
  actorId?: string;
  authToken?: string;
  port?: number;
  host?: string;
  locale?: WebCompanionLocale;
  diaryDate?: string;
  startDate?: string;
  endDate?: string;
}

export interface GymTrackWebServerHandle {
  server: Server;
  url: string;
  port: number;
  host: string;
  mode: GymTrackWebServerMode;
  ownerId: string;
  close: () => Promise<void>;
}

export interface NodeSqliteHandle {
  db: Database;
  close: () => void;
}

export const SESSION_COOKIE_NAME = 'gymtrack_web_session';
export const CSRF_HEADER_NAME = 'x-gymtrack-csrf';
const MAX_JSON_BODY_BYTES = 64 * 1024;
const GZIP_MIN_BYTES = 1024;
const ASSET_CACHE_CONTROL =
  'public, max-age=3600, stale-while-revalidate=86400';
const ASSET_FONT_CACHE_CONTROL = 'public, max-age=31536000, immutable';

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
  'Cache-Control': 'no-store',
};

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

const DEFAULT_DEMO_OWNER_ID = '00000000-0000-4000-8000-000000000001';
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const uuidSchema = z.uuid();

const verifyOrDisableFoodBodySchema = z.object({
  foodId: z.string().trim().min(1).max(160),
  provider: foodProviderIdSchema,
  reason: z.string().trim().min(1).max(1000),
});

const mergeFoodsBodySchema = z.object({
  duplicateFoodId: z.string().trim().min(1).max(160),
  canonicalFoodId: z.string().trim().min(1).max(160),
  provider: foodProviderIdSchema,
  reason: z.string().trim().min(1).max(1000),
});

const resolveFoodReportBodySchema = z.object({
  reportId: z.uuid(),
  resolutionStatus: z.enum(['RESOLVED', 'SUBMITTED']),
  reason: z.string().trim().min(1).max(1000),
});

const contentActionBodySchema = z.object({
  action: contentCatalogActionSchema,
  targetId: z.string().trim().min(1).max(160),
  reason: z.string().trim().min(1).max(1000),
  details: z.record(z.string(), z.unknown()).default({}),
});

const moderateReportBodySchema = z.object({
  reportId: z.uuid(),
  decision: z.enum(['REVIEWED', 'ACTIONED', 'DISMISSED']),
  reason: z.string().trim().min(1).max(1000),
});

const suspendUserBodySchema = z.object({
  targetUserId: z.uuid(),
  reason: z.string().trim().min(1).max(1000),
  durationDays: z.number().int().min(1).max(3650).optional(),
});

const assignRoleBodySchema = z.object({
  targetUserId: z.uuid(),
  role: adminRoleSchema,
  reason: z.string().trim().min(1).max(1000),
});

const revokeRoleBodySchema = z.object({
  targetUserId: z.uuid(),
  reason: z.string().trim().min(1).max(1000),
});

const authSessionBodySchema = z.object({
  token: z.string().min(1),
});

const ADMIN_POST_ROUTES = new Set([
  '/api/admin/verify-food',
  '/api/admin/disable-food',
  '/api/admin/merge-foods',
  '/api/admin/resolve-food-report',
  '/api/admin/content-action',
  '/api/admin/moderate-report',
  '/api/admin/suspend-user',
  '/api/admin/assign-role',
  '/api/admin/revoke-role',
]);

function constantTimeEquals(a: string, b: string): boolean {
  const hashA = createHash('sha256').update(a, 'utf8').digest();
  const hashB = createHash('sha256').update(b, 'utf8').digest();
  return timingSafeEqual(hashA, hashB);
}

function deriveSessionCookieValue(authToken: string): string {
  return createHmac('sha256', authToken)
    .update('gymtrack-web-session:v1')
    .digest('hex');
}

function parseCookies(headerValue: string | undefined): Record<string, string> {
  if (!headerValue) return {};
  const cookies: Record<string, string> = {};
  for (const part of headerValue.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = part.slice(0, eqIndex).trim();
    const val = part.slice(eqIndex + 1).trim();
    if (key) {
      cookies[key] = val;
    }
  }
  return cookies;
}

function buildSessionCookieHeader(
  authToken: string,
  req: IncomingMessage,
): string {
  const value = deriveSessionCookieValue(authToken);
  const forwardedProto = req.headers['x-forwarded-proto'];
  const isSecure =
    (typeof forwardedProto === 'string' &&
      forwardedProto.split(',')[0]?.trim().toLowerCase() === 'https') ||
    false;
  return `${SESSION_COOKIE_NAME}=${value}; Path=/; HttpOnly; SameSite=Strict${isSecure ? '; Secure' : ''}`;
}

function buildClearSessionCookieHeader(): string {
  return `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;
}

function extractBearerToken(req: IncomingMessage): string | undefined {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string') return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  return match?.[1]?.trim() || undefined;
}

function verifyRequestAuth(
  req: IncomingMessage,
  authToken: string,
): { authorized: boolean; viaBearer: boolean } {
  const bearer = extractBearerToken(req);
  if (bearer && constantTimeEquals(bearer, authToken)) {
    return { authorized: true, viaBearer: true };
  }

  const cookies = parseCookies(req.headers.cookie);
  const sessionCookie = cookies[SESSION_COOKIE_NAME];
  if (sessionCookie) {
    const expectedDerived = deriveSessionCookieValue(authToken);
    if (
      constantTimeEquals(sessionCookie, expectedDerived) ||
      constantTimeEquals(sessionCookie, authToken)
    ) {
      return { authorized: true, viaBearer: false };
    }
  }

  return { authorized: false, viaBearer: false };
}

function checkCsrfProtection(
  req: IncomingMessage,
): { ok: true } | { ok: false; status: number; error: string } {
  const csrfHeader = req.headers[CSRF_HEADER_NAME];
  if (csrfHeader !== '1') {
    return { ok: false, status: 403, error: 'CSRF_TOKEN_REQUIRED' };
  }

  const secFetchSite = req.headers['sec-fetch-site'];
  if (
    typeof secFetchSite === 'string' &&
    secFetchSite !== 'same-origin' &&
    secFetchSite !== 'none'
  ) {
    return { ok: false, status: 403, error: 'CSRF_ORIGIN_MISMATCH' };
  }

  const hostHeader = req.headers.host?.trim().toLowerCase();
  const originHeader =
    typeof req.headers.origin === 'string'
      ? req.headers.origin.trim()
      : undefined;
  const refererHeader =
    typeof req.headers.referer === 'string'
      ? req.headers.referer.trim()
      : undefined;

  if (originHeader) {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      if (!hostHeader || originHost !== hostHeader) {
        return { ok: false, status: 403, error: 'CSRF_ORIGIN_MISMATCH' };
      }
    } catch {
      return { ok: false, status: 403, error: 'CSRF_ORIGIN_MISMATCH' };
    }
  } else if (refererHeader) {
    try {
      const refererHost = new URL(refererHeader).host.toLowerCase();
      if (!hostHeader || refererHost !== hostHeader) {
        return { ok: false, status: 403, error: 'CSRF_ORIGIN_MISMATCH' };
      }
    } catch {
      return { ok: false, status: 403, error: 'CSRF_ORIGIN_MISMATCH' };
    }
  }

  const contentType = req.headers['content-type'] ?? '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    return { ok: false, status: 415, error: 'UNSUPPORTED_MEDIA_TYPE' };
  }

  return { ok: true };
}

class HttpBodyError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
  ) {
    super(code);
    this.name = 'HttpBodyError';
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk;
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_JSON_BODY_BYTES) {
      throw new HttpBodyError(413, 'PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {};
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new HttpBodyError(400, 'INVALID_JSON');
  }
}

/**
 * Open a Node built-in `node:sqlite` (`DatabaseSync`) database wrapped in GymTrack's
 * serialized `Database` interface.
 */
export function openNodeSqlite(dbPath = ':memory:'): NodeSqliteHandle {
  const sqlite = new DatabaseSync(dbPath);
  const writes = new WriteQueue();
  const connection: SqlConnection = {
    exec: async (sql) => {
      sqlite.exec(sql);
    },
    run: async (sql, params: SqlValue[] = []) => {
      sqlite.prepare(sql).run(...params);
    },
    all: async <T>(sql: string, params: SqlValue[] = []) =>
      sqlite.prepare(sql).all(...params) as T[],
    first: async <T>(sql: string, params: SqlValue[] = []) =>
      (sqlite.prepare(sql).get(...params) as T | undefined) ?? null,
  };
  const db: Database = {
    ...connection,
    transaction: <T>(work: (tx: SqlConnection) => Promise<T>) =>
      writes.run(async () => {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const value = await work(connection);
          sqlite.exec('COMMIT');
          return value;
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        }
      }),
  };

  let closed = false;
  return {
    db,
    close: () => {
      if (closed) return;
      closed = true;
      sqlite.close();
    },
  };
}

function isCompressibleContentType(contentType: string): boolean {
  const normalized = contentType.toLowerCase();
  return (
    normalized.startsWith('text/') ||
    normalized.startsWith('application/json') ||
    normalized.startsWith('application/javascript')
  );
}

function acceptsGzip(acceptEncoding: string | undefined): boolean {
  if (!acceptEncoding) return false;
  return /\bgzip\b/i.test(acceptEncoding);
}

function writeResponse(
  res: ServerResponse,
  statusCode: number,
  contentType: string,
  body: string | Buffer,
  extraHeaders: Record<string, string> = {},
  isHead = false,
  acceptEncoding?: string,
): void {
  const rawPayload =
    typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  const shouldCompress =
    rawPayload.byteLength >= GZIP_MIN_BYTES &&
    acceptsGzip(acceptEncoding) &&
    isCompressibleContentType(contentType);
  const payload = shouldCompress ? gzipSync(rawPayload) : rawPayload;
  const compressionHeaders: Record<string, string> = shouldCompress
    ? {
        'Content-Encoding': 'gzip',
        Vary: extraHeaders.Vary
          ? `${extraHeaders.Vary}, Accept-Encoding`
          : 'Accept-Encoding',
      }
    : {};
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': contentType,
    ...extraHeaders,
    ...compressionHeaders,
    'Content-Length': String(payload.byteLength),
  });
  if (isHead) {
    res.end();
    return;
  }
  res.end(payload);
}

function writeJson(
  res: ServerResponse,
  statusCode: number,
  data: unknown,
  extraHeaders: Record<string, string> = {},
  isHead = false,
  acceptEncoding?: string,
): void {
  writeResponse(
    res,
    statusCode,
    'application/json; charset=utf-8',
    JSON.stringify(data),
    extraHeaders,
    isHead,
    acceptEncoding,
  );
}

function writeHtml(
  res: ServerResponse,
  statusCode: number,
  html: string,
  extraHeaders: Record<string, string> = {},
  isHead = false,
  acceptEncoding?: string,
): void {
  writeResponse(
    res,
    statusCode,
    'text/html; charset=utf-8',
    html,
    extraHeaders,
    isHead,
    acceptEncoding,
  );
}

function writeUnauthorized(
  res: ServerResponse,
  pathname: string,
  isHead: boolean,
  acceptEncoding?: string,
): void {
  const headers = { 'WWW-Authenticate': 'Bearer realm="GymTrack"' };
  if (pathname.startsWith('/api/')) {
    writeJson(
      res,
      401,
      { error: 'UNAUTHORIZED' },
      headers,
      isHead,
      acceptEncoding,
    );
    return;
  }
  writeHtml(
    res,
    401,
    `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${APP_NAME} — Authentication Required</title>
  ${FAVICON_LINK}
</head>
<body>
  <main role="alert">
    <h1>Authentication Required</h1>
    <p>Provide a valid <code>Authorization: Bearer &lt;token&gt;</code> header or authenticated session cookie to access this ${APP_NAME} instance.</p>
  </main>
</body>
</html>`,
    headers,
    isHead,
    acceptEncoding,
  );
}

async function resolveOwnerId(
  db: Database,
  explicitOwnerId?: string,
): Promise<string> {
  if (explicitOwnerId) {
    return uuidSchema.parse(explicitOwnerId);
  }

  const stored = await db.first<{ value: string }>(
    "SELECT value FROM local_settings WHERE key = 'local_owner_id'",
  );
  if (stored) {
    const parsed = uuidSchema.safeParse(stored.value);
    if (parsed.success) {
      return parsed.data;
    }
  }

  const demoReceipt = await db.first<{ key: string }>(
    "SELECT key FROM local_settings WHERE key LIKE 'demo-workspace-seed:v1:%' ORDER BY key ASC LIMIT 1",
  );
  if (demoReceipt) {
    const candidate = demoReceipt.key.slice('demo-workspace-seed:v1:'.length);
    const parsed = uuidSchema.safeParse(candidate);
    if (parsed.success) {
      return parsed.data;
    }
  }

  return DEFAULT_DEMO_OWNER_ID;
}

async function readSchemaVersion(db: Database): Promise<number> {
  const row = await db.first<{ version: number | null }>(
    'SELECT MAX(version) AS version FROM schema_migrations',
  );
  return Number(row?.version ?? migrations.length);
}

function parseLocaleParam(
  raw: string | null,
  fallback: WebCompanionLocale,
): WebCompanionLocale {
  if (raw === 'fr' || raw === 'en') {
    return raw;
  }
  return fallback;
}

function parseThemeParam(raw: string | null): WebCompanionTheme {
  return raw === 'dark' ? 'dark' : 'light';
}

function parseAdminTabParam(raw: string | null): AdminWebTab | undefined {
  if (raw && (ADMIN_WEB_TABS as readonly string[]).includes(raw)) {
    return raw as AdminWebTab;
  }
  return undefined;
}

function parseDateParam(raw: string | null, fallback: string): string {
  if (raw && ISO_DATE_RE.test(raw)) {
    return raw;
  }
  return fallback;
}

function resolveDateWindow(
  searchParams: URLSearchParams,
  options: Pick<
    GymTrackWebServerOptions,
    'diaryDate' | 'startDate' | 'endDate'
  >,
): { diaryDate: string; startDate: string; endDate: string } {
  const todayUtc = new Date().toISOString().slice(0, 10);
  const defaultDiaryDate = options.diaryDate ?? todayUtc;
  const diaryDate = parseDateParam(
    searchParams.get('date') ?? searchParams.get('diaryDate'),
    defaultDiaryDate,
  );
  const defaultEndDate = options.endDate ?? diaryDate;
  const endDate = parseDateParam(searchParams.get('endDate'), defaultEndDate);
  const defaultStartDate = options.startDate ?? shiftDiaryDate(endDate, -29);
  const startDate = parseDateParam(
    searchParams.get('startDate'),
    defaultStartDate,
  );
  return { diaryDate, startDate, endDate };
}

function buildCompanionServices(repo: EntityRepository): WebCompanionServices {
  const training = new TrainingService(repo);
  const routines = new RoutineService(repo);
  const routineFolders = new RoutineFolderService(repo);
  const nutritionCore = createNutritionCoreServices(repo, {
    isOnline: () => false,
  });
  const nutritionAdvanced = createNutritionAdvancedServices(
    repo,
    nutritionCore.catalog,
  );
  const healthProgress = createHealthProgressServices(repo);
  const authSync = createAuthSyncServices(repo, {
    authConfig: { url: undefined, anonKey: undefined },
    sessionStore: createMemorySessionStore(),
  });
  const ecosystemPlatform = createEcosystemPlatformServices(repo);

  return {
    training,
    routines,
    routineFolders,
    nutritionCore,
    nutritionAdvanced,
    healthProgress,
    authSync,
    planningPhotos: {
      recipeLibrary: {
        list: () => listRecipeLibrary(),
      },
    },
    ecosystemPlatform,
  };
}

async function listActiveFoodReports(db: Database): Promise<FoodReport[]> {
  const rows = await db.all<{ payload: string }>(
    'SELECT payload FROM food_reports ORDER BY updated_at DESC LIMIT 200',
  );
  const reports: FoodReport[] = [];
  for (const row of rows) {
    const parsed = foodReportSchema.safeParse(JSON.parse(row.payload));
    if (parsed.success) {
      reports.push(parsed.data);
    }
  }
  return reports;
}

async function listActiveAbuseReports(db: Database): Promise<Report[]> {
  const rows = await db.all<{ payload: string }>(
    'SELECT payload FROM reports ORDER BY updated_at DESC LIMIT 200',
  );
  const reports: Report[] = [];
  for (const row of rows) {
    const parsed = reportSchema.safeParse(JSON.parse(row.payload));
    if (parsed.success && !parsed.data.deletedAt) {
      reports.push(parsed.data);
    }
  }
  return reports;
}

async function listAdminFoods(
  db: Database,
  foodOverrides: readonly AdminFoodOverride[],
  foodReports: readonly FoodReport[],
): Promise<AdminFoodItemRow[]> {
  const byKey = new Map<string, AdminFoodItemRow>();

  const addItem = (item: AdminFoodItemRow) => {
    const key = `${item.provider}:${item.foodId}`;
    if (!byKey.has(key)) {
      byKey.set(key, item);
    }
  };

  const cachedRows = await db.all<{
    provider: string;
    external_id: string;
    name: string;
    brand: string | null;
  }>(
    `SELECT provider, external_id, name, brand
     FROM food_cache
     ORDER BY last_synced_at DESC
     LIMIT 200`,
  );
  for (const row of cachedRows) {
    const provider = foodProviderIdSchema.safeParse(row.provider);
    if (!provider.success) continue;
    addItem({
      foodId: row.external_id,
      name: row.name,
      provider: provider.data,
      brand: row.brand ?? undefined,
    });
  }

  const userFoodRows = await db.all<{ payload: string }>(
    `SELECT payload
     FROM user_foods
     WHERE deleted_at IS NULL
     ORDER BY updated_at DESC
     LIMIT 200`,
  );
  for (const row of userFoodRows) {
    const parsed = userFoodSchema.safeParse(JSON.parse(row.payload));
    if (!parsed.success || parsed.data.deletedAt) continue;
    addItem({
      foodId: parsed.data.externalId ?? parsed.data.id,
      name: parsed.data.name,
      provider: parsed.data.provider,
      brand: parsed.data.brand,
    });
  }

  for (const report of foodReports) {
    addItem({
      foodId: report.externalId,
      name: report.foodName,
      provider: report.provider,
    });
  }

  for (const override of foodOverrides) {
    addItem({
      foodId: override.foodId,
      name: override.foodId,
      provider: override.provider as FoodProviderId,
    });
  }

  return Array.from(byKey.values());
}

async function loadAdminConsoleState(
  db: Database,
  actorId: string,
  actorRole: AdminRole,
) {
  const canInspectFoods = roleHasAdminCapability(actorRole, 'FOOD_INSPECT');
  const [foodOverrides, foodReports, abuseReports, auditLogs, adminRoles] =
    await Promise.all([
      canInspectFoods ? listAdminFoodOverrides(db) : Promise.resolve([]),
      canInspectFoods ? listActiveFoodReports(db) : Promise.resolve([]),
      roleHasAdminCapability(actorRole, 'MODERATION_REVIEW_REPORTS')
        ? listActiveAbuseReports(db)
        : Promise.resolve([]),
      roleHasAdminCapability(actorRole, 'AUDIT_LOG_READ')
        ? listAdminAuditLogs(db, {
            actorId,
            limit: 100,
          })
        : Promise.resolve([]),
      roleHasAdminCapability(actorRole, 'ROLE_MANAGE')
        ? listAdminRoles(db, { includeRevoked: true })
        : Promise.resolve([]),
    ]);

  const foods = canInspectFoods
    ? await listAdminFoods(db, foodOverrides, foodReports)
    : [];

  return {
    foods,
    foodOverrides,
    foodReports,
    abuseReports,
    auditLogs,
    adminRoles,
  };
}

/**
 * Create and start a local GymTrack HTTP server backed by real SQLite v18
 * for either the Web Companion (`mode: 'companion'`, §184) or Admin Web Console
 * (`mode: 'admin'`, §185–§188).
 */
export async function createGymTrackWebServer(
  options: GymTrackWebServerOptions,
): Promise<GymTrackWebServerHandle> {
  const mode: GymTrackWebServerMode =
    options.mode === 'admin' ? 'admin' : 'companion';
  const host = options.host ?? '127.0.0.1';
  const requestedPort = options.port ?? (mode === 'admin' ? 4174 : 4173);
  const defaultLocale: WebCompanionLocale =
    options.locale === 'fr' ? 'fr' : 'en';

  const envToken =
    mode === 'admin'
      ? (process.env.GYMTRACK_ADMIN_TOKEN ?? process.env.GYMTRACK_WEB_TOKEN)
      : (process.env.GYMTRACK_WEB_TOKEN ?? process.env.GYMTRACK_ADMIN_TOKEN);
  const authToken = (options.authToken ?? envToken)?.trim() || undefined;

  if (!isLoopbackHost(host) && !authToken) {
    const error = new Error(
      `AUTH_REQUIRED_FOR_NON_LOOPBACK: Refusing to bind to non-loopback host "${host}" without an auth token (--token, GYMTRACK_WEB_TOKEN, or GYMTRACK_ADMIN_TOKEN).`,
    ) as Error & { code: string };
    error.code = 'AUTH_REQUIRED_FOR_NON_LOOPBACK';
    throw error;
  }

  const sqliteHandle = openNodeSqlite(options.dbPath ?? ':memory:');
  let resolvedOwnerId: string;
  let schemaVersion: number;
  let companionServices: WebCompanionServices | null = null;

  try {
    await migrate(sqliteHandle.db);
    schemaVersion = await readSchemaVersion(sqliteHandle.db);
    resolvedOwnerId = await resolveOwnerId(sqliteHandle.db, options.ownerId);

    if (mode === 'companion') {
      const repo = new EntityRepository(sqliteHandle.db, resolvedOwnerId, {
        id: randomUUID,
        now: () => new Date().toISOString(),
      });
      companionServices = buildCompanionServices(repo);
    }
  } catch (error) {
    sqliteHandle.close();
    throw error;
  }

  const handleRequest = async (
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> => {
    const method = (req.method ?? 'GET').toUpperCase();
    const isHead = method === 'HEAD';
    const isGetOrHead = method === 'GET' || isHead;
    const isPost = method === 'POST';

    const parsedUrl = new URL(req.url ?? '/', `http://${host}`);
    const pathname = parsedUrl.pathname;
    const normalizedPath =
      pathname.length > 1 && pathname.endsWith('/')
        ? pathname.slice(0, -1)
        : pathname;
    const searchParams = parsedUrl.searchParams;
    const acceptEncoding =
      typeof req.headers['accept-encoding'] === 'string'
        ? req.headers['accept-encoding']
        : undefined;

    if (!isGetOrHead && !isPost) {
      writeJson(
        res,
        405,
        { error: 'METHOD_NOT_ALLOWED' },
        { Allow: 'GET, HEAD, POST' },
        isHead,
        acceptEncoding,
      );
      return;
    }

    const configuredActorId =
      mode === 'admin' ? options.actorId?.trim() || undefined : undefined;
    const actorRole =
      mode === 'admin' && configuredActorId
        ? await getActiveAdminRole(sqliteHandle.db, configuredActorId)
        : null;
    const adminDenied = mode === 'admin' && (!configuredActorId || !actorRole);

    // Session login/logout endpoints (when token auth is configured)
    if (pathname === '/api/auth/session') {
      if (!isPost) {
        writeJson(
          res,
          405,
          { error: 'METHOD_NOT_ALLOWED' },
          { Allow: 'POST' },
          isHead,
        );
        return;
      }
      if (!authToken) {
        writeJson(res, 200, { ok: true, authRequired: false });
        return;
      }
      const bearer = extractBearerToken(req);
      let candidateToken = bearer;
      if (!candidateToken) {
        const body = authSessionBodySchema.parse(await readJsonBody(req));
        candidateToken = body.token;
      }
      if (!constantTimeEquals(candidateToken, authToken)) {
        writeJson(
          res,
          401,
          { error: 'UNAUTHORIZED' },
          { 'WWW-Authenticate': 'Bearer realm="GymTrack"' },
        );
        return;
      }
      writeJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': buildSessionCookieHeader(authToken, req) },
      );
      return;
    }

    if (pathname === '/api/auth/logout') {
      if (!isPost) {
        writeJson(
          res,
          405,
          { error: 'METHOD_NOT_ALLOWED' },
          { Allow: 'POST' },
          isHead,
        );
        return;
      }
      writeJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': buildClearSessionCookieHeader() },
      );
      return;
    }

    // Public static assets & healthcheck (GET/HEAD only)
    if (normalizedPath === '/assets/print.js') {
      if (!isGetOrHead) {
        writeJson(
          res,
          405,
          { error: 'METHOD_NOT_ALLOWED' },
          { Allow: 'GET, HEAD' },
          isHead,
          acceptEncoding,
        );
        return;
      }
      writeResponse(
        res,
        200,
        'text/javascript; charset=utf-8',
        "window.addEventListener('load',()=>window.print())",
        { 'Cache-Control': ASSET_CACHE_CONTROL },
        isHead,
        acceptEncoding,
      );
      return;
    }
    if (
      normalizedPath === BRAND_MARK_URL ||
      normalizedPath === '/favicon.ico'
    ) {
      if (!isGetOrHead) {
        writeJson(
          res,
          405,
          { error: 'METHOD_NOT_ALLOWED' },
          { Allow: 'GET, HEAD' },
          isHead,
          acceptEncoding,
        );
        return;
      }
      if (normalizedPath === BRAND_MARK_URL) {
        writeResponse(
          res,
          200,
          'image/png',
          await getBrandMark(),
          { 'Cache-Control': ASSET_CACHE_CONTROL },
          isHead,
        );
      } else {
        res.writeHead(204, { ...SECURITY_HEADERS });
        res.end();
      }
      return;
    }
    if (normalizedPath === '/assets/gymtrack.js') {
      if (!isGetOrHead) {
        writeJson(
          res,
          405,
          { error: 'METHOD_NOT_ALLOWED' },
          { Allow: 'GET, HEAD' },
          isHead,
          acceptEncoding,
        );
        return;
      }
      if (adminDenied) {
        writeJson(
          res,
          403,
          { error: 'ADMIN_ROLE_REQUIRED' },
          {},
          isHead,
          acceptEncoding,
        );
        return;
      }
      writeResponse(
        res,
        200,
        'text/javascript; charset=utf-8',
        await getBrowserScript(),
        { 'Cache-Control': ASSET_CACHE_CONTROL },
        isHead,
        acceptEncoding,
      );
      return;
    }
    const requestedFont = /^\/assets\/fonts\/([a-z0-9-]+)\.woff2$/.exec(
      normalizedPath,
    )?.[1];
    if (requestedFont && Object.hasOwn(webFontData, requestedFont)) {
      if (!isGetOrHead) {
        writeJson(
          res,
          405,
          { error: 'METHOD_NOT_ALLOWED' },
          { Allow: 'GET, HEAD' },
          isHead,
          acceptEncoding,
        );
        return;
      }
      const data = webFontData[requestedFont as keyof typeof webFontData];
      writeResponse(
        res,
        200,
        'font/woff2',
        Buffer.from(data, 'base64'),
        { 'Cache-Control': ASSET_FONT_CACHE_CONTROL },
        isHead,
        acceptEncoding,
      );
      return;
    }

    if (normalizedPath === '/api/health' || normalizedPath === '/health') {
      if (!isGetOrHead) {
        writeJson(
          res,
          405,
          { error: 'METHOD_NOT_ALLOWED' },
          { Allow: 'GET, HEAD' },
          isHead,
          acceptEncoding,
        );
        return;
      }
      if (adminDenied) {
        writeJson(
          res,
          403,
          { error: 'ADMIN_ROLE_REQUIRED' },
          {},
          isHead,
          acceptEncoding,
        );
        return;
      }
      writeJson(
        res,
        200,
        { ok: true, mode, schemaVersion },
        {},
        isHead,
        acceptEncoding,
      );
      return;
    }

    const cleanCompanionRoute =
      mode === 'companion' ? resolveCompanionPathRoute(normalizedPath) : null;

    // Enforce Bearer or HttpOnly SameSite=Strict cookie authentication on all private routes
    let authResponseHeaders: Record<string, string> = {};
    if (authToken) {
      const authResult = verifyRequestAuth(req, authToken);
      if (!authResult.authorized) {
        writeUnauthorized(res, normalizedPath, isHead, acceptEncoding);
        return;
      }
      if (
        authResult.viaBearer &&
        (normalizedPath === '/' || cleanCompanionRoute !== null)
      ) {
        authResponseHeaders = {
          'Set-Cookie': buildSessionCookieHeader(authToken, req),
        };
      }
    }

    if (mode === 'companion' && companionServices) {
      if (!isGetOrHead) {
        writeJson(
          res,
          405,
          { error: 'METHOD_NOT_ALLOWED' },
          { Allow: 'GET, HEAD' },
          isHead,
          acceptEncoding,
        );
        return;
      }

      const locale = parseLocaleParam(
        searchParams.get('lang') ?? searchParams.get('locale'),
        defaultLocale,
      );
      const theme = parseThemeParam(searchParams.get('theme'));
      const windowDates = resolveDateWindow(searchParams, options);

      if (normalizedPath === '/' || cleanCompanionRoute !== null) {
        let route: WebCompanionRoute;
        if (cleanCompanionRoute !== null) {
          route = cleanCompanionRoute;
        } else if (searchParams.has('route')) {
          const queriedRoute = resolveCompanionQueryRoute(
            searchParams.get('route'),
          );
          if (!queriedRoute) {
            writeJson(
              res,
              404,
              { error: 'NOT_FOUND' },
              {},
              isHead,
              acceptEncoding,
            );
            return;
          }
          route = queriedRoute;
        } else {
          route = DEFAULT_COMPANION_ROUTE;
        }

        const snapshot = await loadWebCompanionSnapshot(
          companionServices,
          resolvedOwnerId,
          {
            diaryDate: windowDates.diaryDate,
            startDate: windowDates.startDate,
            endDate: windowDates.endDate,
            locale,
          },
        );
        const html = renderWebCompanionDocument(snapshot, {
          route,
          locale,
          theme,
        });
        writeHtml(res, 200, html, authResponseHeaders, isHead, acceptEncoding);
        return;
      }

      if (normalizedPath === '/api/snapshot') {
        const snapshot = await loadWebCompanionSnapshot(
          companionServices,
          resolvedOwnerId,
          {
            diaryDate: windowDates.diaryDate,
            startDate: windowDates.startDate,
            endDate: windowDates.endDate,
            locale,
          },
        );
        writeJson(res, 200, snapshot, {}, isHead, acceptEncoding);
        return;
      }

      if (normalizedPath === '/api/export/report.html') {
        const html =
          await companionServices.ecosystemPlatform.dataExport.generatePrintableReportHtml(
            {
              startDate: windowDates.startDate,
              endDate: windowDates.endDate,
              locale,
            },
          );
        writeHtml(
          res,
          200,
          searchParams.get('print') === '1'
            ? html.replace(
                '</body>',
                '<script defer src="/assets/print.js"></script></body>',
              )
            : html,
          {},
          isHead,
          acceptEncoding,
        );
        return;
      }

      if (
        normalizedPath === '/api/export/diary.csv' ||
        normalizedPath === '/api/export/workouts.csv'
      ) {
        const exports = companionServices.ecosystemPlatform.dataExport;
        const diary = normalizedPath.endsWith('/diary.csv');
        const csv = diary
          ? await exports.exportDiaryCsv()
          : await exports.exportWorkoutsCsv();
        writeResponse(
          res,
          200,
          'text/csv; charset=utf-8',
          csv,
          {
            'Content-Disposition': `attachment; filename="${companionExportFilename(diary ? 'diary.csv' : 'workouts.csv')}"`,
          },
          isHead,
          acceptEncoding,
        );
        return;
      }
      if (normalizedPath === '/api/export/json') {
        // Privacy-by-default (§182): strictly exclude sensitive health logs and private notes.
        const exportPayload =
          await companionServices.ecosystemPlatform.dataExport.exportJson({
            includeSensitiveHealth: false,
            includePrivateNotes: false,
          });
        writeResponse(
          res,
          200,
          'application/json; charset=utf-8',
          serializeUserDataExportJson(exportPayload),
          {
            'Content-Disposition': `attachment; filename="${companionExportFilename('json')}"`,
          },
          isHead,
          acceptEncoding,
        );
        return;
      }

      writeJson(res, 404, { error: 'NOT_FOUND' }, {}, isHead, acceptEncoding);
      return;
    }

    // Admin Web mode (§185–§188)
    if (ADMIN_POST_ROUTES.has(normalizedPath)) {
      if (!isPost) {
        writeJson(
          res,
          405,
          { error: 'METHOD_NOT_ALLOWED' },
          { Allow: 'POST' },
          isHead,
        );
        return;
      }

      const csrf = checkCsrfProtection(req);
      if (!csrf.ok) {
        writeJson(res, csrf.status, { error: csrf.error });
        return;
      }

      if (!configuredActorId || !actorRole) {
        writeJson(res, 403, { error: 'ADMIN_ROLE_REQUIRED' });
        return;
      }

      const rawBody = await readJsonBody(req);
      const createAdminRepo = () =>
        new EntityRepository(sqliteHandle.db, configuredActorId, {
          id: randomUUID,
          now: () => new Date().toISOString(),
        });

      if (pathname === '/api/admin/verify-food') {
        const input = verifyOrDisableFoodBodySchema.parse(rawBody);
        const result = await verifyFood(sqliteHandle.db, {
          actorId: configuredActorId,
          foodId: input.foodId,
          provider: input.provider,
          reason: input.reason,
        });
        writeJson(res, 200, result);
        return;
      }

      if (pathname === '/api/admin/disable-food') {
        const input = verifyOrDisableFoodBodySchema.parse(rawBody);
        const result = await disableFood(sqliteHandle.db, {
          actorId: configuredActorId,
          foodId: input.foodId,
          provider: input.provider,
          reason: input.reason,
        });
        writeJson(res, 200, result);
        return;
      }

      if (pathname === '/api/admin/merge-foods') {
        const input = mergeFoodsBodySchema.parse(rawBody);
        const result = await mergeDuplicateFoods(sqliteHandle.db, {
          actorId: configuredActorId,
          duplicateFoodId: input.duplicateFoodId,
          canonicalFoodId: input.canonicalFoodId,
          provider: input.provider,
          reason: input.reason,
        });
        writeJson(res, 200, result);
        return;
      }

      if (pathname === '/api/admin/resolve-food-report') {
        const input = resolveFoodReportBodySchema.parse(rawBody);
        const result = await resolveFoodReport(
          sqliteHandle.db,
          createAdminRepo(),
          {
            actorId: configuredActorId,
            reportId: input.reportId,
            resolutionStatus: input.resolutionStatus,
            reason: input.reason,
          },
        );
        writeJson(res, 200, result);
        return;
      }

      if (pathname === '/api/admin/content-action') {
        const input = contentActionBodySchema.parse(rawBody);
        const auditLog = await recordContentCatalogAction(sqliteHandle.db, {
          actorId: configuredActorId,
          action: input.action,
          targetId: input.targetId,
          reason: input.reason,
          details: input.details,
        });
        writeJson(res, 200, { auditLog });
        return;
      }

      if (pathname === '/api/admin/moderate-report') {
        const input = moderateReportBodySchema.parse(rawBody);
        const result = await moderateAbuseReport(
          sqliteHandle.db,
          createAdminRepo(),
          {
            actorId: configuredActorId,
            reportId: input.reportId,
            decision: input.decision,
            reason: input.reason,
          },
        );
        writeJson(res, 200, result);
        return;
      }

      if (pathname === '/api/admin/suspend-user') {
        const input = suspendUserBodySchema.parse(rawBody);
        const auditLog = await recordUserSuspension(sqliteHandle.db, {
          actorId: configuredActorId,
          targetUserId: input.targetUserId,
          reason: input.reason,
          durationDays: input.durationDays,
        });
        writeJson(res, 200, { auditLog });
        return;
      }

      if (pathname === '/api/admin/assign-role') {
        const input = assignRoleBodySchema.parse(rawBody);
        const result = await assignAdminRole(sqliteHandle.db, {
          actorId: configuredActorId,
          targetUserId: input.targetUserId,
          role: input.role,
          reason: input.reason,
        });
        writeJson(res, 200, result);
        return;
      }

      if (pathname === '/api/admin/revoke-role') {
        const input = revokeRoleBodySchema.parse(rawBody);
        const result = await revokeAdminRole(sqliteHandle.db, {
          actorId: configuredActorId,
          targetUserId: input.targetUserId,
          reason: input.reason,
        });
        writeJson(res, 200, result);
        return;
      }
    }

    if (!isGetOrHead) {
      writeJson(
        res,
        405,
        { error: 'METHOD_NOT_ALLOWED' },
        { Allow: 'GET, HEAD' },
        isHead,
      );
      return;
    }

    if (normalizedPath === '/') {
      const theme: AdminWebTheme = parseThemeParam(searchParams.get('theme'));
      const locale = parseLocaleParam(
        searchParams.get('lang') ?? searchParams.get('locale'),
        defaultLocale,
      );

      if (!configuredActorId || !actorRole) {
        const deniedHtml = renderAdminWebDocument(
          {
            actorId: configuredActorId,
            actorRole: null,
          },
          { theme, locale },
        );
        writeHtml(
          res,
          403,
          deniedHtml,
          authResponseHeaders,
          isHead,
          acceptEncoding,
        );
        return;
      }

      const initialTab = parseAdminTabParam(searchParams.get('tab'));
      const state = await loadAdminConsoleState(
        sqliteHandle.db,
        configuredActorId,
        actorRole,
      );

      const html = renderAdminWebDocument(
        {
          actorId: configuredActorId,
          actorRole,
          initialTab,
          ...state,
        },
        { theme, locale },
      );
      writeHtml(res, 200, html, authResponseHeaders, isHead, acceptEncoding);
      return;
    }

    if (normalizedPath === '/api/admin/state') {
      if (!configuredActorId || !actorRole) {
        writeJson(
          res,
          403,
          { error: 'ADMIN_ROLE_REQUIRED' },
          {},
          isHead,
          acceptEncoding,
        );
        return;
      }
      const state = await loadAdminConsoleState(
        sqliteHandle.db,
        configuredActorId,
        actorRole,
      );
      writeJson(
        res,
        200,
        {
          actorId: configuredActorId,
          actorRole,
          ...state,
        },
        {},
        isHead,
        acceptEncoding,
      );
      return;
    }

    if (normalizedPath === '/api/audit-logs') {
      if (!configuredActorId || !actorRole) {
        writeJson(
          res,
          403,
          { error: 'ADMIN_ROLE_REQUIRED' },
          {},
          isHead,
          acceptEncoding,
        );
        return;
      }
      if (!roleHasAdminCapability(actorRole, 'AUDIT_LOG_READ')) {
        writeJson(
          res,
          403,
          { error: 'ADMIN_PERMISSION_DENIED' },
          {},
          isHead,
          acceptEncoding,
        );
        return;
      }

      const rawAction = searchParams.get('action');
      let filterAction: AdminActionType | undefined;
      if (rawAction && rawAction.trim().length > 0) {
        if (!(ADMIN_ACTION_TYPES as readonly string[]).includes(rawAction)) {
          writeJson(
            res,
            400,
            { error: 'INVALID_AUDIT_ACTION' },
            {},
            isHead,
            acceptEncoding,
          );
          return;
        }
        filterAction = rawAction as AdminActionType;
      }

      const rawTargetType = searchParams.get('targetType')?.trim() || undefined;
      const rawLimit = searchParams.get('limit');
      let limit: number | undefined;
      if (rawLimit !== null && rawLimit.trim().length > 0) {
        const parsedLimit = Number(rawLimit);
        if (
          !Number.isInteger(parsedLimit) ||
          parsedLimit < 1 ||
          parsedLimit > 1000
        ) {
          writeJson(
            res,
            400,
            { error: 'INVALID_AUDIT_LIMIT' },
            {},
            isHead,
            acceptEncoding,
          );
          return;
        }
        limit = parsedLimit;
      }

      const auditLogs = await listAdminAuditLogs(sqliteHandle.db, {
        actorId: configuredActorId,
        filterAction,
        filterTargetType: rawTargetType,
        limit,
      });

      writeJson(
        res,
        200,
        {
          actorId: configuredActorId,
          actorRole,
          count: auditLogs.length,
          auditLogs,
        },
        {},
        isHead,
        acceptEncoding,
      );
      return;
    }

    writeJson(res, 404, { error: 'NOT_FOUND' }, {}, isHead, acceptEncoding);
  };

  const server = createServer((req, res) => {
    void handleRequest(req, res).catch((error: unknown) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (error instanceof HttpBodyError) {
        writeJson(res, error.status, { error: error.code });
        return;
      }
      if (error instanceof z.ZodError) {
        writeJson(res, 400, { error: 'INVALID_REQUEST' });
        return;
      }
      if (error instanceof DomainError) {
        const status =
          error.code === 'ADMIN_ROLE_REQUIRED' ||
          error.code === 'ADMIN_PERMISSION_DENIED'
            ? 403
            : error.code === 'ADMIN_TARGET_NOT_FOUND' ||
                error.code === 'NOT_FOUND'
              ? 404
              : error.code === 'INVALID_DATE_RANGE' ||
                  error.code === 'SELF_ACTION_NOT_ALLOWED'
                ? 400
                : 500;
        writeJson(res, status, { error: error.code });
        return;
      }
      writeJson(res, 500, { error: 'INTERNAL_SERVER_ERROR' });
    });
  });

  try {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        server.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(requestedPort, host);
    });
  } catch (error) {
    sqliteHandle.close();
    throw error;
  }

  const address = server.address() as AddressInfo | null;
  const boundPort = address?.port ?? requestedPort;
  const urlHost =
    host.includes(':') && !host.startsWith('[') ? `[${host}]` : host;
  const url = `http://${urlHost}:${boundPort}`;

  let closePromise: Promise<void> | null = null;
  const close = (): Promise<void> => {
    if (closePromise) return closePromise;
    closePromise = new Promise<void>((resolve, reject) => {
      server.close((error) => {
        sqliteHandle.close();
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
    });
    return closePromise;
  };

  return {
    server,
    url,
    port: boundPort,
    host,
    mode,
    ownerId: resolvedOwnerId,
    close,
  };
}

export interface ParsedWebCliArgs {
  mode: GymTrackWebServerMode;
  port?: number;
  host?: string;
  dbPath?: string;
  ownerId?: string;
  actorId?: string;
  authToken?: string;
  locale?: WebCompanionLocale;
}

/**
 * Parse direct CLI arguments (`--mode=companion|admin`, `--port=...`, `--host=...`,
 * `--db=...`, `--owner=...`, `--actor=...`, `--token=...`, `--lang=fr|en`).
 */
export function parseWebServerCliArgs(
  argv: readonly string[],
): ParsedWebCliArgs {
  let mode: GymTrackWebServerMode = 'companion';
  let port: number | undefined;
  let host: string | undefined;
  let dbPath: string | undefined;
  let ownerId: string | undefined;
  let actorId: string | undefined;
  let authToken: string | undefined;
  let locale: WebCompanionLocale | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg || !arg.startsWith('--')) continue;

    const eqIndex = arg.indexOf('=');
    const key = eqIndex === -1 ? arg.slice(2) : arg.slice(2, eqIndex);
    const value = eqIndex === -1 ? argv[i + 1] : arg.slice(eqIndex + 1);
    if (eqIndex === -1 && value !== undefined) {
      i += 1;
    }
    if (!value) continue;

    if (key === 'mode' && (value === 'companion' || value === 'admin')) {
      mode = value;
    } else if (key === 'port') {
      const parsedPort = Number(value);
      if (
        Number.isInteger(parsedPort) &&
        parsedPort >= 0 &&
        parsedPort <= 65535
      ) {
        port = parsedPort;
      }
    } else if (key === 'host') {
      host = value;
    } else if (key === 'db') {
      dbPath = value;
    } else if (key === 'owner') {
      ownerId = value;
    } else if (key === 'actor') {
      actorId = value;
    } else if (key === 'token') {
      authToken = value;
    } else if (
      (key === 'lang' || key === 'locale') &&
      (value === 'fr' || value === 'en')
    ) {
      locale = value;
    }
  }

  const envToken =
    mode === 'admin'
      ? (process.env.GYMTRACK_ADMIN_TOKEN ?? process.env.GYMTRACK_WEB_TOKEN)
      : (process.env.GYMTRACK_WEB_TOKEN ?? process.env.GYMTRACK_ADMIN_TOKEN);

  return {
    mode,
    port,
    host,
    dbPath: dbPath ?? process.env.GYMTRACK_WEB_DB ?? './gymtrack-demo.sqlite',
    ownerId: ownerId ?? process.env.GYMTRACK_OWNER_ID,
    actorId: actorId ?? process.env.GYMTRACK_ADMIN_ACTOR_ID,
    authToken: authToken ?? envToken,
    locale,
  };
}

/**
 * Start the GymTrack local web server from CLI arguments and wire clean
 * SIGINT/SIGTERM shutdown. Invoked by `scripts/run-ts.mjs` without side effects
 * during test or library imports.
 */
export async function runCli(
  argv: readonly string[] = process.argv.slice(2),
): Promise<GymTrackWebServerHandle> {
  const cli = parseWebServerCliArgs(argv);
  const handle = await createGymTrackWebServer(cli);
  console.log(
    `[GymTrack ${handle.mode}] listening at ${handle.url} (db=${cli.dbPath})`,
  );

  const shutdown = () => {
    void handle.close().finally(() => {
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  return handle;
}

function isExecutedDirectly(): boolean {
  const entry = process.argv[1] ?? '';
  return /(?:^|[\\/])server\.(?:ts|mts|js|mjs|cjs)$/.test(entry);
}

if (isExecutedDirectly()) {
  void runCli(process.argv.slice(2)).catch((error: unknown) => {
    console.error('[GymTrack web server] failed to start:', error);
    process.exit(1);
  });
}
