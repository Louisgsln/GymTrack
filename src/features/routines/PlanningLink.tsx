import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { tMineral } from '../../i18n/mineralCopy';
import { usePreferences } from '../../store/preferences';
import { useTheme } from '../../theme/useTheme';
import { PlannerArt } from './PlannerArt';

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
        { backgroundColor: pressed ? c.raised : c.surface },
      ]}
    >
      <PlannerArt size={56} program={program} />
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
    paddingLeft: 10,
    paddingRight: 17,
    paddingVertical: 13,
    gap: 11,
    borderRadius: 23,
  },
  text: { flex: 1, gap: 4 },
  title: { fontSize: 18, fontWeight: '700', letterSpacing: -0.42 },
  hint: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
});
