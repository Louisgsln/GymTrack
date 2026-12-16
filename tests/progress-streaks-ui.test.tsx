import { renderedText } from './helpers/renderedText';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en as baseEn, fr as baseFr } from '../src/i18n/messages';
import { progressEn, progressFr, tProgress } from '../src/i18n/progress';
import { BodyMetricsView } from '../src/features/progress/BodyMetricsView';
import { CompleteDayModal } from '../src/features/progress/CompleteDayModal';
import { ProgressHighlights } from '../src/features/progress/ProgressHighlights';
import { ProgressOverview } from '../src/features/progress/ProgressOverview';
import {
  WeightChart,
  computeMovingAverage7dSeries,
} from '../src/features/progress/WeightChart';
import { computeWeightTrend, kgToLb } from '../src/features/progress/body';
import {
  computeUserStreaks,
  computeWeeklyTrainingStreak,
  getTrainingStreakFreeze,
  saveTrainingStreakFreeze,
  type ProgressOverviewReport,
  type WeeklyDigestReport,
} from '../src/features/progress/overview';
import { shiftDiaryDate } from '../src/features/nutrition/diaryOperations';
import { setup } from './helpers/database';
import type {
  DailyCompletion,
  FoodGroupInsight,
  LoggingReminderPrefs,
  MeasurementEntry,
  MeasurementType,
  WeightEntry,
} from '../src/types/healthProgress';

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
  Keyboard: { dismiss: vi.fn() },
  Modal: 'Modal',
  PanResponder: {
    create: (handlers: Record<string, unknown>) => ({ panHandlers: handlers }),
  },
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

const findInput = (label: string) =>
  nodes('TextInput').find((n) => n.props.accessibilityLabel === label);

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

async function pressId(testID: string) {
  await act(async () => {
    await root!.root.findByProps({ testID }).props.onPress();
  });
}

async function typeInto(label: string, value: string) {
  const input = findInput(label);
  expect(input, `Missing input "${label}"`).toBeDefined();
  await act(async () => {
    input!.props.onChangeText(value);
  });
}

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const NOW = '2026-09-05T12:00:00.000Z';

const SAMPLE_WEIGHTS: WeightEntry[] = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    diaryDate: '2026-09-01',
    weightKg: 80.5,
    loggedAt: '2026-09-01T07:30:00.000Z',
    deletedAt: null,
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    diaryDate: '2026-09-05',
    weightKg: 79.5,
    bodyFatPercent: 15.2,
    loggedAt: '2026-09-05T07:30:00.000Z',
    deletedAt: null,
  },
];

const SAMPLE_TYPES: MeasurementType[] = [
  {
    id: '00000000-0000-4000-8000-000000000201',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    key: 'waist',
    label: 'Waist',
    unit: 'cm',
    isDefault: true,
    position: 0,
    archived: false,
    deletedAt: null,
  },
  {
    id: '00000000-0000-4000-8000-000000000202',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    key: 'body_fat',
    label: 'Body fat',
    unit: 'percent',
    isDefault: true,
    position: 1,
    archived: false,
    deletedAt: null,
  },
];

const SAMPLE_MEASUREMENTS: MeasurementEntry[] = [
  {
    id: '00000000-0000-4000-8000-000000000301',
    ownerId: OWNER_ID,
    revision: 1,
    createdAt: NOW,
    updatedAt: NOW,
    measurementTypeId: SAMPLE_TYPES[0]!.id,
    diaryDate: '2026-09-05',
    valueCanonical: 82.0,
    unit: 'cm',
    loggedAt: '2026-09-05T07:35:00.000Z',
    deletedAt: null,
  },
];

describe('progress i18n parity & collision safety', () => {
  it('has 100% FR/EN parity, progress.* prefix, and is integrated into messages.ts', () => {
    const frKeys = Object.keys(
      progressFr,
    ).sort() as (keyof typeof progressFr)[];
    const enKeys = Object.keys(progressEn).sort();
    expect(frKeys).toEqual(enKeys);
    expect(frKeys.length).toBeGreaterThan(50);

    for (const key of frKeys) {
      expect(key.startsWith('progress.')).toBe(true);
      expect(baseFr[key]).toBe(progressFr[key]);
      expect(baseEn[key]).toBe(progressEn[key]);
    }

    expect(
      tProgress('en', 'progress.completeDay.caloriesWithGoal', {
        kcal: 1950,
        goal: 2200,
      }),
    ).toBe('Recorded energy: 1950 / 2200 kcal');
    expect(
      tProgress('fr', 'progress.completeDay.caloriesWithGoal', {
        kcal: 1950,
        goal: 2200,
      }),
    ).toBe('Énergie enregistrée : 1950 / 2200 kcal');
  });
});

