import { useEffect } from 'react';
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
void SplashScreen.preventAutoHideAsync().catch(() => {});
function Navigation() {
  const c = useTheme(),
    t = useTranslation();
  return (
    <>
      <StatusBar style={c === palettes.dark ? 'light' : 'dark'} />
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
        <Stack.Screen name="plan" options={{ title: t('routines') }} />
        <Stack.Screen
          name="meal-plan"
          options={{ title: t('planTabMealPlan') }}
        />
        <Stack.Screen name="history" options={{ title: t('history') }} />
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
  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync().catch(() => {});
  }, [loaded, error]);
  if (!loaded && !error) return null;
  return (
    <SafeAreaProvider>
      <AppProvider>
        <CompanionSync />
        <Navigation />
      </AppProvider>
    </SafeAreaProvider>
  );
}
