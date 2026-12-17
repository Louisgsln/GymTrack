import { z } from 'zod';
import type { Database } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  schemas,
  setTypes,
  type EntityType,
  type Nutrients,
} from '../types/entities';
import { DomainError } from '../utils/errors';
import { invalidateDailyAggregateTx } from './dailyAggregates';

export interface ImportRowError {
  rowNumber: number;
  field?: string;
  message: string;
}

export interface ImportPreviewResult<T> {
  validCount: number;
  errorRows: ImportRowError[];
  items: T[];
}

export interface ImportedNutritionItem {
  diaryDate: string;
  meal: string;
  name: string;
  grams: number | null;
  caloriesKcal: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  fiberG?: number;
  sodiumMg?: number;
  loggedAt?: string;
}

export interface ImportedWorkoutSetItem {
  workoutDate: string;
  workoutTitle: string;
  exerciseName: string;
  primaryMuscle?: string;
  equipment?: string;
  setPosition: number;
  setType: (typeof setTypes)[number];
  weightKg: number;
  reps: number;
  rpe: number | null;
  rir: number | null;
  durationSeconds: number | null;
  distanceMeters: number | null;
  completed: boolean;
}

export interface ImportedJsonEntityItem {
  entityType: EntityType;
  record: Record<string, unknown>;
}

export interface GymTrackJsonImportPreview extends ImportPreviewResult<ImportedJsonEntityItem> {
  schemaVersion: 1;
  nutritionItems: ImportedNutritionItem[];
  workoutItems: ImportedWorkoutSetItem[];
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m! - 1 &&
    dt.getUTCDate() === d
  );
}

const isoDatetimeSchema = z.iso.datetime();

const importedNutritionItemSchema = z.object({
  diaryDate: z.string().refine(isValidCalendarDate, 'INVALID_DATE'),
  meal: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(160),
  grams: z.number().finite().positive().max(50_000).nullable(),
  caloriesKcal: z.number().finite().nonnegative().max(50_000),
  proteinG: z.number().finite().nonnegative().max(5_000).optional(),
  carbsG: z.number().finite().nonnegative().max(5_000).optional(),
  fatG: z.number().finite().nonnegative().max(5_000).optional(),
  fiberG: z.number().finite().nonnegative().max(5_000).optional(),
  sodiumMg: z.number().finite().nonnegative().max(100_000).optional(),
  loggedAt: isoDatetimeSchema.optional(),
});

const importedWorkoutSetItemSchema = z.object({
  workoutDate: z.string().refine(isValidCalendarDate, 'INVALID_DATE'),
  workoutTitle: z.string().trim().min(1).max(160),
  exerciseName: z.string().trim().min(1).max(120),
  primaryMuscle: z.string().trim().min(1).max(80).optional(),
  equipment: z.string().trim().min(1).max(80).optional(),
  setPosition: z.number().int().nonnegative(),
  setType: z.enum(setTypes),
  weightKg: z.number().finite().min(0).max(2000),
  reps: z.number().int().min(0).max(10_000),
  rpe: z.number().min(6).max(10).multipleOf(0.5).nullable(),
  rir: z.number().int().min(0).max(10).nullable(),
  durationSeconds: z.number().finite().nonnegative().nullable(),
  distanceMeters: z.number().finite().nonnegative().nullable(),
  completed: z.boolean(),
});

/**
 * RFC 4180 CSV parser supporting quoted fields, escaped quotes (`""`), and `\r\n` / `\n`.
 */
