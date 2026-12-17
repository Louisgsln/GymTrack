import { Platform } from 'react-native';
import type {
  ReminderNotificationAdapter,
  ReminderPermissionStatus,
} from '../../services/loggingReminders';
import type { RestNotificationAdapter } from '../../services/restNotifications';
import type { DayOfWeek } from '../../types/nutritionAdvanced';

type NotificationsModule = typeof import('expo-notifications');

const channelId = 'workout-rest';
const reminderChannelId = 'logging-reminders';
const REMINDER_WEEKDAY_NUMBER: Record<DayOfWeek, number> = {
  SUN: 1,
  MON: 2,
  TUE: 3,
  WED: 4,
  THU: 5,
  FRI: 6,
  SAT: 7,
};
let cachedNotificationsModule: Promise<NotificationsModule> | null = null;

/**
 * Detect Expo Go on Android (SDK 53+ emits warnings/errors when importing
 * `expo-notifications` inside the Expo Go client). Uses a dynamic import of
 * `expo-constants` so non-Expo / Node test environments never fail at load time.
 */
export async function isExpoGoAndroid(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    const mod = await import('expo-constants');
    const constants =
      (mod as { default?: Record<string, unknown> }).default ??
      (mod as Record<string, unknown>);
    const executionEnvironment =
      typeof constants.executionEnvironment === 'string'
        ? constants.executionEnvironment
        : undefined;
    const appOwnership =
      typeof constants.appOwnership === 'string'
        ? constants.appOwnership
        : undefined;
    return executionEnvironment === 'storeClient' || appOwnership === 'expo';
  } catch {
    return false;
  }
}

async function loadNotifications(): Promise<NotificationsModule | null> {
  if (await isExpoGoAndroid()) {
    return null;
  }
  cachedNotificationsModule ??= import('expo-notifications').catch(
    (error: unknown) => {
      cachedNotificationsModule = null;
      throw error;
    },
  );
  return cachedNotificationsModule;
}

/** Test-only helper to clear the cached dynamic import between test cases. */
export function resetRestNotificationsModuleCache(): void {
  cachedNotificationsModule = null;
}

export async function installRestNotificationHandler(
  accepts: (id: string) => Promise<boolean>,
): Promise<void> {
  const Notifications = await loadNotifications();
  if (!Notifications) return;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const show = await accepts(notification.request.identifier);
      return {
        shouldShowBanner: show,
        shouldShowList: show,
        shouldPlaySound: show,
        shouldSetBadge: false,
      };
    },
  });
}

export const expoRestNotifications: RestNotificationAdapter = {
  async permission(request) {
    const Notifications = await loadNotifications();
    if (!Notifications) return false;
    if (Platform.OS === 'android')
      await Notifications.setNotificationChannelAsync(channelId, {
        name: 'Workout rest',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        lockscreenVisibility:
          Notifications.AndroidNotificationVisibility.PRIVATE,
      });
    let permission = await Notifications.getPermissionsAsync();
    if (request && !permission.granted && permission.canAskAgain)
      permission = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
      });
    return permission.ios
      ? [
          Notifications.IosAuthorizationStatus.AUTHORIZED,
          Notifications.IosAuthorizationStatus.PROVISIONAL,
          Notifications.IosAuthorizationStatus.EPHEMERAL,
        ].includes(permission.ios.status)
      : permission.granted;
  },
  async scheduled() {
    const Notifications = await loadNotifications();
    if (!Notifications) return [];
    return (await Notifications.getAllScheduledNotificationsAsync()).map(
      (item) => item.identifier,
    );
  },
  async schedule(notification) {
    const Notifications = await loadNotifications();
    if (!Notifications) return;
    await Notifications.scheduleNotificationAsync({
      identifier: notification.id,
      content: {
        title: notification.title,
        body: notification.body,
        sound: 'default',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: new Date(notification.deadline),
        channelId,
      },
    });
  },
  async cancel(id) {
    const Notifications = await loadNotifications();
    if (!Notifications) return;
    await Notifications.cancelScheduledNotificationAsync(id);
  },
};

function resolveReminderPermissionStatus(
  Notifications: NotificationsModule,
  permission: Awaited<ReturnType<NotificationsModule['getPermissionsAsync']>>,
): ReminderPermissionStatus {
  if (permission.ios) {
    if (
      [
        Notifications.IosAuthorizationStatus.AUTHORIZED,
        Notifications.IosAuthorizationStatus.PROVISIONAL,
        Notifications.IosAuthorizationStatus.EPHEMERAL,
      ].includes(permission.ios.status)
    ) {
      return 'granted';
    }
    if (
      permission.ios.status ===
      Notifications.IosAuthorizationStatus.NOT_DETERMINED
    ) {
      return 'undetermined';
    }
    return 'denied';
  }
  if (permission.granted) return 'granted';
  if (permission.status === 'undetermined') return 'undetermined';
  return 'denied';
}

export const expoReminderNotifications: ReminderNotificationAdapter = {
  async getPermissionStatus(request = false) {
    const Notifications = await loadNotifications();
    if (!Notifications) return 'unavailable';
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(reminderChannelId, {
        name: 'Reminders',
        importance:
          Notifications.AndroidImportance.DEFAULT ??
          Notifications.AndroidImportance.HIGH,
        sound: 'default',
        lockscreenVisibility:
          Notifications.AndroidNotificationVisibility.PRIVATE,
      });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (request && !permission.granted && permission.canAskAgain) {
      permission = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
      });
    }
    return resolveReminderPermissionStatus(Notifications, permission);
  },
  async scheduleDailyReminder(reminder) {
    const Notifications = await loadNotifications();
    if (!Notifications) return;
    const hour = Number(reminder.time.slice(0, 2));
    const minute = Number(reminder.time.slice(3, 5));
    const trigger = reminder.weekday
      ? {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: REMINDER_WEEKDAY_NUMBER[reminder.weekday],
          hour,
          minute,
          channelId: reminderChannelId,
        }
      : {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
          channelId: reminderChannelId,
        };
    await Notifications.scheduleNotificationAsync({
      identifier: reminder.id,
      content: {
        title: reminder.title,
        body: reminder.body,
        sound: 'default',
      },
      trigger,
    });
  },
  async cancelAllReminders(prefix) {
    const Notifications = await loadNotifications();
    if (!Notifications) return;
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (!prefix || item.identifier.startsWith(prefix)) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }
  },
};
