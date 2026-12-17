import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import logo from '../assets/images/cime-horizontal.png';
import lake from '../assets/images/cime-lake.webp';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { todayEn, todayFr, tToday } from '../src/i18n/today';
import {
  buildContextualQuickActions,
  buildTodayDashboardSummary,
  formatDurationMinutes,
  formatTodayDate,
  fromHealthTodaySummary,
} from '../src/features/today/model';
import { QuickActionSheet } from '../src/features/today/QuickActionSheet';
import { TodayDashboard } from '../src/features/today/TodayDashboard';
import { Icon } from '../src/components/Icon';
import { Page, PageInsetProvider } from '../src/components/ui';
import type {
  DailyAggregatePayload,
  StreakSummary,
  TodayDashboardSummary as HealthTodayDashboardSummary,
} from '../src/types/healthProgress';
import type { ComputedDailyGoal } from '../src/types/nutritionAdvanced';

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Modal: 'Modal',
  Text: 'Text',
  Image: 'Image',
  View: 'View',
  ScrollView: 'ScrollView',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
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

const allText = () =>
  nodes('Text')
    .map((n) => renderedText(n))
    .join('\n');

async function tap(label: string) {
  const btn = findButton(label);
  expect(btn, `Missing button "${label}"`).toBeDefined();
  await act(async () => {
    await btn!.props.onPress();
  });
}

const SAMPLE_STREAKS: StreakSummary = {
  asOfDate: '2026-09-15',
  logging: { currentDays: 7, longestDays: 14, lastActiveDate: '2026-09-15' },
  training: { currentDays: 3, longestDays: 6, lastActiveDate: '2026-09-15' },
  water: { currentDays: 5, longestDays: 10, lastActiveDate: '2026-09-15' },
  completion: { currentDays: 4, longestDays: 8, lastActiveDate: '2026-09-14' },
};

const SAMPLE_AGGREGATE: DailyAggregatePayload = {
  diaryDate: '2026-09-15',
  calories: 1650,
  proteinG: 130,
  carbsG: 180,
  fatG: 45,
  fiberG: 28,
  waterMl: 1500,
  steps: 8420,
  activityCalories: 420,
  deduplicatedExerciseCalories: 350,
  workoutCount: 1,
  workoutVolumeKg: 6200,
  dayCompleted: false,
  latestWeightKg: 78.4,
  entryCount: 4,
};

const SAMPLE_GOAL: ComputedDailyGoal = {
  diaryDate: '2026-09-15',
  dayType: 'TRAINING',
  dayTypeSource: 'WORKOUT_HISTORY',
  baseCalories: 2200,
  exerciseCaloriesAdded: 200,
  effectiveCalories: 2400,
  proteinG: 170,
  carbsG: 260,
  fatG: 70,
  carbDisplayMode: 'TOTAL_CARBS',
  netCarbsRegion: 'EU',
  mealGoals: {},
};

