import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { PlannerArt } from './PlannerArt';

const backdrop = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 112" preserveAspectRatio="none">
  <defs>
    <linearGradient id="blue" x1="0%" y1="85%" x2="95%" y2="10%">
      <stop stop-color="#112878"/><stop offset=".55" stop-color="#244deb"/><stop offset="1" stop-color="#7c92ff"/>
    </linearGradient>
    <radialGradient id="glow">
      <stop stop-color="#c5edff"/><stop offset="1" stop-color="#8ec6ff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="360" height="112" fill="url(#blue)"/>
  <ellipse cx="302" cy="63" rx="98" ry="99" fill="url(#glow)"/>
</svg>`;

export function RoutineWeek({
  week,
  onPress,
}: {
  week: { name: string; planned: boolean }[];
  onPress(): void;
}) {
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const hint = tMineral(locale, 'mineral.train.programsHint');
  const days = week.filter((day) => day.planned).map((day) => day.name);
  return (
    <Pressable
      testID="routine-week"
      accessibilityRole="button"
      accessibilityLabel={t('programs')}
      accessibilityHint={hint}
      accessibilityValue={days.length ? { text: days.join(', ') } : undefined}
      onPress={onPress}
      style={({ pressed }) => [s.banner, pressed && { opacity: 0.8 }]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <SvgXml xml={backdrop} width="100%" height="100%" accessible={false} />
      </View>
      <View style={s.details}>
        <View style={s.heading}>
          <AppText style={s.title}>{t('programs')}</AppText>
          <Icon name="chevron-right" color="#FFFFFF" size={18} />
        </View>
        {days.length ? (
          <View style={s.week}>
            {week.map(({ name, planned }) => (
              <View key={name} style={[s.day, planned && s.planned]}>
                <AppText
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[s.letter, planned && s.selected]}
                >
                  {name[0]}
                </AppText>
              </View>
            ))}
          </View>
        ) : (
          <AppText style={s.hint}>{hint}</AppText>
        )}
      </View>
      <View style={s.art} pointerEvents="none">
        <PlannerArt program size="100%" />
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  banner: {
    backgroundColor: '#1C43D5',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 24,
    minHeight: 112,
    overflow: 'hidden',
    paddingLeft: 18,
  },
  details: { flex: 1, gap: 12, paddingVertical: 16 },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  title: {
    fontWeight: '800',
    fontSize: 22,
    letterSpacing: -0.75,
    color: '#FFFFFF',
    flexShrink: 1,
  },
  week: { flexDirection: 'row', maxWidth: 216, gap: 5 },
  day: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: 18,
    aspectRatio: 1,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planned: { backgroundColor: '#FFFFFF' },
  letter: { color: '#EEF4FF', fontSize: 12, fontWeight: '700' },
  selected: { color: '#163CC3', fontWeight: '800' },
  hint: {
    color: '#F1F6FF',
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 19,
    maxWidth: 220,
  },
  art: {
    width: '35%',
    maxWidth: 128,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
