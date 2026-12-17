import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { Icon } from '../../components/Icon';
import { AppText as Text } from '../../components/AppText';
import { BrandPhoto } from '../../components/BrandArt';
import { tMineral } from '../../i18n/mineralCopy';
import { tToday } from '../../i18n/today';
import { useTranslation } from '../../i18n/useTranslation';
import { palettes } from '../../theme/colors';
import { radius } from '../../theme/radius';
import { panel } from '../../theme/surfaces';

const c = palettes.dark;

function SportCard({
  sport,
  locale,
  onPress,
  busy = false,
  wide = false,
}: {
  sport: 'strength' | 'run';
  locale: 'fr' | 'en';
  onPress: () => void;
  busy?: boolean;
  wide?: boolean;
}) {
  const t = useTranslation();
  const running = sport === 'run';
  const fr = locale === 'fr';
  const title = running
    ? fr
      ? 'Mes sorties'
      : 'My runs'
    : tMineral(locale, 'mineral.train.openWorkout');
  const action = running
    ? fr
      ? 'Ouvrir'
      : 'Open'
    : tMineral(locale, 'mineral.train.start');
  return (
    <Pressable
      testID={running ? 'running-link' : 'workout-start'}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={
        running ? tToday(locale, 'today.run.sport') : t('start')
      }
      accessibilityHint={
        running
          ? title
          : fr
            ? 'Démarrer une séance libre de musculation'
            : 'Start a free strength workout'
      }
      accessibilityState={{ busy, disabled: busy }}
      onPress={onPress}
      style={({ pressed }) => [
        s.card,
        wide ? s.wide : s.tile,
        { opacity: busy ? 0.62 : pressed ? 0.82 : 1 },
      ]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <BrandPhoto
          scene={sport}
          width={wide ? '60%' : '100%'}
          style={[s.photo, !wide && (running ? s.runPhoto : s.strengthPhoto)]}
        />
        <SvgXml
          style={StyleSheet.absoluteFill}
          accessible={false}
          width="100%"
          height="100%"
          xml={wide ? horizontalFade : verticalFade}
        />
      </View>
      <View style={[s.badge, !wide && s.tileBadge]}>
        <Icon
          name={running ? 'runner' : 'dumbbell'}
          color={c.accent}
          size={16}
        />
        <Text style={s.sport} numberOfLines={1} adjustsFontSizeToFit>
          {tToday(
            locale,
            running ? 'today.switch.running' : 'today.switch.strength',
          )}
        </Text>
      </View>
      <View style={wide ? s.wideBody : s.body}>
        <Text
          adjustsFontSizeToFit
          numberOfLines={wide ? 2 : 1}
          style={[s.title, wide && s.wideTitle]}
        >
          {title}
        </Text>
        <View style={[s.action, wide ? s.wideAction : s.tileAction]}>
          {!running && (
            <Icon name="play" color={c.onPrimary} size={13} filled />
          )}
          <Text numberOfLines={1} adjustsFontSizeToFit style={s.actionText}>
            {action}
          </Text>
          {running && <Icon name="arrow-right" color={c.onPrimary} size={14} />}
        </View>
      </View>
    </Pressable>
  );
}

export function SportShortcuts({
  busy,
  locale,
  onStart,
  onRunning,
}: {
  locale: 'fr' | 'en';
  busy: boolean;
  onStart: () => void;
  onRunning?: () => void;
}) {
  const { width } = useWindowDimensions();
  const minHeight = Math.min(172, Math.max(150, width * 0.41));
  return (
    <View style={[s.sports, onRunning && { minHeight }]}>
      <SportCard
        sport="strength"
        locale={locale}
        onPress={onStart}
        busy={busy}
        wide={!onRunning}
      />
      {onRunning && (
        <SportCard sport="run" locale={locale} onPress={onRunning} />
      )}
    </View>
  );
}

function photoFade(direction: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">
    <defs><linearGradient id="sportFade" ${direction}>
      <stop offset=".26" stop-color="${c.surface}" stop-opacity="0"/>
      <stop offset=".46" stop-color="${c.surface}" stop-opacity=".46"/>
      <stop offset=".61" stop-color="${c.surface}" stop-opacity=".96"/>
      <stop offset=".73" stop-color="${c.surface}"/>
    </linearGradient></defs>
    <rect width="100" height="100" fill="url(#sportFade)"/>
  </svg>`;
}
const verticalFade = photoFade('x1="0%" y1="0%" x2="0%" y2="100%"');
const horizontalFade = photoFade('x1="100%" y1="0%" x2="0%" y2="0%"');

const s = StyleSheet.create({
  sports: { flexDirection: 'row', gap: 10 },
  card: {
    ...panel(c),
    flex: 1,
    overflow: 'hidden',
  },
  tile: {
    paddingHorizontal: 11,
    paddingVertical: 9,
    justifyContent: 'space-between',
    gap: 24,
  },
  wide: { padding: 15, minHeight: 158, justifyContent: 'center', gap: 6 },
  photo: {
    position: 'absolute',
    right: 0,
    top: 0,
    borderRadius: 0,
    height: '100%',
    aspectRatio: undefined,
  },
  strengthPhoto: { height: '92%' },
  runPhoto: { height: '120%' },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tileBadge: {
    borderRadius: radius.sm,
    paddingHorizontal: 7,
    minHeight: 24,
    backgroundColor: c.background + 'D9',
  },
  sport: { color: c.accent, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  body: { gap: 6 },
  wideBody: { width: '56%', gap: 10 },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: c.text,
    letterSpacing: -0.45,
    textAlign: 'center',
  },
  wideTitle: {
    textAlign: 'left',
    fontSize: 26,
    lineHeight: 31,
    letterSpacing: -0.9,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.primary,
    borderRadius: radius.sm,
    minHeight: 33,
    paddingHorizontal: 8,
    gap: 5,
  },
  tileAction: { alignSelf: 'center', width: '86%', maxWidth: 132 },
  wideAction: { alignSelf: 'flex-start', minHeight: 38, paddingHorizontal: 14 },
  actionText: {
    color: c.onPrimary,
    fontSize: 13,
    fontWeight: '800',
    flexShrink: 1,
  },
});
