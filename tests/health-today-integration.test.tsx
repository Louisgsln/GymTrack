import { renderedText } from './helpers/renderedText';
import React from 'react';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { BoundTodayView } from '../src/features/today/ConnectedTodayView';
import { BoundProgressView } from '../src/features/progress/ConnectedProgressView';
import { fr } from '../src/i18n/messages';
import { progressFr } from '../src/i18n/progress';
import { todayFr } from '../src/i18n/today';
import { usePreferences } from '../src/store/preferences';
import { setup, startWithSet } from './helpers/database';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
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

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEWS');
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

const progressWeight = () => {
  const value = root!.root.findAllByProps({
    testID: 'progress-weight-value',
  })[0];
  return value ? renderedText(value).replace(/\s/g, '') : '';
};

async function flush(turns = 4) {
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

describe('Health, Progress, Aggregates & Unified Today end-to-end offline integration', () => {
  it('shows the previous weigh-in and profile target, then saves a new weight directly from Today', async () => {
    const s = await setup();
    const client = createLocalQueryClient();
    const todayDate = '2026-09-05';
    const onOpenProgress = vi.fn();
    const cardText = () => {
      const card = root!.root.findAllByProps({
        testID: 'today-card-PROGRESS',
      })[0];
      return card ? renderedText(card) : '';
    };

    try {
      await s.authSync.completeOnboarding({
        weightKg: 90,
        targetWeightKg: 82.5,
      });
      await s.healthProgress.logWeight({
        diaryDate: '2026-08-29',
        loggedAt: '2026-08-29T08:00:00.000Z',
        weightKg: 87.6,
      });
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundTodayView
              todayDate={todayDate}
              healthProgress={s.healthProgress}
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              training={s.training}
              onOpenProgress={onOpenProgress}
            />
          </QueryClientProvider>,
        );
      });
      await waitFor(
        () => cardText().includes('87,6') && cardText().includes('82,5'),
        'last known weight and target with no weigh-in today',
      );
      expect(
        root!.root.findAllByProps({ testID: 'today-weight-goal' }),
      ).not.toHaveLength(0);
      expect(
        root!.root.findAllByProps({ testID: 'today-weight-chart' }),
      ).toHaveLength(0);

      await tap('Ajouter une pesée');
      expect(onOpenProgress).not.toHaveBeenCalled();
      const weight = nodes('TextInput').find(
        (node) => node.props.accessibilityLabel === 'Poids (kg)',
      );
      expect(weight).toBeDefined();
      await act(async () => {
        weight!.props.onChangeText('86,9');
      });
      await tap('Enregistrer la pesée');
      await waitFor(
        () => nodes('Modal').length === 0 && cardText().includes('86,9'),
        'weigh-in saved and Today refreshed without leaving the dashboard',
      );
      expect(onOpenProgress).not.toHaveBeenCalled();
      expect(
        root!.root.findAllByProps({ testID: 'today-weight-chart' }),
      ).not.toHaveLength(0);
      expect(await s.healthProgress.listWeightHistory()).toEqual([
        expect.objectContaining({ diaryDate: todayDate, weightKg: 86.9 }),
        expect.objectContaining({ diaryDate: '2026-08-29', weightKg: 87.6 }),
      ]);
      expect(
        (await s.healthProgress.getDailyAggregate(todayDate))?.latestWeightKg,
      ).toBe(86.9);
      await tap(todayFr['today.progress.viewProgressCta']);
      expect(onOpenProgress).toHaveBeenCalledTimes(1);
    } finally {
      await act(async () => {
        root?.unmount();
      });
      root = undefined;
      client.clear();
      s.close();
    }
  });

  it('backdates a weigh-in from Today and refreshes the trend without replacing today’s weight', async () => {
    const s = await setup();
    const client = createLocalQueryClient();
    const todayDate = '2026-09-05';
    const yesterday = '2026-09-04';
    try {
      await s.healthProgress.logWeight({
        diaryDate: todayDate,
        loggedAt: '2026-09-05T08:00:00.000Z',
        weightKg: 86.9,
      });
      await s.healthProgress.recomputeDailyAggregate(todayDate);
      // Cache yesterday before adding the missing entry to detect a stale aggregate.
      await s.healthProgress.recomputeDailyAggregate(yesterday);
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundTodayView
              todayDate={todayDate}
              healthProgress={s.healthProgress}
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              training={s.training}
            />
          </QueryClientProvider>,
        );
      });
      await waitFor(() => allText().includes('86,9'), 'today’s weight');
      expect(
        root!.root.findAllByProps({ testID: 'today-weight-chart' }),
      ).toHaveLength(0);

      await tap('Ajouter une pesée');
      const previousDay = nodes('Pressable').find(
        (node) => node.props.testID === 'weight-date-yesterday',
      );
      expect(previousDay).toBeDefined();
      await act(async () => {
        previousDay!.props.onPress();
      });
      const weight = nodes('TextInput').find(
        (node) => node.props.accessibilityLabel === 'Poids (kg)',
      );
      await act(async () => {
        weight!.props.onChangeText('87,4');
      });
      await tap('Enregistrer la pesée');
      await waitFor(
        () =>
          nodes('Modal').length === 0 &&
          root!.root.findAllByProps({ testID: 'today-weight-chart' }).length >
            0,
        'updated trend with yesterday’s weight',
      );
      const card = root!.root.findByProps({ testID: 'today-card-PROGRESS' });
      expect(renderedText(card)).toContain('86,9');
      expect(renderedText(card)).toContain('−0,5 kg');
      expect(await s.healthProgress.listWeightHistory()).toEqual([
        expect.objectContaining({ diaryDate: todayDate, weightKg: 86.9 }),
        expect.objectContaining({ diaryDate: yesterday, weightKg: 87.4 }),
      ]);
      expect(
        (await s.healthProgress.getDailyAggregate(yesterday))?.latestWeightKg,
      ).toBe(87.4);
      expect(
        (await s.healthProgress.getDailyAggregate(todayDate))?.latestWeightKg,
      ).toBe(86.9);

      await act(async () => {
        root!.update(
          <QueryClientProvider client={client}>
            <BoundProgressView
              referenceDate={todayDate}
              initialTab="BODY"
              healthProgress={s.healthProgress}
            />
          </QueryClientProvider>,
        );
      });
      const deleteLabel = 'Supprimer la pesée du ' + yesterday;
      await waitFor(
        () => !!findButton(deleteLabel),
        'backdated weight in Progress',
      );
      await tap(deleteLabel);
      await tap(progressFr['progress.common.confirm']);
      await waitFor(() => !findButton(deleteLabel), 'deleted old weight');
      expect(
        (await s.healthProgress.getDailyAggregate(yesterday))?.latestWeightKg,
      ).toBeUndefined();
      expect(
        (await s.healthProgress.getDailyAggregate(todayDate))?.latestWeightKg,
      ).toBe(86.9);
    } finally {
      await act(async () => {
        root?.unmount();
      });
      root = undefined;
      client.clear();
      s.close();
    }
  });

  it('logs a backdated weight from Progress without losing the period and refreshes the mounted Today card', async () => {
    const s = await setup();
    const client = createLocalQueryClient();
    const todayDate = '2026-09-05';
    const weighInDate = '2026-09-02';
    const onSelectTab = vi.fn();
    const selected = (label: string) =>
      findButton(label)?.props.accessibilityState?.selected === true;
    const todayCard = () => {
      const card = root!.root.findAllByProps({
        testID: 'today-card-PROGRESS',
      })[0];
      return card ? renderedText(card) : '';
    };
    try {
      await s.healthProgress.logWeight({
        diaryDate: '2026-08-26',
        loggedAt: '2026-08-26T08:00:00.000Z',
        weightKg: 86.9,
      });
      await s.healthProgress.recomputeDailyAggregate(weighInDate);
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundProgressView
              referenceDate={todayDate}
              healthProgress={s.healthProgress}
              onSelectTab={onSelectTab}
            />
            <BoundTodayView
              todayDate={todayDate}
              healthProgress={s.healthProgress}
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              training={s.training}
            />
          </QueryClientProvider>,
        );
      });
      await waitFor(
        () =>
          selected('30J') &&
          progressWeight() === '86,9kg' &&
          todayCard().includes('86,9'),
        'both dashboards show the original weight',
      );
      await tap('7J');
      await waitFor(
        () => selected('7J') && !progressWeight(),
        'an older weigh-in is excluded from the week',
      );
      // Both screens can log weight. Start specifically from the Progress button.
      const add = root!.root
        .findByType(BoundProgressView)
        .find(
          (n) =>
            String(n.type) === 'Pressable' &&
            n.props.accessibilityLabel === todayFr['today.progress.add'],
        );
      await act(async () => add.props.onPress());
      await tap(todayFr['today.progress.chooseDate']);
      expect(
        root!.root.findByProps({ testID: 'calendar-day-2026-09-06' }).props
          .disabled,
      ).toBe(true);
      await act(async () => {
        root!.root
          .findByProps({ testID: `calendar-day-${weighInDate}` })
          .props.onPress();
      });
      const input = nodes('TextInput').find(
        (n) => n.props.accessibilityLabel === 'Poids (kg)',
      );
      expect(input).toBeDefined();
      await act(async () => input!.props.onChangeText('86,2'));
      await tap(todayFr['today.progress.save']);
      await waitFor(
        () =>
          !nodes('Modal').length &&
          progressWeight() === '86,2kg' &&
          todayCard().includes('86,2'),
        'both views reflect the new measurement without remounting',
      );
      expect(selected('7J')).toBe(true);
      expect(onSelectTab).not.toHaveBeenCalled();
      expect(await s.healthProgress.listWeightHistory()).toEqual([
        expect.objectContaining({ diaryDate: weighInDate, weightKg: 86.2 }),
        expect.objectContaining({ diaryDate: '2026-08-26', weightKg: 86.9 }),
      ]);
      expect(
        (await s.healthProgress.getDailyAggregate(weighInDate))?.latestWeightKg,
      ).toBe(86.2);
      await tap('90J');
      await waitFor(
        () =>
          selected('90J') &&
          progressWeight() === '86,2kg' &&
          root!.root.findAllByProps({ testID: 'weight-chart-line' }).length > 0,
        'both dates are present in the longer trend',
      );
      await tap('Poids et mesures');
      expect(onSelectTab).toHaveBeenCalledWith('BODY');
    } finally {
      await act(async () => {
        root?.unmount();
      });
      root = undefined;
      client.clear();
      s.close();
    }
  });

  it('integrates water, activity, steps, weight, nutrition, workout, aggregates, TodayDashboard, ProgressView, CompleteDay, and disk restart on SQLite v11', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-wave3-e2e-'));
    const dbPath = join(dir, 'wave3.db');
    const ownerId = randomUUID();
    let s = await setup(dbPath, ownerId);

    try {
      await s.nutritionCore.ensureDefaultMealSlots('fr');
      await s.healthProgress.ensureDefaultMeasurementTypes('fr');

      // 1. Seed real workout, nutrition, goal, water, activity, steps, and weight
      const { workout, set } = await startWithSet(s);
      await s.training.updateSet(set.id, { weightKg: 80, reps: 8 });
      await s.training.completeSet(set.id, true);
      await s.training.finish(workout.id);

      await s.nutritionAdvanced.saveNutritionGoal({
        mode: 'GRAMS',
        targetCalories: 2200,
        proteinG: 160,
        carbsG: 240,
        fatG: 65,
        carbDisplayMode: 'TOTAL_CARBS',
        netCarbsRegion: 'EU',
        dashboardMode: 'MACROS',
        exerciseCalorieMode: 'OFF',
      });
      await s.nutritionCore.quickAddNutrition({
        diaryDate: '2026-09-05',
        label: 'Déjeuner équilibré',
        calories: 1400,
        protein: 95,
        carbs: 150,
        fat: 45,
      });
      await s.healthProgress.logWater({
        diaryDate: '2026-09-05',
        amountMl: 500,
      });
      await s.healthProgress.logActivity({
        diaryDate: '2026-09-05',
        activityType: 'RUNNING',
        label: 'Footing 5 km',
        durationMinutes: 30,
        distanceMeters: 5000,
        caloriesEstimated: 300,
        source: 'MANUAL_CARDIO',
      });
      await s.healthProgress.logSteps({
        diaryDate: '2026-09-05',
        steps: 7500,
        source: 'MANUAL_CARDIO',
      });
      await s.healthProgress.logWeight({
        diaryDate: '2026-09-05',
        weightKg: 78.2,
      });

      // 2. Rebuild daily & training derived aggregates
      const dailyAgg =
        await s.healthProgress.recomputeDailyAggregate('2026-09-05');
      expect(dailyAgg.calories).toBe(1400);
      expect(dailyAgg.waterMl).toBe(500);
      expect(dailyAgg.steps).toBe(7500);
      expect(dailyAgg.deduplicatedExerciseCalories).toBe(300);
      expect(dailyAgg.workoutCount).toBe(1);
      expect(dailyAgg.latestWeightKg).toBe(78.2);

      const trainingAgg = await s.healthProgress.recomputeTrainingAggregates();
      expect(trainingAgg.userSummary.completedWorkouts).toBe(1);
      expect(trainingAgg.userSummary.totalSets).toBe(1);
      expect(trainingAgg.userSummary.totalVolumeKg).toBe(640);

      // 3. Mount BoundTodayView -> verify read-only queryFn (no recomputeDailyAggregate write),
      //    live metrics, +250 ml water tap, LOG_FOOD -> onLogFood, and CompleteDayModal inside Sheet
      const recomputeSpy = vi.spyOn(
        s.healthProgress,
        'recomputeDailyAggregate',
      );
      const onLogFood = vi.fn();
      const onOpenDiary = vi.fn();
      await s.training.start('Séance suivante');
      const client = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={client}>
            <BoundTodayView
              todayDate="2026-09-05"
              isOffline={true}
              healthProgress={s.healthProgress}
              nutritionCore={s.nutritionCore}
              nutritionAdvanced={s.nutritionAdvanced}
              training={s.training}
              onLogFood={onLogFood}
              onOpenDiary={onOpenDiary}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () =>
          allText().includes('1\u00a0400 / 2\u00a0200 kcal') &&
          allText().includes('500 / 2500 ml') &&
          allText().includes('7500 pas'),
        'TodayDashboard rendered live nutrition, water, and steps',
      );
      expect(recomputeSpy).not.toHaveBeenCalled();

      // Quick action LOG_FOOD dispatches directly to onLogFood (action=search) instead of generic onOpenDiary
      await tap(todayFr['today.quickAddButton']);
      await tap(todayFr['today.quickAction.LOG_FOOD.label']);
      expect(onLogFood).toHaveBeenCalledTimes(1);
      expect(onOpenDiary).not.toHaveBeenCalled();

      await tap(todayFr['today.hydration.add250']);
      expect(allText()).toContain('0 exercice · 0 série validée');
      await waitFor(
        () => allText().includes('750'),
        'water updated to 750 ml after quick add',
      );

      expect(nodes('Modal')).toHaveLength(0);
      await tap(todayFr['today.quickAddButton']);
      await tap(todayFr['today.quickAction.COMPLETE_DAY.label']);
      await waitFor(
        () =>
          Boolean(findButton(progressFr['progress.completeDay.confirmButton'])),
        'CompleteDayModal opened',
      );
      expect(nodes('Modal')).toHaveLength(1);
      await tap(progressFr['progress.completeDay.confirmButton']);
      await waitFor(
        () => allText().includes(todayFr['today.status.completed']),
        'day marked completed on TodayDashboard',
      );
      expect(allText()).not.toContain('Régularité & Bilan');
      expect(findButton('Astuces Orbit')).toBeUndefined();
      expect(findButton('Rouvrir la journée')).toBeUndefined();

      // 4. Mount BoundProgressView -> verify overview, weight, and hydration tabs
      await act(async () => {
        root!.unmount();
      });
      root = undefined;

      const progressClient = createLocalQueryClient();
      await act(async () => {
        root = create(
          <QueryClientProvider client={progressClient}>
            <BoundProgressView
              referenceDate="2026-09-05"
              healthProgress={s.healthProgress}
            />
          </QueryClientProvider>,
        );
      });

      await waitFor(
        () => progressWeight() === '78,2kg',
        'ProgressOverview rendered live weight',
      );

      await tap(fr.progressSubWater);
      await waitFor(
        () => allText().includes('750'),
        'Hydration sub-tab shows 750 ml total',
      );

      // Update the daily goal from the hydration sheet.
      const editGoalBtn = nodes('Pressable').find(
        (n) => n.props.testID === 'water-edit-goal-toggle',
      );
      expect(editGoalBtn).toBeDefined();
      await act(async () => {
        await editGoalBtn!.props.onPress();
      });
      await flush(2);
      const goalInput = nodes('TextInput').find(
        (n) => n.props.testID === 'water-goal-input',
      );
      expect(goalInput).toBeDefined();
      await act(async () => {
        goalInput!.props.onChangeText('2800');
      });
      const saveGoalBtn = nodes('Pressable').find(
        (n) => n.props.testID === 'water-save-goal',
      );
      expect(saveGoalBtn).toBeDefined();
      await act(async () => {
        await saveGoalBtn!.props.onPress();
      });
      await waitFor(
        () => allText().replace(/\s/g, '').includes('2800ml'),
        'Updated water goal (2800 ml) rendered after saveWaterPrefs',
      );

      // 5. Close SQLite on disk and reopen -> verify full persistence
      await act(async () => {
        root!.unmount();
      });
      root = undefined;
      s.close();

      s = await setup(dbPath, ownerId);
      const persistedAgg =
        await s.healthProgress.getDailyAggregate('2026-09-05');
      expect(persistedAgg?.waterMl).toBe(750);
      expect(persistedAgg?.dayCompleted).toBe(true);
      const persistedWaterPrefs = await s.healthProgress.getWaterPrefs();
      expect(persistedWaterPrefs.dailyGoalMl).toBe(2800);
      const persistedTraining =
        await s.healthProgress.getUserTrainingAggregate();
      expect(persistedTraining?.completedWorkouts).toBe(1);
      const persistedCompletion =
        await s.healthProgress.getDayCompletion('2026-09-05');
      expect(persistedCompletion?.status).toBe('COMPLETED');
      expect(
        (await s.db.all('SELECT * FROM sync_queue')).length,
      ).toBeGreaterThanOrEqual(15);
    } finally {
      s.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
