import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { EmptyArtwork } from '../../components/EmptyArtwork';
import { Button, Card, Field, Label, Row } from '../../components/ui';
import {
  tGroupsNotifs,
  type GroupsNotifsMessageKey,
} from '../../i18n/groupsNotifications';
import type { NotificationPreferencesPatch } from '../../services/notifications';
import { radius } from '../../theme/radius';
import { spacing } from '../../theme/spacing';
import { typography } from '../../theme/typography';
import { useTheme } from '../../theme/useTheme';
import {
  SOCIAL_NOTIFICATION_TYPES,
  type NotificationPreferences,
  type SocialNotification,
  type SocialNotificationType,
} from '../../types/social';

export interface NotificationsViewProps {
  locale: 'fr' | 'en';
  notifications: readonly SocialNotification[];
  preferences: NotificationPreferences;
  unreadCount?: number;
  isSubmitting?: boolean;
  onMarkRead(notificationId: string): Promise<void> | void;
  onMarkAllRead(): Promise<void> | void;
  onSavePreferences(patch: NotificationPreferencesPatch): Promise<void> | void;
  onOpenNotification?(notification: SocialNotification): Promise<void> | void;
}

type NotificationFilter = 'ALL' | 'UNREAD';

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Format an ISO timestamp in readable device local time (§P1-18). */
export function formatNotificationTimestamp(
  iso: string,
  locale: 'fr' | 'en',
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso.slice(0, 16).replace('T', ' ');
  }
  try {
    return new Intl.DateTimeFormat(locale === 'fr' ? 'fr-FR' : 'en-US', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    const yyyy = date.getFullYear();
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const dd = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const min = String(date.getMinutes()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
  }
}

export function NotificationsView({
  locale,
  notifications,
  preferences,
  unreadCount,
  isSubmitting = false,
  onMarkRead,
  onMarkAllRead,
  onSavePreferences,
  onOpenNotification,
}: NotificationsViewProps) {
  const theme = useTheme();
  const t = (
    key: GroupsNotifsMessageKey,
    params?: Record<string, string | number>,
  ) => tGroupsNotifs(locale, key, params);

  const [filter, setFilter] = useState<NotificationFilter>('ALL');
  const [quietStart, setQuietStart] = useState(
    preferences.quietHoursStart ?? '',
  );
  const [quietEnd, setQuietEnd] = useState(preferences.quietHoursEnd ?? '');
  const [quietError, setQuietError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyLocal, setBusyLocal] = useState(false);

  const busy = isSubmitting || busyLocal;

  const activeNotifications = useMemo(
    () => notifications.filter((n) => !n.deletedAt),
    [notifications],
  );

  const effectiveUnreadCount = useMemo(
    () =>
      unreadCount ??
      activeNotifications.filter((n) => n.readAt === null || !n.readAt).length,
    [unreadCount, activeNotifications],
  );

  const visibleNotifications = useMemo(() => {
    if (filter === 'UNREAD') {
      return activeNotifications.filter((n) => !n.readAt);
    }
    return activeNotifications;
  }, [activeNotifications, filter]);

  const handlePressNotification = async (notification: SocialNotification) => {
    if (busy) return;
    setActionError(null);
    setBusyLocal(true);
    try {
      if (!notification.readAt) {
        await onMarkRead(notification.id);
      }
      if (onOpenNotification) {
        await onOpenNotification(notification);
      }
    } catch {
      setActionError(t('groupsNotifs.notifications.actionError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleMarkAllRead = async () => {
    if (busy || effectiveUnreadCount === 0) return;
    setActionError(null);
    setBusyLocal(true);
    try {
      await onMarkAllRead();
    } catch {
      setActionError(t('groupsNotifs.notifications.actionError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleToggleMuteAll = async () => {
    if (busy) return;
    setActionError(null);
    setBusyLocal(true);
    try {
      await onSavePreferences({ muteAll: !preferences.muteAll });
    } catch {
      setActionError(t('groupsNotifs.notifications.actionError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleToggleType = async (type: SocialNotificationType) => {
    if (busy) return;
    setActionError(null);
    setBusyLocal(true);
    try {
      await onSavePreferences({
        enabledTypes: {
          [type]: !preferences.enabledTypes[type],
        },
      });
    } catch {
      setActionError(t('groupsNotifs.notifications.actionError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleSaveQuietHours = async () => {
    if (busy) return;
    setQuietError(null);
    const trimmedStart = quietStart.trim();
    const trimmedEnd = quietEnd.trim();
    if (!HHMM_PATTERN.test(trimmedStart) || !HHMM_PATTERN.test(trimmedEnd)) {
      setQuietError(t('groupsNotifs.notifications.quietInvalid'));
      return;
    }
    setBusyLocal(true);
    try {
      await onSavePreferences({
        quietHoursStart: trimmedStart,
        quietHoursEnd: trimmedEnd,
      });
    } catch {
      setQuietError(t('groupsNotifs.notifications.actionError'));
    } finally {
      setBusyLocal(false);
    }
  };

  const handleClearQuietHours = async () => {
    if (busy) return;
    setQuietError(null);
    setBusyLocal(true);
    try {
      await onSavePreferences({
        quietHoursStart: null,
        quietHoursEnd: null,
      });
      setQuietStart('');
      setQuietEnd('');
    } catch {
      setQuietError(t('groupsNotifs.notifications.actionError'));
    } finally {
      setBusyLocal(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Notification Center header & feed */}
      <Card>
        <View style={styles.headerRow}>
          <Label large>{t('groupsNotifs.notifications.title')}</Label>
          <Text
            style={[
              styles.unreadPill,
              {
                color:
                  effectiveUnreadCount > 0 ? theme.accentText : theme.muted,
                backgroundColor:
                  effectiveUnreadCount > 0 ? theme.accent : theme.raised,
              },
            ]}
          >
            {effectiveUnreadCount > 0
              ? t('groupsNotifs.notifications.unreadCount', {
                  count: effectiveUnreadCount,
                })
              : t('groupsNotifs.notifications.allRead')}
          </Text>
        </View>

        <Row>
          {(['ALL', 'UNREAD'] as const).map((item) => {
            const selected = filter === item;
            return (
              <Button
                key={item}
                title={t(`groupsNotifs.notifications.filter.${item}`)}
                secondary={!selected}
                selected={selected}
                onPress={() => setFilter(item)}
              />
            );
          })}
          <Button
            title={t('groupsNotifs.notifications.markAllRead')}
            secondary
            disabled={busy || effectiveUnreadCount === 0}
            onPress={() => {
              void handleMarkAllRead();
            }}
          />
        </Row>

        {actionError ? (
          <Text
            accessibilityRole="alert"
            style={[styles.errorText, { color: theme.danger }]}
          >
            {actionError}
          </Text>
        ) : null}

        {visibleNotifications.length === 0 ? (
          <EmptyArtwork kind="history">
            <Label muted>
              {filter === 'UNREAD'
                ? t('groupsNotifs.notifications.emptyUnread')
                : t('groupsNotifs.notifications.empty')}
            </Label>
          </EmptyArtwork>
        ) : (
          visibleNotifications.map((notification) => {
            const isRead = Boolean(notification.readAt);
            const canPress = !busy && (!isRead || Boolean(onOpenNotification));
            return (
              <Pressable
                key={notification.id}
                testID={`notification-item-${notification.id}`}
                accessibilityRole="button"
                accessibilityLabel={
                  isRead
                    ? notification.title
                    : `${t('groupsNotifs.notifications.markRead')} · ${notification.title}`
                }
                accessibilityState={{ disabled: !canPress }}
                disabled={!canPress}
                onPress={() => {
                  if (canPress) {
                    void handlePressNotification(notification);
                  }
                }}
                style={({ pressed }) => [
                  styles.notificationItem,
                  {
                    backgroundColor: theme.raised,
                    borderColor: isRead ? theme.border : theme.accent,
                    opacity: canPress && pressed ? 0.78 : 1,
                  },
                ]}
              >
                <Row>
                  <Text
                    style={[
                      styles.typeBadge,
                      {
                        color: theme.text,
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    {t(`groupsNotifs.notifications.type.${notification.type}`)}
                  </Text>
                  <Text
                    style={[
                      styles.metaText,
                      { color: isRead ? theme.muted : theme.accent },
                    ]}
                  >
                    {isRead
                      ? t('groupsNotifs.notifications.readBadge')
                      : t('groupsNotifs.notifications.unreadBadge')}
                  </Text>
                  <Text style={[styles.metaText, { color: theme.muted }]}>
                    {formatNotificationTimestamp(
                      notification.createdAt,
                      locale,
                    )}
                  </Text>
                </Row>

                <Text style={[styles.notifTitle, { color: theme.text }]}>
                  {notification.title}
                </Text>
                <Label muted={isRead}>{notification.body}</Label>

                {!isRead && (
                  <Text style={[styles.metaText, { color: theme.accent }]}>
                    {t('groupsNotifs.notifications.tapToRead')}
                  </Text>
                )}
              </Pressable>
            );
          })
        )}
      </Card>

      {/* Granular local-only notification preferences (§150) */}
      <Card>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>
          {t('groupsNotifs.notifications.prefsTitle')}
        </Text>
        <Label muted>{t('groupsNotifs.notifications.prefsSubtitle')}</Label>

        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={t('groupsNotifs.notifications.muteAll')}
          accessibilityState={{ checked: preferences.muteAll, disabled: busy }}
          disabled={busy}
          onPress={() => {
            void handleToggleMuteAll();
          }}
          style={[
            styles.toggleRow,
            {
              backgroundColor: theme.raised,
              borderColor: preferences.muteAll ? theme.danger : theme.border,
            },
          ]}
        >
          <Text style={[styles.toggleLabel, { color: theme.text }]}>
            {t('groupsNotifs.notifications.muteAll')}
          </Text>
          <Text
            style={[
              styles.toggleState,
              { color: preferences.muteAll ? theme.danger : theme.muted },
            ]}
          >
            {preferences.muteAll
              ? t('groupsNotifs.notifications.stateOn')
              : t('groupsNotifs.notifications.stateOff')}
          </Text>
        </Pressable>

        {/* Quiet hours */}
        <View style={styles.quietBox}>
          <Text style={[styles.subTitle, { color: theme.text }]}>
            {t('groupsNotifs.notifications.quietHoursTitle')}
          </Text>
          <Row>
            {(
              [
                { id: '22-07', start: '22:00', end: '07:00' },
                { id: '23-07', start: '23:00', end: '07:00' },
                { id: '21-06', start: '21:00', end: '06:30' },
              ] as const
            ).map((preset) => {
              const selected =
                quietStart === preset.start && quietEnd === preset.end;
              const rangeLabel = `${preset.start}–${preset.end}`;
              return (
                <Pressable
                  key={preset.id}
                  testID={`notifications-quiet-${preset.id}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('groupsNotifs.notifications.quietHoursTitle')} · ${rangeLabel}`}
                  accessibilityState={{ selected }}
                  disabled={busy}
                  onPress={() => {
                    setQuietError(null);
                    setQuietStart(preset.start);
                    setQuietEnd(preset.end);
                  }}
                  style={[
                    styles.quickChip,
                    {
                      backgroundColor: selected ? theme.accent : theme.raised,
                      borderColor: selected ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.quickChipText,
                      { color: selected ? theme.accentText : theme.text },
                    ]}
                  >
                    {rangeLabel}
                  </Text>
                </Pressable>
              );
            })}
          </Row>
          <Row>
            <Field
              label={t('groupsNotifs.notifications.quietStartLabel')}
              placeholder="22:00"
              value={quietStart}
              onChangeText={(value) => {
                setQuietError(null);
                setQuietStart(value);
              }}
            />
            <Field
              label={t('groupsNotifs.notifications.quietEndLabel')}
              placeholder="07:00"
              value={quietEnd}
              onChangeText={(value) => {
                setQuietError(null);
                setQuietEnd(value);
              }}
            />
          </Row>
          {quietError && (
            <Text
              accessibilityRole="alert"
              style={[styles.errorText, { color: theme.danger }]}
            >
              {quietError}
            </Text>
          )}
          <Row>
            <Button
              title={t('groupsNotifs.notifications.quietSave')}
              secondary
              disabled={busy}
              onPress={() => {
                void handleSaveQuietHours();
              }}
            />
            <Button
              title={t('groupsNotifs.notifications.quietClear')}
              secondary
              disabled={busy}
              onPress={() => {
                void handleClearQuietHours();
              }}
            />
          </Row>
        </View>

        {/* All 14 granular notification type toggles */}
        <View style={styles.togglesList}>
          {SOCIAL_NOTIFICATION_TYPES.map((type) => {
            const enabled = preferences.enabledTypes[type];
            const label = t(`groupsNotifs.notifications.type.${type}`);
            return (
              <Pressable
                key={type}
                accessibilityRole="switch"
                accessibilityLabel={label}
                accessibilityState={{
                  checked: enabled,
                  disabled: busy || preferences.muteAll,
                }}
                disabled={busy || preferences.muteAll}
                onPress={() => {
                  void handleToggleType(type);
                }}
                style={[
                  styles.toggleRow,
                  {
                    backgroundColor: theme.raised,
                    borderColor:
                      enabled && !preferences.muteAll
                        ? theme.accent
                        : theme.border,
                    opacity: preferences.muteAll ? 0.55 : 1,
                  },
                ]}
              >
                <Text style={[styles.toggleLabel, { color: theme.text }]}>
                  {label}
                </Text>
                <Text
                  style={[
                    styles.toggleState,
                    {
                      color:
                        enabled && !preferences.muteAll
                          ? theme.accent
                          : theme.muted,
                    },
                  ]}
                >
                  {enabled
                    ? t('groupsNotifs.notifications.stateOn')
                    : t('groupsNotifs.notifications.stateOff')}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  headerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  unreadPill: {
    fontSize: typography.caption,
    fontWeight: '700',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  sectionTitle: {
    fontSize: typography.heading,
    fontWeight: '700',
  },
  subTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  notificationItem: {
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  typeBadge: {
    fontSize: typography.caption,
    fontWeight: '600',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    overflow: 'hidden',
  },
  notifTitle: {
    fontSize: typography.body,
    fontWeight: '700',
  },
  metaText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  quietBox: {
    gap: spacing.sm,
  },
  togglesList: {
    gap: spacing.xs,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    borderWidth: 1,
  },
  toggleLabel: {
    flex: 1,
    fontSize: typography.body,
  },
  toggleState: {
    fontSize: typography.caption,
    fontWeight: '700',
  },
  errorText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
  quickChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  quickChipText: {
    fontSize: typography.caption,
    fontWeight: '600',
  },
});
