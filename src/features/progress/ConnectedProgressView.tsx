import { useCallback, useState } from 'react';
import { measurementLabel } from './body';
import { ScrollView, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Label, Row } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { reportError } from '../../utils/errors';
import { useServices } from '../../providers/AppProvider';
import { usePreferences } from '../../store/preferences';
import type { ProgressPhotoSource } from '../../services/progressPhotos';
import type { HealthProgressServices } from '../../services/healthProgress';
import type { PlanningPhotosServices } from '../../services/planningPhotos';
import type { AiSmartHealthServices } from '../../services/aiSmartHealth';
import type { MedicationPrefsPatch } from '../../services/medicationTracking';
import type { LogActivityInput } from '../../services/activity';
import type { ReminderSyncStatus } from '../../services/loggingReminders';
import type {
  LoggingReminderPrefs,
  MeasurementUnit,
  WaterDisplayUnit,
} from '../../types/healthProgress';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { ActivityView } from '../health/ActivityView';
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
import {
  ProgressPhotosView,
  type AddProgressPhotoFormPayload,
} from './ProgressPhotosView';
import {
  ProgressOverview,
  type OverviewPeriodOption,
} from './ProgressOverview';

export type ProgressSubTab =
  'OVERVIEW' | 'BODY' | 'WATER' | 'ACTIVITY' | 'PHOTOS';

