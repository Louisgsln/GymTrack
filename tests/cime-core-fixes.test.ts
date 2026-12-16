import React from 'react';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { expoDatabase, type ExpoConnection } from '../src/database/expo';
import { createAccountSyncTransport } from '../src/providers/accountSync';
import { createDeviceAuthTransport } from '../src/providers/deviceAuth';
import {
  createMemorySessionStore,
  type AuthTransport,
} from '../src/providers/supabaseAuth';
import { AuthService } from '../src/services/auth';
import { migrateLocalOwnerToAccount } from '../src/services/accountMigration';
import {
  isRestRelevantSql,
  scheduleDeferredBootstrapTasks,
} from '../src/services/bootstrap';
import { RestNotifications } from '../src/services/restNotifications';
import { RestTimerService } from '../src/services/restTimer';
import { pullRemoteChanges } from '../src/sync/pull';
import { SqliteGlobalSearchProvider } from '../src/services/globalSearch';
import {
  buildCompanionSnapshots,
  buildWatchSyncSnapshot,
  buildWidgetSnapshots,
} from '../src/services/wearablesWidgets';
import {
  resolveActiveShareCardTheme,
  setSystemColorSchemeResolver,
} from '../src/services/personalization';
import { usePreferences } from '../src/store/preferences';
import { DomainError } from '../src/utils/errors';
import { redirectSystemPath } from '../app/+native-intent';
import PreferencesScreen from '../app/preferences';
import { RidgeBackdrop, StudioLight } from '../src/components/BrandArt';
import { Icon } from '../src/components/Icon';
import { MenuRow, Sheet } from '../src/components/mobile';
import { DockButton } from '../src/components/NavigationDock';
import { createGymTrackWebServer, openNodeSqlite } from '../web/server';
import { loadWebCompanionSnapshot } from '../web/companion/model';
import { exerciseInput, setup } from './helpers/database';

const testMocks = vi.hoisted(() => ({
  settingsSave: vi.fn(async () => {}),
  routerPush: vi.fn(),
  routerReplace: vi.fn(),
  routerBack: vi.fn(),
  routerCanGoBack: vi.fn(() => true),
  derivedValueDeps: [] as unknown[],
}));

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Keyboard: { dismiss: vi.fn() },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  Platform: { OS: 'ios' },
  StyleSheet: {
    create: (v: unknown) => v,
    hairlineWidth: 1,
    absoluteFill: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
  },
  useColorScheme: () => 'light',
  useWindowDimensions: () => ({
    width: 390,
    height: 844,
    fontScale: 1,
    scale: 2,
  }),
}));
vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));
vi.mock('react-native-svg', () => ({
  SvgXml: 'SvgXml',
}));
vi.mock('expo-router/react-navigation', () => ({
  PlatformPressable: 'PlatformPressable',
}));
vi.mock('react-native-reanimated', () => ({
  default: { View: 'AnimatedView' },
  Easing: { out: vi.fn(), cubic: vi.fn() },
  useDerivedValue: (get: () => number, deps?: unknown[]) => {
    testMocks.derivedValueDeps.push(deps);
    return { get };
  },
  useAnimatedStyle: (compute: () => unknown) => compute(),
  withTiming: (value: number) => value,
}));
vi.mock('expo-router', () => ({
  router: {
    push: testMocks.routerPush,
    replace: testMocks.routerReplace,
    back: testMocks.routerBack,
    canGoBack: testMocks.routerCanGoBack,
  },
  useLocalSearchParams: () => ({ section: 'settings' }),
}));
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  isAvailableAsync: vi.fn(async () => true),
  getItemAsync: vi.fn(async () => null),
  setItemAsync: vi.fn(async () => {}),
  deleteItemAsync: vi.fn(async () => {}),
}));
vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, value: string) =>
    createHash(algorithm).update(value).digest('hex'),
  randomUUID,
  getRandomBytesAsync: async (size: number) => randomBytes(size),
}));
vi.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'fr' }],
}));
vi.mock('expo-sqlite', () => ({
  openDatabaseAsync: vi.fn(),
  deleteDatabaseAsync: vi.fn(),
}));
vi.mock('../src/features/media/native', () => ({
  expoMediaFiles: {},
  expoExerciseMediaFiles: {},
  expoMediaPicker: {},
  eraseOwnerMedia: vi.fn(),
}));
vi.mock('../src/features/progress/photoNative', () => ({
  expoProgressPhotoFileStore: {},
  expoProgressPhotoPicker: {},
}));
vi.mock('../src/features/training/restNotificationsNative', () => ({
  installRestNotificationHandler: vi.fn(),
  expoRestNotifications: {
    scheduled: async () => [],
    permission: async () => false,
  },
}));
vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => ({
    settings: { save: testMocks.settingsSave },
    restTimer: { settings: vi.fn(async () => ({ seconds: 90 })) },
    training: { saveDefaultRestSeconds: vi.fn(async () => {}) },
  }),
  useAppSession: () => ({
    finishSetup: vi.fn(async () => {}),
    reloadAccount: vi.fn(async () => {}),
  }),
}));
vi.mock('../src/features/training/RestNotificationPreference', () => ({
  RestNotificationPreference: () => null,
}));
vi.mock('../src/features/auth/ConnectedAccountView', () => ({
  ConnectedAccountView: 'ConnectedAccountView',
}));
vi.mock('../src/features/social/ConnectedSocialView', () => ({
  ConnectedSocialView: 'ConnectedSocialView',
}));
vi.mock('../src/features/platform/ConnectedEcosystemView', () => ({
  ConnectedEcosystemView: 'ConnectedEcosystemView',
}));
vi.mock('../assets/images/cime-lake.png', () => ({ default: 1 }));
vi.mock('../assets/images/cime-strength.jpg', () => ({ default: 2 }));
vi.mock('../assets/images/cime-run.jpg', () => ({ default: 3 }));
vi.mock('../assets/images/cime-nutrition.jpg', () => ({ default: 4 }));

