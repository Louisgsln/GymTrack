import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import {
  isPullOnlyEntityType,
  localMigrationSummarySchema,
  SYNCABLE_ENTITY_ORDER,
  type LocalMigrationSummary,
} from '../types/authSync';
import { schemas, type EntityType } from '../types/entities';
import { DomainError } from '../utils/errors';

export type MigrationDomain = 'training' | 'nutrition' | 'health' | 'profile';

export interface LocalMigrationDomainBreakdown {
  training: number;
  nutrition: number;
  health: number;
  profile: number;
}

export interface LocalMigrationCandidates {
  sourceOwnerId: string;
  totalEntities: number;
  tables: Record<EntityType, number>;
  domains: LocalMigrationDomainBreakdown;
}

export interface StoredMigrationReceipt {
  summary: LocalMigrationSummary;
  requestId: string | null;
}

export interface MigrateLocalOwnerOptions {
  sourceOwnerId: string;
  targetAccountId: string;
  confirmed: boolean;
  now?: () => string;
  id?: () => string;
  requestId?: string;
}

const storedMigrationReceiptSchema = z.object({
  summary: localMigrationSummarySchema,
  requestId: z.string().min(1).nullable().optional(),
});

const ENTITY_DOMAIN_MAP: Record<EntityType, MigrationDomain> = {
  user_profiles: 'profile',
  exercises: 'training',
  exercise_media: 'training',
  routine_folders: 'training',
  routines: 'training',
  programs: 'training',
  program_routines: 'training',
  workouts: 'training',
  superset_groups: 'training',
  routine_exercises: 'training',
  routine_sets: 'training',
  workout_exercises: 'training',
  workout_sets: 'training',
  workout_media: 'training',
  meal_slots: 'nutrition',
  user_foods: 'nutrition',
  food_diary_entries: 'nutrition',
  food_notes: 'nutrition',
  food_reports: 'nutrition',
  saved_meals: 'nutrition',
  saved_meal_items: 'nutrition',
  recipes: 'nutrition',
  recipe_ingredients: 'nutrition',
  nutrition_goals: 'nutrition',
  daily_nutrition_overrides: 'nutrition',
  water_logs: 'health',
  activity_entries: 'health',
  step_entries: 'health',
  weight_entries: 'health',
  measurement_types: 'health',
  measurement_entries: 'health',
  daily_completions: 'health',
  fasting_plans: 'health',
  fasting_logs: 'health',
  progress_photos: 'health',
  meal_plans: 'nutrition',
  meal_plan_days: 'nutrition',
  meal_plan_meals: 'nutrition',
  grocery_lists: 'nutrition',
  grocery_items: 'nutrition',
  pantry_items: 'nutrition',
  optional_medication_logs: 'health',
  optional_side_effect_logs: 'health',
  follows: 'profile',
  follow_requests: 'profile',
  blocks: 'profile',
  posts: 'profile',
  workout_posts: 'profile',
  community_groups: 'profile',
  group_members: 'profile',
  group_posts: 'profile',
  group_comments: 'profile',
  likes: 'profile',
  comments: 'profile',
  reports: 'profile',
  notifications: 'profile',
  diary_share_permissions: 'profile',
  share_links: 'profile',
  activity_adjustments: 'health',
  health_connections: 'health',
  consent_records: 'profile',
  home_preferences: 'profile',
  subscriptions: 'profile',
  entitlements: 'profile',
};

function generateUuid(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function migrationReceiptKey(
  sourceOwnerId: string,
  targetAccountId: string,
): string {
  return `account-migration:${sourceOwnerId}:${targetAccountId}`;
}

export function domainForEntityType(entityType: EntityType): MigrationDomain {
  return ENTITY_DOMAIN_MAP[entityType];
}

/**
 * Counts non-deleted pushable entities belonging to `sourceOwnerId` across all
 * 64 syncable tables in `SYNCABLE_ENTITY_ORDER` (excluding server-authoritative
 * pull-only tables `subscriptions` & `entitlements`). Pure read-only inspection.
 */
export async function inspectLocalMigrationCandidates(
  localDb: Database,
  sourceOwnerId: string,
): Promise<LocalMigrationCandidates> {
  const tables = {} as Record<EntityType, number>;
  const domains: LocalMigrationDomainBreakdown = {
    training: 0,
    nutrition: 0,
    health: 0,
    profile: 0,
  };
  let totalEntities = 0;

  for (const table of SYNCABLE_ENTITY_ORDER) {
    if (isPullOnlyEntityType(table)) {
      tables[table] = 0;
      continue;
    }
    const row = await localDb.first<{ count: number }>(
      `SELECT COUNT(*) AS count FROM ${table} WHERE owner_id = ? AND json_extract(payload, '$.deletedAt') IS NULL`,
      [sourceOwnerId],
    );
    const count = Number(row?.count ?? 0);
    tables[table] = count;
    totalEntities += count;
    domains[ENTITY_DOMAIN_MAP[table]] += count;
  }

  return {
    sourceOwnerId,
    totalEntities,
    tables,
    domains,
  };
}

async function readMigrationReceipt(
  conn: SqlConnection,
  sourceOwnerId: string,
  targetAccountId: string,
): Promise<StoredMigrationReceipt | null> {
  const key = migrationReceiptKey(sourceOwnerId, targetAccountId);
  const row = await conn.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [key],
  );
  if (!row) return null;
  const parsed = storedMigrationReceiptSchema.parse(JSON.parse(row.value));
  return {
    summary: parsed.summary,
    requestId: parsed.requestId ?? null,
  };
}

