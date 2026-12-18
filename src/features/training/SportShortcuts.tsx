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
import { ctaShadow, heroShadow } from '../../theme/shadows';
import { panel } from '../../theme/surfaces';
import { useTheme } from '../../theme/useTheme';

function photoFade(color: string, direction: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">
    <defs><linearGradient id="sportFade" ${direction}>
      <stop offset=".24" stop-color="${color}" stop-opacity="0"/>
      <stop offset=".45" stop-color="${color}" stop-opacity=".50"/>
      <stop offset=".62" stop-color="${color}" stop-opacity=".96"/>
      <stop offset=".76" stop-color="${color}"/>
    </linearGradient></defs>
    <rect width="100" height="100" fill="url(#sportFade)"/>
  </svg>`;
}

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
  const c = useTheme();
  const dark = c === palettes.dark;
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
  const fadeXml = photoFade(
    c.surface,
    wide
      ? 'x1="100%" y1="0%" x2="0%" y2="0%"'
      : 'x1="0%" y1="0%" x2="0%" y2="100%"',
  );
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
        panel(c),
        heroShadow(c),
        wide ? s.wide : s.tile,
        {
          opacity: busy ? 0.62 : pressed ? 0.85 : 1,
          transform: pressed && !busy ? [{ scale: 0.985 }] : undefined,
        },
      ]}
    >
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <BrandPhoto
          scene={sport}
          width={wide ? '62%' : '100%'}
          style={[s.photo, !wide && (running ? s.runPhoto : s.strengthPhoto)]}
        />
        <SvgXml
          style={StyleSheet.absoluteFill}
          accessible={false}
          width="100%"
          height="100%"
          xml={fadeXml}
        />
      </View>
      <View
        style={[
          s.badge,
          !wide && [
            s.tileBadge,
            {
              backgroundColor: dark
                ? 'rgba(6, 26, 42, 0.78)'
                : 'rgba(255, 255, 255, 0.86)',
              borderColor: dark
                ? 'rgba(112, 232, 255, 0.24)'
                : 'rgba(0, 104, 158, 0.16)',
            },
          ],
        ]}
      >
        <Icon
          name={running ? 'runner' : 'dumbbell'}
          color={c.accent}
          size={15}
        />
        <Text
          style={[s.sport, { color: c.accent }]}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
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
          style={[s.title, wide && s.wideTitle, { color: c.text }]}
        >
          {title}
        </Text>
        <View
          style={[
            s.action,
            wide ? s.wideAction : s.tileAction,
            {
              backgroundColor: c.primary,
              ...(!busy ? ctaShadow(c) : null),
            },
          ]}
        >
          {!running && (
            <Icon name="play" color={c.onPrimary} size={13} filled />
          )}
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[s.actionText, { color: c.onPrimary }]}
          >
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
  const minHeight = Math.min(182, Math.max(158, width * 0.43));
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

const s = StyleSheet.create({
  sports: { flexDirection: 'row', gap: 12 },
  card: {
    flex: 1,
    overflow: 'hidden',
  },
  tile: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    justifyContent: 'space-between',
    gap: 28,
  },
  wide: { padding: 18, minHeight: 164, justifyContent: 'center', gap: 8 },
  photo: {
    position: 'absolute',
    right: 0,
    top: 0,
    borderRadius: 0,
    height: '100%',
    aspectRatio: undefined,
  },
  strengthPhoto: { height: '94%' },
  runPhoto: { height: '122%' },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  tileBadge: {
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: 9,
    minHeight: 26,
  },
  sport: { fontSize: 12, fontWeight: '800', flexShrink: 1 },
  body: { gap: 8 },
  wideBody: { width: '58%', gap: 11 },
  title: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.45,
    textAlign: 'center',
  },
  wideTitle: {
    textAlign: 'left',
    fontSize: 27,
    lineHeight: 31,
    letterSpacing: -1.0,
  },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    minHeight: 36,
    paddingHorizontal: 12,
    gap: 5,
  },
  tileAction: { alignSelf: 'center', width: '90%', maxWidth: 138 },
  wideAction: { alignSelf: 'flex-start', minHeight: 40, paddingHorizontal: 18 },
  actionText: {
    fontSize: 13,
    fontWeight: '800',
    flexShrink: 1,
  },
});
