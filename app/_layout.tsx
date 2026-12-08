import { useCallback, useEffect, useState } from 'react';
import { Appearance } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import { CompanionSync } from '../src/features/platform/CompanionSync';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from '../src/providers/AppProvider';
import { useTheme } from '../src/theme/useTheme';
import { useTranslation } from '../src/i18n/useTranslation';
import { palettes } from '../src/theme/colors';
import { fontAssets } from '../src/theme/fontAssets';
import { fontFace } from '../src/theme/typography';
import { usePreferences } from '../src/store/preferences';
void SplashScreen.preventAutoHideAsync().catch(() => {});
function Navigation() {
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
      <Stack
        screenOptions={{
          contentStyle: { backgroundColor: c.background },
          headerStyle: { backgroundColor: c.background },
          headerShadowVisible: false,
          headerTintColor: c.accent,
          headerTitleStyle: { fontFamily: fontFace(600), color: c.text },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="welcome"
          options={{ headerShown: false, gestureEnabled: false }}
        />
        <Stack.Screen name="account/[mode]" options={{ headerShown: false }} />
        <Stack.Screen name="preferences" options={{ headerShown: false }} />
        <Stack.Screen name="plan" options={{ title: '' }} />
        <Stack.Screen
          name="meal-plan"
          options={{ title: t('planTabMealPlan') }}
        />
        <Stack.Screen name="history" options={{ title: '' }} />
        <Stack.Screen
          name="notifications"
          options={{ title: t('todayNotificationsBadge') }}
        />
      </Stack>
    </>
  );
}
export default function RootLayout() {
  const [loaded, error] = useFonts(fontAssets);
  const [appReady, setAppReady] = useState(false);
  const fontsReady = loaded || Boolean(error);
  const handleAppReady = useCallback(() => {
    setAppReady(true);
  }, []);
  useEffect(() => {
    if (fontsReady && appReady) {
      void SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsReady, appReady]);
  if (!fontsReady) return null;
  return (
    <SafeAreaProvider>
      <AppProvider onReady={handleAppReady}>
        <CompanionSync />
        <Navigation />
      </AppProvider>
    </SafeAreaProvider>
  );
}
