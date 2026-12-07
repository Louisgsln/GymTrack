import type { EntityRepository } from '../repositories/entities';
import {
  buildFoodGroupInsights,
  buildProgressOverview,
  buildWeeklyDigest,
  computeUserStreaks,
} from '../features/progress/overview';
import type {
  DailyCompletionStatus,
  LoggingReminderPrefs,
  MeasurementUnit,
  WaterPrefs,
} from '../types/healthProgress';
import {
  deleteActivity,
  deleteStepEntry,
  getDayActivitySummary,
  listActivitiesInRange,
  listDayActivities,
  listDaySteps,
  logActivity,
  logSteps,
  updateActivity,
  type GetDayActivitySummaryOptions,
  type LogActivityInput,
  type LogStepsInput,
  type UpdateActivityPatch,
} from './activity';
import {
  archiveMeasurementType,
  createMeasurementType,
  deleteMeasurement,
  deleteWeight,
  ensureDefaultMeasurementTypes,
  listMeasurementHistory,
  listMeasurementTypes,
  listWeightHistory,
  logMeasurement,
  logWeight,
  type LogMeasurementInput,
  type LogWeightInput,
} from './bodyMetrics';
import {
  getDailyAggregate,
  listDailyAggregates,
  processPendingDailyEvents,
  rebuildAllDailyAggregates,
  recomputeDailyAggregate,
  type GetDailyAggregateOptions,
  type ProcessPendingDailyEventsOptions,
} from './dailyAggregates';
import {
  completeDay,
  getDayCompletion,
  listDayCompletions,
  reopenDay,
  type CompleteDayInput,
} from './dailyCompletion';
import {
  createDomainEventBus,
  listDomainEvents,
  listUnprocessedEvents,
  markEventsProcessed,
  purgeProcessedEvents,
  recordDomainEvent,
  type ListDomainEventsOptions,
  type RecordDomainEventInput,
} from './eventBus';
import {
  cancelFast,
  endFast,
  getActiveFast,
  getFastingPlan,
  listFastingHistory,
  saveFastingPlan,
  startFast,
  type FinishFastOptions,
  type ListFastingHistoryOptions,
  type SaveFastingPlanInput,
  type StartFastInput,
} from './fasting';
import {
  getLoggingReminderPrefs,
  LoggingReminderService,
  saveLoggingReminderPrefs,
  syncLoggingReminders,
  type ReminderNotificationAdapter,
} from './loggingReminders';
import {
  getExerciseTrainingAggregate,
  getUserTrainingAggregate,
  listExerciseTrainingAggregates,
  processPendingTrainingEvents,
  recomputeTrainingAggregates,
  type GetTrainingAggregateOptions,
  type ProcessPendingTrainingEventsOptions,
} from './trainingAggregates';
import {
  deleteWaterLog,
  getDayWater,
  getWaterHistory,
  getWaterPrefs,
  logWater,
  saveWaterPrefs,
  type LogWaterInput,
} from './water';

export interface HealthProgressOptions {
  reminderAdapter?: ReminderNotificationAdapter | null;
}

