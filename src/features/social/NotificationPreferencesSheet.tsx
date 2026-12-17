import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/mobile';
import {
  tGroupsNotifs,
  type GroupsNotifsMessageKey,
} from '../../i18n/groupsNotifications';
import type { NotificationPreferencesPatch } from '../../services/notifications';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import {
  SOCIAL_NOTIFICATION_TYPES,
  type NotificationPreferences,
} from '../../types/social';

export function NotificationPreferencesSheet({
  locale,
  preferences,
  onSavePreferences,
  isSubmitting = false,
  onClose,
}: {
  locale: 'fr' | 'en';
  preferences: NotificationPreferences;
  onSavePreferences(patch: NotificationPreferencesPatch): Promise<void> | void;
  isSubmitting?: boolean;
  onClose(): void;
}) {
  const c = useTheme();
  const t = (key: GroupsNotifsMessageKey) => tGroupsNotifs(locale, key);
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ field: string; message: string } | null>(
    null,
  );
  const busy = saving || isSubmitting;

  async function save(field: string, patch: NotificationPreferencesPatch) {
    if (busy) return;
    setError(null);
    setSaving(true);
    try {
      await onSavePreferences(patch);
    } catch {
      setError({ field, message: t('groupsNotifs.notifications.actionError') });
    } finally {
      setSaving(false);
    }
  }

  const errorFor = (field: string) =>
    error?.field === field && (
      <AppText
        accessibilityRole="alert"
        style={{ color: c.danger, fontSize: 14 }}
      >
        {error.message}
      </AppText>
    );

  function toggle(
    field: string,
    label: string,
    checked: boolean,
    patch: NotificationPreferencesPatch,
  ) {
    const mute = field === 'mute';
    const disabled = busy || (!mute && preferences.muteAll);
    return (
      <View key={field}>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel={label}
          accessibilityState={{ checked, disabled }}
          disabled={disabled}
          onPress={() => save(field, patch)}
          style={({ pressed }) => [
            s.row,
            !mute && s.category,
            { opacity: pressed || (!mute && preferences.muteAll) ? 0.55 : 1 },
          ]}
        >
          {mute && <Icon name="bell" color={c.accent} size={20} />}
          <AppText
            style={[s.label, !mute && s.categoryLabel, { color: c.text }]}
          >
            {label}
          </AppText>
          <View
            style={[
              s.track,
              {
                backgroundColor: checked ? c.primary : c.edge,
                alignItems: checked ? 'flex-end' : 'flex-start',
              },
            ]}
          >
            <View
              style={[
                s.thumb,
                { backgroundColor: checked ? c.onPrimary : c.surface },
              ]}
            />
          </View>
        </Pressable>
        {errorFor(field)}
      </View>
    );
  }

  const categoriesLabel = t('groupsNotifs.notifications.categories');
  return (
    <Sheet
      visible
      title={t('groupsNotifs.notifications.prefsTitle')}
      onClose={onClose}
      closeDisabled={busy}
    >
      <View>
        {toggle(
          'mute',
          t('groupsNotifs.notifications.muteAll'),
          preferences.muteAll,
          { muteAll: !preferences.muteAll },
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={categoriesLabel}
          accessibilityState={{ expanded, disabled: busy }}
          disabled={busy}
          onPress={() => {
            setExpanded(!expanded);
            setError(null);
          }}
          style={({ pressed }) => [
            s.row,
            {
              borderTopWidth: 1,
              borderTopColor: c.border,
              opacity: pressed ? 0.65 : 1,
            },
          ]}
        >
          <Icon name="layers" color={c.accent} size={20} />
          <AppText style={[s.label, { color: c.text }]}>
            {categoriesLabel}
          </AppText>
          <View
            style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}
          >
            <Icon name="chevron-down" color={c.muted} size={18} />
          </View>
        </Pressable>
        {expanded &&
          SOCIAL_NOTIFICATION_TYPES.map((type) =>
            toggle(
              type,
              t(`groupsNotifs.notifications.type.${type}`),
              preferences.enabledTypes[type],
              {
                enabledTypes: { [type]: !preferences.enabledTypes[type] },
              },
            ),
          )}
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 58,
    paddingVertical: 10,
  },
  label: { flex: 1, fontSize: 16, fontWeight: '600', letterSpacing: -0.3 },
  category: { minHeight: 48 },
  categoryLabel: { fontSize: 15, fontWeight: '500' },
  track: { width: 42, borderRadius: radius.pill, padding: 3 },
  thumb: { width: 20, height: 20, borderRadius: radius.pill },
});
