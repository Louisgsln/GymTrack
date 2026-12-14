import type { Database } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import { SYNCABLE_ENTITY_ORDER } from '../types/authSync';
import {
  consentTypeSchema,
  type ConsentRecord,
  type ConsentType,
} from '../types/ecosystemPlatform';
import { DomainError } from '../utils/errors';
import { sha256Hex } from '../utils/sha256';

let companionSnapshotCleaner: (() => Promise<void>) | null = null;
const pendingDatabaseDeletions = new Set<string>();

/** Register the native Watch/Widget snapshot cleaner (wired by CompanionSync). */
export function registerCompanionSnapshotCleaner(
  cleaner: (() => Promise<void>) | null,
): void {
  companionSnapshotCleaner = cleaner;
}

/** Best-effort purge of shared App Group / SharedPreferences companion snapshots. */
export async function clearRegisteredCompanionSnapshot(): Promise<void> {
  if (companionSnapshotCleaner) {
    try {
      await companionSnapshotCleaner();
    } catch {
      // Best-effort companion purge must never block logout or account deletion.
    }
    return;
  }
  try {
    const expo = await import('expo');
    const bridge = expo.requireOptionalNativeModule?.<{
      clearSnapshot?(): Promise<void>;
    }>('GymTrackCompanions');
    await bridge?.clearSnapshot?.();
  } catch {
    // Node/test environment or build without native companion module.
  }
}

/** Returns true once when `ownerId`'s isolated SQLite database file should be deleted after close. */
export function consumePendingDatabaseDeletion(ownerId: string): boolean {
  return pendingDatabaseDeletions.delete(ownerId);
}

export interface DataRetentionRule {
  readonly id:
    | 'TEMP_AI_IMAGES'
    | 'SYNC_QUEUE'
    | 'PRIVATE_NOTES'
    | 'OPTIONAL_MEDICATION'
    | 'PROGRESS_PHOTOS'
    | 'CONSENT_AUDIT';
  readonly retentionWindow: string;
  readonly autoPurged: boolean;
  readonly sharedByDefault: false;
  readonly isolationLevel:
    | 'TEMP_TTL'
    | 'LOCAL_COMPACTED'
    | 'PRIVATE_LOCKED'
    | 'SENSITIVE_ISOLATED'
    | 'USER_CONTROLLED';
  readonly summary: string;
}

/**
 * Structured GDPR data retention policy summary (§180).
 */
export const DATA_RETENTION_POLICY = {
  version: '2026-09-v1',
  tempAiImagesTtlHours: 24,
  syncQueueCompactionDays: 7,
  privateNotesNeverAutoShared: true,
  optionalMedicationIsolated: true,
  rules: [
    {
      id: 'TEMP_AI_IMAGES',
      retentionWindow: '24h TTL (auto-purged)',
      autoPurged: true,
      sharedByDefault: false,
      isolationLevel: 'TEMP_TTL',
      summary:
        'Temporary AI meal-scan images expire automatically after 24 hours unless explicitly kept by the user.',
    },
    {
      id: 'SYNC_QUEUE',
      retentionWindow: '7 days post-sync (compacted)',
      autoPurged: true,
      sharedByDefault: false,
      isolationLevel: 'LOCAL_COMPACTED',
      summary:
        'Synced outbox entries are periodically compacted locally after server acknowledgment.',
    },
    {
      id: 'PRIVATE_NOTES',
      retentionWindow: 'Until deleted by user',
      autoPurged: false,
      sharedByDefault: false,
      isolationLevel: 'PRIVATE_LOCKED',
      summary:
        'Local private food notes are never auto-shared to social feeds, AI prompts, or default exports.',
    },
    {
      id: 'OPTIONAL_MEDICATION',
      retentionWindow: 'Until deleted by user (strictly isolated)',
      autoPurged: false,
      sharedByDefault: false,
      isolationLevel: 'SENSITIVE_ISOLATED',
      summary:
        'Optional medication and side-effect logs remain strictly private and excluded from social, AI, and default exports.',
    },
    {
      id: 'PROGRESS_PHOTOS',
      retentionWindow: 'Until deleted by user (private only)',
      autoPurged: false,
      sharedByDefault: false,
      isolationLevel: 'PRIVATE_LOCKED',
      summary:
        'Progress photos remain locked to private visibility with EXIF metadata stripped before storage.',
    },
    {
      id: 'CONSENT_AUDIT',
      retentionWindow: 'Until account deletion',
      autoPurged: false,
      sharedByDefault: false,
      isolationLevel: 'USER_CONTROLLED',
      summary:
        'GDPR consent grants and revocations are recorded with version and timestamp until account deletion.',
    },
  ] as readonly DataRetentionRule[],
} as const;

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function compareConsentNewestFirst(a: ConsentRecord, b: ConsentRecord): number {
  const byUpdated = b.updatedAt.localeCompare(a.updatedAt);
  if (byUpdated !== 0) return byUpdated;
  const byGranted = b.grantedAt.localeCompare(a.grantedAt);
  if (byGranted !== 0) return byGranted;
  return b.revision - a.revision;
}

