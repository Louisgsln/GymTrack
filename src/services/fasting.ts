import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import { resolveFastingProtocolHours } from '../features/health/fasting';
import { EntityRepository } from '../repositories/entities';
import {
  fastingLogSchema,
  fastingPlanSchema,
  type FastingLog,
  type FastingPlan,
  type FastingProtocol,
} from '../types/healthProgress';
import { DomainError } from '../utils/errors';

const isoDatetimeSchema = z.iso.datetime();
const fastNoteSchema = z.string().max(2000);
const DEFAULT_FASTING_HOURS = 16;
const MAX_FAST_TARGET_HOURS = 72;

export interface SaveFastingPlanInput {
  protocol: FastingProtocol;
  fastingHours?: number;
  eatingHours?: number;
  enabled: boolean;
  nonMedicalAcknowledged: boolean;
}

export interface StartFastInput {
  planId?: string | null;
  targetHours?: number;
  startedAt?: string;
  note?: string;
}

export interface FinishFastOptions {
  endedAt?: string;
  note?: string;
}

export interface ListFastingHistoryOptions {
  limit?: number;
  includeActive?: boolean;
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

async function listLivePlans(
  repo: EntityRepository,
  tx: SqlConnection,
): Promise<FastingPlan[]> {
  const all = await repo.list('fasting_plans', tx);
  return all
    .filter((plan) => !plan.deletedAt)
    .sort(
      (a, b) =>
        b.updatedAt.localeCompare(a.updatedAt) ||
        b.revision - a.revision ||
        b.id.localeCompare(a.id),
    );
}

async function queryActiveFast(
  repo: EntityRepository,
  tx: SqlConnection,
): Promise<FastingLog | null> {
  const row = await tx.first<{ payload: string }>(
    `SELECT payload FROM fasting_logs WHERE owner_id = ? AND status = 'ACTIVE' AND deleted_at IS NULL LIMIT 1`,
    [repo.ownerId],
  );
  if (!row) return null;
  return fastingLogSchema.parse(JSON.parse(row.payload));
}

function isUniqueActiveFastConstraintError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes('unique') &&
    (message.includes('one_active_fast') || message.includes('fasting_logs'))
  );
}

/** Retrieve the owner's optional fasting plan, or `null` if none has been configured (§102). */
export async function getFastingPlan(
  repo: EntityRepository,
  ownerId: string,
): Promise<FastingPlan | null> {
  assertOwner(repo, ownerId);
  const plans = await listLivePlans(repo, repo.db);
  return plans[0] ?? null;
}

/**
 * Save or update the owner's optional non-medical fasting plan (§102).
 * Requires `nonMedicalAcknowledged: true` whenever `enabled: true`, else throws `DomainError('INVALID_FASTING_PLAN')`.
 */
export async function saveFastingPlan(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: SaveFastingPlanInput,
): Promise<FastingPlan> {
  assertOwner(repo, ownerId);

  if (input.enabled && !input.nonMedicalAcknowledged) {
    throw new DomainError('INVALID_FASTING_PLAN');
  }

  const { fastingHours, eatingHours } = resolveFastingProtocolHours(
    input.protocol,
    input.fastingHours,
    input.eatingHours,
  );

  return db.transaction(async (tx) => {
    const existingPlans = await listLivePlans(repo, tx);
    const existing = existingPlans[0];

    const base = existing
      ? {
          id: existing.id,
          ownerId: existing.ownerId,
          revision: existing.revision,
          createdAt: existing.createdAt,
          updatedAt: existing.updatedAt,
        }
      : repo.base();

    const candidate: FastingPlan = {
      ...base,
      protocol: input.protocol,
      fastingHours,
      eatingHours,
      enabled: input.enabled,
      nonMedicalAcknowledged: input.nonMedicalAcknowledged,
      deletedAt: null,
    };

    const parsed = fastingPlanSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }

    return repo.save('fasting_plans', parsed.data, tx);
  });
}

/**
 * Start a new fasting session (§102).
 * Enforces single active fast per owner via explicit guard (`DomainError('ACTIVE_FAST_EXISTS')`)
 * backed by the SQLite unique partial index `one_active_fast`.
 */
