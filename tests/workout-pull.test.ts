import { expect, it } from 'vitest';
import {
  canPullWorkout,
  shouldMinimizeWorkout,
} from '../src/features/training/workoutPull';

it('allows pulling from the top of the list or from the toolbar while scrolled', () => {
  expect(canPullWorkout(0, 320, 100)).toBe(true);
  expect(canPullWorkout(160, 60, 100)).toBe(true);
  expect(canPullWorkout(160, 320, 100)).toBe(false);
});

const pull = {
  translationX: 12,
  translationY: 110,
  velocityY: 40,
  canceled: false,
};

it('minimizes after a long pull or a shorter downward flick', () => {
  expect(shouldMinimizeWorkout(pull)).toBe(true);
  expect(
    shouldMinimizeWorkout({ ...pull, translationY: 45, velocityY: 900 }),
  ).toBe(true);
});

it.each([
  { translationY: 45 },
  { translationY: 12, velocityY: 900 },
  { translationX: -100 },
  { translationY: -120 },
  { velocityY: -800 },
  { canceled: true },
])('keeps the workout open for an incomplete or canceled pull %o', (change) => {
  expect(shouldMinimizeWorkout({ ...pull, ...change })).toBe(false);
});
