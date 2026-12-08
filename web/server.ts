import { getBrowserScript } from './browser-assets';
import { webFontData } from '../src/theme/webTypography';
import { randomUUID } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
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
  getActiveAdminRole,
  listAdminAuditLogs,
  listAdminFoodOverrides,
  listAdminRoles,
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
  WEB_COMPANION_ROUTES,
  roleHasAdminCapability,
  type AdminActionType,
  type WebCompanionRoute,
} from '../src/types/adminAudit';
import { foodReportSchema, type FoodReport } from '../src/types/nutrition';
import { reportSchema, type Report } from '../src/types/social';
import { DomainError } from '../src/utils/errors';
import { ADMIN_WEB_TABS, type AdminWebTab } from './admin/AdminWebApp';
import { renderAdminWebDocument, type AdminWebTheme } from './admin/render';
import {
  loadWebCompanionSnapshot,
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

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; style-src 'unsafe-inline'; font-src 'self' data:; frame-src 'self'",
  'Cache-Control': 'no-store',
};

const DEFAULT_DEMO_OWNER_ID = '00000000-0000-4000-8000-000000000001';
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const uuidSchema = z.uuid();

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

function writeResponse(
  res: ServerResponse,
  statusCode: number,
  contentType: string,
  body: string | Buffer,
  extraHeaders: Record<string, string> = {},
  isHead = false,
): void {
  const payload = typeof body === 'string' ? Buffer.from(body, 'utf8') : body;
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': contentType,
    'Content-Length': String(payload.byteLength),
    ...extraHeaders,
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
): void {
  writeResponse(
    res,
    statusCode,
    'application/json; charset=utf-8',
    JSON.stringify(data),
    extraHeaders,
    isHead,
  );
}

