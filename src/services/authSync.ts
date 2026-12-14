import type { Database } from '../database/connection';
import { isDeviceSession } from '../providers/deviceAuth';
import type { EntityRepository } from '../repositories/entities';
import {
  createExpoSecureSessionStore,
  createSupabaseAuthTransport,
  type AuthTransport,
  type SecureSessionStore,
  type SupabaseAuthTransportConfig,
} from '../providers/supabaseAuth';
import {
  AuthService,
  databaseNameForAccount,
  LOCAL_DATABASE_NAME,
} from './auth';
import {
  getMigrationReceipt,
  hasCompletedMigration,
  inspectLocalMigrationCandidates,
  migrateLocalOwnerToAccount,
  type MigrateLocalOwnerOptions,
} from './accountMigration';
import {
  completeOnboarding,
  getUserProfile,
  saveOnboardingStep,
  skipOnboarding,
  updateUserProfile,
  type SaveOnboardingStepInput,
} from './onboarding';
import type { OnboardingProfilePatch } from '../features/onboarding/model';
import {
  getSyncConflict,
  listOpenSyncConflicts,
  resolveSyncConflict,
  type ResolveSyncConflictInput,
} from '../sync/conflicts';
import {
  compactSyncedOperations,
  deriveSyncDisplayStatus,
  getSyncStatusSummary,
  pushProfileChanges,
  retryFailedOperations,
  syncBidirectional,
  type CompactSyncedOptions,
  type SyncBidirectionalOptions,
  type SyncStatusSummary,
} from '../sync/coordinator';
import {
  pullRemoteChanges,
  listSyncCursors,
  resetSyncCursors,
  type BidirectionalSyncTransport,
} from '../sync/pull';
import type { EntityType } from '../types/entities';
import { DomainError } from '../utils/errors';

export interface AuthSyncServicesOptions {
  authConfig?: SupabaseAuthTransportConfig;
  auth?: AuthService;
  authTransport?: AuthTransport;
  sessionStore?: SecureSessionStore;
  syncTransport?: BidirectionalSyncTransport | null;
  checkUnmigratedLocalData?: (accountId: string) => Promise<boolean>;
}

