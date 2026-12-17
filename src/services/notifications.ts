import { z } from 'zod';
import type { Database, SqlConnection } from '../database/connection';
import type { EntityRepository } from '../repositories/entities';
import { usePreferences } from '../store/preferences';
import { hhmmTimeSchema, type DomainEvent } from '../types/healthProgress';
import {
  createDefaultNotificationPreferences,
  notificationPreferencesSchema,
  notificationSchema,
  SOCIAL_NOTIFICATION_TYPES,
  socialNotificationTypeSchema,
  type NotificationPreferences,
  type SocialNotification,
  type SocialNotificationType,
} from '../types/social';
import { DomainError, reportError } from '../utils/errors';
import type { DomainEventBus } from './eventBus';

// ---------------------------------------------------------------------------
// Input / Output Contracts (§150)
// ---------------------------------------------------------------------------

export interface NotificationPreferencesPatch {
  enabledTypes?: Partial<Record<SocialNotificationType, boolean>>;
  muteAll?: boolean;
  /** @deprecated Stored for compatibility with older versions only. */
  quietHoursStart?: string | null;
  /** @deprecated Stored for compatibility with older versions only. */
  quietHoursEnd?: string | null;
}

export interface DeliverNotificationInput {
  recipientId?: string;
  actorId?: string | null;
  type: SocialNotificationType;
  title: string;
  body: string;
  entityType?: string;
  entityId?: string;
  blockedIds?: readonly string[] | ReadonlySet<string>;
  nowIso?: string;
  /** @deprecated Social notifications no longer use time-based filtering. */
  respectQuietHours?: boolean;
}

export interface ListNotificationsOptions {
  recipientId?: string;
  unreadOnly?: boolean;
  types?: readonly SocialNotificationType[];
  blockedIds?: readonly string[] | ReadonlySet<string>;
  limit?: number;
}

export interface MarkAllNotificationsReadOptions {
  recipientId?: string;
  readAt?: string;
}

export interface UnreadNotificationCountOptions {
  recipientId?: string;
  blockedIds?: readonly string[] | ReadonlySet<string>;
}

export interface WireSocialNotificationBusOptions {
  db: Database;
  repo: EntityRepository;
  ownerId: string;
  recipientId?: string;
  locale?: 'fr' | 'en' | (() => 'fr' | 'en');
  blockedIds?: () => readonly string[] | ReadonlySet<string>;
  mapper?: (event: DomainEvent) => DeliverNotificationInput | null;
  onDelivered?: (
    notification: SocialNotification | null,
    event: DomainEvent,
  ) => void;
  onError?: (error: unknown, event: DomainEvent) => void;
}

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

const uuidSchema = z.uuid();
const isoDatetimeSchema = z.iso.datetime();

function assertOwner(repo: EntityRepository, ownerId: string): void {
  if (repo.ownerId !== ownerId) {
    throw new DomainError('NOT_FOUND');
  }
}

function parseHhmmToMinutes(hhmm: string): number {
  const [hoursStr, minutesStr] = hhmm.split(':');
  return Number(hoursStr) * 60 + Number(minutesStr);
}

/**
 * Pure helper evaluating whether `nowIso` (device local HH:MM) falls inside `[start, end)`.
 * Handles overnight ranges (e.g. `22:00` to `07:00`) and daytime ranges cleanly (§P1-18).
 */
export function isWithinQuietHours(
  nowIso: string,
  quietHoursStart?: string,
  quietHoursEnd?: string,
): boolean {
  if (!quietHoursStart || !quietHoursEnd) return false;
  if (
    !hhmmTimeSchema.safeParse(quietHoursStart).success ||
    !hhmmTimeSchema.safeParse(quietHoursEnd).success
  ) {
    return false;
  }
  const date = new Date(nowIso);
  if (Number.isNaN(date.getTime())) return false;

  const currentMinutes = date.getHours() * 60 + date.getMinutes();
  const startMinutes = parseHhmmToMinutes(quietHoursStart);
  const endMinutes = parseHhmmToMinutes(quietHoursEnd);

  if (startMinutes === endMinutes) return false;
  if (startMinutes < endMinutes) {
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  }
  // Overnight quiet window (e.g. 22:00 -> 07:00)
  return currentMinutes >= startMinutes || currentMinutes < endMinutes;
}

