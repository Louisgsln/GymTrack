import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { AppText } from '../src/components/AppText';
import { Icon } from '../src/components/Icon';
import { useServices } from '../src/providers/AppProvider';
import { usePreferences } from '../src/store/preferences';
import { tMineral } from '../src/i18n/mineralCopy';
import { useTranslation } from '../src/i18n/useTranslation';
import { palettes } from '../src/theme/colors';
import { radius } from '../src/theme/radius';
import { useTheme } from '../src/theme/useTheme';
import { BrandWordmark } from '../src/components/WorkoutHero';
import { BrandPhoto } from '../src/components/BrandArt';

const darkHeroScrimXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" preserveAspectRatio="none">
  <defs>
    <linearGradient id="top" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#061A2A" stop-opacity="0.72"/>
      <stop offset="22%" stop-color="#061A2A" stop-opacity="0.16"/>
      <stop offset="56%" stop-color="#061A2A" stop-opacity="0.32"/>
      <stop offset="82%" stop-color="#061A2A" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="#061A2A" stop-opacity="1"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="88%" r="55%">
      <stop offset="0%" stop-color="#70E8FF" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#061A2A" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="400" height="600" fill="url(#top)"/>
  <rect width="400" height="600" fill="url(#glow)"/>
</svg>`;

const lightHeroScrimXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" preserveAspectRatio="none">
  <defs>
    <linearGradient id="topFrost" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#E8FBFF" stop-opacity="0.76"/>
      <stop offset="22%" stop-color="#E8FBFF" stop-opacity="0.14"/>
      <stop offset="56%" stop-color="#E8FBFF" stop-opacity="0.28"/>
      <stop offset="82%" stop-color="#E8FBFF" stop-opacity="0.90"/>
      <stop offset="100%" stop-color="#E8FBFF" stop-opacity="1"/>
    </linearGradient>
    <radialGradient id="glowFrost" cx="50%" cy="88%" r="58%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#E8FBFF" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="400" height="600" fill="url(#topFrost)"/>
  <rect width="400" height="600" fill="url(#glowFrost)"/>
</svg>`;

