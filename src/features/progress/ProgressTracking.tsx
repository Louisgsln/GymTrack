import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { Group, MenuRow } from '../../components/mobile';
import { tProgress } from '../../i18n/progress';
import { panel, inset } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import type { ProgressOverviewProps } from './ProgressOverview';

type ShortcutsProps = Pick<
  ProgressOverviewProps,
  'locale' | 'onOpenBody' | 'onOpenWater' | 'onOpenActivity'
> & {
  onMore(): void;
};

export function TrackingShortcuts({
  locale,
  onOpenBody,
  onOpenWater,
  onOpenActivity,
  onMore,
}: ShortcutsProps) {
  const c = useTheme();
  const fr = locale === 'fr';
  const actions = [
    {
      label: fr ? 'Mesures' : 'Body stats',
      name: fr ? 'Poids et mesures' : 'Body measurements',
      icon: 'scale',
      onPress: onOpenBody,
    },
    {
      label: fr ? 'Hydratation' : 'Hydration',
      name: fr ? 'Hydratation' : 'Hydration',
      icon: 'droplets',
      onPress: onOpenWater,
    },
    {
      label: fr ? 'Activité' : 'Activity',
      name: tProgress(locale, 'progress.overview.menu.activity'),
      icon: 'footprints',
      onPress: onOpenActivity,
    },
  ] as const;
  const more = fr ? 'Plus de suivis' : 'More tracking options';
  const available = actions.filter((a) => a.onPress);
  if (!available.length)
    return (
      <Group>
        <MenuRow
          label={more}
          testID="progress-more"
          icon="ellipsis"
          onPress={onMore}
        />
      </Group>
    );

  return (
    <View style={[s.card, panel(c)]}>
      <View style={s.header}>
        <AppText
          accessibilityRole="header"
          style={[s.title, { color: c.text }]}
        >
          {fr ? 'Mes suivis' : 'Tracking'}
        </AppText>
        <Pressable
          testID="progress-more"
          accessibilityRole="button"
          accessibilityLabel={more}
          onPress={onMore}
          style={({ pressed }) => [s.more, { opacity: pressed ? 0.6 : 1 }]}
        >
          <AppText style={[s.link, { color: c.accent }]}>
            {fr ? 'Plus' : 'More'}
          </AppText>
          <Icon name="chevron-right" color={c.accent} size={16} />
        </Pressable>
      </View>
      <View style={s.actions}>
        {available.map(({ label, name, icon, onPress }) => (
          <Pressable
            key={icon}
            accessibilityRole="button"
            accessibilityLabel={name}
            onPress={onPress}
            style={({ pressed }) => [
              s.action,
              inset(c),
              pressed && { backgroundColor: c.selected },
            ]}
          >
            <Icon name={icon} color={c.accent} size={22} />
            <AppText
              style={[s.label, { color: c.text }]}
              adjustsFontSizeToFit
              numberOfLines={1}
            >
              {label}
            </AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

type OptionsProps = Pick<ProgressOverviewProps, 'locale' | 'onOpenPhotos'> & {
  onClose(): void;
  onWeek(): void;
  onReminders(): void;
};

export function TrackingOptions({
  locale,
  onOpenPhotos,
  onClose,
  onWeek,
  onReminders,
}: OptionsProps) {
  return (
    <Group>
      {onOpenPhotos && (
        <MenuRow
          icon="eye"
          label={tProgress(locale, 'progress.overview.menu.photos')}
          onPress={() => {
            onClose();
            onOpenPhotos();
          }}
        />
      )}
      <MenuRow
        icon="calendar-days"
        label={tProgress(locale, 'progress.digest.title')}
        onPress={onWeek}
      />
      <MenuRow
        icon="bell"
        label={tProgress(locale, 'progress.reminders.title')}
        onPress={onReminders}
      />
    </Group>
  );
}

const s = StyleSheet.create({
  card: { paddingTop: 8, paddingBottom: 14, gap: 3 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 17,
    paddingRight: 10,
  },
  title: {
    fontSize: 19,
    letterSpacing: -0.55,
    fontWeight: '700',
    flexShrink: 1,
  },
  more: {
    minHeight: 44,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 7,
    alignItems: 'center',
  },
  link: { fontSize: 15, fontWeight: '600', letterSpacing: -0.2 },
  actions: { flexDirection: 'row', paddingHorizontal: 14, gap: 8 },
  action: {
    flex: 1,
    minHeight: 68,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: -0.3,
    textAlign: 'center',
  },
});
