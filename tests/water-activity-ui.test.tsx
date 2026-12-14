import { renderedText } from './helpers/renderedText';
import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityView } from '../src/features/health/ActivityView';
import { FastingCard } from '../src/features/health/FastingCard';
import { WaterCard } from '../src/features/health/WaterCard';
import { BoundProgressView } from '../src/features/progress/ConnectedProgressView';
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
import { createLocalQueryClient } from '../src/providers/localQueryClient';
import { usePreferences } from '../src/store/preferences';
import type { FastingLog, FastingPlan } from '../src/types/healthProgress';
import { setup } from './helpers/database';

vi.mock('../src/providers/AppProvider', () => ({
  useServices: () => {
    throw new Error('USE_BOUND_VIEW');
  },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Image: 'Image',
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

    const meter = () =>
      nodes('View').find((n) => n.props.accessibilityRole === 'progressbar')!;
    expect(meter().props.accessibilityValue).toEqual({
      min: 0,
      max: 100,
      now: 50,
      text: '1,250 ml / 2,500 ml (50%)',
    });
    expect(allText()).toContain('1,250');
    expect(allText()).toContain('2,500 ml');
    expect(allText()).toContain('Remaining: 1,250 ml');
    expect(
      nodes('Pressable')
        .filter((n) => n.props.testID?.startsWith('water-delete-'))
        .map((n) => n.props.accessibilityLabel),
    ).toEqual(['Delete 750 ml', 'Delete 500 ml']);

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
    expect(meter().props.accessibilityValue.text).toBe('1.25 L / 2.5 L (50%)');
    expect(findField('Custom amount (L)')?.props.value).toBe('');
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

  it('keeps the true percent above target, converts custom ounces and cancels goal edits', async () => {
    const add = vi.fn();
    const update = vi.fn();
    await mount(
      <WaterCard
        summary={{
          ...sampleSummary,
          totalMl: 3250,
          goalMet: true,
          remainingMl: 0,
          percent: 130,
        }}
        onAddWater={add}
        onChangeGoal={update}
      />,
    );
    expect(allText()).toContain('130 %');
    expect(allText()).toContain('Objectif atteint');
    const meter = nodes('View').find(
      (n) => n.props.accessibilityRole === 'progressbar',
    );
    expect(meter?.props.accessibilityValue.now).toBe(100);
    await tap('Modifier l’objectif');
    await typeText('Objectif quotidien (ml)', '2200');
    await tap('Annuler');
    expect(update).not.toHaveBeenCalled();
    expect(nodes('Modal')).toHaveLength(0);
    await tap('oz');
    await typeText('Quantité personnalisée (oz)', '2,5');
    await tap('Ajouter');
    expect(add.mock.calls[0]![0]).toBeCloseTo(73.9338);
  });

  it('allows editing dailyGoalMl in a sheet and catches async errors visibly', async () => {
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

  it('keeps Garmin and manual records out of the phone step total', async () => {
    const manual = sampleActivitySummary.stepsEntries[0]!;
    const garmin = {
      ...manual,
      id: '66666666-6666-4666-8666-666666666666',
      source: 'GARMIN',
      steps: 3210,
    } as const;
    const phone = {
      ...manual,
      id: '77777777-7777-4777-8777-777777777777',
      source: 'APPLE_HEALTH',
      steps: 3380,
    } as const;
    await mount(
      <ActivityView
        summary={{
          ...sampleActivitySummary,
          stepsEntries: [manual, garmin, phone],
          phoneSource: phone.source,
          phoneStepsId: phone.id,
          totalSteps: phone.steps,
        }}
        locale="fr"
        onLogSteps={vi.fn()}
        onLogActivity={vi.fn()}
        onDeleteStepEntry={vi.fn()}
      />,
    );
    expect(allText()).toContain('Apple Santé');
    expect(allText()).toContain('Garmin · Hors total');
    expect(allText()).toContain('Saisie manuelle · Hors total');
    expect(
      findButton(healthActivityFr['healthActivity.activity.addSteps']),
    ).toBeUndefined();
  });

  it('distinguishes Garmin totals from manual history and warns before deleting the daily import', async () => {
    const manual = sampleActivitySummary.stepsEntries[0]!;
    const garmin = {
      ...manual,
      id: '77777777-7777-4777-8777-777777777777',
      source: 'GARMIN',
      steps: 512,
    } as const;
    const onDeleteStepEntry = vi.fn();
    await mount(
      <ActivityView
        summary={{
          ...sampleActivitySummary,
          stepsEntries: [manual, garmin],
          garminStepsId: garmin.id,
          totalSteps: 512,
        }}
        locale="fr"
        onLogSteps={vi.fn()}
        onLogActivity={vi.fn()}
        onDeleteStepEntry={onDeleteStepEntry}
      />,
    );
    expect(allText()).toContain('Garmin Connect');
    expect(allText()).toContain('Saisie manuelle · Hors total');
    expect(allText()).toContain('ce jour ne sera plus importé');
    expect(
      findButton(healthActivityFr['healthActivity.activity.addSteps']),
    ).toBeUndefined();
    await tap(
      tHealthActivity('fr', 'healthActivity.activity.deleteSteps', {
        steps: 512,
      }),
    );
    expect(onDeleteStepEntry).toHaveBeenCalledWith(garmin.id);
  });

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

    expect(allText()).toContain('8,500');
    expect(allText()).toContain('Active time');
    expect(allText()).toContain('Active calories');
    expect(nodes('TextInput')).toHaveLength(0);
    expect(allText()).not.toContain('Raw calories');
    await tap('Calorie details');
    const rendered = allText();
    expect(rendered).toContain('Raw calories');
    expect(rendered).toContain('600 kcal');
    expect(rendered).toContain('Excluding duplicates');
    expect(rendered).toContain('300 kcal');
    expect(rendered).toContain('Added to goal');
    expect(rendered).toContain('50% added');
    expect(rendered).toContain('+150 kcal');
    expect(rendered).toContain(
      '1 overlapping or duplicate entry excluded to prevent double counting.',
    );
    await tap('Calorie details');
    expect(allText()).not.toContain('Raw calories');
    // Activity sources are localized rather than exposing raw enum identifiers
    expect(rendered).not.toContain('MANUAL_CARDIO');
    expect(rendered).not.toContain('WATCH');
    expect(rendered).toContain('Manual entry');
    expect(rendered).toContain('Smartwatch');

    // Select Cycling, enter label & duration, apply MET estimate, submit
    await tap('Cycling');
    expect(findField('Activity name')?.props.value).toBe('Cycling');
    await typeText('Activity name', 'Commute Ride');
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

    expect(nodes('Modal')).toHaveLength(0);
    await tap('Add steps');
    expect(allText()).toContain(
      healthActivityEn['healthActivity.activity.stepsManualNotice'],
    );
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

    expect(nodes('Modal')).toHaveLength(0);
    // The accessible delete controls identify the right entry.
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

  it('updates estimates, keeps overrides on duration changes and keeps the sheet open after failed saves', async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(new Error('Offline'))
      .mockResolvedValueOnce(undefined);
    await mount(
      <ActivityView
        summary={sampleActivitySummary}
        locale="fr"
        defaultWeightKg={80}
        onLogSteps={vi.fn()}
        onLogActivity={save}
      />,
    );
    await tap('Vélo');
    await tap('Estimer (MET)');
    const calories = () => findField('Calories (kcal)')?.props.value;
    expect(calories()).toBe('272');
    await typeText('Durée (min)', '45');
    expect(calories()).toBe('408');
    await typeText('Calories (kcal)', '408');
    await typeText('Durée (min)', '50');
    expect(calories()).toBe('408');
    await tap('Enregistrer l’activité');
    expect(nodes('Modal')).toHaveLength(1);
    expect(allText()).toContain(
      healthActivityFr['healthActivity.activity.actionError'],
    );
    expect(calories()).toBe('408');
    await tap('Enregistrer l’activité');
    expect(save).toHaveBeenLastCalledWith(
      expect.objectContaining({
        activityType: 'CYCLING',
        label: 'Vélo',
        durationMinutes: 50,
        caloriesEstimated: 408,
      }),
    );
    expect(nodes('Modal')).toHaveLength(0);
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

describe('P2-10 & P2-11: Water/Activity Date Navigation, Sub-Tab Query Splitting & Scoped Food Groups', () => {
  async function flush(turns = 5) {
    for (let i = 0; i < turns; i += 1) {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 10));
      });
    }
  }

  it('P2-10: navigates dates in WaterCard and ActivityView, disables future day, and persists backdated water/activity via BoundProgressView', async () => {
    const onChangeDate = vi.fn();
    await mount(
      <WaterCard
        locale="fr"
        selectedDate="2026-09-05"
        todayDate="2026-09-05"
        onChangeDate={onChangeDate}
        summary={{
          diaryDate: '2026-09-05',
          totalMl: 0,
          goalMl: 2500,
          remainingMl: 2500,
          percent: 0,
          goalMet: false,
          logs: [],
        }}
        onAddWater={vi.fn()}
      />,
    );
    expect(allText()).toContain('Aujourd’hui');
    const nextBtn = nodes('Pressable').find(
      (n) => n.props.testID === 'water-date-next',
    );
    expect(nextBtn?.props.disabled).toBe(true);
    await tap('Jour précédent');
    expect(onChangeDate).toHaveBeenCalledWith('2026-09-04');

    // End-to-end backdated water logging via BoundProgressView
    usePreferences.setState({ locale: 'fr', weightUnit: 'kg' });
    const sys = await setup();
    const qc = createLocalQueryClient();
    const listSpy = vi.spyOn(sys.healthProgress.repo, 'list');
    const overviewSpy = vi.spyOn(sys.healthProgress, 'buildProgressOverview');

    try {
      await mount(
        <QueryClientProvider client={qc}>
          <BoundProgressView
            referenceDate="2026-09-05"
            initialTab="WATER"
            healthProgress={sys.healthProgress}
          />
        </QueryClientProvider>,
      );
      await flush();

      expect(allText()).toContain('Aujourd’hui');
      // P2-11: Mounting WATER sub-tab must NOT query food_diary_entries or buildProgressOverview
      expect(overviewSpy).not.toHaveBeenCalled();
      expect(
        listSpy.mock.calls.filter(([table]) => table === 'food_diary_entries'),
      ).toHaveLength(0);

      // Switch to Yesterday (2026-09-04) and log +500 ml
      await tap('Jour précédent');
      await flush();
      expect(allText()).toContain('Hier');
      expect(allText()).toContain('2026-09-04');

      await tap('+500 ml');
      await flush();

      const yesterdayWater = await sys.healthProgress.getDayWater('2026-09-04');
      const todayWater = await sys.healthProgress.getDayWater('2026-09-05');
      expect(yesterdayWater.totalMl).toBe(500);
      expect(todayWater.totalMl).toBe(0);

      // Still zero food_diary_entries reads after logging water!
      expect(overviewSpy).not.toHaveBeenCalled();
      expect(
        listSpy.mock.calls.filter(([table]) => table === 'food_diary_entries'),
      ).toHaveLength(0);
    } finally {
      qc.clear();
      sys.close();
    }
  });

  it('P2-11: scopes buildFoodGroupInsights in OVERVIEW strictly to the active 7D / 30D / 90D period', async () => {
    usePreferences.setState({ locale: 'en', weightUnit: 'kg' });
    const sys = await setup();
    const qc = createLocalQueryClient();
    const insightsSpy = vi.spyOn(sys.healthProgress, 'buildFoodGroupInsights');

    try {
      // Entry inside 7D (2026-09-04)
      await sys.nutrition.quickAdd({
        diaryDate: '2026-09-04',
        meal: 'LUNCH',
        name: 'Recent Chicken',
        nutrients: {
          energy_kcal: { value: 400, unit: 'kcal' },
          protein: { value: 45, unit: 'g' },
          carbohydrates: { value: 0, unit: 'g' },
          fat: { value: 8, unit: 'g' },
        },
      });
      // Entry 45 days old (outside 7D and 30D, inside 90D)
      await sys.nutrition.quickAdd({
        diaryDate: '2026-07-22',
        meal: 'DINNER',
        name: 'Old Pasta',
        nutrients: {
          energy_kcal: { value: 700, unit: 'kcal' },
          protein: { value: 18, unit: 'g' },
          carbohydrates: { value: 110, unit: 'g' },
          fat: { value: 12, unit: 'g' },
        },
      });

      await mount(
        <QueryClientProvider client={qc}>
          <BoundProgressView
            referenceDate="2026-09-05"
            initialTab="OVERVIEW"
            healthProgress={sys.healthProgress}
          />
        </QueryClientProvider>,
      );
      await flush();

      // Default 30D period only includes 2026-09-04, excluding 2026-07-22
      const call30 = insightsSpy.mock.calls.at(-1)?.[0] ?? [];
      expect(call30.map((e) => e.diaryDate)).toEqual(['2026-09-04']);

      // Switch to 90D -> includes both entries
      await tap('90D');
      await flush();
      const call90 = insightsSpy.mock.calls.at(-1)?.[0] ?? [];
      expect(call90.map((e) => e.diaryDate).sort()).toEqual([
        '2026-07-22',
        '2026-09-04',
      ]);
    } finally {
      qc.clear();
      sys.close();
    }
  });
});
