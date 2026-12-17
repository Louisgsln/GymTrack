import { useCallback, useEffect, useState } from 'react';
import { measurementLabel } from './body';
import { buildProgressOverviewBundle } from './overview';
import { ScrollView, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Label, Row } from '../../components/ui';
import { TabLoadingCards } from '../../components/Skeleton';
import { useTranslation } from '../../i18n/useTranslation';
import { reportError } from '../../utils/errors';
import { useServices } from '../../providers/AppProvider';
import { getUserProfile } from '../../services/onboarding';
import { usePreferences, useTrainingInterest } from '../../store/preferences';
import type {
  ProgressPhotoItem,
  ProgressPhotoSource,
} from '../../services/progressPhotos';
import type { HealthProgressServices } from '../../services/healthProgress';
import type { PlanningPhotosServices } from '../../services/planningPhotos';
import type { AiSmartHealthServices } from '../../services/aiSmartHealth';
import type { MedicationPrefsPatch } from '../../services/medicationTracking';
import type {
  SaveFastingPlanInput,
  StartFastInput,
} from '../../services/fasting';
import type { LogActivityInput } from '../../services/activity';
import type { ReminderSyncStatus } from '../../services/loggingReminders';
import type {
  LoggingReminderPrefs,
  MeasurementUnit,
  WaterDisplayUnit,
} from '../../types/healthProgress';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { ActivityView } from '../health/ActivityView';
import { FastingCard } from '../health/FastingCard';
import {
  MedicationTrackingView,
  type MedicationDoseFormPayload,
} from '../health/MedicationTrackingView';
import {
  SideEffectView,
  type SideEffectFormPayload,
} from '../health/SideEffectView';
import { WaterCard } from '../health/WaterCard';
import { BodyMetricsView } from './BodyMetricsView';
import { useProgressRuns } from './RunProgress';
import {
  ProgressPhotosView,
  type AddProgressPhotoFormPayload,
} from './ProgressPhotosView';
import {
  ProgressOverview,
  type OverviewPeriodOption,
} from './ProgressOverview';

export type ProgressSubTab =
  | 'OVERVIEW'
  | 'BODY'
  | 'WATER'
  | 'ACTIVITY'
  | 'FASTING'
  | 'PHOTOS'
  | 'MEDICATION';

export interface BoundProgressViewProps {
  isFocused?: boolean;
  onSelectTab?: (tab: ProgressSubTab) => void;
  onOpenWorkoutStats?: () => void;
  onOpenMuscleStats?: () => void;
  onOpenRunHistory?: () => void;
  referenceDate?: string;
  initialTab?: ProgressSubTab;
  healthProgress: HealthProgressServices;
  planningPhotos?: PlanningPhotosServices;
  aiSmartHealth?: AiSmartHealthServices;
  captureProgressPhoto?: () => Promise<ProgressPhotoSource | null>;
}

export type ConnectedProgressViewProps = Omit<
  BoundProgressViewProps,
  | 'healthProgress'
  | 'planningPhotos'
  | 'aiSmartHealth'
  | 'captureProgressPhoto'
  | 'initialTab'
> & {
  initialTab?: ProgressSubTab;
  aiSmartHealth?: AiSmartHealthServices;
};

const PERIOD_DAYS: Record<OverviewPeriodOption, number> = {
  '7D': 7,
  '30D': 30,
  '90D': 90,
};

export function ConnectedProgressView({
  aiSmartHealth: explicitAiSmartHealth,
  ...props
}: ConnectedProgressViewProps) {
  const { healthProgress, planningPhotos, aiSmartHealth } = useServices();
  return (
    <BoundProgressView
      {...props}
      healthProgress={healthProgress}
      planningPhotos={planningPhotos}
      aiSmartHealth={explicitAiSmartHealth ?? aiSmartHealth}
    />
  );
}

