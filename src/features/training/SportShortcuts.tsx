import { Pressable, StyleSheet, View } from 'react-native';
import { Icon } from '../../components/Icon';
import { AppText as Text } from '../../components/AppText';
import { PlateStack } from '../../components/PlateArt';
import { RunningArt } from '../running/RunningArt';
import { useTheme } from '../../theme/useTheme';
import { useTranslation } from '../../i18n/useTranslation';

export function SportShortcuts({
  busy,
  locale,
  onStart,
  onRunning,
  startTestID = 'workout-start',
}: {
  locale: 'fr' | 'en';
  busy: boolean;
  startTestID?: string;
  onStart: () => void;
  onRunning: () => void;
}) {
  const c = useTheme();
  const t = useTranslation();
  return (
    <View style={s.sports}>
      <Pressable
        testID={startTestID}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={t('start')}
        accessibilityHint={
          locale === 'fr'
            ? 'Démarrer une séance libre de musculation'
            : 'Start a free strength workout'
        }
        accessibilityState={{ busy, disabled: busy }}
        onPress={onStart}
        style={({ pressed }) => [
          s.sport,
          {
            backgroundColor: c.surface,
            opacity: busy || pressed ? 0.65 : 1,
          },
        ]}
      >
        <View style={s.visual}>
          <PlateStack pose="side" width={86} />
        </View>
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          style={[s.sportLabel, { color: c.text }]}
        >
          {locale === 'fr' ? 'Musculation' : 'Strength'}
        </Text>
        <View style={s.sportAction}>
          <Icon name="play" color={c.accent} size={14} filled />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[s.actionText, { color: c.accent }]}
          >
            {locale === 'fr' ? 'Séance libre' : 'Free workout'}
          </Text>
        </View>
      </Pressable>
      <Pressable
        testID="running-link"
        accessibilityRole="button"
        accessibilityLabel={locale === 'fr' ? 'Course à pied' : 'Running'}
        onPress={onRunning}
        style={({ pressed }) => [
          s.sport,
          { backgroundColor: c.surface, opacity: pressed ? 0.65 : 1 },
        ]}
      >
        <View style={s.visual}>
          <RunningArt />
        </View>
        <Text
          adjustsFontSizeToFit
          numberOfLines={1}
          style={[s.sportLabel, { color: c.text }]}
        >
          {locale === 'fr' ? 'Course à pied' : 'Running'}
        </Text>
        <View style={s.sportAction}>
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[s.actionText, { color: c.accent }]}
          >
            {locale === 'fr' ? 'Mes sorties' : 'My runs'}
          </Text>
          <Icon name="arrow-right" color={c.accent} size={15} />
        </View>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  sports: { flexDirection: 'row', gap: 10 },
  sport: {
    flex: 1,
    borderRadius: 22,
    paddingHorizontal: 9,
    paddingTop: 6,
    paddingBottom: 15,
    gap: 5,
    alignItems: 'center',
    overflow: 'hidden',
  },
  visual: {
    width: '100%',
    height: 85,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sportLabel: { fontSize: 17, fontWeight: '800', letterSpacing: -0.6 },
  sportAction: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  actionText: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
});
