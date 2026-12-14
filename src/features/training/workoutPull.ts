import type { ReactNode } from 'react';

export type WorkoutPageProps = {
  children: ReactNode;
  toolbar: ReactNode;
  footer: ReactNode;
  onMinimize(): void;
};

// Decide when the finger lands. Scrolling back to the top must not also close the page.
export function canPullWorkout(
  scrollY: number,
  touchY: number,
  toolbarBottom: number,
) {
  'worklet';
  return scrollY <= 1 || touchY <= toolbarBottom;
}

export function shouldMinimizeWorkout({
  translationX,
  translationY,
  velocityY,
  canceled,
}: {
  translationX: number;
  translationY: number;
  velocityY: number;
  canceled: boolean;
}) {
  'worklet';
  return (
    !canceled &&
    velocityY >= -500 &&
    translationY > Math.abs(translationX) * 1.25 &&
    (translationY >= 80 || (translationY >= 28 && velocityY >= 700))
  );
}
