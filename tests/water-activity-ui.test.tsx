import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityView } from '../src/features/health/ActivityView';
import { FastingCard } from '../src/features/health/FastingCard';
import { WaterCard } from '../src/features/health/WaterCard';
import {
  DEFAULT_WATER_PREFS,
  type DayWaterSummary,
} from '../src/features/health/water';
import type { DayActivitySummary } from '../src/features/health/activity';
import {
  healthActivityEn,
  healthActivityFr,
  tHealthActivity,
} from '../src/i18n/healthActivity';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import type { FastingLog, FastingPlan } from '../src/types/healthProgress';

vi.mock('react-native', () => ({
  Text: 'Text',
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

describe('healthActivity i18n parity & zero collisions', () => {
  it('maintains 100% FR/EN parity, uses healthActivity.* prefix, is integrated into messages.ts, and interpolates params', () => {
    const frKeys = Object.keys(
      healthActivityFr,
    ).sort() as (keyof typeof healthActivityFr)[];
    const enKeys = Object.keys(healthActivityEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(50);

    for (const key of frKeys) {
      expect(key.startsWith('healthActivity.')).toBe(true);
      expect(baseFr[key]).toBe(healthActivityFr[key]);
      expect(baseEn[key]).toBe(healthActivityEn[key]);
    }

    expect(
      tHealthActivity('en', 'healthActivity.water.progress', {
        total: '1250 ml',
        goal: '2500 ml',
        percent: 50,
      }),
    ).toBe('1250 ml / 2500 ml (50%)');
    expect(
      tHealthActivity('fr', 'healthActivity.activity.summarySteps', {
        steps: 8500,
      }),
    ).toBe('Pas : 8500');
  });
});

describe('WaterCard UI (§96–§97)', () => {
  const sampleSummary: DayWaterSummary = {
    diaryDate: '2026-09-05',
    totalMl: 1250,
    goalMl: 2500,
    remainingMl: 1250,
    percent: 50,
    goalMet: false,
    logs: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        ownerId: '22222222-2222-4222-8222-222222222222',
        revision: 1,
        createdAt: '2026-09-05T08:00:00.000Z',
        updatedAt: '2026-09-05T08:00:00.000Z',
        diaryDate: '2026-09-05',
        amountMl: 500,
        loggedAt: '2026-09-05T08:00:00.000Z',
        deletedAt: null,
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        ownerId: '22222222-2222-4222-8222-222222222222',
        revision: 1,
        createdAt: '2026-09-05T12:30:00.000Z',
        updatedAt: '2026-09-05T12:30:00.000Z',
        diaryDate: '2026-09-05',
        amountMl: 750,
        loggedAt: '2026-09-05T12:30:00.000Z',
        deletedAt: null,
      },
    ],
  };

  it('renders progress, handles quick presets, unit switch, custom validation/submit, and log deletion', async () => {
    const onAddWater = vi.fn();
    const onDeleteLog = vi.fn();

    await mount(
      <WaterCard
        locale="en"
        summary={sampleSummary}
        prefs={DEFAULT_WATER_PREFS}
        onAddWater={onAddWater}
        onDeleteLog={onDeleteLog}
      />,
    );

    expect(allText()).toContain('1250 ml / 2500 ml (50%)');
    expect(allText()).toContain('Remaining: 1250 ml');

    // Quick add presets
    await tap('+250 ml');
    await tap('+500 ml');
    await tap('+750 ml');
    expect(onAddWater).toHaveBeenNthCalledWith(1, 250);
    expect(onAddWater).toHaveBeenNthCalledWith(2, 500);
    expect(onAddWater).toHaveBeenNthCalledWith(3, 750);

    // Invalid custom input shows alert and does not submit
    await typeText('Custom amount (ml)', '0');
    await tap('Add');
    expect(allText()).toContain(
      healthActivityEn['healthActivity.water.invalidAmount'],
    );
    expect(onAddWater).toHaveBeenCalledTimes(3);

    // Switch display unit to L and add 0.5 L -> 500 ml
    await tap('L');
    expect(allText()).toContain('1.25 L / 2.5 L (50%)');
    await typeText('Custom amount (L)', '0.5');
    await tap('Add');
    expect(onAddWater).toHaveBeenNthCalledWith(4, 500);

    // Delete a recent log (clean visible label without concatenated amount)
    expect(allText()).not.toContain('Delete 0.5 L');
    await tap('Delete 0.5 L');
    expect(onDeleteLog).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
    );
  });

  it('allows editing dailyGoalMl inline and catches async errors visibly', async () => {
    const onAddWater = vi.fn().mockRejectedValueOnce(new Error('ADD_FAILED'));
    const onChangeGoal = vi.fn();

    await mount(
      <WaterCard
        locale="en"
        summary={sampleSummary}
        prefs={DEFAULT_WATER_PREFS}
        onAddWater={onAddWater}
        onChangeGoal={onChangeGoal}
      />,
    );

    // Async quick-add rejection shows visible error
    await tap('+250 ml');
    expect(allText()).toContain(
      healthActivityEn['healthActivity.water.actionError'],
    );

    // Edit daily goal inline: invalid blocked, valid submitted in ml
    await tap(healthActivityEn['healthActivity.water.editGoal']);
    await typeText('Daily goal (ml)', '0');
    await tap(healthActivityEn['healthActivity.water.saveGoal']);
    expect(allText()).toContain(
      healthActivityEn['healthActivity.water.invalidGoal'],
    );
    expect(onChangeGoal).not.toHaveBeenCalled();

    await typeText('Daily goal (ml)', '3000');
    await tap(healthActivityEn['healthActivity.water.saveGoal']);
    expect(onChangeGoal).toHaveBeenCalledWith(3000);
  });
});

describe('ActivityView UI (§98–§101)', () => {
  const sampleActivitySummary: DayActivitySummary = {
    diaryDate: '2026-09-05',
    activities: [
      {
        id: '44444444-4444-4444-8444-444444444444',
        ownerId: '22222222-2222-4222-8222-222222222222',
        revision: 1,
        createdAt: '2026-09-05T10:00:00.000Z',
        updatedAt: '2026-09-05T10:00:00.000Z',
        diaryDate: '2026-09-05',
        activityType: 'RUNNING',
        label: 'Morning Run',
        durationMinutes: 30,
        distanceMeters: 5000,
        caloriesEstimated: 300,
        source: 'WATCH',
        deletedAt: null,
      },
    ],
    stepsEntries: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        ownerId: '22222222-2222-4222-8222-222222222222',
        revision: 1,
        createdAt: '2026-09-05T11:00:00.000Z',
        updatedAt: '2026-09-05T11:00:00.000Z',
        diaryDate: '2026-09-05',
        steps: 8500,
        source: 'MANUAL_CARDIO',
        deletedAt: null,
      },
    ],
    totalSteps: 8500,
    activeMinutes: 30,
    totalRawCalories: 600,
    deduplicatedExerciseCalories: 300,
    calorieAdjustmentBonus: 150,
    exerciseCalorieMode: 'PERCENTAGE',
    appliedExerciseCaloriePercent: 50,
    acceptedEntries: [],
    deduplicatedEntries: [
      {
        id: '66666666-6666-4666-8666-666666666666',
        source: 'MANUAL_CARDIO',
        diaryDate: '2026-09-05',
        calories: 300,
        label: 'Duplicate Manual Run',
        keptEntryId: '44444444-4444-4444-8444-444444444444',
        reason: 'OVERLAPPING_WINDOW',
      },
    ],
  };

  it('displays deduplication summary, honest manual steps notice, MET estimator, and submits valid activity & steps', async () => {
    const onLogActivity = vi.fn();
    const onDeleteActivity = vi.fn();
    const onLogSteps = vi.fn();
    const onDeleteStepEntry = vi.fn();

    await mount(
      <ActivityView
        locale="en"
        summary={sampleActivitySummary}
        defaultWeightKg={80}
        onLogActivity={onLogActivity}
        onDeleteActivity={onDeleteActivity}
        onLogSteps={onLogSteps}
        onDeleteStepEntry={onDeleteStepEntry}
      />,
    );

    const rendered = allText();
    expect(rendered).toContain('Steps: 8500');
    expect(rendered).toContain('Raw calories: 600 kcal');
    expect(rendered).toContain('Counted calories (deduplicated): 300 kcal');
    expect(rendered).toContain('Calorie adjustment (50% added): +150 kcal');
    expect(rendered).toContain(
      '1 overlapping or duplicate entry excluded to prevent double counting.',
    );
    expect(rendered).toContain(
      healthActivityEn['healthActivity.activity.stepsManualNotice'],
    );
    // Activity sources are localized rather than exposing raw enum identifiers
    expect(rendered).not.toContain('MANUAL_CARDIO');
    expect(rendered).not.toContain('WATCH');
    expect(rendered).toContain('Manual entry');
    expect(rendered).toContain('Smartwatch');

    // Select Cycling, enter label & duration, apply MET estimate, submit
    await tap('Cycling');
    await typeText('Label', 'Commute Ride');
    await typeText('Duration (min)', '45');
    await typeText('Distance (m, optional)', '12000');
    await tap('Estimate (MET)');
    await tap('Save activity');

    expect(onLogActivity).toHaveBeenCalledWith({
      activityType: 'CYCLING',
      label: 'Commute Ride',
      durationMinutes: 45,
      distanceMeters: 12000,
      caloriesEstimated: 408,
      source: 'MANUAL_CARDIO',
    });

    // Invalid steps blocked
    await typeText('Step count', '300000');
    await tap('Save steps');
    expect(allText()).toContain(
      healthActivityEn['healthActivity.activity.invalidSteps'],
    );
    expect(onLogSteps).not.toHaveBeenCalled();

    // Valid steps submitted
    await typeText('Step count', '10400');
    await tap('Save steps');
    expect(onLogSteps).toHaveBeenCalledWith(10400);

    // Delete handlers (clean visible "Delete" text without concatenated entity labels)
    expect(allText()).not.toContain('Delete activity Morning Run');
    expect(allText()).not.toContain('Delete steps (8500)');
    await tap('Delete activity Morning Run');
    expect(onDeleteActivity).toHaveBeenCalledWith(
      '44444444-4444-4444-8444-444444444444',
    );
    await tap('Delete steps (8500)');
    expect(onDeleteStepEntry).toHaveBeenCalledWith(
      '55555555-5555-4555-8555-555555555555',
    );

    // Async delete rejection displays visible alert
    onDeleteActivity.mockRejectedValueOnce(new Error('DEL_FAIL'));
    await tap('Delete activity Morning Run');
    expect(allText()).toContain(
      healthActivityEn['healthActivity.activity.actionError'],
    );
  });
});