function parseCsvMatrix(rawText: string): string[][] {
  const text = rawText.replace(/^\uFEFF/, '');
  if (text.trim().length === 0) {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      if (field.length > 0) {
        throw new DomainError('IMPORT_VALIDATION_FAILED');
      }
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') {
        i++;
      }
      row.push(field);
      field = '';
      if (row.some((cell) => cell.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  row.push(field);
  if (row.some((cell) => cell.trim().length > 0)) {
    rows.push(row);
  }

  if (rows.length < 2) {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  return rows;
}

function buildHeaderIndex(
  headerRow: readonly string[],
  aliases: Readonly<Record<string, string>>,
): Map<string, number> {
  const index = new Map<string, number>();
  headerRow.forEach((rawHeader, idx) => {
    const normalized = rawHeader.trim().toLowerCase().replace(/\s+/g, '_');
    const canonical = aliases[normalized] ?? normalized;
    if (canonical.length > 0 && !index.has(canonical)) {
      index.set(canonical, idx);
    }
  });
  return index;
}

function parseOptionalNumber(raw: string | undefined): {
  ok: boolean;
  value?: number;
} {
  if (raw === undefined || raw.trim() === '') {
    return { ok: true, value: undefined };
  }
  const n = Number(raw.trim());
  if (!Number.isFinite(n)) {
    return { ok: false };
  }
  return { ok: true, value: n };
}

const NUTRITION_HEADER_ALIASES: Readonly<Record<string, string>> = {
  date: 'diary_date',
  diary_date: 'diary_date',
  meal: 'meal',
  name: 'name',
  food: 'name',
  food_name: 'name',
  grams: 'grams',
  calories: 'calories_kcal',
  calories_kcal: 'calories_kcal',
  kcal: 'calories_kcal',
  protein: 'protein_g',
  protein_g: 'protein_g',
  carbs: 'carbs_g',
  carbohydrates: 'carbs_g',
  carbs_g: 'carbs_g',
  fat: 'fat_g',
  fat_g: 'fat_g',
  fiber: 'fiber_g',
  fiber_g: 'fiber_g',
  sodium: 'sodium_mg',
  sodium_mg: 'sodium_mg',
  logged_at: 'logged_at',
};

const REQUIRED_NUTRITION_HEADERS = [
  'diary_date',
  'meal',
  'name',
  'calories_kcal',
] as const;

/**
 * Validates a nutrition diary CSV without writing to SQLite (§238).
 * Throws `IMPORT_VALIDATION_FAILED` on invalid CSV structure or missing required headers.
 */
export function previewNutritionCsvImport(
  csvText: string,
): ImportPreviewResult<ImportedNutritionItem> {
  const matrix = parseCsvMatrix(csvText);
  const headerIndex = buildHeaderIndex(matrix[0]!, NUTRITION_HEADER_ALIASES);

  for (const required of REQUIRED_NUTRITION_HEADERS) {
    if (!headerIndex.has(required)) {
      throw new DomainError('IMPORT_VALIDATION_FAILED');
    }
  }

  const items: ImportedNutritionItem[] = [];
  const errorRows: ImportRowError[] = [];

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i]!;
    const rowNumber = i + 1;
    const cell = (col: string): string => {
      const idx = headerIndex.get(col);
      return idx !== undefined ? (row[idx] ?? '').trim() : '';
    };

    const diaryDate = cell('diary_date');
    const meal = cell('meal');
    const name = cell('name');
    const caloriesParsed = parseOptionalNumber(cell('calories_kcal'));
    const gramsParsed = parseOptionalNumber(cell('grams'));
    const proteinParsed = parseOptionalNumber(cell('protein_g'));
    const carbsParsed = parseOptionalNumber(cell('carbs_g'));
    const fatParsed = parseOptionalNumber(cell('fat_g'));
    const fiberParsed = parseOptionalNumber(cell('fiber_g'));
    const sodiumParsed = parseOptionalNumber(cell('sodium_mg'));
    const loggedAtRaw = cell('logged_at');

    if (!caloriesParsed.ok || caloriesParsed.value === undefined) {
      errorRows.push({
        rowNumber,
        field: 'calories_kcal',
        message: 'Invalid or missing calories_kcal value',
      });
      continue;
    }
    if (
      !gramsParsed.ok ||
      !proteinParsed.ok ||
      !carbsParsed.ok ||
      !fatParsed.ok ||
      !fiberParsed.ok ||
      !sodiumParsed.ok
    ) {
      errorRows.push({
        rowNumber,
        field: 'nutrients',
        message: 'Invalid numeric nutrient or gram value',
      });
      continue;
    }

    const candidate: ImportedNutritionItem = {
      diaryDate,
      meal,
      name,
      grams: gramsParsed.value ?? null,
      caloriesKcal: caloriesParsed.value,
      ...(proteinParsed.value !== undefined
        ? { proteinG: proteinParsed.value }
        : {}),
      ...(carbsParsed.value !== undefined ? { carbsG: carbsParsed.value } : {}),
      ...(fatParsed.value !== undefined ? { fatG: fatParsed.value } : {}),
      ...(fiberParsed.value !== undefined ? { fiberG: fiberParsed.value } : {}),
      ...(sodiumParsed.value !== undefined
        ? { sodiumMg: sodiumParsed.value }
        : {}),
      ...(loggedAtRaw.length > 0 ? { loggedAt: loggedAtRaw } : {}),
    };

    const validated = importedNutritionItemSchema.safeParse(candidate);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      errorRows.push({
        rowNumber,
        field: issue?.path.join('.') || undefined,
        message: issue?.message ?? 'Invalid nutrition row',
      });
      continue;
    }

    items.push(validated.data);
  }

  return {
    validCount: items.length,
    errorRows,
    items,
  };
}

