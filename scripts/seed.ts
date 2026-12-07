import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  WriteQueue,
  type Database,
  type SqlConnection,
  type SqlValue,
} from '../src/database/connection';
import { migrate } from '../src/database/migrations';
import { shiftDiaryDate } from '../src/features/nutrition/diaryOperations';
import { EntityRepository } from '../src/repositories/entities';
import { logWeight } from '../src/services/bodyMetrics';
import { rebuildAllDailyAggregates } from '../src/services/dailyAggregates';
import { generateMealPlan } from '../src/services/mealPlanner';
import { ensureDefaultMealSlots } from '../src/services/mealSlots';
import { quickLogFood } from '../src/services/nutritionDiary';
import { saveHomePreferences } from '../src/services/personalization';
import { RoutineService } from '../src/services/routines';
import { TrainingService } from '../src/services/training';
import { recomputeTrainingAggregates } from '../src/services/trainingAggregates';
import { logWater } from '../src/services/water';
import type { CanonicalFoodItem, UserFood } from '../src/types/nutrition';
import { DomainError } from '../src/utils/errors';

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.iso.datetime();

export interface SeedDemoWorkspaceCounts {
  exercises: number;
  routines: number;
  workouts: number;
  customFoods: number;
  diaryEntries: number;
  waterLogs: number;
  weightEntries: number;
  mealPlans: number;
}

export interface SeedDemoWorkspaceResult {
  ownerId: string;
  seeded: boolean;
  alreadySeeded: boolean;
  diaryDate: string;
  counts: SeedDemoWorkspaceCounts;
}

export function demoSeedReceiptKey(ownerId: string): string {
  return `demo-workspace-seed:v1:${ownerId}`;
}

function toCanonicalFood(food: UserFood): CanonicalFoodItem {
  return {
    id: food.id,
    externalId: food.id,
    provider: 'CUSTOM',
    name: food.name,
    brand: food.brand,
    category: food.category,
    baseQuantity: food.baseQuantity,
    baseUnit: food.baseUnit,
    nutrients: food.nutrients,
    servings: food.servings,
    qualityScore: food.qualityScore,
    qualityLabel: food.qualityLabel,
    createdAt: food.createdAt,
    updatedAt: food.updatedAt,
  };
}

async function countWorkspaceEntities(
  db: Database,
  repo: EntityRepository,
): Promise<SeedDemoWorkspaceCounts> {
  const [
    exercises,
    routines,
    workouts,
    customFoods,
    diaryEntries,
    waterLogs,
    weightEntries,
    mealPlans,
  ] = await Promise.all([
    repo.list('exercises', db),
    repo.list('routines', db),
    repo.list('workouts', db),
    repo.list('user_foods', db),
    repo.list('food_diary_entries', db),
    repo.list('water_logs', db),
    repo.list('weight_entries', db),
    repo.list('meal_plans', db),
  ]);

  return {
    exercises: exercises.length,
    routines: routines.filter((r) => !r.deletedAt).length,
    workouts: workouts.filter((w) => w.status !== 'DISCARDED').length,
    customFoods: customFoods.filter((f) => !f.deletedAt).length,
    diaryEntries: diaryEntries.filter((d) => !d.deletedAt).length,
    waterLogs: waterLogs.filter((w) => !w.deletedAt).length,
    weightEntries: weightEntries.filter((w) => !w.deletedAt).length,
    mealPlans: mealPlans.filter((m) => !m.deletedAt).length,
  };
}

/**
 * Idempotently seeds a realistic demo workspace with exercises, a routine, a finished workout,
 * custom foods, diary entries, water logs, weight history, home preferences, and a meal plan (§245).
 */
