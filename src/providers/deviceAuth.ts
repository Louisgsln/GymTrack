import { compare, encodeBase64, hash } from 'bcryptjs';
import { z } from 'zod';
import { validateEmail, validatePasswordStrength } from '../services/auth';
import type { AuthSession } from '../types/authSync';
import { DomainError } from '../utils/errors';
import type { AuthTransport, SecureSessionStore } from './supabaseAuth';

const KEY_PREFIX = 'gymtrack.device.v1.';
const ACCOUNTS_INDEX_KEY = 'gymtrack.device.v1.accounts';
const TOKEN_PREFIX = 'device:';
const BCRYPT_VERIFIER_RE = /^\$2b\$10\$[./A-Za-z0-9]{53}$/;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const LOCAL_RESET_CHALLENGE_TTL_MS = 10 * 60 * 1000;

const deviceAccount = z.object({
  accountId: z.uuid(),
  verifier: z.string().regex(BCRYPT_VERIFIER_RE),
  recoveryVerifier: z.string().regex(BCRYPT_VERIFIER_RE).nullable().optional(),
  pendingReset: z
    .object({
      verifier: z.string().regex(BCRYPT_VERIFIER_RE),
      expiresAt: z.string(),
    })
    .nullable()
    .optional(),
  active: z
    .object({
      email: z.string(),
      accessToken: z.string(),
      refreshToken: z.string(),
    })
    .nullable(),
});
type DeviceAccount = z.infer<typeof deviceAccount>;

const deviceAccountsIndexSchema = z.array(z.uuid());

export interface LocalRecoveryCodeResult {
  code: string;
}

export interface LocalResetChallengeResult {
  challengeCode: string;
  expiresAt: string;
}

export interface DeviceAuthTransport extends AuthTransport {
  /** Generates and persists a single-use offline recovery code for an active device session. */
  generateLocalRecoveryCode(
    session: AuthSession,
  ): Promise<LocalRecoveryCodeResult>;
  /** Resets a local device account password using a previously generated recovery code. */
  resetPasswordWithRecoveryCode(
    email: string,
    recoveryCode: string,
    newPassword: string,
  ): Promise<AuthSession>;
  /** Issues a short-lived on-device confirmation code so a locked-out local user can reset their password locally. */
  issueLocalResetChallenge(email: string): Promise<LocalResetChallengeResult>;
  /** Confirms a local reset challenge code and sets a new password while keeping the same local database. */
  confirmLocalResetChallenge(
    email: string,
    challengeCode: string,
    newPassword: string,
  ): Promise<AuthSession>;
}

export function isDeviceSession(session: AuthSession | null): boolean {
  return session?.accessToken.startsWith(TOKEN_PREFIX) ?? false;
}

/**
 * Lists local device-only account UUIDs registered in the given SecureSessionStore.
 * Used when migrating `gymtrack-<deviceAccountId>.db` to a Cloud Supabase account.
 */
