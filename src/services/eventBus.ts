import { z } from 'zod';
import type { Database, SqlConnection, SqlValue } from '../database/connection';
import { assertValidDiaryDate } from '../features/nutrition/diaryOperations';
import {
  domainEventSchema,
  domainEventTypeSchema,
  type DomainEvent,
  type DomainEventType,
} from '../types/healthProgress';
import { reportError } from '../utils/errors';

export type DomainEventListener = (event: DomainEvent) => void;

export interface DomainEventBus {
  subscribe(listener: DomainEventListener): () => void;
  emit(event: DomainEvent): void;
  clear(): void;
  listenerCount(): number;
}

export interface RecordDomainEventInput {
  ownerId: string;
  eventType: DomainEventType;
  entityType?: string | null;
  entityId?: string | null;
  diaryDate?: string | null;
  payload?: Record<string, unknown>;
  id?: string;
  createdAt?: string;
}

export interface RecordDomainEventOptions {
  bus?: DomainEventBus;
  notify?: boolean;
  id?: string;
  createdAt?: string;
}

export interface ListDomainEventsOptions {
  eventTypes?: readonly DomainEventType[];
  entityType?: string;
  entityId?: string;
  diaryDate?: string;
  processed?: 'ALL' | 'PROCESSED' | 'UNPROCESSED';
  since?: string;
  until?: string;
  order?: 'ASC' | 'DESC';
  limit?: number;
}

interface DomainEventRow {
  id: string;
  owner_id: string;
  event_type: string;
  entity_type: string | null;
  entity_id: string | null;
  diary_date: string | null;
  payload: string;
  created_at: string;
  processed_at: string | null;
}

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.iso.datetime();
const positiveIntSchema = z.number().int().positive();

const SQL_BATCH_SIZE = 500;