export async function seedDemoWorkspace(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  nowIso?: string,
): Promise<SeedDemoWorkspaceResult> {
  const validOwnerId = uuidSchema.parse(ownerId);
  if (repo.ownerId !== validOwnerId) {
    throw new DomainError('NOT_FOUND');
  }
  const timestamp = nowIso
    ? isoDatetimeSchema.parse(nowIso)
    : repo.runtime.now();
  const diaryDate = timestamp.slice(0, 10);
  const receiptKey = demoSeedReceiptKey(validOwnerId);

  const existingReceipt = await db.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [receiptKey],
  );
  if (existingReceipt) {
    const counts = await countWorkspaceEntities(db, repo);
    return {
      ownerId: validOwnerId,
      seeded: false,
      alreadySeeded: true,
      diaryDate,
      counts,
    };
  }

  const training = new TrainingService(repo);
  const routines = new RoutineService(repo);

  // 1. Seed exercises
  const benchPress = await training.createExercise({
    name: 'Barbell Bench Press',
    primaryMuscle: 'chest',
    secondaryMuscles: ['triceps', 'front_delts'],
    equipment: 'barbell',
    trackingType: 'WEIGHT_REPS',
    instructions: 'Control the eccentric, pause lightly on chest, press up.',
    defaultRestSeconds: 120,
  });
  const backSquat = await training.createExercise({
    name: 'Barbell Back Squat',
    primaryMuscle: 'quads',
    secondaryMuscles: ['glutes', 'hamstrings'],
    equipment: 'barbell',
    trackingType: 'WEIGHT_REPS',
    instructions: 'Brace core, descend to parallel, drive through mid-foot.',
    defaultRestSeconds: 150,
  });
  const pullUp = await training.createExercise({
    name: 'Pull-Up',
    primaryMuscle: 'lats',
    secondaryMuscles: ['biceps', 'upper_back'],
    equipment: 'bodyweight',
    trackingType: 'BODYWEIGHT_REPS',
    instructions: 'Full hang to chin over bar.',
    defaultRestSeconds: 90,
  });

  // 2. Seed routine
  const upperRoutine = await routines.create('Demo Upper Strength');
  await routines.addExercises(
    upperRoutine.id,
    [benchPress.id, pullUp.id],
    repo.runtime.id(),
  );

  // 3. Seed finished workout with completed sets
  const workout = await training.start('Demo Push & Legs Session');
  await training.addExercise(workout.id, benchPress.id);
  await training.addExercise(workout.id, backSquat.id);
  const state = await training.state();
  const workoutSets = state.sets.filter((set) =>
    state.workoutExercises.some(
      (we) => we.id === set.workoutExerciseId && we.workoutId === workout.id,
    ),
  );
  for (const [index, set] of workoutSets.entries()) {
    await training.updateSet(set.id, {
      weightKg: index === 0 ? 80 : 100,
      reps: index === 0 ? 8 : 5,
      rpe: 8,
    });
    await training.completeSet(set.id, true);
  }
  await training.finish(workout.id);

  // 4. Seed meal slots & custom foods
  const slots = await ensureDefaultMealSlots(db, repo, validOwnerId, 'en');
  const breakfastSlot = slots.find((s) => s.key === 'BREAKFAST') ?? slots[0];
  const lunchSlot = slots.find((s) => s.key === 'LUNCH') ?? slots[0];

  const yogurtFood = await db.transaction(async (tx) =>
    repo.save(
      'user_foods',
      {
        ...repo.base(),
        provider: 'CUSTOM',
        name: 'Demo Greek Yogurt Bowl',
        category: 'dairy',
        baseQuantity: 100,
        baseUnit: 'g',
        nutrients: {
          energy_kcal: { value: 115, unit: 'kcal' },
          protein: { value: 11, unit: 'g' },
          carbohydrates: { value: 12, unit: 'g' },
          fat: { value: 2.5, unit: 'g' },
          fiber: { value: 2, unit: 'g' },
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
          {
            id: 'serving-bowl',
            label: '1 bowl (250 g)',
            unit: 'serving',
            amount: 1,
            gramWeight: 250,
          },
        ],
        qualityScore: 80,
        qualityLabel: 'PERSONAL',
        visibility: 'PRIVATE',
        allergens: ['dairy'],
        deletedAt: null,
      },
      tx,
    ),
  );

  const chickenBowlFood = await db.transaction(async (tx) =>
    repo.save(
      'user_foods',
      {
        ...repo.base(),
        provider: 'CUSTOM',
        name: 'Demo Chicken & Rice Bowl',
        category: 'meals',
        baseQuantity: 100,
        baseUnit: 'g',
        nutrients: {
          energy_kcal: { value: 170, unit: 'kcal' },
          protein: { value: 18, unit: 'g' },
          carbohydrates: { value: 17, unit: 'g' },
          fat: { value: 3.2, unit: 'g' },
          fiber: { value: 1.5, unit: 'g' },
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
          {
            id: 'serving-plate',
            label: '1 plate (350 g)',
            unit: 'serving',
            amount: 1,
            gramWeight: 350,
          },
        ],
        qualityScore: 82,
        qualityLabel: 'PERSONAL',
        visibility: 'PRIVATE',
        deletedAt: null,
      },
      tx,
    ),
  );

  // 5. Seed diary entries
  await quickLogFood(db, repo, validOwnerId, {
    diaryDate,
    food: toCanonicalFood(yogurtFood),
    servingId: 'serving-bowl',
    servings: 1,
    mealSlotId: breakfastSlot?.id ?? null,
    requestId: `seed-diary-breakfast:${validOwnerId}`,
  });

  await quickLogFood(db, repo, validOwnerId, {
    diaryDate,
    food: toCanonicalFood(chickenBowlFood),
    servingId: 'serving-plate',
    servings: 1,
    mealSlotId: lunchSlot?.id ?? null,
    requestId: `seed-diary-lunch:${validOwnerId}`,
  });

  // 6. Seed hydration logs
  await logWater(db, repo, validOwnerId, {
    diaryDate,
    amountMl: 500,
    loggedAt: timestamp,
    requestId: `seed-water-1:${validOwnerId}`,
  });
  await logWater(db, repo, validOwnerId, {
    diaryDate,
    amountMl: 500,
    loggedAt: timestamp,
    requestId: `seed-water-2:${validOwnerId}`,
  });

  // 7. Seed weight entries
  const earlierDate = shiftDiaryDate(diaryDate, -3);
  await logWeight(db, repo, validOwnerId, {
    diaryDate: earlierDate,
    weightKg: 76.4,
    loggedAt: `${earlierDate}T08:00:00.000Z`,
  });
  await logWeight(db, repo, validOwnerId, {
    diaryDate,
    weightKg: 76.1,
    loggedAt: timestamp,
  });

  // 8. Seed a meal plan & default home preferences
  await generateMealPlan(db, repo, validOwnerId, {
    name: 'Demo Balanced 3-Day Plan',
    startDate: diaryDate,
    daysCount: 3,
    targetCalories: 2300,
    targetProteinG: 165,
    targetCarbsG: 245,
    targetFatG: 70,
    mealsPerDay: 3,
    budgetLevel: 'MEDIUM',
    maxPrepMinutes: 35,
    locale: 'en',
  });

  await saveHomePreferences(db, repo, validOwnerId, {
    compactMode: false,
  });

  // 9. Warm daily & training aggregates and record idempotency receipt
  await rebuildAllDailyAggregates(db, repo, validOwnerId);
  await recomputeTrainingAggregates(db, repo, validOwnerId);

  await db.transaction(async (tx) => {
    await tx.run(
      'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [receiptKey, JSON.stringify({ seededAt: timestamp, diaryDate })],
    );
  });

  const counts = await countWorkspaceEntities(db, repo);
  return {
    ownerId: validOwnerId,
    seeded: true,
    alreadySeeded: false,
    diaryDate,
    counts,
  };
}

