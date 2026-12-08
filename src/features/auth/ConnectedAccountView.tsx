import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button, Card, Label, Row } from '../../components/ui';
import type { Database } from '../../database/connection';
import { tAuth } from '../../i18n/auth';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import type { OAuthProviderKind } from '../../providers/supabaseAuth';
import type { LocalMigrationCandidates } from '../../services/accountMigration';
import {
  hasUserCreatedLocalData,
  LOCAL_DATABASE_NAME,
} from '../../services/auth';
import type { AuthSyncServices } from '../../services/authSync';
import { usePreferences } from '../../store/preferences';
import type { ResolveSyncConflictInput } from '../../sync/conflicts';
import type { BidirectionalSyncTransport } from '../../sync/pull';
import { SYNCABLE_ENTITY_ORDER } from '../../types/authSync';
import type { EntityType } from '../../types/entities';
import { DomainError, reportError } from '../../utils/errors';
import type {
  OnboardingProfilePatch,
  OnboardingStepIndex,
} from '../onboarding/model';
import { OnboardingFlow } from '../onboarding/OnboardingFlow';
import { ConflictResolver } from '../sync/ConflictResolver';
import { SyncStatusCard } from '../sync/SyncStatusCard';
import { AuthScreen } from './AuthScreen';
import { LocalMigrationPrompt } from './LocalMigrationPrompt';

export type AccountViewSection = 'account' | 'onboarding' | 'sync';

export interface LocalMigrationSource {
  db: Database;
  ownerId: string;
}

export interface BoundAccountViewProps {
  authSync: AuthSyncServices;
  sectionOnly?: boolean;
  initialSection?: AccountViewSection;
  locale?: 'fr' | 'en';
  nowDate?: string;
  isOnline?: boolean;
  asModal?: boolean;
  syncTransport?: BidirectionalSyncTransport | null;
  localMigrationSource?: LocalMigrationSource | null;
  autoPromptMigration?: boolean;
  onLocaleChange?: (locale: 'fr' | 'en') => void;
  onWeightUnitChange?: (unit: 'kg' | 'lb') => void;
  onMigrateLocalData?: () => Promise<void> | void;
  onOnboardingFinished?: () => void;
  onMigrationFinished?: () => void;
}

export type ConnectedAccountViewProps = Omit<
  BoundAccountViewProps,
  'authSync' | 'onLocaleChange' | 'onWeightUnitChange'
>;

function emptyMigrationCandidates(
  sourceOwnerId: string,
): LocalMigrationCandidates {
  const tables = {} as Record<EntityType, number>;
  for (const entity of SYNCABLE_ENTITY_ORDER) {
    tables[entity] = 0;
  }
  return {
    sourceOwnerId,
    totalEntities: 0,
    tables,
    domains: { training: 0, nutrition: 0, health: 0, profile: 0 },
  };
}

async function withNativeLocalGuestDb<T>(
  work: (source: LocalMigrationSource) => Promise<T>,
): Promise<T | null> {
  let reader: { closeAsync(): Promise<void> } | null = null;
  let writer: { closeAsync(): Promise<void> } | null = null;
  try {
    const sqliteMod = await import('expo-sqlite');
    if (typeof sqliteMod.openDatabaseAsync !== 'function') {
      return null;
    }
    const { expoDatabase } = await import('../../database/expo');
    const { migrate } = await import('../../database/migrations');
    const r = await sqliteMod.openDatabaseAsync(LOCAL_DATABASE_NAME, {
      useNewConnection: true,
    });
    reader = r;
    const w = await sqliteMod.openDatabaseAsync(LOCAL_DATABASE_NAME, {
      useNewConnection: true,
    });
    writer = w;
    const localDb = expoDatabase(r, w);
    await migrate(localDb);
    const stored = await localDb.first<{ value: string }>(
      "SELECT value FROM local_settings WHERE key='local_owner_id'",
    );
    const parsedOwner = stored ? z.uuid().safeParse(stored.value) : null;
    if (!parsedOwner || !parsedOwner.success) {
      return null;
    }
    return await work({ db: localDb, ownerId: parsedOwner.data });
  } catch {
    return null;
  } finally {
    await writer?.closeAsync().catch(() => {});
    await reader?.closeAsync().catch(() => {});
  }
}

