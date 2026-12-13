import type { SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  readDailyStepImport,
  upsertDailyStepImports,
} from './dailyStepImports';

export function readGarminDay(
  repo: EntityRepository,
  diaryDate: string,
  tx: SqlConnection = repo.db,
) {
  return readDailyStepImport(repo, 'GARMIN', diaryDate, tx);
}

export function upsertGarminSteps(
  repo: EntityRepository,
  daily: readonly { diaryDate: string; steps: number }[],
  options?: { restoreDate: string },
): Promise<string[]> {
  return upsertDailyStepImports(repo, 'GARMIN', daily, options);
}