describe('BodyMetricsView UI (§103–§104)', () => {
  const props = {
    locale: 'fr',
    weightUnit: 'kg',
    referenceDate: '2026-09-05',
    weightEntries: SAMPLE_WEIGHTS,
    measurementTypes: SAMPLE_TYPES,
    measurementEntries: SAMPLE_MEASUREMENTS,
    onLogWeight: vi.fn(),
    onDeleteWeight: vi.fn(),
    onCreateMeasurementType: vi.fn(),
    onLogMeasurement: vi.fn(),
  } as const;
  const byId = (testID: string) => root!.root.findByProps({ testID });

  it('shows the latest value and goal without a chart or form for one day of readings', async () => {
    const reading = { ...SAMPLE_WEIGHTS[1]!, weightKg: 65 };
    await mount(
      <BodyMetricsView
        {...props}
        targetWeightKg={67}
        weightEntries={[
          { ...SAMPLE_WEIGHTS[0]!, deletedAt: NOW },
          {
            ...reading,
            id: 'earlier',
            weightKg: 63,
            loggedAt: '2026-09-05T05:30:00.000Z',
          },
          reading,
        ]}
      />,
    );
    expect(renderedText(byId('body-weight-latest'))).toBe('65 kg');
    expect(renderedText(byId('body-target'))).toContain('Objectif 67 kg');
    expect(renderedText(byId('body-target'))).toContain('2 kg d’écart');
    expect(
      root!.root.findAllByProps({ testID: 'body-weight-trend' }),
    ).toHaveLength(0);
    expect(allText()).toContain(progressFr['progress.body.weightNeedTwo']);
    expect(allText()).not.toContain('2026-09-05');
    expect(nodes('TextInput')).toHaveLength(0);
  });

  it('resets the inspected reading when changing periods and handles sparse weeks', async () => {
    await mount(
      <BodyMetricsView
        {...props}
        weightEntries={[
          { ...SAMPLE_WEIGHTS[0]!, diaryDate: '2026-08-20' },
          SAMPLE_WEIGHTS[1]!,
        ]}
      />,
    );
    const chart = () => byId('progress-weight-chart');
    await act(async () =>
      chart().props.onPress({ nativeEvent: { locationX: 0 } }),
    );
    expect(chart().props.accessibilityValue.text).toContain('80,5 kg');
    await pressId('weight-period-7D');
    expect(allText()).toContain(progressFr['progress.body.weightNeedTwo']);
    expect(
      root!.root.findAllByProps({ testID: 'progress-weight-chart' }),
    ).toHaveLength(0);
    await pressId('weight-period-ALL');
    expect(chart().props.accessibilityValue.text).toContain('79,5 kg');
  });

  it('keeps entered inches across calendar selection, saves once in cm and confirms deletion', async () => {
    const onLogMeasurement = vi.fn();
    const onDeleteMeasurement = vi.fn();
    await mount(
      <BodyMetricsView
        {...props}
        locale="en"
        weightEntries={[]}
        measurementSystem="imperial"
        onDeleteMeasurement={onDeleteMeasurement}
        onLogMeasurement={onLogMeasurement}
      />,
    );
    expect(allText()).toContain(progressEn['progress.body.firstWeight']);
    await pressId('body-tab-measurements');
    expect(allText()).toContain('32.3 in');
    await pressId('body-add-' + SAMPLE_TYPES[0]!.id);
    const save = () => findButton(progressEn['progress.body.logMeasurement'])!;
    await typeInto('Value (in)', '-1');
    expect(save().props.disabled).toBe(true);
    await typeInto('Value (in)', '32,5');
    await pressId('measurement-date-calendar');
    expect(byId('calendar-day-2026-09-06').props.disabled).toBe(true);
    expect(byId('calendar-day-2026-09-01').parent!.children).toHaveLength(7);
    await pressId('calendar-day-2026-09-02');
    expect(findInput('Value (in)')!.props.value).toBe('32,5');
    await act(async () => {
      await Promise.all([save().props.onPress(), save().props.onPress()]);
    });
    expect(onLogMeasurement).toHaveBeenCalledOnce();
    expect(onLogMeasurement).toHaveBeenCalledWith({
      measurementTypeId: SAMPLE_TYPES[0]!.id,
      diaryDate: '2026-09-02',
      valueCanonical: 32.5 * 2.54,
    });
    await tap('Waist');
    await tap('Delete measurement entry from 2026-09-05');
    expect(onDeleteMeasurement).not.toHaveBeenCalled();
    await tap(progressEn['progress.common.confirm']);
    expect(onDeleteMeasurement).toHaveBeenCalledWith(
      SAMPLE_MEASUREMENTS[0]!.id,
    );
  });

  it('lets older backdated entries be reached in chronological batches', async () => {
    const entries = Array.from({ length: 31 }, (_, index) => {
      const diaryDate = '2026-08-' + String(index + 1).padStart(2, '0');
      return { ...SAMPLE_WEIGHTS[0]!, id: String(index), diaryDate };
    });
    await mount(
      <BodyMetricsView
        locale="en"
        weightUnit="kg"
        referenceDate="2026-09-05"
        weightEntries={entries}
        measurementTypes={[]}
        measurementEntries={[]}
        onLogWeight={vi.fn()}
        onDeleteWeight={vi.fn()}
        onCreateMeasurementType={vi.fn()}
        onLogMeasurement={vi.fn()}
      />,
    );
    expect(findButton('Delete weight entry from 2026-08-31')).toBeDefined();
    expect(findButton('Delete weight entry from 2026-08-01')).toBeUndefined();
    await tap(progressEn['progress.body.olderWeights']);
    expect(findButton('Delete weight entry from 2026-08-01')).toBeDefined();
    expect(
      findButton(progressEn['progress.body.olderWeights']),
    ).toBeUndefined();
  });

  it('displays weight trend in kg/lb, logs weight converting lb->kg, deletes entries, and creates/logs measurements', async () => {
    const onLogWeight = vi.fn();
    const onDeleteWeight = vi.fn();
    const onCreateMeasurementType = vi.fn();
    const onLogMeasurement = vi.fn();

    await mount(
      <BodyMetricsView
        locale="en"
        weightUnit="lb"
        referenceDate="2026-09-05"
        weightEntries={SAMPLE_WEIGHTS}
        measurementTypes={SAMPLE_TYPES}
        measurementEntries={SAMPLE_MEASUREMENTS}
        onLogWeight={onLogWeight}
        onDeleteWeight={onDeleteWeight}
        onCreateMeasurementType={onCreateMeasurementType}
        onLogMeasurement={onLogMeasurement}
      />,
    );

    const text = allText();
    expect(
      nodes('Text').some(
        (n) =>
          n.props.accessibilityLabel ===
          progressEn['progress.body.movingAvg7d'],
      ),
    ).toBe(true);
    expect(text).toContain(`${Math.round(kgToLb(79.5) * 10) / 10} lb`);
    expect(text).not.toContain('82 cm');
    expect(findInput('Weight (lb)')).toBeUndefined();

    // Log weight in lb -> callback receives canonical kg
    await pressId('body-add-weight');
    await typeInto('Weight (lb)', '176.37');
    await pressId('body-entry-details');
    await typeInto('Body fat % (optional)', '14.8');
    await tap(progressEn['progress.body.logWeight']);
    expect(onLogWeight).toHaveBeenCalledTimes(1);
    const loggedArg = onLogWeight.mock.calls[0]![0];
    expect(loggedArg.diaryDate).toBe('2026-09-05');
    expect(loggedArg.weightKg).toBeCloseTo(80.0, 1);
    expect(loggedArg.bodyFatPercent).toBe(14.8);

    // Date shortcut "Yesterday" logs weight for 2026-09-04
    expect(findInput('Weight (lb)')).toBeUndefined();
    await pressId('body-add-weight');
    const yesterdayBtn = nodes('Pressable').find(
      (n) => n.props.testID === 'weight-date-yesterday',
    );
    expect(yesterdayBtn).toBeDefined();
    await act(async () => {
      await yesterdayBtn!.props.onPress();
    });
    await typeInto('Weight (lb)', '175.0');
    await tap(progressEn['progress.body.logWeight']);
    expect(onLogWeight).toHaveBeenCalledTimes(2);
    expect(onLogWeight.mock.calls[1]![0].diaryDate).toBe('2026-09-04');

    // Two-step delete confirmation for weight entry
    await tap('Delete weight entry from 2026-09-05');
    expect(onDeleteWeight).not.toHaveBeenCalled();
    expect(allText()).toContain(
      tProgress('en', 'progress.body.deleteWeightConfirmPrompt', {
        date: 'Sep 5, 2026',
      }),
    );
    await tap(progressEn['progress.common.cancel']);
    expect(onDeleteWeight).not.toHaveBeenCalled();

    await tap('Delete weight entry from 2026-09-05');
    await tap(progressEn['progress.common.confirm']);
    expect(onDeleteWeight).toHaveBeenCalledWith(SAMPLE_WEIGHTS[1]!.id);

    // Log measurement on selected Waist type
    await pressId('body-tab-measurements');
    expect(allText()).toContain('82 cm');
    await pressId('body-add-' + SAMPLE_TYPES[0]!.id);
    await typeInto('Value (cm)', '81.5');
    await tap(progressEn['progress.body.logMeasurement']);
    expect(onLogMeasurement).toHaveBeenCalledWith({
      measurementTypeId: SAMPLE_TYPES[0]!.id,
      diaryDate: '2026-09-05',
      valueCanonical: 81.5,
    });

    // Create custom measurement type
    await pressId('body-create-type');
    await typeInto(progressEn['progress.body.customTypeName'], 'Forearm');
    await tap(progressEn['progress.body.unit.mm']);
    await tap(progressEn['progress.body.createType']);
    expect(onCreateMeasurementType).toHaveBeenCalledWith({
      label: 'Forearm',
      unit: 'mm',
    });

    // Async weight save rejection shows visible alert without unhandled rejection
    onLogWeight.mockRejectedValueOnce(new Error('WEIGHT_SAVE_FAILED'));
    await pressId('body-tab-weight');
    await pressId('body-add-weight');
    await typeInto('Weight (lb)', '174.0');
    await tap(progressEn['progress.body.logWeight']);
    expect(allText()).toContain(progressEn['progress.body.saveError']);
  });
});