describe('today i18n parity & collision safety', () => {
  it('maintains 100% FR/EN parity, today.* prefix, placeholder parity, and is integrated into messages.ts', () => {
    const frKeys = Object.keys(todayFr).sort() as (keyof typeof todayFr)[];
    const enKeys = Object.keys(todayEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(40);

    for (const key of frKeys) {
      expect(key.startsWith('today.')).toBe(true);
      expect(todayFr[key].trim().length).toBeGreaterThan(0);
      expect(todayEn[key].trim().length).toBeGreaterThan(0);
      expect(baseFr[key]).toBe(todayFr[key]);
      expect(baseEn[key]).toBe(todayEn[key]);

      const frPlaceholders = (todayFr[key].match(/\{\w+\}/g) ?? []).sort();
      const enPlaceholders = (todayEn[key].match(/\{\w+\}/g) ?? []).sort();
      expect(frPlaceholders, `Placeholder mismatch for ${key}`).toEqual(
        enPlaceholders,
      );
    }

    expect(
      tToday('en', 'today.hydration.progress', {
        total: 1500,
        goal: 2500,
        percent: 60,
      }),
    ).toBe('1500 / 2500 ml (60%)');
    expect(
      tToday('fr', 'today.training.activeProgress', {
        exercises: 4,
        sets: 12,
      }),
    ).toBe('4 exercices · 12 séries validées');
  });
});

describe('Today dashboard model & contextual quick actions', () => {
  it('composes summary from dailyAggregate, computedGoal, active workout, active fast, and StreakSummary', () => {
    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      activeWorkout: {
        id: 'w-1',
        title: 'Upper Body A',
        exerciseCount: 5,
        completedSets: 11,
        startedAt: '2026-09-15T17:00:00.000Z',
      },
      dailyAggregate: SAMPLE_AGGREGATE,
      computedGoal: SAMPLE_GOAL,
      water: { goalMl: 2500 },
      activity: { activityCount: 2 },
      fasting: {
        active: true,
        protocol: '16_8',
        startedAt: '2026-09-14T20:00:00.000Z',
        targetEndAt: '2026-09-15T12:00:00.000Z',
        nowIso: '2026-09-15T08:00:00.000Z',
      },
      streaks: SAMPLE_STREAKS,
    });

    expect(summary.diaryDate).toBe('2026-09-15');
    expect(summary.activeWorkout).toEqual({
      id: 'w-1',
      title: 'Upper Body A',
      exerciseCount: 5,
      completedSets: 11,
      startedAt: '2026-09-15T17:00:00.000Z',
    });
    expect(summary.workoutsCompletedToday).toBe(1);
    expect(summary.nutrition).toEqual({
      caloriesConsumed: 1650,
      caloriesGoal: 2400,
      caloriesRemaining: 750,
      proteinG: 130,
      proteinGoalG: 170,
      carbsG: 180,
      carbsGoalG: 260,
      fatG: 45,
      fatGoalG: 70,
      dayType: 'TRAINING',
      entryCount: 4,
    });
    expect(summary.water).toEqual({
      totalMl: 1500,
      goalMl: 2500,
      percent: 60,
    });
    expect(summary.activity).toEqual({
      steps: 8420,
      deduplicatedExerciseCalories: 350,
      activityCount: 2,
    });
    expect(summary.fasting).toEqual({
      active: true,
      protocol: '16_8',
      elapsedMinutes: 720,
      remainingMinutes: 240,
      percent: 75,
      startedAt: '2026-09-14T20:00:00.000Z',
      targetEndAt: '2026-09-15T12:00:00.000Z',
    });
    expect(summary.streaks).toEqual({
      nutritionCurrent: 7,
      trainingCurrent: 3,
      waterCurrent: 5,
      completionCurrent: 4,
    });
    expect(summary.dayCompleted).toBe(false);
    expect(summary.latestWeightKg).toBe(78.4);
  });

  it('produces honest empty/no-goal state with zero fabricated metrics', () => {
    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-16',
    });

    expect(summary.activeWorkout).toBeNull();
    expect(summary.workoutsCompletedToday).toBe(0);
    expect(summary.nutrition.caloriesConsumed).toBe(0);
    expect(summary.nutrition.caloriesGoal).toBeUndefined();
    expect(summary.nutrition.caloriesRemaining).toBeUndefined();
    expect(summary.nutrition.proteinGoalG).toBeUndefined();
    expect(summary.nutrition.carbsGoalG).toBeUndefined();
    expect(summary.nutrition.fatGoalG).toBeUndefined();
    expect(summary.nutrition.dayType).toBe('REST');
    expect(summary.nutrition.entryCount).toBe(0);
    expect(summary.water).toEqual({ totalMl: 0 });
    expect(summary.activity).toEqual({
      steps: 0,
      deduplicatedExerciseCalories: 0,
      activityCount: 0,
    });
    expect(summary.fasting).toEqual({ active: false });
    expect(summary.streaks).toEqual({
      nutritionCurrent: 0,
      trainingCurrent: 0,
      waterCurrent: 0,
      completionCurrent: 0,
    });
    expect(summary.dayCompleted).toBe(false);
  });

  it('adapts flat HealthTodayDashboardSummary cleanly via fromHealthTodaySummary', () => {
    const flat: HealthTodayDashboardSummary = {
      diaryDate: '2026-09-15',
      dayType: 'CUSTOM',
      hasActiveWorkout: true,
      activeWorkoutTitle: 'Leg Day',
      workoutsToday: 0,
      caloriesConsumed: 2100,
      caloriesGoal: 2000,
      caloriesRemaining: -100,
      proteinG: 155,
      proteinGoalG: 160,
      carbsG: 210,
      carbsGoalG: 200,
      fatG: 65,
      fatGoalG: 65,
      waterMl: 2000,
      waterGoalMl: 2500,
      steps: 6000,
      activityCalories: 300,
      deduplicatedExerciseCalories: 250,
      dayCompleted: true,
      activeFast: null,
      streaks: SAMPLE_STREAKS,
    };

    const adapted = fromHealthTodaySummary(flat, { entryCount: 3 });
    expect(adapted.activeWorkout?.title).toBe('Leg Day');
    expect(adapted.nutrition.dayType).toBe('CUSTOM');
    expect(adapted.nutrition.caloriesRemaining).toBe(-100);
    expect(adapted.water.percent).toBe(80);
    expect(adapted.dayCompleted).toBe(true);
    expect(adapted.fasting.active).toBe(false);
  });

  it('orders contextual quick actions based on active workout and day completion state', () => {
    const activeOpen = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      activeWorkout: {
        title: 'Push Session',
        exerciseCount: 4,
        completedSets: 9,
        startedAt: '2026-09-15T10:00:00.000Z',
      },
      dayCompleted: false,
    });

    const activeActions = buildContextualQuickActions(activeOpen);
    expect(activeActions.map((a) => a.id)).toEqual([
      'RESUME_WORKOUT',
      'LOG_FOOD',
      'QUICK_ADD',
      'LOG_WATER',
      'LOG_WEIGHT',
      'LOG_ACTIVITY',
      'COMPLETE_DAY',
    ]);
    expect(activeActions[0]!.emphasized).toBe(true);
    expect(activeActions[0]!.params).toEqual({
      title: 'Push Session',
      sets: 9,
    });

    const idleCompleted = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      activeWorkout: null,
      dayCompleted: true,
    });

    const idleActions = buildContextualQuickActions(idleCompleted);
    expect(idleActions.map((a) => a.id)).toEqual([
      'START_WORKOUT',
      'LOG_FOOD',
      'QUICK_ADD',
      'LOG_WATER',
      'LOG_WEIGHT',
      'LOG_ACTIVITY',
      'REOPEN_DAY',
    ]);
  });

  it('formats durations and dates safely', () => {
    expect(formatDurationMinutes(0)).toBe('0m');
    expect(formatDurationMinutes(45)).toBe('45m');
    expect(formatDurationMinutes(125)).toBe('2h 05m');
    expect(formatTodayDate('2026-09-15', 'en')).toContain('15');
    expect(formatTodayDate('2026-09-15', 'fr')).toContain('15');
    expect(formatTodayDate('invalid-date', 'en')).toBe('invalid-date');
  });
});

