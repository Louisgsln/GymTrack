import { useSyncExternalStore } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { AppText } from '../../components/AppText';
import { Button } from '../../components/ui';
import { useAction } from '../../hooks/useAction';
import { useTranslation } from '../../i18n/useTranslation';
import { useServices } from '../../providers/AppProvider';
import { useTheme } from '../../theme/useTheme';

export function RestNotificationPreference() {
  const c = useTheme();
  const t = useTranslation();
  const { authSync, restTimer, restNotifications } = useServices();
  const queryKey = ['restSettings', authSync.ownerId];
  const query = useQuery({ queryKey, queryFn: () => restTimer.settings() });
  const { run, retry, pending, error } = useAction([queryKey]);
  const status = useSyncExternalStore(
    restNotifications.subscribe,
    restNotifications.getSnapshot,
  );
  const checked = query.data?.notifications ?? false;
  const disabled = pending || !query.data || query.isError;
  const denied = checked && status === 'denied';
  const openSettings = denied && Platform.OS !== 'web';
  const failed = error || query.isError || (checked && status === 'error');

  function toggle() {
    if (disabled) return;
    void run(
      () =>
        checked ? restNotifications.disable() : restNotifications.enable(),
      'rest-notifications',
    );
  }

  function resolveIssue() {
    if (query.isError) return void query.refetch();
    if (error) return void retry();
    if (openSettings)
      return void run(() => Linking.openSettings(), 'rest-notifications');
    void run(() => restNotifications.reconcile(), 'rest-notifications');
  }

  return (
    <View>
      <Pressable
        testID="preference-rest-notifications"
        accessibilityRole="switch"
        aria-checked={checked}
        accessibilityLabel={t(
          checked ? 'disableRestNotifications' : 'enableRestNotifications',
        )}
        accessibilityState={{ checked, disabled }}
        disabled={disabled}
        onPress={toggle}
        style={({ pressed }) => [
          styles.row,
          {
            backgroundColor: pressed ? c.raised : c.surface,
            opacity: disabled ? 0.6 : 1,
          },
        ]}
      >
        <View style={{ flex: 1 }}>
          <AppText style={[styles.title, { color: c.text }]}>
            {t('restAlert')}
          </AppText>
          <AppText style={[styles.detail, { color: c.muted }]}>
            {t('restAlertDetail')}
          </AppText>
        </View>
        <View
          style={[
            styles.track,
            {
              backgroundColor: checked ? c.primary : c.muted + '80',
              alignItems: checked ? 'flex-end' : 'flex-start',
            },
          ]}
        >
          <View
            style={[styles.thumb, checked && { backgroundColor: c.onPrimary }]}
          />
        </View>
      </Pressable>
      {(denied || failed) && (
        <View style={styles.issue}>
          <AppText
            accessibilityRole="alert"
            style={{ fontSize: 14, color: c.text }}
          >
            {t(failed ? 'restNotificationsError' : 'restNotificationsDenied')}
          </AppText>
          <Button
            secondary
            title={t(
              openSettings && !failed ? 'openNotificationSettings' : 'retry',
            )}
            disabled={pending || query.isFetching}
            onPress={resolveIssue}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 15,
    paddingVertical: 12,
  },
  title: { fontWeight: '600', fontSize: 16 },
  detail: { marginTop: 3, fontSize: 13 },
  track: { width: 48, height: 28, padding: 3, borderRadius: 14 },
  thumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  issue: { gap: 10, paddingHorizontal: 15, paddingBottom: 14 },
});
