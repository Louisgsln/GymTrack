import { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { CircleAction } from '../../components/mobile';
import {
  tGroupsNotifs,
  type GroupsNotifsMessageKey,
} from '../../i18n/groupsNotifications';
import type { NotificationPreferencesPatch } from '../../services/notifications';
import type { IconName } from '../../theme/icons';
import { iconTile, panel } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import type {
  NotificationPreferences,
  SocialNotification,
  SocialNotificationType,
} from '../../types/social';
import { NotificationPreferencesSheet } from './NotificationPreferencesSheet';

export interface NotificationsViewProps {
  locale: 'fr' | 'en';
  notifications: readonly SocialNotification[];
  preferences: NotificationPreferences;
  unreadCount?: number;
  onBack?: () => void;
  isSubmitting?: boolean;
  onMarkRead(notificationId: string): Promise<void> | void;
  onMarkAllRead(): Promise<void> | void;
  onSavePreferences(patch: NotificationPreferencesPatch): Promise<void> | void;
  onOpenNotification?(notification: SocialNotification): Promise<void> | void;
}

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

const icons: Record<SocialNotificationType, IconName> = {
  FOLLOW_NEW: 'user-plus',
  FOLLOW_REQUEST: 'user-plus',
  FOLLOW_ACCEPTED: 'users',
  POST_LIKE: 'thumbs-up',
  POST_COMMENT: 'mail',
  WORKOUT_PR_CHEER: 'dumbbell',
  GROUP_INVITE: 'users',
  GROUP_POST_APPROVED: 'check',
  GROUP_POST_COMMENT: 'mail',
  DIARY_SHARED: 'book-open',
  LEADERBOARD_RANK: 'trophy',
  STREAK_MILESTONE: 'flame',
  MODERATION_UPDATE: 'info',
  SYSTEM_ANNOUNCEMENT: 'bell',
};

export function NotificationsHeader({
  locale,
  onBack,
  onSettings,
}: {
  locale: 'fr' | 'en';
  onBack?: () => void;
  onSettings?: () => void;
}) {
  const c = useTheme();
  return (
    <View style={s.header}>
      {onBack && (
        <CircleAction
          icon="arrow-left"
          label={tGroupsNotifs(locale, 'groupsNotifs.notifications.back')}
          onPress={onBack}
        />
      )}
      <Text accessibilityRole="header" style={[s.title, { color: c.text }]}>
        {tGroupsNotifs(locale, 'groupsNotifs.notifications.title')}
      </Text>
      {onSettings && (
        <CircleAction
          icon="sliders-horizontal"
          label={tGroupsNotifs(locale, 'groupsNotifs.notifications.prefsTitle')}
          onPress={onSettings}
          testID="notifications-settings"
        />
      )}
    </View>
  );
}

export function NotificationsView({
  locale,
  notifications,
  preferences,
  unreadCount,
  isSubmitting = false,
  onMarkRead,
  onMarkAllRead,
  onOpenNotification,
  onSavePreferences,
  onBack,
}: NotificationsViewProps) {
  const c = useTheme();
  const t = (key: GroupsNotifsMessageKey) => tGroupsNotifs(locale, key);
  const [settings, setSettings] = useState(false);
  const [error, setError] = useState(false);
  const [pending, setPending] = useState(false);
  const acting = useRef(false);
  const busy = pending || isSubmitting;
  const { unread, read } = useMemo(() => {
    const unread: SocialNotification[] = [],
      read: SocialNotification[] = [];
    for (const n of notifications) {
      if (!n.deletedAt) (n.readAt ? read : unread).push(n);
    }
    return { unread, read };
  }, [notifications]);

  async function run(action: () => Promise<void> | void) {
    if (isSubmitting || acting.current) return;
    acting.current = true;
    setError(false);
    setPending(true);
    try {
      await action();
    } catch {
      setError(true);
    } finally {
      acting.current = false;
      setPending(false);
    }
  }

  function list(items: SocialNotification[]) {
    return (
      <View style={[panel(c), s.list]}>
        {items.map((n, index) => {
          const isNew = !n.readAt;
          const disabled = busy || (!isNew && !onOpenNotification);
          const timestamp = formatNotificationTimestamp(n.createdAt, locale);
          const status = t(
            isNew
              ? 'groupsNotifs.notifications.unreadBadge'
              : 'groupsNotifs.notifications.readBadge',
          );
          return (
            <Pressable
              key={n.id}
              testID={'notification-item-' + n.id}
              accessibilityLabel={[status, n.title, n.body, timestamp]
                .filter(Boolean)
                .join(', ')}
              accessibilityRole={
                isNew || onOpenNotification ? 'button' : 'text'
              }
              accessibilityState={{ disabled }}
              disabled={disabled}
              onPress={() =>
                run(async () => {
                  if (isNew) await onMarkRead(n.id);
                  await onOpenNotification?.(n);
                })
              }
              style={({ pressed }) => [
                s.item,
                { backgroundColor: pressed ? c.raised : 'transparent' },
              ]}
            >
              {index > 0 && (
                <View style={[s.divider, { backgroundColor: c.border }]} />
              )}
              <View
                style={[
                  iconTile(c, 38),
                  !isNew && {
                    backgroundColor: c.raised,
                    borderColor: c.raised,
                  },
                ]}
              >
                <Icon
                  name={icons[n.type]}
                  size={19}
                  color={isNew ? c.accent : c.muted}
                />
              </View>
              <View style={s.copy}>
                <View style={s.line}>
                  <Text
                    style={[
                      s.name,
                      { color: c.text, fontWeight: isNew ? '700' : '600' },
                    ]}
                  >
                    {n.title}
                  </Text>
                  {isNew && (
                    <View
                      style={[s.indicator, { backgroundColor: c.accent }]}
                    />
                  )}
                </View>
                {!!n.body && n.body !== n.title && (
                  <Text style={[s.body, { color: c.muted }]}>{n.body}</Text>
                )}
                <Text style={[s.time, { color: c.muted }]}>{timestamp}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    );
  }

  return (
    <View style={s.page}>
      <NotificationsHeader
        locale={locale}
        onBack={onBack}
        onSettings={() => setSettings(true)}
      />
      {error && (
        <Text accessibilityRole="alert" style={{ color: c.danger }}>
          {t('groupsNotifs.notifications.actionError')}
        </Text>
      )}
      {unread.length > 0 && (
        <View style={s.section}>
          <View style={s.sectionBar}>
            <View style={s.line}>
              <Text
                accessibilityRole="header"
                style={[s.sectionTitle, { color: c.text }]}
              >
                {t('groupsNotifs.notifications.unread')}
              </Text>
              <View style={[s.count, { backgroundColor: c.selected }]}>
                <Text style={[s.countText, { color: c.accent }]}>
                  {unreadCount ?? unread.length}
                </Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              accessibilityLabel={t('groupsNotifs.notifications.markAllRead')}
              onPress={() => run(onMarkAllRead)}
              style={({ pressed }) => [
                s.markAll,
                { opacity: pressed || busy ? 0.55 : 1 },
              ]}
            >
              <Icon name="check" size={16} color={c.accent} />
              <Text style={[s.action, { color: c.accent }]}>
                {t('groupsNotifs.notifications.readAllShort')}
              </Text>
            </Pressable>
          </View>
          {list(unread)}
        </View>
      )}
      {read.length > 0 && (
        <View style={s.section}>
          {unread.length > 0 && (
            <Text
              accessibilityRole="header"
              style={[s.sectionTitle, { color: c.text }]}
            >
              {t('groupsNotifs.notifications.previous')}
            </Text>
          )}
          {list(read)}
        </View>
      )}
      {!read.length && !unread.length && (
        <View style={s.empty} testID="notifications-empty">
          <View style={[s.halo, { borderColor: c.edge }]}>
            <View style={[s.disk, { backgroundColor: c.iconSurface }]}>
              <Icon name="bell" size={37} color={c.accent} />
              <View
                style={[
                  s.badge,
                  { borderColor: c.background, backgroundColor: c.primary },
                ]}
              >
                <Icon
                  name={preferences.muteAll ? 'pause' : 'check'}
                  size={15}
                  color={c.onPrimary}
                />
              </View>
            </View>
          </View>
          <Text style={[s.emptyTitle, { color: c.text }]}>
            {t(
              preferences.muteAll
                ? 'groupsNotifs.notifications.muted'
                : 'groupsNotifs.notifications.allRead',
            )}
          </Text>
          <Text style={[s.body, { color: c.muted, textAlign: 'center' }]}>
            {t(
              preferences.muteAll
                ? 'groupsNotifs.notifications.mutedHint'
                : 'groupsNotifs.notifications.empty',
            )}
          </Text>
        </View>
      )}
      {settings && (
        <NotificationPreferencesSheet
          locale={locale}
          preferences={preferences}
          onSavePreferences={onSavePreferences}
          isSubmitting={busy}
          onClose={() => setSettings(false)}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  page: { gap: 18 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { flex: 1, fontSize: 26, fontWeight: '800', letterSpacing: -1 },
  section: { gap: 9 },
  sectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    columnGap: 8,
    marginBottom: -4,
  },
  line: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  sectionTitle: { fontSize: 18, fontWeight: '700', letterSpacing: -0.45 },
  count: {
    borderRadius: 11,
    minWidth: 24,
    minHeight: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  countText: { fontSize: 13, fontWeight: '700' },
  markAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: 3,
  },
  action: { fontSize: 14, fontWeight: '700' },
  list: { overflow: 'hidden' },
  item: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    paddingVertical: 16,
    gap: 12,
  },
  divider: { position: 'absolute', top: 0, left: 64, right: 14, height: 1 },
  indicator: { width: 8, height: 8, borderRadius: 4, marginRight: 2 },
  copy: { flex: 1, gap: 3 },
  name: { fontSize: 16, lineHeight: 21, flex: 1, letterSpacing: -0.35 },
  body: { fontSize: 14, lineHeight: 20 },
  time: { fontSize: 12, fontWeight: '500', marginTop: 3 },
  empty: {
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingTop: '32%',
    gap: 6,
  },
  halo: {
    height: 110,
    width: 110,
    borderWidth: 1,
    borderRadius: 55,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 15,
  },
  disk: {
    height: 86,
    width: 86,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 43,
  },
  badge: {
    position: 'absolute',
    right: -2,
    bottom: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    fontSize: 22,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: -0.6,
  },
});
