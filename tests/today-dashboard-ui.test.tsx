import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
import { Page, PageInsetProvider } from '../src/components/ui';
import type {
  DailyAggregatePayload,
  StreakSummary,
  TodayDashboardSummary as HealthTodayDashboardSummary,
} from '../src/types/healthProgress';
import type { ComputedDailyGoal } from '../src/types/nutritionAdvanced';

vi.mock('react-native', () => ({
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
      onOpenGoalsAnalytics: vi.fn(),
      onQuickAddWater: vi.fn(),
      onLogActivity: vi.fn(),
      onCompleteDay: vi.fn(),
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
    expect(text).toContain('7d');
    expect(text).toContain('3d');
    expect(text).toContain('5d');
    expect(text).toContain('4d');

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
    await tap(todayEn['today.nutrition.logFood']);
    expect(callbacks.onLogFood).toHaveBeenCalledTimes(1);

    await tap('Nutrition options');
    await tap(todayEn['today.nutrition.goalsAnalytics']);
    expect(callbacks.onOpenGoalsAnalytics).toHaveBeenCalledTimes(1);

    await tap(todayEn['today.activity.logActivity']);
    expect(callbacks.onLogActivity).toHaveBeenCalledTimes(1);

    await tap(todayEn['today.streaks.completeDayCta']);
    expect(callbacks.onCompleteDay).toHaveBeenCalledTimes(1);

    await tap(todayEn['today.streaks.viewProgressCta']);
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

    await tap(todayEn['today.training.startCta']);
    expect(onStartWorkout).toHaveBeenCalledTimes(1);

    await tap(todayEn['today.training.routinesCta']);
    expect(onOpenRoutines).toHaveBeenCalledTimes(1);

    await tap(todayEn['today.streaks.reopenDayCta']);
    expect(onReopenDay).toHaveBeenCalledTimes(1);

    // Fallback dispatch from QuickActionSheet when onQuickAction is omitted
    await tap(todayEn['today.quickAddButton']);
    await tap(todayEn['today.quickAction.REOPEN_DAY.label']);
    expect(onReopenDay).toHaveBeenCalledTimes(2);
  });

  it('uses compact 18px streak headline in compactMode and renders visible unread notification badge in header', async () => {
    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      dailyAggregate: SAMPLE_AGGREGATE,
      computedGoal: SAMPLE_GOAL,
      streaks: SAMPLE_STREAKS,
    });
    const onOpenNotifications = vi.fn();

    await mount(
      <TodayDashboard
        summary={summary}
        locale="en"
        unreadCount={7}
        onOpenNotifications={onOpenNotifications}
        homePreferences={{
          cardOrder: ['STREAKS', 'TRAINING'],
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

    const streakTextNode = nodes('Text').find((n) => renderedText(n) === '7d');
    expect(streakTextNode).toBeDefined();
    const flattenStyle = (input: unknown): Record<string, unknown> => {
      if (!input) return {};
      if (Array.isArray(input)) {
        return input.reduce<Record<string, unknown>>(
          (acc, entry) => ({ ...acc, ...flattenStyle(entry) }),
          {},
        );
      }
      return typeof input === 'object'
        ? (input as Record<string, unknown>)
        : {};
    };
    expect(flattenStyle(streakTextNode!.props.style).fontSize).toBe(18);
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
    expect(onScanBarcode).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);

    await tap(todayFr['today.quickSheet.close']);
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
