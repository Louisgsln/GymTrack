import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import {
  medicationCategorySchema,
  medicationDoseUnitSchema,
  medicationPrefsSchema,
  optionalMedicationLogSchema,
  optionalSideEffectLogSchema,
  sideEffectSymptomSchema,
  type MedicationCategory,
  type MedicationDoseUnit,
  type MedicationPrefs,
  type OptionalMedicationLog,
  type OptionalSideEffectLog,
  type SideEffectSymptom,
} from '../types/aiSmartHealth';
import { hhmmTimeSchema } from '../types/healthProgress';
import {
  dayOfWeekSchema,
  daysOfWeek,
  type DayOfWeek,
} from '../types/nutritionAdvanced';
import { localDiaryDate } from '../features/nutrition/calculations';
import { DomainError } from '../utils/errors';
import type {
  DailyReminderScheduleRequest,
  ReminderNotificationAdapter,
  ReminderPermissionStatus,
  ReminderSyncStatus,
} from './loggingReminders';

// ---------------------------------------------------------------------------
// Strict Medical Safety Constants & Sensitive Health Entity Isolation (§133–§136, §227)
// ---------------------------------------------------------------------------

export const MEDICAL_SAFETY_DISCLAIMER_EN =
  "Tracking only. Follow your prescriber's instructions.";

export const MEDICAL_SAFETY_DISCLAIMER_FR =
  'Suivi uniquement. Suivez les instructions de votre prescripteur.';

export function getMedicalSafetyDisclaimer(locale: 'fr' | 'en'): string {
  return locale === 'fr'
    ? MEDICAL_SAFETY_DISCLAIMER_FR
    : MEDICAL_SAFETY_DISCLAIMER_EN;
}

export const SENSITIVE_HEALTH_ENTITY_TYPES = [
  'optional_medication_logs',
  'optional_side_effect_logs',
] as const;

export type SensitiveHealthEntityType =
  (typeof SENSITIVE_HEALTH_ENTITY_TYPES)[number];

export function isSensitiveHealthEntity(
  entityType: string,
): entityType is SensitiveHealthEntityType {
  return (SENSITIVE_HEALTH_ENTITY_TYPES as readonly string[]).includes(
    entityType,
  );
}

export const DEFAULT_MEDICATION_PREFS: MedicationPrefs = {
  enabled: false,
  nonMedicalAcknowledged: false,
};

export const medicationReminderPrefix = 'gymtrack-medication-reminder:';

export function medicationPrefsSettingKey(ownerId: string): string {
  return `medication-prefs:${ownerId}`;
}

export function medicationRemindersOwnerPrefix(ownerId: string): string {
  return `${medicationReminderPrefix}${ownerId}:`;
}

// ---------------------------------------------------------------------------
// Service Input / Output Contracts
// ---------------------------------------------------------------------------

export interface MedicationPrefsPatch {
  enabled?: boolean;
  nonMedicalAcknowledged?: boolean;
  medicationLabel?: string | null;
  reminderDaysOfWeek?: readonly DayOfWeek[] | null;
  reminderTime?: string | null;
}

export interface LogMedicationDoseInput {
  medicationName: string;
  category: MedicationCategory;
  doseValue: number;
  doseUnit: MedicationDoseUnit;
  takenAt?: string;
  diaryDate?: string;
  injectionSite?: string;
  note?: string;
  /** Strictly locked to `'PRIVATE'`; passing any other value throws `MEDICATION_PRIVACY_VIOLATION`. */
  visibility?: string;
}

export interface ListMedicationLogsOptions {
  startDate?: string;
  endDate?: string;
  category?: MedicationCategory;
  limit?: number;
}

export interface LogSideEffectInput {
  symptom: SideEffectSymptom;
  customSymptom?: string;
  severity: number;
  loggedAt?: string;
  diaryDate?: string;
  note?: string;
  /** Strictly locked to `'PRIVATE'`; passing any other value throws `MEDICATION_PRIVACY_VIOLATION`. */
  visibility?: string;
}