export function createHealthProgressServices(
  repo: EntityRepository,
  options: HealthProgressOptions = {},
) {
  const db = repo.db;
  const ownerId = repo.ownerId;
  const eventBus = createDomainEventBus();
  const reminders = new LoggingReminderService(
    db,
    ownerId,
    options.reminderAdapter ?? null,
  );

  return {
    repo,
    ownerId,
    eventBus,
    reminders,

    // Hydration (§96–§97)
    getWaterPrefs: () => getWaterPrefs(db, ownerId),
    saveWaterPrefs: (patch: Partial<WaterPrefs>) =>
      saveWaterPrefs(db, ownerId, patch),
    logWater: (input: LogWaterInput) => logWater(db, repo, ownerId, input),
    deleteWaterLog: (logId: string) => deleteWaterLog(repo, ownerId, logId),
    getDayWater: (diaryDate: string) =>
      getDayWater(db, repo, ownerId, diaryDate),
    getWaterHistory: (startDate: string, endDate: string, maxDays?: number) =>
      getWaterHistory(db, repo, ownerId, startDate, endDate, maxDays),

    // Activity & Steps (§98–§101)
    logActivity: (input: LogActivityInput) =>
      logActivity(db, repo, ownerId, input),
    updateActivity: (activityId: string, patch: UpdateActivityPatch) =>
      updateActivity(repo, ownerId, activityId, patch),
    deleteActivity: (activityId: string) =>
      deleteActivity(repo, ownerId, activityId),
    listDayActivities: (diaryDate: string) =>
      listDayActivities(repo, ownerId, diaryDate),
    listActivitiesInRange: (
      startDate: string,
      endDate: string,
      maxDays?: number,
    ) => listActivitiesInRange(repo, ownerId, startDate, endDate, maxDays),
    logSteps: (input: LogStepsInput) => logSteps(db, repo, ownerId, input),
    deleteStepEntry: (stepEntryId: string) =>
      deleteStepEntry(repo, ownerId, stepEntryId),
    listDaySteps: (diaryDate: string) => listDaySteps(repo, ownerId, diaryDate),
    getDayActivitySummary: (
      diaryDate: string,
      opts?: GetDayActivitySummaryOptions,
    ) => getDayActivitySummary(repo, ownerId, diaryDate, opts),

    // Optional Non-Medical Fasting (§102)
    getFastingPlan: () => getFastingPlan(repo, ownerId),
    saveFastingPlan: (input: SaveFastingPlanInput) =>
      saveFastingPlan(db, repo, ownerId, input),
    startFast: (input?: StartFastInput) => startFast(db, repo, ownerId, input),
    endFast: (fastId: string, opts?: FinishFastOptions) =>
      endFast(repo, ownerId, fastId, opts),
    cancelFast: (fastId: string, opts?: FinishFastOptions) =>
      cancelFast(repo, ownerId, fastId, opts),
    getActiveFast: () => getActiveFast(repo, ownerId),
    listFastingHistory: (opts?: ListFastingHistoryOptions) =>
      listFastingHistory(repo, ownerId, opts),

    // Body Metrics (§103–§104)
    ensureDefaultMeasurementTypes: (locale?: string) =>
      ensureDefaultMeasurementTypes(db, repo, ownerId, locale),
    listMeasurementTypes: (opts?: { includeArchived?: boolean }) =>
      listMeasurementTypes(repo, ownerId, opts),
    createMeasurementType: (input: {
      label: string;
      unit: MeasurementUnit;
      key?: string;
    }) => createMeasurementType(db, repo, ownerId, input),
    archiveMeasurementType: (typeId: string) =>
      archiveMeasurementType(repo, ownerId, typeId),
    logWeight: (input: LogWeightInput) => logWeight(db, repo, ownerId, input),
    deleteWeight: (weightEntryId: string) =>
      deleteWeight(repo, ownerId, weightEntryId),
    listWeightHistory: (opts?: {
      startDate?: string;
      endDate?: string;
      limit?: number;
    }) => listWeightHistory(repo, ownerId, opts),
    logMeasurement: (input: LogMeasurementInput) =>
      logMeasurement(db, repo, ownerId, input),
    deleteMeasurement: (measurementEntryId: string) =>
      deleteMeasurement(repo, ownerId, measurementEntryId),
    listMeasurementHistory: (opts?: {
      measurementTypeId?: string;
      startDate?: string;
      endDate?: string;
      limit?: number;
    }) => listMeasurementHistory(repo, ownerId, opts),

    // Complete Day, Overview, Digest, Food Groups, Streaks (§107–§111)
    completeDay: (input: CompleteDayInput) =>
      completeDay(db, repo, ownerId, input),
    reopenDay: (diaryDate: string) => reopenDay(repo, ownerId, diaryDate),
    getDayCompletion: (diaryDate: string) =>
      getDayCompletion(repo, ownerId, diaryDate),
    listDayCompletions: (opts?: {
      startDate?: string;
      endDate?: string;
      status?: DailyCompletionStatus;
    }) => listDayCompletions(repo, ownerId, opts),
    computeUserStreaks: (referenceDate: string, waterGoalMl?: number) =>
      computeUserStreaks(repo, ownerId, referenceDate, waterGoalMl),
    buildProgressOverview: (opts: {
      referenceDate: string;
      periodDays?: number;
      waterGoalMl?: number;
    }) => buildProgressOverview(repo, ownerId, opts),
    buildWeeklyDigest: (weekEndDate: string) =>
      buildWeeklyDigest(repo, ownerId, weekEndDate),
    buildFoodGroupInsights,

    // Logging Reminders (§112)
    getLoggingReminderPrefs: () => getLoggingReminderPrefs(db, ownerId),
    saveLoggingReminderPrefs: (prefs: LoggingReminderPrefs) =>
      saveLoggingReminderPrefs(db, ownerId, prefs),
    syncLoggingReminders: (opts?: {
      adapter?: ReminderNotificationAdapter | null;
      requestPermission?: boolean;
      locale?: 'fr' | 'en';
    }) =>
      syncLoggingReminders(db, ownerId, {
        adapter: options.reminderAdapter ?? null,
        ...opts,
      }),

    // Local Event Bus & Derived Aggregates (§231, §233–§234)
    recordDomainEvent: (input: Omit<RecordDomainEventInput, 'ownerId'>) =>
      recordDomainEvent(
        db,
        { ...input, ownerId },
        { id: repo.runtime.id(), createdAt: repo.runtime.now(), bus: eventBus },
      ),
    listUnprocessedEvents: (limit?: number) =>
      listUnprocessedEvents(db, ownerId, limit),
    listDomainEvents: (opts?: ListDomainEventsOptions) =>
      listDomainEvents(db, ownerId, opts),
    markEventsProcessed: (eventIds: string[]) =>
      markEventsProcessed(db, ownerId, eventIds, repo.runtime.now()),
    purgeProcessedEvents: (olderThanIso: string) =>
      purgeProcessedEvents(db, ownerId, olderThanIso),

    recomputeDailyAggregate: (diaryDate: string) =>
      recomputeDailyAggregate(db, repo, ownerId, diaryDate),
    getDailyAggregate: (diaryDate: string, opts?: GetDailyAggregateOptions) =>
      getDailyAggregate(db, repo, ownerId, diaryDate, opts),
    listDailyAggregates: (startDate: string, endDate: string) =>
      listDailyAggregates(db, repo, ownerId, startDate, endDate),
    rebuildAllDailyAggregates: () =>
      rebuildAllDailyAggregates(db, repo, ownerId),
    processPendingDailyEvents: (opts?: ProcessPendingDailyEventsOptions) =>
      processPendingDailyEvents(db, repo, ownerId, opts),

    recomputeTrainingAggregates: () =>
      recomputeTrainingAggregates(db, repo, ownerId),
    getUserTrainingAggregate: (opts?: GetTrainingAggregateOptions) =>
      getUserTrainingAggregate(db, repo, ownerId, opts),
    getExerciseTrainingAggregate: (
      exerciseId: string,
      opts?: GetTrainingAggregateOptions,
    ) => getExerciseTrainingAggregate(db, repo, ownerId, exerciseId, opts),
    listExerciseTrainingAggregates: (opts?: GetTrainingAggregateOptions) =>
      listExerciseTrainingAggregates(db, repo, ownerId, opts),
    processPendingTrainingEvents: (
      opts?: ProcessPendingTrainingEventsOptions,
    ) => processPendingTrainingEvents(db, repo, ownerId, opts),
  };
}

export type HealthProgressServices = ReturnType<
  typeof createHealthProgressServices
>;