const WORKOUT_HEADER_ALIASES: Readonly<Record<string, string>> = {
  date: 'workout_date',
  workout_date: 'workout_date',
  workout: 'workout_title',
  workout_title: 'workout_title',
  exercise: 'exercise_name',
  exercise_name: 'exercise_name',
  primary_muscle: 'primary_muscle',
  muscle: 'primary_muscle',
  equipment: 'equipment',
  set_position: 'set_position',
  set_index: 'set_position',
  set_type: 'set_type',
  type: 'set_type',
  weight: 'weight_kg',
  weight_kg: 'weight_kg',
  reps: 'reps',
  rpe: 'rpe',
  rir: 'rir',
  duration_seconds: 'duration_seconds',
  distance_meters: 'distance_meters',
  completed: 'completed',
};

const REQUIRED_WORKOUT_HEADERS = [
  'workout_date',
  'workout_title',
  'exercise_name',
  'weight_kg',
  'reps',
] as const;

/**
 * Validates a workout CSV without writing to SQLite (§238).
 * Throws `IMPORT_VALIDATION_FAILED` on invalid CSV structure or missing required headers.
 */
export function previewWorkoutCsvImport(
  csvText: string,
): ImportPreviewResult<ImportedWorkoutSetItem> {
  const matrix = parseCsvMatrix(csvText);
  const headerIndex = buildHeaderIndex(matrix[0]!, WORKOUT_HEADER_ALIASES);

  for (const required of REQUIRED_WORKOUT_HEADERS) {
    if (!headerIndex.has(required)) {
      throw new DomainError('IMPORT_VALIDATION_FAILED');
    }
  }

  const items: ImportedWorkoutSetItem[] = [];
  const errorRows: ImportRowError[] = [];

  for (let i = 1; i < matrix.length; i++) {
    const row = matrix[i]!;
    const rowNumber = i + 1;
    const cell = (col: string): string => {
      const idx = headerIndex.get(col);
      return idx !== undefined ? (row[idx] ?? '').trim() : '';
    };

    const weightParsed = parseOptionalNumber(cell('weight_kg'));
    const repsParsed = parseOptionalNumber(cell('reps'));
    const posParsed = parseOptionalNumber(cell('set_position'));
    const rpeParsed = parseOptionalNumber(cell('rpe'));
    const rirParsed = parseOptionalNumber(cell('rir'));
    const durParsed = parseOptionalNumber(cell('duration_seconds'));
    const distParsed = parseOptionalNumber(cell('distance_meters'));

    if (
      !weightParsed.ok ||
      weightParsed.value === undefined ||
      !repsParsed.ok ||
      repsParsed.value === undefined
    ) {
      errorRows.push({
        rowNumber,
        field: 'weight_kg/reps',
        message: 'Invalid or missing weight_kg or reps value',
      });
      continue;
    }
    if (
      !posParsed.ok ||
      !rpeParsed.ok ||
      !rirParsed.ok ||
      !durParsed.ok ||
      !distParsed.ok
    ) {
      errorRows.push({
        rowNumber,
        field: 'metrics',
        message: 'Invalid numeric set metric',
      });
      continue;
    }

    const rawSetType = cell('set_type').toUpperCase();
    const setType = (
      rawSetType.length > 0 ? rawSetType : 'NORMAL'
    ) as ImportedWorkoutSetItem['setType'];
    const completedRaw = cell('completed').toLowerCase();
    const completed =
      completedRaw === '' || completedRaw === 'true' || completedRaw === '1';

    const primaryMuscle = cell('primary_muscle');
    const equipment = cell('equipment');

    const candidate: ImportedWorkoutSetItem = {
      workoutDate: cell('workout_date'),
      workoutTitle: cell('workout_title'),
      exerciseName: cell('exercise_name'),
      ...(primaryMuscle ? { primaryMuscle } : {}),
      ...(equipment ? { equipment } : {}),
      setPosition: posParsed.value ?? i - 1,
      setType,
      weightKg: weightParsed.value,
      reps: repsParsed.value,
      rpe: rpeParsed.value ?? null,
      rir: rirParsed.value ?? null,
      durationSeconds: durParsed.value ?? null,
      distanceMeters: distParsed.value ?? null,
      completed,
    };

    const validated = importedWorkoutSetItemSchema.safeParse(candidate);
    if (!validated.success) {
      const issue = validated.error.issues[0];
      errorRows.push({
        rowNumber,
        field: issue?.path.join('.') || undefined,
        message: issue?.message ?? 'Invalid workout row',
      });
      continue;
    }

    items.push(validated.data);
  }

  return {
    validCount: items.length,
    errorRows,
    items,
  };
}

