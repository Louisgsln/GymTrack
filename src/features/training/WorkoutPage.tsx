import { useMemo } from 'react';
import * as RN from 'react-native';
import { Page } from '../../components/ui';
import { shouldMinimizeWorkout, type WorkoutPageProps } from './workoutPull';

// On web the browser owns scroll gestures. Keep the toolbar draggable independently.
const dragArea = { width: '100%', touchAction: 'none' } as const;

export function WorkoutPage({
  children,
  toolbar,
  footer,
  onMinimize,
}: WorkoutPageProps) {
  const handlers = useMemo(() => {
    if (!('PanResponder' in RN)) return {};
    return RN.PanResponder.create({
      onMoveShouldSetPanResponderCapture: (
        _,
        { dx, dy, numberActiveTouches },
      ) => numberActiveTouches === 1 && dy > 9 && dy > Math.abs(dx) * 1.25,
      onPanResponderRelease: (_, { dx, dy, vy }) => {
        if (
          shouldMinimizeWorkout({
            translationX: dx,
            translationY: dy,
            velocityY: vy * 1000,
            canceled: false,
          })
        )
          onMinimize();
      },
    }).panHandlers;
  }, [onMinimize]);
  return (
    <Page
      backdrop={
        <RN.View testID="workout-pull" style={dragArea} {...handlers}>
          {toolbar}
        </RN.View>
      }
      footer={footer}
    >
      {children}
    </Page>
  );
}