export interface RecordConsentInput {
  consentType: ConsentType;
  version: string;
  granted: boolean;
  nowIso?: string;
}

/**
 * Records a versioned GDPR / telemetry consent decision (`consent_records`, §180).
 */
export async function recordConsent(
  repo: EntityRepository,
  ownerId: string,
  input: RecordConsentInput,
): Promise<ConsentRecord> {
  assertOwner(repo, ownerId);
  const parsedType = consentTypeSchema.parse(input.consentType);
  const version = input.version.trim();
  if (version.length === 0 || version.length > 40) {
    throw new DomainError('INVALID_PROFILE');
  }

  return repo.db.transaction(async (tx) => {
    const base = repo.base();
    const timestamp = input.nowIso ?? base.createdAt;
    return repo.save(
      'consent_records',
      {
        ...base,
        consentType: parsedType,
        version,
        granted: input.granted,
        grantedAt: timestamp,
        revokedAt: input.granted ? null : timestamp,
        deletedAt: null,
      },
      tx,
    );
  });
}

/**
 * Revokes all active granted consent records of the specified `consentType` (§180).
 * Returns the latest revoked record, or `null` if no active consent existed.
 */
export async function revokeConsent(
  repo: EntityRepository,
  ownerId: string,
  consentType: ConsentType,
  options?: { nowIso?: string },
): Promise<ConsentRecord | null> {
  assertOwner(repo, ownerId);
  const parsedType = consentTypeSchema.parse(consentType);

  return repo.db.transaction(async (tx) => {
    const records = (await repo.list('consent_records', tx))
      .filter(
        (record) =>
          !record.deletedAt &&
          record.consentType === parsedType &&
          record.granted &&
          !record.revokedAt,
      )
      .sort(compareConsentNewestFirst);

    if (records.length === 0) {
      return null;
    }

    const revokedAt = options?.nowIso ?? repo.runtime.now();
    let latestRevoked: ConsentRecord | null = null;
    for (const record of records) {
      const saved = await repo.save(
        'consent_records',
        {
          ...record,
          granted: false,
          revokedAt,
        },
        tx,
      );
      if (!latestRevoked) {
        latestRevoked = saved;
      }
    }
    return latestRevoked;
  });
}

/**
 * Lists the currently active (granted and not revoked) consent per `consentType` (§180).
 */
export async function listActiveConsents(
  repo: EntityRepository,
  ownerId: string,
): Promise<ConsentRecord[]> {
  assertOwner(repo, ownerId);
  const records = (await repo.list('consent_records'))
    .filter((record) => !record.deletedAt)
    .sort(compareConsentNewestFirst);

  const latestByType = new Map<ConsentType, ConsentRecord>();
  for (const record of records) {
    if (!latestByType.has(record.consentType)) {
      latestByType.set(record.consentType, record);
    }
  }

  return [...latestByType.values()].filter(
    (record) => record.granted && !record.revokedAt,
  );
}