export interface ListSideEffectsOptions {
  startDate?: string;
  endDate?: string;
  symptom?: SideEffectSymptom;
  limit?: number;
}

export interface MedicationReminderSyncOptions {
  requestPermission?: boolean;
  locale?: 'fr' | 'en';
}

export interface MedicationReminderSyncResult {
  status: ReminderSyncStatus;
  permission: ReminderPermissionStatus;
  scheduled: DailyReminderScheduleRequest[];
  days: DayOfWeek[];
}

/** Neutral, factual tracking counts — zero clinical or diagnostic interpretation (§136, §227). */
export interface MedicationHistorySummary {
  totalLoggedDoses: number;
  lastDoseDate: string | null;
  lastDoseTakenAt: string | null;
  dosesByCategory: Record<MedicationCategory, number>;
  totalSideEffects: number;
  lastSideEffectDate: string | null;
  symptomCounts: Partial<Record<SideEffectSymptom, number>>;
}

// ---------------------------------------------------------------------------
// Internal Validation Helpers
// ---------------------------------------------------------------------------

const isoDateSchema = z.iso.date();
const isoDatetimeSchema = z.iso.datetime();

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function assertPrivateVisibility(visibility: unknown): void {
  if (visibility !== undefined && visibility !== 'PRIVATE') {
    throw new DomainError('MEDICATION_PRIVACY_VIOLATION');
  }
}

function assertValidMedicationReminderTime(time: string): string {
  if (!hhmmTimeSchema.safeParse(time).success) {
    throw new DomainError('INVALID_REMINDER_TIME');
  }
  return time;
}

function normalizeReminderDays(days: readonly DayOfWeek[]): DayOfWeek[] {
  const unique = new Set<DayOfWeek>();
  for (const day of days) {
    const parsed = dayOfWeekSchema.parse(day);
    unique.add(parsed);
  }
  return daysOfWeek.filter((day) => unique.has(day));
}

function normalizeOptionalTrimmed(
  value: string | null | undefined,
): string | undefined {
  if (value === undefined || value === null) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function compareDoseDesc(
  a: OptionalMedicationLog,
  b: OptionalMedicationLog,
): number {
  return (
    b.takenAt.localeCompare(a.takenAt) ||
    b.diaryDate.localeCompare(a.diaryDate) ||
    b.id.localeCompare(a.id)
  );
}

function compareSideEffectDesc(
  a: OptionalSideEffectLog,
  b: OptionalSideEffectLog,
): number {
  return (
    b.loggedAt.localeCompare(a.loggedAt) ||
    b.diaryDate.localeCompare(a.diaryDate) ||
    b.id.localeCompare(a.id)
  );
}

async function assertMedicationEnabled(
  db: SqlConnection,
  ownerId: string,
): Promise<MedicationPrefs> {
  const prefs = await readMedicationPrefs(db, ownerId);
  if (!prefs.enabled || !prefs.nonMedicalAcknowledged) {
    throw new DomainError('MEDICATION_NOT_ENABLED');
  }
  return prefs;
}

async function readMedicationPrefs(
  conn: SqlConnection,
  ownerId: string,
): Promise<MedicationPrefs> {
  const row = await conn.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [medicationPrefsSettingKey(ownerId)],
  );
  if (!row) {
    return { ...DEFAULT_MEDICATION_PREFS };
  }
  try {
    const parsed = medicationPrefsSchema.safeParse(JSON.parse(row.value));
    if (parsed.success) {
      if (parsed.data.enabled && !parsed.data.nonMedicalAcknowledged) {
        return {
          ...parsed.data,
          enabled: false,
        };
      }
      return parsed.data;
    }
  } catch {
    // Fall back safely to disabled defaults on unreadable setting.
  }
  return { ...DEFAULT_MEDICATION_PREFS };
}

// ---------------------------------------------------------------------------
// Opt-in Preferences (§133–§134, §227)
// ---------------------------------------------------------------------------

/** Read persisted optional medication tracking preferences from `local_settings` (disabled by default). */
export async function getMedicationPrefs(
  db: Database,
  ownerId: string,
): Promise<MedicationPrefs> {
  return readMedicationPrefs(db, ownerId);
}