function sqliteExpoHandle(
  raw: DatabaseSync,
  log?: { exec: string[]; run: string[]; all: string[]; first: string[] },
): ExpoConnection {
  return {
    execAsync: async (sql: string) => {
      log?.exec.push(sql);
      raw.exec(sql);
    },
    runAsync: async (sql: string, ...args: unknown[]) => {
      log?.run.push(sql);
      const params = (args[0] ?? []) as SQLInputValue[];
      const result = raw.prepare(sql).run(...params);
      return {
        lastInsertRowId: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      };
    },
    getAllAsync: async <T>(sql: string, ...args: unknown[]) => {
      log?.all.push(sql);
      return raw
        .prepare(sql)
        .all(...((args[0] as SQLInputValue[]) ?? [])) as T[];
    },
    getFirstAsync: async <T>(sql: string, ...args: unknown[]) => {
      log?.first.push(sql);
      return (
        (raw.prepare(sql).get(...((args[0] as SQLInputValue[]) ?? [])) as
          T | undefined) ?? null
      );
    },
  };
}

let mountedRoot: ReactTestRenderer | undefined;

afterEach(() => {
  if (mountedRoot) {
    act(() => {
      mountedRoot?.unmount();
    });
    mountedRoot = undefined;
  }
  setSystemColorSchemeResolver(null);
  testMocks.settingsSave.mockReset();
  testMocks.settingsSave.mockResolvedValue(undefined);
  testMocks.derivedValueDeps.length = 0;
});

