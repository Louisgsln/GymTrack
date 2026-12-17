import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Label } from '../../components/ui';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { usePreferences, useTrainingInterest } from '../../store/preferences';
import type { EcosystemPlatformServices } from '../../services/ecosystemPlatform';
import { computeDailyAggregateFromSources } from '../../services/dailyAggregates';
import type { HealthProgressServices } from '../../services/healthProgress';
import { getUserProfile } from '../../services/onboarding';
import { reportError } from '../../utils/errors';
import { buildWeightProgress } from './weightProgress';
import type { NutritionAdvancedServices } from '../../services/nutritionAdvanced';
import type { NutritionCoreServices } from '../../services/nutritionCore';
import type { TrainingService } from '../../services/training';
import { localDiaryDate } from '../nutrition/calculations';
import type { ProgramService } from '../../services/programs';
import { weekdayForDate } from '../programs/week';
import {
  matchStrengthSessions,
  strengthForDay,
} from '../programs/dailySessions';
import { useDiaryDates } from '../nutrition/useDiaryDates';
import { computeFastingProgress } from '../health/fasting';
import { FastingCard } from '../health/FastingCard';
import type {
  SaveFastingPlanInput,
  StartFastInput,
} from '../../services/fasting';
import type {
  UserStreakSummary,
  WeeklyTrainingStreakResult,
} from '../progress/overview';
import { buildTodayDashboardSummary, type TodayDashboardInput } from './model';
import { TodayDashboard } from './TodayDashboard';
import { readDayRun } from '../../services/running';
import { planSummary } from '../running/runPlan';
import { useRunUnit } from '../running/useRuns';

export type ScheduledStart = { day: number; entryId: string };
export interface BoundTodayViewProps {
  onOpenRunning?: (planId?: string) => void;
  onStartRun?: (planId?: string) => void;
  onOpenRunLibrary?: () => void;
  onOpenRunHistory?: () => void;
  programs?: ProgramService;
  onOpenPrograms?: () => void;
  onOpenHistory?: () => void;
  todayDate?: string;
  isOffline?: boolean;
  healthProgress: HealthProgressServices;
  nutritionCore: NutritionCoreServices;
  nutritionAdvanced: NutritionAdvancedServices;
  training: TrainingService;
  ecosystemPlatform?: EcosystemPlatformServices;
  unreadCount?: number;
  onOpenNotifications?: () => void;
  startingWorkout?: boolean;
  onStartWorkout?: (scheduled?: ScheduledStart) => void;
  onResumeWorkout?: () => void;
  onOpenRoutines?: () => void;
  onOpenDiary?: () => void;
  onLogFood?: () => void;
  onOpenProgress?: (
    section?: 'body' | 'activity' | 'water' | 'fasting' | 'medication',
  ) => void;
}

export type ConnectedTodayViewProps = Omit<
  BoundTodayViewProps,
  | 'healthProgress'
  | 'nutritionCore'
  | 'nutritionAdvanced'
  | 'training'
  | 'programs'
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
    programs,
    ecosystemPlatform,
  } = useServices();
  return (
    <BoundTodayView
      {...props}
      healthProgress={healthProgress}
      nutritionCore={nutritionCore}
      nutritionAdvanced={nutritionAdvanced}
      training={training}
      programs={programs}
      ecosystemPlatform={explicitEcosystemPlatform ?? ecosystemPlatform}
    />
  );
}

