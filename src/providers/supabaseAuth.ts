import { z } from 'zod';
import {
  authSessionSchema,
  type AuthProviderKind,
  type AuthSession,
} from '../types/authSync';
import { DomainError } from '../utils/errors';
import { loadSecureStoreModule } from './secureStoreModule';

export type OAuthProviderKind = Exclude<AuthProviderKind, 'EMAIL'>;

export interface OAuthIdTokenProvider {
  isProviderAvailable(provider: OAuthProviderKind): boolean;
  getIdToken(provider: OAuthProviderKind): Promise<string>;
}

export interface AuthTransport {
  isConfigured(): boolean;
  getAvailableOAuthProviders?(): readonly OAuthProviderKind[];
  isOAuthProviderAvailable?(provider: OAuthProviderKind): boolean;
  validateStoredSession?(session: AuthSession): Promise<void>;
  signUpWithEmail(email: string, password: string): Promise<AuthSession>;
  signInWithEmail(email: string, password: string): Promise<AuthSession>;
  requestPasswordReset(email: string, challenge?: string): Promise<void>;
  exchangeRecoveryCode?(code: string, verifier: string): Promise<AuthSession>;
  exchangeOAuthCode?(
    code: string,
    verifier: string,
    provider: OAuthProviderKind,
  ): Promise<AuthSession>;
  updatePassword?(accessToken: string, password: string): Promise<void>;
  deleteAccount?(session: AuthSession): Promise<void>;
  signInWithOAuth(
    provider: OAuthProviderKind,
    idToken?: string,
  ): Promise<AuthSession>;
  refreshSession(refreshToken: string): Promise<AuthSession>;
  signOut(accessToken: string): Promise<void>;
}

export interface SecureSessionStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  deleteItem(key: string): Promise<void>;
}

export interface SupabaseAuthTransportConfig {
  url?: string;
  anonKey?: string;
  fetchFn?: typeof fetch;
  now?: () => number;
  oauthIdTokenProvider?: OAuthIdTokenProvider | null;
}

const ALL_OAUTH_PROVIDERS: readonly OAuthProviderKind[] = ['APPLE', 'GOOGLE'];

/**
 * Checks which native OAuth providers can actually supply a signed `idToken`
 * before exposing Apple/Google buttons in the UI (avoids systematic CONFIG_REQUIRED errors).
 */
export function resolveAvailableOAuthProviders(
  provider?: OAuthIdTokenProvider | null,
): OAuthProviderKind[] {
  if (!provider) return [];
  return ALL_OAUTH_PROVIDERS.filter((kind) => {
    try {
      return provider.isProviderAvailable(kind);
    } catch {
      return false;
    }
  });
}

export function buildSupabaseOAuthAuthorizeUrl(params: {
  url: string;
  provider: OAuthProviderKind;
  redirectTo: string;
  codeChallenge: string;
}): string {
  const base = params.url.replace(/\/+$/, '');
  const query = new URLSearchParams({
    provider: params.provider.toLowerCase(),
    redirect_to: params.redirectTo,
    code_challenge: params.codeChallenge,
    code_challenge_method: 's256',
  });
  return `${base}/auth/v1/authorize?${query.toString()}`;
}

export async function isRemoteOAuthProviderEnabled(
  provider: OAuthProviderKind,
  config: { url?: string; anonKey?: string; fetchFn?: typeof fetch } = {},
): Promise<boolean> {
  const url = (
    config.url ??
    process.env.EXPO_PUBLIC_SUPABASE_URL ??
    ''
  ).replace(/\/+$/, '');
  const anonKey = (
    config.anonKey ??
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ??
    ''
  ).trim();
  const fetchImpl = config.fetchFn ?? fetch;
  if (!url || !anonKey) return false;
  try {
    const response = await fetchImpl(`${url}/auth/v1/settings`, {
      method: 'GET',
      headers: { apikey: anonKey },
    });
    if (!response.ok) return false;
    const payload = (await response.json()) as {
      external?: Record<string, unknown>;
    };
    return payload?.external?.[provider.toLowerCase()] === true;
  } catch {
    return false;
  }
}

/** In-memory SecureSessionStore suitable for tests and non-native fallback. */
export function createMemorySessionStore(
  initial: Record<string, string> = {},
): SecureSessionStore {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    async getItem(key: string) {
      return map.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      map.set(key, value);
    },
    async deleteItem(key: string) {
      map.delete(key);
    },
  };
}

