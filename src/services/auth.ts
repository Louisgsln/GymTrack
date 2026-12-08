import {
  authSessionSchema,
  type AuthSession,
  type AuthState,
} from '../types/authSync';
import type {
  AuthTransport,
  OAuthProviderKind,
  SecureSessionStore,
} from '../providers/supabaseAuth';
import type { LocalMigrationCandidates } from './accountMigration';
import type { EntityType } from '../types/entities';
import { DomainError } from '../utils/errors';

const SEEDED_DEFAULT_TABLES: ReadonlySet<EntityType> = new Set([
  'exercises',
  'meal_slots',
  'measurement_types',
]);

/**
 * Returns true when `candidates` contains at least one user-created entity
 * (ignoring bootstrap-seeded catalog exercises, default meal slots, and default measurement types).
 */
export function hasUserCreatedLocalData(
  candidates: LocalMigrationCandidates,
): boolean {
  for (const [table, count] of Object.entries(candidates.tables)) {
    if (count > 0 && !SEEDED_DEFAULT_TABLES.has(table as EntityType)) {
      return true;
    }
  }
  return false;
}

export const LOCAL_DATABASE_NAME = 'gymtrack.db';
export const AUTH_SESSION_STORAGE_KEY = 'gymtrack.auth.session.v1';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

/**
 * Returns the strictly isolated SQLite database filename for an authenticated account.
 * Each authenticated account lives in `gymtrack-<sanitized-uuid>.db`, completely
 * separate from `gymtrack.db` and from any other account on the device.
 */
export function databaseNameForAccount(accountId: string): string {
  const normalized = accountId.trim().toLowerCase();
  if (!UUID_PATTERN.test(normalized)) {
    throw new DomainError('AUTH_INVALID_CREDENTIALS');
  }
  const sanitized = normalized.replace(/[^a-z0-9-]/g, '');
  return `gymtrack-${sanitized}.db`;
}

export function validateEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (
    normalized.length < 3 ||
    normalized.length > 320 ||
    !EMAIL_PATTERN.test(normalized)
  ) {
    throw new DomainError('AUTH_INVALID_CREDENTIALS');
  }
  return normalized;
}

export function validatePasswordStrength(password: string): string {
  if (
    typeof password !== 'string' ||
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_PASSWORD_LENGTH
  ) {
    throw new DomainError('AUTH_WEAK_PASSWORD');
  }
  return password;
}

export interface AuthServiceOptions {
  transport: AuthTransport;
  sessionStore: SecureSessionStore;
  localOwnerId: string;
  checkUnmigratedLocalData?: (accountId: string) => Promise<boolean>;
  now?: () => string;
  storageKey?: string;
}

export class AuthService {
  private readonly transport: AuthTransport;
  private readonly sessionStore: SecureSessionStore;
  private readonly localOwnerId: string;
  private readonly checkUnmigratedLocalData?: (
    accountId: string,
  ) => Promise<boolean>;
  private readonly now: () => string;
  private readonly storageKey: string;

  private session: AuthSession | null = null;
  private hasUnmigratedLocalData = false;
  private refreshingPromise: Promise<AuthState> | null = null;
  private sessionGeneration = 0;

  constructor(options: AuthServiceOptions) {
    this.transport = options.transport;
    this.sessionStore = options.sessionStore;
    this.localOwnerId = options.localOwnerId;
    this.checkUnmigratedLocalData = options.checkUnmigratedLocalData;
    this.now = options.now ?? (() => new Date().toISOString());
    this.storageKey = options.storageKey ?? AUTH_SESSION_STORAGE_KEY;
  }

  getState(): AuthState {
    if (this.session) {
      return {
        status: 'AUTHENTICATED',
        activeOwnerId: this.session.accountId,
        databaseName: databaseNameForAccount(this.session.accountId),
        session: this.session,
        hasUnmigratedLocalData: this.hasUnmigratedLocalData,
      };
    }
    return {
      status: this.transport.isConfigured() ? 'LOCAL_ONLY' : 'UNCONFIGURED',
      activeOwnerId: this.localOwnerId,
      databaseName: LOCAL_DATABASE_NAME,
      session: null,
      hasUnmigratedLocalData: false,
    };
  }

  async initialize(): Promise<AuthState> {
    let raw: string | null;
    try {
      raw = await this.sessionStore.getItem(this.storageKey);
    } catch (error) {
      if (this.transport.isConfigured()) throw error;
      // Local-only installs can use SQLite while the native keychain is unavailable.
      // Leave stored credentials intact so they can be restored on a later launch.
      return this.getState();
    }
    if (!raw) {
      this.session = null;
      this.hasUnmigratedLocalData = false;
      return this.getState();
    }

    let parsedSession: AuthSession | null = null;
    try {
      const json = JSON.parse(raw) as unknown;
      const result = authSessionSchema.safeParse(json);
      if (result.success) {
        parsedSession = result.data;
      }
    } catch {
      parsedSession = null;
    }

    if (!parsedSession) {
      await this.sessionStore.deleteItem(this.storageKey);
      this.session = null;
      this.hasUnmigratedLocalData = false;
      return this.getState();
    }

    const nowMs = Date.parse(this.now());
    const expiresMs = Date.parse(parsedSession.expiresAt);
    const isExpired = Number.isFinite(expiresMs) && expiresMs <= nowMs;

    if (isExpired && this.transport.isConfigured()) {
      if (!parsedSession.refreshToken) {
        await this.sessionStore.deleteItem(this.storageKey);
        this.session = null;
        this.hasUnmigratedLocalData = false;
        return this.getState();
      }
      try {
        const refreshed = await this.transport.refreshSession(
          parsedSession.refreshToken,
        );
        parsedSession = authSessionSchema.parse(refreshed);
        await this.persistSession(parsedSession);
      } catch (error) {
        if (
          error instanceof DomainError &&
          error.code === 'AUTH_SESSION_EXPIRED'
        ) {
          await this.sessionStore.deleteItem(this.storageKey);
          this.session = null;
          this.hasUnmigratedLocalData = false;
          return this.getState();
        }
        // Offline / transient transport error: keep persisted session so user can
        // continue using their isolated offline account DB until connectivity returns.
      }
    }

    this.session = parsedSession;
    await this.refreshMigrationCandidateFlag();
    return this.getState();
  }

