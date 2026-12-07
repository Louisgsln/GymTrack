import { z } from 'zod';
import type { Database } from '../database/connection';
import {
  ANALYTICS_EVENTS,
  analyticsEventSchema,
  consentRecordSchema,
  type AnalyticsEventName,
} from '../types/ecosystemPlatform';

// ---------------------------------------------------------------------------
// Telemetry Privacy Scrubber (§195, §196)
// ---------------------------------------------------------------------------

export const SENSITIVE_TELEMETRY_KEYS = [
  'email',
  'password',
  'passwordhash',
  'token',
  'accesstoken',
  'refreshtoken',
  'secret',
  'authorization',
  'cookie',
  'dsn',
  'note',
  'notes',
  'foodnotes',
  'diaryentries',
  'diaryentry',
  'diary',
  'foodname',
  'foodsnapshot',
  'medication',
  'medications',
  'medicationname',
  'sideeffects',
  'sideeffect',
  'weightkg',
  'weightlb',
  'bodyweight',
  'bodymetrics',
] as const;

const SENSITIVE_KEY_SET: ReadonlySet<string> = new Set(
  SENSITIVE_TELEMETRY_KEYS,
);

const SENSITIVE_KEY_FRAGMENTS = [
  'password',
  'token',
  'secret',
  'email',
  'medication',
  'sideeffect',
  'diary',
  'foodnote',
  'weightkg',
  'bodymetric',
  'authorization',
] as const;

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;
const JWT_PATTERN =
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function isSensitiveTelemetryKey(key: string): boolean {
  const normalized = normalizeKey(key);
  if (SENSITIVE_KEY_SET.has(normalized)) return true;
  return SENSITIVE_KEY_FRAGMENTS.some((fragment) =>
    normalized.includes(fragment),
  );
}

function scrubStringValue(value: string): string {
  return value
    .replace(EMAIL_PATTERN, '[REDACTED_EMAIL]')
    .replace(BEARER_PATTERN, 'Bearer [REDACTED_TOKEN]')
    .replace(JWT_PATTERN, '[REDACTED_TOKEN]');
}

function scrubNode(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return scrubStringValue(value);
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== 'object') return undefined;

  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value
      .map((item) => scrubNode(item, seen))
      .filter((item) => item !== undefined);
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (isSensitiveTelemetryKey(key)) continue;
    const scrubbed = scrubNode(val, seen);
    if (scrubbed !== undefined) {
      out[key] = scrubbed;
    }
  }
  return out;
}

/**
 * Recursively strips PII, credentials, diary contents, notes, medication logs,
 * side effects, body weight, and body metrics from any telemetry payload (§195–§196).
 */
export function scrubTelemetryPayload<T>(payload: T): T {
  const seen = new WeakSet<object>();
  return scrubNode(payload, seen) as T;
}

// ---------------------------------------------------------------------------
// Consent Lookup Helper (SQLite `consent_records`, §180, §195–§196)
// ---------------------------------------------------------------------------

const uuidSchema = z.uuid();

export async function hasGrantedConsent(
  db: Database,
  ownerId: string,
  consentType: 'ANALYTICS' | 'ERROR_TELEMETRY',
): Promise<boolean> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const rows = await db.all<{ payload: string }>(
    `SELECT payload FROM consent_records
     WHERE owner_id = ? AND consent_type = ? AND deleted_at IS NULL
     ORDER BY granted_at DESC, revision DESC, id DESC`,
    [validOwnerId, consentType],
  );
  const latestRow = rows[0];
  if (!latestRow) return false;

  const parsed = consentRecordSchema.safeParse(JSON.parse(latestRow.payload));
  if (!parsed.success) return false;
  return parsed.data.granted && !parsed.data.revokedAt;
}

// ---------------------------------------------------------------------------
// Consent-Gated Analytics Service (§195)
// ---------------------------------------------------------------------------

export interface TrackedAnalyticsEvent {
  event: AnalyticsEventName;
  timestamp: string;
  properties: Record<string, unknown>;
}

export interface AnalyticsSink {
  send(event: TrackedAnalyticsEvent): Promise<void> | void;
}

export interface AnalyticsTrackResult {
  tracked: boolean;
  reason?: 'CONSENT_REQUIRED' | 'INVALID_EVENT';
  event?: TrackedAnalyticsEvent;
}

export interface AnalyticsServiceOptions {
  db?: Database;
  ownerId?: string;
  hasAnalyticsConsent?: () => Promise<boolean> | boolean;
  sink?: AnalyticsSink;
  now?: () => string;
}

export class AnalyticsService {
  private readonly db?: Database;
  private readonly ownerId?: string;
  private readonly consentCheck?: () => Promise<boolean> | boolean;
  private readonly sink?: AnalyticsSink;
  private readonly now: () => string;

  constructor(options: AnalyticsServiceOptions = {}) {
    this.db = options.db;
    this.ownerId = options.ownerId;
    this.consentCheck = options.hasAnalyticsConsent;
    this.sink = options.sink;
    this.now = options.now ?? (() => new Date().toISOString());
  }

  static readonly SUPPORTED_EVENTS: readonly AnalyticsEventName[] =
    ANALYTICS_EVENTS;

  async isConsented(): Promise<boolean> {
    if (this.consentCheck) {
      return Boolean(await this.consentCheck());
    }
    if (this.db && this.ownerId) {
      return hasGrantedConsent(this.db, this.ownerId, 'ANALYTICS');
    }
    return false;
  }