export interface BoundProgressViewProps {
  onSelectTab?: (tab: ProgressSubTab) => void;
  referenceDate?: string;
  initialTab?: ProgressSubTab | 'MEDICATION';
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
> & { initialTab?: ProgressSubTab };

const PERIOD_DAYS: Record<OverviewPeriodOption, number> = {
  '7D': 7,
  '30D': 30,
  '90D': 90,
};

export function ConnectedProgressView(props: ConnectedProgressViewProps) {
  const { healthProgress, planningPhotos } = useServices();
  return (
    <BoundProgressView
      {...props}
      healthProgress={healthProgress}
      planningPhotos={planningPhotos}
    />
  );
}

export function BoundProgressView({
  referenceDate,
  initialTab = 'OVERVIEW',
  onSelectTab,
  healthProgress,
  planningPhotos,
  aiSmartHealth,
  captureProgressPhoto,
}: BoundProgressViewProps) {
  const t = useTranslation();
  const locale = usePreferences((state) => state.locale);
  const weightUnit = usePreferences((state) => state.weightUnit);
  const queryClient = useQueryClient();

  const { resolvedToday: diaryDate } = useDiaryDates(undefined, referenceDate);
  const [localTab, setSubTab] = useState(initialTab);
  const subTab = onSelectTab ? initialTab : localTab;
  const [medicationSubView, setMedicationSubView] = useState<
    'DOSES' | 'SIDE_EFFECTS'
  >('DOSES');
  const [period, setPeriod] = useState<OverviewPeriodOption>('30D');
  const [savedReminderStatus, setSavedReminderStatus] =
    useState<ReminderSyncStatus | null>(null);
  const [savedMedicationReminderStatus, setSavedMedicationReminderStatus] =
    useState<ReminderSyncStatus | null>(null);

  const progressQuery = useQuery({
    queryKey: ['progress', healthProgress.ownerId, diaryDate, period, locale],
    placeholderData: (previous, query) => {
      const key = query?.queryKey;
      return key &&
        key[1] === healthProgress.ownerId &&
        key[2] === diaryDate &&
        key[4] === locale
        ? previous
        : undefined;
    },
    queryFn: async () => {
      const [
        waterPrefs,
        dayWater,
        dayActivity,
        weightEntries,
        measurementTypes,
        measurementEntries,
        reminderPrefs,
        reminderSyncResult,
        overview,
        weeklyDigest,
        diaryEntries,
      ] = await Promise.all([
        healthProgress.getWaterPrefs(),
        healthProgress.getDayWater(diaryDate),
        healthProgress.getDayActivitySummary(diaryDate),
        healthProgress.listWeightHistory(),
        healthProgress.listMeasurementTypes({ includeArchived: false }),
        healthProgress.listMeasurementHistory({ limit: 500 }),
        healthProgress.getLoggingReminderPrefs(),
        healthProgress
          .syncLoggingReminders({ locale, requestPermission: false })
          .catch(() => ({ status: 'error' as ReminderSyncStatus })),
        healthProgress.buildProgressOverview({
          referenceDate: diaryDate,
          periodDays: PERIOD_DAYS[period],
        }),
        healthProgress.buildWeeklyDigest(diaryDate),
        healthProgress.repo.list('food_diary_entries'),
      ]);

      const foodGroupInsights =
        healthProgress.buildFoodGroupInsights(diaryEntries);

      return {
        waterPrefs,
        dayWater,
        dayActivity,
        weightEntries,
        measurementTypes,
        measurementEntries,
        reminderPrefs,
        reminderStatus: reminderSyncResult.status,
        overview,
        weeklyDigest,
        foodGroupInsights,
      };
    },
  });

  const photosQuery = useQuery({
    queryKey: ['progress-photos', planningPhotos?.ownerId ?? 'none'],
    enabled: subTab === 'PHOTOS' && Boolean(planningPhotos),
    queryFn: async () =>
      planningPhotos ? planningPhotos.progressPhotos.listProgressPhotos() : [],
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

  const invalidateAll = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['progress'] });
    await queryClient.invalidateQueries({ queryKey: ['progress-photos'] });
    await queryClient.invalidateQueries({ queryKey: ['medication-tracking'] });
    await queryClient.invalidateQueries({ queryKey: ['today'] });
  }, [queryClient]);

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
      await invalidateAll();
    },
    [aiSmartHealth, invalidateAll, locale],
  );

  const handleLogMedicationDose = useCallback(
    async (input: MedicationDoseFormPayload) => {
      if (!aiSmartHealth) return;
      await aiSmartHealth.medication.logDose(input);
      await invalidateAll();
    },
    [aiSmartHealth, invalidateAll],
  );

  const handleDeleteMedicationDose = useCallback(
    async (logId: string) => {
      if (!aiSmartHealth) return;
      await aiSmartHealth.medication.deleteLog(logId);
      await invalidateAll();
    },
    [aiSmartHealth, invalidateAll],
  );

  const handleLogSideEffect = useCallback(
    async (input: SideEffectFormPayload) => {
      if (!aiSmartHealth) return;
      await aiSmartHealth.medication.logSideEffect(input);
      await invalidateAll();
    },
    [aiSmartHealth, invalidateAll],
  );

  const handleDeleteSideEffect = useCallback(
    async (logId: string) => {
      if (!aiSmartHealth) return;
      await aiSmartHealth.medication.deleteSideEffect(logId);
      await invalidateAll();
    },
    [aiSmartHealth, invalidateAll],
  );

  const handleAddProgressPhoto = useCallback(
    async (input: AddProgressPhotoFormPayload) => {
      if (!planningPhotos) return;
      await planningPhotos.progressPhotos.pickAndAddProgressPhoto(input);
      await invalidateAll();
    },
    [invalidateAll, planningPhotos],
  );

  const handleCaptureProgressPhoto = useCallback(
    async (input: AddProgressPhotoFormPayload) => {
      if (!planningPhotos) return;
      const source = captureProgressPhoto
        ? await captureProgressPhoto()
        : await (await import('./photoNative')).pickProgressPhotoFromCamera();
      if (!source) return;
      await planningPhotos.progressPhotos.addProgressPhoto({
        diaryDate: input.diaryDate,
        pose: input.pose,
        customPoseLabel: input.customPoseLabel,
        weightKgSnapshot: input.weightKgSnapshot,
        note: input.note,
        source,
      });
      await invalidateAll();
    },
    [captureProgressPhoto, invalidateAll, planningPhotos],
  );

  const handleDeleteProgressPhoto = useCallback(
    async (photoId: string) => {
      if (!planningPhotos) return;
      await planningPhotos.progressPhotos.deleteProgressPhoto(photoId);
      await invalidateAll();
    },
    [invalidateAll, planningPhotos],
  );

  const handleAddWater = useCallback(
    async (amountMl: number) => {
      await healthProgress.logWater({ diaryDate, amountMl });
      await healthProgress.recomputeDailyAggregate(diaryDate);
      await invalidateAll();
    },
    [diaryDate, healthProgress, invalidateAll],
  );

  const handleDeleteWater = useCallback(
    async (logId: string) => {
      await healthProgress.deleteWaterLog(logId);
      await healthProgress.recomputeDailyAggregate(diaryDate);
      await invalidateAll();
    },
    [diaryDate, healthProgress, invalidateAll],
  );

  const handleChangeWaterUnit = useCallback(
    async (preferredUnit: WaterDisplayUnit) => {
      await healthProgress.saveWaterPrefs({ preferredUnit });
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleChangeWaterGoal = useCallback(
    async (dailyGoalMl: number) => {
      await healthProgress.saveWaterPrefs({ dailyGoalMl });
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleLogActivity = useCallback(
    async (input: Omit<LogActivityInput, 'diaryDate'>) => {
      await healthProgress.logActivity({ ...input, diaryDate });
      await healthProgress.recomputeDailyAggregate(diaryDate);
      await invalidateAll();
    },
    [diaryDate, healthProgress, invalidateAll],
  );

  const handleDeleteActivity = useCallback(
    async (activityId: string) => {
      await healthProgress.deleteActivity(activityId);
      await healthProgress.recomputeDailyAggregate(diaryDate);
      await invalidateAll();
    },
    [diaryDate, healthProgress, invalidateAll],
  );

  const handleLogSteps = useCallback(
    async (steps: number) => {
      await healthProgress.logSteps({
        diaryDate,
        steps,
        source: 'MANUAL_CARDIO',
      });
      await healthProgress.recomputeDailyAggregate(diaryDate);
      await invalidateAll();
    },
    [diaryDate, healthProgress, invalidateAll],
  );

  const handleDeleteSteps = useCallback(
    async (stepEntryId: string) => {
      await healthProgress.deleteStepEntry(stepEntryId);
      await healthProgress.recomputeDailyAggregate(diaryDate);
      await invalidateAll();
    },
    [diaryDate, healthProgress, invalidateAll],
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
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleDeleteWeight = useCallback(
    async (id: string) => {
      const deleted = await healthProgress.deleteWeight(id);
      await healthProgress.recomputeDailyAggregate(deleted.diaryDate);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleCreateMeasurementType = useCallback(
    async (input: { label: string; unit: MeasurementUnit }) => {
      await healthProgress.createMeasurementType(input);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleLogMeasurement = useCallback(
    async (input: {
      measurementTypeId: string;
      diaryDate: string;
      valueCanonical: number;
      note?: string;
    }) => {
      await healthProgress.logMeasurement(input);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleDeleteMeasurement = useCallback(
    async (id: string) => {
      await healthProgress.deleteMeasurement(id);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleSaveReminders = useCallback(
    async (prefs: LoggingReminderPrefs) => {
      await healthProgress.saveLoggingReminderPrefs(prefs);
      const result = await healthProgress.syncLoggingReminders({
        locale,
        requestPermission: prefs.enabled,
      });
      setSavedReminderStatus(result.status);
      await invalidateAll();
    },
    [healthProgress, invalidateAll, locale],
  );

  if (progressQuery.isPending && !progressQuery.data) {
    return <Label>{t('loading')}</Label>;
  }

  const data = progressQuery.data;
  if (!data) {
    return <Label>{t('error')}</Label>;
  }

  const latestWeightKg = data.weightEntries[0]?.weightKg;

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
              ...(planningPhotos
                ? ([{ key: 'PHOTOS', label: t('progressSubPhotos') }] as const)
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

      {subTab === 'OVERVIEW' && (
        <ProgressOverview
          onSaveWeight={(weightKg, date) =>
            handleLogWeight({ weightKg, diaryDate: date })
          }
          updating={progressQuery.isPlaceholderData}
          onOpenBody={() => (onSelectTab ?? setSubTab)('BODY')}
          onOpenWater={() => (onSelectTab ?? setSubTab)('WATER')}
          onOpenActivity={() => (onSelectTab ?? setSubTab)('ACTIVITY')}
          onOpenPhotos={
            planningPhotos
              ? () => (onSelectTab ?? setSubTab)('PHOTOS')
              : undefined
          }
          locale={locale}
          weightUnit={weightUnit}
          period={period}
          onPeriodChange={setPeriod}
          overview={data.overview}
          weeklyDigest={data.weeklyDigest}
          foodGroupInsights={data.foodGroupInsights}
          reminderPrefs={data.reminderPrefs}
          reminderStatus={savedReminderStatus ?? data.reminderStatus}
          onSaveReminders={handleSaveReminders}
        />
      )}

      {subTab === 'BODY' && (
        <BodyMetricsView
          locale={locale}
          weightUnit={weightUnit}
          referenceDate={diaryDate}
          weightEntries={data.weightEntries}
          measurementTypes={data.measurementTypes.map((type) => ({
            ...type,
            label: measurementLabel(type, locale),
          }))}
          measurementEntries={data.measurementEntries}
          onLogWeight={handleLogWeight}
          onDeleteWeight={handleDeleteWeight}
          onCreateMeasurementType={handleCreateMeasurementType}
          onLogMeasurement={handleLogMeasurement}
          onDeleteMeasurement={handleDeleteMeasurement}
        />
      )}

      {subTab === 'WATER' && (
        <WaterCard
          summary={data.dayWater}
          prefs={data.waterPrefs}
          locale={locale}
          onAddWater={handleAddWater}
          onDeleteLog={handleDeleteWater}
          onChangeUnit={handleChangeWaterUnit}
          onChangeGoal={handleChangeWaterGoal}
        />
      )}

      {subTab === 'ACTIVITY' && (
        <ActivityView
          summary={data.dayActivity}
          defaultWeightKg={latestWeightKg}
          locale={locale}
          onLogActivity={handleLogActivity}
          onDeleteActivity={handleDeleteActivity}
          onLogSteps={handleLogSteps}
          onDeleteStepEntry={handleDeleteSteps}
        />
      )}

      {subTab === 'PHOTOS' &&
        planningPhotos &&
        (photosQuery.isPending && !photosQuery.data ? (
          <Label>{t('loading')}</Label>
        ) : (
          <ProgressPhotosView
            locale={locale}
            weightUnit={weightUnit}
            defaultDate={diaryDate}
            items={photosQuery.data ?? []}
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
                defaultDate={diaryDate}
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
                defaultDate={diaryDate}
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
