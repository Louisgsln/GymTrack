import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { tMineral } from '../../i18n/mineralCopy';
import { usePreferences } from '../../store/preferences';
import { iconTile, panel } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';

export function PlanningLink({
  program = false,
  onPress,
}: {
  program?: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const t = useTranslation();
  const title = t(program ? 'programs' : 'routines');
  const hint = tMineral(
    locale,
    program ? 'mineral.train.programsHint' : 'mineral.train.routinesHint',
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [
        s.link,
        panel(c),
        pressed && { backgroundColor: c.raised },
      ]}
    >
      <View style={iconTile(c, 44)}>
        <Icon
          name={program ? 'calendar-days' : 'layers'}
          color={c.accent}
          size={22}
        />
      </View>
      <View style={s.text}>
        <Text style={[s.title, { color: c.text }]}>{title}</Text>
        <Text style={[s.hint, { color: c.muted }]}>{hint}</Text>
      </View>
      <Icon name="chevron-right" color={c.muted} size={19} />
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
  text: { flex: 1, gap: 4 },
  title: { fontSize: 17, fontWeight: '700', letterSpacing: -0.4 },
  hint: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
});
