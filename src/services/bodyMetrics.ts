import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import {
  DEFAULT_MEASUREMENT_TYPES,
  inchesToCm,
  lbToKg,
} from '../features/progress/body';
import { assertValidDiaryDate } from '../features/nutrition/diaryOperations';
import { EntityRepository } from '../repositories/entities';
import {
  measurementEntrySchema,
  measurementUnitSchema,
  weightEntrySchema,
  type MeasurementEntry,
  type MeasurementType,
  type MeasurementUnit,
  type WeightEntry,
} from '../types/healthProgress';
import { DomainError } from '../utils/errors';
import { sha256Hex } from '../utils/sha256';

const typeLabelSchema = z.string().trim().min(1).max(100);
const typeKeySchema = z.string().trim().min(1).max(80);
const noteSchema = z.string().max(2000);
const isoDatetimeSchema = z.iso.datetime();

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function sortMeasurementTypes(
  types: readonly MeasurementType[],
): MeasurementType[] {
  return [...types].sort(
    (a, b) =>
      a.position - b.position ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

async function listLiveMeasurementTypes(
  repo: EntityRepository,
  tx: SqlConnection,
  includeArchived: boolean,
): Promise<MeasurementType[]> {
  const all = await repo.list('measurement_types', tx);
  return sortMeasurementTypes(
    all.filter(
      (type) => !type.deletedAt && (includeArchived || !type.archived),
    ),
  );
}

async function getLiveMeasurementType(
  repo: EntityRepository,
  typeId: string,
  tx: SqlConnection,
): Promise<MeasurementType> {
  try {
    const type = await repo.get('measurement_types', typeId, tx);
    if (type.deletedAt) throw new DomainError('MEASUREMENT_TYPE_NOT_FOUND');
    return type;
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') {
      throw new DomainError('MEASUREMENT_TYPE_NOT_FOUND');
    }
    throw error;
  }
}

function deriveUniqueMeasurementKey(
  label: string,
  existingKeys: ReadonlySet<string>,
): string {
  const slug = label
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60);

  const base = slug.length > 0 ? `custom_${slug}` : 'custom_measurement';
  if (!existingKeys.has(base)) return base;

  let suffix = 2;
  while (suffix < 10_000) {
    const candidate = `${base.slice(0, 72)}_${suffix}`;
    if (!existingKeys.has(candidate)) return candidate;
    suffix += 1;
  }
  return `custom_${Date.now()}`;
}

