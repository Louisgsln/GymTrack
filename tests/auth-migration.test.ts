import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createDeviceAuthTransport,
  listDeviceAccountIds,
} from '../src/providers/deviceAuth';
import {
  SECURE_STORE_MAX_BYTES,
  createMemorySessionStore,
  createSupabaseAuthTransport,
  utf8ByteLength,
  wrapExpoSecureStore,
  type ExpoSecureStoreModule,
} from '../src/providers/supabaseAuth';
import {
  AUTH_SESSION_STORAGE_KEY,
  AuthService,
  LOCAL_DATABASE_NAME,
  databaseNameForAccount,
  hasUserCreatedLocalData,
} from '../src/services/auth';
import {
  getMigrationReceipt,
  hasCompletedMigration,
  inspectLocalMigrationCandidates,
  migrateLocalOwnerToAccount,
  migrationReceiptKey,
} from '../src/services/accountMigration';
import { SYNCABLE_ENTITY_ORDER, type AuthSession } from '../src/types/authSync';
import { DomainError } from '../src/utils/errors';
import {
  activityEntryInput,
  exerciseInput,
  fastingLogInput,
  fastingPlanInput,
  mealSlotInput,
  measurementEntryInput,
  measurementTypeInput,
  nutritionGoalInput,
  setup,
  stepEntryInput,
  userFoodInput,
  userProfileInput,
  waterLogInput,
  weightEntryInput,
} from './helpers/database';

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, value: string) =>
    createHash(algorithm).update(value).digest('hex'),
  getRandomBytesAsync: async (size: number) => randomBytes(size),
  randomUUID,
}));

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
  vi.restoreAllMocks();
});

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Supabase Auth Transport (§10)', () => {
  it('reports unconfigured and rejects all auth calls with CONFIG_REQUIRED when env is absent', async () => {
    const transport = createSupabaseAuthTransport({
      url: undefined,
      anonKey: undefined,
    });

    expect(transport.isConfigured()).toBe(false);

    await expect(
      transport.signUpWithEmail('athlete@example.com', 'strongpass123'),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUIRED' });
    await expect(
      transport.signInWithEmail('athlete@example.com', 'strongpass123'),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUIRED' });
    await expect(
      transport.requestPasswordReset('athlete@example.com'),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUIRED' });
    await expect(
      transport.signInWithOAuth('APPLE', 'id-token'),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUIRED' });
    await expect(transport.refreshSession('refresh-1')).rejects.toMatchObject({
      code: 'CONFIG_REQUIRED',
    });
    await expect(transport.signOut('access-1')).rejects.toMatchObject({
      code: 'CONFIG_REQUIRED',
    });
  });

  it('calls real GoTrue endpoints and maps responses & HTTP errors cleanly', async () => {
    const accountId = randomUUID();
    const fetchMock = vi.fn<typeof fetch>();

    const transport = createSupabaseAuthTransport({
      url: 'https://demo.supabase.co/',
      anonKey: 'anon-key-123',
      fetchFn: fetchMock,
      now: () => Date.parse('2026-09-15T10:00:00.000Z'),
    });

    expect(transport.isConfigured()).toBe(true);

    // 1. Sign up
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        access_token: 'acc-signup',
        refresh_token: 'ref-signup',
        expires_in: 3600,
        user: {
          id: accountId,
          email: 'athlete@example.com',
          email_confirmed_at: '2026-09-15T10:00:00.000Z',
        },
      }),
    );
    const signedUp = await transport.signUpWithEmail(
      'athlete@example.com',
      'strongpass123',
    );
    expect(signedUp).toEqual({
      accountId,
      email: 'athlete@example.com',
      provider: 'EMAIL',
      accessToken: 'acc-signup',
      refreshToken: 'ref-signup',
      expiresAt: '2026-09-15T11:00:00.000Z',
      emailVerified: true,
    });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      'https://demo.supabase.co/auth/v1/signup?redirect_to=gymtrack%3A%2F%2Faccount%2Flogin',
    );
    const publicHeaders = new Headers(fetchMock.mock.calls[0]![1]?.headers);
    expect(publicHeaders.get('apikey')).toBe('anon-key-123');
    expect(publicHeaders.has('authorization')).toBe(false);

    // 2. Sign in with password
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        access_token: 'acc-signin',
        refresh_token: 'ref-signin',
        expires_at: 1789473600,
        user: { id: accountId, email: 'athlete@example.com' },
      }),
    );
    const signedIn = await transport.signInWithEmail(
      'athlete@example.com',
      'strongpass123',
    );
    expect(signedIn.accessToken).toBe('acc-signin');
    expect(fetchMock.mock.calls[1]![0]).toBe(
      'https://demo.supabase.co/auth/v1/token?grant_type=password',
    );

    // 3. OAuth (Apple) & missing idToken guard
    await expect(transport.signInWithOAuth('APPLE')).rejects.toMatchObject({
      code: 'CONFIG_REQUIRED',
    });
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        access_token: 'acc-apple',
        refresh_token: 'ref-apple',
        expires_in: 1800,
        user: {
          id: accountId,
          email: 'apple@privaterelay.appleid.com',
          app_metadata: { provider: 'apple' },
        },
      }),
    );
    const appleSession = await transport.signInWithOAuth(
      'APPLE',
      'apple-jwt-token',
    );
    expect(appleSession.provider).toBe('APPLE');
    expect(fetchMock.mock.calls[2]![0]).toBe(
      'https://demo.supabase.co/auth/v1/token?grant_type=id_token',
    );

    // 4. Password reset
    fetchMock.mockResolvedValueOnce(makeJsonResponse(200, {}));
    await transport.requestPasswordReset('athlete@example.com');
    expect(fetchMock.mock.calls[3]![0]).toBe(
      'https://demo.supabase.co/auth/v1/recover',
    );

    // 5. Refresh session
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(200, {
        access_token: 'acc-refreshed',
        refresh_token: 'ref-refreshed',
        expires_in: 3600,
        user: { id: accountId, email: 'athlete@example.com' },
      }),
    );
    const refreshed = await transport.refreshSession('ref-signin');
    expect(refreshed.accessToken).toBe('acc-refreshed');
    expect(fetchMock.mock.calls[4]![0]).toBe(
      'https://demo.supabase.co/auth/v1/token?grant_type=refresh_token',
    );

    // 6. Sign out
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await transport.signOut('acc-refreshed');
    expect(fetchMock.mock.calls[5]![0]).toBe(
      'https://demo.supabase.co/auth/v1/logout',
    );
    expect(
      new Headers(fetchMock.mock.calls[5]![1]?.headers).get('authorization'),
    ).toBe('Bearer acc-refreshed');

    // 7. Error mappings
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(400, {
        error_code: 'invalid_credentials',
        msg: 'Invalid login credentials',
      }),
    );
    await expect(
      transport.signInWithEmail('athlete@example.com', 'wrong-pass'),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(422, {
        error_code: 'user_already_exists',
        msg: 'User already registered',
      }),
    );
    await expect(
      transport.signUpWithEmail('athlete@example.com', 'strongpass123'),
    ).rejects.toMatchObject({ code: 'AUTH_EMAIL_IN_USE' });

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(400, {
        error: 'invalid_grant',
        error_description: 'Invalid Refresh Token: Refresh Token Not Found',
      }),
    );
    await expect(transport.refreshSession('expired-ref')).rejects.toMatchObject(
      { code: 'AUTH_SESSION_EXPIRED' },
    );
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(401, { message: 'Invalid API key' }),
    );
    await expect(transport.refreshSession('valid-ref')).rejects.toMatchObject({
      code: 'AUTH_UNAVAILABLE',
    });
    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(400, { error_code: 'refresh_token_already_used' }),
    );
    await expect(transport.refreshSession('revoked-ref')).rejects.toMatchObject(
      { code: 'AUTH_SESSION_EXPIRED' },
    );

    fetchMock.mockResolvedValueOnce(
      makeJsonResponse(503, { message: 'Service temporarily unavailable' }),
    );
    await expect(
      transport.signInWithEmail('athlete@example.com', 'strongpass123'),
    ).rejects.toMatchObject({ code: 'AUTH_UNAVAILABLE' });

    fetchMock.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    await expect(
      transport.signInWithEmail('athlete@example.com', 'strongpass123'),
    ).rejects.toMatchObject({ code: 'AUTH_UNAVAILABLE' });
  });
});

