import { type ComponentType, useCallback, useState } from 'react';
import * as RN from 'react-native';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useAppSession, useServices } from '../../providers/AppProvider';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { palettes } from '../../theme/colors';
import { localDiaryDate } from '../nutrition/calculations';
import type { EcosystemPlatformServices } from '../../services/ecosystemPlatform';
import type { GarminSync } from '../../services/garminSync';
import type { PhoneStepSync } from '../../services/phoneStepSync';
import {
  IntegrationsView,
  type ProviderActionOutcome,
  type ProviderAvailabilityMap,
} from '../integrations/IntegrationsView';
import { SubscriptionView } from '../subscriptions/SubscriptionView';
import { PrivacyCenterView } from '../privacy/PrivacyCenterView';
import {
  deliverMobileExportFile,
  ExportImportView,
  type ImportFormat,
  type ImportPreviewSummary,
  type MobileExportDeliveryResult,
  type MobileExportFileInput,
} from '../privacy/ExportImportView';
import type { DevCommandPaletteProps } from './DevCommandPalette';
import type { ParsedDeepLink } from '../../services/personalization';
import {
  FEATURE_FLAG_KEYS,
  type HealthIntegrationProviderId,
} from '../../types/ecosystemPlatform';
import { partnerIntegrationProviders } from '../../providers/partnerIntegration';

export type EcosystemSubTab =
  'INTEGRATIONS' | 'SUBSCRIPTION' | 'PRIVACY' | 'EXPORT_IMPORT';

export interface CompanionBridge {
  publish(payload: string): Promise<void>;
  clearSnapshot?(): Promise<void>;
}

function getDefaultCompanionBridge(): CompanionBridge | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expo = require('expo') as {
      requireOptionalNativeModule?: <T>(name: string) => T | null;
    };
    return (
      expo.requireOptionalNativeModule?.<CompanionBridge>(
        'GymTrackCompanions',
      ) ?? null
    );
  } catch {
    return null;
  }
}

function getRuntimePlatformOs(): string | undefined {
  return 'Platform' in RN
    ? (RN.Platform as { OS?: string } | undefined)?.OS
    : undefined;
}

export function resolveCompanionWearableAvailability(
  bridge: CompanionBridge | null | undefined,
  platformOs: string | undefined = getRuntimePlatformOs(),
): { appleWatch: boolean; wearOs: boolean } {
  if (!bridge) {
    return { appleWatch: false, wearOs: false };
  }
  return {
    appleWatch: platformOs === 'ios',
    wearOs: platformOs === 'android',
  };
}

export interface BoundEcosystemViewProps {
  ecosystemPlatform: EcosystemPlatformServices;
  garmin?: GarminSync;
  phoneSteps?: PhoneStepSync;
  companionBridge?: CompanionBridge | null;
  platformOs?: string;
  hideDeletion?: boolean;
  sectionOnly?: boolean;
  initialTab?: EcosystemSubTab;
  onAfterDeletion?: () => Promise<void> | void;
  onShareFile?: (
    input: MobileExportFileInput,
  ) => Promise<MobileExportDeliveryResult> | MobileExportDeliveryResult;
}

function navigateForDeepLink(parsed: ParsedDeepLink): void {
  switch (parsed.route) {
    case 'today':
      router.navigate('/');
      return;
    case 'diary':
      router.navigate('/diary');
      return;
    case 'train':
    case 'workout':
      router.navigate('/train');
      return;
    case 'plan':
      router.navigate('/plan');
      return;
    case 'profile':
      router.navigate('/profile');
      return;
  }
}

const DevCommandPalette: ComponentType<DevCommandPaletteProps> | null =
  typeof __DEV__ !== 'undefined' && __DEV__
    ? // eslint-disable-next-line @typescript-eslint/no-require-imports
      (require('./DevCommandPalette') as typeof import('./DevCommandPalette'))
        .DevCommandPalette
    : null;

