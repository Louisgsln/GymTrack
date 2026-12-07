import { z } from 'zod';
import { activitySourceSchema } from './nutritionAdvanced';

const healthBase = {
  id: z.uuid(),
  ownerId: z.uuid(),
  revision: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
};

export const activityTypes = [
  'CARDIO',
  'WALKING',
  'RUNNING',
  'CYCLING',
  'SWIMMING',
  'HIIT',
  'SPORTS',
  'OTHER',
] as const;
export const activityTypeSchema = z.enum(activityTypes);
export type ActivityType = (typeof activityTypes)[number];

export const measurementUnits = ['cm', 'mm', 'percent'] as const;
export const measurementUnitSchema = z.enum(measurementUnits);
export type MeasurementUnit = (typeof measurementUnits)[number];

export const dailyCompletionStatuses = ['COMPLETED', 'REOPENED'] as const;
export const dailyCompletionStatusSchema = z.enum(dailyCompletionStatuses);
export type DailyCompletionStatus = (typeof dailyCompletionStatuses)[number];

export const fastingProtocols = [
  '16_8',
  '18_6',
  '14_10',
  '20_4',
  'CUSTOM',
] as const;
export const fastingProtocolSchema = z.enum(fastingProtocols);
export type FastingProtocol = (typeof fastingProtocols)[number];

export const fastingLogStatuses = ['ACTIVE', 'COMPLETED', 'CANCELLED'] as const;
export const fastingLogStatusSchema = z.enum(fastingLogStatuses);
export type FastingLogStatus = (typeof fastingLogStatuses)[number];

export const waterDisplayUnits = ['ml', 'L', 'oz'] as const;
export const waterDisplayUnitSchema = z.enum(waterDisplayUnits);
export type WaterDisplayUnit = (typeof waterDisplayUnits)[number];

export const domainEventTypes = [
  'WORKOUT_COMPLETED',
  'WORKOUT_UPDATED',
  'FOOD_LOGGED',
  'FOOD_UPDATED',
  'WATER_LOGGED',
  'ACTIVITY_LOGGED',
  'STEPS_LOGGED',
  'WEIGHT_LOGGED',
  'MEASUREMENT_LOGGED',
  'DAY_COMPLETED',
  'FAST_UPDATED',
  'GOAL_UPDATED',
] as const;
export const domainEventTypeSchema = z.enum(domainEventTypes);
export type DomainEventType = (typeof domainEventTypes)[number];

export const trainingAggregateScopes = ['USER_SUMMARY', 'EXERCISE'] as const;
export const trainingAggregateScopeSchema = z.enum(trainingAggregateScopes);
export type TrainingAggregateScope = (typeof trainingAggregateScopes)[number];

