import type { ReactNode } from 'react';
import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { usePreferences } from '../../store/preferences';
import type { EcosystemPlatformServices } from '../../services/ecosystemPlatform';
import { computeDailyAggregateFromSources } from '../../services/dailyAggregates';
import type { HealthProgressServices } from '../../services/healthProgress';
import type { NutritionAdvancedServices } from '../../services/nutritionAdvanced';
import type { NutritionCoreServices } from '../../services/nutritionCore';
import type { TrainingService } from '../../services/training';
import { localDiaryDate } from '../nutrition/calculations';
import { computeFastingProgress } from '../health/fasting';
import { CompleteDayModal } from '../progress/CompleteDayModal';
import { buildTodayDashboardSummary, type TodayQuickActionId } from './model';
import { TodayDashboard } from './TodayDashboard';

export interface BoundTodayViewProps {
  todayDate?: string;
  isOffline?: boolean;
  healthProgress: HealthProgressServices;
  nutritionCore: NutritionCoreServices;
  nutritionAdvanced: NutritionAdvancedServices;
  training: TrainingService;
  ecosystemPlatform?: EcosystemPlatformServices;
  headerActions?: ReactNode;
  unreadCount?: number;
  onOpenNotifications?: () => void;
  startingWorkout?: boolean;
  onStartWorkout?: () => void;
  onResumeWorkout?: () => void;
  onOpenRoutines?: () => void;
  onOpenDiary?: () => void;
  onLogFood?: () => void;
  onScanBarcode?: () => void;
  onOpenGoalsAnalytics?: () => void;
  onOpenProgress?: (section?: 'body' | 'activity' | 'water') => void;
  onQuickAddFood?: () => void;
}

export type ConnectedTodayViewProps = Omit<
  BoundTodayViewProps,
  | 'healthProgress'
  | 'nutritionCore'
  | 'nutritionAdvanced'
  | 'training'
  | 'ecosystemPlatform'
> & {
  ecosystemPlatform?: EcosystemPlatformServices;
};

export function ConnectedTodayView({
  ecosystemPlatform: explicitEcosystemPlatform,
  ...props
}: ConnectedTodayViewProps) {
  const {
    healthProgress,
    nutritionCore,
    nutritionAdvanced,
    training,
    ecosystemPlatform,
  } = useServices();
  return (
    <BoundTodayView
      {...props}
      healthProgress={healthProgress}
      nutritionCore={nutritionCore}
      nutritionAdvanced={nutritionAdvanced}
      training={training}
      ecosystemPlatform={explicitEcosystemPlatform ?? ecosystemPlatform}
    />
  );
}