function assertValidQuietTime(value: string): string {
  if (!hhmmTimeSchema.safeParse(value).success) {
    throw new DomainError('INVALID_REMINDER_TIME');
  }
  return value;
}

async function readNotificationPreferencesRow(
  conn: SqlConnection,
  ownerId: string,
): Promise<NotificationPreferences> {
  const validOwnerId = uuidSchema.parse(ownerId);
  const row = await conn.first<{ payload: string }>(
    'SELECT payload FROM notification_preferences WHERE owner_id = ?',
    [validOwnerId],
  );
  if (!row) {
    return createDefaultNotificationPreferences();
  }
  try {
    const raw = JSON.parse(row.payload) as Partial<NotificationPreferences>;
    const defaults = createDefaultNotificationPreferences();
    const mergedEnabled = { ...defaults.enabledTypes };
    if (raw.enabledTypes && typeof raw.enabledTypes === 'object') {
      for (const type of SOCIAL_NOTIFICATION_TYPES) {
        const value = raw.enabledTypes[type];
        if (typeof value === 'boolean') {
          mergedEnabled[type] = value;
        }
      }
    }
    const candidate: NotificationPreferences = {
      enabledTypes: mergedEnabled,
      muteAll: typeof raw.muteAll === 'boolean' ? raw.muteAll : false,
      // Old time ranges must never invalidate muteAll or a category setting.
      ...(raw.quietHoursStart &&
      hhmmTimeSchema.safeParse(raw.quietHoursStart).success
        ? { quietHoursStart: raw.quietHoursStart }
        : {}),
      ...(raw.quietHoursEnd &&
      hhmmTimeSchema.safeParse(raw.quietHoursEnd).success
        ? { quietHoursEnd: raw.quietHoursEnd }
        : {}),
    };
    return notificationPreferencesSchema.parse(candidate);
  } catch {
    return createDefaultNotificationPreferences();
  }
}

async function isActorBlockedInDb(
  conn: SqlConnection,
  ownerId: string,
  recipientId: string,
  actorId: string,
): Promise<boolean> {
  const row = await conn.first<{ found: number }>(
    `SELECT 1 AS found
     FROM blocks
     WHERE owner_id = ?
       AND deleted_at IS NULL
       AND ((blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?))
     LIMIT 1`,
    [ownerId, recipientId, actorId, actorId, recipientId],
  );
  return Boolean(row);
}

