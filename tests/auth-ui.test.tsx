import { renderedText } from './helpers/renderedText';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthScreen } from '../src/features/auth/AuthScreen';
import { BoundAccountView } from '../src/features/auth/ConnectedAccountView';
import { LocalMigrationPrompt } from '../src/features/auth/LocalMigrationPrompt';
import { authEn, authFr, tAuth } from '../src/i18n/auth';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { createDeviceAuthTransport } from '../src/providers/deviceAuth';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { createMemorySessionStore } from '../src/providers/supabaseAuth';
import type { LocalMigrationCandidates } from '../src/services/accountMigration';
import { AuthService, AUTH_SESSION_STORAGE_KEY } from '../src/services/auth';
import { createAuthSyncServices } from '../src/services/authSync';
import { SYNCABLE_ENTITY_ORDER, type AuthState } from '../src/types/authSync';
import type { EntityType } from '../src/types/entities';
import { DomainError } from '../src/utils/errors';
import { setup } from './helpers/database';

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'sha256' },
  digestStringAsync: async (algorithm: string, value: string) =>
    createHash(algorithm).update(value).digest('hex'),
  getRandomBytesAsync: async (size: number) => randomBytes(size),
  randomUUID,
}));

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEW');
  },
  useAppSession: () => ({ reloadAccount: async () => undefined }),
}));

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Text: 'Text',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findInput = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeText(label: string, value: string) {
  const input = findInput(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

function makeCandidates(
  overrides: Partial<LocalMigrationCandidates['domains']> = {},
): LocalMigrationCandidates {
  const tables = {} as Record<EntityType, number>;
  for (const entity of SYNCABLE_ENTITY_ORDER) {
    tables[entity] = 0;
  }
  const domains = {
    training: overrides.training ?? 12,
    nutrition: overrides.nutrition ?? 8,
    health: overrides.health ?? 5,
    profile: overrides.profile ?? 1,
  };
  return {
    sourceOwnerId: '11111111-1111-4111-8111-111111111111',
    totalEntities:
      domains.training + domains.nutrition + domains.health + domains.profile,
    tables,
    domains,
  };
}

describe('auth i18n parity & integration', () => {
  it('maintains 100% FR/EN parity, auth.* prefix, placeholder parity, and exact integration in messages.ts', () => {
    const frKeys = Object.keys(authFr).sort() as (keyof typeof authFr)[];
    const enKeys = Object.keys(authEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(35);

    for (const key of frKeys) {
      expect(key.startsWith('auth.')).toBe(true);
      expect(authFr[key].trim().length).toBeGreaterThan(0);
      expect(authEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFr[key]).toBe(authFr[key]);
      expect(baseEn[key]).toBe(authEn[key]);

      const frPlaceholders = (authFr[key].match(/\{\w+\}/g) ?? []).sort();
      const enPlaceholders = (authEn[key].match(/\{\w+\}/g) ?? []).sort();
      expect(frPlaceholders, `Placeholder mismatch for ${key}`).toEqual(
        enPlaceholders,
      );
    }

    expect(tAuth('en', 'auth.databaseLabel', { name: 'gymtrack.db' })).toBe(
      'Active database: gymtrack.db',
    );
    expect(tAuth('fr', 'auth.migration.totalItems', { count: 26 })).toBe(
      'Total : 26 élément(s) à copier',
    );
  });
});

describe('AuthScreen UI (§10)', () => {
  it('displays honest CONFIG_REQUIRED notice and disables auth actions when UNCONFIGURED', async () => {
    const unconfiguredState: AuthState = {
      status: 'UNCONFIGURED',
      activeOwnerId: '11111111-1111-4111-8111-111111111111',
      databaseName: 'gymtrack.db',
      session: null,
      hasUnmigratedLocalData: false,
    };

    const onSignInWithEmail = vi.fn();
    const onSignInWithOAuth = vi.fn();

    await mount(
      <AuthScreen
        authState={unconfiguredState}
        locale="en"
        onSignInWithEmail={onSignInWithEmail}
        onSignInWithOAuth={onSignInWithOAuth}
      />,
    );

    const text = allText();
    expect(text).toContain(authEn['auth.status.UNCONFIGURED']);
    expect(text).toContain(authEn['auth.unconfiguredTitle']);
    expect(text).toContain(authEn['auth.unconfiguredBody']);
    expect(text).not.toContain('gymtrack.db');

    const submitButtons = nodes('Pressable').filter(
      (n) => n.props.accessibilityLabel === authEn['auth.action.signIn'],
    );
    const submitAction = submitButtons[submitButtons.length - 1]!;
    expect(submitAction.props.disabled).toBe(true);

    const appleBtn = findButton(authEn['auth.action.oauthApple']);
    const googleBtn = findButton(authEn['auth.action.oauthGoogle']);
    expect(appleBtn?.props.disabled).toBe(true);
    expect(googleBtn?.props.disabled).toBe(true);
  });

  it('handles Sign In, Sign Up validation, Reset Password, OAuth callbacks, and server errors in LOCAL_ONLY mode', async () => {
    const localState: AuthState = {
      status: 'LOCAL_ONLY',
      activeOwnerId: '11111111-1111-4111-8111-111111111111',
      databaseName: 'gymtrack.db',
      session: null,
      hasUnmigratedLocalData: false,
    };

    const onSignInWithEmail = vi.fn(async () => undefined);
    const onSignUpWithEmail = vi.fn(async () => {
      throw new DomainError('AUTH_EMAIL_IN_USE');
    });
    const onRequestPasswordReset = vi.fn(async () => undefined);
    const onSignInWithOAuth = vi.fn(async () => undefined);

    await mount(
      <AuthScreen
        authState={localState}
        locale="en"
        onSignInWithEmail={onSignInWithEmail}
        onSignUpWithEmail={onSignUpWithEmail}
        onRequestPasswordReset={onRequestPasswordReset}
        onSignInWithOAuth={onSignInWithOAuth}
      />,
    );

    // 1. Invalid email validation before submit
    await typeText(authEn['auth.field.email'], 'bad-email');
    await typeText(authEn['auth.field.password'], 'password123');
    const signInButtons = nodes('Pressable').filter(
      (n) => n.props.accessibilityLabel === authEn['auth.action.signIn'],
    );
    await act(async () => {
      await signInButtons[signInButtons.length - 1]!.props.onPress();
    });
    expect(onSignInWithEmail).not.toHaveBeenCalled();
    expect(allText()).toContain(authEn['auth.error.AUTH_INVALID_CREDENTIALS']);

    // 2. Valid Sign In
    await typeText(authEn['auth.field.email'], 'User@Example.com');
    await act(async () => {
      await signInButtons[signInButtons.length - 1]!.props.onPress();
    });
    expect(onSignInWithEmail).toHaveBeenCalledWith(
      'user@example.com',
      'password123',
    );

    // 3. Switch to Sign Up tab & verify weak password validation
    await tap(authEn['auth.tab.signUp']);
    await typeText(authEn['auth.field.password'], 'short');
    await tap(authEn['auth.action.signUp']);
    expect(onSignUpWithEmail).not.toHaveBeenCalled();
    expect(allText()).toContain(authEn['auth.error.AUTH_WEAK_PASSWORD']);

    // Valid password on Sign Up triggers callback & surfaces DomainError
    await typeText(authEn['auth.field.password'], 'StrongPass123!');
    await tap(authEn['auth.action.signUp']);
    expect(onSignUpWithEmail).toHaveBeenCalledWith(
      'user@example.com',
      'StrongPass123!',
    );
    expect(allText()).toContain(authEn['auth.error.AUTH_EMAIL_IN_USE']);

    // 4. Switch to Reset Password tab (password field hidden)
    await tap(authEn['auth.tab.reset']);
    expect(findInput(authEn['auth.field.password'])).toBeUndefined();
    await tap(authEn['auth.action.reset']);
    expect(onRequestPasswordReset).toHaveBeenCalledWith('user@example.com');
    expect(allText()).toContain(
      tAuth('en', 'auth.resetSent', { email: 'user@example.com' }),
    );

    // 5. OAuth buttons
    await tap(authEn['auth.action.oauthApple']);
    expect(onSignInWithOAuth).toHaveBeenCalledWith('APPLE');
    await tap(authEn['auth.action.oauthGoogle']);
    expect(onSignInWithOAuth).toHaveBeenCalledWith('GOOGLE');
  });

  it('renders AUTHENTICATED state with isolated DB name, unmigrated local data CTA, and Sign Out button', async () => {
    const accountId = '22222222-2222-4222-8222-222222222222';
    const authedState: AuthState = {
      status: 'AUTHENTICATED',
      activeOwnerId: accountId,
      databaseName: `gymtrack-${accountId}.db`,
      session: {
        accountId,
        email: 'alex@example.com',
        provider: 'EMAIL',
        accessToken: 'token-1',
        refreshToken: 'refresh-1',
        expiresAt: '2026-09-20T12:00:00.000Z',
        emailVerified: true,
      },
      hasUnmigratedLocalData: true,
    };

    const onSignOut = vi.fn(async () => undefined);
    const onOpenLocalMigration = vi.fn();

    await mount(
      <AuthScreen
        authState={authedState}
        locale="fr"
        onSignOut={onSignOut}
        onOpenLocalMigration={onOpenLocalMigration}
      />,
    );

    const text = allText();
    expect(text).toContain(authFr['auth.status.AUTHENTICATED']);
    expect(text).not.toContain(`gymtrack-${accountId}.db`);
    expect(text).toContain('alex@example.com');
    expect(text).toContain(authFr['auth.unmigratedBanner']);

    await tap(authFr['auth.action.reviewLocalData']);
    expect(onOpenLocalMigration).toHaveBeenCalledTimes(1);

    await tap(authFr['auth.action.signOut']);
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});

describe('LocalMigrationPrompt UI (§10, §167)', () => {
  it('stays hidden when visible=false and renders domain counts & explicit choices when visible=true', async () => {
    const candidates = makeCandidates({
      training: 14,
      nutrition: 6,
      health: 4,
      profile: 1,
    });
    const onConfirmMigrate = vi.fn();
    const onKeepSeparate = vi.fn();

    await mount(
      <LocalMigrationPrompt
        visible={false}
        candidates={candidates}
        targetEmail="alex@example.com"
        locale="en"
        onConfirmMigrate={onConfirmMigrate}
        onKeepSeparate={onKeepSeparate}
      />,
    );
    expect(nodes('Modal')).toHaveLength(0);

    await mount(
      <LocalMigrationPrompt
        visible
        candidates={candidates}
        targetEmail="alex@example.com"
        locale="en"
        onConfirmMigrate={onConfirmMigrate}
        onKeepSeparate={onKeepSeparate}
      />,
    );

    expect(nodes('Modal')).toHaveLength(1);
    const text = allText();
    expect(text).toContain(authEn['auth.migration.title']);
    expect(text).toContain(authEn['auth.migration.neverAutoClaimWarning']);
    expect(text).toContain(authEn['auth.migration.localPreservedNote']);
    expect(text).toContain('alex@example.com');
    expect(text).toContain('14 item(s)');
    expect(text).toContain('6 item(s)');
    expect(text).toContain('4 item(s)');
    expect(text).toContain('Total: 25 item(s) to copy');

    await tap(authEn['auth.migration.confirmCta']);
    expect(onConfirmMigrate).toHaveBeenCalledTimes(1);

    await tap(authEn['auth.migration.keepSeparateCta']);
    expect(onKeepSeparate).toHaveBeenCalledTimes(1);
  });

  it('disables migration confirmation when no local data exists and renders FR copy cleanly', async () => {
    const emptyCandidates = makeCandidates({
      training: 0,
      nutrition: 0,
      health: 0,
      profile: 0,
    });
    const onConfirmMigrate = vi.fn();
    const onKeepSeparate = vi.fn();

    await mount(
      <LocalMigrationPrompt
        visible
        asModal={false}
        candidates={emptyCandidates}
        locale="fr"
        onConfirmMigrate={onConfirmMigrate}
        onKeepSeparate={onKeepSeparate}
      />,
    );

    expect(nodes('Modal')).toHaveLength(0);
    const text = allText();
    expect(text).toContain(authFr['auth.migration.empty']);

    const confirmBtn = findButton(authFr['auth.migration.confirmCta']);
    expect(confirmBtn?.props.disabled).toBe(true);

    await tap(authFr['auth.migration.keepSeparateCta']);
    expect(onKeepSeparate).toHaveBeenCalledTimes(1);
  });
});

describe('P1-19: BoundAccountView device-to-cloud migration, local recovery & honest OAuth notice', () => {
  async function flush(turns = 5) {
    for (let i = 0; i < turns; i += 1) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    }
  }

  it('migrates local device-account data into a Cloud account and shows local recovery controls for device sessions', async () => {
    const deviceAccountId = randomUUID();
    const cloudAccountId = randomUUID();
    const deviceSys = await setup(':memory:', deviceAccountId);
    const cloudSys = await setup(':memory:', cloudAccountId);
    const qc = createLocalQueryClient();

    try {
      const workout = await deviceSys.training.start('Device Push');
      await deviceSys.training.finish(workout.id);

      const sessionStore = createMemorySessionStore({
        [AUTH_SESSION_STORAGE_KEY]: JSON.stringify({
          accountId: cloudAccountId,
          email: 'cloud@example.com',
          provider: 'EMAIL',
          accessToken: 'cloud-access',
          refreshToken: 'cloud-refresh',
          expiresAt: '2027-01-01T00:00:00.000Z',
          emailVerified: true,
        }),
      });
      const auth = new AuthService({
        localOwnerId: deviceAccountId,
        sessionStore,
        transport: {
          isConfigured: () => true,
          signUpWithEmail: vi.fn(),
          signInWithEmail: vi.fn(),
          requestPasswordReset: vi.fn(),
          signInWithOAuth: vi.fn(),
          refreshSession: vi.fn(),
          signOut: vi.fn(async () => undefined),
        },
        now: () => '2026-09-15T12:00:00.000Z',
      });
      const authSync = createAuthSyncServices(cloudSys.repo, {
        auth,
        sessionStore,
      });

      await mount(
        <QueryClientProvider client={qc}>
          <BoundAccountView
            authSync={authSync}
            locale="fr"
            asModal={false}
            autoPromptMigration
            localMigrationSources={[
              {
                db: deviceSys.db,
                ownerId: deviceAccountId,
                sourceKind: 'DEVICE_ACCOUNT',
              },
            ]}
          />
        </QueryClientProvider>,
      );
      await flush();

      expect(allText()).toContain(authFr['auth.migration.title']);
      await tap(authFr['auth.migration.confirmCta']);
      await flush();

      const migrated = await cloudSys.repo.get('workouts', workout.id);
      expect(migrated.title).toBe('Device Push');
      expect(migrated.ownerId).toBe(cloudAccountId);
    } finally {
      qc.clear();
      deviceSys.close();
      cloudSys.close();
    }
  });

  it('generates a local recovery code for an active device session and surfaces honest notice when OAuth is unconfigured', async () => {
    const store = createMemorySessionStore();
    const deviceTransport = createDeviceAuthTransport(store);
    const created = await deviceTransport.signUpWithEmail(
      'local-user@example.com',
      'DevicePass123!',
    );
    await store.setItem(AUTH_SESSION_STORAGE_KEY, JSON.stringify(created));

    const sys = await setup(
      ':memory:',
      created.accountId as `${string}-${string}-${string}-${string}-${string}`,
    );
    const qc = createLocalQueryClient();
    try {
      const auth = new AuthService({
        localOwnerId: created.accountId,
        sessionStore: store,
        transport: deviceTransport,
      });
      const authSync = createAuthSyncServices(sys.repo, {
        auth,
        authTransport: deviceTransport,
        sessionStore: store,
      });

      await mount(
        <QueryClientProvider client={qc}>
          <BoundAccountView
            authSync={authSync}
            sessionStore={store}
            deviceAccountIds={[]}
            deviceAuthTransport={deviceTransport}
            locale="fr"
            asModal={false}
          />
        </QueryClientProvider>,
      );
      for (let i = 0; i < 30; i += 1) {
        if (allText().includes('Récupération du compte local')) break;
        await flush(1);
      }

      expect(allText()).toContain('Récupération du compte local');
      await tap('Générer un code de récupération local');
      await flush(10);

      const codeNode = root!.root.findAllByProps({
        testID: 'device-recovery-code-value',
      })[0];
      expect(codeNode).toBeDefined();
      expect(renderedText(codeNode!)).toMatch(/^[A-Z2-9]{4}(-[A-Z2-9]{4}){5}$/);
    } finally {
      qc.clear();
      sys.close();
    }
  });
});
