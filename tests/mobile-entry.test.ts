import { randomBytes, randomUUID, createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getItemAsync, isAvailableAsync } from 'expo-secure-store';
import { bootstrap, type Services } from '../src/services/bootstrap';
import {
  accountEntry,
  finishAccountSetup,
  readInitialProfile,
} from '../src/services/accountEntry';
import {
  AUTH_SESSION_STORAGE_KEY,
  databaseNameForAccount,
} from '../src/services/auth';
import { applyOnboarding } from '../src/services/applyOnboarding';
import { DEFAULT_MEASUREMENT_TYPES } from '../src/features/progress/body';
import { exerciseCatalog } from '../src/features/training/catalog';
import { defaultMealSlotKeys } from '../src/types/nutrition';
import { resumeFirstRunStep } from '../src/features/onboarding/model';
import { migrate } from '../src/database/migrations';
import { nodeDatabase } from './helpers/database';

const keystore = new Map<string, string>();
let dir: string;
let app: Services | undefined;
vi.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 6,
  isAvailableAsync: vi.fn(async () => true),
  getItemAsync: vi.fn(async (key: string) => keystore.get(key) ?? null),
  setItemAsync: async (key: string, value: string) => {
    keystore.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    keystore.delete(key);
  },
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
  async openDatabaseAsync(name: string) {
    const db = new DatabaseSync(join(dir, name));
    return {
      execAsync: async (sql: string) => db.exec(sql),
      runAsync: async (sql: string, args: SQLInputValue[]) =>
        db.prepare(sql).run(...args),
      getAllAsync: async (sql: string, args: SQLInputValue[]) =>
        db.prepare(sql).all(...args),
      getFirstAsync: async (sql: string, args: SQLInputValue[]) =>
        db.prepare(sql).get(...args) ?? null,
      closeAsync: async () => db.close(),
    };
  },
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
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'gymtrack-entry-'));
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', '');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', '');
  vi.stubGlobal('requestAnimationFrame', () => 1);
});
afterEach(async () => {
  await app?.close();
  app = undefined;
  keystore.clear();
  rmSync(dir, { recursive: true, force: true });
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
async function launch() {
  await app?.close();
  app = undefined;
  app = await bootstrap();
  return app;
}
const credentials = ['member@example.org', 'test-password-123'] as const;
function seedCounts(services: Services) {
  return services.authSync.db.first(`SELECT
    (SELECT COUNT(*) FROM exercises) AS exercises,
    (SELECT COUNT(*) FROM meal_slots) AS meals,
    (SELECT COUNT(*) FROM measurement_types) AS measurements,
    (SELECT COUNT(*) FROM sync_queue) AS pending`);
}

it('seeds only the account once and leaves existing guest activity intact', async () => {
  const guest = await launch();
  expect(await seedCounts(guest)).toEqual({
    exercises: 0,
    meals: 0,
    measurements: 0,
    pending: 0,
  });
  // Simulate a previous release with local workout history.
  const workout = await guest.training.start('Legacy workout');
  await guest.training.finish(workout.id);
  const previous = await seedCounts(guest);
  await guest.authSync.auth.signUpWithEmail(...credentials);
  const account = await launch();
  const expected = {
    exercises: exerciseCatalog.length,
    meals: defaultMealSlotKeys.length,
    measurements: DEFAULT_MEASUREMENT_TYPES.length,
  };
  const seeded = await seedCounts(account);
  expect(seeded).toMatchObject(expected);
  expect((await account.training.state()).history).toHaveLength(0);
  const reopened = await launch();
  expect(await seedCounts(reopened)).toEqual(seeded);
  await reopened.authSync.auth.signOut();
  const signedOut = await launch();
  expect(signedOut.entryStage).toBe('welcome');
  expect(await seedCounts(signedOut)).toEqual(previous);
  expect((await signedOut.training.state()).history[0]?.id).toBe(workout.id);
});

it('retries a first launch after SecureStore becomes available without opening a guest database early', async () => {
  vi.mocked(isAvailableAsync).mockResolvedValueOnce(false);
  await expect(launch()).rejects.toMatchObject({ code: 'AUTH_UNAVAILABLE' });
  expect(readdirSync(dir)).toEqual([]);
  expect((await launch()).entryStage).toBe('welcome');
});

it('keeps the existing session and retries the same account after a keychain read failure', async () => {
  const guest = await launch();
  const { activeOwnerId } = await guest.authSync.auth.signUpWithEmail(
    ...credentials,
  );
  const saved = keystore.get(AUTH_SESSION_STORAGE_KEY);
  expect(saved).toBeTruthy();
  vi.mocked(getItemAsync).mockRejectedValueOnce(
    new Error('Keychain unavailable'),
  );
  await expect(launch()).rejects.toMatchObject({ code: 'AUTH_UNAVAILABLE' });
  expect(keystore.get(AUTH_SESSION_STORAGE_KEY)).toBe(saved);
  const reopened = await launch();
  expect(reopened.authSync.ownerId).toBe(activeOwnerId);
  expect(reopened.entryStage).toBe('onboarding');
});

it('protects the old guest database and resumes a new account up to and after the last step', async () => {
  const guest = await launch();
  expect(guest.entryStage).toBe('welcome');
  await guest.settings.finishWelcome();
  const first = await launch();
  expect(first.entryStage).toBe('welcome');
  const account = await first.authSync.auth.signUpWithEmail(...credentials);
  expect(await accountEntry(first.authSync, first.settings)).toBe('welcome');
  const registered = await launch();
  expect(registered.entryStage).toBe('onboarding');
  expect(registered.authSync.ownerId).toBe(account.activeOwnerId);
  expect(registered.authSync.isCloudConfigured()).toBe(false);
  await expect(
    finishAccountSetup(registered.authSync, registered.settings),
  ).rejects.toMatchObject({ code: 'INVALID_PROFILE' });
  await registered.authSync.saveOnboardingStep({
    step: 0,
    patch: { displayName: 'Alex', locale: 'fr' },
  });
  await registered.authSync.saveOnboardingStep({ step: 1, patch: {} });
  const resumed = await launch();
  expect(resumed.entryStage).toBe('onboarding');
  const draft = await resumed.authSync.restoreProfile();
  expect(draft?.displayName).toBe('Alex');
  expect(resumeFirstRunStep(draft)).toBe(2);
  await applyOnboarding(resumed, {
    displayName: 'Alex',
    fitnessGoal: 'STRENGTH',
    activityLevel: 'ACTIVE',
    liftingExperience: 'BEGINNER',
    weeklySessions: 3,
  });
  // Even interruption between committing the profile and switching navigation is safe.
  const complete = await launch();
  expect(complete.entryStage).toBe('ready');
  await finishAccountSetup(complete.authSync, complete.settings);
  const reopened = await launch();
  expect(reopened.entryStage).toBe('ready');
  expect(reopened.authSync.ownerId).toBe(account.activeOwnerId);
  await reopened.authSync.auth.signOut();
  const out = await launch();
  expect(out.entryStage).toBe('welcome');
  await out.authSync.auth.signUpWithEmail('new@example.org', credentials[1]);
  const other = await launch();
  expect(other.entryStage).toBe('onboarding');
  expect(await other.authSync.getUserProfile()).toBeNull();
  await other.authSync.auth.signOut();
  const login = await launch();
  await login.authSync.auth.signInWithEmail(...credentials);
  const back = await launch();
  expect(back.entryStage).toBe('ready');
  expect((await back.authSync.getUserProfile())?.displayName).toBe('Alex');
});
it('preserves an existing cloud session and legacy account without onboarding when offline', async () => {
  const accountId = randomUUID();
  const old = nodeDatabase(join(dir, databaseNameForAccount(accountId)));
  await migrate(old.db);
  old.close();
  const saved = JSON.stringify({
    provider: 'EMAIL',
    email: credentials[0],
    accountId,
    accessToken: 'cloud',
    refreshToken: 'existing',
    expiresAt: '2020-03-01T10:00:00.000Z',
  });
  keystore.set(AUTH_SESSION_STORAGE_KEY, saved);
  const active = await launch();
  expect(active.authSync.ownerId).toBe(accountId);
  expect(active.entryStage).toBe('ready');
  expect(keystore.get(AUTH_SESSION_STORAGE_KEY)).toBe(saved);
  expect(await active.authSync.getUserProfile()).toBeNull();
});
it('restores a previously synced profile without presenting the questions on another device', async () => {
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://auth.example.org');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', 'fixture');
  const accountId = randomUUID();
  const now = new Date().toISOString();
  const profile = {
    ownerId: accountId,
    id: randomUUID(),
    revision: 2,
    createdAt: now,
    updatedAt: now,
    displayName: 'Alex',
    onboardingStep: 6,
    onboardingCompleted: true,
    completedAt: now,
    locale: 'fr',
  };
  const fetchMock = vi.fn(async () =>
    Response.json([
      {
        id: profile.id,
        owner_id: accountId,
        revision: 2,
        updated_at: now,
        payload: profile,
      },
    ]),
  );
  vi.stubGlobal('fetch', fetchMock);
  keystore.set(
    AUTH_SESSION_STORAGE_KEY,
    JSON.stringify({
      provider: 'EMAIL',
      email: credentials[0],
      accountId,
      accessToken: 'cloud',
      refreshToken: 'existing',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    }),
  );
  const active = await launch();
  expect(await active.authSync.restoreProfile()).toMatchObject(profile);
  expect(fetchMock).toHaveBeenCalledWith(
    'https://auth.example.org/rest/v1/rpc/pull_owner_changes',
    expect.objectContaining({ body: expect.stringContaining('user_profiles') }),
  );
  await finishAccountSetup(active.authSync, active.settings);
  expect((await launch()).entryStage).toBe('ready');
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it('keeps old device accounts accessible after cloud rollout and never sends their passwords online', async () => {
  const guest = await launch();
  const saved = await guest.authSync.auth.signUpWithEmail(...credentials);
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://auth.example.org');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', 'sb_publishable_test');
  const network = vi.fn();
  vi.stubGlobal('fetch', network);
  const active = await launch();
  expect(active.authSync.ownerId).toBe(saved.activeOwnerId);
  expect(active.authSync.isCloudConfigured()).toBe(false);
  await active.authSync.completeOnboarding({ displayName: 'Alex' });
  await active.authSync.backupCompletedProfile();
  await active.authSync.auth.signOut();
  const login = await launch();
  expect(login.authSync.isCloudConfigured()).toBe(true);
  await login.authSync.auth.signInWithEmail(...credentials, true);
  expect((await launch()).authSync.ownerId).toBe(saved.activeOwnerId);
  expect(network).not.toHaveBeenCalled();
});

it('backs up only a completed cloud profile in revision order and leaves the rest of the account local', async () => {
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://auth.example.org');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', 'sb_publishable_test');
  const accountId = randomUUID();
  keystore.set(
    AUTH_SESSION_STORAGE_KEY,
    JSON.stringify({
      provider: 'EMAIL',
      email: credentials[0],
      accountId,
      accessToken: 'cloud',
      refreshToken: 'existing',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    }),
  );
  const request = vi.fn(async (_url: string, _init: RequestInit) =>
    Response.json('APPLIED'),
  );
  vi.stubGlobal('fetch', request);
  const active = await launch();
  const { authSync } = active;
  await authSync.saveOnboardingStep({
    step: 0,
    patch: { displayName: 'Alex' },
  });
  await authSync.backupCompletedProfile();
  expect(request).not.toHaveBeenCalled();

  await applyOnboarding(active, {
    displayName: 'Alex',
    fitnessGoal: 'STRENGTH',
    activityLevel: 'ACTIVE',
    liftingExperience: 'BEGINNER',
    weeklySessions: 3,
    weightKg: 76,
  });
  await finishAccountSetup(authSync, active.settings);
  const otherOperations = () =>
    authSync.db.all(
      "SELECT operation_id, status FROM sync_queue WHERE entity_type <> 'user_profiles' ORDER BY rowid",
    );
  const before = await otherOperations();
  expect(before.length).toBeGreaterThan(0);
  await Promise.all([
    authSync.backupCompletedProfile(),
    authSync.backupCompletedProfile(),
  ]);
  await authSync.backupCompletedProfile();
  expect(request).toHaveBeenCalledTimes(2);
  for (const [revision, [url, init]] of request.mock.calls.entries()) {
    expect(url).toBe(
      'https://auth.example.org/rest/v1/rpc/apply_local_operation',
    );
    expect(JSON.parse(String(init.body))).toMatchObject({
      p_entity_type: 'user_profiles',
      p_base_revision: revision,
      p_payload: { ownerId: accountId, onboardingCompleted: revision === 1 },
    });
  }
  expect(await otherOperations()).toEqual(before);
  expect((await authSync.getSyncStatusSummary()).lastSyncedAt).toBeNull();
  await authSync.updateUserProfile({ displayName: 'Updated' });
  await authSync.auth.signOut();
  request.mockClear();
  await authSync.backupCompletedProfile();
  expect(request).not.toHaveBeenCalled();
});

it('allows setup without a deployed profile RPC but never interprets denied access as a blank profile', async () => {
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_URL', 'https://auth.example.org');
  vi.stubEnv('EXPO_PUBLIC_SUPABASE_ANON_KEY', 'sb_publishable_test');
  const accountId = randomUUID();
  keystore.set(
    AUTH_SESSION_STORAGE_KEY,
    JSON.stringify({
      provider: 'EMAIL',
      email: credentials[0],
      accountId,
      accessToken: 'cloud',
      refreshToken: 'existing',
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    }),
  );
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ code: 'PGRST202' }, { status: 404 }),
      )
      .mockResolvedValueOnce(Response.json({ code: '42501' }, { status: 403 })),
  );
  const active = await launch();
  await expect(readInitialProfile(active.authSync)).resolves.toEqual({
    profile: null,
    pendingSchema: true,
  });
  await expect(readInitialProfile(active.authSync)).rejects.toMatchObject({
    httpStatus: 403,
  });
  expect(active.authSync.auth.getState().session?.accountId).toBe(accountId);
});