describe('ProgressOverview UI (§107–§109, §111–§112)', () => {
  it('shows streaks inline and opens optional tracking, the weekly digest and reminders on demand', async () => {
    const onPeriodChange = vi.fn();
    const onSaveReminders = vi.fn();

    const overview: ProgressOverviewReport = {
      asOfDate: '2026-09-05',
      latestWeightKg: 79.5,
      weightDelta7dKg: -1.0,
      weightDelta30dKg: -1.0,
      averageCalories7d: 2100,
      averageWaterMl7d: 2200,
      workoutsLast7d: 3,
      workoutsLast30d: 12,
      completedDaysLast7d: 5,
      streaks: {
        asOfDate: '2026-09-05',
        logging: {
          currentDays: 6,
          longestDays: 14,
          lastActiveDate: '2026-09-05',
        },
        training: {
          currentDays: 2,
          longestDays: 2,
          lastActiveDate: '2026-09-05',
        },
        water: { currentDays: 4, longestDays: 9, lastActiveDate: '2026-09-05' },
        completion: {
          currentDays: 3,
          longestDays: 7,
          lastActiveDate: '2026-09-05',
        },
      },
      periodDays: 30,
      periodStartDate: '2026-08-07',
      weightTrend: computeWeightTrend(SAMPLE_WEIGHTS, {
        period: '30D',
        referenceDate: '2026-09-05',
      }),
      measurements: [],
      periodWorkoutsCompleted: 12,
      periodTrainingVolumeKg: 42000,
      averageCaloriesPeriod: 2100,
      averageProteinGPeriod: 162,
      calorieGoal: 2200,
      proteinGoalG: 160,
      calorieAdherencePercent: 95.5,
      proteinAdherencePercent: 101.3,
      averageWaterMlPeriod: 2200,
      averageSteps7d: 1500,
      averageStepsPeriod: 8432,
      waterGoalMl: 2000,
      loggedNutritionDaysPeriod: 24,
    };

    const digest: WeeklyDigestReport = {
      startDate: '2026-08-30',
      endDate: '2026-09-05',
      daysLogged: 6,
      daysCompleted: 5,
      averageCalories: 2100,
      averageProteinG: 162,
      averageCarbsG: 215,
      averageFatG: 65,
      totalWaterMl: 15400,
      averageWaterMl: 2200,
      totalSteps: 58000,
      totalActivityCalories: 1400,
      workoutsCompleted: 3,
      totalVolumeKg: 11200,
      weightStartKg: 80.5,
      weightEndKg: 79.5,
      weightChangeKg: -1.0,
      highlights: [
        { kind: 'WORKOUTS_COMPLETED', value: 3 },
        { kind: 'DAYS_COMPLETED', value: 5 },
      ],
    };

    const insights: FoodGroupInsight[] = [
      {
        category: 'PROTEIN_RICH',
        entryCount: 10,
        totalCalories: 4200,
        calorieSharePercent: 40,
        totalProteinG: 520,
      },
      {
        category: 'FIBER_RICH',
        entryCount: 6,
        totalCalories: 2100,
        calorieSharePercent: 20,
        totalProteinG: 65,
      },
    ];

    const initialReminders: LoggingReminderPrefs = {
      enabled: false,
      breakfastTime: '08:00',
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    };

    const onOpenBody = vi.fn();
    const onOpenWater = vi.fn();
    const onOpenActivity = vi.fn();
    const onOpenPhotos = vi.fn();

    await mount(
      <ProgressOverview
        locale="en"
        weightUnit="kg"
        period="30D"
        onPeriodChange={onPeriodChange}
        onOpenBody={onOpenBody}
        onOpenWater={onOpenWater}
        onOpenActivity={onOpenActivity}
        onOpenPhotos={onOpenPhotos}
        overview={overview}
        weeklyDigest={digest}
        foodGroupInsights={insights}
        reminderPrefs={initialReminders}
        reminderStatus="unavailable"
        onSaveReminders={onSaveReminders}
      />,
    );

    const more = 'More tracking options';
    const removed = [
      progressEn['progress.overview.menu.fasting'],
      progressEn['progress.overview.menu.medication'],
    ];
    expect(
      renderedText(root!.root.findByProps({ testID: 'progress-steps-value' })),
    ).toMatch(/8,432\s*steps\/day/);
    expect(findButton(more)?.props.testID).toBe('progress-more');
    expect(
      root!.root.findAllByProps({ testID: 'progress-tdee-card' }),
    ).toHaveLength(0);
    for (const label of [
      ...removed,
      progressEn['progress.overview.menu.photos'],
      progressEn['progress.digest.title'],
      progressEn['progress.reminders.title'],
    ]) {
      expect(findButton(label)).toBeUndefined();
      expect(allText()).not.toContain(label);
    }
    expect(allText()).not.toContain('Days logged: 6/7');

    expect(findButton('Streaks')).toBeUndefined();
    expect(
      renderedText(
        root!.root.findByProps({ testID: 'progress-streak-logging-current' }),
      ),
    ).toBe('6 days in a row');
    expect(
      renderedText(
        root!.root.findByProps({ testID: 'progress-streak-logging-best' }),
      ),
    ).toBe('14 days');
    expect(
      renderedText(
        root!.root.findByProps({ testID: 'progress-streak-training-current' }),
      ),
    ).toBe('2 active days');
    expect(
      root!.root.findAllByProps({ testID: 'progress-streak-training-best' }),
    ).toHaveLength(0);
    expect(
      root!.root.findByProps({
        accessibilityLabel: 'Food logging, 6 days in a row, Best 14 days',
      }),
    ).toBeDefined();

    await tap('Body measurements');
    expect(onOpenBody).toHaveBeenCalledTimes(1);
    await tap('Hydration');
    expect(onOpenWater).toHaveBeenCalledTimes(1);
    await tap(progressEn['progress.overview.menu.activity']);
    expect(onOpenActivity).toHaveBeenCalledTimes(1);
    const openSheets = () => nodes('Modal').filter((m) => m.props.visible);
    await tap(more);
    expect(openSheets()).toHaveLength(1);
    for (const label of removed) {
      expect(findButton(label)).toBeUndefined();
      expect(allText()).not.toContain(label);
    }
    await tap(progressEn['progress.overview.menu.photos']);
    expect(onOpenPhotos).toHaveBeenCalledTimes(1);
    expect(openSheets()).toHaveLength(0);
    await tap(more);
    await tap(progressEn['progress.digest.title']);
    expect(openSheets()).toHaveLength(1);
    expect(findButton(progressEn['progress.reminders.title'])).toBeUndefined();
    expect(allText()).toContain('Days logged: 6/7');
    expect(allText()).toContain('Protein-rich');
    expect(allText()).toContain('40%');
    const closeSheet = () =>
      act(async () => {
        nodes('Pressable')
          .find((n) => n.props.testID === 'sheet-close')!
          .props.onPress();
      });
    await closeSheet();

    // Switch period to 7D
    await tap('7D');
    expect(onPeriodChange).toHaveBeenCalledWith('7D');

    await tap(more);
    await tap(progressEn['progress.reminders.title']);
    expect(openSheets()).toHaveLength(1);
    expect(findButton(progressEn['progress.digest.title'])).toBeUndefined();
    expect(allText()).toContain(
      progressEn['progress.reminders.status.unavailable'],
    );
    // Enable reminders, try invalid time first, then valid time
    await tap(progressEn['progress.reminders.enable']);
    await typeInto(progressEn['progress.reminders.lunch'], '25:99');
    await tap(progressEn['progress.reminders.save']);
    expect(allText()).toContain(progressEn['progress.reminders.invalidTime']);
    expect(onSaveReminders).not.toHaveBeenCalled();

    await typeInto(progressEn['progress.reminders.lunch'], '12:30');
    await tap(progressEn['progress.reminders.save']);
    expect(onSaveReminders).toHaveBeenCalledWith({
      enabled: true,
      breakfastTime: '08:00',
      lunchTime: '12:30',
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
    });
    // Sheet closes and confirmation notice is displayed
    expect(findButton(progressEn['progress.reminders.save'])).toBeUndefined();
    expect(allText()).toContain(progressEn['progress.reminders.saved']);

    const updateSummary = async (report: ProgressOverviewReport) => {
      await act(async () =>
        root!.update(
          <ProgressHighlights overview={report} locale="fr" unit="kg" />,
        ),
      );
      return renderedText(
        root!.root.findByProps({ testID: 'progress-steps-value' }),
      );
    };
    const withoutSteps = { ...overview };
    delete withoutSteps.averageStepsPeriod;
    expect(await updateSummary(withoutSteps)).toBe('—');
    expect(await updateSummary({ ...overview, averageStepsPeriod: 0 })).toMatch(
      /^0\s*pas\/j$/,
    );
    await updateSummary({
      ...overview,
      streaks: {
        ...overview.streaks,
        logging: {
          currentDays: 2,
          longestDays: 2,
          lastActiveDate: overview.asOfDate,
        },
        water: { currentDays: 0, longestDays: 1, lastActiveDate: '2026-09-01' },
        completion: {
          currentDays: 1,
          longestDays: 3,
          lastActiveDate: overview.asOfDate,
        },
      },
    });
    expect(allText()).toContain('2 jours de suite');
    expect(allText()).toContain('1er jour');
    expect(allText()).toContain('2 jours actifs');
    expect(
      root!.root.findByProps({
        accessibilityLabel: 'Journal alimentaire, 2 jours de suite, Record',
      }),
    ).toBeDefined();
    expect(
      root!.root.findByProps({
        accessibilityLabel:
          'Objectif d’eau atteint, Aucune série en cours, Record 1 jour',
      }),
    ).toBeDefined();
  });
});

