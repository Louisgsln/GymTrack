import type { SqlConnection } from '../database/connection';
import {
  assertValidStepCount,
  phoneStepsEventId,
  type PhoneStepSource,
} from '../features/health/activity';
import { assertValidDiaryDate } from '../features/nutrition/diaryOperations';
import type { EntityRepository } from '../repositories/entities';
import { stepEntrySchema } from '../types/healthProgress';
import { DomainError } from '../utils/errors';
import { refreshDailyAggregateTx } from './dailyAggregates';

type StepImportSource = PhoneStepSource | 'GARMIN';
export interface StepImportOptions {
  restoreDate?: string;
  beforeCommit?: (tx: SqlConnection) => Promise<void>;
}

function legacyPhoneStepEventId(source: PhoneStepSource, diaryDate: string) {
  return 'orbit:steps:' + source + ':' + diaryDate;
}

function stepEventId(source: StepImportSource, diaryDate: string) {
  return source === 'GARMIN'
    ? 'garmin:steps:' + diaryDate
    : phoneStepsEventId(source, diaryDate);
}

/** A tombstone matters only when no live copy remains for this counter.
 * Legacy Garmin or orbit-prefixed phone totals may have an older external ID. */
export async function readDailyStepImport(
  repo: EntityRepository,
  source: StepImportSource,
  diaryDate: string,
  tx: SqlConnection = repo.db,
) {
  const unifiedId = stepEventId(source, diaryDate);
  const legacyId =
    source === 'GARMIN' ? unifiedId : legacyPhoneStepEventId(source, diaryDate);
  const row = await tx.first<{ payload: string }>(
    `SELECT payload FROM step_entries
     WHERE owner_id = ? AND diary_date = ? AND source = ?
       AND (source = 'GARMIN' OR external_event_id IN (?, ?))
     ORDER BY (deleted_at IS NOT NULL) ASC, updated_at DESC, revision DESC, id DESC
     LIMIT 1`,
    [repo.ownerId, diaryDate, source, unifiedId, legacyId],
  );
  return row ? stepEntrySchema.parse(JSON.parse(row.payload)) : undefined;
}

/**
 * Persist daily totals using the account's SQLite sync queue. A deleted day
 * stays excluded until the user explicitly requests its restoration.
 */
export async function upsertDailyStepImports(
  repo: EntityRepository,
  source: StepImportSource,
  daily: readonly { diaryDate: string; steps: number }[],
  options?: StepImportOptions,
): Promise<string[]> {
  if (!Array.isArray(daily)) throw new DomainError('INVALID_STEPS');
  const totals = new Map<string, number>();
  for (const sample of daily) {
    if (typeof sample?.diaryDate !== 'string')
      throw new DomainError('INVALID_DATE_RANGE');
    totals.set(
      assertValidDiaryDate(sample.diaryDate),
      assertValidStepCount(sample.steps),
    );
  }
  if (!totals.size && !options?.beforeCommit) return [];

  return repo.db.transaction(async (tx) => {
    const changed: string[] = [];
    for (const [diaryDate, steps] of totals) {
      const externalEventId = stepEventId(source, diaryDate);
      const previous = await readDailyStepImport(repo, source, diaryDate, tx);
      if (
        previous?.deletedAt
          ? options?.restoreDate !== diaryDate
          : previous?.steps === steps
      )
        continue;

      const base = previous ?? repo.base();
      await repo.save(
        'step_entries',
        {
          id: base.id,
          ownerId: repo.ownerId,
          revision: base.revision,
          createdAt: base.createdAt,
          updatedAt: base.updatedAt,
          source,
          diaryDate,
          steps,
          externalEventId,
          deletedAt: null,
        },
        tx,
      );
      await refreshDailyAggregateTx(tx, repo, diaryDate);
      changed.push(diaryDate);
    }
    await options?.beforeCommit?.(tx);
    return changed;
  });
}