describe('CR-1: expoDatabase write serialization & one-time writer PRAGMAs', () => {
  it('routes exec/run through writer WriteQueue, initializes writer PRAGMAs once, and keeps reads isolated', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-cr1-'));
    const path = join(dir, 'data.db');
    const readerRaw = new DatabaseSync(path, {
      enableForeignKeyConstraints: false,
    });
    const writerRaw = new DatabaseSync(path, {
      enableForeignKeyConstraints: false,
    });
    const readerLog = {
      exec: [] as string[],
      run: [] as string[],
      all: [] as string[],
      first: [] as string[],
    };
    const writerLog = {
      exec: [] as string[],
      run: [] as string[],
      all: [] as string[],
      first: [] as string[],
    };

    try {
      const db = expoDatabase(
        sqliteExpoHandle(readerRaw, readerLog),
        sqliteExpoHandle(writerRaw, writerLog),
      );
      await db.exec(
        'PRAGMA journal_mode=WAL; CREATE TABLE items(id INTEGER PRIMARY KEY, label TEXT);',
      );
      await db.run('INSERT INTO items(id, label) VALUES (?, ?)', [1, 'one']);
      await db.transaction(async (tx) => {
        await tx.run('INSERT INTO items(id, label) VALUES (?, ?)', [2, 'two']);
      });
      await db.transaction(async (tx) => {
        await tx.run('INSERT INTO items(id, label) VALUES (?, ?)', [
          3,
          'three',
        ]);
      });

      const rows = await db.all<{ id: number; label: string }>(
        'SELECT id, label FROM items ORDER BY id',
      );
      expect(rows).toHaveLength(3);

      // exec and run never execute on reader
      expect(readerLog.run).toHaveLength(0);
      expect(
        readerLog.exec.filter((sql) => !sql.includes('PRAGMA')),
      ).toHaveLength(0);

      // WRITER_PRAGMAS only ran once across exec + run + 2 transactions
      const writerPragmaCalls = writerLog.exec.filter((sql) =>
        sql.includes('PRAGMA synchronous = FULL'),
      );
      expect(writerPragmaCalls).toHaveLength(1);

      // Direct db.run waits behind an active db.transaction on WriteQueue
      const order: string[] = [];
      let releaseTx!: () => void;
      const txHold = new Promise<void>((resolve) => {
        releaseTx = resolve;
      });
      const txPromise = db.transaction(async (tx) => {
        order.push('tx-start');
        await tx.run('INSERT INTO items(id, label) VALUES (?, ?)', [4, 'four']);
        await txHold;
        order.push('tx-end');
      });
      const runPromise = db
        .run('INSERT INTO items(id, label) VALUES (?, ?)', [5, 'five'])
        .then(() => {
          order.push('direct-run');
        });
      const drainPromise = db.drain().then(() => {
        order.push('drained');
      });

      await new Promise((r) => setTimeout(r, 15));
      expect(order).toEqual(['tx-start']);
      releaseTx();
      await Promise.all([txPromise, runPromise, drainPromise]);
      expect(order).toEqual(['tx-start', 'tx-end', 'direct-run', 'drained']);
    } finally {
      readerRaw.close();
      writerRaw.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('CR-2: accountSync 401 refresh-and-retry', () => {
  it('refreshes once on 401 and retries RPC with refreshed bearer token', async () => {
    const ownerId = randomUUID();
    const store = createMemorySessionStore();
    let refreshCount = 0;
    const transport: AuthTransport = {
      isConfigured: () => true,
      signUpWithEmail: vi.fn(),
      signInWithEmail: vi.fn(async () => ({
        accountId: ownerId,
        email: 'sync@example.com',
        provider: 'EMAIL' as const,
        accessToken: 'stale-jwt',
        refreshToken: 'refresh-1',
        expiresAt: '2099-01-01T00:00:00.000Z',
        createdAt: '2026-09-01T00:00:00.000Z',
      })),
      signInWithOAuth: vi.fn(),
      requestPasswordReset: vi.fn(),
      refreshSession: vi.fn(async () => {
        refreshCount++;
        return {
          accountId: ownerId,
          email: 'sync@example.com',
          provider: 'EMAIL' as const,
          accessToken: 'fresh-jwt',
          refreshToken: 'refresh-2',
          expiresAt: '2099-01-02T00:00:00.000Z',
          createdAt: '2026-09-01T00:00:00.000Z',
        };
      }),
      signOut: vi.fn(async () => {}),
    };
    const auth = new AuthService({
      transport,
      sessionStore: store,
      localOwnerId: randomUUID(),
    });
    await auth.signInWithEmail('sync@example.com', 'strongpass123');

    const authHeaders: string[] = [];
    const syncTransport = createAccountSyncTransport(
      auth,
      'https://proj.supabase.co',
      'anon-key',
      async (_input, init) => {
        const header = (init?.headers as Record<string, string>).Authorization;
        authHeaders.push(header ?? '');
        if (authHeaders.length === 1) {
          return new Response(
            JSON.stringify({ code: 'PGRST301', message: 'JWT expired' }),
            { status: 401 },
          );
        }
        return new Response(JSON.stringify([]), { status: 200 });
      },
    );

    const res = await syncTransport.pullOwnerChanges({
      ownerId,
      entityType: 'water_logs',
      sinceUpdatedAt: null,
      sinceId: null,
      limit: 50,
    });
    expect(res).toEqual({ rows: [], hasMore: false });
    expect(refreshCount).toBe(1);
    expect(authHeaders).toEqual(['Bearer stale-jwt', 'Bearer fresh-jwt']);
  });

  it('triggers AuthService expirationListeners when 401 refresh fails with AUTH_SESSION_EXPIRED', async () => {
    const ownerId = randomUUID();
    const store = createMemorySessionStore();
    const transport: AuthTransport = {
      isConfigured: () => true,
      signUpWithEmail: vi.fn(),
      signInWithEmail: vi.fn(async () => ({
        accountId: ownerId,
        email: 'revoked@example.com',
        provider: 'EMAIL' as const,
        accessToken: 'revoked-jwt',
        refreshToken: 'revoked-refresh',
        expiresAt: '2099-01-01T00:00:00.000Z',
        createdAt: '2026-09-01T00:00:00.000Z',
      })),
      signInWithOAuth: vi.fn(),
      requestPasswordReset: vi.fn(),
      refreshSession: vi.fn(async () => {
        throw new DomainError('AUTH_SESSION_EXPIRED');
      }),
      signOut: vi.fn(async () => {}),
    };
    const auth = new AuthService({
      transport,
      sessionStore: store,
      localOwnerId: randomUUID(),
    });
    await auth.signInWithEmail('revoked@example.com', 'strongpass123');
    const expiredListener = vi.fn();
    auth.onSessionExpired(expiredListener);

    const syncTransport = createAccountSyncTransport(
      auth,
      'https://proj.supabase.co',
      'anon-key',
      async () =>
        new Response(JSON.stringify({ message: 'JWT revoked' }), {
          status: 401,
        }),
    );

    await expect(
      syncTransport.pullOwnerChanges({
        ownerId,
        entityType: 'water_logs',
        sinceUpdatedAt: null,
        sinceId: null,
        limit: 50,
      }),
    ).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });

    expect(expiredListener).toHaveBeenCalledTimes(1);
    expect(auth.getState().session).toBeNull();
  });
});

describe('CR-3: deviceOnly signUpWithEmail uses AuthService.deviceSignIn without double hashing', () => {
  it('registers directly through deviceSignIn and never touches cloud transport', async () => {
    const store = createMemorySessionStore();
    const cloudSignUp = vi.fn();
    const cloudTransport: AuthTransport = {
      isConfigured: () => true,
      signUpWithEmail: cloudSignUp,
      signInWithEmail: vi.fn(),
      signInWithOAuth: vi.fn(),
      requestPasswordReset: vi.fn(),
      refreshSession: vi.fn(),
      signOut: vi.fn(),
    };
    const deviceTransport = createDeviceAuthTransport(store);
    const deviceSignUpSpy = vi.spyOn(deviceTransport, 'signUpWithEmail');
    const deviceSignInSpy = vi.spyOn(deviceTransport, 'signInWithEmail');

    const auth = new AuthService({
      transport: cloudTransport,
      deviceSignIn: deviceTransport,
      sessionStore: store,
      localOwnerId: randomUUID(),
    });

    const state = await auth.signUpWithEmail(
      'local-only@example.com',
      'StrongPass123',
      true,
    );
    expect(state.status).toBe('AUTHENTICATED');
    expect(state.session?.email).toBe('local-only@example.com');
    expect(cloudSignUp).not.toHaveBeenCalled();
    expect(deviceSignUpSpy).toHaveBeenCalledTimes(1);
    expect(deviceSignInSpy).not.toHaveBeenCalled();
  });
});

describe('CR-4: PreferencesScreen choice sheet error recovery & scoped cache invalidation', () => {
  it('does not invalidate unrelated queries and clears sheet error on close/reopen', async () => {
    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    const prevPrefs = {
      locale: usePreferences.getState().locale,
      theme: usePreferences.getState().theme,
      weightUnit: usePreferences.getState().weightUnit,
      effort: usePreferences.getState().effort,
      hapticsEnabled: usePreferences.getState().hapticsEnabled,
    };
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');

    try {
      usePreferences.setState({ locale: 'fr', theme: 'light' });
      testMocks.settingsSave
        .mockRejectedValueOnce(new Error('disk full'))
        .mockResolvedValueOnce(undefined);

      await act(async () => {
        mountedRoot = create(
          React.createElement(
            QueryClientProvider,
            { client: queryClient },
            React.createElement(PreferencesScreen),
          ),
        );
      });

      // Open theme choice sheet
      const themeRow = mountedRoot!.root.findByProps({
        testID: 'preference-theme',
      });
      await act(async () => {
        themeRow.props.onPress();
      });

      // Find the dark option inside the open choice sheet and trigger a failing save
      const findOpenSheet = () =>
        mountedRoot!.root
          .findAllByType(Sheet)
          .find((s) => s.props.visible === true);
      const findDarkOption = () => {
        const openSheet = findOpenSheet();
        if (!openSheet) return undefined;
        return openSheet
          .findAllByType(MenuRow)
          .find((row) => /minuit|midnight/i.test(String(row.props.label)));
      };

      const darkBefore = findDarkOption();
      expect(darkBefore).toBeDefined();
      await act(async () => {
        await darkBefore!.props.onPress();
      });

      // Error state disables choices while open
      expect(findDarkOption()!.props.disabled).toBe(true);

      // Close the choice sheet -> clearError() runs
      const openSheet = findOpenSheet();
      expect(openSheet).toBeDefined();
      await act(async () => {
        openSheet!.props.onClose();
      });

      // Reopen theme choice sheet -> choices must NOT be locked disabled
      await act(async () => {
        mountedRoot!.root
          .findByProps({ testID: 'preference-theme' })
          .props.onPress();
      });
      const darkAfterReopen = findDarkOption();
      expect(darkAfterReopen).toBeDefined();
      expect(darkAfterReopen!.props.disabled).toBe(false);

      // Succeeding save updates theme without invalidating React Query cache
      await act(async () => {
        await darkAfterReopen!.props.onPress();
      });
      expect(usePreferences.getState().theme).toBe('dark');
      expect(invalidateSpy).not.toHaveBeenCalled();
    } finally {
      if (mountedRoot) {
        act(() => {
          mountedRoot?.unmount();
        });
        mountedRoot = undefined;
      }
      usePreferences.setState(prevPrefs);
      queryClient.clear();
    }
  });
});

describe('CR-5: watch water deep link routing', () => {
  it('routes gymtrack://water/add?ml=250 to /progress?section=water and preserves valid date', () => {
    expect(
      redirectSystemPath({
        path: 'gymtrack://water/add?ml=250',
        initial: true,
      }),
    ).toBe('/progress?section=water');
    expect(
      redirectSystemPath({
        path: 'gymtrack://water/add?ml=250&date=2026-09-12',
        initial: false,
      }),
    ).toBe('/progress?date=2026-09-12&section=water');
    expect(
      redirectSystemPath({
        path: 'gymtrack://water/add?ml=250&date=invalid',
        initial: true,
      }),
    ).toBe('/progress?section=water');
  });
});

describe('CR-6 & CR-16: web server IPv6 loopback & safe transaction rollback', () => {
  it('handles HTTP requests cleanly on IPv6 loopback host ::1 (CR-6)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-cr6-'));
    const dbPath = join(dir, 'ipv6.db');
    let serverHandle: Awaited<
      ReturnType<typeof createGymTrackWebServer>
    > | null = null;
    try {
      try {
        serverHandle = await createGymTrackWebServer({
          mode: 'companion',
          dbPath,
          host: '::1',
          port: 0,
        });
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === 'EADDRNOTAVAIL' || code === 'EAFNOSUPPORT') {
          return;
        }
        throw err;
      }
      expect(serverHandle.url).toMatch(/^http:\/\/\[::1\]:\d+$/);
      const response = await fetch(`${serverHandle.url}/health`);
      expect(response.status).toBe(200);
      const body = (await response.json()) as { ok: boolean };
      expect(body.ok).toBe(true);
    } finally {
      await serverHandle?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('preserves original transaction error if ROLLBACK fails in openNodeSqlite (CR-16)', async () => {
    const handle = openNodeSqlite(':memory:');
    try {
      await expect(
        handle.db.transaction(async (tx) => {
          // Force SQLite out of the active transaction before throwing
          await tx.exec('ROLLBACK');
          throw new Error('ORIGINAL_TX_FAILURE');
        }),
      ).rejects.toThrow('ORIGINAL_TX_FAILURE');
    } finally {
      handle.close();
    }
  });
});

describe('CR-7: scheduleDeferredBootstrapTasks awaits in-flight task on cancel', () => {
  it('awaits currently running deferred task, catches errors, and skips remaining tasks', async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let firstFinished = false;
    const secondRun = vi.fn(async () => {});

    const deferred = scheduleDeferredBootstrapTasks(
      [
        {
          label: 'task-1',
          run: async () => {
            await firstGate;
            firstFinished = true;
            throw new Error('late failure after cancel');
          },
        },
        {
          label: 'task-2',
          run: secondRun,
        },
      ],
      { defer: false },
    );

    let cancelResolved = false;
    const cancelPromise = deferred.cancel().then(() => {
      cancelResolved = true;
    });

    await new Promise((r) => setTimeout(r, 15));
    expect(cancelResolved).toBe(false);
    expect(firstFinished).toBe(false);

    releaseFirst();
    await cancelPromise;
    await deferred.ready;

    expect(firstFinished).toBe(true);
    expect(cancelResolved).toBe(true);
    expect(secondRun).not.toHaveBeenCalled();
  });
});