/**
 * Lists full consent audit history for the owner, newest first.
 */
export async function listConsentHistory(
  repo: EntityRepository,
  ownerId: string,
): Promise<ConsentRecord[]> {
  assertOwner(repo, ownerId);
  return (await repo.list('consent_records'))
    .filter((record) => !record.deletedAt)
    .sort(compareConsentNewestFirst);
}

/**
 * Returns `true` iff the owner currently holds an active unrevoked consent for `consentType`.
 */
export async function hasConsent(
  repo: EntityRepository,
  ownerId: string,
  consentType: ConsentType,
): Promise<boolean> {
  const parsedType = consentTypeSchema.parse(consentType);
  const active = await listActiveConsents(repo, ownerId);
  return active.some((record) => record.consentType === parsedType);
}

export interface CloudAccountDeleter {
  deleteAccountData(ownerId: string): Promise<{ deletedAt?: string }>;
}

export interface RequestAccountDeletionInput {
  confirmed: boolean;
  confirmationPhrase: string;
  nowIso?: string;
  cloudDeleter?: CloudAccountDeleter;
  clearCompanionSnapshot?: () => Promise<void>;
  deleteDatabase?: () => Promise<void>;
}

export interface AccountDeletionResult {
  ownerId: string;
  localStatus: 'DELETED';
  cloudPurgeStatus: 'DELETED' | 'PENDING_CLOUD_CONFIG';
  deletedAt: string;
  tablesCleared: Record<string, number>;
  totalLocalRowsDeleted: number;
}

/**
 * Local-only non-synced owner-scoped SQLite tables cleared during account deletion (§181).
 */
export const LOCAL_OWNER_TABLES = [
  'sync_queue',
  'sync_cursors',
  'sync_conflicts',
  'daily_aggregates',
  'training_aggregates',
  'domain_events',
  'search_history',
  'background_jobs',
  'temp_ai_images',
  'progress_photo_files',
  'notification_preferences',
  'rate_limit_buckets',
  'feature_flags_cache',
  'workout_media_files',
  'exercise_media_files',
] as const;

export const ACCOUNT_DELETION_CONFIRMATION_PHRASE = 'DELETE';

export function localDeletionReceiptKey(ownerId: string): string {
  return `account-deletion:${sha256Hex(ownerId)}`;
}

/**
 * Atomically deletes all local owner rows across all 64 syncable tables (in reverse
 * FK-safe child-before-parent order) plus all local-only owner tables, purges
 * owner-scoped `local_settings` (including `orbit.steps.<source>.<ownerId>`), clears
 * Watch/Widget companion snapshots, and schedules isolated database file deletion (§181).
 */
