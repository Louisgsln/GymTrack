import { router, Tabs, usePathname } from 'expo-router';
import type { BottomTabNavigationOptions } from 'expo-router/js-tabs';
import { StatusBar } from 'expo-status-bar';
import { memo, useEffect, useMemo, useState } from 'react';
import * as RN from 'react-native';
import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../../src/components/AppText';
import { Icon } from '../../src/components/Icon';
import { PageBottomInsetContext } from '../../src/components/ui';
import {
  DockBackground,
  DockButton,
  dockLayout,
  tabTransitionMs,
} from '../../src/components/NavigationDock';
import {
  formatWorkoutTime,
  remainingSeconds,
} from '../../src/features/training/calculations';
import { useTraining } from '../../src/hooks/useTraining';
import { tMineral } from '../../src/i18n/mineralCopy';
import { useTranslation } from '../../src/i18n/useTranslation';
import { useServices } from '../../src/providers/AppProvider';
import {
  usePreferences,
  useTrainingInterest,
} from '../../src/store/preferences';
import { fontFace } from '../../src/theme/typography';
import { useTheme } from '../../src/theme/useTheme';
import { radius } from '../../src/theme/radius';

const tabs = [
  ['index', 'today', 'house'],
  ['diary', 'diaryNav', 'book-open'],
  ['train', 'train', 'dumbbell'],
  ['progress', 'progressNav', 'chart-no-axes-column-increasing'],
  ['profile', 'profileModeSettings', 'circle-user-round'],
] as const;

// Expo drives both scenes natively. Keep the offset small even across distant tabs.
const tabTransition: BottomTabNavigationOptions = {
  animation: 'shift',
  transitionSpec: {
    animation: 'timing',
    config: {
      duration: tabTransitionMs,
      easing: RN.Easing.out(RN.Easing.cubic),
    },
  },
  sceneStyleInterpolator: ({ current: { progress } }) => ({
    sceneStyle: {
      opacity: progress.interpolate({
        inputRange: [-1, 0, 1],
        outputRange: [0, 1, 0],
      }),
      transform: [
        {
          translateX: progress.interpolate({
            inputRange: [-1, 1],
            outputRange: [-14, 14],
          }),
        },
      ],
    },
  }),
};

export function isCompactTabBar(width: number, fontScale = 1): boolean {
  return width / Math.max(1, fontScale) <= 390;
}

export function isOnTrainTab(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === '/train' || pathname.startsWith('/train/');
}

const FloatingWorkoutClock = memo(function FloatingWorkoutClock({
  startedAt,
  restEndsAt,
  restLabel,
  color,
}: {
  startedAt?: string;
  restEndsAt?: string | null;
  restLabel: string;
  color: string;
}) {
  const startMs = startedAt ? Date.parse(startedAt) : Number.NaN;
  const hasStart = Number.isFinite(startMs);
  const restEndMs = restEndsAt ? Date.parse(restEndsAt) : Number.NaN;
  const hasRest = Number.isFinite(restEndMs);
  const shouldTick = hasStart || hasRest;
  const [nowMs, setNowMs] = useState(Date.now);

  useEffect(() => {
    if (!shouldTick) return;
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    const appState =
      'AppState' in RN &&
      RN.AppState &&
      typeof RN.AppState.addEventListener === 'function'
        ? RN.AppState
        : null;
    const subscription = appState
      ? appState.addEventListener('change', (state) => {
          if (state === 'active') setNowMs(Date.now());
        })
      : null;
    return () => {
      clearInterval(id);
      subscription?.remove();
    };
  }, [shouldTick]);

  if (!shouldTick) return null;

  const elapsed = hasStart
    ? formatWorkoutTime(Math.max(0, Math.floor((nowMs - startMs) / 1000)))
    : null;
  const restSec =
    hasRest && restEndsAt
      ? remainingSeconds(restEndsAt, new Date(nowMs).toISOString())
      : 0;
  const restText =
    restSec > 0 ? `${restLabel} ${formatWorkoutTime(restSec)}` : null;

  if (!elapsed && !restText) return null;

  return (
    <View style={styles.clockCluster}>
      {elapsed ? (
        <AppText
          testID="floating-banner-elapsed"
          numberOfLines={1}
          style={[
            styles.clockText,
            { color, fontFamily: fontFace('700', true) },
          ]}
        >
          {elapsed}
        </AppText>
      ) : null}
      {restText ? (
        <View testID="floating-banner-rest" style={styles.restPill}>
          <AppText
            numberOfLines={1}
            style={[
              styles.restPillText,
              { color, fontFamily: fontFace('700', true) },
            ]}
          >
            {restText}
          </AppText>
        </View>
      ) : null}
    </View>
  );
});

