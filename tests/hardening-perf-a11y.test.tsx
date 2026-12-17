import { renderedText } from './helpers/renderedText';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import React from 'react';
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { migrate } from '../src/database/migrations';
import {
  fluidOzToMl,
  litersToMl,
  mlToFluidOz,
  mlToLiters,
  unitAmountToMl,
} from '../src/features/health/water';
import {
  calendarDays,
  periodRange,
  shiftPeriod,
} from '../src/features/history/dates';
import { nutrientTotals } from '../src/features/nutrition/calculations';
import {
  assertValidDiaryDate,
  enumerateDateRange,
  getMonthCalendarDates,
  getWeekDates,
  shiftDiaryDate,
} from '../src/features/nutrition/diaryOperations';
import { DiaryView } from '../src/features/nutrition/DiaryView';
import {
  getDayOfWeekFromDate,
  macrosFromPercentages,
  percentagesFromMacros,
} from '../src/features/nutrition/goals';
import { GoalSettings } from '../src/features/nutrition/GoalSettings';
import {
  buildFoodSnapshot,
  computeServingNutrients,
  convertMassUnit,
  convertNutrientAmount,
  kcalToKj,
  kjToKcal,
  saltGToSodiumMg,
  sodiumMgToSaltG,
} from '../src/features/nutrition/nutrients';
import { PrivacyCenterView } from '../src/features/privacy/PrivacyCenterView';
import {
  cmToInches,
  inchesToCm,
  kgToLb,
  lbToKg,
} from '../src/features/progress/body';
import { computeStreakFromDates } from '../src/features/progress/overview';
import { buildTodayDashboardSummary } from '../src/features/today/model';
import { TodayDashboard } from '../src/features/today/TodayDashboard';
import { nutritionCoreFr } from '../src/i18n/nutritionCore';
import { nutritionGoalsEn } from '../src/i18n/nutritionGoals';
import {
  listDailyAggregates,
  rebuildAllDailyAggregates,
} from '../src/services/dailyAggregates';
import {
  isAbortError,
  SqliteGlobalSearchProvider,
} from '../src/services/globalSearch';
import { recomputeTrainingAggregates } from '../src/services/trainingAggregates';
import type { ConsentRecord } from '../src/types/ecosystemPlatform';
import type {
  DailyAggregatePayload,
  StreakSummary,
} from '../src/types/healthProgress';
import type {
  CanonicalFoodItem,
  DiaryEntry,
  MealSlot,
} from '../src/types/nutrition';
import type { ComputedDailyGoal } from '../src/types/nutritionAdvanced';
import {
  canonicalFoodInput,
  exerciseInput,
  groceryItemInput,
  groceryListInput,
  mealPlanDayInput,
  mealPlanInput,
  mealPlanMealInput,
  pantryItemInput,
  setup,
} from './helpers/database';

