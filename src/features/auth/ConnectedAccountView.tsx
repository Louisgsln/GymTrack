import { useCallback, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  visitNativeLocalMigrationSources,
  type LocalMigrationSource,
} from './guestDatabase';
import { tAuth } from '../../i18n/auth';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppSession, useServices } from '../../providers/AppProvider';
import {
  isDeviceSession,
  listDeviceAccountIds,
  type DeviceAuthTransport,
} from '../../providers/deviceAuth';
import {
  createExpoSecureSessionStore,
  resolveAvailableOAuthProviders,
  type OAuthIdTokenProvider,
  type OAuthProviderKind,
  type SecureSessionStore,
} from '../../providers/supabaseAuth';
import type { LocalMigrationCandidates } from '../../services/accountMigration';
import { hasUserCreatedLocalData } from '../../services/auth';
import type { AuthSyncServices } from '../../services/authSync';
import { clearRegisteredCompanionSnapshot } from '../../services/gdpr';
import { usePreferences } from '../../store/preferences';
import type { ResolveSyncConflictInput } from '../../sync/conflicts';
import type { BidirectionalSyncTransport } from '../../sync/pull';
import { SYNCABLE_ENTITY_ORDER } from '../../types/authSync';
import type { EntityType } from '../../types/entities';
import { DomainError, reportError } from '../../utils/errors';
import { localDiaryDate } from '../nutrition/calculations';
import type {
  OnboardingProfilePatch,
  OnboardingStepIndex,
} from '../onboarding/model';
import { OnboardingFlow } from '../onboarding/OnboardingFlow';
import { ConflictResolver } from '../sync/ConflictResolver';
import { SyncStatusCard } from '../sync/SyncStatusCard';
import { AuthScreen } from './AuthScreen';
import { LocalMigrationPrompt } from './LocalMigrationPrompt';

export type { LocalMigrationSource } from './guestDatabase';
export type AccountViewSection = 'account' | 'onboarding' | 'sync';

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
  localMigrationSources?: readonly LocalMigrationSource[] | null;
  deviceAccountIds?: readonly string[];
  sessionStore?: SecureSessionStore;
  deviceAuthTransport?: DeviceAuthTransport | null;
  oauthIdTokenProvider?: OAuthIdTokenProvider | null;
  autoPromptMigration?: boolean;
  onLocaleChange?: (locale: 'fr' | 'en') => void;
  onWeightUnitChange?: (unit: 'kg' | 'lb') => void;
  onMigrateLocalData?: () => Promise<void> | void;
  onStepChange?: (step: OnboardingStepIndex) => void;
  onOnboardingFinished?: () => void;
  onMigrationFinished?: () => void;
  onAccountChanged?: () => Promise<void>;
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

function mergeMigrationCandidates(
  fallbackOwnerId: string,
  list: readonly LocalMigrationCandidates[],
): LocalMigrationCandidates {
  const active = list.filter((item) => item.totalEntities > 0);
  if (active.length === 0) {
    return list[0] ?? emptyMigrationCandidates(fallbackOwnerId);
  }
  const tables = {} as Record<EntityType, number>;
  for (const entity of SYNCABLE_ENTITY_ORDER) {
    tables[entity] = 0;
  }
  let totalEntities = 0;
  const domains = { training: 0, nutrition: 0, health: 0, profile: 0 };
  for (const item of active) {
    totalEntities += item.totalEntities;
    domains.training += item.domains.training;
    domains.nutrition += item.domains.nutrition;
    domains.health += item.domains.health;
    domains.profile += item.domains.profile;
    for (const entity of SYNCABLE_ENTITY_ORDER) {
      tables[entity] = (tables[entity] ?? 0) + (item.tables[entity] ?? 0);
    }
  }
  return {
    sourceOwnerId: active[0]!.sourceOwnerId,
    totalEntities,
    tables,
    domains,
  };
}

