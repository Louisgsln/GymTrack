import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { SettingsService } from '../src/services/settings';
import { redirectSystemPath } from '../app/+native-intent';
import {
  sendRecovery,
  finishRecovery,
} from '../src/features/auth/passwordRecovery';
import { createDeviceAuthTransport } from '../src/providers/deviceAuth';
import { AuthService } from '../src/services/auth';
import { setup } from './helpers/database';

const mock = vi.hoisted(() => ({
  store: new Map<string, string>(),
  send: vi.fn(),
  exchange: vi.fn(),
  update: vi.fn(),
}));
vi.mock('expo-crypto', () => ({
  CryptoEncoding: { BASE64: 'base64', HEX: 'hex' },
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  randomUUID: () => randomUUID(),
  getRandomBytesAsync: async (n: number) => randomBytes(n),
  digestStringAsync: async (
    _: string,
    s: string,
    opts?: { encoding?: string },
  ) =>
    createHash('sha256')
      .update(s)
      .digest(opts?.encoding === 'base64' ? 'base64' : 'hex'),
}));
vi.mock('../src/providers/supabaseAuth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/providers/supabaseAuth')>()),
  createExpoSecureSessionStore: () => ({
    getItem: async (k: string) => mock.store.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      mock.store.set(k, v);
    },
    deleteItem: async (k: string) => {
      mock.store.delete(k);
    },
  }),
  createSupabaseAuthTransport: () => ({
    requestPasswordReset: mock.send,
    exchangeRecoveryCode: mock.exchange,
    updatePassword: mock.update,
  }),
}));
afterEach(() => {
  mock.store.clear();
  vi.resetAllMocks();
});
it('keeps upgraded installations in their diary and persists the welcome choice for new guests', async () => {
  const app = await setup();
  try {
    const settings = new SettingsService(app.db);
    expect(await settings.shouldShowWelcome()).toBe(false);
    await app.db.run(
      "INSERT INTO local_settings(key,value) VALUES ('entry_choice','new')",
    );
    expect(await settings.shouldShowWelcome()).toBe(true);
    await settings.finishWelcome();
    await settings.finishWelcome();
    expect(await new SettingsService(app.db).shouldShowWelcome()).toBe(false);

    // Legacy preferences JSON without hapticsEnabled defaults to true
    await app.db.run(
      "INSERT INTO local_settings(key,value) VALUES ('preferences',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",
      [
        JSON.stringify({
          locale: 'fr',
          theme: 'light',
          weightUnit: 'kg',
          effort: 'RPE',
        }),
      ],
    );
    expect((await settings.load())?.hapticsEnabled).toBe(true);

    // Persisting hapticsEnabled=false round-trips cleanly
    await settings.save({
      locale: 'en',
      theme: 'dark',
      weightUnit: 'lb',
      effort: 'RIR',
      hapticsEnabled: false,
    });
    expect(await settings.load()).toEqual({
      locale: 'en',
      theme: 'dark',
      weightUnit: 'lb',
      effort: 'RIR',
      hapticsEnabled: false,
    });
  } finally {
    app.close();
  }
});
it('routes confirmation and PKCE recovery links without forwarding unrelated credentials', () => {
  expect(
    redirectSystemPath({
      initial: true,
      path: 'gymtrack://account/login#access_token=discard',
    }),
  ).toBe('/account/login');
  expect(
    redirectSystemPath({
      initial: false,
      path: 'gymtrack://account/recovery?code=a%2Bb&unused=discard',
    }),
  ).toBe('/account/recovery?code=a%2Bb');
});
it('preserves the previous email link when sending a replacement fails', async () => {
  await sendRecovery('member@example.com');
  const records = [...mock.store.entries()];
  mock.send.mockRejectedValueOnce(new Error('offline'));
  await expect(sendRecovery('member@example.com')).rejects.toThrow('offline');
  expect([...mock.store.entries()]).toEqual(records);
  mock.store.set(records[0]![0], '{');
  await expect(
    finishRecovery('email-code', 'example-pass-123'),
  ).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
  expect(mock.exchange).not.toHaveBeenCalled();
});
it('binds a recovery exchange to the address and retries a password update without consuming a second code', async () => {
  const email = 'person@example.com';
  await sendRecovery(email);
  const record = JSON.parse([...mock.store.values()][0]!);
  expect(mock.send).toHaveBeenCalledWith(
    email,
    createHash('sha256').update(record.verifier).digest('base64url'),
  );
  const session = {
    accountId: randomUUID(),
    email,
    provider: 'EMAIL',
    emailVerified: true,
    accessToken: 'local-fixture',
    refreshToken: null,
    expiresAt: new Date(Date.now() + 3600000).toISOString(),
  };
  mock.exchange
    .mockResolvedValueOnce({ ...session, email: 'another@example.com' })
    .mockResolvedValueOnce(session);
  await expect(
    finishRecovery('other-code', 'sample-here-123'),
  ).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
  expect(mock.update).not.toHaveBeenCalled();
  mock.update
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(undefined);
  await expect(finishRecovery('own-code', 'sample-here-123')).rejects.toThrow(
    'offline',
  );
  await finishRecovery('own-code', 'sample-here-123');
  expect(mock.exchange).toHaveBeenCalledTimes(2);
  expect(mock.store.size).toBe(0);
  await expect(
    finishRecovery('own-code', 'sample-here-123'),
  ).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
});

it('allows local device-only account registration and sign-in even when cloud auth is configured (P3-04)', async () => {
  const store = {
    getItem: async (k: string) => mock.store.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      mock.store.set(k, v);
    },
    deleteItem: async (k: string) => {
      mock.store.delete(k);
    },
  };
  const cloudSignUp = vi.fn();
  const cloudSignIn = vi.fn();
  const cloudTransport = {
    isConfigured: () => true,
    signUpWithEmail: cloudSignUp,
    signInWithEmail: cloudSignIn,
    signInWithOAuth: vi.fn(),
    refreshSession: vi.fn(),
    signOut: vi.fn(),
    requestPasswordReset: vi.fn(),
  };
  const deviceTransport = createDeviceAuthTransport(store);
  const auth = new AuthService({
    localOwnerId: randomUUID(),
    transport: cloudTransport,
    deviceSignIn: deviceTransport,
    sessionStore: store,
  });

  await deviceTransport.signUpWithEmail(
    'offline@example.com',
    'local-pass-123',
  );
  const state = await auth.signInWithEmail(
    'offline@example.com',
    'local-pass-123',
    true,
  );
  expect(state.status).toBe('AUTHENTICATED');
  expect(state.session?.email).toBe('offline@example.com');
  expect(state.session?.accessToken.startsWith('device:')).toBe(true);
  expect(cloudSignUp).not.toHaveBeenCalled();
  expect(cloudSignIn).not.toHaveBeenCalled();
});