/**
 * Validate and persist optional medication tracking preferences in `local_settings`.
 * - Enabling (`enabled: true`) strictly requires `nonMedicalAcknowledged: true`, else throws `MEDICATION_MEDICAL_ACK_REQUIRED`.
 * - Validates optional `reminderTime` (`HH:MM`), else throws `INVALID_REMINDER_TIME`.
 */
export async function saveMedicationPrefs(
  db: Database,
  ownerId: string,
  patch: MedicationPrefsPatch,
): Promise<MedicationPrefs> {
  return db.transaction(async (tx) => {
    const current = await readMedicationPrefs(tx, ownerId);

    const enabled = patch.enabled ?? current.enabled;
    const nonMedicalAcknowledged =
      patch.nonMedicalAcknowledged ?? current.nonMedicalAcknowledged;

    if (enabled && !nonMedicalAcknowledged) {
      throw new DomainError('MEDICATION_MEDICAL_ACK_REQUIRED');
    }

    let medicationLabel: string | undefined;
    if (patch.medicationLabel === null) {
      medicationLabel = undefined;
    } else if (patch.medicationLabel !== undefined) {
      medicationLabel = normalizeOptionalTrimmed(patch.medicationLabel);
    } else {
      medicationLabel = current.medicationLabel;
    }

    let reminderDaysOfWeek: DayOfWeek[] | undefined;
    if (patch.reminderDaysOfWeek === null) {
      reminderDaysOfWeek = undefined;
    } else if (patch.reminderDaysOfWeek !== undefined) {
      reminderDaysOfWeek = normalizeReminderDays(patch.reminderDaysOfWeek);
    } else {
      reminderDaysOfWeek = current.reminderDaysOfWeek;
    }

    let reminderTime: string | undefined;
    if (patch.reminderTime === null || patch.reminderTime === '') {
      reminderTime = undefined;
    } else if (patch.reminderTime !== undefined) {
      reminderTime = assertValidMedicationReminderTime(patch.reminderTime);
    } else if (current.reminderTime !== undefined) {
      reminderTime = assertValidMedicationReminderTime(current.reminderTime);
    }

    const candidate: MedicationPrefs = {
      enabled,
      nonMedicalAcknowledged,
      ...(medicationLabel !== undefined ? { medicationLabel } : {}),
      ...(reminderDaysOfWeek !== undefined ? { reminderDaysOfWeek } : {}),
      ...(reminderTime !== undefined ? { reminderTime } : {}),
    };

    const validated = medicationPrefsSchema.parse(candidate);
    await tx.run(
      'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [medicationPrefsSettingKey(ownerId), JSON.stringify(validated)],
    );
    return validated;
  });
}

// ---------------------------------------------------------------------------
// Optional Medication Dose Logging (§133, §136, §171, §227)
// ---------------------------------------------------------------------------

/**
 * Record an optional strictly-private medication dose log.
 * Requires `prefs.enabled === true` (`MEDICATION_NOT_ENABLED`), strictly locks `visibility: 'PRIVATE'`
 * (`MEDICATION_PRIVACY_VIOLATION` if tampered), and emits zero dosing or frequency recommendations.
 */
export async function logMedicationDose(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogMedicationDoseInput,
): Promise<OptionalMedicationLog> {
  assertOwner(repo, ownerId);
  assertPrivateVisibility(input.visibility);

  const takenAt = input.takenAt
    ? isoDatetimeSchema.parse(input.takenAt)
    : repo.runtime.now();
  const diaryDate = input.diaryDate
    ? isoDateSchema.parse(input.diaryDate)
    : isoDateSchema.parse(localDiaryDate(new Date(takenAt)));
  const category = medicationCategorySchema.parse(input.category);
  const doseUnit = medicationDoseUnitSchema.parse(input.doseUnit);
  const injectionSite = normalizeOptionalTrimmed(input.injectionSite);
  const note =
    input.note !== undefined && input.note.trim().length > 0
      ? input.note
      : undefined;

  return db.transaction(async (tx) => {
    await assertMedicationEnabled(tx, ownerId);
    const base = repo.base();
    const candidate = optionalMedicationLogSchema.parse({
      ...base,
      medicationName: input.medicationName,
      category,
      doseValue: input.doseValue,
      doseUnit,
      takenAt,
      diaryDate,
      ...(injectionSite !== undefined ? { injectionSite } : {}),
      ...(note !== undefined ? { note } : {}),
      visibility: 'PRIVATE',
      deletedAt: null,
    });
    return repo.save('optional_medication_logs', candidate, tx);
  });
}