export function ConnectedAccountView(props: ConnectedAccountViewProps) {
  const { authSync, settings } = useServices();
  const handleLocaleChange = useCallback(
    (nextLocale: 'fr' | 'en') => {
      const next = { ...usePreferences.getState(), locale: nextLocale };
      usePreferences.setState(next);
      void settings.save(next).catch((error: unknown) => {
        reportError('profile.locale', error);
      });
    },
    [settings],
  );
  const handleWeightUnitChange = useCallback(
    (nextWeightUnit: 'kg' | 'lb') => {
      const next = { ...usePreferences.getState(), weightUnit: nextWeightUnit };
      usePreferences.setState(next);
      void settings.save(next).catch((error: unknown) => {
        reportError('profile.weightUnit', error);
      });
    },
    [settings],
  );
  return (
    <BoundAccountView
      {...props}
      authSync={authSync}
      onLocaleChange={handleLocaleChange}
      onWeightUnitChange={handleWeightUnitChange}
    />
  );
}

function extractErrorCode(error: unknown): string {
  return error instanceof DomainError ? error.code : 'UNKNOWN';
}

export function BoundAccountView({
  authSync,
  initialSection = 'account',
  sectionOnly = false,
  locale: localeProp,
  nowDate,
  isOnline = true,
  asModal = true,
  syncTransport = null,
  localMigrationSource = null,
  autoPromptMigration = false,
  onLocaleChange,
  onWeightUnitChange,
  onMigrateLocalData,
  onOnboardingFinished,
  onMigrationFinished,
}: BoundAccountViewProps) {
  const t = useTranslation();
  const storeLocale = usePreferences((state) => state.locale);
  const locale = localeProp ?? storeLocale;
  const queryClient = useQueryClient();

  const [section, setSection] = useState<AccountViewSection>(initialSection);
  const [authBusy, setAuthBusy] = useState(false);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [migrationChoice, setMigrationChoice] = useState<
    'open' | 'dismissed' | null
  >(null);
  const [migrating, setMigrating] = useState(false);
  const [migrationError, setMigrationError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [showConflicts, setShowConflicts] = useState(false);
  const [resolvingOpId, setResolvingOpId] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);

  const queryKey = useMemo(
    () => ['authSync', authSync.ownerId] as const,
    [authSync.ownerId],
  );

  const overviewQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const [authState, profile, syncSummary, conflicts] = await Promise.all([
        authSync.auth.initialize(),
        authSync.getUserProfile(),
        authSync.getSyncStatusSummary(),
        authSync.listOpenSyncConflicts(),
      ]);

      let migrationCandidates = emptyMigrationCandidates(authSync.ownerId);
      let hasUnmigratedGuestData = authState.hasUnmigratedLocalData;

      if (authState.session) {
        const accountId = authState.session.accountId;
        const inspectSource = async (source: LocalMigrationSource) => {
          if (source.ownerId === accountId) {
            return {
              candidates: emptyMigrationCandidates(source.ownerId),
              unmigrated: false,
            };
          }
          const alreadyMigrated = await authSync.hasCompletedMigration(
            authSync.db,
            source.ownerId,
            accountId,
          );
          if (alreadyMigrated) {
            return {
              candidates: emptyMigrationCandidates(source.ownerId),
              unmigrated: false,
            };
          }
          const candidates = await authSync.inspectLocalMigrationCandidates(
            source.db,
            source.ownerId,
          );
          return {
            candidates,
            unmigrated: hasUserCreatedLocalData(candidates),
          };
        };

        if (localMigrationSource) {
          const inspected = await inspectSource(localMigrationSource);
          migrationCandidates = inspected.candidates;
          hasUnmigratedGuestData =
            hasUnmigratedGuestData || inspected.unmigrated;
        } else {
          const inspected = await withNativeLocalGuestDb(inspectSource);
          if (inspected) {
            migrationCandidates = inspected.candidates;
            hasUnmigratedGuestData =
              hasUnmigratedGuestData || inspected.unmigrated;
          } else {
            migrationCandidates =
              await authSync.inspectLocalMigrationCandidates();
          }
        }
      } else {
        migrationCandidates = await authSync.inspectLocalMigrationCandidates();
      }

      const effectiveAuthState =
        authState.status === 'AUTHENTICATED' && hasUnmigratedGuestData
          ? { ...authState, hasUnmigratedLocalData: true }
          : authState;

      return {
        authState: effectiveAuthState,
        profile,
        syncSummary,
        conflicts,
        migrationCandidates,
        hasUnmigratedGuestData,
      };
    },
  });

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey });
    await overviewQuery.refetch();
  }, [overviewQuery, queryClient, queryKey]);

  const runAuthAction = useCallback(
    async (action: () => Promise<void>, successMessage?: string) => {
      setAuthBusy(true);
      setAuthErrorCode(null);
      setAuthInfo(null);
      try {
        await action();
        if (successMessage) {
          setAuthInfo(successMessage);
        }
        await refresh();
      } catch (error) {
        reportError('account.auth', error);
        setAuthErrorCode(extractErrorCode(error));
        throw error;
      } finally {
        setAuthBusy(false);
      }
    },
    [refresh],
  );

  const handleSignInWithEmail = useCallback(
    async (email: string, password: string) => {
      await runAuthAction(async () => {
        await authSync.auth.signInWithEmail(email, password);
      });
    },
    [authSync.auth, runAuthAction],
  );

  const handleSignUpWithEmail = useCallback(
    async (email: string, password: string) => {
      await runAuthAction(async () => {
        await authSync.auth.signUpWithEmail(email, password);
      });
    },
    [authSync.auth, runAuthAction],
  );

  const handleRequestPasswordReset = useCallback(
    async (email: string) => {
      await runAuthAction(
        async () => {
          await authSync.auth.requestPasswordReset(email);
        },
        tAuth(locale, 'auth.resetSent', { email }),
      );
    },
    [authSync.auth, locale, runAuthAction],
  );

  const handleSignInWithOAuth = useCallback(
    async (provider: OAuthProviderKind) => {
      await runAuthAction(async () => {
        await authSync.auth.signInWithOAuth(provider);
      });
    },
    [authSync.auth, runAuthAction],
  );

  const handleSignOut = useCallback(async () => {
    await runAuthAction(async () => {
      await authSync.auth.signOut();
    });
  }, [authSync.auth, runAuthAction]);

  const handleConfirmMigrate = useCallback(async () => {
    setMigrating(true);
    setMigrationError(null);
    try {
      if (onMigrateLocalData) {
        await onMigrateLocalData();
      } else {
        const session = authSync.auth.getState().session;
        if (!session) {
          throw new DomainError('CONFIG_REQUIRED');
        }
        const runMigration = async (source: LocalMigrationSource) => {
          await authSync.migrateLocalOwnerToAccount(source.db, authSync.db, {
            sourceOwnerId: source.ownerId,
            targetAccountId: session.accountId,
            confirmed: true,
          });
          return true;
        };
        if (localMigrationSource) {
          await runMigration(localMigrationSource);
        } else {
          const ran = await withNativeLocalGuestDb(runMigration);
          if (!ran) {
            throw new DomainError('CONFIG_REQUIRED');
          }
        }
      }
      authSync.auth.markLocalDataMigrated();
      setMigrationChoice('dismissed');
      setAuthInfo(t('profileMigrationSuccess'));
      await queryClient.invalidateQueries();
      await refresh();
      onMigrationFinished?.();
    } catch (error) {
      reportError('account.migration', error);
      setMigrationError(
        error instanceof DomainError && error.code === 'CONFIG_REQUIRED'
          ? tAuth(locale, 'auth.error.CONFIG_REQUIRED')
          : tAuth(locale, 'auth.error.UNKNOWN'),
      );
    } finally {
      setMigrating(false);
    }
  }, [
    authSync,
    locale,
    localMigrationSource,
    onMigrateLocalData,
    onMigrationFinished,
    queryClient,
    refresh,
    t,
  ]);

  const handleSaveStep = useCallback(
    async (step: OnboardingStepIndex, patch: OnboardingProfilePatch) => {
      await authSync.saveOnboardingStep({ step, patch });
      await refresh();
    },
    [authSync, refresh],
  );

  const handleCompleteOnboarding = useCallback(
    async (draft: OnboardingProfilePatch) => {
      await authSync.completeOnboarding(draft);
      await refresh();
      onOnboardingFinished?.();
    },
    [authSync, onOnboardingFinished, refresh],
  );

  const handleSkipOnboarding = useCallback(async () => {
    await authSync.skipOnboarding();
    await refresh();
    onOnboardingFinished?.();
  }, [authSync, onOnboardingFinished, refresh]);

  const handleSyncNow = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      await authSync.syncBidirectional(syncTransport);
      await refresh();
    } catch (error) {
      reportError('account.sync', error);
      setSyncError(
        error instanceof DomainError && error.code === 'CONFIG_REQUIRED'
          ? tAuth(locale, 'auth.error.CONFIG_REQUIRED')
          : tAuth(locale, 'auth.error.UNKNOWN'),
      );
    } finally {
      setSyncing(false);
    }
  }, [authSync, locale, refresh, syncTransport]);

  const handleResolveConflict = useCallback(
    async (input: ResolveSyncConflictInput) => {
      setResolvingOpId(input.operationId);
      setConflictError(null);
      try {
        await authSync.resolveSyncConflict(input);
        await refresh();
      } catch (error) {
        reportError('account.conflict', error);
        setConflictError(tAuth(locale, 'auth.error.UNKNOWN'));
      } finally {
        setResolvingOpId(null);
      }
    },
    [authSync, locale, refresh],
  );

  const data = overviewQuery.data;
  const migrationVisible =
    migrationChoice === 'open' ||
    (migrationChoice === null &&
      autoPromptMigration &&
      Boolean(data?.hasUnmigratedGuestData));

  return (
    <View style={{ gap: 12 }}>
      {!sectionOnly && (
        <Row>
          <Button
            title={t('profileTabAccount')}
            secondary={section !== 'account'}
            onPress={() => setSection('account')}
          />
          <Button
            title={t('profileTabOnboarding')}
            secondary={section !== 'onboarding'}
            onPress={() => setSection('onboarding')}
          />
          <Button
            title={t('profileTabSync')}
            secondary={section !== 'sync'}
            onPress={() => setSection('sync')}
          />
        </Row>
      )}

      {!data ? (
        <Card>
          <Label muted>{t('loading')}</Label>
        </Card>
      ) : null}

      {data && section === 'account' ? (
        <>
          <AuthScreen
            authState={data.authState}
            locale={locale}
            busy={authBusy}
            errorCode={authErrorCode}
            infoMessage={authInfo}
            onSignInWithEmail={handleSignInWithEmail}
            onSignUpWithEmail={handleSignUpWithEmail}
            onRequestPasswordReset={handleRequestPasswordReset}
            onSignInWithOAuth={handleSignInWithOAuth}
            onSignOut={handleSignOut}
            onOpenLocalMigration={() => setMigrationChoice('open')}
          />
          <LocalMigrationPrompt
            visible={migrationVisible}
            candidates={data.migrationCandidates}
            targetEmail={data.authState.session?.email ?? null}
            locale={locale}
            busy={migrating}
            errorMessage={migrationError}
            asModal={asModal}
            onConfirmMigrate={handleConfirmMigrate}
            onKeepSeparate={() => {
              setMigrationChoice('dismissed');
              onMigrationFinished?.();
            }}
          />
        </>
      ) : null}

      {data && section === 'onboarding' ? (
        <>
          <Card>
            <Label>
              {data.profile?.onboardingCompleted
                ? t('profileOnboardingDone')
                : t('profileOnboardingInProgress')}
            </Label>
          </Card>
          <OnboardingFlow
            initialProfile={data.profile}
            locale={locale}
            nowDate={nowDate ?? authSync.repo.runtime.now().slice(0, 10)}
            onSaveStep={handleSaveStep}
            onComplete={handleCompleteOnboarding}
            onSkipAll={handleSkipOnboarding}
            onLocaleChange={onLocaleChange}
            onWeightUnitChange={onWeightUnitChange}
          />
        </>
      ) : null}

      {data && section === 'sync' ? (
        <>
          <SyncStatusCard
            status={authSync.deriveSyncDisplayStatus({
              summary: data.syncSummary,
              isLocalOnly: data.authState.status === 'LOCAL_ONLY',
              isConfigured: authSync.isCloudConfigured(),
              isOnline,
            })}
            summary={data.syncSummary}
            syncing={syncing}
            locale={locale}
            onSyncNow={handleSyncNow}
            onResolveConflicts={() => setShowConflicts(true)}
            errorMessage={syncError}
          />
          {showConflicts || data.conflicts.length > 0 ? (
            <ConflictResolver
              conflicts={data.conflicts}
              onResolve={handleResolveConflict}
              resolvingOperationId={resolvingOpId}
              errorMessage={conflictError}
              locale={locale}
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}