export function ActiveWorkoutFloatingBanner({
  workoutTitle,
  startedAt,
  restEndsAt,
  locale,
  bottomOffset,
  onHeightChange,
  onPress,
}: {
  workoutTitle: string;
  startedAt?: string;
  restEndsAt?: string | null;
  locale: 'fr' | 'en';
  bottomOffset: number;
  onHeightChange: (height: number) => void;
  onPress: () => void;
}) {
  const c = useTheme();
  const cta = tMineral(locale, 'mineral.tabs.continueWorkout');
  const restLabel = locale === 'fr' ? 'Repos' : 'Rest';
  return (
    <View
      pointerEvents="box-none"
      onLayout={({ nativeEvent }) => onHeightChange(nativeEvent.layout.height)}
      style={[styles.bannerWrap, { bottom: bottomOffset }]}
    >
      <Pressable
        testID="active-workout-floating-banner"
        accessibilityRole="button"
        accessibilityLabel={`${cta} — ${workoutTitle}`}
        onPress={onPress}
        style={({ pressed }) => [
          styles.banner,
          {
            backgroundColor: c.accent,
            borderColor: c.accent,
            opacity: pressed ? 0.82 : 1,
          },
        ]}
      >
        <Icon name="dumbbell" color={c.accentText} size={18} />
        <View style={styles.bannerCopy}>
          <AppText
            numberOfLines={1}
            style={[styles.bannerTitle, { color: c.accentText }]}
          >
            {cta}
          </AppText>
          {workoutTitle ? (
            <AppText
              numberOfLines={1}
              style={[styles.bannerSubtitle, { color: c.accentText }]}
            >
              {workoutTitle}
            </AppText>
          ) : null}
        </View>
        <FloatingWorkoutClock
          startedAt={startedAt}
          restEndsAt={restEndsAt}
          restLabel={restLabel}
          color={c.accentText}
        />
        <Icon name="arrow-right" color={c.accentText} size={18} />
      </Pressable>
    </View>
  );
}

// A change of pathname or workout data should not restart an in-flight transition.
const PageTabs = memo(function PageTabs({
  sessionOpen,
  dock,
  compact,
}: {
  sessionOpen: boolean;
  dock: ReturnType<typeof dockLayout>;
  compact: boolean;
}) {
  const c = useTheme();
  const reducedMotion = useReducedMotion();
  const t = useTranslation();
  const locale = usePreferences((s) => s.locale);
  const interest = useTrainingInterest();
  const runningOnly = interest === 'running';
  const trainTitle = runningOnly
    ? locale === 'fr'
      ? 'Course'
      : 'Run'
    : t('train');
  const { authSync } = useServices();
  return (
    <Tabs
      key={authSync.ownerId}
      backBehavior="history"
      screenOptions={{
        ...(reducedMotion ? { animation: 'none' } : tabTransition),
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarBackground: () => <DockBackground />,
        tabBarShowLabel: false,
        tabBarItemStyle: { flex: 0 },
        tabBarStyle: {
          ...dock.bar,
          position: 'absolute',
          display: sessionOpen ? 'none' : 'flex',
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
          shadowOpacity: 0,
        },
        sceneStyle: { backgroundColor: c.background },
      }}
    >
      {tabs.map(([name, key, icon]) => {
        const title = name === 'train' ? trainTitle : t(key);
        const label = compact && name === 'index' ? t('homeShort') : title;
        return (
          <Tabs.Screen
            key={name}
            name={name}
            options={{
              title,
              tabBarLabel: label,
              tabBarAccessibilityLabel: title,
              tabBarButtonTestID: 'tab-' + name,
              tabBarButton: (button) => (
                <DockButton
                  button={button}
                  label={label}
                  layout={dock}
                  icon={
                    name === 'train'
                      ? runningOnly
                        ? 'runner'
                        : interest === 'both'
                          ? 'calendar-days'
                          : icon
                      : icon
                  }
                />
              ),
            }}
          />
        );
      })}
    </Tabs>
  );
});

export default function TabNavigation() {
  const c = useTheme();
  const locale = usePreferences((s) => s.locale);
  const { data: trainingData } = useTraining();
  const pathname = usePathname();
  const { left, right, bottom } = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const compact = isCompactTabBar(width, fontScale);
  const sideInset = Math.max(left, right);
  const dock = useMemo(
    () => dockLayout(width, bottom, tabs.length, compact, sideInset),
    [width, bottom, compact, sideInset],
  );
  const [bannerHeight, setBannerHeight] = useState(0);
  const activeWorkout = trainingData?.active ?? null;
  const sessionOpen = Boolean(activeWorkout && isOnTrainTab(pathname));
  const showResumeBanner = Boolean(activeWorkout && !sessionOpen);

  return (
    <View style={[styles.root, { backgroundColor: c.background }]}>
      {sessionOpen && <StatusBar style="light" />}
      <PageBottomInsetContext.Provider
        value={
          sessionOpen
            ? 0
            : dock.bar.height + (showResumeBanner ? bannerHeight : 0)
        }
      >
        <PageTabs sessionOpen={sessionOpen} compact={compact} dock={dock} />
      </PageBottomInsetContext.Provider>
      {showResumeBanner && activeWorkout ? (
        <ActiveWorkoutFloatingBanner
          workoutTitle={activeWorkout.title}
          startedAt={activeWorkout.startedAt}
          restEndsAt={activeWorkout.restEndsAt}
          locale={locale}
          bottomOffset={dock.bar.height}
          onHeightChange={setBannerHeight}
          onPress={() => router.push('/train')}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  bannerWrap: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
  },
  banner: {
    width: '100%',
    maxWidth: 620,
    minHeight: 48,
    borderRadius: radius.lg,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bannerCopy: {
    flex: 1,
    minWidth: 0,
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  bannerSubtitle: {
    fontSize: 12,
    opacity: 0.88,
  },
  clockCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  clockText: {
    fontSize: 12,
    fontWeight: '700',
  },
  restPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  restPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