describe('CR-8: RestNotifications avoids exclusive write transactions & filters local_settings', () => {
  it('reconcile() and shouldPresent() read active workout without opening db.transaction', async () => {
    const sys = await setup();
    try {
      await new RestTimerService(sys.repo).notifications(true);
      const started = await sys.training.start('Push');
      await sys.restTimer.command({
        requestId: randomUUID(),
        workoutId: started.id,
        action: { type: 'START', seconds: 90 },
      });

      const txSpy = vi.spyOn(sys.db, 'transaction');
      const scheduled: string[] = [];
      const notifications = new RestNotifications(
        sys.repo,
        {
          permission: async () => true,
          scheduled: async () => [...scheduled],
          schedule: async (n) => {
            scheduled.push(n.id);
          },
          cancel: async (id) => {
            const idx = scheduled.indexOf(id);
            if (idx >= 0) scheduled.splice(idx, 1);
          },
        },
        () => 'en',
      );

      await notifications.reconcile();
      expect(scheduled).toHaveLength(1);
      expect(await notifications.shouldPresent(scheduled[0]!)).toBe(true);
      expect(txSpy).not.toHaveBeenCalled();
    } finally {
      sys.close();
    }
  });

  it('ignores unrelated local_settings keys in isRestRelevantSql', () => {
    const sql =
      'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value';
    expect(isRestRelevantSql(sql, ['run-track:owner:entry', '{}'])).toBe(false);
    expect(isRestRelevantSql(sql, ['sync_last_at:owner', '2026-09-01'])).toBe(
      false,
    );
    expect(isRestRelevantSql(sql, ['rest-timer:owner', '{}'])).toBe(true);
    expect(
      isRestRelevantSql('UPDATE workouts SET payload = ? WHERE id = ?'),
    ).toBe(true);
  });
});

