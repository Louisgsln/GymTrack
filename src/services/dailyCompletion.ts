import { z } from 'zod';
import type { Database } from '../database/connection';
import { assertValidDiaryDate } from '../features/nutrition/diaryOperations';
import { EntityRepository } from '../repositories/entities';
import {
  dailyCompletionSchema,
  type DailyCompletion,
  type DailyCompletionStatus,
} from '../types/healthProgress';
import { DomainError } from '../utils/errors';

export const LOW_INTAKE_WARNING_THRESHOLD_KCAL = 800;

const noteSchema = z.string().max(2000);

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

export interface CompleteDayInput {
  diaryDate: string;
  totalCalories: number;
  goalCalories?: number;
  note?: string;
}

export interface CompleteDayResult {
  completion: DailyCompletion;
  /** Gentle, neutral completeness check when recorded calories are below 800 kcal; never blocks completion. */
  lowIntakeWarning: boolean;
  warningCode?: 'LOW_CALORIE_COMPLETENESS_CHECK';
}

/**
 * Mark a local diary day as completed (§110).
 * Upserts the single active `daily_completions` row for `(ownerId, diaryDate)` with `status: 'COMPLETED'`.
 * Returns a gentle neutral completeness warning if `totalCalories < 800` without blocking completion.
 */
export async function completeDay(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: CompleteDayInput,
): Promise<CompleteDayResult> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);

  if (
    !Number.isFinite(input.totalCalories) ||
    input.totalCalories < 0 ||
    input.totalCalories > 50_000
  ) {
    throw new DomainError('INVALID_GOAL');
  }

  if (
    input.goalCalories !== undefined &&
    (!Number.isFinite(input.goalCalories) ||
      input.goalCalories <= 0 ||
      input.goalCalories > 25_000)
  ) {
    throw new DomainError('INVALID_GOAL');
  }

  let note: string | undefined;
  if (input.note !== undefined) {
    const parsedNote = noteSchema.safeParse(input.note);
    if (!parsedNote.success) throw new DomainError('INVALID_GOAL');
    const trimmed = parsedNote.data.trim();
    if (trimmed.length > 0) note = trimmed;
  }

  const completion = await db.transaction(async (tx) => {
    const all = await repo.list('daily_completions', tx);
    const existing = all.find(
      (row) => !row.deletedAt && row.diaryDate === input.diaryDate,
    );
    const now = repo.runtime.now();

    if (existing) {
      return repo.save(
        'daily_completions',
        {
          id: existing.id,
          ownerId: existing.ownerId,
          revision: existing.revision,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
          diaryDate: existing.diaryDate,
          completedAt: now,
          totalCalories: input.totalCalories,
          ...(input.goalCalories !== undefined
            ? { goalCalories: input.goalCalories }
            : {}),
          status: 'COMPLETED',
          ...(note !== undefined ? { note } : {}),
          deletedAt: null,
        },
        tx,
      );
    }

    return repo.save(
      'daily_completions',
      {
        ...repo.base(),
        diaryDate: input.diaryDate,
        completedAt: now,
        totalCalories: input.totalCalories,
        ...(input.goalCalories !== undefined
          ? { goalCalories: input.goalCalories }
          : {}),
        status: 'COMPLETED',
        ...(note !== undefined ? { note } : {}),
        deletedAt: null,
      },
      tx,
    );
  });

  const lowIntakeWarning =
    input.totalCalories < LOW_INTAKE_WARNING_THRESHOLD_KCAL;
  return {
    completion,
    lowIntakeWarning,
    ...(lowIntakeWarning
      ? { warningCode: 'LOW_CALORIE_COMPLETENESS_CHECK' as const }
      : {}),
  };
}

/** Reopen a previously completed day by setting its status to `'REOPENED'` (§110). */
export async function reopenDay(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<DailyCompletion> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  return repo.db.transaction(async (tx) => {
    const all = await repo.list('daily_completions', tx);
    const existing = all.find(
      (row) => !row.deletedAt && row.diaryDate === diaryDate,
    );
    if (!existing) {
      throw new DomainError('NOT_FOUND');
    }
    if (existing.status === 'REOPENED') {
      return existing;
    }
    return repo.save(
      'daily_completions',
      {
        ...existing,
        status: 'REOPENED',
      },
      tx,
    );
  });
}

/** Fetch the active completion record (completed or reopened) for a single `diaryDate`. */
export async function getDayCompletion(
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<DailyCompletion | null> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  const rows = await repo.db.all<{ payload: string }>(
    'SELECT payload FROM daily_completions WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [ownerId, diaryDate],
  );
  for (const row of rows) {
    const parsed = dailyCompletionSchema.parse(JSON.parse(row.payload));
    if (!parsed.deletedAt && parsed.diaryDate === diaryDate) {
      return parsed;
    }
  }
  return null;
}

/** List active daily completion records, newest `diaryDate` first, optionally filtered by range and status. */
export async function listDayCompletions(
  repo: EntityRepository,
  ownerId: string,
  options: {
    startDate?: string;
    endDate?: string;
    status?: DailyCompletionStatus;
  } = {},
): Promise<DailyCompletion[]> {
  assertOwner(repo, ownerId);
  if (options.startDate !== undefined) assertValidDiaryDate(options.startDate);
  if (options.endDate !== undefined) assertValidDiaryDate(options.endDate);
  if (
    options.startDate !== undefined &&
    options.endDate !== undefined &&
    options.startDate > options.endDate
  ) {
    throw new DomainError('INVALID_DATE_RANGE');
  }

  const conditions = ['owner_id = ?'];
  const params: string[] = [ownerId];
  if (options.startDate !== undefined) {
    conditions.push('diary_date >= ?');
    params.push(options.startDate);
  }
  if (options.endDate !== undefined) {
    conditions.push('diary_date <= ?');
    params.push(options.endDate);
  }
  const rows = await repo.db.all<{ payload: string }>(
    `SELECT payload FROM daily_completions WHERE ${conditions.join(' AND ')} ORDER BY rowid`,
    params,
  );
  return rows
    .map((row) => dailyCompletionSchema.parse(JSON.parse(row.payload)))
    .filter(
      (row) =>
        !row.deletedAt &&
        (options.status === undefined || row.status === options.status),
    )
    .sort(
      (a, b) =>
        b.diaryDate.localeCompare(a.diaryDate) ||
        b.updatedAt.localeCompare(a.updatedAt) ||
        b.id.localeCompare(a.id),
    );
}