export function BoundTodayView({
  onOpenRunning,
  onStartRun,
  onOpenRunLibrary,
  onOpenRunHistory,
  todayDate,
  programs,
  onOpenPrograms,
  onOpenHistory,
  isOffline,
  healthProgress,
  nutritionAdvanced,
  training,
  ecosystemPlatform,
  unreadCount,
  onOpenNotifications,
  startingWorkout,
  onStartWorkout,
  onResumeWorkout,
  onOpenRoutines,
  onOpenDiary,
  onLogFood,
  onOpenProgress,
}: BoundTodayViewProps) {
  const t = useTranslation();
  const interest = useTrainingInterest();
  const locale = usePreferences((state) => state.locale);
  const weightUnit = usePreferences((state) => state.weightUnit);
  const queryClient = useQueryClient();
  const { resolvedToday: diaryDate } = useDiaryDates(undefined, todayDate);

  const weightQuery = useQuery({
    queryKey: ['today', healthProgress.ownerId, diaryDate, 'weight'],
    queryFn: async () => {
      const [entries, profile] = await Promise.all([
        healthProgress.listWeightHistory({ endDate: diaryDate }),
        getUserProfile(healthProgress.repo, healthProgress.ownerId).catch(
          (error) => {
            reportError('today.weightProfile', error);
            return null;
          },
        ),
      ]);
      return buildWeightProgress(entries, diaryDate, profile);
    },
  });

  const showRuns = interest !== 'strength' && !!onOpenRunning;
  const dayRun = useQuery({
    queryKey: ['today', healthProgress.ownerId, diaryDate, 'run'],
    queryFn: () => readDayRun(healthProgress.repo, diaryDate),
    enabled: showRuns,
  });
  const runUnit = useRunUnit(healthProgress, showRuns && !!dayRun.data);

  const homePrefsQuery = useQuery({
    queryKey: [
      'home-preferences',
      ecosystemPlatform?.ownerId ?? healthProgress.ownerId,
    ],
    queryFn: () => ecosystemPlatform!.personalization.getHomePreferences(),
    enabled: Boolean(ecosystemPlatform),
  });

  const todayQuery = useQuery({
    queryKey: ['today', healthProgress.ownerId, diaryDate],
    queryFn: async () => {
      const day = weekdayForDate(diaryDate);
      const scheduledWorkouts = strengthForDay(
        (await programs?.week()) ?? [],
        day,
      );
      const [
        aggregate,
        goal,
        waterPrefs,
        activitySummary,
        activeFast,
        fastingPlan,
        fastingHistory,
        completion,
        streaks,
      ] = await Promise.all([
        computeDailyAggregateFromSources(
          healthProgress.repo,
          healthProgress.ownerId,
          diaryDate,
        ),
        nutritionAdvanced.resolveDailyNutritionGoal(diaryDate, {
          hasPlannedProgramWorkout: scheduledWorkouts.length > 0,
        }),
        healthProgress.getWaterPrefs(),
        healthProgress.getDayActivitySummary(diaryDate),
        healthProgress.getActiveFast(),
        healthProgress.getFastingPlan(),
        healthProgress.listFastingHistory({ limit: 10 }),
        healthProgress.getDayCompletion(diaryDate),
        typeof healthProgress.computeUserStreaks === 'function'
          ? healthProgress.computeUserStreaks(diaryDate).catch((error) => {
              reportError('today.streaks', error);
              return null;
            })
          : Promise.resolve(null),
      ]);
      const fastingProgress = activeFast
        ? computeFastingProgress(activeFast, healthProgress.repo.runtime.now())
        : null;

      const summaryInput = {
        diaryDate,
        dailyAggregate: aggregate,
        computedGoal: goal,
        water: {
          totalMl: aggregate.waterMl,
          goalMl: waterPrefs.dailyGoalMl,
        },
        activity: {
          steps: activitySummary.totalSteps,
          usesGarmin: !!activitySummary.garminStepsId,
          phoneSource: activitySummary.phoneSource,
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
      } satisfies TodayDashboardInput;

      const trainingStreak: WeeklyTrainingStreakResult | undefined =
        streaks && 'trainingWeekly' in streaks
          ? (streaks as UserStreakSummary).trainingWeekly
          : undefined;

      return {
        summaryInput,
        activeFast,
        fastingPlan,
        fastingHistory,
        scheduledWorkouts,
        loggedRun: activitySummary.activities.find(
          (a) => a.activityType === 'RUNNING',
        ),
        trainingStreak,
      };
    },
  });

  // Share the live session with Train. Only title, counters and schedule
  // changes should update this card, not each rep or rest adjustment.
  const assignments =
    interest === 'running' ? undefined : todayQuery.data?.scheduledWorkouts;
  const trainingQuery = useQuery({
    queryKey: ['training'],
    queryFn: () => training.state(),
    select: useCallback(
      ({
        active,
        history,
        workoutExercises,
        sets,
      }: Awaited<ReturnType<TrainingService['state']>>) => {
        if (!active) {
          const completed = history.filter(
            (w) => localDiaryDate(new Date(w.startedAt)) === diaryDate,
          );
          const { scheduled } = matchStrengthSessions(
            assignments ?? [],
            completed,
          );
          const planned =
            scheduled.find((entry) => !entry.done) ??
            scheduled.find(
              (entry) => entry.routineId === completed[0]?.routineId,
            ) ??
            scheduled[0];
          return {
            planned,
            activeWorkout: null,
            completedTitle: completed[0]?.title,
          };
        }
        const ids = new Set(
          workoutExercises
            .filter((item) => item.workoutId === active.id)
            .map((item) => item.id),
        );
        const completedSets = sets.filter(
          (s) => ids.has(s.workoutExerciseId) && s.completedAt && !s.deletedAt,
        ).length;
        return {
          planned: undefined,
          activeWorkout: {
            id: active.id,
            title: active.title,
            exerciseCount: ids.size,
            completedSets,
            startedAt: active.startedAt,
          },
        };
      },
      [diaryDate, assignments],
    ),
  });

  const invalidateAll = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['today'] });
    await queryClient.invalidateQueries({ queryKey: ['progress'] });
    await queryClient.invalidateQueries({ queryKey: ['nutrition'] });
  }, [queryClient]);

  const handleSaveWeight = useCallback(
    async (weightKg: number, weighInDate: string) => {
      await healthProgress.logWeight({ diaryDate: weighInDate, weightKg });
      // The weight is persisted. A failed aggregate refresh must not cause a second log.
      await healthProgress
        .recomputeDailyAggregate(weighInDate)
        .catch((error) => reportError('today.weightAggregate', error));
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: ['today', healthProgress.ownerId],
        }),
        queryClient.invalidateQueries({
          queryKey: ['progress', healthProgress.ownerId],
        }),
      ]);
    },
    [healthProgress, queryClient],
  );

  const [actionError, setActionError] = useState<string | null>(null);

  const handleQuickAddWater = useCallback(
    async (amountMl: number) => {
      try {
        setActionError(null);
        await healthProgress.logWater({ diaryDate, amountMl });
        await healthProgress.recomputeDailyAggregate(diaryDate);
        await invalidateAll();
      } catch (error) {
        reportError('today.quickAddWater', error);
        setActionError(t('error'));
      }
    },
    [diaryDate, healthProgress, invalidateAll, t],
  );

  const handleSaveFastingPlan = useCallback(
    async (input: SaveFastingPlanInput) => {
      await healthProgress.saveFastingPlan(input);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleStartFast = useCallback(
    async (input?: StartFastInput) => {
      await healthProgress.startFast(input);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleEndFast = useCallback(
    async (fastId: string) => {
      await healthProgress.endFast(fastId);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const handleCancelFast = useCallback(
    async (fastId: string) => {
      await healthProgress.cancelFast(fastId);
      await invalidateAll();
    },
    [healthProgress, invalidateAll],
  );

  const planned = trainingQuery.data?.planned;
  const startToday = useCallback(() => {
    if (planned && !planned.done)
      onStartWorkout?.({ day: planned.day, entryId: planned.entryId });
    else onStartWorkout?.();
  }, [planned, onStartWorkout]);

  if (
    todayQuery.isPending ||
    trainingQuery.isPending ||
    (showRuns && dayRun.isPending) ||
    (Boolean(ecosystemPlatform) && homePrefsQuery.isPending)
  ) {
    return <TodayDashboard loading locale={locale} />;
  }

  const data = todayQuery.data;
  if (!data || !trainingQuery.data) {
    return <Label>{t('error')}</Label>;
  }
  const run = dayRun.data
    ? {
        id: dayRun.data.id,
        title: dayRun.data.title,
        done: dayRun.data.done,
        detail: planSummary(dayRun.data, runUnit.data ?? 'km', locale),
      }
    : data.loggedRun
      ? { title: data.loggedRun.label, done: true }
      : undefined;
  const summary = buildTodayDashboardSummary({
    ...data.summaryInput,
    activeWorkout: trainingQuery.data.activeWorkout,
    isOffline,
  });

  return (
    <View style={{ gap: 12 }}>
      {actionError ? <Label>{actionError}</Label> : null}
      <TodayDashboard
        unreadCount={unreadCount}
        onOpenNotifications={onOpenNotifications}
        startingWorkout={startingWorkout}
        summary={summary}
        locale={locale}
        isOffline={isOffline}
        homePreferences={
          homePrefsQuery.data
            ? {
                cardOrder: homePrefsQuery.data.cardOrder,
                hiddenCards: homePrefsQuery.data.hiddenCards,
                compactMode: homePrefsQuery.data.compactMode,
              }
            : undefined
        }
        onResumeWorkout={onResumeWorkout}
        scheduledWorkout={planned}
        completedWorkoutTitle={trainingQuery.data.completedTitle}
        interest={interest}
        running={
          showRuns && onOpenRunning
            ? {
                run,
                onOpen: onOpenRunning,
                onStart: onStartRun,
                onLibrary: onOpenRunLibrary,
                onHistory: onOpenRunHistory,
              }
            : undefined
        }
        trainingStreak={data.trainingStreak}
        onOpenPrograms={onOpenPrograms}
        onOpenHistory={onOpenHistory}
        onStartWorkout={startToday}
        onOpenRoutines={onOpenRoutines}
        onOpenDiary={onOpenDiary}
        onLogFood={onLogFood ?? onOpenDiary}
        onQuickAddWater={(ml) => {
          void handleQuickAddWater(ml);
        }}
        onOpenHydration={() => onOpenProgress?.('water')}
        onLogActivity={() => onOpenProgress?.('activity')}
        onOpenFasting={() => onOpenProgress?.('fasting')}
        fastingCard={
          data.activeFast ? (
            <FastingCard
              plan={data.fastingPlan}
              activeFast={data.activeFast}
              history={data.fastingHistory}
              nowIso={healthProgress.repo.runtime.now()}
              locale={locale}
              onSavePlan={handleSaveFastingPlan}
              onStartFast={handleStartFast}
              onEndFast={handleEndFast}
              onCancelFast={handleCancelFast}
            />
          ) : undefined
        }
        weightUnit={weightUnit}
        weightProgress={weightQuery.data}
        onSaveWeight={handleSaveWeight}
        onViewProgress={onOpenProgress}
      />
    </View>
  );
}