describe('FastingCard UI (§102, optional, non-medical)', () => {
  it('requires non-medical acknowledgment before enabling, saves protocol, and drives active timer controls & history', async () => {
    const onSavePlan = vi.fn();
    const onStartFast = vi.fn();
    const onEndFast = vi.fn();
    const onCancelFast = vi.fn();

    await mount(
      <FastingCard
        locale="en"
        plan={null}
        activeFast={null}
        history={[]}
        nowIso="2026-09-05T20:00:00.000Z"
        onSavePlan={onSavePlan}
        onStartFast={onStartFast}
        onEndFast={onEndFast}
        onCancelFast={onCancelFast}
      />,
    );

    expect(allText()).toContain(
      healthActivityEn['healthActivity.fasting.disclaimer'],
    );

    // Trying to enable before acknowledging shows required warning
    await tap('Enable fasting tracker');
    expect(allText()).toContain(
      healthActivityEn['healthActivity.fasting.acknowledgeRequired'],
    );

    // Acknowledge & enable in memory: Start fast stays locked until protocol is saved
    await tap('I understand this timer is non-medical');
    await tap('Enable fasting tracker');
    expect(findButton('Start fast')?.props.disabled).toBe(true);

    // Choose 18:6, save plan -> Start fast unlocks
    await tap('18:6');
    await tap('Save protocol');
    expect(onSavePlan).toHaveBeenCalledWith({
      protocol: '18_6',
      fastingHours: 18,
      eatingHours: 6,
      enabled: true,
      nonMedicalAcknowledged: true,
    });
    expect(findButton('Start fast')?.props.disabled).toBe(false);

    await tap('Start fast');
    expect(onStartFast).toHaveBeenCalledWith({
      planId: null,
      targetHours: 18,
    });

    // Mount with an active fast + history
    const activePlan: FastingPlan = {
      id: '77777777-7777-4777-8777-777777777777',
      ownerId: '22222222-2222-4222-8222-222222222222',
      revision: 1,
      createdAt: '2026-09-05T10:00:00.000Z',
      updatedAt: '2026-09-05T10:00:00.000Z',
      protocol: '16_8',
      fastingHours: 16,
      eatingHours: 8,
      enabled: true,
      nonMedicalAcknowledged: true,
      deletedAt: null,
    };
    const activeFast: FastingLog = {
      id: '88888888-8888-4888-8888-888888888888',
      ownerId: '22222222-2222-4222-8222-222222222222',
      revision: 1,
      createdAt: '2026-09-05T12:00:00.000Z',
      updatedAt: '2026-09-05T12:00:00.000Z',
      planId: activePlan.id,
      startedAt: '2026-09-05T12:00:00.000Z',
      targetEndAt: '2026-09-06T04:00:00.000Z',
      endedAt: null,
      status: 'ACTIVE',
      deletedAt: null,
    };
    const completedFast: FastingLog = {
      ...activeFast,
      id: '99999999-9999-4999-8999-999999999999',
      startedAt: '2026-09-03T12:00:00.000Z',
      targetEndAt: '2026-09-04T04:00:00.000Z',
      endedAt: '2026-09-04T04:00:00.000Z',
      status: 'COMPLETED',
    };

    await mount(
      <FastingCard
        locale="en"
        plan={activePlan}
        activeFast={activeFast}
        history={[activeFast, completedFast]}
        nowIso="2026-09-05T20:00:00.000Z"
        onSavePlan={onSavePlan}
        onStartFast={onStartFast}
        onEndFast={onEndFast}
        onCancelFast={onCancelFast}
      />,
    );

    const activeText = allText();
    expect(activeText).toContain('Elapsed: 8h 00m');
    expect(activeText).toContain('Remaining: 8h 00m');
    expect(activeText).toContain('Completed · 16h 00m / 16h 00m');

    await tap('Complete fast');
    expect(onEndFast).toHaveBeenCalledWith(activeFast.id);
    await tap('Cancel fast');
    expect(onCancelFast).toHaveBeenCalledWith(activeFast.id);
  });

  it('refreshes active fast elapsed and remaining duration live via setInterval', async () => {
    vi.useFakeTimers();
    try {
      const activePlan: FastingPlan = {
        id: '77777777-7777-4777-8777-777777777777',
        ownerId: '22222222-2222-4222-8222-222222222222',
        revision: 1,
        createdAt: '2026-09-05T10:00:00.000Z',
        updatedAt: '2026-09-05T10:00:00.000Z',
        protocol: '16_8',
        fastingHours: 16,
        eatingHours: 8,
        enabled: true,
        nonMedicalAcknowledged: true,
        deletedAt: null,
      };
      const activeFast: FastingLog = {
        id: '88888888-8888-4888-8888-888888888888',
        ownerId: '22222222-2222-4222-8222-222222222222',
        revision: 1,
        createdAt: '2026-09-05T12:00:00.000Z',
        updatedAt: '2026-09-05T12:00:00.000Z',
        planId: activePlan.id,
        startedAt: '2026-09-05T12:00:00.000Z',
        targetEndAt: '2026-09-06T04:00:00.000Z',
        endedAt: null,
        status: 'ACTIVE',
        deletedAt: null,
      };

      await mount(
        <FastingCard
          locale="en"
          plan={activePlan}
          activeFast={activeFast}
          history={[activeFast]}
          nowIso="2026-09-05T20:00:00.000Z"
          onSavePlan={vi.fn()}
          onStartFast={vi.fn()}
          onEndFast={vi.fn()}
          onCancelFast={vi.fn()}
        />,
      );

      expect(allText()).toContain('Elapsed: 8h 00m');
      expect(allText()).toContain('Remaining: 8h 00m');

      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });

      expect(allText()).toContain('Elapsed: 8h 01m');
      expect(allText()).toContain('Remaining: 7h 59m');
    } finally {
      vi.useRealTimers();
    }
  });
});