export async function listDeviceAccountIds(
  store: SecureSessionStore,
): Promise<string[]> {
  try {
    const raw = await store.getItem(ACCOUNTS_INDEX_KEY);
    if (!raw) return [];
    const parsed = deviceAccountsIndexSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

async function registerDeviceAccountId(
  store: SecureSessionStore,
  accountId: string,
): Promise<void> {
  try {
    const existing = await listDeviceAccountIds(store);
    if (existing.includes(accountId)) return;
    await store.setItem(
      ACCOUNTS_INDEX_KEY,
      JSON.stringify([...existing, accountId]),
    );
  } catch {
    // Non-fatal metadata index write must never block local sign-in or registration.
  }
}

async function unregisterDeviceAccountId(
  store: SecureSessionStore,
  accountId: string,
): Promise<void> {
  try {
    const existing = await listDeviceAccountIds(store);
    const next = existing.filter((id) => id !== accountId);
    if (next.length === existing.length) return;
    if (next.length === 0) {
      await store.deleteItem(ACCOUNTS_INDEX_KEY);
    } else {
      await store.setItem(ACCOUNTS_INDEX_KEY, JSON.stringify(next));
    }
  } catch {
    // Non-fatal cleanup.
  }
}

function normalizeRecoveryCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

function formatCodeGroups(bytes: Uint8Array, groups: number): string {
  const chars: string[] = [];
  for (let i = 0; i < groups * 4; i += 1) {
    chars.push(RECOVERY_ALPHABET[bytes[i]! % RECOVERY_ALPHABET.length]!);
  }
  const parts: string[] = [];
  for (let g = 0; g < groups; g += 1) {
    parts.push(chars.slice(g * 4, (g + 1) * 4).join(''));
  }
  return parts.join('-');
}

function sessionFor(account: DeviceAccount): AuthSession {
  if (!account.active) throw new DomainError('AUTH_SESSION_EXPIRED');
  return {
    ...account.active,
    provider: 'EMAIL',
    accountId: account.accountId,
    emailVerified: false,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  };
}

/** Device-only accounts. No network requests, e-mail verification or remote tokens. */
export function createDeviceAuthTransport(
  store: SecureSessionStore,
): DeviceAuthTransport {
  const pending = new Set<string>();

  async function load(key: string) {
    const raw = await store.getItem(key);
    if (raw === null) return null;
    try {
      return deviceAccount.parse(JSON.parse(raw));
    } catch {
      // Do not overwrite an unreadable account on a subsequent registration.
      throw new DomainError('AUTH_UNAVAILABLE');
    }
  }

  async function hashBoundSecret(
    domain: string,
    accountId: string,
    secret: string,
  ): Promise<string> {
    const { CryptoDigestAlgorithm, digestStringAsync, getRandomBytesAsync } =
      await import('expo-crypto');
    const input = await digestStringAsync(
      CryptoDigestAlgorithm.SHA256,
      `${domain}:${accountId}:${secret}`,
    );
    const salt = encodeBase64(await getRandomBytesAsync(16), 16);
    return hash(input, '$2b$10$' + salt);
  }

  async function verifyBoundSecret(
    domain: string,
    accountId: string,
    secret: string,
    verifier: string,
  ): Promise<boolean> {
    const { CryptoDigestAlgorithm, digestStringAsync } =
      await import('expo-crypto');
    const input = await digestStringAsync(
      CryptoDigestAlgorithm.SHA256,
      `${domain}:${accountId}:${secret}`,
    );
    return compare(input, verifier);
  }

  async function lookupForEmail(rawEmail: string) {
    const email = validateEmail(rawEmail);
    const { CryptoDigestAlgorithm, digestStringAsync } =
      await import('expo-crypto');
    const lookup = await digestStringAsync(CryptoDigestAlgorithm.SHA256, email);
    return { email, lookup, key: KEY_PREFIX + lookup };
  }

  async function authenticate(
    rawEmail: string,
    password: string,
    register: boolean,
  ) {
    const email = validateEmail(rawEmail);
    if (register) validatePasswordStrength(password);
    if (pending.has(email)) throw new DomainError('AUTH_UNAVAILABLE');
    pending.add(email);
    try {
      const {
        CryptoDigestAlgorithm,
        digestStringAsync,
        getRandomBytesAsync,
        randomUUID,
      } = await import('expo-crypto');
      const digest = (text: string) =>
        digestStringAsync(CryptoDigestAlgorithm.SHA256, text);
      const lookup = await digest(email);
      const key = KEY_PREFIX + lookup;
      const existing = await load(key);
      if (register && existing) throw new DomainError('AUTH_EMAIL_IN_USE');
      if (!register && !existing)
        throw new DomainError('AUTH_INVALID_CREDENTIALS');

      const accountId = existing?.accountId ?? randomUUID();
      // Account-bound, 64-byte ASCII input keeps every character of the
      // app's 128-character passwords within bcrypt's 72-byte limit.
      const input = await digest(`gymtrack.device.v1:${accountId}:${password}`);
      let verifier: string;
      if (existing) {
        verifier = existing.verifier;
        if (!(await compare(input, verifier)))
          throw new DomainError('AUTH_INVALID_CREDENTIALS');
      } else {
        const salt = encodeBase64(await getRandomBytesAsync(16), 16);
        verifier = await hash(input, '$2b$10$' + salt);
      }

      const token = () => `${TOKEN_PREFIX}${lookup}:${randomUUID()}`;
      const account: DeviceAccount = {
        accountId,
        verifier,
        ...(existing?.recoveryVerifier
          ? { recoveryVerifier: existing.recoveryVerifier }
          : {}),
        active: { email, accessToken: token(), refreshToken: token() },
      };
      await store.setItem(key, JSON.stringify(account));
      await registerDeviceAccountId(store, accountId);
      return sessionFor(account);
    } finally {
      pending.delete(email);
    }
  }

  async function resolve(token: string, kind: 'accessToken' | 'refreshToken') {
    // Changing app configuration must never revoke an unrelated cloud session.
    if (!token.startsWith(TOKEN_PREFIX))
      throw new DomainError('CONFIG_REQUIRED');
    const lookup = token.split(':')[1];
    if (!lookup || !/^[a-f0-9]{64}$/.test(lookup))
      throw new DomainError('AUTH_SESSION_EXPIRED');
    const key = KEY_PREFIX + lookup;
    const account = await load(key);
    if (account?.active?.[kind] !== token)
      throw new DomainError('AUTH_SESSION_EXPIRED');
    return { key, account };
  }

  return {
    isConfigured: () => true,
    async validateStoredSession(session) {
      const { account } = await resolve(session.accessToken, 'accessToken');
      if (
        account.accountId !== session.accountId ||
        account.active?.refreshToken !== session.refreshToken
      )
        throw new DomainError('AUTH_SESSION_EXPIRED');
    },
    signUpWithEmail: (email, password) => authenticate(email, password, true),
    signInWithEmail: (email, password) => authenticate(email, password, false),
    async refreshSession(token) {
      const { account } = await resolve(token, 'refreshToken');
      return sessionFor(account);
    },
    async signOut(token) {
      const { key, account } = await resolve(token, 'accessToken');
      await store.setItem(key, JSON.stringify({ ...account, active: null }));
    },
    async deleteAccount(session) {
      const { key, account } = await resolve(
        session.accessToken,
        'accessToken',
      );
      if (account.accountId !== session.accountId)
        throw new DomainError('AUTH_SESSION_EXPIRED');
      await store.deleteItem(key);
      await unregisterDeviceAccountId(store, account.accountId);
    },
    async signInWithOAuth() {
      throw new DomainError('AUTH_PROVIDER_UNSUPPORTED');
    },
    async requestPasswordReset() {
      throw new DomainError('CONFIG_REQUIRED');
    },
    async generateLocalRecoveryCode(session) {
      const { key, account } = await resolve(
        session.accessToken,
        'accessToken',
      );
      if (account.accountId !== session.accountId) {
        throw new DomainError('AUTH_SESSION_EXPIRED');
      }
      const { getRandomBytesAsync } = await import('expo-crypto');
      const code = formatCodeGroups(await getRandomBytesAsync(24), 6);
      const recoveryVerifier = await hashBoundSecret(
        'gymtrack.device.v1.recovery',
        account.accountId,
        normalizeRecoveryCode(code),
      );
      await store.setItem(
        key,
        JSON.stringify({ ...account, recoveryVerifier }),
      );
      return { code };
    },
    async resetPasswordWithRecoveryCode(rawEmail, recoveryCode, newPassword) {
      validatePasswordStrength(newPassword);
      const normalizedCode = normalizeRecoveryCode(recoveryCode);
      if (normalizedCode.length < 16) {
        throw new DomainError('AUTH_INVALID_CREDENTIALS');
      }
      const { email, lookup, key } = await lookupForEmail(rawEmail);
      const existing = await load(key);
      if (!existing || !existing.recoveryVerifier) {
        throw new DomainError('AUTH_INVALID_CREDENTIALS');
      }
      const valid = await verifyBoundSecret(
        'gymtrack.device.v1.recovery',
        existing.accountId,
        normalizedCode,
        existing.recoveryVerifier,
      );
      if (!valid) {
        throw new DomainError('AUTH_INVALID_CREDENTIALS');
      }
      const { randomUUID } = await import('expo-crypto');
      const verifier = await hashBoundSecret(
        'gymtrack.device.v1',
        existing.accountId,
        newPassword,
      );
      const token = () => `${TOKEN_PREFIX}${lookup}:${randomUUID()}`;
      const updated: DeviceAccount = {
        accountId: existing.accountId,
        verifier,
        recoveryVerifier: null,
        pendingReset: null,
        active: { email, accessToken: token(), refreshToken: token() },
      };
      await store.setItem(key, JSON.stringify(updated));
      return sessionFor(updated);
    },
    async issueLocalResetChallenge(rawEmail) {
      const { key } = await lookupForEmail(rawEmail);
      const existing = await load(key);
      if (!existing) {
        throw new DomainError('AUTH_INVALID_CREDENTIALS');
      }
      const { getRandomBytesAsync } = await import('expo-crypto');
      const challengeCode = formatCodeGroups(await getRandomBytesAsync(8), 2);
      const expiresAt = new Date(
        Date.now() + LOCAL_RESET_CHALLENGE_TTL_MS,
      ).toISOString();
      const verifier = await hashBoundSecret(
        'gymtrack.device.v1.reset',
        existing.accountId,
        normalizeRecoveryCode(challengeCode),
      );
      await store.setItem(
        key,
        JSON.stringify({
          ...existing,
          pendingReset: { verifier, expiresAt },
        }),
      );
      return { challengeCode, expiresAt };
    },
    async confirmLocalResetChallenge(rawEmail, challengeCode, newPassword) {
      validatePasswordStrength(newPassword);
      const normalizedCode = normalizeRecoveryCode(challengeCode);
      if (normalizedCode.length < 8) {
        throw new DomainError('AUTH_INVALID_CREDENTIALS');
      }
      const { email, lookup, key } = await lookupForEmail(rawEmail);
      const existing = await load(key);
      if (!existing?.pendingReset) {
        throw new DomainError('AUTH_INVALID_CREDENTIALS');
      }
      const expiresMs = Date.parse(existing.pendingReset.expiresAt);
      if (!Number.isFinite(expiresMs) || expiresMs <= Date.now()) {
        await store.setItem(
          key,
          JSON.stringify({ ...existing, pendingReset: null }),
        );
        throw new DomainError('AUTH_SESSION_EXPIRED');
      }
      const valid = await verifyBoundSecret(
        'gymtrack.device.v1.reset',
        existing.accountId,
        normalizedCode,
        existing.pendingReset.verifier,
      );
      if (!valid) {
        throw new DomainError('AUTH_INVALID_CREDENTIALS');
      }
      const { randomUUID } = await import('expo-crypto');
      const verifier = await hashBoundSecret(
        'gymtrack.device.v1',
        existing.accountId,
        newPassword,
      );
      const token = () => `${TOKEN_PREFIX}${lookup}:${randomUUID()}`;
      const updated: DeviceAccount = {
        accountId: existing.accountId,
        verifier,
        ...(existing.recoveryVerifier
          ? { recoveryVerifier: existing.recoveryVerifier }
          : {}),
        pendingReset: null,
        active: { email, accessToken: token(), refreshToken: token() },
      };
      await store.setItem(key, JSON.stringify(updated));
      return sessionFor(updated);
    },
  };
}
