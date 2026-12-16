import type { Database } from '../database/connection';
import {
  hhmmTimeSchema,
  loggingReminderPrefsSchema,
  type LoggingReminderPrefs,
} from '../types/healthProgress';
import type { DayOfWeek } from '../types/nutritionAdvanced';
import { DomainError, reportError } from '../utils/errors';

export const loggingReminderPrefix = 'gymtrack-reminder:';

export type ReminderPermissionStatus =
  'granted' | 'denied' | 'undetermined' | 'unavailable';

export type ReminderKind =
  'BREAKFAST' | 'LUNCH' | 'DINNER' | 'WEIGH_IN' | 'WATER';

export interface DailyReminderScheduleRequest {
  id: string;
  kind: ReminderKind;
  /** Local 24h `HH:MM` clock time. */
  time: string;
  /** Optional weekday for weekly reminders (when omitted, repeats daily). */
  weekday?: DayOfWeek;
  title: string;
  body: string;
}

export interface ReminderNotificationAdapter {
  getPermissionStatus(request?: boolean): Promise<ReminderPermissionStatus>;
  scheduleDailyReminder(reminder: DailyReminderScheduleRequest): Promise<void>;
  cancelAllReminders(prefix?: string): Promise<void>;
}

export type ReminderSyncStatus =
  'off' | 'ready' | 'scheduled' | 'denied' | 'unavailable' | 'error';

export interface ReminderSyncResult {
  status: ReminderSyncStatus;
  permission: ReminderPermissionStatus;
  scheduled: DailyReminderScheduleRequest[];
  skippedQuietHours: DailyReminderScheduleRequest[];
}

export function loggingRemindersSettingKey(ownerId: string): string {
  return `logging-reminders:${ownerId}`;
}

export function loggingRemindersOwnerPrefix(ownerId: string): string {
  return `${loggingReminderPrefix}${ownerId}:`;
}

export const DEFAULT_LOGGING_REMINDER_PREFS: LoggingReminderPrefs = {
  enabled: false,
};

function parseMinutesOfDay(hhmm: string): number {
  if (!hhmmTimeSchema.safeParse(hhmm).success) {
    throw new DomainError('INVALID_REMINDER_TIME');
  }
  const hours = Number(hhmm.slice(0, 2));
  const minutes = Number(hhmm.slice(3, 5));
  return hours * 60 + minutes;
}