export function deterministicDefaultMeasurementTypeId(
  ownerId: string,
  key: string,
): string {
  const hex = sha256Hex(
    `gymtrack:uuidv5:measurement_type:${ownerId.trim().toLowerCase()}:${key.trim().toLowerCase()}`,
  );
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function measurementTypesSeedReceiptKey(ownerId: string): string {
  return `measurement-types-seeded:${ownerId}:v1`;
}

/**
 * Idempotently seed the default body measurement types (`waist`, `chest`, `hips`,
 * `left_arm`, `right_arm`, `left_thigh`, `right_thigh`, `neck`, `body_fat`).
 * Uses deterministic UUIDv5 IDs per `(ownerId, key)` and an atomic transaction with
 * `local_settings` receipt `measurement-types-seeded:<ownerId>:v1`.
 */
export async function ensureDefaultMeasurementTypes(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  locale?: string,
): Promise<MeasurementType[]> {
  assertOwner(repo, ownerId);
  const receiptKey = measurementTypesSeedReceiptKey(ownerId);
  const isFrench = locale?.toLowerCase().startsWith('fr') ?? false;

  return db.transaction(async (tx) => {
    const receipt = await tx.first<{ value: string }>(
      'SELECT value FROM local_settings WHERE key = ?',
      [receiptKey],
    );
    const allTypes = await repo.list('measurement_types', tx);
    const existing = sortMeasurementTypes(
      allTypes.filter((type) => !type.deletedAt),
    );
    if (receipt) {
      return existing.filter((type) => !type.archived);
    }

    const existingKeys = new Set(allTypes.map((type) => type.key));
    const existingIds = new Set(allTypes.map((type) => type.id));
    let nextPosition =
      Math.max(-1, ...existing.map((type) => type.position)) + 1;
    const seededIds: string[] = [];

    for (const [index, spec] of DEFAULT_MEASUREMENT_TYPES.entries()) {
      const deterministicId = deterministicDefaultMeasurementTypeId(
        ownerId,
        spec.key,
      );
      if (existingKeys.has(spec.key) || existingIds.has(deterministicId)) {
        const match = existing.find(
          (type) => type.key === spec.key || type.id === deterministicId,
        );
        if (match) seededIds.push(match.id);
        continue;
      }
      const position = existing.length === 0 ? index : nextPosition++;
      const created = await repo.save(
        'measurement_types',
        {
          ...repo.base(),
          id: deterministicId,
          key: spec.key,
          label: isFrench ? spec.labelFr : spec.labelEn,
          unit: spec.unit,
          isDefault: true,
          position,
          archived: false,
          deletedAt: null,
        },
        tx,
      );
      existingKeys.add(spec.key);
      existingIds.add(created.id);
      seededIds.push(created.id);
    }

    await tx.run(
      'INSERT OR IGNORE INTO local_settings(key, value) VALUES (?, ?)',
      [
        receiptKey,
        JSON.stringify({
          seededAt: repo.runtime.now(),
          typeIds: seededIds,
        }),
      ],
    );

    return listLiveMeasurementTypes(repo, tx, false);
  });
}

/** List measurement types ordered by `position`. Excludes soft-deleted and, by default, archived types. */
export async function listMeasurementTypes(
  repo: EntityRepository,
  ownerId: string,
  options: { includeArchived?: boolean } = {},
): Promise<MeasurementType[]> {
  assertOwner(repo, ownerId);
  return listLiveMeasurementTypes(
    repo,
    repo.db,
    options.includeArchived ?? false,
  );
}

/** Create an unlimited custom body measurement type with canonical unit (`cm` | `mm` | `percent`). */
export async function createMeasurementType(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: { label: string; unit: MeasurementUnit; key?: string },
): Promise<MeasurementType> {
  assertOwner(repo, ownerId);
  const parsedLabel = typeLabelSchema.safeParse(input.label);
  const parsedUnit = measurementUnitSchema.safeParse(input.unit);
  if (!parsedLabel.success || !parsedUnit.success) {
    throw new DomainError('INVALID_MEASUREMENT');
  }
  const parsedExplicitKey =
    input.key !== undefined ? typeKeySchema.safeParse(input.key) : null;
  if (parsedExplicitKey && !parsedExplicitKey.success) {
    throw new DomainError('INVALID_MEASUREMENT');
  }

  return db.transaction(async (tx) => {
    const existing = await listLiveMeasurementTypes(repo, tx, true);
    const existingKeys = new Set(existing.map((type) => type.key));

    let key: string;
    if (parsedExplicitKey) {
      if (existingKeys.has(parsedExplicitKey.data)) {
        throw new DomainError('CONFLICT');
      }
      key = parsedExplicitKey.data;
    } else {
      key = deriveUniqueMeasurementKey(parsedLabel.data, existingKeys);
    }

    const position = Math.max(-1, ...existing.map((type) => type.position)) + 1;

    return repo.save(
      'measurement_types',
      {
        ...repo.base(),
        key,
        label: parsedLabel.data,
        unit: parsedUnit.data,
        isDefault: false,
        position,
        archived: false,
        deletedAt: null,
      },
      tx,
    );
  });
}

/** Archive a measurement type without deleting historical measurement entries referencing it. */
export async function archiveMeasurementType(
  repo: EntityRepository,
  ownerId: string,
  typeId: string,
): Promise<MeasurementType> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const type = await getLiveMeasurementType(repo, typeId, tx);
    if (type.archived) return type;
    return repo.save(
      'measurement_types',
      {
        ...type,
        archived: true,
      },
      tx,
    );
  });
}

export interface LogWeightInput {
  diaryDate: string;
  weightKg?: number;
  weightLb?: number;
  bodyFatPercent?: number;
  loggedAt?: string;
  note?: string;
}

/** Log a body weight entry stored canonically in kilograms (§103). */
export async function logWeight(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogWeightInput,
): Promise<WeightEntry> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);

  let weightKg: number;
  if (input.weightKg !== undefined) {
    weightKg = input.weightKg;
  } else if (input.weightLb !== undefined) {
    weightKg = lbToKg(input.weightLb);
  } else {
    throw new DomainError('INVALID_WEIGHT');
  }

  if (!Number.isFinite(weightKg) || weightKg < 10 || weightKg > 500) {
    throw new DomainError('INVALID_WEIGHT');
  }

  if (input.bodyFatPercent !== undefined) {
    if (
      !Number.isFinite(input.bodyFatPercent) ||
      input.bodyFatPercent < 1 ||
      input.bodyFatPercent > 75
    ) {
      throw new DomainError('INVALID_WEIGHT');
    }
  }

  const loggedAt = input.loggedAt ?? repo.runtime.now();
  if (!isoDatetimeSchema.safeParse(loggedAt).success) {
    throw new DomainError('INVALID_WEIGHT');
  }

  let note: string | undefined;
  if (input.note !== undefined) {
    const parsedNote = noteSchema.safeParse(input.note);
    if (!parsedNote.success) throw new DomainError('INVALID_WEIGHT');
    note = parsedNote.data;
  }

  return db.transaction(async (tx) =>
    repo.save(
      'weight_entries',
      {
        ...repo.base(),
        diaryDate: input.diaryDate,
        weightKg,
        ...(input.bodyFatPercent !== undefined
          ? { bodyFatPercent: input.bodyFatPercent }
          : {}),
        loggedAt,
        ...(note !== undefined && note.length > 0 ? { note } : {}),
        deletedAt: null,
      },
      tx,
    ),
  );
}