vi.mock('react-native', () => ({
  Modal: 'Modal',
  Platform: { OS: 'android' },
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

const OWNER_ID = '00000000-0000-4000-8000-000000000001';
const NOW = '2026-09-15T12:00:00.000Z';

function extractText(node: ReactTestInstance): string {
  return node
    .findAll((n) => String(n.type) === 'Text')
    .map(renderedText)
    .join(' ')
    .trim();
}

function assertInteractiveControlsAccessible(
  renderer: ReactTestRenderer,
  screenName: string,
) {
  const pressables = renderer.root.findAll(
    (n) =>
      String(n.type) === 'Pressable' &&
      !(
        n.props.accessible === false &&
        n.props.importantForAccessibility === 'no'
      ),
  );
  const inputs = renderer.root.findAll((n) => String(n.type) === 'TextInput');

  expect(
    pressables.length,
    `${screenName}: expected interactive Pressable controls`,
  ).toBeGreaterThan(0);

  let explicitLabeledCount = 0;
  for (const btn of pressables) {
    const a11yLabel =
      typeof btn.props.accessibilityLabel === 'string'
        ? btn.props.accessibilityLabel.trim()
        : '';
    const testID =
      typeof btn.props.testID === 'string' ? btn.props.testID.trim() : '';
    const innerText = extractText(btn);

    if (a11yLabel.length > 0) {
      explicitLabeledCount += 1;
    }

    expect(
      a11yLabel.length > 0 || testID.length > 0 || innerText.length > 0,
      `${screenName}: Pressable missing accessible label, testID, and text`,
    ).toBe(true);
  }

  expect(
    explicitLabeledCount,
    `${screenName}: expected Pressables with explicit accessibilityLabel`,
  ).toBeGreaterThan(0);

  for (const input of inputs) {
    const a11yLabel =
      typeof input.props.accessibilityLabel === 'string'
        ? input.props.accessibilityLabel.trim()
        : '';
    const placeholder =
      typeof input.props.placeholder === 'string'
        ? input.props.placeholder.trim()
        : '';
    expect(
      a11yLabel.length > 0 || placeholder.length > 0,
      `${screenName}: TextInput missing accessibilityLabel and placeholder`,
    ).toBe(true);
  }

  return { pressables, inputs };
}

// ============================================================================
// §193 Performance, Pagination Caps & Responsive Aggregates / Search
// ============================================================================

describe('§193 Performance, pagination caps, aggregate rebuilds & global search', () => {
  it('seeds 120 workouts, 200 diary entries, and 50 exercises in SQLite v18 and enforces pagination caps and responsive rebuilds/search', async () => {
    const s = await setup();
    try {
      // Confirm SQLite v21 migration and §175 composite indexes exist
      const migrations = await s.db.all<{ version: number }>(
        'SELECT version FROM schema_migrations ORDER BY version ASC',
      );
      expect(migrations[migrations.length - 1]?.version).toBe(21);

      const indexes = await s.db.all<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'index'",
      );
      const indexNames = new Set(indexes.map((row) => row.name));
      expect(indexNames.has('idx_food_diary_entries_owner_updated')).toBe(true);
      expect(indexNames.has('idx_workouts_owner_updated')).toBe(true);
      expect(indexNames.has('idx_activity_entries_owner_date_source')).toBe(
        true,
      );

      // 1. Seed 50 exercises + 25 custom user foods inside fast transactions
      const exerciseIds: string[] = [];
      await s.db.transaction(async (tx) => {
        for (let i = 0; i < 50; i += 1) {
          const ex = await s.repo.save(
            'exercises',
            {
              ...s.repo.base(),
              ...exerciseInput,
              name: `Perf Exercise ${String(i + 1).padStart(2, '0')}`,
              primaryMuscle: i % 2 === 0 ? 'chest' : 'back',
              secondaryMuscles: ['triceps'],
              equipment: i % 3 === 0 ? 'barbell' : 'dumbbell',
              trackingType: 'WEIGHT_REPS',
            },
            tx,
          );
          exerciseIds.push(ex.id);
        }

        for (let i = 0; i < 25; i += 1) {
          await s.repo.save(
            'user_foods',
            {
              ...s.repo.base(),
              provider: 'CUSTOM',
              name: `Perf Custom Food ${String(i + 1).padStart(2, '0')}`,
              baseQuantity: 100,
              baseUnit: 'g',
              nutrients: {
                energy_kcal: { value: 200 + i, unit: 'kcal' },
                protein: { value: 20, unit: 'g' },
                carbohydrates: { value: 20, unit: 'g' },
                fat: { value: 5, unit: 'g' },
              },
              servings: [
                {
                  id: 'serving-100g',
                  label: '100 g',
                  unit: 'g',
                  amount: 100,
                  gramWeight: 100,
                  isDefault: true,
                },
              ],
              qualityScore: 70,
              qualityLabel: 'PERSONAL',
              visibility: 'PRIVATE',
              deletedAt: null,
            },
            tx,
          );
        }
      });

      // 2. Seed 120 finished workouts (each with 1 exercise + 2 completed working sets)
      await s.db.transaction(async (tx) => {
        for (let i = 0; i < 120; i += 1) {
          const day = shiftDiaryDate('2026-05-01', i);
          const startedAt = `${day}T09:00:00.000Z`;
          const finishedAt = `${day}T09:45:00.000Z`;
          s.clock.value = finishedAt;

          const workout = await s.repo.save(
            'workouts',
            {
              ...s.repo.base(),
              title: `Perf Workout ${String(i + 1).padStart(3, '0')}`,
              notes: '',
              startedAt,
              finishedAt,
              status: 'FINISHED',
              privacy: 'PRIVATE',
              routineId: null,
              restEndsAt: null,
            },
            tx,
          );
          const we = await s.repo.save(
            'workout_exercises',
            {
              ...s.repo.base(),
              workoutId: workout.id,
              exerciseId: exerciseIds[i % exerciseIds.length]!,
              position: 0,
              notes: '',
              supersetGroupId: null,
              restSeconds: 90,
            },
            tx,
          );
          for (let sIdx = 0; sIdx < 2; sIdx += 1) {
            await s.repo.save(
              'workout_sets',
              {
                ...s.repo.base(),
                workoutExerciseId: we.id,
                position: sIdx,
                type: 'NORMAL',
                weightKg: 80 + (i % 20),
                reps: 8,
                rpe: 8,
                rir: 2,
                durationSeconds: null,
                distanceMeters: null,
                completedAt: finishedAt,
                deletedAt: null,
              },
              tx,
            );
          }
        }
      });

      // 3. Seed 200 diary entries across 40 days (5 entries/day, 300 kcal each = 1500 kcal/day)
      const mealSlot = await s.nutritionCore.ensureDefaultMealSlots();
      const breakfastSlot = mealSlot[0]!;
      await s.db.transaction(async (tx) => {
        for (let i = 0; i < 200; i += 1) {
          const dayOffset = Math.floor(i / 5);
          const diaryDate = shiftDiaryDate('2026-07-01', dayOffset);
          const loggedAt = `${diaryDate}T${String(8 + (i % 5) * 2).padStart(2, '0')}:00:00.000Z`;
          s.clock.value = loggedAt;

          const nutrients = {
            energy_kcal: { value: 300, unit: 'kcal' as const },
            protein: { value: 25, unit: 'g' as const },
            carbohydrates: { value: 30, unit: 'g' as const },
            fat: { value: 8, unit: 'g' as const },
          };
          await s.repo.save(
            'food_diary_entries',
            {
              ...s.repo.base(),
              diaryDate,
              meal: breakfastSlot.label,
              mealSlotId: breakfastSlot.id,
              name: `Perf Meal Item ${String(i + 1).padStart(3, '0')}`,
              grams: 150,
              source: 'QUICK_ADD',
              foodId: null,
              nutrients,
              loggedAt,
              deletedAt: null,
              servingId: null,
              servings: 1,
              servingDescription: '150 g',
              note: null,
              foodProvider: null,
              foodExternalId: null,
              foodQualityLabel: null,
              foodBarcode: null,
              foodBrand: null,
              foodSnapshot: {
                name: `Perf Meal Item ${String(i + 1).padStart(3, '0')}`,
                calories: 300,
                protein: 25,
                carbs: 30,
                fat: 8,
                nutrients,
              },
            },
            tx,
          );
        }
      });

      // Verify seeded cardinalities
      const counts = await Promise.all([
        s.db.first<{ cnt: number }>(
          'SELECT COUNT(*) AS cnt FROM workouts WHERE owner_id = ?',
          [s.ownerId],
        ),
        s.db.first<{ cnt: number }>(
          'SELECT COUNT(*) AS cnt FROM food_diary_entries WHERE owner_id = ?',
          [s.ownerId],
        ),
        s.db.first<{ cnt: number }>(
          'SELECT COUNT(*) AS cnt FROM exercises WHERE owner_id = ?',
          [s.ownerId],
        ),
      ]);
      expect(counts[0]?.cnt).toBe(120);
      expect(counts[1]?.cnt).toBe(200);
      expect(counts[2]?.cnt).toBe(50);

      // 4. Paginated queries cap returned page sizes cleanly
      const seenWorkoutIds = new Set<string>();
      let lastUpdatedAt = '';
      let lastId = '';
      let pages = 0;
      for (;;) {
        const page = await s.db.all<{ id: string; updated_at: string }>(
          `SELECT id, updated_at FROM workouts
           WHERE owner_id = ?
             AND (updated_at > ? OR (updated_at = ? AND id > ?))
           ORDER BY updated_at ASC, id ASC
           LIMIT 25`,
          [s.ownerId, lastUpdatedAt, lastUpdatedAt, lastId],
        );
        expect(page.length).toBeLessThanOrEqual(25);
        if (page.length === 0) break;
        pages += 1;
        for (const row of page) {
          expect(seenWorkoutIds.has(row.id)).toBe(false);
          seenWorkoutIds.add(row.id);
        }
        const tail = page[page.length - 1]!;
        lastUpdatedAt = tail.updated_at;
        lastId = tail.id;
      }
      expect(seenWorkoutIds.size).toBe(120);
      expect(pages).toBe(5);

      // Food catalog paginated search cap
      const foodPage1 = await s.nutritionCore.catalog.searchFoods({
        query: 'Perf Custom Food',
        limit: 10,
        offset: 0,
        includeRemote: false,
      });
      const foodPage2 = await s.nutritionCore.catalog.searchFoods({
        query: 'Perf Custom Food',
        limit: 10,
        offset: 10,
        includeRemote: false,
      });
      expect(foodPage1.items).toHaveLength(10);
      expect(foodPage1.total).toBe(25);
      expect(foodPage1.hasMore).toBe(true);
      expect(foodPage2.items).toHaveLength(10);
      expect(foodPage2.hasMore).toBe(true);
      const page1Keys = new Set(foodPage1.items.map((item) => item.foodKey));
      for (const item of foodPage2.items) {
        expect(page1Keys.has(item.foodKey)).toBe(false);
      }

      // 5. Daily & Training aggregate rebuilds stay fast and exact
      const tDailyStart = performance.now();
      const rebuiltDaily = await rebuildAllDailyAggregates(
        s.db,
        s.repo,
        s.ownerId,
      );
      const dailyMs = performance.now() - tDailyStart;
      expect(dailyMs).toBeLessThan(10_000);
      expect(rebuiltDaily.length).toBeGreaterThanOrEqual(40);

      const nutritionRange = await listDailyAggregates(
        s.db,
        s.repo,
        s.ownerId,
        '2026-07-01',
        '2026-08-09',
      );
      expect(nutritionRange).toHaveLength(40);
      expect(nutritionRange[0]?.calories).toBe(1500);
      expect(nutritionRange[0]?.entryCount).toBe(5);

      const tTrainingStart = performance.now();
      const rebuiltTraining = await recomputeTrainingAggregates(
        s.db,
        s.repo,
        s.ownerId,
      );
      const trainingMs = performance.now() - tTrainingStart;
      expect(trainingMs).toBeLessThan(10_000);
      expect(rebuiltTraining.userSummary.completedWorkouts).toBe(120);
      expect(rebuiltTraining.userSummary.totalSets).toBe(240);
      expect(Object.keys(rebuiltTraining.exerciseSummaries)).toHaveLength(50);

      // 6. Global search caps returned items per domain & remains responsive
      const searchProvider = new SqliteGlobalSearchProvider(
        s.db,
        s.repo,
        s.ownerId,
      );
      const tSearchStart = performance.now();
      const groups = await searchProvider.search({
        query: 'Perf',
        limitPerDomain: 12,
      });
      const searchMs = performance.now() - tSearchStart;
      expect(searchMs).toBeLessThan(5000);

      const workoutGroup = groups.find((g) => g.domain === 'WORKOUTS');
      const exerciseGroup = groups.find((g) => g.domain === 'EXERCISES');
      const foodGroup = groups.find((g) => g.domain === 'FOODS');

      expect(workoutGroup?.totalCount).toBe(120);
      expect(workoutGroup?.items).toHaveLength(12);
      expect(exerciseGroup?.totalCount).toBe(50);
      expect(exerciseGroup?.items).toHaveLength(12);
      expect(foodGroup?.totalCount).toBeGreaterThanOrEqual(25);
      expect(foodGroup?.items).toHaveLength(12);

      // Hard upper cap clamp (50 items max per domain even when requesting 500)
      const clampedGroups = await searchProvider.search({
        query: 'Perf',
        domains: ['WORKOUTS'],
        limitPerDomain: 500,
      });
      expect(clampedGroups[0]?.items.length).toBeLessThanOrEqual(50);

      // AbortSignal cancellation safety
      const controller = new AbortController();
      controller.abort();
      await expect(
        searchProvider.search({
          query: 'Perf',
          signal: controller.signal,
        }),
      ).rejects.toSatisfy((err: unknown) => isAbortError(err));
    } finally {
      s.close();
    }
  });
});

// ============================================================================
// §194 Accessibility — Roles, Labels & Non-Color-Only Status Messaging
// ============================================================================

describe('§194 Accessibility across key screens', () => {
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
    return root!;
  }

  it('TodayDashboard exposes accessible controls and non-color-only status text', async () => {
    const streaks: StreakSummary = {
      asOfDate: '2026-09-15',
      logging: {
        currentDays: 7,
        longestDays: 14,
        lastActiveDate: '2026-09-15',
      },
      training: {
        currentDays: 3,
        longestDays: 6,
        lastActiveDate: '2026-09-15',
      },
      water: { currentDays: 5, longestDays: 10, lastActiveDate: '2026-09-15' },
      completion: {
        currentDays: 4,
        longestDays: 8,
        lastActiveDate: '2026-09-14',
      },
    };
    const aggregate: DailyAggregatePayload = {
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
    const goal: ComputedDailyGoal = {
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
    const summary = buildTodayDashboardSummary({
      diaryDate: '2026-09-15',
      activeWorkout: {
        title: 'Upper Body A',
        exerciseCount: 5,
        completedSets: 11,
        startedAt: '2026-09-15T17:00:00.000Z',
      },
      dailyAggregate: aggregate,
      computedGoal: goal,
      water: { goalMl: 2500 },
      activity: { activityCount: 2 },
      streaks,
    });

    const r = await mount(
      <TodayDashboard
        locale="en"
        summary={summary}
        onOpenNotifications={vi.fn()}
        onResumeWorkout={vi.fn()}
        onOpenDiary={vi.fn()}
        onLogFood={vi.fn()}
        onQuickAddWater={vi.fn()}
        onLogActivity={vi.fn()}
        onViewProgress={vi.fn()}
      />,
    );

    assertInteractiveControlsAccessible(r, 'TodayDashboard');
    const text = extractText(r.root);
    // Explicit textual & numeric status indicators (never color-only)
    expect(text).toContain('Upper Body A');
    expect(text).toContain('1650');
    expect(text).toContain('2400');
    expect(text).toContain('1500');
    expect(text).toContain('8420');
  });

  it('DiaryView exposes accessible navigation, meal creation and food selection', async () => {
    const mealSlots: MealSlot[] = [
      {
        id: '00000000-0000-4000-8000-000000000101',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        key: 'BREAKFAST',
        label: 'Petit-déjeuner',
        position: 0,
        isDefault: true,
      },
    ];
    const entries: DiaryEntry[] = [
      {
        id: '00000000-0000-4000-8000-000000000201',
        ownerId: OWNER_ID,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
        diaryDate: '2026-09-15',
        meal: 'Petit-déjeuner',
        mealSlotId: mealSlots[0]!.id,
        name: 'Flocons d’avoine',
        grams: 80,
        source: 'PROVIDER',
        foodId: 'internal:oats',
        nutrients: {
          energy_kcal: { value: 311, unit: 'kcal' },
          protein: { value: 13.5, unit: 'g' },
          carbohydrates: { value: 53, unit: 'g' },
          fat: { value: 5.5, unit: 'g' },
        },
        loggedAt: '2026-09-15T08:15:00.000Z',
        deletedAt: null,
        servingId: null,
        servings: 1,
        servingDescription: '80 g',
        note: null,
        foodProvider: 'INTERNAL',
        foodExternalId: 'oats',
        foodQualityLabel: 'VERIFIED',
        foodBarcode: null,
        foodBrand: null,
      },
    ];
    const r = await mount(
      <DiaryView
        date="2026-09-15"
        todayDate="2026-09-15"
        mealSlots={mealSlots}
        entries={entries}
        loggedDates={['2026-09-15']}
        searchResults={[]}
        searchDebounceMs={0}
        locale="fr"
        onChangeDate={vi.fn()}
        onCreateMealSlot={vi.fn()}
        onCopyFromYesterday={vi.fn()}
        onEditEntry={vi.fn()}
        onBulkDelete={vi.fn()}
        onBulkMove={vi.fn()}
        onLogFood={vi.fn()}
      />,
    );

    const { pressables } = assertInteractiveControlsAccessible(r, 'DiaryView');
    const labels = pressables.map((p) => p.props.accessibilityLabel);
    expect(labels).toContain(nutritionCoreFr['nutrition.diary.prevWeek']);
    expect(labels).toContain(nutritionCoreFr['nutrition.diary.nextWeek']);
    expect(labels).not.toContain('Options du jour');
    expect(labels).not.toContain('Masquer les heures');
    expect(labels).not.toContain('Note privée du jour');
    expect(labels).toContain(nutritionCoreFr['nutrition.diary.addSlot']);
    const breakfast = pressables.find(
      (p) => p.props.accessibilityLabel === 'Petit-déjeuner',
    );
    expect(breakfast?.props.accessibilityState.expanded).toBe(false);
    await act(async () => {
      breakfast!.props.onPress();
    });
    const food = assertInteractiveControlsAccessible(
      r,
      'Expanded meal',
    ).pressables.find(
      (p) => p.props.accessibilityLabel === 'Options · Flocons d’avoine',
    );
    expect(food?.props.accessibilityValue.text).toContain('80 g');
    expect(food?.props.accessibilityValue.text).not.toContain('08:15');
    expect(food?.props.accessibilityActions).toContainEqual({
      name: 'select',
      label: nutritionCoreFr['nutrition.diary.entrySelect'],
    });
    const open = (label: string) =>
      act(async () => {
        r.root
          .findAll((n) => String(n.type) === 'Pressable')
          .find((n) => n.props.accessibilityLabel === label)!
          .props.onPress();
      });
    await act(async () => {
      food!.props.onAccessibilityAction({
        nativeEvent: { actionName: 'select' },
      });
    });
    const selected = assertInteractiveControlsAccessible(
      r,
      'Food selection',
    ).pressables.find((p) => p.props.accessibilityRole === 'checkbox');
    expect(selected?.props.accessibilityState.checked).toBe(true);
    await open(nutritionCoreFr['nutrition.diary.bulkCancel']);
    await open('Options · Petit-déjeuner');
    expect(
      r.root.findAll(
        (n) =>
          String(n.type) === 'Pressable' &&
          n.props.accessibilityLabel === 'Fermer',
      ),
    ).toHaveLength(1);
    expect(
      assertInteractiveControlsAccessible(r, 'Meal options').pressables.map(
        (n) => n.props.accessibilityLabel,
      ),
    ).toContain(
      `${nutritionCoreFr['nutrition.diary.slotQuickAdd']} · Petit-déjeuner`,
    );
    await act(async () => {
      r.root
        .findAll((n) => String(n.type) === 'Pressable')
        .find((n) => n.props.testID === 'sheet-close')!
        .props.onPress();
    });
    await open(nutritionCoreFr['nutrition.diary.addSlot']);
    const form = assertInteractiveControlsAccessible(r, 'Meal creation');
    expect(
      form.inputs.map((input) => input.props.accessibilityLabel),
    ).toContain(nutritionCoreFr['nutrition.diary.newSlotLabel']);
    expect(form.pressables.map((p) => p.props.accessibilityLabel)).toEqual(
      expect.arrayContaining([
        nutritionCoreFr['nutrition.diary.createSlot'],
        nutritionCoreFr['nutrition.cancel'],
      ]),
    );
    expect(extractText(r.root)).toContain('311 kcal');
  });

  it('PrivacyCenterView exposes switch roles, checked accessibilityState, and textual deletion validation', async () => {
    const activeConsent: ConsentRecord = {
      id: '22222222-2222-4222-8222-222222222222',
      ownerId: OWNER_ID,
      revision: 1,
      createdAt: NOW,
      updatedAt: NOW,
      consentType: 'PRIVACY',
      version: '2026-09-v1',
      granted: true,
      grantedAt: NOW,
      revokedAt: null,
      deletedAt: null,
    };

    const r = await mount(
      <PrivacyCenterView
        locale="en"
        activeConsents={[activeConsent]}
        onToggleConsent={vi.fn()}
        onRequestDeletion={vi.fn()}
      />,
    );

    const { pressables } = assertInteractiveControlsAccessible(
      r,
      'PrivacyCenterView',
    );
    const switches = pressables.filter(
      (p) => p.props.accessibilityRole === 'switch',
    );
    expect(switches.length).toBeGreaterThanOrEqual(2);
    const privacySwitch = switches.find(
      (p) => p.props.accessibilityLabel === 'Privacy Policy',
    );
    expect(privacySwitch?.props.accessibilityState).toMatchObject({
      checked: true,
    });

    // Open deletion form and trigger error text (non-color-only validation feedback)
    const startDeletion = pressables.find(
      (p) => p.props.accessibilityLabel === 'Start Account Deletion',
    );
    expect(startDeletion).toBeDefined();
    await act(async () => {
      startDeletion!.props.onPress();
    });
    const confirmDelete = r.root
      .findAll((n) => String(n.type) === 'Pressable')
      .find((p) => p.props.accessibilityLabel === 'Permanently Delete Account');
    expect(confirmDelete).toBeDefined();
    await act(async () => {
      await confirmDelete!.props.onPress();
    });
    expect(extractText(r.root)).toContain('DELETE');
  });

  it('GoalSettings exposes accessible controls, non-medical disclaimer, and textual percentage validation alert', async () => {
    const r = await mount(<GoalSettings locale="en" onSave={vi.fn()} />);

    const { pressables } = assertInteractiveControlsAccessible(
      r,
      'GoalSettings',
    );
    const pctBtn = pressables.find(
      (p) =>
        p.props.accessibilityLabel ===
        nutritionGoalsEn['nutritionGoals.mode.PERCENTAGE'],
    );
    expect(pctBtn).toBeDefined();
    await act(async () => {
      pctBtn!.props.onPress();
    });

    // Enter invalid 90% sum to verify explicit textual validation alert (non-color-only)
    const fatInput = r.root
      .findAll((n) => String(n.type) === 'TextInput')
      .find(
        (n) =>
          n.props.accessibilityLabel ===
          nutritionGoalsEn['nutritionGoals.fatPct'],
      );
    expect(fatInput).toBeDefined();
    await act(async () => {
      fatInput!.props.onChangeText('10');
    });

    const text = extractText(r.root);
    expect(text).toContain('%');
    expect(text).toContain('100%');

    // Open energy calculator to verify explicit non-medical disclaimer text
    const calcBtn = r.root
      .findAll((n) => String(n.type) === 'Pressable')
      .find(
        (p) =>
          p.props.accessibilityLabel ===
          nutritionGoalsEn['nutritionGoals.calculatorToggleShow'],
      );
    expect(calcBtn).toBeDefined();
    await act(async () => {
      calcBtn!.props.onPress();
    });
    expect(extractText(r.root).toLowerCase()).toContain('medical');
  });
});

// ============================================================================
// §205 Offline Stress — 100+ Mixed Mutations, Close/Reopen Durability & FIFO Queue
// ============================================================================

describe('§205 Offline stress & disk SQLite v17 reopen durability', () => {
  it('persists 100+ mixed Training, Nutrition, Health, and Planning offline mutations with FIFO sync_queue order and zero corruption after reopen', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gymtrack-offline-stress-'));
    const dbPath = join(dir, 'stress.db');
    let handle: Awaited<ReturnType<typeof setup>> | null = null;

    try {
      handle = await setup(dbPath);
      const ownerId = handle.ownerId;
      let tick = 0;
      const nextTime = () => {
        tick += 1;
        const baseMs = Date.parse('2026-09-01T08:00:00.000Z');
        const iso = new Date(baseMs + tick * 1000).toISOString();
        handle!.clock.value = iso;
        return iso;
      };

      // --- 1. Training domain (25+ mutations) ---
      const exercises = [];
      for (let i = 0; i < 4; i += 1) {
        nextTime();
        exercises.push(
          await handle.training.createExercise({
            ...exerciseInput,
            name: `Offline Press ${i + 1}`,
          }),
        );
      }

      for (let w = 0; w < 4; w += 1) {
        nextTime();
        const workout = await handle.training.start(`Offline Session ${w + 1}`);
        nextTime();
        const item = await handle.training.addExercise(
          workout.id,
          exercises[w % exercises.length]!.id,
        );
        const state = await handle.training.state();
        const firstSet = state.sets.find(
          (set) => set.workoutExerciseId === item.id,
        )!;
        nextTime();
        await handle.training.updateSet(firstSet.id, {
          weightKg: 70 + w * 5,
          reps: 8,
        });
        nextTime();
        await handle.training.completeSet(firstSet.id, true);
        nextTime();
        const secondSet = await handle.training.addSet(item.id);
        nextTime();
        await handle.training.updateSet(secondSet.id, {
          weightKg: 75 + w * 5,
          reps: 6,
        });
        nextTime();
        await handle.training.completeSet(secondSet.id, true);
        nextTime();
        await handle.training.finish(workout.id);
      }

      // --- 2. Nutrition domain (35+ mutations) ---
      nextTime();
      const slots = await handle.nutritionCore.ensureDefaultMealSlots();
      const lunchSlot = slots[1] ?? slots[0]!;
      const sampleFood = canonicalFoodInput({
        id: 'internal:chicken-breast',
        name: 'Offline Chicken Breast',
      });

      const loggedIds: string[] = [];
      for (let n = 0; n < 20; n += 1) {
        nextTime();
        const diaryDate = shiftDiaryDate('2026-09-01', n % 10);
        const entry = await handle.nutritionCore.quickLogFood({
          diaryDate,
          mealSlotId: lunchSlot.id,
          food: sampleFood,
          servings: 1 + (n % 3) * 0.25,
        });
        loggedIds.push(entry.id);
      }

      for (let q = 0; q < 5; q += 1) {
        nextTime();
        await handle.nutritionCore.quickAddNutrition({
          diaryDate: shiftDiaryDate('2026-09-01', q),
          mealSlotId: lunchSlot.id,
          label: `Offline Quick Snack ${q + 1}`,
          calories: 220 + q * 10,
          protein: 15,
          carbs: 20,
          fat: 8,
        });
      }

      // Update + soft-delete + private food notes
      nextTime();
      await handle.nutritionCore.updateDiaryEntry(loggedIds[0]!, {
        servings: 1.5,
      });
      nextTime();
      await handle.nutritionCore.deleteDiaryEntry(loggedIds[1]!);

      for (let f = 0; f < 4; f += 1) {
        nextTime();
        await handle.nutritionCore.saveFoodNote({
          diaryDate: shiftDiaryDate('2026-09-01', f),
          content: `Private offline nutrition note ${f + 1}`,
        });
      }

      // --- 3. Health domain (25+ mutations) ---
      for (let h = 0; h < 10; h += 1) {
        nextTime();
        const d = shiftDiaryDate('2026-09-01', h);
        await handle.healthProgress.logWater({
          diaryDate: d,
          amountMl: 500,
        });
        nextTime();
        await handle.healthProgress.logWeight({
          diaryDate: d,
          weightKg: 78 - h * 0.1,
        });
      }
      for (let a = 0; a < 5; a += 1) {
        nextTime();
        const d = shiftDiaryDate('2026-09-01', a);
        await handle.healthProgress.logActivity({
          diaryDate: d,
          activityType: 'RUNNING',
          label: `Offline Run ${a + 1}`,
          durationMinutes: 30,
          distanceMeters: 5000,
          caloriesEstimated: 320,
          source: 'MANUAL_CARDIO',
        });
      }

      // --- 4. Planning domain (20+ mutations) ---
      await handle.db.transaction(async (tx) => {
        nextTime();
        const plan = await handle!.repo.save(
          'meal_plans',
          mealPlanInput(handle!.repo, { name: 'Offline Stress Plan' }),
          tx,
        );
        for (let d = 0; d < 5; d += 1) {
          nextTime();
          const dayRow = await handle!.repo.save(
            'meal_plan_days',
            mealPlanDayInput(handle!.repo, plan.id, {
              dayIndex: d,
              diaryDate: shiftDiaryDate('2026-09-01', d),
            }),
            tx,
          );
          nextTime();
          await handle!.repo.save(
            'meal_plan_meals',
            mealPlanMealInput(handle!.repo, plan.id, dayRow.id, {
              title: `Plan Meal Day ${d + 1}`,
              position: 0,
            }),
            tx,
          );
        }

        nextTime();
        const list = await handle!.repo.save(
          'grocery_lists',
          groceryListInput(handle!.repo, {
            mealPlanId: plan.id,
            name: 'Offline Grocery List',
          }),
          tx,
        );
        for (let g = 0; g < 6; g += 1) {
          nextTime();
          await handle!.repo.save(
            'grocery_items',
            groceryItemInput(handle!.repo, list.id, {
              name: `Offline Grocery Item ${g + 1}`,
              quantity: 250 + g * 50,
            }),
            tx,
          );
        }
        for (let p = 0; p < 4; p += 1) {
          nextTime();
          await handle!.repo.save(
            'pantry_items',
            pantryItemInput(handle!.repo, {
              name: `Offline Pantry Item ${p + 1}`,
            }),
            tx,
          );
        }
      });

      // Snapshot sync_queue & table counts before closing
      const queueBefore = await handle.db.all<{
        rowid: number;
        operation_id: string;
        entity_type: string;
        entity_id: string;
        created_at: string;
      }>(
        'SELECT rowid, operation_id, entity_type, entity_id, created_at FROM sync_queue WHERE owner_id = ? ORDER BY rowid ASC',
        [ownerId],
      );
      expect(queueBefore.length).toBeGreaterThanOrEqual(100);

      // Verify strict FIFO monotonic rowid & non-decreasing timestamps
      for (let i = 1; i < queueBefore.length; i += 1) {
        expect(queueBefore[i]!.rowid).toBeGreaterThan(
          queueBefore[i - 1]!.rowid,
        );
        expect(
          queueBefore[i]!.created_at >= queueBefore[i - 1]!.created_at,
        ).toBe(true);
      }

      // Close disk SQLite handle completely, then reopen fresh
      handle.close();
      handle = null;

      handle = await setup(dbPath, ownerId);

      // Re-running migrate on reopened v17 DB must be a no-op
      await migrate(handle.db);

      // Integrity & foreign-key checks
      const integrity = await handle.db.first<{ integrity_check: string }>(
        'PRAGMA integrity_check',
      );
      expect(integrity?.integrity_check).toBe('ok');
      const fkViolations = await handle.db.all('PRAGMA foreign_key_check');
      expect(fkViolations).toEqual([]);

      // 100% durability across all 4 domains
      expect((await handle.training.state()).history).toHaveLength(4);
      expect((await handle.repo.list('exercises')).length).toBe(4);
      const liveDiary = (await handle.repo.list('food_diary_entries')).filter(
        (e) => !e.deletedAt,
      );
      expect(liveDiary).toHaveLength(24); // 20 logged + 5 quick-add - 1 soft-deleted
      expect(
        (await handle.repo.list('food_notes')).filter((n) => !n.deletedAt),
      ).toHaveLength(4);
      expect((await handle.repo.list('water_logs')).length).toBe(10);
      expect((await handle.repo.list('weight_entries')).length).toBe(10);
      expect((await handle.repo.list('activity_entries')).length).toBe(5);
      expect((await handle.repo.list('meal_plans')).length).toBe(1);
      expect((await handle.repo.list('meal_plan_days')).length).toBe(5);
      expect((await handle.repo.list('meal_plan_meals')).length).toBe(5);
      expect((await handle.repo.list('grocery_lists')).length).toBe(1);
      expect((await handle.repo.list('grocery_items')).length).toBe(6);
      expect((await handle.repo.list('pantry_items')).length).toBe(4);

      // Exact FIFO sync_queue preservation after reopen
      const queueAfter = await handle.db.all<{
        rowid: number;
        operation_id: string;
        entity_type: string;
        entity_id: string;
        created_at: string;
      }>(
        'SELECT rowid, operation_id, entity_type, entity_id, created_at FROM sync_queue WHERE owner_id = ? ORDER BY rowid ASC',
        [ownerId],
      );
      expect(queueAfter).toEqual(queueBefore);
    } finally {
      if (handle) {
        handle.close();
        handle = null;
      }
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// ============================================================================
// §228 Civil-Date & DST Consistency
// ============================================================================

describe('§228 Civil-date, leap year, year boundary & DST consistency', () => {
  it('shifts diary dates without UTC/DST drift across leap years, year boundaries, and EU/US DST transitions', () => {
    // Leap year 2028 vs non-leap year 2026
    expect(shiftDiaryDate('2028-02-28', 1)).toBe('2028-02-29');
    expect(shiftDiaryDate('2028-02-29', 1)).toBe('2028-03-01');
    expect(shiftDiaryDate('2028-03-01', -1)).toBe('2028-02-29');
    expect(shiftDiaryDate('2026-02-28', 1)).toBe('2026-03-01');
    expect(shiftDiaryDate('2026-03-01', -1)).toBe('2026-02-28');
    expect(() => assertValidDiaryDate('2026-02-29')).toThrow();
    expect(assertValidDiaryDate('2028-02-29')).toBe('2028-02-29');

    // Year boundaries
    expect(shiftDiaryDate('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDiaryDate('2027-01-01', -1)).toBe('2026-12-31');
    expect(shiftDiaryDate('2028-12-31', 1)).toBe('2029-01-01');

    // European DST (2026-03-29 spring-forward, 2026-10-25 fall-back)
    // and US DST (2026-03-08 spring-forward, 2026-11-01 fall-back)
    const dstDates = [
      '2026-03-08',
      '2026-03-29',
      '2026-10-25',
      '2026-11-01',
    ] as const;
    for (const dstDate of dstDates) {
      const prev = shiftDiaryDate(dstDate, -1);
      const next = shiftDiaryDate(dstDate, 1);
      expect(shiftDiaryDate(prev, 1)).toBe(dstDate);
      expect(shiftDiaryDate(prev, 2)).toBe(next);
      expect(shiftDiaryDate(next, -1)).toBe(dstDate);
      expect(shiftDiaryDate(shiftDiaryDate(dstDate, 30), -30)).toBe(dstDate);
    }
  });

  it('computes exact DayOfWeek across leap day, year boundaries, and DST dates', () => {
    expect(getDayOfWeekFromDate('2028-02-29')).toBe('TUE');
    expect(getDayOfWeekFromDate('2026-12-31')).toBe('THU');
    expect(getDayOfWeekFromDate('2027-01-01')).toBe('FRI');
    expect(getDayOfWeekFromDate('2026-03-29')).toBe('SUN');
    expect(getDayOfWeekFromDate('2026-10-25')).toBe('SUN');
    expect(getDayOfWeekFromDate('2026-03-08')).toBe('SUN');
    expect(getDayOfWeekFromDate('2026-11-01')).toBe('SUN');
    expect(() => getDayOfWeekFromDate('2026-02-29')).toThrow();
    expect(() => getDayOfWeekFromDate('2026-02-30')).toThrow();
  });

  it('computes unbroken streaks across leap day, year boundaries, and 23h/25h DST weekends', () => {
    // Leap-day bridge
    expect(
      computeStreakFromDates(
        ['2028-02-27', '2028-02-28', '2028-02-29', '2028-03-01'],
        '2028-03-01',
      ),
    ).toEqual({ current: 4, longest: 4, lastActiveDate: '2028-03-01' });

    // Year boundary bridge
    expect(
      computeStreakFromDates(
        ['2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'],
        '2027-01-02',
      ),
    ).toEqual({ current: 5, longest: 5, lastActiveDate: '2027-01-02' });

    // EU spring-forward (23h day) & fall-back (25h day)
    expect(
      computeStreakFromDates(
        ['2026-03-28', '2026-03-29', '2026-03-30'],
        '2026-03-30',
      ),
    ).toEqual({ current: 3, longest: 3, lastActiveDate: '2026-03-30' });

    expect(
      computeStreakFromDates(
        ['2026-10-24', '2026-10-25', '2026-10-26'],
        '2026-10-26',
      ),
    ).toEqual({ current: 3, longest: 3, lastActiveDate: '2026-10-26' });

    // Still active when last logged date is yesterday (across DST boundary)
    expect(
      computeStreakFromDates(['2026-10-24', '2026-10-25'], '2026-10-26'),
    ).toEqual({ current: 2, longest: 2, lastActiveDate: '2026-10-25' });
  });

  it('generates exact civil calendar ranges, weeks, and 42-day grids without duplicate or skipped DST days', () => {
    expect(getMonthCalendarDates(2028, 2)).toHaveLength(29);
    expect(getMonthCalendarDates(2028, 2)[28]).toBe('2028-02-29');
    expect(getMonthCalendarDates(2026, 2)).toHaveLength(28);

    const mar2026 = getMonthCalendarDates(2026, 3);
    expect(mar2026).toHaveLength(31);
    expect(new Set(mar2026).size).toBe(31);
    expect(mar2026).toContain('2026-03-29');

    const oct2026 = getMonthCalendarDates(2026, 10);
    expect(oct2026).toHaveLength(31);
    expect(new Set(oct2026).size).toBe(31);
    expect(oct2026).toContain('2026-10-25');

    // Week spanning year boundary
    const nyWeek = getWeekDates('2026-12-31', 1);
    expect(nyWeek).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);

    // Enumerate range across EU fall-back DST
    const octRange = enumerateDateRange('2026-10-23', '2026-10-27');
    expect(octRange).toEqual([
      '2026-10-23',
      '2026-10-24',
      '2026-10-25',
      '2026-10-26',
      '2026-10-27',
    ]);

    // History calendar periodRange / shiftPeriod / 42-cell grid
    expect(periodRange('MONTH', '2028-02-15')).toEqual({
      start: '2028-02-01',
      end: '2028-02-29',
    });
    expect(shiftPeriod('WEEK', '2026-03-29', 1)).toBe('2026-04-05');
    expect(shiftPeriod('WEEK', '2026-10-25', 1)).toBe('2026-11-01');
    const grid = calendarDays('2026-10-01');
    expect(grid).toHaveLength(42);
    expect(new Set(grid).size).toBe(42);
    expect(grid).toContain('2026-10-25');
  });
});

// ============================================================================
// §229 Numeric Precision — Unit Conversions, Fractional Servings & Basis Points
// ============================================================================

describe('§229 Numeric precision across unit conversions, fractional servings & macro basis points', () => {
  it('converts kg <-> lb and cm <-> in losslessly without NaN/Infinity drift', () => {
    for (const kg of [0, 0.25, 68.5, 100, 225.75]) {
      const lb = kgToLb(kg);
      expect(Number.isFinite(lb)).toBe(true);
      expect(lbToKg(lb)).toBeCloseTo(kg, 10);
    }
    for (const cm of [0, 35.5, 82.5, 180.34]) {
      const inches = cmToInches(cm);
      expect(Number.isFinite(inches)).toBe(true);
      expect(inchesToCm(inches)).toBeCloseTo(cm, 10);
    }
    expect(() => kgToLb(Number.NaN)).toThrow();
    expect(() => lbToKg(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => cmToInches(Number.NaN)).toThrow();
    expect(() => inchesToCm(Number.NEGATIVE_INFINITY)).toThrow();
  });

  it('converts ml <-> L <-> oz losslessly and rejects non-finite or negative values', () => {
    for (const ml of [0, 250, 500, 1000, 2500, 3785.411784]) {
      const liters = mlToLiters(ml);
      const oz = mlToFluidOz(ml);
      expect(Number.isFinite(liters)).toBe(true);
      expect(Number.isFinite(oz)).toBe(true);
      expect(litersToMl(liters)).toBeCloseTo(ml, 10);
      expect(fluidOzToMl(oz)).toBeCloseTo(ml, 10);
      expect(unitAmountToMl(liters, 'L')).toBeCloseTo(ml, 10);
      expect(unitAmountToMl(oz, 'oz')).toBeCloseTo(ml, 10);
    }
    expect(() => mlToLiters(-1)).toThrow();
    expect(() => fluidOzToMl(Number.NaN)).toThrow();
    expect(() => litersToMl(Number.POSITIVE_INFINITY)).toThrow();
  });

  it('converts kcal <-> kJ, sodium <-> salt, and g <-> mg <-> µg losslessly', () => {
    for (const kcal of [0, 165, 333.333, 2400]) {
      const kj = kcalToKj(kcal);
      expect(kj).toBeCloseTo(kcal * 4.184, 10);
      expect(kjToKcal(kj)).toBeCloseTo(kcal, 10);
      const back = convertNutrientAmount(
        convertNutrientAmount({ value: kcal, unit: 'kcal' }, 'kJ'),
        'kcal',
      );
      expect(back.value).toBeCloseTo(kcal, 10);
    }

    for (const sodiumMg of [0, 400, 1250, 2300]) {
      const saltG = sodiumMgToSaltG(sodiumMg);
      expect(saltG).toBeCloseTo(sodiumMg / 400, 10);
      expect(saltGToSodiumMg(saltG)).toBeCloseTo(sodiumMg, 10);
    }

    expect(convertMassUnit(1.5, 'g', 'mg')).toBe(1500);
    expect(convertMassUnit(250, 'mg', 'µg')).toBe(250_000);
    expect(convertMassUnit(500, 'µg', 'g')).toBeCloseTo(0.0005, 12);

    expect(() => kcalToKj(-10)).toThrow();
    expect(() => kjToKcal(Number.NaN)).toThrow();
    expect(() => sodiumMgToSaltG(Number.POSITIVE_INFINITY)).toThrow();
    expect(() => saltGToSodiumMg(-0.1)).toThrow();
  });

  it('scales fractional servings (0.25, 0.333, 1.5) accurately while preserving unknown micronutrients as undefined', () => {
    const food: CanonicalFoodItem = canonicalFoodInput({
      name: 'Precision Oats',
      baseQuantity: 100,
      baseUnit: 'g',
      nutrients: {
        energy_kcal: { value: 389, unit: 'kcal' },
        protein: { value: 16.9, unit: 'g' },
        carbohydrates: { value: 66.3, unit: 'g' },
        fat: { value: 6.9, unit: 'g' },
        iron: { value: 4.72, unit: 'mg' },
        // vitamin_d intentionally absent (unknown)
      },
      servings: [
        {
          id: 'serving-100g',
          label: '100 g',
          unit: 'g',
          amount: 100,
          gramWeight: 100,
          isDefault: true,
        },
      ],
    });

    const fractions = [0.25, 0.333, 1.5] as const;
    const snapshots = fractions.map((frac) => {
      const computed = computeServingNutrients(food, 'serving-100g', frac);
      expect(computed.nutrients.energy_kcal?.value).toBeCloseTo(389 * frac, 10);
      expect(computed.nutrients.protein?.value).toBeCloseTo(16.9 * frac, 10);
      expect(computed.nutrients.iron?.value).toBeCloseTo(4.72 * frac, 10);
      expect(computed.nutrients.vitamin_d).toBeUndefined();

      const snap = buildFoodSnapshot(food, 'serving-100g', frac);
      expect(snap.snapshot.calories).toBeCloseTo(389 * frac, 10);
      expect(snap.nutrients.vitamin_d).toBeUndefined();
      return snap.nutrients;
    });

    const sumFactor = 0.25 + 0.333 + 1.5;
    const totals = nutrientTotals(snapshots);
    expect(totals.energy_kcal?.value).toBeCloseTo(389 * sumFactor, 10);
    expect(totals.protein?.value).toBeCloseTo(16.9 * sumFactor, 10);
    expect(totals.iron?.value).toBeCloseTo(4.72 * sumFactor, 10);
    expect(totals.vitamin_d).toBeUndefined();

    expect(() => computeServingNutrients(food, 'serving-100g', 0)).toThrow();
    expect(() =>
      computeServingNutrients(food, 'serving-100g', Number.NaN),
    ).toThrow();
  });

  it('allocates macro percentages in basis points summing strictly to 100.00% without NaN/Infinity/drift', () => {
    const cases = [
      // Exact 1/3 each by calories (9g P = 36 kcal, 9g C = 36 kcal, 4g F = 36 kcal)
      { proteinG: 9, carbsG: 9, fatG: 4 },
      { proteinG: 180, carbsG: 255, fatG: 73 },
      { proteinG: 137, carbsG: 211, fatG: 59 },
      { proteinG: 1, carbsG: 1, fatG: 1 },
      { proteinG: 0.33, carbsG: 0.33, fatG: 0.33 },
      { proteinG: 1, carbsG: 999, fatG: 1 },
      { proteinG: 250, carbsG: 0, fatG: 50 },
    ];

    for (const macros of cases) {
      const pct = percentagesFromMacros(macros);
      for (const val of [pct.proteinPct, pct.carbsPct, pct.fatPct]) {
        expect(Number.isFinite(val)).toBe(true);
        expect(val).toBeGreaterThanOrEqual(0);
        expect(val).toBeLessThanOrEqual(100);
        expect(Object.is(val, -0)).toBe(false);
      }
      const totalBps =
        Math.round(pct.proteinPct * 100) +
        Math.round(pct.carbsPct * 100) +
        Math.round(pct.fatPct * 100);
      expect(totalBps).toBe(10_000);

      // Round-trip back into grams produces finite non-negative values
      const kcal =
        macros.proteinG * 4 + macros.carbsG * 4 + macros.fatG * 9 || 2000;
      const grams = macrosFromPercentages(kcal, pct);
      expect(Number.isFinite(grams.proteinG)).toBe(true);
      expect(Number.isFinite(grams.carbsG)).toBe(true);
      expect(Number.isFinite(grams.fatG)).toBe(true);
    }

    // All-zero edge case
    expect(percentagesFromMacros({ proteinG: 0, carbsG: 0, fatG: 0 })).toEqual({
      proteinPct: 0,
      carbsPct: 0,
      fatPct: 0,
    });

    // Invalid inputs rejected cleanly
    expect(() =>
      macrosFromPercentages(2000, {
        proteinPct: 40,
        carbsPct: 40,
        fatPct: 19,
      }),
    ).toThrow();
    expect(() =>
      percentagesFromMacros({
        proteinG: Number.NaN,
        carbsG: 100,
        fatG: 50,
      }),
    ).toThrow();
  });
});