  async signUpWithEmail(email: string, password: string): Promise<AuthState> {
    const normalizedEmail = validateEmail(email);
    validatePasswordStrength(password);
    const created = authSessionSchema.parse(
      await this.transport.signUpWithEmail(normalizedEmail, password),
    );
    await this.persistSession(created);
    this.sessionGeneration += 1;
    this.refreshingPromise = null;
    this.session = created;
    await this.refreshMigrationCandidateFlag();
    return this.getState();
  }

  async signInWithEmail(email: string, password: string): Promise<AuthState> {
    const normalizedEmail = validateEmail(email);
    if (typeof password !== 'string' || password.length === 0) {
      throw new DomainError('AUTH_INVALID_CREDENTIALS');
    }
    const authenticated = authSessionSchema.parse(
      await this.transport.signInWithEmail(normalizedEmail, password),
    );
    await this.persistSession(authenticated);
    this.sessionGeneration += 1;
    this.refreshingPromise = null;
    this.session = authenticated;
    await this.refreshMigrationCandidateFlag();
    return this.getState();
  }

  async signInWithOAuth(
    provider: OAuthProviderKind,
    idToken?: string,
  ): Promise<AuthState> {
    const authenticated = authSessionSchema.parse(
      await this.transport.signInWithOAuth(provider, idToken),
    );
    await this.persistSession(authenticated);
    this.sessionGeneration += 1;
    this.refreshingPromise = null;
    this.session = authenticated;
    await this.refreshMigrationCandidateFlag();
    return this.getState();
  }

  async requestPasswordReset(email: string, challenge?: string): Promise<void> {
    const normalizedEmail = validateEmail(email);
    await this.transport.requestPasswordReset(normalizedEmail, challenge);
  }

  async deleteRemoteAccount(ownerId: string): Promise<void> {
    if (!this.session || this.session.accountId !== ownerId)
      throw new DomainError('AUTH_SESSION_EXPIRED');
    if (!this.transport.deleteAccount) throw new DomainError('CONFIG_REQUIRED');
    const state = await this.refreshSession();
    if (!state.session || state.session.accountId !== ownerId)
      throw new DomainError('AUTH_SESSION_EXPIRED');
    await this.transport.deleteAccount(state.session);
  }

  async refreshSession(): Promise<AuthState> {
    if (this.refreshingPromise) {
      return this.refreshingPromise;
    }
    if (!this.session?.refreshToken) {
      throw new DomainError('AUTH_SESSION_EXPIRED');
    }
    const refreshToken = this.session.refreshToken;
    const generation = this.sessionGeneration;
    let inflight: Promise<AuthState> | null = null;
    inflight = (async (): Promise<AuthState> => {
      try {
        const refreshed = authSessionSchema.parse(
          await this.transport.refreshSession(refreshToken),
        );
        if (this.sessionGeneration !== generation) {
          return this.getState();
        }
        await this.persistSession(refreshed);
        this.session = refreshed;
        await this.refreshMigrationCandidateFlag();
        return this.getState();
      } catch (error) {
        if (
          this.sessionGeneration === generation &&
          error instanceof DomainError &&
          error.code === 'AUTH_SESSION_EXPIRED'
        ) {
          await this.sessionStore.deleteItem(this.storageKey);
          this.session = null;
          this.hasUnmigratedLocalData = false;
        }
        throw error;
      } finally {
        if (this.refreshingPromise === inflight) {
          this.refreshingPromise = null;
        }
      }
    })();
    this.refreshingPromise = inflight;
    return inflight;
  }

  /**
   * Signs out cleanly: revokes remote session best-effort, deletes the persisted
   * session from SecureStore, and returns to local-only mode without deleting
   * either `gymtrack.db` or `gymtrack-<accountId>.db`.
   */
  async signOut(): Promise<AuthState> {
    const current = this.session;
    this.sessionGeneration += 1;
    this.refreshingPromise = null;
    if (current && this.transport.isConfigured()) {
      try {
        await this.transport.signOut(current.accessToken);
      } catch {
        // Offline or already revoked remotely: still clear local session cleanly.
      }
    }
    await this.sessionStore.deleteItem(this.storageKey);
    this.session = null;
    this.hasUnmigratedLocalData = false;
    return this.getState();
  }

  markLocalDataMigrated(): AuthState {
    this.hasUnmigratedLocalData = false;
    return this.getState();
  }

  private async persistSession(session: AuthSession): Promise<void> {
    await this.sessionStore.setItem(this.storageKey, JSON.stringify(session));
  }

  private async refreshMigrationCandidateFlag(): Promise<void> {
    if (!this.session || !this.checkUnmigratedLocalData) {
      this.hasUnmigratedLocalData = false;
      return;
    }
    try {
      this.hasUnmigratedLocalData = await this.checkUnmigratedLocalData(
        this.session.accountId,
      );
    } catch {
      this.hasUnmigratedLocalData = false;
    }
  }
}
