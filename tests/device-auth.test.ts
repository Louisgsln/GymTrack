import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  createDeviceAuthTransport,
  isDeviceSession,
} from '../src/providers/deviceAuth';
import {
  createMemorySessionStore,
  createSupabaseAuthTransport,
} from '../src/providers/supabaseAuth';
import { AuthService, AUTH_SESSION_STORAGE_KEY } from '../src/services/auth';

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, value: string) =>
    createHash(algorithm).update(value).digest('hex'),
  getRandomBytesAsync: async (size: number) => randomBytes(size),
  randomUUID,
}));

function setup() {
  const store = createMemorySessionStore();
  const writes = vi.spyOn(store, 'setItem');
  const open = (now = Date.now()) =>
    new AuthService({
      transport: createDeviceAuthTransport(store),
      sessionStore: store,
      localOwnerId: randomUUID(),
      now: () => new Date(now).toISOString(),
    });
  return { open, store, writes };
}

const email = 'alex@example.org';
const password = 'Ete!'.repeat(20) + '1';

describe('device-only accounts', () => {
  it('restores a registered account across restarts, renews locally and signs back into the same database', async () => {
    const { open, store, writes } = setup();
    const created = await open().signUpWithEmail(
      '  Alex@Example.org ',
      password,
    );
    expect(created.session?.email).toBe(email);
    expect(created.session?.emailVerified).toBe(false);
    expect(isDeviceSession(created.session)).toBe(true);
    expect(created.databaseName).toBe(`gymtrack-${created.activeOwnerId}.db`);
    const [key, record] = writes.mock.calls[0]!;
    expect(key).not.toContain(email);
    expect(record).not.toContain(password);
    expect(JSON.parse(record).verifier).toMatch(/^\$2b\$10\$/);
    expect((await open().initialize()).session).toEqual(created.session);
    const restored = open(Date.now() + 2 * 86_400_000);
    expect((await restored.initialize()).databaseName).toBe(
      created.databaseName,
    );
    await restored.signOut();
    expect(await store.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
    expect((await open().initialize()).session).toBeNull();
    expect(await store.getItem(key)).not.toContain(email);
    await expect(
      createDeviceAuthTransport(store).refreshSession(
        created.session!.refreshToken!,
      ),
    ).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });

    await expect(
      open().signUpWithEmail(email, 'NewSecret1!'),
    ).rejects.toMatchObject({ code: 'AUTH_EMAIL_IN_USE' });
    await expect(
      open().signInWithEmail(email, password.slice(0, -1) + '2'),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect(await store.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
    const next = await open().signInWithEmail(email, password);
    expect(next.databaseName).toBe(created.databaseName);
    expect(next.session?.accessToken).not.toBe(created.session?.accessToken);
  });

  it('isolates users and permanently removes only the requested account credentials', async () => {
    const { open, store } = setup();
    const auth = open();
    const first = await auth.signUpWithEmail(email, password);
    await auth.signOut();
    const second = await auth.signUpWithEmail('other@example.org', password);
    expect(second.databaseName).not.toBe(first.databaseName);
    await expect(
      auth.deleteRemoteAccount(first.activeOwnerId),
    ).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
    const transport = createDeviceAuthTransport(store);
    await expect(
      transport.deleteAccount!({
        ...second.session!,
        accountId: first.activeOwnerId,
      }),
    ).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
    await auth.deleteRemoteAccount(second.activeOwnerId);
    await auth.signOut();
    await expect(
      open().signInWithEmail('other@example.org', password),
    ).rejects.toMatchObject({ code: 'AUTH_INVALID_CREDENTIALS' });
    expect((await open().signInWithEmail(email, password)).databaseName).toBe(
      first.databaseName,
    );
    const recreated = await open().signUpWithEmail(
      'other@example.org',
      password,
    );
    expect(recreated.databaseName).not.toBe(second.databaseName);
  });

  it('declines cloud credentials and recovery, preserving unreadable accounts', async () => {
    const { store } = setup();
    const transport = createDeviceAuthTransport(store);
    expect(isDeviceSession(null)).toBe(false);
    await expect(
      transport.refreshSession('remote-token'),
    ).rejects.toMatchObject({ code: 'CONFIG_REQUIRED' });
    await expect(transport.requestPasswordReset(email)).rejects.toMatchObject({
      code: 'CONFIG_REQUIRED',
    });
    await expect(transport.signInWithOAuth('GOOGLE')).rejects.toMatchObject({
      code: 'AUTH_PROVIDER_UNSUPPORTED',
    });
    vi.spyOn(store, 'getItem').mockResolvedValue('invalid');
    await expect(
      transport.signUpWithEmail(email, password),
    ).rejects.toMatchObject({ code: 'AUTH_UNAVAILABLE' });
    expect(store.setItem).not.toHaveBeenCalled();
  });

  it('does not reopen a deleted device account after an interrupted sign-out', async () => {
    const { open } = setup();
    const auth = open();
    const state = await auth.signUpWithEmail(email, password);
    await auth.deleteRemoteAccount(state.activeOwnerId);
    expect((await open().initialize()).session).toBeNull();
  });

  it('keeps a device session on its own transport if cloud settings are later supplied', async () => {
    const { open, store } = setup();
    const original = await open().signUpWithEmail(email, password);
    const fetchFn = vi.fn<typeof fetch>();
    const cloud = createSupabaseAuthTransport({
      url: 'https://auth.example.org',
      anonKey: 'fixture',
      fetchFn,
    });
    const device = createDeviceAuthTransport(store);
    const restarted = new AuthService({
      localOwnerId: randomUUID(),
      transport: cloud,
      sessionTransport: (session) =>
        isDeviceSession(session) ? device : cloud,
      sessionStore: store,
      now: () => new Date(Date.now() + 2 * 86_400_000).toISOString(),
    });
    expect((await restarted.initialize()).activeOwnerId).toBe(
      original.activeOwnerId,
    );
    await restarted.refreshSession();
    await restarted.signOut();
    expect(fetchFn).not.toHaveBeenCalled();
    expect((await open().initialize()).session).toBeNull();
    await expect(
      device.refreshSession(original.session!.refreshToken!),
    ).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
  });
});
