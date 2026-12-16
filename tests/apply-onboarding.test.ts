import { describe, expect, it } from 'vitest';
import { localDiaryDate } from '../src/features/nutrition/calculations';
import { macrosFromPercentages } from '../src/features/nutrition/goals';
import {
  buildEnergyGoalPreviewFromProfile,
  type OnboardingProfilePatch,
} from '../src/features/onboarding/model';
import { applyOnboarding } from '../src/services/applyOnboarding';
import { setup } from './helpers/database';

const essentials: OnboardingProfilePatch = {
  displayName: 'Camille',
  activityLevel: 'MODERATE',
  fitnessGoal: 'MUSCLE_GAIN',
  liftingExperience: 'BEGINNER',
  weeklySessions: 3,
};
const draft = {
  ...essentials,
  birthDate: '1997-08-03',
  heightCm: 176,
  weightKg: 73.2,
  targetWeightKg: 78,
};
const optIn = { applyNutritionGoal: true };

describe('First profile completion', () => {
  it('completes a running profile without lifting experience and keeps its sport across changes', async ({
    onTestFinished,
  }) => {
    const s = await setup();
    onTestFinished(s.close);
    const answers = {
      displayName: 'Camille',
      activityLevel: 'ACTIVE',
      fitnessGoal: 'ENDURANCE',
      trainingInterest: 'running',
      weeklySessions: 3,
    } as const;
    const completed = await applyOnboarding(s, answers);
    expect(completed).toMatchObject({ ...answers, onboardingCompleted: true });
    expect(completed.liftingExperience).toBeUndefined();
    await s.authSync.saveOnboardingStep({
      step: 0,
      patch: { trainingInterest: 'both' },
    });
    await s.authSync.saveOnboardingStep({
      step: 3,
      patch: {
        liftingExperience: 'INTERMEDIATE',
        availableEquipment: ['barbell'],
      },
    });
    await s.authSync.saveOnboardingStep({
      step: 0,
      patch: { trainingInterest: 'running' },
    });
    expect(await s.authSync.getUserProfile()).toMatchObject({
      ...answers,
      liftingExperience: 'INTERMEDIATE',
      availableEquipment: ['barbell'],
    });
  });

  it('requires the core profile before committing initial measurements', async ({
    onTestFinished,
  }) => {
    const s = await setup();
    onTestFinished(s.close);
    await expect(
      applyOnboarding(s, { ...draft, fitnessGoal: null }, optIn),
    ).rejects.toMatchObject({ code: 'INVALID_PROFILE' });
    expect(await s.authSync.getUserProfile()).toBeNull();
    expect(await s.healthProgress.listWeightHistory()).toEqual([]);
  });

  it('initializes the journal from the chosen preview and logs starting weight once', async ({
    onTestFinished,
  }) => {
    const s = await setup();
    onTestFinished(s.close);
    const today = localDiaryDate(new Date(s.clock.value));
    const preview = buildEnergyGoalPreviewFromProfile(draft, s.clock.value)!;
    const calories = Math.round(preview.recommendedCalories);
    const percentages = { proteinPct: 30, carbsPct: 40, fatPct: 30 };

    const [first, retry] = await Promise.all([
      applyOnboarding(s, draft, optIn),
      applyOnboarding(s, draft, optIn),
    ]);
    expect(first).toMatchObject({
      ...draft,
      onboardingCompleted: true,
      onboardingStep: 6,
      completedAt: s.clock.value,
    });
    expect(retry).toEqual(first);
    expect(await s.healthProgress.listWeightHistory()).toEqual([
      expect.objectContaining({ weightKg: draft.weightKg, diaryDate: today }),
    ]);
    expect(await s.repo.list('nutrition_goals')).toEqual([
      expect.objectContaining({
        ...percentages,
        ...macrosFromPercentages(calories, percentages),
        targetCalories: calories,
        energyProfile: expect.objectContaining({
          weightKg: draft.weightKg,
          ageYears: preview.ageYears,
          goalType: preview.goalType,
        }),
      }),
    ]);
    expect(
      await s.nutritionAdvanced.resolveDailyNutritionGoal(today),
    ).not.toBeNull();
  });

  it('allows optional measurements to be omitted and ignores late resubmissions', async ({
    onTestFinished,
  }) => {
    const s = await setup();
    onTestFinished(s.close);
    const completed = await applyOnboarding(s, essentials, optIn);
    expect(completed.onboardingCompleted).toBe(true);
    expect(await applyOnboarding(s, draft, optIn)).toEqual(completed);
    expect(await s.nutritionAdvanced.getActiveNutritionGoal()).toBeNull();
    expect(await s.healthProgress.listWeightHistory()).toEqual([]);
  });

  it.each([
    ['no opt-in', draft, undefined],
    ['under 18', { ...draft, birthDate: '2008-09-06' }, optIn],
    ['no estimate', { ...draft, birthDate: null }, optIn],
    [
      'unusable estimate',
      { ...draft, birthDate: '1916-01-01', heightCm: 50, weightKg: 20 },
      optIn,
    ],
  ] as const)(
    'leaves calorie targets unset with %s',
    async (_label, answers, options) => {
      const s = await setup();
      try {
        await applyOnboarding(s, answers, options);
        expect(await s.nutritionAdvanced.getActiveNutritionGoal()).toBeNull();
        expect(await s.healthProgress.listWeightHistory()).toHaveLength(1);
      } finally {
        s.close();
      }
    },
  );

  it('preserves imported weights and a manual goal', async ({
    onTestFinished,
  }) => {
    const s = await setup();
    onTestFinished(s.close);
    const prior = await s.healthProgress.logWeight({
      weightKg: 72,
      diaryDate: '2026-01-03',
    });
    const custom = await s.nutritionAdvanced.saveNutritionGoal({
      mode: 'GRAMS',
      targetCalories: 2400,
      proteinG: 180,
      carbsG: 240,
      fatG: 80,
    });
    await applyOnboarding(s, draft, optIn);
    expect(await s.healthProgress.listWeightHistory()).toEqual([prior]);
    expect(await s.repo.list('nutrition_goals')).toEqual([custom]);
  });

  it('rolls back completion, weight and sync writes if the journal cannot be saved', async ({
    onTestFinished,
  }) => {
    const s = await setup();
    onTestFinished(s.close);
    const partial = await s.authSync.saveOnboardingStep({
      step: 4,
      patch: draft,
    });
    await s.db.exec(`CREATE TRIGGER reject_goal BEFORE INSERT ON nutrition_goals
      BEGIN SELECT RAISE(ABORT, 'reject_goal'); END;`);
    await expect(applyOnboarding(s, draft, optIn)).rejects.toThrow(
      'reject_goal',
    );
    expect(await s.authSync.getUserProfile()).toEqual(partial);
    expect(await s.healthProgress.listWeightHistory()).toEqual([]);
    expect(await s.db.all('SELECT entity_type FROM sync_queue')).toEqual([
      { entity_type: 'user_profiles' },
    ]);
    await s.db.exec('DROP TRIGGER reject_goal');
    expect((await applyOnboarding(s, draft, optIn)).onboardingCompleted).toBe(
      true,
    );
    expect(await s.healthProgress.listWeightHistory()).toHaveLength(1);
  });
});