function openNodeDatabase(path: string): { db: Database; close(): void } {
  const sqlite = new DatabaseSync(path);
  const writes = new WriteQueue();
  const connection: SqlConnection = {
    exec: async (sql) => {
      sqlite.exec(sql);
    },
    run: async (sql, params: SqlValue[] = []) => {
      sqlite.prepare(sql).run(...params);
    },
    all: async <T>(sql: string, params: SqlValue[] = []) =>
      sqlite.prepare(sql).all(...params) as T[],
    first: async <T>(sql: string, params: SqlValue[] = []) =>
      (sqlite.prepare(sql).get(...params) as T | undefined) ?? null,
  };
  const db: Database = {
    ...connection,
    transaction: <T>(work: (tx: SqlConnection) => Promise<T>) =>
      writes.run(async () => {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const value = await work(connection);
          sqlite.exec('COMMIT');
          return value;
        } catch (error) {
          sqlite.exec('ROLLBACK');
          throw error;
        }
      }),
  };
  return { db, close: () => sqlite.close() };
}

export interface ParsedSeedCliArgs {
  dbPath: string;
  ownerId: string;
  nowIso?: string;
}

const DEFAULT_SEED_OWNER_ID = '00000000-0000-4000-8000-000000000001';

/**
 * Parse CLI arguments for demo workspace seeding (`--db=...`, `--owner=...`, `--now=...`),
 * falling back to `GYMTRACK_SEED_DB` and `GYMTRACK_SEED_OWNER_ID`.
 */