describe('TodayDashboard UI (§12)', () => {
  it('opens with the accessible day heading and date without repeating the app brand', async () => {
    await mount(
      <TodayDashboard
        summary={buildTodayDashboardSummary({ diaryDate: '2026-09-15' })}
        locale="fr"
      />,
    );
    const title = root!.root.findByProps({ testID: 'today-screen' });
    expect(title.props.accessibilityRole).toBe('header');
    expect(renderedText(title)).toBe(todayFr['today.title']);
    expect(allText()).toContain(formatTodayDate('2026-09-15', 'fr'));
    expect(allText()).not.toContain('Cime');
    expect(root!.root.findAllByProps({ source: lake })).toHaveLength(1);
    expect(root!.root.findAllByProps({ source: logo })).toHaveLength(0);
  });

  it.each([
    { state: 'empty', dailyAggregate: undefined, protein: '0 / 170 g' },
    {
      state: 'populated',
      dailyAggregate: SAMPLE_AGGREGATE,
      protein: '130 / 170 g',
    },
  ])(
    'opens the diary once from the entire $state nutrition card',
    async ({ dailyAggregate, protein }) => {
      const onOpenDiary = vi.fn();
      const summary = buildTodayDashboardSummary({
        diaryDate: '2026-09-15',
        computedGoal: SAMPLE_GOAL,
        dailyAggregate,
      });
      await mount(
        <TodayDashboard
          summary={summary}
          locale="en"
          onOpenDiary={onOpenDiary}
        />,
      );
      const card = root!.root.findByProps({ testID: 'today-nutrition-card' });
      expect(renderedText(card)).toContain(protein);
      if (!dailyAggregate) {
        expect(renderedText(card)).toContain(
          todayEn['today.nutrition.emptyState'],
        );
      }
      await act(async () => card.props.onPress());
      expect(onOpenDiary).toHaveBeenCalledTimes(1);
    },
  );

  it('renders populated dashboard, dispatches quick water taps, navigation callbacks, and opens QuickActionSheet', async () => {
    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      activeWorkout: {
        title: 'Upper Body A',
        exerciseCount: 5,
        completedSets: 11,
        startedAt: '2026-09-15T17:00:00.000Z',
      },
      dailyAggregate: SAMPLE_AGGREGATE,
      computedGoal: SAMPLE_GOAL,
      water: { goalMl: 2500 },
      activity: { activityCount: 2 },
      fasting: {
        active: true,
        protocol: '16_8',
        elapsedMinutes: 720,
        remainingMinutes: 240,
      },
      streaks: SAMPLE_STREAKS,
    });

    const callbacks = {
      onQuickAction: vi.fn(),
      onResumeWorkout: vi.fn(),
      onOpenDiary: vi.fn(),
      onLogFood: vi.fn(),
      onQuickAddWater: vi.fn(),
      onLogActivity: vi.fn(),
      onViewProgress: vi.fn(),
    };

    await mount(
      <TodayDashboard summary={summary} locale="en" isOffline {...callbacks} />,
    );

    const text = allText();
    expect(text).toContain('Training Day');
    expect(text).not.toContain('In progress');
    expect(text).toContain(todayEn['today.offlineBanner']);
    expect(text).toContain('Upper Body A');
    const streak = root!.root.findByProps({ testID: 'today-training-streak' });
    expect(renderedText(streak)).toBe('3');
    expect(streak.props.accessibilityLabel).toBe('3-day streak');
    expect(renderedText(findButton(todayEn['today.training.resumeCta'])!)).toBe(
      todayEn['today.training.resumeShort'],
    );
    expect(text).toContain('5 exercises · 11 completed sets');
    expect(text).toContain('1650 / 2400 kcal');
    expect(text).toContain('750 kcal remaining');
    expect(text).toContain('130 / 170 g');
    expect(text).toContain('180 / 260 g');
    expect(text).toContain('45 / 70 g');
    expect(text).toContain('1500 / 2500 ml (60%)');
    expect(text).toContain('8420 steps');
    expect(text).toContain('350 active kcal (deduplicated)');
    expect(text).toContain('Active fast');
    expect(text).toContain('Protocol 16:8');
    expect(text).toContain('Elapsed: 12h 00m');
    expect(text).toContain('Remaining: 4h 00m');
    expect(text).toContain('75%');
    expect(text).not.toContain('Streaks & Daily Check-in');
    expect(text).not.toContain('Completed days');
    expect(findButton('Cime tips')).toBeUndefined();

    // Quick water 1-tap buttons
    await tap(todayEn['today.hydration.add250']);
    expect(callbacks.onQuickAddWater).toHaveBeenCalledWith(250);
    await tap(todayEn['today.hydration.add500']);
    expect(callbacks.onQuickAddWater).toHaveBeenCalledWith(500);

    // Card CTAs & section navigation callbacks
    await tap(todayEn['today.training.resumeCta']);
    expect(callbacks.onResumeWorkout).toHaveBeenCalledTimes(1);

    await tap(todayEn['today.nutrition.openDiary']);
    expect(callbacks.onOpenDiary).toHaveBeenCalledTimes(1);

    await tap('Nutrition options');
    expect(findButton('Goals & Analytics')).toBeUndefined();
    await tap(todayEn['today.nutrition.logFood']);
    expect(callbacks.onLogFood).toHaveBeenCalledTimes(1);
    expect(callbacks.onOpenDiary).toHaveBeenCalledTimes(1);
    expect(findButton(todayEn['today.nutrition.logFood'])).toBeUndefined();

    await tap(todayEn['today.activity.logActivity']);
    expect(callbacks.onLogActivity).toHaveBeenCalledTimes(1);

    await tap(todayEn['today.progress.viewProgressCta']);
    expect(callbacks.onViewProgress).toHaveBeenCalledTimes(1);

    // Open contextual '+' quick action sheet and dispatch action
    expect(nodes('Modal')).toHaveLength(0);
    await tap(todayEn['today.quickAddButton']);
    expect(nodes('Modal')).toHaveLength(1);
    expect(allText()).toContain(todayEn['today.quickSheet.title']);
    expect(allText()).toContain('Continue "Upper Body A" (11 set(s))');

    await tap(todayEn['today.quickAction.LOG_WEIGHT.label']);
    expect(callbacks.onQuickAction).toHaveBeenCalledWith('LOG_WEIGHT');
    // Sheet closes automatically on selection
    expect(nodes('Modal')).toHaveLength(0);
  });

  it('handles empty/no-goal/completed state honestly without fasting block or fake targets', async () => {
    const emptySummary = buildTodayDashboardSummary({
      diaryDate: '2026-09-16',
      dayCompleted: true,
    });

    const onStartWorkout = vi.fn();
    const onOpenRoutines = vi.fn();
    const onReopenDay = vi.fn();

    await mount(
      <TodayDashboard
        summary={emptySummary}
        locale="en"
        onStartWorkout={onStartWorkout}
        onOpenRoutines={onOpenRoutines}
        onReopenDay={onReopenDay}
      />,
    );

    const text = allText();
    expect(text).not.toContain('Rest Day');
    expect(text).toContain('Day completed');
    expect(text).not.toContain(todayEn['today.training.emptyState']);
    expect(text).not.toContain(todayEn['today.nutrition.noGoal']);
    expect(text).not.toContain(todayEn['today.nutrition.emptyState']);
    expect(text).not.toContain(todayEn['today.hydration.noGoal']);
    expect(text).not.toContain(todayEn['today.activity.noSteps']);
    expect(text).not.toContain(todayEn['today.activity.emptyState']);
    expect(text).not.toContain(todayEn['today.fasting.title']);
    expect(text).not.toContain(todayEn['today.offlineBanner']);
    expect(renderedText(findButton(todayEn['today.training.startCta'])!)).toBe(
      todayEn['today.training.free'],
    );
    expect(findButton(todayEn['today.nutrition.title'])).toBeDefined();

    await tap(todayEn['today.training.startCta']);
    expect(onStartWorkout).toHaveBeenCalledTimes(1);

    await tap(todayEn['today.training.routinesCta']);
    expect(onOpenRoutines).toHaveBeenCalledTimes(1);

    expect(findButton('Reopen Day')).toBeUndefined();

    // Fallback dispatch from QuickActionSheet when onQuickAction is omitted
    await tap(todayEn['today.quickAddButton']);
    await tap(todayEn['today.quickAction.REOPEN_DAY.label']);
    expect(onReopenDay).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['APPLE_HEALTH', 'Apple Santé'],
    ['HEALTH_CONNECT', 'Santé Connect'],
  ] as const)(
    'shows a real zero and its %s source',
    async (phoneSource, label) => {
      const summary = buildTodayDashboardSummary({
        diaryDate: '2026-12-12',
        activity: { steps: 0, phoneSource },
      });
      await mount(<TodayDashboard summary={summary} locale="fr" />);
      expect(allText()).toContain(label);
      expect(allText().replace(/\s/g, '')).toContain('0pas');
      expect(allText()).not.toContain('Garmin');
    },
  );

  it.each([0, 598])(
    'displays the Garmin source even if the latest daily total is %i',
    async (steps) => {
      const summary = buildTodayDashboardSummary({
        diaryDate: '2026-12-12',
        activity: { steps, usesGarmin: true },
      });
      await mount(<TodayDashboard summary={summary} locale="fr" />);
      expect(allText()).toContain('Garmin');
      expect(allText().replace(/\s/g, '')).toContain(steps + 'pas');
      expect(allText()).not.toContain('kcal actives');
    },
  );

  it('keeps reversed hydration and activity tiles together without moving a separate card', async () => {
    const summary = buildTodayDashboardSummary({ diaryDate: '2026-12-12' });
    await mount(
      <TodayDashboard
        summary={summary}
        locale="fr"
        homePreferences={{
          cardOrder: ['ACTIVITY', 'HYDRATION', 'TRAINING'],
          hiddenCards: ['NUTRITION'],
          compactMode: false,
        }}
      />,
    );
    const activity = root!.root.find(
      (n) => n.props.testID === 'today-card-ACTIVITY',
    );
    const water = root!.root.find(
      (n) => n.props.testID === 'today-card-HYDRATION',
    );
    expect(activity.parent).toBe(water.parent);
    expect(activity.parent!.children).toEqual([activity, water]);
    expect(allText()).toContain('Sam. 12 déc.');
    expect(allText()).not.toContain(todayFr['today.nutrition.title']);
  });

  it('keeps progress and notifications in compact mode even with a legacy streaks preference', async () => {
    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      dailyAggregate: SAMPLE_AGGREGATE,
      computedGoal: SAMPLE_GOAL,
      streaks: SAMPLE_STREAKS,
      dayCompleted: true,
    });
    const onOpenNotifications = vi.fn();

    await mount(
      <TodayDashboard
        summary={summary}
        locale="en"
        unreadCount={7}
        onOpenNotifications={onOpenNotifications}
        homePreferences={{
          cardOrder: ['STREAKS', 'PROGRESS', 'TRAINING'],
          hiddenCards: [],
          compactMode: true,
        }}
      />,
    );

    const badge = root!.root.find(
      (n) => n.props.testID === 'today-notifications-unread-badge',
    );
    expect(renderedText(badge)).toBe('7');

    await tap(tToday('en', 'today.header.notificationsUnread', { count: 7 }));
    expect(onOpenNotifications).toHaveBeenCalledTimes(1);

    expect(
      root!.root.findAllByProps({ testID: 'today-card-STREAKS' }),
    ).toHaveLength(0);
    expect(findButton(todayEn['today.progress.viewProgressCta'])).toBeDefined();
    expect(allText()).toContain('Day completed');
  });

  it('renders SkeletonDashboard when loading and inline skeleton when startingWorkout', async () => {
    await mount(<TodayDashboard loading locale="fr" />);
    expect(
      root!.root.find((n) => n.props.testID === 'today-dashboard-skeleton'),
    ).toBeDefined();

    const summary = buildTodayDashboardSummary({ diaryDate: '2026-09-16' });
    await mount(
      <TodayDashboard summary={summary} startingWorkout locale="en" />,
    );
    expect(
      root!.root.find(
        (n) => n.props.testID === 'today-workout-starting-skeleton',
      ),
    ).toBeDefined();
  });
});