describe('CR-9: pullRemoteChanges loads cursors once, bounds concurrency, and preserves FK apply order', () => {
  it('fetches concurrently within bound while applying parent entities strictly before children', async () => {
    const sys = await setup();
    try {
      const ownerId = sys.ownerId;
      const exId = randomUUID();
      const workoutId = randomUUID();
      const weId = randomUUID();
      const now = '2026-09-10T10:00:00.000Z';

      const rowsByType: Record<string, unknown[]> = {
        exercises: [
          {
            id: exId,
            ownerId,
            revision: 1,
            updatedAt: now,
            payload: {
              ...exerciseInput,
              id: exId,
              ownerId,
              revision: 1,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              name: 'Bench Press',
              source: 'CUSTOM',
            },
          },
        ],
        workouts: [
          {
            id: workoutId,
            ownerId,
            revision: 1,
            updatedAt: now,
            payload: {
              id: workoutId,
              ownerId,
              revision: 1,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              title: 'Upper',
              notes: '',
              status: 'FINISHED',
              privacy: 'PRIVATE',
              startedAt: now,
              finishedAt: '2026-09-10T11:00:00.000Z',
              restEndsAt: null,
              routineId: null,
            },
          },
        ],
        workout_exercises: [
          {
            id: weId,
            ownerId,
            revision: 1,
            updatedAt: now,
            payload: {
              id: weId,
              ownerId,
              revision: 1,
              createdAt: now,
              updatedAt: now,
              deletedAt: null,
              workoutId,
              exerciseId: exId,
              position: 0,
              notes: '',
              restSeconds: null,
              supersetGroupId: null,
            },
          },
        ],
      };

      const firstSpy = vi.spyOn(sys.db, 'first');
      const allSpy = vi.spyOn(sys.db, 'all');
      let inFlight = 0;
      let maxInFlight = 0;
      const appliedOrder: string[] = [];

      const summary = await pullRemoteChanges(
        sys.db,
        ownerId,
        {
          pullOwnerChanges: async ({ entityType }) => {
            inFlight++;
            maxInFlight = Math.max(maxInFlight, inFlight);
            // Make child resolve faster than parent to prove apply still follows SYNCABLE_ENTITY_ORDER
            const delayMs = entityType === 'exercises' ? 20 : 2;
            await new Promise((r) => setTimeout(r, delayMs));
            inFlight--;
            return {
              rows: (rowsByType[entityType] ?? []) as never[],
              hasMore: false,
            };
          },
        },
        {
          concurrency: 4,
          onApplied: ({ entityType }) => {
            appliedOrder.push(entityType);
          },
        },
      );

      expect(summary.rowsApplied).toBe(3);
      expect(maxInFlight).toBeGreaterThan(1);
      expect(maxInFlight).toBeLessThanOrEqual(4);
      expect(appliedOrder).toEqual([
        'exercises',
        'workouts',
        'workout_exercises',
      ]);

      // Only one bulk sync_cursors read instead of 64 per-table getSyncCursor calls
      const cursorSingleQueries = firstSpy.mock.calls.filter(([sql]) =>
        String(sql).includes('FROM sync_cursors'),
      );
      const cursorBulkQueries = allSpy.mock.calls.filter(([sql]) =>
        String(sql).includes('FROM sync_cursors'),
      );
      expect(cursorSingleQueries).toHaveLength(0);
      expect(cursorBulkQueries).toHaveLength(1);
    } finally {
      sys.close();
    }
  });
});