describe('CompleteDayModal UI (§110)', () => {
  it('shows neutral low-intake note under 800 kcal without blocking completion, and allows reopening completed days', async () => {
    const onComplete = vi.fn();
    const onReopen = vi.fn();
    const onClose = vi.fn();

    // Hidden when visible=false
    await mount(
      <CompleteDayModal
        visible={false}
        locale="en"
        diaryDate="2026-09-05"
        totalCalories={500}
        onComplete={onComplete}
        onClose={onClose}
      />,
    );
    expect(allText()).toBe('');

    // Visible with < 800 kcal -> neutral completeness note shown, completion still enabled
    await mount(
      <CompleteDayModal
        visible
        locale="en"
        diaryDate="2026-09-05"
        totalCalories={600}
        goalCalories={2200}
        onComplete={onComplete}
        onClose={onClose}
      />,
    );
    expect(allText()).toContain(
      progressEn['progress.completeDay.lowIntakeNotice'],
    );
    expect(allText()).toContain('Recorded energy: 600 / 2200 kcal');

    await typeInto(
      progressEn['progress.common.noteOptional'],
      'Fasted morning',
    );
    await tap(progressEn['progress.completeDay.confirmButton']);
    expect(onComplete).toHaveBeenCalledWith({
      diaryDate: '2026-09-05',
      totalCalories: 600,
      goalCalories: 2200,
      note: 'Fasted morning',
    });

    // Already completed day -> shows badge & Reopen Day button
    const completed: DailyCompletion = {
      id: '00000000-0000-4000-8000-000000000401',
      ownerId: OWNER_ID,
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
      diaryDate: '2026-09-05',
      completedAt: NOW,
      totalCalories: 2150,
      goalCalories: 2200,
      status: 'COMPLETED',
      deletedAt: null,
    };

    await mount(
      <CompleteDayModal
        visible
        locale="en"
        diaryDate="2026-09-05"
        totalCalories={2150}
        goalCalories={2200}
        existingCompletion={completed}
        onComplete={onComplete}
        onReopen={onReopen}
        onClose={onClose}
      />,
    );
    expect(allText()).toContain(
      progressEn['progress.completeDay.completedBadge'],
    );
    expect(allText()).not.toContain(
      progressEn['progress.completeDay.lowIntakeNotice'],
    );
    await tap(progressEn['progress.completeDay.reopenButton']);
    expect(onReopen).toHaveBeenCalledWith('2026-09-05');
  });
});