describe('AuthService & Per-Account Database Isolation (§10, §167)', () => {
  it('enforces strict per-account DB isolation naming and rejects unsafe account IDs', () => {
    const accountA = randomUUID();
    const accountB = randomUUID();

    expect(LOCAL_DATABASE_NAME).toBe('gymtrack.db');
    expect(databaseNameForAccount(accountA)).toBe(`gymtrack-${accountA}.db`);
    expect(databaseNameForAccount(accountB)).toBe(`gymtrack-${accountB}.db`);
    expect(databaseNameForAccount(accountA)).not.toBe(
      databaseNameForAccount(accountB),
    );
    expect(databaseNameForAccount(accountA)).not.toBe(LOCAL_DATABASE_NAME);

    expect(() => databaseNameForAccount('../etc/passwd')).toThrow(DomainError);
    expect(() => databaseNameForAccount('')).toThrow(DomainError);
    expect(() => databaseNameForAccount('not-a-uuid')).toThrow(DomainError);
  });

  it('opens the local database when the keychain is unavailable and restores a readable offline session later', async () => {
    const localOwnerId = randomUUID();
    const session: AuthSession = {
      accountId: randomUUID(),
      email: 'offline@example.com',
      provider: 'EMAIL',
      accessToken: 'offline-access',
      refreshToken: 'offline-refresh',
      expiresAt: '2027-01-01T00:00:00Z',
      emailVerified: true,
    };
    const sessionStore = createMemorySessionStore({
      [AUTH_SESSION_STORAGE_KEY]: JSON.stringify(session),
    });
    vi.spyOn(sessionStore, 'getItem').mockRejectedValueOnce(
      new Error('Keychain unavailable'),
    );
    const auth = new AuthService({
      transport: createSupabaseAuthTransport({ url: '', anonKey: '' }),
      sessionStore,
      localOwnerId,
    });
    expect(await auth.initialize()).toMatchObject({
      status: 'UNCONFIGURED',
      activeOwnerId: localOwnerId,
      databaseName: LOCAL_DATABASE_NAME,
    });
    expect(await auth.initialize()).toMatchObject({
      status: 'AUTHENTICATED',
      activeOwnerId: session.accountId,
    });
  });

  it('reports an unreadable keychain when an account provider is configured', async () => {
    const sessionStore = createMemorySessionStore();
    const error = new Error('Keychain unavailable');
    vi.spyOn(sessionStore, 'getItem').mockRejectedValueOnce(error);
    const auth = new AuthService({
      transport: createSupabaseAuthTransport({
        url: 'https://demo.supabase.co',
        anonKey: 'test-key',
      }),
      sessionStore,
      localOwnerId: randomUUID(),
    });
    await expect(auth.initialize()).rejects.toBe(error);
  });

  it('validates email & password, persists sessions in SecureStore, handles refresh & sign-out cleanly', async () => {
    const localOwnerId = randomUUID();
    const accountA = randomUUID();
    const accountB = randomUUID();
    const sessionStore = createMemorySessionStore();

    let currentSession: AuthSession = {
      accountId: accountA,
      email: 'alice@example.com',
      provider: 'EMAIL',
      accessToken: 'token-a-1',
      refreshToken: 'refresh-a-1',
      expiresAt: '2026-09-15T12:00:00.000Z',
      emailVerified: true,
    };

    const transport = {
      isConfigured: () => true,
      signUpWithEmail: vi.fn(async (email: string) => ({
        ...currentSession,
        email,
      })),
      signInWithEmail: vi.fn(async (email: string) => ({
        ...currentSession,
        accountId: email.startsWith('bob') ? accountB : accountA,
        email,
      })),
      requestPasswordReset: vi.fn(async () => undefined),
      signInWithOAuth: vi.fn(async (provider: 'APPLE' | 'GOOGLE') => ({
        ...currentSession,
        provider,
      })),
      refreshSession: vi.fn(async () => ({
        ...currentSession,
        accessToken: 'token-a-2',
        expiresAt: '2026-09-15T14:00:00.000Z',
      })),
      signOut: vi.fn(async () => undefined),
    };

    const clock = { value: '2026-09-15T11:00:00.000Z' };
    const auth = new AuthService({
      transport,
      sessionStore,
      localOwnerId,
      checkUnmigratedLocalData: async () => true,
      now: () => clock.value,
    });

    // Starts local-only
    const initial = await auth.initialize();
    expect(initial).toEqual({
      status: 'LOCAL_ONLY',
      activeOwnerId: localOwnerId,
      databaseName: 'gymtrack.db',
      session: null,
      hasUnmigratedLocalData: false,
    });

    // Input validation
    await expect(
      auth.signUpWithEmail('invalid-email', 'StrongPass123!'),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    await expect(
      auth.signUpWithEmail('alice@example.com', 'Sh0rt!'),
    ).rejects.toMatchObject({ code: 'AUTH_WEAK_PASSWORD' });
    await expect(
      auth.signUpWithEmail('alice@example.com', 'strongpass123!'),
    ).rejects.toMatchObject({ code: 'AUTH_WEAK_PASSWORD' });
    await expect(
      auth.signUpWithEmail('alice@example.com', 'StrongPass!'),
    ).rejects.toMatchObject({ code: 'AUTH_WEAK_PASSWORD' });
    await expect(
      auth.signUpWithEmail('alice@example.com', 'StrongPass123'),
    ).rejects.toMatchObject({ code: 'AUTH_WEAK_PASSWORD' });
    await expect(
      auth.signInWithEmail('alice@example.com', ''),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect(transport.signUpWithEmail).not.toHaveBeenCalled();

    // Sign up & verify SecureStore persistence + isolated DB filename
    const authedA = await auth.signUpWithEmail(
      '  ALICE@Example.com ',
      'StrongPass123!',
    );
    expect(authedA.status).toBe('AUTHENTICATED');
    expect(authedA.activeOwnerId).toBe(accountA);
    expect(authedA.databaseName).toBe(`gymtrack-${accountA}.db`);
    expect(authedA.hasUnmigratedLocalData).toBe(true);
    expect(await sessionStore.getItem(AUTH_SESSION_STORAGE_KEY)).not.toBeNull();

    // Re-initialize in a fresh AuthService instance (simulating cold app restart)
    clock.value = '2026-09-15T12:30:00.000Z'; // past expiresAt -> triggers refresh
    const restarted = new AuthService({
      transport,
      sessionStore,
      localOwnerId,
      checkUnmigratedLocalData: async () => true,
      now: () => clock.value,
    });
    const restoredState = await restarted.initialize();
    expect(transport.refreshSession).toHaveBeenCalledWith('refresh-a-1');
    expect(restoredState.status).toBe('AUTHENTICATED');
    expect(restoredState.session?.accessToken).toBe('token-a-2');
    expect(restoredState.databaseName).toBe(`gymtrack-${accountA}.db`);

    // Marking local data migrated updates flag cleanly
    expect(restarted.markLocalDataMigrated().hasUnmigratedLocalData).toBe(
      false,
    );

    // Sign out clears SecureStore and returns to local-only mode
    const signedOut = await restarted.signOut();
    expect(transport.signOut).toHaveBeenCalledWith('token-a-2');
    expect(await sessionStore.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
    expect(signedOut).toEqual({
      status: 'LOCAL_ONLY',
      activeOwnerId: localOwnerId,
      databaseName: 'gymtrack.db',
      session: null,
      hasUnmigratedLocalData: false,
    });

    // Account B signs in and receives a distinct isolated DB name
    const authedB = await restarted.signInWithEmail(
      'bob@example.com',
      'bobpassword123',
    );
    expect(authedB.activeOwnerId).toBe(accountB);
    expect(authedB.databaseName).toBe(`gymtrack-${accountB}.db`);
    expect(authedB.databaseName).not.toBe(authedA.databaseName);
  });

  it('preserves the account through unreadable refreshes until renewal or explicit revocation', async () => {
    const accountId = randomUUID();
    const saved = JSON.stringify({
      accountId,
      email: 'member@example.org',
      provider: 'EMAIL',
      accessToken: 'expired',
      refreshToken: 'original',
      expiresAt: '2026-09-14T10:00:00.000Z',
    });
    const sessionStore = createMemorySessionStore({
      [AUTH_SESSION_STORAGE_KEY]: saved,
    });
    const partial = { access_token: 'next', user: { id: accountId } };
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response('{"access_token":'))
      .mockResolvedValueOnce(makeJsonResponse(200, partial))
      .mockResolvedValueOnce(
        makeJsonResponse(200, { ...partial, refresh_token: 'rotated' }),
      )
      .mockResolvedValueOnce(
        makeJsonResponse(400, { error_code: 'refresh_token_not_found' }),
      );
    const auth = new AuthService({
      localOwnerId: randomUUID(),
      sessionStore,
      transport: createSupabaseAuthTransport({
        url: 'https://auth.example.org',
        anonKey: 'fixture',
        fetchFn,
      }),
      now: () => '2026-09-15T10:00:00.000Z',
    });
    const expired = vi.fn();
    auth.onSessionExpired(expired);
    expect((await auth.initialize()).activeOwnerId).toBe(accountId);
    for (let attempt = 0; attempt < 2; attempt++) {
      await expect(auth.refreshSession()).rejects.toMatchObject({
        code: 'AUTH_UNAVAILABLE',
      });
      expect(auth.getState().session?.refreshToken).toBe('original');
      expect(await sessionStore.getItem(AUTH_SESSION_STORAGE_KEY)).toBe(saved);
    }
    expect(expired).not.toHaveBeenCalled();
    expect((await auth.refreshSession()).session?.refreshToken).toBe('rotated');
    await expect(auth.refreshSession()).rejects.toMatchObject({
      code: 'AUTH_SESSION_EXPIRED',
    });
    expect(expired).toHaveBeenCalledOnce();
    expect(auth.getState().session).toBeNull();
    expect(await sessionStore.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
  });

  it('clears persisted session if expired refresh returns AUTH_SESSION_EXPIRED', async () => {
    const localOwnerId = randomUUID();
    const accountId = randomUUID();
    const sessionStore = createMemorySessionStore({
      [AUTH_SESSION_STORAGE_KEY]: JSON.stringify({
        accountId,
        email: 'expired@example.com',
        provider: 'EMAIL',
        accessToken: 'old-access',
        refreshToken: 'old-refresh',
        expiresAt: '2026-09-14T10:00:00.000Z',
      }),
    });

    const transport = {
      isConfigured: () => true,
      signUpWithEmail: vi.fn(),
      signInWithEmail: vi.fn(),
      requestPasswordReset: vi.fn(),
      signInWithOAuth: vi.fn(),
      refreshSession: vi.fn(async () => {
        throw new DomainError('AUTH_SESSION_EXPIRED');
      }),
      signOut: vi.fn(),
    };

    const auth = new AuthService({
      transport,
      sessionStore,
      localOwnerId,
      now: () => '2026-09-15T10:00:00.000Z',
    });

    const state = await auth.initialize();
    expect(state.status).toBe('LOCAL_ONLY');
    expect(state.databaseName).toBe('gymtrack.db');
    expect(await sessionStore.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
  });

  it('coalesces concurrent refreshSession() calls with a single-flight lock and ignores stale refresh after signOut()', async () => {
    const localOwnerId = randomUUID();
    const accountId = randomUUID();
    const initialSession: AuthSession = {
      accountId,
      email: 'concurrent@example.com',
      provider: 'EMAIL',
      accessToken: 'access-1',
      refreshToken: 'refresh-1',
      expiresAt: '2026-09-15T12:00:00.000Z',
      emailVerified: true,
    };
    const sessionStore = createMemorySessionStore({
      [AUTH_SESSION_STORAGE_KEY]: JSON.stringify(initialSession),
    });

    let resolveRefresh!: (session: AuthSession) => void;
    let refreshCalls = 0;
    const transport = {
      isConfigured: () => true,
      signUpWithEmail: vi.fn(),
      signInWithEmail: vi.fn(),
      requestPasswordReset: vi.fn(),
      signInWithOAuth: vi.fn(),
      refreshSession: vi.fn(
        () =>
          new Promise<AuthSession>((resolve) => {
            refreshCalls += 1;
            resolveRefresh = resolve;
          }),
      ),
      signOut: vi.fn(async () => undefined),
    };

    const auth = new AuthService({
      transport,
      sessionStore,
      localOwnerId,
      now: () => '2026-09-15T11:00:00.000Z',
    });
    await auth.initialize();

    const p1 = auth.refreshSession();
    const p2 = auth.refreshSession();
    expect(refreshCalls).toBe(1);

    resolveRefresh({
      ...initialSession,
      accessToken: 'access-2',
      refreshToken: 'refresh-2',
      expiresAt: '2026-09-15T14:00:00.000Z',
    });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.session?.accessToken).toBe('access-2');
    expect(r2.session?.accessToken).toBe('access-2');
    expect(transport.refreshSession).toHaveBeenCalledTimes(1);

    // Subsequent refresh starts a new flight; signing out mid-flight must not resurrect session
    const p3 = auth.refreshSession();
    expect(transport.refreshSession).toHaveBeenCalledTimes(2);
    await auth.signOut();
    resolveRefresh({
      ...initialSession,
      accessToken: 'access-3',
      refreshToken: 'refresh-3',
      expiresAt: '2026-09-15T16:00:00.000Z',
    });
    await p3;
    expect(auth.getState().status).toBe('LOCAL_ONLY');
    expect(await sessionStore.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
  });

  it('passes WHEN_UNLOCKED_THIS_DEVICE_ONLY and chunks SecureStore values strictly below 2,048 UTF-8 bytes', async () => {
    const rawMap = new Map<string, string>();
    const observedOptions: unknown[] = [];
    const mockMod: ExpoSecureStoreModule = {
      WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
      async getItemAsync(key, options) {
        observedOptions.push(options);
        return rawMap.get(key) ?? null;
      },
      async setItemAsync(key, value, options) {
        observedOptions.push(options);
        expect(utf8ByteLength(value)).toBeLessThan(SECURE_STORE_MAX_BYTES);
        rawMap.set(key, value);
      },
      async deleteItemAsync(key, options) {
        observedOptions.push(options);
        rawMap.delete(key);
      },
    };

    const secureStore = wrapExpoSecureStore(mockMod);
    const largePayload = JSON.stringify({
      accessToken: 'é'.repeat(1600), // > 3,200 UTF-8 bytes
      refreshToken: 'r'.repeat(600),
    });
    expect(utf8ByteLength(largePayload)).toBeGreaterThan(
      SECURE_STORE_MAX_BYTES,
    );

    await secureStore.setItem('gymtrack.test.session', largePayload);
    expect(rawMap.size).toBeGreaterThan(2);
    expect(
      observedOptions.every(
        (opt) =>
          typeof opt === 'object' &&
          opt !== null &&
          (opt as { keychainAccessible?: number }).keychainAccessible === 6,
      ),
    ).toBe(true);
    expect(await secureStore.getItem('gymtrack.test.session')).toBe(
      largePayload,
    );

    // Overwriting with a small value cleans up stale chunks
    await secureStore.setItem('gymtrack.test.session', 'small');
    expect(rawMap.size).toBe(1);
    expect(await secureStore.getItem('gymtrack.test.session')).toBe('small');

    // Deleting a chunked value removes manifest and all chunks
    await secureStore.setItem('gymtrack.test.session', largePayload);
    await secureStore.deleteItem('gymtrack.test.session');
    expect(rawMap.size).toBe(0);
  });

  it('distinguishes user-created local data from bootstrap-seeded default tables', async () => {
    const local = await setup(':memory:');
    try {
      await local.training.createExercise(exerciseInput);
      const seededOnly = await inspectLocalMigrationCandidates(
        local.db,
        local.ownerId,
      );
      expect(seededOnly.tables.exercises).toBe(1);
      expect(hasUserCreatedLocalData(seededOnly)).toBe(false);

      await local.training.start('Real Guest Session');
      const withWorkout = await inspectLocalMigrationCandidates(
        local.db,
        local.ownerId,
      );
      expect(hasUserCreatedLocalData(withWorkout)).toBe(true);
    } finally {
      local.close();
    }
  });
});

describe('Explicit Local-to-Account Migration on Real SQLite v12 (§10, §167)', () => {
  it('refuses unconfirmed migration with MIGRATION_CONFIRMATION_REQUIRED without mutating either DB', async () => {
    const local = await setup(':memory:');
    const targetAccountId = randomUUID();
    const target = await setup(':memory:', targetAccountId);

    try {
      await local.training.createExercise(exerciseInput);

      await expect(
        migrateLocalOwnerToAccount(local.db, target.db, {
          sourceOwnerId: local.ownerId,
          targetAccountId,
          confirmed: false,
        }),
      ).rejects.toMatchObject({ code: 'MIGRATION_CONFIRMATION_REQUIRED' });

      const targetExercises = await target.db.all('SELECT id FROM exercises');
      const targetQueue = await target.db.all(
        'SELECT operation_id FROM sync_queue',
      );
      expect(targetExercises).toHaveLength(0);
      expect(targetQueue).toHaveLength(0);
      expect(
        await hasCompletedMigration(target.db, local.ownerId, targetAccountId),
      ).toBe(false);
    } finally {
      local.close();
      target.close();
    }
  });

  it('migrates training, routines, nutrition, water, health & profile FK-safely with zero cross-owner leakage, idempotent receipts, and untouched localDb', async () => {
    const local = await setup(':memory:');
    const otherOwnerId = randomUUID();
    const targetAccountId = randomUUID();
    const target = await setup(':memory:', targetAccountId);

    try {
      // Seed rich multi-domain data for local.ownerId
      // 1. Profile
      const profile = userProfileInput(local.repo, {
        displayName: 'Local Athlete',
        onboardingCompleted: true,
        onboardingStep: 6,
        completedAt: '2026-09-05T12:00:00.000Z',
      });
      await local.db.transaction((tx) =>
        local.repo.save('user_profiles', profile, tx),
      );

      // 2. Training: exercises, folder, routine + exercise + set, workout + exercises + sets (incl. 1 deleted set)
      const ex1 = await local.training.createExercise(exerciseInput);
      const ex2 = await local.training.createExercise({
        ...exerciseInput,
        name: 'Incline DB Press',
      });
      const folder = await local.routineFolders.create('Push / Pull');
      const routine = await local.routines.create('Push Day', folder.id);
      const routineEx = await local.routines.addExercise(routine.id, ex1.id);
      const routineState = await local.routines.detail(routine.id);
      expect(routineState.exercises).toHaveLength(1);
      expect(routineState.exercises[0]!.sets.length).toBeGreaterThanOrEqual(1);
      expect(routineEx.id).toBeTruthy();

      const workout = await local.training.start('Morning Push');
      await local.training.addExercise(workout.id, ex1.id);
      await local.training.addExercise(workout.id, ex2.id);
      const trainingState = await local.training.state();
      const firstSet = trainingState.sets[0]!;
      const secondSet = trainingState.sets[1]!;
      await local.training.updateSet(firstSet.id, { weightKg: 80, reps: 8 });
      await local.training.completeSet(firstSet.id, true);
      // Soft-delete second set to verify tombstones survive FK-safe migration while excluded from candidate count
      await local.training.deleteSet(secondSet.id);
      await local.training.finish(workout.id);

      // 3. Nutrition: meal slot, user food, diary entry, nutrition goal
      const slot = mealSlotInput(local.repo, {
        key: 'LUNCH',
        label: 'Lunch',
        position: 1,
      });
      const customFood = userFoodInput(local.repo, { name: 'Local Oats' });
      const goal = nutritionGoalInput(local.repo, { targetCalories: 2500 });
      await local.db.transaction(async (tx) => {
        await local.repo.save('meal_slots', slot, tx);
        await local.repo.save('user_foods', customFood, tx);
        await local.repo.save('nutrition_goals', goal, tx);
      });
      const diaryEntry = await local.nutrition.quickAdd({
        diaryDate: '2026-09-05',
        meal: 'LUNCH',
        name: 'Local Oats',
        nutrients: {
          energy_kcal: { value: 389, unit: 'kcal' },
          protein: { value: 17, unit: 'g' },
          carbohydrates: { value: 66, unit: 'g' },
          fat: { value: 7, unit: 'g' },
        },
      });

      // 4. Health: water, weight, measurement type + entry, activity, steps, fasting plan + log
      const water = waterLogInput(local.repo, { amountMl: 500 });
      const weight = weightEntryInput(local.repo, { weightKg: 77.2 });
      const mType = measurementTypeInput(local.repo, {
        key: 'CHEST',
        label: 'Chest',
      });
      const mEntry = measurementEntryInput(local.repo, mType.id, {
        valueCanonical: 102,
      });
      const activity = activityEntryInput(local.repo, {
        label: 'Zone 2 Cycling',
      });
      const steps = stepEntryInput(local.repo, { steps: 9200 });
      const fastingPlan = fastingPlanInput(local.repo);
      const fastingLog = fastingLogInput(local.repo, {
        planId: fastingPlan.id,
        status: 'COMPLETED',
        endedAt: '2026-09-06T04:00:00.000Z',
      });
      await local.db.transaction(async (tx) => {
        await local.repo.save('water_logs', water, tx);
        await local.repo.save('weight_entries', weight, tx);
        await local.repo.save('measurement_types', mType, tx);
        await local.repo.save('measurement_entries', mEntry, tx);
        await local.repo.save('activity_entries', activity, tx);
        await local.repo.save('step_entries', steps, tx);
        await local.repo.save('fasting_plans', fastingPlan, tx);
        await local.repo.save('fasting_logs', fastingLog, tx);
      });

      // 5. Foreign owner row in localDb — MUST NEVER leak into targetDb
      const foreignExId = randomUUID();
      const foreignPayload = JSON.stringify({
        id: foreignExId,
        ownerId: otherOwnerId,
        revision: 1,
        createdAt: '2026-09-05T12:00:00.000Z',
        updatedAt: '2026-09-05T12:00:00.000Z',
        ...exerciseInput,
        name: 'Other Owner Secret Lift',
      });
      await local.db.run(
        'INSERT INTO exercises(id, owner_id, revision, payload, updated_at) VALUES (?,?,?,?,?)',
        [
          foreignExId,
          otherOwnerId,
          1,
          foreignPayload,
          '2026-09-05T12:00:00.000Z',
        ],
      );

      // Inspect candidates (non-deleted only, owner-scoped)
      const candidates = await inspectLocalMigrationCandidates(
        local.db,
        local.ownerId,
      );
      expect(candidates.tables.exercises).toBe(2); // excludes foreignExId!
      expect(candidates.tables.workout_sets).toBe(1); // excludes soft-deleted secondSet!
      expect(candidates.tables.user_profiles).toBe(1);
      expect(candidates.tables.food_diary_entries).toBe(1);
      expect(candidates.tables.water_logs).toBe(1);
      expect(candidates.domains.profile).toBe(1);
      expect(candidates.domains.training).toBeGreaterThanOrEqual(8);
      expect(candidates.domains.nutrition).toBe(4);
      expect(candidates.domains.health).toBe(8);
      expect(candidates.totalEntities).toBe(
        candidates.domains.profile +
          candidates.domains.training +
          candidates.domains.nutrition +
          candidates.domains.health,
      );

      // Snapshot localDb counts before migration
      const localExerciseBefore = await local.db.first<{
        owner_id: string;
        revision: number;
      }>('SELECT owner_id, revision FROM exercises WHERE id = ?', [ex1.id]);

      // Execute confirmed atomic migration
      const migratedAt = '2026-09-15T15:00:00.000Z';
      const summary = await migrateLocalOwnerToAccount(local.db, target.db, {
        sourceOwnerId: local.ownerId,
        targetAccountId,
        confirmed: true,
        now: () => migratedAt,
        requestId: 'mig-req-001',
      });

      // Summary assertions (includes soft-deleted workout_set tombstone, so total = candidates + 1)
      expect(summary.sourceOwnerId).toBe(local.ownerId);
      expect(summary.targetAccountId).toBe(targetAccountId);
      expect(summary.migratedAt).toBe(migratedAt);
      expect(summary.receiptKey).toBe(
        migrationReceiptKey(local.ownerId, targetAccountId),
      );
      expect(summary.totalEntitiesMigrated).toBe(candidates.totalEntities + 1);
      expect(summary.outboxOpsEnqueued).toBe(summary.totalEntitiesMigrated);
      expect(summary.tablesCopied.workouts).toBe(1);
      expect(summary.tablesCopied.workout_sets).toBe(2);
      expect(summary.tablesCopied.food_diary_entries).toBe(1);
      expect(summary.tablesCopied.water_logs).toBe(1);
      expect(summary.tablesCopied.user_profiles).toBe(1);

      // Verify targetDb rows have rewritten owner_id + payload.ownerId + revision=1 + original UUIDs
      const migratedWorkout = await target.db.first<{
        id: string;
        owner_id: string;
        revision: number;
        payload: string;
        updated_at: string;
      }>('SELECT * FROM workouts WHERE id = ?', [workout.id]);
      expect(migratedWorkout).not.toBeNull();
      expect(migratedWorkout!.owner_id).toBe(targetAccountId);
      expect(migratedWorkout!.revision).toBe(1);
      expect(migratedWorkout!.updated_at).toBe(migratedAt);
      const parsedWorkout = JSON.parse(migratedWorkout!.payload) as {
        id: string;
        ownerId: string;
        revision: number;
      };
      expect(parsedWorkout.id).toBe(workout.id);
      expect(parsedWorkout.ownerId).toBe(targetAccountId);
      expect(parsedWorkout.revision).toBe(1);

      // Verify diary entry & profile & water migrated cleanly
      const migratedDiary = await target.db.first<{ owner_id: string }>(
        'SELECT owner_id FROM food_diary_entries WHERE id = ?',
        [diaryEntry.id],
      );
      expect(migratedDiary?.owner_id).toBe(targetAccountId);

      // Verify zero cross-owner leakage
      const leaked = await target.db.first<{ id: string }>(
        'SELECT id FROM exercises WHERE id = ?',
        [foreignExId],
      );
      expect(leaked).toBeNull();
      for (const table of SYNCABLE_ENTITY_ORDER) {
        const wrongOwner = await target.db.first<{ count: number }>(
          `SELECT COUNT(*) AS count FROM ${table} WHERE owner_id != ?`,
          [targetAccountId],
        );
        expect(wrongOwner?.count).toBe(0);
      }

      // Verify outbox operations enqueued in targetDb in FK-safe order with base_revision = 0
      const queuedOps = await target.db.all<{
        owner_id: string;
        entity_type: string;
        entity_id: string;
        operation: string;
        base_revision: number;
        status: string;
      }>('SELECT * FROM sync_queue ORDER BY rowid ASC');
      expect(queuedOps).toHaveLength(summary.outboxOpsEnqueued);
      for (const op of queuedOps) {
        expect(op.owner_id).toBe(targetAccountId);
        expect(op.operation).toBe('UPSERT');
        expect(op.base_revision).toBe(0);
        expect(op.status).toBe('PENDING');
      }

      // Verify localDb remained completely untouched
      const localExerciseAfter = await local.db.first<{
        owner_id: string;
        revision: number;
      }>('SELECT owner_id, revision FROM exercises WHERE id = ?', [ex1.id]);
      expect(localExerciseAfter).toEqual(localExerciseBefore);
      expect(localExerciseAfter?.owner_id).toBe(local.ownerId);

      // Verify receipt & idempotent replay vs duplicate guard
      expect(
        await hasCompletedMigration(target.db, local.ownerId, targetAccountId),
      ).toBe(true);
      const receipt = await getMigrationReceipt(
        target.db,
        local.ownerId,
        targetAccountId,
      );
      expect(receipt?.summary).toEqual(summary);
      expect(receipt?.requestId).toBe('mig-req-001');

      const replayed = await migrateLocalOwnerToAccount(local.db, target.db, {
        sourceOwnerId: local.ownerId,
        targetAccountId,
        confirmed: true,
        requestId: 'mig-req-001',
      });
      expect(replayed).toEqual(summary);
      const queueAfterReplay = await target.db.all(
        'SELECT operation_id FROM sync_queue',
      );
      expect(queueAfterReplay).toHaveLength(summary.outboxOpsEnqueued);

      await expect(
        migrateLocalOwnerToAccount(local.db, target.db, {
          sourceOwnerId: local.ownerId,
          targetAccountId,
          confirmed: true,
          requestId: 'different-request',
        }),
      ).rejects.toMatchObject({ code: 'MIGRATION_ALREADY_COMPLETED' });

      await expect(
        migrateLocalOwnerToAccount(local.db, target.db, {
          sourceOwnerId: local.ownerId,
          targetAccountId,
          confirmed: true,
        }),
      ).rejects.toMatchObject({ code: 'MIGRATION_ALREADY_COMPLETED' });
    } finally {
      local.close();
      target.close();
    }
  });

  it('rolls back atomically on error without partial writes or receipt in targetDb', async () => {
    const local = await setup(':memory:');
    const targetAccountId = randomUUID();
    const target = await setup(':memory:', targetAccountId);

    try {
      const exercise = await local.training.createExercise(exerciseInput);
      const workout = await local.training.start('Session to fail');
      await local.training.addExercise(workout.id, exercise.id);
      await local.training.finish(workout.id);

      // Pre-insert a conflicting water_logs row with the exact same ID in targetDb
      // so migration writes exercises/workouts first and then hits PRIMARY KEY collision
      // on water_logs, proving full transaction rollback!
      const collidingWater = waterLogInput(local.repo, { amountMl: 300 });
      await local.db.transaction((tx) =>
        local.repo.save('water_logs', collidingWater, tx),
      );
      await target.db.run(
        'INSERT INTO water_logs(id, owner_id, revision, payload, updated_at) VALUES (?,?,?,?,?)',
        [
          collidingWater.id,
          targetAccountId,
          1,
          JSON.stringify({ ...collidingWater, ownerId: targetAccountId }),
          collidingWater.updatedAt,
        ],
      );

      await expect(
        migrateLocalOwnerToAccount(local.db, target.db, {
          sourceOwnerId: local.ownerId,
          targetAccountId,
          confirmed: true,
        }),
      ).rejects.toThrow();

      // Exercises, workouts, sync_queue, and receipt must ALL be rolled back
      expect(await target.db.all('SELECT id FROM exercises')).toHaveLength(0);
      expect(await target.db.all('SELECT id FROM workouts')).toHaveLength(0);
      expect(
        await target.db.all('SELECT operation_id FROM sync_queue'),
      ).toHaveLength(0);
      expect(
        await hasCompletedMigration(target.db, local.ownerId, targetAccountId),
      ).toBe(false);

      // localDb remains completely untouched
      expect(await local.db.all('SELECT id FROM exercises')).toHaveLength(1);
      expect(await local.db.all('SELECT id FROM workouts')).toHaveLength(1);
    } finally {
      local.close();
      target.close();
    }
  });

  it('persists isolated account DB and migration receipt across real disk close & reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-auth-mig-'));
    tempDirs.push(dir);
    const localOwnerId = randomUUID();
    const accountId = randomUUID();
    const localPath = join(dir, LOCAL_DATABASE_NAME);
    const targetPath = join(dir, databaseNameForAccount(accountId));

    const local1 = await setup(localPath, localOwnerId);
    const target1 = await setup(targetPath, accountId);

    let exerciseId: string;
    let workoutId: string;
    try {
      const ex = await local1.training.createExercise(exerciseInput);
      exerciseId = ex.id;
      const w = await local1.training.start('Disk Persisted Workout');
      workoutId = w.id;
      await local1.training.addExercise(w.id, ex.id);
      await local1.training.finish(w.id);

      const summary = await migrateLocalOwnerToAccount(local1.db, target1.db, {
        sourceOwnerId: localOwnerId,
        targetAccountId: accountId,
        confirmed: true,
        requestId: 'disk-req-1',
      });
      expect(summary.totalEntitiesMigrated).toBeGreaterThanOrEqual(4);
    } finally {
      local1.close();
      target1.close();
    }

    // Reopen both files from disk
    const local2 = await setup(localPath, localOwnerId);
    const target2 = await setup(targetPath, accountId);
    try {
      const localEx = await local2.db.first<{ owner_id: string }>(
        'SELECT owner_id FROM exercises WHERE id = ?',
        [exerciseId],
      );
      expect(localEx?.owner_id).toBe(localOwnerId);

      const targetWorkout = await target2.db.first<{
        owner_id: string;
        revision: number;
      }>('SELECT owner_id, revision FROM workouts WHERE id = ?', [workoutId]);
      expect(targetWorkout).toEqual({ owner_id: accountId, revision: 1 });

      const targetQueue = await target2.db.all<{ status: string }>(
        'SELECT status FROM sync_queue WHERE owner_id = ?',
        [accountId],
      );
      expect(targetQueue.length).toBeGreaterThanOrEqual(4);
      expect(
        await hasCompletedMigration(target2.db, localOwnerId, accountId),
      ).toBe(true);
    } finally {
      local2.close();
      target2.close();
    }
  });
});

describe('P1-19: Device Account Local Recovery, Migration & OAuth Provider Availability', () => {
  it('supports local recovery code generation & single-use password reset plus local reset challenge without losing accountId', async () => {
    const store = createMemorySessionStore();
    const device = createDeviceAuthTransport(store);
    const email = 'lucas@local.example';

    const created = await device.signUpWithEmail(email, 'InitialPass123!');
    expect(await listDeviceAccountIds(store)).toEqual([created.accountId]);

    // 1. Generate local recovery code and reset forgotten password offline
    const { code } = await device.generateLocalRecoveryCode(created);
    expect(code).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){5}$/);

    // Wrong recovery code is rejected
    await expect(
      device.resetPasswordWithRecoveryCode(
        email,
        'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF',
        'NewSecretPass123!',
      ),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });

    const recovered = await device.resetPasswordWithRecoveryCode(
      email,
      code,
      'NewSecretPass123!',
    );
    expect(recovered.accountId).toBe(created.accountId);

    // Single-use recovery code cannot be replayed
    await expect(
      device.resetPasswordWithRecoveryCode(email, code, 'AnotherPass123!'),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });

    // Old password fails, new password succeeds and preserves same DB identity
    await expect(
      device.signInWithEmail(email, 'InitialPass123!'),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    const signedIn = await device.signInWithEmail(email, 'NewSecretPass123!');
    expect(signedIn.accountId).toBe(created.accountId);

    // 2. Interactive local reset challenge (for users who never saved a recovery code)
    const { challengeCode } = await device.issueLocalResetChallenge(email);
    expect(challengeCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    await expect(
      device.confirmLocalResetChallenge(email, 'ZZZZ-ZZZZ', 'ThirdPass123!'),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });

    const resetSession = await device.confirmLocalResetChallenge(
      email,
      challengeCode,
      'ThirdPass123!',
    );
    expect(resetSession.accountId).toBe(created.accountId);
    const activeAfterReset = await device.signInWithEmail(
      email,
      'ThirdPass123!',
    );
    expect(activeAfterReset.accountId).toBe(created.accountId);

    // Deleting account removes it from the tracked device accounts index
    await device.deleteAccount!(activeAfterReset);
    expect(await listDeviceAccountIds(store)).toEqual([]);
  });

  it('migrates a device-only bcryptjs account database (gymtrack-<deviceAccountId>.db) into a Cloud Supabase account DB', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-device-cloud-'));
    tempDirs.push(dir);
    const deviceAccountId = randomUUID();
    const cloudAccountId = randomUUID();
    const deviceDbPath = join(dir, databaseNameForAccount(deviceAccountId));
    const cloudDbPath = join(dir, databaseNameForAccount(cloudAccountId));

    const deviceDb = await setup(deviceDbPath, deviceAccountId);
    const cloudDb = await setup(cloudDbPath, cloudAccountId);
    try {
      const workout = await deviceDb.training.start('Device Account Leg Day');
      await deviceDb.training.finish(workout.id);
      await deviceDb.nutrition.quickAdd({
        diaryDate: '2026-09-05',
        meal: 'DINNER',
        name: 'Salmon Bowl',
        nutrients: {
          energy_kcal: { value: 650, unit: 'kcal' },
          protein: { value: 42, unit: 'g' },
          carbohydrates: { value: 55, unit: 'g' },
          fat: { value: 24, unit: 'g' },
        },
      });

      const candidates = await inspectLocalMigrationCandidates(
        deviceDb.db,
        deviceAccountId,
      );
      expect(hasUserCreatedLocalData(candidates)).toBe(true);

      const summary = await migrateLocalOwnerToAccount(
        deviceDb.db,
        cloudDb.db,
        {
          sourceOwnerId: deviceAccountId,
          targetAccountId: cloudAccountId,
          confirmed: true,
        },
      );
      expect(summary.totalEntitiesMigrated).toBeGreaterThanOrEqual(2);
      expect(
        await hasCompletedMigration(
          cloudDb.db,
          deviceAccountId,
          cloudAccountId,
        ),
      ).toBe(true);

      const migratedWorkout = await cloudDb.repo.get('workouts', workout.id);
      expect(migratedWorkout.ownerId).toBe(cloudAccountId);
      expect(migratedWorkout.title).toBe('Device Account Leg Day');
    } finally {
      deviceDb.close();
      cloudDb.close();
    }
  });

  it('reports native OAuth provider availability honestly and uses oauthIdTokenProvider when wired', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      makeJsonResponse(200, {
        access_token: 'acc-google',
        refresh_token: 'ref-google',
        expires_in: 3600,
        user: {
          id: randomUUID(),
          email: 'google@example.com',
          app_metadata: { provider: 'google' },
        },
      }),
    );

    const withoutOAuth = createSupabaseAuthTransport({
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      fetchFn: fetchMock,
    });
    expect(withoutOAuth.getAvailableOAuthProviders?.()).toEqual([]);
    expect(withoutOAuth.isOAuthProviderAvailable?.('APPLE')).toBe(false);
    expect(withoutOAuth.isOAuthProviderAvailable?.('GOOGLE')).toBe(false);

    const withGoogleOnly = createSupabaseAuthTransport({
      url: 'https://demo.supabase.co',
      anonKey: 'anon-key',
      fetchFn: fetchMock,
      oauthIdTokenProvider: {
        isProviderAvailable: (p) => p === 'GOOGLE',
        getIdToken: async () => 'native-google-id-token',
      },
    });
    expect(withGoogleOnly.getAvailableOAuthProviders?.()).toEqual(['GOOGLE']);
    expect(withGoogleOnly.isOAuthProviderAvailable?.('GOOGLE')).toBe(true);
    expect(withGoogleOnly.isOAuthProviderAvailable?.('APPLE')).toBe(false);

    const session = await withGoogleOnly.signInWithOAuth('GOOGLE');
    expect(session.provider).toBe('GOOGLE');
    expect(session.accessToken).toBe('acc-google');
  });
});