function compareNotificationsDesc(
  a: SocialNotification,
  b: SocialNotification,
): number {
  return b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

// ---------------------------------------------------------------------------
// Local-Only Notification Preferences (§150)
// ---------------------------------------------------------------------------

/**
 * Read granular notification preferences for `ownerId` from local-only `notification_preferences`.
 * Defaults to all 14 `SOCIAL_NOTIFICATION_TYPES` enabled and `muteAll: false`.
 */
export async function getNotificationPreferences(
  db: SqlConnection,
  ownerId: string,
): Promise<NotificationPreferences> {
  return readNotificationPreferencesRow(db, ownerId);
}

/**
 * Validate and persist granular notification preferences in local-only `notification_preferences`
 * (never enqueued in `sync_queue`).
 */
export async function saveNotificationPreferences(
  db: Database,
  ownerId: string,
  patch: NotificationPreferencesPatch,
): Promise<NotificationPreferences> {
  const validOwnerId = uuidSchema.parse(ownerId);

  return db.transaction(async (tx) => {
    const current = await readNotificationPreferencesRow(tx, validOwnerId);
    const nextEnabledTypes = { ...current.enabledTypes };

    if (patch.enabledTypes) {
      for (const [key, value] of Object.entries(patch.enabledTypes)) {
        if (value === undefined) continue;
        const parsedType = socialNotificationTypeSchema.parse(key);
        nextEnabledTypes[parsedType] = Boolean(value);
      }
    }

    const muteAll =
      patch.muteAll !== undefined ? Boolean(patch.muteAll) : current.muteAll;

    let quietHoursStart: string | undefined;
    if (patch.quietHoursStart === null || patch.quietHoursStart === '') {
      quietHoursStart = undefined;
    } else if (patch.quietHoursStart !== undefined) {
      quietHoursStart = assertValidQuietTime(patch.quietHoursStart);
    } else {
      quietHoursStart = current.quietHoursStart;
    }

    let quietHoursEnd: string | undefined;
    if (patch.quietHoursEnd === null || patch.quietHoursEnd === '') {
      quietHoursEnd = undefined;
    } else if (patch.quietHoursEnd !== undefined) {
      quietHoursEnd = assertValidQuietTime(patch.quietHoursEnd);
    } else {
      quietHoursEnd = current.quietHoursEnd;
    }

    const validated = notificationPreferencesSchema.parse({
      enabledTypes: nextEnabledTypes,
      muteAll,
      ...(quietHoursStart !== undefined ? { quietHoursStart } : {}),
      ...(quietHoursEnd !== undefined ? { quietHoursEnd } : {}),
    });

    const updatedAt = new Date().toISOString();
    await tx.run(
      `INSERT INTO notification_preferences(owner_id, payload, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(owner_id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
      [validOwnerId, JSON.stringify(validated), updatedAt],
    );

    return validated;
  });
}

// ---------------------------------------------------------------------------
// Notification Delivery & Center Queries (§150)
// ---------------------------------------------------------------------------

/**
 * Deliver a social/system notification into the syncable `notifications` table.
 * - Never delivers from a blocked actor (checks both explicit `blockedIds` and active `blocks` rows).
 * - Suppresses delivery (returns `null`) when `muteAll` is enabled or the specific `type` is disabled.
 */
export async function deliverNotification(
  db: Database,
  repo: EntityRepository,
  ownerId: string,
  input: DeliverNotificationInput,
): Promise<SocialNotification | null> {
  assertOwner(repo, ownerId);
  const validOwnerId = uuidSchema.parse(ownerId);
  const recipientId = uuidSchema.parse(input.recipientId ?? validOwnerId);
  const actorId =
    input.actorId !== undefined && input.actorId !== null
      ? uuidSchema.parse(input.actorId)
      : null;
  const type = socialNotificationTypeSchema.parse(input.type);
  const nowIso = input.nowIso
    ? isoDatetimeSchema.parse(input.nowIso)
    : repo.runtime.now();

  if (actorId !== null && input.blockedIds) {
    const blockedSet =
      input.blockedIds instanceof Set
        ? input.blockedIds
        : new Set(input.blockedIds);
    if (blockedSet.has(actorId)) {
      return null;
    }
  }

  return db.transaction(async (tx) => {
    if (
      actorId !== null &&
      (await isActorBlockedInDb(tx, validOwnerId, recipientId, actorId))
    ) {
      return null;
    }

    const prefs = await readNotificationPreferencesRow(tx, recipientId);
    if (prefs.muteAll) {
      return null;
    }
    if (prefs.enabledTypes[type] === false) {
      return null;
    }

    const base = repo.base();
    const candidate = notificationSchema.parse({
      ...base,
      createdAt: nowIso,
      updatedAt: nowIso,
      recipientId,
      actorId,
      type,
      title: input.title,
      body: input.body,
      ...(input.entityType !== undefined
        ? { entityType: input.entityType }
        : {}),
      ...(input.entityId !== undefined ? { entityId: input.entityId } : {}),
      readAt: null,
      deletedAt: null,
    });
    return repo.save('notifications', candidate, tx);
  });
}

/** List non-deleted notifications for `ownerId`, sorted most-recent first. */
export async function listNotifications(
  repo: EntityRepository,
  ownerId: string,
  options: ListNotificationsOptions = {},
): Promise<SocialNotification[]> {
  assertOwner(repo, ownerId);
  const recipientId = options.recipientId
    ? uuidSchema.parse(options.recipientId)
    : undefined;
  const allowedTypes = options.types
    ? new Set(options.types.map((t) => socialNotificationTypeSchema.parse(t)))
    : null;
  const blockedSet = options.blockedIds
    ? options.blockedIds instanceof Set
      ? options.blockedIds
      : new Set(options.blockedIds)
    : null;

  const all = await repo.list('notifications');
  const filtered = all
    .filter((item) => {
      if (item.deletedAt) return false;
      if (recipientId && item.recipientId !== recipientId) return false;
      if (options.unreadOnly && item.readAt) return false;
      if (allowedTypes && !allowedTypes.has(item.type)) return false;
      if (blockedSet && item.actorId && blockedSet.has(item.actorId)) {
        return false;
      }
      return true;
    })
    .sort(compareNotificationsDesc);

  if (options.limit !== undefined && options.limit >= 0) {
    return filtered.slice(0, options.limit);
  }
  return filtered;
}

/** Mark a single notification as read (idempotent if already read). */
export async function markNotificationRead(
  repo: EntityRepository,
  ownerId: string,
  notificationId: string,
  readAt?: string,
): Promise<SocialNotification> {
  assertOwner(repo, ownerId);
  const validId = uuidSchema.parse(notificationId);
  const timestamp = readAt
    ? isoDatetimeSchema.parse(readAt)
    : repo.runtime.now();

  return repo.db.transaction(async (tx) => {
    const existing = await repo.get('notifications', validId, tx);
    if (existing.deletedAt) {
      throw new DomainError('NOT_FOUND');
    }
    if (existing.readAt) {
      return existing;
    }
    return repo.save(
      'notifications',
      notificationSchema.parse({
        ...existing,
        readAt: timestamp,
      }),
      tx,
    );
  });
}

/** Mark all unread notifications for `ownerId` (optionally scoped to `recipientId`) as read. */
export async function markAllNotificationsRead(
  repo: EntityRepository,
  ownerId: string,
  options: MarkAllNotificationsReadOptions = {},
): Promise<number> {
  assertOwner(repo, ownerId);
  const recipientId = options.recipientId
    ? uuidSchema.parse(options.recipientId)
    : undefined;
  const timestamp = options.readAt
    ? isoDatetimeSchema.parse(options.readAt)
    : repo.runtime.now();

  return repo.db.transaction(async (tx) => {
    const all = await repo.list('notifications', tx);
    let updatedCount = 0;
    for (const item of all) {
      if (item.deletedAt || item.readAt) continue;
      if (recipientId && item.recipientId !== recipientId) continue;
      await repo.save(
        'notifications',
        notificationSchema.parse({
          ...item,
          readAt: timestamp,
        }),
        tx,
      );
      updatedCount += 1;
    }
    return updatedCount;
  });
}

/** Return the count of unread, non-deleted notifications. */
export async function getUnreadNotificationCount(
  repo: EntityRepository,
  ownerId: string,
  options: UnreadNotificationCountOptions = {},
): Promise<number> {
  const unread = await listNotifications(repo, ownerId, {
    recipientId: options.recipientId,
    unreadOnly: true,
    blockedIds: options.blockedIds,
  });
  return unread.length;
}

// ---------------------------------------------------------------------------
// DomainEventBus Wiring (§150, §231)
// ---------------------------------------------------------------------------

const STREAK_MILESTONES = new Set([3, 7, 14, 30, 60, 100, 365]);
const WEEKLY_STREAK_MILESTONES = new Set([2, 4, 8, 12, 13, 26, 52]);

function resolveNotificationLocale(
  localeOption?: 'fr' | 'en' | (() => 'fr' | 'en'),
): 'fr' | 'en' {
  if (typeof localeOption === 'function') {
    return localeOption();
  }
  if (localeOption === 'fr' || localeOption === 'en') {
    return localeOption;
  }
  try {
    return usePreferences.getState().locale;
  } catch {
    return 'en';
  }
}

function defaultEventToNotification(
  event: DomainEvent,
  recipientId: string,
  locale: 'fr' | 'en',
): DeliverNotificationInput | null {
  const payload = event.payload ?? {};

  // Explicit notification payload on any domain event
  const rawType = payload.notificationType;
  if (typeof rawType === 'string') {
    const parsedType = socialNotificationTypeSchema.safeParse(rawType);
    if (
      parsedType.success &&
      typeof payload.title === 'string' &&
      typeof payload.body === 'string'
    ) {
      return {
        recipientId:
          typeof payload.recipientId === 'string'
            ? payload.recipientId
            : recipientId,
        actorId:
          typeof payload.actorId === 'string' ? payload.actorId : undefined,
        type: parsedType.data,
        title: payload.title,
        body: payload.body,
        entityType: event.entityType ?? undefined,
        entityId: event.entityId ?? undefined,
        nowIso: event.createdAt,
      };
    }
  }

  if (event.eventType === 'WORKOUT_COMPLETED') {
    const prCount =
      typeof payload.prCount === 'number' ? payload.prCount : Number.NaN;
    if (Number.isFinite(prCount) && prCount > 0) {
      const title =
        locale === 'fr'
          ? prCount > 1
            ? 'Nouveaux records personnels'
            : 'Nouveau record personnel'
          : prCount > 1
            ? 'New personal records'
            : 'New personal record';
      const body =
        locale === 'fr'
          ? prCount > 1
            ? `Vous avez établi ${prCount} records personnels lors de votre séance.`
            : 'Vous avez établi 1 record personnel lors de votre séance.'
          : `You set ${prCount} personal record${prCount > 1 ? 's' : ''} in your completed workout.`;
      return {
        recipientId,
        type: 'WORKOUT_PR_CHEER',
        title,
        body,
        entityType: event.entityType ?? 'workouts',
        entityId: event.entityId ?? undefined,
        nowIso: event.createdAt,
      };
    }

    const streakWeeks =
      typeof payload.streakWeeks === 'number'
        ? payload.streakWeeks
        : Number.NaN;
    if (
      Number.isFinite(streakWeeks) &&
      WEEKLY_STREAK_MILESTONES.has(streakWeeks)
    ) {
      return {
        recipientId,
        type: 'STREAK_MILESTONE',
        title:
          locale === 'fr'
            ? `Palier de régularité : ${streakWeeks} semaines`
            : `${streakWeeks}-week streak milestone`,
        body:
          locale === 'fr'
            ? `Vous avez maintenu votre rythme pendant ${streakWeeks} semaines consécutives.`
            : `You kept your training consistency for ${streakWeeks} consecutive weeks.`,
        entityType: event.entityType ?? 'workouts',
        entityId: event.entityId ?? undefined,
        nowIso: event.createdAt,
      };
    }
  }

  if (event.eventType === 'DAY_COMPLETED') {
    const streakDays =
      typeof payload.streakDays === 'number' ? payload.streakDays : Number.NaN;
    if (Number.isFinite(streakDays) && STREAK_MILESTONES.has(streakDays)) {
      return {
        recipientId,
        type: 'STREAK_MILESTONE',
        title:
          locale === 'fr'
            ? `Palier de régularité : ${streakDays} jours`
            : `${streakDays}-day streak milestone`,
        body:
          locale === 'fr'
            ? `Vous avez atteint une série de ${streakDays} jours de régularité.`
            : `You reached a ${streakDays}-day consistency streak.`,
        entityType: event.entityType ?? 'daily_completions',
        entityId: event.entityId ?? undefined,
        nowIso: event.createdAt,
      };
    }
  }

  return null;
}

/**
 * Subscribe to a `DomainEventBus` and deliver mapped social/milestone notifications
 * respecting preferences and blocked actors. Returns an unsubscribe handle.
 */
export function wireSocialNotificationBus(
  eventBus: DomainEventBus,
  options: WireSocialNotificationBusOptions,
): () => void {
  assertOwner(options.repo, options.ownerId);
  const defaultRecipient = options.recipientId ?? options.ownerId;

  return eventBus.subscribe((event) => {
    if (event.ownerId !== options.ownerId) return;

    const locale = resolveNotificationLocale(options.locale);
    const mapped = options.mapper
      ? options.mapper(event)
      : defaultEventToNotification(event, defaultRecipient, locale);
    if (!mapped) return;

    const blockedIds = mapped.blockedIds ?? options.blockedIds?.();
    void deliverNotification(options.db, options.repo, options.ownerId, {
      ...mapped,
      blockedIds,
    }).then(
      (delivered) => {
        options.onDelivered?.(delivered, event);
      },
      (error: unknown) => {
        if (options.onError) {
          options.onError(error, event);
        } else {
          reportError('social-notification-bus', error);
        }
      },
    );
  });
}