describe('CR-11 (web): loadWebCompanionSnapshot uses batch routine summaries', () => {
  it('computes routine exerciseCount without calling routines.detail() per routine', async () => {
    const sys = await setup();
    try {
      const ex1 = await sys.training.createExercise(exerciseInput);
      const ex2 = await sys.training.createExercise({
        ...exerciseInput,
        name: 'Incline Press',
      });
      const r1 = await sys.routines.create('Push A');
      await sys.routines.addExercise(r1.id, ex1.id);
      await sys.routines.addExercise(r1.id, ex2.id);
      const r2 = await sys.routines.create('Empty');

      const detailSpy = vi.spyOn(sys.routines, 'detail');
      const snapshot = await loadWebCompanionSnapshot(sys, sys.ownerId, {
        diaryDate: '2026-09-05',
        startDate: '2026-09-01',
        endDate: '2026-09-07',
        locale: 'en',
      });

      expect(detailSpy).not.toHaveBeenCalled();
      const byId = new Map(
        snapshot.routines.routines.map((item) => [
          item.routine.id,
          item.exerciseCount,
        ]),
      );
      expect(byId.get(r1.id)).toBe(2);
      expect(byId.get(r2.id)).toBe(0);
    } finally {
      sys.close();
    }
  });
});

describe('CR-12: SqliteGlobalSearchProvider caches exercise catalog & preserves domain order', () => {
  it('reuses parsed exercise catalog across searches and invalidates on catalog mutation', async () => {
    const sys = await setup();
    try {
      await sys.training.createExercise({
        ...exerciseInput,
        name: 'Barbell Squat',
      });
      await sys.routines.create('Squat Day');

      const listSpy = vi.spyOn(sys.repo, 'list');
      const provider = new SqliteGlobalSearchProvider(
        sys.db,
        sys.repo,
        sys.ownerId,
      );

      const first = await provider.search({ query: 'squat', locale: 'en' });
      expect(first.map((g) => g.domain)).toEqual(['EXERCISES', 'ROUTINES']);

      const second = await provider.search({
        query: 'barbell',
        domains: ['EXERCISES'],
        locale: 'en',
      });
      expect(second.map((g) => g.domain)).toEqual(['EXERCISES']);

      const exerciseListCallsBeforeMutation = listSpy.mock.calls.filter(
        ([kind]) => kind === 'exercises',
      ).length;
      expect(exerciseListCallsBeforeMutation).toBe(1);

      // Mutate exercises catalog -> cache invalidates automatically
      await sys.training.createExercise({
        ...exerciseInput,
        name: 'Bulgarian Split Squat',
      });
      const third = await provider.search({
        query: 'bulgarian',
        domains: ['EXERCISES'],
        locale: 'en',
      });
      expect(third[0]?.items[0]?.title).toBe('Bulgarian Split Squat');
      const exerciseListCallsAfterMutation = listSpy.mock.calls.filter(
        ([kind]) => kind === 'exercises',
      ).length;
      expect(exerciseListCallsAfterMutation).toBe(2);
    } finally {
      sys.close();
    }
  });
});