export function BoundEcosystemView({
  ecosystemPlatform,
  garmin,
  phoneSteps,
  companionBridge,
  platformOs,
  initialTab = 'INTEGRATIONS',
  sectionOnly = false,
  hideDeletion = false,
  onAfterDeletion,
  onShareFile,
}: BoundEcosystemViewProps) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const dark = useTheme() === palettes.dark;
  const activeCompanionBridge =
    companionBridge !== undefined
      ? companionBridge
      : getDefaultCompanionBridge();
  const wearableAvailability = resolveCompanionWearableAvailability(
    activeCompanionBridge,
    platformOs,
  );
  const queryClient = useQueryClient();
  const todayDate = localDiaryDate(new Date());
  const [defaultExportStartDate] = useState(() =>
    localDiaryDate(new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)),
  );
  const [subTab, setSubTab] = useState<EcosystemSubTab>(initialTab);
  const [devPaletteVisible, setDevPaletteVisible] = useState(false);

  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

  const invalidateEcosystem = useCallback(async () => {
    await queryClient.invalidateQueries({
      queryKey: ['ecosystem-platform', ecosystemPlatform.ownerId],
    });
  }, [ecosystemPlatform.ownerId, queryClient]);

  const query = useQuery({
    queryKey: ['ecosystem-platform', ecosystemPlatform.ownerId, todayDate],
    queryFn: async () => {
      const [
        connections,
        watchSnapshot,
        widgetSnapshots,
        subscription,
        featureFlags,
        activeConsents,
        backgroundJobs,
        pendingRow,
        appleHealthAvailability,
        healthConnectAvailability,
        nutritionGoals,
      ] = await Promise.all([
        ecosystemPlatform.integrations.listConnections(),
        ecosystemPlatform.wearablesWidgets.buildWatchSyncSnapshot(todayDate),
        ecosystemPlatform.wearablesWidgets.buildWidgetSnapshots(todayDate),
        ecosystemPlatform.subscriptions.getActive(),
        ecosystemPlatform.subscriptions.evaluateAllFlags(),
        ecosystemPlatform.gdpr.listActiveConsents(),
        ecosystemPlatform.backgroundJobs.list({ limit: 25 }),
        ecosystemPlatform.db.first<{ count: number }>(
          "SELECT COUNT(*) AS count FROM sync_queue WHERE owner_id = ? AND status IN ('PENDING','SYNCING','ERROR')",
          [ecosystemPlatform.ownerId],
        ),
        ecosystemPlatform.integrations.appleHealthAdapter
          .isAvailable()
          .catch(() => ({ available: false, status: 'UNAVAILABLE' as const })),
        ecosystemPlatform.integrations.healthConnectAdapter
          .isAvailable()
          .catch(() => ({ available: false, status: 'UNAVAILABLE' as const })),
        ecosystemPlatform.repo.list('nutrition_goals'),
      ]);

      const availability: ProviderAvailabilityMap = {
        APPLE_HEALTH: Boolean(appleHealthAvailability?.available),
        HEALTH_CONNECT: Boolean(healthConnectAvailability?.available),
        STRAVA:
          ecosystemPlatform.integrations.partnerAdapters.STRAVA.isConfigured(),
        GARMIN:
          ecosystemPlatform.integrations.partnerAdapters.GARMIN.isConfigured(),
        FITBIT:
          ecosystemPlatform.integrations.partnerAdapters.FITBIT.isConfigured(),
        SAMSUNG_HEALTH:
          ecosystemPlatform.integrations.partnerAdapters.SAMSUNG_HEALTH.isConfigured(),
        APPLE_WATCH:
          wearableAvailability.appleWatch ||
          Boolean(appleHealthAvailability?.available),
        WEAR_OS:
          wearableAvailability.wearOs ||
          Boolean(healthConnectAvailability?.available),
      };

      const activeGoal =
        [...nutritionGoals]
          .filter((goal) => !goal.deletedAt)
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null;

      return {
        connections,
        watchSnapshot,
        widgetSnapshots,
        subscription,
        featureFlags,
        activeConsents,
        backgroundJobs,
        pendingSyncCount: Number(pendingRow?.count ?? 0),
        availability,
        targetCalories: activeGoal?.targetCalories,
        exerciseCalorieMode: activeGoal?.exerciseCalorieMode ?? 'OFF',
        exerciseCaloriePercent: activeGoal?.exerciseCaloriePercent,
      };
    },
  });

  const handleConnect = useCallback(
    async (
      provider: HealthIntegrationProviderId,
    ): Promise<ProviderActionOutcome> => {
      if (provider === 'APPLE_HEALTH') {
        const status =
          await ecosystemPlatform.integrations.appleHealthAdapter.isAvailable();
        if (!status.available) return 'UNAVAILABLE';
      } else if (provider === 'APPLE_WATCH') {
        const status = wearableAvailability.appleWatch
          ? { available: true }
          : await ecosystemPlatform.integrations.appleHealthAdapter.isAvailable();
        if (!status.available) return 'UNAVAILABLE';
      } else if (provider === 'HEALTH_CONNECT') {
        const status =
          await ecosystemPlatform.integrations.healthConnectAdapter.isAvailable();
        if (!status.available) return 'UNAVAILABLE';
      } else if (provider === 'WEAR_OS') {
        const status = wearableAvailability.wearOs
          ? { available: true }
          : await ecosystemPlatform.integrations.healthConnectAdapter.isAvailable();
        if (!status.available) return 'UNAVAILABLE';
      } else if (
        (partnerIntegrationProviders as readonly string[]).includes(provider)
      ) {
        const partnerKey =
          provider as (typeof partnerIntegrationProviders)[number];
        const adapter =
          ecosystemPlatform.integrations.partnerAdapters[partnerKey];
        if (!adapter.isConfigured()) return 'CONFIG_REQUIRED';
      } else {
        return 'UNAVAILABLE';
      }
      await ecosystemPlatform.integrations.connect({
        provider,
        scopes: ['workouts', 'steps'],
      });
      await invalidateEcosystem();
      return 'OK';
    },
    [
      ecosystemPlatform,
      invalidateEcosystem,
      wearableAvailability.appleWatch,
      wearableAvailability.wearOs,
    ],
  );

  const handleDisconnect = useCallback(
    async (provider: HealthIntegrationProviderId) => {
      await ecosystemPlatform.integrations.disconnect(provider);
      await invalidateEcosystem();
    },
    [ecosystemPlatform, invalidateEcosystem],
  );

  const handleSync = useCallback(
    async (
      provider: HealthIntegrationProviderId,
    ): Promise<ProviderActionOutcome> => {
      const exerciseCalorieMode = query.data?.exerciseCalorieMode ?? 'OFF';
      const exerciseCaloriePercent = query.data?.exerciseCaloriePercent;
      const baseCalories = query.data?.targetCalories;
      if (provider === 'APPLE_HEALTH') {
        const res = await ecosystemPlatform.integrations.syncHealthPlatform({
          adapter: ecosystemPlatform.integrations.appleHealthAdapter,
          diaryDate: todayDate,
          exerciseCalorieMode,
          ...(baseCalories !== undefined ? { baseCalories } : {}),
          ...(exerciseCaloriePercent !== undefined
            ? { exerciseCaloriePercent }
            : {}),
        });
        await invalidateEcosystem();
        return res.status === 'OK' ? 'OK' : 'UNAVAILABLE';
      }
      if (provider === 'HEALTH_CONNECT') {
        const res = await ecosystemPlatform.integrations.syncHealthPlatform({
          adapter: ecosystemPlatform.integrations.healthConnectAdapter,
          diaryDate: todayDate,
          exerciseCalorieMode,
          ...(baseCalories !== undefined ? { baseCalories } : {}),
          ...(exerciseCaloriePercent !== undefined
            ? { exerciseCaloriePercent }
            : {}),
        });
        await invalidateEcosystem();
        return res.status === 'OK' ? 'OK' : 'UNAVAILABLE';
      }
      if (provider === 'APPLE_WATCH' || provider === 'WEAR_OS') {
        const available =
          provider === 'APPLE_WATCH'
            ? wearableAvailability.appleWatch
            : wearableAvailability.wearOs;
        if (!available || !activeCompanionBridge) {
          return 'UNAVAILABLE';
        }
        const [watch, bundle] = await Promise.all([
          ecosystemPlatform.wearablesWidgets.buildWatchSyncSnapshot(todayDate),
          ecosystemPlatform.wearablesWidgets.buildWidgetSnapshots(todayDate),
        ]);
        await activeCompanionBridge.publish(
          JSON.stringify({
            version: 1,
            locale,
            dark,
            watch: { ...watch, generatedAt: undefined },
            widgets: bundle.widgets,
          }),
        );
        await invalidateEcosystem();
        return 'OK';
      }
      if (
        (partnerIntegrationProviders as readonly string[]).includes(provider)
      ) {
        const partnerKey =
          provider as (typeof partnerIntegrationProviders)[number];
        const adapter =
          ecosystemPlatform.integrations.partnerAdapters[partnerKey];
        return adapter.isConfigured() ? 'OK' : 'CONFIG_REQUIRED';
      }
      return 'UNAVAILABLE';
    },
    [
      activeCompanionBridge,
      dark,
      ecosystemPlatform,
      invalidateEcosystem,
      locale,
      query.data?.exerciseCalorieMode,
      query.data?.exerciseCaloriePercent,
      query.data?.targetCalories,
      todayDate,
      wearableAvailability.appleWatch,
      wearableAvailability.wearOs,
    ],
  );

  const handlePreviewImport = useCallback(
    async ({
      format,
      rawText,
    }: {
      format: ImportFormat;
      rawText: string;
    }): Promise<ImportPreviewSummary> => {
      if (format === 'NUTRITION_CSV') {
        const res = ecosystemPlatform.dataImport.previewNutritionCsv(rawText);
        return { validCount: res.validCount, errorRows: res.errorRows };
      }
      if (format === 'WORKOUT_CSV') {
        const res = ecosystemPlatform.dataImport.previewWorkoutCsv(rawText);
        return { validCount: res.validCount, errorRows: res.errorRows };
      }
      const res = ecosystemPlatform.dataImport.previewGymTrackJson(rawText);
      return { validCount: res.validCount, errorRows: res.errorRows };
    },
    [ecosystemPlatform],
  );

  const handleConfirmImport = useCallback(
    async ({
      format,
      rawText,
    }: {
      format: ImportFormat;
      rawText: string;
    }): Promise<{ importedCount: number }> => {
      if (format === 'NUTRITION_CSV') {
        const preview =
          ecosystemPlatform.dataImport.previewNutritionCsv(rawText);
        const committed = await ecosystemPlatform.dataImport.commitNutrition(
          preview.items,
        );
        await queryClient.invalidateQueries();
        return { importedCount: committed.importedCount };
      }
      if (format === 'WORKOUT_CSV') {
        const preview = ecosystemPlatform.dataImport.previewWorkoutCsv(rawText);
        const committed = await ecosystemPlatform.dataImport.commitWorkouts(
          preview.items,
        );
        await queryClient.invalidateQueries();
        return { importedCount: committed.workoutsImported };
      }
      const restored =
        await ecosystemPlatform.dataImport.importGymTrackJson(rawText);
      await queryClient.invalidateQueries();
      return { importedCount: restored.importedCount };
    },
    [ecosystemPlatform, queryClient],
  );

  if (query.isPending && !query.data) {
    return <Label>{t('loading')}</Label>;
  }

  const data = query.data;
  if (!data) {
    return <Label>{t('error')}</Label>;
  }

  const devFlagSnapshots = FEATURE_FLAG_KEYS.map((key) => ({
    key,
    enabled: data.featureFlags[key].enabled,
    source: data.featureFlags[key].reason,
  }));

  return (
    <View style={{ gap: 12 }}>
      {!sectionOnly && (
        <Row>
          {(
            [
              { key: 'INTEGRATIONS', label: t('moreSubIntegrations') },
              { key: 'SUBSCRIPTION', label: t('moreSubSubscription') },
              { key: 'PRIVACY', label: t('moreSubPrivacy') },
              { key: 'EXPORT_IMPORT', label: t('moreSubExportImport') },
            ] as const
          ).map((tab) => (
            <Button
              key={tab.key}
              title={tab.label}
              selected={subTab === tab.key}
              secondary={subTab !== tab.key}
              onPress={() => setSubTab(tab.key)}
            />
          ))}
          {isDev && (
            <Button
              title={t('moreDevPaletteAction')}
              secondary
              onPress={() => setDevPaletteVisible((v) => !v)}
            />
          )}
        </Row>
      )}

      {isDev && DevCommandPalette && (
        <DevCommandPalette
          locale={locale}
          visible={devPaletteVisible}
          isDev={isDev}
          pendingSyncCount={data.pendingSyncCount}
          featureFlags={devFlagSnapshots}
          backgroundJobs={data.backgroundJobs}
          onRunBackgroundJobs={async () => {
            const res = await ecosystemPlatform.backgroundJobs.runPending();
            await invalidateEcosystem();
            return res;
          }}
          onJumpDeepLink={(parsed) => {
            setDevPaletteVisible(false);
            navigateForDeepLink(parsed);
          }}
          onClose={() => setDevPaletteVisible(false)}
        />
      )}

      {subTab === 'INTEGRATIONS' && (
        <IntegrationsView
          garmin={garmin}
          phoneSteps={phoneSteps}
          locale={locale}
          connections={data.connections}
          availability={data.availability}
          watchSnapshot={data.watchSnapshot}
          widgetSnapshots={data.widgetSnapshots}
          onConnect={handleConnect}
          onDisconnect={handleDisconnect}
          onSync={handleSync}
        />
      )}

      {subTab === 'SUBSCRIPTION' && (
        <SubscriptionView
          locale={locale}
          subscription={data.subscription}
          featureFlags={data.featureFlags}
          billingProvider={ecosystemPlatform.billing.provider}
          onRefresh={invalidateEcosystem}
        />
      )}

      {subTab === 'PRIVACY' && (
        <PrivacyCenterView
          localOnly={sectionOnly}
          hideDeletion={hideDeletion}
          locale={locale}
          activeConsents={data.activeConsents}
          onToggleConsent={async (input) => {
            if (input.granted) {
              await ecosystemPlatform.gdpr.recordConsent(input);
            } else {
              await ecosystemPlatform.gdpr.revokeConsent(input.consentType);
            }
            await invalidateEcosystem();
          }}
          onRequestDeletion={async (input) => {
            const result =
              await ecosystemPlatform.gdpr.requestAccountDeletion(input);
            if (onAfterDeletion) {
              await onAfterDeletion();
            } else {
              await queryClient.invalidateQueries();
            }
            return result;
          }}
        />
      )}

      {subTab === 'EXPORT_IMPORT' && (
        <ExportImportView
          locale={locale}
          defaultStartDate={defaultExportStartDate}
          defaultEndDate={todayDate}
          onShareFile={onShareFile ?? deliverMobileExportFile}
          onExportJson={async (opts) => {
            const payload = await ecosystemPlatform.dataExport.exportJson(opts);
            return ecosystemPlatform.dataExport.serializeJson(payload);
          }}
          onExportDiaryCsv={() => ecosystemPlatform.dataExport.exportDiaryCsv()}
          onExportWorkoutsCsv={() =>
            ecosystemPlatform.dataExport.exportWorkoutsCsv()
          }
          onGenerateReportHtml={(opts) =>
            ecosystemPlatform.dataExport.generatePrintableReportHtml(opts)
          }
          onPreviewImport={handlePreviewImport}
          onConfirmImport={handleConfirmImport}
        />
      )}
    </View>
  );
}

export function ConnectedEcosystemView({
  initialTab,
  sectionOnly,
}: {
  sectionOnly?: boolean;
  initialTab?: EcosystemSubTab;
}) {
  const { ecosystemPlatform, authSync, garmin, phoneSteps } = useServices();
  const { reloadAccount } = useAppSession();
  return (
    <BoundEcosystemView
      ecosystemPlatform={ecosystemPlatform}
      garmin={garmin}
      phoneSteps={phoneSteps}
      initialTab={initialTab}
      sectionOnly={sectionOnly}
      hideDeletion={sectionOnly && Boolean(authSync.auth.getState().session)}
      onAfterDeletion={reloadAccount}
    />
  );
}