describe('Today weight card', () => {
  const summary = buildTodayDashboardSummary({ diaryDate: '2026-09-15' });
  const card = () => root!.root.findByProps({ testID: 'today-card-PROGRESS' });
  const cardText = () => renderedText(card()).replace(/\s/g, '');

  it('lets a first-time user open and cancel a weigh-in without navigating or inventing a trend', async () => {
    const onViewProgress = vi.fn();
    const onSaveWeight = vi.fn();
    await mount(
      <TodayDashboard
        summary={summary}
        locale="fr"
        weightUnit="kg"
        onViewProgress={onViewProgress}
        onSaveWeight={onSaveWeight}
      />,
    );

    expect(cardText()).not.toMatch(/\d(?:kg|lb)/);
    expect(
      card().findAllByProps({ testID: 'today-weight-chart' }),
    ).toHaveLength(0);
    expect(card().findAllByProps({ testID: 'today-weight-goal' })).toHaveLength(
      0,
    );
    await tap('Ajouter une pesée');
    expect(
      nodes('TextInput').some(
        (node) => node.props.accessibilityLabel === 'Poids (kg)',
      ),
    ).toBe(true);
    expect(onViewProgress).not.toHaveBeenCalled();
    const close = nodes('Pressable').find(
      (node) => node.props.testID === 'sheet-close',
    );
    await act(async () => close!.props.onPress());
    expect(nodes('Modal')).toHaveLength(0);
    expect(onSaveWeight).not.toHaveBeenCalled();
    await tap(todayFr['today.progress.viewProgressCta']);
    expect(onViewProgress).toHaveBeenCalledOnce();
  });

  it('keeps the typed weight while picking a past date across years and resets on reopen', async () => {
    const onSaveWeight = vi.fn(async () => {});
    const byId = (id: string) =>
      nodes('Pressable').find((node) => node.props.testID === id)!;
    const input = () =>
      nodes('TextInput').find(
        (node) => node.props.accessibilityLabel === 'Poids (kg)',
      )!;
    await mount(
      <TodayDashboard
        summary={{ ...summary, diaryDate: '2026-01-03' }}
        locale="fr"
        onSaveWeight={onSaveWeight}
      />,
    );
    await tap(todayFr['today.progress.add']);
    await act(async () => input().props.onChangeText('86,4'));
    await tap(todayFr['today.progress.chooseDate']);
    expect(byId('calendar-day-2026-01-04').props.disabled).toBe(true);
    expect(findButton(baseFr.nextMonth)?.props.disabled).toBe(true);
    await tap(baseFr.previousMonth);
    await act(async () => byId('calendar-day-2025-12-10').props.onPress());
    expect(input().props.value).toBe('86,4');
    expect(renderedText(byId('weight-date-calendar'))).toContain('2025');
    await tap(todayFr['today.progress.save']);
    expect(onSaveWeight).toHaveBeenCalledWith(86.4, '2025-12-10');
    await tap(todayFr['today.progress.add']);
    expect(byId('weight-date-today').props.accessibilityState.selected).toBe(
      true,
    );
    expect(input().props.value).toBe('');
  });

  it('shows a single known weight in French without fabricating a weekly change or target', async () => {
    await mount(
      <TodayDashboard
        summary={{ ...summary, latestWeightKg: 86.9 }}
        locale="fr"
        weightUnit="kg"
      />,
    );
    expect(cardText()).toContain('86,9kg');
    expect(cardText()).not.toMatch(/[+−-]0(?:,0)?kg/);
    expect(
      card().findAllByProps({ testID: 'today-weight-chart' }),
    ).toHaveLength(0);
    expect(card().findAllByProps({ testID: 'today-weight-goal' })).toHaveLength(
      0,
    );
  });

  it('renders the weekly curve and goal in pounds in compact mode and saves only one converted reading', async () => {
    const onSaveWeight = vi.fn(async (_kg: number) => {});
    await mount(
      <TodayDashboard
        summary={summary}
        locale="fr"
        weightUnit="lb"
        homePreferences={{
          cardOrder: ['PROGRESS'],
          hiddenCards: [],
          compactMode: true,
        }}
        weightProgress={{
          latestKg: 80.5,
          latestDate: '2026-09-15',
          points: [
            { day: 0, kg: 81 },
            { day: 7, kg: 80.5 },
          ],
          deltaKg: -0.5,
          spanDays: 7,
          startKg: 86,
          targetKg: 75,
          fraction: 0.5,
        }}
        onSaveWeight={onSaveWeight}
      />,
    );
    expect(
      card().findAllByProps({ testID: 'today-weight-chart' }).length,
    ).toBeGreaterThan(0);
    expect(
      card().findAllByProps({ testID: 'today-weight-goal' }).length,
    ).toBeGreaterThan(0);
    expect(cardText()).toContain('177,5lb');
    expect(cardText()).toContain('1,1lb');
    expect(cardText()).toContain('165,3lb');
    expect(cardText()).not.toContain('kg');

    await tap('Ajouter une pesée');
    const input = nodes('TextInput').find(
      (node) => node.props.accessibilityLabel === 'Poids (lb)',
    );
    const save = 'Enregistrer la pesée';
    await act(async () => input!.props.onChangeText('0'));
    if (!findButton(save)!.props.disabled) await tap(save);
    expect(onSaveWeight).not.toHaveBeenCalled();
    await act(async () => input!.props.onChangeText('176,5'));
    const button = findButton(save)!;
    expect(button.props.disabled).not.toBe(true);
    await act(async () => {
      await Promise.all([button.props.onPress(), button.props.onPress()]);
    });
    expect(onSaveWeight).toHaveBeenCalledOnce();
    expect(onSaveWeight.mock.calls[0]![0]).toBeCloseTo(176.5 * 0.45359237, 5);
    expect(nodes('Modal')).toHaveLength(0);
  });
});

