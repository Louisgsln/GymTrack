import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import {
  assertValidWaterAmountMl,
  cloneDefaultWaterPrefs,
  normalizeWaterPrefs,
  summarizeDayWater,
  summarizeWaterHistory,
  type DayWaterSummary,
  type WaterHistorySummary,
} from '../features/health/water';
import {
  assertValidDiaryDate,
  enumerateDateRange,
} from '../features/nutrition/diaryOperations';
import { EntityRepository } from '../repositories/entities';
import {
  waterLogSchema,
  waterPrefsSchema,
  type WaterLog,
  type WaterPrefs,
} from '../types/healthProgress';
import { DomainError } from '../utils/errors';

const requestIdSchema = z.string().trim().min(1).max(160);
const isoDatetimeSchema = z.iso.datetime();
const waterNoteSchema = z.string().max(1000);

const waterReceiptSchema = z.object({
  kind: z.literal('water_log'),
  entryId: z.uuid(),
});

export interface LogWaterInput {
  diaryDate: string;
  amountMl: number;
  loggedAt?: string;
  note?: string;
  requestId?: string;
}

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

export function waterPrefsSettingKey(ownerId: string): string {
  return `water-prefs:${ownerId}`;
}

export function healthOpReceiptKey(ownerId: string, requestId: string): string {
  const valid = requestIdSchema.safeParse(requestId);
  if (!valid.success) {
    throw new DomainError('INVALID_WATER_AMOUNT');
  }
  return `health-op:${ownerId}:${valid.data}`;
}

async function readSetting(
  tx: SqlConnection,
  key: string,
): Promise<string | null> {
  const row = await tx.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [key],
  );
  return row ? row.value : null;
}

async function upsertSetting(
  tx: SqlConnection,
  key: string,
  value: string,
): Promise<void> {
  await tx.run(
    'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value],
  );
}

async function queryWaterLogsForDate(
  repo: EntityRepository,
  diaryDate: string,
  tx: SqlConnection,
): Promise<WaterLog[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM water_logs WHERE owner_id = ? AND diary_date = ? ORDER BY rowid',
    [repo.ownerId, diaryDate],
  );
  return rows
    .map((row) => waterLogSchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt);
}

async function queryWaterLogsInRange(
  repo: EntityRepository,
  startDate: string,
  endDate: string,
  tx: SqlConnection,
): Promise<WaterLog[]> {
  const rows = await tx.all<{ payload: string }>(
    'SELECT payload FROM water_logs WHERE owner_id = ? AND diary_date >= ? AND diary_date <= ? ORDER BY diary_date, rowid',
    [repo.ownerId, startDate, endDate],
  );
  return rows
    .map((row) => waterLogSchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt);
}

/** Load persisted hydration preferences (`water-prefs:<ownerId>`), falling back to defaults. */
export async function getWaterPrefs(
  db: Database,
  ownerId: string,
): Promise<WaterPrefs> {
  const raw = await readSetting(db, waterPrefsSettingKey(ownerId));
  if (!raw) {
    return cloneDefaultWaterPrefs();
  }
  const parsed = waterPrefsSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    return cloneDefaultWaterPrefs();
  }
  return {
    dailyGoalMl: parsed.data.dailyGoalMl,
    preferredUnit: parsed.data.preferredUnit,
    quickPresetsMl: [...parsed.data.quickPresetsMl],
  };
}

/** Persist hydration preferences to `local_settings` (`water-prefs:<ownerId>`). */
export async function saveWaterPrefs(
  db: Database,
  ownerId: string,
  patch: Partial<WaterPrefs>,
): Promise<WaterPrefs> {
  const key = waterPrefsSettingKey(ownerId);
  return db.transaction(async (tx) => {
    const raw = await readSetting(tx, key);
    const current = raw
      ? (waterPrefsSchema.safeParse(JSON.parse(raw)).data ??
        cloneDefaultWaterPrefs())
      : cloneDefaultWaterPrefs();
    const next = normalizeWaterPrefs({
      ...current,
      ...patch,
    });
    await upsertSetting(tx, key, JSON.stringify(next));
    return next;
  });
}

/** Log a hydration entry in canonical mL with validation and optional idempotency receipt (§96). */
export async function logWater(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogWaterInput,
): Promise<WaterLog> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);
  const amountMl = assertValidWaterAmountMl(input.amountMl);

  let loggedAt: string | undefined;
  if (input.loggedAt !== undefined) {
    const parsedTime = isoDatetimeSchema.safeParse(input.loggedAt);
    if (!parsedTime.success) {
      throw new DomainError('INVALID_WATER_AMOUNT');
    }
    loggedAt = parsedTime.data;
  }

  let note: string | undefined;
  if (input.note !== undefined) {
    const parsedNote = waterNoteSchema.safeParse(input.note);
    if (!parsedNote.success) {
      throw new DomainError('INVALID_WATER_AMOUNT');
    }
    note = parsedNote.data;
  }

  const receiptKey =
    input.requestId !== undefined
      ? healthOpReceiptKey(ownerId, input.requestId)
      : null;

  return db.transaction(async (tx) => {
    if (receiptKey) {
      const existing = await readSetting(tx, receiptKey);
      if (existing) {
        const parsedReceipt = waterReceiptSchema.parse(JSON.parse(existing));
        return repo.get('water_logs', parsedReceipt.entryId, tx);
      }
    }

    const base = repo.base();
    const candidate: WaterLog = {
      ...base,
      diaryDate: input.diaryDate,
      amountMl,
      loggedAt: loggedAt ?? base.createdAt,
      ...(note !== undefined ? { note } : {}),
      deletedAt: null,
    };

    const parsed = waterLogSchema.safeParse(candidate);
    if (!parsed.success) {
      throw new DomainError('INVALID_WATER_AMOUNT');
    }

    const saved = await repo.save('water_logs', parsed.data, tx);

    if (receiptKey) {
      await upsertSetting(
        tx,
        receiptKey,
        JSON.stringify({ kind: 'water_log', entryId: saved.id }),
      );
    }

    return saved;
  });
}

/** Soft-delete a hydration log entry (§96). */
export async function deleteWaterLog(
  repo: EntityRepository,
  ownerId: string,
  logId: string,
): Promise<WaterLog> {
  assertOwner(repo, ownerId);
  return repo.db.transaction(async (tx) => {
    const existing = await repo.get('water_logs', logId, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    return repo.save(
      'water_logs',
      {
        ...existing,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

/** Load daily hydration totals, progress, and live logs for `diaryDate` (§96). */
export async function getDayWater(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  diaryDate: string,
): Promise<DayWaterSummary> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(diaryDate);

  const [logs, prefs] = await Promise.all([
    queryWaterLogsForDate(repo, diaryDate, repo.db),
    getWaterPrefs(db, ownerId),
  ]);

  return summarizeDayWater(diaryDate, logs, prefs.dailyGoalMl);
}

/** Load hydration history across an inclusive date range (§97). */
export async function getWaterHistory(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  startDate: string,
  endDate: string,
  maxDays = 90,
): Promise<WaterHistorySummary> {
  assertOwner(repo, ownerId);
  enumerateDateRange(startDate, endDate, maxDays);

  const [logs, prefs] = await Promise.all([
    queryWaterLogsInRange(repo, startDate, endDate, repo.db),
    getWaterPrefs(db, ownerId),
  ]);

  return summarizeWaterHistory(
    startDate,
    endDate,
    logs,
    prefs.dailyGoalMl,
    maxDays,
  );
}