export async function requestAccountDeletion(
  db: Database,
  ownerId: string,
  input: RequestAccountDeletionInput,
  eraseMedia?: (ownerId: string) => Promise<void>,
): Promise<AccountDeletionResult> {
  if (
    input.confirmed !== true ||
    typeof input.confirmationPhrase !== 'string' ||
    input.confirmationPhrase.trim().toUpperCase() !==
      ACCOUNT_DELETION_CONFIRMATION_PHRASE
  ) {
    throw new DomainError('DELETION_CONFIRMATION_REQUIRED');
  }

  const deletedAt = input.nowIso ?? new Date().toISOString();
  const ownerIdHash = sha256Hex(ownerId);
  const receiptKey = localDeletionReceiptKey(ownerId);
  const legacyReceiptKey = `account-deletion:${ownerId}`;
  let cloudPurgeStatus: 'DELETED' | 'PENDING_CLOUD_CONFIG' =
    'PENDING_CLOUD_CONFIG';

  // A retry can finish device cleanup after the remote account has already been removed.
  const prior =
    input.cloudDeleter &&
    (await db.first<{ done: number }>(
      "SELECT 1 AS done FROM local_settings WHERE key IN (?, ?) AND json_extract(value,'$.cloudPurgeStatus')='DELETED'",
      [receiptKey, legacyReceiptKey],
    ));
  if (input.cloudDeleter && !prior) {
    await input.cloudDeleter.deleteAccountData(ownerId);
  }
  if (input.cloudDeleter) cloudPurgeStatus = 'DELETED';

  const tablesCleared: Record<string, number> = {};
  let totalLocalRowsDeleted = 0;

  // Delete child tables before parent tables to satisfy PRAGMA foreign_keys = ON
  const syncableReverseOrder = [...SYNCABLE_ENTITY_ORDER].reverse();

  await db.transaction(async (tx) => {
    for (const table of LOCAL_OWNER_TABLES) {
      const countRow = await tx.first<{ count: number }>(
        `SELECT COUNT(*) AS count FROM ${table} WHERE owner_id = ?`,
        [ownerId],
      );
      const count = Number(countRow?.count ?? 0);
      await tx.run(`DELETE FROM ${table} WHERE owner_id = ?`, [ownerId]);
      tablesCleared[table] = count;
      totalLocalRowsDeleted += count;
    }

    for (const table of syncableReverseOrder) {
      const countRow = await tx.first<{ count: number }>(
        `SELECT COUNT(*) AS count FROM ${table} WHERE owner_id = ?`,
        [ownerId],
      );
      const count = Number(countRow?.count ?? 0);
      await tx.run(`DELETE FROM ${table} WHERE owner_id = ?`, [ownerId]);
      tablesCleared[table] = count;
      totalLocalRowsDeleted += count;
    }

    // Keys are `namespace:owner[:operation]`, `account-migration:<src>:<owner>`,
    // or `orbit.steps.<source>.<owner>`. A request ID can equal a different
    // owner's ID, so only match the owner segment or explicit suffixes.
    const ownedSetting = `
      instr(substr(key, instr(key, ':')) || ':', ?) = 1
      OR (key GLOB 'account-migration:*' AND substr(key, -length(?)) = ?)
      OR (key GLOB 'orbit.steps.*' AND substr(key, -length(?)) = ?)`;
    const settingParams = [
      `:${ownerId}:`,
      `:${ownerId}`,
      `:${ownerId}`,
      `.${ownerId}`,
      `.${ownerId}`,
    ];
    const settingsCountRow = await tx.first<{ count: number }>(
      `SELECT COUNT(*) AS count FROM local_settings WHERE ${ownedSetting}`,
      settingParams,
    );
    const settingsCount = Number(settingsCountRow?.count ?? 0);
    await tx.run(
      `DELETE FROM local_settings WHERE ${ownedSetting}`,
      settingParams,
    );
    tablesCleared.local_settings = settingsCount;
    totalLocalRowsDeleted += settingsCount;

    // Store only an anonymized SHA-256 hash receipt (never the raw ownerId).
    const receiptPayload = JSON.stringify({
      ownerIdHash,
      localStatus: 'DELETED',
      cloudPurgeStatus,
      deletedAt,
      totalLocalRowsDeleted,
    });
    await tx.run(
      `INSERT INTO local_settings(key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [receiptKey, receiptPayload],
    );
  });

  if (eraseMedia) await eraseMedia(ownerId);
  if (input.clearCompanionSnapshot) {
    await input.clearCompanionSnapshot();
  } else {
    await clearRegisteredCompanionSnapshot();
  }
  pendingDatabaseDeletions.add(ownerId);
  if (input.deleteDatabase) {
    await input.deleteDatabase();
  }
  return {
    ownerId,
    localStatus: 'DELETED',
    cloudPurgeStatus,
    deletedAt,
    tablesCleared,
    totalLocalRowsDeleted,
  };
}
