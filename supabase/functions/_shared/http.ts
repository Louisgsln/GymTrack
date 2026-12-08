export type EnvRecord = Readonly<Record<string, string | undefined>>;

export interface DenoRuntimeLike {
  serve?: (
    handler: (request: Request) => Response | Promise<Response>,
  ) => unknown;
  env?: {
    get?: (key: string) => string | undefined;
    toObject?: () => Record<string, string>;
  };
  resolveDns?: (query: string, recordType: 'A' | 'AAAA') => Promise<string[]>;
}

export const DEFAULT_ALLOWED_ORIGINS: readonly string[] = Object.freeze([
  'https://gymtrack.app',
  'https://www.gymtrack.app',
  'https://app.gymtrack.app',
]);

export const CORS_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-gymtrack-signature',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Cache-Control': 'no-store',
  Vary: 'Origin',
});

export interface CorsContext {
  request?: Request;
  env?: EnvRecord;
}

export function parseAllowedOrigins(env?: EnvRecord): readonly string[] {
  const raw = env?.ALLOWED_ORIGINS?.trim() ?? '';
  if (raw.length === 0) {
    return DEFAULT_ALLOWED_ORIGINS;
  }
  const origins: string[] = [];
  for (const part of raw.split(',')) {
    const trimmed = part.trim().replace(/\/+$/, '');
    // Wildcard '*' is explicitly disallowed on authenticated edge endpoints.
    if (trimmed.length === 0 || trimmed === '*') {
      continue;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        origins.push(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries.
    }
  }
  return origins.length > 0 ? origins : DEFAULT_ALLOWED_ORIGINS;
}

export function isOriginAllowed(origin: string, env?: EnvRecord): boolean {
  const normalized = origin.trim().replace(/\/+$/, '');
  if (normalized.length === 0 || normalized === '*') {
    return false;
  }
  return parseAllowedOrigins(env).includes(normalized);
}

export function resolveCorsHeaders(
  request?: Request,
  env?: EnvRecord,
): Record<string, string> {
  const headers: Record<string, string> = { ...CORS_HEADERS };
  const origin = request?.headers.get('origin')?.trim() ?? '';
  if (origin.length > 0 && isOriginAllowed(origin, env)) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

export function readRuntimeEnv(): EnvRecord {
  const deno = (globalThis as { Deno?: DenoRuntimeLike }).Deno;
  if (deno?.env?.toObject) {
    return deno.env.toObject();
  }
  return {};
}

export function registerEdgeHandler(
  handler: (request: Request, env: EnvRecord) => Promise<Response> | Response,
): void {
  const deno = (globalThis as { Deno?: DenoRuntimeLike }).Deno;
  if (deno && typeof deno.serve === 'function') {
    deno.serve((request: Request) => handler(request, readRuntimeEnv()));
  }
}

export function corsPreflightResponse(
  request?: Request,
  env?: EnvRecord,
): Response {
  const origin = request?.headers.get('origin')?.trim() ?? '';
  if (origin.length > 0 && !isOriginAllowed(origin, env)) {
    return errorResponse(
      403,
      'CORS_ORIGIN_DENIED',
      'Origin is not permitted by CORS policy.',
      undefined,
      { request, env },
    );
  }
  return new Response(null, {
    status: 204,
    headers: resolveCorsHeaders(request, env),
  });
}

export function jsonResponse(
  status: number,
  body: unknown,
  extraHeaders?: Readonly<Record<string, string>>,
  corsContext?: CorsContext,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...resolveCorsHeaders(corsContext?.request, corsContext?.env),
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  extraHeaders?: Readonly<Record<string, string>>,
  corsContext?: CorsContext,
): Response {
  return jsonResponse(
    status,
    {
      error: {
        code,
        message,
      },
    },
    extraHeaders,
    corsContext,
  );
}

export function extractBearerToken(request: Request): string | null {
  const header = request.headers.get('authorization');
  if (!header) {
    return null;
  }
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  if (!match) {
    return null;
  }
  const token = match[1]?.trim() ?? '';
  return token.length > 0 ? token : null;
}

export interface VerifiedJwtUser {
  ownerId: string;
}

export type TokenVerifier = (token: string) => Promise<VerifiedJwtUser | null>;

export class AuthConfigError extends Error {
  readonly code = 'CONFIG_REQUIRED';

  constructor(
    message = 'Supabase authentication credentials are not configured on the server.',
  ) {
    super(message);
    this.name = 'AuthConfigError';
  }
}

/**
 * Verifies a Supabase Bearer JWT against `/auth/v1/user`.
 * Throws AuthConfigError (fail-closed) when server credentials are missing.
 */
export async function verifySupabaseJwt(
  token: string,
  env: EnvRecord,
  fetchImpl: typeof fetch = fetch,
): Promise<VerifiedJwtUser | null> {
  const supabaseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, '') ?? '';
  const apiKey =
    env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    env.SUPABASE_ANON_KEY?.trim() ||
    '';
  if (supabaseUrl.length === 0 || apiKey.length === 0) {
    throw new AuthConfigError();
  }

  const res = await fetchImpl(`${supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    return null;
  }
  const user = (await res.json()) as { id?: unknown };
  if (typeof user.id !== 'string' || user.id.trim().length === 0) {
    return null;
  }
  return { ownerId: user.id.trim() };
}

export interface AuthenticateRequestOptions {
  verifyToken?: TokenVerifier;
  authFetchFn?: typeof fetch;
}

export type AuthenticateRequestResult =
  { ok: true; ownerId: string } | { ok: false; response: Response };

export async function authenticateBearerRequest(
  request: Request,
  env: EnvRecord,
  options?: AuthenticateRequestOptions,
): Promise<AuthenticateRequestResult> {
  const cors = { request, env };
  const token = extractBearerToken(request);
  if (!token) {
    return {
      ok: false,
      response: errorResponse(
        401,
        'UNAUTHORIZED',
        'A valid Bearer token is required.',
        undefined,
        cors,
      ),
    };
  }

  let verifiedUser: VerifiedJwtUser | null;
  try {
    verifiedUser = options?.verifyToken
      ? await options.verifyToken(token)
      : await verifySupabaseJwt(token, env, options?.authFetchFn ?? fetch);
  } catch (err) {
    if (
      err instanceof AuthConfigError ||
      (err instanceof Error && err.message === 'SUPABASE_NOT_CONFIGURED')
    ) {
      return {
        ok: false,
        response: errorResponse(
          503,
          'CONFIG_REQUIRED',
          'Supabase authentication credentials are not configured on the server.',
          undefined,
          cors,
        ),
      };
    }
    return {
      ok: false,
      response: errorResponse(
        401,
        'INVALID_TOKEN',
        'Unable to verify Bearer token.',
        undefined,
        cors,
      ),
    };
  }

  const ownerId = verifiedUser?.ownerId?.trim() ?? '';
  if (ownerId.length === 0) {
    return {
      ok: false,
      response: errorResponse(
        401,
        'INVALID_TOKEN',
        'Bearer token is invalid or expired.',
        undefined,
        cors,
      ),
    };
  }

  return { ok: true, ownerId };
}

export interface RateLimitConfig {
  maxRequests: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSeconds: number;
}

export class InMemoryRateLimiter {
  private readonly buckets = new Map<
    string,
    { count: number; resetAt: number }
  >();

  constructor(
    private readonly config: RateLimitConfig,
    private readonly nowMs: () => number = () => Date.now(),
  ) {}

  checkKeys(keys: readonly string[]): RateLimitResult {
    const now = this.nowMs();
    if (this.buckets.size > 10_000) {
      for (const [k, entry] of this.buckets) {
        if (entry.resetAt <= now) {
          this.buckets.delete(k);
        }
      }
    }

    const uniqueKeys = [...new Set(keys.filter((k) => k.length > 0))];
    if (uniqueKeys.length === 0) {
      return {
        allowed: true,
        limit: this.config.maxRequests,
        remaining: this.config.maxRequests,
        retryAfterSeconds: 0,
      };
    }

    let maxRetryAfterSeconds = 0;
    for (const key of uniqueKeys) {
      const existing = this.buckets.get(key);
      if (
        existing &&
        existing.resetAt > now &&
        existing.count >= this.config.maxRequests
      ) {
        const retryAfter = Math.max(
          1,
          Math.ceil((existing.resetAt - now) / 1000),
        );
        if (retryAfter > maxRetryAfterSeconds) {
          maxRetryAfterSeconds = retryAfter;
        }
      }
    }

    if (maxRetryAfterSeconds > 0) {
      return {
        allowed: false,
        limit: this.config.maxRequests,
        remaining: 0,
        retryAfterSeconds: maxRetryAfterSeconds,
      };
    }

    let minRemaining = this.config.maxRequests;
    for (const key of uniqueKeys) {
      const existing = this.buckets.get(key);
      if (!existing || existing.resetAt <= now) {
        this.buckets.set(key, {
          count: 1,
          resetAt: now + this.config.windowMs,
        });
        minRemaining = Math.min(
          minRemaining,
          Math.max(0, this.config.maxRequests - 1),
        );
      } else {
        existing.count += 1;
        minRemaining = Math.min(
          minRemaining,
          Math.max(0, this.config.maxRequests - existing.count),
        );
      }
    }

    return {
      allowed: true,
      limit: this.config.maxRequests,
      remaining: minRemaining,
      retryAfterSeconds: 0,
    };
  }

  consume(key: string): RateLimitResult {
    return this.checkKeys([key]);
  }

  reset(): void {
    this.buckets.clear();
  }
}

export function extractClientIp(request: Request): string {
  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return 'unknown';
}

export function enforceRateLimit(
  limiter: InMemoryRateLimiter,
  request: Request,
  env: EnvRecord,
  ownerId?: string,
): Response | null {
  const keys: string[] = [];
  if (ownerId && ownerId.trim().length > 0) {
    keys.push(`owner:${ownerId.trim()}`);
  }
  const clientIp = extractClientIp(request);
  if (clientIp !== 'unknown' || keys.length === 0) {
    keys.push(`ip:${clientIp}`);
  }
  const result = limiter.checkKeys(keys);
  if (!result.allowed) {
    return errorResponse(
      429,
      'RATE_LIMITED',
      'Too many requests. Please retry later.',
      {
        'Retry-After': String(result.retryAfterSeconds),
        'X-RateLimit-Limit': String(result.limit),
        'X-RateLimit-Remaining': '0',
      },
      { request, env },
    );
  }
  return null;
}

export class SsrfGuardError extends Error {
  readonly code = 'SSRF_BLOCKED';

  constructor(message: string) {
    super(message);
    this.name = 'SsrfGuardError';
  }
}

export type HostAddressResolver = (
  hostname: string,
) => Promise<readonly string[]>;

const MAX_URL_LENGTH = 2048;

const BLOCKED_EXACT_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata',
  'metadata.google.internal',
  'metadata.goog',
]);

const BLOCKED_HOSTNAME_SUFFIXES = [
  '.localhost',
  '.local',
  '.internal',
  '.localdomain',
  '.home.arpa',
] as const;

function parseIpv4Octets(
  hostname: string,
): readonly [number, number, number, number] | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname);
  if (!match) {
    return null;
  }
  const a = Number(match[1]);
  const b = Number(match[2]);
  const c = Number(match[3]);
  const d = Number(match[4]);
  if (
    !Number.isInteger(a) ||
    !Number.isInteger(b) ||
    !Number.isInteger(c) ||
    !Number.isInteger(d) ||
    a > 255 ||
    b > 255 ||
    c > 255 ||
    d > 255
  ) {
    return null;
  }
  return [a, b, c, d];
}

function isDisallowedIpv4(
  octets: readonly [number, number, number, number],
): boolean {
  const [a, b, c] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 private
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
  if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 IETF protocol
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a >= 224) return true; // 224.0.0.0/4 multicast & 240.0.0.0/4 reserved/broadcast
  return false;
}

function expandIpv6Hextets(rawAddress: string): readonly number[] | null {
  const zoneIndex = rawAddress.indexOf('%');
  const address = (
    zoneIndex >= 0 ? rawAddress.slice(0, zoneIndex) : rawAddress
  ).toLowerCase();

  if (address.length === 0) {
    return null;
  }

  // Handle embedded IPv4 suffix (e.g. ::ffff:127.0.0.1)
  let normalized = address;
  const lastColon = normalized.lastIndexOf(':');
  if (lastColon >= 0 && normalized.includes('.')) {
    const ipv4Part = normalized.slice(lastColon + 1);
    const octets = parseIpv4Octets(ipv4Part);
    if (!octets) {
      return null;
    }
    const hi = ((octets[0] << 8) | octets[1]).toString(16);
    const lo = ((octets[2] << 8) | octets[3]).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const parts = normalized.split('::');
  if (parts.length > 2) {
    return null;
  }

  const leftStr = parts[0] ?? '';
  const rightStr = parts[1] ?? '';
  const left = leftStr.length > 0 ? leftStr.split(':') : [];
  const right = rightStr.length > 0 ? rightStr.split(':') : [];

  const missing = 8 - (left.length + right.length);
  if (
    (parts.length === 1 && missing !== 0) ||
    (parts.length === 2 && missing < 1)
  ) {
    return null;
  }

  const full =
    parts.length === 2
      ? [...left, ...Array.from({ length: missing }, () => '0'), ...right]
      : left;

  if (full.length !== 8) {
    return null;
  }

  const hextets: number[] = [];
  for (const segment of full) {
    if (!/^[0-9a-f]{1,4}$/.test(segment)) {
      return null;
    }
    hextets.push(parseInt(segment, 16));
  }
  return hextets;
}

function isDisallowedIpv6(hextets: readonly number[]): boolean {
  const h0 = hextets[0] ?? 0;
  const h1 = hextets[1] ?? 0;
  const h2 = hextets[2] ?? 0;
  const h3 = hextets[3] ?? 0;
  const h4 = hextets[4] ?? 0;
  const h5 = hextets[5] ?? 0;
  const h6 = hextets[6] ?? 0;
  const h7 = hextets[7] ?? 0;

  // :: unspecified & ::1 loopback
  const firstSevenZero =
    h0 === 0 &&
    h1 === 0 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0 &&
    h6 === 0;
  if (firstSevenZero && (h7 === 0 || h7 === 1)) {
    return true;
  }

  // ::ffff:0:0/96 IPv4-mapped IPv6
  if (
    h0 === 0 &&
    h1 === 0 &&
    h2 === 0 &&
    h3 === 0 &&
    h4 === 0 &&
    h5 === 0xffff
  ) {
    const mappedOctets: readonly [number, number, number, number] = [
      (h6 >> 8) & 0xff,
      h6 & 0xff,
      (h7 >> 8) & 0xff,
      h7 & 0xff,
    ];
    return isDisallowedIpv4(mappedOctets);
  }

  // fc00::/7 Unique Local Address (fc00:: - fdff::)
  if ((h0 & 0xfe00) === 0xfc00) {
    return true;
  }

  // fe80::/10 Link-local (fe80:: - febf::)
  if ((h0 & 0xffc0) === 0xfe80) {
    return true;
  }

  // fec0::/10 Deprecated site-local
  if ((h0 & 0xffc0) === 0xfec0) {
    return true;
  }

  // ff00::/8 Multicast
  if ((h0 & 0xff00) === 0xff00) {
    return true;
  }

  // 2001:db8::/32 Documentation
  if (h0 === 0x2001 && h1 === 0x0db8) {
    return true;
  }

  return false;
}

export function assertSafeResolvedAddress(rawIp: string): void {
  const trimmed = rawIp.trim();
  const ip =
    trimmed.startsWith('[') && trimmed.endsWith(']')
      ? trimmed.slice(1, -1)
      : trimmed;
  if (ip.length === 0) {
    throw new SsrfGuardError('Resolved IP address is empty.');
  }
  const ipv4 = parseIpv4Octets(ip);
  if (ipv4) {
    if (isDisallowedIpv4(ipv4)) {
      throw new SsrfGuardError(
        'Hostname resolved to a forbidden private, loopback, link-local, or metadata IPv4 address.',
      );
    }
    return;
  }
  if (ip.includes(':')) {
    const hextets = expandIpv6Hextets(ip);
    if (!hextets || isDisallowedIpv6(hextets)) {
      throw new SsrfGuardError(
        'Hostname resolved to a forbidden private, loopback, or link-local IPv6 address.',
      );
    }
    return;
  }
  throw new SsrfGuardError('Hostname resolved to an invalid IP address.');
}

export async function defaultResolveHostAddresses(
  hostname: string,
): Promise<readonly string[]> {
  const deno = (globalThis as { Deno?: DenoRuntimeLike }).Deno;
  if (deno && typeof deno.resolveDns === 'function') {
    const results: string[] = [];
    try {
      const aRecords = await deno.resolveDns(hostname, 'A');
      results.push(...aRecords);
    } catch {
      // Ignore missing A records if AAAA exists.
    }
    try {
      const aaaaRecords = await deno.resolveDns(hostname, 'AAAA');
      results.push(...aaaaRecords);
    } catch {
      // Ignore missing AAAA records if A exists.
    }
    return results;
  }

  // Node.js fallback for local/Vitest environments
  try {
    const dns = await import('node:dns/promises');
    const records = await dns.lookup(hostname, { all: true, verbatim: true });
    return records.map((entry) => entry.address);
  } catch {
    return [];
  }
}

/**
 * Strict SSRF guard (§224).
 * Permits ONLY public `https://` URLs on standard port 443 with no embedded credentials.
 */
export function assertSafePublicHttpsUrl(rawUrl: string): URL {
  if (typeof rawUrl !== 'string') {
    throw new SsrfGuardError('URL must be a string.');
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_URL_LENGTH) {
    throw new SsrfGuardError('URL is empty or exceeds maximum allowed length.');
  }
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) {
    throw new SsrfGuardError('URL contains illegal control characters.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new SsrfGuardError('URL is malformed.');
  }

  if (parsed.protocol !== 'https:') {
    throw new SsrfGuardError('Only https:// URLs are permitted.');
  }

  if (parsed.username !== '' || parsed.password !== '') {
    throw new SsrfGuardError('Credentials in URL are forbidden.');
  }

  // Note: WHATWG URL omits default port 443 for https, so parsed.port is '' for 443.
  if (parsed.port !== '' && parsed.port !== '443') {
    throw new SsrfGuardError('Non-standard HTTPS ports are forbidden.');
  }

  const rawHostname = parsed.hostname.toLowerCase();
  const hostname = rawHostname.endsWith('.')
    ? rawHostname.slice(0, -1)
    : rawHostname;

  if (hostname.length === 0) {
    throw new SsrfGuardError('URL hostname is required.');
  }

  if (BLOCKED_EXACT_HOSTNAMES.has(hostname)) {
    throw new SsrfGuardError(
      'Loopback, localhost, and metadata hosts are forbidden.',
    );
  }

  for (const suffix of BLOCKED_HOSTNAME_SUFFIXES) {
    if (hostname.endsWith(suffix)) {
      throw new SsrfGuardError(
        `Internal hostname suffix "${suffix}" is forbidden.`,
      );
    }
  }

  // Bracketed IPv6 literal
  if (hostname.startsWith('[') && hostname.endsWith(']')) {
    const inner = hostname.slice(1, -1);
    const hextets = expandIpv6Hextets(inner);
    if (!hextets) {
      throw new SsrfGuardError('Invalid IPv6 address.');
    }
    if (isDisallowedIpv6(hextets)) {
      throw new SsrfGuardError(
        'Private, loopback, or link-local IPv6 addresses are forbidden.',
      );
    }
    return parsed;
  }

  if (hostname.includes(':')) {
    const hextets = expandIpv6Hextets(hostname);
    if (!hextets || isDisallowedIpv6(hextets)) {
      throw new SsrfGuardError(
        'Private, loopback, or link-local IPv6 addresses are forbidden.',
      );
    }
    return parsed;
  }

  // Canonical IPv4 literal
  const ipv4 = parseIpv4Octets(hostname);
  if (ipv4) {
    if (isDisallowedIpv4(ipv4)) {
      throw new SsrfGuardError(
        'Private, loopback, link-local, or metadata IPv4 addresses are forbidden.',
      );
    }
    return parsed;
  }

  // Public DNS hostnames must have at least one dot (blocks bare internal names like "redis" or "db")
  if (!hostname.includes('.')) {
    throw new SsrfGuardError('Single-label internal hostnames are forbidden.');
  }

  return parsed;
}

/**
 * Async SSRF guard with DNS resolution validation (anti-DNS rebinding).
 * Rejects if DNS returns zero addresses or if ANY resolved address is non-public.
 */
export async function assertSafePublicHttpsUrlWithDns(
  rawUrl: string,
  resolveHostAddresses: HostAddressResolver = defaultResolveHostAddresses,
): Promise<URL> {
  const parsed = assertSafePublicHttpsUrl(rawUrl);
  const rawHostname = parsed.hostname.toLowerCase();
  const hostname = rawHostname.endsWith('.')
    ? rawHostname.slice(0, -1)
    : rawHostname;

  // Literal IPv4/IPv6 already validated by assertSafePublicHttpsUrl.
  if (
    (hostname.startsWith('[') && hostname.endsWith(']')) ||
    hostname.includes(':') ||
    parseIpv4Octets(hostname) !== null
  ) {
    return parsed;
  }

  let addresses: readonly string[];
  try {
    addresses = await resolveHostAddresses(hostname);
  } catch (err) {
    if (err instanceof SsrfGuardError) {
      throw err;
    }
    throw new SsrfGuardError('Unable to resolve hostname via DNS.');
  }

  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new SsrfGuardError(
      'Hostname did not resolve to any public IP address.',
    );
  }

  for (const addr of addresses) {
    assertSafeResolvedAddress(addr);
  }

  return parsed;
}

const textEncoder = new TextEncoder();

function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i] ?? 0;
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) {
    return null;
  }
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  const maxLen = Math.max(a.length, b.length);
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export async function computeSha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(value),
  );
  return bytesToHex(new Uint8Array(digest));
}

export async function computeHmacSha256Hex(
  payload: string,
  secret: string,
): Promise<string> {
  if (secret.length === 0) {
    throw new Error('HMAC secret must not be empty.');
  }
  const key = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    textEncoder.encode(payload),
  );
  return bytesToHex(new Uint8Array(signature));
}

export async function verifyHmacSha256Signature(
  payload: string,
  signatureHex: string,
  secret: string,
): Promise<boolean> {
  if (!secret || !signatureHex) {
    return false;
  }
  const normalizedHex = signatureHex.trim().replace(/^sha256=/i, '');
  if (normalizedHex.length !== 64) {
    return false;
  }
  const providedBytes = hexToBytes(normalizedHex);
  if (!providedBytes || providedBytes.length !== 32) {
    return false;
  }

  const expectedHex = await computeHmacSha256Hex(payload, secret);
  const expectedBytes = hexToBytes(expectedHex);
  if (!expectedBytes || expectedBytes.length !== 32) {
    return false;
  }

  return constantTimeEqual(providedBytes, expectedBytes);
}
