import type { EntityRepository } from '../repositories/entities';
import {
  assertServerVerifiedGrant,
  unconfiguredBillingProvider,
  type BillingProvider,
} from '../providers/billing';
import {
  listActivityAdjustments,
  syncHealthPlatformData,
  unconfiguredAppleHealthAdapter,
  unconfiguredHealthConnectAdapter,
  type HealthPlatformAdapter,
  type SyncHealthPlatformOptions,
} from '../providers/healthIntegration';
import {
  connectIntegration,
  createDefaultPartnerAdapters,
  disconnectIntegration,
  getHealthConnection,
  listHealthConnections,
  type ConnectIntegrationInput,
  type PartnerIntegrationAdapter,
  type PartnerIntegrationProviderId,
} from '../providers/partnerIntegration';
import type {
  ConsentType,
  Entitlement,
  FeatureFlagCacheRecord,
  FeatureFlagKey,
  HealthIntegrationProviderId,
  SearchHistoryScope,
  StorageBucket,
  Subscription,
} from '../types/ecosystemPlatform';
import {
  AnalyticsService,
  ErrorTracker,
  scrubTelemetryPayload,
  type AnalyticsSink,
  type ErrorTrackerTransport,
} from './analyticsTelemetry';
import {
  enqueueBackgroundJob,
  listBackgroundJobs,
  NotificationSchedulingFacade,
  runPendingBackgroundJobs,
  type BackgroundJobHandlers,
  type EnqueueBackgroundJobInput,
  type ListBackgroundJobsOptions,
} from './backgroundJobs';
import {
  exportDiaryCsv,
  exportUserDataJson,
  exportWorkoutsCsv,
  generatePrintableReportHtml,
  importExportedData,
  serializeUserDataExportJson,
  type ExportUserDataJsonOptions,
  type ImportExportedDataOptions,
  type PrintableReportOptions,
  type UserDataExportJson,
} from './dataExport';
import {
  commitNutritionImport,
  commitWorkoutImport,
  previewGymTrackJsonImport,
  previewNutritionCsvImport,
  previewWorkoutCsvImport,
  type ImportedNutritionItem,
  type ImportedWorkoutSetItem,
} from './dataImport';
import {
  DATA_RETENTION_POLICY,
  hasConsent,
  listActiveConsents,
  listConsentHistory,
  recordConsent,
  requestAccountDeletion,
  revokeConsent,
  type RecordConsentInput,
  type RequestAccountDeletionInput,
} from './gdpr';
import {
  clearSearchHistory,
  createDebouncedAbortableSearch,
  listSearchHistory,
  recordSearchHistory,
  SqliteGlobalSearchProvider,
  type GlobalSearchQuery,
  type SearchEngineProvider,
} from './globalSearch';
import {
  buildDeepLink,
  buildShareCard,
  dismissFeatureDiscoveryTip,
  evaluateAllergenWarnings,
  getHomePreferences,
  getPendingFeatureDiscoveryTips,
  parseDeepLink,
  renderShareCardSvg,
  saveHomePreferences,
  type BuildShareCardInput,
  type HomePreferencesPatch,
} from './personalization';
import type { RestNotifications } from './restNotifications';
import {
  assertOwnerStoragePath,
  buildOwnerStoragePath,
  getStorageBucketPolicy,
  listStorageBucketPolicies,
  STORAGE_BUCKET_POLICIES,
  UnconfiguredSignedUrlProvider,
  validateSecureImagePayload,
  type SignedUrlProvider,
  type ValidateSecureImagePayloadInput,
} from './storageSecurity';
import {
  applyServerPulledEntitlements,
  applyServerPulledSubscription,
  clearFeatureFlagCache,
  evaluateAllFeatureFlags,
  getActiveSubscription,
  isFeatureEnabled,
  listFeatureFlagsCache,
  listOwnerEntitlements,
  TIER_DEFAULT_FEATURES,
  upsertFeatureFlagCache,
} from './subscriptions';
import {
  buildWatchSyncSnapshot,
  buildWidgetSnapshots,
} from './wearablesWidgets';

export interface CreateEcosystemPlatformOptions {
  eraseOwnerMedia?: (ownerId: string) => Promise<void>;
  appleHealthAdapter?: HealthPlatformAdapter;
  healthConnectAdapter?: HealthPlatformAdapter;
  partnerAdapters?: Record<
    PartnerIntegrationProviderId,
    PartnerIntegrationAdapter
  >;
  billingProvider?: BillingProvider;
  signedUrlProvider?: SignedUrlProvider;
  searchProvider?: SearchEngineProvider;
  analyticsSink?: AnalyticsSink;
  errorTrackerDsn?: string;
  errorTrackerTransport?: ErrorTrackerTransport;
  restNotifications?: Pick<RestNotifications, 'getSnapshot' | 'reconcile'>;
}