export function ConnectedAccountView(props: ConnectedAccountViewProps) {
  const { authSync, settings, deviceAuthTransport } = useServices();
  const { reloadAccount } = useAppSession();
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
      deviceAuthTransport={
        props.deviceAuthTransport ?? deviceAuthTransport ?? null
      }
      onAccountChanged={reloadAccount}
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
  localMigrationSources = null,
  deviceAccountIds,
  sessionStore,
  deviceAuthTransport = null,
  oauthIdTokenProvider = null,
  autoPromptMigration = false,
  onLocaleChange,
  onWeightUnitChange,
  onMigrateLocalData,
  onStepChange,
  onOnboardingFinished,
  onMigrationFinished,
  onAccountChanged,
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
  const [retryingFailed, setRetryingFailed] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [showConflicts, setShowConflicts] = useState(false);
  const [resolvingOpId, setResolvingOpId] = useState<string | null>(null);
  const [conflictError, setConflictError] = useState<string | null>(null);
  const [localRecoveryCode, setLocalRecoveryCode] = useState<string | null>(
    null,
  );
  const [localResetOpen, setLocalResetOpen] = useState(false);
  const [localResetEmail, setLocalResetEmail] = useState('');
  const [localResetCode, setLocalResetCode] = useState('');
  const [localResetChallengeIssued, setLocalResetChallengeIssued] = useState<
    string | null
  >(null);
  const [localResetPassword, setLocalResetPassword] = useState('');
  const [localRecoveryError, setLocalRecoveryError] = useState<string | null>(
    null,
  );
  const [localRecoveryInfo, setLocalRecoveryInfo] = useState<string | null>(
    null,
  );
  const [localRecoveryBusy, setLocalRecoveryBusy] = useState(false);

  const availableOAuthProviders = useMemo(
    () => resolveAvailableOAuthProviders(oauthIdTokenProvider),
    [oauthIdTokenProvider],
  );

  const explicitMigrationSources = useMemo(() => {
    const sources: LocalMigrationSource[] = [];
    if (localMigrationSource) {
      sources.push(localMigrationSource);
    }
    if (localMigrationSources) {
      for (const src of localMigrationSources) {
        if (!sources.some((item) => item.ownerId === src.ownerId)) {
          sources.push(src);
        }
      }
    }
    return sources;
  }, [localMigrationSource, localMigrationSources]);

  const resolveDeviceAccountIds = useCallback(async () => {
    if (deviceAccountIds) return [...deviceAccountIds];
    try {
      const store = sessionStore ?? createExpoSecureSessionStore();
      return await listDeviceAccountIds(store);
    } catch {
      return [];
    }
  }, [deviceAccountIds, sessionStore]);

  const queryKey = useMemo(
    () => ['authSync', authSync.ownerId] as const,
    [authSync.ownerId],
  );

  const overviewQuery = useQuery({
    queryKey,
    queryFn: async () => {
      const [authState, profile, syncSummary, conflicts] = await Promise.all([
        onAccountChanged
          ? authSync.auth.getState()
          : authSync.auth.initialize(),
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

        if (explicitMigrationSources.length > 0) {
          const inspectedList = await Promise.all(
            explicitMigrationSources.map((src) => inspectSource(src)),
          );
          const unmigratedList = inspectedList.filter(
            (item) => item.unmigrated,
          );
          migrationCandidates = mergeMigrationCandidates(
            authSync.ownerId,
            (unmigratedList.length > 0 ? unmigratedList : inspectedList).map(
              (item) => item.candidates,
            ),
          );
          hasUnmigratedGuestData =
            hasUnmigratedGuestData || unmigratedList.length > 0;
        } else {
          const knownDeviceIds = await resolveDeviceAccountIds();
          const inspectedList = await visitNativeLocalMigrationSources(
            knownDeviceIds,
            accountId,
            inspectSource,
          );
          if (inspectedList.length > 0) {
            const unmigratedList = inspectedList.filter(
              (item) => item.unmigrated,
            );
            migrationCandidates = mergeMigrationCandidates(
              authSync.ownerId,
              (unmigratedList.length > 0 ? unmigratedList : inspectedList).map(
                (item) => item.candidates,
              ),
            );
            hasUnmigratedGuestData =
              hasUnmigratedGuestData || unmigratedList.length > 0;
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

  const refresh = useCallback(
    async (patch?: OnboardingProfilePatch) => {
      const updates = [queryClient.invalidateQueries({ queryKey })];
      // These tabs can still be mounted below the profile editor. A cleared
      // value also matters, so check the keys, not the values.
      if (patch && 'distanceUnit' in patch) {
        updates.push(
          queryClient.invalidateQueries({
            queryKey: ['run-unit', authSync.ownerId],
          }),
        );
      }
      if (patch && 'allergens' in patch) {
        updates.push(
          queryClient.invalidateQueries({
            queryKey: ['nutrition', 'userAllergens', authSync.ownerId],
          }),
          queryClient.invalidateQueries({
            queryKey: ['planning', 'userAllergens', authSync.ownerId],
          }),
        );
      }
      if (patch && ('weightKg' in patch || 'targetWeightKg' in patch)) {
        updates.push(
          queryClient.invalidateQueries({
            queryKey: ['today', authSync.ownerId],
            predicate: (query) => query.queryKey[3] === 'weight',
          }),
        );
      }
      if (patch && ('targetWeightKg' in patch || 'measurementUnit' in patch)) {
        updates.push(
          queryClient.invalidateQueries({
            queryKey: ['progress', authSync.ownerId, 'body'],
          }),
        );
      }
      await Promise.all(updates);
    },
    [authSync.ownerId, queryClient, queryKey],
  );

  const runAuthAction = useCallback(
    async (action: () => Promise<void>, successMessage?: string) => {
      setAuthBusy(true);
      setAuthErrorCode(null);
      setAuthInfo(null);
      try {
        const previousOwner = authSync.auth.getState().session?.accountId;
        await action();
        if (successMessage) {
          setAuthInfo(successMessage);
        }
        if (
          onAccountChanged &&
          previousOwner !== authSync.auth.getState().session?.accountId
        )
          await onAccountChanged();
        else await refresh();
      } catch (error) {
        reportError('account.auth', error);
        setAuthErrorCode(extractErrorCode(error));
        throw error;
      } finally {
        setAuthBusy(false);
      }
    },
    [authSync.auth, onAccountChanged, refresh],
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
      if (!availableOAuthProviders.includes(provider)) {
        setAuthErrorCode('AUTH_PROVIDER_UNSUPPORTED');
        setAuthInfo(
          locale === 'fr'
            ? 'La connexion native Apple/Google n’est pas activée dans cette version. Utilisez votre e-mail et mot de passe.'
            : 'Native Apple/Google sign-in is not enabled in this build. Please use email and password.',
        );
        return;
      }
      await runAuthAction(async () => {
        const idToken = oauthIdTokenProvider
          ? await oauthIdTokenProvider.getIdToken(provider)
          : undefined;
        await authSync.auth.signInWithOAuth(provider, idToken);
      });
    },
    [
      authSync.auth,
      availableOAuthProviders,
      locale,
      oauthIdTokenProvider,
      runAuthAction,
    ],
  );

  const handleGenerateLocalRecoveryCode = useCallback(async () => {
    const session = authSync.auth.getState().session;
    if (!deviceAuthTransport || !session || !isDeviceSession(session)) return;
    setLocalRecoveryBusy(true);
    setLocalRecoveryError(null);
    setLocalRecoveryInfo(null);
    try {
      const result =
        await deviceAuthTransport.generateLocalRecoveryCode(session);
      setLocalRecoveryCode(result.code);
      setLocalRecoveryInfo(
        locale === 'fr'
          ? 'Conservez ce code hors ligne : il permet de réinitialiser votre mot de passe local sans perdre vos données.'
          : 'Save this code offline: it lets you reset your local password without losing your data.',
      );
    } catch (error) {
      reportError('account.deviceRecoveryCode', error);
      setLocalRecoveryError(tAuth(locale, 'auth.error.UNKNOWN'));
    } finally {
      setLocalRecoveryBusy(false);
    }
  }, [authSync.auth, deviceAuthTransport, locale]);

  const handleIssueLocalResetChallenge = useCallback(async () => {
    if (!deviceAuthTransport) return;
    setLocalRecoveryBusy(true);
    setLocalRecoveryError(null);
    setLocalRecoveryInfo(null);
    try {
      const result =
        await deviceAuthTransport.issueLocalResetChallenge(localResetEmail);
      setLocalResetChallengeIssued(result.challengeCode);
      setLocalResetCode(result.challengeCode);
      setLocalRecoveryInfo(
        locale === 'fr'
          ? `Code de confirmation local généré : ${result.challengeCode}. Saisissez votre nouveau mot de passe pour confirmer.`
          : `Local confirmation code generated: ${result.challengeCode}. Enter your new password to confirm.`,
      );
    } catch (error) {
      reportError('account.deviceResetChallenge', error);
      const code = extractErrorCode(error);
      setLocalRecoveryError(
        code === 'AUTH_INVALID_CREDENTIALS'
          ? tAuth(locale, 'auth.error.AUTH_INVALID_CREDENTIALS')
          : tAuth(locale, 'auth.error.UNKNOWN'),
      );
    } finally {
      setLocalRecoveryBusy(false);
    }
  }, [deviceAuthTransport, localResetEmail, locale]);

  const handleConfirmLocalPasswordReset = useCallback(async () => {
    if (!deviceAuthTransport) return;
    setLocalRecoveryBusy(true);
    setLocalRecoveryError(null);
    setLocalRecoveryInfo(null);
    try {
      if (localResetChallengeIssued) {
        await deviceAuthTransport.confirmLocalResetChallenge(
          localResetEmail,
          localResetCode,
          localResetPassword,
        );
      } else {
        await deviceAuthTransport.resetPasswordWithRecoveryCode(
          localResetEmail,
          localResetCode,
          localResetPassword,
        );
      }
      setLocalResetPassword('');
      setLocalResetCode('');
      setLocalResetChallengeIssued(null);
      setLocalResetOpen(false);
      setLocalRecoveryInfo(
        locale === 'fr'
          ? 'Mot de passe local réinitialisé. Vous pouvez maintenant vous connecter avec votre nouveau mot de passe.'
          : 'Local password reset. You can now sign in with your new password.',
      );
      await refresh();
    } catch (error) {
      reportError('account.deviceResetConfirm', error);
      const code = extractErrorCode(error);
      setLocalRecoveryError(
        code === 'AUTH_WEAK_PASSWORD'
          ? tAuth(locale, 'auth.error.AUTH_WEAK_PASSWORD')
          : code === 'AUTH_SESSION_EXPIRED'
            ? tAuth(locale, 'auth.error.AUTH_SESSION_EXPIRED')
            : tAuth(locale, 'auth.error.AUTH_INVALID_CREDENTIALS'),
      );
    } finally {
      setLocalRecoveryBusy(false);
    }
  }, [
    deviceAuthTransport,
    localResetChallengeIssued,
    localResetCode,
    localResetEmail,
    localResetPassword,
    locale,
    refresh,
  ]);

  const handleSignOut = useCallback(async () => {
    await runAuthAction(async () => {
      await clearRegisteredCompanionSnapshot();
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
          if (source.ownerId === session.accountId) return false;
          const alreadyMigrated = await authSync.hasCompletedMigration(
            authSync.db,
            source.ownerId,
            session.accountId,
          );
          if (alreadyMigrated) return false;
          const candidates = await authSync.inspectLocalMigrationCandidates(
            source.db,
            source.ownerId,
          );
          if (candidates.totalEntities === 0) return false;
          await authSync.migrateLocalOwnerToAccount(source.db, authSync.db, {
            sourceOwnerId: source.ownerId,
            targetAccountId: session.accountId,
            confirmed: true,
          });
          return true;
        };
        if (explicitMigrationSources.length > 0) {
          let migratedAny = false;
          for (const source of explicitMigrationSources) {
            if (await runMigration(source)) {
              migratedAny = true;
            }
          }
          if (!migratedAny) {
            await authSync.migrateLocalOwnerToAccount(
              explicitMigrationSources[0]!.db,
              authSync.db,
              {
                sourceOwnerId: explicitMigrationSources[0]!.ownerId,
                targetAccountId: session.accountId,
                confirmed: true,
              },
            );
          }
        } else {
          const knownDeviceIds = await resolveDeviceAccountIds();
          const results = await visitNativeLocalMigrationSources(
            knownDeviceIds,
            session.accountId,
            runMigration,
          );
          if (!results.some(Boolean)) {
            throw new DomainError('CONFIG_REQUIRED');
          }
        }
      }
      authSync.auth.markLocalDataMigrated();
      setMigrationChoice('dismissed');
      setAuthInfo(t('profileMigrationSuccess'));
      await queryClient.invalidateQueries();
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
    explicitMigrationSources,
    locale,
    onMigrateLocalData,
    onMigrationFinished,
    queryClient,
    resolveDeviceAccountIds,
    t,
  ]);

  const handleSaveStep = useCallback(
    async (step: OnboardingStepIndex, patch: OnboardingProfilePatch) => {
      const profile = await authSync.saveOnboardingStep({ step, patch });
      usePreferences.setState({
        trainingInterest: profile.trainingInterest ?? 'both',
      });
      await refresh(patch);
    },
    [authSync, refresh],
  );

  const handleCompleteOnboarding = useCallback(
    async (draft: OnboardingProfilePatch) => {
      const profile = await authSync.completeOnboarding(draft);
      usePreferences.setState({
        trainingInterest: profile.trainingInterest ?? 'both',
      });
      await refresh(draft);
      onOnboardingFinished?.();
    },
    [authSync, onOnboardingFinished, refresh],
  );

  const handleSkipOnboarding = useCallback(async () => {
    const profile = await authSync.skipOnboarding();
    usePreferences.setState({
      trainingInterest: profile.trainingInterest ?? 'both',
    });
    await refresh();
    onOnboardingFinished?.();
  }, [authSync, onOnboardingFinished, refresh]);

  const handleSyncNow = useCallback(async () => {
    setSyncing(true);
    setSyncError(null);
    try {
      await authSync.syncBidirectional(syncTransport);
      await queryClient.invalidateQueries();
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
  }, [authSync, locale, queryClient, syncTransport]);

  const handleRetryFailed = useCallback(async () => {
    setRetryingFailed(true);
    setSyncError(null);
    try {
      const resetCount = await authSync.retryFailedOperations();
      if (
        resetCount > 0 &&
        isOnline &&
        (syncTransport !== null || authSync.isCloudConfigured())
      ) {
        try {
          await authSync.syncBidirectional(syncTransport);
        } catch (error) {
          reportError('account.sync.retry', error);
          setSyncError(
            error instanceof DomainError && error.code === 'CONFIG_REQUIRED'
              ? tAuth(locale, 'auth.error.CONFIG_REQUIRED')
              : tAuth(locale, 'auth.error.UNKNOWN'),
          );
        }
      }
      await queryClient.invalidateQueries();
    } catch (error) {
      reportError('account.sync.retryFailed', error);
      setSyncError(tAuth(locale, 'auth.error.UNKNOWN'));
    } finally {
      setRetryingFailed(false);
    }
  }, [authSync, isOnline, locale, queryClient, syncTransport]);

  const handleResolveConflict = useCallback(
    async (input: ResolveSyncConflictInput) => {
      setResolvingOpId(input.operationId);
      setConflictError(null);
      try {
        await authSync.resolveSyncConflict(input);
        await queryClient.invalidateQueries();
      } catch (error) {
        reportError('account.conflict', error);
        setConflictError(tAuth(locale, 'auth.error.UNKNOWN'));
      } finally {
        setResolvingOpId(null);
      }
    },
    [authSync, locale, queryClient],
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
            onSignInWithOAuth={
              availableOAuthProviders.length > 0
                ? handleSignInWithOAuth
                : undefined
            }
            onSignOut={handleSignOut}
            onOpenLocalMigration={() => setMigrationChoice('open')}
          />
          {data.authState.status !== 'AUTHENTICATED' &&
          data.authState.status !== 'UNCONFIGURED' &&
          availableOAuthProviders.length === 0 ? (
            <Card>
              <Label muted>
                {locale === 'fr'
                  ? 'Apple / Google Sign-In natif non configuré dans cette version : utilisez la connexion par e-mail et mot de passe.'
                  : 'Native Apple / Google Sign-In is not configured in this build: use email and password sign-in.'}
              </Label>
            </Card>
          ) : null}
          {deviceAuthTransport &&
          data.authState.session &&
          isDeviceSession(data.authState.session) ? (
            <Card>
              <Label large>
                {locale === 'fr'
                  ? 'Récupération du compte local'
                  : 'Local account recovery'}
              </Label>
              <Label muted>
                {locale === 'fr'
                  ? 'Générez un code de récupération local pour réinitialiser votre mot de passe hors ligne sans perdre votre historique.'
                  : 'Generate an offline recovery code so you can reset your local password without losing your history.'}
              </Label>
              <Button
                testID="device-generate-recovery-code"
                secondary
                disabled={localRecoveryBusy}
                title={
                  locale === 'fr'
                    ? 'Générer un code de récupération local'
                    : 'Generate local recovery code'
                }
                onPress={() => {
                  void handleGenerateLocalRecoveryCode();
                }}
              />
              {localRecoveryCode ? (
                <Label testID="device-recovery-code-value">
                  {localRecoveryCode}
                </Label>
              ) : null}
              {localRecoveryInfo ? (
                <Label muted>{localRecoveryInfo}</Label>
              ) : null}
              {localRecoveryError ? (
                <Label muted>{localRecoveryError}</Label>
              ) : null}
            </Card>
          ) : null}
          {deviceAuthTransport && data.authState.status !== 'AUTHENTICATED' ? (
            <Card>
              <Label large>
                {locale === 'fr'
                  ? 'Mot de passe local oublié ?'
                  : 'Forgot local password?'}
              </Label>
              <Label muted>
                {locale === 'fr'
                  ? 'Réinitialisez un compte enregistré sur cet appareil avec un code de récupération ou un code de confirmation local.'
                  : 'Reset a device-only account using a recovery code or a local confirmation code.'}
              </Label>
              <Button
                testID="device-toggle-local-reset"
                secondary
                disabled={localRecoveryBusy}
                title={
                  localResetOpen
                    ? locale === 'fr'
                      ? 'Masquer la réinitialisation locale'
                      : 'Hide local reset'
                    : locale === 'fr'
                      ? 'Réinitialiser mon mot de passe local'
                      : 'Reset my local password'
                }
                onPress={() => {
                  setLocalResetOpen((prev) => !prev);
                  setLocalRecoveryError(null);
                }}
              />
              {localResetOpen ? (
                <>
                  <Field
                    label={
                      locale === 'fr'
                        ? 'E-mail du compte local'
                        : 'Local account email'
                    }
                    value={localResetEmail}
                    onChangeText={setLocalResetEmail}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                  />
                  <Button
                    testID="device-issue-reset-challenge"
                    secondary
                    disabled={localRecoveryBusy}
                    title={
                      locale === 'fr'
                        ? 'Générer un code de confirmation local'
                        : 'Generate local confirmation code'
                    }
                    onPress={() => {
                      void handleIssueLocalResetChallenge();
                    }}
                  />
                  <Field
                    label={
                      locale === 'fr'
                        ? 'Code de récupération ou de confirmation'
                        : 'Recovery or confirmation code'
                    }
                    value={localResetCode}
                    onChangeText={setLocalResetCode}
                    autoCapitalize="characters"
                    autoCorrect={false}
                  />
                  <Field
                    label={
                      locale === 'fr'
                        ? 'Nouveau mot de passe local'
                        : 'New local password'
                    }
                    value={localResetPassword}
                    onChangeText={setLocalResetPassword}
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <Button
                    testID="device-confirm-local-reset"
                    disabled={localRecoveryBusy}
                    title={
                      locale === 'fr'
                        ? 'Confirmer le nouveau mot de passe'
                        : 'Confirm new password'
                    }
                    onPress={() => {
                      void handleConfirmLocalPasswordReset();
                    }}
                  />
                </>
              ) : null}
              {localRecoveryInfo ? (
                <Label muted>{localRecoveryInfo}</Label>
              ) : null}
              {localRecoveryError ? (
                <Label muted>{localRecoveryError}</Label>
              ) : null}
            </Card>
          ) : null}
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
          {!sectionOnly && (
            <Card>
              <Label>
                {data.profile?.onboardingCompleted
                  ? t('profileOnboardingDone')
                  : t('profileOnboardingInProgress')}
              </Label>
            </Card>
          )}
          <OnboardingFlow
            key={data.profile?.onboardingCompleted ? 'completed' : 'draft'}
            initialProfile={data.profile}
            onStepChange={onStepChange}
            locale={locale}
            nowDate={
              nowDate ?? localDiaryDate(new Date(authSync.repo.runtime.now()))
            }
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
            syncing={syncing || retryingFailed}
            locale={locale}
            onSyncNow={handleSyncNow}
            onResolveConflicts={() => setShowConflicts(true)}
            errorMessage={syncError}
          />
          {(data.syncSummary.failedCount ?? 0) > 0 ? (
            <Card>
              <Label muted>
                {locale === 'fr'
                  ? `${data.syncSummary.failedCount} élément(s) ont atteint la limite de tentatives.`
                  : `${data.syncSummary.failedCount} item(s) reached the maximum sync retry limit.`}
              </Label>
              <Button
                secondary
                title={
                  locale === 'fr'
                    ? 'Réessayer les éléments en échec'
                    : 'Retry failed items'
                }
                disabled={retryingFailed || syncing}
                onPress={() => {
                  void handleRetryFailed();
                }}
              />
            </Card>
          ) : null}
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