/** Syncable hydration entry stored in canonical milliliters (table `water_logs`, §96–§97). */
export const waterLogSchema = z.object({
  ...healthBase,
  diaryDate: z.iso.date(),
  amountMl: z.number().finite().positive().max(20000),
  loggedAt: z.iso.datetime(),
  note: z.string().max(1000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type WaterLog = z.infer<typeof waterLogSchema>;

/** Syncable activity/cardio entry with source & externalEventId for §90 anti-double-counting (table `activity_entries`, §98–§99). */
export const activityEntrySchema = z.object({
  ...healthBase,
  diaryDate: z.iso.date(),
  activityType: activityTypeSchema,
  label: z.string().trim().min(1).max(160),
  durationMinutes: z.number().finite().positive().max(1440),
  distanceMeters: z.number().finite().nonnegative().max(500000).optional(),
  caloriesEstimated: z.number().finite().nonnegative().max(25000),
  source: activitySourceSchema,
  externalEventId: z.string().trim().min(1).max(160).optional(),
  startedAt: z.iso.datetime().optional(),
  endedAt: z.iso.datetime().optional(),
  note: z.string().max(2000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type ActivityEntry = z.infer<typeof activityEntrySchema>;

/** Syncable daily steps entry (manual/imported; never fabricated, table `step_entries`, §100). */
export const stepEntrySchema = z.object({
  ...healthBase,
  diaryDate: z.iso.date(),
  steps: z.number().int().nonnegative().max(250000),
  source: activitySourceSchema,
  externalEventId: z.string().trim().min(1).max(160).optional(),
  caloriesEstimated: z.number().finite().nonnegative().max(25000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type StepEntry = z.infer<typeof stepEntrySchema>;

/** Syncable body weight entry stored in canonical kilograms (table `weight_entries`, §103). */
export const weightEntrySchema = z.object({
  ...healthBase,
  diaryDate: z.iso.date(),
  weightKg: z.number().finite().min(10).max(500),
  bodyFatPercent: z.number().finite().min(1).max(75).optional(),
  loggedAt: z.iso.datetime(),
  note: z.string().max(2000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type WeightEntry = z.infer<typeof weightEntrySchema>;

/** Syncable body measurement type definition (defaults + custom, table `measurement_types`, §104). */
export const measurementTypeSchema = z.object({
  ...healthBase,
  key: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(100),
  unit: measurementUnitSchema,
  isDefault: z.boolean(),
  position: z.number().int().nonnegative(),
  archived: z.boolean().optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type MeasurementType = z.infer<typeof measurementTypeSchema>;

/** Syncable body measurement value referencing a `measurement_types` row (table `measurement_entries`, §104). */
export const measurementEntrySchema = z.object({
  ...healthBase,
  measurementTypeId: z.uuid(),
  diaryDate: z.iso.date(),
  valueCanonical: z.number().finite().positive().max(10000),
  unit: measurementUnitSchema,
  loggedAt: z.iso.datetime(),
  note: z.string().max(2000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type MeasurementEntry = z.infer<typeof measurementEntrySchema>;

/** Syncable daily diary completion status (table `daily_completions`, §110). */
export const dailyCompletionSchema = z.object({
  ...healthBase,
  diaryDate: z.iso.date(),
  completedAt: z.iso.datetime(),
  totalCalories: z.number().finite().nonnegative().max(50000),
  goalCalories: z.number().finite().positive().max(25000).optional(),
  status: dailyCompletionStatusSchema,
  note: z.string().max(2000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type DailyCompletion = z.infer<typeof dailyCompletionSchema>;

/** Syncable optional non-medical fasting plan (table `fasting_plans`, §102). */
export const fastingPlanSchema = z
  .object({
    ...healthBase,
    protocol: fastingProtocolSchema,
    fastingHours: z.number().finite().min(1).max(24),
    eatingHours: z.number().finite().min(0).max(23),
    enabled: z.boolean(),
    nonMedicalAcknowledged: z.boolean(),
    deletedAt: z.iso.datetime().nullable().optional(),
  })
  .refine((plan) => plan.fastingHours + plan.eatingHours <= 24, {
    message: 'INVALID_FASTING_PLAN',
  });
export type FastingPlan = z.infer<typeof fastingPlanSchema>;

/** Syncable fasting session log (table `fasting_logs`, §102). At most one `ACTIVE` fast per owner. */
export const fastingLogSchema = z.object({
  ...healthBase,
  planId: z.uuid().nullable().optional(),
  startedAt: z.iso.datetime(),
  targetEndAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable().optional(),
  status: fastingLogStatusSchema,
  note: z.string().max(2000).optional(),
  deletedAt: z.iso.datetime().nullable().optional(),
});
export type FastingLog = z.infer<typeof fastingLogSchema>;

// ---------------------------------------------------------------------------
// Local-only Event Log, Derived Aggregates & Preferences (§12, §96–§112, §231, §233–§234)
// ---------------------------------------------------------------------------

/** Local-only durable domain event record (table `domain_events`, §231). */
export const domainEventSchema = z.object({
  id: z.uuid(),
  ownerId: z.uuid(),
  eventType: domainEventTypeSchema,
  entityType: z.string().trim().min(1).max(80).nullable().optional(),
  entityId: z.string().trim().min(1).max(160).nullable().optional(),
  diaryDate: z.iso.date().nullable().optional(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime(),
  processedAt: z.iso.datetime().nullable().optional(),
});
export type DomainEvent = z.infer<typeof domainEventSchema>;

/** Local-only rebuildable daily health/nutrition/training aggregate (table `daily_aggregates`, §233). */
export const dailyAggregatePayloadSchema = z.object({
  diaryDate: z.iso.date(),
  calories: z.number().finite().nonnegative(),
  proteinG: z.number().finite().nonnegative(),
  carbsG: z.number().finite().nonnegative(),
  fatG: z.number().finite().nonnegative(),
  fiberG: z.number().finite().nonnegative().optional(),
  waterMl: z.number().finite().nonnegative(),
  steps: z.number().int().nonnegative(),
  activityCalories: z.number().finite().nonnegative(),
  deduplicatedExerciseCalories: z.number().finite().nonnegative(),
  workoutCount: z.number().int().nonnegative(),
  workoutVolumeKg: z.number().finite().nonnegative(),
  dayCompleted: z.boolean(),
  latestWeightKg: z.number().finite().positive().optional(),
  entryCount: z.number().int().nonnegative(),
});
export type DailyAggregatePayload = z.infer<typeof dailyAggregatePayloadSchema>;

/** Local-only rebuildable training aggregate (table `training_aggregates`, §234). */
export const trainingAggregatePayloadSchema = z.object({
  scope: trainingAggregateScopeSchema,
  exerciseId: z.uuid().optional(),
  completedWorkouts: z.number().int().nonnegative(),
  totalSets: z.number().int().nonnegative(),
  totalVolumeKg: z.number().finite().nonnegative(),
  prCount: z.number().int().nonnegative(),
  lastWorkoutDate: z.iso.date().optional(),
  bestWeightKg: z.number().finite().nonnegative().optional(),
  bestE1rmKg: z.number().finite().nonnegative().optional(),
});
export type TrainingAggregatePayload = z.infer<
  typeof trainingAggregatePayloadSchema
>;

/** Local hydration preferences (`local_settings`: `water-prefs:<ownerId>`, §96). */
export const waterPrefsSchema = z.object({
  dailyGoalMl: z.number().finite().positive().max(20000),
  preferredUnit: waterDisplayUnitSchema,
  quickPresetsMl: z
    .array(z.number().finite().positive().max(5000))
    .min(1)
    .max(8),
});
export type WaterPrefs = z.infer<typeof waterPrefsSchema>;

const hhmmRegex = /^([01]\d|2[0-3]):[0-5]\d$/;
export const hhmmTimeSchema = z.string().regex(hhmmRegex);

/** Local logging reminder preferences (`local_settings`: `logging-reminders:<ownerId>`, §112). */
export const loggingReminderPrefsSchema = z.object({
  enabled: z.boolean(),
  breakfastTime: hhmmTimeSchema.optional(),
  lunchTime: hhmmTimeSchema.optional(),
  dinnerTime: hhmmTimeSchema.optional(),
  waterIntervalMinutes: z.number().int().min(15).max(720).optional(),
  weighInTime: hhmmTimeSchema.optional(),
  quietHoursStart: hhmmTimeSchema.optional(),
  quietHoursEnd: hhmmTimeSchema.optional(),
});
export type LoggingReminderPrefs = z.infer<typeof loggingReminderPrefsSchema>;

export interface StreakMetric {
  currentDays: number;
  longestDays: number;
  lastActiveDate: string | null;
}

/** Multi-dimension consistency streak summary (§111). */
export interface StreakSummary {
  asOfDate: string;
  logging: StreakMetric;
  training: StreakMetric;
  water: StreakMetric;
  completion: StreakMetric;
}

/** Progress overview aggregation (§107). */
export interface ProgressOverviewSummary {
  asOfDate: string;
  latestWeightKg?: number;
  weightDelta7dKg?: number;
  weightDelta30dKg?: number;
  averageCalories7d?: number;
  averageWaterMl7d?: number;
  averageSteps7d?: number;
  workoutsLast7d: number;
  workoutsLast30d: number;
  completedDaysLast7d: number;
  streaks: StreakSummary;
}

/** Weekly digest summary (§108). */
export interface WeeklyDigestSummary {
  startDate: string;
  endDate: string;
  daysLogged: number;
  daysCompleted: number;
  averageCalories?: number;
  averageProteinG?: number;
  averageCarbsG?: number;
  averageFatG?: number;
  totalWaterMl: number;
  totalSteps: number;
  totalActivityCalories: number;
  workoutsCompleted: number;
  totalVolumeKg: number;
  weightStartKg?: number;
  weightEndKg?: number;
  weightChangeKg?: number;
}

/** Neutral, factual food category/group insight (§109). */
export interface FoodGroupInsight {
  category: string;
  entryCount: number;
  totalCalories: number;
  calorieSharePercent: number;
  totalProteinG: number;
}

export type TodayQuickActionId =
  | 'START_WORKOUT'
  | 'LOG_FOOD'
  | 'QUICK_ADD_FOOD'
  | 'LOG_WATER'
  | 'LOG_WEIGHT'
  | 'LOG_ACTIVITY'
  | 'COMPLETE_DAY';

/** Unified Today dashboard view model (§12). */
export interface TodayDashboardSummary {
  diaryDate: string;
  dayType: 'TRAINING' | 'REST' | 'CUSTOM' | 'STANDARD';
  hasActiveWorkout: boolean;
  activeWorkoutTitle?: string;
  workoutsToday: number;
  caloriesConsumed: number;
  caloriesGoal?: number;
  caloriesRemaining?: number;
  proteinG: number;
  proteinGoalG?: number;
  carbsG: number;
  carbsGoalG?: number;
  fatG: number;
  fatGoalG?: number;
  waterMl: number;
  waterGoalMl: number;
  steps: number;
  activityCalories: number;
  deduplicatedExerciseCalories: number;
  latestWeightKg?: number;
  dayCompleted: boolean;
  activeFast?: {
    id: string;
    startedAt: string;
    targetEndAt: string;
    elapsedMinutes: number;
    remainingMinutes: number;
  } | null;
  streaks: StreakSummary;
}
