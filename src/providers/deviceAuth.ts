import { compare, encodeBase64, hash } from 'bcryptjs';
import { z } from 'zod';
import { validateEmail, validatePasswordStrength } from '../services/auth';
import type { AuthSession } from '../types/authSync';
import { DomainError } from '../utils/errors';
import type { AuthTransport, SecureSessionStore } from './supabaseAuth';

const KEY_PREFIX = 'gymtrack.device.v1.';
const TOKEN_PREFIX = 'device:';
const deviceAccount = z.object({
  accountId: z.uuid(),
  verifier: z.string().regex(/^\$2b\$10\$[./A-Za-z0-9]{53}$/),
  active: z
    .object({
      email: z.string(),
      accessToken: z.string(),
      refreshToken: z.string(),
    })
    .nullable(),
});
type DeviceAccount = z.infer<typeof deviceAccount>;

export function isDeviceSession(session: AuthSession | null): boolean {
  return session?.accessToken.startsWith(TOKEN_PREFIX) ?? false;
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
): AuthTransport {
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
      const account = {
        accountId,
        verifier,
        active: { email, accessToken: token(), refreshToken: token() },
      };
      await store.setItem(key, JSON.stringify(account));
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
    },
    async signInWithOAuth() {
      throw new DomainError('AUTH_PROVIDER_UNSUPPORTED');
    },
    async requestPasswordReset() {
      throw new DomainError('CONFIG_REQUIRED');
    },
  };
}
