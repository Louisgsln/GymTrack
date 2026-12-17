import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GoalSettings } from '../src/features/nutrition/GoalSettings';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { nutritionCoreEn } from '../src/i18n/nutritionCore';
import {
  nutritionGoalsEn,
  nutritionGoalsFr,
  tNutritionGoals,
} from '../src/i18n/nutritionGoals';
import {
  resolveDailyNutritionGoal,
  saveNutritionGoal,
} from '../src/services/nutritionGoals';
import { setup } from './helpers/database';

vi.mock('react-native', () => ({
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  Modal: 'Modal',
  Platform: { OS: 'android' },
  StyleSheet: { create: (v: unknown) => v },
  useColorScheme: () => 'dark',
}));

vi.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));

let root: ReactTestRenderer | undefined;

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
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

async function mount(element: React.ReactElement) {
  await act(async () => {
    root = create(element);
  });
}

const nodes = (type: string) =>
  root!.root.findAll((n) => String(n.type) === type);

const findButton = (label: string) =>
  nodes('Pressable').find((n) => n.props.accessibilityLabel === label);

const findField = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  expect(btn!.props.disabled).not.toBe(true);
  await act(async () => {
    await btn!.props.onPress();
  });
}

async function typeText(label: string, value: string) {
  const input = findField(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

describe('nutritionGoals i18n parity & zero collisions', () => {
  it('has 100% identical FR/EN keys, uses nutritionGoals.* prefix, is integrated into messages.ts, and interpolates params', () => {
    const frKeys = Object.keys(
      nutritionGoalsFr,
    ).sort() as (keyof typeof nutritionGoalsFr)[];
    const enKeys = Object.keys(nutritionGoalsEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(40);

    for (const key of frKeys) {
      expect(key.startsWith('nutritionGoals.')).toBe(true);
      expect(baseFr[key]).toBe(nutritionGoalsFr[key]);
      expect(baseEn[key]).toBe(nutritionGoalsEn[key]);
    }

    expect(
      tNutritionGoals('fr', 'nutritionGoals.percentageSum', { sum: 100 }),
    ).toContain('100%');
    expect(
      tNutritionGoals('en', 'nutritionGoals.previewTdee', { tdee: 2759 }),
    ).toBe('Estimated TDEE: 2759 kcal');
  });
});

describe('GoalSettings UI', () => {
  it('validates percentage sum live (must equal 100%), blocks invalid save, and saves valid percentage goal', async () => {
    const onSave = vi.fn();

    await mount(<GoalSettings locale="en" onSave={onSave} />);

    // Switch to PERCENTAGE mode
    await tap(nutritionGoalsEn['nutritionGoals.mode.PERCENTAGE']);
    await typeText(nutritionGoalsEn['nutritionGoals.targetCalories'], '2000');
    await typeText(nutritionGoalsEn['nutritionGoals.proteinPct'], '40');
    await typeText(nutritionGoalsEn['nutritionGoals.carbsPct'], '40');
    await typeText(nutritionGoalsEn['nutritionGoals.fatPct'], '10');

    // Live sum is 90% -> validation alert visible, save blocked
    expect(allText()).toContain('90%');
    expect(allText()).toContain(
      nutritionGoalsEn['nutritionGoals.validationPercentagesSum'],
    );
    expect(
      findButton(nutritionGoalsEn['nutritionGoals.save'])?.props.disabled,
    ).toBe(true);
    expect(onSave).not.toHaveBeenCalled();

    // Fix fatPct to 20% -> sum 100%, live grams preview visible
    await typeText(nutritionGoalsEn['nutritionGoals.fatPct'], '20');
    expect(allText()).toContain('100%');
    expect(allText()).toContain('200 g');

    await tap(nutritionGoalsEn['nutritionGoals.save']);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'PERCENTAGE',
        targetCalories: 2000,
        proteinPct: 40,
        carbsPct: 40,
        fatPct: 20,
        proteinG: 200,
        carbsG: 200,
        fatG: 44.44,
      }),
    );
  });

  it('shows only the estimated target and applies the profile and advanced options', async () => {
    const onSave = vi.fn();

    await mount(<GoalSettings locale="fr" onSave={onSave} />);

    // Open calculator panel
    await tap(nutritionGoalsFr['nutritionGoals.calculatorToggleShow']);

    // Visible non-medical disclaimer
    expect(allText()).toContain(
      nutritionGoalsFr['nutritionGoals.disclaimerNonMedical'],
    );

    // Configure Male, 30yo, 180cm, 80kg, Moderate (1.55), Cut 0.5 kg/wk
    await tap(nutritionGoalsFr['nutritionGoals.sex.MALE']);
    await typeText(nutritionGoalsFr['nutritionGoals.ageYears'], '30');
    await typeText(nutritionGoalsFr['nutritionGoals.heightCm'], '180');
    await typeText(nutritionGoalsFr['nutritionGoals.weightKg'], '80');
    await tap(nutritionGoalsFr['nutritionGoals.activity.moderate']);
    await tap(nutritionGoalsFr['nutritionGoals.goalType.CUT']);
    await typeText(nutritionGoalsFr['nutritionGoals.weeklyRateKg'], '0.5');

    // BMR = 1780, TDEE = 2759, Cut = 2209
    expect(allText()).not.toContain('1780');
    expect(allText()).not.toContain('2759');
    expect(allText()).toContain('2209');

    // Apply recommended calories to main target field
    await tap(nutritionGoalsFr['nutritionGoals.applyRecommended']);
    expect(
      findField(nutritionGoalsFr['nutritionGoals.targetCalories'])?.props.value,
    ).toBe('2209');

    // Configure Training/Rest deltas, Exercise calories PERCENTAGE, Net Carbs US, Dashboard HEART
    await tap(nutritionGoalsFr['nutritionGoals.advanced']);
    await tap('Activité');
    await typeText(
      nutritionGoalsFr['nutritionGoals.trainingDayCaloriesDelta'],
      '250',
    );
    await typeText(
      nutritionGoalsFr['nutritionGoals.trainingDayCarbsDeltaG'],
      '50',
    );
    await typeText(
      nutritionGoalsFr['nutritionGoals.restDayCaloriesDelta'],
      '-150',
    );
    await tap(nutritionGoalsFr['nutritionGoals.exerciseMode.PERCENTAGE']);
    await typeText(
      nutritionGoalsFr['nutritionGoals.exerciseCaloriePercent'],
      '50',
    );
    await tap('Affichage');
    await tap(nutritionGoalsFr['nutritionGoals.carbDisplayMode.NET_CARBS']);
    await tap(nutritionGoalsFr['nutritionGoals.netCarbsRegion.US']);
    expect(allText()).toContain(
      nutritionGoalsFr['nutritionGoals.netCarbsExplain.US'],
    );
    await tap(nutritionGoalsFr['nutritionGoals.dashboardMode.HEART']);
    await tap(nutritionGoalsFr['nutritionGoals.applyOptions']);

    await tap(nutritionGoalsFr['nutritionGoals.save']);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        targetCalories: 2209,
        trainingDayCaloriesDelta: 250,
        trainingDayCarbsDeltaG: 50,
        restDayCaloriesDelta: -150,
        exerciseCalorieMode: 'PERCENTAGE',
        exerciseCaloriePercent: 50,
        carbDisplayMode: 'NET_CARBS',
        netCarbsRegion: 'US',
        dashboardMode: 'HEART',
        energyProfile: expect.objectContaining({
          sex: 'MALE',
          ageYears: 30,
          heightCm: 180,
          weightKg: 80,
          activityFactor: 1.55,
          goalType: 'CUT',
          weeklyRateKg: 0.5,
        }),
      }),
    );
  });

  it('steps the target independently and balances the current grams on request', async () => {
    const onSave = vi.fn();
    await mount(<GoalSettings locale="fr" onSave={onSave} />);
    const target = () =>
      findField(nutritionGoalsFr['nutritionGoals.targetCalories'])?.props.value;
    const protein = () =>
      findField(nutritionGoalsFr['nutritionGoals.proteinG'])?.props.value;
    await tap(nutritionGoalsFr['nutritionGoals.more']);
    expect(target()).toBe('2450');
    expect(protein()).toBe('180');
    await tap(nutritionGoalsFr['nutritionGoals.less']);
    expect(target()).toBe('2400');
    expect(
      findButton(nutritionGoalsFr['nutritionGoals.balance']),
    ).toBeUndefined();
    await typeText(nutritionGoalsFr['nutritionGoals.targetCalories'], '2000');
    await tap(nutritionGoalsFr['nutritionGoals.balance']);
    expect(protein()).toBe('150');
    await tap(nutritionGoalsFr['nutritionGoals.mode.PERCENTAGE']);
    expect(
      findField(nutritionGoalsFr['nutritionGoals.proteinPct'])?.props.value,
    ).toBe('30');
    await typeText(nutritionGoalsFr['nutritionGoals.targetCalories'], '25001');
    expect(
      findButton(nutritionGoalsFr['nutritionGoals.save'])?.props.disabled,
    ).toBe(true);
    await typeText(nutritionGoalsFr['nutritionGoals.targetCalories'], '2200');
    await tap(nutritionGoalsFr['nutritionGoals.mode.GRAMS']);
    expect(protein()).toBe('165');
    await tap(nutritionGoalsFr['nutritionGoals.save']);
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        targetCalories: 2200,
        proteinG: 165,
        mode: 'GRAMS',
      }),
    );
  });

  it('guards double taps while saving and shows localized error banner on save failure', async () => {
    let rejectSave!: (err: Error) => void;
    const gate = new Promise<void>((_, reject) => {
      rejectSave = reject;
    });
    const onSave = vi.fn().mockImplementationOnce(() => gate);

    await mount(<GoalSettings locale="en" onSave={onSave} />);

    const saveBtn = findButton(nutritionGoalsEn['nutritionGoals.save'])!;
    await act(async () => {
      void saveBtn.props.onPress();
      void saveBtn.props.onPress();
    });

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(
      findButton(nutritionGoalsEn['nutritionGoals.saving'])?.props.disabled,
    ).toBe(true);

    await act(async () => {
      rejectSave(new Error('DB_ERROR'));
      try {
        await gate;
      } catch {
        // handled by GoalSettings
      }
    });

    expect(allText()).toContain(
      nutritionGoalsEn['nutritionGoals.errorGeneric'],
    );
  });

  it('scales GRAMS macros from current gram inputs (not stale percentages) on Mifflin-St Jeor Apply and shows save confirmation', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);

    await mount(<GoalSettings locale="en" onSave={onSave} />);

    // User edits GRAMS directly: 50% P (250g = 1000kcal), 25% C (125g = 500kcal), 25% F (55.56g = 500kcal)
    await typeText(nutritionGoalsEn['nutritionGoals.proteinG'], '250');
    await typeText(nutritionGoalsEn['nutritionGoals.carbsG'], '125');
    await typeText(nutritionGoalsEn['nutritionGoals.fatG'], '55.56');

    // Open calculator and set custom TDEE override = 2400 -> Apply recommended
    await tap(nutritionGoalsEn['nutritionGoals.calculatorToggleShow']);
    await tap(nutritionGoalsEn['nutritionGoals.personalize']);
    await typeText(
      nutritionGoalsEn['nutritionGoals.customTdeeOverride'],
      '2400',
    );
    await tap(nutritionGoalsEn['nutritionGoals.applyRecommended']);

    // Expected 50% P of 2400 kcal = 1200 kcal / 4 = 300g protein (NOT stale 30% = 180g)
    expect(
      Number(
        findField(nutritionGoalsEn['nutritionGoals.proteinG'])?.props.value,
      ),
    ).toBeCloseTo(300, 0);

    // Saving shows visible confirmation message
    await tap(nutritionGoalsEn['nutritionGoals.save']);
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(allText()).toContain(
      nutritionCoreEn['nutrition.goals.savedSuccess'],
    );
  });

  it('P1-11: includes activity_entries in resolveDailyNutritionGoal and deduplicates overlapping workout calories', async () => {
    const s = await setup();
    try {
      await saveNutritionGoal(s.db, s.repo, s.ownerId, {
        mode: 'GRAMS',
        targetCalories: 2000,
        proteinG: 150,
        carbsG: 200,
        fatG: 65,
        exerciseCalorieMode: 'ADD_TO_GOAL',
      });

      // Log a 45-min run (~400 kcal) as an activity_entry
      await s.repo.save(
        'activity_entries',
        {
          ...s.repo.base(),
          diaryDate: '2026-09-05',
          activityType: 'RUNNING',
          label: 'Course 45 min',
          durationMinutes: 45,
          caloriesEstimated: 400,
          source: 'MANUAL_CARDIO',
          startedAt: '2026-09-05T07:00:00.000Z',
          endedAt: '2026-09-05T07:45:00.000Z',
          deletedAt: null,
        },
        s.db,
      );

      const withActivity = await resolveDailyNutritionGoal(
        s.repo,
        s.ownerId,
        '2026-09-05',
      );
      expect(withActivity?.baseCalories).toBe(2000);
      expect(withActivity?.exerciseCaloriesAdded).toBe(400);
      expect(withActivity?.effectiveCalories).toBe(2400);

      // Add a finished workout with 300 kcal AND a duplicate activity_entry pointing to the same externalEventId
      const workout = await s.training.start('Séance Force');
      await s.training.finish(workout.id);
      const savedWorkout = (await s.repo.list('workouts')).find(
        (w) => w.id === workout.id,
      )!;
      await s.repo.save(
        'workouts',
        {
          ...savedWorkout,
          caloriesKcal: 300,
        },
        s.db,
      );
      await s.repo.save(
        'activity_entries',
        {
          ...s.repo.base(),
          diaryDate: '2026-09-05',
          activityType: 'OTHER',
          label: 'Séance Force (doublon)',
          durationMinutes: 60,
          caloriesEstimated: 300,
          source: 'APPLE_HEALTH',
          externalEventId: workout.id,
          deletedAt: null,
        },
        s.db,
      );

      const deduplicated = await resolveDailyNutritionGoal(
        s.repo,
        s.ownerId,
        '2026-09-05',
      );
      // 400 (run) + 300 (workout, deduplicated against duplicate activity) = 700, NOT 1000
      expect(deduplicated?.exerciseCaloriesAdded).toBe(700);
      expect(deduplicated?.effectiveCalories).toBe(2700);
    } finally {
      s.close();
    }
  });
});