function formatMinutesOfDay(totalMinutes: number): string {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** Validate a `HH:MM` time string or throw `DomainError('INVALID_REMINDER_TIME')`. */
export function assertValidReminderTime(time: string): string {
  if (!hhmmTimeSchema.safeParse(time).success) {
    throw new DomainError('INVALID_REMINDER_TIME');
  }
  return time;
}

/** Validate `LoggingReminderPrefs`, throwing `DomainError('INVALID_REMINDER_TIME')` on invalid times or intervals. */
export function validateLoggingReminderPrefs(
  prefs: LoggingReminderPrefs,
): LoggingReminderPrefs {
  const timeFields: (string | undefined)[] = [
    prefs.breakfastTime,
    prefs.lunchTime,
    prefs.dinnerTime,
    prefs.weighInTime,
    prefs.quietHoursStart,
    prefs.quietHoursEnd,
  ];
  for (const field of timeFields) {
    if (field !== undefined) {
      assertValidReminderTime(field);
    }
  }
  const parsed = loggingReminderPrefsSchema.safeParse(prefs);
  if (!parsed.success) {
    throw new DomainError('INVALID_REMINDER_TIME');
  }
  return parsed.data;
}

/**
 * Check whether `time` (`HH:MM`) falls inside `[quietHoursStart, quietHoursEnd)`.
 * Supports both same-day windows (e.g. `13:00..15:00`) and overnight windows (e.g. `22:00..07:00`).
 */
export function isTimeInQuietHours(
  time: string,
  quietHoursStart?: string,
  quietHoursEnd?: string,
): boolean {
  const target = parseMinutesOfDay(time);
  if (!quietHoursStart || !quietHoursEnd) return false;
  const start = parseMinutesOfDay(quietHoursStart);
  const end = parseMinutesOfDay(quietHoursEnd);
  if (start === end) return false;
  if (start < end) {
    return target >= start && target < end;
  }
  // Overnight quiet window (e.g. 22:00 -> 07:00)
  return target >= start || target < end;
}

/** Read persisted `LoggingReminderPrefs` from `local_settings`, falling back to disabled defaults. */
export async function getLoggingReminderPrefs(
  db: Database,
  ownerId: string,
): Promise<LoggingReminderPrefs> {
  const row = await db.first<{ value: string }>(
    'SELECT value FROM local_settings WHERE key = ?',
    [loggingRemindersSettingKey(ownerId)],
  );
  if (!row) {
    return { ...DEFAULT_LOGGING_REMINDER_PREFS };
  }
  try {
    const parsed = loggingReminderPrefsSchema.safeParse(JSON.parse(row.value));
    if (parsed.success) {
      return parsed.data;
    }
  } catch {
    // Fall back safely to defaults on unreadable setting.
  }
  return { ...DEFAULT_LOGGING_REMINDER_PREFS };
}

/** Validate and persist `LoggingReminderPrefs` in `local_settings` under `logging-reminders:<ownerId>`. */
export async function saveLoggingReminderPrefs(
  db: Database,
  ownerId: string,
  prefs: LoggingReminderPrefs,
): Promise<LoggingReminderPrefs> {
  const validated = validateLoggingReminderPrefs(prefs);
  await db.transaction(async (tx) => {
    await tx.run(
      'INSERT INTO local_settings(key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      [loggingRemindersSettingKey(ownerId), JSON.stringify(validated)],
    );
  });
  return validated;
}

function reminderCopy(
  kind: ReminderKind,
  locale: 'fr' | 'en',
): { title: string; body: string } {
  if (locale === 'fr') {
    switch (kind) {
      case 'BREAKFAST':
        return {
          title: 'Rappel petit-déjeuner',
          body: 'Pensez à noter votre petit-déjeuner si vous le souhaitez.',
        };
      case 'LUNCH':
        return {
          title: 'Rappel déjeuner',
          body: 'Pensez à enregistrer votre déjeuner.',
        };
      case 'DINNER':
        return {
          title: 'Rappel dîner',
          body: 'Pensez à enregistrer votre dîner et clôturer votre journée.',
        };
      case 'WEIGH_IN':
        return {
          title: 'Rappel pesée',
          body: 'Moment prévu pour enregistrer votre poids.',
        };
      case 'WATER':
        return {
          title: 'Rappel hydratation',
          body: 'Pensez à boire et noter votre consommation d’eau.',
        };
    }
  }
  switch (kind) {
    case 'BREAKFAST':
      return {
        title: 'Breakfast reminder',
        body: 'Log your breakfast whenever you are ready.',
      };
    case 'LUNCH':
      return {
        title: 'Lunch reminder',
        body: 'Log your lunch in your food diary.',
      };
    case 'DINNER':
      return {
        title: 'Dinner reminder',
        body: 'Log your dinner and review your day.',
      };
    case 'WEIGH_IN':
      return {
        title: 'Weigh-in reminder',
        body: 'Scheduled check-in to log your body weight.',
      };
    case 'WATER':
      return {
        title: 'Hydration reminder',
        body: 'Remember to drink water and log your intake.',
      };
  }
}

/** Build planned daily reminders partitioned into active vs quiet-hour skipped items. */
export function planLoggingReminders(
  ownerId: string,
  prefs: LoggingReminderPrefs,
  locale: 'fr' | 'en' = 'en',
): {
  active: DailyReminderScheduleRequest[];
  skippedQuietHours: DailyReminderScheduleRequest[];
} {
  const validated = validateLoggingReminderPrefs(prefs);
  const prefix = loggingRemindersOwnerPrefix(ownerId);
  const candidates: DailyReminderScheduleRequest[] = [];

  const fixedEntries: { kind: ReminderKind; time?: string }[] = [
    { kind: 'BREAKFAST', time: validated.breakfastTime },
    { kind: 'LUNCH', time: validated.lunchTime },
    { kind: 'DINNER', time: validated.dinnerTime },
    { kind: 'WEIGH_IN', time: validated.weighInTime },
  ];

  for (const item of fixedEntries) {
    if (!item.time) continue;
    const copy = reminderCopy(item.kind, locale);
    candidates.push({
      id: `${prefix}${item.kind.toLowerCase()}:${item.time}`,
      kind: item.kind,
      time: item.time,
      title: copy.title,
      body: copy.body,
    });
  }

  if (validated.waterIntervalMinutes !== undefined) {
    const copy = reminderCopy('WATER', locale);
    const startMinute = 8 * 60; // 08:00
    const endMinute = 20 * 60; // 20:00
    for (
      let minute = startMinute;
      minute <= endMinute;
      minute += validated.waterIntervalMinutes
    ) {
      const time = formatMinutesOfDay(minute);
      candidates.push({
        id: `${prefix}water:${time}`,
        kind: 'WATER',
        time,
        title: copy.title,
        body: copy.body,
      });
    }
  }

  const active: DailyReminderScheduleRequest[] = [];
  const skippedQuietHours: DailyReminderScheduleRequest[] = [];

  for (const candidate of candidates) {
    if (
      isTimeInQuietHours(
        candidate.time,
        validated.quietHoursStart,
        validated.quietHoursEnd,
      )
    ) {
      skippedQuietHours.push(candidate);
    } else {
      active.push(candidate);
    }
  }

  return { active, skippedQuietHours };
}

/**
 * Reconcile persisted `LoggingReminderPrefs` against an injectable native/local adapter (§112).
 * Respects opt-in permissions and quiet hours, and never fakes native OS delivery when permission
 * is denied or no adapter is available.
 */
export async function syncLoggingReminders(
  db: Database,
  ownerId: string,
  options: {
    adapter?: ReminderNotificationAdapter | null;
    requestPermission?: boolean;
    locale?: 'fr' | 'en';
  } = {},
): Promise<ReminderSyncResult> {
  const prefs = await getLoggingReminderPrefs(db, ownerId);
  const locale = options.locale ?? 'en';
  const { active, skippedQuietHours } = planLoggingReminders(
    ownerId,
    prefs,
    locale,
  );
  const adapter = options.adapter;
  const prefix = loggingRemindersOwnerPrefix(ownerId);

  if (!adapter) {
    return {
      status: prefs.enabled ? 'unavailable' : 'off',
      permission: 'unavailable',
      scheduled: [],
      skippedQuietHours,
    };
  }

  if (!prefs.enabled) {
    await adapter.cancelAllReminders(prefix);
    const permission = await adapter.getPermissionStatus(false);
    return {
      status: 'off',
      permission,
      scheduled: [],
      skippedQuietHours: [],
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
      skippedQuietHours,
    };
  }

  await adapter.cancelAllReminders(prefix);
  for (const reminder of active) {
    await adapter.scheduleDailyReminder(reminder);
  }

  return {
    status: active.length > 0 ? 'scheduled' : 'ready',
    permission: 'granted',
    scheduled: active,
    skippedQuietHours,
  };
}

/** Stateful opt-in coordinator mirroring `RestNotifications` for reactive UI subscriptions. */
export class LoggingReminderService {
  private status: ReminderSyncStatus = 'off';
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly db: Database,
    private readonly ownerId: string,
    private readonly adapter: ReminderNotificationAdapter | null,
    private readonly locale: () => 'fr' | 'en' = () => 'en',
  ) {}

  getSnapshot = () => this.status;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private publish(next: ReminderSyncStatus) {
    if (next === this.status) return;
    this.status = next;
    for (const listener of this.listeners) listener();
  }

  getPrefs(): Promise<LoggingReminderPrefs> {
    return getLoggingReminderPrefs(this.db, this.ownerId);
  }

  async updatePrefs(
    prefs: LoggingReminderPrefs,
    options: { requestPermission?: boolean } = {},
  ): Promise<ReminderSyncResult> {
    await saveLoggingReminderPrefs(this.db, this.ownerId, prefs);
    return this.reconcile(options.requestPermission ?? prefs.enabled);
  }

  async reconcile(requestPermission = false): Promise<ReminderSyncResult> {
    try {
      const result = await syncLoggingReminders(this.db, this.ownerId, {
        adapter: this.adapter,
        requestPermission,
        locale: this.locale(),
      });
      this.publish(result.status);
      return result;
    } catch (error) {
      reportError('logging-reminders', error);
      this.publish('error');
      throw error;
    }
  }
}
