import { palettes } from '../theme/colors';
import { APP_NAME } from '../constants/brand';
import type { Database, SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import { isPullOnlyEntityType, SYNCABLE_ENTITY_ORDER } from '../types/authSync';
import { schemas, type Entities, type EntityType } from '../types/entities';
import { DomainError } from '../utils/errors';
import { localDay } from '../features/history/dates';
import { invalidateDailyAggregateTx } from './dailyAggregates';

let webFontFacesLoader: ((standalone?: boolean) => string) | null = null;

/**
 * Registers a preloaded `webFontFaces` renderer (used by `web/server.ts` so
 * Vite SSR CLI subprocesses don't run dynamic `import()` after Vite closes,
 * while keeping mobile cold start completely free of `webFonts.json`).
 */
export function registerWebFontFaces(
  fn: (standalone?: boolean) => string,
): void {
  webFontFacesLoader = fn;
}

async function loadWebFontFaces(standalone = false): Promise<string> {
  if (webFontFacesLoader) return webFontFacesLoader(standalone);
  const { webFontFaces } = await import('../theme/webTypography');
  webFontFacesLoader = webFontFaces;
  return webFontFaces(standalone);
}

export const SENSITIVE_HEALTH_EXPORT_TABLES: readonly EntityType[] = [
  'optional_medication_logs',
  'optional_side_effect_logs',
] as const;

export const PRIVATE_NOTE_EXPORT_TABLES: readonly EntityType[] = [
  'food_notes',
] as const;

const SENSITIVE_HEALTH_SET = new Set<EntityType>(
  SENSITIVE_HEALTH_EXPORT_TABLES,
);
const PRIVATE_NOTE_SET = new Set<EntityType>(PRIVATE_NOTE_EXPORT_TABLES);

export interface ExportUserDataJsonOptions {
  includeSensitiveHealth?: boolean;
  includePrivateNotes?: boolean;
  /** When true, also embeds unmodified static `GYMTRACK` catalog exercises (default false to keep exports compact). */
  includeStaticCatalogExercises?: boolean;
  nowIso?: string;
}

export interface UserDataExportJson {
  schemaVersion: 1;
  appName: string;
  exportedAt: string;
  ownerId: string;
  options: {
    includeSensitiveHealth: boolean;
    includePrivateNotes: boolean;
  };
  excludedTables: EntityType[];
  entityCounts: Record<string, number>;
  data: Partial<Record<EntityType, Record<string, unknown>[]>>;
}

function isRecordDeleted(record: Record<string, unknown>): boolean {
  return record.deletedAt !== undefined && record.deletedAt !== null;
}

/**
 * Exports structured versioned JSON across all owner tables (§182).
 * STRICTLY EXCLUDES `optional_medication_logs`, `optional_side_effect_logs`,
 * and `food_notes` (and private diary notes) by default unless explicitly opted in.
 */
export async function exportUserDataJson(
  db: Database,
  ownerId: string,
  options?: ExportUserDataJsonOptions,
): Promise<UserDataExportJson> {
  if (!ownerId || ownerId.trim().length === 0) {
    throw new DomainError('EXPORT_FAILED');
  }

  const includeSensitiveHealth = options?.includeSensitiveHealth === true;
  const includePrivateNotes = options?.includePrivateNotes === true;
  const includeStaticCatalogExercises =
    options?.includeStaticCatalogExercises === true;
  const exportedAt = options?.nowIso ?? new Date().toISOString();

  const excludedTables: EntityType[] = [];
  const entityCounts: Record<string, number> = {};
  const data: Partial<Record<EntityType, Record<string, unknown>[]>> = {};

  for (const table of SYNCABLE_ENTITY_ORDER) {
    if (SENSITIVE_HEALTH_SET.has(table) && !includeSensitiveHealth) {
      excludedTables.push(table);
      continue;
    }
    if (PRIVATE_NOTE_SET.has(table) && !includePrivateNotes) {
      excludedTables.push(table);
      continue;
    }

    const rows = await db.all<{ payload: string }>(
      `SELECT payload FROM ${table} WHERE owner_id = ? ORDER BY rowid`,
      [ownerId],
    );

    const parsedRows: Record<string, unknown>[] = [];
    for (const row of rows) {
      const parsed = JSON.parse(row.payload) as Record<string, unknown>;
      if (isRecordDeleted(parsed)) {
        continue;
      }
      if (
        table === 'exercises' &&
        !includeStaticCatalogExercises &&
        parsed.source === 'GYMTRACK' &&
        (typeof parsed.revision !== 'number' || parsed.revision <= 1)
      ) {
        continue;
      }
      if (table === 'food_diary_entries' && !includePrivateNotes) {
        const sanitized = { ...parsed };
        delete sanitized.note;
        parsedRows.push(sanitized);
      } else {
        parsedRows.push(parsed);
      }
    }

    data[table] = parsedRows;
    entityCounts[table] = parsedRows.length;
  }

  return {
    schemaVersion: 1,
    appName: APP_NAME,
    exportedAt,
    ownerId,
    options: {
      includeSensitiveHealth,
      includePrivateNotes,
    },
    excludedTables,
    entityCounts,
    data,
  };
}

export function serializeUserDataExportJson(
  exportPayload: UserDataExportJson,
  options?: { pretty?: boolean },
): string {
  return options?.pretty
    ? JSON.stringify(exportPayload, null, 2)
    : JSON.stringify(exportPayload);
}

const SYNCABLE_TABLE_SET = new Set<string>(SYNCABLE_ENTITY_ORDER);

const FOREIGN_ID_FIELDS: readonly string[] = [
  'exerciseId',
  'workoutId',
  'workoutExerciseId',
  'folderId',
  'routineId',
  'routineExerciseId',
  'programId',
  'supersetGroupId',
  'mealSlotId',
  'foodId',
  'savedMealId',
  'recipeId',
  'measurementTypeId',
  'fastingPlanId',
  'planId',
  'mealPlanId',
  'mealPlanDayId',
  'groceryListId',
  'groupId',
  'groupPostId',
  'postId',
  'permissionId',
  'accessLinkId',
];

export interface ImportExportedDataOptions {
  /** Whether to restore sensitive health tables if present in the JSON (default true). */
  includeSensitiveHealth?: boolean;
  /** Whether to restore private notes tables/fields if present in the JSON (default true). */
  includePrivateNotes?: boolean;
}

export interface ImportExportedDataResult {
  importedCount: number;
  skippedCount: number;
  importedByTable: Partial<Record<EntityType, number>>;
}

function remapForeignRefs(
  record: Record<string, unknown>,
  idMap: ReadonlyMap<string, string>,
): Record<string, unknown> {
  let mutated = false;
  const copy: Record<string, unknown> = { ...record };
  for (const field of FOREIGN_ID_FIELDS) {
    const val = copy[field];
    if (typeof val === 'string') {
      const mapped = idMap.get(val);
      if (mapped && mapped !== val) {
        copy[field] = mapped;
        mutated = true;
      }
    }
  }
  return mutated ? copy : record;
}

async function ensureExerciseExistsForImport(
  repo: EntityRepository,
  exerciseId: string,
  tx: SqlConnection,
): Promise<void> {
  const existing = await tx.first<{ owner_id: string }>(
    'SELECT owner_id FROM exercises WHERE id = ?',
    [exerciseId],
  );
  if (existing && existing.owner_id === repo.ownerId) return;
  if (existing && existing.owner_id !== repo.ownerId) return;
  const now = repo.runtime.now();
  await repo.save(
    'exercises',
    {
      id: exerciseId,
      ownerId: repo.ownerId,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      name: 'Imported Exercise',
      primaryMuscle: 'full_body',
      secondaryMuscles: [],
      equipment: 'other',
      trackingType: 'WEIGHT_REPS',
      instructions: '',
      defaultRestSeconds: 90,
      source: 'IMPORTED',
    },
    tx,
  );
}

/**
 * Restores all domains present in a GymTrack GDPR JSON export atomically in
 * FK-safe order (`SYNCABLE_ENTITY_ORDER`): workouts, sets, routines, folders,
 * programs, nutrition diary, meal slots, custom foods, recipes, saved meals,
 * nutrition goals, weight entries, body measurements, water logs, step/activity
 * entries, daily completions, fasting, meal plans, grocery lists, pantry, etc.
 * Pull-only billing tables (`subscriptions`, `entitlements`) are strictly ignored.
 */
export async function importExportedData(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  rawOrPayload: string | UserDataExportJson,
  options?: ImportExportedDataOptions,
): Promise<ImportExportedDataResult> {
  assertOwner(repo, ownerId);

  let parsedPayload: unknown;
  if (typeof rawOrPayload === 'string') {
    try {
      parsedPayload = JSON.parse(rawOrPayload);
    } catch {
      throw new DomainError('IMPORT_VALIDATION_FAILED');
    }
  } else {
    parsedPayload = rawOrPayload;
  }

  if (
    !parsedPayload ||
    typeof parsedPayload !== 'object' ||
    Array.isArray(parsedPayload)
  ) {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  const envelope = parsedPayload as Record<string, unknown>;
  if (
    envelope.schemaVersion !== 1 ||
    !envelope.data ||
    typeof envelope.data !== 'object' ||
    Array.isArray(envelope.data)
  ) {
    throw new DomainError('IMPORT_VALIDATION_FAILED');
  }

  const rawData = envelope.data as Record<string, unknown>;
  for (const key of Object.keys(rawData)) {
    if (!SYNCABLE_TABLE_SET.has(key)) {
      throw new DomainError('IMPORT_VALIDATION_FAILED');
    }
    if (!Array.isArray(rawData[key])) {
      throw new DomainError('IMPORT_VALIDATION_FAILED');
    }
  }

  const includeSensitiveHealth = options?.includeSensitiveHealth !== false;
  const includePrivateNotes = options?.includePrivateNotes !== false;

  // Validate every record against its Zod schema before touching SQLite.
  const validatedByTable = new Map<EntityType, Record<string, unknown>[]>();
  for (const table of SYNCABLE_ENTITY_ORDER) {
    if (isPullOnlyEntityType(table)) continue;
    if (SENSITIVE_HEALTH_SET.has(table) && !includeSensitiveHealth) continue;
    if (PRIVATE_NOTE_SET.has(table) && !includePrivateNotes) continue;

    const list = rawData[table];
    if (!Array.isArray(list) || list.length === 0) continue;

    const schema = schemas[table];
    const records: Record<string, unknown>[] = [];
    for (const rawItem of list) {
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        throw new DomainError('IMPORT_VALIDATION_FAILED');
      }
      const candidate: Record<string, unknown> = {
        ...(rawItem as Record<string, unknown>),
        ownerId,
        revision: 1,
      };
      if (table === 'food_diary_entries' && !includePrivateNotes) {
        delete candidate.note;
      }
      const parsed = schema.safeParse(candidate);
      if (!parsed.success) {
        throw new DomainError('IMPORT_VALIDATION_FAILED');
      }
      records.push(parsed.data as Record<string, unknown>);
    }
    validatedByTable.set(table, records);
  }

  let importedCount = 0;
  let skippedCount = 0;
  const importedByTable: Partial<Record<EntityType, number>> = {};

  await db.transaction(async (tx) => {
    const idMap = new Map<string, string>();
    const now = repo.runtime.now();
    const affectedAggregateDates = new Set<string>();
    let invalidateAllAggregates = false;

    // Preload existing natural keys to avoid UNIQUE constraint collisions on
    // re-import or restore onto an account with default slots/types/profile.
    const existingActiveProfile = await tx.first<{ id: string }>(
      `SELECT id FROM user_profiles WHERE owner_id = ? AND deleted_at IS NULL LIMIT 1`,
      [ownerId],
    );
    const existingHomePrefs = await tx.first<{ id: string }>(
      `SELECT id FROM home_preferences WHERE owner_id = ? AND deleted_at IS NULL LIMIT 1`,
      [ownerId],
    );
    const existingActiveWorkout = await tx.first<{ id: string }>(
      `SELECT id FROM workouts WHERE owner_id = ? AND status = 'ACTIVE' LIMIT 1`,
      [ownerId],
    );
    const existingActiveFast = await tx.first<{ id: string }>(
      `SELECT id FROM fasting_logs WHERE owner_id = ? AND status = 'ACTIVE' AND deleted_at IS NULL LIMIT 1`,
      [ownerId],
    );

    const existingMealSlotsByKey = new Map<string, string>();
    for (const row of await tx.all<{ id: string; payload: string }>(
      `SELECT id, payload FROM meal_slots WHERE owner_id = ? AND deleted_at IS NULL`,
      [ownerId],
    )) {
      const slot = JSON.parse(row.payload) as { key?: string };
      if (slot.key) existingMealSlotsByKey.set(slot.key, row.id);
    }

    const existingMeasTypesByKey = new Map<string, string>();
    for (const row of await tx.all<{ id: string; payload: string }>(
      `SELECT id, payload FROM measurement_types WHERE owner_id = ? AND deleted_at IS NULL`,
      [ownerId],
    )) {
      const mt = JSON.parse(row.payload) as { key?: string };
      if (mt.key) existingMeasTypesByKey.set(mt.key, row.id);
    }

    const existingCompletionDates = new Set<string>(
      (
        await tx.all<{ diary_date: string }>(
          `SELECT diary_date FROM daily_completions WHERE owner_id = ? AND deleted_at IS NULL`,
          [ownerId],
        )
      ).map((r) => r.diary_date),
    );

    const existingOverrideDates = new Set<string>(
      (
        await tx.all<{ diary_date: string }>(
          `SELECT diary_date FROM daily_nutrition_overrides WHERE owner_id = ? AND deleted_at IS NULL`,
          [ownerId],
        )
      ).map((r) => r.diary_date),
    );

    let hasActiveProfile = Boolean(existingActiveProfile);
    let hasHomePrefs = Boolean(existingHomePrefs);
    let hasActiveWorkout = Boolean(existingActiveWorkout);
    let hasActiveFast = Boolean(existingActiveFast);

    for (const table of SYNCABLE_ENTITY_ORDER) {
      const records = validatedByTable.get(table);
      if (!records?.length) continue;

      let tableImported = 0;
      for (const rawRecord of records) {
        const originalId = String(rawRecord.id);
        let record = remapForeignRefs(rawRecord, idMap);

        // Skip if this exact entity ID already exists for this owner
        const existingRow = await tx.first<{ owner_id: string }>(
          `SELECT owner_id FROM ${table} WHERE id = ?`,
          [originalId],
        );
        if (existingRow) {
          if (existingRow.owner_id === ownerId) {
            skippedCount += 1;
            continue;
          }
          // Owned by another owner in the same DB -> assign fresh UUID and record mapping
          const newId = repo.runtime.id();
          idMap.set(originalId, newId);
          record = { ...record, id: newId };
        }

        // Handle singleton/natural-key unique indexes cleanly
        if (table === 'user_profiles' && !record.deletedAt) {
          if (hasActiveProfile) {
            skippedCount += 1;
            continue;
          }
          hasActiveProfile = true;
        }
        if (table === 'home_preferences' && !record.deletedAt) {
          if (hasHomePrefs) {
            skippedCount += 1;
            continue;
          }
          hasHomePrefs = true;
        }
        if (table === 'meal_slots' && !record.deletedAt) {
          const slotKey = typeof record.key === 'string' ? record.key : null;
          if (slotKey && existingMealSlotsByKey.has(slotKey)) {
            idMap.set(originalId, existingMealSlotsByKey.get(slotKey)!);
            skippedCount += 1;
            continue;
          }
          if (slotKey) existingMealSlotsByKey.set(slotKey, String(record.id));
        }
        if (table === 'measurement_types' && !record.deletedAt) {
          const typeKey = typeof record.key === 'string' ? record.key : null;
          if (typeKey && existingMeasTypesByKey.has(typeKey)) {
            idMap.set(originalId, existingMeasTypesByKey.get(typeKey)!);
            skippedCount += 1;
            continue;
          }
          if (typeKey) existingMeasTypesByKey.set(typeKey, String(record.id));
        }
        if (table === 'daily_completions' && !record.deletedAt) {
          const d =
            typeof record.diaryDate === 'string' ? record.diaryDate : '';
          if (d && existingCompletionDates.has(d)) {
            skippedCount += 1;
            continue;
          }
          if (d) existingCompletionDates.add(d);
        }
        if (table === 'daily_nutrition_overrides' && !record.deletedAt) {
          const d =
            typeof record.diaryDate === 'string' ? record.diaryDate : '';
          if (d && existingOverrideDates.has(d)) {
            skippedCount += 1;
            continue;
          }
          if (d) existingOverrideDates.add(d);
        }
        if (table === 'workouts' && record.status === 'ACTIVE') {
          if (hasActiveWorkout) {
            record = {
              ...record,
              status: 'FINISHED',
              finishedAt: record.finishedAt ?? record.updatedAt ?? now,
              restEndsAt: null,
            };
          } else {
            hasActiveWorkout = true;
          }
        }
        if (
          table === 'fasting_logs' &&
          record.status === 'ACTIVE' &&
          !record.deletedAt
        ) {
          if (hasActiveFast) {
            record = {
              ...record,
              status: 'COMPLETED',
              endedAt: record.endedAt ?? record.updatedAt ?? now,
            };
          } else {
            hasActiveFast = true;
          }
        }

        // Ensure referenced static catalog exercises (excluded from compact JSON) exist before inserting child rows
        if (
          (table === 'workout_exercises' || table === 'routine_exercises') &&
          typeof record.exerciseId === 'string'
        ) {
          await ensureExerciseExistsForImport(repo, record.exerciseId, tx);
        }

        await repo.save(table, record as unknown as Entities[typeof table], tx);
        if (
          table === 'food_diary_entries' ||
          table === 'water_logs' ||
          table === 'activity_entries' ||
          table === 'step_entries' ||
          table === 'weight_entries' ||
          table === 'daily_completions'
        ) {
          if (typeof record.diaryDate === 'string' && record.diaryDate) {
            affectedAggregateDates.add(record.diaryDate);
          }
        } else if (table === 'workouts') {
          if (typeof record.startedAt === 'string' && record.startedAt) {
            affectedAggregateDates.add(localDay(record.startedAt));
          }
        } else if (table === 'workout_exercises' || table === 'workout_sets') {
          invalidateAllAggregates = true;
        }
        tableImported += 1;
        importedCount += 1;
      }

      if (tableImported > 0) {
        importedByTable[table] = tableImported;
      }
    }

    if (invalidateAllAggregates) {
      await tx.run('DELETE FROM daily_aggregates WHERE owner_id = ?', [
        ownerId,
      ]);
    } else if (affectedAggregateDates.size > 0) {
      await invalidateDailyAggregateTx(tx, ownerId, [
        ...affectedAggregateDates,
      ]);
    }
  });

  return {
    importedCount,
    skippedCount,
    importedByTable,
  };
}

const FORMULA_INJECTION_PREFIX = /^[=+\-@\t\r]/;

/**
 * RFC 4180 CSV cell escaping with formula-injection neutralization (§182).
 * Prefixes leading `=`, `+`, `-`, `@` (as well as tab/CR) with a single quote `'`.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  let text = String(value);
  if (text.length > 0 && FORMULA_INJECTION_PREFIX.test(text)) {
    text = `'${text}`;
  }
  if (
    text.includes(',') ||
    text.includes('"') ||
    text.includes('\n') ||
    text.includes('\r')
  ) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function buildCsv(
  headers: readonly string[],
  rows: readonly (readonly unknown[])[],
): string {
  const lines: string[] = [headers.map(sanitizeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(sanitizeCsvCell).join(','));
  }
  return lines.join('\r\n');
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

export const DIARY_CSV_HEADERS = [
  'diary_date',
  'meal',
  'name',
  'grams',
  'calories_kcal',
  'protein_g',
  'carbs_g',
  'fat_g',
  'fiber_g',
  'sodium_mg',
  'source',
  'logged_at',
] as const;

/**
 * Exports the owner's food diary entries as RFC 4180 CSV with formula-injection
 * neutralization (§182). Excludes soft-deleted entries and private notes.
 */
export async function exportDiaryCsv(
  repo: EntityRepository,
  ownerId: string,
): Promise<string> {
  assertOwner(repo, ownerId);
  const entries = (await repo.list('food_diary_entries'))
    .filter((entry) => !entry.deletedAt)
    .sort((a, b) => {
      const byDate = a.diaryDate.localeCompare(b.diaryDate);
      if (byDate !== 0) return byDate;
      return a.loggedAt.localeCompare(b.loggedAt);
    });

  const rows = entries.map((entry) => [
    entry.diaryDate,
    entry.meal,
    entry.name,
    entry.grams ?? '',
    entry.nutrients.energy_kcal?.value ?? '',
    entry.nutrients.protein?.value ?? '',
    entry.nutrients.carbohydrates?.value ?? '',
    entry.nutrients.fat?.value ?? '',
    entry.nutrients.fiber?.value ?? '',
    entry.nutrients.sodium?.value ?? '',
    entry.source,
    entry.loggedAt,
  ]);

  return buildCsv(DIARY_CSV_HEADERS, rows);
}

export const WORKOUTS_CSV_HEADERS = [
  'workout_date',
  'workout_title',
  'status',
  'exercise_name',
  'primary_muscle',
  'equipment',
  'set_position',
  'set_type',
  'weight_kg',
  'reps',
  'rpe',
  'rir',
  'duration_seconds',
  'distance_meters',
  'completed',
] as const;

/**
 * Exports the owner's workouts and sets as RFC 4180 CSV with formula-injection
 * neutralization (§182). Excludes discarded workouts and deleted sets.
 */
export async function exportWorkoutsCsv(
  repo: EntityRepository,
  ownerId: string,
): Promise<string> {
  assertOwner(repo, ownerId);

  const [workouts, exercises, workoutExercises, workoutSets] =
    await Promise.all([
      repo.list('workouts'),
      repo.list('exercises'),
      repo.list('workout_exercises'),
      repo.list('workout_sets'),
    ]);

  const exerciseById = new Map(
    exercises.map((exercise) => [exercise.id, exercise]),
  );
  const weByWorkout = new Map<string, typeof workoutExercises>();
  for (const we of workoutExercises) {
    if (we.deletedAt) continue;
    const list = weByWorkout.get(we.workoutId) ?? [];
    list.push(we);
    weByWorkout.set(we.workoutId, list);
  }
  const setsByWe = new Map<string, typeof workoutSets>();
  for (const set of workoutSets) {
    if (set.deletedAt) continue;
    const list = setsByWe.get(set.workoutExerciseId) ?? [];
    list.push(set);
    setsByWe.set(set.workoutExerciseId, list);
  }

  const activeWorkouts = workouts
    .filter((workout) => workout.status !== 'DISCARDED')
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const rows: unknown[][] = [];
  for (const workout of activeWorkouts) {
    const workoutDate = localDay(workout.startedAt);
    const items = (weByWorkout.get(workout.id) ?? []).sort(
      (a, b) => a.position - b.position,
    );
    for (const item of items) {
      const exercise = exerciseById.get(item.exerciseId);
      const sets = (setsByWe.get(item.id) ?? []).sort(
        (a, b) => a.position - b.position,
      );
      for (const set of sets) {
        rows.push([
          workoutDate,
          workout.title,
          workout.status,
          exercise?.name ?? 'Unknown Exercise',
          exercise?.primaryMuscle ?? '',
          exercise?.equipment ?? '',
          set.position,
          set.type,
          set.weightKg,
          set.reps,
          set.rpe ?? '',
          set.rir ?? '',
          set.durationSeconds ?? '',
          set.distanceMeters ?? '',
          set.completedAt ? 'true' : 'false',
        ]);
      }
    }
  }

  return buildCsv(WORKOUTS_CSV_HEADERS, rows);
}

/**
 * Escapes HTML special characters to neutralize XSS in printable reports (§183).
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function assertValidCalendarDate(dateStr: string): void {
  if (!ISO_DATE_RE.test(dateStr)) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d!));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() !== m! - 1 ||
    dt.getUTCDate() !== d
  ) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
}

function nextIsoDay(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + 1));
  return dt.toISOString().slice(0, 10);
}

function computeLongestStreak(sortedUniqueDates: readonly string[]): number {
  if (sortedUniqueDates.length === 0) return 0;
  let longest = 1;
  let current = 1;
  for (let i = 1; i < sortedUniqueDates.length; i++) {
    if (nextIsoDay(sortedUniqueDates[i - 1]!) === sortedUniqueDates[i]) {
      current++;
      if (current > longest) longest = current;
    } else {
      current = 1;
    }
  }
  return longest;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export interface PrintableReportOptions {
  startDate: string;
  endDate: string;
  locale: 'fr' | 'en';
}

/**
 * Generates a self-contained printable HTML summary of workouts, volume,
 * nutrition averages, weight trend, hydration, and streaks (§183).
 * Escapes all user strings against XSS and strictly excludes sensitive health
 * (`optional_medication_logs`, `optional_side_effect_logs`) and private notes (`food_notes`).
 */
export async function generatePrintableReportHtml(
  _db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: PrintableReportOptions,
): Promise<string> {
  assertOwner(repo, ownerId);
  assertValidCalendarDate(options.startDate);
  assertValidCalendarDate(options.endDate);
  if (options.startDate > options.endDate) {
    throw new DomainError('INVALID_DATE_RANGE');
  }

  const { startDate, endDate, locale } = options;

  const [
    profiles,
    workouts,
    workoutExercises,
    workoutSets,
    diaryEntries,
    weightEntries,
    waterLogs,
    dailyCompletions,
  ] = await Promise.all([
    repo.list('user_profiles'),
    repo.list('workouts'),
    repo.list('workout_exercises'),
    repo.list('workout_sets'),
    repo.list('food_diary_entries'),
    repo.list('weight_entries'),
    repo.list('water_logs'),
    repo.list('daily_completions'),
  ]);

  const activeProfile = profiles.find((p) => !p.deletedAt);
  const displayName = activeProfile?.displayName ?? '';

  // Workouts & working volume within range
  const rangeWorkouts = workouts
    .filter((w) => {
      if (w.status !== 'FINISHED') return false;
      const d = localDay(w.startedAt);
      return d >= startDate && d <= endDate;
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const weByWorkout = new Map<string, string[]>();
  for (const we of workoutExercises) {
    if (we.deletedAt) continue;
    const ids = weByWorkout.get(we.workoutId) ?? [];
    ids.push(we.id);
    weByWorkout.set(we.workoutId, ids);
  }
  const setsByWe = new Map<string, typeof workoutSets>();
  for (const set of workoutSets) {
    if (set.deletedAt || !set.completedAt) continue;
    const list = setsByWe.get(set.workoutExerciseId) ?? [];
    list.push(set);
    setsByWe.set(set.workoutExerciseId, list);
  }

  let totalVolumeKg = 0;
  let totalCompletedSets = 0;
  const workoutRows = rangeWorkouts.map((workout) => {
    const weIds = weByWorkout.get(workout.id) ?? [];
    let workoutSetsCount = 0;
    let workoutVolume = 0;
    for (const weId of weIds) {
      for (const set of setsByWe.get(weId) ?? []) {
        workoutSetsCount++;
        if (set.type !== 'WARMUP') {
          workoutVolume += set.weightKg * set.reps;
        }
      }
    }
    totalCompletedSets += workoutSetsCount;
    totalVolumeKg += workoutVolume;
    return {
      date: localDay(workout.startedAt),
      title: workout.title,
      setsCount: workoutSetsCount,
      volumeKg: round1(workoutVolume),
    };
  });

  // Nutrition daily averages within range (never touching food_notes or diary notes)
  const rangeDiary = diaryEntries.filter(
    (entry) =>
      !entry.deletedAt &&
      entry.diaryDate >= startDate &&
      entry.diaryDate <= endDate,
  );
  const nutritionByDay = new Map<
    string,
    { calories: number; protein: number; carbs: number; fat: number }
  >();
  for (const entry of rangeDiary) {
    const acc = nutritionByDay.get(entry.diaryDate) ?? {
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
    };
    acc.calories += entry.nutrients.energy_kcal?.value ?? 0;
    acc.protein += entry.nutrients.protein?.value ?? 0;
    acc.carbs += entry.nutrients.carbohydrates?.value ?? 0;
    acc.fat += entry.nutrients.fat?.value ?? 0;
    nutritionByDay.set(entry.diaryDate, acc);
  }
  const nutritionDays = nutritionByDay.size;
  let sumCalories = 0;
  let sumProtein = 0;
  let sumCarbs = 0;
  let sumFat = 0;
  for (const day of nutritionByDay.values()) {
    sumCalories += day.calories;
    sumProtein += day.protein;
    sumCarbs += day.carbs;
    sumFat += day.fat;
  }
  const avgCalories =
    nutritionDays > 0 ? round1(sumCalories / nutritionDays) : 0;
  const avgProtein = nutritionDays > 0 ? round1(sumProtein / nutritionDays) : 0;
  const avgCarbs = nutritionDays > 0 ? round1(sumCarbs / nutritionDays) : 0;
  const avgFat = nutritionDays > 0 ? round1(sumFat / nutritionDays) : 0;

  // Weight trend within range
  const rangeWeights = weightEntries
    .filter(
      (entry) =>
        !entry.deletedAt &&
        entry.diaryDate >= startDate &&
        entry.diaryDate <= endDate,
    )
    .sort((a, b) => a.diaryDate.localeCompare(b.diaryDate));
  const firstWeight = rangeWeights[0]?.weightKg ?? null;
  const latestWeight = rangeWeights[rangeWeights.length - 1]?.weightKg ?? null;
  const weightDelta =
    firstWeight !== null && latestWeight !== null
      ? round1(latestWeight - firstWeight)
      : null;

  // Water summary within range
  const rangeWater = waterLogs.filter(
    (log) =>
      !log.deletedAt && log.diaryDate >= startDate && log.diaryDate <= endDate,
  );
  const waterByDay = new Map<string, number>();
  for (const log of rangeWater) {
    waterByDay.set(
      log.diaryDate,
      (waterByDay.get(log.diaryDate) ?? 0) + log.amountMl,
    );
  }
  const waterDays = waterByDay.size;
  let totalWaterMl = 0;
  for (const ml of waterByDay.values()) {
    totalWaterMl += ml;
  }
  const avgWaterMl = waterDays > 0 ? Math.round(totalWaterMl / waterDays) : 0;

  // Streaks from daily_completions within range
  const completedDates = [
    ...new Set(
      dailyCompletions
        .filter(
          (c) =>
            !c.deletedAt &&
            c.status === 'COMPLETED' &&
            c.diaryDate >= startDate &&
            c.diaryDate <= endDate,
        )
        .map((c) => c.diaryDate),
    ),
  ].sort();
  const longestStreak = computeLongestStreak(completedDates);

  const labels =
    locale === 'fr'
      ? {
          title: `Rapport imprimable ${APP_NAME}`,
          period: 'Période',
          athlete: 'Profil',
          privacyNote:
            'Les notes privées et les journaux médicaux optionnels sont exclus de ce rapport.',
          trainingSection: 'Entraînement & Volume',
          workoutsCount: 'Séances terminées',
          completedSets: 'Séries validées',
          totalVolume: 'Volume de travail total',
          dateCol: 'Date',
          workoutCol: 'Séance',
          setsCol: 'Séries',
          volumeCol: 'Volume (kg)',
          noWorkouts: 'Aucune séance terminée sur cette période.',
          nutritionSection: 'Moyennes nutritionnelles',
          daysLogged: 'Jours enregistrés',
          avgCalories: 'Calories moy. / jour',
          avgMacros: 'Macros moy. / jour',
          weightSection: 'Évolution du poids',
          startWeight: 'Poids initial',
          endWeight: 'Dernier poids',
          weightChange: 'Variation',
          noWeight: 'Aucune pesée sur cette période.',
          waterSection: 'Hydratation',
          avgWater: 'Eau moy. / jour',
          totalWater: 'Total hydratation',
          streaksSection: 'Régularité & Séries',
          completedDays: 'Jours complétés',
          longestStreak: 'Plus longue série',
          daysUnit: 'jours',
        }
      : {
          title: `${APP_NAME} Printable Report`,
          period: 'Period',
          athlete: 'Profile',
          privacyNote:
            'Private notes and optional sensitive health logs are excluded from this report.',
          trainingSection: 'Training & Volume',
          workoutsCount: 'Finished workouts',
          completedSets: 'Completed sets',
          totalVolume: 'Total working volume',
          dateCol: 'Date',
          workoutCol: 'Workout',
          setsCol: 'Sets',
          volumeCol: 'Volume (kg)',
          noWorkouts: 'No finished workouts in this date range.',
          nutritionSection: 'Nutrition Averages',
          daysLogged: 'Days logged',
          avgCalories: 'Avg calories / day',
          avgMacros: 'Avg macros / day',
          weightSection: 'Weight Trend',
          startWeight: 'Start weight',
          endWeight: 'Latest weight',
          weightChange: 'Change',
          noWeight: 'No weight entries in this date range.',
          waterSection: 'Hydration',
          avgWater: 'Avg water / day',
          totalWater: 'Total hydration',
          streaksSection: 'Consistency & Streaks',
          completedDays: 'Completed days',
          longestStreak: 'Longest streak',
          daysUnit: 'days',
        };

  const workoutTableHtml =
    workoutRows.length === 0
      ? `<p class="muted">${escapeHtml(labels.noWorkouts)}</p>`
      : `<table>
          <thead>
            <tr>
              <th>${escapeHtml(labels.dateCol)}</th>
              <th>${escapeHtml(labels.workoutCol)}</th>
              <th>${escapeHtml(labels.setsCol)}</th>
              <th>${escapeHtml(labels.volumeCol)}</th>
            </tr>
          </thead>
          <tbody>
            ${workoutRows
              .map(
                (row) => `<tr>
              <td>${escapeHtml(row.date)}</td>
              <td>${escapeHtml(row.title)}</td>
              <td>${row.setsCount}</td>
              <td>${row.volumeKg}</td>
            </tr>`,
              )
              .join('')}
          </tbody>
        </table>`;

  const weightHtml =
    firstWeight === null || latestWeight === null || weightDelta === null
      ? `<p class="muted">${escapeHtml(labels.noWeight)}</p>`
      : `<div class="grid">
          <div class="stat"><span>${escapeHtml(labels.startWeight)}</span><strong>${firstWeight} kg</strong></div>
          <div class="stat"><span>${escapeHtml(labels.endWeight)}</span><strong>${latestWeight} kg</strong></div>
          <div class="stat"><span>${escapeHtml(labels.weightChange)}</span><strong>${weightDelta >= 0 ? '+' : ''}${weightDelta} kg</strong></div>
        </div>`;

  const fontFacesCss = await loadWebFontFaces(true);

  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(labels.title)}</title>
  <style>
    ${fontFacesCss}
    h1,h2,h3,strong,th { font-family: "Manrope", sans-serif; font-weight: 700; }
    body { font-family: "DM Sans", sans-serif; color: ${palettes.light.text}; background:${palettes.light.background};margin:24px; line-height: 1.5; }
    header { border-bottom: 2px solid ${palettes.light.text}; padding-bottom: 12px; margin-bottom: 20px; }
    h1 { margin: 0 0 6px 0; font-size: 22px; }
    h2 { margin: 20px 0 8px 0; font-size: 16px; border-bottom: 1px solid ${palettes.light.border}; padding-bottom: 4px; }
    .meta { color: ${palettes.light.muted}; font-size: 13px; margin: 2px 0; }
    .privacy { background: ${palettes.light.soft}; border-left: 3px solid ${palettes.light.accent}; padding: 8px 12px; font-size: 12px; margin: 12px 0; }
    .grid { display: flex; flex-wrap: wrap; gap: 12px; margin: 8px 0; }
    .stat { border: 1px solid ${palettes.light.border}; border-radius: 6px; padding: 10px 14px; min-width: 150px; }
    .stat span { display: block; font-size: 12px; color: ${palettes.light.muted}; }
    .stat strong {font-family:"Manrope",sans-serif;font-size:16px;}
    table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
    th, td { border: 1px solid ${palettes.light.border}; padding: 6px 8px; text-align: left; }
    th { background: ${palettes.light.raised}; }
    .muted { color: ${palettes.light.muted}; font-size: 13px; }
    @media print { body { margin: 12mm; } }
  </style>
</head>
<body>
  <header>
    <h1>${escapeHtml(labels.title)}</h1>
    <p class="meta">${escapeHtml(labels.period)}: ${escapeHtml(startDate)} — ${escapeHtml(endDate)}</p>
    ${displayName ? `<p class="meta">${escapeHtml(labels.athlete)}: ${escapeHtml(displayName)}</p>` : ''}
    <div class="privacy">${escapeHtml(labels.privacyNote)}</div>
  </header>

  <section>
    <h2>${escapeHtml(labels.trainingSection)}</h2>
    <div class="grid">
      <div class="stat"><span>${escapeHtml(labels.workoutsCount)}</span><strong>${rangeWorkouts.length}</strong></div>
      <div class="stat"><span>${escapeHtml(labels.completedSets)}</span><strong>${totalCompletedSets}</strong></div>
      <div class="stat"><span>${escapeHtml(labels.totalVolume)}</span><strong>${round1(totalVolumeKg)} kg</strong></div>
    </div>
    ${workoutTableHtml}
  </section>

  <section>
    <h2>${escapeHtml(labels.nutritionSection)}</h2>
    <div class="grid">
      <div class="stat"><span>${escapeHtml(labels.daysLogged)}</span><strong>${nutritionDays}</strong></div>
      <div class="stat"><span>${escapeHtml(labels.avgCalories)}</span><strong>${avgCalories} kcal</strong></div>
      <div class="stat"><span>${escapeHtml(labels.avgMacros)}</span><strong>P ${avgProtein}g · C ${avgCarbs}g · F ${avgFat}g</strong></div>
    </div>
  </section>

  <section>
    <h2>${escapeHtml(labels.weightSection)}</h2>
    ${weightHtml}
  </section>

  <section>
    <h2>${escapeHtml(labels.waterSection)}</h2>
    <div class="grid">
      <div class="stat"><span>${escapeHtml(labels.avgWater)}</span><strong>${avgWaterMl} ml</strong></div>
      <div class="stat"><span>${escapeHtml(labels.totalWater)}</span><strong>${totalWaterMl} ml</strong></div>
    </div>
  </section>

  <section>
    <h2>${escapeHtml(labels.streaksSection)}</h2>
    <div class="grid">
      <div class="stat"><span>${escapeHtml(labels.completedDays)}</span><strong>${completedDates.length}</strong></div>
      <div class="stat"><span>${escapeHtml(labels.longestStreak)}</span><strong>${longestStreak} ${escapeHtml(labels.daysUnit)}</strong></div>
    </div>
  </section>
</body>
</html>`;
}
