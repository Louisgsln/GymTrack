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
import { AppText } from '../src/components/AppText';
import { Icon } from '../src/components/Icon';
import { useServices } from '../src/providers/AppProvider';
import { usePreferences } from '../src/store/preferences';
import { tMineral } from '../src/i18n/mineralCopy';
import { useTranslation } from '../src/i18n/useTranslation';
import { radius } from '../src/theme/radius';
import { ThemeOverride, useTheme } from '../src/theme/useTheme';
import { BrandWordmark } from '../src/components/WorkoutHero';
import { BrandPhoto } from '../src/components/BrandArt';

export default function Welcome() {
  return (
    <ThemeOverride mode="dark">
      <WelcomeContent />
    </ThemeOverride>
  );
}

function WelcomeContent() {
  const c = useTheme(),
    t = useTranslation(),
    locale = usePreferences((s) => s.locale),
    { settings } = useServices();
  const { height, width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const usableHeight = height - insets.top - insets.bottom;
  const compact = width < 360 || usableHeight < 680 || fontScale > 1.25;
  const photoHeight = Math.min(
    380,
    Math.max(130, usableHeight * (compact ? 0.26 : 0.36)),
  );
  const [title, highlight] = tMineral(locale, 'mineral.welcome.title').split(
    '\n',
  );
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
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={[
          s.page,
          compact && { gap: 12, paddingHorizontal: 18 },
        ]}
        bounces={false}
      >
        <View style={s.topRow}>
          <BrandWordmark />
          <View
            testID="welcome-locale-switcher"
            style={[
              s.localeSwitcher,
              { backgroundColor: c.surface, borderColor: c.border },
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
                      fontSize: 13,
                      fontWeight: selected ? '700' : '600',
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
        <BrandPhoto
          scene="lake"
          width="100%"
          style={{
            height: photoHeight,
            aspectRatio: undefined,
            borderRadius: radius.lg,
          }}
        />
        <View style={{ gap: compact ? 6 : 10 }}>
          <AppText
            accessibilityRole="header"
            testID="welcome-screen"
            style={{
              fontSize: compact ? 34 : 40,
              lineHeight: compact ? 39 : 46,
              letterSpacing: compact ? -1.2 : -1.8,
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
              lineHeight: compact ? 20 : 24,
              color: c.muted,
            }}
          >
            {tMineral(locale, 'mineral.welcome.subtitle')}
          </AppText>
        </View>
        <View style={{ gap: 10, marginTop: 'auto' }}>
          {(['register', 'login'] as const).map((mode) => {
            const primary = mode === 'register';
            return (
              <Pressable
                key={mode}
                testID={'welcome-' + mode}
                accessibilityRole="button"
                accessibilityState={{ disabled: false }}
                onPress={() =>
                  router.push({ pathname: '/account/[mode]', params: { mode } })
                }
                style={({ pressed }) => [
                  s.action,
                  compact && { minHeight: 48 },
                  {
                    backgroundColor: primary ? c.primary : c.surface,
                    borderColor: primary ? c.primary : c.border,
                    opacity: pressed ? 0.75 : 1,
                  },
                ]}
              >
                <AppText
                  style={{
                    fontSize: 16,
                    fontWeight: '700',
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
                  <Icon name="arrow-right" color={c.onPrimary} size={20} />
                )}
              </Pressable>
            );
          })}
          <Pressable
            testID="welcome-device-mode"
            accessibilityRole="button"
            accessibilityLabel={t('continueOnDevice')}
            accessibilityState={{ disabled: false }}
            onPress={() =>
              router.push({
                pathname: '/account/[mode]',
                params: { mode: 'register', storage: 'device' },
              })
            }
            style={({ pressed }) => [
              s.deviceAction,
              { opacity: pressed ? 0.65 : 1 },
            ]}
          >
            <Icon name="layers" color={c.muted} size={15} />
            <AppText style={[s.deviceActionText, { color: c.muted }]}>
              {t('continueOnDevice')}
            </AppText>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
const s = StyleSheet.create({
  page: {
    width: '100%',
    maxWidth: 620,
    alignSelf: 'center',
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingTop: 12,
    paddingBottom: 18,
    gap: 20,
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
    borderRadius: radius.sm,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  localeButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  action: {
    borderRadius: radius.md,
    borderWidth: 1,
    minHeight: 54,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  deviceAction: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  deviceActionText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
