import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { iconTile, panel } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';
import type { Locale } from './runPlan';

export function RunningLink({
  locale,
  onPress,
}: {
  locale: Locale;
  onPress: () => void;
}) {
  const c = useTheme();
  const title = locale === 'fr' ? 'Course à pied' : 'Running';
  return (
    <Pressable
      testID="running-link"
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [
        s.link,
        panel(c),
        pressed && { backgroundColor: c.raised },
      ]}
    >
      <View style={iconTile(c, 44)}>
        <Icon name="runner" color={c.accent} size={22} />
      </View>
      <View style={s.content}>
        <Text style={[s.title, { color: c.text }]}>{title}</Text>
        <Text style={[s.detail, { color: c.muted }]}>
          {locale === 'fr' ? 'Séances et planning' : 'Sessions and schedule'}
        </Text>
      </View>
      <Icon name="chevron-right" color={c.accent} size={19} />
    </Pressable>
  );
}
const s = StyleSheet.create({
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 15,
    gap: 12,
  },
  content: { flex: 1, gap: 3 },
  title: { fontSize: 17, fontWeight: '700', letterSpacing: -0.4 },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});