export function BoundProgressView({
  isFocused,
  referenceDate,
  initialTab = 'OVERVIEW',
  onSelectTab,
  onOpenWorkoutStats,
  onOpenMuscleStats,
  onOpenRunHistory,
  healthProgress,
  planningPhotos,
  aiSmartHealth,
  captureProgressPhoto,
}: BoundProgressViewProps) {
  const t = useTranslation();
  const locale = usePreferences((state) => state.locale);
  const weightUnit = usePreferences((state) => state.weightUnit);
  const queryClient = useQueryClient();

  const {
    date: selectedDate,
    setDate: setSelectedDate,
    resolvedToday: todayDate,
  } = useDiaryDates(undefined, referenceDate);
  const [localTab, setSubTab] = useState(initialTab);
  const subTab = onSelectTab ? initialTab : localTab;
  const interest = useTrainingInterest();
  const running = useProgressRuns(
    healthProgress,
    interest !== 'strength' && subTab === 'OVERVIEW',
  );
  const [medicationSubView, setMedicationSubView] = useState<
    'DOSES' | 'SIDE_EFFECTS'
  >('DOSES');
  const [period, setPeriod] = useState<OverviewPeriodOption>('30D');
  const [savedReminderStatus, setSavedReminderStatus] =
    useState<ReminderSyncStatus | null>(null);
  const [savedMedicationReminderStatus, setSavedMedicationReminderStatus] =
    useState<ReminderSyncStatus | null>(null);

  const reminderQuery = useQuery({
    queryKey: ['progress', healthProgress.ownerId, 'reminders'],
    enabled: subTab === 'OVERVIEW',
    queryFn: () => healthProgress.getLoggingReminderPrefs(),
  });

  useEffect(() => {
    if (subTab !== 'OVERVIEW') return;
    let active = true;
    void healthProgress
      .syncLoggingReminders({ locale, requestPermission: false })
      .then((result) => {
        if (active) setSavedReminderStatus(result.status);
      })
      .catch(() => {
        if (active) setSavedReminderStatus('error');
      });
    return () => {
      active = false;
    };
  }, [healthProgress, locale, subTab]);

  const overviewQuery = useQuery({
    queryKey: [
      'progress',
      healthProgress.ownerId,
      'overview',
      todayDate,
      period,
    ],
    enabled: subTab === 'OVERVIEW',
    placeholderData: (previous, query) => {
      const key = query?.queryKey;
      return key &&
        key[1] === healthProgress.ownerId &&
        key[2] === 'overview' &&
        key[3] === todayDate
        ? previous
        : undefined;
    },
    queryFn: async () => {
      const periodDays = PERIOD_DAYS[period];
      const bundle = await buildProgressOverviewBundle(
        healthProgress.repo,
        healthProgress.ownerId,
        {
          referenceDate: todayDate,
          periodDays,
        },
      );
      return {
        overview: bundle.overview,
        weeklyDigest: bundle.weeklyDigest,
        foodGroupInsights: healthProgress.buildFoodGroupInsights(
          bundle.scopedDiaryEntries,
        ),
      };
    },
  });

  const bodyQuery = useQuery({
    queryKey: ['progress', healthProgress.ownerId, 'body'],
    enabled: subTab === 'BODY',
    queryFn: async () => {
      const [weightEntries, measurementTypes, measurementEntries, profile] =
        await Promise.all([
          healthProgress.listWeightHistory(),
          healthProgress.listMeasurementTypes({ includeArchived: false }),
          healthProgress.listMeasurementHistory({ limit: 500 }),
          getUserProfile(healthProgress.repo, healthProgress.ownerId).catch(
            (error) => {
              reportError('progress.weightProfile', error);
              return null;
            },
          ),
        ]);
      return {
        weightEntries,
        measurementTypes,
        measurementEntries,
        targetWeightKg: profile?.targetWeightKg,
        measurementSystem:
          profile?.measurementUnit === 'in'
            ? ('imperial' as const)
            : ('metric' as const),
      };
    },
  });

  const latestWeightQuery = useQuery({
    queryKey: ['progress', healthProgress.ownerId, 'latest-weight'],
    enabled: subTab === 'ACTIVITY' || subTab === 'PHOTOS',
    queryFn: async () => {
      const latest = await healthProgress.listWeightHistory({ limit: 1 });
      return latest[0]?.weightKg ?? null;
    },
  });

  const waterQuery = useQuery({
    queryKey: ['progress', healthProgress.ownerId, 'water', selectedDate],
    enabled: subTab === 'WATER',
    queryFn: async () => {
      const [waterPrefs, dayWater] = await Promise.all([
        healthProgress.getWaterPrefs(),
        healthProgress.getDayWater(selectedDate),
      ]);
      return { waterPrefs, dayWater };
    },
  });

  const activityQuery = useQuery({
    queryKey: ['progress', healthProgress.ownerId, 'activity', selectedDate],
    enabled: subTab === 'ACTIVITY',
    queryFn: async () => healthProgress.getDayActivitySummary(selectedDate),
  });

  const fastingQuery = useQuery({
    queryKey: ['progress', healthProgress.ownerId, 'fasting'],
    enabled: subTab === 'FASTING',
    queryFn: async () => {
      const [fastingPlan, activeFast, fastingHistory] = await Promise.all([
        healthProgress.getFastingPlan(),
        healthProgress.getActiveFast(),
        healthProgress.listFastingHistory({ limit: 20 }),
      ]);
      return { fastingPlan, activeFast, fastingHistory };
    },
  });

  const photosQuery = useQuery({
    queryKey: ['progress-photos', planningPhotos?.ownerId ?? 'none'],
    enabled: subTab === 'PHOTOS' && Boolean(planningPhotos),
    queryFn: async () => {
      if (!planningPhotos) {
        return {
          items: [] as ProgressPhotoItem[],
          privacy: { discreetMode: false, lockEnabled: false },
        };
      }
      const [items, privacyRow] = await Promise.all([
        planningPhotos.progressPhotos.listProgressPhotos(),
        healthProgress.repo.db
          .first<{ value: string }>(
            'SELECT value FROM local_settings WHERE key = ?',
            [`progress-photos-privacy:${planningPhotos.ownerId}`],
          )
          .catch(() => null),
      ]);
      let discreetMode = false;
      let lockEnabled = false;
      if (privacyRow?.value) {
        try {
          const parsed = JSON.parse(privacyRow.value) as Partial<{
            discreetMode: unknown;
            lockEnabled: unknown;
          }>;
          discreetMode = parsed.discreetMode === true;
          lockEnabled = parsed.lockEnabled === true;
        } catch {
          // Ignore malformed persisted privacy settings.
        }
      }
      return { items, privacy: { discreetMode, lockEnabled } };
    },
  });

  const medicationQuery = useQuery({
    queryKey: ['medication-tracking', aiSmartHealth?.ownerId ?? 'none', locale],
    enabled: subTab === 'MEDICATION' && Boolean(aiSmartHealth),
    queryFn: async () => {
      if (!aiSmartHealth) return null;
      const [prefs, logs, sideEffects, reminderSyncResult] = await Promise.all([
        aiSmartHealth.medication.getPrefs(),
        aiSmartHealth.medication.listLogs(),
        aiSmartHealth.medication.listSideEffects(),
        aiSmartHealth.medication
          .syncReminders({ locale, requestPermission: false })
          .catch(() => ({ status: 'error' as ReminderSyncStatus })),
      ]);
      const summary = aiSmartHealth.medication.summarizeHistory(
        logs,
        sideEffects,
      );
      return {
        prefs,
        logs,
        sideEffects,
        summary,
        reminderStatus: reminderSyncResult.status,
      };
    },
  });

  const invalidateScope = useCallback(
    async (scopes: readonly (readonly string[])[]) => {
      await Promise.all(
        scopes.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      );
    },
    [queryClient],
  );

  const handleSaveMedicationPrefs = useCallback(
    async (patch: MedicationPrefsPatch) => {
      if (!aiSmartHealth) return;
      await aiSmartHealth.medication.savePrefs(patch);
      const result = await aiSmartHealth.medication
        .syncReminders({
          locale,
          requestPermission: Boolean(
            patch.reminderTime ||
            (patch.reminderDaysOfWeek && patch.reminderDaysOfWeek.length > 0),
          ),
        })
        .catch(() => ({ status: 'error' as ReminderSyncStatus }));
      setSavedMedicationReminderStatus(result.status);
      await invalidateScope([['medication-tracking'], ['today']]);
    },
    [aiSmartHealth, invalidateScope, locale],
  );

  const handleLogMedicationDose = useCallback(
    async (input: MedicationDoseFormPayload) => {
      if (!aiSmartHealth) return;
      await aiSmartHealth.medication.logDose(input);
      await invalidateScope([['medication-tracking'], ['today']]);
    },
    [aiSmartHealth, invalidateScope],
  );

  const handleDeleteMedicationDose = useCallback(
    async (logId: string) => {
      if (!aiSmartHealth) return;
      await aiSmartHealth.medication.deleteLog(logId);
      await invalidateScope([['medication-tracking'], ['today']]);
    },
    [aiSmartHealth, invalidateScope],
  );

  const handleLogSideEffect = useCallback(
    async (input: SideEffectFormPayload) => {
      if (!aiSmartHealth) return;
      await aiSmartHealth.medication.logSideEffect(input);
      await invalidateScope([['medication-tracking'], ['today']]);
    },
    [aiSmartHealth, invalidateScope],
  );

  const handleDeleteSideEffect = useCallback(
    async (logId: string) => {
      if (!aiSmartHealth) return;
      await aiSmartHealth.medication.deleteSideEffect(logId);
      await invalidateScope([['medication-tracking'], ['today']]);
    },
    [aiSmartHealth, invalidateScope],
  );

  const handleUpdatePhotoPrivacy = useCallback(
    async (next: { discreetMode: boolean; lockEnabled: boolean }) => {
      if (!planningPhotos) return;
      const key = `progress-photos-privacy:${planningPhotos.ownerId}`;
      queryClient.setQueryData(
        ['progress-photos', planningPhotos.ownerId],
        (
          prev:
            | {
                items: ProgressPhotoItem[];
                privacy: { discreetMode: boolean; lockEnabled: boolean };
              }
            | undefined,
        ) => (prev ? { ...prev, privacy: next } : prev),
      );
      try {
        await healthProgress.repo.db.transaction((tx) =>
          tx.run(
            'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
            [key, JSON.stringify(next)],
          ),
        );
      } catch (error) {
        reportError('progress.photoPrivacy', error);
      }
    },
    [healthProgress.repo.db, planningPhotos, queryClient],
  );

  const handleAddProgressPhoto = useCallback(
    async (input: AddProgressPhotoFormPayload): Promise<boolean> => {
      if (!planningPhotos) return false;
      const created =
        await planningPhotos.progressPhotos.pickAndAddProgressPhoto(input);
      if (!created) return false;
      await invalidateScope([['progress-photos'], ['today']]);
      return true;
    },
    [invalidateScope, planningPhotos],
  );

  const handleCaptureProgressPhoto = useCallback(
    async (input: AddProgressPhotoFormPayload): Promise<boolean> => {
      if (!planningPhotos) return false;
      const source = captureProgressPhoto
        ? await captureProgressPhoto()
        : await (await import('./photoNative')).pickProgressPhotoFromCamera();
      if (!source) return false;
      await planningPhotos.progressPhotos.addProgressPhoto({
        diaryDate: input.diaryDate,
        pose: input.pose,
        customPoseLabel: input.customPoseLabel,
        weightKgSnapshot: input.weightKgSnapshot,
        note: input.note,
        source,
      });
      await invalidateScope([['progress-photos'], ['today']]);
      return true;
    },
    [captureProgressPhoto, invalidateScope, planningPhotos],
  );

  const handleDeleteProgressPhoto = useCallback(
    async (photoId: string) => {
      if (!planningPhotos) return;
      await planningPhotos.progressPhotos.deleteProgressPhoto(photoId);
      await invalidateScope([['progress-photos'], ['today']]);
    },
    [invalidateScope, planningPhotos],
  );

  const handleAddWater = useCallback(
    async (amountMl: number) => {
      await healthProgress.logWater({ diaryDate: selectedDate, amountMl });
      await healthProgress.recomputeDailyAggregate(selectedDate);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'water'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope, selectedDate],
  );

  const handleDeleteWater = useCallback(
    async (logId: string) => {
      await healthProgress.deleteWaterLog(logId);
      await healthProgress.recomputeDailyAggregate(selectedDate);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'water'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope, selectedDate],
  );

  const handleChangeWaterUnit = useCallback(
    async (preferredUnit: WaterDisplayUnit) => {
      await healthProgress.saveWaterPrefs({ preferredUnit });
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'water'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleChangeWaterGoal = useCallback(
    async (dailyGoalMl: number) => {
      await healthProgress.saveWaterPrefs({ dailyGoalMl });
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'water'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleLogActivity = useCallback(
    async (input: Omit<LogActivityInput, 'diaryDate'>) => {
      await healthProgress.logActivity({ ...input, diaryDate: selectedDate });
      await healthProgress.recomputeDailyAggregate(selectedDate);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'activity'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope, selectedDate],
  );

  const handleDeleteActivity = useCallback(
    async (activityId: string) => {
      await healthProgress.deleteActivity(activityId);
      await healthProgress.recomputeDailyAggregate(selectedDate);
      await invalidateScope([
        ['run-schedule', healthProgress.ownerId],
        ['progress', healthProgress.ownerId, 'activity'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope, selectedDate],
  );

  const handleLogSteps = useCallback(
    async (steps: number) => {
      await healthProgress.logSteps({
        diaryDate: selectedDate,
        steps,
        source: 'MANUAL_CARDIO',
      });
      await healthProgress.recomputeDailyAggregate(selectedDate);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'activity'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope, selectedDate],
  );

  const handleDeleteSteps = useCallback(
    async (stepEntryId: string) => {
      await healthProgress.deleteStepEntry(stepEntryId);
      await healthProgress.recomputeDailyAggregate(selectedDate);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'activity'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope, selectedDate],
  );

  const handleSaveFastingPlan = useCallback(
    async (input: SaveFastingPlanInput) => {
      await healthProgress.saveFastingPlan(input);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'fasting'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleStartFast = useCallback(
    async (input?: StartFastInput) => {
      await healthProgress.startFast(input);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'fasting'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleEndFast = useCallback(
    async (fastId: string) => {
      await healthProgress.endFast(fastId);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'fasting'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleCancelFast = useCallback(
    async (fastId: string) => {
      await healthProgress.cancelFast(fastId);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'fasting'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleLogWeight = useCallback(
    async (input: {
      diaryDate: string;
      weightKg: number;
      bodyFatPercent?: number;
      note?: string;
    }) => {
      await healthProgress.logWeight(input);
      // The write is durable. A summary refresh failure must not prompt a duplicate log.
      await healthProgress
        .recomputeDailyAggregate(input.diaryDate)
        .catch((error) => reportError('progress.weightAggregate', error));
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'body'],
        ['progress', healthProgress.ownerId, 'latest-weight'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleDeleteWeight = useCallback(
    async (id: string) => {
      const deleted = await healthProgress.deleteWeight(id);
      await healthProgress.recomputeDailyAggregate(deleted.diaryDate);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'body'],
        ['progress', healthProgress.ownerId, 'latest-weight'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleCreateMeasurementType = useCallback(
    async (input: { label: string; unit: MeasurementUnit }) => {
      await healthProgress.createMeasurementType(input);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'body'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleLogMeasurement = useCallback(
    async (input: {
      measurementTypeId: string;
      diaryDate: string;
      valueCanonical: number;
      note?: string;
    }) => {
      await healthProgress.logMeasurement(input);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'body'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleDeleteMeasurement = useCallback(
    async (id: string) => {
      await healthProgress.deleteMeasurement(id);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'body'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope],
  );

  const handleSaveReminders = useCallback(
    async (prefs: LoggingReminderPrefs) => {
      await healthProgress.saveLoggingReminderPrefs(prefs);
      const result = await healthProgress.syncLoggingReminders({
        locale,
        requestPermission: prefs.enabled,
      });
      setSavedReminderStatus(result.status);
      await invalidateScope([
        ['progress', healthProgress.ownerId, 'reminders'],
        ['progress', healthProgress.ownerId, 'overview'],
        ['today'],
      ]);
    },
    [healthProgress, invalidateScope, locale],
  );

  const latestWeightKg =
    latestWeightQuery.data ?? bodyQuery.data?.weightEntries[0]?.weightKg;

  return (
    <View style={{ gap: 12 }}>
      {!onSelectTab && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, alignItems: 'center' }}
        >
          {(
            [
              { key: 'OVERVIEW', label: t('progressSubOverview') },
              { key: 'BODY', label: t('progressSubBody') },
              { key: 'WATER', label: t('progressSubWater') },
              { key: 'ACTIVITY', label: t('progressSubActivity') },
              { key: 'FASTING', label: t('progressSubFasting') },
              ...(planningPhotos
                ? ([{ key: 'PHOTOS', label: t('progressSubPhotos') }] as const)
                : []),
              ...(aiSmartHealth
                ? ([
                    { key: 'MEDICATION', label: t('progressSubMedication') },
                  ] as const)
                : []),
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
        </ScrollView>
      )}

      {subTab === 'OVERVIEW' &&
        (overviewQuery.isPending && !overviewQuery.data ? (
          <TabLoadingCards label={t('loading')} />
        ) : !overviewQuery.data ? (
          <Label>{t('error')}</Label>
        ) : (
          <ProgressOverview
            onSaveWeight={(weightKg, date) =>
              handleLogWeight({ weightKg, diaryDate: date })
            }
            updating={overviewQuery.isPlaceholderData}
            onOpenBody={() => (onSelectTab ?? setSubTab)('BODY')}
            onOpenWater={() => (onSelectTab ?? setSubTab)('WATER')}
            onOpenActivity={() => (onSelectTab ?? setSubTab)('ACTIVITY')}
            onOpenPhotos={
              planningPhotos
                ? () => (onSelectTab ?? setSubTab)('PHOTOS')
                : undefined
            }
            onOpenWorkoutStats={onOpenWorkoutStats}
            onOpenMuscleStats={onOpenMuscleStats}
            onOpenRunHistory={onOpenRunHistory}
            running={running}
            locale={locale}
            weightUnit={weightUnit}
            period={period}
            onPeriodChange={setPeriod}
            overview={overviewQuery.data.overview}
            weeklyDigest={overviewQuery.data.weeklyDigest}
            foodGroupInsights={overviewQuery.data.foodGroupInsights}
            reminderPrefs={reminderQuery.data ?? { enabled: false }}
            reminderStatus={savedReminderStatus ?? 'off'}
            onSaveReminders={handleSaveReminders}
          />
        ))}

      {subTab === 'BODY' &&
        (bodyQuery.isPending && !bodyQuery.data ? (
          <Label>{t('loading')}</Label>
        ) : !bodyQuery.data ? (
          <Label>{t('error')}</Label>
        ) : (
          <BodyMetricsView
            isFocused={isFocused}
            locale={locale}
            weightUnit={weightUnit}
            measurementSystem={bodyQuery.data.measurementSystem}
            referenceDate={todayDate}
            weightEntries={bodyQuery.data.weightEntries}
            targetWeightKg={bodyQuery.data.targetWeightKg}
            measurementTypes={bodyQuery.data.measurementTypes.map((type) => ({
              ...type,
              label: measurementLabel(type, locale),
            }))}
            measurementEntries={bodyQuery.data.measurementEntries}
            onLogWeight={handleLogWeight}
            onDeleteWeight={handleDeleteWeight}
            onCreateMeasurementType={handleCreateMeasurementType}
            onLogMeasurement={handleLogMeasurement}
            onDeleteMeasurement={handleDeleteMeasurement}
          />
        ))}

      {subTab === 'WATER' &&
        (waterQuery.isPending && !waterQuery.data ? (
          <Label>{t('loading')}</Label>
        ) : !waterQuery.data ? (
          <Label>{t('error')}</Label>
        ) : (
          <WaterCard
            summary={waterQuery.data.dayWater}
            prefs={waterQuery.data.waterPrefs}
            locale={locale}
            selectedDate={selectedDate}
            todayDate={todayDate}
            onChangeDate={setSelectedDate}
            onAddWater={handleAddWater}
            onDeleteLog={handleDeleteWater}
            onChangeUnit={handleChangeWaterUnit}
            onChangeGoal={handleChangeWaterGoal}
          />
        ))}

      {subTab === 'ACTIVITY' &&
        (activityQuery.isPending && !activityQuery.data ? (
          <Label>{t('loading')}</Label>
        ) : !activityQuery.data ? (
          <Label>{t('error')}</Label>
        ) : (
          <ActivityView
            isFocused={isFocused}
            summary={activityQuery.data}
            defaultWeightKg={latestWeightKg ?? undefined}
            locale={locale}
            selectedDate={selectedDate}
            todayDate={todayDate}
            onChangeDate={setSelectedDate}
            onLogActivity={handleLogActivity}
            onDeleteActivity={handleDeleteActivity}
            onLogSteps={handleLogSteps}
            onDeleteStepEntry={handleDeleteSteps}
          />
        ))}

      {subTab === 'FASTING' &&
        (fastingQuery.isPending && !fastingQuery.data ? (
          <Label>{t('loading')}</Label>
        ) : !fastingQuery.data ? (
          <Label>{t('error')}</Label>
        ) : (
          <FastingCard
            plan={fastingQuery.data.fastingPlan}
            activeFast={fastingQuery.data.activeFast}
            history={fastingQuery.data.fastingHistory}
            nowIso={healthProgress.repo.runtime.now()}
            locale={locale}
            onSavePlan={handleSaveFastingPlan}
            onStartFast={handleStartFast}
            onEndFast={handleEndFast}
            onCancelFast={handleCancelFast}
          />
        ))}

      {subTab === 'PHOTOS' &&
        planningPhotos &&
        (photosQuery.isPending && !photosQuery.data ? (
          <Label>{t('loading')}</Label>
        ) : (
          <ProgressPhotosView
            locale={locale}
            weightUnit={weightUnit}
            defaultDate={todayDate}
            defaultWeightKg={latestWeightKg ?? undefined}
            initialDiscreetMode={
              photosQuery.data?.privacy.discreetMode ?? false
            }
            initialPrivacyLocked={
              photosQuery.data?.privacy.lockEnabled ?? false
            }
            initialLockEnabled={photosQuery.data?.privacy.lockEnabled ?? false}
            onPrivacyPrefsChange={handleUpdatePhotoPrivacy}
            items={photosQuery.data?.items ?? []}
            onAddPhoto={handleAddProgressPhoto}
            onCapturePhoto={handleCaptureProgressPhoto}
            onDeletePhoto={handleDeleteProgressPhoto}
          />
        ))}

      {subTab === 'MEDICATION' &&
        aiSmartHealth &&
        (medicationQuery.isPending && !medicationQuery.data ? (
          <Label>{t('loading')}</Label>
        ) : !medicationQuery.data ? (
          <Label>{t('error')}</Label>
        ) : (
          <View style={{ gap: 12 }}>
            <Row>
              <Button
                title={t('medicationSubDoses')}
                selected={medicationSubView === 'DOSES'}
                secondary={medicationSubView !== 'DOSES'}
                onPress={() => setMedicationSubView('DOSES')}
              />
              <Button
                title={t('medicationSubSideEffects')}
                selected={medicationSubView === 'SIDE_EFFECTS'}
                secondary={medicationSubView !== 'SIDE_EFFECTS'}
                onPress={() => setMedicationSubView('SIDE_EFFECTS')}
              />
            </Row>
            {medicationSubView === 'DOSES' ? (
              <MedicationTrackingView
                locale={locale}
                defaultDate={todayDate}
                prefs={medicationQuery.data.prefs}
                logs={medicationQuery.data.logs}
                summary={medicationQuery.data.summary}
                reminderStatus={
                  savedMedicationReminderStatus ??
                  medicationQuery.data.reminderStatus
                }
                onSavePrefs={handleSaveMedicationPrefs}
                onLogDose={handleLogMedicationDose}
                onDeleteDose={handleDeleteMedicationDose}
              />
            ) : (
              <SideEffectView
                locale={locale}
                defaultDate={todayDate}
                enabled={medicationQuery.data.prefs.enabled}
                logs={medicationQuery.data.sideEffects}
                onLogSideEffect={handleLogSideEffect}
                onDeleteSideEffect={handleDeleteSideEffect}
              />
            )}
          </View>
        ))}
    </View>
  );
}