/** List non-deleted private medication dose logs for `ownerId`, sorted most-recent first. */
export async function listMedicationLogs(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: ListMedicationLogsOptions = {},
): Promise<OptionalMedicationLog[]> {
  assertOwner(repo, ownerId);

  const startDate = options.startDate
    ? isoDateSchema.parse(options.startDate)
    : undefined;
  const endDate = options.endDate
    ? isoDateSchema.parse(options.endDate)
    : undefined;
  if (startDate && endDate && startDate > endDate) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const category = options.category
    ? medicationCategorySchema.parse(options.category)
    : undefined;

  const all = await repo.list('optional_medication_logs', db);
  const filtered = all
    .filter((entry) => {
      if (entry.deletedAt) return false;
      if (entry.visibility !== 'PRIVATE') {
        throw new DomainError('MEDICATION_PRIVACY_VIOLATION');
      }
      if (category && entry.category !== category) return false;
      if (startDate && entry.diaryDate < startDate) return false;
      if (endDate && entry.diaryDate > endDate) return false;
      return true;
    })
    .sort(compareDoseDesc);

  if (options.limit !== undefined && options.limit >= 0) {
    return filtered.slice(0, options.limit);
  }
  return filtered;
}

/** Soft-delete a private medication dose log belonging to `ownerId`. */
export async function deleteMedicationLog(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  logId: string,
): Promise<OptionalMedicationLog> {
  assertOwner(repo, ownerId);
  return db.transaction(async (tx) => {
    const existing = await repo.get('optional_medication_logs', logId, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    if (existing.visibility !== 'PRIVATE') {
      throw new DomainError('MEDICATION_PRIVACY_VIOLATION');
    }
    return repo.save(
      'optional_medication_logs',
      {
        ...existing,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

// ---------------------------------------------------------------------------
// Optional Side-Effect Logging (§135–§136, §171, §227)
// ---------------------------------------------------------------------------

/**
 * Record an optional strictly-private side-effect log.
 * Requires `prefs.enabled === true` (`MEDICATION_NOT_ENABLED`), forces `visibility: 'PRIVATE'`
 * (`MEDICATION_PRIVACY_VIOLATION` if tampered), and validates `severity` in `1..5`.
 */
export async function logSideEffect(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: LogSideEffectInput,
): Promise<OptionalSideEffectLog> {
  assertOwner(repo, ownerId);
  assertPrivateVisibility(input.visibility);

  const loggedAt = input.loggedAt
    ? isoDatetimeSchema.parse(input.loggedAt)
    : repo.runtime.now();
  const diaryDate = input.diaryDate
    ? isoDateSchema.parse(input.diaryDate)
    : isoDateSchema.parse(localDiaryDate(new Date(loggedAt)));
  const symptom = sideEffectSymptomSchema.parse(input.symptom);
  const customSymptom = normalizeOptionalTrimmed(input.customSymptom);
  const note =
    input.note !== undefined && input.note.trim().length > 0
      ? input.note
      : undefined;

  return db.transaction(async (tx) => {
    await assertMedicationEnabled(tx, ownerId);
    const base = repo.base();
    const candidate = optionalSideEffectLogSchema.parse({
      ...base,
      diaryDate,
      loggedAt,
      symptom,
      ...(customSymptom !== undefined ? { customSymptom } : {}),
      severity: input.severity,
      ...(note !== undefined ? { note } : {}),
      visibility: 'PRIVATE',
      deletedAt: null,
    });
    return repo.save('optional_side_effect_logs', candidate, tx);
  });
}

/** List non-deleted private side-effect logs for `ownerId`, sorted most-recent first. */
export async function listSideEffects(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  options: ListSideEffectsOptions = {},
): Promise<OptionalSideEffectLog[]> {
  assertOwner(repo, ownerId);

  const startDate = options.startDate
    ? isoDateSchema.parse(options.startDate)
    : undefined;
  const endDate = options.endDate
    ? isoDateSchema.parse(options.endDate)
    : undefined;
  if (startDate && endDate && startDate > endDate) {
    throw new DomainError('INVALID_DATE_RANGE');
  }
  const symptom = options.symptom
    ? sideEffectSymptomSchema.parse(options.symptom)
    : undefined;

  const all = await repo.list('optional_side_effect_logs', db);
  const filtered = all
    .filter((entry) => {
      if (entry.deletedAt) return false;
      if (entry.visibility !== 'PRIVATE') {
        throw new DomainError('MEDICATION_PRIVACY_VIOLATION');
      }
      if (symptom && entry.symptom !== symptom) return false;
      if (startDate && entry.diaryDate < startDate) return false;
      if (endDate && entry.diaryDate > endDate) return false;
      return true;
    })
    .sort(compareSideEffectDesc);

  if (options.limit !== undefined && options.limit >= 0) {
    return filtered.slice(0, options.limit);
  }
  return filtered;
}

/** Soft-delete a private side-effect log belonging to `ownerId`. */
export async function deleteSideEffect(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  logId: string,
): Promise<OptionalSideEffectLog> {
  assertOwner(repo, ownerId);
  return db.transaction(async (tx) => {
    const existing = await repo.get('optional_side_effect_logs', logId, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    if (existing.visibility !== 'PRIVATE') {
      throw new DomainError('MEDICATION_PRIVACY_VIOLATION');
    }
    return repo.save(
      'optional_side_effect_logs',
      {
        ...existing,
        deletedAt: repo.runtime.now(),
      },
      tx,
    );
  });
}

// ---------------------------------------------------------------------------
// Opt-in User-Defined Reminders (§134, §227)
// ---------------------------------------------------------------------------

function buildMedicationReminderCopy(
  locale: 'fr' | 'en',
  day: DayOfWeek,
  medicationLabel?: string,
): { title: string; body: string } {
  const disclaimer = getMedicalSafetyDisclaimer(locale);
  if (locale === 'fr') {
    return {
      title: medicationLabel
        ? `Rappel de suivi : ${medicationLabel} (${day})`
        : `Rappel de suivi personnel (${day})`,
      body: `Rappel défini par vos soins. ${disclaimer}`,
    };
  }
  return {
    title: medicationLabel
      ? `Tracking reminder: ${medicationLabel} (${day})`
      : `Personal tracking reminder (${day})`,
    body: `User-defined reminder. ${disclaimer}`,
  };
}

/** Build user-defined medication reminder schedule requests (never invents default days or dosing frequency). */
export function planMedicationReminders(
  ownerId: string,
  prefs: MedicationPrefs,
  locale: 'fr' | 'en' = 'en',
): {
  planned: DailyReminderScheduleRequest[];
  days: DayOfWeek[];
} {
  if (!prefs.enabled || !prefs.nonMedicalAcknowledged) {
    return { planned: [], days: [] };
  }
  if (!prefs.reminderTime || !prefs.reminderDaysOfWeek?.length) {
    return { planned: [], days: [] };
  }

  const time = assertValidMedicationReminderTime(prefs.reminderTime);
  const days = normalizeReminderDays(prefs.reminderDaysOfWeek);
  const prefix = medicationRemindersOwnerPrefix(ownerId);

  const planned: DailyReminderScheduleRequest[] = days.map((day) => {
    const copy = buildMedicationReminderCopy(
      locale,
      day,
      prefs.medicationLabel,
    );
    return {
      id: `${prefix}${day.toLowerCase()}:${time}`,
      kind: 'WEIGH_IN',
      time,
      weekday: day,
      title: copy.title,
      body: copy.body,
    };
  });

  return { planned, days };
}

/**
 * Reconcile opt-in user-defined medication reminders against `ReminderNotificationAdapter`.
 * - User-defined days and time only (never proposes dosing frequency).
 * - Immediately cancels reminders under `gymtrack-medication-reminder:<ownerId>:` when disabled.
 * - Never fakes OS delivery when adapter is unavailable or permission is not granted.
 */
export async function syncMedicationReminders(
  db: Database,
  ownerId: string,
  adapter: ReminderNotificationAdapter | null | undefined,
  options: MedicationReminderSyncOptions = {},
): Promise<MedicationReminderSyncResult> {
  const prefs = await getMedicationPrefs(db, ownerId);
  const locale = options.locale ?? 'en';
  const prefix = medicationRemindersOwnerPrefix(ownerId);

  if (!adapter) {
    return {
      status: prefs.enabled ? 'unavailable' : 'off',
      permission: 'unavailable',
      scheduled: [],
      days: [],
    };
  }

  if (!prefs.enabled || !prefs.nonMedicalAcknowledged) {
    await adapter.cancelAllReminders(prefix);
    const permission = await adapter.getPermissionStatus(false);
    return {
      status: 'off',
      permission,
      scheduled: [],
      days: [],
    };
  }

  const permission = await adapter.getPermissionStatus(
    options.requestPermission ?? false,
  );
  if (permission !== 'granted') {
    await adapter.cancelAllReminders(prefix);
    return {
      status: permission === 'unavailable' ? 'unavailable' : 'denied',
      permission,
      scheduled: [],
      days: [],
    };
  }

  const { planned, days } = planMedicationReminders(ownerId, prefs, locale);
  await adapter.cancelAllReminders(prefix);
  for (const reminder of planned) {
    await adapter.scheduleDailyReminder(reminder);
  }

  return {
    status: planned.length > 0 ? 'scheduled' : 'ready',
    permission: 'granted',
    scheduled: planned,
    days,
  };
}

// ---------------------------------------------------------------------------
// Neutral Factual History Summary (§136, §227)
// ---------------------------------------------------------------------------

/**
 * Compute purely factual tracking counts for medication doses and side effects.
 * Contains zero clinical, diagnostic, or dosing interpretation.
 */
export function summarizeMedicationHistory(
  logs: readonly OptionalMedicationLog[],
  sideEffects: readonly OptionalSideEffectLog[],
): MedicationHistorySummary {
  const activeLogs = logs.filter((entry) => {
    if (entry.deletedAt) return false;
    if (entry.visibility !== 'PRIVATE') {
      throw new DomainError('MEDICATION_PRIVACY_VIOLATION');
    }
    return true;
  });

  const activeSideEffects = sideEffects.filter((entry) => {
    if (entry.deletedAt) return false;
    if (entry.visibility !== 'PRIVATE') {
      throw new DomainError('MEDICATION_PRIVACY_VIOLATION');
    }
    return true;
  });

  const sortedLogs = [...activeLogs].sort(compareDoseDesc);
  const sortedSideEffects = [...activeSideEffects].sort(compareSideEffectDesc);

  const dosesByCategory: Record<MedicationCategory, number> = {
    GLP1: 0,
    OTHER_OPTIONAL: 0,
  };
  for (const log of sortedLogs) {
    dosesByCategory[log.category] += 1;
  }

  const symptomCounts: Partial<Record<SideEffectSymptom, number>> = {};
  for (const entry of sortedSideEffects) {
    symptomCounts[entry.symptom] = (symptomCounts[entry.symptom] ?? 0) + 1;
  }

  const latestDose = sortedLogs[0] ?? null;
  const latestSideEffect = sortedSideEffects[0] ?? null;

  return {
    totalLoggedDoses: sortedLogs.length,
    lastDoseDate: latestDose?.diaryDate ?? null,
    lastDoseTakenAt: latestDose?.takenAt ?? null,
    dosesByCategory,
    totalSideEffects: sortedSideEffects.length,
    lastSideEffectDate: latestSideEffect?.diaryDate ?? null,
    symptomCounts,
  };
}