describe('Page SafeAreaView insetTop handling', () => {
  it('defaults to top inset, respects insetTop={false}, and inherits PageInsetProvider', async () => {
    await mount(<Page />);
    expect(nodes('SafeAreaView')[0]!.props.edges).toEqual([
      'top',
      'left',
      'right',
    ]);

    await mount(<Page insetTop={false} />);
    expect(nodes('SafeAreaView')[0]!.props.edges).toEqual(['left', 'right']);

    await mount(
      <PageInsetProvider insetTop={false}>
        <Page />
      </PageInsetProvider>,
    );
    expect(nodes('SafeAreaView')[0]!.props.edges).toEqual(['left', 'right']);
  });
});

describe('QuickActionSheet UI (§9)', () => {
  it('stays hidden when visible=false and dispatches actions & close in FR when visible=true', async () => {
    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      activeWorkout: null,
      dayCompleted: false,
    });
    const actions = buildContextualQuickActions(summary);
    const onSelectAction = vi.fn();
    const onClose = vi.fn();

    await mount(
      <QuickActionSheet
        visible={false}
        actions={actions}
        locale="fr"
        onSelectAction={onSelectAction}
        onClose={onClose}
      />,
    );
    expect(nodes('Modal')).toHaveLength(0);

    await mount(
      <QuickActionSheet
        visible
        actions={actions}
        locale="fr"
        onSelectAction={onSelectAction}
        onClose={onClose}
      />,
    );

    expect(nodes('Modal')).toHaveLength(1);
    const text = allText();
    expect(text).toContain(todayFr['today.quickSheet.title']);
    expect(text).toContain(todayFr['today.quickAction.START_WORKOUT.label']);
    expect(text).toContain(todayFr['today.quickAction.QUICK_ADD.label']);
    expect(text).toContain(todayFr['today.quickAction.COMPLETE_DAY.label']);

    await tap(todayFr['today.quickAction.QUICK_ADD.label']);
    expect(onSelectAction).toHaveBeenCalledWith('QUICK_ADD');

    await tap(todayFr['today.quickAction.COMPLETE_DAY.label']);
    expect(onSelectAction).toHaveBeenCalledWith('COMPLETE_DAY');

    // 1-tap Scan barcode action is present in the '+' quick action menu
    const onScanBarcode = vi.fn();
    await mount(
      <QuickActionSheet
        visible
        actions={actions}
        locale="fr"
        onSelectAction={onSelectAction}
        onScanBarcode={onScanBarcode}
        onClose={onClose}
      />,
    );
    expect(allText()).toContain('Scanner un code-barres');
    await tap('Scanner un code-barres');
    expect(onScanBarcode).not.toHaveBeenCalled();
    await act(async () => {
      root!.update(
        <QuickActionSheet
          visible={false}
          actions={actions}
          locale="fr"
          onSelectAction={onSelectAction}
          onScanBarcode={onScanBarcode}
          onClose={onClose}
        />,
      );
    });
    const closingModal = nodes('Modal')[0]!;
    expect(closingModal.props.visible).toBe(false);
    await act(async () => closingModal.props.onDismiss());
    expect(onScanBarcode).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(nodes('Modal')).toHaveLength(0);
    await mount(
      <QuickActionSheet
        visible
        actions={actions}
        locale="fr"
        onSelectAction={onSelectAction}
        onScanBarcode={onScanBarcode}
        onClose={onClose}
      />,
    );
    await tap(todayFr['today.quickSheet.close']);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('TodayDashboard weekly training streak & dayType harmonization (P1-14, P2-16, P3-12)', () => {
  const summary = buildTodayDashboardSummary({
    diaryDate: '2026-09-16',
    streaks: SAMPLE_STREAKS,
  });
  const weekly = {
    currentWeeks: 13,
    longestWeeks: 13,
    currentTrainingDays: 50,
    longestTrainingDays: 50,
    workoutsThisWeek: 4,
    weeklyTarget: 4,
    isRestOrFrozenDay: true,
    isFreezeActive: false,
    lastActiveDate: '2026-09-15',
  };

  it.each([
    {
      currentWeeks: 13,
      isFreezeActive: false,
      label: '13 semaines de régularité',
    },
    { currentWeeks: 1, isFreezeActive: true, label: '1 semaine de régularité' },
  ])(
    'shows only a flame and a score for $label',
    async ({ currentWeeks, isFreezeActive, label }) => {
      await mount(
        <TodayDashboard
          summary={summary}
          locale="fr"
          trainingStreak={{ ...weekly, currentWeeks, isFreezeActive }}
        />,
      );

      const streakBadge = root!.root.findByProps({
        testID: 'today-training-streak',
      });
      expect(streakBadge.props.accessible).toBe(true);
      expect(streakBadge.props.accessibilityLabel).toBe(label);
      expect(streakBadge.props.accessibilityRole).toBe('text');
      expect(streakBadge.findByType(Icon).props.name).toBe('flame');
      expect(renderedText(streakBadge)).toBe(String(currentWeeks));
      expect(allText()).not.toMatch(
        /régularité|cette sem\.|Repos protégé|Gel actif|Geler la série|Reprendre la série/i,
      );
      expect(
        root!.root.findAllByProps({ testID: 'today-streak-freeze-toggle' }),
      ).toHaveLength(0);
    },
  );

  it('hides a zero weekly score even with a saved freeze and a nonzero daily fallback', async () => {
    await mount(
      <TodayDashboard
        summary={summary}
        locale="fr"
        trainingStreak={{
          ...weekly,
          currentWeeks: 0,
          currentTrainingDays: 0,
          workoutsThisWeek: 0,
          isFreezeActive: true,
        }}
      />,
    );

    expect(
      root!.root.findAllByProps({ testID: 'today-training-streak' }),
    ).toHaveLength(0);
    expect(
      root!.root.findAllByProps({ testID: 'today-streak-freeze-toggle' }),
    ).toHaveLength(0);
  });

  it('harmonizes header dayType with the calculated calorie budget even when a scheduled workout exists (P2-16)', async () => {
    const restGoal: ComputedDailyGoal = {
      ...SAMPLE_GOAL,
      dayType: 'REST',
      effectiveCalories: 1900,
    };
    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      computedGoal: restGoal,
    });

    await mount(
      <TodayDashboard
        summary={summary}
        locale="fr"
        scheduledWorkout={{
          programName: 'PPL 4j',
          routineName: 'Push A',
          done: false,
        }}
      />,
    );

    const dayTypeLabel = root!.root.findByProps({ testID: 'today-day-type' });
    expect(renderedText(dayTypeLabel)).toBe(todayFr['today.dayType.REST']);
    expect(renderedText(dayTypeLabel)).not.toBe(
      todayFr['today.dayType.TRAINING'],
    );
  });
});