function writeHtml(
  res: ServerResponse,
  statusCode: number,
  html: string,
  extraHeaders: Record<string, string> = {},
  isHead = false,
): void {
  writeResponse(
    res,
    statusCode,
    'text/html; charset=utf-8',
    html,
    extraHeaders,
    isHead,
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

function parseCompanionRouteParam(raw: string | null): WebCompanionRoute {
  if (raw && (WEB_COMPANION_ROUTES as readonly string[]).includes(raw)) {
    return raw as WebCompanionRoute;
  }
  return 'login';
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
    if (method !== 'GET' && !isHead) {
      writeJson(
        res,
        405,
        { error: 'METHOD_NOT_ALLOWED' },
        { Allow: 'GET, HEAD' },
        isHead,
      );
      return;
    }

    const parsedUrl = new URL(req.url ?? '/', `http://${host}`);
    const pathname = parsedUrl.pathname;
    const searchParams = parsedUrl.searchParams;

    if (pathname === '/assets/print.js') {
      writeResponse(
        res,
        200,
        'text/javascript; charset=utf-8',
        "window.addEventListener('load',()=>window.print())",
        {},
        isHead,
      );
      return;
    }
    if (pathname === '/favicon.ico') {
      res.writeHead(204);
      res.end();
      return;
    }
    if (pathname === '/assets/gymtrack.js') {
      writeResponse(
        res,
        200,
        'text/javascript; charset=utf-8',
        await getBrowserScript(),
        {},
        isHead,
      );
      return;
    }
    const requestedFont = /^\/assets\/fonts\/([a-z0-9-]+)\.woff2$/.exec(
      pathname,
    )?.[1];
    if (requestedFont && Object.hasOwn(webFontData, requestedFont)) {
      const data = webFontData[requestedFont as keyof typeof webFontData];
      writeResponse(
        res,
        200,
        'font/woff2',
        Buffer.from(data, 'base64'),
        {},
        isHead,
      );
      return;
    }

    if (pathname === '/api/health') {
      writeJson(res, 200, { ok: true, mode, schemaVersion }, {}, isHead);
      return;
    }

    if (mode === 'companion' && companionServices) {
      const locale = parseLocaleParam(
        searchParams.get('lang') ?? searchParams.get('locale'),
        defaultLocale,
      );
      const theme = parseThemeParam(searchParams.get('theme'));
      const windowDates = resolveDateWindow(searchParams, options);

      if (pathname === '/') {
        const route = parseCompanionRouteParam(searchParams.get('route'));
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
        writeHtml(res, 200, html, {}, isHead);
        return;
      }

      if (pathname === '/api/snapshot') {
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
        writeJson(res, 200, snapshot, {}, isHead);
        return;
      }

      if (pathname === '/api/export/report.html') {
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
        );
        return;
      }

      if (
        pathname === '/api/export/diary.csv' ||
        pathname === '/api/export/workouts.csv'
      ) {
        const exports = companionServices.ecosystemPlatform.dataExport;
        const diary = pathname.endsWith('/diary.csv');
        const csv = diary
          ? await exports.exportDiaryCsv()
          : await exports.exportWorkoutsCsv();
        writeResponse(
          res,
          200,
          'text/csv; charset=utf-8',
          csv,
          {
            'Content-Disposition':
              'attachment; filename="gymtrack-' +
              (diary ? 'diary' : 'workouts') +
              '.csv"',
          },
          isHead,
        );
        return;
      }
      if (pathname === '/api/export/json') {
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
            'Content-Disposition':
              'attachment; filename="gymtrack-export.json"',
          },
          isHead,
        );
        return;
      }

      writeJson(res, 404, { error: 'NOT_FOUND' }, {}, isHead);
      return;
    }

    // Admin Web mode (§185–§188)
    const configuredActorId = options.actorId?.trim() || undefined;
    const actorRole = configuredActorId
      ? await getActiveAdminRole(sqliteHandle.db, configuredActorId)
      : null;

    if (pathname === '/') {
      const theme: AdminWebTheme = parseThemeParam(searchParams.get('theme'));

      if (!configuredActorId || !actorRole) {
        const deniedHtml = renderAdminWebDocument(
          {
            actorId: configuredActorId,
            actorRole: null,
          },
          { theme },
        );
        writeHtml(res, 403, deniedHtml, {}, isHead);
        return;
      }

      const initialTab = parseAdminTabParam(searchParams.get('tab'));
      const [foodOverrides, foodReports, abuseReports, auditLogs, adminRoles] =
        await Promise.all([
          roleHasAdminCapability(actorRole, 'FOOD_INSPECT')
            ? listAdminFoodOverrides(sqliteHandle.db)
            : Promise.resolve([]),
          roleHasAdminCapability(actorRole, 'FOOD_INSPECT')
            ? listActiveFoodReports(sqliteHandle.db)
            : Promise.resolve([]),
          roleHasAdminCapability(actorRole, 'MODERATION_REVIEW_REPORTS')
            ? listActiveAbuseReports(sqliteHandle.db)
            : Promise.resolve([]),
          roleHasAdminCapability(actorRole, 'AUDIT_LOG_READ')
            ? listAdminAuditLogs(sqliteHandle.db, {
                actorId: configuredActorId,
                limit: 100,
              })
            : Promise.resolve([]),
          roleHasAdminCapability(actorRole, 'ROLE_MANAGE')
            ? listAdminRoles(sqliteHandle.db, { includeRevoked: true })
            : Promise.resolve([]),
        ]);

      const html = renderAdminWebDocument(
        {
          actorId: configuredActorId,
          actorRole,
          initialTab,
          foodOverrides,
          foodReports,
          abuseReports,
          auditLogs,
          adminRoles,
        },
        { theme },
      );
      writeHtml(res, 200, html, {}, isHead);
      return;
    }

    if (pathname === '/api/audit-logs') {
      if (!configuredActorId || !actorRole) {
        writeJson(res, 403, { error: 'ADMIN_ROLE_REQUIRED' }, {}, isHead);
        return;
      }
      if (!roleHasAdminCapability(actorRole, 'AUDIT_LOG_READ')) {
        writeJson(res, 403, { error: 'ADMIN_PERMISSION_DENIED' }, {}, isHead);
        return;
      }

      const rawAction = searchParams.get('action');
      let filterAction: AdminActionType | undefined;
      if (rawAction && rawAction.trim().length > 0) {
        if (!(ADMIN_ACTION_TYPES as readonly string[]).includes(rawAction)) {
          writeJson(res, 400, { error: 'INVALID_AUDIT_ACTION' }, {}, isHead);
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
          writeJson(res, 400, { error: 'INVALID_AUDIT_LIMIT' }, {}, isHead);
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
      );
      return;
    }

    writeJson(res, 404, { error: 'NOT_FOUND' }, {}, isHead);
  };

  const server = createServer((req, res) => {
    void handleRequest(req, res).catch((error: unknown) => {
      if (res.headersSent) {
        res.end();
        return;
      }
      if (error instanceof DomainError) {
        const status =
          error.code === 'ADMIN_ROLE_REQUIRED' ||
          error.code === 'ADMIN_PERMISSION_DENIED'
            ? 403
            : error.code === 'INVALID_DATE_RANGE'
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
  const url = `http://${host}:${boundPort}`;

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
  locale?: WebCompanionLocale;
}

/**
 * Parse direct CLI arguments (`--mode=companion|admin`, `--port=...`, `--host=...`,
 * `--db=...`, `--owner=...`, `--actor=...`, `--lang=fr|en`).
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
    } else if (
      (key === 'lang' || key === 'locale') &&
      (value === 'fr' || value === 'en')
    ) {
      locale = value;
    }
  }

  return {
    mode,
    port,
    host,
    dbPath: dbPath ?? process.env.GYMTRACK_WEB_DB ?? './gymtrack-demo.sqlite',
    ownerId: ownerId ?? process.env.GYMTRACK_OWNER_ID,
    actorId: actorId ?? process.env.GYMTRACK_ADMIN_ACTOR_ID,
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