export const SECURE_STORE_MAX_BYTES = 2048;
export const SECURE_STORE_CHUNK_BYTES = 1800;
const SECURE_STORE_MAX_CHUNKS = 16;

interface SecureStoreOptions {
  keychainAccessible?: number;
}

export interface ExpoSecureStoreModule {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY?: number;
  isAvailableAsync?: () => Promise<boolean>;
  getItemAsync: (
    key: string,
    options?: SecureStoreOptions,
  ) => Promise<string | null>;
  setItemAsync: (
    key: string,
    value: string,
    options?: SecureStoreOptions,
  ) => Promise<void>;
  deleteItemAsync: (key: string, options?: SecureStoreOptions) => Promise<void>;
}

const utf8Encoder = new TextEncoder();

export function utf8ByteLength(value: string): number {
  return utf8Encoder.encode(value).byteLength;
}

/**
 * Splits a string into UTF-8 byte-bounded chunks strictly below `maxBytes`
 * without splitting surrogate pairs or multi-byte characters.
 */
export function splitStringByUtf8Bytes(
  value: string,
  maxBytes: number = SECURE_STORE_CHUNK_BYTES,
): string[] {
  const limit = Math.max(16, Math.min(maxBytes, SECURE_STORE_MAX_BYTES - 1));
  if (utf8ByteLength(value) <= limit) return [value];
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const ch of value) {
    const chBytes = utf8ByteLength(ch);
    if (currentBytes + chBytes > limit && current.length > 0) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

function chunkKeyFor(baseKey: string, index: number): string {
  return `${baseKey}.c${index}`;
}

function parseChunkManifest(raw: string | null): number | null {
  if (!raw || !raw.startsWith('{"__gt_chunks":')) return null;
  try {
    const parsed = JSON.parse(raw) as { __gt_chunks?: unknown };
    if (
      typeof parsed.__gt_chunks === 'number' &&
      Number.isInteger(parsed.__gt_chunks) &&
      parsed.__gt_chunks >= 1 &&
      parsed.__gt_chunks <= SECURE_STORE_MAX_CHUNKS
    ) {
      return parsed.__gt_chunks;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Wraps an `expo-secure-store` module with:
 * - `keychainAccessible: WHEN_UNLOCKED_THIS_DEVICE_ONLY` (when supported by the module)
 * - Automatic UTF-8 byte chunking so every native SecureStore item stays strictly under 2,048 bytes
 * - Stale-chunk cleanup on overwrite and delete.
 */
export function wrapExpoSecureStore(
  mod: ExpoSecureStoreModule,
  chunkBytes: number = SECURE_STORE_CHUNK_BYTES,
): SecureSessionStore {
  const options: SecureStoreOptions | undefined =
    typeof mod.WHEN_UNLOCKED_THIS_DEVICE_ONLY === 'number'
      ? { keychainAccessible: mod.WHEN_UNLOCKED_THIS_DEVICE_ONLY }
      : undefined;

  const getRaw = (key: string) =>
    options ? mod.getItemAsync(key, options) : mod.getItemAsync(key);
  const setRaw = (key: string, value: string) =>
    options
      ? mod.setItemAsync(key, value, options)
      : mod.setItemAsync(key, value);
  const deleteRaw = (key: string) =>
    options ? mod.deleteItemAsync(key, options) : mod.deleteItemAsync(key);

  const readExistingChunkCount = async (key: string): Promise<number> => {
    try {
      return parseChunkManifest(await getRaw(key)) ?? 0;
    } catch {
      return 0;
    }
  };

  return {
    async getItem(key: string) {
      const raw = await getRaw(key);
      const count = parseChunkManifest(raw);
      if (count === null) return raw;
      const parts: string[] = [];
      for (let i = 0; i < count; i += 1) {
        const chunk = await getRaw(chunkKeyFor(key, i));
        if (chunk === null) return null;
        parts.push(chunk);
      }
      return parts.join('');
    },

    async setItem(key: string, value: string) {
      const previousCount = await readExistingChunkCount(key);
      const chunks = splitStringByUtf8Bytes(value, chunkBytes);
      if (chunks.length > SECURE_STORE_MAX_CHUNKS) {
        throw new DomainError('AUTH_UNAVAILABLE');
      }

      if (chunks.length === 1) {
        await setRaw(key, chunks[0]!);
        for (let i = 0; i < previousCount; i += 1) {
          await deleteRaw(chunkKeyFor(key, i)).catch(() => {});
        }
        return;
      }

      for (let i = 0; i < chunks.length; i += 1) {
        await setRaw(chunkKeyFor(key, i), chunks[i]!);
      }
      await setRaw(key, JSON.stringify({ __gt_chunks: chunks.length }));
      for (let i = chunks.length; i < previousCount; i += 1) {
        await deleteRaw(chunkKeyFor(key, i)).catch(() => {});
      }
    },

    async deleteItem(key: string) {
      const previousCount = await readExistingChunkCount(key);
      for (let i = 0; i < previousCount; i += 1) {
        await deleteRaw(chunkKeyFor(key, i)).catch(() => {});
      }
      await deleteRaw(key);
    },
  };
}

/**
 * Default SecureSessionStore backed by `expo-secure-store` on native platforms,
 * with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, <2048-byte chunking, and a safe
 * in-memory fallback when running outside Expo native runtimes.
 */
export function createExpoSecureSessionStore(
  fallback: SecureSessionStore = createMemorySessionStore(),
): SecureSessionStore {
  let resolvedStore: SecureSessionStore | null = null;
  let resolving: Promise<SecureSessionStore> | null = null;

  const getStore = async (): Promise<SecureSessionStore> => {
    if (resolvedStore) return resolvedStore;
    if (!resolving) {
      resolving = (async () => {
        try {
          const mod: ExpoSecureStoreModule = await loadSecureStoreModule();
          const available =
            typeof mod.isAvailableAsync === 'function'
              ? await mod.isAvailableAsync()
              : typeof mod.getItemAsync === 'function' &&
                typeof mod.setItemAsync === 'function' &&
                typeof mod.deleteItemAsync === 'function';
          if (available) {
            resolvedStore = wrapExpoSecureStore(mod);
            return resolvedStore;
          }
        } catch {
          // Non-native runtime (e.g. Node tests or web without secure storage)
        }
        resolvedStore = fallback;
        return resolvedStore;
      })();
    }
    return resolving;
  };

  return {
    async getItem(key: string) {
      return (await getStore()).getItem(key);
    },
    async setItem(key: string, value: string) {
      await (await getStore()).setItem(key, value);
    },
    async deleteItem(key: string) {
      await (await getStore()).deleteItem(key);
    },
  };
}

interface GoTrueUserPayload {
  id?: unknown;
  email?: unknown;
  email_confirmed_at?: unknown;
  confirmed_at?: unknown;
  app_metadata?: { provider?: unknown } | null;
}

interface GoTrueSessionPayload {
  id?: unknown;
  access_token?: unknown;
  refresh_token?: unknown;
  expires_at?: unknown;
  expires_in?: unknown;
  user?: GoTrueUserPayload | null;
  session?: GoTrueSessionPayload | null;
}

interface GoTrueErrorPayload {
  error?: unknown;
  error_code?: unknown;
  code?: unknown;
  msg?: unknown;
  message?: unknown;
  error_description?: unknown;
}

function normalizeUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  const parsed = z.url().safeParse(trimmed);
  return parsed.success ? trimmed : null;
}

function extractErrorSignal(body: GoTrueErrorPayload | null): string {
  if (!body) return '';
  const fields = [
    body.error_code,
    body.code,
    body.error,
    body.msg,
    body.message,
    body.error_description,
  ];
  return fields
    .filter((value): value is string => typeof value === 'string')
    .join(' ')
    .toLowerCase();
}

function mapGoTrueError(
  status: number,
  body: GoTrueErrorPayload | null,
  context: 'signup' | 'signin' | 'oauth' | 'refresh' | 'signout' | 'recover',
): DomainError {
  const signal = extractErrorSignal(body);
  if (context === 'refresh') {
    // A project/API-key error is not evidence that the member signed out.
    const invalid = [
      'refresh_token_not_found',
      'refresh_token_already_used',
      'invalid refresh token',
      'invalid_grant',
      'session_not_found',
      'session_expired',
      'user_not_found',
      'user_banned',
    ].some((code) => signal.includes(code));
    return new DomainError(
      invalid && [400, 401, 403, 422].includes(status)
        ? 'AUTH_SESSION_EXPIRED'
        : 'AUTH_UNAVAILABLE',
    );
  }
  if (
    context === 'recover' &&
    (signal.includes('flow_state') ||
      signal.includes('verifier') ||
      signal.includes('otp_expired'))
  )
    return new DomainError('AUTH_SESSION_EXPIRED');
  if (signal.includes('email_not_confirmed'))
    return new DomainError('AUTH_EMAIL_UNCONFIRMED');

  if (
    signal.includes('user_already_exists') ||
    signal.includes('email_exists') ||
    signal.includes('already registered') ||
    signal.includes('already been registered')
  ) {
    return new DomainError('AUTH_EMAIL_IN_USE');
  }

  if (
    signal.includes('weak_password') ||
    signal.includes('password should be at least')
  ) {
    return new DomainError('AUTH_WEAK_PASSWORD');
  }

  if (
    signal.includes('provider_disabled') ||
    signal.includes('unsupported_provider') ||
    signal.includes('unsupported provider')
  ) {
    return new DomainError('AUTH_PROVIDER_UNSUPPORTED');
  }

  if (
    context === 'signout' ||
    signal.includes('refresh_token_not_found') ||
    signal.includes('session_not_found') ||
    signal.includes('bad_jwt') ||
    signal.includes('jwt expired') ||
    signal.includes('token is expired') ||
    signal.includes('session_expired')
  ) {
    if (status === 400 || status === 401 || status === 403 || status === 422) {
      return new DomainError('AUTH_SESSION_EXPIRED');
    }
  }

  if (
    signal.includes('invalid_credentials') ||
    signal.includes('invalid login credentials') ||
    signal.includes('invalid_grant') ||
    signal.includes('invalid email or password')
  ) {
    return new DomainError('AUTH_INVALID_CREDENTIALS');
  }

  if (status === 422 && context === 'signup') {
    return new DomainError('AUTH_EMAIL_IN_USE');
  }

  if (status === 400 || status === 401 || status === 403) {
    if (context === 'signin' || context === 'oauth' || context === 'signup') {
      return new DomainError('AUTH_INVALID_CREDENTIALS');
    }
    if (context === 'recover') {
      return new DomainError('AUTH_INVALID_CREDENTIALS');
    }
    return new DomainError('AUTH_SESSION_EXPIRED');
  }

  return new DomainError('AUTH_UNAVAILABLE');
}

function inferProvider(
  explicitProvider: AuthProviderKind | undefined,
  user: GoTrueUserPayload | null | undefined,
): AuthProviderKind {
  if (explicitProvider) return explicitProvider;
  const raw =
    typeof user?.app_metadata?.provider === 'string'
      ? user.app_metadata.provider.toUpperCase()
      : 'EMAIL';
  if (raw === 'APPLE' || raw === 'GOOGLE') return raw;
  return 'EMAIL';
}

function parseGoTrueSession(
  raw: GoTrueSessionPayload,
  nowMs: number,
  options: { provider?: AuthProviderKind; fallbackEmail?: string } = {},
): AuthSession {
  const container =
    raw.session && typeof raw.session === 'object' ? raw.session : raw;
  const user = container.user ?? raw.user;
  const accessToken =
    typeof container.access_token === 'string' ? container.access_token : '';
  const accountId = typeof user?.id === 'string' ? user.id : '';
  if (!accessToken || !accountId) {
    throw new DomainError('AUTH_UNAVAILABLE');
  }

  let expiresAtIso: string;
  if (
    typeof container.expires_at === 'number' &&
    Number.isFinite(container.expires_at)
  ) {
    expiresAtIso = new Date(container.expires_at * 1000).toISOString();
  } else if (
    typeof container.expires_in === 'number' &&
    Number.isFinite(container.expires_in) &&
    container.expires_in > 0
  ) {
    expiresAtIso = new Date(nowMs + container.expires_in * 1000).toISOString();
  } else {
    expiresAtIso = new Date(nowMs + 3600 * 1000).toISOString();
  }

  const refreshToken =
    typeof container.refresh_token === 'string' &&
    container.refresh_token.length > 0
      ? container.refresh_token
      : null;

  const email =
    typeof user?.email === 'string' && user.email.trim().length > 0
      ? user.email.trim()
      : (options.fallbackEmail ?? null);

  const emailVerified = Boolean(user?.email_confirmed_at ?? user?.confirmed_at);

  try {
    return authSessionSchema.parse({
      accountId,
      email,
      provider: inferProvider(options.provider, user),
      accessToken,
      refreshToken,
      expiresAt: expiresAtIso,
      emailVerified,
    });
  } catch {
    throw new DomainError('AUTH_UNAVAILABLE');
  }
}

/**
 * Supabase GoTrue REST transport.
 * Explicitly rejects with `DomainError('CONFIG_REQUIRED')` when URL or anon key
 * is absent — never fakes authentication.
 */
export function createSupabaseAuthTransport(
  config?: SupabaseAuthTransportConfig,
): AuthTransport {
  const rawUrl =
    config && 'url' in config
      ? config.url
      : process.env.EXPO_PUBLIC_SUPABASE_URL;
  const rawAnonKey =
    config && 'anonKey' in config
      ? config.anonKey
      : process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

  const baseUrl = normalizeUrl(rawUrl);
  const anonKey =
    typeof rawAnonKey === 'string' && rawAnonKey.trim().length > 0
      ? rawAnonKey.trim()
      : null;
  const fetchImpl = config?.fetchFn ?? globalThis.fetch;
  const now = config?.now ?? Date.now;
  const oauthIdTokenProvider = config?.oauthIdTokenProvider ?? null;

  const isConfigured = (): boolean => Boolean(baseUrl && anonKey);
  const getAvailableOAuthProviders = (): readonly OAuthProviderKind[] =>
    isConfigured() ? resolveAvailableOAuthProviders(oauthIdTokenProvider) : [];
  const isOAuthProviderAvailable = (provider: OAuthProviderKind): boolean =>
    getAvailableOAuthProviders().includes(provider);

  const requireConfig = (): { url: string; key: string } => {
    if (!baseUrl || !anonKey) {
      throw new DomainError('CONFIG_REQUIRED');
    }
    return { url: baseUrl, key: anonKey };
  };

  const request = async <T>(
    path: string,
    body: Record<string, unknown> | null,
    context: 'signup' | 'signin' | 'oauth' | 'refresh' | 'signout' | 'recover',
    bearerToken?: string,
    method = 'POST',
  ): Promise<T | null> => {
    const { url, key } = requireConfig();
    if (typeof fetchImpl !== 'function') {
      throw new DomainError('AUTH_UNAVAILABLE');
    }

    let response: Response;
    try {
      response = await fetchImpl(`${url}${path}`, {
        method,
        headers: {
          apikey: key,
          'Content-Type': 'application/json',
          ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new DomainError('AUTH_UNAVAILABLE');
    }

    const text = await response.text().catch(() => '');
    let parsed: unknown = null;
    if (text.length > 0) {
      try {
        parsed = JSON.parse(text) as unknown;
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      throw mapGoTrueError(
        response.status,
        parsed && typeof parsed === 'object'
          ? (parsed as GoTrueErrorPayload)
          : null,
        context,
      );
    }

    return (parsed as T | null) ?? null;
  };

  return {
    isConfigured,
    getAvailableOAuthProviders,
    isOAuthProviderAvailable,

    async signUpWithEmail(
      email: string,
      password: string,
    ): Promise<AuthSession> {
      const data = await request<GoTrueSessionPayload>(
        '/auth/v1/signup?redirect_to=' +
          encodeURIComponent('gymtrack://account/login'),
        { email, password },
        'signup',
      );
      if (!data) throw new DomainError('AUTH_UNAVAILABLE');
      if (
        !data.access_token &&
        !data.session?.access_token &&
        (data.id || data.user?.id)
      )
        throw new DomainError('AUTH_CONFIRM_EMAIL');
      return parseGoTrueSession(data, now(), {
        provider: 'EMAIL',
        fallbackEmail: email,
      });
    },

    async signInWithEmail(
      email: string,
      password: string,
    ): Promise<AuthSession> {
      const data = await request<GoTrueSessionPayload>(
        '/auth/v1/token?grant_type=password',
        { email, password },
        'signin',
      );
      if (!data) throw new DomainError('AUTH_UNAVAILABLE');
      return parseGoTrueSession(data, now(), {
        provider: 'EMAIL',
        fallbackEmail: email,
      });
    },

    async requestPasswordReset(
      email: string,
      challenge?: string,
    ): Promise<void> {
      await request<Record<string, unknown>>(
        challenge
          ? '/auth/v1/recover?redirect_to=' +
              encodeURIComponent('gymtrack://account/recovery')
          : '/auth/v1/recover',
        challenge
          ? { email, code_challenge: challenge, code_challenge_method: 's256' }
          : { email },
        'recover',
      );
    },

    async exchangeRecoveryCode(code, verifier) {
      const data = await request<GoTrueSessionPayload>(
        '/auth/v1/token?grant_type=pkce',
        { auth_code: code, code_verifier: verifier },
        'recover',
      );
      if (!data) throw new DomainError('AUTH_SESSION_EXPIRED');
      return parseGoTrueSession(data, now());
    },
    async exchangeOAuthCode(code, verifier, provider) {
      requireConfig();
      if (provider !== 'APPLE' && provider !== 'GOOGLE') {
        throw new DomainError('AUTH_PROVIDER_UNSUPPORTED');
      }
      const data = await request<GoTrueSessionPayload>(
        '/auth/v1/token?grant_type=pkce',
        { auth_code: code.trim(), code_verifier: verifier.trim() },
        'oauth',
      );
      if (!data) throw new DomainError('AUTH_UNAVAILABLE');
      return parseGoTrueSession(data, now(), { provider });
    },
    async updatePassword(accessToken, password) {
      await request(
        '/auth/v1/user',
        { password },
        'recover',
        accessToken,
        'PUT',
      );
    },
    async deleteAccount(session) {
      const result = await request<{ deleted?: boolean; ownerId?: string }>(
        '/functions/v1/account-delete',
        { confirmed: true, confirmationPhrase: 'DELETE' },
        'signout',
        session.accessToken,
      );
      if (!result?.deleted || result.ownerId !== session.accountId)
        throw new DomainError('AUTH_UNAVAILABLE');
    },
    async signInWithOAuth(
      provider: OAuthProviderKind,
      idToken?: string,
    ): Promise<AuthSession> {
      requireConfig();
      if (provider !== 'APPLE' && provider !== 'GOOGLE') {
        throw new DomainError('AUTH_PROVIDER_UNSUPPORTED');
      }
      let resolvedToken = idToken?.trim() ?? '';
      if (
        !resolvedToken &&
        oauthIdTokenProvider?.isProviderAvailable(provider)
      ) {
        resolvedToken = (
          await oauthIdTokenProvider.getIdToken(provider)
        ).trim();
      }
      if (!resolvedToken) {
        throw new DomainError('CONFIG_REQUIRED');
      }
      const data = await request<GoTrueSessionPayload>(
        '/auth/v1/token?grant_type=id_token',
        {
          provider: provider.toLowerCase(),
          id_token: resolvedToken,
        },
        'oauth',
      );
      if (!data) throw new DomainError('AUTH_UNAVAILABLE');
      return parseGoTrueSession(data, now(), { provider });
    },

    async refreshSession(refreshToken: string): Promise<AuthSession> {
      requireConfig();
      const trimmed = refreshToken.trim();
      if (!trimmed) {
        throw new DomainError('AUTH_SESSION_EXPIRED');
      }
      const data = await request<GoTrueSessionPayload>(
        '/auth/v1/token?grant_type=refresh_token',
        { refresh_token: trimmed },
        'refresh',
      );
      // Only a confirmed revocation should clear the saved account. A truncated
      // response must also never overwrite its last usable refresh token.
      if (!data) throw new DomainError('AUTH_UNAVAILABLE');
      const session = parseGoTrueSession(data, now());
      if (!session.refreshToken?.trim())
        throw new DomainError('AUTH_UNAVAILABLE');
      return session;
    },

    async signOut(accessToken: string): Promise<void> {
      requireConfig();
      const trimmed = accessToken.trim();
      if (!trimmed) return;
      await request<Record<string, unknown>>(
        '/auth/v1/logout',
        null,
        'signout',
        trimmed,
      );
    },
  };
}