/**
 * Validates a GymTrack versioned JSON export payload without writing to SQLite (§238).
 * Throws `IMPORT_VALIDATION_FAILED` on malformed JSON, unsupported schemaVersion, or unknown tables.
 */
export function previewGymTrackJsonImport(
  jsonText: string,
): GymTrackJsonImportPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  const envelope = parsed as Record<string, unknown>;
  if (
    envelope.schemaVersion !== 1 ||
    !envelope.data ||
    typeof envelope.data !== 'object' ||
    Array.isArray(envelope.data)
  ) {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  const dataMap = envelope.data as Record<string, unknown>;
  const validEntityTypes = new Set<string>(Object.keys(schemas));

  for (const key of Object.keys(dataMap)) {
    if (!validEntityTypes.has(key) || !Array.isArray(dataMap[key])) {
      throw new DomainError('IMPORT_VALIDATION_FAILED');
    }
  }

  const items: ImportedJsonEntityItem[] = [];
  const errorRows: ImportRowError[] = [];
  const nutritionItems: ImportedNutritionItem[] = [];
  const workoutItems: ImportedWorkoutSetItem[] = [];

  let rowCursor = 0;
  for (const [entityKey, rawList] of Object.entries(dataMap)) {
    const entityType = entityKey as EntityType;
    const schema = schemas[entityType];
    for (const entry of rawList as unknown[]) {
      rowCursor++;
      const check = schema.safeParse(entry);
      if (!check.success) {
        const issue = check.error.issues[0];
        errorRows.push({
          rowNumber: rowCursor,
          field: `${entityType}.${issue?.path.join('.') ?? ''}`,
          message: issue?.message ?? `Invalid ${entityType} record`,
        });
        continue;
      }
      items.push({
        entityType,
        record: check.data as Record<string, unknown>,
      });
    }
  }

  // Extract structured nutrition items from validated food_diary_entries
  for (const item of items) {
    if (item.entityType === 'food_diary_entries') {
      const rec = item.record as {
        diaryDate: string;
        meal: string;
        name: string;
        grams: number | null;
        nutrients: Nutrients;
        loggedAt: string;
      };
      const calories = rec.nutrients.energy_kcal?.value;
      if (calories !== undefined) {
        nutritionItems.push({
          diaryDate: rec.diaryDate,
          meal: rec.meal,
          name: rec.name,
          grams: rec.grams,
          caloriesKcal: calories,
          ...(rec.nutrients.protein !== undefined
            ? { proteinG: rec.nutrients.protein.value }
            : {}),
          ...(rec.nutrients.carbohydrates !== undefined
            ? { carbsG: rec.nutrients.carbohydrates.value }
            : {}),
          ...(rec.nutrients.fat !== undefined
            ? { fatG: rec.nutrients.fat.value }
            : {}),
          ...(rec.nutrients.fiber !== undefined
            ? { fiberG: rec.nutrients.fiber.value }
            : {}),
          ...(rec.nutrients.sodium !== undefined
            ? { sodiumMg: rec.nutrients.sodium.value }
            : {}),
          loggedAt: rec.loggedAt,
        });
      }
    }
  }

  // Extract structured workout set items from validated workouts/exercises/sets
  const workoutById = new Map<
    string,
    { title: string; startedAt: string; status: string }
  >();
  const exerciseById = new Map<
    string,
    { name: string; primaryMuscle: string; equipment: string }
  >();
  const weById = new Map<string, { workoutId: string; exerciseId: string }>();

  for (const item of items) {
    if (item.entityType === 'workouts') {
      const w = item.record as {
        id: string;
        title: string;
        startedAt: string;
        status: string;
      };
      workoutById.set(w.id, w);
    } else if (item.entityType === 'exercises') {
      const e = item.record as {
        id: string;
        name: string;
        primaryMuscle: string;
        equipment: string;
      };
      exerciseById.set(e.id, e);
    } else if (item.entityType === 'workout_exercises') {
      const we = item.record as {
        id: string;
        workoutId: string;
        exerciseId: string;
      };
      weById.set(we.id, we);
    }
  }

  for (const item of items) {
    if (item.entityType === 'workout_sets') {
      const s = item.record as {
        workoutExerciseId: string;
        position: number;
        type: (typeof setTypes)[number];
        weightKg: number;
        reps: number;
        rpe: number | null;
        rir: number | null;
        durationSeconds: number | null;
        distanceMeters: number | null;
        completedAt: string | null;
      };
      const we = weById.get(s.workoutExerciseId);
      const workout = we ? workoutById.get(we.workoutId) : undefined;
      const exercise = we ? exerciseById.get(we.exerciseId) : undefined;
      if (workout && exercise) {
        workoutItems.push({
          workoutDate: workout.startedAt.slice(0, 10),
          workoutTitle: workout.title,
          exerciseName: exercise.name,
          primaryMuscle: exercise.primaryMuscle,
          equipment: exercise.equipment,
          setPosition: s.position,
          setType: s.type,
          weightKg: s.weightKg,
          reps: s.reps,
          rpe: s.rpe,
          rir: s.rir,
          durationSeconds: s.durationSeconds,
          distanceMeters: s.distanceMeters,
          completed: Boolean(s.completedAt),
        });
      }
    }
  }

  return {
    schemaVersion: 1,
    validCount: items.length,
    errorRows,
    items,
    nutritionItems,
    workoutItems,
  };
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

export interface CommitNutritionImportResult {
  importedCount: number;
  entryIds: string[];
}

/**
 * Atomically commits validated nutrition items in a single SQLite transaction (§238).
 * Any validation or database failure rolls back the entire batch.
 */
export async function commitNutritionImport(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  items: readonly ImportedNutritionItem[],
): Promise<CommitNutritionImportResult> {
  assertOwner(repo, ownerId);
  if (items.length === 0) {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  return db.transaction(async (tx) => {
    const entryIds: string[] = [];
    const affectedDates = new Set<string>();
    for (const rawItem of items) {
      const parsed = importedNutritionItemSchema.safeParse(rawItem);
      if (!parsed.success) {
        throw new DomainError('IMPORT_VALIDATION_FAILED');
      }
      const item = parsed.data;
      const nutrients: Nutrients = {
        energy_kcal: { value: item.caloriesKcal, unit: 'kcal' },
        ...(item.proteinG !== undefined
          ? { protein: { value: item.proteinG, unit: 'g' } }
          : {}),
        ...(item.carbsG !== undefined
          ? { carbohydrates: { value: item.carbsG, unit: 'g' } }
          : {}),
        ...(item.fatG !== undefined
          ? { fat: { value: item.fatG, unit: 'g' } }
          : {}),
        ...(item.fiberG !== undefined
          ? { fiber: { value: item.fiberG, unit: 'g' } }
          : {}),
        ...(item.sodiumMg !== undefined
          ? { sodium: { value: item.sodiumMg, unit: 'mg' } }
          : {}),
      };

      const base = repo.base();
      const saved = await repo.save(
        'food_diary_entries',
        {
          ...base,
          diaryDate: item.diaryDate,
          meal: item.meal,
          name: item.name,
          grams: item.grams,
          source: item.grams !== null ? 'CUSTOM' : 'QUICK_ADD',
          foodId: null,
          nutrients,
          loggedAt: item.loggedAt ?? base.createdAt,
          deletedAt: null,
        },
        tx,
      );
      entryIds.push(saved.id);
      affectedDates.add(item.diaryDate);
    }

    if (affectedDates.size > 0) {
      await invalidateDailyAggregateTx(tx, ownerId, [...affectedDates]);
    }

    return {
      importedCount: entryIds.length,
      entryIds,
    };
  });
}

export interface CommitWorkoutImportResult {
  workoutsImported: number;
  exercisesCreated: number;
  setsImported: number;
  workoutIds: string[];
}

/**
 * Atomically commits validated workout set items in a single SQLite transaction (§238).
 * Groups rows by `(workoutDate, workoutTitle)` and `(exerciseName)`, creating missing
 * imported exercises as needed. Any error rolls back the entire batch cleanly.
 */
export async function commitWorkoutImport(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  items: readonly ImportedWorkoutSetItem[],
): Promise<CommitWorkoutImportResult> {
  assertOwner(repo, ownerId);
  if (items.length === 0) {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  return db.transaction(async (tx) => {
    const validatedItems: ImportedWorkoutSetItem[] = [];
    for (const rawItem of items) {
      const parsed = importedWorkoutSetItemSchema.safeParse(rawItem);
      if (!parsed.success) {
        throw new DomainError('IMPORT_VALIDATION_FAILED');
      }
      validatedItems.push(parsed.data);
    }

    const existingExercises = await repo.list('exercises', tx);
    const exerciseByNormalizedName = new Map(
      existingExercises.map((ex) => [ex.name.trim().toLowerCase(), ex]),
    );

    const workoutGroups = new Map<string, ImportedWorkoutSetItem[]>();
    for (const item of validatedItems) {
      const key = `${item.workoutDate}::${item.workoutTitle.trim()}`;
      const list = workoutGroups.get(key) ?? [];
      list.push(item);
      workoutGroups.set(key, list);
    }

    const workoutIds: string[] = [];
    const affectedDates = new Set<string>();
    let exercisesCreated = 0;
    let setsImported = 0;

    for (const groupItems of workoutGroups.values()) {
      const first = groupItems[0]!;
      affectedDates.add(first.workoutDate);
      const startedAt = `${first.workoutDate}T12:00:00.000Z`;
      const finishedAt = `${first.workoutDate}T13:00:00.000Z`;

      const workout = await repo.save(
        'workouts',
        {
          ...repo.base(),
          title: first.workoutTitle,
          startedAt,
          finishedAt,
          status: 'FINISHED',
          privacy: 'PRIVATE',
          notes: '',
          routineId: null,
          restEndsAt: null,
        },
        tx,
      );
      workoutIds.push(workout.id);

      const exerciseOrder: string[] = [];
      const setsByExerciseKey = new Map<string, ImportedWorkoutSetItem[]>();
      for (const item of groupItems) {
        const normName = item.exerciseName.trim().toLowerCase();
        if (!setsByExerciseKey.has(normName)) {
          exerciseOrder.push(normName);
          setsByExerciseKey.set(normName, []);
        }
        setsByExerciseKey.get(normName)!.push(item);
      }

      for (let exIdx = 0; exIdx < exerciseOrder.length; exIdx++) {
        const normName = exerciseOrder[exIdx]!;
        const exerciseSets = setsByExerciseKey.get(normName)!;
        const sample = exerciseSets[0]!;

        let exercise = exerciseByNormalizedName.get(normName);
        if (!exercise) {
          exercise = await repo.save(
            'exercises',
            {
              ...repo.base(),
              name: sample.exerciseName,
              source: 'IMPORTED',
              primaryMuscle: sample.primaryMuscle ?? 'full_body',
              secondaryMuscles: [],
              equipment: sample.equipment ?? 'other',
              trackingType: 'WEIGHT_REPS',
              instructions: '',
              defaultRestSeconds: 90,
            },
            tx,
          );
          exerciseByNormalizedName.set(normName, exercise);
          exercisesCreated++;
        }

        const workoutExercise = await repo.save(
          'workout_exercises',
          {
            ...repo.base(),
            workoutId: workout.id,
            exerciseId: exercise.id,
            position: exIdx,
            notes: '',
            supersetGroupId: null,
            restSeconds: null,
          },
          tx,
        );

        const sortedSets = [...exerciseSets].sort(
          (a, b) => a.setPosition - b.setPosition,
        );
        for (let sIdx = 0; sIdx < sortedSets.length; sIdx++) {
          const s = sortedSets[sIdx]!;
          await repo.save(
            'workout_sets',
            {
              ...repo.base(),
              workoutExerciseId: workoutExercise.id,
              position: sIdx,
              type: s.setType,
              weightKg: s.weightKg,
              reps: s.reps,
              rpe: s.rpe,
              rir: s.rir,
              durationSeconds: s.durationSeconds,
              distanceMeters: s.distanceMeters,
              completedAt: s.completed ? finishedAt : null,
              deletedAt: null,
            },
            tx,
          );
          setsImported++;
        }
      }
    }

    if (affectedDates.size > 0) {
      await invalidateDailyAggregateTx(tx, ownerId, [...affectedDates]);
    }

    return {
      workoutsImported: workoutIds.length,
      exercisesCreated,
      setsImported,
      workoutIds,
    };
  });
}