export async function startFast(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: StartFastInput = {},
): Promise<FastingLog> {
  assertOwner(repo, ownerId);

  let note: string | undefined;
  if (input.note !== undefined) {
    const parsedNote = fastNoteSchema.safeParse(input.note);
    if (!parsedNote.success) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }
    note = parsedNote.data;
  }

  return db.transaction(async (tx) => {
    const existingActive = await queryActiveFast(repo, tx);
    if (existingActive) {
      throw new DomainError('ACTIVE_FAST_EXISTS');
    }

    let resolvedPlanId: string | null = null;
    let planHours: number | undefined;

    if (typeof input.planId === 'string') {
      try {
        const plan = await repo.get('fasting_plans', input.planId, tx);
        if (plan.deletedAt) {
          throw new DomainError('INVALID_FASTING_PLAN');
        }
        resolvedPlanId = plan.id;
        planHours = plan.fastingHours;
      } catch (error) {
        if (error instanceof DomainError && error.code === 'NOT_FOUND') {
          throw new DomainError('INVALID_FASTING_PLAN');
        }
        throw error;
      }
    } else if (input.planId === undefined) {
      const plans = await listLivePlans(repo, tx);
      const activePlan = plans[0];
      if (activePlan) {
        resolvedPlanId = activePlan.id;
        planHours = activePlan.fastingHours;
      }
    }

    const targetHours = input.targetHours ?? planHours ?? DEFAULT_FASTING_HOURS;
    if (
      typeof targetHours !== 'number' ||
      !Number.isFinite(targetHours) ||
      targetHours < 1 ||
      targetHours > MAX_FAST_TARGET_HOURS
    ) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }

    const base = repo.base();
    const startedAt = input.startedAt ?? base.createdAt;
    if (!isoDatetimeSchema.safeParse(startedAt).success) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }
    const startMs = Date.parse(startedAt);
    if (!Number.isFinite(startMs)) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }
    const targetEndAt = new Date(
      startMs + targetHours * 3_600_000,
    ).toISOString();

    const candidate: FastingLog = {
      ...base,
      planId: resolvedPlanId,
      startedAt,
      targetEndAt,
      endedAt: null,
      status: 'ACTIVE',
      ...(note !== undefined ? { note } : {}),
      deletedAt: null,
    };

    const parsed = fastingLogSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }

    try {
      return await repo.save('fasting_logs', parsed.data, tx);
    } catch (error) {
      if (isUniqueActiveFastConstraintError(error)) {
        throw new DomainError('ACTIVE_FAST_EXISTS');
      }
      throw error;
    }
  });
}

async function finishFast(
  repo: EntityRepository,
  ownerId: string,
  fastId: string,
  nextStatus: 'COMPLETED' | 'CANCELLED',
  options: FinishFastOptions = {},
): Promise<FastingLog> {
  assertOwner(repo, ownerId);

  if (options.note !== undefined) {
    const parsedNote = fastNoteSchema.safeParse(options.note);
    if (!parsedNote.success) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }
  }

  return repo.db.transaction(async (tx) => {
    let existing: FastingLog;
    try {
      existing = await repo.get('fasting_logs', fastId, tx);
    } catch (error) {
      if (error instanceof DomainError && error.code === 'NOT_FOUND') {
        throw new DomainError('FAST_NOT_FOUND');
      }
      throw error;
    }

    if (existing.deletedAt) {
      throw new DomainError('FAST_NOT_FOUND');
    }
    if (existing.status !== 'ACTIVE') {
      throw new DomainError('CONFLICT');
    }

    const endedAt = options.endedAt ?? repo.runtime.now();
    if (!isoDatetimeSchema.safeParse(endedAt).success) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }
    if (Date.parse(endedAt) < Date.parse(existing.startedAt)) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }

    const next: FastingLog = {
      ...existing,
      endedAt,
      status: nextStatus,
      ...(options.note !== undefined ? { note: options.note } : {}),
    };

    const parsed = fastingLogSchema.safeParse(next);
    if (!parsed.success) {
      throw new DomainError('INVALID_FASTING_PLAN');
    }

    return repo.save('fasting_logs', parsed.data, tx);
  });
}

/** Complete an active fasting session (§102). */
export async function endFast(
  repo: EntityRepository,
  ownerId: string,
  fastId: string,
  options: FinishFastOptions = {},
): Promise<FastingLog> {
  return finishFast(repo, ownerId, fastId, 'COMPLETED', options);
}

/** Cancel an active fasting session (§102). */
export async function cancelFast(
  repo: EntityRepository,
  ownerId: string,
  fastId: string,
  options: FinishFastOptions = {},
): Promise<FastingLog> {
  return finishFast(repo, ownerId, fastId, 'CANCELLED', options);
}

/** Retrieve the owner's currently active fast, or `null` if none is running (§102). */
export async function getActiveFast(
  repo: EntityRepository,
  ownerId: string,
): Promise<FastingLog | null> {
  assertOwner(repo, ownerId);
  return queryActiveFast(repo, repo.db);
}

/** List live fasting session history for `ownerId`, newest first (§102). */
export async function listFastingHistory(
  repo: EntityRepository,
  ownerId: string,
  options: ListFastingHistoryOptions = {},
): Promise<FastingLog[]> {
  assertOwner(repo, ownerId);
  const rows = await repo.db.all<{ payload: string }>(
    'SELECT payload FROM fasting_logs WHERE owner_id = ? AND deleted_at IS NULL ORDER BY started_at DESC, rowid DESC',
    [ownerId],
  );
  const includeActive = options.includeActive ?? true;
  const parsed = rows
    .map((row) => fastingLogSchema.parse(JSON.parse(row.payload)))
    .filter(
      (log) => !log.deletedAt && (includeActive || log.status !== 'ACTIVE'),
    );

  if (options.limit !== undefined && options.limit >= 0) {
    return parsed.slice(0, options.limit);
  }
  return parsed;
}