export default function Welcome() {
  const c = useTheme(),
    dark = c === palettes.dark,
    t = useTranslation(),
    locale = usePreferences((s) => s.locale),
    { settings } = useServices();
  const { height, width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const usableHeight = height - insets.top - insets.bottom;
  const compact = width < 360 || usableHeight < 680 || fontScale > 1.25;
  const backdropHeight = Math.min(
    560,
    Math.max(260, height * (compact ? 0.48 : 0.62)),
  );
  const [title, highlight] = tMineral(locale, 'mineral.welcome.title').split(
    '\n',
  );
  const pillars =
    locale === 'fr'
      ? [
          { icon: 'dumbbell' as const, label: 'Muscu & Course' },
          { icon: 'camera' as const, label: 'Scan repas IA' },
          { icon: 'lock' as const, label: 'Données privées' },
        ]
      : [
          { icon: 'dumbbell' as const, label: 'Strength & Run' },
          { icon: 'camera' as const, label: 'AI meal scan' },
          { icon: 'lock' as const, label: 'Private first' },
        ];

  const selectLocale = (nextLocale: 'fr' | 'en') => {
    if (nextLocale === locale) return;
    const current = usePreferences.getState();
    const nextPrefs = {
      locale: nextLocale,
      theme: current.theme,
      weightUnit: current.weightUnit,
      effort: current.effort,
      hapticsEnabled: current.hapticsEnabled,
    };
    usePreferences.setState({ locale: nextLocale });
    void settings.save(nextPrefs).catch(() => {});
  };

  const selectTheme = (nextTheme: 'light' | 'dark') => {
    const active = dark ? 'dark' : 'light';
    if (active === nextTheme && usePreferences.getState().theme === nextTheme) {
      return;
    }
    const current = usePreferences.getState();
    const nextPrefs = {
      locale: current.locale,
      theme: nextTheme,
      weightUnit: current.weightUnit,
      effort: current.effort,
      hapticsEnabled: current.hapticsEnabled,
    };
    usePreferences.setState({ theme: nextTheme });
    void settings.save(nextPrefs).catch(() => {});
  };

  const chromeBg = dark ? 'rgba(6, 26, 42, 0.65)' : 'rgba(255, 255, 255, 0.78)';
  const chromeBorder = dark
    ? 'rgba(112, 232, 255, 0.24)'
    : 'rgba(0, 104, 158, 0.18)';

  return (
    <View style={[s.root, { backgroundColor: c.background }]}>
      <StatusBar style={dark ? 'light' : 'dark'} />

      {/* Full-bleed theme-aware Cime alpine lake backdrop */}
      <View
        pointerEvents="none"
        style={[s.heroBackdrop, { height: backdropHeight }]}
      >
        <BrandPhoto scene="lake" width="100%" style={s.heroPhoto} />
        <View style={StyleSheet.absoluteFill}>
          <SvgXml
            xml={dark ? darkHeroScrimXml : lightHeroScrimXml}
            width="100%"
            height="100%"
            accessible={false}
          />
        </View>
      </View>

      <SafeAreaView style={s.safe}>
        <ScrollView
          contentContainerStyle={[
            s.page,
            compact && { gap: 14, paddingHorizontal: 18 },
          ]}
          bounces={false}
          showsVerticalScrollIndicator={false}
        >
          <View style={s.topRow}>
            <BrandWordmark />
            <View
              testID="welcome-locale-switcher"
              style={[
                s.localeSwitcher,
                { backgroundColor: chromeBg, borderColor: chromeBorder },
              ]}
            >
              {(['fr', 'en'] as const).map((loc) => {
                const selected = locale === loc;
                return (
                  <Pressable
                    key={loc}
                    testID={`welcome-locale-${loc}`}
                    accessibilityRole="button"
                    accessibilityLabel={loc === 'fr' ? 'Français' : 'English'}
                    accessibilityState={{ selected, disabled: false }}
                    onPress={() => selectLocale(loc)}
                    style={({ pressed }) => [
                      s.localeButton,
                      {
                        backgroundColor: selected ? c.accent : 'transparent',
                        opacity: pressed ? 0.72 : 1,
                      },
                    ]}
                  >
                    <AppText
                      style={{
                        fontSize: 12,
                        fontWeight: selected ? '800' : '600',
                        letterSpacing: 0.4,
                        color: selected ? c.accentText : c.text,
                      }}
                    >
                      {loc.toUpperCase()}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={{ flex: 1, minHeight: compact ? 24 : 78 }} />

          <View style={[s.heroCopy, compact && { gap: 10 }]}>
            <View
              style={[
                s.eyebrowPill,
                {
                  backgroundColor: dark
                    ? 'rgba(18, 73, 94, 0.74)'
                    : 'rgba(255, 255, 255, 0.84)',
                  borderColor: dark
                    ? 'rgba(112, 232, 255, 0.28)'
                    : 'rgba(0, 104, 158, 0.22)',
                },
              ]}
            >
              <View style={[s.eyebrowDot, { backgroundColor: c.accent }]} />
              <AppText style={[s.eyebrowText, { color: c.accent }]}>
                {locale === 'fr'
                  ? 'FORCE · COURSE · NUTRITION'
                  : 'STRENGTH · RUN · NUTRITION'}
              </AppText>
            </View>

            <AppText
              accessibilityRole="header"
              testID="welcome-screen"
              style={{
                fontSize: compact ? 36 : 44,
                lineHeight: compact ? 40 : 48,
                letterSpacing: compact ? -1.4 : -2.0,
                fontWeight: '800',
                color: c.text,
              }}
            >
              {title}
              {'\n'}
              <AppText style={{ color: c.accent, fontWeight: '800' }}>
                {highlight}
              </AppText>
            </AppText>

            <AppText
              style={{
                fontSize: compact ? 15 : 17,
                lineHeight: compact ? 21 : 24,
                color: c.muted,
                maxWidth: 360,
              }}
            >
              {tMineral(locale, 'mineral.welcome.subtitle')}
            </AppText>

            {!compact && (
              <View style={s.pillarsRow}>
                {pillars.map(({ icon, label }) => (
                  <View
                    key={label}
                    style={[
                      s.pillarChip,
                      {
                        backgroundColor: dark
                          ? 'rgba(13, 41, 60, 0.78)'
                          : 'rgba(255, 255, 255, 0.82)',
                        borderColor: dark
                          ? 'rgba(40, 83, 102, 0.85)'
                          : c.border,
                      },
                    ]}
                  >
                    <Icon name={icon} size={13} color={c.accent} />
                    <AppText style={[s.pillarText, { color: c.text }]}>
                      {label}
                    </AppText>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Givre / Minuit quick appearance choice directly on first screen */}
          <View
            testID="welcome-theme-switcher"
            accessibilityRole="radiogroup"
            accessibilityLabel={t('theme')}
            style={[
              s.themeRow,
              { backgroundColor: chromeBg, borderColor: chromeBorder },
            ]}
          >
            {(
              [
                {
                  key: 'light' as const,
                  label: t('light'),
                  icon: 'sun' as const,
                },
                {
                  key: 'dark' as const,
                  label: t('dark'),
                  icon: 'moon' as const,
                },
              ] as const
            ).map((option) => {
              const selected = (dark ? 'dark' : 'light') === option.key;
              return (
                <Pressable
                  key={option.key}
                  testID={`welcome-theme-${option.key}`}
                  accessibilityRole="radio"
                  accessibilityLabel={option.label}
                  accessibilityState={{ selected, disabled: false }}
                  onPress={() => selectTheme(option.key)}
                  style={({ pressed }) => [
                    s.themeOption,
                    selected && {
                      backgroundColor: c.accent,
                    },
                    { opacity: pressed ? 0.75 : 1 },
                  ]}
                >
                  <Icon
                    name={option.icon}
                    size={15}
                    color={selected ? c.accentText : c.muted}
                  />
                  <AppText
                    style={[
                      s.themeLabel,
                      { color: selected ? c.accentText : c.text },
                    ]}
                  >
                    {option.label}
                  </AppText>
                </Pressable>
              );
            })}
          </View>

          <View style={s.actions}>
            {(['register', 'login'] as const).map((mode) => {
              const primary = mode === 'register';
              return (
                <Pressable
                  key={mode}
                  testID={'welcome-' + mode}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: false }}
                  onPress={() =>
                    router.push({
                      pathname: '/account/[mode]',
                      params: { mode },
                    })
                  }
                  style={({ pressed }) => [
                    s.action,
                    compact && { minHeight: 50 },
                    primary
                      ? {
                          backgroundColor: c.primary,
                          borderColor: c.primary,
                          boxShadow: dark
                            ? '0 10px 26px rgba(112, 232, 255, 0.22)'
                            : '0 10px 24px rgba(0, 104, 158, 0.24)',
                        }
                      : {
                          backgroundColor: dark
                            ? 'rgba(13, 41, 60, 0.88)'
                            : 'rgba(255, 255, 255, 0.92)',
                          borderColor: c.edge,
                        },
                    { opacity: pressed ? 0.8 : 1 },
                  ]}
                >
                  <AppText
                    style={{
                      fontSize: 16,
                      fontWeight: primary ? '800' : '700',
                      letterSpacing: -0.25,
                      color: primary ? c.onPrimary : c.text,
                    }}
                  >
                    {tMineral(
                      locale,
                      primary
                        ? 'mineral.welcome.createAccount'
                        : 'mineral.welcome.signIn',
                    )}
                  </AppText>
                  {primary && (
                    <View
                      style={[
                        s.arrowDisc,
                        {
                          backgroundColor: dark
                            ? 'rgba(6, 26, 42, 0.14)'
                            : 'rgba(255, 255, 255, 0.22)',
                        },
                      ]}
                    >
                      <Icon name="arrow-right" color={c.onPrimary} size={17} />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
  },
  heroBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  heroPhoto: {
    width: '100%',
    height: '100%',
    aspectRatio: undefined,
    borderRadius: 0,
  },
  safe: {
    flex: 1,
  },
  page: {
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 16,
    gap: 16,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  localeSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    padding: 3,
    gap: 2,
  },
  localeButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  heroCopy: {
    gap: 12,
  },
  eyebrowPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  eyebrowDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  pillarsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  pillarChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
  },
  pillarText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  themeRow: {
    flexDirection: 'row',
    borderRadius: radius.pill,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  themeOption: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 12,
  },
  themeLabel: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  actions: {
    gap: 10,
  },
  action: {
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: 56,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  arrowDisc: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
