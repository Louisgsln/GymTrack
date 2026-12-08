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
import { useTheme } from '../src/theme/useTheme';
import { TrainingPhoto } from '../src/components/WorkoutHero';

export default function Welcome() {
  const c = useTheme(),
    fr = usePreferences((s) => s.locale) === 'fr',
    { authSync } = useServices(),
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
            {fr ? 'Votre carnet\nde sport.' : 'Your training\njournal.'}
          </AppText>
          <AppText
            style={{
              fontSize: compact ? 15 : 16,
              lineHeight: compact ? 20 : 23,
              color: c.muted,
            }}
          >
            {fr
              ? 'Séances, repas et progrès au même endroit.'
              : 'Workouts, meals and progress in one place.'}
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
                onPress={() =>
                  router.push({ pathname: '/account/[mode]', params: { mode } })
                }
                style={({ pressed }) => [
                  s.action,
                  compact && { minHeight: 48 },
                  {
                    backgroundColor: primary ? c.accent : c.surface,
                    borderColor: primary ? c.accent : c.border,
                    opacity: pressed ? 0.75 : 1,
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
                  {primary
                    ? fr
                      ? 'Créer mon compte'
                      : 'Create an account'
                    : fr
                      ? 'Me connecter'
                      : 'Sign in'}
                </AppText>
                {primary && (
                  <Icon name="arrow-right" color={c.accentText} size={18} />
                )}
              </Pressable>
            );
          })}
          <Pressable
            accessibilityRole="button"
            testID="welcome-guest"
            disabled={busy}
            onPress={() => void guest()}
            style={s.link}
          >
            <AppText
              style={{ fontSize: 15, color: c.accent, fontWeight: '600' }}
            >
              {fr ? 'Continuer sans compte' : 'Continue without an account'}
            </AppText>
          </Pressable>
          {error && (
            <AppText accessibilityRole="alert" style={{ color: c.danger }}>
              {fr ? 'Réessayez pour continuer.' : 'Try again to continue.'}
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
  brand: { flexDirection: 'row', gap: 9, alignItems: 'center' },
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
