import { webFontFaces } from '../theme/webTypography';
import { palettes } from '../theme/colors';
import { APP_NAME } from '../constants/brand';
import type { Database } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import { SYNCABLE_ENTITY_ORDER } from '../types/authSync';
import type { EntityType } from '../types/entities';
import { DomainError } from '../utils/errors';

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
): string {
  return JSON.stringify(exportPayload, null, 2);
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
    const workoutDate = workout.startedAt.slice(0, 10);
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
      const d = w.startedAt.slice(0, 10);
      return d >= startDate && d <= endDate;
    })
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  const weByWorkout = new Map<string, string[]>();
  for (const we of workoutExercises) {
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
      date: workout.startedAt.slice(0, 10),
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

  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(labels.title)}</title>
  <style>
    ${webFontFaces(true)}
    body { font-family: "Instrument Sans", sans-serif; color: ${palettes.light.text}; background:${palettes.light.background};margin:24px; line-height: 1.5; }
    header { border-bottom: 2px solid ${palettes.light.text}; padding-bottom: 12px; margin-bottom: 20px; }
    h1 { margin: 0 0 6px 0; font-size: 22px; }
    h2 { margin: 20px 0 8px 0; font-size: 16px; border-bottom: 1px solid ${palettes.light.border}; padding-bottom: 4px; }
    .meta { color: ${palettes.light.muted}; font-size: 13px; margin: 2px 0; }
    .privacy { background: ${palettes.light.soft}; border-left: 3px solid ${palettes.light.accent}; padding: 8px 12px; font-size: 12px; margin: 12px 0; }
    .grid { display: flex; flex-wrap: wrap; gap: 12px; margin: 8px 0; }
    .stat { border: 1px solid ${palettes.light.border}; border-radius: 6px; padding: 10px 14px; min-width: 150px; }
    .stat span { display: block; font-size: 12px; color: ${palettes.light.muted}; }
    .stat strong {font-family:"IBM Plex Mono",monospace;font-size:16px;}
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
