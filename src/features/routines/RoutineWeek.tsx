import { radius } from '../../theme/radius';
import { RidgeBackdrop } from '../../components/BrandArt';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { tMineral } from '../../i18n/mineralCopy';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { PlannerArt } from './PlannerArt';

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
        <RidgeBackdrop />
      </View>
      <View style={s.details}>
        <View style={s.heading}>
          <AppText style={s.title}>{t('programs')}</AppText>
          <Icon name="chevron-right" color="#70E8FF" size={18} />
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
    backgroundColor: '#0D293C',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.lg,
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
    color: '#E8FBFF',
    flexShrink: 1,
  },
  week: { flexDirection: 'row', maxWidth: 216, gap: 5 },
  day: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderRadius: radius.sm,
    aspectRatio: 1,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planned: { backgroundColor: '#70E8FF' },
  letter: { color: '#E8FBFF', fontSize: 12, fontWeight: '700' },
  selected: { color: '#061A2A', fontWeight: '800' },
  hint: {
    color: '#E8FBFF',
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
