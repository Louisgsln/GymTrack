import {
  AndroidImportance,
  AndroidNotificationVisibility,
  IosAuthorizationStatus,
  SchedulableTriggerInputTypes,
  cancelScheduledNotificationAsync,
  getAllScheduledNotificationsAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';
import { Platform } from 'react-native';
import type { RestNotificationAdapter } from '../../services/restNotifications';

const channelId = 'workout-rest';
export function installRestNotificationHandler(
  accepts: (id: string) => Promise<boolean>,
) {
  setNotificationHandler({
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
    if (Platform.OS === 'android')
      await setNotificationChannelAsync(channelId, {
        name: 'Workout rest',
        importance: AndroidImportance.HIGH,
        sound: 'default',
        lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
      });
    let permission = await getPermissionsAsync();
    if (request && !permission.granted && permission.canAskAgain)
      permission = await requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: false },
      });
    return permission.ios
      ? [
          IosAuthorizationStatus.AUTHORIZED,
          IosAuthorizationStatus.PROVISIONAL,
          IosAuthorizationStatus.EPHEMERAL,
        ].includes(permission.ios.status)
      : permission.granted;
  },
  async scheduled() {
    return (await getAllScheduledNotificationsAsync()).map(
      (item) => item.identifier,
    );
  },
  async schedule(notification) {
    await scheduleNotificationAsync({
      identifier: notification.id,
      content: {
        title: notification.title,
        body: notification.body,
        sound: 'default',
      },
      trigger: {
        type: SchedulableTriggerInputTypes.DATE,
        date: new Date(notification.deadline),
        channelId,
      },
    });
  },
  async cancel(id) {
    await cancelScheduledNotificationAsync(id);
  },
};