describe('WeightChart 7-day moving average & ProgressOverview reminder presets', () => {
  it('plots the last reading per day, keeps earlier values in the statistics and selects dates by touch', async () => {
    const data = [
      ['11', '08', 85],
      ['12', '09', 86.9],
      ['12', '18', 86],
    ] as const;
    const entries = data.map(([day, hour, weightKg], i) => ({
      ...SAMPLE_WEIGHTS[0]!,
      id: String(i),
      diaryDate: '2026-09-' + day,
      weightKg,
      loggedAt: `2026-09-${day}T${hour}:00:00.000Z`,
    }));
    const trend = computeWeightTrend(entries);
    expect(trend.maxKg).toBe(86.9);
    const series = computeMovingAverage7dSeries([...trend.points].reverse());
    expect(series.map((p) => p.weightKg)).toEqual([85, 86]);
    expect(series[1]!.movingAverage7dKg).toBeCloseTo(85.725, 3);
    const onSelect = vi.fn();
    await mount(
      <WeightChart
        points={trend.points}
        unit="kg"
        locale="fr"
        onSelect={onSelect}
      />,
    );
    const plot = root!.root.findByProps({ testID: 'progress-weight-chart' });
    await act(async () => {
      plot.props.onPress({ nativeEvent: { locationX: 10 } });
      plot.props.onPress({ nativeEvent: { locationX: 310 } });
    });
    expect(onSelect.mock.calls).toEqual([['2026-09-11'], [null]]);
    await mount(
      <WeightChart
        points={trend.points.slice(1)}
        unit="kg"
        locale="fr"
        onSelect={onSelect}
      />,
    );
    expect(
      root!.root.findAllByProps({ testID: 'progress-weight-chart' }),
    ).toHaveLength(0);
  });

  it('keeps the rolling average at the left edge of the chart when shortening the period', () => {
    const trend = computeWeightTrend(SAMPLE_WEIGHTS, {
      period: '7D',
      referenceDate: '2026-09-10',
    });
    expect(trend.points).toHaveLength(1);
    expect(
      computeMovingAverage7dSeries(trend.points)[0]?.movingAverage7dKg,
    ).toBe(80);
  });

  it('overlays a dashed 7-day moving average curve from sorted weigh-ins with discreet legend', async () => {
    const unsortedTrend = [
      ...computeWeightTrend(SAMPLE_WEIGHTS, { period: '30D' }).points,
    ].reverse();

    const series = computeMovingAverage7dSeries(unsortedTrend);
    expect(series.map((p) => p.diaryDate)).toEqual([
      '2026-09-01',
      '2026-09-05',
    ]);
    expect(series[0]!.movingAverage7dKg).toBeCloseTo(80.5, 2);
    expect(series[1]!.movingAverage7dKg).toBeCloseTo(80.0, 2);

    await mount(<WeightChart points={unsortedTrend} unit="kg" locale="fr" />);

    expect(allText()).toContain('Poids · Tendance 7 j');
    const trendPath = root!.root.find(
      (n) => n.props.testID === 'weight-chart-trend-7d',
    );
    expect(trendPath.props.strokeDasharray).toBeTruthy();
    expect(trendPath.props.d).toContain('M');
    expect(trendPath.props.d).toContain('L');

    await mount(<WeightChart points={unsortedTrend} unit="lb" locale="en" />);
    expect(allText()).toContain('Weight · 7d trend');
  });

  it('offers quick >= 44pt time shortcuts inside the reminders Sheet', async () => {
    const onSaveReminders = vi.fn();
    const trend = computeWeightTrend(SAMPLE_WEIGHTS, { period: '30D' });
    const overview: ProgressOverviewReport = {
      asOfDate: '2026-09-05',
      latestWeightKg: 79.5,
      workoutsLast7d: 0,
      workoutsLast30d: 0,
      completedDaysLast7d: 0,
      periodDays: 30,
      periodStartDate: '2026-08-07',
      weightTrend: trend,
      measurements: [],
      periodWorkoutsCompleted: 0,
      periodTrainingVolumeKg: 0,
      waterGoalMl: 2000,
      loggedNutritionDaysPeriod: 0,
      streaks: {
        asOfDate: '2026-09-05',
        logging: { currentDays: 0, longestDays: 0, lastActiveDate: null },
        training: { currentDays: 0, longestDays: 0, lastActiveDate: null },
        water: { currentDays: 0, longestDays: 0, lastActiveDate: null },
        completion: { currentDays: 0, longestDays: 0, lastActiveDate: null },
      },
    };
    const digest: WeeklyDigestReport = {
      startDate: '2026-08-30',
      endDate: '2026-09-05',
      daysLogged: 0,
      daysCompleted: 0,
      workoutsCompleted: 0,
      totalVolumeKg: 0,
      totalWaterMl: 0,
      totalSteps: 0,
      totalActivityCalories: 0,
      highlights: [],
    };
    const prefs: LoggingReminderPrefs = { enabled: true };

    await mount(
      <ProgressOverview
        locale="fr"
        overview={overview}
        weeklyDigest={digest}
        foodGroupInsights={[]}
        reminderPrefs={prefs}
        onSaveReminders={onSaveReminders}
      />,
    );

    expect(findButton('Régularité')).toBeUndefined();
    expect(allText()).not.toContain('Régularité');
    expect(allText()).not.toContain(progressFr['progress.streaks.logging']);
    expect(findButton(progressFr['progress.reminders.title'])).toBeUndefined();
    await tap('Plus de suivis');
    expect(
      findButton(progressFr['progress.overview.menu.fasting']),
    ).toBeUndefined();
    expect(
      findButton(progressFr['progress.overview.menu.photos']),
    ).toBeUndefined();
    expect(
      findButton(progressFr['progress.overview.menu.medication']),
    ).toBeUndefined();
    expect(findButton(progressFr['progress.digest.title'])).toBeDefined();
    await tap(progressFr['progress.reminders.title']);

    const breakfastPreset = nodes('Pressable').find(
      (n) => n.props.testID === 'reminder-breakfast-08:00',
    );
    expect(breakfastPreset).toBeDefined();
    expect(breakfastPreset!.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 44 })]),
    );
    await act(async () => {
      await breakfastPreset!.props.onPress();
    });

    const quietPreset = nodes('Pressable').find(
      (n) => n.props.testID === 'reminder-quiet-22-07',
    );
    expect(quietPreset).toBeDefined();
    await act(async () => {
      await quietPreset!.props.onPress();
    });

    await tap(progressFr['progress.reminders.save']);
    expect(onSaveReminders).toHaveBeenCalledWith(
      expect.objectContaining({
        enabled: true,
        breakfastTime: '08:00',
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      }),
    );
  });
});