/** Soft-delete a body weight entry. */
export async function deleteWeight(
  repo: EntityRepository,
  ownerId: string,
  weightEntryId: string,
): Promise<WeightEntry> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const entry = await repo.get('weight_entries', weightEntryId, tx);
    if (entry.deletedAt) return entry;
    return repo.save(
      'weight_entries',
      {
        ...entry,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

/** List active body weight entries, newest-first, optionally bounded by `startDate..endDate` and `limit`. */
export async function listWeightHistory(
  repo: EntityRepository,
  ownerId: string,
  options: { startDate?: string; endDate?: string; limit?: number } = {},
): Promise<WeightEntry[]> {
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
    `SELECT payload FROM weight_entries WHERE ${conditions.join(' AND ')} ORDER BY rowid`,
    params,
  );
  const filtered = rows
    .map((row) => weightEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        b.diaryDate.localeCompare(a.diaryDate) ||
        b.loggedAt.localeCompare(a.loggedAt) ||
        b.id.localeCompare(a.id),
    );

  if (options.limit !== undefined) {
    return filtered.slice(0, Math.max(0, Math.floor(options.limit)));
  }
  return filtered;
}

export interface LogMeasurementInput {
  measurementTypeId: string;
  diaryDate: string;
  valueCanonical?: number;
  valueInches?: number;
  loggedAt?: string;
  note?: string;
}

/** Log a body measurement entry stored canonically in the type's canonical unit (`cm`, `mm`, or `percent`, §104). */
export async function logMeasurement(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogMeasurementInput,
): Promise<MeasurementEntry> {
  assertOwner(repo, ownerId);
  assertValidDiaryDate(input.diaryDate);

  const loggedAt = input.loggedAt ?? repo.runtime.now();
  if (!isoDatetimeSchema.safeParse(loggedAt).success) {
    throw new DomainError('INVALID_MEASUREMENT');
  }

  let note: string | undefined;
  if (input.note !== undefined) {
    const parsedNote = noteSchema.safeParse(input.note);
    if (!parsedNote.success) throw new DomainError('INVALID_MEASUREMENT');
    note = parsedNote.data;
  }

  return db.transaction(async (tx) => {
    const measurementType = await getLiveMeasurementType(
      repo,
      input.measurementTypeId,
      tx,
    );

    let valueCanonical: number;
    if (input.valueCanonical !== undefined) {
      valueCanonical = input.valueCanonical;
    } else if (
      input.valueInches !== undefined &&
      measurementType.unit === 'cm'
    ) {
      valueCanonical = inchesToCm(input.valueInches);
    } else {
      throw new DomainError('INVALID_MEASUREMENT');
    }

    if (
      !Number.isFinite(valueCanonical) ||
      valueCanonical <= 0 ||
      valueCanonical > 10_000
    ) {
      throw new DomainError('INVALID_MEASUREMENT');
    }
    if (measurementType.unit === 'percent' && valueCanonical > 100) {
      throw new DomainError('INVALID_MEASUREMENT');
    }

    return repo.save(
      'measurement_entries',
      {
        ...repo.base(),
        measurementTypeId: measurementType.id,
        diaryDate: input.diaryDate,
        valueCanonical,
        unit: measurementType.unit,
        loggedAt,
        ...(note !== undefined && note.length > 0 ? { note } : {}),
        deletedAt: null,
      },
      tx,
    );
  });
}

/** Soft-delete a body measurement entry. */
export async function deleteMeasurement(
  repo: EntityRepository,
  ownerId: string,
  measurementEntryId: string,
): Promise<MeasurementEntry> {
  assertOwner(repo, ownerId);

  return repo.db.transaction(async (tx) => {
    const entry = await repo.get('measurement_entries', measurementEntryId, tx);
    if (entry.deletedAt) return entry;
    return repo.save(
      'measurement_entries',
      {
        ...entry,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

/** List active body measurement entries, newest-first, optionally filtered by type and date range. */
export async function listMeasurementHistory(
  repo: EntityRepository,
  ownerId: string,
  options: {
    measurementTypeId?: string;
    startDate?: string;
    endDate?: string;
    limit?: number;
  } = {},
): Promise<MeasurementEntry[]> {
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
  if (options.measurementTypeId !== undefined) {
    conditions.push('measurement_type_id = ?');
    params.push(options.measurementTypeId);
  }
  if (options.startDate !== undefined) {
    conditions.push('diary_date >= ?');
    params.push(options.startDate);
  }
  if (options.endDate !== undefined) {
    conditions.push('diary_date <= ?');
    params.push(options.endDate);
  }
  const rows = await repo.db.all<{ payload: string }>(
    `SELECT payload FROM measurement_entries WHERE ${conditions.join(' AND ')} ORDER BY rowid`,
    params,
  );
  const filtered = rows
    .map((row) => measurementEntrySchema.parse(JSON.parse(row.payload)))
    .filter((entry) => !entry.deletedAt)
    .sort(
      (a, b) =>
        b.diaryDate.localeCompare(a.diaryDate) ||
        b.loggedAt.localeCompare(a.loggedAt) ||
        b.id.localeCompare(a.id),
    );

  if (options.limit !== undefined) {
    return filtered.slice(0, Math.max(0, Math.floor(options.limit)));
  }
  return filtered;
}