describe('CR-13: buildCompanionSnapshots shares daily data & avoids full workouts scan', () => {
  it('matches individual watch + widget snapshots without calling repo.list("workouts")', async () => {
    const sys = await setup();
    try {
      const diaryDate = '2026-09-05';
      sys.clock.value = '2026-09-05T10:00:00.000Z';
      const ex = await sys.training.createExercise(exerciseInput);
      const w = await sys.training.start('Morning Push');
      const we = await sys.training.addExercise(w.id, ex.id);
      const s = await sys.training.addSet(we.id);
      await sys.training.updateSet(s.id, { reps: 8, weightKg: 60 });
      await sys.training.completeSet(s.id, true);
      await sys.training.finish(w.id);

      const allSpy = vi.spyOn(sys.db, 'all');
      const combined = await buildCompanionSnapshots(
        sys.repo,
        sys.ownerId,
        diaryDate,
      );
      const combinedDiaryQueries = allSpy.mock.calls.filter(([sql]) =>
        String(sql).includes('FROM food_diary_entries'),
      ).length;
      const combinedWaterQueries = allSpy.mock.calls.filter(([sql]) =>
        String(sql).includes('FROM water_logs'),
      ).length;
      const combinedActivityQueries = allSpy.mock.calls.filter(([sql]) =>
        String(sql).includes('FROM activity_entries'),
      ).length;

      allSpy.mockClear();
      const [watch, widgets] = await Promise.all([
        buildWatchSyncSnapshot(sys.repo, sys.ownerId, diaryDate),
        buildWidgetSnapshots(sys.repo, sys.ownerId, diaryDate),
      ]);
      const separateDiaryQueries = allSpy.mock.calls.filter(([sql]) =>
        String(sql).includes('FROM food_diary_entries'),
      ).length;
      const separateWaterQueries = allSpy.mock.calls.filter(([sql]) =>
        String(sql).includes('FROM water_logs'),
      ).length;
      const separateActivityQueries = allSpy.mock.calls.filter(([sql]) =>
        String(sql).includes('FROM activity_entries'),
      ).length;

      expect(combinedDiaryQueries).toBeLessThan(separateDiaryQueries);
      expect(combinedWaterQueries).toBeLessThan(separateWaterQueries);
      expect(combinedActivityQueries).toBeLessThan(separateActivityQueries);
      expect(combined.watch).toEqual(watch);
      expect(combined.widgets).toEqual(widgets);
      expect(combined.widgets.widgets.WORKOUT_STREAK.workoutsThisWeek).toBe(1);
    } finally {
      sys.close();
    }
  });
});

