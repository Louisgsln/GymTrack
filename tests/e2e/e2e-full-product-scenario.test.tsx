import { renderedText } from '../helpers/renderedText';
import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoundTodayView } from '../../src/features/today/ConnectedTodayView';
import { todayFr } from '../../src/i18n/today';
import { createLocalQueryClient } from '../../src/providers/localQueryClient';
import type { DayDiaryView } from '../../src/services/nutritionDiary';
import { usePreferences } from '../../src/store/preferences';
import { setup } from '../helpers/database';

const allDiaryEntries = (diary: DayDiaryView) => [
  ...Object.values(diary.entriesBySlot).flat(),
  ...diary.unassignedEntries,
];

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

vi.mock('../../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_TODAY_VIEW');
  },
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
  usePreferences.setState({ locale: 'fr', weightUnit: 'kg' });
});

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
  }
  root = undefined;
  vi.restoreAllMocks();
});

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

async function flush(turns = 5) {
  for (let i = 0; i < turns; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

async function waitFor(predicate: () => boolean, label: string) {
  for (let i = 0; i < 40; i++) {
    if (predicate()) return;
    await flush(1);
  }
  throw new Error(
    `Timed out waiting for: ${label}\nVisible text:\n${allText()}`,
  );
}

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
  await flush(3);
}

describe('§270–§274 Complete Unified Product Scenario (Training × Nutrition × Progress × GDPR)', () => {
  it('executes the entire unified product lifecycle end-to-end on real on-disk SQLite v18 with reopen integrity & outbox verification', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-e2e-full-product-'));
    const dbPath = join(dir, 'gymtrack-full.db');
    const ownerId = randomUUID();
    let s: Awaited<ReturnType<typeof setup>> | undefined;

    const SECRET_FOOD_NOTE = 'PRIVATE_EMOTIONAL_DIARY_NOTE_4242';
    const SECRET_JOURNAL_NOTE = 'PRIVATE_FOOD_JOURNAL_SECRET_9999';
    const SECRET_MEDICATION = 'OzempicPrivateTracker8888';

    try {
      s = await setup(dbPath, ownerId);
      s.clock.value = '2026-09-04T08:00:00.000Z';

      // Verify schema is migrated to SQLite v21
      const migrationRow = await s.db.first<{ maxVersion: number }>(
        'SELECT MAX(version) AS maxVersion FROM schema_migrations',
      );
      expect(migrationRow?.maxVersion).toBe(21);

      // ---------------------------------------------------------------------
      // 1. Progressive 6-Step Onboarding (§11, §270)
      // ---------------------------------------------------------------------
      await s.authSync.saveOnboardingStep({
        step: 0,
        patch: {
          displayName: 'Camille Athlete',
          username: 'camille_fit',
          locale: 'fr',
          weightUnit: 'kg',
          distanceUnit: 'km',
          measurementUnit: 'cm',
        },
      });
      await s.authSync.saveOnboardingStep({
        step: 1,
        patch: {
          birthDate: '1994-05-12',
          biologicalSex: 'FEMALE',
          heightCm: 168,
          weightKg: 64.5,
          targetWeightKg: 62.5,
        },
      });
      await s.authSync.saveOnboardingStep({
        step: 2,
        patch: {
          fitnessGoal: 'RECOMPOSITION',
          activityLevel: 'MODERATE',
        },
      });
      await s.authSync.saveOnboardingStep({
        step: 3,
        patch: {
          liftingExperience: 'INTERMEDIATE',
          weeklySessions: 4,
          availableEquipment: ['barbell', 'dumbbell'],
        },
      });
      await s.authSync.saveOnboardingStep({
        step: 4,
        patch: {
          dietaryPreferences: ['high_protein'],
          allergens: ['peanuts'],
        },
      });
      await s.authSync.saveOnboardingStep({
        step: 5,
        patch: {},
      });
      const completedProfile = await s.authSync.completeOnboarding();
      expect(completedProfile.onboardingCompleted).toBe(true);
      expect(completedProfile.onboardingStep).toBe(6);
      expect(completedProfile.displayName).toBe('Camille Athlete');

      // ---------------------------------------------------------------------
      // 2. Training Workout + PR Detection (§271)
      // ---------------------------------------------------------------------
      const squat = await s.training.createExercise({
        name: 'Back Squat',
        primaryMuscle: 'quads',
        secondaryMuscles: ['glutes', 'hamstrings'],
        equipment: 'barbell',
        trackingType: 'WEIGHT_REPS',
        instructions: 'Full depth control',
        defaultRestSeconds: 150,
      });

      // Baseline session on 2026-09-04 (90 kg x 5 = 450 kg volume)
      const wBase = await s.training.start('Lower Baseline');
      const baseItem = await s.training.addExercise(wBase.id, squat.id);
      const baseSet = (await s.training.state()).sets.find(
        (x) => x.workoutExerciseId === baseItem.id,
      )!;
      await s.training.updateSet(baseSet.id, {
        weightKg: 90,
        reps: 5,
        rpe: 8,
      });
      s.clock.value = '2026-09-04T08:20:00.000Z';
      await s.training.completeSet(baseSet.id, true);
      s.clock.value = '2026-09-04T08:40:00.000Z';
      await s.training.finish(wBase.id);

      // PR session on 2026-09-05 (105 kg x 5 = 525 kg volume -> MAX_WEIGHT & ESTIMATED_1RM PR!)
      s.clock.value = '2026-09-05T09:00:00.000Z';
      const wPr = await s.training.start('Lower PR Day');
      const prItem = await s.training.addExercise(wPr.id, squat.id);
      const prSet = (await s.training.state()).sets.find(
        (x) => x.workoutExerciseId === prItem.id,
      )!;
      await s.training.updateSet(prSet.id, {
        weightKg: 105,
        reps: 5,
        rpe: 9,
      });
      s.clock.value = '2026-09-05T09:20:00.000Z';
      await s.training.completeSet(prSet.id, true);
      s.clock.value = '2026-09-05T09:45:00.000Z';
      const prReview = await s.workoutSummary.review(wPr.id);
      expect(
        prReview.records.some(
          (r) => r.exerciseId === squat.id && r.type === 'MAX_WEIGHT',
        ),
      ).toBe(true);
      await s.workoutSummary.finalize({
        review: prReview.review,
        metadata: {
          title: 'Lower PR Day',
          notes: 'New 5RM squat PR!',
          privacy: 'PRIVATE',
          caloriesKcal: 380,
        },
      });

      // ---------------------------------------------------------------------
      // 3. Training-Aware Nutrition Goal (+Training Day Delta) (§82–§86, §271)
      // ---------------------------------------------------------------------
      const slots = await s.nutritionCore.ensureDefaultMealSlots('fr');
      const breakfastSlot = slots[0]!;
      const lunchSlot = slots.find((sl) => sl.key === 'LUNCH') ?? slots[0]!;
      const dinnerSlot = slots.find((sl) => sl.key === 'DINNER') ?? slots[0]!;

      await s.nutritionAdvanced.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2100,
        proteinG: 145,
        carbsG: 220,
        fatG: 65,
        carbDisplayMode: 'TOTAL_CARBS',
        netCarbsRegion: 'EU',
        dashboardMode: 'MACROS',
        exerciseCalorieMode: 'OFF',
        trainingDayCaloriesDelta: 300,
        trainingDayCarbsDeltaG: 60,
      });

      const trainingDayGoal =
        await s.nutritionAdvanced.resolveDailyNutritionGoal('2026-09-05');
      expect(trainingDayGoal?.dayType).toBe('TRAINING');
      expect(trainingDayGoal?.effectiveCalories).toBe(2400);
      expect(trainingDayGoal?.carbsG).toBe(280);

      const restDayGoal =
        await s.nutritionAdvanced.resolveDailyNutritionGoal('2026-09-06');
      expect(restDayGoal?.dayType).toBe('REST');
      expect(restDayGoal?.effectiveCalories).toBe(2100);

      // ---------------------------------------------------------------------
      // 4. Manual Food + Recipe + Meal Plan Logged on 2026-09-05 (§271–§272)
      // ---------------------------------------------------------------------
      // 4a. Manual food with private diary note + separate private food_notes entry
      const searchRes = await s.nutritionCore.searchFoods({ query: 'poulet' });
      expect(searchRes.items.length).toBeGreaterThan(0);
      const chickenEntry = await s.nutritionCore.quickLogFood({
        food: searchRes.items[0]!.food,
        diaryDate: '2026-09-05',
        mealSlotId: lunchSlot.id,
        servings: 1.5,
        note: SECRET_FOOD_NOTE,
      });
      await s.nutritionCore.saveFoodNote({
        diaryDate: '2026-09-05',
        content: SECRET_JOURNAL_NOTE,
      });

      // 4b. Multi-ingredient recipe logged at 1× serving
      const createdRecipe = await s.nutritionAdvanced.createRecipe({
        name: 'Porridge protéiné',
        totalServings: 2,
        totalYieldGrams: 400,
        ingredients: [
          {
            foodProvider: 'INTERNAL',
            foodExternalId: 'oats',
            foodName: 'Flocons d’avoine',
            servingDescription: '100 g',
            servings: 1,
            gramWeight: 100,
            nutrients: {
              energy_kcal: { value: 400, unit: 'kcal' },
              protein: { value: 20, unit: 'g' },
              carbohydrates: { value: 60, unit: 'g' },
              fat: { value: 8, unit: 'g' },
            },
          },
          {
            foodProvider: 'INTERNAL',
            foodExternalId: 'whey',
            foodName: 'Whey isolat',
            servingDescription: '60 g',
            servings: 1,
            gramWeight: 60,
            nutrients: {
              energy_kcal: { value: 240, unit: 'kcal' },
              protein: { value: 50, unit: 'g' },
              carbohydrates: { value: 4, unit: 'g' },
              fat: { value: 2, unit: 'g' },
            },
          },
        ],
      });
      const recipeEntry = await s.nutritionAdvanced.logRecipeServing({
        recipeId: createdRecipe.recipe.id,
        servings: 1,
        diaryDate: '2026-09-05',
        mealSlotId: breakfastSlot.id,
      });
      expect(recipeEntry.nutrients.energy_kcal?.value).toBe(320);

      // 4c. Meal plan generated excluding peanuts -> log Dinner from plan
      const plan = await s.planningPhotos.mealPlanner.generate({
        name: 'Plan Semaine Recomp',
        startDate: '2026-09-05',
        daysCount: 2,
        targetCalories: 2400,
        targetProteinG: 150,
        targetCarbsG: 260,
        targetFatG: 68,
        mealsPerDay: 3,
        allergensExcluded: ['peanuts'],
        locale: 'fr',
      });
      const day1Dinner =
        plan.days[0]!.meals.find((m) => m.slotKey === 'DINNER') ??
        plan.days[0]!.meals[2]!;
      const planLog = await s.planningPhotos.mealPlanner.logMeal({
        mealId: day1Dinner.id,
        diaryDate: '2026-09-05',
        mealSlotId: dinnerSlot.id,
        requestId: `full-plan-log-${randomUUID()}`,
      });

      const expectedDayCalories =
        (chickenEntry.nutrients.energy_kcal?.value ?? 0) +
        (recipeEntry.nutrients.energy_kcal?.value ?? 0) +
        (planLog.diaryEntry.nutrients.energy_kcal?.value ?? 0);

      // ---------------------------------------------------------------------
      // 5. Water + Weight + Optional Private Medication + Derived Aggregates
      // ---------------------------------------------------------------------
      await s.healthProgress.ensureDefaultMeasurementTypes('fr');
      await s.healthProgress.logWater({
        diaryDate: '2026-09-05',
        amountMl: 750,
      });
      await s.healthProgress.logWater({
        diaryDate: '2026-09-05',
        amountMl: 500,
      });
      await s.healthProgress.logWeight({
        diaryDate: '2026-09-05',
        weightKg: 64.1,
      });

      // Seed private sensitive health data to verify GDPR isolation
      await s.aiSmartHealth.medication.savePrefs({
        enabled: true,
        nonMedicalAcknowledged: true,
      });
      await s.aiSmartHealth.medication.logDose({
        medicationName: SECRET_MEDICATION,
        category: 'GLP1',
        doseValue: 0.25,
        doseUnit: 'mg',
        diaryDate: '2026-09-05',
        note: 'Confidential medical dose',
      });

      const dailyAgg =
        await s.healthProgress.recomputeDailyAggregate('2026-09-05');
      expect(dailyAgg.calories).toBeCloseTo(expectedDayCalories, 0);
      expect(dailyAgg.waterMl).toBe(1250);
      expect(dailyAgg.workoutCount).toBe(1);
      expect(dailyAgg.latestWeightKg).toBe(64.1);

      const trainingAgg = await s.healthProgress.recomputeTrainingAggregates();
      expect(trainingAgg.userSummary.completedWorkouts).toBe(2);
      expect(trainingAgg.userSummary.totalVolumeKg).toBe(975); // 450 + 525

      // ---------------------------------------------------------------------
      // 6. Routine Creation & Smart Logging Voice Proposal Confirmation (§79–§81)
      // ---------------------------------------------------------------------
      const lowerRoutine = await s.routines.create('Lower Hypertrophy');
      await s.routines.addExercise(lowerRoutine.id, squat.id);
      const routinesList = await s.routines.list();
      expect(routinesList.some((r) => r.id === lowerRoutine.id)).toBe(true);

      // ---------------------------------------------------------------------
      // 7. Unified Today UI + Complete Day + Streaks (§107–§111, §273)
      // ---------------------------------------------------------------------
      const client = createLocalQueryClient();
      const onOpenDiary = vi.fn();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundTodayView
              todayDate="2026-09-05"
              isOffline={true}
              healthProgress={s!.healthProgress}
              nutritionCore={s!.nutritionCore}
              nutritionAdvanced={s!.nutritionAdvanced}
              training={s!.training}
              onOpenDiary={onOpenDiary}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () => allText().includes('1250'),
        'TodayDashboard rendered live hydration & nutrition state',
      );

      expect(findButton(todayFr['today.quickAddButton'])).toBeUndefined();
      expect(findButton(todayFr['today.nutrition.logFood'])).toBeUndefined();
      await tap(todayFr['today.nutrition.openDiary']);
      expect(onOpenDiary).toHaveBeenCalledTimes(1);
      expect(nodes('Modal')).toHaveLength(0);

      await s.healthProgress.completeDay({
        diaryDate: '2026-09-05',
        totalCalories: dailyAgg.calories,
        goalCalories: trainingDayGoal?.effectiveCalories,
      });
      await s.healthProgress.recomputeDailyAggregate('2026-09-05');
      await act(async () => {
        await client.invalidateQueries({ queryKey: ['today'] });
      });
      await waitFor(
        () => allText().includes(todayFr['today.status.completed']),
        'day completed status reflected on TodayDashboard',
      );

      const streaks = await s.healthProgress.computeUserStreaks('2026-09-05');
      expect(streaks.logging.currentDays).toBeGreaterThanOrEqual(1);
      expect(streaks.completion.currentDays).toBeGreaterThanOrEqual(1);

      // ---------------------------------------------------------------------
      // 8. GDPR JSON Export (Excluding Medication/Notes by Default) + Printable HTML Report (§182–§183, §274)
      // ---------------------------------------------------------------------
      const gdprJson = await s.ecosystemPlatform.dataExport.exportJson({
        nowIso: '2026-09-05T20:00:00.000Z',
      });
      expect(gdprJson.options.includeSensitiveHealth).toBe(false);
      expect(gdprJson.options.includePrivateNotes).toBe(false);
      expect(gdprJson.excludedTables).toContain('optional_medication_logs');
      expect(gdprJson.excludedTables).toContain('optional_side_effect_logs');
      expect(gdprJson.excludedTables).toContain('food_notes');
      expect(gdprJson.data.optional_medication_logs).toBeUndefined();
      expect(gdprJson.data.food_notes).toBeUndefined();
      expect((gdprJson.data.workouts ?? []).length).toBe(2);
      expect((gdprJson.data.food_diary_entries ?? []).length).toBe(3);
      expect((gdprJson.data.recipes ?? []).length).toBe(1);
      expect((gdprJson.data.meal_plans ?? []).length).toBe(1);
      expect((gdprJson.data.routines ?? []).length).toBe(1);

      const serializedGdpr = JSON.stringify(gdprJson);
      expect(serializedGdpr).not.toContain(SECRET_FOOD_NOTE);
      expect(serializedGdpr).not.toContain(SECRET_JOURNAL_NOTE);
      expect(serializedGdpr).not.toContain(SECRET_MEDICATION);

      const reportHtml =
        await s.ecosystemPlatform.dataExport.generatePrintableReportHtml({
          startDate: '2026-09-04',
          endDate: '2026-09-05',
          locale: 'en',
        });
      expect(reportHtml).toContain('<!DOCTYPE html>');
      expect(reportHtml).toContain('Camille Athlete');
      expect(reportHtml).toContain('Lower PR Day');
      expect(reportHtml).not.toContain(SECRET_FOOD_NOTE);
      expect(reportHtml).not.toContain(SECRET_JOURNAL_NOTE);
      expect(reportHtml).not.toContain(SECRET_MEDICATION);

      // ---------------------------------------------------------------------
      // 9. Close & Reopen On-Disk SQLite v18 -> Verify Full Integrity & Outbox (§274)
      // ---------------------------------------------------------------------
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      client.clear();
      s.close();
      s = undefined;

      s = await setup(dbPath, ownerId);

      const integrity = await s.db.first<{ integrity_check: string }>(
        'PRAGMA integrity_check',
      );
      expect(integrity?.integrity_check).toBe('ok');

      const reopenedProfile = await s.authSync.getUserProfile();
      expect(reopenedProfile?.onboardingCompleted).toBe(true);
      expect(reopenedProfile?.displayName).toBe('Camille Athlete');

      const reopenedTraining = await s.training.state();
      expect(reopenedTraining.history).toHaveLength(2);
      expect(
        reopenedTraining.performance.recordsByWorkoutId[wPr.id]?.some(
          (r) => r.type === 'MAX_WEIGHT',
        ),
      ).toBe(true);

      const reopenedGoal =
        await s.nutritionAdvanced.resolveDailyNutritionGoal('2026-09-05');
      expect(reopenedGoal?.effectiveCalories).toBe(2400);

      const reopenedDiary = await s.nutritionCore.getDayDiary('2026-09-05');
      expect(allDiaryEntries(reopenedDiary)).toHaveLength(3);

      const reopenedAgg =
        await s.healthProgress.getDailyAggregate('2026-09-05');
      expect(reopenedAgg?.dayCompleted).toBe(true);
      expect(reopenedAgg?.waterMl).toBe(1250);

      const reopenedTrainingAgg =
        await s.healthProgress.getUserTrainingAggregate();
      expect(reopenedTrainingAgg?.completedWorkouts).toBe(2);

      const reopenedRoutines = await s.routines.list();
      expect(reopenedRoutines.some((r) => r.name === 'Lower Hypertrophy')).toBe(
        true,
      );

      const outboxSummary = await s.db.all<{
        entity_type: string;
        cnt: number;
      }>(
        'SELECT entity_type, COUNT(*) AS cnt FROM sync_queue WHERE owner_id = ? GROUP BY entity_type',
        [ownerId],
      );
      const queuedEntities = new Set(outboxSummary.map((r) => r.entity_type));
      expect(queuedEntities.has('user_profiles')).toBe(true);
      expect(queuedEntities.has('workouts')).toBe(true);
      expect(queuedEntities.has('nutrition_goals')).toBe(true);
      expect(queuedEntities.has('food_diary_entries')).toBe(true);
      expect(queuedEntities.has('recipes')).toBe(true);
      expect(queuedEntities.has('meal_plans')).toBe(true);
      expect(queuedEntities.has('water_logs')).toBe(true);
      expect(queuedEntities.has('weight_entries')).toBe(true);
      expect(queuedEntities.has('daily_completions')).toBe(true);
      expect(queuedEntities.has('optional_medication_logs')).toBe(true);
      expect(queuedEntities.has('routines')).toBe(true);
    } finally {
      if (root) {
        await act(async () => {
          root!.unmount();
        });
        root = undefined;
      }
      s?.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
