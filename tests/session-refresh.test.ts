import { randomUUID } from 'node:crypto';
import type { AppStateStatus } from 'react-native';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchSessionRefresh } from '../src/providers/sessionRefresh';
import { createMemorySessionStore } from '../src/providers/supabaseAuth';
import { AUTH_SESSION_STORAGE_KEY, AuthService } from '../src/services/auth';
import type { AuthSession } from '../src/types/authSync';
import { DomainError } from '../src/utils/errors';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup(lifetime = 120_000) {
  const session: AuthSession = {
    email: 'alex@example.org',
    accountId: randomUUID(),
    provider: 'EMAIL',
    accessToken: 'access',
    refreshToken: 'refresh',
    expiresAt: new Date(Date.now() + lifetime).toISOString(),
  };
  const store = createMemorySessionStore({
    [AUTH_SESSION_STORAGE_KEY]: JSON.stringify(session),
  });
  const refresh = vi.fn(
    async (_token: string) =>
      ({
        ...session,
        accessToken: 'next',
        refreshToken: 'rotated',
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }) as AuthSession,
  );
  const auth = new AuthService({
    localOwnerId: randomUUID(),
    sessionStore: store,
    transport: {
      isConfigured: () => true,
      refreshSession: refresh,
      signUpWithEmail: vi.fn(),
      signInWithEmail: vi.fn(),
      signInWithOAuth: vi.fn(),
      requestPasswordReset: vi.fn(),
      signOut: vi.fn(),
    },
  });
  await auth.initialize();
  let handler: ((state: AppStateStatus) => void) | undefined;
  const app = {
    currentState: 'active',
    addEventListener: vi.fn(
      (_event: 'change', callback: (state: AppStateStatus) => void) => {
        handler = callback;
        return {
          remove: () => {
            handler = undefined;
          },
        };
      },
    ),
    update(state: AppStateStatus) {
      handler?.(state);
    },
  };
  const account = {
    auth,
    ownerId: session.accountId,
    isCloudConfigured: () => true,
  };
  return { app, account, refresh, auth, session, store };
}

it('refreshes before expiry in the foreground and reuses a token already rotated by sync', async () => {
  const { account, app, refresh, store, auth } = await setup();
  const stop = watchSessionRefresh(account, app);
  await vi.advanceTimersByTimeAsync(59_999);
  expect(refresh).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(refresh).toHaveBeenCalledWith('refresh');
  expect(
    JSON.parse((await store.getItem(AUTH_SESSION_STORAGE_KEY))!).refreshToken,
  ).toBe('rotated');
  await vi.advanceTimersByTimeAsync(1_000_000);
  await auth.refreshSession();
  expect(refresh).toHaveBeenLastCalledWith('rotated');
  await vi.advanceTimersByTimeAsync(2_540_000);
  expect(refresh).toHaveBeenCalledTimes(2);
  stop?.();
  expect(vi.getTimerCount()).toBe(0);
});

it('suspends in the background, coalesces overlapping refreshes and retries after a connection loss', async () => {
  const { account, app, refresh, auth, session, store } = await setup();
  refresh.mockRejectedValueOnce(new DomainError('AUTH_UNAVAILABLE'));
  const stop = watchSessionRefresh(account, app);
  app.update('background');
  await vi.advanceTimersByTimeAsync(200_000);
  expect(refresh).not.toHaveBeenCalled();
  app.update('active');
  app.update('inactive');
  app.update('active');
  await expect(auth.refreshSession()).rejects.toMatchObject({
    code: 'AUTH_UNAVAILABLE',
  });
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(auth.getState().session).toEqual(session);
  expect(JSON.parse((await store.getItem(AUTH_SESSION_STORAGE_KEY))!)).toEqual(
    session,
  );
  await vi.advanceTimersByTimeAsync(30_000);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(auth.getState().session?.accessToken).toBe('next');
  stop?.();
});

it('ignores guest and device sessions, and leaves no pending timer after cleanup', async () => {
  const { account, app, refresh, auth } = await setup();
  expect(
    watchSessionRefresh({ ...account, isCloudConfigured: () => false }, app),
  ).toBeUndefined();
  await auth.signOut();
  expect(watchSessionRefresh(account, app)).toBeUndefined();
  expect(app.addEventListener).not.toHaveBeenCalled();
  expect(refresh).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it('respects a confirmed revocation without retrying the invalid session', async () => {
  const { account, app, refresh, auth, store } = await setup(10_000);
  const expired = vi.fn();
  auth.onSessionExpired(expired);
  refresh.mockRejectedValueOnce(new DomainError('AUTH_SESSION_EXPIRED'));
  const stop = watchSessionRefresh(account, app);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(expired).toHaveBeenCalledOnce();
  expect(await store.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
  expect(auth.getState().session).toBeNull();
  stop?.();
});

it('never revives a signed-out session when rotation was already writing to SecureStore', async () => {
  const { account, app, refresh, auth, store } = await setup(10_000);
  const started = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();
  const save = store.setItem;
  store.setItem = async (key, value) => {
    started.resolve();
    await gate.promise;
    await save(key, value);
  };
  const stop = watchSessionRefresh(account, app);
  await started.promise;
  const logout = auth.signOut();
  app.update('background');
  app.update('active');
  gate.resolve();
  await logout;
  await vi.advanceTimersByTimeAsync(120_000);
  expect(auth.getState().session).toBeNull();
  expect(await store.getItem(AUTH_SESSION_STORAGE_KEY)).toBeNull();
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
  stop?.();
});
