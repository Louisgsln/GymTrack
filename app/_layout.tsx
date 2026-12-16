import '../src/features/running/runLocation';
import { useCallback, useEffect, useState } from 'react';
import { Appearance, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { LaunchOverlay } from '../src/features/launch/LaunchOverlay';
import { CompanionSync } from '../src/features/platform/CompanionSync';
import { StepAutoSync } from '../src/features/integrations/GarminAutoSync';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useServices } from '../src/providers/AppProvider';
import { useTheme } from '../src/theme/useTheme';
import { useTranslation } from '../src/i18n/useTranslation';
import { palettes } from '../src/theme/colors';
import { fontAssets } from '../src/theme/fontAssets';
import { fontFace } from '../src/theme/typography';
import { usePreferences } from '../src/store/preferences';
import { setSystemColorSchemeResolver } from '../src/services/personalization';
void SplashScreen.preventAutoHideAsync().catch(() => {});
setSystemColorSchemeResolver(() => {
  const scheme = Appearance?.getColorScheme?.();
  return scheme === 'dark' ? 'dark' : scheme === 'light' ? 'light' : null;
});
export function canAccessAccountRoutes(
  entryStage: 'welcome' | 'onboarding' | 'ready',
  hasSession: boolean,
): boolean {
  return entryStage === 'welcome' || (entryStage === 'ready' && !hasSession);
}

function Navigation() {
  const { authSync, entryStage, garmin, phoneSteps } = useServices();
  const hasSession = Boolean(authSync.auth.getState().session);
  const c = useTheme(),
    t = useTranslation();
  const preference = usePreferences((state) => state.theme);
  const statusBarStyle = c === palettes.dark ? 'light' : 'dark';
  useEffect(() => {
    Appearance.setColorScheme(preference === 'system' ? 'auto' : preference);
  }, [preference]);
  return (
    <>
      <StatusBar style={statusBarStyle} />
      {entryStage === 'ready' && <CompanionSync />}
      {entryStage === 'ready' && garmin && <StepAutoSync service={garmin} />}
      {entryStage === 'ready' && phoneSteps?.platform.bridge && (
        <StepAutoSync service={phoneSteps} />
      )}
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: c.background },
          headerStyle: { backgroundColor: c.background },
          headerShadowVisible: false,
          headerTintColor: c.accent,
          headerTitleStyle: { fontFamily: fontFace(600), color: c.text },
        }}
      >
        <Stack.Protected guard={entryStage === 'welcome'}>
          <Stack.Screen
            name="welcome"
            options={{ headerShown: false, gestureEnabled: false }}
          />
        </Stack.Protected>
        <Stack.Protected guard={canAccessAccountRoutes(entryStage, hasSession)}>
          <Stack.Screen
            name="account/[mode]"
            options={{ headerShown: false }}
          />
        </Stack.Protected>
        <Stack.Protected guard={entryStage === 'onboarding'}>
          <Stack.Screen
            name="onboarding"
            options={{ headerShown: false, gestureEnabled: false }}
          />
        </Stack.Protected>
        <Stack.Protected guard={entryStage === 'ready'}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="preferences" options={{ headerShown: false }} />
          <Stack.Screen name="plan" options={{ headerShown: false }} />
          <Stack.Screen name="plan/programs" options={{ headerShown: false }} />
          <Stack.Screen
            name="running"
            options={{ headerShown: false, gestureEnabled: false }}
          />
          <Stack.Screen
            name="meal-plan"
            options={{ title: t('planTabMealPlan') }}
          />
          <Stack.Screen name="history" options={{ headerShown: false }} />
          <Stack.Screen
            name="notifications"
            options={{ title: t('todayNotificationsBadge') }}
          />
        </Stack.Protected>
      </Stack>
    </>
  );
}
export default function RootLayout() {
  const [loaded, error] = useFonts(fontAssets);
  const [appReady, setAppReady] = useState(false);
  const [launchReady, setLaunchReady] = useState(false);
  const c = useTheme();
  const fontsReady = loaded || Boolean(error);
  const ready = fontsReady && appReady;
  const canReveal = launchReady || ready;
  const handleAppReady = useCallback(() => {
    setAppReady(true);
  }, []);
  useEffect(() => {
    if (canReveal) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [canReveal]);
  return (
    <SafeAreaProvider style={{ backgroundColor: c.background }}>
      <AppProvider onReady={handleAppReady}>
        {fontsReady ? (
          <Navigation />
        ) : (
          <View style={{ flex: 1, backgroundColor: c.background }} />
        )}
      </AppProvider>
      <LaunchOverlay ready={ready} onLayout={() => setLaunchReady(true)} />
    </SafeAreaProvider>
  );
}