  /**
   * Track one of the 13 allowed product analytics events ONLY when GDPR `ANALYTICS`
   * consent is granted. Drops silently when unconsented; always scrubs payloads before sink (§195).
   */
  async track(
    eventName: AnalyticsEventName,
    payload: Record<string, unknown> = {},
  ): Promise<AnalyticsTrackResult> {
    const parsedEvent = analyticsEventSchema.safeParse(eventName);
    if (!parsedEvent.success) {
      return { tracked: false, reason: 'INVALID_EVENT' };
    }

    const consented = await this.isConsented();
    if (!consented) {
      return { tracked: false, reason: 'CONSENT_REQUIRED' };
    }

    const scrubbedProps = scrubTelemetryPayload(payload) ?? {};
    const trackedEvent: TrackedAnalyticsEvent = {
      event: parsedEvent.data,
      timestamp: this.now(),
      properties: scrubbedProps,
    };

    if (this.sink) {
      await this.sink.send(trackedEvent);
    }

    return {
      tracked: true,
      event: trackedEvent,
    };
  }
}

// ---------------------------------------------------------------------------
// Sentry-Compatible Error Tracker Abstraction (§196)
// ---------------------------------------------------------------------------

export type ErrorTrackerLevel = 'fatal' | 'error' | 'warning' | 'info';

export type ErrorTrackerStatusCode =
  'READY' | 'CONFIG_REQUIRED' | 'CONSENT_REQUIRED';

export interface ErrorTrackerStatus {
  status: ErrorTrackerStatusCode;
  configured: boolean;
  provider: 'sentry-compatible';
  environment: string;
}

export interface ErrorTrackerEvent {
  eventId: string;
  timestamp: string;
  level: ErrorTrackerLevel;
  environment: string;
  release?: string;
  message: string;
  errorName?: string;
  context: Record<string, unknown>;
}

export interface ErrorTrackerTransport {
  send(event: ErrorTrackerEvent): Promise<void> | void;
}

export interface ErrorCaptureResult {
  captured: boolean;
  status: 'SENT' | 'CONFIG_REQUIRED' | 'CONSENT_REQUIRED';
  eventId: string | null;
  scrubbedEvent: ErrorTrackerEvent;
}

export interface ErrorTrackerOptions {
  dsn?: string | null;
  transport?: ErrorTrackerTransport | null;
  environment?: string;
  release?: string;
  hasConsent?: () => Promise<boolean> | boolean;
  now?: () => string;
  idFactory?: () => string;
}

function createEventId(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2, 18)}`;
}

export class ErrorTracker {
  private readonly dsn: string | null;
  private readonly transport: ErrorTrackerTransport | null;
  private readonly environment: string;
  private readonly release?: string;
  private readonly hasConsent?: () => Promise<boolean> | boolean;
  private readonly now: () => string;
  private readonly idFactory: () => string;

  constructor(options: ErrorTrackerOptions = {}) {
    const trimmedDsn = options.dsn?.trim() ?? '';
    this.dsn = trimmedDsn.length > 0 ? trimmedDsn : null;
    this.transport = options.transport ?? null;
    this.environment = options.environment ?? 'development';
    this.release = options.release;
    this.hasConsent = options.hasConsent;
    this.now = options.now ?? (() => new Date().toISOString());
    this.idFactory = options.idFactory ?? createEventId;
  }

  getStatus(): ErrorTrackerStatus {
    const configured = Boolean(this.dsn || this.transport);
    return {
      status: configured ? 'READY' : 'CONFIG_REQUIRED',
      configured,
      provider: 'sentry-compatible',
      environment: this.environment,
    };
  }

  async captureException(
    error: unknown,
    context: Record<string, unknown> = {},
  ): Promise<ErrorCaptureResult> {
    const errorName = error instanceof Error ? error.name : 'UnknownError';
    const rawMessage =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'Unexpected error';

    return this.dispatch({
      level: 'error',
      errorName,
      message: scrubStringValue(rawMessage),
      context,
    });
  }

  async captureMessage(
    message: string,
    level: ErrorTrackerLevel = 'info',
    context: Record<string, unknown> = {},
  ): Promise<ErrorCaptureResult> {
    return this.dispatch({
      level,
      message: scrubStringValue(message),
      context,
    });
  }

  private async dispatch(input: {
    level: ErrorTrackerLevel;
    message: string;
    errorName?: string;
    context: Record<string, unknown>;
  }): Promise<ErrorCaptureResult> {
    const scrubbedEvent: ErrorTrackerEvent = {
      eventId: this.idFactory(),
      timestamp: this.now(),
      level: input.level,
      environment: this.environment,
      ...(this.release ? { release: this.release } : {}),
      message: input.message,
      ...(input.errorName ? { errorName: input.errorName } : {}),
      context: scrubTelemetryPayload(input.context) ?? {},
    };

    if (!this.dsn && !this.transport) {
      return {
        captured: false,
        status: 'CONFIG_REQUIRED',
        eventId: null,
        scrubbedEvent,
      };
    }

    if (this.hasConsent) {
      const allowed = Boolean(await this.hasConsent());
      if (!allowed) {
        return {
          captured: false,
          status: 'CONSENT_REQUIRED',
          eventId: null,
          scrubbedEvent,
        };
      }
    }

    if (!this.transport) {
      // DSN set without an injected HTTP/SDK transport: honestly report CONFIG_REQUIRED instead of faking delivery.
      return {
        captured: false,
        status: 'CONFIG_REQUIRED',
        eventId: null,
        scrubbedEvent,
      };
    }

    await this.transport.send(scrubbedEvent);
    return {
      captured: true,
      status: 'SENT',
      eventId: scrubbedEvent.eventId,
      scrubbedEvent,
    };
  }
}
