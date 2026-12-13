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

/**
 * Finish the first setup in one account-scoped write. A retry or a second tap
 * must not replace a profile, a journal goal or an existing weight history.
 */
export async function applyOnboarding(
  services: { authSync: { repo: EntityRepository } },
  draft: OnboardingProfilePatch,
  { applyNutritionGoal = false }: { applyNutritionGoal?: boolean } = {},
): Promise<UserProfile> {
  const { repo } = services.authSync;
  const { ownerId, runtime } = repo;
  return repo.db.transaction(async (tx) => {
    const existing = await getUserProfile(repo, ownerId, tx);
    if (existing?.onboardingCompleted) return existing;
    const now = runtime.now();
    validateProfilePatch(draft, {
      firstRun: true,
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

    if (
      applyNutritionGoal &&
      draft.weightKg != null &&
      draft.heightCm != null &&
      !(await getActiveNutritionGoal(writer, ownerId))
    ) {
      const preview = buildEnergyGoalPreviewFromProfile(draft, now);
      if (preview && preview.ageYears >= 18) {
        await saveNutritionGoal(db, writer, ownerId, {
          mode: 'PERCENTAGE',
          targetCalories: Math.round(preview.recommendedCalories),
          // Same editable starting split as the journal's GoalSettings.
          proteinPct: 30,
          carbsPct: 40,
          fatPct: 30,
          energyProfile: {
            sex: preview.biologicalSex,
            ageYears: preview.ageYears,
            heightCm: draft.heightCm,
            weightKg: draft.weightKg,
            activityFactor: preview.activityFactor,
            goalType: preview.goalType,
          },
        });
      }
    }
    return profile;
  });
}