export async function getMigrationReceipt(
  targetDb: Database,
  sourceOwnerId: string,
  targetAccountId: string,
): Promise<StoredMigrationReceipt | null> {
  return readMigrationReceipt(targetDb, sourceOwnerId, targetAccountId);
}

export async function hasCompletedMigration(
  targetDb: Database,
  sourceOwnerId: string,
  targetAccountId: string,
): Promise<boolean> {
  return (
    (await readMigrationReceipt(targetDb, sourceOwnerId, targetAccountId)) !==
    null
  );
}

interface RawEntityRow {
  id: string;
  owner_id: string;
  revision: number;
  payload: string;
  updated_at: string;
}

/**
 * Atomically copies all entities owned by `sourceOwnerId` from `localDb` into
 * `targetDb` under `targetAccountId` in parent-before-child FK-safe order.
 *
 * - Strictly requires `confirmed === true` (never auto-claims local data).
 * - Leaves `localDb` completely untouched.
 * - Rewrites `owner_id` & `payload.ownerId` to `targetAccountId`, keeps original UUIDs,
 *   resets `revision = 1`, enqueues fresh `PENDING` `UPSERT` outbox operations with
 *   `base_revision = 0`, and writes an atomic receipt to `targetDb.local_settings`.
 * - Rolls back completely on any error.
 */
export async function migrateLocalOwnerToAccount(
  localDb: Database,
  targetDb: Database,
  options: MigrateLocalOwnerOptions,
): Promise<LocalMigrationSummary> {
  if (options.confirmed !== true) {
    throw new DomainError('MIGRATION_CONFIRMATION_REQUIRED');
  }

  const sourceOwnerId = z.uuid().parse(options.sourceOwnerId);
  const targetAccountId = z.uuid().parse(options.targetAccountId);
  const receiptKey = migrationReceiptKey(sourceOwnerId, targetAccountId);
  const requestId = options.requestId?.trim() || null;

  const existingBeforeRead = await readMigrationReceipt(
    targetDb,
    sourceOwnerId,
    targetAccountId,
  );
  if (existingBeforeRead) {
    if (requestId && existingBeforeRead.requestId === requestId) {
      return existingBeforeRead.summary;
    }
    throw new DomainError('MIGRATION_ALREADY_COMPLETED');
  }

  // Snapshot source owner rows read-only from localDb before opening targetDb transaction.
  // Server-authoritative pull-only tables (`subscriptions`, `entitlements`) are NEVER copied
  // or enqueued as client mutations during local-to-account migration (§158–§160).
  const sourceSnapshot = new Map<EntityType, RawEntityRow[]>();
  for (const entityType of SYNCABLE_ENTITY_ORDER) {
    if (isPullOnlyEntityType(entityType)) continue;
    const rows = await localDb.all<RawEntityRow>(
      `SELECT id, owner_id, revision, payload, updated_at FROM ${entityType} WHERE owner_id = ? ORDER BY rowid ASC`,
      [sourceOwnerId],
    );
    if (rows.length > 0) {
      sourceSnapshot.set(entityType, rows);
    }
  }

  const migratedAt = (options.now ?? (() => new Date().toISOString()))();
  const nextId = options.id ?? generateUuid;

  return targetDb.transaction(async (tx) => {
    const existingInsideTx = await readMigrationReceipt(
      tx,
      sourceOwnerId,
      targetAccountId,
    );
    if (existingInsideTx) {
      if (requestId && existingInsideTx.requestId === requestId) {
        return existingInsideTx.summary;
      }
      throw new DomainError('MIGRATION_ALREADY_COMPLETED');
    }

    const tablesCopied: Record<string, number> = {};
    let totalEntitiesMigrated = 0;
    let outboxOpsEnqueued = 0;

    for (const entityType of SYNCABLE_ENTITY_ORDER) {
      const rows = sourceSnapshot.get(entityType);
      if (!rows || rows.length === 0) continue;

      let copiedInTable = 0;
      for (const row of rows) {
        const parsedPayload = JSON.parse(row.payload) as Record<
          string,
          unknown
        >;
        const rewrittenPayload = {
          ...parsedPayload,
          id: row.id,
          ownerId: targetAccountId,
          revision: 1,
          updatedAt: migratedAt,
        };
        const validated = schemas[entityType].parse(rewrittenPayload);
        const serialized = JSON.stringify(validated);

        await tx.run(
          `INSERT INTO ${entityType}(id, owner_id, revision, payload, updated_at) VALUES (?,?,?,?,?)`,
          [row.id, targetAccountId, 1, serialized, migratedAt],
        );

        await tx.run(
          `INSERT INTO sync_queue(operation_id, owner_id, entity_type, entity_id, operation, payload, base_revision, created_at, next_attempt_at)
           VALUES (?,?,?,?,'UPSERT',?,?,?,?)`,
          [
            nextId(),
            targetAccountId,
            entityType,
            row.id,
            serialized,
            0,
            migratedAt,
            migratedAt,
          ],
        );

        copiedInTable += 1;
        totalEntitiesMigrated += 1;
        outboxOpsEnqueued += 1;
      }

      if (copiedInTable > 0) {
        tablesCopied[entityType] = copiedInTable;
      }
    }

    const summary = localMigrationSummarySchema.parse({
      sourceOwnerId,
      targetAccountId,
      tablesCopied,
      totalEntitiesMigrated,
      outboxOpsEnqueued,
      receiptKey,
      migratedAt,
    });

    await tx.run('INSERT INTO local_settings(key, value) VALUES (?, ?)', [
      receiptKey,
      JSON.stringify({
        summary,
        requestId,
      }),
    ]);

    return summary;
  });
}