export function BoundTodayView({
  todayDate,
  isOffline,
  healthProgress,
  nutritionAdvanced,
  training,
  ecosystemPlatform,
  headerActions,
  unreadCount,
  onOpenNotifications,
  startingWorkout,
  onStartWorkout,
  onResumeWorkout,
  onOpenRoutines,
  onOpenDiary,
  onLogFood,
  onScanBarcode,
  onOpenGoalsAnalytics,
  onOpenProgress,
  onQuickAddFood,
}: BoundTodayViewProps) {
  const t = useTranslation();
  const locale = usePreferences((state) => state.locale);
  const queryClient = useQueryClient();
  const diaryDate = todayDate ?? localDiaryDate(new Date());
  const [completeModalOpen, setCompleteModalOpen] = useState(false);

  const todayQuery = useQuery({
    queryKey: ['today', healthProgress.ownerId, diaryDate],
    queryFn: async () => {
      const [
        trainingState,
        aggregate,
        goal,
        waterPrefs,
        activitySummary,
        activeFast,
        fastingPlan,
        completion,
        streaks,
        homePreferences,
      ] = await Promise.all([
        training.state(),
        computeDailyAggregateFromSources(
          healthProgress.repo,
          healthProgress.ownerId,
          diaryDate,
        ),
        nutritionAdvanced.resolveDailyNutritionGoal(diaryDate),
        healthProgress.getWaterPrefs(),
        healthProgress.getDayActivitySummary(diaryDate),
        healthProgress.getActiveFast(),
        healthProgress.getFastingPlan(),
        healthProgress.getDayCompletion(diaryDate),
        healthProgress.computeUserStreaks(diaryDate),
        ecosystemPlatform
          ? ecosystemPlatform.personalization.getHomePreferences()
          : Promise.resolve(null),
      ]);

      const activeExerciseIds = new Set(
        trainingState.workoutExercises
          .filter((item) => item.workoutId === trainingState.active?.id)
          .map((item) => item.id),
      );
      const activeWorkout = trainingState.active
        ? {
            id: trainingState.active.id,
            title: trainingState.active.title,
            exerciseCount: activeExerciseIds.size,
            completedSets: trainingState.sets.filter(
              (s) =>
                activeExerciseIds.has(s.workoutExerciseId) &&
                Boolean(s.completedAt) &&
                !s.deletedAt,
            ).length,
            startedAt: trainingState.active.startedAt,
          }
        : null;

      const fastingProgress = activeFast
        ? computeFastingProgress(activeFast, healthProgress.repo.runtime.now())
        : null;

      const summary = buildTodayDashboardSummary({
        diaryDate,
        dailyAggregate: aggregate,
        computedGoal: goal,
        activeWorkout,
        water: {
          totalMl: aggregate.waterMl,
          goalMl: waterPrefs.dailyGoalMl,
        },
        activity: {
          steps: aggregate.steps,
          deduplicatedExerciseCalories: aggregate.deduplicatedExerciseCalories,
          activityCount: activitySummary.activities.length,
        },
        fasting:
          activeFast && fastingProgress
            ? {
                enabled: true,
                active: true,
                protocol: fastingPlan?.protocol ?? '16_8',
                elapsedMinutes: fastingProgress.elapsedMinutes,
                remainingMinutes: fastingProgress.remainingMinutes,
                percent: fastingProgress.percent,
                startedAt: activeFast.startedAt,
                targetEndAt: activeFast.targetEndAt,
              }
            : null,
        streaks,
        dayCompleted: completion?.status === 'COMPLETED',
        isOffline,
      });

      return { summary, completion, aggregate, goal, homePreferences };
    },
  });

  const invalidateAll = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['today'] });
    await queryClient.invalidateQueries({ queryKey: ['progress'] });
    await queryClient.invalidateQueries({ queryKey: ['nutrition'] });
  }, [queryClient]);

  const handleDismissDiscoveryTip = useCallback(
    async (tipId: string) => {
      if (!ecosystemPlatform) return;
      await ecosystemPlatform.personalization.dismissDiscoveryTip(tipId);
      await queryClient.invalidateQueries({ queryKey: ['today'] });
      await queryClient.invalidateQueries({ queryKey: ['home-preferences'] });
    },
    [ecosystemPlatform, queryClient],
  );

  const handleQuickAddWater = useCallback(
    async (amountMl: number) => {
      await healthProgress.logWater({ diaryDate, amountMl });
      await healthProgress.recomputeDailyAggregate(diaryDate);
      await invalidateAll();
    },
    [diaryDate, healthProgress, invalidateAll],
  );

  const handleCompleteDay = useCallback(
    async (input: {
      diaryDate: string;
      totalCalories: number;
      goalCalories?: number;
      note?: string;
    }) => {
      await healthProgress.completeDay(input);
      await healthProgress.recomputeDailyAggregate(input.diaryDate);
      setCompleteModalOpen(false);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleReopenDay = useCallback(
    async (targetDate: string) => {
      await healthProgress.reopenDay(targetDate);
      await healthProgress.recomputeDailyAggregate(targetDate);
      setCompleteModalOpen(false);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleQuickAction = useCallback(
    (actionId: TodayQuickActionId) => {
      switch (actionId) {
        case 'RESUME_WORKOUT':
          onResumeWorkout?.();
          break;
        case 'START_WORKOUT':
          onStartWorkout?.();
          break;
        case 'QUICK_ADD':
          (onQuickAddFood ?? onOpenDiary)?.();
          break;
        case 'LOG_FOOD':
          (onLogFood ?? onOpenDiary)?.();
          break;
        case 'LOG_WATER':
          void handleQuickAddWater(250);
          break;
        case 'LOG_WEIGHT':
          onOpenProgress?.('body');
          break;
        case 'LOG_ACTIVITY':
          onOpenProgress?.('activity');
          break;
        case 'COMPLETE_DAY':
        case 'REOPEN_DAY':
          setCompleteModalOpen(true);
          break;
      }
    },
    [
      handleQuickAddWater,
      onLogFood,
      onOpenDiary,
      onQuickAddFood,
      onOpenProgress,
      onResumeWorkout,
      onStartWorkout,
    ],
  );

  if (todayQuery.isPending && !todayQuery.data) {
    return <TodayDashboard loading locale={locale} />;
  }

  const data = todayQuery.data;
  if (!data) {
    return <Label>{t('error')}</Label>;
  }

  const discoveryTips =
    ecosystemPlatform && data.homePreferences
      ? ecosystemPlatform.personalization.getPendingFeatureDiscoveryTips(
          data.homePreferences,
          locale,
        )
      : undefined;

  return (
    <View style={{ gap: 12 }}>
      <TodayDashboard
        headerActions={headerActions}
        unreadCount={unreadCount}
        onOpenNotifications={onOpenNotifications}
        startingWorkout={startingWorkout}
        summary={data.summary}
        locale={locale}
        isOffline={isOffline}
        homePreferences={
          data.homePreferences
            ? {
                cardOrder: data.homePreferences.cardOrder,
                hiddenCards: data.homePreferences.hiddenCards,
                compactMode: data.homePreferences.compactMode,
              }
            : undefined
        }
        discoveryTips={discoveryTips}
        onDismissDiscoveryTip={
          ecosystemPlatform
            ? (tipId) => {
                void handleDismissDiscoveryTip(tipId);
              }
            : undefined
        }
        onQuickAction={handleQuickAction}
        onScanBarcode={onScanBarcode}
        onResumeWorkout={onResumeWorkout}
        onStartWorkout={onStartWorkout}
        onOpenRoutines={onOpenRoutines}
        onOpenDiary={onOpenDiary}
        onLogFood={onLogFood ?? onOpenDiary}
        onOpenGoalsAnalytics={onOpenGoalsAnalytics}
        onQuickAddWater={(ml) => {
          void handleQuickAddWater(ml);
        }}
        onOpenHydration={() => onOpenProgress?.('water')}
        onLogActivity={() => onOpenProgress?.('activity')}
        onCompleteDay={() => setCompleteModalOpen(true)}
        onReopenDay={() => setCompleteModalOpen(true)}
        onViewProgress={onOpenProgress}
      />
      <CompleteDayModal
        visible={completeModalOpen}
        locale={locale}
        diaryDate={diaryDate}
        totalCalories={data.summary.nutrition.caloriesConsumed}
        goalCalories={data.summary.nutrition.caloriesGoal}
        existingCompletion={data.completion}
        onComplete={handleCompleteDay}
        onReopen={handleReopenDay}
        onClose={() => setCompleteModalOpen(false)}
      />
    </View>
  );
}
