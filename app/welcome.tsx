import { router } from 'expo-router';
import { useState } from 'react';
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
import { useAppSession, useServices } from '../src/providers/AppProvider';
import { usePreferences } from '../src/store/preferences';
import { tMineral } from '../src/i18n/mineralCopy';
import { useTheme } from '../src/theme/useTheme';
import { TrainingPhoto } from '../src/components/WorkoutHero';

export default function Welcome() {
  const c = useTheme(),
    locale = usePreferences((s) => s.locale),
    { authSync, settings } = useServices(),
    { enter } = useAppSession();
  const { height, width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const usableHeight = height - insets.top - insets.bottom;
  const compact = width < 360 || usableHeight < 680 || fontScale > 1.25;
  const photoHeight = Math.min(
    405,
    Math.max(96, usableHeight * (compact ? 0.235 : 0.35)),
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const selectLocale = (nextLocale: 'fr' | 'en') => {
    if (busy || nextLocale === locale) return;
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
  const guest = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await enter();
      let onboardingCompleted = false;
      try {
        const profile = await authSync.getUserProfile();
        onboardingCompleted = Boolean(profile?.onboardingCompleted);
      } catch {
        onboardingCompleted = false;
      }
      if (!onboardingCompleted) {
        router.replace({
          pathname: '/preferences',
          params: { section: 'training', firstRun: '1' },
        });
      } else {
        router.replace('/');
      }
    } catch {
      setError(true);
      setBusy(false);
    }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={[
          s.page,
          compact && { gap: 12, paddingHorizontal: 18 },
        ]}
        bounces={false}
      >
        <View style={s.topRow}>
          <View style={s.brand}>
            <View style={[s.mark, { backgroundColor: c.accent }]}>
              <Icon name="activity" color={c.accentText} size={22} />
            </View>
            <AppText
              style={{
                fontWeight: '700',
                fontSize: 24,
                letterSpacing: -1.2,
                color: c.text,
              }}
            >
              GymTrack
            </AppText>
          </View>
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
                  accessibilityState={{ selected, disabled: busy }}
                  disabled={busy}
                  onPress={() => selectLocale(loc)}
                  style={({ pressed }) => [
                    s.localeButton,
                    {
                      backgroundColor: selected ? c.accent : 'transparent',
                      opacity: busy ? 0.45 : pressed ? 0.72 : 1,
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
        <View style={{ borderRadius: 24, overflow: 'hidden' }}>
          <TrainingPhoto height={photoHeight} />
        </View>
        <View style={{ gap: compact ? 6 : 10 }}>
          <AppText
            accessibilityRole="header"
            testID="welcome-screen"
            style={{
              fontSize: compact ? 33 : 43,
              lineHeight: compact ? 36 : 47,
              letterSpacing: compact ? -1.2 : -1.8,
              fontWeight: '700',
              color: c.text,
            }}
          >
            {tMineral(locale, 'mineral.welcome.title')}
          </AppText>
          <AppText
            style={{
              fontSize: compact ? 15 : 16,
              lineHeight: compact ? 20 : 23,
              color: c.muted,
            }}
          >
            {tMineral(locale, 'mineral.welcome.subtitle')}
          </AppText>
        </View>
        <View style={{ gap: 8, marginTop: 'auto' }}>
          {(['register', 'login'] as const).map((mode) => {
            const primary = mode === 'register';
            return (
              <Pressable
                key={mode}
                testID={'welcome-' + mode}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy }}
                disabled={busy}
                onPress={() =>
                  router.push({ pathname: '/account/[mode]', params: { mode } })
                }
                style={({ pressed }) => [
                  s.action,
                  compact && { minHeight: 48 },
                  {
                    backgroundColor: primary ? c.accent : c.surface,
                    borderColor: primary ? c.accent : c.border,
                    opacity: busy ? 0.45 : pressed ? 0.75 : 1,
                  },
                ]}
              >
                <AppText
                  style={{
                    fontSize: 16,
                    fontWeight: '600',
                    color: primary ? c.accentText : c.text,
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
                  <Icon name="arrow-right" color={c.accentText} size={18} />
                )}
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            testID="welcome-guest"
            disabled={busy}
            onPress={() => void guest()}
            style={({ pressed }) => [
              s.link,
              { opacity: busy ? 0.45 : pressed ? 0.65 : 1 },
            ]}
          >
            <AppText
              style={{ fontSize: 15, color: c.accent, fontWeight: '600' }}
            >
              {busy
                ? tMineral(locale, 'mineral.account.waiting')
                : tMineral(locale, 'mineral.welcome.continueGuest')}
            </AppText>
          </Pressable>
          {error && (
            <AppText accessibilityRole="alert" style={{ color: c.danger }}>
              {tMineral(locale, 'mineral.welcome.retryError')}
            </AppText>
          )}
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
    paddingBottom: 8,
    gap: 20,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  brand: { flexDirection: 'row', gap: 9, alignItems: 'center' },
  localeSwitcher: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    padding: 2,
    gap: 2,
  },
  localeButton: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  mark: {
    width: 31,
    height: 31,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  action: {
    borderRadius: 15,
    borderWidth: 1,
    minHeight: 52,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  link: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
