import { useCallback } from 'react';
import Animated, {
  useAnimatedProps,
  useFrameCallback,
  useSharedValue,
} from 'react-native-reanimated';
import { Circle } from 'react-native-svg';
import {
  restArcDrawing,
  restFraction,
  type RestArcProps,
} from './restProgress';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

// Only the SVG stroke runs at display refresh rate, on the UI thread.
export function RestProgressArc({ arc, interval, length }: RestArcProps) {
  const progress = useSharedValue(() => restFraction(interval, Date.now()));
  useFrameCallback(
    useCallback(() => {
      'worklet';
      progress.set(restFraction(interval, Date.now()));
    }, [interval, progress]),
  );
  const animatedProps = useAnimatedProps(() =>
    restArcDrawing(length, progress.get()),
  );
  return <AnimatedCircle {...arc} animatedProps={animatedProps} />;
}