export function createAuthSyncServices(
  repo: EntityRepository,
  options: AuthSyncServicesOptions = {},
) {
  const db = repo.db;
  const ownerId = repo.ownerId;
  const authTransport =
    options.authTransport ?? createSupabaseAuthTransport(options.authConfig);
  const sessionStore = options.sessionStore ?? createExpoSecureSessionStore();

  const auth =
    options.auth ??
    new AuthService({
      transport: authTransport,
      sessionStore,
      localOwnerId: ownerId,
      checkUnmigratedLocalData: options.checkUnmigratedLocalData,
      now: repo.runtime.now,
    });

  const isCloudConfigured = () =>
    authTransport.isConfigured() && !isDeviceSession(auth.getState().session);

  return {
    repo,
    db,
    ownerId,
    auth,
    localDatabaseName: LOCAL_DATABASE_NAME,
    databaseNameForAccount,

    isCloudConfigured,

    // Account migration (§10, §167)
    inspectLocalMigrationCandidates: (
      localDb: Database = db,
      sourceOwnerId: string = ownerId,
    ) => inspectLocalMigrationCandidates(localDb, sourceOwnerId),
    getMigrationReceipt: (
      targetDb: Database,
      sourceOwnerId: string,
      targetAccountId: string,
    ) => getMigrationReceipt(targetDb, sourceOwnerId, targetAccountId),
    hasCompletedMigration: (
      targetDb: Database,
      sourceOwnerId: string,
      targetAccountId: string,
    ) => hasCompletedMigration(targetDb, sourceOwnerId, targetAccountId),
    migrateLocalOwnerToAccount: (
      localDb: Database,
      targetDb: Database,
      opts: MigrateLocalOwnerOptions,
    ) =>
      migrateLocalOwnerToAccount(localDb, targetDb, {
        now: repo.runtime.now,
        id: repo.runtime.id,
        ...opts,
      }),

    // Onboarding & User Profile (§11)
    getUserProfile: (targetOwnerId: string = ownerId) =>
      getUserProfile(repo, targetOwnerId),
    async backupCompletedProfile() {
      if (!options.syncTransport || !isCloudConfigured()) return;
      if (auth.getState().session?.accountId !== ownerId) return;
      const profile = await getUserProfile(repo, ownerId);
      if (!profile?.onboardingCompleted) return;
      await pushProfileChanges(
        db,
        ownerId,
        options.syncTransport,
        repo.runtime.now,
      );
    },
    async restoreProfile() {
      const current = await getUserProfile(repo, ownerId);
      if (current || !options.syncTransport) return current;
      if (auth.getState().session?.accountId !== ownerId)
        throw new DomainError('AUTH_SESSION_EXPIRED');
      await pullRemoteChanges(db, ownerId, options.syncTransport, {
        entityTypes: ['user_profiles'],
        now: repo.runtime.now,
      });
      return getUserProfile(repo, ownerId);
    },
    saveOnboardingStep: (
      input: SaveOnboardingStepInput,
      targetOwnerId: string = ownerId,
    ) => saveOnboardingStep(db, repo, targetOwnerId, input),
    completeOnboarding: (
      finalPatch?: OnboardingProfilePatch,
      targetOwnerId: string = ownerId,
    ) => completeOnboarding(db, repo, targetOwnerId, finalPatch),
    skipOnboarding: (targetOwnerId: string = ownerId) =>
      skipOnboarding(db, repo, targetOwnerId),
    updateUserProfile: (
      patch: OnboardingProfilePatch,
      targetOwnerId: string = ownerId,
    ) => updateUserProfile(db, repo, targetOwnerId, patch),

    // Bidirectional sync & conflict resolution (§163–§165)
    getSyncStatusSummary: (targetOwnerId: string = ownerId) =>
      getSyncStatusSummary(db, targetOwnerId),
    deriveSyncDisplayStatus: (params: {
      summary: SyncStatusSummary;
      isLocalOnly?: boolean;
      isConfigured?: boolean;
      isOnline?: boolean;
    }) => deriveSyncDisplayStatus(params),
    listOpenSyncConflicts: (targetOwnerId: string = ownerId) =>
      listOpenSyncConflicts(db, targetOwnerId),
    getSyncConflict: (operationId: string, targetOwnerId: string = ownerId) =>
      getSyncConflict(db, targetOwnerId, operationId),
    resolveSyncConflict: (
      input: ResolveSyncConflictInput,
      targetOwnerId: string = ownerId,
    ) =>
      resolveSyncConflict(db, targetOwnerId, {
        now: repo.runtime.now(),
        ...input,
      }),
    listSyncCursors: (targetOwnerId: string = ownerId) =>
      listSyncCursors(db, targetOwnerId),
    resetSyncCursors: (
      entityTypes?: readonly EntityType[],
      targetOwnerId: string = ownerId,
    ) => resetSyncCursors(db, targetOwnerId, entityTypes),
    compactSyncedOperations: (
      compactOptions?: CompactSyncedOptions,
      targetOwnerId: string = ownerId,
    ) => compactSyncedOperations(db, targetOwnerId, compactOptions),
    retryFailedOperations: (targetOwnerId: string = ownerId) =>
      retryFailedOperations(db, targetOwnerId, { now: repo.runtime.now }),
    pullInitialAccountData: async (
      pullOptions?: {
        entityTypes?: readonly EntityType[];
        pageSize?: number;
      },
      targetOwnerId: string = ownerId,
    ) => {
      if (!options.syncTransport || !isCloudConfigured()) return null;
      if (auth.getState().session?.accountId !== targetOwnerId) return null;
      return pullRemoteChanges(db, targetOwnerId, options.syncTransport, {
        now: repo.runtime.now,
        ...pullOptions,
      });
    },
    syncNow: async (
      syncOptions?: SyncBidirectionalOptions,
      targetOwnerId: string = ownerId,
    ) => {
      if (!options.syncTransport || !isCloudConfigured()) return null;
      if (auth.getState().session?.accountId !== targetOwnerId) return null;
      return syncBidirectional(db, targetOwnerId, options.syncTransport, {
        now: repo.runtime.now,
        ...syncOptions,
      });
    },
    syncBidirectional: async (
      transportOverride?: BidirectionalSyncTransport | null,
      syncOptions?: SyncBidirectionalOptions,
      targetOwnerId: string = ownerId,
    ) => {
      const transport = transportOverride ?? options.syncTransport ?? null;
      if (!transport) {
        throw new DomainError('CONFIG_REQUIRED');
      }
      return syncBidirectional(db, targetOwnerId, transport, {
        now: repo.runtime.now,
        ...syncOptions,
      });
    },
  };
}

export type AuthSyncServices = ReturnType<typeof createAuthSyncServices>;
