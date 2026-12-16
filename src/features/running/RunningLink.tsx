import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTheme } from '../../theme/useTheme';
import type { Locale } from './runPlan';
import { RunningArt } from './RunningArt';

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
        { backgroundColor: pressed ? c.raised : c.surface },
      ]}
    >
      <View style={s.art} pointerEvents="none">
        <RunningArt />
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
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingVertical: 9,
    alignItems: 'center',
    gap: 11,
  },
  art: { width: 56, height: 56 },
  content: { flex: 1, gap: 3 },
  title: { fontSize: 18, letterSpacing: -0.55, fontWeight: '800' },
  detail: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
});
