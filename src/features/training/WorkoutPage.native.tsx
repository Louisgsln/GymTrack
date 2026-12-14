import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  GestureStateManager,
  useNativeGesture,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { styles } from '../../components/ui';
import { useTheme } from '../../theme/useTheme';
import {
  canPullWorkout,
  shouldMinimizeWorkout,
  type WorkoutPageProps,
} from './workoutPull';

export function WorkoutPage({
  children,
  toolbar,
  footer,
  onMinimize,
}: WorkoutPageProps) {
  const c = useTheme();
  const scrollY = useSharedValue(0);
  const toolbarHeight = useSharedValue(0);
  const offset = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((event) => {
    scrollY.set(event.contentOffset.y);
  });
  // The train tab stays mounted behind the dashboard.
  useFocusEffect(
    useCallback(
      () => () => {
        offset.set(0);
      },
      [offset],
    ),
  );
  const pull = usePanGesture({
    maxPointers: 1,
    activeOffsetY: 10,
    failOffsetX: [-14, 14],
    failOffsetY: -7,
    onBegin: (event) => {
      'worklet';
      if (!canPullWorkout(scrollY.get(), event.y, toolbarHeight.get())) {
        GestureStateManager.fail(event.handlerTag);
      }
    },
    onUpdate: (event) => {
      'worklet';
      const dy = Math.max(0, event.translationY);
      offset.set(Math.min(dy, 100) + Math.max(0, dy - 100) * 0.35);
    },
    onDeactivate: (event) => {
      'worklet';
      if (shouldMinimizeWorkout(event)) {
        scheduleOnRN(onMinimize);
      } else {
        offset.set(
          withSpring(0, {
            damping: 24,
            stiffness: 280,
            overshootClamping: true,
          }),
        );
      }
    },
  });
  const scroll = useNativeGesture({ requireToFail: pull });
  const slide = useAnimatedStyle(() => ({
    transform: [{ translateY: offset.get() }],
    borderTopLeftRadius: Math.min(26, offset.get()),
    borderTopRightRadius: Math.min(26, offset.get()),
  }));
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.soft }}>
      <Animated.View style={[s.page, slide]}>
        <SafeAreaView
          edges={['top', 'left', 'right']}
          style={{ flex: 1, backgroundColor: c.background }}
        >
          <GestureDetector gesture={pull}>
            <View style={{ flex: 1 }}>
              <View
                testID="workout-pull"
                onLayout={(e) => toolbarHeight.set(e.nativeEvent.layout.height)}
              >
                {toolbar}
              </View>
              <GestureDetector gesture={scroll}>
                <Animated.ScrollView
                  automaticallyAdjustKeyboardInsets
                  keyboardShouldPersistTaps="handled"
                  bounces={false}
                  overScrollMode="never"
                  onScroll={onScroll}
                  scrollEventThrottle={16}
                  contentContainerStyle={styles.page}
                >
                  {children}
                </Animated.ScrollView>
              </GestureDetector>
            </View>
          </GestureDetector>
          {footer}
        </SafeAreaView>
      </Animated.View>
    </GestureHandlerRootView>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, overflow: 'hidden' },
});