describe('Weekly rest-day-aware training streaks & vacation freeze (P1-14, P3-12)', () => {
  it('maintains 13-week / 50-session training consistency across rest days without resetting to 0', async () => {
    // 50 workouts over 13 consecutive Mon–Sun weeks (12 full weeks × 4 sessions + 2 sessions in week 13)
    // Starting Monday 2025-11-17 (Mon, Tue, Thu, Fri each week; Wed/Sat/Sun are rest days)
    const dates: string[] = [];
    const offsets = [0, 1, 3, 4]; // Mon, Tue, Thu, Fri
    for (let week = 0; week < 13; week += 1) {
      for (const offset of offsets) {
        if (dates.length >= 50) break;
        dates.push(shiftDiaryDate('2025-11-17', week * 7 + offset));
      }
    }
    expect(dates).toHaveLength(50);

    // Evaluate on Wednesday of week 13 (rest day) and Sunday of week 13 (2+ days after last session)
    const restWednesday = shiftDiaryDate('2025-11-17', 12 * 7 + 2);
    const restSunday = shiftDiaryDate('2025-11-17', 12 * 7 + 6);

    const wedResult = computeWeeklyTrainingStreak(dates, restWednesday, {
      weeklyTarget: 4,
    });
    expect(wedResult.currentWeeks).toBe(13);
    expect(wedResult.longestWeeks).toBe(13);
    expect(wedResult.currentTrainingDays).toBe(50);
    expect(wedResult.longestTrainingDays).toBe(50);
    expect(wedResult.isRestOrFrozenDay).toBe(true);
    expect(wedResult.workoutsThisWeek).toBe(2);

    const sunResult = computeWeeklyTrainingStreak(dates, restSunday, {
      weeklyTarget: 4,
    });
    expect(sunResult.currentWeeks).toBe(13);
    expect(sunResult.currentTrainingDays).toBe(50);
    expect(sunResult.isRestOrFrozenDay).toBe(true);

    // End-to-end via SQLite computeUserStreaks
    const sys = await setup();
    try {
      await sys.authSync.completeOnboarding({
        displayName: 'Mehdi',
        weeklySessions: 4,
      });
      for (let i = 0; i < dates.length; i += 1) {
        sys.clock.value = `${dates[i]}T12:00:00.000Z`;
        const w = await sys.training.start(`Séance ${i + 1}`);
        await sys.training.finish(w.id);
      }
      const streaks = await computeUserStreaks(
        sys.repo,
        sys.ownerId,
        restSunday,
      );
      expect(streaks.training.currentDays).toBe(50);
      expect(streaks.training.longestDays).toBe(50);
      expect(streaks.trainingWeekly.currentWeeks).toBe(13);
      expect(streaks.trainingWeekly.weeklyTarget).toBe(4);
      expect(streaks.trainingWeekly.isRestOrFrozenDay).toBe(true);
    } finally {
      sys.close();
    }
  });

  it('bridges vacation weeks and rest-day freezes without resetting the streak', async () => {
    // Weeks 1..4 active, Week 5 completely off (vacation), Week 6 active
    const dates = [
      '2026-01-05',
      '2026-01-08',
      '2026-01-12',
      '2026-01-15',
      '2026-01-19',
      '2026-01-22',
      '2026-01-26',
      '2026-01-29',
      // Week 5 (2026-02-02 .. 2026-02-08) skipped on vacation
      '2026-02-09',
      '2026-02-12',
    ];

    // Without freeze: gap in week 5 resets streak to 1 week
    const withoutFreeze = computeWeeklyTrainingStreak(dates, '2026-02-14');
    expect(withoutFreeze.currentWeeks).toBe(1);
    expect(withoutFreeze.longestWeeks).toBe(4);

    // With vacation freeze covering week 5: streak is preserved across week 5 -> 5 active weeks
    const withVacation = computeWeeklyTrainingStreak(dates, '2026-02-14', {
      freeze: {
        vacationStart: '2026-02-02',
        vacationEnd: '2026-02-08',
      },
    });
    expect(withVacation.currentWeeks).toBe(5);
    expect(withVacation.currentTrainingDays).toBe(10);

    // While currently inside the vacation window, streak remains alive and isFreezeActive is true
    const duringVacation = computeWeeklyTrainingStreak(dates, '2026-02-05', {
      freeze: {
        vacationStart: '2026-02-02',
        vacationEnd: '2026-02-08',
      },
    });
    expect(duringVacation.currentWeeks).toBe(4);
    expect(duringVacation.isFreezeActive).toBe(true);
    expect(duringVacation.isRestOrFrozenDay).toBe(true);

    // Persists freeze configuration in local_settings (never sync_queue)
    const sys = await setup();
    try {
      await saveTrainingStreakFreeze(sys.db, sys.ownerId, {
        vacationStart: '2026-02-02',
        vacationEnd: '2026-02-08',
        frozenDates: ['2026-02-14'],
      });
      const loaded = await getTrainingStreakFreeze(sys.db, sys.ownerId);
      expect(loaded.vacationStart).toBe('2026-02-02');
      expect(loaded.vacationEnd).toBe('2026-02-08');
      expect(loaded.frozenDates).toEqual(['2026-02-14']);
    } finally {
      sys.close();
    }
  });
});