export function parseSeedCliArgs(argv: readonly string[]): ParsedSeedCliArgs {
  let dbPath: string | undefined;
  let ownerId: string | undefined;
  let nowIso: string | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg || !arg.startsWith('--')) continue;

    const eqIndex = arg.indexOf('=');
    const key = eqIndex === -1 ? arg.slice(2) : arg.slice(2, eqIndex);
    const value = eqIndex === -1 ? argv[i + 1] : arg.slice(eqIndex + 1);
    if (eqIndex === -1 && value !== undefined) {
      i += 1;
    }
    if (!value) continue;

    if (key === 'db') {
      dbPath = value;
    } else if (key === 'owner') {
      ownerId = value;
    } else if (key === 'now') {
      nowIso = value;
    }
  }

  return {
    dbPath: dbPath ?? process.env.GYMTRACK_SEED_DB ?? './gymtrack-demo.sqlite',
    ownerId:
      ownerId ?? process.env.GYMTRACK_SEED_OWNER_ID ?? DEFAULT_SEED_OWNER_ID,
    nowIso,
  };
}

/**
 * Execute the demo workspace seeder from CLI arguments. Invoked by
 * `scripts/run-ts.mjs` without side effects during test or library imports.
 */
export async function runCli(
  argv: readonly string[] = process.argv.slice(2),
): Promise<SeedDemoWorkspaceResult> {
  const cli = parseSeedCliArgs(argv);
  const nowIso = cli.nowIso ?? new Date().toISOString();
  const connection = openNodeDatabase(cli.dbPath);

  try {
    await migrate(connection.db);
    const repo = new EntityRepository(connection.db, cli.ownerId, {
      id: randomUUID,
      now: () => nowIso,
    });
    const result = await seedDemoWorkspace(
      connection.db,
      repo,
      cli.ownerId,
      nowIso,
    );
    console.log(JSON.stringify(result, null, 2));
    return result;
  } finally {
    connection.close();
  }
}

function isExecutedDirectly(): boolean {
  const entry = process.argv[1] ?? '';
  return /(?:^|[\\/])seed\.(?:ts|mts|js|mjs|cjs)$/.test(entry);
}

if (isExecutedDirectly()) {
  void runCli(process.argv.slice(2)).catch((error: unknown) => {
    console.error('[GymTrack seed] failed:', error);
    process.exit(1);
  });
}
