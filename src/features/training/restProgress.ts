import type { CircleProps } from 'react-native-svg';

export type RestInterval = { startMs: number; endMs: number };
export type RestArcProps = {
  arc: CircleProps;
  interval: RestInterval;
  length: number;
};

// Use the original deadline, even after skipped frames or time in the background.
export function restFraction({ startMs, endMs }: RestInterval, nowMs: number) {
  'worklet';
  return Math.max(
    0,
    Math.min(1, (endMs - nowMs) / Math.max(1, endMs - startMs)),
  );
}

export function restArcDrawing(length: number, fraction: number) {
  'worklet';
  return {
    strokeDashoffset: length * (1 - fraction),
    opacity: fraction > 0 ? 1 : 0,
  };
}
