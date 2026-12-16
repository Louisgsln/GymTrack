import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../../components/AppText';
import { Icon } from '../../components/Icon';
import { useTranslation } from '../../i18n/useTranslation';
import { usePreferences } from '../../store/preferences';
import { radius } from '../../theme/radius';
import { useTheme } from '../../theme/useTheme';
import { PlannerArt } from '../routines/PlannerArt';

const glow = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 310 224">
  <defs><radialGradient id="l"><stop stop-color="#70E8FF" stop-opacity=".36"/><stop offset="1" stop-color="#007FC9" stop-opacity="0"/></radialGradient></defs>
  <ellipse cx="155" cy="112" rx="155" ry="112" fill="url(#l)"/>
</svg>`;
const clock = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 88 88">
  <defs>
    <linearGradient id="rim" x1="20%" y1="0%" x2="67%" y2="100%"><stop stop-color="#E8FBFF"/><stop offset=".48" stop-color="#70E8FF"/><stop offset=".72" stop-color="#007FC9"/><stop offset="1" stop-color="#064362"/></linearGradient>
    <linearGradient id="face" x1="10%" y1="0%" x2="85%" y2="94%"><stop stop-color="#ffffff"/><stop offset=".41" stop-color="#E8FBFF"/><stop offset="1" stop-color="#98DDEF"/></linearGradient>
  </defs>
  <circle cx="45" cy="47" r="37" fill="#061A2A" opacity=".27"/>
  <circle cx="44" cy="44" r="36" fill="url(#rim)" stroke="#007FC9" stroke-width="1.5"/>
  <circle cx="42" cy="41" r="33" fill="url(#face)" stroke="#fff" stroke-width="1.4"/>
  <path d="M42 14v3M15 41h3M42 65v3M66 41h3" stroke="#247A9A" stroke-width="3" stroke-linecap="round"/>
  <path d="M42 24v17l12 7" fill="none" stroke="#061A2A" stroke-linejoin="round" stroke-linecap="round" stroke-width="5"/>
  <circle cx="42" cy="41" r="4.3" fill="#007FC9"/>
</svg>`;

export function HistoryEmpty({
  hasHistory,
  active,
  compact,
  onReset,
}: {
  hasHistory: boolean;
  active: boolean;
  compact: boolean;
  onReset(): void;
}) {
  const c = useTheme();
  const t = useTranslation();
  const fr = usePreferences((s) => s.locale) === 'fr';
  const action = hasHistory
    ? t('historyAll')
    : active
      ? t('resume')
      : fr
        ? 'Aller à l’entraînement'
        : 'Go to training';
  return (
    <View style={[s.empty, !compact && s.full]} testID="history-empty">
      {!compact && (
        <View style={s.art} pointerEvents="none">
          <View style={s.ambient}>
            <SvgXml xml={glow} width="100%" height="100%" accessible={false} />
          </View>
          <View style={s.journal}>
            <PlannerArt size={167} />
          </View>
          <View style={s.clock}>
            <SvgXml xml={clock} width={81} height={81} accessible={false} />
          </View>
        </View>
      )}
      {!hasHistory && !compact && (
        <AppText
          accessibilityRole="header"
          style={[s.title, { color: c.text }]}
        >
          {fr ? 'Votre historique est vide' : 'Your history is empty'}
        </AppText>
      )}
      <AppText style={[s.body, { color: c.muted }]}>
        {t(hasHistory ? 'noHistoryResults' : 'emptyHistory')}
      </AppText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={action}
        onPress={hasHistory ? onReset : () => router.navigate('/train')}
        style={({ pressed }) => [
          s.action,
          {
            backgroundColor: hasHistory || compact ? c.soft : c.primary,
            opacity: pressed ? 0.72 : 1,
          },
        ]}
      >
        <Icon
          name={hasHistory ? 'refresh-cw' : active ? 'play' : 'dumbbell'}
          color={hasHistory || compact ? c.accent : c.onPrimary}
          size={19}
        />
        <AppText
          style={[
            s.actionText,
            { color: hasHistory || compact ? c.accent : c.onPrimary },
          ]}
        >
          {action}
        </AppText>
      </Pressable>
    </View>
  );
}
const s = StyleSheet.create({
  empty: { alignItems: 'center', paddingTop: 12, paddingBottom: 24, gap: 8 },
  full: { paddingTop: '12%' },
  art: {
    width: '100%',
    maxWidth: 320,
    height: 190,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  ambient: { position: 'absolute', width: '100%', height: 224 },
  journal: { marginLeft: -20, marginTop: -4 },
  clock: { position: 'absolute', left: '55%', top: 96 },
  title: {
    fontSize: 24,
    lineHeight: 31,
    fontWeight: '800',
    letterSpacing: -0.8,
    textAlign: 'center',
  },
  body: {
    maxWidth: 256,
    textAlign: 'center',
    fontSize: 16,
    lineHeight: 23,
    fontWeight: '500',
  },
  action: {
    marginTop: 16,
    paddingHorizontal: 24,
    paddingVertical: 13,
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    gap: 10,
  },
  actionText: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.25,
    flexShrink: 1,
    textAlign: 'center',
  },
});