/**
 * Unified owner-bound Wave 8 Ecosystem & Platform facade exposing integrations,
 * wearables/widgets, subscriptions/flags/billing, GDPR/export/import/storage security,
 * global search, telemetry, background jobs, notification scheduling, and personalization.
 */
export function createEcosystemPlatformServices(
  repo: EntityRepository,
  options: CreateEcosystemPlatformOptions = {},
) {
  const db = repo.db;
  const ownerId = repo.ownerId;

  const appleHealthAdapter =
    options.appleHealthAdapter ?? unconfiguredAppleHealthAdapter;
  const healthConnectAdapter =
    options.healthConnectAdapter ?? unconfiguredHealthConnectAdapter;
  const partnerAdapters =
    options.partnerAdapters ?? createDefaultPartnerAdapters();
  const billingProvider =
    options.billingProvider ?? unconfiguredBillingProvider;
  const signedUrlProvider =
    options.signedUrlProvider ?? new UnconfiguredSignedUrlProvider();
  const searchProvider =
    options.searchProvider ?? new SqliteGlobalSearchProvider(db, repo, ownerId);

  const analytics = new AnalyticsService({
    db,
    ownerId,
    sink: options.analyticsSink,
    now: () => repo.runtime.now(),
  });
  const errorTracker = new ErrorTracker({
    dsn: options.errorTrackerDsn,
    transport: options.errorTrackerTransport,
    now: () => repo.runtime.now(),
  });
  const notificationFacade = new NotificationSchedulingFacade({
    db,
    repo,
    ownerId,
    restNotifications: options.restNotifications,
    now: () => repo.runtime.now(),
  });

  return {
    repo,
    db,
    ownerId,

    integrations: {
      appleHealthAdapter,
      healthConnectAdapter,
      partnerAdapters,
      listConnections: () => listHealthConnections(repo, ownerId),
      getConnection: (provider: HealthIntegrationProviderId) =>
        getHealthConnection(repo, ownerId, provider),
      connect: (input: ConnectIntegrationInput) =>
        connectIntegration(db, repo, ownerId, input),
      disconnect: (provider: HealthIntegrationProviderId) =>
        disconnectIntegration(repo, ownerId, provider),
      syncHealthPlatform: (input: SyncHealthPlatformOptions) =>
        syncHealthPlatformData(db, repo, ownerId, input),
      listActivityAdjustments: (diaryDate?: string) =>
        listActivityAdjustments(repo, ownerId, diaryDate),
    },

    wearablesWidgets: {
      buildWatchSyncSnapshot: (diaryDate: string) =>
        buildWatchSyncSnapshot(repo, ownerId, diaryDate),
      buildWidgetSnapshots: (diaryDate: string) =>
        buildWidgetSnapshots(repo, ownerId, diaryDate),
    },

    billing: {
      provider: billingProvider,
      assertServerVerifiedGrant,
    },

    subscriptions: {
      tierDefaultFeatures: TIER_DEFAULT_FEATURES,
      getActive: () => getActiveSubscription(repo, ownerId),
      listEntitlements: () => listOwnerEntitlements(repo, ownerId),
      applyServerPulledSubscription: (subscription: Subscription) =>
        applyServerPulledSubscription(db, ownerId, subscription),
      applyServerPulledEntitlements: (entitlements: readonly Entitlement[]) =>
        applyServerPulledEntitlements(db, ownerId, entitlements),
      upsertFeatureFlagCache: (flag: FeatureFlagCacheRecord) =>
        upsertFeatureFlagCache(db, flag),
      listFeatureFlagsCache: () => listFeatureFlagsCache(db, ownerId),
      clearFeatureFlagCache: (flagKey?: FeatureFlagKey) =>
        clearFeatureFlagCache(db, ownerId, flagKey),
      isFeatureEnabled: (flagKey: FeatureFlagKey, nowIso?: string) =>
        isFeatureEnabled(db, repo, ownerId, flagKey, nowIso),
      evaluateAllFlags: (nowIso?: string) =>
        evaluateAllFeatureFlags(db, repo, ownerId, nowIso),
    },

    storageSecurity: {
      policies: STORAGE_BUCKET_POLICIES,
      getPolicy: getStorageBucketPolicy,
      listPolicies: listStorageBucketPolicies,
      signedUrlProvider,
      buildOwnerPath: (bucket: StorageBucket, objectId: string, ext: string) =>
        buildOwnerStoragePath(bucket, ownerId, objectId, ext),
      assertOwnerPath: (bucket: StorageBucket, path: string) =>
        assertOwnerStoragePath(bucket, ownerId, path),
      validateSecureImagePayload: (input: ValidateSecureImagePayloadInput) =>
        validateSecureImagePayload(input),
    },

    gdpr: {
      retentionPolicy: DATA_RETENTION_POLICY,
      recordConsent: (input: RecordConsentInput) =>
        recordConsent(repo, ownerId, input),
      revokeConsent: (consentType: ConsentType, opts?: { nowIso?: string }) =>
        revokeConsent(repo, ownerId, consentType, opts),
      listActiveConsents: () => listActiveConsents(repo, ownerId),
      listConsentHistory: () => listConsentHistory(repo, ownerId),
      hasConsent: (consentType: ConsentType) =>
        hasConsent(repo, ownerId, consentType),
      requestAccountDeletion: (input: RequestAccountDeletionInput) =>
        requestAccountDeletion(db, ownerId, input, options.eraseOwnerMedia),
    },

    dataExport: {
      exportJson: (opts?: ExportUserDataJsonOptions) =>
        exportUserDataJson(db, ownerId, opts),
      serializeJson: serializeUserDataExportJson,
      exportDiaryCsv: () => exportDiaryCsv(repo, ownerId),
      exportWorkoutsCsv: () => exportWorkoutsCsv(repo, ownerId),
      generatePrintableReportHtml: (opts: PrintableReportOptions) =>
        generatePrintableReportHtml(db, repo, ownerId, opts),
    },

    dataImport: {
      previewNutritionCsv: previewNutritionCsvImport,
      previewWorkoutCsv: previewWorkoutCsvImport,
      previewGymTrackJson: previewGymTrackJsonImport,
      importGymTrackJson: (
        rawOrPayload: string | UserDataExportJson,
        opts?: ImportExportedDataOptions,
      ) => importExportedData(db, repo, ownerId, rawOrPayload, opts),
      commitNutrition: (items: readonly ImportedNutritionItem[]) =>
        commitNutritionImport(db, repo, ownerId, items),
      commitWorkouts: (items: readonly ImportedWorkoutSetItem[]) =>
        commitWorkoutImport(db, repo, ownerId, items),
    },

    globalSearch: {
      provider: searchProvider,
      search: (query: GlobalSearchQuery) => searchProvider.search(query),
      recordHistory: (scope: SearchHistoryScope, query: string) =>
        recordSearchHistory(db, ownerId, {
          scope,
          query,
          nowIso: repo.runtime.now(),
        }),
      listHistory: (opts?: { scope?: SearchHistoryScope; limit?: number }) =>
        listSearchHistory(db, ownerId, opts),
      clearHistory: (scope?: SearchHistoryScope) =>
        clearSearchHistory(db, ownerId, scope),
      createDebouncedSearch: createDebouncedAbortableSearch,
    },

    analytics,
    errorTracker,
    scrubTelemetryPayload,

    backgroundJobs: {
      enqueue: (input: EnqueueBackgroundJobInput) =>
        enqueueBackgroundJob(db, ownerId, {
          scheduledAt: repo.runtime.now(),
          ...input,
        }),
      list: (opts?: ListBackgroundJobsOptions) =>
        listBackgroundJobs(db, ownerId, opts),
      runPending: (handlers?: BackgroundJobHandlers) =>
        runPendingBackgroundJobs(db, repo, ownerId, handlers ?? {}),
    },

    notificationFacade,

    personalization: {
      getHomePreferences: () => getHomePreferences(db, repo, ownerId),
      saveHomePreferences: (patch: HomePreferencesPatch) =>
        saveHomePreferences(db, repo, ownerId, patch),
      dismissDiscoveryTip: (tipId: string) =>
        dismissFeatureDiscoveryTip(db, repo, ownerId, tipId),
      getPendingFeatureDiscoveryTips,
      evaluateAllergenWarnings,
      buildShareCard: (input: BuildShareCardInput) => buildShareCard(input),
      renderShareCardSvg,
      parseDeepLink,
      buildDeepLink,
    },
  };
}

export type EcosystemPlatformServices = ReturnType<
  typeof createEcosystemPlatformServices
>;