function generateUuid(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    webCrypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function rowToDomainEvent(row: DomainEventRow): DomainEvent {
  return domainEventSchema.parse({
    id: row.id,
    ownerId: row.owner_id,
    eventType: row.event_type,
    entityType: row.entity_type,
    entityId: row.entity_id,
    diaryDate: row.diary_date,
    payload: JSON.parse(row.payload) as Record<string, unknown>,
    createdAt: row.created_at,
    processedAt: row.processed_at,
  });
}

/**
 * Create an isolated in-memory domain event subscriber registry (§231).
 * Listener exceptions are isolated via `reportError` and never disrupt other subscribers.
 */
export function createDomainEventBus(): DomainEventBus {
  const listeners = new Set<DomainEventListener>();

  return {
    subscribe(listener: DomainEventListener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(event: DomainEvent) {
      for (const listener of [...listeners]) {
        try {
          listener(event);
        } catch (error) {
          reportError('domain-event-bus', error);
        }
      }
    },
    clear() {
      listeners.clear();
    },
    listenerCount() {
      return listeners.size;
    },
  };
}

/** Default process-wide in-memory domain event bus. */
export const defaultDomainEventBus = createDomainEventBus();

/**
 * Persist a validated local-only `DomainEvent` row in `domain_events` (§231).
 * Accepts either a top-level `Database` or an active transaction `SqlConnection`
 * so writes stay atomic with entity mutations (never written to `sync_queue`).
 */
export async function recordDomainEvent(
  db: SqlConnection,
  input: RecordDomainEventInput,
  options: RecordDomainEventOptions = {},
): Promise<DomainEvent> {
  if (input.diaryDate !== undefined && input.diaryDate !== null) {
    assertValidDiaryDate(input.diaryDate);
  }

  const event = domainEventSchema.parse({
    id: options.id ?? input.id ?? generateUuid(),
    ownerId: input.ownerId,
    eventType: input.eventType,
    entityType: input.entityType ?? null,
    entityId: input.entityId ?? null,
    diaryDate: input.diaryDate ?? null,
    payload: input.payload ?? {},
    createdAt: options.createdAt ?? input.createdAt ?? new Date().toISOString(),
    processedAt: null,
  });

  await db.run(
    `INSERT INTO domain_events(
      id, owner_id, event_type, entity_type, entity_id, diary_date, payload, created_at, processed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      event.id,
      event.ownerId,
      event.eventType,
      event.entityType ?? null,
      event.entityId ?? null,
      event.diaryDate ?? null,
      JSON.stringify(event.payload),
      event.createdAt,
      event.processedAt ?? null,
    ],
  );

  if (options.notify !== false) {
    const bus = options.bus ?? defaultDomainEventBus;
    bus.emit(event);
  }

  return event;
}

/**
 * Execute work in a SQLite transaction, buffering domain event listener notifications
 * until after the transaction commits. Rolled-back transactions emit zero events.
 */
export async function withTransactionalEvents<T>(
  db: Database,
  work: (
    tx: SqlConnection,
    emit: (input: RecordDomainEventInput) => Promise<DomainEvent>,
  ) => Promise<T>,
  bus: DomainEventBus = defaultDomainEventBus,
): Promise<T> {
  const buffered: DomainEvent[] = [];
  const result = await db.transaction(async (tx) => {
    const emit = async (input: RecordDomainEventInput) => {
      const event = await recordDomainEvent(tx, input, { notify: false });
      buffered.push(event);
      return event;
    };
    return work(tx, emit);
  });

  for (const event of buffered) {
    bus.emit(event);
  }
  return result;
}

/**
 * List unprocessed `domain_events` for `ownerId` in chronological insertion order.
 */
export async function listUnprocessedEvents(
  db: SqlConnection,
  ownerId: string,
  limit?: number,
): Promise<DomainEvent[]> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const params: SqlValue[] = [validOwnerId];
  let sql = `SELECT id, owner_id, event_type, entity_type, entity_id, diary_date, payload, created_at, processed_at
    FROM domain_events
    WHERE owner_id = ? AND processed_at IS NULL
    ORDER BY created_at ASC, rowid ASC`;

  if (limit !== undefined) {
    const validLimit = positiveIntSchema.parse(limit);
    sql += ' LIMIT ?';
    params.push(validLimit);
  }

  const rows = await db.all<DomainEventRow>(sql, params);
  return rows.map(rowToDomainEvent);
}

/**
 * Query local `domain_events` for `ownerId` with optional filters.
 */
export async function listDomainEvents(
  db: SqlConnection,
  ownerId: string,
  options: ListDomainEventsOptions = {},
): Promise<DomainEvent[]> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const clauses: string[] = ['owner_id = ?'];
  const params: SqlValue[] = [validOwnerId];

  if (options.eventTypes !== undefined) {
    if (options.eventTypes.length === 0) {
      return [];
    }
    const validTypes = options.eventTypes.map((type) =>
      domainEventTypeSchema.parse(type),
    );
    clauses.push(`event_type IN (${validTypes.map(() => '?').join(', ')})`);
    params.push(...validTypes);
  }

  if (options.entityType !== undefined) {
    clauses.push('entity_type = ?');
    params.push(options.entityType);
  }

  if (options.entityId !== undefined) {
    clauses.push('entity_id = ?');
    params.push(options.entityId);
  }

  if (options.diaryDate !== undefined) {
    assertValidDiaryDate(options.diaryDate);
    clauses.push('diary_date = ?');
    params.push(options.diaryDate);
  }

  if (options.processed === 'UNPROCESSED') {
    clauses.push('processed_at IS NULL');
  } else if (options.processed === 'PROCESSED') {
    clauses.push('processed_at IS NOT NULL');
  }

  if (options.since !== undefined) {
    clauses.push('created_at >= ?');
    params.push(isoDatetimeSchema.parse(options.since));
  }

  if (options.until !== undefined) {
    clauses.push('created_at <= ?');
    params.push(isoDatetimeSchema.parse(options.until));
  }

  const direction = options.order === 'DESC' ? 'DESC' : 'ASC';
  let sql = `SELECT id, owner_id, event_type, entity_type, entity_id, diary_date, payload, created_at, processed_at
    FROM domain_events
    WHERE ${clauses.join(' AND ')}
    ORDER BY created_at ${direction}, rowid ${direction}`;

  if (options.limit !== undefined) {
    sql += ' LIMIT ?';
    params.push(positiveIntSchema.parse(options.limit));
  }

  const rows = await db.all<DomainEventRow>(sql, params);
  return rows.map(rowToDomainEvent);
}

/**
 * Mark a set of unprocessed `domain_events` as processed for `ownerId`.
 * Returns the number of events newly transitioned from unprocessed to processed.
 */
export async function markEventsProcessed(
  db: SqlConnection,
  ownerId: string,
  eventIds: readonly string[],
  processedAt?: string,
): Promise<number> {
  const validOwnerId = uuidSchema.parse(ownerId);
  if (eventIds.length === 0) return 0;

  const uniqueIds = [...new Set(eventIds.map((id) => uuidSchema.parse(id)))];
  const timestamp = isoDatetimeSchema.parse(
    processedAt ?? new Date().toISOString(),
  );

  let markedCount = 0;
  for (let i = 0; i < uniqueIds.length; i += SQL_BATCH_SIZE) {
    const batch = uniqueIds.slice(i, i + SQL_BATCH_SIZE);
    const placeholders = batch.map(() => '?').join(', ');

    const countRow = await db.first<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM domain_events
       WHERE owner_id = ? AND processed_at IS NULL AND id IN (${placeholders})`,
      [validOwnerId, ...batch],
    );
    const batchCount = Number(countRow?.count ?? 0);
    if (batchCount === 0) continue;

    await db.run(
      `UPDATE domain_events
       SET processed_at = ?
       WHERE owner_id = ? AND processed_at IS NULL AND id IN (${placeholders})`,
      [timestamp, validOwnerId, ...batch],
    );
    markedCount += batchCount;
  }

  return markedCount;
}

/**
 * Permanently delete processed `domain_events` for `ownerId` whose `processed_at`
 * is strictly older than `olderThanIso`. Unprocessed events are never purged.
 */
export async function purgeProcessedEvents(
  db: SqlConnection,
  ownerId: string,
  olderThanIso: string,
): Promise<number> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const cutoff = isoDatetimeSchema.parse(olderThanIso);

  const countRow = await db.first<{ count: number }>(
    `SELECT COUNT(*) AS count
     FROM domain_events
     WHERE owner_id = ? AND processed_at IS NOT NULL AND processed_at < ?`,
    [validOwnerId, cutoff],
  );
  const purgeCount = Number(countRow?.count ?? 0);
  if (purgeCount === 0) return 0;

  await db.run(
    `DELETE FROM domain_events
     WHERE owner_id = ? AND processed_at IS NOT NULL AND processed_at < ?`,
    [validOwnerId, cutoff],
  );
  return purgeCount;
}
