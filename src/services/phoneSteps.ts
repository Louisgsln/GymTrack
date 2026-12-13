import type { PhoneStepSource } from '../features/health/activity';
import type { EntityRepository } from '../repositories/entities';
import { DomainError } from '../utils/errors';
import {
  readDailyStepImport,
  upsertDailyStepImports,
  type StepImportOptions,
} from './dailyStepImports';

export type { PhoneStepSource };

function validateSource(source: PhoneStepSource) {
  if (source !== 'APPLE_HEALTH' && source !== 'HEALTH_CONNECT') {
    throw new DomainError('INVALID_STEPS');
  }
}

export async function readPhoneDay(
  repo: EntityRepository,
  source: PhoneStepSource,
  diaryDate: string,
) {
  validateSource(source);
  return readDailyStepImport(repo, source, diaryDate);
}

export async function upsertPhoneSteps(
  repo: EntityRepository,
  source: PhoneStepSource,
  daily: readonly { diaryDate: string; steps: number }[],
  options?: StepImportOptions,
): Promise<string[]> {
  validateSource(source);
  return upsertDailyStepImports(repo, source, daily, options);
}