describe('Measurement SVG evolution chart (P3-08)', () => {
  it('renders a compact SVG evolution chart with clear 30d/90d delta for selected body measurements', async () => {
    const types: MeasurementType[] = [
      {
        id: '00000000-0000-4000-8000-000000000901',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        key: 'waist',
        label: 'Tour de taille',
        unit: 'cm',
        isDefault: true,
        position: 0,
        archived: false,
        deletedAt: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000902',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        key: 'hips',
        label: 'Hanches',
        unit: 'cm',
        isDefault: true,
        position: 1,
        archived: false,
        deletedAt: null,
      },
    ];

    const entries: MeasurementEntry[] = [
      {
        id: '00000000-0000-4000-8000-000000000911',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        measurementTypeId: types[0]!.id,
        diaryDate: '2026-06-15',
        valueCanonical: 86.0,
        unit: 'cm',
        loggedAt: '2026-06-15T08:00:00.000Z',
        deletedAt: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000912',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        measurementTypeId: types[0]!.id,
        diaryDate: '2026-08-10',
        valueCanonical: 84.0,
        unit: 'cm',
        loggedAt: '2026-08-10T08:00:00.000Z',
        deletedAt: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000913',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        measurementTypeId: types[0]!.id,
        diaryDate: '2026-09-05',
        valueCanonical: 82.5,
        unit: 'cm',
        loggedAt: '2026-09-05T08:00:00.000Z',
        deletedAt: null,
      },
      {
        id: '00000000-0000-4000-8000-000000000921',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        measurementTypeId: types[1]!.id,
        diaryDate: '2026-09-05',
        valueCanonical: 98.0,
        unit: 'cm',
        loggedAt: '2026-09-05T08:00:00.000Z',
        deletedAt: null,
      },
    ];

    const body = (isFocused: boolean) => (
      <BodyMetricsView
        isFocused={isFocused}
        locale="fr"
        weightUnit="kg"
        referenceDate="2026-09-05"
        weightEntries={[]}
        measurementTypes={types}
        measurementEntries={entries}
        onLogWeight={vi.fn()}
        onDeleteWeight={vi.fn()}
        onCreateMeasurementType={vi.fn()}
        onLogMeasurement={vi.fn()}
      />
    );
    await mount(body(true));

    // Default 90D period shows Month 1 -> Month 3 delta: 86.0 -> 82.5 = −3,5 cm sur 90 j
    await pressId('body-tab-measurements');
    expect(findButton(types[0]!.label)?.props.accessibilityState.expanded).toBe(
      false,
    );
    await tap(types[0]!.label);
    expect(
      root!.root.findByProps({ testID: 'measurement-chart-svg' }),
    ).toBeDefined();
    const line = root!.root.findByProps({ testID: 'measurement-chart-line' });
    expect(line.props.d).toContain('M');
    expect(line.props.d).toContain('L');
    expect(
      renderedText(
        root!.root.findByProps({ testID: 'measurement-chart-latest' }),
      ),
    ).toBe('82,5 cm');
    expect(
      renderedText(
        root!.root.findByProps({ testID: 'measurement-chart-delta' }),
      ),
    ).toBe('−3,5 cm sur 90 j');

    // Switch chart period to 30D -> 84.0 (Aug 10) -> 82.5 (Sep 5) = −1,5 cm sur 30 j
    const period30Btn = root!.root.findByProps({
      testID: 'measurement-period-30D',
    });
    await act(async () => {
      period30Btn.props.onPress();
    });
    expect(
      renderedText(
        root!.root.findByProps({ testID: 'measurement-chart-delta' }),
      ),
    ).toBe('−1,5 cm sur 30 j');

    // Switch to Hips (only 1 entry) -> shows latest value + hint to add at least 2 entries
    await tap('Hanches');
    expect(
      renderedText(
        root!.root.findByProps({ testID: 'measurement-chart-latest' }),
      ),
    ).toBe('98 cm');
    expect(
      root!.root.findAllByProps({ testID: 'measurement-chart-svg' }),
    ).toHaveLength(0);
    expect(allText()).toContain(progressFr['progress.body.chart.needTwo']);
    await act(async () => root!.update(body(false)));
    await act(async () => root!.update(body(true)));
    expect(findButton('Hanches')?.props.accessibilityState.expanded).toBe(
      false,
    );
    expect(allText()).not.toContain(progressFr['progress.body.chart.needTwo']);
  });
});
