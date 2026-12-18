import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText as Text } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { tMineral } from '../../i18n/mineralCopy';
import { usePreferences } from '../../store/preferences';
import { panel } from '../../theme/surfaces';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';

function iceIllustration(shapes: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 52 46" fill="none">
    <defs>
      <linearGradient id="ice" x1="0%" y1="0%" x2="95%" y2="100%">
        <stop stop-color="#F0FFFF"/>
        <stop offset=".46" stop-color="#70E8FF"/>
        <stop offset="1" stop-color="#199FE4"/>
      </linearGradient>
    </defs>
    ${shapes}
  </svg>`;
}

const library = iceIllustration(`
  <rect x="15" y="6" width="32" height="32" rx="7" transform="rotate(12 31 22)" fill="#007FC9" stroke="#52C7F5"/>
  <g transform="rotate(-7 21 24)">
    <rect x="3" y="8" width="36" height="33" rx="7" fill="url(#ice)" stroke="#B6F5FF"/>
    <path d="M11 18h2m5 0h12M11 25h2m5 0h12M11 32h2m5 0h8" stroke="#074467" stroke-width="2.6" stroke-linecap="round"/>
  </g>`);

const calendar = iceIllustration(`
  <rect x="5" y="7" width="41" height="35" rx="8" fill="#007FC9" stroke="#52C7F5"/>
  <path d="M5 17h41v17a8 8 0 0 1-8 8H13a8 8 0 0 1-8-8Z" fill="url(#ice)" stroke="#B6F5FF"/>
  <path d="M16 4v7M35 4v7" stroke="#B6F5FF" stroke-width="4" stroke-linecap="round"/>
  <path d="M14 25h1m6 0h1m-8 8h1m6 0h1m6-4 3.5 3.5 7-8" stroke="#074467" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`);

export function PlanningIcon({
  program,
  width = 46,
}: {
  program: boolean;
  width?: number;
}) {
  return (
    <SvgXml
      xml={program ? calendar : library}
      width={width}
      height={Math.round((width * 46) / 52)}
      accessible={false}
    />
  );
}

export function PlanningLink({
  program = false,
  tile = false,
  onPress,
}: {
  program?: boolean;
  tile?: boolean;
  onPress: () => void;
}) {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const t = useTranslation();
  const title = t(program ? 'programs' : 'routines');
  const hint = tMineral(
    locale,
    program ? 'mineral.train.planWeek' : 'mineral.train.routinesHint',
  );
  const arrow = (
    <View
      style={[
        s.arrowChip,
        { backgroundColor: c.iconSurface, borderColor: c.iconEdge },
      ]}
    >
      <Icon name="chevron-right" color={c.accent} size={15} />
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => [
        tile ? s.tile : s.link,
        panel(c),
        pressed && { backgroundColor: c.raised },
        { transform: [{ scale: pressed ? 0.985 : 1 }] },
      ]}
    >
      <View style={s.art}>
        <View
          pointerEvents="none"
          style={[s.artGlow, { backgroundColor: `${c.accent}16` }]}
        />
        <PlanningIcon program={program} />
        {tile && arrow}
      </View>
      <View style={s.text}>
        <Text style={[s.title, { color: c.text }]}>{title}</Text>
        <Text style={[s.hint, { color: c.muted }]}>{hint}</Text>
      </View>
      {!tile && arrow}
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
  tile: { flex: 1, padding: 15, gap: 11 },
  art: {
    minWidth: 52,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  artGlow: {
    position: 'absolute',
    left: 2,
    top: 4,
    width: 44,
    height: 40,
    borderRadius: 16,
  },
  arrowChip: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flexShrink: 1, flexGrow: 1, gap: 3 },
  title: { fontSize: 18, fontWeight: '800', letterSpacing: -0.55 },
  hint: { fontSize: 13, fontWeight: '500', lineHeight: 17 },
});
