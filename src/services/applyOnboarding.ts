import type { Database } from '../database/connection';
import { localDiaryDate } from '../features/nutrition/calculations';
import {
  buildEnergyGoalPreviewFromProfile,
  validateProfilePatch,
  type OnboardingProfilePatch,
} from '../features/onboarding/model';
import { EntityRepository } from '../repositories/entities';
import type { UserProfile } from '../types/authSync';
import { listWeightHistory, logWeight } from './bodyMetrics';
import { getActiveNutritionGoal, saveNutritionGoal } from './nutritionGoals';
import { completeOnboarding, getUserProfile } from './onboarding';

export interface ApplyOnboardingOptions {
  applyNutritionGoal?: boolean;
  forceRecalculate?: boolean;
}

/**
 * Finish the first setup in one account-scoped write. A retry or a second tap
 * must not replace a profile, a journal goal or an existing weight history.
 *
 * When the user has already completed onboarding, passing `forceRecalculate: true`
 * (or updating an existing `weightKg`, `fitnessGoal`, or `activityLevel` with
 * `applyNutritionGoal: true`) persists the profile patch and recalculates
 * `nutrition_goals` from the updated physical profile.
 */
export async function applyOnboarding(
  services: { authSync: { repo: EntityRepository } },
  draft: OnboardingProfilePatch,
  {
    applyNutritionGoal = false,
    forceRecalculate = false,
  }: ApplyOnboardingOptions = {},
): Promise<UserProfile> {
  const { repo } = services.authSync;
  const { ownerId, runtime } = repo;
  return repo.db.transaction(async (tx) => {
    const existing = await getUserProfile(repo, ownerId, tx);
    const hasProfileEnergyChange = Boolean(
      existing?.onboardingCompleted &&
      applyNutritionGoal &&
      ((existing.weightKg != null &&
        draft.weightKg != null &&
        draft.weightKg !== existing.weightKg) ||
        (existing.fitnessGoal != null &&
          draft.fitnessGoal != null &&
          draft.fitnessGoal !== existing.fitnessGoal) ||
        (existing.activityLevel != null &&
          draft.activityLevel != null &&
          draft.activityLevel !== existing.activityLevel)),
    );
    const shouldRecalculate = Boolean(
      existing?.onboardingCompleted &&
      (forceRecalculate || hasProfileEnergyChange),
    );
    if (existing?.onboardingCompleted && !shouldRecalculate) return existing;

    const now = runtime.now();
    validateProfilePatch(draft, {
      firstRun: !existing?.onboardingCompleted,
      nowDate: now,
      throwOnError: true,
    });

    // Let each domain service join the outer write instead of enqueuing a
    // nested transaction. Its reads must use the same SQLite connection too.
    const db: Database = { ...tx, transaction: (work) => work(tx) };
    const writer = new EntityRepository(db, ownerId, runtime);
    const profile = await completeOnboarding(db, writer, ownerId, draft);

    if (
      draft.weightKg != null &&
      !(await listWeightHistory(writer, ownerId, { limit: 1 })).length
    ) {
      await logWeight(db, writer, ownerId, {
        weightKg: draft.weightKg,
        diaryDate: localDiaryDate(new Date(now)),
        loggedAt: now,
      });
    }

    const wantsNutritionGoal = applyNutritionGoal || shouldRecalculate;
    const effectiveWeightKg = profile.weightKg ?? draft.weightKg;
    const effectiveHeightCm = profile.heightCm ?? draft.heightCm;
    if (
      wantsNutritionGoal &&
      effectiveWeightKg != null &&
      effectiveHeightCm != null
    ) {
      const existingGoal = await getActiveNutritionGoal(writer, ownerId);
      if (!existingGoal || shouldRecalculate) {
        const preview = buildEnergyGoalPreviewFromProfile(
          {
            birthDate: profile.birthDate,
            biologicalSex: profile.biologicalSex,
            heightCm: effectiveHeightCm,
            weightKg: effectiveWeightKg,
            fitnessGoal: profile.fitnessGoal,
            activityLevel: profile.activityLevel,
          },
          now,
        );
        if (preview && preview.ageYears >= 18) {
          const hasValidPct =
            existingGoal?.proteinPct !== undefined &&
            existingGoal?.carbsPct !== undefined &&
            existingGoal?.fatPct !== undefined &&
            Math.round(
              existingGoal.proteinPct +
                existingGoal.carbsPct +
                existingGoal.fatPct,
            ) === 100;
          await saveNutritionGoal(db, writer, ownerId, {
            ...(existingGoal
              ? {
                  id: existingGoal.id,
                  fiberG: existingGoal.fiberG,
                  sodiumMg: existingGoal.sodiumMg,
                  sugarG: existingGoal.sugarG,
                  saturatedFatG: existingGoal.saturatedFatG,
                  carbDisplayMode: existingGoal.carbDisplayMode,
                  netCarbsRegion: existingGoal.netCarbsRegion,
                  dashboardMode: existingGoal.dashboardMode,
                  customDashboardNutrients:
                    existingGoal.customDashboardNutrients,
                  exerciseCalorieMode: existingGoal.exerciseCalorieMode,
                  exerciseCaloriePercent: existingGoal.exerciseCaloriePercent,
                  trainingDayCaloriesDelta:
                    existingGoal.trainingDayCaloriesDelta,
                  trainingDayCarbsDeltaG: existingGoal.trainingDayCarbsDeltaG,
                  trainingDayProteinDeltaG:
                    existingGoal.trainingDayProteinDeltaG,
                  restDayCaloriesDelta: existingGoal.restDayCaloriesDelta,
                  restDayCarbsDeltaG: existingGoal.restDayCarbsDeltaG,
                  dayOfWeekTargets: existingGoal.dayOfWeekTargets,
                  mealGoals: existingGoal.mealGoals,
                }
              : {}),
            mode: 'PERCENTAGE',
            targetCalories: Math.round(preview.recommendedCalories),
            // Same editable starting split as the journal's GoalSettings.
            proteinPct: hasValidPct ? existingGoal!.proteinPct! : 30,
            carbsPct: hasValidPct ? existingGoal!.carbsPct! : 40,
            fatPct: hasValidPct ? existingGoal!.fatPct! : 30,
            energyProfile: {
              sex: preview.biologicalSex,
              ageYears: preview.ageYears,
              heightCm: effectiveHeightCm,
              weightKg: effectiveWeightKg,
              activityFactor: preview.activityFactor,
              goalType: preview.goalType,
            },
          });
        }
      }
    }
    return profile;
  });
}
