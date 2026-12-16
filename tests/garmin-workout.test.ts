import { CrcCalculator, Decoder, Stream } from '@garmin/fitsdk';
import { expect, it } from 'vitest';
import {
  encodeGarminWorkout,
  garminWorkoutName,
} from '../src/features/running/garminWorkout';
import {
  preset,
  type RunPlan,
  type RunTemplate,
} from '../src/features/running/runPlan';

const now = new Date('2026-12-15T08:15:00Z');
const template: RunTemplate = {
  ...preset('easy', 'fr'),
  title: 'Footing',
  id: 'cf1ab199-ad52-4c7f-9f2c-412957697577',
};

function decode(item: RunPlan | RunTemplate) {
  const bytes = encodeGarminWorkout(item, now);
  expect(bytes.slice(0, 2)).toEqual(new Uint8Array([14, 0x20]));
  expect(CrcCalculator.calculateCRC(bytes, 0, 14)).toBe(0);
  const decoder = new Decoder(Stream.fromByteArray(bytes));
  expect(decoder.checkIntegrity()).toBe(true);
  const { messages, errors } = decoder.read();
  expect(errors).toEqual([]);
  expect(messages.fileIdMesgs).toMatchObject([
    { type: 'workout', timeCreated: now },
  ]);
  const steps = messages.workoutStepMesgs ?? [];
  expect(messages.workoutMesgs).toMatchObject([
    {
      sport: 'running',
      wktName: garminWorkoutName(item),
      numValidSteps: steps.length,
    },
  ]);
  expect(steps.map((step) => step.messageIndex)).toEqual(
    steps.map((_, index) => index),
  );
  return steps;
}

it('round-trips an open timed run without exposing private notes', () => {
  const item = { ...template, recovery: 60, note: 'Private memo' };
  expect(garminWorkoutName(item)).toBe('Orbit 3VAG42 Footing');
  expect(decode(item)).toMatchObject([
    {
      intensity: 'active',
      durationTime: 1800,
      targetType: 'open',
    },
  ]);
  expect(encodeGarminWorkout(item, now)).toEqual(
    encodeGarminWorkout(template, now),
  );
});

it('encodes the scheduled occurrence with a speed range on each effort only', () => {
  const run: RunPlan = {
    ...preset('interval', 'fr'),
    date: '2026-12-16',
    id: `weekly:${template.id}:2026-12-16`,
    target: { meters: 400.25 },
    pace: 300,
    repeats: 100,
  };
  const effort = {
    intensity: 'active',
    durationDistance: 400.25,
    targetType: 'speed',
    targetSpeedZone: 0,
    customTargetSpeedLow: 3.279,
    customTargetSpeedHigh: 3.39,
  };
  expect(decode(run)).toMatchObject([
    { intensity: 'warmup', durationTime: 600, targetType: 'open' },
    effort,
    { intensity: 'recovery', durationTime: 60, targetType: 'open' },
    { durationType: 'repeatUntilStepsCmplt', durationStep: 1, repeatSteps: 99 },
    effort,
    { intensity: 'cooldown', durationTime: 300, targetType: 'open' },
  ]);
  expect(garminWorkoutName(run).slice(0, 12)).not.toBe(
    garminWorkoutName({
      ...run,
      id: `weekly:${template.id}:2026-12-23`,
      date: '2026-12-23',
    }).slice(0, 12),
  );
});

it('keeps recovery only between two efforts and repeats even without recovery', () => {
  const run = { ...template, repeats: 2, recovery: 45 };
  expect(decode(run)).toMatchObject([
    { intensity: 'active', durationTime: 1800 },
    { intensity: 'recovery', durationTime: 45 },
    { intensity: 'active', durationTime: 1800 },
  ]);
  expect(decode({ ...run, recovery: 0 })).toMatchObject([
    { intensity: 'active', durationTime: 1800 },
    { durationType: 'repeatUntilStepsCmplt', durationStep: 0, repeatSteps: 2 },
  ]);
});

it('preserves the code and complete UTF-8 characters after sanitizing a title', () => {
  const item = { ...template, title: '  Été\u0000\n🏃🏃🏃🏃🏃' };
  expect(garminWorkoutName(item)).toBe('Orbit 3VAG42 Été 🏃🏃🏃');
  decode(item);
});

it('rejects invalid workouts and values that would overflow or round to zero', () => {
  expect(() => encodeGarminWorkout({ ...template, repeats: 101 })).toThrow();
  expect(() =>
    encodeGarminWorkout({ ...template, target: { meters: 0.001 } }),
  ).toThrow();
  expect(() => encodeGarminWorkout({ ...template, pace: 0.0001 })).toThrow();
  expect(() => encodeGarminWorkout(template, new Date(NaN))).toThrow();
});