describe('CR-15: NavigationDock clamping & memoized hot SVG components', () => {
  it('wraps DockButton, Icon, StudioLight, and RidgeBackdrop in React.memo and clamps label maxWidth', () => {
    const memoSymbol = Symbol.for('react.memo');
    expect((DockButton as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      memoSymbol,
    );
    expect((Icon as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      memoSymbol,
    );
    expect((StudioLight as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      memoSymbol,
    );
    expect((RidgeBackdrop as unknown as { $$typeof?: symbol }).$$typeof).toBe(
      memoSymbol,
    );

    (
      globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
    ).IS_REACT_ACT_ENVIRONMENT = true;
    act(() => {
      mountedRoot = create(
        React.createElement(DockButton, {
          button: { 'aria-selected': true, onPress: vi.fn() } as never,
          icon: 'layers',
          label: 'Home',
          layout: {
            item: 36,
            extra: 0,
            bar: {
              width: 200,
              start: 10,
              end: 10,
              height: 70,
              paddingHorizontal: 6,
              paddingTop: 14,
              paddingBottom: 16,
            },
          },
        }),
      );
    });

    expect(testMocks.derivedValueDeps[0]).toEqual([true]);
    const textNode = mountedRoot!.root.findByType(
      'Text' as unknown as React.ElementType,
    );
    const flatStyles = [textNode.props.style]
      .flat(Infinity)
      .filter(Boolean) as Record<string, unknown>[];
    const maxWidthStyle = flatStyles.find((s) => 'maxWidth' in s);
    expect(maxWidthStyle?.maxWidth).toBe(0);
  });
});

describe('CR-17: resolveActiveShareCardTheme respects system dark mode', () => {
  it('resolves dark mode when theme preference is system and system scheme is dark', () => {
    const prev = usePreferences.getState().theme;
    try {
      usePreferences.setState({ theme: 'system' });
      expect(resolveActiveShareCardTheme()).toBe('light');
      expect(resolveActiveShareCardTheme(undefined, 'dark')).toBe('dark');

      setSystemColorSchemeResolver(() => 'dark');
      expect(resolveActiveShareCardTheme()).toBe('dark');
      expect(resolveActiveShareCardTheme('light')).toBe('light');

      setSystemColorSchemeResolver(() => 'light');
      expect(resolveActiveShareCardTheme()).toBe('light');
    } finally {
      setSystemColorSchemeResolver(null);
      usePreferences.setState({ theme: prev });
    }
  });
});

describe('RN-2: migrateLocalOwnerToAccount migrates running-schedule and run-track settings', () => {
  it('copies running-schedule and non-deleted run-track entries to targetAccountId without overwriting existing schedule', async () => {
    const local = await setup();
    const target = await setup();
    try {
      const activeRun = await local.healthProgress.logActivity({
        activityType: 'RUNNING',
        label: 'Tempo Run',
        diaryDate: '2026-09-05',
        startedAt: '2026-09-05T07:00:00.000Z',
        durationMinutes: 30,
        distanceMeters: 5000,
        caloriesEstimated: 350,
      });
      const deletedRun = await local.healthProgress.logActivity({
        activityType: 'RUNNING',
        label: 'Deleted Run',
        diaryDate: '2026-09-04',
        startedAt: '2026-09-04T07:00:00.000Z',
        durationMinutes: 20,
        distanceMeters: 3000,
        caloriesEstimated: 200,
      });
      await local.healthProgress.deleteActivity(deletedRun.id);

      const scheduleValue = JSON.stringify({
        plans: [],
        templates: [
          {
            id: randomUUID(),
            title: '5K Easy',
            kind: 'easy',
            target: { meters: 5000 },
            warmup: 0,
            cooldown: 0,
            repeats: 1,
            recovery: 0,
          },
        ],
      });
      const trackValue = JSON.stringify({
        seconds: 1800,
        track: {
          points: [
            { latitude: 48.8566, longitude: 2.3522, elapsedMs: 0, meters: 0 },
            {
              latitude: 48.86,
              longitude: 2.36,
              elapsedMs: 1800000,
              meters: 5000,
            },
          ],
          meters: 5000,
          gain: 42,
        },
      });
      const orphanTrackId = randomUUID();

      await local.db.run(
        'INSERT INTO local_settings(key, value) VALUES (?, ?)',
        [`running-schedule:${local.ownerId}`, scheduleValue],
      );
      await local.db.run(
        'INSERT INTO local_settings(key, value) VALUES (?, ?)',
        [`run-track:${local.ownerId}:${activeRun.id}`, trackValue],
      );
      await local.db.run(
        'INSERT INTO local_settings(key, value) VALUES (?, ?)',
        [`run-track:${local.ownerId}:${deletedRun.id}`, trackValue],
      );
      await local.db.run(
        'INSERT INTO local_settings(key, value) VALUES (?, ?)',
        [`run-track:${local.ownerId}:${orphanTrackId}`, trackValue],
      );

      await migrateLocalOwnerToAccount(local.db, target.db, {
        sourceOwnerId: local.ownerId,
        targetAccountId: target.ownerId,
        confirmed: true,
      });

      const migratedSchedule = await target.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [`running-schedule:${target.ownerId}`],
      );
      expect(migratedSchedule?.value).toBe(scheduleValue);

      const migratedTrack = await target.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [`run-track:${target.ownerId}:${activeRun.id}`],
      );
      expect(migratedTrack?.value).toBe(trackValue);

      const deletedTrack = await target.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [`run-track:${target.ownerId}:${deletedRun.id}`],
      );
      expect(deletedTrack).toBeNull();

      const orphanTrack = await target.db.first<{ value: string }>(
        'SELECT value FROM local_settings WHERE key = ?',
        [`run-track:${target.ownerId}:${orphanTrackId}`],
      );
      expect(orphanTrack).toBeNull();

      // Target with an existing schedule keeps its own schedule
      const target2 = await setup();
      try {
        const existingTargetSchedule = JSON.stringify({
          plans: [],
          templates: [],
        });
        await target2.db.run(
          'INSERT INTO local_settings(key, value) VALUES (?, ?)',
          [`running-schedule:${target2.ownerId}`, existingTargetSchedule],
        );
        await migrateLocalOwnerToAccount(local.db, target2.db, {
          sourceOwnerId: local.ownerId,
          targetAccountId: target2.ownerId,
          confirmed: true,
        });
        const keptSchedule = await target2.db.first<{ value: string }>(
          'SELECT value FROM local_settings WHERE key = ?',
          [`running-schedule:${target2.ownerId}`],
        );
        expect(keptSchedule?.value).toBe(existingTargetSchedule);
      } finally {
        target2.close();
      }
    } finally {
      local.close();
      target.close();
    }
  });
});
